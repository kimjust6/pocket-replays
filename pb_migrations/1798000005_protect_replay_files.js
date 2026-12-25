/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const replays = app.findCollectionByNameOrId("replays");
  if (!replays) return;

  const fileField = replays.fields.getByName("replayFile");
  if (fileField && !fileField.protected) {
    fileField.protected = true;
    app.save(replays);
  }
}, (app) => {
  const replays = app.findCollectionByNameOrId("replays");
  if (!replays) return;

  const fileField = replays.fields.getByName("replayFile");
  if (fileField && fileField.protected) {
    fileField.protected = false;
    app.save(replays);
  }
});
