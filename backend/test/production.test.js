const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { mkdtemp, writeFile, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const validateEnv = require("../src/config/env");

const env = {
  NODE_ENV: "production",
  JWT_SECRET: randomUUID(),
  MONGODB_URI: "mongodb+srv://cluster.example.net/parkfair_pilot",
  WEB_ORIGINS: "https://parkfair.example.net",
  TRUST_PROXY_HOPS: "1",
  PORT: "10000",
};

test("production config requires verified Mongo TLS, secure web origins and disabled development controls", () => {
  assert.equal(validateEnv(env), 10000);
  assert.throws(() => validateEnv({ ...env, WEB_ORIGINS: "" }), /WEB_ORIGINS/);
  assert.throws(() => validateEnv({ ...env, WEB_ORIGINS: "http://parkfair.example.net" }), /WEB_ORIGINS/);
  for (const options of ["tls=false", "tlsInsecure=true", "tlsAllowInvalidHostnames=true", "tlsAllowInvalidCertificates=true"]) {
    assert.throws(() => validateEnv({ ...env, MONGODB_URI: env.MONGODB_URI + "?" + options }), /MONGODB_URI/);
  }
  assert.throws(() => validateEnv({ ...env, MONGODB_URI: "mongodb://db.example.net/parkfair_pilot" }), /MONGODB_URI/);
  assert.throws(() => validateEnv({ ...env, MONGODB_URI: "mongodb+srv://db.example.net" }), /MONGODB_URI/);
  assert.throws(() => validateEnv({ ...env, ENABLE_DEV_RESETS: "true" }), /ENABLE_DEV_RESETS/);
  assert.throws(() => validateEnv({ ...env, WHATSAPP_SEND_APPROVED: "true" }), /WHATSAPP_SEND_APPROVED/);
  assert.throws(() => validateEnv({ ...env, NODE_TLS_REJECT_UNAUTHORIZED: "0" }), /NODE_TLS_REJECT_UNAUTHORIZED/);
  assert.throws(() => validateEnv({ ...env, TRUST_PROXY_HOPS: "true" }), /TRUST_PROXY_HOPS/);
});

test("production serves the SPA without masking API errors and rate limits through one trusted hop", async t => {
  const folder = await mkdtemp(join(tmpdir(), "parkfair-web-test-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFile(join(folder, "index.html"), "<!doctype html><title>ParkFair</title>");
  Object.assign(process.env, env, { PARKFAIR_WEB_ROOT: folder });
  const app = require("../src/app");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(base + "/resident/parking");
  assert.equal(page.headers.get("x-content-type-options"), "nosniff");
  assert.equal(page.headers.get("cache-control"), "no-cache");
  assert.match(await page.text(), /<title>ParkFair<\/title>/);
  assert.equal((await fetch(base + "/missing.js")).status, 404);
  const missingApi = await fetch(base + "/api/missing");
  assert.equal(missingApi.status, 404);
  assert.match(missingApi.headers.get("content-type"), /application\/json/);
  assert.equal(missingApi.headers.get("cache-control"), "no-store");
  assert.equal((await fetch(base + "/api/health/ready")).status, 503);

  const login = headers => fetch(base + "/api/auth/login", { method: "POST", headers });
  assert.equal((await login({})).status, 403);
  assert.equal((await login({ "X-ParkFair-Session": "web", Origin: "https://unapproved.example.net" })).status, 403);
  for (let attempt = 1; attempt <= 20; attempt++) {
    const response = await login({ "X-ParkFair-Session": "native", "X-Forwarded-For": `192.0.2.${attempt}, 198.51.100.5` });
    assert.equal(response.status, 400);
  }
  assert.equal((await login({ "X-ParkFair-Session": "native", "X-Forwarded-For": "203.0.113.1, 198.51.100.5" })).status, 429);
  assert.equal((await login({ "X-ParkFair-Session": "native", "X-Forwarded-For": "198.51.100.6" })).status, 400);
});
