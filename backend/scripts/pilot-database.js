const { connection, disconnect, models } = require("mongoose");
const bcrypt = require("bcryptjs");
const { productionMongoOptions } = require("../src/config/env");
const connect = require("../src/config/db");

async function main() {
  const [mode] = process.argv.slice(2);
  if (process.argv.length !== 3 || !["--verify", "--apply"].includes(mode) || process.env.NODE_ENV !== "production" ||
      process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new Error("Use production settings and explicitly choose --verify or --apply.");
  }
  if (productionMongoOptions(process.env.MONGODB_URI).dbName !== "parkfair_pilot") {
    throw new Error("The pilot command requires the dedicated parkfair_pilot database.");
  }
  require("../src/app"); // Load the same schemas used by the server.
  await connect();
  const hello = await connection.db.command({ hello: 1 });
  if (!hello.isWritablePrimary || (!hello.setName && hello.msg !== "isdbgrid")) {
    throw new Error("A writable replica set or sharded cluster is required.");
  }
  const { User, ParkingSlot, Flat, Vehicle, ParkingCycle, ParkingAssignment, AllocationPublication } = models;
  const read = await connection.startSession();
  try {
    await read.withTransaction(async () => { await User.exists({ role: "ADMIN" }).session(read); },
      { readConcern: { level: "snapshot" } });
  } finally {
    await read.endSession();
  }
  if (mode === "--verify") return console.log("Pilot TLS connection and read transaction verified.");

  const username = process.env.BOOTSTRAP_ADMIN_USERNAME?.trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!username || username.length > 128 || typeof password !== "string" ||
      password.length < 16 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Set a valid bootstrap administrator name and password.");
  }
  const { DOMAIN, layoutRecords } = require("../src/services/siddhaParking");
  const { setSiddhaInventory } = require("../src/services/siddhaInventory");
  const { parkingWrite } = require("../src/services/parkingWrite");
  async function initialized(session = null) {
    const admin = await User.findOne({ role: "ADMIN" }).select("username isActive").session(session).lean();
    if (!admin) return false;
    const addressCount = await ParkingSlot.countDocuments({ domain: DOMAIN }).session(session);
    if (admin.username !== username || admin.isActive === false || addressCount !== layoutRecords().length) {
      throw new Error("Existing pilot state needs manual review before bootstrap.");
    }
    return true;
  }
  if (await initialized()) return console.log("Pilot administrator and inventory already initialized.");
  const passwordHash = await bcrypt.hash(password, 12);
  for (const model of Object.values(models)) {
    await model.createCollection();
    await model.createIndexes();
  }
  await parkingWrite(async session => {
    if (await initialized(session)) return;
    for (const model of [User, Flat, Vehicle, ParkingCycle, ParkingAssignment, AllocationPublication, ParkingSlot]) {
      if (await model.exists({}).session(session)) throw new Error("Use a new empty pilot database for first bootstrap.");
    }
    await setSiddhaInventory(true, session);
    await User.create([{ username, password: passwordHash, role: "ADMIN" }], { session });
  });
  console.log("Pilot administrator and Siddha-A inventory initialized.");
}

main().catch(error => {
  // Give operators a troubleshooting category without echoing the URI or credentials.
  const recognized = [
    "Use production settings and explicitly choose --verify or --apply.",
    "MONGODB_URI must select an explicit database and use verified TLS.",
    "The pilot command requires the dedicated parkfair_pilot database.",
    "A writable replica set or sharded cluster is required.",
    "Set a valid bootstrap administrator name and password.",
    "Existing pilot state needs manual review before bootstrap.",
    "Use a new empty pilot database for first bootstrap.",
  ];
  console.error(recognized.includes(error.message) ? error.message : `Pilot database command failed (${error.name}).`);
  process.exitCode = 1;
}).finally(() => disconnect());
