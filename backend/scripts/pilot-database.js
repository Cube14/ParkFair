const { connection, disconnect, models } = require("mongoose");
const bcrypt = require("bcryptjs");
const { productionMongoOptions } = require("../src/config/env");
const connect = require("../src/config/db");
const { layoutRecords } = require("../src/services/siddhaParking");

const database = "parkfair_pilot";
const runtimeActions = ["find", "insert", "update", "remove"];
const bootstrapActions = [...runtimeActions, "createCollection", "createIndex", "listCollections", "listIndexes"];
const adminActions = ["anyAction", "createUser", "updateUser", "dropUser", "grantRole", "revokeRole", "createRole"];
class PilotDatabaseError extends Error {}

async function verifyPilotScope(actions) {
  const { authInfo } = await connection.db.command({ connectionStatus: 1, showPrivileges: true });
  const grants = authInfo?.authenticatedUserPrivileges ?? [];
  const databaseActions = new Set(grants.filter(({ resource }) => resource.collection === "").flatMap(grant => grant.actions));
  if (connection.name !== database || authInfo?.authenticatedUsers?.length !== 1 || !grants.length ||
      grants.some(({ resource, actions: granted }) => resource.db !== database || adminActions.some(action => granted.includes(action))) ||
      actions.some(action => !databaseActions.has(action))) {
    throw new PilotDatabaseError("The Atlas user must have database-scoped pilot permissions only.");
  }
}

async function verifyPilotRuntime() {
  await verifyPilotScope(runtimeActions);
  if (!await models.User.exists({ role: "ADMIN", isActive: true }) || !await hasApprovedInventory(null, false)) {
    throw new PilotDatabaseError("Pilot initialization must succeed before serving traffic.");
  }
}

async function hasApprovedInventory(session, initial = true) {
  const slots = await models.ParkingSlot.find().session(session).lean();
  const expected = layoutRecords();
  const byAddress = new Map(slots.map(slot => [slot.slotNumber, slot]));
  return (!initial || slots.length === expected.length) && expected.every(({ slotType = "STANDARD", isActive, ...record }) => {
    const slot = byAddress.get(record.slotNumber);
    return slot?.slotType === slotType &&
      (!initial || slot.isActive === isActive) &&
      Object.entries(record).every(([key, value]) => slot[key] === value) &&
      (record.slotNumber === record.physicalSlotNumber
        ? !slot.physicalSlotId
        : slot.physicalSlotId?.equals(byAddress.get(record.physicalSlotNumber)?._id));
  });
}

async function initialized(username, password, session = null) {
  const admins = await models.User.find({ role: "ADMIN" }).select("username isActive +password").limit(2).session(session).lean();
  if (!admins.length) return false;
  const [admin] = admins;
  if (admins.length !== 1 || admin.username !== username || !admin.isActive ||
      !await bcrypt.compare(password, admin.password ?? "") || !await hasApprovedInventory(session)) {
    throw new PilotDatabaseError("Existing pilot state needs manual review before bootstrap.");
  }
  return true;
}

function pilotCollections() {
  return connection.db.listCollections({}, { nameOnly: true }).toArray();
}

async function requireEmptyPilot(collections, session = null) {
  // The transactional fence can exist after an interrupted, uncommitted attempt.
  const fence = models.ParkingWriteFence.collection.name;
  for (const { name, type } of collections) {
    if (type === "collection" && name !== fence && !name.startsWith("system.") &&
        await connection.db.collection(name).findOne({}, { session: session ?? undefined, projection: { _id: 1 } })) {
      throw new PilotDatabaseError("Use a new empty pilot database for first bootstrap.");
    }
  }
}

async function applyPilot(username, password) {
  const { setSiddhaInventory } = require("../src/services/siddhaInventory");
  const { parkingWrite } = require("../src/services/parkingWrite");
  if (await initialized(username, password)) return false;
  await requireEmptyPilot(await pilotCollections());
  const passwordHash = await bcrypt.hash(password, 12);
  for (const model of Object.values(models)) {
    await model.createCollection();
    await model.createIndexes();
  }
  const collections = await pilotCollections();
  return parkingWrite(async session => {
    if (await initialized(username, password, session)) return false;
    await requireEmptyPilot(collections, session);
    await setSiddhaInventory(true, session);
    await models.User.create([{ username, password: passwordHash, role: "ADMIN" }], { session });
    return true;
  });
}

async function runPilotDatabase(mode, { uri, username, password, requireScopedUser = false }) {
  if (!["--verify", "--apply"].includes(mode) || process.env.NODE_ENV !== "production" ||
      process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new PilotDatabaseError("Use production settings and explicitly choose --verify or --apply.");
  }
  let options;
  try {
    options = productionMongoOptions(uri);
  } catch {
    throw new PilotDatabaseError("MONGODB_URI must select an explicit database and use verified TLS.");
  }
  if (options.dbName !== database) throw new PilotDatabaseError("The pilot command requires the dedicated parkfair_pilot database.");
  username = username?.trim();
  if (mode === "--apply" && (!username || username.length > 128 || typeof password !== "string" ||
      password.length < 16 || Buffer.byteLength(password, "utf8") > 72)) {
    throw new PilotDatabaseError("Set a valid bootstrap administrator name and password.");
  }
  require("../src/app"); // Load the same schemas used by the server.
  try {
    await connect(uri);
    const hello = await connection.db.command({ hello: 1 });
    if (!hello.isWritablePrimary || (!hello.setName && hello.msg !== "isdbgrid")) {
      throw new PilotDatabaseError("A writable replica set or sharded cluster is required.");
    }
    if (requireScopedUser) await verifyPilotScope(bootstrapActions);
    const read = await connection.startSession();
    try {
      await read.withTransaction(async () => { await models.User.exists({ role: "ADMIN" }).session(read); },
        { readConcern: { level: "snapshot" } });
    } finally {
      await read.endSession();
    }
    console.log("Pilot TLS connection and read transaction verified.");
    if (mode === "--apply") {
      console.log(await applyPilot(username, password) ? "Pilot administrator and Siddha-A inventory initialized."
        : "Pilot administrator and inventory already initialized.");
    }
  } finally {
    await disconnect();
  }
}

function pilotFailure(error) {
  if (error instanceof PilotDatabaseError) return error.message;
  const codes = new Set(["ENOTFOUND", "ENODATA", "ESERVFAIL", "ETIMEOUT", "ETIMEDOUT", "ECONNREFUSED", "ECONNRESET",
    "CERT_HAS_EXPIRED", "ERR_TLS_CERT_ALTNAME_INVALID", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "SELF_SIGNED_CERT_IN_CHAIN",
    "DEPTH_ZERO_SELF_SIGNED_CERT", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY"]);
  const failures = [error, ...[...(error?.reason?.servers?.values() ?? [])].map(server => server.error)];
  const reported = [...new Set(failures.flatMap(failure => [failure?.code, failure?.cause?.code]).filter(code => codes.has(code)))];
  if (reported.length) return `Pilot database connection failed (${reported.join(", ")}).`;
  if (failures.some(failure => [18, 8000].includes(failure?.code) || failure?.name === "MongoAuthenticationError")) {
    return "Pilot database authentication failed.";
  }
  const categories = ["MongoServerSelectionError", "MongoNetworkError", "MongoNetworkTimeoutError",
    "MongoServerError", "MongoParseError"];
  const category = categories.includes(error?.name) ? error.name : "StartupError";
  return `Pilot database command failed (${category}).`;
}

if (require.main === module) {
  void runPilotDatabase(process.argv.length === 3 ? process.argv[2] : undefined, {
    uri: process.env.MONGODB_URI,
    username: process.env.BOOTSTRAP_ADMIN_USERNAME,
    password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
  }).catch(error => {
    console.error(pilotFailure(error));
    process.exitCode = 1;
  });
}

module.exports = { runPilotDatabase, verifyPilotRuntime, pilotFailure };
