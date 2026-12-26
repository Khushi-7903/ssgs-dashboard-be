import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import { connectDB, disconnectDB } from "../src/config/db.js";
import { env } from "../src/config/env.js";

let server;
let baseUrl;

const request = async (path, { method = "GET", body, cookie } = {}) => {
  const headers = { "Content-Type": "application/json" };
  if (cookie) headers.Cookie = cookie;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  const setCookie = res.headers.get("set-cookie");
  const tokenCookie = setCookie ? setCookie.split(";")[0] : null;
  return { status: res.status, data, cookie: tokenCookie };
};

test.before(async () => {
  await connectDB();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDB();
});

test("1. Owner login using username (anish)", async () => {
  const res = await request("/auth/login", {
    method: "POST",
    body: { identifier: "anish", password: "anish123" },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.data.user.username, "anish");
  assert.equal(res.data.data.user.role, 1);
  assert.equal(res.data.data.user.passwordHash, undefined);
  assert.ok(res.cookie?.startsWith("ssgs_token="));
});

test("2. Owner login using email (anish@shraddhasurveying.com)", async () => {
  const res = await request("/auth/login", {
    method: "POST",
    body: { identifier: "anish@shraddhasurveying.com", password: "anish123" },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.data.user.email, "anish@shraddhasurveying.com");
  assert.equal(res.data.data.user.role, 1);
});

test("3. Second owner login (pragnesh username & email)", async () => {
  const r1 = await request("/auth/login", {
    method: "POST",
    body: { identifier: "pragnesh", password: "Password@123" },
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.data.user.role, 1);

  const r2 = await request("/auth/login", {
    method: "POST",
    body: { identifier: "pragnesh@shraddhasurveying.com", password: "Password@123" },
  });
  assert.equal(r2.status, 200);
  assert.equal(r2.data.data.user.username, "pragnesh");
});

test("4 & 5. Employee login using username and email (jaynil)", async () => {
  const r1 = await request("/auth/login", {
    method: "POST",
    body: { identifier: "jaynil", password: "Password@123" },
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.data.user.role, 2);

  const r2 = await request("/auth/login", {
    method: "POST",
    body: { identifier: "jaynil@shraddhasurveying.com", password: "Password@123" },
  });
  assert.equal(r2.status, 200);
  assert.equal(r2.data.data.user.username, "jaynil");
});

test("6. Second employee login (karansinh username & email)", async () => {
  const r1 = await request("/auth/login", {
    method: "POST",
    body: { identifier: "karansinh", password: "Password@123" },
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.data.user.role, 2);

  const r2 = await request("/auth/login", {
    method: "POST",
    body: { identifier: "karansinh@shraddhasurveying.com", password: "Password@123" },
  });
  assert.equal(r2.status, 200);
  assert.equal(r2.data.data.user.username, "karansinh");
});

test("7-9. Incorrect password, unknown username, unknown email return generic 401", async () => {
  const badPw = await request("/auth/login", {
    method: "POST",
    body: { identifier: "anish", password: "wrongpassword" },
  });
  assert.equal(badPw.status, 401);
  assert.equal(badPw.data.message, "Invalid credentials");

  const badUser = await request("/auth/login", {
    method: "POST",
    body: { identifier: "unknown_user_999", password: "Password@123" },
  });
  assert.equal(badUser.status, 401);
  assert.equal(badUser.data.message, "Invalid credentials");

  const badEmail = await request("/auth/login", {
    method: "POST",
    body: { identifier: "nobody@shraddhasurveying.com", password: "Password@123" },
  });
  assert.equal(badEmail.status, 401);
  assert.equal(badEmail.data.message, "Invalid credentials");
});

test("10-11. Empty username/email or empty password return 400", async () => {
  const emptyId = await request("/auth/login", {
    method: "POST",
    body: { identifier: "   ", password: "anish123" },
  });
  assert.equal(emptyId.status, 400);

  const emptyPw = await request("/auth/login", {
    method: "POST",
    body: { identifier: "anish", password: "" },
  });
  assert.equal(emptyPw.status, 400);
});

test("12-13. Leading/trailing whitespace and uppercase email handling", async () => {
  const res = await request("/auth/login", {
    method: "POST",
    body: { identifier: "  ANISH@SHRADDHASURVEYING.COM  ", password: "anish123" },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.data.user.username, "anish");
});

test("14-16. /auth/me authenticated, unauthenticated, invalid & expired token", async () => {
  const unauth = await request("/auth/me");
  assert.equal(unauth.status, 401);

  const invalid = await request("/auth/me", {
    cookie: "ssgs_token=invalid.jwt.token",
  });
  assert.equal(invalid.status, 401);

  const expiredToken = jwt.sign({ sub: "6b1d4718ad3f866ee0b90990", role: 1 }, env.jwtSecret, {
    expiresIn: "-10s",
  });
  const expired = await request("/auth/me", {
    cookie: `ssgs_token=${expiredToken}`,
  });
  assert.equal(expired.status, 401);

  const loginRes = await request("/auth/login", {
    method: "POST",
    body: { identifier: "anish@shraddhasurveying.com", password: "anish123" },
  });
  const me = await request("/auth/me", { cookie: loginRes.cookie });
  assert.equal(me.status, 200);
  assert.equal(me.data.data.user.username, "anish");
  assert.equal(me.data.data.user.passwordHash, undefined);
});

test("17. Role-based access control (Owner 200 vs Employee 403 on /users)", async () => {
  const ownerLogin = await request("/auth/login", {
    method: "POST",
    body: { identifier: "anish", password: "anish123" },
  });
  const ownerUsers = await request("/users", { cookie: ownerLogin.cookie });
  assert.equal(ownerUsers.status, 200);

  const empLogin = await request("/auth/login", {
    method: "POST",
    body: { identifier: "karansinh", password: "Password@123" },
  });
  const empUsers = await request("/users", { cookie: empLogin.cookie });
  assert.equal(empUsers.status, 403);
});
