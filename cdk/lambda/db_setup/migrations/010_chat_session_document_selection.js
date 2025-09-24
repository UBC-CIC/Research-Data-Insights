exports.up = (pgm) => {
  // Add columns for storing selected document UUIDs as arrays
  pgm.addColumn("chat_sessions", {
    selected_context_docs: {
      type: "uuid[]",
      default: "{}", // Empty array as default
      notNull: true,
    },
    selected_research_obs: {
      type: "uuid[]",
      default: "{}", // Empty array as default
      notNull: true,
    },
  });

  // Update existing sessions to have empty arrays
  pgm.sql(`
        UPDATE chat_sessions 
        SET selected_context_docs = '{}', selected_research_obs = '{}' 
        WHERE selected_context_docs IS NULL OR selected_research_obs IS NULL;
    `);

  // Add indexes for better query performance on array columns
  pgm.createIndex("chat_sessions", "selected_context_docs", {
    method: "gin",
  });

  pgm.createIndex("chat_sessions", "selected_research_obs", {
    method: "gin",
  });
};
