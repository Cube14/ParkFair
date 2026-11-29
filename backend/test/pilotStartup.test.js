const assert = require("node:assert/strict");
const test = require("node:test");
const pilotStartup = require("../src/config/pilotStartup");
const { pilotFailure } = require("../scripts/pilot-database");

const host = "pilot.example.mongodb.net";
const uri = (user, { cluster = host, db = "parkfair_pilot", query = "" } = {}) =>
  `mongodb+srv://${user}:test-only@${cluster}/${db}${query}`;
const finalized = {
  NODE_ENV: "production",
  RENDER: "true",
  MONGODB_URI: uri("runtime"),
  PARKFAIR_PILOT_ATLAS_HOST: host,
  PARKFAIR_PILOT_BOOTSTRAP: "false",
  PARKFAIR_PILOT_FINALIZED: "true",
};
const bootstrap = {
  ...finalized,
  PARKFAIR_PILOT_BOOTSTRAP: "true",
  PARKFAIR_PILOT_FINALIZED: "false",
  PARKFAIR_BOOTSTRAP_MONGODB_URI: uri("temporary"),
  BOOTSTRAP_ADMIN_USERNAME: "owner",
  BOOTSTRAP_ADMIN_PASSWORD: "test-only-admin-value",
};

test("normal development startup remains independent of hosted pilot flags", () => {
  assert.equal(pilotStartup({ NODE_ENV: "development" }), null);
});

test("hosted runtime requires finalization and deletion of all bootstrap secrets", () => {
  assert.deepEqual(pilotStartup(finalized), { mode: "runtime" });
  assert.throws(() => pilotStartup({ ...finalized, PARKFAIR_PILOT_FINALIZED: "false" }), /closed/);
  for (const key of ["PARKFAIR_BOOTSTRAP_MONGODB_URI", "BOOTSTRAP_ADMIN_USERNAME", "BOOTSTRAP_ADMIN_PASSWORD"]) {
    assert.throws(() => pilotStartup({ ...finalized, [key]: "" }), /closed/);
  }
});

test("bootstrap requires explicit opt-in, separate users and owner credentials", () => {
  assert.equal(pilotStartup(bootstrap).mode, "bootstrap");
  assert.throws(() => pilotStartup({ ...bootstrap, PARKFAIR_PILOT_BOOTSTRAP: "yes" }), /flags/);
  assert.throws(() => pilotStartup({ ...bootstrap, PARKFAIR_PILOT_FINALIZED: "true" }), /finalized/);
  assert.throws(() => pilotStartup({ ...bootstrap, BOOTSTRAP_ADMIN_PASSWORD: "" }), /administrator credentials/);
  assert.throws(() => pilotStartup({ ...bootstrap, PARKFAIR_BOOTSTRAP_MONGODB_URI: uri("runtime") }), /separate/);
});

test("both hosted users must target the same pinned cluster and the dedicated pilot database with verified TLS", () => {
  for (const options of [
    { cluster: "original.example.mongodb.net" }, { db: "legacy" }, { db: "" },
    { query: "?tls=false" }, { query: "?tlsInsecure=true" },
    { query: "?tlsAllowInvalidCertificates=true" }, { query: "?tlsAllowInvalidHostnames=true" },
    { query: "?srvAllowedHostsSuffix=example.net" }, { query: "?srvServiceName=unexpected" },
  ]) {
    for (const [key, user] of [["MONGODB_URI", "runtime"], ["PARKFAIR_BOOTSTRAP_MONGODB_URI", "temporary"]]) {
      assert.throws(() => pilotStartup({ ...bootstrap, [key]: uri(user, options) }),
        { message: "Pilot MongoDB credentials must use verified Atlas SRV TLS, the pinned host and parkfair_pilot." });
    }
  }
  assert.throws(() => pilotStartup({ ...bootstrap, NODE_TLS_REJECT_UNAUTHORIZED: "0" }), /verified TLS/);
});

test("connection diagnostics expose only known codes and never driver messages or hostnames", () => {
  const selectionFailure = {
    name: "MongoServerSelectionError",
    message: "private driver diagnostics",
    reason: { servers: new Map([[host, { error: { cause: { code: "ERR_TLS_CERT_ALTNAME_INVALID" } } }]]) },
  };
  assert.equal(pilotFailure(selectionFailure), "Pilot database connection failed (ERR_TLS_CERT_ALTNAME_INVALID).");
  assert.equal(pilotFailure({ name: "MongoServerError", code: 18 }), "Pilot database authentication failed.");
  assert.equal(pilotFailure({ name: "MongoServerSelectionError", code: "unknown-code" }),
    "Pilot database command failed (MongoServerSelectionError).");
});
