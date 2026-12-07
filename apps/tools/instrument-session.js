'use strict';

function resetToolReadings() {
  elevationRange = 5;
  altimeter = new BarometricElevation();
  altimeterReading = null;
  altimeterFreshAt = -Infinity;
  distanceSession = createDistanceSession();
  precisionMode = false;
  positionRingScale = 10;
  skyOverhead = false;
  distanceMode = 'live';
  resetDistancePath();
  syncDistanceControls();
  magneticAnchor = null;
  stageCamera = InstrumentGeometry.camera();
  toolSnapshot = null;
  toolReference = null;
  toolPeaks = {};
  toolCalibration = null;
  toolCalibrationSource = null;
  toolSoundSource = null;
  toolSoundSamples = [];
  sessionSteps = 0;
  lastStepCounter = null;
  lastStepStamp = null;
  resetInstrumentGraphs();
  toolDisplay('');
  idleGraphic();
  $('instrument-zero').hidden = true;
  $('instrument-calibrate').hidden = true;
}
function setToolToggle() {
  AppIcons.set(
    $('instrument-toggle'),
    toolActive ? 'pause' : 'play',
    toolActive ? 'Pause instrument' : 'Resume measurement'
  );
}
function stopTool(clear = false) {
  resetCompareWindow();
  if (traceTimer) {
    clearInterval(traceTimer);
    traceTimer = 0;
  }
  tracePausedAt = tracePausedAt ?? performance.now();
  if (toolActive) {
    toolActive = false;
    window.PeaNative?.setMonitorTool?.('', ++toolToken);
  } else toolToken++;
  setToolToggle();
  syncCompare();
  if (tool === 'distance') breakDistance(distanceSession);
  if (tool === 'distance' || tool === 'gps') syncDistanceControls();
  if (clear) {
    resetToolReadings();
    if (tool) toolMessage('Stopped');
  } else if (tool) {
    cancelCompass(true);
    $('instrument-zero').hidden = true;
    $('instrument-calibrate').hidden = true;
    toolMessage(
      $('instrument-headline').textContent ||
        $('instrument-readings').childElementCount
        ? 'Paused · last readings'
        : 'Paused · no reading'
    );
  }
}
function suspendTool() {
  if (tool === 'distance') closeDistanceDialogs();
  toolWanted = false;
  toolPermissionPending = false;
  stopTool();
  // Preserve explicit functional state (reference, calibration, path,
  // session counters); discard the raw traces and last sensor payload.
  resetInstrumentGraphs();
  toolSnapshot = null;
  toolSoundSource = null;
  toolSoundSamples = [];
  altimeter.interrupt();
  altimeterReading = null;
  altimeterFreshAt = -Infinity;
  if (tool) {
    toolDisplay('');
    idleGraphic();
    toolMessage('Stopped · resume to measure');
  }
}
function resumeToolReadings() {
  if (tool === 'distance') breakDistance(distanceSession);
  if (tool === 'altitude') {
    altimeter.interrupt();
    altimeterReading = null;
    altimeterFreshAt = -Infinity;
  }
  magneticAnchor = null;
  // A measurement session survives pause. Only the live sample cache and
  // short-term derivative/calibration input windows need a fresh start.
  toolSnapshot = null;
  toolSoundSource = null;
  toolSoundSamples = [];
  soundStamp = null;
  altitudePoints = [];
  stepPoints = [];
  lastStepCounter = null;
  lastStepStamp = null;
  toolPeaks.vertical = null;
  toolPeaks.cadence = null;
  sampleClockOffset = null;
  traceDrawTime = -Infinity;
  for (const g of instrumentTraces.values()) {
    g.valid.fill(false);
    g.last.fill(null);
  }
  toolDisplay('');
  idleGraphic();
  $('instrument-zero').hidden = true;
  $('instrument-calibrate').hidden = true;
}
function startTool(request = true) {
  if (
    !tool ||
    toolActive ||
    panel !== 'instruments-section' ||
    document.hidden ||
    !sensorForeground
  )
    return;
  if (!window.PeaNative?.setMonitorTool) {
    toolMessage('Android instrument access unavailable');
    return;
  }
  toolWanted = true;
  if (!hasToolPermission(tool)) {
    toolMessage(
      tool === 'gps' || tool === 'distance'
        ? 'Precise location permission required'
        : tool === 'activity'
          ? 'Physical activity permission required'
          : 'Microphone permission required'
    );
    if (request && !toolPermissionPending) {
      toolPermissionPending = true;
      if (tool === 'activity') window.PeaNative?.requestMonitorActivity?.();
      else
        window.PeaNative?.requestMonitorToolPermission?.(
          tool === 'distance' ? 'gps' : tool
        );
    }
    return;
  }
  toolPermissionPending = false;
  resumeToolReadings();
  toolActive = true;
  syncCompare();
  syncDistanceControls();
  tracePausedAt = null;
  traceTimer = setInterval(() => {
    drawInstrumentTraces();
    if (
      tool === 'altitude' &&
      altimeter.last &&
      performance.now() - altimeterFreshAt > 2000
    ) {
      altimeter.interrupt();
      altimeterReading = null;
      toolPeaks.vertical = null;
      toolDisplay('');
      elevationGraphic(null);
      $('instrument-zero').hidden = true;
      toolMessage('Barometer unavailable or waiting');
      for (const g of instrumentTraces.values()) g.valid.fill(false);
    }
    if (
      tool === 'gps' &&
      toolSnapshot?.state === 'Fix' &&
      Math.max(0, performance.now() - positionReceivedAt) +
        (toolSnapshot.ageMs || 0) >
        3000
    ) {
      updatePrivateTool({
        ...toolSnapshot,
        state: 'Stale fix',
        precision: null,
        sky: null,
      });
      toolMessage('Stale fix');
    }
    if (tool === 'distance') {
      const s = distanceSession;
      if (
        s.current &&
        s.current.ageMs + Math.max(0, performance.now() - s.receivedAt) > 3000
      ) {
        breakDistance(s);
        if (distanceMode === 'path') syncDistanceControls();
        else displayDistance();
        toolMessage('Stale fix');
      } else syncDistanceControls();
    }
  }, 250);
  setToolToggle();
  toolMessage('Waiting for readings…');
  window.PeaNative.setMonitorTool(nativeTool(), ++toolToken);
}
// Keep the tool catalog's position separate from each measurement view.
let catalogPosition = 0;
function rememberToolCatalog() {
  if (!$('instrument-menu').hidden) catalogPosition = Math.max(0, scrollY);
}
function restoreToolCatalog() {
  if (panel === 'instruments-section' && !$('instrument-menu').hidden)
    window.scrollTo(0, catalogPosition);
}
function resetMeasurement() {
  if (!tool) return;
  if (tool === 'distance') {
    if (distanceMode === 'path') {
      resetDistancePath();
      displayPath();
    } else $('distance-reset').click();
    return;
  }
  const running = toolActive;
  toolWanted = false;
  toolPermissionPending = false;
  if (tool === 'level' && compareMode) {
    compareReference = null;
    compareAxis = null;
  }
  stopTool(true);
  if (running) startTool();
  else toolMessage('Stopped · resume to measure');
}
function chooseTool(id, mode = null) {
  if (!instruments[id]) return;
  rememberToolCatalog();
  stopTool(true);
  tool = id;
  syncDistanceControls();
  if (id === 'level' && mode) compareMode = mode === 'compare';
  motionMode =
    id === 'motion' && mode === 'rotation' ? 'rotation' : 'acceleration';
  environmentMode =
    id === 'environment' && Object.hasOwn(environmentKeys, mode)
      ? mode
      : 'light';
  magneticMode = id === 'magnetic' ? mode || 'field' : 'field';
  mode = magneticMode;
  syncMagneticTabs(id === 'magnetic' ? mode : null);
  $('magnetic-hint').hidden = true;
  $('magnetic-hint').textContent =
    id === 'magnetic'
      ? mText(
          mode === 'ac'
            ? 'Hold still near the area to scan.'
            : mode === 'finder'
              ? 'Tap Zero away from the magnet, then sweep the phone.'
              : ''
        )
      : '';
  syncCompare();
  syncToolkitTabs();
  tracePausedAt = null;
  toolWanted = true;
  $('instrument-details').open = false;
  toolPermissionPending = false;
  $('instrument-menu').hidden = true;
  $('instrument-view').hidden = false;
  $('instrument-nav').hidden = true;
  $('instrument-view').dataset.tool = tool;
  $('instrument-view').dataset.primaryTrace = String(
    ['vibration', 'activity', 'environment'].includes(tool) ||
      (tool === 'motion' && motionMode === 'rotation')
  );
  idleGraphic();
  window.scrollTo(0, 0);
  $('instrument-title').textContent = groupFor(id)
    ? toolkitTitle(groupFor(id))
    : tr(instruments[id].title);
  $('instrument-note').textContent = mText(
    id === 'magnetic' && mode === 'ac'
      ? 'Measures 50/60 Hz magnetic field, not electrical current. A low reading does not establish that a wire is safe.'
      : id === 'magnetic' && mode === 'field'
        ? 'Magnetic field viewed from the phone; world reference when available, without position tracking.'
        : instruments[id].note
  );
  toolMessage('Waiting for readings…');
  startTool();
}
function closeTool() {
  const wasOpen = !!tool;
  toolWanted = false;
  toolPermissionPending = false;
  stopTool(true);
  tool = null;
  syncDistanceControls();
  syncMagneticTabs(null);
  syncToolkitTabs();
  syncCompare();
  graphic([], 'Instrument');
  $('instrument-menu').hidden = false;
  $('instrument-view').hidden = true;
  $('instrument-nav').hidden = false;
  if (wasOpen) restoreToolCatalog();
}
