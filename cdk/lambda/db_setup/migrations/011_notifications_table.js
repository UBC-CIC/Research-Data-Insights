exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS notifications (
      id_notification UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID REFERENCES users(user_id) ON DELETE CASCADE,
      agenda_id UUID NOT NULL REFERENCES research_agenda(id_research_agenda) ON DELETE CASCADE,
      title VARCHAR(500) NOT NULL,
      message TEXT NOT NULL,
      is_read BOOLEAN NOT NULL DEFAULT false,
      metadata JSONB,
      expires_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- Create indexes for efficient querying
    CREATE INDEX idx_notifications_user_id ON notifications(user_id);
    CREATE INDEX idx_notifications_agenda_id ON notifications(agenda_id);
    CREATE INDEX idx_notifications_user_agenda ON notifications(user_id, agenda_id);
    CREATE INDEX idx_notifications_user_read ON notifications(user_id, is_read);
    CREATE INDEX idx_notifications_created_at ON notifications(created_at);
  `);
};
