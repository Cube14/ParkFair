# ParkFair Phase 6C.1–6C.2 review

**Checkpoints.** Phase 6C.1 is `1432232`, *Complete Siddha-A native administration*. Phase 6C.2 is the commit containing this review, *Integrate Siddha-A allocation workflows on the web*.

The web allocation workspace uses the protected draft, import, validation, publication and activation endpoints. Legacy records remain readable. The parking schematic uses the approved coordinates shared with native. The web inventory uses server capacity data, and OUT-5 appears only after an administrator requests the separate test inventory.

| Workflow | Verified result |
| --- | --- |
| Native management | API 36 created and edited a flat, provisioned its resident account, registered and classified a vehicle, then deactivated and reactivated it. Inventory showed 15 effective and 16 maximum spaces. |
| Allocation rules | Backend tests covered Small cars sharing SLOT 1A and SLOT 1B, a Big car occupying SLOT 2, rejection of conflicting and incompatible claims, and acceptance of a Big car in SLOT 3. Tests also covered concurrent claims, protected inventory edits and OUT-5 isolation. |
| Web administrator | Chromium registered, classified, edited and deactivated a synthetic vehicle. It imported a CSV containing an invalid Big-car claim on SLOT 2A, corrected the row to SLOT 2, validated and approved revision 3, then published and activated it. |
| Resident and history | Chromium resident sessions displayed SLOT 1A, SLOT 1B and SLOT 2. The native dossier showed the same three published addresses. The native and web resident views showed current SLOT 1A and upcoming OUT-2. The superseded publication remained in history, and a resident was redirected away from the web admin route. Backend tests verified admin API denial and immutable historical labels after edits. |

**Checks.** Backend suite 35 passed against the isolated replica set. Mobile lint, typecheck and eight tests passed. Web lint, production build and Chromium smoke passed. The build reported its existing large bundle and Lottie dependency warnings. Browser verification used Chromium on loopback, and native interaction checks used the existing Android API 36 emulator. The resident web schematic appears when its current or next allocation identifies Siddha-A.

**Fixture.** The test correction preserved the existing live addresses. Synthetic registrations used for management checks were left inactive. The local web preview proxies to the existing trusted HTTPS API. External notification delivery is disabled.

## Evidence

- [Native administration and verification](NATIVE.md) · [Native published chart](native-published-chart.png) · [Native resident allocation](native-resident-allocation.png)
- [Web vehicles](web-vehicle-size.png) · [Web inventory](web-inventory.png) · [Invalid import](web-import-validation.png) · [Activated publication](web-publication.png)
- [Web resident plan](web-resident-plan.png) · [Web allocation history](web-resident-history.png)
