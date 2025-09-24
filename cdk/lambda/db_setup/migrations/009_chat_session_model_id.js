exports.up = (pgm) => {
  // Add model_id column to chat_sessions table with default Llama 3 70B model
  pgm.addColumn("chat_sessions", {
    model_id: {
      type: "varchar(255)",
      default: "meta.llama3-70b-instruct-v1:0",
      notNull: true,
    },
  });

  // Update any existing sessions to have the default model_id
  pgm.sql(`
        UPDATE chat_sessions 
        SET model_id = 'meta.llama3-70b-instruct-v1:0' 
        WHERE model_id IS NULL;
    `);
};
