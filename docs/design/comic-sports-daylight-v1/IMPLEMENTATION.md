# Comic Sports Daylight v1 — implementation and acceptance status

Base main: 3c67c37ea4f4c7621d28ba6b634169c1d5bd36cc. Separate character PR #2 remains out of scope.
Source handoff: Turbo_Race_Comic_UI_Handoff_v1.zip (36 files); supplied archive SHA-256 232bfc763e8084ddff21006f39e7ff73993f3fa1df2714c127c4f9b10cc35b75. Approved reference SHA-256 5f34d618f44659766da9316b15415f5e13e52c3d080385634e8d5cbc2514d4fc. Exact raster and full handoff are still in owner-supplied archive; this is an implementation record, not a replacement for those materials.

## Scope
- New scoped light-only comic-daylight.css; existing Night Circuit palette, assets, game.js, classroom compatibility files and racer assets untouched.
- Desktop target 15% header, 70% track, 15% energy/action dock for >=1280x720; small viewports keep existing fit fallback. Ratios must be measured, not assumed.
- Live team names, position, six energy segments, active-team indicator, cost, risk and targets remain state-derived.
- Eight new local SVGs: logo, five distinct ability icons, lane marks and trophy. No external runtime assets.
- Setup, question, race, and result receive shared visual treatment. Question and arena remain mutually exclusive.
- UI motion: active turn pulse, energy entrance, result badge, outcome-specific lane accents for accelerate, nitro, redline outcomes, oil and shield. Reduced motion disables new effects. Existing runner animation function and original timings not edited.
- Tests extended for theme-specific distinct icons, six-segment meter, question/arena separation and desktop ratios. Existing browser test matrix remains. Static GitHub diff confirms only UI files change; computed style and functional checks require actual CI.

## Release gate
DRAFT ONLY: no merge/deployment. Obtain real browser screenshots and compare with approved concept, including 2/3/4 teams, long names, smaller projector, phone, all actions and both themes. Validate CI on Chromium, Firefox and WebKit, actual bounds and no clipping; verify game/racer checksums and computed animation styles against baseline. Review dark screenshots against baseline. Confirm no conflicting changes when PR #2 lands.

## Unverified / outstanding
The sandbox could not resolve github.com for a clone, so no local real browser screenshots, npm test run or independently measured ratios are claimed. Original PNG and full handoff must still be committed with an environment able to transfer binary files. Visual QA, contrast, keyboard and all action states still require evidence. Existing CI is the first execution opportunity; draft status remains until evidence and owner approval.
