# Electric skeletal pilot — NOT accepted release art

This cycle changes the art-production technique, not the game runtime.
The source is the approved 563×602 Electric master, SHA256
fe556f31cd3d5deba87b6acf18f340771f38c8efd015e0e1675cd8f24812d9af.

- Four independent 3-bone limb chains, manually traced polygons and 4 head/ear/tail controls.
- Six padded RGBA layers (body, four limbs, ruff), depth-ordered compositing.
- Piecewise-affine mesh skinning with premultiplied alpha, local inpainting of the hand-delineated hidden torso and feathered joins. This is not hand-painted final art; the inpainted shoulder and hip need retouching.
- Editable rig.json; 6 idle and 8 run key poses. Fixed scale .47, native ground (310,617), final pivot (192,336). Pose arrays are four triples of relative joint angles (far hind, far fore, near hind, near fore), then head, near ear, far ear, tail, root x, root y. In idle the last coordinate drives local breathing instead of root movement.
- Exact source `tools/electric_rig.py` has been reproduced locally, then verified by blob SHA. Its dependencies are offline QA/production tools only; no change to gameplay or web runtime.

## Reproduce (write outside repository until visual acceptance)
Use the exact master from the local transfer archive, not a new generated image.
```sh
python -m pip install numpy==2.3.5 scipy==1.17.0 opencv-python-headless==4.13.0.92 Pillow==12.3.0
python tools/electric_rig.py --master /path/to/electric-master.png --rig art/electric-rig/rig.json --out /path/to/pilot-output
```
Original tested Python packages: NumPy 2.3.5, SciPy 1.17.0, cv2 4.13.0, Pillow 12.3.0. Exact atlas hashes and test results in pilot-qa.json. A repeat export with rig.json produced the same bytes. The local ZIP includes masters, layers, WebP, GIFs, test harness and browser screenshots.

## Gate
14/14 distinct frames meet the local technical check (384 px RGBA, atlas 1536×768, minimum margin >=12, transparent unused cells, no substantial detached components); actual Chromium standalone review decoded both and drew every frame at four viewports. HTTP navigation blocked, so actual local image bytes injected in memory for QA only. No claim of in-game or physical projector acceptance.
Visually: original face, palette, ears and tail are far closer than prior generative attempts. Shoulder/hip surface reconstruction, full anatomical contact and overlap still need manual correction. Do not advance Stage B, do not set manifest available=true, and do not merge. Neither the master nor generated atlases are uploaded to GitHub yet; local Git fails DNS resolution. 
