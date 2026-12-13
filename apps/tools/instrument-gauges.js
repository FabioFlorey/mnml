'use strict';

function levelVial(x, y, angle, length, slope, range = 10) {
  const G = InstrumentGeometry,
    h = 24,
    bw = 23,
    travel = length / 2 - bw / 2 - 3;
  const v = svgNode('g', {
    class: 'level-vial',
    transform:
      'translate(' + x + ' ' + y + ') rotate(' + (-angle * 180) / Math.PI + ')',
    'data-vial-angle': Math.round((angle * 180) / Math.PI),
    'data-slope': finite(slope) ? slope : '',
  });
  v.append(
    svgNode('rect', {
      x: -length / 2,
      y: -h / 2,
      width: length,
      height: h,
      rx: h / 2,
      class: 'level-glass',
    }),
    svgNode('rect', {
      x: -length / 2 + 3,
      y: -h / 2 + 3,
      width: length - 6,
      height: h - 6,
      rx: (h - 6) / 2,
      class: 'level-glass-inner',
    }),
    ...[-bw / 2 - 2, bw / 2 + 2].map((a) =>
      G.line([a, -h / 2 - 3], [a, h / 2 + 3], 'level-witness')
    )
  );
  if (finite(slope)) {
    const offset = G.vialOffset(slope, travel, range);
    v.append(
      svgNode('rect', {
        x: offset - bw / 2,
        y: -7,
        width: bw,
        height: 14,
        rx: 7,
        class: 'level-bubble',
        'data-offset': offset,
      })
    );
  }
  return v;
}
// Fixed 2D differential gauge: the baseline is the captured edge, not
// a projected phone pose. Scale is symmetric and expands beyond ±5°.
function compareGraphic(delta) {
  const G = InstrumentGeometry,
    limit = finite(delta) ? G.compareRange(delta) : 5,
    travel = 120,
    center = 160,
    tolerance = (travel * 0.2) / limit;
  const nodes = [
    svgNode('rect', {
      x: 20,
      y: 39,
      width: 280,
      height: 54,
      rx: 27,
      class: 'compare-track',
    }),
    svgNode('rect', {
      x: center - tolerance,
      y: 39,
      width: 2 * tolerance,
      height: 54,
      rx: Math.min(tolerance, 8),
      class: 'compare-target',
    }),
  ];
  for (let i = -5; i <= 5; i++) {
    const x = center + (travel * i) / 5;
    nodes.push(
      svgNode('line', {
        x1: x,
        y1: 30,
        x2: x,
        y2: i % 5 === 0 ? 38 : 35,
        class: i === 0 ? 'compare-zero' : 'compare-tick',
      })
    );
  }
  nodes.push(
    svgNode('line', {
      x1: center,
      y1: 32,
      x2: center,
      y2: 101,
      class: 'compare-zero',
    }),
    gText(40, 117, '−' + limit + '°'),
    gText(center, 117, '0°'),
    gText(280, 117, '+' + limit + '°')
  );
  if (finite(delta)) {
    const x = center + G.vialOffset(delta, travel, limit);
    nodes.push(
      svgNode('line', {
        x1: center,
        y1: 66,
        x2: x,
        y2: 66,
        class: 'compare-displacement',
      }),
      svgNode('circle', {
        cx: x,
        cy: 66,
        r: 15,
        class: 'compare-bubble',
        'data-offset': x - center,
        'data-aligned': Math.abs(delta) <= 0.2,
      })
    );
  }
  graphic(nodes, mText('Relative level bubble'));
  const svg = $('instrument-graphic');
  svg.setAttribute('viewBox', '0 0 320 137');
  svg.dataset.levelGraphic = 'compare';
  svg.dataset.compareRange = limit;
}
function syncCompare() {
  const active = tool === 'level' && compareMode,
    reference = $('level-reference'),
    clear = $('level-clear');
  $('level-compare-actions').hidden = !active;
  reference.hidden = !active;
  clear.hidden = !active;
  reference.disabled = !toolActive || comparePending;
  reference.setAttribute('aria-pressed', String(comparePending));
  clear.disabled = !comparePending && !finite(compareReference);
  $('level-placement').hidden = !active;
  $('instrument-view').dataset.levelMode =
    tool === 'level' ? (compareMode ? 'compare' : 'absolute') : '';
}
function pressureAltitude(p, reference = 1013.25) {
  const v =
    finite(p) && p > 0 && finite(reference) && reference > 0
      ? 44330 * (1 - Math.pow(p / reference, 0.190294957))
      : null;
  return finite(v) ? v : null;
}
function magneticDifference(v, ref) {
  return v && finite(ref) ? Math.hypot(...v) - ref : null;
}
function direction(angle) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][
    Math.round(angle / 45) % 8
  ];
}
function graphic(nodes, label) {
  cancelCompass();
  const svg = $('instrument-graphic');
  delete svg.dataset.surveyPlate;
  delete svg.dataset.navigationView;
  delete svg.dataset.elevationView;
  delete svg.dataset.elevationKey;
  delete svg.dataset.placement;
  delete svg.dataset.motionGeometry;
  delete svg.dataset.fieldScale;
  delete svg.dataset.fieldFrame;
  delete svg.dataset.fieldView;
  delete svg.dataset.fieldPose;
  delete svg.dataset.levelGraphic;
  delete svg.dataset.compareRange;
  svg.setAttribute('viewBox', '0 0 320 210');
  svg.toggleAttribute('hidden', !nodes.length);
  svg.setAttribute('aria-label', mText(label));
  svg.replaceChildren(...nodes);
}
const gLine = (x1, y1, x2, y2, accent = false) =>
  svgNode('line', {
    x1,
    y1,
    x2,
    y2,
    class: accent ? 'instrument-accent' : 'instrument-line',
  });
const gCircle = (cx, cy, r, accent = false) =>
  svgNode('circle', {
    cx,
    cy,
    r,
    class: accent ? 'instrument-accent' : 'instrument-line',
  });
function gText(x, y, value, accent = false) {
  const n = svgNode('text', {
    x,
    y,
    'text-anchor': 'middle',
    class: accent ? 'instrument-text accent' : 'instrument-text',
  });
  n.textContent = value;
  return n;
}
// Stationary case and sight index exist independently of sensor readings.
// The pose projects the case and rose together; only measured heading
// rotates the rose. No default north reading is ever displayed.
let compassDial = null,
  compassPlane = null,
  compassPose = null,
  stageCamera = InstrumentGeometry.camera(),
  compassValid = false,
  compassAngle = 0,
  compassTarget = 0,
  compassFrame = 0,
  compassClock = 0;
function cancelCompass(finish = false) {
  if (compassFrame && typeof cancelAnimationFrame === 'function')
    cancelAnimationFrame(compassFrame);
  compassFrame = 0;
  compassClock = 0;
  if (finish && compassDial && compassValid) {
    compassAngle = compassTarget;
    applyCompassAngle();
  } else if (!finish) {
    compassDial = null;
    compassPlane = null;
    compassPose = null;
    compassValid = false;
  }
}
function applyCompassAngle() {
  compassDial?.setAttribute('transform', 'rotate(' + -compassAngle + ')');
}
function animateCompass(now) {
  compassFrame = 0;
  if (
    !compassDial ||
    !compassValid ||
    !toolActive ||
    tool !== 'compass' ||
    document.hidden ||
    !sensorForeground
  )
    return;
  const dt = compassClock ? Math.min(50, now - compassClock) : 16;
  compassClock = now;
  compassAngle += (compassTarget - compassAngle) * (1 - Math.exp(-dt / 65));
  if (Math.abs(compassTarget - compassAngle) < 0.12) {
    compassAngle = compassTarget;
    compassClock = 0;
    applyCompassAngle();
    return;
  }
  applyCompassAngle();
  compassFrame = requestAnimationFrame(animateCompass);
}
function compassGraphic(h = null) {
  const svg = $('instrument-graphic'),
    valid = finite(h);
  if (!compassDial) {
    const nodes = InstrumentGeometry.ring(
      stageCamera,
      160,
      135,
      125,
      15,
      119,
      36
    );
    const plane = nodes.at(-1);
    const rotor = svgNode('g', {
      class: 'compass-dial',
      'aria-hidden': 'true',
    });
    rotor.append(gCircle(0, 0, 110), gCircle(0, 0, 86));
    for (let i = 0; i < 72; i++) {
      const a = (i * Math.PI) / 36,
        outer = 110,
        inner = i % 18 === 0 ? 94 : i % 6 === 0 ? 98 : i % 2 === 0 ? 102 : 106;
      rotor.append(
        gLine(
          Math.sin(a) * inner,
          -Math.cos(a) * inner,
          Math.sin(a) * outer,
          -Math.cos(a) * outer
        )
      );
    }
    for (const [angle, label] of [
      [0, 'N'],
      [45, 'NE'],
      [90, 'E'],
      [135, 'SE'],
      [180, 'S'],
      [225, 'SW'],
      [270, 'W'],
      [315, 'NW'],
    ]) {
      const a = (angle * Math.PI) / 180,
        n = gText(Math.sin(a) * 76, -Math.cos(a) * 76 + 5, cardinal(angle));
      n.setAttribute('class', 'compass-letter');
      rotor.append(n);
    }
    for (let d = 30; d < 360; d += 30) {
      if (d % 90 === 0) continue;
      const a = (d * Math.PI) / 180;
      rotor.append(gText(Math.sin(a) * 93, -Math.cos(a) * 93 + 3, String(d)));
    }
    // Outline south and north halves; accent only the north tip.
    rotor.append(
      svgNode('path', {
        d: 'M0 -63 L-12 0 L0 7 L12 0 Z',
        class: 'instrument-case compass-north',
      })
    );
    rotor.append(
      svgNode('path', {
        d: 'M0 -63 L-6 -31 L6 -31 Z',
        class: 'compass-north-tip',
      })
    );
    rotor.append(
      svgNode('path', {
        d: 'M0 63 L-12 0 L0 -7 L12 0 Z',
        class: 'instrument-line',
      }),
      gCircle(0, 0, 5)
    );
    plane.append(
      rotor,
      svgNode('path', {
        d: 'M-7 -126 L0 -114 L7 -126 Z',
        class: 'compass-index',
      })
    );
    svg.setAttribute('viewBox', '0 0 320 280');
    svg.removeAttribute('hidden');
    svg.replaceChildren(...nodes);
    compassDial = rotor;
    compassPlane = plane;
    compassPose = stageCamera.matrix.join(',');
  }
  const pose = stageCamera.matrix.join(',');
  if (compassPose !== pose) {
    const rotor = compassDial,
      index = compassPlane.querySelector('.compass-index'),
      nodes = InstrumentGeometry.ring(stageCamera, 160, 135, 125, 15, 119, 36);
    compassPlane = nodes.at(-1);
    compassPlane.append(rotor, index);
    svg.replaceChildren(...nodes);
    compassPose = pose;
  }
  svg.setAttribute(
    'aria-label',
    readingText(
      valid
        ? 'Compass with magnetic north needle and fixed heading index'
        : 'Compass case and fixed index; heading unavailable'
    )
  );
  if (!valid) {
    cancelCompass(true);
    compassValid = false;
    compassDial.setAttribute('visibility', 'hidden');
    return;
  }
  compassDial.setAttribute('visibility', 'visible');
  if (!compassValid) {
    compassValid = true;
    compassAngle = compassTarget = h;
    applyCompassAngle();
    return;
  }
  compassTarget =
    compassAngle + ((((h - compassAngle + 540) % 360) + 360) % 360) - 180;
  if (
    typeof requestAnimationFrame === 'function' &&
    !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    if (!compassFrame) compassFrame = requestAnimationFrame(animateCompass);
  } else {
    compassAngle = compassTarget;
    applyCompassAngle();
  }
}
function levelGraphic(l = null) {
  const G = InstrumentGeometry,
    plane = svgNode('g', { transform: 'translate(160 113)' });
  // Stable orthographic layout; all four physical vial axes are retained.
  // Their measured bubbles move; the housing never foreshortens.
  const nodes = [plane];
  plane.append(
    svgNode('rect', {
      x: -142,
      y: -103,
      width: 284,
      height: 206,
      rx: 12,
      class: 'instrument-case',
    })
  );
  plane.append(
    G.line([-132, 0], [132, 0], 'instrument-line'),
    G.line([0, -93], [0, 93], 'instrument-line')
  );
  const vials = [
    [-67, -45, 0, 108],
    [67, -45, Math.PI / 2, 80],
    [-67, 45, Math.PI / 4, 99],
    [67, 45, -Math.PI / 4, 99],
  ];
  for (const [x, y, a, len] of vials) {
    plane.append(levelVial(x, y, a, len, l ? G.vialSlope(l.x, l.y, a) : null));
    // Put the axis labels outside the vial rather than on its bubble.
    plane.append(
      gText(
        x + (a === Math.PI / 2 ? 39 : 0),
        y + (a === Math.PI / 2 ? 3 : -29),
        String(Math.round((a * 180) / Math.PI)) + '°'
      )
    );
  }
  graphic(
    nodes,
    readingText(l ? 'Spirit level' : 'Level housing; waiting for gravity')
  );
  $('instrument-graphic').setAttribute('viewBox', '0 0 320 226');
  $('instrument-graphic').dataset.levelGraphic = 'absolute';
  $('instrument-graphic').dataset.placement =
    l?.face === 'Face down'
      ? 'face-down'
      : l && l.tilt >= 65
        ? 'standing'
        : 'plane';
}
function phoneWireframe(q, project, camera, topClass = 'orientation-top') {
  const verts = [
    [-0.62, -1, -0.12],
    [0.62, -1, -0.12],
    [0.62, 1, -0.12],
    [-0.62, 1, -0.12],
    [-0.62, -1, 0.12],
    [0.62, -1, 0.12],
    [0.62, 1, 0.12],
    [-0.62, 1, 0.12],
  ];
  const world = verts.map((v) => rotateVector(q, v)),
    p = world.map(project);
  const faces = [
    { v: [0, 1, 2, 3], n: [0, 0, -1] },
    { v: [4, 5, 6, 7], n: [0, 0, 1] },
    { v: [0, 1, 5, 4], n: [0, -1, 0] },
    { v: [1, 2, 6, 5], n: [1, 0, 0] },
    { v: [2, 3, 7, 6], n: [0, 1, 0] },
    { v: [3, 0, 4, 7], n: [-1, 0, 0] },
  ];
  const visible = faces.map((f) => dot(rotateVector(q, f.n), camera) > 1e-6);
  const edges = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  const line = (a, b, cls) =>
    svgNode('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: cls });
  const front = [],
    rear = [];
  for (const [a, b] of edges) {
    const shown = faces.some(
      (f, i) => visible[i] && f.v.includes(a) && f.v.includes(b)
    );
    (shown ? front : rear).push(
      line(p[a], p[b], shown ? 'instrument-case' : 'instrument-rear')
    );
  }
  const points = (v) =>
    v.map((x) => project(rotateVector(q, x)).join(',')).join(' ');
  const screen = svgNode('polygon', {
    points: points([
      [-0.49, -0.82, 0.121],
      [0.49, -0.82, 0.121],
      [0.49, 0.77, 0.121],
      [-0.49, 0.77, 0.121],
    ]),
    class: visible[1] ? 'orientation-screen' : 'orientation-screen-hidden',
  });
  const top = line(
    project(rotateVector(q, [-0.34, 0.9, 0.121])),
    project(rotateVector(q, [0.34, 0.9, 0.121])),
    visible[1] ? topClass : 'instrument-rear'
  );
  // Distinguish the physical top even when the display is facing away.
  const topEdge = line(
    p[2],
    p[3],
    visible[4] || visible[0] ? topClass : 'instrument-rear'
  );
  return [...rear, screen, ...front, top, topEdge];
}
function orientationGraphic(q, relative = false) {
  if (!q) {
    graphic(
      [
        svgNode('rect', {
          x: 112,
          y: 16,
          width: 96,
          height: 178,
          rx: 9,
          class: 'instrument-case',
        }),
        svgNode('rect', {
          x: 120,
          y: 31,
          width: 80,
          height: 148,
          rx: 3,
          class: 'instrument-line',
        }),
        gLine(145, 23, 175, 23),
      ],
      readingText('Phone outline; orientation unavailable')
    );
    return;
  }
  const cam = InstrumentGeometry.worldCamera(),
    project = (v) => cam.project(v, 160, 128, 100);
  const base = project([0, 0, 0]),
    axes = [];
  for (const [v, label] of [
    [[1.32, 0, 0], relative ? 'X' : 'E'],
    [[0, 1.32, 0], relative ? 'Y' : 'N'],
    [[0, 0, 1.32], 'Up'],
  ]) {
    const end = project(v);
    axes.push(
      gLine(...base, ...end),
      gText(end[0], end[1] - 5, label === 'W' ? cardinal(270) : mText(label))
    );
  }
  graphic(
    [...axes, ...phoneWireframe(q, project, cam.eye)],
    readingText('Device orientation wireframe')
  );
  $('instrument-graphic').setAttribute('viewBox', '0 0 320 260');
}
function activityGraphic(count) {
  const nodes = InstrumentGeometry.ring(stageCamera, 160, 105, 90, 12, 84, 0),
    face = nodes.at(-1),
    p = (a, r) => [r * Math.sin(a), -r * Math.cos(a)];
  for (let i = 0; i < 100; i++) {
    const a = (i * Math.PI) / 50;
    face.append(
      InstrumentGeometry.line(
        p(a, i % 10 === 0 ? 66 : 76),
        p(a, 81),
        'instrument-line'
      )
    );
    if (i % 20 === 0) {
      const xy = p(a, 53);
      face.append(gText(xy[0], xy[1] + 3, String(i)));
    }
  }
  if (finite(count)) {
    const a = ((count % 100) * Math.PI) / 50;
    face.append(
      InstrumentGeometry.line([0, 0], p(a, 63), 'instrument-accent'),
      gCircle(0, 0, 4)
    );
  }
  graphic(nodes, mText('Session steps') + ' · 100 / 360°');
}
function idleGraphic() {
  if (tool === 'magnetic') {
    if (magneticMode === 'ac') magneticACGraphic(null);
    else if (magneticMode === 'finder') finderGraphic(null);
    else fieldGraphic(null);
    return;
  }
  if (tool === 'compass') compassGraphic();
  else if (tool === 'level') {
    if (compareMode) compareGraphic(null);
    else levelGraphic();
  } else if (tool === 'orientation') orientationGraphic();
  else if (tool === 'gps') {
    if (precisionMode) accuracyGraphic(null);
    else satelliteGraphic([]);
  } else if (tool === 'distance') {
    if (distanceMode === 'path') displayPath();
    else {
      distanceGraphic();
      syncDistanceControls();
    }
  } else if (tool === 'spectrum') spectrumGraphic(null);
  else if (tool === 'altitude') elevationGraphic(null);
  else if (tool === 'activity') activityGraphic(null);
  else if (tool === 'motion')
    motionGraphic(
      null,
      null,
      motionMode === 'rotation' ? 'Rotation speed' : 'G-force'
    );
  else if (tool === 'vibration') vibrationGraphic(null);
  else if (tool === 'sound')
    meterGraphic(null, -100, 0, null, 'Digital microphone amplitude, dBFS');
  else graphic([], 'Instrument');
}
// A vertical measurement is best seen as the separation of two
// horizontal planes. Fixed oblique projection keeps "up" readable in
// every phone pose; pressure, not handset motion, drives the height.
let elevationRange = 5,
  altimeter = new BarometricElevation(),
  altimeterReading = null,
  altimeterFreshAt = -Infinity;
function elevationGraphic(change) {
  const svg = $('instrument-graphic'),
    key = String(change) + '|' + elevationRange;
  if (
    svg.dataset.elevationView !== undefined &&
    svg.dataset.elevationKey === key
  )
    return;
  const G = InstrumentGeometry,
    L = G.elevationLayout(change, elevationRange),
    nodes = [];
  elevationRange = L.range;
  const zero = L.y(0),
    valid = finite(change),
    axis = 267;
  const line = (a, b, cls = 'instrument-line') => G.line(a, b, cls);
  // A signed, graduated vertical scale; all labels stay screen-upright.
  nodes.push(
    line([axis, L.y(L.range)], [axis, L.y(-L.range)], 'instrument-case')
  );
  for (let i = -5; i <= 5; i++) {
    const v = (i * L.range) / 5,
      y = L.y(v),
      major = i === 0 || Math.abs(i) === 5;
    nodes.push(
      line(
        [axis - (major ? 8 : 4), y],
        [axis + (major ? 5 : 3), y],
        major ? 'instrument-case' : 'instrument-line'
      )
    );
    if (major)
      nodes.push(
        gText(291, y + 3, mNumber((v > 0 ? '+' : '') + rounded(v, 2)))
      );
  }
  nodes.push(gText(291, 28, 'm'));
  nodes.push(line([238, zero], [axis - 9, zero], 'instrument-line'));
  // At zero, a single outline represents the coincident surfaces.
  if (!valid || change !== 0) {
    nodes.push(G.path(L.reference, 'instrument-case', true));
    nodes.push(
      line(L.reference[0], L.reference[2]),
      line(L.reference[1], L.reference[3])
    );
  }
  if (valid) {
    const y = L.y(change);
    if (change !== 0) {
      const measure = line([238, zero], [238, y], 'instrument-accent');
      measure.setAttribute('data-elevation-displacement', '');
      nodes.push(measure);
      nodes.push(line([238, y], [axis, y], 'instrument-accent'));
    }
    const plane = G.path(L.current, 'instrument-accent', true);
    plane.setAttribute('data-elevation-current', '');
    nodes.push(plane);
    nodes.push(
      svgNode('circle', { cx: axis, cy: y, r: 3, class: 'elevation-indicator' })
    );
  }
  graphic(nodes, 'Relative barometric altitude');
  svg.setAttribute('viewBox', '0 0 320 280');
  svg.dataset.elevationView = '';
  svg.dataset.elevationKey = String(change) + '|' + elevationRange;
}
/** Plot the sensor dial, marking optional intermediate graduations for compact stages. */
function meterGraphic(value, low, high, reference, label) {
  const cam = stageCamera,
    nodes = InstrumentGeometry.ring(cam, 160, 105, 91, 12, 85, 0),
    face = nodes.at(-1);
  const theta = (v) =>
    ((-125 + 250 * InstrumentGeometry.clamp((v - low) / (high - low), 0, 1)) *
      Math.PI) /
    180;
  const p = (a, r) => [r * Math.sin(a), -r * Math.cos(a)];
  const arc = Array.from({ length: 101 }, (_, i) =>
    p(theta(low + ((high - low) * i) / 100), 72)
  );
  face.append(InstrumentGeometry.path(arc, 'instrument-line'));
  for (let i = 0; i <= 20; i++) {
    const a = theta(low + ((high - low) * i) / 20);
    face.append(
      InstrumentGeometry.line(
        p(a, i % 5 === 0 ? 61 : 67),
        p(a, 72),
        'instrument-line'
      )
    );
  }
  for (let i = 0; i <= 4; i++) {
    const v = low + ((high - low) * i) / 4,
      pos = p(theta(v), 49);
    face.append(
      gText(
        pos[0],
        pos[1] + 3,
        mNumber(rounded(v, Math.abs(high - low) < 20 ? 1 : 0))
      )
    );
    if (i % 2) face.lastElementChild.setAttribute('data-minor-tick', '');
  }
  if (finite(reference)) {
    const a = theta(reference);
    face.append(InstrumentGeometry.line(p(a, 74), p(a, 81), 'instrument-case'));
  }
  if (finite(value)) {
    const a = theta(value);
    face.append(
      InstrumentGeometry.line(p(a, 0), p(a, 58), 'instrument-accent'),
      gCircle(0, 0, 4)
    );
  }
  graphic(nodes, label);
}
