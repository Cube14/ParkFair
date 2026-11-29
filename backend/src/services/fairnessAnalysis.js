const { connection } = require("mongoose");
const Flat = require("../models/Flat");
const Vehicle = require("../models/Vehicle");
const ParkingSlot = require("../models/ParkingSlot");
const ParkingCycle = require("../models/ParkingCycle");
const ParkingAssignment = require("../models/ParkingAssignment");
const { AllocationPublication, AdminAudit } = require("../models/AllocationWorkflow");
const { dayAfter, societyDay } = require("./cycleSelection");
const { realAssignmentFilter } = require("./assignmentVisibility");
const { compatibility, layoutRecords } = require("./siddhaParking");
const { reconcileLegacyFairness } = require("./fairnessReconciliation");
const { analyzeHistory } = require("./fairnessHistory");
const { capacityFeasibility } = require("./fairnessCapacity");

const standard = layoutRecords().find(slot => slot.position === "SINGLE");
const decisions = [
  "ROTATION_DURATION", "FLAT_OR_VEHICLE_ENTITLEMENT", "MULTIPLE_VEHICLES", "TANDEM_PAIRING",
  "ELIGIBILITY", "EXCEPTIONS", "TIE_BREAKING",
];

function registrations(flats, vehicles) {
  const byFlat = Map.groupBy(vehicles, vehicle => String(vehicle.flatId));
  const demand = { small: 0, big: 0 };
  const incompatibleVehicles = [];
  const classification = new Map();
  for (const flat of flats) {
    const flatId = String(flat._id);
    const current = (byFlat.get(flatId) ?? []).map(vehicle => {
      const active = vehicle.isActive !== false;
      const compatible = !compatibility(standard, vehicle, true);
      const code = vehicle.vehicleType !== "CAR" ? "UNSUPPORTED_VEHICLE_TYPE" : "VEHICLE_SIZE_REQUIRED";
      const entry = { vehicleId: String(vehicle._id), vehicleNumber: vehicle.vehicleNumber, vehicleType: vehicle.vehicleType ?? null,
        size: vehicle.size ?? null, active };
      // Registration demand is a physical scenario, independent of login access and entitlement.
      if (flat.isActive !== false && active) {
        if (compatible) demand[vehicle.size.toLowerCase()]++;
        else incompatibleVehicles.push({ flatId, ...entry, code });
      }
      return entry;
    });
    classification.set(flatId, { flatNumber: flat.flatNumber, active: flat.isActive !== false, vehicles: current });
  }
  return { classification, demand, incompatibleVehicles };
}

async function analyzeFairness({ from, through, mix, now = new Date() } = {}) {
  const cutoff = through ?? societyDay(now).toISOString().slice(0, 10);
  const session = await connection.startSession({ snapshot: true });
  try {
    const flats = await Flat.find().select("flatNumber isActive").sort("_id").session(session).lean();
    const vehicles = await Vehicle.find().select("flatId vehicleNumber vehicleType size isActive").sort("_id").session(session).lean();
    const slots = await ParkingSlot.find().sort("displayOrder _id").session(session).lean();
    const cycles = await ParkingCycle.find({ startDate: { $lt: dayAfter(new Date(cutoff)) } })
      .select("status startDate").sort("_id").session(session).lean();
    const publications = await AllocationPublication.find({
      startDate: { $lt: dayAfter(new Date(cutoff)) },
      activatedAt: { $lt: dayAfter(new Date(cutoff)), $lte: now },
    }).select("cycleId startDate endDate sequence activatedAt exclusions rowCount").sort("cycleId sequence _id").session(session).lean();
    const completions = await AdminAudit.find({ action: "CYCLE_COMPLETED", entityId: { $in: cycles.map(cycle => cycle._id) } })
      .select("entityId createdAt").session(session).lean();
    const rows = await ParkingAssignment.find({
      ...await realAssignmentFilter(session),
      publicationId: { $in: publications.map(pub => pub._id) },
      assignmentStatus: { $in: ["ACTIVE", "COMPLETED"] },
    }).select("cycleId publicationId flatId vehicleId slotId parkingType slotNumber physicalSlotNumber slotPosition vehicleSize")
      .sort("_id").session(session).lean();
    const legacy = await reconcileLegacyFairness({ session, from, through: cutoff, includeEvidence: true });
    const { classification, demand, incompatibleVehicles } = registrations(flats, vehicles);
    const { history, ...result } = analyzeHistory({ cycles, publications, completions, rows, flats, now, from, through: cutoff });
    return {
      ...result,
      flats: history.map(item => ({ ...item, currentRegistration: classification.get(item.flatId) ?? null })),
      legacy,
      feasibility: {
        registeredMix: capacityFeasibility(slots, demand),
        requestedMix: mix ? capacityFeasibility(slots, mix) : null,
        incompatibleVehicles,
      },
      policy: { status: "PENDING_OWNER_APPROVAL", entitlement: null, deficit: null, ranking: null, decisions },
    };
  } finally {
    await session.endSession();
  }
}

module.exports = { analyzeFairness };
