# Phase 6B.3 Siddha-A architectural polish

The owner-approved Phase 6B.1 schematic remains the single source for the 2D drawing and cutaway. Its geometry and bay addresses are unchanged. Final 3D appearance is pending owner approval. Open the development preview, then **Parking plan → 3D study**.

[Light isometric](isometric-light.png) · [Dark isometric](isometric-dark.png) · [Tandem detail](tandem-detail.png) · [Android recording](interaction.mp4)

The default view fits more of the model in the viewport. On API 36 all eight internal slot names and four outdoor bay names are visible at the light and dark defaults. Tandem letters appear in top-down and close views, with collision priority given to the live assignment and inspected position. **Focus** centers the live allocation. The separate inspection action leaves that allocation intact. The concrete, slab joints and cars are illustrative, and the schematic remains marked not to scale.

## API 36 performance

Each new run resets the light isometric camera and Android app frame counters, performs the same 850 ms orbit swipe relative to the viewport, then samples after 850 ms. Baseline is `5a5f4db`. Frame numbers are Android app `gfxinfo` measurements on this emulator.

| Build | Run | Median | p95 | Janky / total |
| --- | ---: | ---: | ---: | ---: |
| 6B.2 historical sample | — | 40 ms | 61 ms | 24 / 86 |
| Baseline remeasured | 1 | 117 ms | 200 ms | 30 / 30 |
| Baseline remeasured | 2 | 150 ms | 400 ms | 16 / 18 |
| Baseline remeasured | 3 | 150 ms | 400 ms | 19 / 19 |
| 6B.3 | 1 | 150 ms | 200 ms | 26 / 26 |
| 6B.3 | 2 | 93 ms | 113 ms | 38 / 41 |
| 6B.3 | 3 | 89 ms | 129 ms | 35 / 37 |

Separate WebView probes found 74 → 0 orbit reads during the measured orbit window, style recalculations 76 → 49 and JavaScript time 154 → 42 ms. Pan reads fell from 68 to 2. Each delivered pan event still resulted in a camera jump in the sampled run, with updates capped at one per animation frame. The orbit animation-frame gap p95 rose from 33 to 67 ms in the probe. That callback gap is a cadence proxy. The app p95 improved against the same-session baseline. Jank remained substantial, and frame timing remained slower than the historical sample.

The generated GLB measures **198,964 bytes light, 199,116 bytes dark and 2,462 triangles** across 38 material primitives. Both meet the 1 MB and 20,000-triangle budgets. Motion keeps the allocation and inspection anchors active, then restores eligible labels and checks their projected rectangles after the camera settles. On this emulator, secondary labels can reappear after the view looks settled.

## Verification

- API 36. Both appearances, orbit, pinch, pan, isometric and top-down presets, allocation focus, inspection focus and reset. **Focus** returned the camera to SLOT 1A while SLOT 5 remained selected. The 2D drawing and accessible list retained the live allocation. Android reduced motion jumped directly to top-down.
- Live fixture sessions confirmed gold on SLOT 1A alone and on both halves of a whole SLOT 2 assignment. OUT-2 was exercised through the native renderer bridge, then the live assignment was restored. OUT-5 is absent from the shared resident layout and the generated scene. No fixture allocations were edited.
- With the local renderer unreachable, the app returned to the 2D drawing and retained SLOT 1A. Backgrounding removed the study WebView and foregrounding returned to 2D.
- Mobile lint, typecheck and all eight mobile tests passed. The geometry JSON and native 2D drawing match the baseline. The expired isolated HTTPS certificates were renewed using the existing local development CA key, and the existing trusted connection was verified.
