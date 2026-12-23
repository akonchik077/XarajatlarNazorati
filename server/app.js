import express from "express";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import {
  createSession,
  hashPassword,
  hashSessionToken,
  readCookie,
  SESSION_COOKIE,
  sessionCookie,
  SESSION_TTL_MS,
  verifyPassword,
} from "./auth.js";
import {
  validateTransaction,
  normalizeDisplayName,
  normalizeEmail,
  validatePassword,
} from "./validation.js";

const DELETE_UNDO_MS = 10_000;
const REGISTER_ERROR = "Hisob yaratib bo'lmadi. Ma'lumotlarni tekshiring yoki boshqa email ishlating.";
const LOGIN_ERROR = "Email yoki parol noto'g'ri.";
const DUMMY_PASSWORD_HASH = await hashPassword("hisobchi-login-timing-placeholder");

function isDuplicateEmail(error) {
  return error instanceof Error && error.message.includes("UNIQUE constraint failed: users.email");
}

function parseAllowedOrigins(allowedOrigins) {
  if (allowedOrigins) return new Set(allowedOrigins);
  const configured = process.env.WEB_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173";
  return new Set(configured.split(",").map((origin) => origin.trim()).filter(Boolean));
}

function mapTransaction(row) {
  return {
    id: row.id,
    type: row.type,
    amount: row.amount,
    category: row.category,
    date: row.date,
    note: row.note,
  };
}

export function createApp({ database, secureCookies = process.env.NODE_ENV === "production", allowedOrigins, staticDirectory } = {}) {
  if (!database) throw new TypeError("createApp requires a SQLite database instance.");

  const app = express();
  const origins = parseAllowedOrigins(allowedOrigins);

  app.disable("x-powered-by");
  app.use((request, response, next) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "same-origin");
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  app.use((request, response, next) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return next();
    const origin = request.get("origin");
    if (!origin) return next();

    const requestOrigin = `${request.protocol}://${request.get("host")}`;
    if (origin === requestOrigin || origins.has(origin)) return next();
    return response.status(403).json({ error: "So'rov manbasi ruxsat etilmagan." });
  });
  app.use("/api", (request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  function requireUser(request, response, next) {
    const token = readCookie(request);
    if (!token) return response.status(401).json({ error: "Davom etish uchun hisobga kiring." });

    const session = database.prepare(`
      SELECT users.id, users.email, users.display_name AS displayName
      FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `).get(hashSessionToken(token), Date.now());
    if (!session) {
      database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashSessionToken(token));
      return response.status(401).json({ error: "Sessiya tugagan. Qayta hisobga kiring." });
    }

    request.user = { id: session.id, email: session.email, displayName: session.displayName };
    return next();
  }

  app.get("/api/health", (_request, response) => response.json({ status: "ok" }));

  app.post("/api/auth/register", async (request, response, next) => {
    const displayName = normalizeDisplayName(request.body?.displayName);
    const email = normalizeEmail(request.body?.email);
    const password = request.body?.password;
    if (!displayName || !email || !validatePassword(password)) {
      return response.status(400).json({ error: REGISTER_ERROR });
    }

    const passwordHash = await hashPassword(password);
    const user = { id: randomUUID(), email, displayName };
    let session;
    try {
      database.exec("BEGIN IMMEDIATE");
      database.prepare(
        "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
      ).run(user.id, user.email, user.displayName, passwordHash, Date.now());
      session = createSession(database, user.id);
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      if (isDuplicateEmail(error)) return response.status(400).json({ error: REGISTER_ERROR });
      return next(error);
    }

    response.setHeader("Set-Cookie", sessionCookie(session.token, { secure: secureCookies }));
    return response.status(201).json({ user });
  });

  app.post("/api/auth/login", async (request, response, next) => {
    const email = normalizeEmail(request.body?.email);
    const password = request.body?.password;
    if (!email || typeof password !== "string" || password.length > 128) {
      return response.status(401).json({ error: LOGIN_ERROR });
    }

    const storedUser = database.prepare(
      "SELECT id, email, display_name AS displayName, password_hash FROM users WHERE email = ? COLLATE NOCASE",
    ).get(email);
    const passwordMatches = await verifyPassword(
      password,
      storedUser?.password_hash || DUMMY_PASSWORD_HASH,
    );
    if (!storedUser || !passwordMatches) {
      return response.status(401).json({ error: LOGIN_ERROR });
    }

    let session;
    try {
      session = createSession(database, storedUser.id);
    } catch (error) {
      return next(error);
    }
    response.setHeader("Set-Cookie", sessionCookie(session.token, { secure: secureCookies }));
    return response.json({
      user: {
        id: storedUser.id,
        email: storedUser.email,
        displayName: storedUser.displayName,
      },
    });
  });

  app.get("/api/auth/me", requireUser, (request, response) => {
    response.json({ user: request.user });
  });

  app.post("/api/auth/logout", (request, response) => {
    const token = readCookie(request);
    if (token) {
      database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashSessionToken(token));
    }
    response.setHeader("Set-Cookie", sessionCookie("", { secure: secureCookies, clear: true }));
    return response.status(204).end();
  });

  app.get("/api/transactions", requireUser, (request, response) => {
    database.prepare(`
      DELETE FROM transactions
      WHERE user_id = ? AND deleted_at IS NOT NULL AND deleted_at < ?
    `).run(request.user.id, Date.now() - DELETE_UNDO_MS);

    const rows = database.prepare(`
      SELECT id, type, amount, category, date, note
      FROM transactions
      WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY date DESC, created_at DESC
    `).all(request.user.id);
    return response.json({ transactions: rows.map(mapTransaction) });
  });

  app.post("/api/transactions", requireUser, (request, response) => {
    const validation = validateTransaction(request.body);
    if (validation.error) return response.status(400).json({ error: validation.error });

    const transaction = { id: randomUUID(), ...validation.value };
    database.prepare(`
      INSERT INTO transactions (id, user_id, type, amount, category, date, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      transaction.id,
      request.user.id,
      transaction.type,
      transaction.amount,
      transaction.category,
      transaction.date,
      transaction.note,
      Date.now(),
    );
    return response.status(201).json({ transaction });
  });

  app.delete("/api/transactions/:id", requireUser, (request, response) => {
    const result = database.prepare(`
      UPDATE transactions
      SET deleted_at = ?
      WHERE id = ? AND user_id = ? AND deleted_at IS NULL
    `).run(Date.now(), request.params.id, request.user.id);
    if (result.changes !== 1) {
      return response.status(404).json({ error: "Tranzaksiya topilmadi." });
    }
    return response.status(204).end();
  });

  app.post("/api/transactions/:id/restore", requireUser, (request, response) => {
    const result = database.prepare(`
      UPDATE transactions
      SET deleted_at = NULL
      WHERE id = ? AND user_id = ? AND deleted_at IS NOT NULL AND deleted_at >= ?
    `).run(request.params.id, request.user.id, Date.now() - DELETE_UNDO_MS);
    if (result.changes !== 1) {
      return response.status(404).json({ error: "Bu tranzaksiyani qaytarib bo'lmaydi." });
    }

    const row = database.prepare(`
      SELECT id, type, amount, category, date, note
      FROM transactions
      WHERE id = ? AND user_id = ? AND deleted_at IS NULL
    `).get(request.params.id, request.user.id);
    return response.json({ transaction: mapTransaction(row) });
  });

  if (staticDirectory) {
    const absoluteStaticDirectory = resolve(staticDirectory);
    app.use(express.static(absoluteStaticDirectory));
    app.get(/.*/, (request, response, next) => {
      if (request.path === "/api" || request.path.startsWith("/api/")) return next();
      return response.sendFile(resolve(absoluteStaticDirectory, "index.html"), (error) => {
        if (error) next(error);
      });
    });
  }

  app.use("/api", (_request, response) => response.status(404).json({ error: "API manzili topilmadi." }));
  app.use((error, _request, response, next) => {
    if (response.headersSent) return next(error);
    if (error?.type === "entity.too.large") {
      return response.status(413).json({ error: "Yuborilgan ma'lumot hajmi juda katta." });
    }
    if (error instanceof SyntaxError && error.status === 400) {
      return response.status(400).json({ error: "JSON ma'lumotlarini tekshiring." });
    }
    console.error("API so'rovida kutilmagan xatolik:", error);
    return response.status(500).json({ error: "Serverda kutilmagan xatolik yuz berdi." });
  });

  return app;
}

export { SESSION_COOKIE, SESSION_TTL_MS };
