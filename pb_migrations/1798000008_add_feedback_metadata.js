/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  let col = null;
  try {
    col = app.findCollectionByNameOrId("feedback_submissions");
  } catch (_) {}
  if (!col) return;

  if (!col.fields.getByName("metadata")) {
    col.fields.add(
      new JSONField({
        name: "metadata",
        required: false,
        maxSize: 65536,
      })
    );
    app.save(col);
  }
}, (app) => {
  let col = null;
  try {
    col = app.findCollectionByNameOrId("feedback_submissions");
  } catch (_) {}
  if (!col) return;

  col.fields.removeByName("metadata");
  app.save(col);
});
