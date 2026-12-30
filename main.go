package main

import (
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/plugins/jsvm"
	"github.com/pocketbase/pocketbase/plugins/migratecmd"

	"sc2-replay-vault/internal/sc2parser"
)

func main() {
	app := pocketbase.New()

	var hooksDir string
	app.RootCmd.PersistentFlags().StringVar(
		&hooksDir,
		"hooksDir",
		"",
		"the directory with the JS app hooks",
	)

	var migrationsDir string
	app.RootCmd.PersistentFlags().StringVar(
		&migrationsDir,
		"migrationsDir",
		"",
		"the directory with the user defined migrations",
	)

	var automigrate bool
	app.RootCmd.PersistentFlags().BoolVar(
		&automigrate,
		"automigrate",
		true,
		"enable/disable auto migrations",
	)

	_ = app.RootCmd.ParseFlags(os.Args[1:])

	// Register JSVM before migratecmd so pb_hooks (PocketPages + main.pb.js) and JS migrations run seamlessly.
	jsvm.MustRegister(app, jsvm.Config{
		MigrationsDir: migrationsDir,
		HooksDir:      hooksDir,
	})

	migratecmd.MustRegister(app, app.RootCmd, migratecmd.Config{
		TemplateLang: migratecmd.TemplateLangJS,
		Automigrate:  automigrate,
		Dir:          migrationsDir,
	})

	// Native Go replay parsing endpoint (fast s2prot + mpq binary parser)
	app.OnServe().BindFunc(func(se *core.ServeEvent) error {
		se.Router.POST("/api/replays/parse-native", func(e *core.RequestEvent) error {
			e.Response.Header().Set("Cache-Control", "no-store")

			if err := e.Request.ParseMultipartForm(sc2parser.MaxReplayBytes + 1024*1024); err != nil {
				return e.BadRequestError("Invalid multipart form upload.", err)
			}

			file, header, err := e.Request.FormFile("replayFile")
			if err != nil {
				return e.BadRequestError("Missing replayFile field.", err)
			}
			defer file.Close()

			filename := filepath.Base(strings.TrimSpace(header.Filename))
			if !strings.HasSuffix(strings.ToLower(filename), ".sc2replay") {
				return e.BadRequestError("Only .SC2Replay files are allowed.", nil)
			}

			data, err := io.ReadAll(io.LimitReader(file, sc2parser.MaxReplayBytes+1))
			if err != nil {
				return e.BadRequestError("Unable to read uploaded replay file.", err)
			}

			parsed, err := sc2parser.ParseBytes(data, filename)
			if err != nil {
				return e.BadRequestError(err.Error(), err)
			}

			return e.JSON(http.StatusOK, map[string]any{
				"ok":     true,
				"replay": parsed,
			})
		})

		return se.Next()
	})

	if err := app.Start(); err != nil {
		log.Fatal(err)
	}
}
