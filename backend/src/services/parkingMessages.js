const ParkingAssignment = require("../models/ParkingAssignment");
const { notificationCycle, societyDay, formatCycleDate } = require("./cycleSelection");
const { visibleAssignments, realAssignmentFilter } = require("./assignmentVisibility");
const { isTestSlot } = require("./siddhaParking");
const { ApiError } = require("../middleware/apiErrors");

function mobileNumber(input) {
  if (typeof input !== "string" || input.length > 32) return null;
  const value = input.trim().replace(/[ ()-]/g, "");
  const local = /^(?:0|\+?91)?([6-9]\d{9})$/.exec(value);
  if (local) return "91" + local[1];
  return /^\+(?!91)[1-9]\d{7,14}$/.test(value) ? value.slice(1) : null;
}

function recipients(row, period, planned) {
  const { flatId: flat, vehicleId: car, slotId: slot } = row;
  if (isTestSlot(row) || isTestSlot(slot)) return [];
  const label = 'Flat ' + row.flatNumber + ' · ' + row.vehicleNumber + ' · ' + row.slotNumber;
  if (!flat?.isActive || !car?.isActive || !slot?.isActive || String(car.flatId) !== String(flat._id) ||
      flat.flatNumber !== row.flatNumber || car.vehicleNumber !== row.vehicleNumber || slot.slotNumber !== row.slotNumber) {
    return [{ id: String(row._id), label, issue: "Check the published allocation against the current records." }];
  }
  const message = [
    "Siddha-A · " + (planned ? "Published parking plan (pending activation)" : "Current parking allocation"),
    "Flat: " + row.flatNumber, "Vehicle: " + row.vehicleNumber, "Parking: " + row.slotNumber,
    "Period: " + period, "Please contact the society administrator about any discrepancy.",
  ].join("\n");
  const owner = mobileNumber(flat.contactNumber);
  // A blank vehicle contact follows the flat, including later number changes.
  // A malformed explicit override must remain visible for correction.
  const driver = car.ownerPhone ? mobileNumber(car.ownerPhone) : owner;
  const contacts = !car.ownerPhone || (owner && owner === driver) ? [["Flat and vehicle owner", owner]] :
    [["Flat owner", owner], ["Vehicle owner", driver]];
  return contacts.map(([role, phone]) => ({
    id: row._id + ":" + role, label, role,
    ...(phone ? { phone, message } : { issue: "Missing or invalid number. Update " + (role === "Vehicle owner" ? "Vehicles." : "Flats.") }),
  }));
}

async function parkingMessages(cycleId) {
  const cycle = await notificationCycle(cycleId);
  const planned = cycle.status === "PLANNED";
  const filter = visibleAssignments(cycle);
  if (!(planned ? cycle.latestPublicationId : cycle.activePublicationId) || cycle.endDate < societyDay()) {
    throw new ApiError(409, "Choose a published, unexpired cycle.");
  }
  const rows = await ParkingAssignment.find({ ...filter, ...await realAssignmentFilter(), assignmentStatus: "ACTIVE" })
    .populate("flatId", "flatNumber contactNumber isActive")
    .populate("vehicleId", "flatId vehicleNumber ownerPhone isActive")
    .populate("slotId", "slotNumber position isActive")
    .sort({ flatNumber: 1, _id: 1 }).lean();
  const period = formatCycleDate(cycle.startDate) + " – " + formatCycleDate(cycle.endDate);
  return { success: true, publicationId: filter.publicationId, period, rows: rows.flatMap(row => recipients(row, period, planned)) };
}

module.exports = { mobileNumber, recipients, parkingMessages };
