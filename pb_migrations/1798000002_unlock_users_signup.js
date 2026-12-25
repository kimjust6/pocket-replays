/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const users = app.findCollectionByNameOrId("_pb_users_auth_") || app.findCollectionByNameOrId("users");
  if (users) {
    users.listRule = "id = @request.auth.id";
    users.viewRule = "id = @request.auth.id";
    users.createRule = "";
    users.updateRule = "id = @request.auth.id";
    users.deleteRule = "id = @request.auth.id";
    app.save(users);
  }
}, (app) => {
  // No-op rollback; handled by 1798000000_create_replays_and_enable_auth.js
});
