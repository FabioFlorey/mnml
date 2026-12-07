'use strict';

const italianMeasurement = () =>
  typeof PeaLanguage !== 'undefined' && PeaLanguage.current() === 'it';
const measurementLabels = {
  Right: 'a destra',
  Left: 'a sinistra',
  'Forward tilt direction': 'in avanti',
  Backward: 'indietro',
  'GNSS sky plot: horizon outside, zenith at centre':
    'Mappa del cielo GNSS: orizzonte esterno, zenit al centro',
  'Relative barometric altitude': 'Quota barometrica relativa',
  'Digital microphone amplitude, dBFS': 'Ampiezza digitale microfono, dBFS',
  'Magnetic field direction relative to phone axes':
    'Direzione del campo magnetico rispetto agli assi del telefono',
  Sensor: 'Sensore',
  'Relative yaw': 'Imbardata relativa',
  Azimuth: 'Azimut',
  Error: 'Errore',
  Yaw: 'Imbardata',
  Light: 'Luce',
  Reading: 'Misurazione',
  'In use': 'In uso',
  'GPS position': 'Posizione GPS',
  'Lateral tilt': 'Inclinazione laterale',
  Microphone: 'Microfono',
  Heading: 'Direzione',
  Magnetic: 'Nord magnetico',
  'Magnetic heading': 'Direzione magnetica',
  'Gravity + magnetometer': 'Gravità + magnetometro',
  now: 'Ora',
  'Low magnetic accuracy': 'Precisione bassa',
  Level: 'Livella',
  Relative: 'Relativo',
  Side: 'Laterale',
  Forward: 'Longitudinale',
  'Face up': 'Schermo in alto',
  'Face down': 'Schermo in basso',
  Type: 'Tipo',
  Mode: 'Modalità',
  Range: 'Campo di misura',
  Resolution: 'Risoluzione',
  'Nominal power': 'Consumo nominale',
  Samples: 'Campioni',
  'No contact': 'Nessun contatto',
  Unreliable: 'Inaffidabile',
  Low: 'Bassa',
  Medium: 'Media',
  High: 'Alta',
  Magnitude: 'Modulo',
  'G-force': 'Forza G',
  'Field axes': 'Assi del campo',
  'Elevation change': 'Variazione di quota',
  'Pressure altitude': 'Quota barometrica',
  'Relative altitude': 'Quota relativa',
  'Raw elevation change': 'Variazione di quota non filtrata',
  'Stability threshold': 'Soglia di stabilità',
  'Establishing altitude reference': 'Impostazione riferimento di quota',
  'Stabilizing barometer': 'Stabilizzazione del barometro',
  Estimate: 'Stima',
  'Azimuth / relative yaw': 'Azimut / imbardata relativa',
  'Azimuth / yaw': 'Azimut / imbardata',
  Pitch: 'Beccheggio',
  Roll: 'Rollio',
  'Angular velocity': 'Velocità angolare',
  Calibrated: 'Calibrata',
  Uncalibrated: 'Non calibrata',
  'Peak G-force': 'Picco forza G',
  'Peak linear acceleration': 'Picco accelerazione lineare',
  'Peak rotation speed': 'Picco velocità di rotazione',
  'Acceleration axes': 'Assi accelerazione',
  'Vibration RMS': 'RMS vibrazione',
  'Vibration peak': 'Picco vibrazione',
  'Sample rate': 'Frequenza di campionamento',
  'Air temperature': 'Temperatura dell’aria',
  Position: 'Posizione',
  'Position uncertainty': 'Incertezza di posizione',
  Horizontal: 'Orizzontale',
  Vertical: 'Verticale',
  'Vertical accuracy': 'Precisione verticale',
  'GPS altitude': 'Quota GPS',
  'Ellipsoid height': 'Altezza ellissoidica',
  Visible: 'Visibili',
  Used: 'Usati',
  'Sound amplitude': 'Ampiezza sonora',
  'Strongest bin': 'Componente più intensa',
  Unprocessed: 'Non elaborato',
  'Waiting for satellite fix': 'In attesa della posizione satellitare',
  'Stale fix': 'Posizione non aggiornata',
  'Enable device location': 'Attiva la posizione del dispositivo',
  'GPS unavailable': 'GPS non disponibile',
  'Microphone unavailable': 'Microfono non disponibile',
  'Microphone interrupted': 'Microfono interrotto',
  'No signal or muted': 'Nessun segnale o microfono silenziato',
  'Waiting for event': 'In attesa di un evento',
  'Android sensor access unavailable':
    'Accesso ai sensori Android non disponibile',
  'Unavailable / waiting': 'Non disponibile / in attesa',
  'Event-driven': 'Su evento',
  No: 'No',
  'recent 20 seconds': 'Ultimi 20 secondi',
  'Resume measurement': 'Riprendi misura',
  'Stopped · resume to measure': 'Fermo · riprendi per misurare',
  'Primary reading': 'Misura principale',
  Details: 'Dettagli',
  'Session steps count observed increases while measuring. Paused intervals are excluded. Android reports a cumulative counter, not a daily total.':
    'Conta gli aumenti osservati durante la misura, escludendo le pause. Android fornisce un contatore cumulativo, non il totale giornaliero.',
  Value: 'Valore',
  Calibration: 'Calibrazione',
  'Input changed; recalibrate': 'Ingresso cambiato; ricalibra',
  'Sound level': 'Livello sonoro',
  'Slope difference': 'Differenza di inclinazione',
  'Reference slope': 'Inclinazione di riferimento',
  'Current slope': 'Inclinazione attuale',
  'Relative level bubble': 'Bolla della livella a confronto',
  Aligned: 'Allineato',
  Higher: 'più alto',
  Lower: 'più basso',
  'Hold steady': 'Tieni fermo',
  'Microphone level': 'Livello del microfono',
  'Pressure change': 'Variazione di pressione',
  'Pressure change since opening': 'Variazione di pressione dal riferimento',
  Reference: 'Riferimento',
  'Field direction · phone axes': 'Direzione del campo · assi del telefono',
  '(est.)': '(stima)',
  Manufacturer: 'Produttore',
  'Max range': 'Campo massimo',
  'Wake-up sensor': 'Sensore di risveglio',
  'Reported accuracy': 'Precisione indicata',
  Unknown: 'Sconosciuto',
  Unavailable: 'Non disponibile',
  'Recent sensor samples': 'Campioni recenti del sensore',
  Steps: 'Passi',
  'Session steps': 'Passi della sessione',
  Total: 'Totale',
  Peak: 'Picco',
  'Calibrate sound level': 'Calibra livello sonoro',
  Acceleration: 'Accelerazione',
  'Rotation rate': 'Velocità di rotazione',
  'Air pressure': 'Pressione atmosferica',
  'Rotation vector': 'Vettore di rotazione',
  'Game rotation vector': 'Vettore di rotazione relativo',
  'Geomagnetic rotation vector': 'Vettore di rotazione geomagnetica',
  'Uncalibrated acceleration': 'Accelerazione non calibrata',
  'Uncalibrated magnetic field': 'Campo magnetico non calibrato',
  'Uncalibrated rotation rate': 'Velocità di rotazione non calibrata',
  'Step counter': 'Contapassi',
  'Step detector': 'Rilevatore di passi',
  Temperature: 'Temperatura',
  Humidity: 'Umidità',
  'Ambient temperature': 'Temperatura ambiente',
  'Device orientation': 'Orientamento dispositivo',
  'Significant motion': 'Movimento significativo',
  'Tilt detector': 'Rilevatore di inclinazione',
  'Wake gesture': 'Gesto di risveglio',
  'Glance gesture': 'Gesto di sguardo',
  'Pick-up gesture': 'Gesto di sollevamento',
  'Wrist tilt': 'Inclinazione del polso',
  'Six-axis pose': 'Posa a sei assi',
  'Stationary detection': 'Rilevamento stazionarietà',
  'Motion detection': 'Rilevamento movimento',
  Heartbeat: 'Battito cardiaco',
  'Off-body detection': 'Rilevamento fuori dal corpo',
  'Hinge angle': 'Angolo cerniera',
  'Head tracker': 'Tracciamento della testa',
  'Limited-axis acceleration': 'Accelerazione ad assi limitati',
  'Limited-axis rotation': 'Rotazione ad assi limitati',
  'Limited-axis raw acceleration': 'Accelerazione grezza ad assi limitati',
  'Limited-axis raw rotation': 'Rotazione grezza ad assi limitati',
  'Dynamic sensor metadata': 'Metadati sensori dinamici',
  'Bias-X': 'Scostamento X',
  'Bias-Y': 'Scostamento Y',
  'Bias-Z': 'Scostamento Z',
  Near: 'Vicino',
  Far: 'Lontano',
  Stale: 'Non aggiornato',
  'Last event': 'Ultimo evento',
  'Last update': 'Ultimo aggiornamento',
  'last sample': 'ultimo campione',
  ago: 'fa',
  steps: 'passi',
  'steps/min': 'passi/min',
  count: 'numero',
  Up: 'Alto',
  Ref: 'Rif.',
};
const mText = (value) =>
  italianMeasurement() && Object.hasOwn(measurementLabels, value)
    ? measurementLabels[value]
    : readingText(value);
const mNumber = (value) =>
  italianMeasurement()
    ? String(value).replace(/(\d)\.(\d)/g, '$1,$2')
    : String(value);
function cardinal(angle, long = false) {
  const i = Math.round(angle / 45) % 8;
  if (italianMeasurement())
    return (
      long
        ? [
            'Nord',
            'Nord-est',
            'Est',
            'Sud-est',
            'Sud',
            'Sud-ovest',
            'Ovest',
            'Nord-ovest',
          ]
        : ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']
    )[i];
  return (
    long
      ? [
          'North',
          'Northeast',
          'East',
          'Southeast',
          'South',
          'Southwest',
          'West',
          'Northwest',
        ]
      : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  )[i];
}
// Inclination is the departure of the display plane from horizontal,
// independent of heading and of whether the phone is face up or down.
function rotationInclination(s) {
  const q = quaternion(s);
  if (!q) return null;
  return (
    (Math.acos(Math.min(1, Math.abs(rotateVector(q, [0, 0, 1])[2]))) * 180) /
    Math.PI
  );
}
function referenceNumber(value) {
  const text = String(value ?? '').trim();
  return /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text)
    ? Number(text.replace(',', '.'))
    : null;
}
const telemetryTypes = {
  battery_charge_level: [
    'Battery Fuel Gauge',
    '%',
    '',
    'Estimated remaining usable battery charge.',
    'Battery state of charge.',
    'Polled API estimate, not independently calibrated.',
  ],
  battery_voltage: [
    'Battery Voltage',
    'V',
    '',
    'Battery terminal voltage.',
    'Electrical potential difference.',
    'Polled battery-controller telemetry.',
  ],
  battery_current: [
    'Battery Current',
    'mA',
    '',
    'Net battery current; positive charging, negative discharging.',
    'Rate of electrical charge transfer.',
    'Polled gauge telemetry, not charger input current.',
  ],
  battery_average_current: [
    'Battery Average Current',
    'mA',
    '',
    'Net current averaged by the gauge.',
    'Mean charge transfer rate.',
    'Averaging interval depends on hardware.',
  ],
  battery_charge_counter: [
    'Battery Charge Counter',
    'mAh',
    '',
    'Estimated remaining electrical charge.',
    'Fuel gauge charge estimate.',
    'Not a direct energy measurement.',
  ],
  battery_energy_counter: [
    'Battery Energy Counter',
    'Wh',
    '',
    'Estimated remaining battery energy.',
    'Fuel gauge energy estimate.',
    'May be unsupported; no derived substitute.',
  ],
  battery_temperature: [
    'Battery Temperature',
    '°C',
    '',
    'Battery-associated temperature.',
    'Local thermal telemetry.',
    'Not ambient temperature.',
  ],
  wifi_rssi: [
    'Wi-Fi RSSI',
    'dBm',
    '',
    'Received signal strength of the connected Wi-Fi link.',
    'Received-power indicator.',
    'Not a calibrated field strength or distance.',
  ],
  wifi_frequency: [
    'Wi-Fi Frequency',
    'MHz',
    '',
    'Reported frequency of the connected link.',
    'Radio channel metadata.',
    'Not a spectrum analyzer.',
  ],
  wifi_tx_rate: [
    'Wi-Fi TX Link Rate',
    'Mbit/s',
    '',
    'Reported transmit PHY link rate.',
    'Negotiated link metadata.',
    'Not measured throughput.',
  ],
  wifi_rx_rate: [
    'Wi-Fi RX Link Rate',
    'Mbit/s',
    '',
    'Reported receive PHY link rate.',
    'Negotiated link metadata.',
    'Not measured throughput.',
  ],
};
const apiStreamDescriptions = {
  fingerprint_acquisition: [
    'Runs a single fingerprint-specific authentication attempt using the public reader interface.',
    'Reports available acquisition feedback, error/result codes and elapsed interaction time.',
    'This is not raw image quality or matching confidence. No fingerprint images or templates are exposed; the attempt stops after one result.',
  ],

  raw_optical_sample: [
    'Reads a central patch of raw camera sensor codes from successive raw frames or one selected sample.',
    'Reports four Bayer parity means or color-channel means when the full pixel-array mapping is established.',
    'Digital numbers are not calibrated radiant power or the dedicated spectral sensor. No frame is retained.',
  ],

  fingerprint_readiness: [
    "Queries the fingerprint reader through Android's public hardware interface.",
    'Reports reader detection and whether enrollment is available.',
    'Raw fingerprint images, minutiae and templates are not exposed.',
  ],
  biometric_check: [
    'Runs a single explicit system-mediated biometric check.',
    'Reports authentication outcome and elapsed interaction time.',
    'The system chooses the available modality. This does not read a fingerprint image or face template; no biometric data is saved.',
  ],
  scene_flicker: [
    'Measures the scene flicker class reported by the camera during a camera stream or single measurement.',
    'Reports 50 Hz, 60 Hz or no classified flicker.',
    'This is a categorical camera estimate, not the internal flicker waveform or a broadband frequency measurement.',
  ],
  ois_displacement: [
    'Measures reported optical stabilization shifts from successive camera capture results or one selected sample.',
    'Shows RMS shift magnitude and the last X/Y shifts in pixels.',
    'These are camera-reported image shifts, not calibrated mechanical lens displacement.',
  ],
  camera_sync_measurement: [
    'Activates the camera and its exposed synchronization events for streaming or single measurement.',
    'Reports frame interval, received V-Sync events and observed timing separation.',
    'A nearest received event does not establish exact frame alignment.',
  ],
  camera_white_balance: [
    'Reads color-correction gains from successive camera capture results or one selected sample.',
    'Reports red, both green and blue gains.',
    'These are processing coefficients, not raw spectral-channel intensities.',
  ],

  usb_host: [
    'Counts currently attached USB host device records.',
    'Shows device class codes.',
    'Does not read peripheral data or identifiers.',
  ],
  usb_accessory: [
    'Counts attached USB accessory records.',
    'Shows available USB accessory interfaces.',
    'Does not open a connection.',
  ],
  charging_state: [
    'Reports the Android charging input and battery status.',
    'Includes battery voltage and net battery current.',
    'Not input power or direct charger-register telemetry.',
  ],
  display_timing: [
    'Measures application display-frame callback intervals.',
    'Reports physical display mode and nominal refresh rate.',
    'Not a direct measurement of optical output.',
  ],
  flashlight: [
    'Reports torch state; optionally observes the rear optical stream.',
    'Test output activates the torch for 800 ms if initially off.',
    'The rear-light scalar is not calibrated emitted flux.',
  ],
  haptic_response: [
    'Measures linear-acceleration RMS in a 500 ms response window.',
    'Test output commands a short 180 ms vibration.',
    'Response includes mechanical coupling and motion; not actuator displacement or driver current.',
  ],

  wifi_scan: [
    'Counts recent Wi-Fi scan result records.',
    'Shows observed channel frequencies and compatible ranging responders.',
    'Scan records can be cached; network identities are not saved.',
  ],
  wifi_rtt: [
    'Measures round-trip radio distance to a compatible responder.',
    'Shows nearest successful measured range and reported uncertainty.',
    'Requires a recent compatible access point. Multipath can bias range.',
  ],
  wifi_aware: [
    'Counts discovery events for the mnml-lab service.',
    'Receives events from a compatible lab peer.',
    'No peer connection, identifiers or message contents retained.',
  ],
  wifi_direct: [
    'Counts discovered Wi-Fi Direct peer records.',
    'Uses the public peer-discovery interface.',
    'No connection or device identities retained.',
  ],
  bluetooth_classic: [
    'Reports RSSI for received Classic discovery events.',
    'Uses discoverable nearby BR/EDR devices.',
    'No pairing or identifiers retained.',
  ],

  gnss_receiver: [
    'Tracks satellites reported by the receiver.',
    'Counts tracked satellites and those used in a fix.',
    'A satellite count is not an accuracy estimate.',
  ],
  gnss_raw: [
    'Reports received signal observables for the current GNSS epoch.',
    'Shows count, carrier frequencies, range rate and valid accumulated delta range.',
    "The first signal's fields are examples from the current epoch, not a complete raw-data export.",
  ],
  gnss_clock: [
    'Reports receiver clock drift and uncertainty.',
    'Characterizes timing quality.',
    'Missing optional clock fields remain unavailable.',
  ],
  gnss_pvt: [
    'Counts signals with optional satellite position, velocity and clock information.',
    'Shows satellite coordinates where reported.',
    'Zero means no PVT in the current epoch, not no satellites.',
  ],
  gnss_navigation: [
    'Counts navigation-message callbacks.',
    'Reports message type, status and byte length.',
    'Payloads are not retained.',
  ],
  camera_exposure: [
    'Reports exposure time from active camera capture results.',
    'Includes ISO and frame duration.',
    'Not calibrated scene illuminance.',
  ],
  camera_focus: [
    'Reports lens focus setting from active camera capture results.',
    'Includes exposure and focus metadata.',
    'Focus distance is not a direct calibrated range.',
  ],
  camera_timestamp: [
    'Reports interval between successive camera sensor timestamps.',
    'Shows exposure and rolling-shutter metadata.',
    'Callback time is distinct from camera sensor time.',
  ],
  camera_ois: [
    'Reports the active optical stabilization mode.',
    'Camera metadata, not measured optical displacement.',
    'No direct lens displacement inferred.',
  ],
  ble: [
    'Reports RSSI of the latest received BLE advertisement.',
    'Includes PHY and advertised TX power when present.',
    'Consecutive events may come from different transmitters; not a distance measurement.',
  ],
  cellular: [
    'Reports serving-cell reference signal received power.',
    'Includes available LTE/NR quality and observation age.',
    'Measurements may be cached; no cell identities retained.',
  ],
  nfc: [
    'Counts detected NFC tag callbacks.',
    'Shows supported tag technologies.',
    'No tag identifiers or payloads are read.',
  ],
  thermal_status: [
    'Reports the system thermal severity category.',
    'Thermal management state.',
    'Not a temperature measurement.',
  ],
  thermal_headroom: [
    'Reports normalized thermal headroom.',
    'System thermal model output.',
    'Not a component temperature.',
  ],
  hardware_keys: [
    'Reports volume-key events delivered to this app.',
    'Key code and repeat count.',
    'Does not monitor other applications or intercept keys.',
  ],
};
function apiStreamType(s) {
  const k = s.type.slice(12),
    description =
      apiStreamDescriptions[k] ||
      (k.startsWith('gnss_constellation_')
        ? [
            "Mean reported C/N₀ for this constellation's current signal observations.",
            'Carrier frequencies and valid ADR counts.',
            'No observation is not a zero signal level.',
          ]
        : k.startsWith('microphone')
          ? [
              'Measures digital RMS level in the selected input route.',
              'Peak level, actual routing and declared channel mapping.',
              'Processed routes are not independent calibrated capsule signals. No audio saved.',
            ]
          : k.startsWith('face_geometry_')
            ? [
                'Displays a temporary grayscale camera image with the native detected face geometry overlaid.',
                'Reports crop, face rectangles, scores and optional eye/mouth coordinates and eye separation in sensor pixels.',
                'No identity or biometric template; preview remains only in memory until the inspector is closed, paused or backgrounded.',
              ]
            : k.startsWith('camera_luma_')
              ? [
                  'Streams a temporary camera image and sampled Y-channel digital codes.',
                  'Reports mean, standard deviation, minimum and maximum from the displayed sample and matched capture metadata.',
                  'Y digital codes are not calibrated luminance. No video or frames are saved.',
                ]
              : k.startsWith('camera_')
                ? apiStreamDescriptions.camera_exposure
                : k.startsWith('touch_')
                  ? [
                      "Reports touch input delivered to this app's window.",
                      'Touch coordinate, contact geometry and relative intensity.',
                      'Pixels and normalized contact intensity are not calibrated distance or force.',
                    ]
                  : [
                      'Reports the selected Android API measurement.',
                      'Inspect the available fields.',
                      'Unavailable fields are not replaced with estimates.',
                    ]);
  return [s.name, s.unit || '', '', ...description];
}
const vendorScalarTypes = {
  'com.google.sensor.gyro_temperature': [
    'IMU temperature',
    '',
    '',
    'Reports the first scalar of the internal inertial temperature event.',
    'Observed values are consistent with degrees Celsius; the precise interface unit contract and absolute calibration are unverified.',
    'Not ambient temperature.',
  ],
  'com.google.sensor.pressure_temp': [
    'Barometer temperature',
    '',
    '',
    'Reports the first scalar of the internal pressure-sensor temperature event.',
    'Observed values are consistent with degrees Celsius; the exact public vendor format is unverified.',
    'Not ambient temperature.',
  ],
  'com.google.sensor.rear_light': [
    'Rear light',
    '',
    '',
    'Reports the observed rear optical scalar.',
    'The output responds to illumination; absolute lux calibration and spectral access are unverified.',
    'Not a six-channel spectrum.',
  ],
};
const vendorScalar = (s) =>
  Object.hasOwn(vendorScalarTypes, s.type) && matchedSensorReference(s)
    ? vendorScalarTypes[s.type]
    : null;
const vsyncCounter = (s) =>
  s.type === 'com.google.sensor.camera_vsync' &&
  s.name === 'Camera V-Sync 2' &&
  matchedSensorReference(s) &&
  Number.isSafeInteger(s.firstFloatBits)
    ? s.firstFloatBits
    : null;
const sensorType = (s) =>
  typeof s.type === 'string'
    ? s.type.startsWith('android.sensor.')
      ? sensorTypes[s.type.slice(15)]
      : s.type.startsWith('mnml.sensor.')
        ? telemetryTypes[s.type.slice(12)] ||
          (s.apiStream ? apiStreamType(s) : null)
        : vendorScalar(s)
    : null;
const sensorNumber = (v) =>
  finite(v) ? Number(v.toPrecision(6)).toString() : '—';
function sensorValue(s) {
  if (!Array.isArray(s.values))
    return s.state === 'Waiting'
      ? s.mode === 2 || s.mode === 3
        ? 'Waiting for event'
        : 'Waiting'
      : s.state || 'Unavailable';
  const type = sensorType(s),
    unit = type?.[1] || '',
    labels = type?.[2]?.split(' ') || [];
  return (
    s.values
      .map((v, i) => {
        let u = unit;
        if (labels[i] === 'Error' && s.type !== 'android.sensor.heading')
          u = 'rad';
        return (
          (labels[i] ? mText(labels[i]) + ' ' : '') +
          mNumber(sensorNumber(v)) +
          (u ? ' ' + u : '')
        );
      })
      .join(' · ') || 'Event'
  );
}
function sensorAge(s) {
  if (!Array.isArray(s.values) || !finite(s.ageMs)) return '';
  if (s.snapshotFinished || s.cameraComplete)
    return mText('Measurement complete');
  if (s.mode === 0 && s.ageMs > 5000)
    return mText('Stale') + ' · ' + Math.floor(s.ageMs / 1000) + ' s';
  if (s.state !== 'Reading')
    return (
      mText(s.state) +
      ' · ' +
      mText('last sample') +
      ' ' +
      Math.floor(s.ageMs / 1000) +
      ' s ' +
      mText('ago')
    );
  if (s.mode === 2 || s.mode === 3)
    return (
      mText('Last event') +
      ' · ' +
      Math.floor(s.ageMs / 1000) +
      ' s ' +
      mText('ago')
    );
  if (s.mode === 1 && s.ageMs >= 1000)
    return (
      mText('Last update') +
      ' · ' +
      Math.floor(s.ageMs / 1000) +
      ' s ' +
      mText('ago')
    );
  return '';
}
const accuracyNames = {
  [-1]: 'No contact',
  0: 'Unreliable',
  1: 'Low',
  2: 'Medium',
  3: 'High',
};
function sensorExplanation(s) {
  const t = sensorType(s),
    mode =
      ['Continuous', 'On change', 'One-shot', 'Event-driven'][s.mode] ||
      'Unknown';
  const body =
    s.apiStream || s.polled
      ? t.slice(3)
      : italianMeasurement()
        ? sensorDescriptionsIT[sensorKey(s)] || [
            'Android espone i valori del sensore, ma il formato specifico del produttore non è documentato qui.',
            'I valori grezzi permettono di verificare la ricezione di dati; unità e componenti possono dipendere dal produttore.',
            'Non esiste un intervallo generale affidabile. Consultare la documentazione del produttore prima di interpretare i valori come unità fisiche.',
          ]
        : t
          ? t.slice(3)
          : [
              "Android exposes this sensor's values but its manufacturer-specific format is not documented here.",
              'Raw values help inspect whether the sensor reports data. Units and component meanings may be vendor-specific.',
              "No reliable general good/bad range is available. Compare against the manufacturer's documentation rather than interpreting raw values as physical units.",
            ];
  const meta = [
    s.vendor,
    s.type,
    mText(mode),
    finite(s.range)
      ? mText('Max range') +
        ': ' +
        mNumber(sensorNumber(s.range)) +
        (t?.[1] ? ' ' + t[1] : '')
      : '',
    finite(s.resolution)
      ? mText('Resolution') + ': ' + mNumber(sensorNumber(s.resolution))
      : '',
    finite(s.power)
      ? mText('Nominal power') + ': ' + mNumber(sensorNumber(s.power)) + ' mA'
      : '',
    s.wakeUp ? mText('Wake-up sensor') : '',
    accuracyNames[s.accuracy]
      ? mText('Reported accuracy') + ': ' + mText(accuracyNames[s.accuracy])
      : '',
    sensorAge(s),
  ]
    .filter(Boolean)
    .join(' · ');
  return { body, meta };
}
