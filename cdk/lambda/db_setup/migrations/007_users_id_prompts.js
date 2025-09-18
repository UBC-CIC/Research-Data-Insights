exports.up = (pgm) => {
  pgm.addColumn("research_agenda_prompts", {
    user_id: {
      type: "uuid",
      notNull: false,
    },
  });

  pgm.addConstraint(
    "research_agenda_prompts",
    "fk_research_agenda_prompts_user_id",
    {
      foreignKeys: {
        columns: "user_id",
        references: "users(user_id)",
        onDelete: "SET NULL",
      },
    }
  );
};
