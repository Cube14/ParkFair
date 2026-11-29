const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { test } = require("node:test");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

Object.assign(process.env, { NODE_ENV: "test", JWT_SECRET: randomUUID(),
  WHATSAPP_ENABLED: "false", WHATSAPP_SEND_APPROVED: "false" });

const app = require("../src/app");
const { capacityFeasibility } = require("../src/services/fairnessCapacity");
const { analyzeHistory } = require("../src/services/fairnessHistory");
const { layoutRecords } = require("../src/services/siddhaParking");
const { societyDay } = require("../src/services/cycleSelection");
const Flat = require("../src/models/Flat");
const User = require("../src/models/User");
const Vehicle = require("../src/models/Vehicle");
const Slot = require("../src/models/ParkingSlot");
const Cycle = require("../src/models/ParkingCycle");
const Assignment = require("../src/models/ParkingAssignment");
const Rotation = require("../src/models/Rotation");
const Allocation = require("../src/models/Allocation");
const CreditLedger = require("../src/models/CreditLedger");
const { AllocationDraft, AllocationPublication, AdminAudit } = require("../src/models/AllocationWorkflow");
const { setSiddhaInventory } = require("../src/services/siddhaInventory");

test("capacity counts respect size, flex exclusivity, inactive addresses and test inventory", () => {
  const slots = layoutRecords();
  const full = capacityFeasibility(slots, { small: 12, big: 4 });
  assert.deepEqual(full.designMaximum, { covered: 12, outdoor: 4, total: 16 });
  assert.deepEqual(full.activeMaximum, full.designMaximum);
  assert.deepEqual(full.allBig, { covered: 8, total: 12 });
  assert.equal(full.maximumParked, 16);
  assert.equal(full.maximumCovered, 12);
  assert.equal(full.shortfall, 0);

  const mixed = capacityFeasibility(slots, { small: 2, big: 13 });
  assert.equal(mixed.status, "INSUFFICIENT_CAPACITY");
  assert.equal(mixed.maximumParked, 13);
  assert.equal(mixed.shortfall, 2);

  const flex = slots.filter(slot => slot.physicalSlotNumber === "SLOT 1" || slot.slotNumber === "OUT-5");
  assert.equal(capacityFeasibility(flex, { small: 2, big: 1 }).maximumParked, 2);
  assert.equal(capacityFeasibility(flex, { small: 1, big: 1 }).maximumParked, 1);
  assert.equal(capacityFeasibility(flex, { small: 0, big: 1 }).maximumParked, 1);
  const partial = flex.map(slot => slot.slotNumber === "SLOT 1B" ? { ...slot, isActive: false } : slot);
  assert.deepEqual(capacityFeasibility(partial, { small: 2, big: 0 }).activeMaximum, { covered: 1, outdoor: 0, total: 1 });
  const disabled = flex.map(slot => ({ ...slot, isActive: false }));
  assert.equal(capacityFeasibility(disabled, { small: 1, big: 1 }).shortfall, 2);
  assert.equal(capacityFeasibility([{ slotNumber: "Old legacy bay" }], { small: 1, big: 0 }).status, "NO_MANAGED_INVENTORY");
});

const fixedNow = new Date("2026-11-29T19:00:00Z");
const fixedCycles = [
  { _id: "c1", status: "COMPLETED", startDate: "2026-11-20" },
  { _id: "c2", status: "ACTIVE", startDate: "2026-11-25" },
  { _id: "c3", status: "PLANNED", startDate: "2026-12-06" },
];
const publication = (_id, cycleId, sequence, startDate, endDate, activatedAt, rowCount = 1) =>
  ({ _id, cycleId, sequence, startDate, endDate, activatedAt, rowCount });
const row = (_id, cycleId, publicationId, extra = {}) => ({
  _id, cycleId, publicationId, flatId: "flat-a", vehicleId: "car-a", slotId: "slot-1a",
  slotNumber: "SLOT 1A", slotPosition: "A", physicalSlotNumber: "SLOT 1", parkingType: "INSIDE", ...extra,
});
const outside = { parkingType: "OUTSIDE", slotNumber: "OUT-1", slotId: "out-1", physicalSlotNumber: "OUT-1", slotPosition: "SINGLE" };

test("effective intervals use IST, variable duration, clipping and explicit history gaps", () => {
  const publications = [
    publication("p1", "c1", 1, "2026-11-20", "2026-11-24", "2026-11-19T19:00:00Z", 2),
    publication("unused", "c1", 2, "2026-11-20", "2026-11-24"),
    { ...publication("p2", "c1", 3, "2026-11-20", "2026-11-24", "2026-11-22T19:00:00Z"),
      exclusions: [{ flatNumber: "902", reason: "Documented exclusion" }] },
    publication("p3", "c2", 1, "2026-11-25", "2026-12-03", "2026-11-26T19:00:00Z"),
    publication("future", "c3", 1, "2026-12-06", "2026-12-10", "2026-12-06T08:00:00Z"),
  ];
  const rows = [row("a1", "c1", "p1"), row("a2", "c1", "p1"), row("no", "c1", "unused", outside),
    row("b1", "c1", "p2", outside), row("c1", "c2", "p3"),
    row("test", "c2", "p3", { ...outside, slotNumber: "out-5", flatId: "test" }), row("future", "c3", "future")];
  const input = { cycles: fixedCycles, publications, rows, completions: [],
    flats: [{ _id: "flat-a" }, { _id: "flat-b" }], now: fixedNow };
  const result = analyzeHistory(input);
  const [known, missing] = result.history;
  assert.deepEqual(result.window, { from: "2026-11-20", through: "2026-11-30", days: 11 });
  assert.equal(known.verifiedCoveredDays, 7);
  assert.equal(known.verifiedOutdoorDays, 2);
  assert.equal(known.lastOutdoorAssignment.from, "2026-11-23");
  assert.equal(known.lastCoveredAssignment.through, "2026-11-30");
  assert.deepEqual(known.missingPeriods, [{ from: "2026-11-25", through: "2026-11-26", days: 2 }]);
  assert.equal(known.status, "PARTIAL");
  assert.equal(missing.status, "MISSING");
  assert.equal(missing.unverifiedDays, 11);
  assert.equal(result.recordedExclusions[0].days, 2);
  assert.deepEqual(result.issues.map(issue => issue.code), ["DUPLICATE_ASSIGNMENT"]);
  assert.deepEqual(analyzeHistory({ ...input, rows: [...rows].reverse(), publications: [...publications].reverse() }), result);
  const narrowed = analyzeHistory({ ...input, from: "2026-11-22", through: "2026-11-27" }).history[0];
  assert.equal(narrowed.verifiedCoveredDays, 2);
  assert.equal(narrowed.verifiedOutdoorDays, 2);
});

test("same-day correction has one verified address and overlapping incompatible evidence is withheld", () => {
  const cycles = [...fixedCycles, { _id: "c4", status: "COMPLETED", startDate: "2026-11-24" }];
  const publications = [
    publication("p1", "c1", 1, "2026-11-20", "2026-11-24", "2026-11-19T19:00:00Z"),
    publication("p2", "c1", 2, "2026-11-20", "2026-11-24", "2026-11-23T01:00:00Z"),
    publication("p3", "c1", 3, "2026-11-20", "2026-11-24", "2026-11-23T08:00:00Z"),
    publication("p4", "c4", 1, "2026-11-24", "2026-11-28", "2026-11-24T08:00:00Z"),
  ];
  const result = analyzeHistory({ cycles, publications, from: "2026-11-20", through: "2026-11-28", now: fixedNow,
    completions: [{ entityId: "c4", createdAt: "2026-11-25T08:00:00Z" }], flats: [],
    rows: [row("a", "c1", "p1"), row("b", "c1", "p2", outside), row("c", "c1", "p3"),
      row("d", "c4", "p4", { flatId: "flat-b", vehicleId: "car-b", slotId: "slot-1", slotNumber: "SLOT 1", slotPosition: "FULL" })] });
  assert.equal(result.history[0].verifiedCoveredDays, 4);
  assert.equal(result.history[0].verifiedOutdoorDays, 0);
  assert.equal(result.history[1].verifiedCoveredDays, 1);
  assert.equal(result.history[1].lastCoveredAssignment.through, "2026-11-25");
  assert.deepEqual(result.issues.map(issue => issue.code), ["OVERLAPPING_EFFECTIVE_CYCLES", "TANDEM_CONFLICT"]);
  assert.ok(result.issues.every(issue => issue.from === "2026-11-24"));
});

const port = process.env.PARKFAIR_TEST_MONGO_PORT;
test("administrator analysis is deterministic and leaves isolated fixture collections unchanged", { skip: !port }, async t => {
  assert.match(port, /^\d{1,5}$/);
  const db = "parkfair_test_7a_" + randomUUID().replaceAll("-", "");
  await mongoose.connect(`mongodb://127.0.0.1:${port}/${db}?directConnection=true`, { monitorCommands: true });
  t.after(() => mongoose.disconnect());
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  await setSiddhaInventory(true);
  const [flat, empty] = await Flat.create([{ flatNumber: "710" }, { flatNumber: "711" }]);
  const [admin, resident] = await User.create([
    { username: "phase7a-admin", password: "synthetic", role: "ADMIN" },
    { username: "phase7a-resident", password: "synthetic", role: "RESIDENT", flatId: flat._id },
    { username: "phase7a-disabled", password: "synthetic", role: "RESIDENT", flatId: empty._id, isActive: false },
  ]);
  const [car, bigCar] = await Vehicle.create([
    { flatId: flat._id, vehicleNumber: "QA-7A-A", size: "SMALL" },
    { flatId: empty._id, vehicleNumber: "QA-7A-B", size: "BIG" },
    { flatId: empty._id, vehicleNumber: "QA-7A-UNCLASSIFIED" },
    { flatId: empty._id, vehicleNumber: "QA-7A-BIKE", vehicleType: "BIKE" },
  ]);
  const today = +societyDay();
  const day = offset => new Date(today + 86400000 * offset);
  const createCycle = (cycleName, status, start, end) =>
    Cycle.create({ cycleName, status, startDate: day(start), endDate: day(end), durationDays: end - start + 1 });
  const current = await createCycle("Effective", "ACTIVE", -6, 4);
  const old = await createCycle("Legacy", "COMPLETED", -12, -8);
  const future = await createCycle("Future", "PLANNED", 5, 10);
  const makePublication = async (cycle, sequence, activatedAt, rowCount = 1) => {
    const draft = await AllocationDraft.create({ cycleId: cycle._id, revision: 1, status: "PUBLISHED" });
    return AllocationPublication.create({ draftId: draft._id, cycleId: cycle._id, revision: 1, sequence,
      key: randomUUID(), actorId: admin._id, startDate: cycle.startDate, endDate: cycle.endDate, activatedAt, rowCount });
  };
  const initial = await makePublication(current, 1, day(-5));
  const skipped = await makePublication(current, 2);
  const corrected = await makePublication(current, 3, day(-2));
  const futurePub = await makePublication(future, 1);
  await Cycle.findByIdAndUpdate(current._id, { activePublicationId: corrected._id, latestPublicationId: corrected._id });
  const pair = async (cycle, pub, slotNumber, flatId = flat._id, vehicleId = car._id) => {
    const slot = await Slot.findOne({ slotNumber });
    return Assignment.create({ cycleId: cycle._id, flatId, vehicleId, slotId: slot._id, slotNumber,
      parkingType: slot.side === "OUTSIDE" ? "OUTSIDE" : "INSIDE",
      ...(slot.position !== "TEST" && { physicalSlotNumber: slot.physicalSlotNumber, slotPosition: slot.position }),
      ...(pub && { publicationId: pub._id }) });
  };
  await pair(current, initial, "SLOT 1A");
  await pair(current, skipped, "SLOT 2", empty._id, bigCar._id);
  await pair(current, corrected, "OUT-2");
  await pair(future, futurePub, "SLOT 2", empty._id, bigCar._id);
  await pair(old, null, "SLOT 1A");
  await pair(old, null, "OUT-5", empty._id, bigCar._id);
  await AllocationDraft.create({ cycleId: current._id, revision: 1, status: "DRAFT" });
  const rotation = await Rotation.create({ rotationNumber: 1, startDate: old.startDate, endDate: old.endDate });
  const legacyRow = { rotationId: rotation._id, flatId: flat._id, vehicleId: car._id,
    parkingType: "OUTSIDE", startDate: old.startDate, endDate: old.endDate };
  await Allocation.create([legacyRow, legacyRow]);
  await Allocation.collection.insertOne({ ...legacyRow, endDate: null });
  await CreditLedger.create({ flatId: flat._id, insideRotations: 2, outsideRotations: 1, balanceScore: 7 });
  await AdminAudit.create({ actorId: admin._id, entityId: current._id, action: "CYCLE_ACTIVATED" });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const token = account => jwt.sign({ id: account.id }, process.env.JWT_SECRET, { expiresIn: "10m" });
  const endpoint = `http://127.0.0.1:${server.address().port}/api/allocations/fairness-analysis`;
  const through = day(0).toISOString().slice(0, 10);
  const query = `?through=${through}&small=2&big=13`;
  const request = (account, search = query) =>
    fetch(endpoint + search, { headers: account ? { Authorization: "Bearer " + token(account) } : {} });
  const models = Object.values(mongoose.models);
  const snapshot = () => Promise.all(models.map(model => model.find().sort("_id").lean()));
  const before = await snapshot();
  const writes = [];
  function record(event) {
    if (["insert", "update", "delete", "findAndModify", "bulkWrite"].includes(event.commandName)) writes.push(event.commandName);
  }
  mongoose.connection.getClient().on("commandStarted", record);
  try {
    assert.equal((await request()).status, 401);
    assert.equal((await request(resident)).status, 403);
    assert.equal((await request(admin, "?small=3")).status, 400);
    assert.equal((await request(admin, "?through=2999-01-01")).status, 400);
    assert.equal((await request(admin, "?from=2026-02-30")).status, 400);
    const response = await request(admin);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const { data } = await response.json();
    assert.deepEqual((await (await request(admin)).json()).data, data);
    const known = data.flats.find(entry => entry.flatId === flat.id);
    const missing = data.flats.find(entry => entry.flatId === empty.id);
    assert.equal(known.verifiedCoveredDays, 3);
    assert.equal(known.verifiedOutdoorDays, 3);
    assert.equal(known.lastOutdoorAssignment.slotNumber, "OUT-2");
    assert.equal(known.status, "PARTIAL");
    assert.equal(missing.status, "MISSING");
    assert.equal(missing.lastCoveredAssignment, null);
    assert.equal(missing.currentRegistration.vehicles[0].size, "BIG");
    assert.deepEqual(data.feasibility.registeredMix.demand, { small: 1, big: 1 }, "disabled login is independent of technical demand");
    assert.deepEqual(data.feasibility.incompatibleVehicles.map(entry => entry.code), ["VEHICLE_SIZE_REQUIRED", "UNSUPPORTED_VEHICLE_TYPE"]);
    assert.equal(data.feasibility.requestedMix.shortfall, 2);
    assert.equal(data.legacy.physicalRows, 1);
    assert.equal(data.legacy.typeDifferences, 2);
    assert.equal(data.legacy.duplicateRotationRows, 1);
    assert.equal(data.legacy.invalidPeriods, 1);
    assert.equal(data.legacy.inconsistentLegacyScores, 1);
    assert.equal(data.policy.entitlement, null);
    assert.equal(data.policy.deficit, null);
    assert.equal(data.policy.ranking, null);
    assert.ok(!JSON.stringify(data).includes("OUT-5"));
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(writes, []);
  } finally {
    mongoose.connection.getClient().off("commandStarted", record);
  }
});
