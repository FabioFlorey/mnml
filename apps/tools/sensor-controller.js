'use strict';

function updateScope(s, record) {
  const now = scopeFrozenAt ?? performance.now(),
    stamp = record ? sampleStamp(s, now) : null;
  const pressure = sensorKey(s) === 'pressure',
    series = graphComponents(s),
    physical = physicalSensorKind(s);
  if (record && physical === 'optical') {
    const signature = series.map((c) => c.label).join('|');
    if (scopeChannelSignature !== null && scopeChannelSignature !== signature) {
      scopeSamples = [];
      scopeBounds = null;
      scopeLast = null;
      scopeGap = true;
    }
    scopeChannelSignature = signature;
  }

  if (pressure && series.length) {
    if (
      record &&
      stamp &&
      stamp.age < 5000 &&
      finite(series[0].value) &&
      scopeReference === null
    )
      scopeReference = series[0].value;
    series[0] = {
      label: 'Pressure change',
      value:
        finite(scopeReference) && finite(series[0].value)
          ? series[0].value - scopeReference
          : null,
    };
  }
  $('sensor-scope').hidden = !series.length && !physical;
  if (!series.length && !physical) {
    $('sensor-view-switch').hidden = true;
    if (record) scopeGap = true;
    return;
  }
  if (
    record &&
    stamp &&
    stamp.age < 5000 &&
    series.some((x) => finite(x.value)) &&
    scopeLast !== stamp.key &&
    (!scopeSamples.length || stamp.t >= scopeSamples.at(-1).t)
  ) {
    scopeLast = stamp.key;
    scopeSamples.push({
      t: stamp.t,
      v: series.map((x) => x.value),
      breakBefore: scopeGap,
    });
    scopeGap = false;
  }
  if (record && (!stamp || (stamp.age >= 5000 && s.mode === 0)))
    scopeGap = true;
  trimTrace(scopeSamples, now - 20000, 80);
  const points = scopeSamples,
    values = points.flatMap((p) => p.v.filter(finite));
  const [low, high] = (scopeBounds = stableBounds(
    scopeBounds,
    rawBounds(s),
    values
  ));
  const chart = $('sensor-chart'),
    rect = chart.getBoundingClientRect?.(),
    width = Math.max(240, Math.round(rect?.width || 320)),
    height = Math.max(80, Math.round(rect?.height || 144));
  const left = 56,
    right = width - 5,
    top = 12,
    bottom = height - 28;
  chart.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  const spatial = vectors.has(sensorKey(s));
  $('sensor-view-switch').hidden = !spatial && !(physical && series.length);
  $('sensor-front-view').hidden = !spatial;
  $('sensor-view-switch').classList.toggle('spatial-views', spatial);
  $('sensor-vector-view').textContent = tr(spatial ? '3D' : 'Measurement');
  delete chart.dataset.physicalKind;
  $('sensor-vector-view').setAttribute(
    'aria-pressed',
    String(scopeView === 'vector')
  );
  $('sensor-history-view').setAttribute(
    'aria-pressed',
    String(scopeView === 'history')
  );
  $('sensor-front-view').setAttribute(
    'aria-pressed',
    String(scopeView === 'front')
  );
  $('sensor-graph-title').textContent =
    spatial && scopeView === 'vector' ? mText('Device frame') : '20 s';
  if (spatial && scopeView === 'vector') {
    spatialVector(s, width, height);
    return;
  }
  if (spatial && scopeView === 'front') {
    $('sensor-graph-title').textContent = mText('Device frame');
    frontVector(s, width, height);
    return;
  }
  delete chart.dataset.vectorView;
  if (physical && (scopeView === 'vector' || !series.length)) {
    delete chart.dataset.vectorScale;
    delete chart.dataset.vectorValid;
    physicalSensor(s, physical, width, height);
    return;
  }
  delete chart.dataset.vectorScale;
  delete chart.dataset.vectorValid;
  const X = (t) => left + ((t - (now - 20000)) / 20000) * (right - left),
    Y = (v) => bottom - ((v - low) / (high - low)) * (bottom - top);
  const nodes = [];
  for (const v of [
    high,
    (3 * high + low) / 4,
    (high + low) / 2,
    (high + 3 * low) / 4,
    low,
  ]) {
    const y = Y(v);
    nodes.push(
      svgNode('line', {
        x1: left,
        y1: y,
        x2: right,
        y2: y,
        class: 'ping-grid',
      }),
      textNode(0, y + 3, mNumber(Number(v.toPrecision(3))))
    );
  }
  if (low < 0 && high > 0)
    nodes.push(
      svgNode('line', {
        x1: left,
        y1: Y(0),
        x2: right,
        y2: Y(0),
        class: 'measurement-zero',
        'aria-label': mText('Reference') + ': 0',
      })
    );
  for (const [x, label, anchor] of [
    [left, '-20s', 'start'],
    [(left + right) / 2, '-10s', 'middle'],
    [right, 'now', 'end'],
  ])
    nodes.push(textNode(x, height - 7, mText(label), anchor));
  series.forEach((c, i) => {
    let prev = null;
    for (const p of points) {
      if (!finite(p.v[i])) {
        prev = null;
        continue;
      }
      const x = X(p.t),
        y = Y(p.v[i]);
      if (prev && !p.breakBefore && p.t - prev.t < 1500)
        nodes.push(
          svgNode('line', {
            x1: X(prev.t),
            y1: Y(prev.v[i]),
            x2: x,
            y2: y,
            class:
              'history-line series-' +
              i +
              (c.color ? ' optical-' + c.color : ''),
          })
        );
      nodes.push(
        svgNode('circle', {
          cx: x,
          cy: y,
          r: 1.6,
          class:
            'history-dot series-' + i + (c.color ? ' optical-' + c.color : ''),
        })
      );
      prev = p;
    }
  });
  $('sensor-chart').replaceChildren(...nodes);
  $('sensor-scale').textContent = pressure
    ? 'Δ hPa'
    : rotations.has(sensorKey(s))
      ? '°'
      : sensorType(s)?.[1] || '';
  $('sensor-chart').setAttribute(
    'aria-label',
    mText(pressure ? 'Pressure change since opening' : 'Recent sensor samples')
  );
  $('sensor-baseline').textContent = pressure
    ? mText('Reference') +
      ': ' +
      (finite(scopeReference)
        ? mNumber(rounded(scopeReference, 2)) + ' hPa'
        : '—')
    : '';
  $('sensor-zero').hidden =
    !pressure || !sensorEnabled || !finite(scopeReference);
  const legend = $('sensor-legend'),
    sig = series.map((x) => x.label + ':' + String(x.color || '')).join('|');
  if (legend.dataset.sig !== sig) {
    legend.dataset.sig = sig;
    legend.replaceChildren(
      ...series.map((c, i) => {
        const span = document.createElement('span');
        span.className =
          'legend series-' + i + (c.color ? ' optical-' + c.color : '');
        span.textContent = mText(c.label);
        return span;
      })
    );
  }
}
function updateInspector(s, record = true) {
  $('sensor-camera-stream').hidden = !s.cameraStream || s.permissionNeeded;
  $('sensor-camera-stream').disabled = !sensorEnabled || s.cameraRunning;

  if (s.snapshotCapable) {
    $('sensor-output-test').hidden = false;
    $('sensor-output-test').disabled = !sensorEnabled || s.snapshotWaiting;
    $('sensor-output-test').textContent = tr('Measure once');
  }
  if (s.apiStream) {
    $('sensor-inspector-permission').hidden = !s.permissionNeeded;
    $('sensor-output-test').hidden = !s.outputTest || s.permissionNeeded;
    $('sensor-output-test').disabled =
      !sensorEnabled || s.permissionNeeded || s.state === 'Measuring';
    $('sensor-output-test').textContent = tr(
      s.cameraStream || s.singleMeasurement ? 'Measure' : 'Test output'
    );
    if (s.cameraStream)
      $('sensor-output-test').disabled =
        !sensorEnabled || s.permissionNeeded || s.cameraMeasuring;
  }
  $('sensor-title').textContent = sensorName(s);
  $('sensor-headline').textContent = mNumber(sensorSummary(s));
  if (
    record &&
    Array.isArray(s.values) &&
    s.state === 'Reading' &&
    (s.cameraComplete || s.mode !== 0 || s.ageMs < 5000)
  )
    scopeLastReading = s;
  $('sensor-device').textContent = !sensorEnabled
    ? mText('Stopped · resume to measure')
    : s.cameraComplete
      ? tr('Measurement complete')
      : sensorAge(s) || mText(s.state || 'Waiting');
  const hz = sensorEnabled ? observedSensorRate(s) : null;
  $('sensor-rate').hidden =
    s.mode !== 0 ||
    !!s.polled ||
    !!s.apiStream ||
    !!s.snapshotFinished ||
    !!s.snapshotWaiting;
  $('sensor-rate').textContent =
    mText('Observed rate') +
    ': ' +
    (finite(hz) ? mNumber(rounded(hz, 1)) + ' Hz' : '—');
  inspectorRows(
    'sensor-components',
    sensorComponents(s).map(([k, v]) => [k, mNumber(v)]),
    s
  );
  inspectorRows(
    'sensor-specs',
    [
      ['Sensor', s.name],
      ['Manufacturer', s.vendor],
      ['Type', s.type],
      ['Sensor class', mText(sensorClass(s))],
      [
        'Mode',
        s.cameraStream
          ? tr(
              s.cameraComplete
                ? 'Single measurement'
                : s.cameraMeasuring
                  ? 'Measuring'
                  : 'Camera stream'
            )
          : s.singleMeasurement
            ? tr('On-demand measurement')
            : s.apiStream
              ? tr('API measurement')
              : s.polled
                ? tr('API polling')
                : mText(
                    ['Continuous', 'On change', 'One-shot', 'Event-driven'][
                      s.mode
                    ]
                  ),
      ],
      ['Poll interval', s.polled ? '1 s' : null],
      ['Accuracy', mText(accuracyNames[s.accuracy])],
      [
        'Range',
        finite(s.range)
          ? mNumber(sensorNumber(s.range)) +
            (sensorType(s)?.[1] ? ' ' + sensorType(s)[1] : '')
          : null,
      ],
      [
        'Resolution',
        finite(s.resolution) ? mNumber(sensorNumber(s.resolution)) : null,
      ],
      [
        'Nominal power',
        finite(s.power) ? mNumber(rounded(s.power, 3)) + ' mA' : null,
      ],
      [
        'Maximum nominal rate',
        s.mode === 0 && finite(s.minDelayUs) && s.minDelayUs > 0
          ? mNumber(rounded(1e6 / s.minDelayUs, 1)) + ' Hz'
          : null,
      ],
      [
        'Observed rate',
        s.mode === 0 && !s.polled && !s.apiStream
          ? finite(hz)
            ? mNumber(rounded(hz, 1)) + ' Hz'
            : '—'
          : null,
      ],
      ['Samples', s.samples],
    ],
    s
  );
  updateScope(s, record && sensorActive);
}
function openSensor(row, request = true, enabled = true, saved = null) {
  selectedSensor = row.s.id;
  scopeChannelSignature = null;
  scopeSamples = saved?.points || [];
  scopeLast = null;
  scopeBounds = saved?.bounds || null;
  scopeGap = !!saved;
  sampleClockOffset = null;
  scopeReference = saved?.reference ?? null;
  scopeLastReading = saved?.reading || null;
  scopeFrozenAt = saved?.frozenAt ?? null;
  scopeView =
    saved?.view ||
    (sensorKey(row.s).startsWith('magnetic_field') ? 'front' : 'vector');
  vectorRange = saved?.vectorRange || 0;
  const p = $('sensor-description'),
    reference = matchedSensorReference(row.s);
  p.replaceChildren();
  const intro = document.createElement('p');
  intro.textContent = sensorExplanation(row.s).body.map(mText).join(' ');
  p.append(intro);
  if (row.s.polled) {
    const note = document.createElement('p');
    note.textContent = tr(
      'Polling time is not the hardware acquisition time. The API may return cached measurements.'
    );
    p.append(note);
  }
  if (reference)
    for (const [label, value] of [
      ['Definition', reference.description],
      ['Kind', reference.kind],
      ['Documented capability', reference.capability],
    ]) {
      const para = document.createElement('p'),
        b = document.createElement('strong');
      b.textContent = tr(label) + ': ';
      para.append(b, document.createTextNode(value));
      p.append(para);
    }
  if (reference) {
    const links = relatedSensorRows(reference, [...sensorRows.values()]).filter(
      (r) => r.s.id !== row.s.id
    );
    if (links.length) {
      const note = document.createElement('p');
      note.textContent = tr(
        'Related measurements (not equivalent to this capability)'
      );
      p.append(note);
      for (const link of links) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'sensor-reference-row';
        button.textContent = sensorName(link.s);
        button.onclick = () => {
          $('sensor-inspector').close();
          setTimeout(() => {
            if (
              sensorActive &&
              sensorRows.get(link.s.id) === link &&
              !$('sensor-inspector').open
            )
              openSensor(link);
          }, 0);
        };
        p.append(button);
      }
    }
  }
  const dialog = $('sensor-inspector');
  document.body.append(dialog);
  sensorEnabled = enabled;
  $('sensor-diagnostics').open =
    !!row.s.singleMeasurement && !physicalSensorKind(row.s);
  AppIcons.set(
    $('sensor-freeze'),
    enabled ? 'pause' : 'play',
    enabled ? 'Pause sensor' : 'Resume sensor'
  );
  updateInspector(scopeLastReading || row.s, false);
  dialog.showModal();
  const needsSteps =
    ['step_counter', 'step_detector'].includes(sensorKey(row.s)) &&
    !window.PeaNative?.monitorActivityAllowed?.();
  $('sensor-inspector-permission').hidden = !(
    needsSteps || row.s.permissionNeeded
  );
  $('sensor-inspector-permission').setAttribute(
    'aria-label',
    tr(row.s.apiStream ? 'Allow measurement' : 'Allow physical activity')
  );
  $('sensor-touch-pad').hidden = true;
  $('sensor-output-test').hidden =
    !(row.s.outputTest || row.s.snapshotCapable) || row.s.permissionNeeded;
  $('sensor-output-test').disabled = !enabled || row.s.permissionNeeded;
  $('sensor-output-test').textContent = tr(
    row.s.snapshotCapable
      ? 'Measure once'
      : row.s.cameraStream || row.s.singleMeasurement
        ? 'Measure'
        : 'Test output'
  );
  if (enabled) window.PeaNative?.selectMonitorSensor?.(selectedSensor, true);
  if (needsSteps && request && enabled)
    window.PeaNative?.requestMonitorActivity?.();
}
function openHardwareReference(r) {
  if ($('monitor-help').open || $('sensor-inspector').open) return;
  $('help-title').textContent = r.name;
  $('help-value').textContent = tr('No direct measurement');
  const body = $('help-body');
  body.replaceChildren();
  for (const [label, value] of [
    ['Capability', r.capability],
    ['Definition', r.description],
    ['Kind', r.kind],
  ]) {
    const p = document.createElement('p'),
      b = document.createElement('strong');
    b.textContent = tr(label) + ': ';
    p.append(b, document.createTextNode(value));
    body.append(p);
  }
  const note = document.createElement('p');
  note.className = 'sensor-meta';
  note.textContent = tr(
    'Documented hardware · no direct measurement integrated.'
  );
  body.append(note);
  const links = relatedSensorRows(r, [...sensorRows.values()]);
  if (links.length) {
    const heading = document.createElement('p');
    heading.textContent = tr(
      'Related measurements (not equivalent to this capability)'
    );
    body.append(heading);
    for (const row of links) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sensor-reference-row';
      b.textContent = sensorName(row.s);
      b.onclick = () => {
        $('monitor-help').close();
        if (sensorActive && sensorRows.get(row.s.id) === row) openSensor(row);
      };
      body.append(b);
    }
  }
  const dialog = $('monitor-help');
  document.body.append(dialog);
  dialog.showModal();
}
function renderHardwareReferences(list) {
  const refs = unmatchedSensorReferences(list),
    byGroup = new Map();
  for (const r of refs) {
    if (!byGroup.has(r.group)) byGroup.set(r.group, []);
    byGroup.get(r.group).push(r);
  }
  for (const group of sensorGroups) {
    const g = groupNode(group),
      records = byGroup.get(group) || [],
      key = records.map((r) => r.name).join('\n');
    if (key === g.referenceKey) continue;
    g.referenceKey = key;
    g.references.replaceChildren();
    if (!records.length) continue;
    const h = document.createElement('div');
    h.className = 'sensor-reference-heading';
    h.textContent = tr('Hardware reference');
    g.references.append(h);
    for (const r of records) {
      const b = document.createElement('button'),
        label = document.createElement('span'),
        tag = document.createElement('small');
      b.type = 'button';
      b.className = 'sensor-reference-row';
      b.dataset.hardware = r.name;
      b.setAttribute('aria-haspopup', 'dialog');
      label.textContent = r.name;
      tag.textContent = tr('No direct measurement');
      b.append(label, tag);
      b.addEventListener('click', () => openHardwareReference(r));
      g.references.append(b);
    }
  }
  return byGroup;
}
function renderSensors(list) {
  const seen = new Set(),
    counts = new Map(),
    measurements = new Map();
  let received = 0;
  for (const group of sensorGroups) groupNode(group);
  for (let s of list) {
    if (
      !s ||
      !Number.isInteger(s.id) ||
      typeof s.name !== 'string' ||
      seen.has(s.id)
    )
      continue;
    seen.add(s.id);
    const group = sensorGroup(s);
    counts.set(group, (counts.get(group) || 0) + 1);
    if (s.singleMeasurement && !s.cameraStream)
      measurements.set(group, (measurements.get(group) || 0) + 1);
    let row = sensorRows.get(s.id);
    if (!row) {
      const div = document.createElement('div'),
        dt = document.createElement('dt'),
        dd = document.createElement('dd'),
        value = document.createElement('span'),
        age = document.createElement('small'),
        kind = document.createElement('small');
      kind.className = 'sensor-kind';
      dd.append(value, kind, age);
      div.append(dt, dd);
      row = { div, dt, value, age, kind, s };
      sensorRows.set(s.id, row);
      markHelp(
        div,
        'sensor',
        sensorName(s),
        () =>
          selectedSensor === row.s.id && $('sensor-inspector').open
            ? mNumber(sensorValue(row.s))
            : '',
        () => sensorExplanation(row.s)
      );
      div.monitorInspect = () => openSensor(row);
      groupNode(group).list.append(div);
      div.addEventListener('click', () => {
        if (
          !div.monitorHeld &&
          !$('monitor-help').open &&
          !$('sensor-inspector').open
        )
          openSensor(row);
      });
    }
    if (
      selectedSensor !== s.id ||
      !$('sensor-inspector').open ||
      !sensorEnabled
    )
      s = {
        ...s,
        visual: null,
        fields: null,
        values: null,
        ageMs: null,
        observedHz: null,
        samples: 0,
        state: 'Open to measure',
      };
    if (row.div.parentNode !== groupNode(group).list)
      groupNode(group).list.append(row.div);
    row.s = s;
    row.kind.textContent = mText(sensorClass(s));
    row.dt.textContent = s.primary === false ? s.name : sensorName(s);
    row.value.textContent =
      selectedSensor === s.id && $('sensor-inspector').open && sensorEnabled
        ? mNumber(sensorSummary(s))
        : sensorType(s)?.[1] ||
          mText(
            ['Continuous', 'On change', 'One-shot', 'Event'][s.mode] || 'Open'
          );
    const xyz =
      vectors.has(sensorKey(s)) && s.values?.length >= 3
        ? mNumber(
            'X ' +
              rounded(s.values[0]) +
              ' · Y ' +
              rounded(s.values[1]) +
              ' · Z ' +
              rounded(s.values[2])
          )
        : '';
    row.age.textContent =
      selectedSensor === s.id && $('sensor-inspector').open && sensorEnabled
        ? [xyz, sensorAge(s)].filter(Boolean).join(' · ')
        : '';
    row.age.hidden = !row.age.textContent;
    if (Array.isArray(s.values)) received++;
    if (selectedSensor === s.id && $('sensor-inspector').open && sensorEnabled)
      updateInspector(s);
  }
  for (const [id, row] of sensorRows)
    if (!seen.has(id)) {
      row.div.remove();
      sensorRows.delete(id);
      if (selectedSensor === id && $('sensor-inspector').open)
        $('sensor-inspector').close();
    }
  const refs = renderHardwareReferences(
    [...sensorRows.values()].map((r) => r.s)
  );
  for (const group of sensorGroups) {
    const g = groupNodes.get(group);
    if (g) {
      const live = counts.get(group) || 0,
        ref = refs.get(group)?.length || 0;
      g.details.hidden = !live && !ref;
      const once = measurements.get(group) || 0;
      g.count.textContent =
        once || ref
          ? [
              live - once ? live - once + ' ' + tr('streams') : '',
              once ? once + ' ' + tr('measurements') : '',
              ref ? ref + ' ' + tr('references') : '',
            ]
              .filter(Boolean)
              .join(' · ')
          : String(live);
    }
  }
  $('sensor-status').textContent =
    (seen.size
      ? seen.size + ' ' + readingText('available · tap to measure')
      : readingText('No sensors exposed')) +
    (refs.size
      ? ' · ' +
        tr('Hardware without a direct measurement is documented separately.')
      : '');
  if (resumeSensor) {
    const matches = [...sensorRows.values()].filter(
      (r) => sensorIdentity(r.s) === resumeSensor
    );
    resumeSensor = null;
    const saved = resumeScope;
    resumeScope = null;
    if (matches.length === 1) openSensor(matches[0], false, false, saved);
  }
  const steps = list.some((s) =>
    ['step_detector', 'step_counter'].includes(sensorKey(s))
  );
  $('sensor-permission').hidden = !(
    steps &&
    window.PeaNative?.requestMonitorActivity &&
    !window.PeaNative?.monitorActivityAllowed?.()
  );
}
function resetSensors(message) {
  if ($('monitor-help').open && (!sensorForeground || document.hidden))
    $('monitor-help').close();
  sensorRows.clear();
  groupNodes.clear();
  scopeSamples = [];
  scopeLast = null;
  scopeBounds = null;
  scopeReference = null;
  scopeLastReading = null;
  scopeFrozenAt = null;
  scopeGap = false;
  sampleClockOffset = null;
  selectedSensor = null;
  $('sensor-chart').replaceChildren();
  $('sensor-components').replaceChildren();
  $('sensor-specs').replaceChildren();
  $('sensor-headline').textContent = '';
  $('sensor-device').textContent = '';
  $('sensor-rate').textContent = '';
  $('sensor-rate').hidden = true;
  if ($('sensor-inspector').open) $('sensor-inspector').close();
  $('sensor-details').replaceChildren();
  $('sensor-status').textContent = readingText(message);
}
function syncSensors(force = false) {
  const native = window.PeaNative?.setMonitorSensors;
  if (!native) {
    resetSensors('Android sensor access unavailable');
    return;
  }
  const active =
    sensorForeground && !document.hidden && panel === 'sensors-section' && !ViewSettings.isOpen;
  if (active === sensorActive && (!force || !active)) return;
  sensorActive = active;
  sensorToken++;
  if (
    panel === 'sensors-section' &&
    $('sensor-inspector').open &&
    selectedSensor !== null &&
    sensorRows.has(selectedSensor)
  ) {
    resumeSensor = sensorIdentity(sensorRows.get(selectedSensor).s);
    // Preserve the selected sensor and calibration, not its raw samples
    // or last payload. Returning requires an explicit fresh measurement.
    resumeScope = { reference: scopeReference, view: scopeView };
  } else if (panel !== 'sensors-section') {
    resumeSensor = null;
    resumeScope = null;
  }
  resetSensors(active ? 'Connecting…' : 'Stopped');
  window.PeaNative.setMonitorSensors(active, sensorToken);
}
window.peaMonitorSensors = (token, list) => {
  if (
    !sensorActive ||
    token !== sensorToken ||
    document.hidden ||
    !sensorForeground ||
    !Array.isArray(list)
  )
    return;
  renderSensors(list);
};
window.peaMonitorForeground = () => {
  sensorForeground = true;
  syncSensors();
};
window.peaMonitorBackground = () => {
  sensorForeground = false;
  if ($('monitor-help').open) $('monitor-help').close();
  suspendTool();
  syncSensors(true);
};
