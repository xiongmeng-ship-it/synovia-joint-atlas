# Synovia

An English-language interactive atlas of the six major types of synovial joints. Includes a realistic adult anatomical skeleton, anatomical hotspots, six educational joint mechanisms, automatic movement and manual pose controls.

## Development

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. To produce a static deployment, run `npm run build` and serve `dist/`.

## Verification

With the development server running:

```sh
npx playwright install chromium
npm run test:e2e
```

Tests check joint labels, selection, motion, pause, manual controls, mobile layouts, reduced motion, canvas pixels and runtime errors. Screenshots and a verification report are written to `artifacts/`. Set `TEST_URL` or `CHROMIUM_EXECUTABLE_PATH` to override the defaults.

## Content

Joint definitions, locations, movement modes and illustrative ranges live in `src/data.ts`. The adult skeleton is adapted from Z-Anatomy / BodyParts3D; see `public/models/ATTRIBUTION.md` for authors, source URLs, licenses and modifications. Its GLB, Draco decoder and fonts are served locally. The six teaching mechanisms are built in `src/Scenes.tsx`.

`scripts/export-anatomy.py` provides the extraction and compression workflow for the licensed source Blender file. The skeleton retains its anatomical surface geometry; the original procedural skeleton has been removed. Hotspots were recalibrated to the adult model's atlas, elbow, trapezium, wrist, hip and tarsal bones.

The initial interactive overview and the original model share a camera and hotspot coordinates. To regenerate the overview after exporting a new skeleton (create `artifacts/` first):

```sh
npx --yes @gltf-transform/cli@4.2.1 simplify public/models/human-skeleton.glb artifacts/overview.glb --ratio 0.12 --error 0.002
npx --yes @gltf-transform/cli@4.2.1 draco artifacts/overview.glb public/models/skeleton-overview.glb --quantize-position 14 --quantize-normal 9 --encode-speed 2
npx --yes @gltf-transform/cli@4.2.1 validate public/models/skeleton-overview.glb
```

For a cold-load comparison, run `GITHUB_ACTIONS=true npm run build`, then `GITHUB_ACTIONS=true npm run preview -- --port 4173`. In another terminal run `node tests/loading.mjs`. It samples three fresh Chromium contexts at 10 Mbps and 100 ms latency, reporting the first animation frame after each skeleton draw to the default framebuffer. Set `MBPS` or `TEST_URL` to change the test conditions.

These are simplified educational models. Angles illustrate movement types and do not represent clinical range-of-motion measurements. Plane-joint percentages represent relative displacement, not physical distance.
