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

  const replays = findCollectionSafe(["replays"]);
  if (!replays) return;

  if (!findCollectionSafe(["replay_details"])) {
    const replayDetails = new Collection({
      name: "replay_details",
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
          name: "details",
          type: "json",
          maxSize: 2097152,
        },
      ],
      indexes: [
        "CREATE UNIQUE INDEX `idx_replay_details_replay` ON `replay_details` (`replay`)",
      ],
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    });
    app.save(replayDetails);
  }
}, (app) => {
  try {
    const col = app.findCollectionByNameOrId("replay_details");
    if (col) app.delete(col);
  } catch (_) {}
});
