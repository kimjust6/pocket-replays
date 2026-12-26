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

  if (findCollectionSafe(["feedback_submissions"])) {
    return;
  }

  const feedback = new Collection({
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
        collectionId: "_pb_users_auth_",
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
}, (app) => {
  try {
    const col = app.findCollectionByNameOrId("feedback_submissions");
    if (col) app.delete(col);
  } catch (_) {}
});
