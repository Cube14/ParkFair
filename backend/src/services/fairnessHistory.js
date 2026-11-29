const { societyDay } = require("./cycleSelection");
const { isTestSlot, occupancyIssue, layoutRecords, parkingTypeFor, DOMAIN } = require("./siddhaParking");

const DAY = 86400000;
const id = value => String(value ?? "");
const calendarDay = value => value == null ? NaN : Math.floor(+new Date(value) / DAY);
const eventDay = value => calendarDay(societyDay(new Date(value)));
const dateLabel = day => new Date(day * DAY).toISOString().slice(0, 10);
const interval = (start, end) => ({ from: dateLabel(start), through: dateLabel(end), days: end - start + 1 });
const addresses = new Map(layoutRecords().map(slot => [slot.slotNumber, slot]));

function effectiveWindows(cycles, publications, completions, now, start, end, issues) {
  const byCycle = new Map(cycles.map(cycle => [id(cycle._id), cycle]));
  const grouped = Map.groupBy(publications.filter(pub => pub.activatedAt && +new Date(pub.activatedAt) <= +now),
    pub => id(pub.cycleId));
  const closed = Map.groupBy(completions.filter(item => +new Date(item.createdAt) <= +now), item => id(item.entityId));
  const windows = new Map();
  for (const [cycleId, entries] of grouped) {
    const cycle = byCycle.get(cycleId);
    entries.sort((a, b) => +new Date(a.activatedAt) - +new Date(b.activatedAt) ||
      a.sequence - b.sequence || id(a._id).localeCompare(id(b._id)));
    const completion = cycle?.status === "COMPLETED" && closed.get(cycleId)?.length ?
      Math.min(...closed.get(cycleId).map(item => eventDay(item.createdAt))) : Infinity;
    for (const [index, pub] of entries.entries()) {
      const { startDate, endDate } = pub;
      const first = calendarDay(startDate), last = calendarDay(endDate);
      const activated = eventDay(pub.activatedAt);
      if (!cycle || !["ACTIVE", "COMPLETED"].includes(cycle.status) || !Number.isFinite(first) ||
          !Number.isFinite(last) || first > last || activated < first || activated > last || completion < activated) {
        issues.push({ code: "INVALID_EFFECTIVE_PUBLICATION", cycleId, publicationId: id(pub._id) });
        continue;
      }
      // Keep at most one revision per IST date. A same-day correction owns that date.
      const next = entries[index + 1];
      const through = Math.min(last, end, completion, next ? eventDay(next.activatedAt) - 1 : Infinity);
      const from = Math.max(first, activated, start);
      if (from <= through) windows.set(id(pub._id), { pub, start: from, end: through });
    }
  }
  return windows;
}

const claimKey = row => JSON.stringify([id(row.flatId), id(row.vehicleId), id(row.slotId), row.parkingType, row.slotNumber,
  row.physicalSlotNumber, row.slotPosition]);

function recordEvidence(windows, rows, issues) {
  const records = [];
  const counts = new Map();
  for (const row of rows) {
    const publicationId = id(row.publicationId);
    const window = windows.get(publicationId);
    if (!window || isTestSlot(row)) continue;
    const { pub } = window;
    const flatId = id(row.flatId), vehicleId = id(row.vehicleId);
    const slot = addresses.get(row.slotNumber);
    const count = counts.get(publicationId) ?? 0;
    counts.set(publicationId, count + 1);
    if (id(row.cycleId) !== id(pub.cycleId) || !flatId || !vehicleId || !row.slotId || !row.slotNumber ||
        !["INSIDE", "OUTSIDE"].includes(row.parkingType) ||
        ((row.physicalSlotNumber || row.slotPosition) && (!slot ||
          row.physicalSlotNumber !== slot.physicalSlotNumber || row.slotPosition !== slot.position ||
          row.parkingType !== parkingTypeFor(slot)))) {
      issues.push({ code: "INVALID_PUBLISHED_ROW", publicationId, flatId, assignmentId: id(row._id) });
      continue;
    }
    records.push({ ...window, row, flatId, vehicleId, publicationId });
  }
  for (const [publicationId, { pub }] of windows) {
    if (pub.rowCount !== (counts.get(publicationId) ?? 0)) {
      issues.push({ code: "PUBLICATION_ROW_COUNT_MISMATCH", publicationId, expected: pub.rowCount,
        found: counts.get(publicationId) ?? 0 });
    }
  }
  return records;
}

function findConflicts(active, start, end, issues) {
  const duplicates = new Map();
  for (const record of active) {
    const key = claimKey(record.row);
    const group = duplicates.get(key) ?? [];
    group.push(record);
    duplicates.set(key, group);
  }
  const unique = [];
  for (const group of duplicates.values()) {
    group.sort((a, b) => id(a.row._id).localeCompare(id(b.row._id)));
    unique.push(group[0]);
    if (group.length > 1) issues.push(historyIssue("DUPLICATE_ASSIGNMENT", group, start, end));
  }

  const rejected = new Set();
  function conflict(code, records) {
    for (const record of records) rejected.add(record);
    issues.push(historyIssue(code, records, start, end));
  }
  if (new Set([...active].map(record => id(record.pub.cycleId))).size > 1) {
    conflict("OVERLAPPING_EFFECTIVE_CYCLES", [...active]);
  }
  for (const group of Map.groupBy(unique, record => record.flatId).values()) {
    if (group.length > 1) conflict("CONFLICTING_FLAT_ASSIGNMENTS", group);
  }
  for (const group of Map.groupBy(unique, record => record.vehicleId).values()) {
    if (group.length > 1 && new Set(group.map(record => record.flatId)).size > 1) conflict("CONFLICTING_VEHICLE_ASSIGNMENTS", group);
  }
  const physical = unique.filter(record => record.row.physicalSlotNumber);
  for (const group of Map.groupBy(physical, record => record.row.physicalSlotNumber).values()) {
    const claims = [];
    for (const record of group) {
      const { slotId, slotPosition } = record.row;
      const issue = occupancyIssue({ domain: DOMAIN, _id: slotId, position: slotPosition }, claims);
      if (issue) {
        conflict(issue[0], group);
        break;
      }
      claims.push({ slotId, slotPosition });
    }
  }
  return unique.filter(record => !rejected.has(record));
}

function historyIssue(code, records, start, end) {
  return { code, ...interval(start, end), flatIds: [...new Set(records.map(record => record.flatId))].sort(),
    assignmentIds: records.map(record => id(record.row._id)).sort() };
}

function collectPeriods(records, issues) {
  const boundaries = new Map();
  for (const record of records) {
    for (const [day, sign] of [[record.start, 1], [record.end + 1, -1]]) {
      const events = boundaries.get(day) ?? [];
      events.push({ record, sign });
      boundaries.set(day, events);
    }
  }
  const dates = [...boundaries.keys()].sort((a, b) => a - b);
  const active = new Set();
  const byFlat = new Map();
  for (const [index, day] of dates.slice(0, -1).entries()) {
    for (const { record, sign } of boundaries.get(day)) {
      if (sign > 0) active.add(record);
      else active.delete(record);
    }
    const through = dates[index + 1] - 1;
    for (const record of findConflicts(active, day, through, issues)) {
      const periods = byFlat.get(record.flatId) ?? [];
      const last = periods.at(-1);
      if (last?.record === record && last.end + 1 === day) last.end = through;
      else periods.push({ record, start: day, end: through });
      byFlat.set(record.flatId, periods);
    }
  }
  return byFlat;
}

function summarize(periods, start, end) {
  const missingPeriods = [];
  const verifiedPeriods = [];
  let next = start;
  let verifiedCoveredDays = 0, verifiedOutdoorDays = 0;
  let lastCoveredAssignment = null, lastOutdoorAssignment = null;
  for (const period of periods) {
    if (period.start > next) missingPeriods.push(interval(next, period.start - 1));
    next = period.end + 1;
    const { row, vehicleId, publicationId } = period.record;
    const evidence = { ...interval(period.start, period.end), publicationId, vehicleId,
      slotNumber: row.slotNumber, parkingType: row.parkingType, vehicleSize: row.vehicleSize ?? null };
    verifiedPeriods.push(evidence);
    if (row.parkingType === "INSIDE") {
      verifiedCoveredDays += evidence.days;
      lastCoveredAssignment = evidence;
    } else {
      verifiedOutdoorDays += evidence.days;
      lastOutdoorAssignment = evidence;
    }
  }
  if (next <= end) missingPeriods.push(interval(next, end));
  const verified = verifiedCoveredDays + verifiedOutdoorDays;
  return { status: !verified ? "MISSING" : missingPeriods.length ? "PARTIAL" : "VERIFIED",
    verifiedCoveredDays, verifiedOutdoorDays, lastCoveredAssignment, lastOutdoorAssignment,
    eligibilityEvidence: verifiedPeriods, missingPeriods, unverifiedDays: end - start + 1 - verified };
}

function analyzeHistory({ cycles, publications, completions, rows, flats, now, from, through }) {
  const end = calendarDay(through ?? societyDay(now));
  const knownStarts = cycles.filter(cycle => ["ACTIVE", "COMPLETED"].includes(cycle.status))
    .map(cycle => calendarDay(cycle.startDate)).filter(day => day <= end);
  const start = from ? calendarDay(from) : Math.min(end, ...knownStarts);
  const issues = [];
  const windows = effectiveWindows(cycles, publications, completions, now, start, end, issues);
  const records = recordEvidence(windows, rows, issues);
  const byFlat = collectPeriods(records, issues);
  const ids = [...new Set([...flats.map(flat => id(flat._id)), ...records.map(item => item.flatId)])].sort();
  const history = ids.map(flatId => ({ flatId, ...summarize(byFlat.get(flatId) ?? [], start, end) }));
  const recordedExclusions = [];
  for (const [publicationId, { pub, start, end }] of windows) {
    for (const { flatNumber, reason } of pub.exclusions ?? []) {
      if (!flatNumber || !reason) issues.push({ code: "INVALID_PUBLISHED_EXCLUSION", publicationId });
      else recordedExclusions.push({ publicationId, flatNumber, reason, ...interval(start, end) });
    }
  }
  recordedExclusions.sort((a, b) => a.from.localeCompare(b.from) || a.flatNumber.localeCompare(b.flatNumber) ||
    a.publicationId.localeCompare(b.publicationId));
  issues.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return { window: interval(start, end), history, recordedExclusions, issues };
}

module.exports = { analyzeHistory };
