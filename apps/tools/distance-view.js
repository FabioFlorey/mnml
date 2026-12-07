'use strict';

function areaText(a) {
  return finite(a)
    ? fmt(a, 0, ' m²') + (a >= 10000 ? ' · ' + fmt(a / 10000, 2, ' ha') : '')
    : null;
}
function pathLabel(p, i) {
  return String(i + 1) + (p.name ? ' · ' + p.name : '');
}
function freshDistanceFix() {
  const s = distanceSession;
  return toolActive &&
    s.current &&
    s.current.ageMs + Math.max(0, performance.now() - s.receivedAt) <= 3000
    ? captureFix(s.current)
    : null;
}
function closeDistanceDialogs() {
  distancePickerEpoch++;
  for (const id of ['distance-add-dialog', 'distance-points-dialog']) {
    const d = $(id);
    if (d.open) d.close();
  }
}
function resetDistancePath() {
  distancePath = [];
  distanceClosed = false;
  distancePathMetrics = { segments: [], total: 0, area: null };
  closeDistanceDialogs();
}
function appendDistancePoint(p) {
  if (
    tool !== 'distance' ||
    distanceMode !== 'path' ||
    distancePath.length >= DISTANCE_POINT_LIMIT
  )
    return false;
  const q = pathPoint(p);
  if (!q) return false;
  distancePath.push(q);
  distanceClosed = false;
  displayPath();
  return true;
}
// A north-up field sketch, not a physical plate or a map. Equal metre
// scales on both axes; all labels remain upright regardless of phone pose.
function fieldSketch(points, draw, label) {
  const G = InstrumentGeometry,
    nodes = [],
    face = svgNode('g', { transform: 'translate(160 140)' }),
    left = -130,
    right = 130,
    top = -100,
    bottom = 100;
  const bounds = points.length ? points : [{ x: 0, y: 0, r: 0 }];
  const minX = Math.min(...bounds.map((p) => p.x - p.r)),
    maxX = Math.max(...bounds.map((p) => p.x + p.r));
  const minY = Math.min(...bounds.map((p) => p.y - p.r)),
    maxY = Math.max(...bounds.map((p) => p.y + p.r));
  const scale = Math.min(
      244 / Math.max(8, maxX - minX),
      184 / Math.max(8, maxY - minY)
    ),
    cx = (minX + maxX) / 2,
    cy = (minY + maxY) / 2;
  const xy = (p) => [(p.x - cx) * scale, -(p.y - cy) * scale];
  // A real 1-2-5 metre scale, never a fixed pixel length mislabeled as metres.
  const target = 70 / scale,
    decade = 10 ** Math.floor(Math.log10(target)),
    step = ([5, 2, 1].find((n) => n * decade <= target) || 1) * decade,
    bar = step * scale;
  if (points.length) {
    // Sparse measured grid intersections rather than an enclosing object.
    const grid = bar < 28 ? bar * 2 : bar;
    const first = (offset, lo) => lo + ((((offset - lo) % grid) + grid) % grid);
    for (let x = first(-cx * scale, left); x <= right; x += grid)
      for (let y = first(cy * scale, top); y <= bottom; y += grid)
        face.append(
          svgNode('circle', { cx: x, cy: y, r: 0.65, class: 'survey-grid' })
        );
    const scaleLabel = step < 1 ? fmt(step, 2, ' m') : distanceText(step);
    face.append(
      gText(0, 128, mNumber(scaleLabel)),
      G.line([-bar / 2, 115], [bar / 2, 115], 'instrument-case'),
      G.line([-bar / 2, 111], [-bar / 2, 119], 'instrument-case'),
      G.line([bar / 2, 111], [bar / 2, 119], 'instrument-case')
    );
  }
  face.append(
    gText(-130, -123, 'N'),
    G.path(
      [
        [-135, -106],
        [-130, -116],
        [-125, -106],
      ],
      'instrument-case'
    ),
    G.line([-130, -116], [-130, -100], 'instrument-case')
  );
  draw(face, xy, scale);
  nodes.push(face);
  graphic(nodes, label);
  const svg = $('instrument-graphic');
  svg.setAttribute('viewBox', '0 0 320 280');
  svg.dataset.navigationView = 'field';
}
function surveyMarker(face, p, label, accent = false, dx = 0, dy = -11) {
  face.append(
    svgNode('circle', {
      cx: p[0],
      cy: p[1],
      r: 3.2,
      class: accent ? 'survey-point current' : 'survey-point',
    })
  );
  if (label) face.append(gText(p[0] + dx, p[1] + dy, label, accent));
}
function pathGraphic() {
  const pts = distancePath,
    plane = pathPlane(pts).map(([x, y]) => ({ x, y, r: 0 }));
  fieldSketch(
    plane,
    (face, xy) => {
      if (!pts.length) {
        face.append(
          gCircle(0, 0, 9),
          gLine(-15, 0, 15, 0),
          gLine(0, -15, 0, 15),
          gText(0, 32, mText('Add point'))
        );
        return;
      }
      const projected = plane.map(xy);
      if (distanceClosed && distancePathMetrics.area !== null)
        face.append(
          svgNode('polygon', {
            points: projected.map((p) => p.join(',')).join(' '),
            class: 'distance-area',
          })
        );
      if (projected.length > 1)
        face.append(
          InstrumentGeometry.path(
            projected,
            'instrument-accent',
            distanceClosed
          )
        );
      const labels = [];
      for (const [i, p] of projected.entries()) {
        const show = pts.length <= 20 || i === 0 || i === pts.length - 1;
        let dy = -11;
        if (
          labels.some((q) => Math.hypot(q[0] - p[0], q[1] - (p[1] + dy)) < 15)
        )
          dy = 16;
        const visible =
          show &&
          !labels.some((q) => Math.hypot(q[0] - p[0], q[1] - (p[1] + dy)) < 15);
        surveyMarker(
          face,
          p,
          visible ? String(i + 1) : '',
          i === pts.length - 1,
          0,
          dy
        );
        if (visible) labels.push([p[0], p[1] + dy]);
      }
    },
    'Measured path'
  );
}
function displayPath() {
  const m = (distancePathMetrics = pathMetrics(distancePath, distanceClosed)),
    n = distancePath.length;
  toolDisplay(n >= 2 ? distanceText(m.total) : '', [
    ['Points', String(n)],
    ['Total distance', n >= 2 ? distanceText(m.total) : null],
    [
      'Estimated distance uncertainty',
      n >= 2 ? distanceText(m.uncertainty) : null,
    ],
    [
      'Area',
      distanceClosed ? areaText(m.area) || mText('Area unavailable') : null,
    ],
    ['Area sensitivity', areaText(m.areaSensitivity)],
    [
      'Horizontal accuracy',
      freshDistanceFix() ? fmt(freshDistanceFix().accuracy, 1, ' m') : null,
    ],
  ]);
  $('instrument-primary-label').textContent =
    n >= 2 ? mText(distanceClosed ? 'Perimeter' : 'Total distance') : '';
  pathGraphic();
  syncDistanceControls();
}
function renderPathList() {
  const host = $('distance-point-list'),
    m = pathMetrics(distancePath, distanceClosed);
  host.replaceChildren();
  const button = (label, icon, fn, disabled = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    AppIcons.set(b, icon, label);
    b.disabled = disabled;
    b.onclick = fn;
    return b;
  };
  for (const [i, p] of distancePath.entries()) {
    const row = document.createElement('div'),
      text = document.createElement('div'),
      name = document.createElement('strong'),
      info = document.createElement('small'),
      actions = document.createElement('div');
    row.className = 'distance-point-row';
    name.textContent = pathLabel(p, i);
    info.textContent =
      (i
        ? i +
          '–' +
          (i + 1) +
          ': ' +
          mNumber(distanceText(m.segments[i - 1])) +
          ' ±' +
          mNumber(distanceText(m.segmentUncertainty[i - 1])) +
          ' · '
        : '') +
      '±' +
      mNumber(distanceText(p.accuracy));
    text.append(name, info);
    actions.className = 'distance-point-actions';
    const move = (delta) => {
      const j = i + delta;
      if (j < 0 || j >= distancePath.length) return;
      [distancePath[i], distancePath[j]] = [distancePath[j], distancePath[i]];
      displayPath();
      renderPathList();
    };
    actions.append(
      button('Move up', 'chevron-up', () => move(-1), i === 0),
      button(
        'Move down',
        'chevron-down',
        () => move(1),
        i === distancePath.length - 1
      ),
      button('Remove point', 'trash-can', () => {
        distancePath.splice(i, 1);
        if (distancePath.length < 3) distanceClosed = false;
        displayPath();
        renderPathList();
      })
    );
    row.append(text, actions);
    host.append(row);
  }
  const summary = $('distance-path-summary');
  summary.textContent =
    (distancePath.length >= 2
      ? mText(distanceClosed ? 'Perimeter' : 'Total distance') +
        ': ' +
        mNumber(distanceText(m.total))
      : '') +
    (distanceClosed
      ? ' · ' +
        mText('Area') +
        ': ' +
        (m.area === null
          ? mText('Area unavailable')
          : mNumber(areaText(m.area)))
      : '');
  if (distanceClosed) {
    const closing = document.createElement('p');
    closing.className = 'sensor-meta';
    closing.textContent =
      mText('Closing segment') +
      ': ' +
      mNumber(distanceText(m.segments.at(-1)));
    host.append(closing);
  }
}
async function openDistanceAdd() {
  if (
    tool !== 'distance' ||
    distanceMode !== 'path' ||
    distancePath.length >= DISTANCE_POINT_LIMIT
  )
    return;
  const dialog = $('distance-add-dialog'),
    host = $('distance-saved-list'),
    epoch = ++distancePickerEpoch;
  host.replaceChildren();
  $('distance-picker-status').textContent = mText('Loading…');
  dialog.showModal();
  syncDistanceControls();
  try {
    const res = await fetch('/api/planner/points_list', {
      method: 'POST',
      headers: { 'X-Local-Planner': '1', 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!res.ok) throw Error('Point unavailable');
    const data = await res.json();
    if (
      epoch !== distancePickerEpoch ||
      !dialog.open ||
      tool !== 'distance' ||
      distanceMode !== 'path'
    )
      return;
    const folders = new Map((data.folders || []).map((f) => [f.id, f.name]));
    const points = (data.points || []).filter(pathPoint);
    $('distance-picker-status').textContent = points.length
      ? ''
      : mText('No saved points');
    for (const p of points) {
      const b = document.createElement('button'),
        label = document.createElement('span'),
        sub = document.createElement('small');
      b.type = 'button';
      b.className = 'distance-saved-point';
      label.textContent = p.name || mText('Unnamed point');
      sub.textContent =
        (folders.get(p.folder) ? folders.get(p.folder) + ' · ' : '') +
        '±' +
        mNumber(distanceText(p.accuracy));
      b.append(label, sub);
      b.onclick = () => {
        if (epoch === distancePickerEpoch && appendDistancePoint(p))
          dialog.close();
      };
      host.append(b);
    }
  } catch {
    if (epoch === distancePickerEpoch && dialog.open)
      $('distance-picker-status').textContent = mText('Point unavailable');
  }
}
function selectDistanceMode(mode) {
  if (tool !== 'distance' || mode === distanceMode) return;
  closeDistanceDialogs();
  distanceMode = mode;
  $('instrument-note').textContent = mText(
    mode === 'path' ? DISTANCE_PATH_NOTE : instruments.distance.note
  );
  // Never accumulate a live track while explicitly measuring waypoints.
  distanceSession.anchor = null;
  distanceSession.lastStamp = null;
  if (mode === 'path') {
    displayPath();
    toolMessage(distancePath.length ? 'Fix' : 'Add point');
  } else {
    const s = distanceSession;
    if (s.start && s.current) {
      s.direct = distanceBetween(s.start, s.current);
      s.uncertainty = Math.hypot(s.start.accuracy, s.current.accuracy);
    }
    displayDistance();
    toolMessage(
      distanceSession.current
        ? distanceSession.start
          ? 'Fix'
          : 'Set start'
        : 'Waiting for satellite fix'
    );
  }
}
function syncDistanceControls() {
  const show = tool === 'distance',
    path = show && distanceMode === 'path',
    s = distanceSession;
  $('distance-modes').hidden = !show;
  $('position-precision').hidden = !show && tool !== 'gps';
  $('position-precision').setAttribute('aria-pressed', String(precisionMode));
  $('position-precision-status').hidden = !(
    toolActive &&
    precisionMode &&
    (show || tool === 'gps')
  );
  $('position-precision-status').textContent = precisionMode
    ? precisionStatus(
        toolActive &&
          performance.now() - positionReceivedAt + (toolSnapshot?.ageMs || 0) <=
            3000
          ? toolSnapshot
          : null
      )
    : '';
  $('distance-capture-status').textContent = precisionMode
    ? precisionStatus(toolActive ? s.current : null)
    : '';

  $('distance-live-mode').setAttribute('aria-pressed', String(!path));
  $('distance-path-mode').setAttribute('aria-pressed', String(path));
  for (const id of [
    'distance-add',
    'distance-edit',
    'distance-close-path',
    'distance-clear-path',
  ])
    $(id).hidden = !path;
  $('distance-add').disabled = distancePath.length >= DISTANCE_POINT_LIMIT;
  $('distance-edit').disabled = !distancePath.length;
  $('distance-clear-path').disabled = !distancePath.length;
  $('distance-close-path').disabled = distancePath.length < 3;
  $('distance-close-path').setAttribute('aria-pressed', String(distanceClosed));
  const closeLabel = distanceClosed ? 'Open path' : 'Close path';
  if ($('distance-close-path').dataset.action !== closeLabel) {
    $('distance-close-path').dataset.action = closeLabel;
    AppIcons.set($('distance-close-path'), 'path-loop', closeLabel);
  }
  $('distance-current').disabled =
    !freshDistanceFix() || distancePath.length >= DISTANCE_POINT_LIMIT;
  $('distance-start').hidden = !show || path;
  $('distance-reset').hidden = !show || path;
  $('distance-start').disabled =
    !toolActive || !!s.start || !freshDistanceFix();
  $('distance-reset').disabled = !s.start;
  $('distance-travelled').hidden = !show || (path ? !distanceClosed : !s.start);
  $('distance-travelled').textContent =
    path && distanceClosed
      ? mText('Area') +
        ': ' +
        mNumber(areaText(distancePathMetrics.area) || mText('Area unavailable'))
      : show && !path && s.start
        ? mText('Distance travelled') +
          ': ' +
          mNumber(distanceText(s.travelled))
        : '';
}
function distanceGraphic() {
  const s = distanceSession,
    a = s.start,
    b = s.current;
  const points = a ? [{ x: 0, y: 0, r: a.accuracy }] : [];
  if (a && b) {
    const d = distanceBetween(a, b),
      bearing = distanceBearing(a, b);
    points.push({
      x: d * Math.sin(bearing),
      y: d * Math.cos(bearing),
      r: b.accuracy,
    });
  }
  fieldSketch(
    points,
    (face, xy, scale) => {
      if (!a) {
        face.append(
          gCircle(0, 0, 11),
          gLine(-18, 0, 18, 0),
          gLine(0, -18, 0, 18),
          gText(0, 36, mText(b ? 'Set start' : 'Waiting for satellite fix'))
        );
        return;
      }
      const p = xy(points[0]);
      face.append(
        svgNode('circle', {
          cx: p[0],
          cy: p[1],
          r: a.accuracy * scale,
          class: 'survey-uncertainty',
        })
      );
      if (!b) {
        surveyMarker(face, p, 'A');
        face.append(gText(0, 100, mText('Waiting for satellite fix')));
        return;
      }
      const q = xy(points[1]),
        d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      face.append(
        svgNode('circle', {
          cx: q[0],
          cy: q[1],
          r: b.accuracy * scale,
          class: 'survey-uncertainty current',
        })
      );
      if (d > 0) face.append(gLine(...p, ...q, true));
      const near = d < 25;
      surveyMarker(face, p, 'A', false, near ? -14 : 0, -11);
      surveyMarker(face, q, 'B', true, near ? 14 : 0, near ? 16 : -11);
    },
    'Start and current position'
  );
}
function accuracyGraphic(data) {
  const p =
    (precisionMode ? precisionFix(data) : null) ||
    (data?.state === 'Fix' &&
    finite(data.ageMs) &&
    data.ageMs >= 0 &&
    data.ageMs <= 3000
      ? data
      : null);
  positionRingScale = InstrumentGeometry.accuracyScale(
    p?.accuracy,
    positionRingScale
  );
  graphic(
    InstrumentGeometry.accuracyField(
      160,
      134,
      111,
      p?.accuracy,
      (n) => mNumber(distanceText(n)),
      positionRingScale
    ),
    'Estimated accuracy'
  );
  const svg = $('instrument-graphic');
  svg.setAttribute('viewBox', '0 0 320 280');
  svg.dataset.navigationView = 'precision';
}
function displayDistance() {
  const s = distanceSession,
    d = s.current;
  toolDisplay(s.start && d ? distanceText(s.direct) || '' : '', [
    ['Straight-line distance', s.start && d ? distanceText(s.direct) : null],
    ['Distance travelled', s.start ? distanceText(s.travelled) : null],
    ['Start accuracy', s.start ? fmt(s.start.accuracy, 1, ' m') : null],
    ['Horizontal accuracy', d ? fmt(d.accuracy, 1, ' m') : null],
    [
      'Combined position uncertainty',
      s.start && d ? fmt(s.uncertainty, 1, ' m') : null,
    ],
    ['Latitude', d ? fmt(d.latitude, 6, '°') : null],
    ['Longitude', d ? fmt(d.longitude, 6, '°') : null],
    ...positionQualityRows(toolSnapshot),
  ]);
  distanceGraphic();
  syncDistanceControls();
}
