'use strict';

const instruments = {
  compass: {
    title: 'Compass',
    icon: 'compass',
    hint: 'Magnetic north',
    note: 'Tilt-compensated magnetic heading. Hold the phone away from magnets and steel; rotate it in a figure-eight if accuracy is low. Not a true-north navigation instrument.',
  },
  magnetic: {
    title: 'Magnetics',
    icon: 'magnet',
    hint: 'Field · Finder · AC · Locate',
    note: 'Detects changes in the local magnetic field, including nearby ferromagnetic objects and magnets. Zero away from the object, then approach it. Cannot identify metals, detect all metals or estimate depth.',
  },
  level: {
    title: 'Level',
    icon: 'level',
    hint: 'Surface tilt',
    note: 'Place the phone flat against the surface. Gravity determines tilt; movement and acceleration can disturb the reading. The phone case and sensor alignment limit precision.',
  },
  orientation: {
    title: '3D orientation',
    icon: 'cube',
    hint: 'Attitude · rotation',
    note: 'Wireframe follows the Android orientation quaternion. Magnetic orientation is north-referenced; game rotation has an arbitrary heading that can drift.',
  },
  altitude: {
    title: 'Altimeter',
    icon: 'altitude',
    hint: 'Pressure · elevation change',
    note: 'Pressure altitude assumes standard atmosphere (1013.25 hPa), not local sea-level pressure. Zero at a known point for relative change; weather and indoor pressure affect accuracy.',
  },
  motion: {
    title: 'Motion',
    icon: 'motion',
    hint: 'G-force · acceleration · rotation',
    note: 'Includes gravity in G-force; linear acceleration excludes gravity. Peaks are maxima of displayed samples, not guaranteed maximum instantaneous forces. No drift-prone displacement integration.',
  },
  vibration: {
    title: 'Vibration',
    icon: 'vibration',
    hint: 'RMS · peak · sample rate',
    note: 'Measures gravity-removed acceleration over the last second using native sensor callbacks. Useful for comparing vibration on surfaces or machines; not a calibrated seismometer. Do not place the phone on hazardous moving machinery.',
  },
  spectrum: {
    title: 'Spectrum',
    icon: 'spectrum',
    hint: 'Frequency · spectral peak',
    note: 'Live windowed FFT of microphone samples (31 Hz–8 kHz, nominal 7.8 Hz bin spacing). Strongest spectral component, not necessarily fundamental pitch. Values are digital dBFS, not acoustic SPL. Audio is never recorded.',
  },
  environment: {
    title: 'Environment',
    icon: 'sun',
    hint: 'Light · proximity · climate',
    note: 'Only real Android-exposed environment sensors are shown. Battery temperature is not ambient temperature; most phones lack a dedicated air thermometer or humidity sensor.',
  },
  activity: {
    title: 'Activity',
    icon: 'steps',
    hint: 'Steps · significant motion',
    note: 'Session steps count observed increases while measuring. Paused intervals are excluded. Android reports a cumulative counter, not a daily total.',
  },
  distance: {
    title: 'Distance',
    icon: 'gps',
    hint: 'Straight-line distance · Distance travelled',
    note: 'Estimates horizontal distance from satellite fixes on a spherical Earth. Set start outdoors with a good fix. Travelled distance sums movements larger than combined position uncertainty; small movements may be missed. Paused intervals, poor fixes and gaps over five seconds are excluded. This is not a surveyed distance or a road route. The session is temporary and stays on the device.',
  },
  gps: {
    title: 'GPS',
    icon: 'gps',
    hint: 'Position · speed · altitude',
    note: 'Uses the Android satellite location provider. Requires precise location permission and an outdoor sky view. Altitude is above the WGS84 ellipsoid, not necessarily mean sea level. No position history or network upload.',
  },
  sound: {
    title: 'Sound level',
    icon: 'microphone',
    hint: 'RMS · peak · decibels',
    note: 'Unweighted digital amplitude in dBFS (0 dBFS is full scale). Not calibrated dB SPL or dBA. Optional reference calibration gives an approximate SPL estimate for the same microphone/gain conditions; not suitable for safety or occupational noise assessments.',
  },
};
// One catalog entry per purpose. Internal tool IDs still select the native
// sensor/session implementation, not separate catalog entries.
const instrumentGroups = {
  heart: {
    title: 'Heart',
    modes: [
      ['mechanical', 'Mechanical'],
      ['pulse', 'Optical'],
      ['pcg', 'Acoustic'],
    ],
  },
  navigation: {
    title: 'Navigation',
    modes: [
      ['compass', 'Compass'],
      ['gps', 'GPS'],
      ['distance', 'Distance'],
      ['points', 'Points'],
    ],
  },
  level: {
    title: 'Level',
    modes: [
      ['absolute', 'Absolute'],
      ['compare', 'Compare'],
      ['orientation', '3D orientation'],
    ],
  },
  motion: {
    title: 'Motion',
    modes: [
      ['acceleration', 'Acceleration'],
      ['rotation', 'Rotation'],
      ['vibration', 'Vibration'],
    ],
  },
  acoustics: {
    title: 'Acoustics',
    modes: [
      ['sound', 'Level'],
      ['spectrum', 'Spectrum'],
      ['room', 'Room Decay'],
    ],
  },
  voice: {
    title: 'Voice',
    modes: [
      ['voice', 'Hold'],
      ['pitch', 'Pitch'],
    ],
  },
  environment: {
    title: 'Environment',
    modes: [
      ['light', 'Light'],
      ['proximity', 'Proximity'],
      ['temperature', 'Temperature'],
      ['humidity', 'Humidity'],
    ],
  },
};
const catalog = [
  ['compass', 'navigation', 'compass', 'Compass · GPS · Distance · Points'],
  ['magnetic', null, 'magnet', 'Field · Finder · AC · Locate'],
  ['level', 'level', 'level', 'Absolute · Compare · 3D'],
  ['altitude', null, 'altitude', 'Pressure · elevation change'],
  ['motion', 'motion', 'motion', 'Acceleration · Rotation · Vibration'],
  ['sound', 'acoustics', 'microphone', 'Level · Spectrum · Room Decay'],
  ['environment', 'environment', 'sun', 'Light · proximity · climate'],
  ['activity', null, 'steps', 'Steps · significant motion'],
];
let motionMode = 'acceleration',
  environmentMode = 'light';
const environmentKeys = {
  light: 'light',
  proximity: 'proximity',
  temperature: 'ambient_temperature',
  humidity: 'relative_humidity',
};
function groupFor(id) {
  return ['compass', 'gps', 'distance', 'points'].includes(id)
    ? 'navigation'
    : ['level', 'orientation'].includes(id)
      ? 'level'
      : ['motion', 'vibration'].includes(id)
        ? 'motion'
        : ['sound', 'spectrum', 'room'].includes(id)
          ? 'acoustics'
          : ['voice', 'pitch'].includes(id)
            ? 'voice'
            : id === 'environment'
              ? 'environment'
              : null;
}
function toolkitTitle(group) {
  return group === 'level' && italianMeasurement()
    ? 'Livella'
    : tr(instrumentGroups[group].title);
}
// A named mode chooser: these are different measurement tasks, not
// decorative shapes. Keep the actual mode buttons as direct choices.
let toolModeSuppressUntil = 0;
function toolCarousel(nav, buttons, selected) {
  const make = (icon, label) => {
    const b = document.createElement('button');
    b.type = 'button';
    AppIcons.set(b, icon, label);
    return b;
  };
  const prev = make('chevron-left', 'Previous mode'),
    next = make('chevron-right', 'Next mode'),
    center = document.createElement('button'),
    name = document.createElement('span'),
    count = document.createElement('small');
  center.type = 'button';
  center.className = 'tool-mode-open';
  center.setAttribute('aria-haspopup', 'dialog');
  center.append(name, count);
  const d = document.createElement('dialog'),
    head = document.createElement('div'),
    title = document.createElement('h2'),
    close = make('xmark', 'Close'),
    grid = document.createElement('div');
  d.className = 'tool-mode-dialog';
  d.setAttribute('aria-label', nav.getAttribute('aria-label') || tr('Mode'));
  head.className = 'app-dialog-head';
  title.textContent = nav.getAttribute('aria-label') || tr('Mode');
  head.append(title, close);
  grid.className = 'tool-mode-choices';
  d.append(head, grid);
  const key = (b) => b.dataset.toolkitMode || b.dataset.magneticMode;
  let index = buttons.findIndex((b) => key(b) === selected),
    swipe = null;
  if (index < 0) index = 0;
  function sync(value) {
    index = Math.max(
      0,
      buttons.findIndex((b) => key(b) === value)
    );
    name.textContent = buttons[index].textContent;
    count.textContent = index + 1 + ' / ' + buttons.length;
    for (const b of buttons)
      b.setAttribute('aria-pressed', String(key(b) === value));
  }
  function step(delta) {
    const b = buttons[(index + delta + buttons.length) % buttons.length];
    b.click();
  }
  for (const b of buttons) {
    grid.append(b);
    b.addEventListener(
      'click',
      () => {
        if (d.open) d.close();
      },
      true
    );
  }
  nav.replaceChildren(prev, center, next, d);
  nav.classList.add('tool-carousel');
  nav.style.removeProperty('grid-template-columns');
  prev.onclick = () => step(-1);
  next.onclick = () => step(1);
  center.onclick = () => {
    d.showModal();
    buttons[index]?.focus();
  };
  close.onclick = () => d.close();
  center.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      step(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  nav.addEventListener('pointerdown', (e) => {
    if (e.target.closest('dialog')) return;
    if (e.isPrimary && e.button === 0) swipe = { x: e.clientX, y: e.clientY };
  });
  nav.addEventListener('pointercancel', () => {
    swipe = null;
  });
  nav.addEventListener('pointerup', (e) => {
    if (
      swipe &&
      Math.abs(e.clientX - swipe.x) > 40 &&
      Math.abs(e.clientY - swipe.y) < 30
    ) {
      toolModeSuppressUntil = performance.now() + 350;
      step(e.clientX > swipe.x ? -1 : 1);
    }
    swipe = null;
  });
  nav.addEventListener(
    'click',
    (e) => {
      if (e.detail && performance.now() < toolModeSuppressUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    { capture: true }
  );
  AppUI.lightDismiss(d);
  AppUI.explain(prev, 'Previous mode', 'Select the previous measurement mode.');
  AppUI.explain(next, 'Next mode', 'Select the next measurement mode.');
  AppUI.explain(
    center,
    () => name.textContent,
    'Choose a measurement mode directly.'
  );
  sync(selected);
  return sync;
}
function makeToolkitTabs(group, selected, change) {
  const nav = document.createElement('nav');
  nav.className = 'magnetic-modes toolkit-modes';
  nav.setAttribute('aria-label', toolkitTitle(group));
  const buttons = [];
  for (const [id, label] of instrumentGroups[group].modes) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.toolkitMode = id;
    b.textContent =
      group === 'voice' && id === 'voice' && italianMeasurement()
        ? 'Tenuta'
        : tr(label);
    b.onclick = () => {
      if (id !== selected) change(id);
    };
    buttons.push(b);
  }
  toolCarousel(nav, buttons, selected);
  return nav;
}
function selectToolkitMode(group, mode) {
  if (group === 'heart') {
    if (mode === 'mechanical') window.openMechanicalHeart?.();
    else window.openMeasurement?.(mode);
    return;
  }
  if (group === 'navigation' && mode === 'points') {
    closeTool();
    location.replace('/points/');
    return;
  }
  if (group === 'acoustics' && mode === 'room') {
    closeTool();
    window.openMeasurement?.('room');
    return;
  }
  if (group === 'voice') {
    window.openMeasurement?.(mode);
    return;
  }
  if (group === 'level' && mode !== 'orientation') {
    chooseTool('level', mode);
    return;
  }
  if (group === 'motion' && mode !== 'vibration') {
    chooseTool('motion', mode);
    return;
  }
  if (group === 'environment') {
    chooseTool('environment', mode);
    return;
  }
  chooseTool(mode);
}
function syncToolkitTabs() {
  const holder = $('toolkit-modes');
  holder.replaceChildren();
  const group = groupFor(tool);
  if (!group) {
    holder.hidden = true;
    return;
  }
  const selected =
    tool === 'level'
      ? compareMode
        ? 'compare'
        : 'absolute'
      : tool === 'motion'
        ? motionMode
        : tool === 'environment'
          ? environmentMode
          : tool;
  holder.hidden = false;
  holder.append(
    makeToolkitTabs(group, selected, (mode) => selectToolkitMode(group, mode))
  );
}
function nativeTool() {
  if (tool === 'distance') return 'gps';
  if (tool === 'magnetic' && magneticMode === 'ac') return 'magnetic_ac';
  if (tool === 'magnetic' && magneticMode === 'finder')
    return 'magnetic_finder';
  if (tool === 'motion') return 'motion_' + motionMode;
  if (tool === 'environment') return 'environment_' + environmentMode;
  if (tool === 'level') return compareMode ? 'level' : 'level_absolute';
  return tool;
}
let magneticMode = 'field',
  magneticAnchor = null;
let sessionSteps = 0,
  lastStepCounter = null,
  lastStepStamp = null;
let traceTimer = 0,
  tracePausedAt = null,
  tool = null,
  toolActive = false,
  toolToken = 0,
  toolSnapshot = null,
  toolReference = null,
  toolPeaks = {},
  toolCalibration = null,
  toolCalibrationSource = null,
  toolSoundSource = null,
  toolSoundSamples = [],
  toolRotation = 0,
  toolWanted = false,
  toolPermissionPending = false;
const privateTool = (t) =>
  t === 'gps' || t === 'distance' || t === 'sound' || t === 'spectrum';
const hasToolPermission = (t) =>
  privateTool(t)
    ? !!window.PeaNative?.monitorToolAllowed?.(t === 'distance' ? 'gps' : t)
    : t === 'activity'
      ? !!window.PeaNative?.monitorActivityAllowed?.()
      : true;
