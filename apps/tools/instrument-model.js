'use strict';

const instrumentIconPaths = {
  magnet:
    'M65 45 V176 A95 95 0 0 0 255 176 V45 H192 V176 A32 32 0 0 1 128 176 V45 Z M65 94 H128 M192 94 H255',
  level:
    'M25 92 H295 V228 H25 Z M160 115 A45 45 0 1 1 159.9 115 M100 92 V228 M220 92 V228',
  cube: 'M160 22 L286 90 V230 L160 298 L34 230 V90 Z M34 90 L160 158 L286 90 M160 158 V298 M160 22 V158',
  altitude:
    'M25 260 L124 108 L170 172 L215 75 L295 260 Z M160 25 V100 M135 50 L160 25 L185 50',
  motion:
    'M160 160 L160 20 M125 55 L160 20 L195 55 M160 160 L296 215 M250 230 L296 215 L279 170 M160 160 L24 215 M40 170 L24 215 L70 230 M160 160 A25 25 0 1 0 160.1 160',
  vibration:
    'M12 160 H42 L62 75 L87 245 L112 75 L137 245 L162 75 L187 245 L212 75 L237 245 L262 160 H308',
  spectrum:
    'M18 275 H302 M40 275 V213 M80 275 V135 M120 275 V60 M160 275 V104 M200 275 V168 M240 275 V198 M280 275 V236',
  steps:
    'M85 35 A32 55 -20 1 1 84.9 35 M220 128 A32 55 20 1 1 219.9 128 M70 158 L105 148 M207 250 L242 260',
  gps: 'M160 16 A144 144 0 1 1 159.9 16 M160 68 A92 92 0 1 1 159.9 68 M160 5 V95 M160 225 V315 M5 160 H95 M225 160 H315',
};
function instrumentIcon(name) {
  if (!instrumentIconPaths[name]) return AppIcons.svg(name);
  const svg = svgNode('svg', {
    viewBox: '0 0 320 320',
    class: 'instrument-icon',
    'data-icon': name,
    'aria-hidden': 'true',
  });
  svg.append(
    svgNode('path', {
      d: instrumentIconPaths[name],
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 14,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    })
  );
  return svg;
}
function toolSensor(list, key) {
  const s =
    list.find((x) => sensorKey(x) === key && x.primary !== false) ||
    list.find((x) => sensorKey(x) === key);
  return s &&
    s.state === 'Reading' &&
    Array.isArray(s.values) &&
    finite(s.ageMs) &&
    (s.mode !== 0 || s.ageMs < 5000)
    ? s
    : null;
}
function vector(s) {
  return s?.values?.length >= 3 && s.values.slice(0, 3).every(finite)
    ? s.values.slice(0, 3)
    : null;
}
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function unitVector(v) {
  if (!v) return null;
  const n = Math.hypot(...v);
  return n > 1e-8 ? v.map((x) => x / n) : null;
}
function quaternion(s) {
  const v = vector(s);
  if (!v) return null;
  let w = s.values[3];
  if (s.values.length >= 4 && !finite(w)) return null;
  if (!finite(w)) w = Math.sqrt(Math.max(0, 1 - dot(v, v)));
  return unitVector([...v, w]);
}
function rotateVector(q, v) {
  const u = q.slice(0, 3),
    t = cross(u, v).map((x) => 2 * x),
    d = cross(u, t);
  return v.map((x, i) => x + q[3] * t[i] + d[i]);
}
function screenTop(rotation) {
  return (
    [
      [0, 1, 0],
      [-1, 0, 0],
      [0, -1, 0],
      [1, 0, 0],
    ][rotation] || [0, 1, 0]
  );
}
function compassMeasurement(list, rotation = 0) {
  const top = screenTop(rotation);
  for (const key of ['rotation_vector', 'geomagnetic_rotation_vector']) {
    const s = toolSensor(list, key),
      q = quaternion(s);
    if (q) {
      const v = rotateVector(q, top);
      if (Math.hypot(v[0], v[1]) < 0.15) return null;
      return {
        heading: ((Math.atan2(v[0], v[1]) * 180) / Math.PI + 360) % 360,
        source: sensorName(s),
        accuracy: s.accuracy,
        error:
          finite(s.values[4]) && s.values[4] >= 0
            ? (s.values[4] * 180) / Math.PI
            : null,
      };
    }
  }
  const grav = toolSensor(list, 'gravity') || toolSensor(list, 'accelerometer'),
    mag = toolSensor(list, 'magnetic_field'),
    g = unitVector(vector(grav)),
    m = vector(mag);
  if (!g || !m) return null;
  const east = unitVector(cross(m, g));
  if (!east || Math.hypot(...cross(m, g)) < 1) return null;
  const north = cross(g, east),
    e = dot(east, top),
    n = dot(north, top);
  if (Math.hypot(e, n) < 0.15) return null;
  return {
    heading: ((Math.atan2(e, n) * 180) / Math.PI + 360) % 360,
    source: 'Gravity + magnetometer',
    accuracy: mag.accuracy,
    error: null,
  };
}
function levelAngleText(value, signed = false) {
  if (!finite(value)) return '';
  const n = Math.round(Math.abs(value) * 10) / 10;
  return (
    (n === 0 ? '' : value < 0 ? '−' : signed ? '+' : '') + n.toFixed(1) + '°'
  );
}
function levelMeasurement(v, rotation = 0) {
  const g = unitVector(v);
  if (!g) return null;
  const top = screenTop(rotation),
    right = [top[1], -top[0], 0],
    x = dot(g, right),
    y = dot(g, top);
  return {
    x,
    y,
    tilt: (Math.acos(Math.min(1, Math.abs(g[2]))) * 180) / Math.PI,
    face: g[2] >= 0 ? 'Face up' : 'Face down',
    side: (Math.atan2(x, Math.abs(g[2])) * 180) / Math.PI,
    forward: (Math.atan2(y, Math.abs(g[2])) * 180) / Math.PI,
  };
}
// Compare along the physical edge selected at reference capture, not the
// current screen rotation. All reference values remain volatile.
let compareMode = false,
  compareReference = null,
  compareAxis = null,
  comparePending = false,
  compareCaptureAxis = null,
  compareWindow = [],
  compareLast = null;
const signedSlope = (g, axis) => {
  const u = unitVector(g);
  return u
    ? (Math.asin(Math.max(-1, Math.min(1, dot(u, axis)))) * 180) / Math.PI
    : null;
};
function stableSlope(samples, axis) {
  if (samples.length < 5 || samples.at(-1).t - samples[0].t < 600) return null;
  const first = samples[0].g;
  if (samples.some((p) => dot(p.g, first) < Math.cos((0.35 * Math.PI) / 180)))
    return null;
  const slopes = samples.map((p) => signedSlope(p.g, axis));
  if (
    slopes.some((v) => !finite(v)) ||
    Math.max(...slopes) - Math.min(...slopes) > 0.35
  )
    return null;
  return slopes.reduce((sum, v) => sum + v, 0) / slopes.length;
}
function resetCompareWindow() {
  compareWindow = [];
  compareLast = null;
  comparePending = false;
  compareCaptureAxis = null;
}
function compareSample(list, rotation) {
  const sensor =
      toolSensor(list, 'gravity') || toolSensor(list, 'accelerometer'),
    raw = vector(sensor),
    g = unitVector(raw),
    gyro = toolSensor(list, 'gyroscope'),
    speed = magnitude(gyro || {}),
    stamp = sampleStamp(sensor);
  if (
    !g ||
    !stamp ||
    stamp.age > 500 ||
    Math.abs(Math.hypot(...raw) - 9.80665) > 0.45 ||
    (finite(speed) && speed > 0.12)
  ) {
    compareWindow = [];
    return;
  }
  if (stamp.key !== compareLast) {
    compareLast = stamp.key;
    compareWindow.push({ t: stamp.t, g });
    compareWindow = compareWindow
      .filter((p) => p.t >= stamp.t - 1100)
      .slice(-20);
  }
  if (comparePending) {
    const axis = compareCaptureAxis || screenTop(rotation),
      value = stableSlope(compareWindow, axis);
    if (finite(value)) {
      compareAxis = axis;
      compareReference = value;
      comparePending = false;
    }
  }
}
// A closed liquid vial with rounded ends and a single air bubble.
// Both the chamber and the bubble are unfilled outlines; the fixed witness
// lines bracket the centered bubble. Vial angles are local to the phone.
