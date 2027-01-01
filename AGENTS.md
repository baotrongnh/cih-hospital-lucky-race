# Lucky Race — Agent Guide

## Project at a glance

Lucky Race is a Vietnamese-language browser game for the Bệnh viện Quốc tế City event. It lets an organizer manage a roster, configure a race, watch animated ambulance characters compete, and announce/copy the result. Settings labels and values are intentionally in English; the rest of the player-facing UI is Vietnamese.

The app is a client-side React 19 + TypeScript + Vite application. Phaser 3 renders the race. There is no backend, database, authentication, or network API.

## Start here

- `src/App.tsx`: application state, roster/settings controls, race callbacks, countdown, winner UI.
- `src/game/RaceCanvas.tsx`: React/Phaser lifecycle boundary; lazily creates and destroys the Phaser game.
- `src/game/RaceScene.ts`: Phaser scene, character sprites/animation, ground shadows, confetti and results callback.
- `src/game/trackRenderer.ts`: pre-rendered high-DPI Canvas2D hospital frontage & dark-stadium asphalt track backdrop plus animated LED rail, forward pace chevrons, START countdown lamps, and FINISH gate accents.
- `src/game/boostTrailRenderer.ts`: history-based tapered aerodynamic speed-boost ribbons, needle wind wisps, sonic ignition rings, and pooled dust/spark particles with field-size LOD.
- `src/game/raceSimulation.ts`: deterministic seeded race physics and authoritative rankings.
- `src/types.ts`: shared racer, settings, animation and result types.
- `src/data/characters.ts`: character catalogue and animation-frame manifest.
- `src/App.css`, `src/RaceLayout.css`: general UI styling and full-screen race layout. `RaceLayout.css` is imported after `App.css`, so its matching rules override the base styles.
- `public/assets/characters/ambulance/`: individual 320×320 animation frames used by the game and winner card.
- `public/assets/logo.png`: event logo.

## Runtime flow

1. `App` creates the initial roster and owns the UI state. The default race has one entrant per character in the catalogue; organizers can add/remove/reorder them, quickly populate 5/10/20/30/100 entrants, or paste names.
2. `RaceCanvas` creates one Phaser `RaceScene` and routes callbacks through refs so React state updates do not require recreating the game.
3. Starting a race passes the roster, mode, duration, display options and optional seed to `RaceScene`.
4. `RaceScene` makes a fresh seed when none was supplied, creates a `RaceEngine`, and displays a 3-2-1 countdown. Every racer begins on the same horizontal start line (X is longitudinal); seeded lateral offsets distribute the field across the full track width (Y).
5. During the race, Phaser advances the engine and renders from its state. `RaceEngine` is the sole source of progress, finish times, winner and ranking; sprite position, animation, labels and effects never determine results.
6. On completion, `RaceScene` passes engine-ranked `RaceResult[]` to `App`. React shows the winner card and results strip. A replay/restart with a blank seed creates a fresh session; entering the same explicit seed reproduces the same race for debugging.

## Race simulation contract

- `RaceEngine` uses a fixed 1/120-second timestep and accumulates incoming elapsed time, so game outcomes are independent of normal rendering frame rate. Default target distance-race duration is 45 seconds; the settings slider can tune the calibration target from 20 to 60 seconds. A small logarithmic field-size calibration offsets the statistical advantage of having more entrants, keeping typical winner times near the selected target without changing rankings.
- The engine uses seeded xorshift PRNG streams keyed independently by race seed and racer ID. Profile generation, random events and tie-breaking are independent of roster/render iteration order; no racer ID or position is inherently favored.
- A fresh seeded archetype/hybrid profile is generated per racer each race (fast starter, endurance, late bloomer, burst, balanced or final sprinter), with a deliberately broad independent max-speed distribution. Exactly two distinct racers are selected by sorting per-ID random keys derived from the race seed; roster order and bib numbers do not select or bias them. A field-scaled acceleration/speed burst produces a physical lead in the opening seconds, while extra exertion fatigue and a fatigue-dependent collapse let chasers overtake. The boost fades from about 3–8 elapsed seconds and exhaustion pressure grows after sustained effort.
- Individual maximum speed uses a broad, long-tailed distribution instead of a narrow uniform band. Combined with randomized acceleration, start/late strengths, endurance, fatigue resistance, recovery, form and sprint capability, this allows leading, middle and trailing groups to emerge from simulated velocity and position. Do not assign permanent groups or ranks.
- Main pacing knobs live in `raceSimulation.ts`: 1,000-unit track, `DURATION_CALIBRATION = 1.47`, logarithmic field-size calibration `1 + 0.025 * log2(racers / 5)`, speed-profile multiplier `0.7 + 0.9 * random()²`, field-scaled early-leader boost, fatigue-dependent fade, and a field-scaled final-sprint window. Re-run the 100-seed matrix for 10/50/100 racers when tuning these values.
- Movement is velocity/acceleration based. A smoothed progress curve creates opening and late-race performance differences; fatigue depends on sustained exertion, recovery, changing form and independent events. The race-pacing controller monitors leader gap, field spread, estimated contender count, fatigue and overtaking activity. At 78% progress (or 72% of elapsed time in timer mode), the current runner-up receives a reproducible final surge and the leader briefly slows. This is simulated through velocity and acceleration; rankings remain derived from position and finish time.
- Independent events include burst, fatigue crash, recovery, momentum, slowdown, overdrive (with a fatigue cost) and probabilistic final sprints. Sprint opportunities require proximity to the current leader or a strong, sufficiently rested sprinter; the contender window scales with field size. The late-race surge ensures the runner-up overtakes the leader and reaches the finish first in both race modes.
- Finish crossing time is solved between fixed simulation steps using the local velocity and acceleration; visual animation completion never determines the winner.
- Distance mode ends at the earliest interpolated finish-line crossing. Other racers are rewound to that exact crossing time and frozen; only the winner is marked as a finisher. Timer mode runs to its configured duration and ranks by actual progress/finish timestamp.
- `getRankings()` derives ordering from finish timestamps for finishers, then progress for other racers. Never set rank or winner directly in presentation code.
- `RacerRaceState.position` separates normalized longitudinal progress/velocity from normalized lateral offset/velocity; `longitudinalPosition` in track units alone controls rankings and finish-line crossing. Phaser maps progress across the full start-to-finish X span and lateral offset across the usable Y span. A 96px spatial hash applies smooth separation forces only to lateral movement for nearby sprites; it never changes progress, speed, rank or finish time.
- The race scene uses a 1,400×620 coordinate space and keeps a fixed full-track camera so early leaders and trailing groups remain visible together. Track art is drawn in the 1,200-unit design space and horizontally scaled; racer sprites keep their aspect ratio and use 92 game pixels. Racer bib labels are assigned from the starting roster and never change to mirror live rank. For large fields, visible labels prioritize spatially separated front runners; labels do not affect movement or ranking. Do not add leader rings, outlines or selection indicators. Keep `RACE_SCENE_WIDTH`, the Phaser config, and the canvas aspect-ratio rule in `RaceLayout.css` synchronized.

## Rendering and assets

- Character animation frames are loaded by `RaceScene.preload()` from the manifest in `src/data/characters.ts`. Frame paths are public URLs beginning with `/assets/characters/`.
- The character catalogue contains ambulance, doctor, nurse, oxygen-tank, capsule, mask, stethoscope, vaccine-vial, wheelchair and syringe characters. Racers are randomly assigned from the least-used characters to keep roster counts balanced; organizers can still change an individual choice.
- Character animation frames are individual transparent 320×320 PNG files under `public/assets/characters/{ambulance,doctor,nurse,oxygen-tank,capsule,mask,stethoscope,vaccine-vial,wheelchair,syringe}/{idle,run,win}/`. Doctor, nurse, oxygen-tank, capsule, mask, stethoscope, vaccine-vial, wheelchair and syringe win animations have six, six, five, six, six, six, seven, six and six frames, respectively.
- Keep sprite aspect ratio and the existing 320×320 source frames. Do not downscale the asset files or make racer size depend on entrant count. Favor native/near-native canvas sizing and smooth browser interpolation over pixel-art rendering.
- `RaceCanvas` scales the backing canvas to the estimated physical display resolution (device-pixel ratio × CSS display scale), capped at 2×. `RaceScene` zooms its camera by the same factor and offsets its scroll so the world origin stays anchored; keep all world coordinates at the original 1,400×620 size when changing canvas resolution or scene dimensions.
- The scene background is rendered by `drawPremiumTrack()`. It is one shared free-form racing surface with decorative dash markings only; markings do not define racer rows or constrain movement.
- The hospital frontage labels the left wing “KHOA THẨM MỸ & Y HỌC TÁI TẠO” and the right wing “KHOA GÂY MÊ HỒI SỨC”, each with a matching department icon. Keep those labels distinct and clear when adjusting the background.
- Track geometry has a 1,200-unit design width. The graphics object scales to the 1,400-unit scene width; scene-world X positions (including the shared start/finish lines and centered sign text) must use that same scale.

## Important behavior and constraints

- Maximum roster: 400 (`MAX_RACERS` in `src/App.tsx`). Unnamed racers use the `Tay đua N` default. The roster manager is a centered, searchable modal; keep its controls usable at the full roster limit.
- Racer start X is the common start-line X. Keep all racers exactly aligned at the countdown start; randomize only their Y positions and performance profiles.
- Default race mode is distance. A distance race stops immediately when the first racer crosses the finish line.
- Race settings are in English. Preserve Vietnamese copy and font support elsewhere.
- The full-screen visual layout intentionally hides the regular page heading, arena heading and result strip while retaining the organizer controls/overlays.
- Avoid expensive React rerenders for per-frame movement. Keep physics in `RaceEngine` and frame rendering in Phaser.
- Keep the Phaser scene lifecycle paired: destroy the game and remove listeners when `RaceCanvas` unmounts.
- No debug panel or animation-preview controls are part of the production UI.

## Commands and validation

Run from the project root:

```powershell
npm.cmd run dev
npm.cmd run build
npm.cmd run preview
```

`npm.cmd run build` runs `tsc -b` followed by the Vite production build. There is currently no automated test script. For simulation changes, validate multiple fresh seeds at 5, 10, 20, 50 and 100 racers; check rank changes, significant but bounded lead/trailing gaps, exactly one distance-mode finisher, no progress beyond the finish, timer mode, and equivalent results at 60/144 FPS.

Vite may warn that the Phaser vendor chunk exceeds its default 500 kB advisory threshold; this is a bundle-size warning, not a TypeScript/build failure.

## Change workflow

1. Read the relevant source and this guide before editing.
2. Preserve uncommitted changes already present in the worktree.
3. Update shared types and all callers when changing a public scene/engine API.
4. Verify the exact behavior in a browser when changing layout, rendering, controls or winner flow.
5. Run the production build and targeted race simulations after engine changes.
6. Update this guide when architecture, commands, constraints or major behavior changes.
