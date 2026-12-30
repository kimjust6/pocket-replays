package sc2parser

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/icza/mpq"
	"github.com/icza/s2prot/rep"
)

const (
	MinReplayBytes = 32
	MaxReplayBytes = 10 * 1024 * 1024 // 10 MiB
)

type PlayerSummary struct {
	PID        int    `json:"pid"`
	Name       string `json:"name"`
	Race       string `json:"race"`
	RaceShort  string `json:"raceShort"`
	Result     string `json:"result"`
	TeamID     int    `json:"teamId"`
	Color      string `json:"color,omitempty"`
	ToonHandle string `json:"toonHandle,omitempty"`
	APM        int    `json:"apm"`
	MMR        int    `json:"mmr,omitempty"`
}

type ParsedReplay struct {
	ID              string          `json:"id"`
	Hash            string          `json:"hash"`
	Filename        string          `json:"filename"`
	MapName         string          `json:"mapName"`
	Expansion       string          `json:"expansion"`
	ReleaseString   string          `json:"releaseString"`
	Build           int64           `json:"build"`
	GameType        string          `json:"gameType"`
	Category        string          `json:"category"`
	Region          string          `json:"region"`
	DurationSeconds int             `json:"durationSeconds"`
	Date            string          `json:"date"`
	Players         []PlayerSummary `json:"players"`
}

var nonAlnumRe = regexp.MustCompile(`[^a-z0-9]+`)

func slugifyMapName(name string) string {
	s := strings.ToLower(strings.TrimSpace(name))
	s = nonAlnumRe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	if s == "" {
		return "replay"
	}
	return s
}

func raceShortCode(race string) string {
	r := strings.ToLower(strings.TrimSpace(race))
	switch {
	case strings.HasPrefix(r, "terran"):
		return "T"
	case strings.HasPrefix(r, "zerg"):
		return "Z"
	case strings.HasPrefix(r, "protoss"):
		return "P"
	case strings.HasPrefix(r, "random"):
		return "R"
	default:
		return "?"
	}
}

// ParseBytes parses a .SC2Replay byte slice natively in Go using mpq + s2prot.
func ParseBytes(data []byte, filename string) (*ParsedReplay, error) {
	if len(data) < MinReplayBytes || len(data) > MaxReplayBytes {
		return nil, fmt.Errorf("replay size must be between %d bytes and %d bytes", MinReplayBytes, MaxReplayBytes)
	}

	m, err := mpq.New(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("invalid MPQ/.SC2Replay archive: %w", err)
	}

	r, err := rep.New(m)
	if err != nil {
		return nil, fmt.Errorf("failed to parse SC2 replay: %w", err)
	}
	defer r.Close()

	sum := sha256.Sum256(data)
	fullHash := hex.EncodeToString(sum[:])

	mapName := strings.TrimSpace(r.Details.Title())
	if mapName == "" {
		mapName = "Unknown Map"
	}

	build := r.Header.BaseBuild()
	releaseStr := fmt.Sprintf("%d.%d.%d.%d",
		r.Header.VersionMajor(),
		r.Header.VersionMinor(),
		r.Header.VersionRevision(),
		build,
	)

	durationSec := int(r.Header.Duration().Seconds())
	replayDate := r.Details.TimeUTC().UTC().Format(time.RFC3339)

	gameType := "1v1"
	if r.InitData != nil && r.InitData.GameDescription.GameOptions.Amm() {
		gameType = "AutoMM"
	}

	players := make([]PlayerSummary, 0, len(r.Details.Players()))
	for idx, p := range r.Details.Players() {
		raceName := p.Race().Name
		players = append(players, PlayerSummary{
			PID:        idx + 1,
			Name:       p.Name,
			Race:       raceName,
			RaceShort:  raceShortCode(raceName),
			Result:     p.Result().Name,
			TeamID:     int(p.TeamID) + 1,
			ToonHandle: p.Toon.String(),
		})
	}

	canonicalID := fmt.Sprintf("%s-%d-%s", slugifyMapName(mapName), build, fullHash[:16])

	return &ParsedReplay{
		ID:              canonicalID,
		Hash:            fullHash,
		Filename:        filename,
		MapName:         mapName,
		Expansion:       "LotV",
		ReleaseString:   releaseStr,
		Build:           build,
		GameType:        gameType,
		Category:        "AutoMM",
		Region:          strings.ToUpper(r.Details.Region()),
		DurationSeconds: durationSec,
		Date:            replayDate,
		Players:         players,
	}, nil
}
