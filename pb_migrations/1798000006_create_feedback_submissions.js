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

  const users = findCollectionSafe(["_pb_users_auth_", "users"]);
  const usersColId = users ? users.id : "_pb_users_auth_";

  let feedback = findCollectionSafe(["feedback_submissions"]);
  if (!feedback) {
    feedback = new Collection({
      name: "feedback_submissions",
      type: "base",
      fields: [
        {
          name: "type",
          type: "select",
          values: ["suggestion", "bug"],
          maxSelect: 1,
          required: true,
        },
        {
          name: "subject",
          type: "text",
          required: true,
          min: 1,
          max: 200,
        },
        {
          name: "message",
          type: "text",
          required: true,
          min: 1,
          max: 5000,
        },
        {
          name: "contactEmail",
          type: "email",
          required: false,
        },
        {
          name: "pageUrl",
          type: "text",
          required: false,
          max: 500,
        },
        {
          name: "user",
          type: "relation",
          collectionId: usersColId,
          maxSelect: 1,
          minSelect: 0,
          required: false,
          cascadeDelete: false,
        },
        {
          name: "status",
          type: "select",
          values: ["new", "triaged", "resolved", "closed"],
          maxSelect: 1,
          required: false,
        },
        {
          name: "stepsToReproduce",
          type: "text",
          required: false,
          max: 5000,
        },
        {
          name: "expectedBehavior",
          type: "text",
          required: false,
          max: 2000,
        },
        {
          name: "actualBehavior",
          type: "text",
          required: false,
          max: 2000,
        },
        {
          name: "environment",
          type: "text",
          required: false,
          max: 500,
        },
        {
          name: "metadata",
          type: "json",
          required: false,
          maxSize: 65536,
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
      // Public submissions go through POST /api/feedback (Turnstile-verified); table is admin-managed.
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    });
    app.save(feedback);
    return;
  }

  let changed = false;
  const ensureTextField = (name, max) => {
    if (feedback.fields.getByName(name)) return;
    feedback.fields.add(new TextField({ name, required: false, max }));
    changed = true;
  };
  ensureTextField("stepsToReproduce", 5000);
  ensureTextField("expectedBehavior", 2000);
  ensureTextField("actualBehavior", 2000);
  ensureTextField("environment", 500);
  if (!feedback.fields.getByName("metadata")) {
    feedback.fields.add(new JSONField({ name: "metadata", required: false, maxSize: 65536 }));
    changed = true;
  }
  if (changed) {
    app.save(feedback);
  }
}, (app) => {
  try {
    const col = app.findCollectionByNameOrId("feedback_submissions");
    if (col) app.delete(col);
  } catch (_) {}
});
