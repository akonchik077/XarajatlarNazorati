import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { createApp } from "./app.js";
import { createDatabase } from "./database.js";

const PASSWORD = "moliya-hisobim-2026";
const TRANSACTION = {
  type: "expense",
  amount: 12500,
  category: "Transport",
  date: "2026-12-05",
  note: "Avtobus",
};

async function createTestContext(t, options = {}) {
  const database = createDatabase(":memory:");
  const server = createServer(createApp({
    database,
    secureCookies: options.secureCookies ?? false,
    allowedOrigins: ["http://localhost:5173"],
  }));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const context = { database, baseUrl: `http://127.0.0.1:${address.port}` };

  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    database.close();
  });
  return context;
}

async function request(context, path, { method = "GET", body, cookie, origin } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  if (origin) headers.Origin = origin;
  return fetch(`${context.baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function register(context, email, password = PASSWORD, displayName = "Test User") {
  const response = await request(context, "/api/auth/register", {
    method: "POST",
    body: { displayName, email, password },
  });
  const payload = await response.json();
  return {
    response,
    payload,
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}

test("register, session cookie, current user, logout, and generic login errors", async (t) => {
  const context = await createTestContext(t, { secureCookies: true });
  const created = await register(context, "  Learner@Example.com ");

  assert.equal(created.response.status, 201);
  assert.equal(created.payload.user.email, "learner@example.com");
  assert.equal(created.payload.user.displayName, "Test User");
  assert.match(created.response.headers.get("set-cookie"), /HttpOnly/);
  assert.match(created.response.headers.get("set-cookie"), /SameSite=Lax/);
  assert.match(created.response.headers.get("set-cookie"), /Secure/);

  const currentUser = await request(context, "/api/auth/me", { cookie: created.cookie });
  assert.deepEqual((await currentUser.json()).user, created.payload.user);

  const loggedIn = await request(context, "/api/auth/login", {
    method: "POST",
    body: { email: "learner@example.com", password: PASSWORD },
  });
  assert.equal(loggedIn.status, 200);
  assert.deepEqual((await loggedIn.json()).user, created.payload.user);

  const wrongPassword = await request(context, "/api/auth/login", {
    method: "POST",
    body: { email: "learner@example.com", password: "incorrect-password" },
  });
  const unknownAccount = await request(context, "/api/auth/login", {
    method: "POST",
    body: { email: "unknown@example.com", password: "incorrect-password" },
  });
  assert.equal(wrongPassword.status, 401);
  assert.deepEqual(await wrongPassword.json(), await unknownAccount.json());

  const logout = await request(context, "/api/auth/logout", {
    method: "POST",
    cookie: created.cookie,
  });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal((await request(context, "/api/auth/me", { cookie: created.cookie })).status, 401);
});

test("registration validates names and accepts passwords from eight characters", async (t) => {
  const context = await createTestContext(t);
  const existing = await register(context, "duplicate@example.com");
  const duplicate = await request(context, "/api/auth/register", {
    method: "POST",
    body: { displayName: "Test User", email: "DUPLICATE@example.com", password: PASSWORD },
  });
  const sevenCharacterPassword = await request(context, "/api/auth/register", {
    method: "POST",
    body: { displayName: "Test User", email: "short@example.com", password: "1234567" },
  });
  const tooLongName = await request(context, "/api/auth/register", {
    method: "POST",
    body: { displayName: "x".repeat(81), email: "name@example.com", password: PASSWORD },
  });
  const emptyName = await request(context, "/api/auth/register", {
    method: "POST",
    body: { displayName: "   ", email: "empty@example.com", password: PASSWORD },
  });
  const eightCharacterPassword = await register(context, "eight@example.com", "12345678", "  New   User ");

  assert.equal(existing.response.status, 201);
  assert.equal(duplicate.status, 400);
  assert.equal(sevenCharacterPassword.status, 400);
  assert.equal(tooLongName.status, 400);
  assert.equal(emptyName.status, 400);
  assert.equal(eightCharacterPassword.response.status, 201);
  assert.equal(eightCharacterPassword.payload.user.displayName, "New User");
  assert.deepEqual(await duplicate.json(), await sevenCharacterPassword.json());
});

test("transactions are private to each account and CRUD ignores client user ids", async (t) => {
  const context = await createTestContext(t);
  const alice = await register(context, "alice@example.com");
  const bob = await register(context, "bob@example.com");
  const created = await request(context, "/api/transactions", {
    method: "POST",
    cookie: alice.cookie,
    body: { ...TRANSACTION, userId: bob.payload.user.id },
  });
  const transaction = (await created.json()).transaction;

  assert.equal(created.status, 201);
  assert.equal(transaction.userId, undefined);
  assert.equal((await request(context, "/api/transactions", { cookie: bob.cookie }).then((res) => res.json())).transactions.length, 0);
  assert.equal((await request(context, `/api/transactions/${transaction.id}`, {
    method: "DELETE",
    cookie: bob.cookie,
  })).status, 404);
  assert.equal((await request(context, "/api/transactions", { cookie: alice.cookie }).then((res) => res.json())).transactions.length, 1);

  const deleted = await request(context, `/api/transactions/${transaction.id}`, {
    method: "DELETE",
    cookie: alice.cookie,
  });
  assert.equal(deleted.status, 204);
  assert.equal((await request(context, "/api/transactions", { cookie: alice.cookie }).then((res) => res.json())).transactions.length, 0);

  const restored = await request(context, `/api/transactions/${transaction.id}/restore`, {
    method: "POST",
    cookie: alice.cookie,
  });
  assert.equal(restored.status, 200);
  assert.equal((await restored.json()).transaction.id, transaction.id);
  assert.equal((await request(context, "/api/transactions", { cookie: alice.cookie }).then((res) => res.json())).transactions.length, 1);
});

test("transaction validation rejects invalid amounts, dates, types, categories, and notes", async (t) => {
  const context = await createTestContext(t);
  const user = await register(context, "valid@example.com");
  const invalidTransactions = [
    { ...TRANSACTION, amount: 0 },
    { ...TRANSACTION, amount: 1.5 },
    { ...TRANSACTION, amount: Number.MAX_SAFE_INTEGER + 1 },
    { ...TRANSACTION, date: "2026-02-31" },
    { ...TRANSACTION, date: "2026-2-05" },
    { ...TRANSACTION, type: "other" },
    { ...TRANSACTION, category: "Not a category" },
    { ...TRANSACTION, note: "x".repeat(71) },
  ];

  for (const transaction of invalidTransactions) {
    const response = await request(context, "/api/transactions", {
      method: "POST",
      cookie: user.cookie,
      body: transaction,
    });
    assert.equal(response.status, 400);
  }
  assert.equal((await request(context, "/api/transactions", { cookie: user.cookie }).then((res) => res.json())).transactions.length, 0);
});

test("legacy import endpoint is not available", async (t) => {
  const context = await createTestContext(t);
  const user = await register(context, "backend-only@example.com");
  const response = await request(context, "/api/transactions/import", {
    method: "POST",
    cookie: user.cookie,
    body: { transactions: [TRANSACTION] },
  });

  assert.equal(response.status, 404);
  assert.equal(
    (await request(context, "/api/transactions", { cookie: user.cookie }).then((res) => res.json())).transactions.length,
    0,
  );
});

test("state-changing requests reject a foreign browser origin", async (t) => {
  const context = await createTestContext(t);
  const response = await request(context, "/api/auth/register", {
    method: "POST",
    origin: "https://attacker.example",
    body: { displayName: "Test User", email: "person@example.com", password: PASSWORD },
  });
  assert.equal(response.status, 403);
});
