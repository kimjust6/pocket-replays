/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const findCollectionSafe = (namesOrIds) => {
    for (const key of namesOrIds) {
      try {
        const col = app.findCollectionByNameOrId(key);
        if (col) return col;
      } catch (_) {}
    }
    return null;
  };

  // 1. Enable public account creation and self-scoped access on built-in users collection
  const users = findCollectionSafe(["_pb_users_auth_", "users"]);
  if (users) {
    users.listRule = "id = @request.auth.id";
    users.viewRule = "id = @request.auth.id";
    users.createRule = "";
    users.updateRule = "id = @request.auth.id";
    users.deleteRule = "id = @request.auth.id";
    app.save(users);
  }

  // 2. Create replays collection for storing user-uploaded .SC2Replay files and parsed stats
  if (!findCollectionSafe(["replays"])) {
    const replays = new Collection({
      name: "replays",
      type: "base",
      fields: [
        {
          name: "user",
          type: "relation",
          collectionId: "_pb_users_auth_",
          maxSelect: 1,
          minSelect: 0,
          required: true,
          cascadeDelete: true,
        },
        {
          name: "replayKey",
          type: "text",
          required: true,
        },
        {
          name: "filename",
          type: "text",
          required: true,
        },
        {
          name: "replayFile",
          type: "file",
          maxSelect: 1,
          maxSize: 20971520,
          mimeTypes: [],
          thumbs: [],
          protected: false,
        },
        {
          name: "mapName",
          type: "text",
        },
        {
          name: "expansion",
          type: "text",
        },
        {
          name: "releaseString",
          type: "text",
        },
        {
          name: "build",
          type: "number",
        },
        {
          name: "gameType",
          type: "text",
        },
        {
          name: "category",
          type: "text",
        },
        {
          name: "region",
          type: "text",
        },
        {
          name: "durationSeconds",
          type: "number",
        },
        {
          name: "replayDate",
          type: "date",
        },
        {
          name: "parsedData",
          type: "json",
          maxSize: 2097152,
        },
        {
          name: "created",
          type: "autodate",
          onCreate: true,
          onUpdate: false,
        },
        {
          name: "updated",
          type: "autodate",
          onCreate: true,
          onUpdate: true,
        },
      ],
      indexes: [
        "CREATE UNIQUE INDEX `idx_replays_user_key` ON `replays` (`user`, `replayKey`)",
        "CREATE INDEX `idx_replays_user_date` ON `replays` (`user`, `replayDate`, `created`)",
      ],
      listRule: "@request.auth.id != '' && user = @request.auth.id",
      viewRule: "@request.auth.id != '' && user = @request.auth.id",
      createRule: "@request.auth.id != '' && @request.body.user = @request.auth.id",
      updateRule: "@request.auth.id != '' && user = @request.auth.id && (@request.body.user:isset = false || @request.body.user = @request.auth.id)",
      deleteRule: "@request.auth.id != '' && user = @request.auth.id",
    });
    app.save(replays);
  }
}, (app) => {
  try {
    const replays = app.findCollectionByNameOrId("replays");
    if (replays) {
      app.delete(replays);
    }
  } catch (_) {}

  try {
    const users = app.findCollectionByNameOrId("_pb_users_auth_") || app.findCollectionByNameOrId("users");
    if (users) {
      unmarshal(
        {
          listRule: null,
          viewRule: null,
          createRule: null,
          updateRule: null,
          deleteRule: null,
        },
        users
      );
      app.save(users);
    }
  } catch (_) {}
});
