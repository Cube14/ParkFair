# Phase 6C.1 native administration

The Parking Office directories use the existing protected flat, resident, vehicle and inventory APIs. The allocation dossier uses the registered flat, active vehicle and chart claims to explain incompatible addresses. The backend still validates the complete revision.

The shared parking write transaction protects open Siddha-A claims. A conflicting classification, a deactivation with open claims, or an edit that would make a pending publication impossible to activate is rejected. Managed physical inventory stays read-only. Completed publication snapshots retain their saved addresses and vehicle labels.

- API 36 against the isolated Siddha-A fixture. Created and searched for flat QAC01, edited its contact field, and created its resident account. Registered QA-C01 as Big, edited it to Small, and deactivated and reactivated it. The synthetic vehicle was left inactive.
- Confirmed 15 effective and 16 maximum spaces, grouped tandem addresses, OUT-5 in the separate administrator test inventory, and navigation from inventory to the allocation dossier.
- Backend suite passed 35 tests against the isolated replica set. The Siddha-A cases include full and split conflicts, concurrent claims, protected edits, explicit draft correction, standard-slot eligibility for Big cars, resident authorization and retained historical snapshots.
- Mobile lint, typecheck and all eight mobile tests passed. API 36 was used for native interaction checks.

[Flat directory](native-flats.png) · [Resident account](native-resident.png) · [Vehicle directory](native-vehicle.png) · [Grouped inventory](native-inventory.png)
