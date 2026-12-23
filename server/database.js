import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const serverDirectory = dirname(fileURLToPath(import.meta.url));
const migrationsDirectory = resolve(serverDirectory, "migrations");

function runMigrations(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY NOT NULL,
      applied_at INTEGER NOT NULL
    )
  `);

  const applied = new Set(
    database.prepare("SELECT version FROM schema_migrations").all().map((row) => row.version),
  );
  const migrationFiles = readdirSync(migrationsDirectory)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  for (const file of migrationFiles) {
    const version = file.slice(0, -4);
    if (applied.has(version)) continue;

    database.exec("BEGIN IMMEDIATE");
    try {
      database.exec(readFileSync(resolve(migrationsDirectory, file), "utf8"));
      database.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(
        version,
        Date.now(),
      );
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }
}

export function createDatabase(databasePath = process.env.DATABASE_PATH || "./data/xarajatlar.sqlite") {
  const resolvedPath = databasePath === ":memory:" || isAbsolute(databasePath)
    ? databasePath
    : resolve(process.cwd(), databasePath);

  if (resolvedPath !== ":memory:") mkdirSync(dirname(resolvedPath), { recursive: true });

  const database = new DatabaseSync(resolvedPath);
  database.exec("PRAGMA foreign_keys = ON");
  if (resolvedPath !== ":memory:") database.exec("PRAGMA journal_mode = WAL");
  runMigrations(database);
  return database;
}
