CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX sessions_expires_at_idx ON sessions(expires_at);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  category TEXT NOT NULL CHECK (length(category) BETWEEN 1 AND 40),
  date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 70),
  deleted_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX transactions_user_date_idx ON transactions(user_id, date DESC);
CREATE INDEX transactions_user_deleted_at_idx ON transactions(user_id, deleted_at);
