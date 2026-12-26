/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  let col = null;
  try {
    col = app.findCollectionByNameOrId("feedback_submissions");
  } catch (_) {}
  if (!col) return;

  const ensureTextField = (name, max) => {
    if (col.fields.getByName(name)) return;
    col.fields.add(
      new TextField({
        name,
        required: false,
        max,
      })
    );
  };

  ensureTextField("stepsToReproduce", 5000);
  ensureTextField("expectedBehavior", 2000);
  ensureTextField("actualBehavior", 2000);
  ensureTextField("environment", 500);

  app.save(col);
}, (app) => {
  let col = null;
  try {
    col = app.findCollectionByNameOrId("feedback_submissions");
  } catch (_) {}
  if (!col) return;

  for (const name of ["stepsToReproduce", "expectedBehavior", "actualBehavior", "environment"]) {
    col.fields.removeByName(name);
  }
  app.save(col);
});
