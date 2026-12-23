import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "./app.js";
import { createDatabase } from "./database.js";

const port = Number(process.env.PORT || 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new TypeError("PORT must be a whole number between 1 and 65535.");
}

const database = createDatabase();
const outputDirectory = resolve(process.cwd(), "dist");
const app = createApp({
  database,
  staticDirectory: existsSync(resolve(outputDirectory, "index.html")) ? outputDirectory : undefined,
});
const server = app.listen(port, () => {
  console.log(`Hisobchi API ${port}-portda ishlayapti.`);
  console.log(`SQLite bazasi: ${process.env.DATABASE_PATH || "./data/xarajatlar.sqlite"}`);
});

function shutdown() {
  server.close(() => {
    database.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
