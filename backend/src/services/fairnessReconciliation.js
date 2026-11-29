const ParkingCycle = require("../models/ParkingCycle");
const ParkingAssignment = require("../models/ParkingAssignment");
const Rotation = require("../models/Rotation");
const Allocation = require("../models/Allocation");
const CreditLedger = require("../models/CreditLedger");
const { realAssignmentFilter } = require("./assignmentVisibility");
const { dayAfter, societyDay } = require("./cycleSelection");
const { isTestSlot } = require("./siddhaParking");

function identity(row) {
  return `${row.flatId}:${row.vehicleId}`;
}

function day(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function key(row, start, end) {
  return `${identity(row)}:${day(start)}:${day(end)}`;
}

const validPeriod = ({ startDate, endDate }) =>
  startDate instanceof Date && endDate instanceof Date && startDate <= endDate;

async function reconcileLegacyFairness({ session = null, from, through, includeEvidence = false } = {}) {
  const range = {
    ...(from && { endDate: { $gte: new Date(from) } }),
    ...(through && { startDate: { $lt: dayAfter(new Date(through)) } }),
  };
  const cycleScope = includeEvidence ? { $or: [
    { status: { $in: ["ACTIVE", "COMPLETED"] }, activePublicationId: { $exists: false } },
    ...(through ? [{ legacySupersededAt: { $lt: dayAfter(new Date(through)) } }] : []),
  ] } : { status: "COMPLETED", activePublicationId: { $exists: false } };
  const candidates = await ParkingCycle.find({
    ...range, ...cycleScope,
  }).select("startDate endDate activePublicationId legacySupersededAt").session(session).lean();
  const cycles = candidates.filter(cycle => validPeriod(cycle) && (!through || !cycle.activePublicationId ||
    (cycle.legacySupersededAt && day(societyDay(cycle.legacySupersededAt)) <= through)));
  const byCycle = new Map(cycles.map((cycle) => [String(cycle._id), cycle]));
  const physical = (await ParkingAssignment.find({
    ...await realAssignmentFilter(session),
    cycleId: { $in: cycles.map((cycle) => cycle._id) }, publicationId: { $exists: false },
    assignmentStatus: { $in: ["ACTIVE", "COMPLETED"] },
  }).select("cycleId flatId vehicleId parkingType slotNumber").session(session).lean()).filter(row => !isTestSlot(row));
  const rotationRows = await Allocation.find(range).select("rotationId flatId vehicleId parkingType startDate endDate").session(session).lean();
  const fairness = rotationRows.filter(validPeriod);
  const ledgers = await CreditLedger.find().select("flatId balanceScore insideRotations outsideRotations").session(session).lean();
  const rotations = await Rotation.find(range).select("_id").session(session).lean();
  const knownRotations = new Set(rotations.map((rotation) => String(rotation._id)));
  const byAssignment = new Map();
  for (const row of physical) {
    const cycle = byCycle.get(String(row.cycleId));
    const assignmentKey = key(row, cycle.startDate, cycle.endDate);
    const group = byAssignment.get(assignmentKey) ?? [];
    group.push(row.parkingType);
    byAssignment.set(assignmentKey, group);
  }

  const matched = new Set();
  let equivalent = 0;
  let typeDifferences = 0;
  let unlinkedFairnessRows = 0;
  let ambiguousFairnessRows = 0;
  for (const row of fairness) {
    const assignmentKey = key(row, row.startDate, row.endDate);
    const physicalTypes = byAssignment.get(assignmentKey) ?? [];
    if (!knownRotations.has(String(row.rotationId)) || !physicalTypes.length) unlinkedFairnessRows++;
    else if (physicalTypes.length > 1) ambiguousFairnessRows++;
    else {
      matched.add(assignmentKey);
      if (physicalTypes[0] === row.parkingType) equivalent++;
      else typeDifferences++;
    }
  }

  const result = {
    physicalRows: physical.length, fairnessRows: fairness.length, equivalent, typeDifferences,
    unlinkedFairnessRows, ambiguousFairnessRows,
    unmatchedPhysicalRows: [...byAssignment].reduce((count, [id, records]) =>
      count + (matched.has(id) ? 0 : records.length), 0),
    ledgers: ledgers.length,
    inconsistentLegacyScores: ledgers.filter((row) =>
      row.balanceScore !== row.outsideRotations - row.insideRotations).length,
  };
  if (!includeEvidence) return result;
  const evidence = new Map();
  function track(row, source) {
    const flatId = String(row.flatId);
    const group = evidence.get(flatId) ?? { flatId, physicalRows: 0, rotationRows: 0, hasLedger: false };
    if (source === "hasLedger") group.hasLedger = true;
    else group[source]++;
    evidence.set(flatId, group);
  }
  for (const row of physical) track(row, "physicalRows");
  for (const row of fairness) track(row, "rotationRows");
  for (const row of ledgers) track(row, "hasLedger");
  const rotationKeys = fairness.map(row => key(row, row.startDate, row.endDate) + ":" + row.parkingType);
  return { ...result,
    duplicateRotationRows: rotationKeys.length - new Set(rotationKeys).size,
    ambiguousPhysicalGroups: [...byAssignment.values()].filter(group => group.length > 1).length,
    invalidPeriods: candidates.filter(cycle => !validPeriod(cycle)).length + rotationRows.length - fairness.length,
    flatEvidence: [...evidence.values()].sort((a, b) => a.flatId.localeCompare(b.flatId)) };
}

module.exports = { reconcileLegacyFairness };
