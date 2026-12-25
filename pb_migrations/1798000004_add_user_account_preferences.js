/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const findUsers = () => {
    for (const key of ["_pb_users_auth_", "users"]) {
      try {
        const col = app.findCollectionByNameOrId(key);
        if (col) return col;
      } catch (_) {}
    }
    return null;
  };

  const users = findUsers();
  if (!users) return;

  if (!users.fields.getByName("accountPreferences")) {
    users.fields.add(
      new JSONField({
        name: "accountPreferences",
        maxSize: 65536,
      })
    );
    app.save(users);
  }
}, (app) => {
  for (const key of ["_pb_users_auth_", "users"]) {
    try {
      const users = app.findCollectionByNameOrId(key);
      if (users && users.fields.getByName("accountPreferences")) {
        users.fields.removeByName("accountPreferences");
        app.save(users);
      }
    } catch (_) {}
  }
});
