'use strict';

const sensorKey = (s) =>
  s.type?.startsWith('android.sensor.')
    ? s.type.slice(15)
    : s.type?.startsWith('mnml.sensor.')
      ? s.type.slice(12)
      : '';
const vectors = new Set([
  'accelerometer',
  'gyroscope',
  'magnetic_field',
  'gravity',
  'linear_acceleration',
  'accelerometer_uncalibrated',
  'gyroscope_uncalibrated',
  'magnetic_field_uncalibrated',
]);
const rotations = new Set([
  'rotation_vector',
  'game_rotation_vector',
  'geomagnetic_rotation_vector',
]);
const shortNames = {
  accelerometer: 'Accelerometer',
  gyroscope: 'Gyroscope',
  magnetic_field: 'Magnetometer',
  gravity: 'Gravity',
  linear_acceleration: 'Linear acceleration',
  light: 'Light',
  pressure: 'Pressure',
  proximity: 'Proximity',
  rotation_vector: 'Rotation',
  game_rotation_vector: 'Game rotation',
  geomagnetic_rotation_vector: 'Geomagnetic rotation',
  step_counter: 'Steps',
  step_detector: 'Step detector',
};
// Classification describes the Android measurement contract, not proof
// of the silicon implementation (drivers may fuse or correct raw inputs).
const derivedSensors = new Set([
  'gravity',
  'linear_acceleration',
  'rotation_vector',
  'game_rotation_vector',
  'geomagnetic_rotation_vector',
  'orientation',
  'heading',
  'device_orientation',
  'pose_6dof',
  'step_counter',
  'step_detector',
  'significant_motion',
  'tilt_detector',
  'motion_detect',
  'stationary_detect',
  'pick_up_gesture',
  'wake_gesture',
  'glance_gesture',
  'wrist_tilt_gesture',
]);
const physicalSensors = new Set([
  'accelerometer',
  'accelerometer_uncalibrated',
  'gyroscope',
  'gyroscope_uncalibrated',
  'magnetic_field',
  'magnetic_field_uncalibrated',
  'light',
  'pressure',
  'proximity',
  'relative_humidity',
  'ambient_temperature',
  'temperature',
  'heart_rate',
  'hinge_angle',
]);
function sensorClass(s) {
  if (s.polled) return 'Polled telemetry';
  if (s.cameraStream) return 'Camera stream';
  if (s.singleMeasurement) return 'Measurement';
  if (s.apiStream) return 'API measurement';
  const key = sensorKey(s);
  if (!key)
    return typeof s.type === 'string' && s.type
      ? 'Vendor-specific'
      : 'Android sensor';
  if (derivedSensors.has(key)) return 'Derived / fused';
  if (physicalSensors.has(key)) return 'Physical measurement';
  return 'Android sensor';
}
function observedSensorRate(s) {
  return !s.polled &&
    !s.snapshotFinished &&
    !s.snapshotWaiting &&
    s.mode === 0 &&
    s.state === 'Reading' &&
    finite(s.ageMs) &&
    s.ageMs >= 0 &&
    s.ageMs <= 1000 &&
    finite(s.observedHz) &&
    s.observedHz > 0
    ? s.observedHz
    : null;
}
function sensorName(s) {
  const label = shortNames[sensorKey(s)] || sensorType(s)?.[0];
  return label ? mText(label) : s.name;
}
function rounded(v, d = 2) {
  return finite(v) ? Number(v.toFixed(d)).toString() : '—';
}
function magnitude(s) {
  return vectors.has(sensorKey(s)) &&
    s.values?.length >= 3 &&
    s.values.slice(0, 3).every(finite)
    ? Math.hypot(...s.values.slice(0, 3))
    : null;
}
function rotationAngles(s) {
  if (
    !rotations.has(sensorKey(s)) ||
    !s.values ||
    s.values.length < 3 ||
    !s.values.slice(0, 3).every(finite)
  )
    return null;
  let [x, y, z, w] = s.values;
  if (s.values.length >= 4 && !finite(w)) return null;
  if (!finite(w)) w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
  const norm = Math.hypot(x, y, z, w);
  if (!norm) return null;
  [x, y, z, w] = [x, y, z, w].map((v) => v / norm);
  const deg = 180 / Math.PI;
  return [
    (Math.atan2(2 * (x * y - z * w), 1 - 2 * (x * x + z * z)) * deg + 360) %
      360,
    Math.asin(Math.max(-1, Math.min(1, -2 * (y * z + x * w)))) * deg,
    Math.atan2(-2 * (x * z - y * w), 1 - 2 * (x * x + y * y)) * deg,
  ];
}
function sensorSummary(s) {
  if (!s.values?.length) return mText(sensorValue(s));
  const key = sensorKey(s),
    sequence = vsyncCounter(s);
  if (sequence !== null) return String(sequence);
  if (vendorScalar(s)) return sensorNumber(s.values[0]);
  if (key === 'fingerprint_readiness')
    return s.values[0] === 1 ? mText('Reader detected') : mText('Unavailable');
  if (key === 'scene_flicker' && s.values[0] === 0)
    return mText('No classified flicker');
  const mag = magnitude(s),
    unit = sensorType(s)?.[1] || '',
    v = s.values[0];
  if (!s.apiStream && (s.mode === 2 || s.mode === 3))
    return mText('Event') + (finite(s.samples) ? ' · ' + s.samples : '');
  if (finite(mag)) return rounded(mag) + ' ' + unit;
  if (key === 'proximity' && finite(v) && finite(s.range))
    return (
      (v === 0
        ? mText('Near') + ' · '
        : v >= s.range
          ? mText('Far') + ' · '
          : '') +
      rounded(v) +
      ' cm'
    );
  const angles = rotationAngles(s);
  if (angles)
    return (
      mText('Tilt') + ' ' + mNumber(rounded(rotationInclination(s), 1)) + '°'
    );
  if (key === 'device_orientation' && Number.isInteger(v) && v >= 0 && v <= 3)
    return ['0°', '90°', '180°', '270°'][v];
  if (!sensorType(s) && s.values.length > 2)
    return s.values.slice(0, 2).map(sensorNumber).join(' · ') + ' · …';
  return s.values.length === 1
    ? sensorNumber(v) + (unit ? ' ' + unit : '')
    : sensorValue(s);
}
function sensorComponents(s) {
  if (s.apiStream)
    return Object.entries(s.fields || {})
      .filter(([, v]) => v !== null && v !== '' && v !== undefined)
      .map(([k, v]) => [
        k,
        typeof v === 'number' ? sensorNumber(v) : String(v),
      ]);
  if (!s.values?.length) return [];
  const sequence = vsyncCounter(s);
  if (sequence !== null)
    return [
      ['Observed sequence bits', String(sequence)],
      ...s.values.map((v, i) => ['Raw slot ' + i, sensorNumber(v)]),
    ];
  const t = sensorType(s),
    labels = t?.[2]?.split(' ') || [],
    unit = t?.[1] || '';
  const rows = s.values.map((v, i) => [
    labels[i] || mText('Value') + ' ' + (i + 1),
    sensorNumber(v) +
      (labels[i] === 'Error' && sensorKey(s) !== 'heading'
        ? ' rad'
        : unit
          ? ' ' + unit
          : ''),
  ]);
  const mag = magnitude(s);
  if (finite(mag)) rows.unshift(['Magnitude', rounded(mag, 3) + ' ' + unit]);
  const angles = rotationAngles(s);
  if (angles)
    rows.unshift(
      ...angles.map((v, i) => [
        ['Azimuth / relative yaw', 'Pitch', 'Roll'][i],
        rounded(v, 1) + '°',
      ])
    );
  return rows;
}
let scopeView = 'vector',
  vectorRange = 0;
let scopeGap = false,
  sensorEnabled = true,
  sensorForeground = true,
  sensorToken = 0,
  sensorActive = false,
  sensorRows = new Map(),
  groupNodes = new Map(),
  selectedSensor = null,
  scopeSamples = [],
  scopeLast = null,
  resumeSensor = null,
  scopeBounds = null,
  scopeReference = null,
  scopeLastReading = null,
  scopeFrozenAt = null,
  resumeScope = null;
function groupNode(group) {
  let g = groupNodes.get(group);
  if (g) return g;
  const details = document.createElement('details'),
    summary = document.createElement('summary'),
    title = document.createElement('span'),
    count = document.createElement('small'),
    list = document.createElement('dl');
  const references = document.createElement('div');
  references.className = 'sensor-reference-list';
  details.className = 'sensor-group';
  details.dataset.family = group;
  details.open = group === 'Inertial';
  title.textContent = mText(group);
  summary.append(title, count);
  details.append(summary, list, references);
  $('sensor-details').append(details);
  g = { details, list, count, references, referenceKey: null };
  groupNodes.set(group, g);
  return g;
}
const sensorIdentity = (s) =>
  JSON.stringify([s.type, s.name, s.vendor, s.wakeUp, s.primary]);
const sensorMetaHelp = {
  'Sensor class': [
    'Classifies the Android measurement type, not the physical chip implementation.',
    'Physical measurement types may still use calibration and filtering. Derived or fused types estimate a quantity using other sensor data.',
    'Vendor-specific types may have undocumented units and components.',
  ],
  'Maximum nominal rate': [
    "Maximum nominal sample rate inferred from the driver's minimum delay.",
    'It describes the capability reported by Android, not the rate currently delivered.',
    'The selected monitoring rate and hardware may limit actual delivery.',
  ],
  'Observed rate': [
    'Observed native sensor events per second, calculated from recent event timestamps.',
    'The graph displays a lower-rate preview; this is not the graph refresh rate.',
    'No rate is estimated for event-driven sensors or when readings are unavailable.',
  ],
  Type: [
    'Android sensor type identifier, which identifies the measurement contract rather than a specific chip.',
    'Distinguishes framework-standard types from manufacturer-specific types.',
    'Vendor identifiers have no standardized numerical interpretation.',
  ],
  Mode: [
    'How Android delivers measurements: continuous, on change, one-shot or special event.',
    'Determines whether a reading should update continuously or only when something changes.',
    'A long gap is normal for an unchanged or event-driven sensor, but may be stale for continuous sensors.',
  ],
  Accuracy: [
    "Android's reported calibration/reliability category. Not every sensor supplies meaningful accuracy flags.",
    'Helps interpret whether calibrated measurements are trustworthy.',
    'High is generally preferable; lower accuracy can be normal during calibration or magnetic interference. It is not a guaranteed numerical error bound.',
  ],
  Range: [
    "Maximum range reported by the sensor driver, expressed in the sensor's measurement units where known.",
    'Indicates the documented measurement limit, not the current reading.',
    'Larger range is not inherently better; readings near a limit may saturate. Vendor formats may not use physical units.',
  ],
  Resolution: [
    "Smallest reported increment in the sensor's measurement units where known.",
    'Describes quantization of reported values.',
    'A smaller increment gives finer nominal resolution, but does not guarantee accuracy.',
  ],
  'Nominal power': [
    "Current consumption declared by Android's sensor metadata, in milliamperes.",
    'Estimates sensor cost when active.',
    'Lower is generally preferable for equivalent measurements. This is not measured total phone current; shared hardware and sampling rates affect actual consumption.',
  ],
  Samples: [
    'Number of sensor callbacks received during this monitoring session.',
    'Distinguishes real incoming measurements or events from repeated display updates.',
    'Continuous sensors normally accumulate samples; event-driven or unchanged sensors may correctly remain at zero or a fixed count.',
  ],
  Magnitude: [
    'Euclidean length of the first three vector components: √(X² + Y² + Z²).',
    'Provides an orientation-independent size of the measured vector.',
    'Interpret against the specific sensor: gravity is near 9.81 m/s² at rest, while angular velocity and linear acceleration are near zero.',
  ],
  'Azimuth / relative yaw': [
    'Horizontal orientation angle derived from the Android rotation quaternion. The reference is magnetic north for magnetic rotation vectors and arbitrary for game rotation.',
    'Summarizes rotation around the vertical reference axis.',
    'Angles wrap at 360°. Game rotation can drift; magnetic references may be affected by nearby metal.',
  ],
  Pitch: [
    "Tilt around the device's X axis in Android's orientation convention, derived from the rotation vector.",
    'Describes forward/backward tilt.',
    'No preferred value; Euler angles become ambiguous near extreme tilt.',
  ],
  Roll: [
    "Tilt around the device's Y axis in Android's orientation convention, derived from the rotation vector.",
    'Describes side-to-side tilt.',
    'No preferred value; Euler angles become ambiguous near extreme tilt.',
  ],
};
const measurementHelpIT = {
  'Sensor class': [
    'Classifica il tipo di misura Android, non l’implementazione del chip.',
    'Le misure fisiche possono includere calibrazione e filtri. I tipi derivati o fusi stimano una grandezza usando altri sensori.',
    'I tipi specifici del produttore possono avere unità e componenti non documentati.',
  ],
  'Maximum nominal rate': [
    'Frequenza nominale massima ricavata dall’intervallo minimo dichiarato dal driver.',
    'Descrive la capacità indicata da Android, non la frequenza effettiva.',
    'La frequenza richiesta e l’hardware possono limitare quella effettiva.',
  ],
  'Observed rate': [
    'Frequenza degli eventi nativi ricavata dai timestamp recenti.',
    'Il grafico mostra un’anteprima a frequenza inferiore; non è la frequenza di aggiornamento del grafico.',
    'Nessuna stima per sensori a evento o quando le letture non sono disponibili.',
  ],
  Type: [
    'Identificatore del tipo di sensore Android; definisce il formato della misura, non un chip specifico.',
    'Distingue i tipi standard da quelli specifici del produttore.',
    "Gli identificatori del produttore non hanno un'interpretazione numerica standard.",
  ],
  Mode: [
    'Modalità di consegna delle misure: continua, su variazione, evento singolo o speciale.',
    'Indica se la lettura si aggiorna continuamente o solo a seguito di cambiamenti.',
    'Un intervallo lungo è normale per sensori su evento o invariati; può indicare dati obsoleti per quelli continui.',
  ],
  Accuracy: [
    'Categoria di affidabilità o calibrazione indicata da Android.',
    "Aiuta a interpretare l'affidabilità delle misure calibrate.",
    'Un valore alto è generalmente preferibile. Una precisione inferiore può dipendere da calibrazione o interferenze; non è un limite numerico garantito.',
  ],
  Range: [
    'Campo massimo dichiarato dal driver, nelle unità note del sensore.',
    'Indica il limite documentato, non la lettura corrente.',
    'Un campo più ampio non è necessariamente migliore; vicino al limite il segnale può saturare.',
  ],
  Resolution: [
    'Minimo incremento dichiarato dal sensore nelle unità note.',
    'Descrive la quantizzazione dei valori.',
    'Un incremento minore dà risoluzione nominale più fine, ma non garantisce precisione.',
  ],
  'Nominal power': [
    'Corrente nominale dichiarata dai metadati Android, in milliampere.',
    'Stima il costo energetico del sensore attivo.',
    'Un consumo minore è in genere preferibile a parità di misura. Non è la corrente totale misurata del telefono.',
  ],
  Samples: [
    'Numero di eventi del sensore ricevuti durante il periodo di raccolta corrente.',
    'Distingue misure ed eventi nuovi dagli aggiornamenti ripetuti.',
    'I sensori continui accumulano normalmente campioni; quelli su evento o invariati possono restare a zero o a un conteggio fisso.',
  ],
  Magnitude: [
    'Lunghezza euclidea delle prime tre componenti: √(X² + Y² + Z²).',
    "Fornisce un modulo indipendente dall'orientamento.",
    'Interpretare secondo il sensore: la gravità è circa 9,81 m/s² a riposo; velocità angolare e accelerazione lineare sono vicine a zero.',
  ],
  'Azimuth / relative yaw': [
    'Angolo orizzontale ricavato dal quaternione Android; riferimento al nord magnetico oppure arbitrario per la rotazione relativa.',
    "Riassume la rotazione attorno all'asse verticale di riferimento.",
    "L'angolo si ripete ogni 360°. La rotazione relativa può derivare; metalli vicini possono alterare il riferimento magnetico.",
  ],
  Pitch: [
    "Inclinazione attorno all'asse X secondo la convenzione Android.",
    "Descrive l'inclinazione avanti e indietro.",
    'Nessun valore preferibile; gli angoli di Eulero diventano ambigui vicino a inclinazioni estreme.',
  ],
  Roll: [
    "Inclinazione attorno all'asse Y secondo la convenzione Android.",
    "Descrive l'inclinazione laterale.",
    'Nessun valore preferibile; gli angoli di Eulero diventano ambigui vicino a inclinazioni estreme.',
  ],
  'Magnetic heading': [
    "Direzione del bordo superiore dello schermo rispetto al nord magnetico, compensata per l'inclinazione.",
    'Usa i sensori Android di rotazione o gravità e campo magnetico.',
    '0–360°. Calibrazione bassa, magneti o acciaio possono alterarla. Con il bordo superiore quasi verticale la direzione è indefinita.',
  ],
  'Field strength': [
    'Modulo del vettore di campo magnetico calibrato in microtesla.',
    'Rileva variazioni del campo magnetico vicino.',
    'Il campo terrestre è spesso circa 25–65 µT. Variazioni ampie possono indicare magneti o materiali ferromagnetici, non un metallo specifico.',
  ],
  'Field change': [
    'Modulo del campo attuale meno il modulo di riferimento.',
    'Evidenzia variazioni da un riferimento locale.',
    'Zero indica modulo invariato, non assenza di metallo. Differenze positive e negative sono significative.',
  ],
  Tilt: [
    'Angolo tra la normale del telefono e la verticale, indipendentemente dalla faccia rivolta in alto.',
    'Misura lo scostamento dal piano orizzontale.',
    '0° è orizzontale; 90° è verticale. Allineamento del sensore e custodia limitano la precisione.',
  ],
  'Pressure altitude': [
    "Quota stimata dalla pressione assumendo l'atmosfera standard al livello del mare.",
    'Fornisce una quota barometrica approssimativa.',
    'Non è una quota rilevata topograficamente; meteo e calibrazione possono spostarla di decine o centinaia di metri.',
  ],
  'Raw elevation change': [
    'Variazione di quota prima della stabilizzazione.',
    'Confronta le variazioni della pressione con la quota visualizzata.',
    'Meteo e correnti d’aria modificano la pressione.',
  ],
  'Stability threshold': [
    'Soglia adattiva del rumore per aggiornare una lettura stabile.',
    'Riduce le piccole oscillazioni finché non viene rilevata una variazione persistente.',
    'Non è una stima della precisione verticale né una garanzia di immobilità.',
  ],
  'Relative altitude': [
    'Variazione di quota ricavata dalla pressione rispetto al riferimento selezionato.',
    'Misura piccoli cambiamenti di quota senza GPS.',
    'Positivo significa più in alto, negativo più in basso. Variazioni di pressione estranee alla quota introducono errori.',
  ],
  'Vertical speed': [
    'Pendenza della quota barometrica nei quattro secondi recenti.',
    'Stima salita o discesa.',
    "Pressione, meteo, correnti d'aria e movimento la influenzano. Serve un numero sufficiente di campioni.",
  ],
  'G-force': [
    "Modulo dell'accelerazione diviso per la gravità standard (9,80665 m/s²). Include la gravità.",
    'Mostra la forza specifica misurata rispetto alla gravità standard.',
    'Circa 1 g a riposo, vicino a 0 in caduta libera; valori maggiori durante il movimento. Non è uno strumento di sicurezza calibrato.',
  ],
  'Linear acceleration': [
    'Modulo del vettore di accelerazione Android senza gravità.',
    "Mostra l'accelerazione dovuta al movimento.",
    'Vicino a zero a riposo. Non integrarlo per ricavare velocità o distanze precise.',
  ],
  'Rotation speed': [
    'Modulo della velocità angolare del giroscopio convertito da rad/s in gradi/s.',
    'Mostra la rapidità di rotazione del dispositivo.',
    "Vicino a zero a riposo. Scostamenti e limiti dipendono dall'hardware.",
  ],
  'RMS level': [
    'Ampiezza digitale efficace del microfono rispetto al fondo scala, in dBFS.',
    "Indica l'intensità relativa del segnale in una breve finestra.",
    '0 dBFS è il fondo scala. Valori inferiori indicano un segnale digitale più debole. Senza calibrazione non è pressione sonora.',
  ],
  'Peak level': [
    'Ampiezza digitale assoluta massima nella finestra di campionamento, in dBFS.',
    'Rileva picchi transitori e saturazione.',
    'Vicino a 0 dBFS può indicare saturazione. Non è una misura di pressione sonora fisica.',
  ],
  'Estimated SPL': [
    "Livello RMS digitale non ponderato più una correzione di riferimento fornita dall'utente.",
    'Stima la pressione sonora in condizioni comparabili di microfono e guadagno.',
    'Precisione non certificata; risposta in frequenza, guadagno e saturazione influiscono. Non usare per decisioni di sicurezza uditiva.',
  ],
  'Horizontal accuracy': [
    'Raggio di incertezza della posizione orizzontale stimato da Android, in metri.',
    'Fornisce contesto per la posizione GPS.',
    'Un valore minore è generalmente preferibile. Non è un limite di errore garantito.',
  ],
  'Vertical accuracy': [
    'Incertezza della quota verticale stimata da Android, in metri.',
    'Fornisce contesto per la quota GNSS.',
    'Un valore minore è generalmente preferibile; la precisione verticale è spesso inferiore a quella orizzontale.',
  ],
  'GPS altitude': [
    "Altezza sopra l'ellissoide WGS84 fornita dal sistema satellitare.",
    'Indica la posizione verticale.',
    "Non necessariamente la quota sul livello del mare. Considerare l'incertezza verticale.",
  ],
  Speed: [
    'Velocità GNSS rispetto al suolo, convertita in km/h.',
    "Mostra la velocità senza integrare il rumore dell'accelerometro.",
    'Nessun valore ideale; a riposo piccole velocità possono dipendere dal rumore di posizione.',
  ],
  Course: [
    'Direzione di movimento GNSS rispetto al nord geografico.',
    'Indica la direzione di spostamento, non quella del telefono.',
    'Significativa durante il movimento; a riposo può essere assente o inaffidabile.',
  ],
  Latitude: [
    'Latitudine angolare della posizione satellitare, in gradi decimali.',
    'Identifica la posizione geografica nord/sud.',
    'Da −90° a +90°; la precisione dipende dalla posizione acquisita.',
  ],
  Longitude: [
    'Longitudine angolare della posizione satellitare, in gradi decimali.',
    'Identifica la posizione geografica est/ovest.',
    'Da −180° a +180°; la precisione dipende dalla posizione acquisita.',
  ],
  Satellites: [
    'Numero di satelliti GNSS visibili ad Android e utilizzati nella soluzione corrente.',
    'Aiuta a interpretare la ricezione satellitare.',
    'Un numero maggiore può aiutare, ma contano anche geometria, qualità del segnale e ostacoli.',
  ],
  'Session steps': [
    'Somma degli aumenti osservati del contapassi durante gli intervalli di misura attivi.',
    "Conta i passi osservati dall'apertura o dall'azzeramento, escludendo le pause.",
    'Non è un totale giornaliero; passi non osservati durante una pausa non vengono ricostruiti.',
  ],
  'Session peak': [
    'Massimo modulo campionato nella sessione corrente.',
    "Riassume il movimento registrato dall'apertura o dall'azzeramento.",
    'Dipende dalla frequenza di campionamento e dal carico; picchi brevi possono sfuggire.',
  ],
  Cadence: [
    'Variazione recente del conteggio dei passi al minuto, stimata su un massimo di dieci secondi.',
    'Mostra il ritmo di camminata o corsa.',
    "Dipende da attività e latenza del contapassi. Non è una valutazione continua dell'andatura.",
  ],
  'Vibration RMS': [
    "Modulo efficace dell'accelerazione senza gravità nel secondo precedente.",
    'Misura il livello complessivo della vibrazione osservata.',
    'Confrontare stessa posizione e banda di frequenza. I sensori del telefono non sono strumenti industriali calibrati.',
  ],
  'Vibration peak': [
    'Massimo modulo di accelerazione senza gravità ricevuto nel secondo precedente.',
    'Mostra picchi transitori della vibrazione.',
    'Eventi brevi tra campioni nativi possono sfuggire.',
  ],
  'Sample rate': [
    "Frequenza effettiva stimata dei campioni nell'ultimo secondo.",
    'Indica la risoluzione temporale della misura.',
    'Frequenze più alte possono risolvere vibrazioni più rapide; filtri e limiti hardware restano rilevanti.',
  ],
  'Spectral peak': [
    'Frequenza della componente più intensa in una breve FFT del microfono con finestra di Hann.',
    'Esplora toni e contenuto in frequenza.',
    'Non necessariamente la fondamentale. Segnale debole, saturazione e risposta del microfono influiscono.',
  ],
  'Peak amplitude': [
    'Ampiezza digitale della componente FFT più intensa rispetto al fondo scala.',
    "Indica l'intensità di una componente spettrale.",
    'Non è pressione sonora; dipende da guadagno e finestratura.',
  ],
};
function inspectorRows(id, items, s) {
  rows(id, items, (div, k, dd) => {
    div.firstElementChild.textContent = mText(k);
    markHelp(
      div,
      'sensor',
      mText(k),
      () => dd.textContent,
      () => {
        const current = sensorRows.get(selectedSensor)?.s || s,
          details = sensorExplanation(current);
        if (sensorMetaHelp[k])
          return {
            body: italianMeasurement()
              ? measurementHelpIT[k] || sensorMetaHelp[k]
              : sensorMetaHelp[k],
          };
        if (['X', 'Y', 'Z'].includes(k) && vectors.has(sensorKey(current)))
          return {
            body: [
              italianMeasurement()
                ? 'Componente ' + k + ' lungo l’asse naturale del telefono.'
                : 'The ' +
                  k +
                  " component along the phone's natural device coordinate axis.",
              details.body[1],
              details.body[2],
            ],
          };
        if (k.startsWith('Bias-'))
          return {
            body: italianMeasurement()
              ? [
                  'Scostamento di calibrazione stimato sull’asse ' +
                    k.slice(5) +
                    '.',
                  'Aiuta a confrontare misure corrette e non corrette.',
                  'Dipende da hardware e ambiente; nessun valore ideale universale per asse.',
                ]
              : [
                  'Estimated calibration bias on the ' +
                    k.slice(5) +
                    ' axis, reported alongside the uncalibrated measurement.',
                  'Helps compare corrected and uncorrected sensor measurements.',
                  'Bias depends on hardware and environment; no universal ideal per-axis value.',
                ],
          };
        return details;
      }
    );
  });
}
const scalarScopeSensors = new Set([
  'light',
  'pressure',
  'temperature',
  'relative_humidity',
  'ambient_temperature',
  'heart_rate',
  'hinge_angle',
]);
function opticalChannels(s) {
  const raw = sensorKey(s) === 'raw_optical_sample',
    f = s.fields || {};
  const entries = Object.entries(f)
    .filter(
      ([a, b]) =>
        finite(b) && (raw ? a.endsWith(' mean (DN)') : a.endsWith(' gain'))
    )
    .slice(0, 4);
  const classify = (name, i) =>
    name.startsWith('Red')
      ? ['R', 'red', 0]
      : name.startsWith('Green')
        ? name.includes('odd') || name.includes('B row')
          ? ['G2', 'green2', 2]
          : ['G1', 'green1', 1]
        : name.startsWith('Blue')
          ? ['B', 'blue', 3]
          : ['P' + (i + 1), 'unknown', i];
  return entries
    .map(([name, value], i) => {
      const [label, color, order] = classify(name, i);
      return { label, color, order, value };
    })
    .sort((a, b) => a.order - b.order);
}
function graphComponents(s) {
  if (
    !sensorType(s) ||
    s.mode > 1 ||
    [
      'step_counter',
      'device_orientation',
      'proximity',
      'low_latency_offbody_detect',
    ].includes(sensorKey(s))
  )
    return [];
  if (['raw_optical_sample', 'camera_white_balance'].includes(sensorKey(s))) {
    const entries = opticalChannels(s),
      known =
        entries.some((e) => e.color !== 'unknown') ||
        sensorKey(s) === 'camera_white_balance';
    const labels = known ? ['R', 'G1', 'G2', 'B'] : ['P1', 'P2', 'P3', 'P4'];
    return labels.map((label) => ({
      label,
      value: entries.find((e) => e.label === label)?.value,
      color: entries.find((e) => e.label === label)?.color || 'unknown',
    }));
  }
  if (rotations.has(sensorKey(s)))
    return [{ label: 'Tilt', value: rotationInclination(s) }];
  const n = vectors.has(sensorKey(s))
    ? 3
    : scalarScopeSensors.has(sensorKey(s)) ||
        s.polled ||
        s.apiStream ||
        vendorScalar(s)
      ? 1
      : 0;
  const labels = sensorType(s)[2].split(' ');
  const components = Array.from({ length: n }, (_, i) => ({
    label: labels[i] || sensorName(s),
    value: s.values?.[i],
  }));
  if (vectors.has(sensorKey(s)))
    components.push({ label: 'Magnitude', value: magnitude(s) });
  return components;
}
// A timestamp identifies an actual Android sensor callback. Sample counts
// are a compatibility fallback for older bridge fixtures, never publish time.
let sampleClockOffset = null,
  scopeChannelSignature = null;
function sampleStamp(s, now = performance.now()) {
  if (
    !s ||
    (s.state && s.state !== 'Reading' && s.state !== 'Fix') ||
    !finite(s.ageMs) ||
    s.ageMs < 0
  )
    return null;
  const native = finite(s.sampleMs) ? s.sampleMs : null;
  if (native === null && !finite(s.samples)) return null;
  const estimated = now - s.ageMs;
  if (native !== null && sampleClockOffset === null)
    sampleClockOffset = estimated - native;
  return {
    key: [s.type || '', s.id ?? '', native ?? 'count:' + s.samples].join(':'),
    t: native === null ? estimated : Math.min(now, native + sampleClockOffset),
    age: s.ageMs,
  };
}
function combinedStamp(sources, now) {
  if (!sources?.length) return null;
  const stamps = sources.map((s) => sampleStamp(s, now));
  if (stamps.some((x) => !x)) return null;
  return {
    key: stamps.map((x) => x.key).join('|'),
    t: Math.max(...stamps.map((x) => x.t)),
    age: Math.max(...stamps.map((x) => x.age)),
  };
}
// Scale starts at a physically meaningful interval and expands only when
// necessary. Never zoom in on small fluctuations as old samples expire.
function stableBounds(previous, base, values) {
  let [lo, hi] = previous || base;
  if (!finite(lo) || !finite(hi) || lo >= hi) {
    lo = 0;
    hi = 1;
  }
  if (values.length) {
    const min = Math.min(...values),
      max = Math.max(...values);
    if (min < lo || max > hi) {
      const span = Math.max(
        hi - lo,
        max - min,
        Math.abs(min - lo),
        Math.abs(max - hi)
      );
      const step = 10 ** Math.floor(Math.log10(Math.max(span / 4, 1e-9)));
      lo = Math.min(lo, Math.floor(min / step) * step);
      hi = Math.max(hi, Math.ceil(max / step) * step);
    }
  }
  return [lo, hi];
}
function rawBounds(s) {
  const key = sensorKey(s);
  if (rotations.has(key)) return [0, 90];
  if (
    [
      'accelerometer',
      'gravity',
      'linear_acceleration',
      'accelerometer_uncalibrated',
    ].includes(key)
  )
    return [-20, 20];
  if (key.startsWith('magnetic_field')) return [-100, 100];
  if (key.startsWith('gyroscope')) return [-10, 10];
  if (key === 'pressure') return [-0.5, 0.5];
  if (vendorScalar(s)) return [0, 80];
  if (key === 'camera_white_balance')
    return [0, Math.max(4, ...opticalChannels(s).map((c) => c.value))];
  if (key === 'raw_optical_sample')
    return [
      0,
      finite(s.fields?.['White level (DN)']) && s.fields['White level (DN)'] > 0
        ? s.fields['White level (DN)']
        : Math.max(255, ...opticalChannels(s).map((c) => c.value)),
    ];

  if (s.apiStream)
    return s.unit === 'dBFS'
      ? [-120, 0]
      : s.unit === 'dB-Hz'
        ? [0, 60]
        : s.unit === 'dBm'
          ? [-140, -20]
          : s.unit === 'ns/s'
            ? [-100, 100]
            : [0, 100];
  if (s.polled)
    return (
      {
        battery_charge_level: [0, 100],
        battery_voltage: [3, 5],
        battery_current: [-1000, 1000],
        battery_average_current: [-1000, 1000],
        battery_charge_counter: [0, 5000],
        battery_energy_counter: [0, 20],
        battery_temperature: [0, 60],
        wifi_rssi: [-110, -20],
        wifi_frequency: [0, 8000],
        wifi_tx_rate: [0, 1000],
        wifi_rx_rate: [0, 1000],
      }[key] || [0, 10]
    );
  if (key === 'ambient_temperature') return [-20, 60];
  if (key === 'relative_humidity') return [0, 100];
  if (key === 'heading' || key === 'orientation') return [-180, 360];
  if (finite(s.range) && s.range > 0)
    return vectors.has(key) ? [-s.range, s.range] : [0, s.range];
  return vectors.has(key) ? [-10, 10] : [0, 10];
}
