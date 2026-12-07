'use strict';

// Temporary GPS measurement. All distances are horizontal metres on
// a mean-radius sphere; the antimeridian and polar limits are safe.
const DISTANCE_RADIUS = 6371008.8;
function distanceBetween(a, b) {
  const rad = Math.PI / 180,
    p = a.latitude * rad,
    q = b.latitude * rad,
    d = q - p,
    l = (b.longitude - a.longitude) * rad;
  const h = Math.min(
    1,
    Math.max(
      0,
      Math.sin(d / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(l / 2) ** 2
    )
  );
  return 2 * DISTANCE_RADIUS * Math.asin(Math.sqrt(h));
}
function distanceBearing(a, b) {
  const rad = Math.PI / 180,
    p = a.latitude * rad,
    q = b.latitude * rad,
    l = (b.longitude - a.longitude) * rad;
  return Math.atan2(
    Math.sin(l) * Math.cos(q),
    Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(l)
  );
}
function usableDistanceFix(d) {
  return (
    d?.state === 'Fix' &&
    finite(d.latitude) &&
    Math.abs(d.latitude) <= 90 &&
    finite(d.longitude) &&
    Math.abs(d.longitude) <= 180 &&
    finite(d.accuracy) &&
    d.accuracy > 0 &&
    d.accuracy <= 25 &&
    finite(d.ageMs) &&
    d.ageMs >= 0 &&
    d.ageMs <= 3000 &&
    finite(d.sampleMs) &&
    d.sampleMs >= 0
  );
}
// Live navigation remains responsive; precision is an explicit capture
// choice using a stationary estimate from the shared native engine.
let precisionMode = false,
  positionReceivedAt = -Infinity,
  positionRingScale = 10,
  skyOverhead = false;
function precisionFix(d) {
  return InstrumentGeometry.stationaryFix(d);
}
function precisionStatus(d) {
  if (d?.state === 'Stale fix' || (finite(d?.ageMs) && d.ageMs > 3000))
    d = null;
  return precisionFix(d)
    ? mText('Precision ready')
    : mText('Hold still for precision') +
        ' · ' +
        mNumber(fmt(Math.min(60, d?.precisionSeconds || 0), 0, ' s'));
}
function captureFix(d) {
  return precisionMode ? precisionFix(d) : d;
}
function positionQualityRows(d) {
  const sky = Array.isArray(d?.sky) ? d.sky.filter((p) => p.used) : [];
  const cn = sky
    .map((p) => p.cn0)
    .filter(finite)
    .sort((a, b) => a - b);
  const bands = new Set(
    sky
      .filter((p) => finite(p.carrierMHz))
      .map((p) => Math.round(p.carrierMHz / 10) * 10)
  );
  return [
    ['Receiver accuracy', fmt(d?.receiverAccuracy, 1, ' m')],
    [
      'Precision samples',
      finite(d?.precisionSamples) ? String(d.precisionSamples) : null,
    ],
    ['Precision duration', fmt(d?.precisionSeconds, 0, ' s')],
    [
      'Stationary estimate',
      precisionFix(d) ? fmt(d.precision.accuracy, 1, ' m') : null,
    ],
    [
      'Used constellations',
      sky.length
        ? String(new Set(sky.map((p) => p.constellation).filter(finite)).size)
        : null,
    ],
    [
      'Observed frequency groups',
      bands.size ? [...bands].sort((a, b) => a - b).join(' / ') + ' MHz' : null,
    ],
    [
      'Median used signal',
      cn.length ? fmt(cn[Math.floor(cn.length / 2)], 1, ' dB-Hz') : null,
    ],
  ];
}
function createDistanceSession() {
  return {
    start: null,
    current: null,
    receivedAt: 0,
    anchor: null,
    lastStamp: null,
    travelled: 0,
    direct: null,
    uncertainty: null,
  };
}
let distanceSession = createDistanceSession();
function breakDistance(s) {
  s.anchor = null;
  s.lastStamp = null;
  s.current = null;
}
function acceptDistanceFix(s, d, now) {
  if (!usableDistanceFix(d)) {
    breakDistance(s);
    return false;
  }
  if (s.lastStamp !== null && d.sampleMs < s.lastStamp) return false;
  const fix = {
    latitude: d.latitude,
    longitude: d.longitude,
    accuracy: d.accuracy,
    sampleMs: d.sampleMs,
    ageMs: d.ageMs,
    precision: d.precision,
    precisionSeconds: d.precisionSeconds,
    positionEpoch: d.positionEpoch,
  };
  if (s.lastStamp === fix.sampleMs && s.current) {
    s.current.precision = fix.precision;
    s.current.precisionSeconds = fix.precisionSeconds;
    s.current.ageMs = Math.max(
      fix.ageMs,
      s.current.ageMs + Math.max(0, now - s.receivedAt)
    );
    s.receivedAt = now;
    if (s.current.ageMs > 3000) {
      breakDistance(s);
      return false;
    }
    return true;
  }
  if (
    s.current &&
    finite(fix.positionEpoch) &&
    finite(s.current.positionEpoch) &&
    fix.positionEpoch !== s.current.positionEpoch
  )
    s.anchor = null;
  s.current = fix;
  s.receivedAt = now;
  if (!s.start) {
    s.lastStamp = fix.sampleMs;
    return true;
  }
  if (s.lastStamp === null || fix.sampleMs - s.lastStamp > 5000)
    s.anchor = null;
  s.lastStamp = fix.sampleMs;
  s.direct = distanceBetween(s.start, fix);
  s.uncertainty = Math.hypot(s.start.accuracy, fix.accuracy);
  if (!s.anchor) s.anchor = fix;
  else {
    const delta = distanceBetween(s.anchor, fix);
    // A fixed anchor is retained until motion exceeds reported combined
    // uncertainty, rather than summing every noisy one-second fix.
    if (delta >= Math.max(3, Math.hypot(s.anchor.accuracy, fix.accuracy))) {
      s.travelled += delta;
      s.anchor = fix;
    }
  }
  return true;
}
function captureDistanceStart(s, now) {
  const d = captureFix(s.current);
  if (!d || d.ageMs + Math.max(0, now - s.receivedAt) > 3000) return false;
  s.start = { ...d };
  s.anchor = { ...d };
  s.lastStamp = d.sampleMs;
  s.travelled = 0;
  s.direct = 0;
  s.uncertainty = Math.SQRT2 * d.accuracy;
  return true;
}
function distanceText(m) {
  return finite(m)
    ? m >= 1000
      ? fmt(m / 1000, 2, ' km')
      : fmt(m, 0, ' m')
    : null;
}
// A separate explicit waypoint measurement, not an automatic track.
// Keep saved-point snapshots in RAM; never alter the Points library.
let distanceMode = 'live',
  distancePath = [],
  distanceClosed = false,
  distancePickerEpoch = 0,
  distancePathMetrics = { segments: [], total: 0, area: null };
const DISTANCE_POINT_LIMIT = 100;
const DISTANCE_PATH_NOTE =
  'Add up to 100 current or saved positions. Segment lengths and perimeter are horizontal spherical distances. Area is estimated only for non-crossing boundaries with every vertex within 100 km of the first point. Saved positions keep their original uncertainty. Distance uncertainty and area sensitivity are illustrative estimates, not guaranteed error bounds. The path is temporary; the Points library is unchanged.';
function pathPoint(p) {
  if (
    !p ||
    !finite(p.latitude) ||
    Math.abs(p.latitude) > 90 ||
    !finite(p.longitude) ||
    Math.abs(p.longitude) > 180 ||
    !finite(p.accuracy) ||
    p.accuracy < 0
  )
    return null;
  return {
    latitude: p.latitude,
    longitude: p.longitude,
    accuracy: p.accuracy,
    name: typeof p.name === 'string' ? p.name.slice(0, 1024) : '',
    source: typeof p.id === 'string' ? 'saved' : 'gps',
  };
}
function pathVector(p) {
  const a = (p.latitude * Math.PI) / 180,
    b = (p.longitude * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)];
}
function pathPlane(points) {
  if (!points.length) return [];
  const a = points[0];
  return points.map((b) => {
    const d = distanceBetween(a, b),
      angle = distanceBearing(a, b);
    return [d * Math.sin(angle), d * Math.cos(angle)];
  });
}
// For local polygons, a gnomonic projection preserves great-circle
// edges, so a planar intersection test detects invalid boundaries.
// Spherical triangle excess then gives area without longitude unwrap.
function pathArea(points) {
  if (
    points.length < 3 ||
    points.some((p) => distanceBetween(points[0], p) > 100000)
  )
    return null;
  const v = points.map(pathVector),
    a = v[0],
    east = unitVector(cross(Math.abs(a[2]) > 0.99 ? [1, 0, 0] : [0, 0, 1], a)),
    north = cross(a, east);
  const xy = v.map((p) => [
    (DISTANCE_RADIUS * dot(p, east)) / dot(p, a),
    (DISTANCE_RADIUS * dot(p, north)) / dot(p, a),
  ]);
  const orient = (a, b, c) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const on = (a, b, c) =>
    Math.abs(orient(a, b, c)) < 1e-6 &&
    c[0] >= Math.min(a[0], b[0]) - 1e-6 &&
    c[0] <= Math.max(a[0], b[0]) + 1e-6 &&
    c[1] >= Math.min(a[1], b[1]) - 1e-6 &&
    c[1] <= Math.max(a[1], b[1]) + 1e-6;
  const intersects = (a, b, c, d) =>
    (orient(a, b, c) * orient(a, b, d) < 0 &&
      orient(c, d, a) * orient(c, d, b) < 0) ||
    on(a, b, c) ||
    on(a, b, d) ||
    on(c, d, a) ||
    on(c, d, b);
  const n = xy.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (Math.hypot(xy[i][0] - xy[j][0], xy[i][1] - xy[j][1]) < 0.001)
      return null;
    for (let k = i + 1; k < n; k++) {
      const l = (k + 1) % n;
      if (k === j || l === i) continue;
      if (intersects(xy[i], xy[j], xy[k], xy[l])) return null;
    }
  }
  // Use differences from the fan origin to avoid catastrophic
  // cancellation in the small spherical-triangle determinant.
  let excess = 0;
  for (let i = 1; i < n - 1; i++) {
    const b = v[i],
      c = v[i + 1],
      db = b.map((x, j) => x - a[j]),
      dc = c.map((x, j) => x - a[j]);
    excess +=
      2 *
      Math.atan2(dot(a, cross(db, dc)), 1 + dot(a, b) + dot(b, c) + dot(c, a));
  }
  const area = Math.abs(excess) * DISTANCE_RADIUS ** 2;
  return area > 0.000001 ? area : null;
}
function pathMetrics(points, closed) {
  const segments = [];
  for (let i = 1; i < points.length; i++)
    segments.push(distanceBetween(points[i - 1], points[i]));
  if (closed && points.length >= 3)
    segments.push(distanceBetween(points.at(-1), points[0]));
  const segmentUncertainty = segments.map((_, i) =>
    Math.hypot(points[i].accuracy, points[(i + 1) % points.length].accuracy)
  );
  const area = closed ? pathArea(points) : null;
  let areaSensitivity = null;
  if (area !== null) {
    areaSensitivity = 0;
    for (let i = 0; i < points.length; i++) {
      const prev = points[(i + points.length - 1) % points.length],
        p = points[i],
        next = points[(i + 1) % points.length];
      areaSensitivity +=
        0.5 *
        (distanceBetween(prev, next) * p.accuracy + p.accuracy * next.accuracy);
    }
  }
  return {
    segments,
    segmentUncertainty,
    total: segments.reduce((a, b) => a + b, 0),
    uncertainty: segmentUncertainty.reduce((a, b) => a + b, 0),
    area,
    areaSensitivity,
  };
}
