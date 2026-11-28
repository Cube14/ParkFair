import api from "./api";

const segment = encodeURIComponent;
const drafts = "/allocation-drafts";
const path = id => drafts + "/" + segment(id);
const data = request => request.then(result => result.data);

export function chartRows(rows) {
  return rows.map(({ flatNumber, vehicleNumber, slotNumber, notes }) => ({ flatNumber, vehicleNumber, slotNumber, notes }));
}

export function mergeReview(current, review) {
  if (current.draft._id !== review.draft._id || current.draft.revision !== review.draft.revision) return review;
  return { ...review, version: review.version ?? current.version };
}

function uploadHeaders(file, mapping) {
  return {
    "Content-Type": /\.xlsx$/i.test(file.name) ?
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv",
    "X-ParkFair-Filename": file.name,
    ...(mapping && { "X-ParkFair-Columns": JSON.stringify(mapping) }),
  };
}

export const allocationApi = {
  drafts: (cycleId, signal) => data(api.get(drafts, { params: { cycleId }, signal })),
  open: (id, signal) => data(api.get(path(id), { signal })),
  create: (cycleId, copyAssignments) => data(api.post(drafts, { cycleId, copyAssignments })),
  edit: (id, revision, rows, exclusions) => data(api.put(path(id), { revision, rows: chartRows(rows), exclusions })),
  preview: (id, file, mapping) => data(api.post(path(id) + "/import-preview", file, { headers: uploadHeaders(file, mapping) })),
  upload: (id, revision, file, mapping) => data(api.post(path(id) + "/import", file, {
    headers: { ...uploadHeaders(file, mapping), "If-Match": `"${revision}"` },
  })),
  review: (id, revision, action) => data(api.post(path(id) + "/" + action, { revision })),
  publish: (id, revision, key) => data(api.post(path(id) + "/publish", { revision }, { headers: { "Idempotency-Key": key } })),
  publications: (cycleId, signal) => data(api.get(drafts + "/publications/" + segment(cycleId), { signal })),
  publication: (cycleId, id, signal) => data(api.get(drafts + "/publications/" + segment(cycleId) + "/" + segment(id), { signal })),
  activate: (cycleId, publicationId) => data(api.put("/cycles/" + segment(cycleId) + "/status", { status: "ACTIVE", publicationId })),
};
