'use strict';

function updateToolSensors(list, rotation = 0) {
  toolSnapshot = list;
  toolRotation = rotation;
  stageCamera = InstrumentGeometry.camera(
    InstrumentGeometry.gravity(list, rotation)
  );
  const get = (k) => toolSensor(list, k),
    scalar = (k) => {
      const s = get(k);
      return finite(s?.values?.[0]) ? s.values[0] : null;
    },
    mag = (k) => magnitude(get(k) || {});
  const field = get('magnetic_field'),
    v = vector(field),
    gravity = vector(get('gravity') || get('accelerometer')),
    pressure = scalar('pressure');
  let items = [],
    secondary = [],
    head = '';
  $('instrument-zero').hidden = true;
  toolMessage(list.length ? 'Live' : 'Sensor unavailable');
  if (tool === 'compass') {
    const c = compassMeasurement(list, rotation);
    if (c) {
      head = (Math.round(c.heading) % 360) + '° ' + cardinal(c.heading, true);
      items = [
        ['Magnetic heading', rounded(c.heading, 1) + '°'],
        ['Source', mText(c.source)],
        ['Accuracy', mText(accuracyNames[c.accuracy])],
        [
          'Heading uncertainty',
          finite(c.error) ? rounded(c.error, 1) + '°' : null,
        ],
      ];
      compassGraphic(c.heading);
      if (c.accuracy === 0 || c.accuracy === 1)
        toolMessage('Low magnetic accuracy');
    } else {
      toolMessage(
        list.length
          ? 'Waiting for heading · hold top edge away from vertical'
          : 'Compass sensors unavailable'
      );
      compassGraphic();
    }
  } else if (tool === 'magnetic') {
    if (magneticMode === 'ac') {
      const available = [field?.ac50, field?.ac60].filter(
        (v) => finite(v) && v >= 0
      );
      if (field && field.ageMs <= 500 && available.length) {
        const freq =
          finite(field.ac50) &&
          (!finite(field.ac60) || field.ac50 >= field.ac60)
            ? 50
            : 60;
        head =
          rounded(freq === 50 ? field.ac50 : field.ac60, 2) +
          ' µT · ' +
          freq +
          ' Hz';
        items = [
          [
            '50 Hz',
            finite(field.ac50)
              ? rounded(field.ac50, 3) + ' µT RMS'
              : 'Unavailable',
          ],
          [
            '60 Hz',
            finite(field.ac60)
              ? rounded(field.ac60, 3) + ' µT RMS'
              : 'Unavailable',
          ],
          [
            'Sample rate',
            finite(field.sampleHz) ? rounded(field.sampleHz, 1) + ' Hz' : null,
          ],
        ];
        magneticACGraphic(field);
        if (field.accuracy === 0 || field.accuracy === 1)
          toolMessage('Low magnetic accuracy');
      } else {
        toolMessage(
          field?.acState ||
            list[0]?.acState ||
            (list.length
              ? 'Collecting magnetic samples'
              : 'Magnetometer unavailable')
        );
        magneticACGraphic(null);
        if (finite(field?.sampleHz))
          items = [['Sample rate', rounded(field.sampleHz, 1) + ' Hz']];
      }
      $('magnetic-hint').textContent = mText(
        'Hold still near the area to scan.'
      );
    } else if (v) {
      const strength = Math.hypot(...v),
        delta = magneticDifference(v, toolReference);
      head =
        magneticMode === 'finder'
          ? finite(delta)
            ? (delta > 0 ? '+' : '') + rounded(delta, 1) + ' µT'
            : ''
          : rounded(strength, 1) + ' µT';
      items = [['Field strength', rounded(strength, 1) + ' µT']];
      if (magneticMode === 'finder')
        items.push(
          [
            'Field change',
            finite(delta)
              ? (delta > 0 ? '+' : '') + rounded(delta, 1) + ' µT'
              : 'Set reference',
          ],
          [
            'Reference',
            finite(toolReference) ? rounded(toolReference, 1) + ' µT' : null,
          ]
        );
      if (field.accuracy === 0 || field.accuracy === 1)
        toolMessage('Low magnetic accuracy');
      secondary = v.map((x, i) => [['X', 'Y', 'Z'][i], rounded(x, 2) + ' µT']);
      $('instrument-zero').hidden = magneticMode !== 'finder';
      if (magneticMode === 'field') {
        const pose = fieldPose(list, field),
          world = pose.q ? InstrumentGeometry.rotate(pose.q, v) : v;
        secondary = world.map((x, i) => [
          (pose.frame === 'world'
            ? ['East', 'Magnetic north', 'Up']
            : pose.frame === 'local'
              ? ['X', 'Y', 'Up']
              : ['X', 'Y', 'Z'])[i],
          rounded(x, 2) + ' µT',
        ]);
        if (strength > 1e-8)
          items.push([
            'Screen inclination',
            rounded(
              (Math.atan2(v[2], Math.hypot(v[0], v[1])) * 180) / Math.PI,
              1
            ) + '°',
          ]);
        fieldGraphic(v, pose);
        $('magnetic-hint').textContent = '';
      } else {
        finderGraphic(delta);
        if (!finite(delta)) toolMessage('Set reference');
      }
    } else {
      toolMessage(
        list.length ? 'Waiting for magnetic field' : 'Magnetometer unavailable'
      );
      if (magneticMode === 'finder') finderGraphic(null);
      else fieldGraphic(null);
    }
  } else if (tool === 'level') {
    if (compareMode) {
      compareSample(list, rotation);
      const slope = signedSlope(gravity, compareAxis || screenTop(rotation)),
        delta =
          finite(slope) && finite(compareReference)
            ? slope - compareReference
            : null;
      if (comparePending) toolMessage('Hold steady');
      else if (!finite(compareReference)) toolMessage('Set reference');
      else if (!finite(delta)) toolMessage('Waiting for gravity');
      if (finite(delta) && !comparePending) {
        head = levelAngleText(delta, true);
        items = [
          ['Reference slope', rounded(compareReference, 2) + '°'],
          ['Current slope', rounded(slope, 2) + '°'],
          [
            'Slope difference',
            (delta > 0 ? '+' : '') + rounded(delta, 2) + '°',
          ],
        ];
      }
      compareGraphic(comparePending ? null : delta);
      syncCompare();
    } else {
      const l = levelMeasurement(gravity, rotation);
      if (l) {
        head = levelAngleText(l.tilt);
        items = [
          ['Tilt', rounded(l.tilt, 1) + '°'],
          ['Side tilt', rounded(l.side, 1) + '°'],
          ['Forward tilt', rounded(l.forward, 1) + '°'],
          ['Position', mText(l.face)],
        ];
        levelGraphic(l);
      } else {
        toolMessage('Waiting for gravity');
        levelGraphic();
      }
    }
  } else if (tool === 'orientation') {
    const s =
        get('rotation_vector') ||
        get('game_rotation_vector') ||
        get('geomagnetic_rotation_vector'),
      q = quaternion(s);
    if (q) {
      const a = rotationAngles(s);
      head = rounded(rotationInclination(s), 1) + '°';
      items = [
        ['Azimuth / relative yaw', rounded(a?.[0], 1) + '°'],
        ['Pitch', rounded(a?.[1], 1) + '°'],
        ['Roll', rounded(a?.[2], 1) + '°'],
      ];
      secondary = q.map((v, i) => [['X', 'Y', 'Z', 'W'][i], rounded(v, 4)]);
      orientationGraphic(q, sensorKey(s) === 'game_rotation_vector');
    } else {
      toolMessage('Waiting for rotation');
      orientationGraphic();
    }
  } else if (tool === 'altitude') {
    const source = get('pressure'),
      stamp = sampleStamp(source),
      alt = pressureAltitude(pressure);
    if (finite(alt) && stamp && stamp.age <= 2000) {
      const t = finite(source.sampleMs) ? source.sampleMs : stamp.t;
      if (
        !altimeter.last ||
        (altimeter.last.key !== stamp.key && t > altimeter.last.t)
      )
        altimeterFreshAt = performance.now() - stamp.age;
      altimeterReading = altimeter.read(alt, t, stamp.key);
      if (altimeterReading) {
        const r = altimeterReading,
          change = r.change;
        toolReference = altimeter.reference;
        head = (change > 0 ? '+' : '') + rounded(change, 1) + ' m';
        items = [
          ['Relative altitude', head],
          ['Pressure altitude', rounded(alt, 1) + ' m'],
          ['Pressure', rounded(pressure, 2) + ' hPa'],
          ['Vertical speed', fmt(r.speed, 2, ' m/s')],
          ['Raw elevation change', fmt(r.rawChange, 2, ' m')],
          ['Stability threshold', fmt(r.threshold, 2, ' m')],
        ];
        toolPeaks.vertical = r.speed;
        $('instrument-zero').hidden = false;
        elevationGraphic(change);
      } else {
        toolMessage(
          altimeter.reference === null
            ? 'Establishing altitude reference'
            : 'Stabilizing barometer'
        );
        elevationGraphic(null);
      }
    } else {
      altimeter.interrupt();
      altimeterReading = null;
      altimeterFreshAt = -Infinity;
      toolPeaks.vertical = null;
      toolMessage('Barometer unavailable or waiting');
      elevationGraphic(null);
    }
  } else if (tool === 'motion') {
    if (motionMode === 'rotation') {
      const gyro = mag('gyroscope'),
        raw = mag('gyroscope_uncalibrated'),
        r = finite(gyro) ? (gyro * 180) / Math.PI : null;
      if (finite(r)) toolPeaks.rotation = Math.max(toolPeaks.rotation ?? 0, r);
      head = fmt(r, 2, ' °/s') || '';
      items = [
        ['Rotation speed', head],
        [
          'Uncalibrated rotation',
          finite(raw) ? fmt((raw * 180) / Math.PI, 2, ' °/s') : null,
        ],
        ['Peak rotation speed', fmt(toolPeaks.rotation, 2, ' °/s')],
      ];
      const axes = vector(get('gyroscope'));
      if (axes)
        secondary = axes.map((v, i) => [
          ['X', 'Y', 'Z'][i],
          fmt((v * 180) / Math.PI, 2, ' °/s'),
        ]);
      if (finite(r)) motionGraphic(axes, r, 'Rotation speed');
    } else {
      const a = mag('accelerometer'),
        linear = mag('linear_acceleration'),
        g = finite(a) ? a / 9.80665 : null;
      for (const [k, val] of [
        ['g', g],
        ['linear', linear],
      ])
        if (finite(val)) toolPeaks[k] = Math.max(toolPeaks[k] ?? 0, val);
      head = finite(g) ? rounded(g, 2) + ' g' : '';
      items = [
        ['G-force', fmt(g, 3, ' g')],
        ['Linear acceleration', fmt(linear, 3, ' m/s²')],
      ];
      secondary = [
        ['Peak G-force', fmt(toolPeaks.g, 3, ' g')],
        ['Peak linear acceleration', fmt(toolPeaks.linear, 3, ' m/s²')],
      ];
      if (finite(g)) motionGraphic(vector(get('accelerometer')), g, 'G-force');
    }
    $('instrument-zero').hidden = !items.some((x) => present(x[1]));
  } else if (tool === 'vibration') {
    const s = get('linear_acceleration');
    if (s && finite(s.rms)) {
      head = fmt(s.rms, 3, ' m/s²');
      items = [
        ['Vibration RMS', head],
        ['Vibration peak', fmt(s.peak, 3, ' m/s²')],
        ['Sample rate', fmt(s.sampleHz, 1, ' Hz')],
      ];
    } else toolMessage('Waiting for linear acceleration');
    vibrationGraphic(s && finite(s.rms) ? s : null);
  } else if (tool === 'environment') {
    const k = environmentKeys[environmentMode],
      sensor = get(k),
      label = sensorType({ type: 'android.sensor.' + k })[0];
    if (sensor && finite(sensor.values[0])) {
      head = sensorSummary(sensor);
      items = [[label, head]];
      const v = sensor.values[0],
        ranges = {
          light: [0, Math.max(1000, Math.ceil(v / 1000) * 1000)],
          proximity: [
            0,
            Math.max(
              5,
              finite(sensor.maximumRange) ? sensor.maximumRange : 5,
              v
            ),
          ],
          temperature: [-20, 60],
          humidity: [0, 100],
        };
      const [lo, hi] = ranges[environmentMode];
      meterGraphic(v, Math.min(lo, v), Math.max(hi, v), null, label);
    } else {
      items = [[label, 'Unavailable / waiting']];
      graphic([], label);
      toolMessage(list.length ? 'Waiting for readings' : 'Sensor unavailable');
    }
  } else if (tool === 'activity') {
    const counter = scalar('step_counter'),
      detector = get('step_detector'),
      event = get('significant_motion');
    if (finite(counter)) {
      // First observation after Resume is the new active-interval baseline.
      // Counts acquired while we were not listening are not assigned to the session.
      const stamp = sampleStamp(get('step_counter'));
      if (stamp && stamp.key !== lastStepStamp) {
        if (lastStepCounter !== null && counter >= lastStepCounter)
          sessionSteps += counter - lastStepCounter;
        lastStepCounter = counter;
        lastStepStamp = stamp.key;
      }
      head = rounded(sessionSteps, 0) + ' ' + mText('steps');
      items.push(
        ['Session steps', head],
        ['Since reboot', rounded(counter, 0)]
      );
      const rate = slope(
        stepPoints,
        5000,
        10000,
        performance.now(),
        sampleStamp(get('step_counter')) ? counter : null,
        sampleStamp(get('step_counter'))
      );
      toolPeaks.cadence = finite(rate) ? Math.max(0, rate * 60) : null;
      items.push([
        'Cadence',
        fmt(toolPeaks.cadence, 0, ' ' + mText('steps/min')),
      ]);
    }
    items.push(
      [
        'Detected steps',
        detector ? String(detector.samples ?? '—') : 'Waiting',
      ],
      ['Significant motion', event ? sensorAge(event) || 'Event' : 'Waiting']
    );
    $('instrument-zero').hidden = !finite(counter);
    activityGraphic(finite(counter) ? sessionSteps : null);
  }
  if (!head && tool === 'motion')
    motionGraphic(
      null,
      null,
      motionMode === 'rotation' ? 'Rotation speed' : 'G-force'
    );
  if (!head && items.every((x) => !present(x[1])) && tool === 'motion')
    toolMessage(list.length ? 'Waiting for readings' : 'Sensor unavailable');
  toolDisplay(head, items, secondary);
  sensorInstrumentTraces(list, rotation);
}
function updatePrivateTool(data) {
  if (tool === 'gps' || tool === 'distance')
    positionReceivedAt = performance.now();
  toolSnapshot = data;
  toolMessage(data.state || 'Waiting');
  if (tool === 'distance') {
    if (distanceMode === 'path') {
      const fix = distanceSession.start;
      distanceSession.start = null;
      const ok = acceptDistanceFix(distanceSession, data, performance.now());
      distanceSession.start = fix;
      distanceSession.anchor = null;
      if (ok) toolMessage(distancePath.length ? 'Fix' : 'Add point');
      else if (data.state === 'Fix') toolMessage('Waiting for accurate fix');
      syncDistanceControls(); // do not rebuild the static path every GPS tick
    } else {
      const ok = acceptDistanceFix(distanceSession, data, performance.now());
      if (ok) toolMessage(distanceSession.start ? 'Fix' : 'Set start');
      else if (data.state === 'Fix') toolMessage('Waiting for accurate fix');
      displayDistance();
    }
  } else if (tool === 'gps') {
    const valid =
        data.state === 'Fix' && (!finite(data.ageMs) || data.ageMs <= 3000),
      p = precisionMode ? precisionFix(data) : valid ? data : null;
    toolDisplay(
      precisionMode
        ? valid && finite(p?.accuracy ?? data.accuracy)
          ? '±' + fmt(p?.accuracy ?? data.accuracy, 1, ' m')
          : ''
        : valid
          ? finite(data.speed)
            ? fmt(data.speed * 3.6, 1, ' km/h')
            : finite(data.accuracy)
              ? '±' + fmt(data.accuracy, 1, ' m')
              : mText('Fix')
          : '',
      [
        ['Latitude', p ? fmt(p.latitude, 6, '°') : null],
        ['Longitude', p ? fmt(p.longitude, 6, '°') : null],
        ['Horizontal accuracy', p ? fmt(p.accuracy, 1, ' m') : null],
        ['GPS altitude', valid ? fmt(data.altitude, 1, ' m') : null],
        [
          'Vertical accuracy',
          valid ? fmt(data.verticalAccuracy, 1, ' m') : null,
        ],
        [
          'Speed',
          valid && finite(data.speed)
            ? fmt(data.speed * 3.6, 1, ' km/h')
            : null,
        ],
        ['Speed accuracy', valid ? fmt(data.speedAccuracy, 2, ' m/s') : null],
        ['Course', valid ? fmt(data.bearing, 1, '°') : null],
        ['Course accuracy', valid ? fmt(data.bearingAccuracy, 1, '°') : null],
        [
          'Satellites',
          finite(data.satellites)
            ? data.used + ' / ' + data.satellites + ' ' + mText('Used')
            : null,
        ],
        [
          'Fix age',
          valid && finite(data.ageMs) ? fmt(data.ageMs / 1000, 1, ' s') : null,
        ],
        ...positionQualityRows(data),
      ]
    );
    if (precisionMode) {
      $('instrument-primary-label').textContent =
        valid && finite(p?.accuracy ?? data.accuracy)
          ? mText(p ? 'Estimated accuracy' : 'Receiver position estimate')
          : '';
      accuracyGraphic(data);
    } else {
      satelliteGraphic(data.sky);
      if (valid && !finite(data.speed) && finite(data.accuracy))
        $('instrument-primary-label').textContent = mText('Estimated accuracy');
    }
    syncDistanceControls();
  } else if (tool === 'spectrum') {
    const peak = finite(data.peakHz) ? fmt(data.peakHz, 1, ' Hz') : null;
    toolDisplay(peak || '—', [
      ['Spectral peak', peak],
      ['Peak amplitude', fmt(data.spectralPeakDb, 1, ' dBFS')],
      ['RMS level', fmt(data.rmsDbfs, 1, ' dBFS')],
      ['Input', data.source],
      ['Clipping', data.clipped ? 'Clipping detected' : null],
    ]);
    spectrumGraphic(data.spectrum);
  } else if (tool === 'sound') {
    const rms = data.rmsDbfs,
      peak = data.peakDbfs;
    if (toolSoundSource !== data.source) {
      toolSoundSource = data.source;
      toolSoundSamples = [];
      soundStamp = null;
    }
    const stamp = sampleStamp(data);
    if (finite(rms) && !data.clipped) {
      if (stamp && stamp.key !== soundStamp) {
        soundStamp = stamp.key;
        toolSoundSamples.push(rms);
        toolSoundSamples = toolSoundSamples.slice(-12);
      }
    } else toolSoundSamples = [];
    const spl =
      finite(rms) &&
      finite(toolCalibration) &&
      toolCalibrationSource === data.source &&
      !data.clipped
        ? rms + toolCalibration
        : null;
    toolDisplay(
      finite(spl)
        ? fmt(spl, 1, ' dB SPL ' + mText('(est.)'))
        : fmt(rms, 1, ' dBFS') || '',
      [
        ['RMS level', fmt(rms, 1, ' dBFS')],
        ['Peak level', fmt(peak, 1, ' dBFS')],
        ['Estimated SPL', fmt(spl, 1, ' dB SPL')],
        ['Input', data.source],
        [
          'Calibration',
          finite(toolCalibration) && toolCalibrationSource !== data.source
            ? 'Input changed; recalibrate'
            : null,
        ],
        [
          'Clipping',
          data.clipped
            ? 'Clipping detected'
            : data.state === 'Reading'
              ? 'No'
              : null,
        ],
      ]
    );
    $('instrument-calibrate').hidden =
      toolSoundSamples.length < 4 || data.clipped || !finite(rms);
    $('instrument-zero').hidden = !finite(toolCalibration);
    if (finite(rms))
      meterGraphic(rms, -100, 0, null, 'Digital microphone amplitude, dBFS');
    else
      meterGraphic(null, -100, 0, null, 'Digital microphone amplitude, dBFS');
  }
  privateInstrumentTraces(data);
  if (
    [
      'Permission required',
      'GPS unavailable',
      'Microphone unavailable',
      'Microphone interrupted',
      'Enable device location',
    ].includes(data.state)
  ) {
    stopTool();
    toolMessage(data.state);
  }
}
window.peaMonitorToolSensors = (token, list, rotation) => {
  if (
    toolActive &&
    token === toolToken &&
    panel === 'instruments-section' &&
    !document.hidden &&
    sensorForeground &&
    !privateTool(tool) &&
    Array.isArray(list)
  )
    updateToolSensors(list, rotation);
};
window.peaInstrumentPose = (token, list, rotation) => {
  if (
    !toolActive ||
    token !== toolToken ||
    !privateTool(tool) ||
    document.hidden ||
    !sensorForeground
  )
    return;
  const pose = InstrumentGeometry.gravity(list, rotation);
  if (!pose) return;
  const next = InstrumentGeometry.camera(pose);
  if (next.matrix.join(',') === stageCamera.matrix.join(',')) return;
  stageCamera = next;
  if (tool === 'gps' && !precisionMode) satelliteGraphic(toolSnapshot?.sky);
  else if (tool === 'sound')
    meterGraphic(
      toolSnapshot?.rmsDbfs,
      -100,
      0,
      null,
      'Digital microphone amplitude, dBFS'
    );
};
window.peaMonitorTool = (token, data) => {
  if (
    toolActive &&
    token === toolToken &&
    panel === 'instruments-section' &&
    !document.hidden &&
    sensorForeground &&
    privateTool(tool) &&
    data
  )
    updatePrivateTool(data);
};
window.peaMonitorToolPermission = () => {
  toolPermissionPending = false;
  if (tool && toolWanted && !toolActive) {
    if (hasToolPermission(tool)) startTool(false);
    else toolMessage('Permission required · tap to retry');
  }
};
