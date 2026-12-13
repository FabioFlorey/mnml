'use strict';

function satelliteGraphic(list) {
  if (!Array.isArray(list)) list = [];
  const tilt = Math.hypot(stageCamera.right[2], stageCamera.up[2]);
  skyOverhead = tilt <= (skyOverhead ? 0.2 : 0.13);
  const cam = skyOverhead ? InstrumentGeometry.camera([0, 0, 1]) : stageCamera,
    r = 108,
    cx = 160,
    cy = 143,
    project = (v) => cam.project(v, cx, cy, r),
    nodes = [];
  const pos = (az, el) => [
    Math.sin(az) * Math.cos(el),
    Math.cos(az) * Math.cos(el),
    Math.sin(el),
  ];
  // Orthographic overhead sky chart: no coincident back edges, no dashed
  // "hidden" meridians. The same angular coordinates drive the tilted dome.
  if (cam.flat) {
    for (const e of [0, 30, 60])
      nodes.push(
        svgNode('circle', {
          cx,
          cy,
          r: r * Math.cos((e * Math.PI) / 180),
          class: e === 0 ? 'instrument-case' : 'instrument-line',
        })
      );
    for (let a = 0; a < 8; a++) {
      const az = (a * Math.PI) / 4,
        p = project(pos(az, 0));
      nodes.push(gLine(cx, cy, ...p));
    }
    nodes.push(gCircle(cx, cy, 2), gText(cx + 12, cy - 7, '90°'));
  } else {
    const curve = (points) => {
      for (const visible of [false, true]) {
        let d = '';
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1],
            b = points[i];
          if (
            InstrumentGeometry.dot(
              a.map((x, j) => x + b[j]),
              cam.eye
            ) >
              0 !==
            visible
          )
            continue;
          d += 'M' + project(a).join(' ') + 'L' + project(b).join(' ');
        }
        if (d)
          nodes.push(
            svgNode('path', {
              d,
              class: visible ? 'instrument-case' : 'instrument-rear',
            })
          );
      }
    };
    for (const e of [0, 30, 60])
      curve(
        Array.from({ length: 97 }, (_, i) =>
          pos((i * Math.PI) / 48, (e * Math.PI) / 180)
        )
      );
    for (let a = 0; a < 8; a++)
      curve(
        Array.from({ length: 25 }, (_, i) =>
          pos((a * Math.PI) / 4, (i * Math.PI) / 48)
        )
      );
  }
  for (const [a, label] of [
    [0, 'N'],
    [90, cardinal(90)],
    [180, 'S'],
    [270, cardinal(270)],
  ]) {
    const p = project(pos((a * Math.PI) / 180, 0));
    nodes.push(
      gText(cx + (p[0] - cx) * 1.13, cy + (p[1] - cy) * 1.13 + 3, label)
    );
  }
  if (cam.flat)
    for (const e of [30, 60]) {
      const p = project(pos(Math.PI / 8, (e * Math.PI) / 180));
      nodes.push(gText(p[0] + 5, p[1] - 3, e + '°'));
    }
  for (const p of list) {
    if (
      !finite(p.azimuth) ||
      !finite(p.elevation) ||
      p.elevation < 0 ||
      p.elevation > 90
    )
      continue;
    const v = pos((p.azimuth * Math.PI) / 180, (p.elevation * Math.PI) / 180),
      xy = project(v);
    nodes.push(
      svgNode('circle', {
        cx: xy[0],
        cy: xy[1],
        r: p.used ? 3.8 : 2.8,
        class: p.used ? 'sky-satellite used' : 'sky-satellite',
        ...(!cam.flat && InstrumentGeometry.dot(v, cam.eye) < 0
          ? { 'stroke-dasharray': '2 2' }
          : {}),
      })
    );
  }
  graphic(nodes, mText('GNSS sky hemisphere'));
  const svg = $('instrument-graphic');
  svg.setAttribute('viewBox', '0 0 320 280');
  svg.dataset.navigationView = cam.flat ? 'sky-flat' : 'sky-dome';
}
function spectrumGraphic(bands) {
  if (!Array.isArray(bands) || bands.length !== 72 || !bands.every(finite))
    bands = [];
  const x = (i) => 35 + (i * 279) / 72,
    y = (v) => 174 - Math.max(0, Math.min(1, (v + 100) / 100)) * 152,
    nodes = [];
  for (const db of [0, -25, -50, -75, -100])
    nodes.push(gLine(35, y(db), 314, y(db)), gText(17, y(db) + 3, String(db)));
  for (const f of [31.25, 125, 500, 2000, 8000]) {
    const pos = x((Math.log(f / 31.25) / Math.log(256)) * 72);
    nodes.push(
      gLine(pos, 22, pos, 174),
      gText(
        Math.max(38, Math.min(302, pos)),
        191,
        f >= 1000 ? f / 1000 + 'k' : rounded(f, 0)
      )
    );
  }
  const peak = bands.length ? Math.max(...bands) : null;
  for (let i = 0; i < bands.length; i++)
    nodes.push(
      gLine(
        x(i + 0.5),
        174,
        x(i + 0.5),
        y(bands[i]),
        bands[i] === peak && i === bands.indexOf(peak)
      )
    );
  nodes.push(gText(160, 207, readingText('Hz · logarithmic')));
  graphic(
    nodes,
    readingText(
      bands.length
        ? 'Live spectrum amplitude dBFS versus frequency'
        : 'Spectrum axes; waiting for audio'
    )
  );
}
// A paired orientation must be fresh and close to the magnetic sample.
// Game rotation is independent of the magnetometer. Its yaw origin is
// aligned once to the absolute sensor, not continuously re-zeroed.
function fieldPose(list, field) {
  const G = InstrumentGeometry;
  const fresh = (s) => s && finite(s.ageMs) && s.ageMs >= 0 && s.ageMs <= 500;
  const paired = (a, b) =>
    fresh(a) &&
    fresh(b) &&
    Math.abs(
      finite(a.sampleMs) && finite(b.sampleMs)
        ? a.sampleMs - b.sampleMs
        : a.ageMs - b.ageMs
    ) <= 150;
  const absolute =
      toolSensor(list, 'rotation_vector') ||
      toolSensor(list, 'geomagnetic_rotation_vector'),
    game = toolSensor(list, 'game_rotation_vector');
  const aq =
    paired(field, absolute) &&
    !(finite(absolute.accuracy) && absolute.accuracy < 2)
      ? quaternion(absolute)
      : null;
  const gq = paired(field, game) ? quaternion(game) : null;
  if (gq) {
    if (!magneticAnchor && aq && paired(absolute, game))
      magneticAnchor = G.magneticYawAnchor(aq, gq);
    if (magneticAnchor)
      return { q: G.multiplyQuaternion(magneticAnchor, gq), frame: 'world' };
    return { q: gq, frame: 'local' };
  }
  // Do not jump to a magnetic heading after the independent reference
  // has been established: a missing/stale game sample means phone axes.
  if (!magneticAnchor && aq) return { q: aq, frame: 'world' };
  return { q: null, frame: 'phone' };
}
/** Separate projected pole labels in model space without reading SVG layout on every sample.
 * The monospaced label boxes reserve one extra character for depth symbols.
 * Only displaced labels receive a leader. The underlying axes stay fixed.
 */
function spaceFieldLabels(nodes, labels) {
  const occupied = [];
  for (const label of labels) {
    const x = Number(label.getAttribute('x')), y = Number(label.getAttribute('y'));
    const half = 3.4 * (label.textContent.length + 1);
    const left = Math.max(half + 2, Math.min(318 - half, x));
    for (const offset of [0, -16, 16, -32, 32, -48, 48]) {
      const row = y + offset;
      if (row < 10 || row > 234 || occupied.some(/** Reject candidate label boxes that meet another label. */ box =>
        Math.abs(box.y - row) < 14 && Math.abs(box.x - left) < box.half + half)) continue;
      if (offset) nodes.unshift(gLine(x, y - 3, left, row - 3 - Math.sign(offset)*7));
      label.setAttribute('x', left);
      label.setAttribute('y', row);
      occupied.push({x:left, y:row, half});
      break;
    }
  }
}
/** Project measured components and the selected reference frame, reserving room for the magnetic caption. */
function fieldGraphic(v, pose = null) {
  const magnetic = tool === 'magnetic',
    frame = pose?.frame || 'phone',
    q = pose?.q;
  const G = InstrumentGeometry,
    limit = magnetic ? G.fieldScale(v) : 1;
  const screen = (p) => {
    const [x, y, z] = p;
    return (
      [
        [x, y, z],
        [y, -x, z],
        [-x, -y, z],
        [-y, x, z],
      ][toolRotation] || p
    );
  };
  const inverse = q ? [-q[0], -q[1], -q[2], q[3]] : null;
  // The whole reference sphere is seen through the fixed display plane.
  // Never apply the device pose to the handset silhouette.
  const worldToView = (p) =>
    magnetic ? screen(inverse ? G.rotate(inverse, p) : p) : sensorPlotScreen(p);
  const field = v ? screen(v) : null,
    n = unitVector(field);
  const cam = magnetic ? G.camera([0, 0, 1]) : sensorPlotCamera();
  const project = (p) =>
      cam.project(p, 160, magnetic ? 119 : 105, magnetic ? 98 : 84),
    center = project([0, 0, 0]),
    nodes = [];
  const curves = [];
  for (const axis of [0, 1, 2])
    curves.push(
      Array.from({ length: 97 }, (_, i) => {
        const a = (i * 2 * Math.PI) / 96,
          p = [0, 0, 0];
        p[(axis + 1) % 3] = Math.cos(a);
        p[(axis + 2) % 3] = Math.sin(a);
        return worldToView(p);
      })
    );
  for (const visible of [false, true])
    for (const curve of curves) {
      let d = '';
      for (let i = 1; i < curve.length; i++) {
        const a = curve[i - 1],
          b = curve[i];
        if (
          InstrumentGeometry.dot(
            a.map((x, j) => x + b[j]),
            cam.eye
          ) >
            0 !==
          visible
        )
          continue;
        d += 'M' + project(a).join(' ') + 'L' + project(b).join(' ');
      }
      nodes.push(
        svgNode('path', {
          d,
          class: visible ? 'instrument-case' : 'instrument-rear',
          ...(magnetic ? { 'data-field-grid': '' } : {}),
        })
      );
    }
  const poleLabels = [];
  const labels =
    frame === 'world'
      ? ['E', 'N', mText('Up')]
      : frame === 'local'
        ? ['X', 'Y', mText('Up')]
        : ['X', 'Y', 'Z'];
  for (const [i, p] of [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].entries()) {
    const point = worldToView(p),
      a = project(point.map((x) => -x)),
      b = project(point);
    const axis = G.line(center, b, 'instrument-line');
    if (magnetic) axis.dataset.fieldAxis = labels[i];
    const dx = b[0] - center[0],
      dy = b[1] - center[1],
      length = Math.hypot(dx, dy),
      off = length > 1e-5 ? 12 / length : 0;
    // A pole viewed head-on has no unique screen direction. Place
    // its label to the side and mark the depth instead of inventing one.
    const axial = magnetic && length < 8;
    const label = axial ? labels[i] + (point[2] > 0 ? ' ⊙' : ' ⊗') : labels[i];
    const positive = axial
      ? gText(160 + 54, 119 + 3, label)
      : gText(b[0] + dx * off, b[1] + dy * off + 3, label);
    nodes.push(G.line(a, center, 'instrument-rear'), axis, positive);
    if (magnetic) poleLabels.push(positive);
    if (magnetic && i === 2 && q) {
      positive.dataset.fieldPole = 'up';
      const down = axial
        ? gText(160 - 54, 119 + 3, mText('Down') + (point[2] > 0 ? ' ⊗' : ' ⊙'))
        : gText(a[0] - dx * off, a[1] - dy * off + 3, mText('Down'));
      down.dataset.fieldPole = 'down';
      nodes.push(down);
      poleLabels.push(down);
    }
  }
  let handset = null;
  if (magnetic) {
    spaceFieldLabels(nodes, poleLabels);
    const outline = gCircle(...center, 98);
    outline.dataset.fieldGrid = '';
    nodes.push(outline);
    // Flat front elevation; the screen, earpiece and body are static
    // even when display rotation or sensor orientation changes.
    handset = svgNode('g', { 'data-field-phone': '', 'aria-hidden': 'true' });
    handset.append(
      svgNode('rect', {
        x: 140,
        y: 80,
        width: 40,
        height: 78,
        rx: 4,
        class: 'instrument-case',
      }),
      svgNode('rect', {
        x: 144,
        y: 87,
        width: 32,
        height: 65,
        rx: 2,
        class: 'instrument-line',
      }),
      G.line([156, 84], [164, 84], 'instrument-line')
    );
  }
  const arrowNodes = [],
    reading = magnetic ? G.fieldDisplay(field, limit, 98) : null;
  if (n) {
    const end = magnetic
      ? center.map((x, i) => x + reading.offset[i])
      : project(n);
    const shaft = G.line(center, end, 'instrument-accent');
    shaft.dataset.fieldVector = '';
    if (magnetic) {
      shaft.dataset.fieldLength = String(reading.length);
      shaft.dataset.fieldInclination = String(reading.inclination);
    }
    arrowNodes.push(shaft);
    const dx = end[0] - center[0],
      dy = end[1] - center[1],
      len = Math.hypot(dx, dy),
      head = Math.min(8, len * 0.35);
    if (len > 1e-6) {
      const x = dx / len,
        y = dy / len,
        arrow = G.path(
          [
            [
              end[0] - head * x - head * 0.5 * y,
              end[1] - head * y + head * 0.5 * x,
            ],
            end,
            [
              end[0] - head * x + head * 0.5 * y,
              end[1] - head * y - head * 0.5 * x,
            ],
          ],
          'instrument-accent'
        );
      if (magnetic) arrow.dataset.fieldTip = '';
      arrowNodes.push(arrow);
    } else if (magnetic) {
      // No azimuth for a vector directed through the display. Circle
      // radius retains exactly the same strength scale; dot/cross gives
      // its signed depth. There is deliberately no artificial arrow.
      shaft.setAttribute('visibility', 'hidden');
      const ring = gCircle(...center, reading.length, true);
      ring.dataset.fieldAxialRing = '';
      arrowNodes.push(ring);
      const toward = !reading.behind,
        mark = gCircle(...center, 4.5, true);
      mark.dataset.fieldDepth = toward ? 'toward' : 'away';
      arrowNodes.push(mark);
      if (toward)
        arrowNodes.push(
          svgNode('circle', {
            cx: center[0],
            cy: center[1],
            r: 1.6,
            class: 'field-depth-dot',
          })
        );
      else
        arrowNodes.push(
          G.line(
            [center[0] - 2.5, center[1] - 2.5],
            [center[0] + 2.5, center[1] + 2.5],
            'instrument-accent'
          ),
          G.line(
            [center[0] - 2.5, center[1] + 2.5],
            [center[0] + 2.5, center[1] - 2.5],
            'instrument-accent'
          )
        );
    } else arrowNodes.push(gCircle(...end, 2.4, true));
  }
  if (magnetic && arrowNodes.length) {
    // Viewer depth, not the sign of a raw sensor axis. Draw the back
    // arrow before the handset and distinguish it even on monochrome.
    const behind = reading.behind,
      group = svgNode('g', {
        'data-field-arrow-depth': behind ? 'behind' : 'front',
      });
    group.append(...arrowNodes);
    if (behind) {
      nodes.push(group);
      if (handset) nodes.push(handset);
    } else {
      if (handset) nodes.push(handset);
      nodes.push(group);
    }
  } else {
    if (handset) nodes.push(handset);
    nodes.push(...arrowNodes);
  }
  if (!reading?.axial) nodes.push(gCircle(...center, 2));
  const frameLabel =
    frame === 'world'
      ? 'Magnetic reference'
      : frame === 'local'
        ? 'Local reference'
        : 'Phone axes';
  if (magnetic)
    nodes.push(
      gText(160, 253, mNumber(String(limit)) + ' µT · ' + mText(frameLabel))
    );
  graphic(
    nodes,
    magnetic
      ? mText(frameLabel)
      : 'Acceleration direction relative to phone axes'
  );
  if (magnetic) {
    const svg = $('instrument-graphic');
    svg.setAttribute('viewBox', '0 0 320 262');
    svg.dataset.fieldScale = String(limit);
    svg.dataset.fieldFrame = frame;
    svg.dataset.fieldView = 'handheld';
    svg.dataset.fieldPose = q ? 'tracked' : 'relative';
  }
}
// Abstract sensor-space plots need all three axes even when the phone
// is flat. Preserve a legible oblique baseline and respond to measured
// pitch/roll by a bounded change of the shared orthographic camera.
// Rotate the hardware axes into the screen basis exactly once.
function sensorPlotCamera() {
  const x = stageCamera.flat ? 0 : stageCamera.right[2],
    y = stageCamera.flat ? 0 : stageCamera.up[2];
  return InstrumentGeometry.camera([
    InstrumentGeometry.clamp(0.42 + x * 0.32, 0.16, 0.68),
    InstrumentGeometry.clamp(0.54 + y * 0.32, 0.26, 0.8),
    0.85,
  ]);
}
function sensorPlotScreen(p) {
  const [x, y, z] = p;
  return (
    [
      [x, y, z],
      [y, -x, z],
      [-x, -y, z],
      [-y, x, z],
    ][toolRotation] || p
  );
}
function sensorPlotProjection(cam, cx, cy, scale) {
  return (p) => cam.project(sensorPlotScreen(p), cx, cy, scale);
}
function sensorPlotEye(cam, p) {
  return dot(sensorPlotScreen(p), cam.eye);
}

function motionFrame(cam, project, extent = 1) {
  const nodes = [],
    center = project([0, 0, 0]);
  for (let i = 0; i < 3; i++) {
    const p = [0, 0, 0];
    p[i] = extent;
    const a = project(p.map((x) => -x)),
      b = project(p);
    nodes.push(
      InstrumentGeometry.line(a, center, 'instrument-rear'),
      InstrumentGeometry.line(center, b, 'instrument-line'),
      gText(b[0], b[1] - 6, ['X', 'Y', 'Z'][i])
    );
  }
  return nodes;
}
function rotationGraphic(v) {
  const cam = sensorPlotCamera(),
    project = sensorPlotProjection(cam, 160, 103, 84),
    nodes = [];
  for (const front of [false, true])
    for (let axis = 0; axis < 3; axis++) {
      let d = '';
      for (let i = 0; i < 96; i++) {
        const point = (a) => {
          const p = [0, 0, 0];
          p[(axis + 1) % 3] = Math.cos(a);
          p[(axis + 2) % 3] = Math.sin(a);
          return p;
        };
        const a = point((i * 2 * Math.PI) / 96),
          b = point(((i + 1) * 2 * Math.PI) / 96);
        if (
          sensorPlotEye(
            cam,
            a.map((x, j) => x + b[j])
          ) >=
            0 !==
          front
        )
          continue;
        d += 'M' + project(a).join(' ') + 'L' + project(b).join(' ');
      }
      nodes.push(
        svgNode('path', {
          d,
          class: front ? 'instrument-case' : 'instrument-rear',
        })
      );
    }
  nodes.push(gCircle(160, 103, 84), ...motionFrame(cam, project, 1.14));
  const rotation = InstrumentGeometry.angularArc(v);
  if (rotation?.axis) {
    const axis = rotation.axis,
      p = project(axis.map((x) => x * 1.08)),
      q = project(axis.map((x) => -x * 1.08));
    const line = InstrumentGeometry.line(q, p, 'instrument-accent');
    line.dataset.rotationAxis = '';
    nodes.push(line);
    const arc = rotation.points.map((v) => project(v.map((x) => x * 0.76)));
    const path = InstrumentGeometry.path(arc, 'instrument-accent');
    path.dataset.rotationArc = '';
    nodes.push(path);
    const end = arc.at(-1),
      prev = arc.at(-2),
      dx = end[0] - prev[0],
      dy = end[1] - prev[1],
      len = Math.hypot(dx, dy);
    if (len > 1e-4) {
      const ux = dx / len,
        uy = dy / len,
        head = Math.min(
          7,
          arc.reduce((sum, p, i) =>
            i ? sum + Math.hypot(p[0] - arc[i - 1][0], p[1] - arc[i - 1][1]) : 0
          ) * 0.35
        );
      nodes.push(
        InstrumentGeometry.path(
          [
            [
              end[0] - head * ux - head * 0.55 * uy,
              end[1] - head * uy + head * 0.55 * ux,
            ],
            end,
            [
              end[0] - head * ux + head * 0.55 * uy,
              end[1] - head * uy - head * 0.55 * ux,
            ],
          ],
          'instrument-accent'
        )
      );
    }
    nodes.push(gCircle(...p, 2.4, true));
  }
  nodes.push(
    gCircle(160, 103, 2),
    gText(160, 202, mNumber(String(rotation?.limit || 360)) + ' °/s / 360°')
  );
  graphic(nodes, 'Rotation speed');
  $('instrument-graphic').dataset.motionGeometry = 'rotation';
}
function vibrationGraphic(sensor) {
  const cam = sensorPlotCamera(),
    project = sensorPlotProjection(cam, 160, 100, 58),
    nodes = [];
  const points = Array.isArray(sensor?.vibrationWindow)
    ? sensor.vibrationWindow
        .slice(-128)
        .filter((p) => Array.isArray(p) && p.length === 3 && p.every(finite))
    : [];
  const latest = vector(sensor);
  const limit = InstrumentGeometry.vibrationScale(
    [...points, ...(latest ? [latest] : [])],
    sensor?.peak
  );
  for (const front of [false, true])
    for (let axis = 0; axis < 3; axis++)
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const p = [0, 0, 0],
            q = [0, 0, 0];
          p[axis] = -1;
          q[axis] = 1;
          p[(axis + 1) % 3] = q[(axis + 1) % 3] = a;
          p[(axis + 2) % 3] = q[(axis + 2) % 3] = b;
          if (
            sensorPlotEye(
              cam,
              p.map((x, j) => x + q[j])
            ) >=
              0 !==
            front
          )
            continue;
          nodes.push(
            InstrumentGeometry.line(
              project(p),
              project(q),
              front ? 'instrument-case' : 'instrument-rear'
            )
          );
        }
  nodes.push(...motionFrame(cam, project, 1.18), gCircle(160, 100, 2));
  const sampleProject = (p) => project(p.map((x) => x / limit));
  if (points.length > 1) {
    const path = InstrumentGeometry.path(
      points.map(sampleProject),
      'instrument-accent'
    );
    path.dataset.vibrationTrace = '';
    nodes.push(path);
  }
  if (latest) {
    const end = sampleProject(latest);
    nodes.push(
      InstrumentGeometry.line([160, 100], end, 'instrument-line'),
      gCircle(...end, 3, true)
    );
  }
  nodes.push(gText(160, 202, '±' + mNumber(rounded(limit, 2)) + ' m/s²'));
  graphic(nodes, 'Vibration RMS');
  $('instrument-graphic').dataset.motionGeometry = 'vibration';
}
function motionGraphic(v, value, label) {
  if (label === 'Rotation speed') {
    rotationGraphic(v);
    return;
  }
  fieldGraphic(v);
  $('instrument-graphic').setAttribute(
    'aria-label',
    mText(label) + ' · X / Y / Z'
  );
}
function syncMagneticTabs(mode) {
  const tabs = $('magnetic-modes');
  tabs.hidden = !mode;
  if (!mode) return;
  const parent = mode === 'locate' ? $('dipole-view') : $('instrument-view'),
    target = parent.querySelector('.section-title').nextElementSibling;
  if (target !== tabs) parent.insertBefore(tabs, target);
  if (!tabs.syncCarousel)
    tabs.syncCarousel = toolCarousel(
      tabs,
      [...tabs.querySelectorAll('[data-magnetic-mode]')],
      mode
    );
  else tabs.syncCarousel(mode);
}
function finderGraphic(delta) {
  // Signed logarithmic scale with honest labeled ticks. All marks lie on
  // the same projected face; the unit is kept outside the 3D housing.
  const G = InstrumentGeometry,
    limit = finite(delta) ? G.fieldScale([delta, 0, 0]) : 100;
  const pos = (v) =>
    (118 * Math.sign(v) * Math.log1p(Math.abs(v) / 5)) / Math.log1p(limit / 5);
  const nodes = G.rectangle(stageCamera, 160, 103, 278, 98, 15),
    face = nodes.at(-1);
  face.append(
    svgNode('rect', {
      x: -130,
      y: -40,
      width: 260,
      height: 80,
      rx: 6,
      class: 'level-beam-inner',
    }),
    G.line([-118, 0], [118, 0])
  );
  for (const v of [-limit, -10, 0, 10, limit]) {
    const x = pos(v);
    face.append(
      G.line([x, -6], [x, 6], 'instrument-line'),
      gText(x, 26, v > 0 ? '+' + v : String(v))
    );
  }
  if (finite(delta)) {
    const x = pos(delta);
    face.append(
      svgNode('rect', {
        x: Math.min(0, x),
        y: -9,
        width: Math.max(0.5, Math.abs(x)),
        height: 18,
        rx: 2,
        class: 'magnetic-fill',
      }),
      gCircle(x, 0, 3, true)
    );
  }
  nodes.push(gText(160, 182, 'µT Δ'));
  graphic(nodes, mText('Relative magnetic field'));
}
function magneticACGraphic(field) {
  // Fixed logarithmic axis from zero to 100 µT, no invented reading.
  const nodes = [
    gLine(54, 168, 292, 168),
    gText(105, 193, '50 Hz'),
    gText(235, 193, '60 Hz'),
  ];
  for (const value of [0, 0.1, 1, 10, 100]) {
    const y = 168 - (140 * Math.log1p(value * 10)) / Math.log(1001);
    nodes.push(
      svgNode('line', { x1: 54, y1: y, x2: 292, y2: y, class: 'ping-grid' }),
      gText(27, y + 4, mNumber(String(value)))
    );
  }
  for (const [i, v] of [field?.ac50, field?.ac60].entries()) {
    if (!finite(v)) {
      nodes.push(gText(i ? 235 : 105, 98, '—'));
      continue;
    }
    const h =
      140 * Math.min(1, Math.log1p(Math.max(0, v) * 10) / Math.log(1001));
    nodes.push(
      svgNode('rect', {
        x: (i ? 235 : 105) - 25,
        y: 168 - h,
        width: 50,
        height: h,
        rx: 2,
        class: 'magnetic-fill',
      })
    );
  }
  nodes.push(gText(27, 14, 'µT'));
  graphic(nodes, mText('AC magnetic field at 50 and 60 Hz'));
}
