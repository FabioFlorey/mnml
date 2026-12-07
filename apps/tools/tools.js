'use strict';

const panels = ['instruments-section', 'sensors-section'];
let panel = 'instruments-section';
function selectPanel(id, scroll = true) {
  if (!panels.includes(id)) id = 'instruments-section';
  if (panel === 'instruments-section' && id !== panel) closeTool();
  if (panel !== id) {
    if ($('sensor-inspector').open) $('sensor-inspector').close();
    resumeSensor = null;
    resumeScope = null;
  }
  panel = id;
  for (const p of panels) $(p).hidden = p !== id;
  $('tools-view-title').textContent = tr(
    id === 'sensors-section' ? 'Sensors' : 'Tools'
  );
  for (const a of document.querySelectorAll('#instrument-nav [data-panel]')) {
    if (a.dataset.panel === id) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (scroll) window.scrollTo(0, 0);
  syncSensors();
}

function setupInstruments() {
  const list = $('instrument-list');
  if (!list) return;
  for (const [id, group, icon, hint] of catalog) {
    const b = document.createElement('button'),
      label = document.createElement('span'),
      title = document.createElement('strong'),
      small = document.createElement('small');
    const name = group ? toolkitTitle(group) : tr(instruments[id].title);
    b.type = 'button';
    b.dataset.tool = id;
    if (group) b.dataset.toolkit = group;
    b.setAttribute('aria-label', name);
    title.textContent = name;
    small.textContent = tr(hint);
    label.append(title, small);
    b.append(instrumentIcon(icon), label, AppIcons.svg('chevron-right'));
    b.addEventListener('click', () => chooseTool(id));
    list.append(b);
  }
  $('instrument-details').addEventListener('toggle', () => {
    if ($('instrument-details').open)
      drawInstrumentTraces(tracePausedAt ?? performance.now(), true);
  });
  $('instrument-back').onclick = closeTool;
  $('instrument-reset').onclick = resetMeasurement;
  $('position-precision').onchange = () => {
    if (tool !== 'distance' && tool !== 'gps') return;
    precisionMode = $('position-precision').checked;
    syncDistanceControls();
    if (tool === 'gps') {
      if (toolActive && toolSnapshot)
        updatePrivateTool({
          ...toolSnapshot,
          ageMs:
            (toolSnapshot.ageMs || 0) +
            Math.max(0, performance.now() - positionReceivedAt),
        });
      else {
        toolDisplay('');
        idleGraphic();
      }
    } else if (distanceMode === 'path') displayPath();
    else displayDistance();
  };
  $('distance-live-mode').onclick = () => selectDistanceMode('live');
  $('distance-path-mode').onclick = () => selectDistanceMode('path');
  $('distance-add').onclick = openDistanceAdd;
  $('distance-current').onclick = () => {
    const p = freshDistanceFix();
    if (p && appendDistancePoint(p)) $('distance-add-dialog').close();
  };
  $('distance-add-close').onclick = () => $('distance-add-dialog').close();
  $('distance-add-dialog').addEventListener('close', () => {
    if (!$('distance-add-dialog').open) {
      distancePickerEpoch++;
      $('distance-saved-list').replaceChildren();
    }
  });
  $('distance-edit').onclick = () => {
    renderPathList();
    $('distance-points-dialog').showModal();
  };
  $('distance-points-close').onclick = () =>
    $('distance-points-dialog').close();
  $('distance-close-path').onchange = () => {
    if (distancePath.length >= 3) {
      distanceClosed = $('distance-close-path').checked;
      displayPath();
    }
  };
  $('distance-clear-path').onclick = () => {
    resetDistancePath();
    displayPath();
  };
  AppUI.lightDismiss($('distance-add-dialog'));
  AppUI.lightDismiss($('distance-points-dialog'));
  $('distance-start').onclick = () => {
    if (
      tool !== 'distance' ||
      !toolActive ||
      distanceSession.start ||
      !captureDistanceStart(distanceSession, performance.now())
    )
      return;
    displayDistance();
    toolMessage('Fix');
  };
  $('distance-reset').onclick = () => {
    if (tool !== 'distance' || !distanceSession.start) return;
    const current = distanceSession.current,
      receivedAt = distanceSession.receivedAt;
    distanceSession = createDistanceSession();
    distanceSession.current = current;
    distanceSession.receivedAt = receivedAt;
    displayDistance();
    toolMessage(current ? 'Set start' : 'Waiting for satellite fix');
  };
  $('instrument-toggle').onclick = () => {
    if (toolActive) {
      toolWanted = false;
      stopTool();
    } else {
      toolPermissionPending = false;
      startTool();
    }
  };
  $('level-reference').onclick = () => {
    if (tool !== 'level' || !toolActive || !compareMode) return;
    // New reference captures the current screen-top physical edge.
    compareCaptureAxis = screenTop(toolRotation);
    comparePending = true;
    compareWindow = [];
    compareLast = null;
    resetInstrumentGraphs();
    toolMessage('Hold steady');
    toolDisplay('');
    compareGraphic(null);
    syncCompare();
  };
  $('level-clear').onclick = () => {
    if (tool !== 'level' || !compareMode) return;
    compareReference = null;
    compareAxis = null;
    resetCompareWindow();
    resetInstrumentGraphs();
    toolDisplay('');
    compareGraphic(null);
    syncCompare();
    if (toolActive) toolMessage('Set reference');
    else toolMessage('Paused · no reading');
  };
  $('instrument-zero').onclick = () => {
    if (!toolActive || !toolSnapshot) return;
    if (tool === 'sound') {
      toolCalibration = null;
      toolCalibrationSource = null;
      toolSoundSamples = [];
      resetInstrumentGraphs();
      updatePrivateTool(toolSnapshot);
      return;
    }
    if (!Array.isArray(toolSnapshot)) return;
    const list = toolSnapshot,
      get = (k) => toolSensor(list, k);
    if (tool === 'magnetic') {
      if (magneticMode !== 'finder') return;
      const reference = magnitude(get('magnetic_field') || {});
      if (!finite(reference)) return;
      toolReference = reference;
    }
    if (tool === 'altitude') {
      if (performance.now() - altimeterFreshAt > 2000 || !altimeter.zero())
        return;
      toolReference = altimeter.reference;
      altimeterReading = altimeter.output();
      elevationRange = 5;
    }
    resetInstrumentGraphs();
    if (tool === 'motion') toolPeaks = {};
    if (tool === 'activity') {
      sessionSteps = 0;
      lastStepCounter = get('step_counter')?.values?.[0] ?? null;
    }
    updateToolSensors(list, toolRotation);
  };
  $('instrument-calibrate').onclick = async () => {
    if (
      tool !== 'sound' ||
      !toolActive ||
      toolSoundSamples.length < 4 ||
      toolSnapshot?.clipped
    )
      return;
    const token = toolToken,
      source = toolSnapshot.source,
      referenceRms =
        10 *
        Math.log10(
          toolSoundSamples.reduce((a, v) => a + 10 ** (v / 10), 0) /
            toolSoundSamples.length
        );
    const answer = await AppUI.ask(
      'Enter the reference sound pressure level (dB SPL) measured by a calibrated meter in the same sound field.',
      '',
      { title: 'Sound calibration', maxLength: 8, inputMode: 'decimal' }
    );
    if (
      answer === null ||
      tool !== 'sound' ||
      token !== toolToken ||
      !toolActive
    )
      return;
    if (source !== toolSnapshot?.source) {
      toolMessage('Input changed; recalibrate');
      return;
    }
    const db = referenceNumber(answer);
    if (!finite(db) || db < 0 || db > 150) {
      toolMessage('Enter a reference from 0 to 150 dB SPL');
      return;
    }
    const old = instrumentTraces.get('Estimated SPL');
    if (old) {
      old.wrap.remove();
      instrumentTraces.delete('Estimated SPL');
    }
    toolCalibration = db - referenceRms;
    toolCalibrationSource = source;
    if (toolSnapshot) updatePrivateTool(toolSnapshot);
  };
}

function setupSensorHelp() {
  setupReadingHelp();
  markHelp(
    $('sensor-status'),
    'Sensor status',
    'Sensors',
    () => $('sensor-status').textContent
  );
  if (typeof ResizeObserver !== 'undefined') {
    const resize = new ResizeObserver(() => {
      if (!$('sensor-inspector').open || selectedSensor === null) return;
      const s = sensorEnabled
        ? sensorRows.get(selectedSensor)?.s
        : scopeLastReading || sensorRows.get(selectedSensor)?.s;
      if (s) updateScope(s, false);
    });
    resize.observe($('sensor-chart'));
  }
  markHelp(
    $('sensor-rate'),
    'sensor',
    'Observed rate',
    () => $('sensor-rate').textContent,
    () => ({
      body: italianMeasurement()
        ? measurementHelpIT['Observed rate']
        : sensorMetaHelp['Observed rate'],
    })
  );

  for (const [id, view] of [
    ['sensor-vector-view', 'vector'],
    ['sensor-front-view', 'front'],
    ['sensor-history-view', 'history'],
  ])
    $(id).addEventListener('click', () => {
      scopeView = view;
      const s = sensorEnabled
        ? sensorRows.get(selectedSensor)?.s
        : scopeLastReading || sensorRows.get(selectedSensor)?.s;
      if (s) updateScope(s, false);
    });
  $('sensor-freeze').addEventListener('click', () => {
    if (selectedSensor === null) return;
    sensorEnabled = !sensorEnabled;
    $('sensor-output-test').disabled = !sensorEnabled;
    $('sensor-camera-stream').disabled = !sensorEnabled;
    AppIcons.set(
      $('sensor-freeze'),
      sensorEnabled ? 'pause' : 'play',
      sensorEnabled ? 'Pause sensor' : 'Resume sensor'
    );
    window.PeaNative?.selectMonitorSensor?.(selectedSensor, sensorEnabled);
    if (sensorEnabled) {
      const row = sensorRows.get(selectedSensor);
      if (
        row &&
        ['step_counter', 'step_detector'].includes(sensorKey(row.s)) &&
        !window.PeaNative?.monitorActivityAllowed?.()
      )
        window.PeaNative?.requestMonitorActivity?.();
      scopeGap = true;
      scopeLast = null;
      scopeLastReading = null;
      sampleClockOffset = null;
      scopeFrozenAt = null;
      $('sensor-headline').textContent = '';
      $('sensor-components').replaceChildren();
      $('sensor-device').textContent = tr('Waiting…');
      $('sensor-zero').hidden = true;
      $('sensor-rate').textContent = mText('Observed rate') + ': —';
    } else {
      if (scopeLastReading?.visual?.image) {
        const row = sensorRows.get(selectedSensor);
        if (row) row.s = { ...row.s, visual: null, fields: null, values: null };
        scopeLastReading = null;
        $('sensor-chart').replaceChildren();
        $('sensor-legend').replaceChildren();
        $('sensor-components').replaceChildren();
        $('sensor-headline').textContent = '';
      }
      scopeFrozenAt = performance.now();
      scopeGap = true;
      $('sensor-zero').hidden = true;
      $('sensor-device').textContent = tr('Paused · last reading');
      $('sensor-rate').textContent = mText('Observed rate') + ': —';
      const rateRow = [...$('sensor-specs').children].find(
        (n) => n.dataset.key === 'Observed rate'
      );
      if (rateRow) rateRow.lastElementChild.textContent = '—';
    }
  });
  $('sensor-zero').addEventListener('click', () => {
    if (!sensorEnabled || sensorKey(scopeLastReading || {}) !== 'pressure')
      return;
    const reading = scopeLastReading;
    scopeReference = reading.values[0];
    scopeSamples = [];
    scopeBounds = null;
    scopeLast = null;
    scopeGap = true;
    updateScope(reading, true);
  });
  $('sensor-permission').addEventListener('click', () =>
    window.PeaNative?.requestMonitorActivity?.()
  );
  $('sensor-camera-stream').addEventListener('click', () => {
    const r = sensorRows.get(selectedSensor);
    if (
      !sensorEnabled ||
      !r?.s.cameraStream ||
      r.s.permissionNeeded ||
      r.s.cameraRunning
    )
      return;
    scopeGap = true;
    scopeLast = null;
    scopeLastReading = null;
    scopeFrozenAt = null;
    r.s = {
      ...r.s,
      cameraRunning: true,
      cameraComplete: false,
      visual: null,
      values: null,
      fields: null,
      state: 'Waiting',
    };
    updateInspector(r.s, false);
    window.PeaNative?.selectMonitorSensor?.(selectedSensor, true);
  });
  $('sensor-output-test').addEventListener('click', () => {
    const r = sensorRows.get(selectedSensor);
    if (!sensorEnabled || !r) return;
    if (r.s.cameraStream || sensorKey(r.s).startsWith('face_geometry_')) {
      scopeGap = true;
      scopeFrozenAt = null;
      r.s = {
        ...r.s,
        cameraMeasuring: !!r.s.cameraStream,
        cameraRunning: !!r.s.cameraStream,
        cameraComplete: false,
        visual: null,
        fields: null,
        values: null,
        state: 'Measuring',
      };
      scopeLastReading = null;
      updateInspector(r.s, false);
    }
    if (r.s.snapshotCapable && !r.s.snapshotWaiting)
      window.PeaNative?.measureSensorOnce?.(selectedSensor);
    else if (r.s.outputTest && !r.s.permissionNeeded)
      window.PeaNative?.testSensorOutput?.(selectedSensor);
  });
  $('sensor-inspector-permission').addEventListener('click', () => {
    const r = sensorRows.get(selectedSensor);
    if (r?.s.apiStream)
      window.PeaNative?.requestSensorStreamPermission?.(selectedSensor);
    else window.PeaNative?.requestMonitorActivity?.();
  });
  document.addEventListener('visibilitychange', () => {
    stop();
    if (document.hidden) {
      if ($('monitor-help').open) $('monitor-help').close();
      suspendTool();
    }
    syncSensors();
  });
  window.addEventListener('pagehide', () => {
    stop();
    sensorForeground = false;
    suspendTool();
    syncSensors(true);
  });
  window.addEventListener('pageshow', () => {
    sensorForeground = true;
    syncSensors();
  });
  $('sensor-close').addEventListener('click', () =>
    $('sensor-inspector').close()
  );
  $('sensor-inspector').addEventListener('close', () => {
    if (!$('sensor-inspector').open) {
      if (selectedSensor !== null && sensorActive)
        window.PeaNative?.selectMonitorSensor?.(selectedSensor, false);
      for (const r of sensorRows.values()) {
        r.s = {
          ...r.s,
          visual: null,
          fields: null,
          values: null,
          ageMs: null,
          observedHz: null,
          samples: 0,
          state: 'Open to measure',
        };
        r.value.textContent =
          sensorType(r.s)?.[1] ||
          ['Continuous', 'On change', 'One-shot', 'Event'][r.s.mode] ||
          'Open';
        r.age.textContent = '';
        r.age.hidden = true;
      }
      selectedSensor = null;
      scopeSamples = [];
      scopeLast = null;
      scopeBounds = null;
      scopeReference = null;
      scopeLastReading = null;
      scopeFrozenAt = null;
      scopeGap = false;
      sampleClockOffset = null;
      sensorEnabled = true;
      $('sensor-chart').replaceChildren();
      $('sensor-components').replaceChildren();
      $('sensor-specs').replaceChildren();
      $('sensor-headline').textContent = '';
      $('sensor-device').textContent = '';
      $('sensor-rate').textContent = '';
      $('sensor-rate').hidden = true;
    }
  });
  for (const a of document.querySelectorAll('#instrument-nav [data-panel]')) {
    a.onclick = () => selectPanel(a.dataset.panel);
    AppUI.explain(
      a,
      a.dataset.panel === 'sensors-section' ? 'Sensors' : 'Tools',
      a.dataset.panel === 'sensors-section'
        ? 'Browse measurement streams and documented hardware by scientific family.'
        : 'Choose a measurement or communication tool.'
    );
  }
  AppUI.lightDismiss($('monitor-help'));

  window.peaAppBack = () => {
    if (panel === 'instruments-section' && tool) {
      closeTool();
      return true;
    }
    if (panel === 'instruments-section') return false;
    selectPanel('instruments-section');
    return true;
  };
  selectPanel('instruments-section', false);
}
setupInstruments();
setupSensorHelp();
// Disabled actions still expose help without becoming activatable.
function toolExplain(b, title, body) {
  if (!b) return;
  AppUI.explain(b, title, body);
  const wrap = document.createElement('span');
  wrap.className = 'tool-help-target';
  b.before(wrap);
  wrap.append(b);
  AppUI.explain(wrap, title, body);
  const sync = () => {
    if (b.disabled && !b.hidden) {
      wrap.tabIndex = 0;
      wrap.setAttribute('role', 'button');
      wrap.setAttribute('aria-disabled', 'true');
      wrap.setAttribute(
        'aria-label',
        b.getAttribute('aria-label') || tr(title)
      );
    } else {
      wrap.removeAttribute('tabindex');
      wrap.removeAttribute('role');
      wrap.removeAttribute('aria-disabled');
      wrap.removeAttribute('aria-label');
    }
  };
  new MutationObserver(sync).observe(b, {
    attributes: true,
    attributeFilter: ['disabled', 'hidden', 'aria-label'],
  });
  sync();
}
const toolHelp = {
  'position-precision': [
    'Precision',
    'Hold the phone still for at least 15 seconds. Capture uses a weighted stationary satellite estimate, with conservative uncertainty.',
  ],
  'distance-add': [
    'Add point',
    'Capture the current position or select a saved point.',
  ],
  'distance-edit': [
    'Edit points',
    'Inspect segment distances, reorder or remove points.',
  ],
  'distance-close-path': [
    'Close path',
    'Connect the last point to the first to measure perimeter and area.',
  ],
  'distance-clear-path': [
    'Clear path',
    'Clear the temporary path without deleting saved points.',
  ],
  'distance-start': [
    'Set start',
    'Capture the current accurate GPS fix as the starting position.',
  ],
  'distance-reset': [
    'Reset distance',
    'Clear this temporary distance measurement.',
  ],
  'instrument-toggle': [
    'Measurement',
    'Start or pause live measurement. Pausing retains the last valid reading.',
  ],
  'instrument-zero': [
    'Zero',
    'Set the current reading as reference, or clear the current calibration as applicable.',
  ],
  'instrument-reset': [
    'Reset measurement',
    'Clear the current session readings and reference; resume if already measuring.',
  ],
  'instrument-calibrate': [
    'Calibrate sound level',
    'Enter the reference measured by a calibrated sound level meter.',
  ],
  'level-reference': [
    'Set reference',
    'Hold steady to capture the slope reference.',
  ],
  'level-clear': [
    'Clear reference',
    'Remove the stored comparison reference for this session.',
  ],
  'sensor-freeze': [
    'Sensor measurement',
    'Pause or resume the selected sensor.',
  ],
  'sensor-zero': ['Zero', 'Use current pressure as the relative baseline.'],
  'sensor-permission': [
    'Allow step readings',
    'Request access to physical activity readings.',
  ],
  'sensor-inspector-permission': [
    'Allow physical activity',
    'Request access to physical activity readings.',
  ],
  'heart-start': ['Start', 'Begin the configured measurement.'],
  'heart-stop': ['Stop', 'Stop the current capture.'],
  'heart-export': [
    'Export result',
    'Export the current result and raw samples only if retained.',
  ],
  'dipole-start': [
    'Start',
    'Begin collecting camera-referenced magnetic samples.',
  ],
  'dipole-stop': ['Stop', 'Stop the current scan.'],
  'dipole-marker': ['Save marker', 'Save the printable reference marker.'],
  'dipole-fit': [
    'Fit source',
    'Estimate a magnetic source from the collected observations.',
  ],
  'morse-start': [
    'Start',
    'Start sending or receiving Morse using the selected medium.',
  ],
  'morse-stop': ['Stop', 'Stop the current Morse session.'],
  'mesh-pair': ['Touch devices', 'Open the contact verification options.'],
  'mesh-new-group': [
    'New private room',
    'Choose trusted contacts for a private room.',
  ],
  'mesh-notifications': [
    'Notifications',
    'Manage notifications for the active communication session.',
  ],
  'mesh-details': ['Room details', 'Inspect the room audience and membership.'],
  'mesh-room-invite': [
    'Add member',
    'Invite a trusted contact to the current room.',
  ],
  'mesh-stop': ['Stop', 'End the communication session.'],
  'mesh-generate': [
    'Join Everyone',
    'Start a local Bluetooth communication session.',
  ],
  'mesh-filter-prev': ['Previous mode', 'Select the previous room filter.'],
  'mesh-filter-next': ['Next mode', 'Select the next room filter.'],
  'mesh-attach': ['Attach', 'Choose an attachment for the message.'],
  'mesh-send': ['Send', 'Send the composed message to the selected room.'],
};
for (const [id, [title, body]] of Object.entries(toolHelp)) {
  if (
    [
      'distance-add',
      'distance-edit',
      'distance-clear-path',
      'distance-start',
      'distance-reset',
      'level-reference',
      'level-clear',
      'dipole-fit',
      'instrument-calibrate',
      'heart-start',
      'heart-export',
      'morse-start',
    ].includes(id)
  )
    toolExplain($(id), title, body);
  else AppUI.explain($(id), title, body);
}
for (const id of [
  'instrument-back',
  'heart-back',
  'dipole-back',
  'morse-back',
  'mesh-back',
  'communicator-back',
  'sensor-close',
])
  AppUI.explain($(id), 'Back', 'Return to the preceding view.');

// Points retains its existing route and storage. Switching from it selects
// the requested Navigation mode directly.
if (typeof location !== 'undefined') {
  const mode = new URLSearchParams(location.search).get('view');
  if (mode === 'compass' || mode === 'gps' || mode === 'distance') {
    history.replaceState(null, '', '/tools/');
    chooseTool(mode);
  }
}

ViewSettings.register(()=>({
 title:tool?tr(instruments[tool].title):tr(panel==="sensors-section"?"Sensors":"Tools"),
 before:()=>{if(tool)suspendTool();},
 rows:()=>{
  const rows=[];
  if(tool==="distance"||tool==="gps")rows.push(ViewSettings.host($("position-precision").closest("label")));
  if(tool==="distance"&&distanceMode==="path")rows.push(ViewSettings.host($("distance-close-path").closest("label")));
  return rows.length?[ViewSettings.group("",rows)]:[];
 }
}));
window.addEventListener("mnml-view-settings",()=>syncSensors());
