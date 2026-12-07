'use strict';

const instrumentHelp = {
  'Magnetic heading': [
    'Tilt-compensated heading of the top of the display relative to magnetic north.',
    "Compass direction from Android's rotation or gravity/magnetic sensors.",
    '0–360°. Low calibration or nearby magnets/steel may distort heading. A nearly vertical display-top direction is undefined.',
  ],
  'Field strength': [
    'Magnitude of the calibrated magnetic field vector in microteslas.',
    'Detects nearby magnetic-field changes.',
    "Earth's field is often about 25–65 µT. Local fields vary; large changes may indicate magnets or ferromagnetic objects, not a particular metal.",
  ],
  'Field change': [
    'Current magnetic field magnitude minus the captured reference magnitude.',
    'Highlights field changes from a local baseline.',
    'Zero means unchanged magnitude, not absence of metal. Positive and negative differences are both meaningful.',
  ],
  Tilt: [
    "Angle between the phone's normal axis and vertical, ignoring which face is up.",
    'Measures departure from a horizontal surface.',
    '0° is horizontal; 90° is vertical. Sensor and case alignment limit accuracy.',
  ],
  'Pressure altitude': [
    'Estimated height from pressure assuming a standard atmosphere at sea level.',
    'Provides an approximate barometric elevation.',
    'Not a surveyed height; weather and pressure calibration can shift it by tens or hundreds of metres.',
  ],
  'Raw elevation change': [
    'Pressure-derived change before stabilization.',
    'Compare raw pressure changes with the displayed elevation.',
    'Weather and air currents also change pressure.',
  ],
  'Stability threshold': [
    'Adaptive noise-control threshold for releasing a stable reading.',
    'Suppresses small pressure fluctuations until a sustained change is observed.',
    'Not a vertical accuracy estimate or a guarantee of stationary position.',
  ],
  'Relative altitude': [
    'Pressure-derived change in elevation from the selected reference pressure.',
    'Measures small elevation changes without GPS.',
    'Positive means higher, negative means lower. Pressure changes unrelated to altitude introduce error.',
  ],
  'G-force': [
    'Accelerometer vector magnitude divided by standard gravity (9.80665 m/s²). Includes gravity.',
    'Shows total measured specific force relative to standard gravity.',
    'About 1 g when still, near 0 in free fall; larger values during movement. This is not a calibrated safety instrument.',
  ],
  'Linear acceleration': [
    "Magnitude of Android's gravity-removed acceleration vector.",
    'Shows movement-related acceleration.',
    'Near zero at rest; values vary with motion. Do not integrate it to claim accurate speed or distance.',
  ],
  'Rotation speed': [
    'Magnitude of gyroscope angular velocity converted from rad/s to degrees per second.',
    'Shows how quickly the device rotates.',
    'Near zero when still; positive magnitude during rotation. Bias and limits depend on hardware.',
  ],
  'RMS level': [
    'Root-mean-square digital microphone amplitude, expressed relative to full scale (dBFS).',
    'Indicates relative sound signal strength over a short sampling window.',
    '0 dBFS is full scale; lower values are quieter digitally. Without calibration this is not sound pressure level.',
  ],
  'Peak level': [
    'Highest absolute digital amplitude in the microphone sample window, in dBFS.',
    'Detects transient peaks and clipping.',
    'Approaching 0 dBFS can indicate saturation. It is not a physical sound-pressure measurement.',
  ],
  'Estimated SPL': [
    'Unweighted digital RMS level plus a user-supplied reference calibration offset.',
    'Estimates acoustic sound pressure level under comparable microphone and gain conditions.',
    'Accuracy is not certified; frequency response, gain and clipping affect results. Do not use for hearing-safety decisions.',
  ],
  'Horizontal accuracy': [
    "Android's estimated horizontal position uncertainty radius in metres.",
    'Provides context for the GPS fix.',
    'Smaller is generally better; obstructions and signal conditions affect accuracy. Not a guaranteed error bound.',
  ],
  'Vertical accuracy': [
    "Android's estimated vertical altitude uncertainty in metres.",
    'Provides context for GNSS altitude.',
    'Smaller is generally better; vertical positioning is often less accurate than horizontal.',
  ],
  'GPS altitude': [
    'Height above the WGS84 reference ellipsoid from the satellite location provider.',
    'Reports vertical position.',
    'Not necessarily elevation above mean sea level. Interpret with vertical uncertainty.',
  ],
  Speed: [
    'GNSS-reported speed over ground, converted to km/h.',
    'Shows movement speed without integrating accelerometer noise.',
    'No universal good/bad value. At rest small reported speeds may be positioning noise.',
  ],
  Course: [
    'GNSS-reported direction of movement relative to true north.',
    "Describes movement direction, not the phone's facing direction.",
    'Meaningful while moving; at rest it may be absent or unreliable.',
  ],
  Latitude: [
    'Angular latitude of the satellite position, in decimal degrees.',
    'Identifies north/south geographic position.',
    '−90° to +90°; accuracy depends on the fix.',
  ],
  Longitude: [
    'Angular longitude of the satellite position, in decimal degrees.',
    'Identifies east/west geographic position.',
    '−180° to +180°; accuracy depends on the fix.',
  ],
  Satellites: [
    'Number of GNSS satellites visible to Android and used in the current solution.',
    'Helps interpret satellite reception.',
    'More used satellites can help, but geometry, signal quality and obstruction also matter.',
  ],
  'Session steps': [
    'Sum of observed step-counter increases within active measurement intervals.',
    'Counts observed steps since opening or zeroing the instrument, excluding paused intervals.',
    'Not a daily total. A missing baseline or reset is not evidence of zero activity.',
  ],
  'Session peak': [
    'Largest sampled magnitude seen in the current instrument session.',
    'Summarizes recorded motion since opening/reset.',
    'Depends on sampling rate and workload; brief peaks may be missed.',
  ],
};
Object.assign(instrumentHelp, {
  'Vertical speed': [
    'Slope of the pressure-derived altitude over the last four seconds.',
    'Estimates ascent or descent.',
    'Pressure changes, weather, drafts and motion affect it. No reading until enough samples exist.',
  ],
  Cadence: [
    'Recent step count change per minute, estimated over up to ten seconds.',
    'Shows walking or running rhythm.',
    'Depends on activity and hardware step-counter update latency. It is not a continuous gait assessment.',
  ],
  'Vibration RMS': [
    'Root-mean-square magnitude of gravity-removed acceleration over the preceding second.',
    'Measures the overall level of measured vibration.',
    'Compare the same placement and frequency range. Phone sensors are not calibrated industrial vibration instruments.',
  ],
  'Vibration peak': [
    'Largest gravity-removed acceleration magnitude received during the preceding second.',
    'Shows transient vibration peaks.',
    'Brief events between native samples may be missed.',
  ],
  'Sample rate': [
    'Estimated actual sensor callback rate over the last second.',
    'Shows the measurement time resolution.',
    'Higher rates can resolve faster vibration; phone filtering and hardware limits still apply.',
  ],
  'Spectral peak': [
    'Frequency of the strongest component in a short Hann-windowed microphone FFT.',
    'Explores audible tones and sound frequency content.',
    'Not necessarily the fundamental pitch; low signal, clipping and microphone response affect results.',
  ],
  'Peak amplitude': [
    'Digital amplitude of the strongest FFT bin relative to full scale.',
    'Describes strength of a spectral component.',
    'Not sound pressure level; depends on input gain and windowing.',
  ],
});
function toolRows(items, secondary = false) {
  rows(
    secondary ? 'instrument-secondary' : 'instrument-readings',
    items,
    (div, k, dd) => {
      const aliases = {
        'Side tilt': 'Tilt',
        'Forward tilt': 'Tilt',
        'Uncalibrated rotation': 'Rotation speed',
        Reference: 'Field change',
        'Since reboot': 'Session steps',
        'Detected steps': 'Session steps',
        'Speed accuracy': 'Horizontal accuracy',
        'Course accuracy': 'Course',
        'Fix age': 'Live status',
        'Heading uncertainty': 'Magnetic heading',
      };
      const types = {
        Pressure: 'pressure',
        'Ambient light': 'light',
        Proximity: 'proximity',
        'Ambient temperature': 'ambient_temperature',
        Humidity: 'relative_humidity',
        'Significant motion': 'significant_motion',
      };
      const helpKey =
        instrumentHelp[k] || sensorMetaHelp[k]
          ? k
          : aliases[k] || (k.startsWith('Peak ') ? 'Session peak' : null);
      const localized = italianMeasurement()
        ? measurementHelpIT[helpKey] || sensorDescriptionsIT[types[k]]
        : null;
      const base =
        localized ||
        instrumentHelp[k] ||
        instrumentHelp[aliases[k]] ||
        (k.startsWith('Peak ') ? instrumentHelp['Session peak'] : null) ||
        sensorMetaHelp[k] ||
        helpText[aliases[k]] ||
        sensorTypes[types[k]]?.slice(3);
      div.firstElementChild.textContent = mText(k);
      if (base)
        markHelp(
          div,
          'tool',
          mText(k),
          () => dd.textContent,
          () => ({ body: base })
        );
    }
  );
}
function toolMessage(message) {
  const status = $('instrument-status'),
    label = ['Live', 'Reading', 'Fix'].includes(message) ? '' : mText(message);
  if (status.textContent !== label) status.textContent = label;
  $('instrument-view').dataset.readingState =
    message.startsWith('Paused') || message.startsWith('Stopped')
      ? 'paused'
      : ['Live', 'Reading', 'Fix', 'Low magnetic accuracy'].includes(message)
        ? 'live'
        : 'waiting';
}
function toolDisplay(head, items = [], secondary = []) {
  const text = mNumber(mText(head)),
    headline = $('instrument-headline');
  if (headline.textContent !== text) headline.textContent = text;
  if (tool === 'level')
    headline.setAttribute(
      'aria-label',
      mText(compareMode ? 'Slope difference' : 'Tilt') +
        (text ? ': ' + text : '')
    );
  else headline.removeAttribute('aria-label');
  const primary = {
    compass: 'Magnetic heading',
    level: '',
    orientation: 'Tilt',
    magnetic:
      magneticMode === 'ac'
        ? 'AC field RMS'
        : magneticMode === 'finder'
          ? 'Field change'
          : 'Field strength',
    altitude: 'Relative altitude',
    motion: motionMode === 'rotation' ? 'Rotation speed' : 'G-force',
    vibration: 'Vibration RMS',
    spectrum: 'Spectral peak',
    gps: head.includes('km/h') ? 'Speed' : 'GPS position',
    distance: 'Straight-line distance',
    sound: head.includes('dB SPL') ? 'Estimated SPL' : 'Microphone level',
    activity: 'Session steps',
    environment: items.find(([, v]) => v !== 'Unavailable / waiting')?.[0],
  }[tool];
  $('instrument-primary-label').textContent = head ? mText(primary || '') : '';
  toolRows(
    items.map(([k, v]) => [
      k,
      typeof v === 'string'
        ? /^[-+]?\d/.test(v) && k !== 'Source' && k !== 'Input'
          ? mNumber(v)
          : mText(v)
        : v,
    ])
  );
  toolRows(
    secondary.map(([k, v]) => [
      k,
      typeof v === 'string'
        ? /^[-+]?\d/.test(v) && k !== 'Source' && k !== 'Input'
          ? mNumber(v)
          : mText(v)
        : v,
    ]),
    true
  );
}
