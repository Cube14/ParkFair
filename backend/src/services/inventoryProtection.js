const ParkingCycle = require("../models/ParkingCycle");
const ParkingAssignment = require("../models/ParkingAssignment");
const { societyDay } = require("./cycleSelection");

async function openClaims(reference, session) {
  const cycles = await ParkingCycle.find({ status: { $in: ["ACTIVE", "PLANNED"] },
    endDate: { $gte: societyDay() } }).select("status activePublicationId latestPublicationId").session(session).lean();
  if (!cycles.length) return { pending: [], assigned: [] };
  const publicationIds = cycles.flatMap(cycle => [cycle.activePublicationId, cycle.latestPublicationId].filter(Boolean));
  const pendingIds = new Set(cycles.filter(cycle => cycle.latestPublicationId &&
    String(cycle.latestPublicationId) !== String(cycle.activePublicationId)).map(cycle => String(cycle.latestPublicationId)));
  const legacyCycles = cycles.filter(cycle => !cycle.activePublicationId && (cycle.status === "ACTIVE" ||
    !cycle.latestPublicationId)).map(cycle => cycle._id);
  const rows = await ParkingAssignment.find({ ...reference, assignmentStatus: "ACTIVE", $or: [
    { publicationId: { $in: publicationIds } }, { cycleId: { $in: legacyCycles }, publicationId: { $exists: false } },
  ] }).populate("slotId").session(session).lean();
  return { pending: rows.filter(row => pendingIds.has(String(row.publicationId))), assigned: rows };
}

module.exports = { openClaims };
