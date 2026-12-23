const ParkingAssignment = require("../models/ParkingAssignment");
const Allocation = require("../models/Allocation");
const Vehicle = require("../models/Vehicle");
const Flat = require("../models/Flat");
const { ApiError } = require("../middleware/apiErrors");
const { parkingWrite } = require("../services/parkingWrite");
const ParkingSlot = require("../models/ParkingSlot");
const { DOMAIN, compatibility } = require("../services/siddhaParking");
const { openClaims } = require("../services/inventoryProtection");

async function getAllVehicles(req, res) {
  const data = await Vehicle.find().select("+ownerPhone").populate("flatId", "flatNumber ownerName");
  res.json({ success: true, count: data.length, data });
}

async function createVehicle(req, res) {
  const data = await parkingWrite(async (session) => {
    if (!await Flat.exists({ _id: req.body.flatId }).session(session)) throw new ApiError(404, "Flat not found.");
    if ((req.body.vehicleType ?? "CAR") === "CAR" && !req.body.size &&
        await ParkingSlot.exists({ domain: DOMAIN, isActive: true }).session(session)) {
      throw new ApiError(400, "Choose a Small or Big classification for this car.");
    }
    const [vehicle] = await Vehicle.create([req.body], { session });
    return vehicle;
  });
  res.status(201).json({ success: true, data });
}

async function hasHistory(vehicleId, session) {
  return await ParkingAssignment.exists({ vehicleId }).session(session) ||
    await Allocation.exists({ vehicleId }).session(session);
}

async function updateVehicle(req, res) {
  const data = await parkingWrite(async (session) => {
    const vehicle = await Vehicle.findById(req.params.id).session(session);
    if (!vehicle) throw new ApiError(404, "Vehicle not found.");
    const { flatId } = req.body;
    if (flatId && !vehicle.flatId?.equals(flatId)) {
      if (!Object.hasOwn(req.body, "ownerPhone")) vehicle.ownerPhone = "";
      if (!await Flat.exists({ _id: flatId }).session(session)) throw new ApiError(404, "Flat not found.");
      if (await hasHistory(vehicle._id, session)) throw new ApiError(409, "A vehicle with parking history cannot change flats.");
    }
    const before = { size: vehicle.size, type: vehicle.vehicleType, number: vehicle.vehicleNumber, active: vehicle.isActive };
    vehicle.set(req.body);
    const classified = before.size !== vehicle.size || before.type !== vehicle.vehicleType;
    const renamed = before.number !== vehicle.vehicleNumber;
    const deactivated = before.active !== false && vehicle.isActive === false;
    if ((classified || renamed || deactivated) && await ParkingSlot.exists({ domain: DOMAIN, isActive: true }).session(session)) {
      if (vehicle.vehicleType === "CAR" && !vehicle.size) throw new ApiError(400, "Choose a Small or Big classification for this car.");
      const { assigned, pending } = await openClaims({ vehicleId: vehicle._id }, session);
      if (pending.length || (deactivated && assigned.length) ||
          (classified && assigned.some(row => row.slotId?.domain === DOMAIN && compatibility(row.slotId, vehicle, true)))) {
        throw new ApiError(409, "This change conflicts with an effective, published or staged parking assignment. Review the allocation first.");
      }
      if (renamed && await ParkingAssignment.exists({ vehicleId: vehicle._id, vehicleNumber: { $exists: false } }).session(session)) {
        throw new ApiError(409, "This registration is used by historical assignments that do not have a saved vehicle label.");
      }
    }
    return vehicle.save({ session });
  });
  res.json({ success: true, data });
}

async function deleteVehicle(req, res) {
  await parkingWrite(async (session) => {
    const vehicleId = req.params.id;
    if (await hasHistory(vehicleId, session)) {
      throw new ApiError(409, "This vehicle has parking history. Deactivate it to retain its history.");
    }
    const result = await Vehicle.deleteOne({ _id: vehicleId }, { session });
    if (!result.deletedCount) throw new ApiError(404, "Vehicle not found.");
  });
  res.json({ success: true, message: "Vehicle deleted successfully" });
}

module.exports = { getAllVehicles, createVehicle, updateVehicle, deleteVehicle };
