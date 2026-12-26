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

  if (!findCollectionSafe(["pbc_1443811924", "admin_settings"])) {
    const adminSettings = new Collection({
      id: "pbc_1443811924",
      name: "admin_settings",
      type: "base",
      fields: [
        {
          name: "key",
          type: "text",
          required: true,
        },
        {
          name: "value",
          type: "text",
        },
        {
          name: "category",
          type: "text",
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
        "CREATE UNIQUE INDEX `idx_XDPgPD9vzK` ON `admin_settings` (`key`)",
      ],
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    });
    app.save(adminSettings);
  }
}, (app) => {
  try {
    const col = app.findCollectionByNameOrId("pbc_1443811924") || app.findCollectionByNameOrId("admin_settings");
    if (col) {
      app.delete(col);
    }
  } catch (_) {}
});
