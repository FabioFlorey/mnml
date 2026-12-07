'use strict';

function physicalSensorKind(s) {
  const k = sensorKey(s);
  if (rotations.has(k)) return 'attitude';
  if (k === 'heading') return 'heading';
  if (k === 'proximity') return 'proximity';
  if (k === 'pressure') return 'pressure';
  if (['ambient_temperature', 'temperature', 'battery_temperature'].includes(k))
    return 'temperature';
  if (k === 'light') return 'light';
  if (k === 'battery_charge_level' || k === 'relative_humidity')
    return 'percentage';
  if (['battery_current', 'battery_average_current'].includes(k))
    return 'current';
  if (k === 'gnss_receiver') return 'sky';
  if (k.startsWith('touch_')) return 'contact';
  if (k.startsWith('face_geometry_')) return 'face';
  if (k.startsWith('camera_luma_')) return 'camera_image';
  if (k === 'fingerprint_acquisition') return 'fingerprint';
  if (k === 'raw_optical_sample' || k === 'camera_white_balance')
    return 'optical';
  if (k === 'ois_displacement') return 'displacement';
  if (
    s.unit === 'dBFS' ||
    s.unit === 'dBm' ||
    s.unit === 'dB-Hz' ||
    k === 'wifi_rssi'
  )
    return 'signal';
  return '';
}
function physicalSensor(s, kind, w, h) {
  const chart = $('sensor-chart'),
    G = InstrumentGeometry,
    k = sensorKey(s),
    f = s.fields || {},
    v = s.values?.[0],
    visual = s.visual || {};
  const valid =
    s.state === 'Reading' &&
    finite(v) &&
    (!sensorEnabled ||
      s.singleMeasurement ||
      s.mode > 1 ||
      (s.mode === 1 && !s.apiStream) ||
      (finite(s.ageMs) && s.ageMs < 5000));
  const nodes = [],
    cx = w / 2,
    cy = h / 2,
    unit = sensorType(s)?.[1] || '',
    r = Math.min(w * 0.33, h * 0.34);
  const add = (tag, attrs) => {
    const n = svgNode(tag, attrs);
    nodes.push(n);
    return n;
  };
  const line = (x1, y1, x2, y2, cls = 'physical-line', attrs = {}) =>
    add('line', { x1, y1, x2, y2, class: cls, ...attrs });
  const label = (x, y, t, anchor = 'middle') =>
    nodes.push(textNode(x, y, mText(String(t)), anchor));
  const rect = (x, y, width, height, cls = 'physical-line', attrs = {}) =>
    add('rect', {
      x,
      y,
      width: Math.max(0, width),
      height: Math.max(0, height),
      class: cls,
      ...attrs,
    });
  const circle = (x, y, r, cls = 'physical-line', attrs = {}) =>
    add('circle', { cx: x, cy: y, r, class: cls, ...attrs });
  const num = (x) => (finite(x) ? mNumber(sensorNumber(x)) : '—');
  const bound = (x, a, b) => Math.max(a, Math.min(b, x));
  const l = w * 0.15,
    rr = w * 0.85;
  let title = '',
    note = '',
    scale = unit;
  function track(lo, hi, value, opts = {}) {
    const y = cy,
      x = (z) => l + ((rr - l) * (z - lo)) / (hi - lo);
    line(l, y, rr, y, 'physical-track');
    for (let i = 0; i <= 4; i++) {
      const t = lo + ((hi - lo) * i) / 4;
      line(x(t), y - 6, x(t), y + 6);
      label(x(t), y + 22, num(t));
    }
    if (finite(value) && value >= lo && value <= hi) {
      const zero = opts.zero ?? lo;
      line(x(bound(zero, lo, hi)), y, x(value), y, 'physical-fill', {
        'data-value': value,
      });
      line(x(value), y - 14, x(value), y + 14, 'physical-accent');
      label(x(value), y - 21, num(value));
    }
  }
  if (kind === 'attitude') {
    title = 'Device attitude';
    note =
      k === 'game_rotation_vector' ? 'Relative world frame' : 'World frame';
    const q = valid ? quaternion(s) : null;
    if (q) {
      const cam = G.worldCamera(),
        P = (a) => cam.project(a, cx, cy, r * 0.9),
        o = P([0, 0, 0]);
      for (const [a, t] of [
        [[1.32, 0, 0], k === 'game_rotation_vector' ? 'X' : 'E'],
        [[0, 1.32, 0], k === 'game_rotation_vector' ? 'Y' : 'N'],
        [[0, 0, 1.32], 'Up'],
      ]) {
        const p = P(a);
        line(...o, ...p, 'physical-muted');
        label(p[0], p[1] - 5, t);
      }
      nodes.push(...phoneWireframe(q, P, cam.eye, 'physical-accent'));
    } else label(cx, cy, '—');
  } else if (kind === 'heading') {
    title = 'Heading';
    note = 'Reported heading · not an independent north reference';
    circle(cx, cy, r);
    for (let a = 0; a < 360; a += 15) {
      const t = (a * Math.PI) / 180;
      line(
        cx + r * 0.88 * Math.sin(t),
        cy - r * 0.88 * Math.cos(t),
        cx + r * Math.sin(t),
        cy - r * Math.cos(t)
      );
    }
    for (const [a, t] of [
      [0, 'N'],
      [90, 'E'],
      [180, 'S'],
      [270, 'W'],
    ]) {
      const z = (a * Math.PI) / 180;
      label(cx + r * 1.16 * Math.sin(z), cy - r * 1.16 * Math.cos(z) + 3, t);
    }
    if (valid) {
      const a = (v * Math.PI) / 180;
      line(
        cx,
        cy,
        cx + r * 0.82 * Math.sin(a),
        cy - r * 0.82 * Math.cos(a),
        'physical-accent',
        { 'data-value': v }
      );
    }
  } else if (kind === 'proximity') {
    title = 'Proximity detection';
    note = 'Reported distance · may be a binary near/far value';
    const max = finite(s.range) && s.range > 0 ? s.range : null;
    if (max !== null) {
      const x0 = w * 0.18,
        x1 = w * 0.82;
      rect(x0 - 8, cy - 34, 8, 68);
      line(x0, cy, x1, cy, 'physical-track');
      label(x0, cy + 50, '0');
      label(x1, cy + 50, num(max) + ' cm');
      if (valid && v >= 0 && v <= max) {
        const x = x0 + ((x1 - x0) * v) / max;
        line(x, cy - 27, x, cy + 27, 'physical-accent', { 'data-value': v });
        label(x, cy - 36, num(v) + ' cm');
      }
    } else label(cx, cy, valid ? num(v) + ' cm' : '—');
  } else if (kind === 'pressure') {
    title = 'Absolute pressure';
    note = 'Pressure scale · history shows change from reference';
    const lo = valid ? Math.min(800, Math.floor(v / 100) * 100) : 800,
      hi = valid ? Math.max(1100, Math.ceil(v / 100) * 100) : 1100;
    track(lo, hi, valid ? v : null, { zero: lo });
  } else if (kind === 'temperature') {
    title = 'Temperature';
    note =
      k === 'battery_temperature'
        ? 'Battery-associated temperature'
        : 'Reported temperature';
    const lo = valid ? Math.min(-20, Math.floor(v / 20) * 20) : -20,
      hi = valid ? Math.max(60, Math.ceil(v / 20) * 20) : 60,
      x = cx - 13,
      top = h * 0.13,
      bottom = h * 0.84,
      Y = (t) => bottom - ((t - lo) / (hi - lo)) * (bottom - top);
    rect(x, top, 26, bottom - top, 'physical-line', { rx: 8 });
    if (valid)
      rect(x + 5, Y(v), 16, bottom - Y(v), 'physical-solid', {
        rx: 3,
        'data-value': v,
      });
    for (let i = 0; i <= 4; i++) {
      const t = lo + (i * (hi - lo)) / 4,
        y = Y(t);
      line(x + 26, y, x + 36, y);
      label(x + 44, y + 3, num(t), 'start');
    }
  } else if (kind === 'light') {
    title = 'Illuminance';
    note = 'Logarithmic lux scale · zero is dark';
    const max = finite(s.range) && s.range > 0 ? s.range : 100000,
      hi = Math.max(
        1,
        Math.ceil(Math.log10(1 + Math.max(10, max, valid ? v : 0)))
      ),
      X = (t) => l + ((rr - l) * Math.log10(1 + Math.max(0, t))) / hi;
    line(l, cy, rr, cy, 'physical-track');
    for (let i = 0; i <= hi; i++) {
      const x = l + ((rr - l) * i) / hi;
      line(x, cy - 7, x, cy + 7);
      if (i === 0 || i === hi || i % Math.max(1, Math.ceil(hi / 4)) === 0)
        label(x, cy + 22, i === 0 ? '0' : '10^' + i + '−1');
    }
    if (valid && v >= 0) {
      line(l, cy, X(v), cy, 'physical-fill', { 'data-value': v });
      line(X(v), cy - 14, X(v), cy + 14, 'physical-accent');
      label(X(v), cy - 21, num(v) + ' lx');
    }
  } else if (kind === 'percentage') {
    title =
      k === 'battery_charge_level' ? 'State of charge' : 'Relative humidity';
    note = '0–100%';
    const x = w * 0.16,
      y = cy - h * 0.18,
      bw = w * 0.68,
      bh = h * 0.36;
    rect(x, y, bw, bh, 'physical-line', { rx: 5 });
    if (k === 'battery_charge_level')
      rect(x + bw, y + bh * 0.3, 7, bh * 0.4, 'physical-line');
    if (valid && v >= 0 && v <= 100)
      rect(x + 4, y + 4, ((bw - 8) * v) / 100, bh - 8, 'physical-solid', {
        'data-value': v,
      });
    for (let i = 0; i <= 4; i++)
      label(x + (i * bw) / 4, y + bh + 18, i * 25 + '%');
  } else if (kind === 'current') {
    title = 'Net battery current';
    note = '− Discharging · + Charging';
    const full = Math.max(
      1000,
      Math.ceil(Math.abs(valid ? v : 0) / 1000) * 1000
    );
    track(-full, full, valid ? v : null, { zero: 0 });
  } else if (kind === 'signal') {
    title = unit === 'dBFS' ? 'Digital signal level' : 'Received signal level';
    note =
      unit === 'dBFS'
        ? '0 dBFS = full scale · not SPL'
        : unit === 'dB-Hz'
          ? 'Carrier-to-noise density'
          : 'Reported radio power · not distance';
    let lo = unit === 'dBFS' ? -120 : unit === 'dB-Hz' ? 0 : -140,
      hi = unit === 'dBFS' ? 0 : unit === 'dB-Hz' ? 60 : -20;
    if (valid) {
      lo = Math.min(lo, Math.floor(v / 20) * 20);
      hi = Math.max(hi, Math.ceil(v / 20) * 20);
    }
    track(lo, hi, valid ? v : null);
    const peak = f['Peak (dBFS)'];
    if (valid && finite(peak) && peak >= lo && peak <= hi) {
      const x = l + ((rr - l) * (peak - lo)) / (hi - lo);
      line(x, cy - 20, x, cy + 20, 'physical-muted');
      label(x, cy - 30, 'Peak');
    }
  } else if (kind === 'sky') {
    title = 'Satellite sky';
    note = 'Horizon outside · zenith at centre';
    for (const e of [0, 30, 60]) {
      const a = (r * (90 - e)) / 90;
      circle(cx, cy, a, 'physical-muted');
      label(cx + a * 0.71, cy - a * 0.71, e + '°', 'start');
    }
    line(cx - r, cy, cx + r, cy, 'physical-muted');
    line(cx, cy - r, cx, cy + r, 'physical-muted');
    for (const [x, y, t] of [
      [cx, cy - r - 8, 'N'],
      [cx + r + 12, cy + 3, 'E'],
      [cx, cy + r + 14, 'S'],
      [cx - r - 12, cy + 3, 'W'],
    ])
      label(x, y, t);
    if (valid && Array.isArray(visual.points))
      for (const p of visual.points) {
        if (
          !finite(p.azimuth) ||
          !finite(p.elevation) ||
          p.elevation < 0 ||
          p.elevation > 90
        )
          continue;
        const a = (p.azimuth * Math.PI) / 180,
          rad = (r * (90 - p.elevation)) / 90;
        circle(
          cx + rad * Math.sin(a),
          cy - rad * Math.cos(a),
          3.6,
          p.used ? 'physical-solid' : 'physical-line',
          { 'data-elevation': p.elevation, 'data-azimuth': p.azimuth }
        );
      }
  } else if (kind === 'contact') {
    title = 'Contact geometry';
    note = 'Last contact · window coordinates · not force';
    const ww = f['Window width (px)'],
      hh = f['Window height (px)'];
    if (finite(ww) && finite(hh) && ww > 0 && hh > 0) {
      const z = Math.min((w * 0.75) / ww, (h * 0.82) / hh),
        x = cx - (ww * z) / 2,
        y = cy - (hh * z) / 2;
      rect(x, y, ww * z, hh * z, 'physical-line');
      const px = f['X (px)'],
        py = f['Y (px)'],
        major = f['Major (px)'],
        minor = f['Minor (px)'],
        angle = f['Orientation (rad)'];
      if (valid && finite(px) && finite(py)) {
        const a = x + px * z,
          b = y + py * z;
        line(x, b, x + ww * z, b, 'physical-muted');
        line(a, y, a, y + hh * z, 'physical-muted');
        if (
          finite(major) &&
          finite(minor) &&
          major >= 0 &&
          minor >= 0 &&
          finite(angle)
        )
          add('ellipse', {
            cx: a,
            cy: b,
            rx: (minor * z) / 2,
            ry: (major * z) / 2,
            transform:
              'rotate(' + (angle * 180) / Math.PI + ' ' + a + ' ' + b + ')',
            class: 'physical-contact',
            'data-major': major,
          });
        circle(a, b, 2.4, 'physical-solid');
      }
    } else label(cx, cy, 'Touch this area');
  } else if (kind === 'camera_image') {
    title = 'Camera image';
    note = 'Sampled Y codes · not calibrated luminance';
    if (
      valid &&
      visual.kind === 'camera_image' &&
      typeof visual.image === 'string' &&
      visual.image.length < 180000 &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(visual.image)
    ) {
      add('image', {
        href: visual.image,
        x: 4,
        y: 3,
        width: w - 8,
        height: h - 24,
        preserveAspectRatio: 'xMidYMid meet',
      });
      label(cx, h - 5, 'Y ' + num(v) + ' DN');
    } else label(cx, cy, 'Waiting for image');
  } else if (kind === 'face') {
    title = 'Native face detection';
    note = 'Camera2 landmarks · same capture timestamp';
    if (valid && visual.kind === 'face') {
      const geometry = visual.imageGeometry;
      const transform =
        (visual.rotateCrop == null || visual.rotateCrop === 0) &&
        (visual.videoStabilization == null || visual.videoStabilization === 0)
          ? G.faceImageTransform(visual.frame, geometry)
          : null;
      const imageOK =
        typeof visual.image === 'string' &&
        visual.image.length < 180000 &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(visual.image);
      if (imageOK) {
        const iw = geometry?.width,
          ih = geometry?.height;
        if (finite(iw) && finite(ih) && iw > 0 && ih > 0) {
          const z = Math.min((w - 8) / iw, (h - 20) / ih),
            fw = iw * z,
            fh = ih * z,
            x = (w - fw) / 2,
            y = (h - 20 - fh) / 2;
          add('image', {
            href: visual.image,
            x,
            y,
            width: fw,
            height: fh,
            preserveAspectRatio: 'none',
          });
          if (transform) {
            const clip = svgNode('clipPath', { id: 'sensor-face-image-clip' });
            clip.append(svgNode('rect', { x, y, width: fw, height: fh }));
            nodes.push(clip);
            const overlay = svgNode('g', {
              'clip-path': 'url(#sensor-face-image-clip)',
              class: 'face-overlay',
            });
            nodes.push(overlay);
            const P = (a, b) => {
              const p = transform.point(a, b);
              return [x + p[0] * z, y + p[1] * z];
            };
            const mark = (tag, attrs) => {
              const e = svgNode(tag, attrs);
              overlay.append(e);
              return e;
            };
            const caption = (a, b, text, anchor = 'middle') => {
              const e = mark('text', {
                x: a,
                y: b,
                'text-anchor': anchor,
                class: 'face-overlay-label',
              });
              e.textContent = text;
            };
            for (const [index, face] of (Array.isArray(visual.faces)
              ? visual.faces
              : []
            ).entries()) {
              const b = face.rect;
              if (
                !Array.isArray(b) ||
                b.length !== 4 ||
                !b.every(finite) ||
                b[2] <= b[0] ||
                b[3] <= b[1]
              )
                continue;
              const corners = [
                P(b[0], b[1]),
                P(b[2], b[1]),
                P(b[0], b[3]),
                P(b[2], b[3]),
              ];
              const lx = Math.min(...corners.map((p) => p[0])),
                rx = Math.max(...corners.map((p) => p[0])),
                ty = Math.min(...corners.map((p) => p[1])),
                by = Math.max(...corners.map((p) => p[1]));
              mark('rect', {
                x: lx,
                y: ty,
                width: rx - lx,
                height: by - ty,
                class: 'face-overlay-line',
                'data-face-score': face.score,
              });
              caption(
                Math.max(x + 3, lx + 3),
                Math.max(y + 12, ty - 5),
                '#' +
                  (index + 1) +
                  ' · ' +
                  (b[2] - b[0]) +
                  ' × ' +
                  (b[3] - b[1]) +
                  ' px' +
                  (finite(face.score)
                    ? ' · ' + mText('Score') + ' ' + face.score
                    : ''),
                'start'
              );
              const points = {};
              for (const [name, short] of [
                ['Left eye', 'L'],
                ['Right eye', 'R'],
                ['Mouth', 'M'],
              ]) {
                const q = face[name];
                if (!Array.isArray(q) || q.length !== 2 || !q.every(finite))
                  continue;
                const p = P(...q);
                points[name] = p;
                mark('circle', {
                  cx: p[0],
                  cy: p[1],
                  r: 3,
                  class: 'face-overlay-point',
                  'data-landmark': name,
                });
                caption(p[0], p[1] - 7, short);
              }
              if (points['Left eye'] && points['Right eye']) {
                const a = points['Left eye'],
                  b = points['Right eye'];
                const separation = finite(face.eyeSeparation)
                  ? face.eyeSeparation
                  : Math.hypot(
                      face['Left eye'][0] - face['Right eye'][0],
                      face['Left eye'][1] - face['Right eye'][1]
                    );
                mark('line', {
                  x1: a[0],
                  y1: a[1],
                  x2: b[0],
                  y2: b[1],
                  class: 'face-overlay-line',
                  'data-eye-separation': separation,
                  'data-face-index': index + 1,
                });
                caption(
                  (a[0] + b[0]) / 2,
                  (a[1] + b[1]) / 2 + 13,
                  num(separation) + ' px'
                );
              }
            }
            label(cx, h - 5, 'L / R: eyes · M: mouth');
          } else label(cx, h - 5, 'Overlay alignment unavailable');
        } else {
          add('image', {
            href: visual.image,
            x: 4,
            y: 3,
            width: w - 8,
            height: h - 24,
            preserveAspectRatio: 'xMidYMid meet',
          });
          label(cx, h - 5, 'Overlay alignment unavailable');
        }
      } else label(cx, cy, 'Camera image unavailable');
    } else label(cx, cy, 'Measure to capture');
  } else if (kind === 'fingerprint') {
    title = 'Fingerprint acquisition';
    note = 'Reader feedback · no fingerprint image';
    const events = Array.isArray(visual.events)
      ? visual.events.filter((e) => finite(e.ms) && e.ms >= 0)
      : [];
    const max = Math.max(1000, ...events.map((e) => e.ms)),
      X = (t) => l + ((rr - l) * t) / max;
    line(l, h * 0.27, rr, h * 0.27, 'physical-track');
    label(l, h * 0.27 - 12, '0 ms');
    label(rr, h * 0.27 - 12, num(max) + ' ms');
    for (const e of events) circle(X(e.ms), h * 0.27, 3, 'physical-solid');
    events.slice(-3).forEach((e, i) => {
      label(l, h * 0.48 + i * 17, num(e.ms) + ' ms', 'start');
      label(rr, h * 0.48 + i * 17, String(e.label), 'end');
    });
    if (!events.length)
      label(
        cx,
        h * 0.62,
        s.state === 'Measuring' ? 'Waiting for finger' : 'Measure to begin'
      );
  } else if (kind === 'optical') {
    title =
      k === 'raw_optical_sample'
        ? 'Raw optical codes'
        : 'Color correction gains';
    note =
      k === 'raw_optical_sample'
        ? 'Uncorrected digital numbers · not a spectrum'
        : 'Processing coefficients · not optical power';
    const entries = opticalChannels(s);
    const hi =
      k === 'raw_optical_sample' &&
      finite(f['White level (DN)']) &&
      f['White level (DN)'] > 0
        ? Math.max(f['White level (DN)'], ...entries.map((e) => e.value))
        : Math.max(1, ...entries.map((e) => e.value));
    const top = h * 0.12,
      bottom = h * 0.77,
      bw = w * 0.12;
    if (valid && entries.length) {
      for (const [i, { label: name, color, value: val }] of entries.entries()) {
        const x = w * (0.16 + 0.23 * i);
        rect(x - bw / 2, top, bw, bottom - top);
        rect(
          x - bw / 2,
          bottom - (bottom - top) * bound(val / hi, 0, 1),
          bw,
          (bottom - top) * bound(val / hi, 0, 1),
          'physical-solid optical-' + color,
          { 'data-value': val, 'data-channel': name }
        );
        label(x, top - 5, num(val));
        label(x, bottom + 15, name);
      }
    } else label(cx, cy, 'Measure to capture');
    scale = num(hi) + ' ' + unit;
  } else if (kind === 'displacement') {
    title = 'Stabilization shift';
    note = 'Camera-reported image shift · pixels';
    const x = f['Last X shift (px)'],
      y = f['Last Y shift (px)'],
      max =
        finite(x) && finite(y) ? Math.max(1, Math.ceil(Math.hypot(x, y))) : 1;
    circle(cx, cy, r, 'physical-muted');
    line(cx - r, cy, cx + r, cy);
    line(cx, cy - r, cx, cy + r);
    label(cx + r, cy + 12, '+X');
    label(cx + 8, cy - r, '−Y', 'start');
    if (valid && finite(x) && finite(y)) {
      line(cx, cy, cx + (x * r) / max, cy + (y * r) / max, 'physical-accent');
      circle(cx + (x * r) / max, cy + (y * r) / max, 3, 'physical-solid');
    }
    scale = num(max) + ' px';
  }
  chart.dataset.physicalKind = kind;
  chart.replaceChildren(...nodes);
  chart.setAttribute('aria-label', mText(title));
  $('sensor-graph-title').textContent = mText(title);
  $('sensor-scale').textContent = scale;
  $('sensor-baseline').textContent = mText(note);
  $('sensor-legend').dataset.sig = 'physical';
  $('sensor-legend').replaceChildren();
  $('sensor-zero').hidden = true;
}
