'use strict';

// Samples enter in chronological order; evict the obsolete prefix
// without allocating replacement arrays on every sensor callback.
function trimTrace(points, cutoff, limit) {
  let remove = Math.max(0, points.length - limit);
  while (remove < points.length && points[remove].t < cutoff) remove++;
  if (remove) points.splice(0, remove);
  return points;
}
const TRACE_MS = 20000;
let instrumentTraces = new Map(),
  traceDrawTime = -Infinity,
  altitudePoints = [],
  stepPoints = [],
  soundStamp = null;
// Observe two rendered boxes per primary trace, never measure text on individual readings.
const traceSizing = typeof ResizeObserver === 'undefined' ? null :
  new ResizeObserver(/** Convert minimum screen type sizes into SVG units when the available stage changes. */ entries => {
    for (const {target, contentRect:{width, height}} of entries) {
      if (!width || !height) continue;
      const chart = target.classList.contains('history-chart');
      const compact = chart && height < 110;
      if (chart) target.setAttribute('viewBox', compact ? '-70 -6 410 146' : '0 0 320 128');
      const scale = Math.min(width / (compact ? 410 : 320), height / (chart ? compact ? 146 : 128 : 210));
      const size = Math.max(chart ? 9 : 10, Math.min(28, 9.5 / scale));
      target.style.setProperty('--reading-size', size + 'px');
      target.toggleAttribute('data-small-scale', size > 15);
    }
  });
/** Forget the previous session's samples and stop measuring its detached charts. */
function resetInstrumentGraphs() {
  traceSizing?.disconnect();
  instrumentTraces.clear();
  traceDrawTime = -Infinity;
  altitudePoints = [];
  stepPoints = [];
  sampleClockOffset = null;
  soundStamp = null;
  $('instrument-graphs').replaceChildren();
  $('instrument-graphs-primary').replaceChildren();
}
// Each trace has an independent source and timestamp. Distinct axes from
// the same sensor share its identity; unrelated sensors never refresh it.
const traceBounds = {
  '°': [-180, 180],
  µT: [-100, 100],
  'm/s²': [-10, 10],
  g: [0, 4],
  '°/s': [0, 360],
  m: [-10, 10],
  hPa: [900, 1100],
  'm/s': [-5, 5],
  lx: [0, 1000],
  cm: [0, 10],
  '°C': [-20, 60],
  '%': [0, 100],
  steps: [0, 100],
  'steps/min': [0, 180],
  'km/h': [0, 120],
  count: [0, 40],
  dBFS: [-120, 0],
  'dB SPL': [0, 120],
  Hz: [0, 8000],
};
function plotTrace(group, now) {
  const { svg, series } = group;
  const valid = group.points.flatMap((points) =>
    points.map((p) => p.v).filter(finite)
  );
  if (valid.length)
    group.bounds = stableBounds(group.bounds, group.initialBounds, valid);
  const [lo, hi] = group.bounds || group.initialBounds;
  const X = (t) => 46 + ((t - (now - TRACE_MS)) / TRACE_MS) * 270,
    Y = (v) => 104 - ((v - lo) / (hi - lo)) * 90,
    nodes = [];
  for (const n of [hi, (hi + lo) / 2, lo]) {
    const y = Y(n);
    nodes.push(
      svgNode('line', { x1: 46, y1: y, x2: 316, y2: y, class: 'ping-grid' }),
      textNode(2, y + 3, mNumber(Number(n.toPrecision(3))))
    );
  }
  if (group.relative && lo < 0 && hi > 0)
    nodes.push(
      svgNode('line', {
        x1: 46,
        y1: Y(0),
        x2: 316,
        y2: Y(0),
        class: 'measurement-zero',
        'aria-label': mText('Reference') + ': 0',
      })
    );
  for (const [x, txt, anchor] of [
    [46, '-20s', 'start'],
    [181, '-10s', 'middle'],
    [316, 'now', 'end'],
  ])
    nodes.push(textNode(x, 123, mText(txt), anchor));
  series.forEach((name, i) => {
    let path = '',
      last = null;
    for (const p of group.points[i]) {
      if (!finite(p.v)) {
        last = null;
        continue;
      }
      const x = X(p.t),
        y = Y(p.v),
        connect =
          last &&
          !p.breakBefore &&
          p.t - last.t <= group.gap &&
          (!group.wrapAngle || Math.abs(last.v - p.v) <= 180);
      path +=
        connect && group.stepped
          ? 'H' + x.toFixed(2) + 'V' + y.toFixed(2)
          : (connect ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
      if (!connect)
        nodes.push(
          svgNode('circle', {
            cx: x,
            cy: y,
            r: 1.5,
            class: 'history-dot series-' + i,
          })
        );
      last = p;
    }
    if (path)
      nodes.push(
        svgNode('path', {
          d: path,
          fill: 'none',
          class: 'history-line series-' + i,
        })
      );
  });
  svg.replaceChildren(...nodes);
}
function defaultTrace(name) {
  return (
    (tool === 'vibration' && name === 'Vibration') ||
    (tool === 'activity' && name === 'Session steps') ||
    tool === 'environment' ||
    (tool === 'motion' &&
      motionMode === 'rotation' &&
      name === 'Angular velocity')
  );
}
function drawInstrumentTraces(now = performance.now(), force = false) {
  if (document.hidden || !sensorForeground || (!force && !toolActive)) return;
  if (!force && now - traceDrawTime < 240) return;
  traceDrawTime = now;
  for (const g of instrumentTraces.values()) {
    for (const points of g.points) trimTrace(points, now - TRACE_MS, 200);
    if (g.primary || $('instrument-details').open) plotTrace(g, now);
  }
}
/** Append fresh chronological samples, attaching responsive text sizing only to visible primary plots. */
function traceInstrument(specs) {
  const now = performance.now();
  for (const [name, unit, series, values, options = {}] of specs) {
    const stamps = series.map((_, i) =>
      combinedStamp(options.sources?.[i], now)
    );
    let g = instrumentTraces.get(name);
    if (!g && !values.some((v, i) => finite(v) && stamps[i])) continue;
    if (!g) {
      const wrap = document.createElement('section'),
        title = document.createElement('h3'),
        svg = svgNode('svg', {
          viewBox: '0 0 320 128',
          role: 'img',
          'aria-label': mText(name) + ' · ' + mText('recent 20 seconds'),
          class: 'history-chart',
        }),
        legend = document.createElement('div'),
        primary = defaultTrace(name);
      wrap.className = 'instrument-trace';
      title.textContent = mText(name) + (unit ? ' · ' + mText(unit) : '');
      legend.className = 'history-legend';
      for (const [i, label] of series.entries()) {
        const span = document.createElement('span');
        span.className = 'legend series-' + i;
        span.textContent = mText(label);
        legend.append(span);
      }
      wrap.append(title, svg, legend);
      $(primary ? 'instrument-graphs-primary' : 'instrument-graphs').append(
        wrap
      );
      if (primary) {
        traceSizing?.observe(svg);
        traceSizing?.observe($('instrument-graphic'));
      }
      g = {
        wrap,
        svg,
        legend,
        unit,
        series,
        primary,
        points: series.map(() => []),
        last: series.map(() => null),
        valid: series.map(() => false),
        gap: options.gap || 1500,
        initialBounds: options.bounds || traceBounds[unit] || [0, 10],
        bounds: null,
        wrapAngle: options.wrapAngle,
        stepped: options.stepped,
        relative: options.relative,
        lastDelivery: null,
      };
      instrumentTraces.set(name, g);
    }
    if (g.lastDelivery !== null && now - g.lastDelivery > 2500)
      g.valid.fill(false);
    g.lastDelivery = now;
    for (let i = 0; i < series.length; i++) {
      const stamp = stamps[i],
        v = values[i],
        points = g.points[i];
      if (finite(v) && stamp && stamp.age <= (options.maxAge || 5000)) {
        if (g.last[i] === stamp.key) continue;
        // Ignore out-of-order data rather than joining time backwards.
        if (points.length && stamp.t < points.at(-1).t) continue;
        g.last[i] = stamp.key;
        points.push({ t: stamp.t, v, breakBefore: !g.valid[i] });
        g.valid[i] = true;
        g.bounds = stableBounds(g.bounds, g.initialBounds, [v]);
      } else g.valid[i] = false;
      trimTrace(points, now - TRACE_MS, 200);
    }
  }
  drawInstrumentTraces(now);
}
function slope(points, minSpan, windowMs, now, value, stamp = null) {
  if (finite(value) && (!stamp || points.at(-1)?.key !== stamp.key))
    points.push({ t: stamp?.t ?? now, v: value, key: stamp?.key });
  while (points.length && (points[0].t < now - windowMs || points.length > 160))
    points.shift();
  if (points.length < 2 || points.at(-1).t - points[0].t < minSpan) return null;
  const n = points.length,
    t0 = points[0].t,
    mt = points.reduce((s, p) => s + (p.t - t0) / 1000, 0) / n,
    mv = points.reduce((s, p) => s + p.v, 0) / n;
  let cov = 0,
    variance = 0;
  for (const p of points) {
    const dt = (p.t - t0) / 1000 - mt;
    cov += dt * (p.v - mv);
    variance += dt * dt;
  }
  return variance > 0 ? cov / variance : null;
}
function sensorInstrumentTraces(list, rotation) {
  const get = (k) => toolSensor(list, k),
    scalar = (k) => {
      const s = get(k);
      return finite(s?.values?.[0]) ? s.values[0] : null;
    },
    mag = (k) => magnitude(get(k) || {}),
    v = (k) => vector(get(k)) || [null, null, null];
  const gravity = get('gravity') || get('accelerometer'),
    rotationSensor =
      get('rotation_vector') ||
      get('game_rotation_vector') ||
      get('geomagnetic_rotation_vector'),
    field = get('magnetic_field'),
    pressure = get('pressure'),
    linear = get('linear_acceleration'),
    accel = get('accelerometer'),
    gyro = get('gyroscope'),
    raw = get('gyroscope_uncalibrated'),
    step = get('step_counter');
  const same = (source, n) => Array.from({ length: n }, () => [source]);
  let specs = [];
  if (tool === 'compass') {
    const c = compassMeasurement(list, rotation),
      q = get('rotation_vector') || get('geomagnetic_rotation_vector');
    specs = [
      [
        'Heading',
        '°',
        ['Magnetic'],
        [c?.heading],
        {
          sources: [q ? [q] : [gravity, field]],
          bounds: [0, 360],
          wrapAngle: true,
        },
      ],
    ];
  } else if (tool === 'magnetic') {
    if (magneticMode === 'ac')
      specs = [
        [
          'AC field RMS',
          'µT',
          ['50 Hz', '60 Hz'],
          [field?.ac50, field?.ac60],
          { sources: same(field, 2), bounds: [0, 5], maxAge: 500 },
        ],
      ];
    else {
      const m = mag('magnetic_field'),
        strength = [
          'Field strength',
          'µT',
          ['Magnitude'],
          [m],
          { sources: same(field, 1), bounds: [0, 100] },
        ],
        change = [
          'Field change',
          'µT',
          ['Δ'],
          [finite(m) && finite(toolReference) ? m - toolReference : null],
          { sources: same(field, 1), bounds: [-20, 20] },
        ],
        axes = [
          'Phone field axes',
          'µT',
          ['X', 'Y', 'Z'],
          v('magnetic_field'),
          { sources: same(field, 3) },
        ];
      specs =
        magneticMode === 'finder' ? [change, strength, axes] : [strength, axes];
    }
  } else if (tool === 'level') {
    const l = levelMeasurement(vector(gravity), rotation);
    if (compareMode) {
      const slope = signedSlope(
        vector(gravity),
        compareAxis || screenTop(rotation)
      );
      specs = [
        [
          'Slope difference',
          '°',
          ['Relative'],
          [
            finite(slope) && finite(compareReference)
              ? slope - compareReference
              : null,
          ],
          { sources: same(gravity, 1), bounds: [-5, 5] },
        ],
      ];
    } else
      specs = [
        [
          'Tilt',
          '°',
          ['Side', 'Forward', 'Total'],
          [l?.side, l?.forward, l?.tilt],
          { sources: same(gravity, 3), bounds: [-10, 10] },
        ],
      ];
  } else if (tool === 'orientation') {
    const a = rotationSensor ? rotationAngles(rotationSensor) : null;
    specs = [
      [
        'Orientation',
        '°',
        ['Azimuth / yaw', 'Pitch', 'Roll'],
        a || [null, null, null],
        {
          sources: same(rotationSensor, 3),
          bounds: [-180, 360],
          wrapAngle: true,
        },
      ],
    ];
  } else if (tool === 'altitude') {
    const p = scalar('pressure');
    specs = [
      [
        'Elevation change',
        'm',
        ['Relative'],
        [altimeterReading?.change],
        {
          sources: same(pressure, 1),
          bounds: [-2, 2],
          relative: true,
          maxAge: 2000,
        },
      ],
      [
        'Pressure',
        'hPa',
        ['Pressure'],
        [p],
        { sources: same(pressure, 1), maxAge: 2000 },
      ],
      [
        'Vertical speed',
        'm/s',
        ['Estimate'],
        [altimeterReading?.speed],
        { sources: same(pressure, 1), maxAge: 2000 },
      ],
    ];
  } else if (tool === 'motion') {
    if (motionMode === 'rotation') {
      const r = mag('gyroscope'),
        u = mag('gyroscope_uncalibrated');
      specs = [
        [
          'Angular velocity',
          '°/s',
          ['Calibrated', 'Uncalibrated'],
          [
            finite(r) ? (r * 180) / Math.PI : null,
            finite(u) ? (u * 180) / Math.PI : null,
          ],
          { sources: [[gyro], [raw]] },
        ],
      ];
    } else {
      const a = mag('accelerometer');
      specs = [
        [
          'G-force',
          'g',
          ['Total'],
          [finite(a) ? a / 9.80665 : null],
          { sources: same(accel, 1) },
        ],
        [
          'Linear acceleration',
          'm/s²',
          ['X', 'Y', 'Z'],
          v('linear_acceleration'),
          { sources: same(linear, 3) },
        ],
      ];
    }
  } else if (tool === 'vibration') {
    specs = [
      [
        'Vibration',
        'm/s²',
        ['RMS', 'Peak'],
        [linear?.rms, linear?.peak],
        { sources: same(linear, 2), bounds: [0, 2], maxAge: 1000 },
      ],
      [
        'Acceleration axes',
        'm/s²',
        ['X', 'Y', 'Z'],
        v('linear_acceleration'),
        { sources: same(linear, 3) },
      ],
    ];
  } else if (tool === 'environment') {
    const k = environmentKeys[environmentMode],
      source = get(k),
      spec = {
        light: ['Light', 'lx', 'Illuminance'],
        proximity: ['Proximity', 'cm', 'Distance'],
        temperature: ['Air temperature', '°C', 'Temperature'],
        humidity: ['Humidity', '%', 'Relative'],
      }[environmentMode];
    specs = [
      [
        spec[0],
        spec[1],
        [spec[2]],
        [scalar(k)],
        {
          sources: same(source, 1),
          ...(environmentMode === 'humidity' ? { bounds: [0, 100] } : {}),
        },
      ],
    ];
  } else if (tool === 'activity') {
    const count = scalar('step_counter');
    specs = [
      [
        'Session steps',
        'steps',
        ['Steps'],
        [finite(count) ? sessionSteps : null],
        {
          sources: same(step, 1),
          bounds: [0, 10],
          stepped: true,
          gap: 20000,
          maxAge: Infinity,
        },
      ],
      [
        'Cadence',
        'steps/min',
        ['Estimate'],
        [toolPeaks.cadence],
        { sources: same(step, 1) },
      ],
    ];
  }
  if (specs.length) traceInstrument(specs);
}
function privateInstrumentTraces(data) {
  const same = (source, n) => Array.from({ length: n }, () => [source]);
  if (tool === 'gps') {
    const valid = data.state === 'Fix',
      speed = valid && finite(data.speed) ? data.speed * 3.6 : null,
      fix = valid ? data : null;
    const sky = finite(data.skySampleMs)
      ? {
          sampleMs: data.skySampleMs,
          ageMs: data.skyAgeMs,
          type: 'sky',
          state: 'Reading',
        }
      : null;
    traceInstrument([
      [
        'Speed',
        'km/h',
        ['Speed'],
        [speed],
        { sources: same(fix, 1), gap: 2500 },
      ],
      [
        'Altitude',
        'm',
        ['Ellipsoid height'],
        [valid ? data.altitude : null],
        { sources: same(fix, 1), gap: 2500 },
      ],
      [
        'Position uncertainty',
        'm',
        ['Horizontal', 'Vertical'],
        [valid ? data.accuracy : null, valid ? data.verticalAccuracy : null],
        { sources: same(fix, 2), gap: 2500 },
      ],
      [
        'Satellites',
        'count',
        ['Visible', 'Used'],
        [data.satellites, data.used],
        { sources: same(sky, 2), gap: 2500 },
      ],
    ]);
  } else if (tool === 'sound' || tool === 'spectrum') {
    const specs = [
      [
        'Sound amplitude',
        'dBFS',
        ['RMS', 'Peak'],
        [data.rmsDbfs, data.peakDbfs],
        { sources: same(data, 2), bounds: [-120, 0] },
      ],
    ];
    if (tool === 'spectrum')
      specs.push([
        'Spectral peak',
        'Hz',
        ['Strongest bin'],
        [data.peakHz],
        { sources: same(data, 1) },
      ]);
    if (tool === 'sound' && finite(toolCalibration))
      specs.push([
        'Estimated SPL',
        'dB SPL',
        ['Estimate'],
        [
          !data.clipped &&
          toolCalibrationSource === data.source &&
          finite(data.rmsDbfs)
            ? data.rmsDbfs + toolCalibration
            : null,
        ],
        { sources: same(data, 1) },
      ]);
    traceInstrument(specs);
  }
}
