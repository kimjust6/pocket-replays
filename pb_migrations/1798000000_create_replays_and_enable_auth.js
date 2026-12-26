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

  // 1. Configure built-in users collection (self-scoped rules + accountPreferences)
  const users = findCollectionSafe(["_pb_users_auth_", "users"]);
  const usersColId = users ? users.id : "_pb_users_auth_";
  if (users) {
    users.listRule = "id = @request.auth.id";
    users.viewRule = "id = @request.auth.id";
    users.createRule = "";
    users.updateRule = "id = @request.auth.id";
    users.deleteRule = "id = @request.auth.id";
    if (!users.fields.getByName("accountPreferences")) {
      users.fields.add(
        new JSONField({
          name: "accountPreferences",
          maxSize: 65536,
        })
      );
    }
    app.save(users);
  }

  // 2. Create or update replays collection for user-uploaded .SC2Replay files and parsed stats
  let replays = findCollectionSafe(["replays"]);
  if (!replays) {
    replays = new Collection({
      name: "replays",
      type: "base",
      fields: [
        {
          name: "user",
          type: "relation",
          collectionId: usersColId,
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
          name: "hash",
          type: "text",
          required: false,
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
          protected: true,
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
        "CREATE UNIQUE INDEX `idx_replays_user_hash` ON `replays` (`user`, `hash`) WHERE `hash` != ''",
        "CREATE INDEX `idx_replays_leaderboard` ON `replays` (`user`, `category`, `gameType`, `expansion`, `durationSeconds`, `created`)",
      ],
      listRule: "@request.auth.id != '' && user = @request.auth.id",
      viewRule: "@request.auth.id != '' && user = @request.auth.id",
      createRule: "@request.auth.id != '' && @request.body.user = @request.auth.id",
      updateRule: "@request.auth.id != '' && user = @request.auth.id && (@request.body.user:isset = false || @request.body.user = @request.auth.id)",
      deleteRule: "@request.auth.id != '' && user = @request.auth.id",
    });
    app.save(replays);
  } else {
    let changed = false;
    if (!replays.fields.getByName("hash")) {
      replays.fields.add(new TextField({ name: "hash", required: false }));
      changed = true;
    }
    const fileField = replays.fields.getByName("replayFile");
    if (fileField && !fileField.protected) {
      fileField.protected = true;
      changed = true;
    }
    const indexes = Array.isArray(replays.indexes) ? [...replays.indexes] : [];
    const requiredIndexes = [
      ["idx_replays_user_hash", "CREATE UNIQUE INDEX `idx_replays_user_hash` ON `replays` (`user`, `hash`) WHERE `hash` != ''"],
      ["idx_replays_leaderboard", "CREATE INDEX `idx_replays_leaderboard` ON `replays` (`user`, `category`, `gameType`, `expansion`, `durationSeconds`, `created`)"],
    ];
    for (const [idxName, ddl] of requiredIndexes) {
      if (!indexes.some((idx) => String(idx).includes(idxName))) {
        indexes.push(ddl);
        changed = true;
      }
    }
    if (changed) {
      replays.indexes = indexes;
      app.save(replays);
    }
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
      if (users.fields.getByName("accountPreferences")) {
        users.fields.removeByName("accountPreferences");
      }
      users.listRule = null;
      users.viewRule = null;
      users.createRule = null;
      users.updateRule = null;
      users.deleteRule = null;
      app.save(users);
    }
  } catch (_) {}
});
