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

  const legacyCollections = [
    ["pbc_1367580905", "blog_posts", "blogposts"],
    ["pbc_1868599333", "climbing_posts", "climbing_logs"],
    ["pbc_2819920234", "zendesk_tickets"],
    ["pbc_799776212", "zendeskuser_discorduser"],
    ["pbc_801985816", "zendesk_organizations"],
  ];

  for (const aliases of legacyCollections) {
    const col = findCollectionSafe(aliases);
    if (col) {
      app.delete(col);
    }
  }
}, (_app) => {
  // Legacy collections are permanently removed.
});
