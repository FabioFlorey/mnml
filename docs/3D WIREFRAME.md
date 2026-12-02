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

These are the Compass-derived baseline values from the fine-wireframe rules in [apps/monitor/monitor.css](../apps/monitor/monitor.css). Widths are CSS pixels at the displayed size, not arbitrary model-space units.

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
- Keep a compact numerical readout and its unit above the graphic. Use consistent precision and compact direction abbreviations where suitable. Do not attach variable-length explanatory sentences to live values.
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
- [apps/instruments/instruments.js](../apps/instruments/instruments.js) — Compass geometry, heading, lifecycle and animation.
- [shared/instrument-geometry.js](../shared/instrument-geometry.js) — coordinate system and projection primitives.
- [apps/monitor/monitor.css](../apps/monitor/monitor.css) — fine-wireframe styles.
- [tests/test_instrument_geometry.cjs](../tests/test_instrument_geometry.cjs) — projection and geometry regression.
- [tests/test_monitor_browser.mjs](../tests/test_monitor_browser.mjs) — instrument behavior, themes and responsive layout.
- [tests/test_instruments_visual_review.mjs](../tests/test_instruments_visual_review.mjs) — rendered visual states.

When a tool requires an exception, document the reason and preserve the common Compass-derived identity. Do not redesign Compass arbitrarily or use the specification as a reason to introduce decorative 3D.
