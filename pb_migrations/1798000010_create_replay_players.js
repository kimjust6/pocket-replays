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

  // 1. Ensure (user, hash) index on replays for fast O(log N) duplicate lookups
  const replays = findCollectionSafe(["replays"]);
  if (replays) {
    const indexes = Array.isArray(replays.indexes) ? [...replays.indexes] : [];
    const hashIdx = "CREATE INDEX `idx_replays_user_hash` ON `replays` (`user`, `hash`)";
    if (!indexes.some((idx) => idx.includes("idx_replays_user_hash"))) {
      indexes.push(hashIdx);
      replays.indexes = indexes;
      app.save(replays);
    }
  }

  // 2. Create normalized replay_players collection for indexed cross-user Battle.net ID queries
  if (!findCollectionSafe(["replay_players"]) && replays) {
    const replayPlayers = new Collection({
      name: "replay_players",
      type: "base",
      fields: [
        {
          name: "replay",
          type: "relation",
          collectionId: replays.id,
          maxSelect: 1,
          minSelect: 0,
          required: true,
          cascadeDelete: true,
        },
        {
          name: "owner",
          type: "relation",
          collectionId: "_pb_users_auth_",
          maxSelect: 1,
          minSelect: 0,
          required: true,
          cascadeDelete: true,
        },
        {
          name: "toonHandle",
          type: "text",
        },
        {
          name: "toonId",
          type: "text",
        },
        {
          name: "playerName",
          type: "text",
        },
      ],
      indexes: [
        "CREATE INDEX `idx_replay_players_toon_handle` ON `replay_players` (`toonHandle`)",
        "CREATE INDEX `idx_replay_players_toon_id` ON `replay_players` (`toonId`)",
        "CREATE INDEX `idx_replay_players_replay` ON `replay_players` (`replay`)",
      ],
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    });
    app.save(replayPlayers);

    // Backfill existing replays into replay_players in batches
    const extractToonId = (val) => {
      const t = String(val || "").trim();
      if (/^[1-9]\d*$/.test(t)) return t;
      const m = t.match(/^\d+-S2-\d+-([1-9]\d*)$/i);
      return m ? m[1] : "";
    };

    let offset = 0;
    const batchSize = 500;
    while (true) {
      const batch = app.findRecordsByFilter("replays", "id != ''", "created,id", batchSize, offset) || [];
      if (batch.length === 0) break;
      for (const rec of batch) {
        const ownerId = String(rec.get("user") || "").trim();
        if (!ownerId) continue;
        let parsed = null;
        try {
          const raw = typeof rec.getString === "function" ? rec.getString("parsedData") : rec.get("parsedData");
          parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        } catch (_) {}
        const players = Array.isArray(parsed?.players) ? parsed.players : [];
        const seen = new Set();
        for (const p of players) {
          if (!p || typeof p !== "object") continue;
          const handle = String(p.toonHandle || "").trim().toLowerCase();
          const tid = extractToonId(handle || p.toonId);
          if (!handle && !tid) continue;
          const dedupKey = `${handle}|${tid}`;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);
          const row = new Record(replayPlayers);
          row.set("replay", rec.id);
          row.set("owner", ownerId);
          row.set("toonHandle", handle);
          row.set("toonId", tid);
          row.set("playerName", String(p.name || "").slice(0, 100));
          app.save(row);
        }
      }
      if (batch.length < batchSize) break;
      offset += batchSize;
    }
  }
}, (app) => {
  try {
    const col = app.findCollectionByNameOrId("replay_players");
    if (col) app.delete(col);
  } catch (_) {}
});
