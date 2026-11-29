# Phase 7A fairness and allocation intelligence

## Implemented

`GET /api/allocations/fairness-analysis` is administrator-only. Optional `from` and `through` use inclusive ISO calendar dates in Asia/Kolkata. The default window starts at the earliest known active or completed cycle and ends today. Optional `small` and `big` counts request a separate hypothetical mix. The endpoint reads a MongoDB snapshot and returns coverage evidence, gaps, current vehicle classification and capacity counts.

Activated publications establish modern assignment history. Dates are clipped to the cycle, the local activation date and the analysis cutoff. On a correction date, the latest activated revision supplies the daily observation. A recorded completion limits the window to its local completion date. Duplicate evidence counts once, and conflicting evidence is flagged and withheld. Unpublished drafts, publications that never activated, future dates and OUT-5 contribute no verified days.

An effective assignment establishes that a flat was included for those dates. Published exclusions are shown separately under their recorded flat numbers. Legacy assignments, rotations and ledgers are reconciled separately, with duplicate, ambiguous, missing and inconsistent records reported. Legacy counts describe records rather than verified days. Current registered demand counts active vehicles on active flats without using login status as an eligibility rule.

## Synthetic examples

- From 20 through 30 November 2026, one flat has **7 verified covered days, 2 outdoor days and 2 unverified days**. Its last outdoor assignment began on 23 November. The next cycle activated late, leaving 25–26 November unverified. Another flat has missing modern history across the entire window.
- With all real Siddha-A inventory active, **12 Small + 4 Big** all fit. Up to 12 of them can park covered. An all-Big mix can use at most **8 covered + 4 outdoor** positions.
- For **2 Small + 13 Big**, at most **13 of 15** fit. A flex slot accepts either two compatible Small claims or one Big claim. The calculator also accounts for inactive addresses and excludes OUT-5. Capacity values are independent maxima and carry no proposed placements.

## Decisions for owner approval

Rotation duration, flat versus vehicle entitlement, multiple vehicles, tandem pairing and access, eligibility and start/end evidence, exceptions, and tie-breaking. Covered-day entitlement, historical deficit and ranking remain unset. Disabled sign-in does not establish a change in parking entitlement.

## Verification and limitations

Four targeted tests and all 39 backend regression tests passed against the isolated local replica set. Repeated API requests returned identical results for the same fixture and window. The HTTP test confirmed administrator access, resident denial, unchanged collections and zero MongoDB write commands during analysis.

The totals describe published assignment dates. The database cannot verify physical use, fractional-day use, unrecorded early completion or eligibility during gaps. Historical exclusions carry the original flat number and reason, so they are kept separate from the current flat identity. The feasibility model assumes the active inventory is available for the evaluated mix and does not evaluate access sequencing or operating exceptions.
