const { DOMAIN, capacityFor, compatibility, layoutRecords, occupancyIssue } = require("./siddhaParking");

const smallCar = { vehicleType: "CAR", size: "SMALL" };
const bigCar = { vehicleType: "CAR", size: "BIG" };

// Only counts leave this function. Evaluate the same full/split exclusivity and
// size constraints used for draft validation, without choosing a resident's bay.
function combinations(positions) {
  const counts = new Map();
  function visit(index, claims, small, big) {
    if (index === positions.length) {
      counts.set(`${small}:${big}`, { small, big });
      return;
    }
    const slot = positions[index];
    visit(index + 1, claims, small, big);
    const address = { ...slot, _id: slot._id ?? slot.slotNumber };
    if (occupancyIssue(address, claims)) return;
    const next = [...claims, { slotId: address._id, slotPosition: address.position }];
    if (!compatibility(slot, smallCar, true)) visit(index + 1, next, small + 1, big);
    if (!compatibility(slot, bigCar, true)) visit(index + 1, next, small, big + 1);
  }
  visit(0, [], 0, 0);
  return [...counts.values()];
}

function combine(groups) {
  let counts = [{ small: 0, big: 0 }];
  for (const group of groups) {
    const next = new Map();
    for (const left of counts) {
      for (const right of group) {
        const small = left.small + right.small, big = left.big + right.big;
        next.set(`${small}:${big}`, { small, big });
      }
    }
    counts = [...next.values()];
  }
  return counts;
}

const maxFit = (counts, demand) => counts.reduce((max, { small, big }) =>
  small <= demand.small && big <= demand.big ? Math.max(max, small + big) : max, 0);

function capacityFeasibility(slots, demand) {
  const managed = slots.filter(slot => slot.domain === DOMAIN);
  if (!managed.length) return { domain: null, status: "NO_MANAGED_INVENTORY" };
  const groups = [...capacityFor(managed, []).groups.values()];
  const covered = combine(groups.filter(group => group.type === "INSIDE").map(group => combinations(group.positions)));
  const outdoor = combine(groups.filter(group => group.type === "OUTSIDE").map(group => combinations(group.positions)));
  const total = combine([covered, outdoor]);
  const unbounded = { small: Infinity, big: Infinity };
  const design = capacityFor(layoutRecords(), []).counts;
  const maximumParked = maxFit(total, demand);
  const shortfall = demand.small + demand.big - maximumParked;
  return {
    domain: DOMAIN, status: shortfall ? "INSUFFICIENT_CAPACITY" : "FEASIBLE",
    designMaximum: { covered: design.INSIDE.total, outdoor: design.OUTSIDE.total, total: design.INSIDE.total + design.OUTSIDE.total },
    activeMaximum: { covered: maxFit(covered, unbounded), outdoor: maxFit(outdoor, unbounded), total: maxFit(total, unbounded) },
    allSmall: { covered: maxFit(covered, { small: Infinity, big: 0 }), total: maxFit(total, { small: Infinity, big: 0 }) },
    allBig: { covered: maxFit(covered, { small: 0, big: Infinity }), total: maxFit(total, { small: 0, big: Infinity }) },
    demand, maximumParked, maximumCovered: maxFit(covered, demand), shortfall,
  };
}

module.exports = { capacityFeasibility };
