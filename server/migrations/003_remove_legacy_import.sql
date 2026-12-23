CREATE TABLE transactions_backend_only (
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

INSERT INTO transactions_backend_only (
  id, user_id, type, amount, category, date, note, deleted_at, created_at
)
SELECT id, user_id, type, amount, category, date, note, deleted_at, created_at
FROM transactions;

DROP TABLE transactions;
ALTER TABLE transactions_backend_only RENAME TO transactions;

CREATE INDEX transactions_user_date_idx ON transactions(user_id, date DESC);
CREATE INDEX transactions_user_deleted_at_idx ON transactions(user_id, deleted_at);
