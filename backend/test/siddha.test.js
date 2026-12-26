const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { test } = require("node:test");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

Object.assign(process.env, { NODE_ENV: "test", JWT_SECRET: randomUUID(), WHATSAPP_ENABLED: "false", WHATSAPP_SEND_APPROVED: "false" });
const app = require("../src/app");
const Flat = require("../src/models/Flat");
const Slot = require("../src/models/ParkingSlot");
const User = require("../src/models/User");
const Vehicle = require("../src/models/Vehicle");
const Assignment = require("../src/models/ParkingAssignment");
const { NotificationOutbox } = require("../src/models/AllocationWorkflow");
const { setSiddhaInventory } = require("../src/services/siddhaInventory");
const { societyDay } = require("../src/services/cycleSelection");
const port = process.env.PARKFAIR_TEST_MONGO_PORT;

test("Siddha-A inventory and allocation workflow on an isolated replica set", { skip: !port }, async t => {
  await mongoose.connect(`mongodb://127.0.0.1:${port}/parkfair_test_${randomUUID().replaceAll("-", "")}?directConnection=true`);
  t.after(() => mongoose.disconnect());
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  await Slot.create({ slotNumber: "HISTORIC", side: "A", displayOrder: 1 });
  await setSiddhaInventory(true);
  await setSiddhaInventory(false);
  const original = await Slot.findOne({ slotNumber: "SLOT 1" });
  assert.equal(original.isActive, false);
  await setSiddhaInventory(true);
  assert.equal(String((await Slot.findOne({ slotNumber: "SLOT 1A" })).physicalSlotId), String(original._id));
  assert.equal(await Slot.countDocuments({}), 22);

  const flats = await Flat.create(["601", "602", "603"].map(flatNumber => ({ flatNumber })));
  const cars = await Vehicle.create(flats.map((flat, i) => ({ flatId: flat._id, vehicleNumber: `SYNTH-${i}`, size: i === 2 ? "BIG" : "SMALL" })));
  const password = randomUUID();
  const hash = await bcrypt.hash(password, 4);
  await User.create([{ username: "qa-admin", password: hash, role: "ADMIN" },
    ...flats.map((flat, i) => ({ username: `qa-${i}`, password: hash, role: "RESIDENT", flatId: flat._id }))]);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function request(path, { token, body, raw, method = body || raw ? "POST" : "GET", headers = {} } = {}) {
    const response = await fetch(base + path, { method, headers: { ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { "Content-Type": "application/json" }), ...headers }, body: body ? JSON.stringify(body) : raw });
    return { status: response.status, body: await response.json() };
  }
  async function login(identifier) {
    const result = await request("/auth/login", { body: { identifier, password } });
    assert.equal(result.status, 200);
    return result.body.token;
  }
  const admin = await login("qa-admin"), resident = await login("qa-0");
  const adminRequest = (path, options) => request(path, { token: admin, ...options });
  const today = societyDay();
  const date = days => new Date(+today + 86400000 * days).toISOString().slice(0, 10);
  async function cycle(name, offset) {
    const result = await adminRequest("/cycles", { body: { cycleName: name, startDate: date(offset), endDate: date(offset), durationDays: 1 } });
    assert.equal(result.status, 201);
    return result.body.data._id;
  }
  const slots = await adminRequest("/slots");
  assert.equal(slots.body.data.length, 20);
  assert.equal((await adminRequest("/slots?context=testing")).body.data[0].slotNumber, "OUT-5");
  assert.equal((await request("/slots?context=testing", { token: resident })).status, 403);
  assert.equal((await request("/flats", { token: resident })).status, 403);
  assert.equal((await request("/vehicles", { token: resident })).status, 403);
  assert.equal((await request("/allocation-drafts", { token: resident })).status, 403);
  assert.equal((await adminRequest("/vehicles", { body: { flatId: flats[0]._id, vehicleNumber: "UNCLASSIFIED" } })).status, 400);

  await t.test("administrators can edit and archive an unpublished cycle without losing draft history", async () => {
    const cycleId = await cycle("Planning", 7);
    const path = "/cycles/" + cycleId;
    const body = { cycleName: "Edited planning", startDate: date(8), endDate: date(9), durationDays: 2 };
    const edit = data => adminRequest(path, { method: "PUT", body: data });
    assert.equal((await request(path, { method: "PUT", body, token: resident })).status, 403);
    assert.equal((await request(path, { method: "DELETE", token: resident })).status, 403);
    assert.equal((await edit({ ...body, status: "ACTIVE" })).status, 400);
    assert.equal((await edit({ ...body, durationDays: 1 })).status, 409);
    const rows = ["SLOT 1A", "SLOT 1B", "SLOT 2"].map((slotNumber, i) => ({
      flatNumber: String(601 + i), slotNumber, vehicleNumber: "SYNTH-" + i,
    }));
    const created = await adminRequest("/allocation-drafts", { body: { cycleId, rows } });
    const draftPath = "/allocation-drafts/" + created.body.draft._id;
    const review = action => adminRequest(draftPath + "/" + action, { body: { revision: 1 } });
    await review("validate");
    assert.equal((await review("approve")).body.draft.status, "APPROVED");
    const edited = await edit(body);
    assert.equal(edited.body.data.cycleName, body.cycleName);
    assert.equal(edited.body.data.endDate.slice(0, 10), body.endDate);
    const draft = (await adminRequest(draftPath)).body;
    assert.equal(draft.draft.status, "DRAFT");
    assert.equal(draft.version.rows.length, 3);
    assert.equal((await review("approve")).status, 409);
    assert.equal((await adminRequest(path, { method: "DELETE" })).status, 200);
    assert.equal((await adminRequest("/cycles")).body.data.some(c => c._id === cycleId), false);
    assert.equal((await adminRequest("/allocation-drafts", { body: { cycleId } })).status, 404);
    assert.equal((await review("validate")).status, 409);
    assert.equal((await adminRequest(draftPath + "/revisions/1")).body.version.rows.length, 3);
    assert.equal((await edit(body)).status, 404);
    assert.equal((await adminRequest(path, { method: "DELETE" })).status, 404);
    await cycle(body.cycleName, 9);
  });

  await t.test("legacy writers serialize full versus tandem and reject duplicates and wrong sizes", async () => {
    const cycleId = await cycle("Concurrency", 2);
    const slot = async number => (await Slot.findOne({ slotNumber: number }))._id;
    const put = async (i, number) => adminRequest("/assignments", { body: { cycleId, slotId: await slot(number), flatId: flats[i]._id, vehicleId: cars[i]._id } });
    assert.equal((await put(2, "SLOT 1B")).status, 409);
    assert.equal((await put(0, "SLOT 1")).status, 409);
    assert.equal((await put(0, "OUT-5")).status, 409);
    assert.equal((await put(0, "SLOT 1A")).status, 201);
    assert.equal((await adminRequest("/cycles/" + cycleId, { method: "DELETE" })).status, 409);
    const raced = await Promise.all([put(2, "SLOT 1"), put(1, "SLOT 1B"), put(1, "SLOT 1A")]);
    assert.deepEqual(raced.map(entry => entry.status), [409, 201, 409]);
    const second = await cycle("Full and split race", 3);
    const compete = async (i, number) => adminRequest("/assignments", { body: { cycleId: second,
      slotId: await slot(number), flatId: flats[i]._id, vehicleId: cars[i]._id } });
    assert.deepEqual((await Promise.all([compete(0, "SLOT 2A"), compete(2, "SLOT 2")])).map(result => result.status).sort(), [201,409]);
    const standard = await cycle("Standard slot accepts Big", 4);
    assert.equal((await adminRequest("/assignments", { body: { cycleId: standard, slotId: await slot("SLOT 3"),
      flatId: flats[2]._id, vehicleId: cars[2]._id } })).status, 201);
  });

  await t.test("draft conflicts, publication, effective capacity and resident labels", async () => {
    const cycleId = await cycle("Siddha current", 0);
    const draft = await adminRequest("/allocation-drafts", { body: { cycleId } });
    const draftPath = "/allocation-drafts/" + draft.body.draft._id;
    const csv = names => "flat_number,slot_number,vehicle_number\n" + names.map((name, i) => `${601 + i},${name},SYNTH-${i}`).join("\n");
    const upload = (revision, names) => adminRequest(draftPath + "/import", { raw: csv(names), headers: {
      "Content-Type": "text/csv", "X-ParkFair-Filename": "positions.csv", "If-Match": `"${revision}"`,
    } });
    assert.equal((await upload(1, ["SLOT 1A", "OUT-5", "SLOT 1"])).status, 201);
    const invalid = await adminRequest(draftPath + "/validate", { body: { revision: 2 } });
    assert.ok(invalid.body.issues.some(issue => issue.code === "TEST_POSITION"));
    assert.ok(invalid.body.issues.some(issue => issue.code === "TANDEM_CONFLICT"));
    assert.equal((await adminRequest(draftPath, { method: "PUT", body: { revision: 2,
      rows: ["SLOT 1A", "SLOT 1B", "SLOT 2"].map((slotNumber, i) => ({
        flatNumber: String(601 + i), slotNumber, vehicleNumber: `SYNTH-${i}`,
      })),
    } })).status, 200);
    const valid = await adminRequest(draftPath + "/validate", { body: { revision: 3 } });
    assert.deepEqual(valid.body.issues, []);
    assert.deepEqual(valid.body.coverage.capacity, { INSIDE: { total: 11, occupied: 3, available: 8 }, OUTSIDE: { total: 4, occupied: 0, available: 4 } });
    assert.equal((await adminRequest(draftPath + "/approve", { body: { revision: 3 } })).status, 200);
    const published = await adminRequest(draftPath + "/publish", { body: { revision: 3 }, headers: { "Idempotency-Key": "siddha-test-publication" } });
    assert.equal(published.status, 201);
    assert.equal((await adminRequest("/cycles/" + cycleId, { method: "DELETE" })).status, 409);
    assert.equal((await adminRequest("/cycles/" + cycleId, { method: "PUT", body: {
      cycleName: "Prevent editing publications", startDate: date(8), endDate: date(9), durationDays: 2,
    } })).status, 409);
    const publicationId = published.body.publication._id;
    assert.equal((await adminRequest(`/cycles/${cycleId}/status`, { method: "PUT", body: { status: "ACTIVE", publicationId } })).status, 200);
    assert.equal((await request("/resident/dashboard", { token: resident })).body.parking.slot, "SLOT 1A");
    assert.equal((await request("/resident/schedule", { token: resident })).body.current.parking.slot, "SLOT 1A");
    const capacity = (await adminRequest("/dashboard")).body.data;
    assert.equal(capacity.totalCapacity, 15);
    assert.equal(capacity.maximumCapacity, 16);
    assert.equal(await NotificationOutbox.countDocuments({ publicationId }), 3);
    const vehicleEdit = (vehicleId, body) => adminRequest(`/vehicles/${vehicleId}`, { method: "PUT", body });
    const queue = "/notifications/whatsapp/" + cycleId;
    assert.equal((await request(queue, { token: resident })).status, 403);
    const setFlatPhone = async contactNumber => {
      const result = await adminRequest("/flats/" + flats[0]._id, { method: "PUT", body: { contactNumber } });
      assert.equal(result.status, 200);
    };
    const currentContacts = async () => (await adminRequest(queue)).body.rows.filter(r => r.phone).map(r => r.phone);
    const missing = (await adminRequest(queue)).body.rows;
    assert.equal(missing.length, 3);
    assert.ok(missing.every(r => !r.phone && r.issue.includes("Flats.")));
    await setFlatPhone("9000000003");
    assert.deepEqual(await currentContacts(), ["919000000003"]);
    await setFlatPhone("+91 90000 00004");
    assert.deepEqual(await currentContacts(), ["919000000004"]);
    assert.equal((await Vehicle.findById(cars[0]._id).select("+ownerPhone")).ownerPhone, undefined);
    assert.equal((await vehicleEdit(cars[0]._id, { ownerPhone: "bad" })).status, 400);
    assert.equal((await vehicleEdit(cars[0]._id, { ownerPhone: "+91 90000 00001" })).status, 200);
    await setFlatPhone("9000000002");
    const messages = (await adminRequest(queue)).body;
    assert.equal(messages.success, true);
    assert.equal(messages.publicationId, publicationId);
    assert.deepEqual(messages.rows.filter(r => r.phone).map(r => r.phone), ["919000000002", "919000000001"]);
    assert.match(messages.rows[0].message, /SLOT 1A/);
    assert.doesNotMatch(messages.rows[0].message, /SYNTH-1|SLOT 1B|OUT-5|919000/);
    assert.equal(messages.rows.filter(r => r.issue).length, 2);
    await vehicleEdit(cars[0]._id, { ownerPhone: "+91 90000 00002" });
    assert.equal((await adminRequest(queue)).body.rows.filter(r => r.phone).length, 1);
    assert.equal((await vehicleEdit(cars[0]._id, { ownerPhone: "" })).status, 200);
    await setFlatPhone("9000000005");
    assert.deepEqual(await currentContacts(), ["919000000005"]);
    assert.equal(await NotificationOutbox.countDocuments({ publicationId }), 3);
    assert.equal((await vehicleEdit(cars[0]._id, { size: "BIG" })).status, 409);
    assert.equal((await vehicleEdit(cars[0]._id, { isActive: false })).status, 409);
    assert.equal((await adminRequest(`/flats/${flats[0]._id}`, { method: "PUT", body: { isActive: false } })).status, 409);
    assert.equal((await adminRequest("/slots", { body: { slotNumber: "OUT-6", side: "OUTSIDE", displayOrder: 106 } })).status, 409);
    assert.equal((await request("/resident/schedule", { token: await login("qa-1") })).body.current.parking.slot, "SLOT 1B");
    assert.equal((await request("/resident/schedule", { token: await login("qa-2") })).body.current.parking.slot, "SLOT 2");
    assert.equal((await vehicleEdit(cars[0]._id, { vehicleNumber: "SYNTH-NEW" })).status, 409, "Legacy label is read from inventory");
    await assert.rejects(setSiddhaInventory(false), /addresses are referenced/);

    // Exercise read-side isolation even for an invalid historical record inserted outside the API.
    const corruptCycle = await cycle("Corrupt historical fixture", -1);
    await mongoose.model("ParkingCycle").updateOne({ _id: corruptCycle }, { status: "COMPLETED" });
    const testSlot = await Slot.findOne({ slotNumber: "OUT-5" });
    await Assignment.create({ cycleId: corruptCycle, flatId: flats[0]._id, vehicleId: cars[0]._id,
      slotId: testSlot._id, parkingType: "OUTSIDE", assignmentStatus: "COMPLETED" });
    assert.equal((await request("/resident/history", { token: resident })).body.history.length, 0);

    const futureCycle = await cycle("Protected future chart", 1);
    assert.equal((await adminRequest("/notifications/whatsapp/" + futureCycle)).status, 409);
    const future = await adminRequest("/allocation-drafts", { body: { cycleId: futureCycle,
      rows: ["SLOT 1A", "SLOT 1B", "SLOT 3"].map((slotNumber, index) => ({
        flatNumber: String(601 + index), vehicleNumber: `SYNTH-${index}`, slotNumber,
      })),
    } });
    const futurePath = "/allocation-drafts/" + future.body.draft._id;
    for (const action of ["validate", "approve"]) {
      const review = await adminRequest(futurePath + "/" + action, { body: { revision: 1 } });
      assert.equal(review.status, 200);
      assert.deepEqual(review.body.issues, []);
    }
    assert.equal((await adminRequest(futurePath + "/publish", { body: { revision: 1 },
      headers: { "Idempotency-Key": "siddha-test-future-pub" } })).status, 201);
    const plannedQueue = await adminRequest("/notifications/whatsapp/" + futureCycle);
    assert.match(plannedQueue.body.rows.find(row => row.phone).message, /pending activation/);
    assert.equal((await vehicleEdit(cars[2]._id, { size: "SMALL" })).status, 409, "Pending snapshot would fail activation");
    assert.equal((await vehicleEdit(cars[2]._id, { vehicleNumber: "SYNTH-FUTURE" })).status, 409);
    const upcoming = (await request("/resident/schedule", { token: await login("qa-2") })).body.next;
    assert.equal(upcoming.parking.slot, "SLOT 3");

    assert.equal((await adminRequest(`/cycles/${cycleId}/complete`, { method: "PUT" })).status, 200);
    assert.equal((await adminRequest(queue)).status, 404);
    assert.equal((await adminRequest(`/flats/${flats[0]._id}`, { method: "PUT", body: { ownerName: "Fixture edited" } })).status, 200);
    const remaining = (await adminRequest("/cycles")).body.data.filter(item => item.status === "PLANNED");
    for (const item of remaining) {
      assert.equal((await adminRequest(`/cycles/${item._id}/complete`, { method: "PUT" })).status, 200);
    }
    assert.equal((await vehicleEdit(cars[0]._id, { isActive: false })).status, 200);
    const history = (await request("/resident/history", { token: resident })).body.history;
    assert.deepEqual(history.filter(row => row.publication?.id === publicationId).map(row => [row.parking.slot, row.vehicle.number]), [["SLOT 1A", "SYNTH-0"]]);
  });
});
