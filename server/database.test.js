import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createDatabase } from "./database.js";

test("database migrations preserve existing users and transactions", () => {
  const directory = mkdtempSync(join(tmpdir(), "xarajatlar-migration-"));
  const databasePath = join(directory, "existing.sqlite");
  const previousDatabase = new DatabaseSync(databasePath);

  previousDatabase.exec(`
    CREATE TABLE schema_migrations (
      version TEXT PRIMARY KEY NOT NULL,
      applied_at INTEGER NOT NULL
    )
  `);
  previousDatabase.exec(readFileSync(new URL("./migrations/001_initial.sql", import.meta.url), "utf8"));
  previousDatabase.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(
    "001_initial",
    Date.now(),
  );
  previousDatabase.prepare(
    "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
  ).run("existing-user", "existing.user@example.test", "existing-hash", Date.now());
  previousDatabase.exec(readFileSync(new URL("./migrations/002_user_display_name.sql", import.meta.url), "utf8"));
  previousDatabase.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(
    "002_user_display_name",
    Date.now(),
  );
  previousDatabase.exec(`
    ALTER TABLE transactions ADD COLUMN legacy_id TEXT;
    CREATE UNIQUE INDEX transactions_user_legacy_id_idx ON transactions(user_id, legacy_id);
  `);
  previousDatabase.prepare(`
    INSERT INTO transactions (id, user_id, legacy_id, type, amount, category, date, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run("existing-transaction", "existing-user", "old-browser-id", "expense", 2500, "Transport", "2026-12-01", "Avtobus", Date.now());
  previousDatabase.close();

  let upgradedDatabase;
  try {
    upgradedDatabase = createDatabase(databasePath);
    const user = upgradedDatabase.prepare("SELECT display_name FROM users WHERE id = ?").get("existing-user");
    const transaction = upgradedDatabase.prepare(
      "SELECT id, amount, note FROM transactions WHERE user_id = ?",
    ).get("existing-user");

    assert.equal(user.display_name, "existing.user");
    assert.deepEqual({ ...transaction }, {
      id: "existing-transaction",
      amount: 2500,
      note: "Avtobus",
    });
    assert.equal(
      upgradedDatabase.prepare("PRAGMA table_info(transactions)").all().some((column) => column.name === "legacy_id"),
      false,
    );
  } finally {
    upgradedDatabase?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
