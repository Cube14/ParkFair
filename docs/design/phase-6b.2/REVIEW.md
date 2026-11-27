# Phase 6B.2 Siddha-A architectural preview

**Approval status.** The owner approved the Phase 6B.1 2D geometry for use in 3D. Its coordinates and addresses remain the source for both views. The final 3D appearance is pending owner review. The Android development preview opens the 2D plan first. Choose **3D study** to review the cutaway.

[Light isometric](isometric-light.png) · [Dark isometric](isometric-dark.png) · [Top-down](top-down.png) · [Tandem detail](tandem-detail.png) · [Android recording](interaction.mp4)

The procedural model extrudes the approved footprint with sectioned floor slabs, beams and columns. The exposed parking plate holds Slots 1–6 along the driveway, Slot 8 upper-left and Slot 7 lower-left. The central gate, two-way driveway, pedestrian walkway and outdoor row retain their approved positions and orientation. The other building is a low context mass. OUT-5 is absent from all resident views.

Two Small car models in Slot 5 and one Big car model in Slot 6 illustrate the two parking configurations. They have no link to actual occupancy, vehicle records or resident identities. The allocation highlight follows the signed-in resident's address independently of the inspected bay. The 3D overview prioritizes physical bay labels. A and B are visible in the top-down view and at closer zoom, with the assigned and inspected positions also visible in the overview.

## Measured on API 36

| Measure | Result |
| --- | --- |
| Generated GLB | 185,580 bytes light, 185,728 bytes dark |
| Geometry | 2,276 triangles across 38 material primitives |
| Navigation to ready | 0.54–3.14 s observed |
| One orbit sample | 86 Android app frames, 40 ms median, 61 ms p95, 24 janky frames |
| App process PSS | 441 MiB on 2D and 428 MiB in a separate 3D sample |
| Active WebView renderer PSS | 111 MiB in one sample |

PSS snapshots fluctuate and do not establish an incremental memory cost. Frame timings measure Android presentation on this emulator. The existing model-viewer runtime is separate from the GLB byte count. The 3D study uses no external assets. The structure and miniature cars are illustrative, and the plan remains explicitly not to scale. The isometric control uses a perspective camera.

## Verified

- The shared layout changed only its geometry-approval flag. Mobile tests check the approved bay counts, position relationships, axis scaling, OUT-5 exclusion and generated model budget. Mobile lint, typecheck and all eight tests passed.
- Live Android fixture sessions showed SLOT 1A for a Small car and all of SLOT 2 for a Big car. The outdoor highlight used an OUT-2 test input to the native WebView bridge and restored the actual SLOT 1A address afterward. No fixture allocations were edited.
- Both appearances, orbit, pinch, pan, focus, reset and both presets worked on API 36. Reduced motion jumped directly to the selected preset. Inspection carried across the 3D, 2D and list views while the live assignment stayed marked. The 2D fallback retained the allocation when the renderer became unreachable. Leaving the study removed its WebView, and app backgrounding released the scene before return to 2D.
