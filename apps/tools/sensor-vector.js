'use strict';

function frontVector(s, width, height) {
  const key = sensorKey(s),
    unit = sensorType(s)?.[1] || '',
    minimum = key.startsWith('magnetic_field')
      ? 100
      : key.startsWith('gyroscope')
        ? 0.1
        : key === 'linear_acceleration'
          ? 2
          : 20;
  const valid =
    (!sensorEnabled ||
      (s.state === 'Reading' && finite(s.ageMs) && s.ageMs < 5000)) &&
    Array.isArray(s.values) &&
    s.values.slice(0, 3).length === 3 &&
    s.values.slice(0, 3).every(finite);
  const F = InstrumentGeometry.vectorFrame(
    valid ? s.values.slice(0, 3) : null,
    vectorRange,
    minimum
  );
  vectorRange = F.scale;
  const chart = $('sensor-chart'),
    cx = width / 2,
    cy = height * 0.36,
    r = Math.min(width * 0.32, height * 0.28),
    nodes = [];
  const L = (x1, y1, x2, y2, cls, attrs = {}) =>
    nodes.push(svgNode('line', { x1, y1, x2, y2, class: cls, ...attrs }));
  nodes.push(
    svgNode('circle', { cx, cy, r, class: 'vector-limit' }),
    svgNode('circle', { cx, cy, r: r / 2, class: 'vector-grid' })
  );
  L(cx - r, cy, cx, cy, 'vector-negative');
  L(cx, cy, cx + r, cy, 'vector-axis');
  L(cx, cy + r, cx, cy, 'vector-negative');
  L(cx, cy, cx, cy - r, 'vector-axis');
  nodes.push(
    textNode(cx - r - 10, cy + 3, '−X'),
    textNode(cx + r + 10, cy + 3, '+X'),
    textNode(cx, cy - r - 7, '+Y'),
    textNode(cx, cy + r + 12, '−Y')
  );
  // True front orthographic elevation: X and Y never change sign due to Z.
  // Z is a separate signed linear scale, not a fictional lateral offset.
  const zY = height * 0.76,
    magY = height - 13,
    left = width * 0.18,
    right = width * 0.82;
  L(left, zY, right, zY, 'vector-length-track');
  L(cx, zY - 4, cx, zY + 4, 'vector-axis');
  nodes.push(
    textNode(left - 6, zY + 3, '−Z', 'end'),
    textNode(right + 6, zY + 3, '+Z', 'start'),
    textNode(cx, zY - 8, '0')
  );
  L(left, magY, right, magY, 'vector-length-track');
  nodes.push(
    textNode(left - 7, magY + 3, '0', 'end'),
    textNode(right + 7, magY + 3, mNumber(sensorNumber(F.scale)), 'start')
  );
  if (F.valid) {
    const [x, y, z] = F.point,
      px = cx + x * r,
      py = cy - y * r;
    L(cx, cy, px, cy, 'vector-component series-0', {
      'data-axis': 'X',
      'data-value': s.values[0],
    });
    L(cx, cy, cx, py, 'vector-component series-1', {
      'data-axis': 'Y',
      'data-value': s.values[1],
    });
    L(cx, zY, cx + (z * (right - left)) / 2, zY, 'vector-component series-2', {
      'data-axis': 'Z',
      'data-value': s.values[2],
    });
    L(px, cy, px, py, 'vector-projection');
    L(cx, py, px, py, 'vector-projection');
    L(cx, cy, px, py, 'vector-result', { 'data-magnitude': F.magnitude });
    nodes.push(
      svgNode('circle', { cx: px, cy: py, r: 3, class: 'vector-end' })
    );
    L(
      left,
      magY,
      left + ((right - left) * F.magnitude) / F.scale,
      magY,
      'vector-length',
      { 'data-magnitude': F.magnitude }
    );
  }
  chart.dataset.vectorScale = F.scale;
  chart.dataset.vectorValid = String(F.valid);
  chart.dataset.vectorView = 'front';
  chart.replaceChildren(...nodes);
  chart.setAttribute('aria-label', mText('Screen-facing device axes'));
  $('sensor-scale').textContent =
    mNumber(sensorNumber(F.scale)) + ' ' + unit + ' ' + mText('full scale');
  $('sensor-baseline').textContent = mText(
    'Phone front · natural orientation · +Z out of screen'
  );
  const legend = $('sensor-legend');
  legend.dataset.sig = 'vector';
  legend.replaceChildren(
    ...['X', 'Y', 'Z', 'Magnitude'].map((label, i) => {
      const span = document.createElement('span');
      span.className = 'legend series-' + i;
      span.textContent =
        (i === 3 ? '|v|' : label) +
        ' ' +
        (F.valid
          ? mNumber(sensorNumber(i === 3 ? F.magnitude : s.values[i]))
          : '—');
      return span;
    })
  );
}
function spatialVector(s, width, height) {
  const key = sensorKey(s),
    unit = sensorType(s)?.[1] || '',
    minimum = key.startsWith('magnetic_field')
      ? 100
      : key.startsWith('gyroscope')
        ? 0.1
        : key === 'linear_acceleration'
          ? 2
          : 20;
  const valid =
    (!sensorEnabled ||
      (s.state === 'Reading' && finite(s.ageMs) && s.ageMs < 5000)) &&
    Array.isArray(s.values) &&
    s.values.slice(0, 3).length === 3 &&
    s.values.slice(0, 3).every(finite);
  const G = InstrumentGeometry,
    F = G.vectorFrame(
      valid ? s.values.slice(0, 3) : null,
      vectorRange,
      minimum
    );
  vectorRange = F.scale;
  const chart = $('sensor-chart'),
    cx = width / 2,
    cy = height * 0.44,
    r = Math.min(width * 0.35, height * 0.32);
  const P = (v) => F.camera.project(v, cx, cy, r);
  const nodes = [],
    zero = P([0, 0, 0]),
    axes = ['X', 'Y', 'Z'];
  const line = (a, b, cls, attrs = {}) =>
    svgNode('line', {
      x1: a[0],
      y1: a[1],
      x2: b[0],
      y2: b[1],
      class: cls,
      ...attrs,
    });
  // Sphere is the true magnitude limit under an orthographic projection.
  nodes.push(svgNode('circle', { cx, cy, r, class: 'vector-limit' }));
  for (const plane of [
    [0, 1],
    [0, 2],
    [1, 2],
  ]) {
    const points = Array.from({ length: 65 }, (_, i) => {
      const a = (i * Math.PI) / 32,
        v = [0, 0, 0];
      v[plane[0]] = Math.cos(a);
      v[plane[1]] = Math.sin(a);
      return P(v);
    });
    nodes.push(G.path(points, 'vector-grid'));
  }
  for (let i = 0; i < 3; i++) {
    const a = [0, 0, 0],
      b = [0, 0, 0];
    a[i] = -1;
    b[i] = 1;
    nodes.push(
      line(P(a), zero, 'vector-negative'),
      line(zero, P(b), 'vector-axis')
    );
    for (const t of [-1, -0.5, 0.5, 1]) {
      const v = [0, 0, 0];
      v[i] = t;
      const q = P(v);
      nodes.push(
        svgNode('circle', {
          cx: q[0],
          cy: q[1],
          r: t === 1 || t === -1 ? 1.7 : 1.1,
          class: 'vector-tick',
        })
      );
    }
    for (const sign of [-1, 1]) {
      const v = [0, 0, 0];
      v[i] = sign * 1.16;
      const q = P(v);
      nodes.push(
        textNode(q[0], q[1] + 3, (sign < 0 ? '−' : '+') + axes[i], 'middle')
      );
    }
  }
  if (F.valid) {
    const v = F.point,
      end = P(v);
    // Orthogonal projections connect the measured endpoint to each component
    // axis, not a normalized direction or three independently scaled values.
    for (let i = 0; i < 3; i++) {
      const a = [0, 0, 0];
      a[i] = v[i];
      const p = P(a);
      nodes.push(
        line(zero, p, 'vector-component series-' + i, {
          'data-axis': axes[i],
          'data-value': s.values[i],
        }),
        line(p, end, 'vector-projection')
      );
    }
    const dx = end[0] - zero[0],
      dy = end[1] - zero[1],
      len = Math.hypot(dx, dy);
    nodes.push(
      line(zero, end, 'vector-result', { 'data-magnitude': F.magnitude })
    );
    if (len > 5) {
      const x = dx / len,
        y = dy / len;
      nodes.push(
        G.path(
          [
            end,
            [end[0] - 9 * x + 4 * y, end[1] - 9 * y - 4 * x],
            [end[0] - 9 * x - 4 * y, end[1] - 9 * y + 4 * x],
          ],
          'vector-arrow',
          true
        )
      );
    }
    nodes.push(
      svgNode('circle', { cx: end[0], cy: end[1], r: 3, class: 'vector-end' })
    );
  }
  nodes.push(
    svgNode('circle', {
      cx: zero[0],
      cy: zero[1],
      r: 2.2,
      class: 'vector-origin',
    })
  );
  const left = width * 0.18,
    right = width * 0.82,
    y = height - 13;
  nodes.push(
    line([left, y], [right, y], 'vector-length-track'),
    textNode(left - 8, y + 3, '0', 'end'),
    textNode(right + 7, y + 3, mNumber(sensorNumber(F.scale)), 'start')
  );
  if (F.valid)
    nodes.push(
      line(
        [left, y],
        [left + ((right - left) * F.magnitude) / F.scale, y],
        'vector-length',
        { 'data-magnitude': F.magnitude }
      )
    );

  chart.dataset.vectorScale = F.scale;
  chart.dataset.vectorValid = String(F.valid);
  chart.dataset.vectorView = '3d';
  chart.replaceChildren(...nodes);
  chart.setAttribute('aria-label', mText('Device-coordinate vector'));
  $('sensor-scale').textContent =
    mNumber(sensorNumber(F.scale)) + ' ' + unit + ' ' + mText('full scale');
  $('sensor-baseline').textContent = mText(
    'Device axes · +X right · +Y top · +Z toward viewer'
  );
  const legend = $('sensor-legend');
  legend.dataset.sig = 'vector';
  legend.replaceChildren(
    ...['X', 'Y', 'Z', 'Magnitude'].map((label, i) => {
      const span = document.createElement('span');
      span.className = 'legend series-' + i;
      span.textContent =
        (i === 3 ? '|v|' : label) +
        ' ' +
        (F.valid
          ? mNumber(sensorNumber(i === 3 ? F.magnitude : s.values[i]))
          : '—');
      return span;
    })
  );
}
