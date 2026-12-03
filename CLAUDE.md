# CLAUDE.md

## What we are building

A speaker placement calculator that runs in a web browser. The room starts
as 20 x 20 metres with a 5 x 10 metre stage, and both sizes can be changed.
We place speakers at chosen positions and angles. As soon as a speaker is
placed or moved, the app shows the sound pressure level (SPL) and the delay
times, colour-coded on the room. It also warns about problems and suggests
how to fix them. It is for audio crews planning main and delay speakers for
events. At the end they print a worked sheet as a PDF.

## Commands (DONE)

- `npm run dev` starts the app locally.
- `npm test` runs the tests once. `npm run test:watch` re-runs on save.
- `npm run check` runs the type check, the linter and the tests. Run this
  before saying a task is finished.

## Tech choices (DONE)

- React and TypeScript, built with Vite. Tests use Vitest.
- No backend and no database. Everything runs in the browser.
- The room is drawn with SVG.
- The PDF comes from the browser's print dialog and a print stylesheet.
- The 3D view uses `three` (three.js), approved by the user. It loads only
  when the 3D view is first opened.
- Icons come from `lucide-react`. Do not add another icon library, and
  do not use emoji as icons.
- Ask before adding any new dependency.

## Where code goes

- All acoustics maths lives in `src/acoustics` as pure functions: numbers
  in, numbers out. No React, no DOM, no state, no rounding for display.
  Never put a formula inside a component. Components call these functions.
  Why: the maths can then be tested against our hand calculations, and the
  same formula can't end up written two slightly different ways.
- Room state (the room, the stage and placed speakers) lives in `src/room` as
  a pure reducer with tests. Components dispatch actions to it and hold
  no room logic of their own.
- Screen components go in `src/components`.
- Speaker library files (JSON) go in `data/`.

## Units and conventions

- Distance: metres. Time: milliseconds. Level: dB SPL. Power: watts.
  Temperature: °C. Speed: m/s. Angles: degrees.
- Origin (0, 0) is the top-left corner of the room. x runs right, y runs
  down. The stage sits along the top wall (in front of the top stand in a
  stadium). This matches SVG.
- The SVG viewBox is in metres (1 unit = 1 m), so there is no pixel
  scaling. Pointer positions are converted with the SVG's screen
  transform.
- Room width and length: 5 to 200 m (raised from 100 m by the user so a
  stadium fits). The stage is 10 m wide and 5 m deep, centred across the
  room against the top wall (set back by the venue, see Venues), and shrinks to fit a smaller room. It is 1 m
  high, which only the 3D view uses. Speakers stop at the walls.
- Speaker angle: 0° faces straight down the room (away from the stage),
  clockwise positive, kept between 0 and 360°.
- Shapes as well as colours, so a black-and-white print still works. On
  the plan each speaker is drawn as its model's front-view picture (the
  same one as in the library), with a role badge at its corner: a red
  square for a main, a dark diamond for a delay and a purple triangle for
  a foldback. A listener is a
  standing man, like the figure on a toilet sign.
- On screen: dB with 0 decimals, ms with 0, metres with 1, watts with 0.
  Round only when displaying. Calculations and tests use full precision.
- Australian spelling in the interface (metre, colour, centre).

## The acoustics rules

Distances are 2D, measured on the floor plan.

- Speed of sound: `c = 331.3 + 0.606 × T` (T in °C, default 20 °C, and the
  user can change it). Do not hard-code 343.
- SPL from one speaker: `SPL = sensitivity + 10·log10(P) − 20·log10(d)`.
  This is the inverse square law: −6 dB for each doubling of distance.
- Combining speakers: `total = 10·log10(Σ 10^(Li/10))`. Never add dB
  directly. Two equal levels give +3 dB.
- Delay: `delay_ms = (d_main − d_delay) / c × 1000 + offset`. Both
  distances are to the same listener. The default offset is **10 ms** and
  the user can change it. The delay is never negative: any result below
  0 ms becomes 0 ms. That means the delay speaker is further from the
  listener than the mains, and the interface should warn about it.
- Amplifier power: `P = 10^((target − sensitivity + 20·log10(d)) / 10)`.
  **No headroom** is added.
- "Twice as loud" means **+10 dB** (ten times the power).
- Edge cases: a distance below 1 m is treated as 1 m (the spec reference
  point). A power of 0 W or below is an input error: show it to the user and
  calculate nothing.
- Coverage angles are drawn on the plan only. Levels use the point-source
  formula in every direction.
  Each speaker's sound path is a dotted wedge as wide as its horizontal
  coverage, trimmed at the walls. The width is the model's
  `coverageHorizontalDeg`, or 90° if the model is unknown. A hover menu on each speaker switches it between
  "Show sound path" and "Plain".

- Black sound waves ripple out from each speaker, inside its sound path,
  every 5 seconds. They are a drawing only: their speed is not the speed of
  sound and they change no number. They are hidden when the user asks for
  less motion and when printing.

- **Foldback** speakers are stage monitors. They start on the stage facing
  the performers (180°), carry a purple triangle badge, and are left out
  of the sound map and listener levels (the user's decision). Their card
  shows their level at 1 m and 2 m.
- **Click to place**: in the 2D plan, every Add button (toolbar and the
  "Add to room" panel) waits for a click on the plan and puts the item
  there, pulled inside the walls. Pressing the button again, Cancel or
  Esc stops it. A FOH desk clicked onto a FOH box sits on top of it. In
  the 3D view the buttons add the item in its usual spot straight away.
- Click a speaker or listener to select it, then press Delete or Backspace
  to remove it. This works wherever the focus is, except while typing in a
  box.
- The stage is always a rectangle centred across the room. Its width and
  depth (1–100 m) are set by dragging the handles on its side and front
  edges or in the Stage panel, and its height (0–3 m, default 1 m) in the
  Stage panel. A bad value is refused with a message.

- **Flown** speakers (the "Add to room" panel on the right, or the
  Mounting choice on a speaker) hang from the roof: they start at 8 m, or
  1.5 m under the walls if lower, and are drawn with a dashed frame in 2D
  and rigging lines in 3D. A flown main or delay counts in every level
  exactly like one on a stand (2D distances).
- **Objects** (`src/room/props.ts`, pure, tested): drums, keyboard,
  guitar amp, bass amp, mic stand, stage riser, curtain, large screen,
  FOH box (riser) and FOH desk. They are **drawing only** and never change a level,
  absorption or reflection. Instruments start on the stage, FOH gear two
  thirds of the way down the room. Width, depth and height are 0.1–100 m;
  each has an angle and a lift. The FOH desk shows the combined level at
  its position (the same rule as a listener).
- **Seat rows** (Seating group): a block of straight rows facing the
  stage (starts at 180°, 2 m in front of the stage). Default 10 rows of 20
  seats, 0.9 m row spacing, 0.5 m seat width, flat (rise 0 m per row);
  limits rows 1–100, seats 1–200, spacing 0.6–2 m, seat width 0.4–1 m,
  rise 0–1 m. Its width and depth follow from the layout. In 3D people
  stand on their row. Drawing only, like venue seating.
- A **stage riser** (default 2 × 2 m, 0.4 m high) is a deck on the stage
  or floor. In 3D, speakers, listeners and objects on its footprint stand
  on its top. Risers never stack on each other. Drawing only.

## Venues

- The left column has a Venue menu (`src/room/venues.ts`, pure, tested).
  Sizes are our own round figures for generic venues, not any real
  building. Seating is drawn only (2D blocks with row lines, 3D stepped
  tiers) and never changes a level, absorption or reflection.
  - **Hall**: 20 × 20 m, no seats, walls 8 m, white.
  - **Small auditorium**: 25 × 30 m, one raked block rising to 3 m, walls 10 m, light grey.
  - **Big auditorium** (convention-centre style, generic): 70 × 60 m, flat
    floor seats, a raked back section rising to 8 m and side seating
    rising to 4 m, walls 18 m, dark grey with warm lights washing up
    them.
  - **Convention centre (Hillsong layout)**: traced from the Level One and
    Level Two floor plans on Hillsong's Sydney Hills accessibility page
    (hillsong.com/australia/sydney-hills/accessibility/). Level 1: flat
    floor seats in straight rows in front of the platform. Level 2: a
    horseshoe of two long side blocks facing in (stepping up towards the
    side walls) and a curved back section in concentric rows (stepping up
    outwards). The plans have **no scale**: one plan pixel (on the
    1200-pixel Level Two image) was taken as 0.07 m, giving a 46 × 45 m
    room and about 2,000 seats, near the listed 2,200-seat theatre mode
    (listings give 1,400–3,300 seats over four modes). Level 2 heights
    (3 m at the front, up to 7–7.5 m) are our estimate. The real platform
    is about 15 m wide and 12 m deep from the back wall on the same scale;
    the venue keeps the user's own stage. Replace the estimates with real
    figures if a technical sheet turns up.
  - **Soccer stadium**: 120 × 160 m, stands 20 m deep all round rising to
    15 m, a 68 × 105 m pitch, open air. The stage sits at the end of the
    pitch in front of the top stand.
- The convention centre's walls are black all round. Wall colours and
  lights are drawing only, in the 3D view (`walls` in `venues.ts`).
- Seat counts shown in the menu are estimates: seating area divided by
  0.65 m² per seat, aisles included.
- Changing venue keeps the stage size, speakers, listeners and settings,
  moved to stay in the same place relative to the middle of the stage
  front, then pulled inside the walls. Typing a new room size stretches
  the seating to fit.
- In 3D a person or speaker stands on the seat row under it.

## Assumptions and what is out of scope

- Flat 2D top-down view. Height is not used in distances.
- There is also a 3D view (toolbar switch "2D plan" / "3D view") that you
  can spin and zoom. It is a **drawing only**: walls as high as the venue says (none in an
  open-air stadium), a 1 m high
  stage, speakers as boxes on 2 m stands showing their model picture, and
  listeners as standing people. Things on the stage stand on top of it.
  Each sound path is a see-through 3D wedge as wide as
  `coverageHorizontalDeg` and as tall as `coverageVerticalDeg` (capped at
  170° for drawing), with dotted corner edges, and the waves are curved
  shells growing through it every 5 seconds. Both are cut off at the walls,
  floor and ceiling.
  Every number still uses the 2D floor-plan distances. Editing happens in
  the 2D plan or in 3D. Helpers are in `src/room/scene3d.ts`.
- Editing in 3D works like Drumstructor's control points: click a speaker
  or listener to select it. In **Move** mode, arrows drag it forward/back
  and left/right (following the way a speaker faces) and up/down; moves
  snap to 0.1 m. **Right-click** (a click, not a drag) switches to **Spin**
  mode, a ring that turns a speaker about the up axis in steps of 1, 5, 15,
  45 or 90° (chosen in a dropdown); right-click again goes back to Move.
  Listeners only move. Left-drag on empty space orbits, right-drag slides.
- Every placed speaker and listener has a `heightM` above the floor or
  stage under it (speakers start at 2 m to the box centre, foldback at
  0.35 m, listeners at 0 m; limit 0–30 m, for stadium delay towers). It is **drawing only** and never
  changes a level or a delay.
- The room is always a rectangle.
- No frequency bands, EQ or air absorption. Every level is one broadband
  figure.
- Reflections are modelled as a reverberant field (Sabine / RT60), but
  **not until after milestone 6**. Until then the model is free field, and
  the printed sheet must say that real levels at the back will be a little
  higher. When it is built, room height (default 8 m) and average absorption
  (default 0.3) become user inputs. The exact formulas must be written here,
  and checked against hand-calculated cases, before any code is written.
- If asked to build something on this list early, say it is out of scope
  and point to this section. Don't build it.

## Warnings and suggested fixes

These are rule-based checks. Each warning comes with a suggested fix in
plain words.

- Too quiet: combined SPL more than 6 dB below the target. The target
  defaults to 95 dB and the user can change it.
- Too loud: combined SPL above the limit. The limit defaults to 100 dB and
  the user can change it.
- Echo risk: at a listener, the delay speaker's sound and the main
  speakers' sound arrive more than 30 ms apart.
- Overdriven: the power set is above the speaker's rated continuous power,
  or the level at 1 m is above its max SPL.

The room shows a sound map of combined SPL as **dB lines only, with no
shading** (the user removed the blue shading). A toolbar switch ("dB lines")
turns it on and off (on by default). It was built early, before milestones
4–6, at the user's request. Rules: the levels are worked out on a 0.5 m grid
(coarser so there are at most 200 cells along a side), each cell taking the
level at its centre (`src/acoustics/soundMap.ts`); a line marks every 6 dB
from 120 dB down to 78 dB, with its level written along it; lines and labels
appear only inside the sound paths of main and delay speakers, but the level
at each point still counts every audience speaker, as the point-source rule
says. The 3D view draws the same lines on the floor.

The user also places listener points (people, drawn as a standing man) with
"Add listener", and each point shows the level from every speaker, the
combined total and (from milestone 5) the delays. A Listeners sidebar on
the right lists each one with a comfort bar running 60–120 dB: green up
to the 95 dB target, amber up to the 100 dB limit, red above it
(`comfortBand` in `src/acoustics/listener.ts`).

## Speaker data

- A speaker **model** (library entry) keeps the fields in
  `data/speakers.example.json`: `id`, `manufacturer`, `model`,
  `description`, `sensitivityDb`, `powerContinuousW`, `maxSplDb`,
  `impedanceOhms`, `coverageHorizontalDeg`, `coverageVerticalDeg`. Real
  models also carry `sources` (spec sheet links), `notes` (how figures were
  measured) and `checkedBy`.
- `sensitivityDb` is dB SPL at 1 W / 1 m. A figure measured at 2.83 V counts
  as 1 W for an 8 Ω speaker.
- `maxSplDb` is the **continuous** maximum SPL at 1 m, never the peak. It is
  `null` when the manufacturer publishes only a peak figure. Then the
  overdriven warning uses `powerContinuousW` alone.
- The real library is `data/speakers.json`: JBL SRX812, Martin Audio CDD12
  and QSC AD-S12, each checked against its spec sheet. Never invent spec
  figures. A new model needs a source link and a person's check.
- L-Acoustics is left out. Its spec sheets give no 1 W / 1 m sensitivity or
  power rating, so our formulas can't use them. The same goes for any
  powered (active) speaker without those two figures.
- A **placed speaker** (in the room) stores: its own `id`, `modelId`, `x`,
  `y`, `angleDeg`, `powerW`, `heightM` (drawing only), `role` (`main`,
  `delay` or `foldback`) and `view`
  (`path` to show its sound path beam, or `plain`; new speakers start on
  `path`).
- Allowed ranges: sensitivity 70–115 dB; power above 0 and up to 20,000 W;
  max SPL 80–150 dB or `null`; impedance 2–32 Ω; coverage 1–360°. `id`,
  `manufacturer` and `model` must be non-empty text. A number written as
  text is an error.
- A new placed speaker gets 100 W, or the model's rating if that is lower.
  Changing its model keeps its power. Power above the rating is allowed but
  flagged on screen.
- Each model shows a simple front-view drawing (our own SVG outline, never
  a manufacturer photo) in the library list, the selected-speaker panel
  and the hover menu, and on the room plan itself. Real models are matched
  by `id` in `src/speakers/drawing.ts`; any other model gets a generic box.
- Library code lives in `src/speakers` (pure, tested). An import adds to
  the library, and a model with the same `id` replaces the old one.
  `data/speakers.bad-example.json` is a deliberately broken file for trying
  the importer.
- Importing: an entry with a missing field or an out-of-range value is
  skipped. The rest of the file still imports, and each problem is listed
  clearly with the model name, the field and the value. Never crash on a
  bad file.

## How we work

- Show a plan first and wait for approval before writing code. Make small
  changes, one milestone at a time, and don't start work on later
  milestones.
- The AI writes the tests. People own the test data. Every expected number
  comes from `src/acoustics/hand-calculations.json`.
- The AI may read `hand-calculations.json` but must **never edit it**.
  Never type an expected number straight into a test.
- When a test fails, fix the code, not the data.
- If the AI thinks one of our numbers is wrong, it writes a note with its
  working next to ours, leaves the test failing, and carries on with other
  work. It does not change the number.
- If the AI wants a new test case, it proposes the inputs only. We work out
  the answer on paper and add it to the file ourselves.
- If unsure about the physics, use only the formulas in this file and
  `docs/acoustics.md`. Ask rather than invent one.
- Commit after each change, once `npm run check` passes. Use one commit per
  change, with a clear message: a short summary line in the imperative
  ("Add delay time calculation"), then a line or two on why if it isn't
  obvious. The one exception to committing only when check passes is a
  test-first commit: new tests that fail because the code doesn't exist
  yet, committed after a person has read them.
- Push to `origin` when a milestone is complete, meaning it meets the
  Definition of done. Don't push in the middle of a milestone unless asked.

## Definition of done

- [ ] `npm run check` passes (type check, lint, tests).
- [ ] The new tests read their expected values from
      `hand-calculations.json`, and no number in that file has changed.
- [ ] The feature has been seen working in the browser.
- [ ] The change covers the current milestone only.
- [ ] Committed with a clear message.
