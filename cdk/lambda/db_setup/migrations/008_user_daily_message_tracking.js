exports.up = (pgm) => {
  // Add columns to track daily message usage with 24-hour rolling window
  pgm.addColumns("users", {
    daily_message_count: {
      type: "int",
      notNull: true,
      default: 0,
      comment: "Current daily message count for this user",
    },
    daily_count_reset_at: {
      type: "timestamp",
      notNull: true,
      default: "now()",
      comment:
        "Timestamp when daily count was last reset (24-hour rolling window)",
    },
    custom_daily_message_limit: {
      type: "int",
      notNull: false,
      comment:
        "Override global daily message limit for this user. NULL uses global limit.",
    },
  });
};
