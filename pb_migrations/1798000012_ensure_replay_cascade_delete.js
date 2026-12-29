/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const targets = [
    ["replays", ["user"]],
    ["replay_players", ["replay", "owner"]],
    ["replay_details", ["replay"]],
  ];

  for (const [colName, fieldNames] of targets) {
    let col = null;
    try {
      col = app.findCollectionByNameOrId(colName);
    } catch (_) {
      col = null;
    }
    if (!col || !col.fields) continue;

    let changed = false;
    for (const fieldName of fieldNames) {
      const field = col.fields.getByName(fieldName);
      if (field && !field.cascadeDelete) {
        field.cascadeDelete = true;
        changed = true;
      }
    }
    if (changed) {
      app.save(col);
    }
  }
}, () => {
  // No-op: keeping cascadeDelete enabled is safe and avoids breaking deletes
});
