# 3D WIREFRAME

**Status:** Design specification
**Reference implementation:** Tools → Navigation → Compass
**Scope:** All spatial objects and technical instrument visualizations in mnml, including Tools, Points, Chance and the 3D game modes.

## 1. Visual identity

A mnml wireframe is a fine, transparent technical drawing of a coherent three-dimensional object. Compass is the canonical reference: a precisely drawn case, graduated rotating rose, restrained depth, a fixed sight index and a small accented north tip. The drawing should feel like an instrument, not an illustration, a decorative icon or a solid rendered model.

Preserve the character of Compass. Reuse its visual language rather than copying its circular shape, needle or scale into unrelated instruments.

A wireframe MUST have:

- Clean, thin, continuous visible edges and deliberately subdued hidden edges.
- Transparent structural faces; the background remains visible through the object.
- An intelligible silhouette, believable depth and consistent geometry.
- A single visual emphasis associated with a measurement, active part or meaningful selection.
- A stable reading hierarchy: compact value, visualization, optional status and collapsed Details.

It MUST NOT use decorative shading, gradients, drop shadows, photorealistic textures, opaque structural panels, thick outlines, decorative grid walls or redundant contours.

## 2. Geometry and projection

Construct real geometry in model coordinates first, then project it. All vertices, rims, ribs, reference marks and moving parts belong to the same coordinate system.

Use the shared orthographic projection in [shared/instrument-geometry.js](../shared/instrument-geometry.js) where appropriate. Orthographic projection preserves the instrument scale and parallel edges without arbitrary perspective distortion.

- Screen coordinates are +X right, +Y toward the top, +Z toward the viewer. SVG Y increases downward, so invert projected Y once at the rendering boundary.
- Keep an orthonormal camera basis. For a point p, its projected position is (cx + scale × dot(p,right), cy − scale × dot(p,up)). Use one basis and scale for the entire object.
- Draw the front and back outlines at their actual model-space depth, connected at meaningful corners or rim positions. Do not fake depth by duplicating a silhouette at an arbitrary screen offset.
- For a screen-relative physical instrument, lying flat gives a true overhead view. Tilt gives a bounded oblique view driven by the measured pose. Suppress depth edges that coincide in the overhead view.
- A world-referenced object may use a stable world camera. Keep its axes and orientation consistent with the physical quantity it displays.
- Presentation limits may protect legibility, but must never modify the measured value, actual reference direction or coordinate transformation.
- Preserve the object center, proportions and framing through motion. Do not let the object grow, jump, clip or spin because an unrelated reading changes.

Choose a planar visualization when the quantity has no useful spatial geometry. A chart, scalar gauge, differential spirit level, waveform or frequency spectrum MUST remain planar when 3D adds no information. A camera preview remains an actual camera preview.

## 3. Stroke and depth hierarchy

These are the Compass-derived baseline values from the fine-wireframe rules in [apps/device/device.css](../apps/device/device.css). Widths are CSS pixels at the displayed size, not arbitrary model-space units.

| Element | Width | Color | Opacity | Pattern |
| --- | ---: | --- | ---: | --- |
| Visible structural edge / case | 0.80 px | site foreground | 0.80 | Solid |
| Minor geometry, internal guides, scale marks | 0.60 px | site foreground | 0.50 | Solid |
| Hidden / rear edge | 0.55 px | site foreground | 0.28 | 2.5 px dash / 3.5 px gap |
| Measured vector, active bubble, meaningful accent | 1.05 px | site accent | 1.00 | Solid |
| Text / glyph | Existing instrument typography | foreground or muted | As needed | Not an outline |

Use rounded line caps and joins where appropriate. Avoid stacking coincident strokes: a doubled contour looks heavier and destroys the hierarchy.

Classify edge visibility from the actual model and camera. For a convex solid, an edge adjoining a visible face can be a visible edge; an edge belonging only to hidden faces is a rear edge. More complex geometry requires appropriate occlusion handling. A dashed edge means depth or occlusion, not a random alternate decoration.

Paint rear geometry first, visible structures second, measured elements and critical marks last. Hidden edges must remain quieter than visible edges. Avoid dense cross-hatching or drawing every tessellation edge.

Use SVG vector-effect="non-scaling-stroke" for instrument strokes. Canvas renderers must maintain the same apparent CSS-pixel hierarchy across device pixel ratios, object zoom and resizing. Keep these rules scoped to visualization elements, not the global button or border system.

## 4. Color and fill

Use existing theme tokens only:

| Token | Role |
| --- | --- |
| --site-bg | Scene background |
| --site-fg | Structural edges and readable marks |
| --site-muted | Secondary text or deliberately subordinate marks |
| --site-border | Optional surrounding separators |
| --site-accent | Measured or selected element |

Structural faces use fill: none. Compass deliberately uses a small filled north tip and a filled fixed index; these are semantic marks, not permission to fill structural surfaces. Other valid exceptions are dice pips, readable glyphs and game cells whose filled state communicates occupancy. Use the smallest necessary fill.

Do not invent a separate palette for a new wireframe. Light, dark and monochrome must all communicate geometry and measurement. In monochrome, use line weight, shape, opacity, dash pattern or position to preserve distinctions without depending on hue alone.

## 5. Measurement and movement

Keep the housing, reference frame and measured part logically separate.

In Compass, the housing and fixed heading index stay fixed in the instrument frame. The actual magnetic heading drives the rose. The case and rose share the same projection. Only the north tip carries the measurement accent. Do not apply device tilt twice or rotate the sight index with the measured heading.

For any spatial instrument:

- Identify what is stationary, what is measured and what is animated.
- Tie motion to valid measurements or documented simulation state. Never fabricate a reading to make a scene look active.
- Use the shortest angular path across a wrap boundary, such as 359° to 0°; interpolate angles without overshooting or distorting the model.
- Smooth presentation only. Numerical readings and scientific calculations must continue to represent their underlying measurements.
- Stop animation on pause, backgrounding and view exit. Honor reduced-motion preferences.
- On missing, stale or singular data, retain the neutral housing and reference marks, hide the invalid measured element and report the unavailable state. Do not show a false zero, north or centered bubble.

### 5.1 Physical movement of the handset — mandatory behavior

The reference is the Compass case itself, not just its rotating needle. When the user holds the handset and changes its inclination, a screen-relative 3D wireframe MUST respond to the same measured tilt in real time. The object appears attached to the screen, with a fixed front-face center. Its front plane, back plane and connecting edges change projection together. It is not a stationary flat icon, and it does not float, orbit or slide around the screen.

| Handset movement | Required presentation |
| --- | --- |
| Flat, screen up | True overhead view; face at full width and height; coincident depth edges hidden. |
| Tilt left/right | Continuous foreshortening along the measured horizontal tilt direction; the side depth becomes visible and changes side when tilt reverses. |
| Tilt forward/back | Continuous foreshortening along the measured vertical tilt direction; top/bottom depth changes consistently. |
| Combined pitch and roll | A single diagonal orthographic projection of the complete model, not two independent fake offsets. |
| Near vertical | Bounded oblique pose; the face never collapses into an unreadable edge-on line. |
| Return to flat | Return to the original overhead dimensions and position, with no residual offset or accumulated rotation. |
| Rotate about the vertical axis | Rotate only elements whose measurement depends on heading (e.g. Compass rose); do not arbitrarily rotate the housing. |
| Change screen orientation | Remap the physical sensor axes to the current display orientation before projection. |
| Translate or shake handset | No artificial translation, zoom or inertial bouncing of the housing; use validated gravity/pose rather than treating raw acceleration as position. |

Face-down handling must follow the instrument's physical semantics. The Compass presentation uses the horizontal gravity components and keeps the face readable; a tool that depicts actual 3D orientation may instead expose the rear face. Planar instruments remain planar and animate only their measured part.

### 5.2 Exact Compass motion reference

The shared camera derives normalized screen-frame gravity components x and y, with m = hypot(x,y). The tilt direction u = (x/m,y/m) when m is nonzero. Its projection strength is s = 0 for m < 0.008, otherwise min(0.78,m). Set c = sqrt(1 − s²), a = 1 − c. The front-plane transform is the corresponding orthographic matrix:

- right = (1 − a·ux², −a·ux·uy, s·ux)
- up = (−a·ux·uy, 1 − a·uy², s·uy)
- eye = (−s·ux, −s·uy, c)

Project every point with this basis as specified in section 2. A rear point at depth −d projects relative to the front by (−d·s·ux, +d·s·uy) in SVG coordinates. Thus visible depth is driven by actual tilt, not a decorative fixed offset. The flat deadband is approximately 0.46°; the maximum presentation angle is approximately 51.3°, preserving at least 62.6% of the front-face dimension along the tilt direction. These are **presentation** limits, not limits on measured physical angles. The existing camera uses a neutral oblique housing when gravity is unavailable (s ≈ 0.572); this does not represent a valid measurement.

The Compass pose updates on sensor callbacks. The heading rose rotates independently by the negative measured magnetic heading, using shortest-path angular interpolation. The existing animation uses a 65 ms exponential time constant, an initial 16 ms step, a maximum 50 ms frame step and a 0.12° settling threshold; reduced-motion mode applies the target directly. These values are the baseline for similar continuously rotating instruments. On invalid heading, the rose is hidden, not reset to an invented north.

Reuse SVG groups and update their transforms or measured geometry when possible. Avoid reconstructing static geometry on every sensor callback.

## 6. Composition and text

The instrument is the main content, not a card filled with paragraphs.

- Center the graphic in a stable responsive stage with enough internal padding for every projected edge, label and marker.
- Keep one stable numerical readout and its unit below the graphic, following Visual Rules §8.4 unless an instrument specifies another position. Use consistent precision and compact direction abbreviations where suitable. Do not attach variable-length explanatory sentences to live values.
- Keep only necessary labels, graduations and reference marks inside the drawing. Labels physically engraved on a rotating instrument may rotate with that surface; critical readouts, warnings and controls stay upright.
- Avoid label overlap, excessive tick density and text rendered across structural lines. The hierarchy must remain intelligible at 320 CSS px wide.
- Use a brief status only when it conveys a real state. Put source, uncertainty, calibration, signed axes, reference values and placement explanations under Details.
- Use existing icon-only actions with translated accessible labels and at least 44 × 44 CSS px touch targets. Controls sit outside the object geometry.

### 6.1 Size and framing — mandatory behavior

The reference size is a large, centered, dominant instrument, not a small illustration surrounded by blank space. Use the Compass stage as the baseline for all primary spatial instruments. Keep sufficient margins for depth, scales and labels. Do not add a large decorative container around the drawing.

| Compass reference dimension | Value |
| --- | --- |
| SVG viewBox | 0 0 320 280 |
| Front-face center | (160,135) |
| Outer case diameter | 250 model units (78.125% of viewBox width) |
| Case depth | 15 units (6% of case diameter) |
| Inner case diameter | 238 units |
| Main graduated rose diameter | 220 units |
| Cardinal-label radius | 76 units |
| North/south needle tip radius | 63 units |
| Responsive SVG width | 100% of available content width |
| Shared stage maximum height | min(350px,48dvh) |
| Stroke size | Fixed CSS-pixel widths from section 3, independent of model scale |

For a different-shaped wireframe, retain comparable visual prominence. As a starting target, its principal visible model dimension should occupy approximately 78–90% of the corresponding viewBox dimension at the neutral pose, subject to safe padding for depth and labels. This is a generic design target, not a requirement to make every object circular or use identical aspect ratios. Fit the complete range of allowed projections into the stage with one scale, chosen for the available viewport. Do not independently scale X and Y.

The drawing MUST use the same model dimensions, projection scale, viewBox and front-face anchor throughout a live session at a given viewport size. Apparent width or height may decrease naturally through foreshortening; never counteract this with auto-zoom, per-frame bounding-box fitting or a moving center. The surrounding readout, controls and Details must not reflow when the handset tilts. Resize uniformly only when the available viewport changes, preserving aspect ratio and stroke widths. With a viewBox of width W and height H, the uniform display scale is min(availableWidth/W, availableHeight/H). For the Compass, a 320 × 280 CSS-pixel stage therefore produces a 250 CSS-pixel overhead case diameter; smaller stages reduce it proportionally.

Choose the viewBox and model proportions appropriate to each object. Do not wrap every instrument in a Compass case.

## 7. Implementation pattern

Prefer shared geometry primitives (line, path, group, ring, rectangle, camera and worldCamera) rather than independent per-tool perspective implementations. Preserve their coordinate conventions.

An SVG scene should have the following conceptual order:

1. Rear or occluded edges (instrument-rear).
2. Visible outline and structural edges (instrument-case).
3. Fine internal geometry and graduations (instrument-line).
4. Measured part (instrument-accent or a scoped semantic class).
5. Fixed reference marks and necessary labels.

Example scoped styles:

```css
.wireframe .instrument-case {
  fill: none;
  stroke: var(--site-fg);
  stroke-width: .8;
  stroke-opacity: .8;
  vector-effect: non-scaling-stroke;
}
.wireframe .instrument-line {
  fill: none;
  stroke: var(--site-fg);
  stroke-width: .6;
  stroke-opacity: .5;
  vector-effect: non-scaling-stroke;
}
.wireframe .instrument-rear {
  fill: none;
  stroke: var(--site-fg);
  stroke-width: .55;
  stroke-opacity: .28;
  stroke-dasharray: 2.5 3.5;
  vector-effect: non-scaling-stroke;
}
.wireframe .instrument-accent {
  fill: none;
  stroke: var(--site-accent);
  stroke-width: 1.05;
  stroke-opacity: 1;
  vector-effect: non-scaling-stroke;
}
```

These classes illustrate the common language. Existing instrument styles already implement it; reuse them instead of introducing duplicate global rules. A semantic fill or a necessary legibility adjustment must be explicit, local and justified.

## 8. Acceptance criteria

A new or revised wireframe is complete only when the following checks pass:

- [ ] Visually matches the fine, transparent Compass language, rather than a solid 3D rendering.
- [ ] Correct orthographic geometry, consistent depth, hidden-edge classification and no doubled outlines.
- [ ] Overhead, tilted, upright, face-down and rotated-display states are coherent where applicable.
- [ ] Handset pitch/roll changes the complete projected geometry continuously; opposite inclinations reveal opposite depth edges; returning to flat restores the original silhouette.
- [ ] Primary instrument occupies a Compass-like share of its stage; center, model size, viewBox and layout remain fixed through motion, without per-frame fitting or artificial zoom.
- [ ] Measurement values, sign, axes and reference frame remain physically correct.
- [ ] Meaningful accent only; readable in light, dark and monochrome.
- [ ] No clipped geometry, overlapping labels, horizontal overflow or changing readout height at 320 px portrait, normal handset portrait and landscape.
- [ ] Waiting, invalid, paused, resumed and backgrounded states do not invent data or continue unnecessary animation.
- [ ] Icon controls have accessible names and sufficient touch targets.
- [ ] Existing instrument behavior and sensor regression tests pass.
- [ ] Representative screenshots reviewed; validated application changes installed and verified on the connected handset.

## 9. Reference files

- [INSTRUMENTS.md](../INSTRUMENTS.md) — original Compass-led design review and refinement.
- [UI_UX.md](../UI_UX.md) — shared controls and visual hierarchy.
- [apps/tools/tools.js](../apps/tools/tools.js) — Compass geometry, heading, lifecycle and animation.
- [shared/instrument-geometry.js](../shared/instrument-geometry.js) — coordinate system and projection primitives.
- [apps/device/device.css](../apps/device/device.css) — fine-wireframe styles.
- [tests/test_instrument_geometry.cjs](../tests/test_instrument_geometry.cjs) — projection and geometry regression.
- [tests/test_monitor_browser.mjs](../tests/test_monitor_browser.mjs) — instrument behavior, themes and responsive layout.
- [tests/test_instruments_visual_review.mjs](../tests/test_instruments_visual_review.mjs) — rendered visual states.

When a tool requires an exception, document the reason and preserve the common Compass-derived identity. Do not redesign Compass arbitrarily or use the specification as a reason to introduce decorative 3D.


## Device: battery liquid (post-v1.00)

The approved water-focused HTML study is the reference for Device Battery.
The horizontal cylindrical shell, circular rims, terminal, and two tangent
longitudinal silhouette edges retain the simple original 96-segment
wireframe. No extra longitudinal grid, low-poly faceting, opaque walls, or
decorative structural shading. The neutral oblique camera uses the shared
projection and canonical visible/rear stroke weights. The measured
percentage and charging status remain the primary bottom reading.

The phone itself rotates in world space. The battery additionally
responds with a bounded, transient inertial camera tilt on measured
orientation changes or shaking, returning to its original oblique
projection at rest. The same moving orthographic camera projects the
shell and all liquid geometry. Measured screen-space upward gravity
is transformed into the current camera basis so the water's settled
orientation is still physical. No fabricated liquid surface is
introduced at 0% or 100%: the shell remains responsive independently
of the fill. The render cache includes casing pose. A bounded-cadence
watchdog reestablishes an interrupted native sensor subscription
without replacing the last measured orientation with an invented one.
Foreground resume explicitly rearms native sampling.
A reduced-motion or unavailable-motion state uses the neutral upright
view. Native subscriptions remain foreground-only and scoped to Battery,
with modal suspension, visibility/navigation cleanup, stale-token checks,
and no new permissions or stored data.

The liquid alone is high-resolution: 112 axial sections, 72 circular arc
subdivisions and 24 meniscus chord subdivisions. A damped 49-node
one-dimensional wave equation propagates local disturbances and reflects
them at the end walls. Cubic interpolation smooths the surface; a
volume-preserving hydrostatic offset is solved by integrating curved
cross-sectional areas, with an analytic axial limit. The theme accent,
subtle transparent body/surface gradients, and physical contact highlights
match the approved preview. This is a reduced-order fluid visualization,
not a CFD solver or an illustration of battery chemistry.

Stronger movements can launch up to nine droplets. Launch sites are sampled
over the actual liquid surface, weighted by local motion, direction,
available headroom and recent 3D emission history. A deterministic
pseudorandom sequence affects the illustrative splash only. Droplets grow
from connected ligaments, pinch off, fall under gravity, deform under a
simplified tension model, wet the cylinder walls inelastically, and rejoin
the liquid progressively, generating local ripples. Initial drop centers
are constrained to the interior. Attached droplets and the main body use
one alpha mask to avoid artificial stacked transparency. Allocated droplet
mass is subtracted from the liquid and restored as droplets merge. Empty,
full, or unavailable charge never launches droplets. There is no autonomous
animation at rest, and the renderer targets roughly 30 FPS only during
motion. The full tank uses a simplified fill without a free surface.
Storage is unchanged.

Validation: 90 planar and 189 curved-volume cases, repeated impulses,
irregular frame timing, containment, antipodal motion, equilibrium, and
all three droplet phases passed. Repeated identical impulses produced 24
distinct quantized launch sites. Browser tests cover 33 rendered charge and
orientation cases across the three themes, mapped screen gravity, motion
lifecycle and the 45 Device layout configurations. Host synchronous
pose-render median was 22.2 ms in the rendered audit; this is not a
handset GPU or battery benchmark. Actual handheld motion and performance
still require a connected-phone evaluation.


### Charging effervescence

An illustrative electrolysis-like effect indicates reported charging,
not measured gas production or real lithium-ion battery chemistry.
Explicit CHARGING status is authoritative. Positive CURRENT_NOW in
microamps scales the intensity, then positive CURRENT_AVERAGE if the
instantaneous reading is unavailable, zero or negative. If neither
is positive, retain the illustrative baseline of ten attempted births
per second rather than suppressing the reported charging state.
The maximum is 32 attempted births per second; the last 4.5% of
charge tapers the rate. Discharging, plugged-but-not-charging, full,
unknown charge, and stale telemetry stop new nucleation. The visible native Battery view obtains a separate lightweight battery
reading immediately on entry/resume and once per second thereafter.
This does not resample RAM/CPU/history or require a new permission.
The normal full Device snapshot retains its 15-second cadence; browser
fallback uses that snapshot. A fresh native battery reading takes
precedence over the older full snapshot. Failed reads disable the
effect and samples expire after 32 seconds. Battery-only polling
stops on navigation/background and skips open dialogs.

The positive terminal is at the cylinder's +X end. Tiny bubbles nucleate
on the submerged inner positive end plate, with a bias toward the
central terminal footprint. Including the surrounding end plate
preserves the positive-end origin and provides wet nucleation sites
when the central disk is above the liquid surface. No new bubbles
form if the entire positive plate is dry. Bubbles grow briefly at
the plate, detach with a stronger decaying inward jet, wobble, rise
against measured gravity, slide along walls and burst at the surface
with local fading rings. Each burst injects a bounded, localized
impulse into the actual volume-preserving free-surface wave equation;
charging therefore agitates the liquid itself, not just its overlay.
The first active charging frame attempts several valid nucleations
without waiting through a random initial interval. A normal percentage
update preserves droplets and bubbles unless the tank reaches an
empty/full/unknown endpoint. Radii vary from 1.05 to 2.4 model units; up
to 64 bubbles and 24 rings can coexist with the approved liquid
splash droplets. The stronger inward jet and slightly clearer
material contrast keep fizz legible when gravity points almost
directly toward the viewer. Gas is decorative and does not change
the measured charge or liquid volume. No actual pressure is measured
or simulated as a battery health metric.

At full or unknown charge all bubbles clear; when charging stops the
existing population finishes rising. Modal, background, navigation and
reduced-motion handling stop all particles. A separate SVG layer reuses
the stationary water mesh and cached free-surface solution rather than
rebuilding the high-resolution scene on every fizz frame. The shell
geometry is unchanged. Fizz-only small-wave mesh updates may be
throttled to roughly 15 FPS while the gas particles update independently;
motion-driven slosh and droplets retain the normal animation cadence.
A transient NOT_CHARGING report while still plugged in preserves the
illustrative plume for at most 4.5 seconds after the last CHARGING
sample. Repeated NOT_CHARGING samples do not renew that grace.
The textual status always reports the actual reading. Unplugging,
DISCHARGING, FULL, unavailable data and sustained charging pauses
stop new nucleation. The handset's observed 92% face-up pose and
148 mA charging current are covered by simulation regression tests,
along with a transient zero-current CHARGING browser case.

Regression coverage also checks the immediate charging plume, a real
browser touch, temporary plugged charging interruption, one-percent
updates, native polling scope, and actual mesh deformation after gas
bursts. The liquid remains a reduced-order wave model with an analytic
axial limit, not a fully coupled 3D multiphase fluid solver.

The positive plate wet/dry state is independent of charging telemetry.
After a completely dry idle, renewed immersion immediately attempts
a fresh group of bubbles, retrying if the wet region cannot yet contain
a valid bubble. Hydrostatic settling is finalized before testing wet
contact. Dry plates do not emit, and no restart requires a new charge
event. Regression tests exercise six dry-to-wet cycles at 25%, 65%
and 93%, plus browser navigation of the actual motion callback path.

Regression coverage verifies shell motion at 0% and 100%, settling, stage bounds, missing-first-sample and interrupted-stream recovery, stale callback rejection and watchdog cleanup when leaving Battery. The shell topology is unchanged.

## Navigation precision and spatial instrument refinement

Compass remains the reference for case geometry, real handheld pose,
transparent edges, one primary reading and compact commands. GPS uses
a clean overhead north-up sky chart when nearly flat, with solid
elevation rings and measured satellites; tilt exposes the hemisphere.
Use a small hysteresis band near flat to avoid switching on table
inclination or sensor jitter. Precision GPS and Points capture instead
share a strictly planar uncertainty field, with an initially 10 m,
expand-only metre scale. The displayed uncertainty radius is
proportional to the measured estimate; no decorative depth or animation.
Distance Live and Path use a north-up field sketch rather than a survey
plate. The sketch fills the stage with an equal-scale horizontal plane,
sparse metric grid, true-north marker and a labeled 1-2-5 metre scale
bar. Live shows the two actual endpoint uncertainty radii and direct
connection; Path shows explicit numbered vertices and valid closed area.
Phone tilt does not change their geometry. The sketch is a relative
projection, not a map, terrain or elevation model.

Acceleration, rotation and vibration are three-axis sensor-space plots,
not flat instrument faces. Use a readable oblique baseline, with a
bounded change driven by measured handheld inclination; remap hardware
axes into screen coordinates exactly once. Numeric measurements and
time-series samples retain their original reference. Subscribe to
gravity only during the selected measurement. Preserve the explicitly
flat absolute four-vial level and differential level for legibility,
and the magnetic front elevation for its signed axial representation.
Scalar meters, charts, spectrum, acoustic and cardiac time traces,
and camera-based measurements retain their appropriate current
representations rather than receiving decorative depth.


## Altimeter: vertical separation

Replace the generic dial with two thin horizontal wireframe planes in
a fixed orthographic oblique view. The neutral reference is zero; the
accented current plane rises and falls only with measured pressure-derived
relative altitude. The signed vertical axis starts at ±5 m and expands
on 1-2-5 decade steps, never contracting until Zero or a new session.
Horizontal plane width is symbolic, not a measured distance. Only
vertical separation represents metres. Coincident surfaces draw once at
zero; no current plane or indicator is shown without a valid reading.
Phone tilt does not change the vertical axis or hide the separation.
No terrain, invented absolute elevation or decorative animation.


### Barometric stability

The elevation plane and headline consume the same stabilized relative
reading; raw pressure-derived change stays in Details. The foreground
engine establishes the reference from at least four distinct samples
spanning 250 ms, uses a three-sample median to reject isolated spikes,
and estimates short-term noise from detrended residuals. A stable
reading releases only after sustained pressure change beyond a
noise-adaptive 0.22–0.85 m threshold; tracking uses a faster
time-dependent filter and settles only when recent variation and trend
are small. The displayed tenth-metre resolution is not an accuracy
claim. Geometry is not redrawn for an unchanged reading. The reference
survives pause and missing samples, but the live plane is withheld
until fresh samples re-establish the estimate. Zero captures the
filtered altitude. The raw pressure and stability threshold are
diagnostics, not certified uncertainty. Constant-speed elevator
movement must not be gated by the accelerometer. Weather and air
currents remain indistinguishable from true pressure-derived changes.

## Current feature-specific refinements
- Structural front strokes 0.8 CSS px, minor 0.6, hidden 0.55 (2.5/3.5 dash, 28% foreground); accent 1.05. Front opacity 80%, minor 50%. SVG non-scaling and Canvas independent of zoom; preserve filled occupied Tetris cells.
- Coin launches from neutral circular plane, rises and rotates on bounded ballistic trajectory, lands on chosen face. Mesh support height prevents penetration. Flick shifts landing up to 0.36 world units; tilt alone never translates. Repeat shakes extend same flight without resampling. Reduced motion lands immediately; background resets to plane.
- Level uses four projected capsule vials for horizontal, vertical and diagonals, signed screen-frame gravity, high-end bubble travel saturated at ±10°, relative captured axis ±5°. Missing input gives no fabricated reading. Altimeter uses bounded timestamp-driven median spike rejection, adaptive noise threshold and sustained-change tracking; headline, plane and history agree.
- Sensor XYZ uses right-handed screen-oriented projection, signed components, equal scales and independent magnitude. Front preserves natural XY; Z remains signed. Vector/History share 20-second history. Known optical channels use semantic R/G/G/B, unknown parity neutral; monochrome keeps labels/patterns. Face landmarks map through crop/aspect/buffer crop/rotation; inter-eye distance is in sensor pixels.
- Codes Generate and saved cards share 260×164 rounded Standard mesh, radius 16, depth 2, 106 perimeter points, seven bands, two caps (744 polygons). White print substrate/sidewall is a semantic exception. Stationary pose is exactly front-on at every handset angle. Gravity changes cause transient response capped at 12°, .006 threshold, 145 ms decay and 55 ms smoothing; no stationary loop. Foreground ownership and exact source PNG/payload remain. Presentation and quarter-turns use centered bounded 220 ms disposable transform; reduced motion uses final pose. Dismissal, resize, code-only switching and background cancel motion. Physical tilt and scanning need handheld acceptance.


### Card printed substrate

The card preview uses a bounded spring and a subtle clipped sheen on the
blank printed substrate only. The sheen does not overlay code modules or
quiet zones; geometry wireframes remain governed by the existing line rules.
Reduced motion disables the reveal and sheen. The separate flat scan canvas
is never transformed or recolored by this effect.
