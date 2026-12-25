/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const replays = app.findCollectionByNameOrId("replays");
  if (!replays) return;

  if (!replays.fields.getByName("hash")) {
    replays.fields.add(
      new TextField({
        name: "hash",
        required: false,
      })
    );
  }

  const hasHashIndex = (replays.indexes || []).some((idx) => String(idx).includes("idx_replays_user_hash"));
  if (!hasHashIndex) {
    replays.indexes = [
      ...(replays.indexes || []),
      "CREATE UNIQUE INDEX `idx_replays_user_hash` ON `replays` (`user`, `hash`) WHERE `hash` != ''",
    ];
  }

  app.save(replays);
}, (app) => {
  try {
    const replays = app.findCollectionByNameOrId("replays");
    if (!replays) return;
    replays.indexes = (replays.indexes || []).filter((idx) => !String(idx).includes("idx_replays_user_hash"));
    replays.fields.removeByName("hash");
    app.save(replays);
  } catch (_) {}
});
