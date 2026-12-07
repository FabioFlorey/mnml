"use strict";
// Domain taxonomy and Device research snapshot from docs/HARDWARE.md (2026-12-04).
// Reference entries are not runtime sensor registrations. Exact identity matching only.
const sensorGroups=["Inertial", "Magnetics", "Orientation", "Barometrics", "Thermal", "Optics", "Imaging", "Acoustics", "Radio", "GNSS", "Contact", "Activity", "Electrical", "Actuators", "System"];
const sensorDomainTypes={
 "mnml.sensor.battery_charge_level": "Electrical",
 "mnml.sensor.battery_voltage": "Electrical",
 "mnml.sensor.battery_current": "Electrical",
 "mnml.sensor.battery_average_current": "Electrical",
 "mnml.sensor.battery_charge_counter": "Electrical",
 "mnml.sensor.battery_energy_counter": "Electrical",
 "mnml.sensor.battery_temperature": "Thermal",
 "mnml.sensor.wifi_rssi": "Radio",
 "mnml.sensor.wifi_frequency": "Radio",
 "mnml.sensor.wifi_tx_rate": "Radio",
 "mnml.sensor.wifi_rx_rate": "Radio",

 "android.sensor.accelerometer": "Inertial",
 "android.sensor.gyroscope": "Inertial",
 "android.sensor.gravity": "Inertial",
 "android.sensor.linear_acceleration": "Inertial",
 "android.sensor.accelerometer_uncalibrated": "Inertial",
 "android.sensor.gyroscope_uncalibrated": "Inertial",
 "android.sensor.accelerometer_limited_axes": "Inertial",
 "android.sensor.gyroscope_limited_axes": "Inertial",
 "android.sensor.accelerometer_limited_axes_uncalibrated": "Inertial",
 "android.sensor.gyroscope_limited_axes_uncalibrated": "Inertial",
 "android.sensor.magnetic_field": "Magnetics",
 "android.sensor.magnetic_field_uncalibrated": "Magnetics",
 "android.sensor.orientation": "Orientation",
 "android.sensor.rotation_vector": "Orientation",
 "android.sensor.game_rotation_vector": "Orientation",
 "android.sensor.geomagnetic_rotation_vector": "Orientation",
 "android.sensor.heading": "Orientation",
 "android.sensor.device_orientation": "Orientation",
 "android.sensor.pose_6dof": "Orientation",
 "android.sensor.head_tracker": "Orientation",
 "android.sensor.hinge_angle": "Orientation",
 "android.sensor.pressure": "Barometrics",
 "android.sensor.temperature": "Thermal",
 "android.sensor.ambient_temperature": "Thermal",
 "android.sensor.relative_humidity": "Thermal",
 "android.sensor.light": "Optics",
 "android.sensor.proximity": "Optics",
 "android.sensor.step_detector": "Activity",
 "android.sensor.step_counter": "Activity",
 "android.sensor.significant_motion": "Activity",
 "android.sensor.tilt_detector": "Activity",
 "android.sensor.motion_detect": "Activity",
 "android.sensor.stationary_detect": "Activity",
 "android.sensor.heart_rate": "Activity",
 "android.sensor.heart_beat": "Activity",
 "android.sensor.pick_up_gesture": "Activity",
 "android.sensor.wake_gesture": "Activity",
 "android.sensor.glance_gesture": "Activity",
 "android.sensor.wrist_tilt_gesture": "Activity",
 "android.sensor.low_latency_offbody_detect": "Activity",
 "android.sensor.dynamic_sensor_meta": "System",
 "com.google.sensor.gyro_temperature": "Thermal",
 "com.google.sensor.pressure_temp": "Barometrics",
 "com.google.sensor.camera_vsync": "Imaging",
 "com.google.sensor.rear_light": "Optics",
 "com.google.sensor.motion_detect": "Activity",
 "com.google.sensor.stationary_detect": "Activity",
 "com.google.sensor.double_twist": "Activity",
 "com.google.sensor.binned_brightness": "Optics",
 "com.google.sensor.single_touch": "Activity",
 "com.google.sensor.long_press": "Activity",
 "com.google.sensor.quick_pickup": "Activity",
 "com.google.sensor.auto_brightness": "Optics",
 "com.google.sensor.prox_aad": "Optics",
 "com.google.sensor.prox_voice_call": "Optics"
};
const hardwareResearch=[
 {
  "name": "ICM45631 Accelerometer",
  "group": "Inertial",
  "capability": "Specific force (m/s²), 3 axes; nominal max 400 Hz; 99.97 Hz observed in simultaneous 50 Hz request",
  "description": "Measures specific force f = a − g, the nongravitational force per unit mass in the sensor frame. A supported stationary sensor reads approximately 1 g in magnitude; free fall approaches zero.",
  "kind": "MEMS proof-mass accelerometer; exact readout topology unverified",
  "match": [
   "android.sensor.accelerometer",
   "ICM45631 Accelerometer"
  ]
 },
 {
  "name": "ICM45631 Gyroscope",
  "group": "Inertial",
  "capability": "Angular velocity (rad/s), 3 axes; nominal max 400 Hz; 49.99 Hz observed",
  "description": "Measures angular velocity relative to an inertial frame. Rotation is inferred by integrating angular rate; bias causes integration drift.",
  "kind": "MEMS vibratory Coriolis gyroscope; BalancedGyro architecture",
  "match": [
   "android.sensor.gyroscope",
   "ICM45631 Gyroscope"
  ]
 },
 {
  "name": "MMC56X3X Magnetometer",
  "group": "Magnetics",
  "capability": "Magnetic flux density (µT), 3 axes; nominal max 100 Hz; 50 Hz observed",
  "description": "Measures the vector B of magnetic flux density (SI: tesla), not magnetic field strength H (A/m). AMR resistance varies with magnetization orientation relative to electrical current.",
  "kind": "Anisotropic magnetoresistive (AMR) magnetometer; exact MMC56X3X variant unverified",
  "match": [
   "android.sensor.magnetic_field",
   "MMC56X3X Magnetometer"
  ]
 },
 {
  "name": "ICP20100 Barometer",
  "group": "Barometrics",
  "capability": "Absolute pressure (hPa); nominal max 40 Hz; 39.77 Hz observed",
  "description": "Measures gas pressure relative to vacuum, p = F/A for uniform normal force, in pascals. A deformable sensing element changes capacitance with pressure.",
  "kind": "Capacitive MEMS absolute-pressure sensor",
  "match": [
   "android.sensor.pressure",
   "ICP20100 Pressure Sensor"
  ]
 },
 {
  "name": "ICM45631 Temperature",
  "group": "Thermal",
  "capability": "Die-temperature scalar consistent with °C; advertised resolution 0.0078125; 49.86 Hz span rate observed",
  "description": "Measures the local temperature of the inertial sensor. Public vendor stream delivered one varying scalar and 15 zero slots; observed values consistent with °C, not ambient temperature.",
  "kind": "Integrated die-temperature circuit; exact transduction and conversion unverified",
  "match": [
   "com.google.sensor.gyro_temperature",
   "ICM45631 Temperature"
  ]
 },
 {
  "name": "ICP20100 Temperature",
  "group": "Barometrics",
  "capability": "Die-temperature scalar consistent with °C; typical chip accuracy ±0.5 °C; 39.77 Hz observed",
  "description": "Measures pressure-sensing MEMS die temperature. Signed 20-bit chip code converts by T = 25 + 65 × raw / 262144 °C. Public vendor stream delivered one scalar consistent with °C; short observed rate 39.8 Hz. Not ambient temperature or app-level accuracy.",
  "kind": "Integrated temperature sensor on pressure MEMS die; exact electrical transduction undisclosed",
  "match": [
   "com.google.sensor.pressure_temp",
   "ICP20100 Temperature"
  ]
 },
 {
  "name": "TMD3719 Ambient Light",
  "group": "Optics",
  "capability": "Front illuminance (lx), on-change; six physical optical channels: R, G, B, clear, leakage, wideband",
  "description": "Measures incident luminous flux per area with photopic weighting. Under-display optical compensation combines channel measurements; public Android event contains one illuminance scalar, not six raw color values.",
  "kind": "Multichannel optical photodetector with spectral filters and display-synchronized compensation",
  "match": [
   "android.sensor.light",
   "TMD3719 Ambient Light"
  ]
 },
 {
  "name": "TMD3719 Proximity",
  "group": "Optics",
  "capability": "Near/far proximity, 5 cm advertised maximum; on-change; two internal proximity data paths",
  "description": "Detects nearby objects by synchronizing reflected infrared measurements with active emission and applying detect/release thresholds. Public stream returned a single 5.0 value; continuous calibrated range not established.",
  "kind": "Active reflective infrared proximity detector, three integrated VCSEL emitters",
  "match": [
   "android.sensor.proximity",
   "TMD3719 Proximity (wake-up)"
  ]
 },
 {
  "name": "VD6282 Rear Light",
  "group": "Optics",
  "capability": "Rear-light scalar in slot 0; ~7.9 Hz observed; responsive to rear LED off/on/off; internal six-band and flicker interfaces",
  "description": "Measures incident optical radiation. Registry and exact-build binary evidence establish spectral channels, gain, exposure, sampling and flicker processing. Public slot 0 responds to illumination; remaining slots stayed zero. Absolute lux calibration and public six-band access unverified.",
  "kind": "Multichannel optical sensor with configured spectral and flicker processing; exact bandpasses and ADC topology unverified",
  "match": [
   "com.google.sensor.rear_light",
   "VD6282 Rear Light Sensor"
  ]
 },
 {
  "name": "Uncalibrated Accelerometer",
  "group": "Inertial",
  "capability": "Specific force and estimated bias (m/s²); 6 floats; exact timestamp pairing confirmed",
  "description": "Reports specific-force components without certain runtime bias corrections, accompanied by estimated biases. Factory calibration and temperature compensation may still apply.",
  "kind": "Alternate measurement stream from MEMS accelerometer",
  "match": [
   "android.sensor.accelerometer_uncalibrated",
   "ICM45631 Accelerometer-Uncalibrated"
  ]
 },
 {
  "name": "Uncalibrated Gyroscope",
  "group": "Inertial",
  "capability": "Angular velocity and estimated bias (rad/s); 6 floats; exact timestamp pairing confirmed",
  "description": "Reports angular-rate components before runtime drift-bias correction, together with estimated bias components; not necessarily unprocessed ADC samples.",
  "kind": "Alternate measurement stream from MEMS gyroscope",
  "match": [
   "android.sensor.gyroscope_uncalibrated",
   "ICM45631 Gyroscope-Uncalibrated"
  ]
 },
 {
  "name": "Uncalibrated Magnetometer",
  "group": "Magnetics",
  "capability": "Magnetic flux density and estimated bias (µT); 6 floats; exact timestamp pairing confirmed",
  "description": "Reports flux-density components before hard-iron bias removal, alongside the estimated bias vector; other compensation may remain applied.",
  "kind": "Alternate measurement stream from AMR magnetometer",
  "match": [
   "android.sensor.magnetic_field_uncalibrated",
   "MMC56X3X Magnetometer-Uncalibrated"
  ]
 },
 {
  "name": "Orientation Sensor",
  "group": "Orientation",
  "capability": "Azimuth, pitch, roll (degrees); legacy",
  "description": "Represents attitude relative to a reference frame with three convention-dependent angles. Angle singularities and wraparound limit continuous representation.",
  "kind": "Derived attitude estimate; legacy Android orientation stream",
  "match": [
   "android.sensor.orientation",
   "Orientation Sensor"
  ]
 },
 {
  "name": "Gravity Sensor",
  "group": "Inertial",
  "capability": "Estimated gravity contribution (m/s²), 3 axes",
  "description": "Estimates the gravity-associated component of the accelerometer output in the sensor frame. Android's stationary convention matches the accelerometer reading, not the physical downward gravity vector.",
  "kind": "Composite inertial estimate",
  "match": [
   "android.sensor.gravity",
   "Gravity Sensor"
  ]
 },
 {
  "name": "Linear Acceleration Sensor",
  "group": "Inertial",
  "capability": "Estimated translational acceleration (m/s²), 3 axes",
  "description": "Subtracts the estimated gravity contribution from the accelerometer signal; residual bias and imperfect fusion can remain.",
  "kind": "Composite gravity-compensated acceleration estimate",
  "match": [
   "android.sensor.linear_acceleration",
   "Linear Acceleration Sensor"
  ]
 },
 {
  "name": "Rotation Vector",
  "group": "Orientation",
  "capability": "Attitude quaternion; dimensionless components, optional heading uncertainty (rad)",
  "description": "Estimates rotation between sensor and Earth-referenced coordinates using inertial and magnetic observations. Quaternion components represent attitude, not position.",
  "kind": "Composite quaternion attitude estimate",
  "match": [
   "android.sensor.rotation_vector",
   "Rotation Vector Sensor"
  ]
 },
 {
  "name": "Game Rotation Vector",
  "group": "Orientation",
  "capability": "Relative attitude quaternion; dimensionless",
  "description": "Estimates attitude without magnetic heading correction; the horizontal reference can drift over time.",
  "kind": "Composite accelerometer/gyroscope attitude estimate",
  "match": [
   "android.sensor.game_rotation_vector",
   "Game Rotation Vector Sensor"
  ]
 },
 {
  "name": "Geomagnetic Rotation Vector",
  "group": "Orientation",
  "capability": "Magnetically referenced attitude quaternion; dimensionless",
  "description": "Estimates attitude from accelerometer and magnetometer observations without gyroscope input; magnetic disturbances and acceleration can impair the estimate.",
  "kind": "Composite accelerometer/magnetometer attitude estimate",
  "match": [
   "android.sensor.geomagnetic_rotation_vector",
   "Geomagnetic Rotation Vector Sensor"
  ]
 },
 {
  "name": "Significant Motion",
  "group": "Activity",
  "capability": "One-shot movement event",
  "description": "Detects motion likely to result in a meaningful change of location according to a classifier; emits an event rather than a displacement measurement.",
  "kind": "Composite low-power motion classifier",
  "match": [
   "android.sensor.significant_motion",
   "Significant Motion (wake-up)"
  ]
 },
 {
  "name": "Step Detector",
  "group": "Activity",
  "capability": "One event per detected step",
  "description": "Classifies characteristic gait-related acceleration patterns as discrete step events; output is a detection, not a length measurement.",
  "kind": "Composite inertial gait classifier",
  "match": [
   "android.sensor.step_detector",
   "Step Detector"
  ]
 },
 {
  "name": "Step Counter",
  "group": "Activity",
  "capability": "Detected step count since reboot while activated",
  "description": "Accumulates classified step events as an integer count; the count represents detected steps, not travel distance.",
  "kind": "Composite inertial event counter",
  "match": [
   "android.sensor.step_counter",
   "Step Counter"
  ]
 },
 {
  "name": "Tilt Detector",
  "group": "Activity",
  "capability": "Discrete tilt event",
  "description": "Detects a sufficiently large change in inclination relative to gravity under defined temporal criteria.",
  "kind": "Composite inertial event classifier",
  "match": [
   "android.sensor.tilt_detector",
   "Tilt Sensor (wake-up)"
  ]
 },
 {
  "name": "Lift to Wake",
  "group": "Activity",
  "capability": "One-shot pickup event",
  "description": "Classifies inertial movement consistent with lifting an object and emits a discrete activation event.",
  "kind": "Composite gesture classifier",
  "match": [
   "android.sensor.pick_up_gesture",
   "Lift to Wake Sensor (wake-up)"
  ]
 },
 {
  "name": "Device Orientation",
  "group": "Orientation",
  "capability": "Discrete orientation state",
  "description": "Classifies attitude into predefined orientation categories rather than measuring a continuous angle.",
  "kind": "Derived attitude-state classifier",
  "match": [
   "android.sensor.device_orientation",
   "Device Orientation"
  ]
 },
 {
  "name": "ICM45631 Motion Detect",
  "group": "Activity",
  "capability": "One-shot movement event; public registration confirmed",
  "description": "Classifies inertial signal changes exceeding configured movement criteria. Registry threshold code 60 and duration one sample; physical threshold units unverified. No event observed in stationary test.",
  "kind": "Embedded inertial event detector",
  "match": [
   "com.google.sensor.motion_detect",
   "ICM45631 Motion Detect"
  ]
 },
 {
  "name": "ICM45631 Stationary Detect",
  "group": "Activity",
  "capability": "One-shot inactivity event; first float 1 observed",
  "description": "Classifies sustained low inertial activity. Registry specifies threshold code 60 (units unverified), timeout 5000 ms. Public trigger produced first value 1 and others zero; does not establish zero absolute velocity.",
  "kind": "Embedded inertial inactivity detector",
  "match": [
   "com.google.sensor.stationary_detect",
   "ICM45631 Stationary Detect"
  ]
 },
 {
  "name": "ICM45631 FreeFall Detect",
  "group": "Activity",
  "capability": "Embedded free-fall detection endpoint in vendor registry; no public SensorManager entry",
  "description": "Classifies sufficiently low specific-force magnitude as a possible free-fall event. Registry confirms endpoint and low-G parameters; not validated, not an independent sensor, and not a measurement of absolute falling velocity.",
  "kind": "Embedded inertial event classifier; registry-only capability",
  "match": null,
  "related": [
   "ICM45631 Accelerometer",
   "ICM45631 Motion Detect"
  ]
 },
 {
  "name": "Double Twist",
  "group": "Activity",
  "capability": "Discrete double-rotation gesture; public registration confirmed",
  "description": "Classifies a sequence of rotational movements as a gesture; thresholds, timing and payload remain vendor-specific. No deliberate gesture performed.",
  "kind": "Vendor gesture classifier",
  "match": [
   "com.google.sensor.double_twist",
   "Double Twist (wake-up)"
  ]
 },
 {
  "name": "Single Touch",
  "group": "Activity",
  "capability": "One-shot proximity-gated tap; public registration confirmed",
  "description": "Classifies a brief contact with contextual gating; does not measure mechanical force. No deliberate gesture performed.",
  "kind": "Vendor touch-gesture classifier",
  "match": [
   "com.google.sensor.single_touch",
   "Proximity Gated Single Tap Gesture (wake-up)"
  ]
 },
 {
  "name": "Long Press",
  "group": "Activity",
  "capability": "One-shot proximity-gated long press; public registration confirmed",
  "description": "Classifies contact lasting beyond a duration criterion with contextual gating. Exact duration and payload unverified.",
  "kind": "Vendor touch-duration classifier",
  "match": [
   "com.google.sensor.long_press",
   "Proximity Gated Long Press Gesture (wake-up)"
  ]
 },
 {
  "name": "Quick Pickup",
  "group": "Activity",
  "capability": "One-shot pickup event; public registration confirmed",
  "description": "Classifies a lifting-motion pattern. Exact timing and payload unverified.",
  "kind": "Vendor gesture classifier",
  "match": [
   "com.google.sensor.quick_pickup",
   "Quick Pickup Sensor (wake-up)"
  ]
 },
 {
  "name": "Binned Brightness",
  "group": "Optics",
  "capability": "Brightness category, likely paired with illuminance; 0–255 advertised range",
  "description": "Quantizes illumination into categories. Public event contained first value 2 and second value matching front illuminance; bin boundaries and second-field units require controlled variation.",
  "kind": "Derived vendor optical/context channel",
  "match": [
   "com.google.sensor.binned_brightness",
   "Binned Brightness (wake-up)"
  ]
 },
 {
  "name": "Auto Brightness",
  "group": "Optics",
  "capability": "Three nonzero fields; slot 2 correlates with rear-light slot 0 (r=0.981, 23 nearest pairs)",
  "description": "Reports processed optical quantities associated with brightness control. The first two vary near front illuminance; the third closely follows rear-light output in this experiment. Exact filter equations and units remain unverified.",
  "kind": "Derived vendor optical/control telemetry",
  "match": [
   "com.google.sensor.auto_brightness",
   "Auto Brightness"
  ]
 },
 {
  "name": "AAD Proximity",
  "group": "Optics",
  "capability": "Context-dependent proximity and diagnostic stream; public event confirmed",
  "description": "Exposes contextual nearby-object detection and ancillary values. Nonzero fields observed among slots 0–8; first three were 5.0. Field semantics and units require controlled tests.",
  "kind": "Vendor proximity variant with ancillary data",
  "match": [
   "com.google.sensor.prox_aad",
   "AAD Proximity Sensor (wake-up)"
  ]
 },
 {
  "name": "Voice Call Proximity",
  "group": "Optics",
  "capability": "Call-associated proximity and diagnostic stream; public events confirmed",
  "description": "Exposes nearby-object detection and ancillary quantities. Varying/nonzero fields observed among slots 0–10; first two were 5.0. Exact mapping and units unverified.",
  "kind": "Vendor proximity variant with ancillary data",
  "match": [
   "com.google.sensor.prox_voice_call",
   "Proximity(Voice Calls) Sensor (wake-up)"
  ]
 },
 {
  "name": "Camera V-Sync 0",
  "group": "Imaging",
  "capability": "Rear ultrawide timing event; public registration confirmed",
  "description": "Signals synchronization in an imaging pipeline. Registry maps instance 0 to ultrawide camera; no events with cameras closed; payload and exposure timing unverified.",
  "kind": "Vendor digital timing signal",
  "match": [
   "com.google.sensor.camera_vsync",
   "Camera V-Sync 0"
  ],
  "relatedPrefixes": [
   "mnml.sensor.camera_sync_measurement",
   "mnml.sensor.camera_sync_front"
  ]
 },
 {
  "name": "Camera V-Sync 1",
  "group": "Imaging",
  "capability": "Front camera timing event; public registration confirmed",
  "description": "Signals synchronization in an imaging pipeline. Registry maps instance 1 to front camera; no events with cameras closed; payload and exposure timing unverified.",
  "kind": "Vendor digital timing signal",
  "match": [
   "com.google.sensor.camera_vsync",
   "Camera V-Sync 1"
  ],
  "relatedPrefixes": [
   "mnml.sensor.camera_sync_measurement",
   "mnml.sensor.camera_sync_front"
  ]
 },
 {
  "name": "Camera V-Sync 2",
  "group": "Imaging",
  "capability": "Rear timing event; 294 events at ~30 fps; slot 0 raw float bits encode sequential integers 1–294",
  "description": "Signals a rear camera synchronization event. Active capture confirmed all 294 first-slot bit patterns are consecutive unsigned integers. Median nearest V-Sync minus Camera2 sensor timestamp was −1.043 ms; exact event-edge semantics remain unverified.",
  "kind": "Vendor digital timing signal with observed frame/event sequence counter",
  "match": [
   "com.google.sensor.camera_vsync",
   "Camera V-Sync 2"
  ],
  "relatedPrefixes": [
   "mnml.sensor.camera_sync_measurement",
   "mnml.sensor.camera_sync_front"
  ]
 },
 {
  "name": "Dynamic Sensor Manager",
  "group": "System",
  "capability": "Dynamic sensor connection/disconnection metadata",
  "description": "Reports changes in available sensor instances; it does not transduce a physical quantity.",
  "kind": "Sensor lifecycle and discovery interface",
  "match": [
   "android.sensor.dynamic_sensor_meta",
   "Dynamic Sensor Manager"
  ]
 },
 {
  "name": "AOSP Corrected Gyroscope",
  "group": "Inertial",
  "capability": "Software-corrected angular velocity (rad/s)",
  "description": "Estimates angular velocity after applying software correction to gyroscope observations.",
  "kind": "Composite angular-rate correction stream",
  "match": null,
  "related": [
   "ICM45631 Gyroscope"
  ]
 },
 {
  "name": "AOSP Game Rotation Vector",
  "group": "Orientation",
  "capability": "Relative attitude quaternion; dimensionless",
  "description": "Estimates attitude using inertial observations without magnetic north correction.",
  "kind": "Composite inertial fusion instance",
  "match": null,
  "related": [
   "Game Rotation Vector"
  ]
 },
 {
  "name": "AOSP Gyroscope Bias",
  "group": "Inertial",
  "capability": "Gyroscope-bias diagnostic; output units unverified",
  "description": "Estimates systematic angular-rate offset, which produces drift when integrated; debug stream is not a standard accelerometer measurement.",
  "kind": "AOSP debug estimator; output contract unverified",
  "match": null,
  "related": [
   "Uncalibrated Gyroscope"
  ]
 },
 {
  "name": "AOSP Geomagnetic Rotation Vector",
  "group": "Orientation",
  "capability": "Magnetic attitude quaternion; dimensionless",
  "description": "Estimates attitude using gravity and magnetic-field observations.",
  "kind": "Composite geomagnetic fusion instance",
  "match": null,
  "related": [
   "Geomagnetic Rotation Vector"
  ]
 },
 {
  "name": "AOSP Gravity",
  "group": "Inertial",
  "capability": "Estimated gravity contribution (m/s²), 3 axes",
  "description": "Estimates the gravity-associated accelerometer component using software sensor fusion.",
  "kind": "Composite gravity estimate",
  "match": null,
  "related": [
   "Gravity Sensor"
  ]
 },
 {
  "name": "AOSP Linear Acceleration",
  "group": "Inertial",
  "capability": "Estimated translational acceleration (m/s²), 3 axes",
  "description": "Subtracts the estimated gravity-associated component from accelerometer observations.",
  "kind": "Composite acceleration estimate",
  "match": null,
  "related": [
   "Linear Acceleration Sensor"
  ]
 },
 {
  "name": "AOSP Rotation Vector",
  "group": "Orientation",
  "capability": "Attitude quaternion; dimensionless",
  "description": "Estimates three-dimensional attitude by combining sensor observations.",
  "kind": "Composite attitude fusion instance",
  "match": null,
  "related": [
   "Rotation Vector"
  ]
 },
 {
  "name": "AOSP Orientation",
  "group": "Orientation",
  "capability": "Azimuth, pitch, roll (degrees); legacy",
  "description": "Represents estimated attitude through three reference-dependent orientation angles.",
  "kind": "Composite legacy attitude estimate",
  "match": null,
  "related": [
   "Orientation Sensor"
  ]
 },
 {
  "name": "Broadcom BCM4776 GNSS",
  "group": "GNSS",
  "capability": "Active raw measurement callbacks verified; GPS L1/L5 and GLONASS observations in indoor test; no position fix",
  "description": "Receives coded radio signals from navigation satellites and estimates position, velocity and time from signal propagation and timing measurements.",
  "kind": "Multiband Broadcom GNSS RF receiver; HAL reports BCM4776, driver family bcm47765",
  "match": [
   "mnml.sensor.gnss_receiver",
   "GNSS Receiver"
  ]
 },
 {
  "name": "GPS L1/L5",
  "group": "GNSS",
  "capability": "Actual GPS observations received at 1575.42 and 1176.45 MHz; 32 and 31 observations respectively in short test",
  "description": "Two signal bands of the United States Global Positioning System. Observations on distinct frequencies permit estimation or cancellation of first-order ionospheric delay.",
  "kind": "External GNSS radio signals; not independent sensors",
  "match": [
   "mnml.sensor.gnss_constellation_1",
   "GPS L1/L5"
  ]
 },
 {
  "name": "Galileo E1/E5a",
  "group": "GNSS",
  "capability": "Advertised reception: 1575.42 / 1176.45 MHz",
  "description": "Two signal bands of the European Galileo navigation system, carrying ranging codes and navigation information.",
  "kind": "External GNSS radio signals; not independent sensors",
  "match": [
   "mnml.sensor.gnss_constellation_6",
   "Galileo E1/E5a"
  ]
 },
 {
  "name": "GLONASS",
  "group": "GNSS",
  "capability": "Actual GLONASS observations received at 1603.6875 MHz in short test; other FDMA frequencies not tested",
  "description": "Russian satellite-navigation constellation. Legacy FDMA signals use satellite-dependent carrier frequencies; a single advertised frequency does not specify the whole supported band.",
  "kind": "External GNSS radio signals",
  "match": [
   "mnml.sensor.gnss_constellation_3",
   "GLONASS"
  ]
 },
 {
  "name": "BeiDou",
  "group": "GNSS",
  "capability": "Advertised signals: 1561.098 / 1575.42 / 1176.45 MHz",
  "description": "Chinese satellite-navigation constellation broadcasting coded ranging and timing signals on multiple carrier frequencies.",
  "kind": "External GNSS radio signals",
  "match": [
   "mnml.sensor.gnss_constellation_5",
   "BeiDou"
  ]
 },
 {
  "name": "QZSS",
  "group": "GNSS",
  "capability": "Advertised reception: 1575.42 / 1176.45 MHz",
  "description": "Japanese regional navigation and augmentation system broadcasting signals interoperable with GPS on supported bands.",
  "kind": "External regional navigation radio signals",
  "match": [
   "mnml.sensor.gnss_constellation_4",
   "QZSS"
  ]
 },
 {
  "name": "NavIC",
  "group": "GNSS",
  "capability": "Advertised L5 signal: 1176.45 MHz; reception untested",
  "description": "Indian regional navigation constellation providing coded satellite ranging and timing signals within its service region.",
  "kind": "External regional navigation radio signals",
  "match": [
   "mnml.sensor.gnss_constellation_7",
   "NavIC"
  ]
 },
 {
  "name": "GNSS Raw Measurements",
  "group": "GNSS",
  "capability": "28 epochs, 79 signal observations; C/N₀, carrier frequency, range-rate, ADR fields and uncertainty accessible; valid ADR bit absent in this run",
  "description": "Receiver tracking observables support estimation of pseudorange (range contaminated by clock and propagation errors), range-rate and carrier-phase-related accumulated delta range. C/N₀ is carrier power relative to noise power spectral density.",
  "kind": "RF signal-tracking observables; optional fields not guaranteed",
  "match": [
   "mnml.sensor.gnss_raw",
   "GNSS Raw Measurements"
  ]
 },
 {
  "name": "GNSS Navigation Messages",
  "group": "GNSS",
  "capability": "Registration accepted; no navigation-message callback in 30 s indoor test",
  "description": "Broadcast digital messages convey ephemeris, clock corrections, health and other navigation parameters according to the constellation's interface specification.",
  "kind": "Decoded RF data, not a sensor",
  "match": [
   "mnml.sensor.gnss_navigation",
   "GNSS Navigation Messages"
  ]
 },
 {
  "name": "GNSS Clock",
  "group": "GNSS",
  "capability": "Clock metadata delivered with measurement epochs; absolute receiver/satellite timing not exported by fixture",
  "description": "Describes the receiver timebase and its offset and rate error relative to GNSS reference time; clock estimates are needed to construct pseudoranges.",
  "kind": "Timing observation and estimated clock state",
  "match": [
   "mnml.sensor.gnss_clock",
   "GNSS Clock"
  ]
 },
 {
  "name": "GNSS Satellite PVT",
  "group": "GNSS",
  "capability": "Optional satellite position (m), velocity (m/s) and clock parameters",
  "description": "Represents estimated satellite orbital state and clock information at a specified epoch in a defined coordinate frame.",
  "kind": "Receiver-provided satellite state estimate",
  "match": null,
  "related": [
   "GNSS Raw Measurements"
  ]
 },
 {
  "name": "GNSS Measurement Corrections",
  "group": "GNSS",
  "capability": "Advertised correction capabilities; application injection access unverified",
  "description": "Represents modeled per-satellite propagation effects, such as excess reflected path length, for improving the measurement model. Capability flags are not evidence of applied corrections.",
  "kind": "Navigation correction data interface",
  "match": null,
  "related": [
   "Broadcom BCM4776 GNSS",
   "GNSS Raw Measurements"
  ]
 },
 {
  "name": "GNSS Power Statistics",
  "group": "GNSS",
  "capability": "Advertised energy telemetry; public app access unverified",
  "description": "Accounts for electrical energy consumed by receiver acquisition, tracking and other operating modes over time; energy (J) is distinct from power (W).",
  "kind": "Receiver energy-accounting telemetry",
  "match": null,
  "related": [
   "Broadcom BCM4776 GNSS",
   "GNSS Raw Measurements"
  ]
 },
 {
  "name": "Rear Wide Camera",
  "group": "Imaging",
  "capability": "50 MP nominal imaging; active logical camera 0/physical ID 2 at 29.98 fps; capture metadata and V-Sync verified",
  "description": "Forms an optical image on a photosensitive pixel array. Each pixel integrates photo-generated charge over an exposure interval; output codes depend on gain, response and calibration.",
  "kind": "Solid-state CMOS image sensor with wide-angle optics; exact sensor part unverified",
  "match": null,
  "related": [
   "Camera V-Sync 2"
  ],
  "streamPrefix": "mnml.sensor.camera_"
 },
 {
  "name": "Rear Ultrawide Camera",
  "group": "Imaging",
  "capability": "12 MP nominal imaging; autofocus and macro",
  "description": "Forms an image using short-focal-length optics relative to sensor dimensions, giving a broad angular field of view.",
  "kind": "Solid-state CMOS image sensor with ultrawide optics; exact sensor part unverified",
  "match": null,
  "related": [
   "Camera V-Sync 0"
  ],
  "streamPrefix": "mnml.sensor.camera_"
 },
 {
  "name": "Front Camera",
  "group": "Imaging",
  "capability": "10.5 MP nominal imaging; fixed focus",
  "description": "Forms an image on a photosensitive pixel array using optics with a fixed focus setting. Image values are not calibrated irradiance without radiometric characterization.",
  "kind": "Solid-state CMOS image sensor with fixed-focus optics; exact sensor part unverified",
  "match": null,
  "related": [
   "Camera V-Sync 1"
  ],
  "streamPrefix": "mnml.sensor.camera_"
 },
 {
  "name": "STM VL53L1",
  "group": "Imaging",
  "capability": "I²C driver bound at 1-0029; direct public range access unverified",
  "description": "Estimates distance d = cΔt/2 from optical round-trip propagation time in air, using emitted infrared light and photon detection; actual range estimates require calibration.",
  "kind": "Direct optical time-of-flight; 940 nm VCSEL and SPAD array (VL53L1 family)",
  "match": null
 },
 {
  "name": "Laser Autofocus",
  "group": "Imaging",
  "capability": "Active optical autofocus assistance; raw range access unverified",
  "description": "Uses active optical measurements to inform lens focus control. A focus-assistance signal is not necessarily a calibrated range exposed to applications.",
  "kind": "Active optical autofocus subsystem; relationship to VL53L1 unverified",
  "match": null,
  "related": [
   "Camera V-Sync 2"
  ]
 },
 {
  "name": "Spectral Sensor",
  "group": "Optics",
  "capability": "Front six optical channels; rear six configured channels; exact-build internal gain, exposure, period and calibration functions",
  "description": "Measures band-integrated radiant quantities using different spectral responsivities. Front TMD3719 channels R/G/B/clear/leakage/wideband; rear VD6282 registry R/G/B/clear1/clear2/IR. Neither is established as a calibrated spectrometer through Android.",
  "kind": "Multispectral optical photodetection; internal USF spectral interface, ordinary-app access unverified",
  "match": null,
  "related": [
   "TMD3719 Ambient Light",
   "VD6282 Rear Light"
  ],
  "relatedPrefixes": [
   "mnml.sensor.camera_white_balance",
   "mnml.sensor.raw_optical_sample"
  ]
 },
 {
  "name": "Flicker Sensor",
  "group": "Optics",
  "capability": "Front chip-level flicker bins; rear internal 16 kHz PCM configuration and waveform/frequency/saturation interface",
  "description": "Measures temporal variation of incident optical radiation. TMD3719 supports on-chip detection and buffered samples; VD6282 has a configured flicker endpoint and PCM rate. Public raw flicker access not established; 16 kHz is not an Android sensor sample-rate claim.",
  "kind": "Temporal optical photodetection; internal USF flicker data and format conversion; ordinary-app access unverified",
  "match": null,
  "related": [
   "TMD3719 Ambient Light",
   "VD6282 Rear Light"
  ],
  "relatedPrefixes": [
   "mnml.sensor.scene_flicker"
  ]
 },
 {
  "name": "Optical Image Stabilization",
  "group": "Imaging",
  "capability": "Optical motion compensation",
  "description": "Moves optical elements or the imaging sensor to reduce image displacement during exposure; this is a controlled actuator system, not an independent motion measurement.",
  "kind": "Electromechanical feedback stabilization",
  "match": [
   "mnml.sensor.camera_ois",
   "Optical Image Stabilization"
  ],
  "relatedPrefixes": [
   "mnml.sensor.ois_displacement"
  ]
 },
 {
  "name": "Camera Exposure Meter",
  "group": "Imaging",
  "capability": "Automatic exposure estimation; calibrated luminance not established",
  "description": "Estimates scene light level from image signals to select integration time, sensor gain and aperture where adjustable; image codes alone do not measure illuminance in lux.",
  "kind": "Derived image-based exposure estimator",
  "match": [
   "mnml.sensor.camera_exposure",
   "Camera Exposure Meter"
  ]
 },
 {
  "name": "Camera Autofocus Telemetry",
  "group": "Imaging",
  "capability": "Rear active lens focus telemetry observed (diopters); actual geometric distance accuracy unverified",
  "description": "Reports reciprocal focus distance or a device-dependent focus setting. A focus setting in diopters is not a direct measurement of object range.",
  "kind": "Optical focus-state metadata",
  "match": [
   "mnml.sensor.camera_focus",
   "Camera Autofocus Telemetry"
  ]
 },
 {
  "name": "Camera Timestamp",
  "group": "Imaging",
  "capability": "Camera2 SENSOR_TIMESTAMP and image timestamp; rear V-Sync 2 observed at ~1 ms nearest-frame offset",
  "description": "Identifies the start of exposure of the first active image row relative to a specified clock. Rolling-shutter rows may have different acquisition times.",
  "kind": "Digital acquisition-timing metadata",
  "match": [
   "mnml.sensor.camera_timestamp",
   "Camera Timestamp"
  ],
  "related": [
   "Camera V-Sync 0",
   "Camera V-Sync 1",
   "Camera V-Sync 2"
  ],
  "relatedPrefixes": [
   "mnml.sensor.camera_sync_measurement",
   "mnml.sensor.camera_sync_front"
  ]
 },
 {
  "name": "Top Microphone",
  "group": "Acoustics",
  "capability": "Third physical microphone; no separate public route established by active route 21/22 tests",
  "description": "Transduces acoustic pressure variations into electrical signals. Device teardown identifies Knowles MEMS microphones on three boards; top capsule-to-route mapping and calibration unverified.",
  "kind": "Knowles MEMS microphone; capacitive SiSonic principle typical, exact part and interface unverified",
  "match": null,
  "streamPrefix": "mnml.sensor.microphone"
 },
 {
  "name": "Rear Microphone",
  "group": "Acoustics",
  "capability": "Selectable route 22; 48 kHz stereo request activates mics 21 and 22 with processed mappings",
  "description": "Transduces acoustic pressure variations into electrical signals. The back logical route accepted selection; both declared mics contributed to both processed channels. Individual physical capsule signals cannot be inferred from stereo output.",
  "kind": "Knowles MEMS microphone; capacitive SiSonic principle typical, exact part and interface unverified",
  "match": null,
  "streamPrefix": "mnml.sensor.microphone"
 },
 {
  "name": "Bottom Microphone",
  "group": "Acoustics",
  "capability": "Selectable route 21; 48 kHz stereo request activates mic 21, group 0 index 0; processed mapping",
  "description": "Transduces acoustic pressure variations into electrical signals. The bottom logical route accepted selection, provided stereo-format samples and declared one processed microphone mapping. This is not two raw independent channels; acoustic calibration unverified.",
  "kind": "Knowles MEMS microphone; capacitive SiSonic principle typical, exact part and interface unverified",
  "match": null,
  "streamPrefix": "mnml.sensor.microphone"
 },
 {
  "name": "Goodix Touchscreen",
  "group": "Contact",
  "capability": "Multitouch coordinates and contact axes; goodix_brl_touch active; registry GT9895/GTX gesture endpoints",
  "description": "Localizes surface contacts from changes in capacitive coupling across an electrode array; position depends on the controller's reconstruction and calibration.",
  "kind": "Projected-capacitive digitizer; exact active controller variant not independently read",
  "match": [
   "mnml.sensor.touch_position",
   "Touchscreen"
  ]
 },
 {
  "name": "Touch Pressure",
  "group": "Contact",
  "capability": "Dimensionless relative pressure/intensity axis",
  "description": "Reports a controller-dependent relative contact intensity, conventionally normalized around 0–1 with possible larger values. It is not force (N) or pressure (Pa).",
  "kind": "Derived touch-controller parameter; transduction relation unverified",
  "match": [
   "mnml.sensor.touch_pressure",
   "Touch Pressure"
  ]
 },
 {
  "name": "Touch Major Axis",
  "group": "Contact",
  "capability": "Estimated contact-ellipse major dimension (pixels)",
  "description": "Represents the length of the major axis of the estimated touch-contact region in display coordinates, not calibrated physical contact area.",
  "kind": "Derived touch geometry parameter",
  "match": [
   "mnml.sensor.touch_major",
   "Touch Major Axis"
  ]
 },
 {
  "name": "Touch Minor Axis",
  "group": "Contact",
  "capability": "Estimated contact-ellipse minor dimension (pixels)",
  "description": "Represents the length of the minor axis of the estimated touch-contact region in display coordinates.",
  "kind": "Derived touch geometry parameter",
  "match": [
   "mnml.sensor.touch_minor",
   "Touch Minor Axis"
  ]
 },
 {
  "name": "Touch Orientation",
  "group": "Contact",
  "capability": "Contact-ellipse angle (rad)",
  "description": "Describes the angular orientation of an estimated contact ellipse in the input coordinate system; not the spatial attitude of a finger.",
  "kind": "Derived touch geometry parameter",
  "match": [
   "mnml.sensor.touch_orientation",
   "Touch Orientation"
  ]
 },
 {
  "name": "Touch Tool Type",
  "group": "Contact",
  "capability": "Discrete input-tool class",
  "description": "Categorizes the contact source according to supported tool classes. The output is a categorical label, not a physical quantity.",
  "kind": "Touch-controller classification metadata",
  "match": [
   "mnml.sensor.touch_tool",
   "Touch Tool Type"
  ]
 },
 {
  "name": "Goodix Fingerprint",
  "group": "Contact",
  "capability": "Reader availability and enrollment status; raw images/templates not exposed",
  "description": "Captures spatial patterns of fingertip friction ridges and compares derived features against an enrolled reference.",
  "kind": "Biometric imaging/matching system; optical versus capacitive principle not verified",
  "match": [
   "mnml.sensor.fingerprint_readiness",
   "Fingerprint reader"
  ],
  "streamPrefix": "mnml.sensor.biometric_check",
  "relatedPrefixes": ["mnml.sensor.fingerprint_acquisition"]
 },
 {
  "name": "Face Authentication",
  "group": "System",
  "capability": "Biometric authentication; raw template inaccessible",
  "description": "Compares features derived from facial observations with an enrolled biometric reference to estimate a match; the output is an authentication result.",
  "kind": "Image-based biometric recognition",
  "match": null,
  "streamPrefix": "mnml.sensor.biometric_check",
  "relatedPrefixes": [
   "mnml.sensor.face_geometry_"
  ]
 },
 {
  "name": "Battery Temperature",
  "group": "Thermal",
  "capability": "Battery-associated temperature (°C); Android broadcast in tenths of °C",
  "description": "Measures or estimates local battery temperature, not ambient temperature. A thermal reading reflects the sensing location and thermal coupling.",
  "kind": "Battery thermal channel; transducer unverified",
  "match": [
   "mnml.sensor.battery_temperature",
   "Battery Temperature"
  ]
 },
 {
  "name": "BIG Thermal",
  "group": "Thermal",
  "capability": "High-performance CPU-cluster temperature (°C)",
  "description": "Reports thermal state associated with a high-performance processor cluster; not a measurement of every individual core.",
  "kind": "Processor thermal channel; exact transducer unverified",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "MID Thermal",
  "group": "Thermal",
  "capability": "Intermediate CPU-cluster temperature (°C)",
  "description": "Reports thermal state associated with an intermediate processor cluster.",
  "kind": "Processor thermal channel; exact transducer unverified",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "LITTLE Thermal",
  "group": "Thermal",
  "capability": "Efficiency CPU-cluster temperature (°C)",
  "description": "Reports thermal state associated with an energy-efficient processor cluster.",
  "kind": "Processor thermal channel; exact transducer unverified",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "G3D Thermal",
  "group": "Thermal",
  "capability": "GPU-associated temperature (°C)",
  "description": "Reports thermal state associated with a graphics processing subsystem.",
  "kind": "GPU thermal channel; exact transducer unverified",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "TPU Thermal",
  "group": "Thermal",
  "capability": "Accelerator-associated temperature (°C)",
  "description": "Reports thermal state associated with a neural-network processing accelerator.",
  "kind": "Accelerator thermal channel; exact transducer unverified",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "cam_therm",
  "group": "Thermal",
  "capability": "Camera-associated thermal channel (°C)",
  "description": "Reports local thermal conditions associated with imaging hardware; exact sensing location is unverified.",
  "kind": "Internal thermal measurement channel",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "charge_therm",
  "group": "Thermal",
  "capability": "Charger-associated thermal channel (°C)",
  "description": "Reports local thermal conditions associated with charging circuitry; exact sensing location is unverified.",
  "kind": "Internal thermal measurement channel",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "disp_therm",
  "group": "Thermal",
  "capability": "Display-associated thermal channel (°C)",
  "description": "Reports local thermal conditions associated with display hardware; exact sensing location is unverified.",
  "kind": "Internal thermal measurement channel",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "soc_therm",
  "group": "Thermal",
  "capability": "SoC-associated thermal channel (°C)",
  "description": "Reports thermal conditions associated with the system-on-chip; exact sensing location is unverified.",
  "kind": "Internal thermal measurement channel",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "cellular-emergency",
  "group": "Thermal",
  "capability": "Derived skin-temperature input for cellular thermal protection (°C)",
  "description": "Uses a surface-temperature estimate as a thermal protection input for the radio subsystem. The inspected configuration selects VIRTUAL-SKIN, not an independent power-amplifier thermometer.",
  "kind": "Virtual thermal protection channel; maximum-selection model",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "neutral_therm",
  "group": "Thermal",
  "capability": "Internal reference temperature (°C)",
  "description": "Reports a reference thermal measurement used as an input to temperature differences and models. Exact physical placement is unverified.",
  "kind": "Internal thermal reference channel",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "north_therm",
  "group": "Thermal",
  "capability": "Internal thermal channel (°C)",
  "description": "Reports temperature at a vendor-designated internal region. The label does not establish a geographic direction or precise component location.",
  "kind": "Internal thermal measurement channel",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "quiet_therm",
  "group": "Thermal",
  "capability": "Internal reference temperature (°C)",
  "description": "Reports a local thermal reference used in thermal models; the physical location and transducer remain unverified.",
  "kind": "Internal thermal reference channel",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "thb_hda",
  "group": "System",
  "capability": "Vendor thermal-service input; unit and transducer unverified",
  "description": "Supplies a platform-specific value to thermal logic, including a wireless-charging-related threshold classifier in Google's published configuration. It is not established as a temperature in °C.",
  "kind": "Vendor telemetry/control input; physical quantity unverified",
  "match": null
 },
 {
  "name": "usb_pwr_therm",
  "group": "Thermal",
  "capability": "USB power-associated thermal channel (°C)",
  "description": "Reports local thermal conditions associated with USB power circuitry; exact transducer placement is unverified.",
  "kind": "Internal thermal measurement channel",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "USB-MINUS-NEUTRAL",
  "group": "Thermal",
  "capability": "Temperature difference ΔT (K; numerically same as °C difference)",
  "description": "Computes USB power temperature minus the neutral reference temperature; a difference, not an absolute temperature.",
  "kind": "Virtual linear difference estimator",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "USB-MINUS-QUIET",
  "group": "Thermal",
  "capability": "Temperature difference ΔT (K; numerically same as °C difference)",
  "description": "Computes USB power temperature minus the quiet reference temperature; a difference, not an absolute temperature.",
  "kind": "Virtual linear difference estimator",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "USB_QUIET_RFFE",
  "group": "Thermal",
  "capability": "Derived USB thermal metric corrected using RF power telemetry",
  "description": "Combines the USB-minus-quiet difference with a weighted RF front-end power input. This modeled quantity is not an independent RF component thermometer; dimensional calibration is vendor-specific.",
  "kind": "Virtual weighted thermal/power model",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "VIRTUAL-SKIN",
  "group": "Thermal",
  "capability": "Estimated maximum surface temperature (°C)",
  "description": "Combines multiple modeled surface temperatures by selecting the maximum. Individual models use weighted internal thermal measurements and offsets; output is not direct surface thermometry.",
  "kind": "Virtual thermal model; maximum of regional estimates",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "VIRTUAL-SKIN-CHARGE",
  "group": "Thermal",
  "capability": "Estimated charging-related surface temperature (°C)",
  "description": "Selects a maximum across charging-related surface-temperature models constructed from internal thermal inputs.",
  "kind": "Virtual thermal model; maximum selection",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "VIRTUAL-SKIN-FRONT",
  "group": "Thermal",
  "capability": "Estimated front surface temperature (°C)",
  "description": "Selects a maximum across front-surface temperature models constructed from internal thermal inputs.",
  "kind": "Virtual thermal model; maximum selection",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "VIRTUAL-SKIN-SPEAKER",
  "group": "Thermal",
  "capability": "Estimated speaker-region surface temperature (°C)",
  "description": "Selects a maximum across modeled speaker-region temperatures constructed from internal thermal inputs.",
  "kind": "Virtual thermal model; maximum selection",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "VIRTUAL-USB-THROTTLING",
  "group": "System",
  "capability": "Discrete USB thermal protection score; not °C",
  "description": "Counts satisfied threshold conditions across thermal inputs and a subsidiary score to determine protection state. It is a dimensionless modeled control metric, not temperature.",
  "kind": "Virtual threshold-count classifier",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "VIRTUAL-USB-THROTTLING-SUB0",
  "group": "System",
  "capability": "Discrete subsidiary thermal score; not °C",
  "description": "Counts threshold conditions met by differential and RF-corrected USB thermal metrics for the throttling model.",
  "kind": "Virtual threshold-count classifier",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "VIRTUAL-USB-UI",
  "group": "System",
  "capability": "Discrete USB thermal warning score; not °C",
  "description": "Counts satisfied thermal conditions for a warning/status model; the result is a discrete indicator rather than temperature.",
  "kind": "Virtual threshold-count classifier",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "VIRTUAL-USB-UI-SUB0",
  "group": "System",
  "capability": "Discrete subsidiary warning score; not °C",
  "description": "Counts threshold conditions met by differential and RF-corrected USB thermal metrics for the warning model.",
  "kind": "Virtual threshold-count classifier",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "Battery Fuel Gauge",
  "group": "Electrical",
  "capability": "State of charge, charge/current telemetry; max1720x driver bound at 11-0036",
  "description": "Estimates remaining charge relative to a defined usable full-charge capacity using electrical observations and a cell model. State of charge is not a direct measurement of stored energy.",
  "kind": "Model-based electrochemical fuel gauge; MAX1720x family driver, exact silicon unverified",
  "match": [
   "mnml.sensor.battery_charge_level",
   "Battery Fuel Gauge"
  ],
  "related": [
   "Battery Voltage",
   "Battery Current",
   "Battery Average Current",
   "Battery Charge Counter",
   "Battery Temperature"
  ]
 },
 {
  "name": "Battery Voltage",
  "group": "Electrical",
  "capability": "Terminal voltage (mV)",
  "description": "Measures electric potential difference between battery terminals, V = energy transferred per unit charge (J/C).",
  "kind": "Electrical voltage measurement; sensing circuit unverified",
  "match": [
   "mnml.sensor.battery_voltage",
   "Battery Voltage"
  ]
 },
 {
  "name": "Battery Current",
  "group": "Electrical",
  "capability": "Instantaneous net current (µA)",
  "description": "Measures rate of charge flow I = dQ/dt (SI: A = C/s). Android uses positive values for charging and negative values for discharging.",
  "kind": "Electrical current measurement; sense circuit unverified",
  "match": [
   "mnml.sensor.battery_current",
   "Battery Current"
  ]
 },
 {
  "name": "Battery Average Current",
  "group": "Electrical",
  "capability": "Time-averaged net current (µA)",
  "description": "Reports mean current over a gauge-dependent interval; averaging suppresses short variations and does not specify peak current.",
  "kind": "Derived time-averaged current",
  "match": [
   "mnml.sensor.battery_average_current",
   "Battery Average Current"
  ]
 },
 {
  "name": "Battery Charge Counter",
  "group": "Electrical",
  "capability": "Estimated remaining charge (µAh)",
  "description": "Estimates remaining electrical charge; integrating current gives charge transfer. One ampere-hour equals 3600 coulombs; model corrections may apply.",
  "kind": "Derived charge estimate; gauge algorithm unverified",
  "match": [
   "mnml.sensor.battery_charge_counter",
   "Battery Charge Counter"
  ]
 },
 {
  "name": "Battery Energy Counter",
  "group": "Electrical",
  "capability": "Estimated remaining energy (nWh); public query unsupported in baseline",
  "description": "Estimates stored usable electrical energy, distinct from charge. One watt-hour equals 3600 joules; energy is the integral of electrical power over time.",
  "kind": "Derived energy estimate; not available in this API test",
  "match": [
   "mnml.sensor.battery_energy_counter",
   "Battery Energy Counter"
  ]
 },
 {
  "name": "Main Charger",
  "group": "Electrical",
  "capability": "MAX77759 charger bound at 11-0069; charging state/control, detailed public telemetry unverified",
  "description": "Regulates electrical energy transfer to a battery by controlling voltage, current and protection constraints.",
  "kind": "Power-management and charging controller",
  "match": null,
  "related": [
   "Battery Voltage",
   "Battery Current",
   "Battery Temperature"
  ],
  "streamPrefix": "mnml.sensor.charging_state"
 },
 {
  "name": "USB Charging Controller",
  "group": "Electrical",
  "capability": "MAX77759 TCPC bound at 11-0025; USB power and role control",
  "description": "Manages supported source/sink roles, power-delivery negotiation and electrical protection; negotiated power is not necessarily measured consumption.",
  "kind": "USB Type-C port and power-management controller",
  "match": null,
  "related": [
   "Battery Current",
   "Battery Voltage"
  ],
  "streamPrefix": "mnml.sensor.charging_state"
 },
 {
  "name": "Wireless Charging Coil",
  "group": "Electrical",
  "capability": "Inductive power reception; P9221-family receiver driver bound at 9-003c",
  "description": "Receives energy via electromagnetic induction: a time-varying magnetic flux induces electromotive force in a conductor.",
  "kind": "Electromagnetic inductive receiver",
  "match": null,
  "related": [
   "Battery Current",
   "Battery Voltage"
  ],
  "streamPrefix": "mnml.sensor.charging_state"
 },
 {
  "name": "DC Power Interface",
  "group": "Electrical",
  "capability": "DC supply endpoints bound to MAX77759 charger and PCA9468 direct charger",
  "description": "Provides a path for DC electrical power. Associated monitoring may report voltage, current and supply status; the interface itself is not a sensor.",
  "kind": "Electrical power interface",
  "match": null,
  "related": [
   "Battery Current",
   "Battery Voltage"
  ],
  "streamPrefix": "mnml.sensor.charging_state"
 },
 {
  "name": "Wi-Fi",
  "group": "Radio",
  "capability": "BCM4398; live 2462 MHz link, RSSI −49 to −48 dBm, TX/RX link rates 243/229 Mbit/s; fresh scan 22 access-point observations; 5/6 GHz capability confirmed",
  "description": "Exchanges digitally modulated RF signals through IEEE 802.11 networks. Received-power indicators describe signal level, not distance without a propagation model.",
  "kind": "IEEE 802.11 RF transceiver; BCM4398 combo chip",
  "match": [
   "mnml.sensor.wifi_rssi",
   "Wi-Fi RSSI"
  ]
 },
 {
  "name": "Wi-Fi RTT",
  "group": "Radio",
  "capability": "Public API available; no 802.11mc responder in 22 fresh scan observations; actual distance not measured",
  "description": "Estimates propagation distance from corrected round-trip timing, approximately d = cΔt/2 in air. Multipath, clock errors and protocol delays affect accuracy.",
  "kind": "Radio time-of-flight ranging protocol",
  "match": [
   "mnml.sensor.wifi_rtt",
   "Wi-Fi RTT"
  ],
  "related": [
   "Wi-Fi"
  ]
 },
 {
  "name": "Wi-Fi Aware",
  "group": "Radio",
  "capability": "Public availability confirmed; peer discovery/data path and peer ranging not tested",
  "description": "Uses Neighbor Awareness Networking to advertise and discover services between nearby devices and establish direct data paths.",
  "kind": "IEEE 802.11 neighbor-awareness protocol",
  "match": [
   "mnml.sensor.wifi_aware",
   "Wi-Fi Aware"
  ],
  "related": [
   "Wi-Fi"
  ]
 },
 {
  "name": "Wi-Fi Direct",
  "group": "Radio",
  "capability": "Peer-to-peer network connection",
  "description": "Establishes an IEEE 802.11 peer network without a conventional infrastructure access point; communication alone is not ranging.",
  "kind": "Peer-to-peer wireless networking protocol",
  "match": [
   "mnml.sensor.wifi_direct",
   "Wi-Fi Direct"
  ],
  "related": [
   "Wi-Fi"
  ]
 },
 {
  "name": "Bluetooth Classic",
  "group": "Radio",
  "capability": "BCM4398 combo radio; Bluetooth enabled; BR/EDR active signal measurements not yet tested",
  "description": "Transmits digitally modulated RF signals using Bluetooth BR/EDR protocols in the 2.4 GHz band.",
  "kind": "BR/EDR RF transceiver/protocol; shared combo radio",
  "match": [
   "mnml.sensor.bluetooth_classic",
   "Bluetooth Classic"
  ]
 },
 {
  "name": "Bluetooth LE",
  "group": "Radio",
  "capability": "427 received advertising events in 20 s; RSSI −101 to −74 dBm; 1M PHY observed; 2M, coded PHY, extended and periodic advertising support reported",
  "description": "Uses Bluetooth Low Energy radio protocols for broadcasts and data exchange. RSSI is a received-power indicator, not an intrinsic measure of distance.",
  "kind": "Low-energy 2.4 GHz RF transceiver/protocol; shared combo radio",
  "match": [
   "mnml.sensor.ble",
   "Bluetooth LE"
  ]
 },
 {
  "name": "Cellular Modem",
  "group": "Radio",
  "capability": "Fresh modem refresh: 12 LTE observations; RSRP −129 to −93 dBm, RSRQ −20 to −9 dB where valid, RSSNR −12 to +4 dB; EARFCN and timing advance fields present; NR unobserved",
  "description": "Modulates and demodulates cellular radio signals. Reference-signal power, quality and signal-to-interference-plus-noise ratio characterize radio-link conditions, not position by themselves.",
  "kind": "Multiband cellular RF transceiver",
  "match": [
   "mnml.sensor.cellular",
   "Cellular Modem"
  ]
 },
 {
  "name": "NFC",
  "group": "Radio",
  "capability": "NFC enabled; foreground reader-mode registration completed without error; no presented tag, no detection or range measurement",
  "description": "Communicates through near-field inductive electromagnetic coupling; compatible tags may carry sensor data. Data transfer is not calibrated magnetic-field measurement.",
  "kind": "Near-field inductive RF interface; exact silicon variant unverified",
  "match": [
   "mnml.sensor.nfc",
   "NFC"
  ]
 },
 {
  "name": "NFC Secure Element",
  "group": "Radio",
  "capability": "Protected cryptographic operations and secure transactions",
  "description": "Isolates sensitive keys and authorized cryptographic computations from general application execution.",
  "kind": "Secure cryptographic integrated circuit",
  "match": null
 },
 {
  "name": "USB Host",
  "group": "System",
  "capability": "Wired peripheral enumeration and communication",
  "description": "Initiates and controls USB bus transactions with compatible peripherals, which can include external measurement devices.",
  "kind": "Wired digital interface; host role",
  "match": [
   "mnml.sensor.usb_host",
   "USB Host"
  ]
 },
 {
  "name": "USB Accessory",
  "group": "System",
  "capability": "Wired communication with an external USB host accessory",
  "description": "Operates as a USB peripheral while a compatible accessory controls the bus.",
  "kind": "Wired digital interface; accessory mode",
  "match": [
   "mnml.sensor.usb_accessory",
   "USB Accessory"
  ]
 },
 {
  "name": "Dynamic Head Tracker",
  "group": "Orientation",
  "capability": "External head-motion/attitude stream; attachment required",
  "description": "Exposes measurements from compatible head-tracking hardware; the interface itself neither measures head pose nor proves that hardware is attached.",
  "kind": "Dynamic external sensor interface",
  "match": null
 },
 {
  "name": "Hardware Keys",
  "group": "Contact",
  "capability": "Discrete key-state events",
  "description": "Converts operation of a physical control into a discrete electrical input event; it does not report continuous applied force.",
  "kind": "Electromechanical input switch; exact mechanism unverified",
  "match": [
   "mnml.sensor.hardware_keys",
   "Hardware Keys"
  ]
 },
 {
  "name": "CS40L26 Haptic Actuator",
  "group": "Actuators",
  "capability": "Mechanical excitation via haptic subsystem",
  "description": "A driver supplies controlled electrical excitation to a linear resonant actuator, which converts electrical energy into oscillatory mechanical motion. The CS40L26 identifies the driver IC, not the motor part number.",
  "kind": "Closed-loop LRA driver IC and associated actuator",
  "match": [
   "mnml.sensor.haptic_response",
   "Haptic response"
  ]
 },
 {
  "name": "Earpiece Speaker",
  "group": "Actuators",
  "capability": "Acoustic output; calibrated pressure output unverified",
  "description": "Converts an electrical waveform into mechanical oscillation of an acoustic radiator, producing pressure variations in a surrounding medium.",
  "kind": "Electroacoustic output transducer; exact architecture unverified",
  "match": null
 },
 {
  "name": "Bottom Speaker",
  "group": "Actuators",
  "capability": "Acoustic output; calibrated pressure output unverified",
  "description": "Converts an electrical waveform into mechanical oscillation of an acoustic radiator, producing pressure variations in a surrounding medium.",
  "kind": "Electroacoustic output transducer; exact architecture unverified",
  "match": null
 },
 {
  "name": "LED Flashlight",
  "group": "Actuators",
  "capability": "Optical output; calibrated radiant/luminous flux unverified",
  "description": "Converts electrical excitation into photons through semiconductor electroluminescence. Optical intensity and spectrum depend on drive and temperature.",
  "kind": "Semiconductor LED emitter",
  "match": [
   "mnml.sensor.flashlight",
   "LED Flashlight"
  ]
 },
 {
  "name": "OLED Display",
  "group": "Actuators",
  "capability": "Addressable optical emission; calibrated luminance unverified",
  "description": "Uses organic electroluminescent materials to emit light from individually addressable display elements. Luminance (cd/m²), spectrum and temporal modulation depend on drive and calibration.",
  "kind": "Organic electroluminescent emissive display",
  "match": [
   "mnml.sensor.display_timing",
   "Display timing"
  ]
 },
 {
  "name": "CPU Thermal Controls",
  "group": "System",
  "capability": "Processor throttling state; not a temperature measurement",
  "description": "Adjusts processor performance or power in response to thermal-management policy; controls are outputs rather than physical measurement sensors.",
  "kind": "Thermal feedback control; CPU frequency/power constraints",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "GPU Thermal Controls",
  "group": "System",
  "capability": "Graphics throttling state; not a temperature measurement",
  "description": "Adjusts graphics-processing performance or power according to thermal-management constraints.",
  "kind": "Thermal feedback control; GPU frequency/power constraints",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "TPU Cooling Control",
  "group": "System",
  "capability": "Accelerator mitigation state; not temperature",
  "description": "Applies thermal-management constraints to accelerator operation; the control does not measure heat or temperature itself.",
  "kind": "Accelerator thermal mitigation control",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "GXP Cooling Control",
  "group": "System",
  "capability": "Accelerator mitigation state; not temperature",
  "description": "Applies thermal-management constraints to a platform-specific processing subsystem; exact mechanism is implementation-specific.",
  "kind": "Accelerator thermal mitigation control",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "USB-C Cooling Control",
  "group": "System",
  "capability": "USB port mitigation state; not temperature",
  "description": "Restricts supported port operation or power delivery in response to thermal protection criteria.",
  "kind": "USB connector/power thermal mitigation control",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "Charger Cooling Control",
  "group": "System",
  "capability": "Charging mitigation state; not temperature",
  "description": "Restricts electrical charging operation in response to thermal protection criteria.",
  "kind": "Charging thermal mitigation control",
  "match": null,
  "streamPrefix": "mnml.sensor.thermal_"
 },
 {
  "name": "PCA9468 Direct Charger",
  "group": "Electrical",
  "capability": "Bound I²C device 11-0057; chip-level ADC channels VOUT, VIN, VBAT, ICHG, IIN, die temperature, NTC",
  "description": "A switched-capacitor power converter transfers charge between capacitors to regulate battery charging. Integrated ADCs monitor electrical and thermal quantities; actual app-readable channels are unverified.",
  "kind": "Switched-capacitor direct charger with ADC telemetry",
  "match": null,
  "related": [
   "Battery Voltage",
   "Battery Current"
  ],
  "streamPrefix": "mnml.sensor.charging_state"
 },
 {
  "name": "P9221 Wireless Power Receiver",
  "group": "Electrical",
  "capability": "Bound I²C device 9-003c; receiver family supports alignment and power telemetry",
  "description": "Rectifies inductively coupled AC energy into regulated DC power and monitors receiver operating conditions. Alignment information describes coupling, not a calibrated distance.",
  "kind": "Inductive wireless-power receiver IC; exact P9221 suffix unverified",
  "match": null,
  "related": [
   "Battery Voltage",
   "Battery Current"
  ],
  "streamPrefix": "mnml.sensor.charging_state"
 },
 {
  "name": "CS35L41 Smart Speaker Amplifier",
  "group": "Actuators",
  "capability": "Shiba-specific and loaded driver; chip-level speaker voltage/current feedback",
  "description": "A boosted class-D amplifier uses switched output stages and digital signal processing to drive an acoustic transducer. Electrical feedback can support load-impedance and protection estimates; no public sensor stream established.",
  "kind": "Class-D audio power amplifier with DSP and voltage/current sensing",
  "match": null
 },
 {
  "name": "S2MPG14 Power Management",
  "group": "Electrical",
  "capability": "Bound I²C PMIC 7-001f; powermeter module loaded",
  "description": "A power-management integrated circuit regulates supply rails and may monitor rail electrical consumption. Driver presence is not proof of accessible per-rail measurements.",
  "kind": "PMIC with power-meter driver support",
  "match": null
 },
 {
  "name": "S2MPG15 Power Management",
  "group": "Electrical",
  "capability": "Bound I²C PMIC 8-002f; powermeter and thermal modules loaded",
  "description": "A power-management integrated circuit regulates supply rails and supports electrical or thermal monitoring where implemented. Rail mapping and measurement access remain unverified.",
  "kind": "PMIC with power-meter and thermal driver support",
  "match": null
 },
 {
  "name": "Goodix Touch Heatmap",
  "group": "Contact",
  "capability": "Touch heatmap and Google touch interface kernel modules loaded; raw matrix access unverified",
  "description": "A capacitive touch matrix estimates electrode coupling changes over a two-dimensional array. Raw electrode values are distinct from reconstructed contact coordinates.",
  "kind": "Capacitive electrode-grid diagnostic capability; driver-level evidence only",
  "match": null,
  "related": [
   "Goodix Touchscreen",
   "Touch Major Axis",
   "Touch Minor Axis",
   "Touch Pressure"
  ]
 },
 {
  "name": "Google AoC Sensor/Audio Subsystem",
  "group": "System",
  "capability": "Exact-build aoc.bin extracted; USF driver logs and 20 embedded Xtensa ELFs identified; AArch64 USF/HAL analyzed",
  "description": "A low-power coprocessor and interprocessor interfaces collect and process audio and sensor data. It is a computational and transport subsystem, not an independent transducer.",
  "kind": "Always-on sensor/audio processing and transport subsystem",
  "match": null
 }
];
function sensorGroup(s){
 if(typeof s.type==="string"&&s.type.startsWith("mnml.sensor.")){
  const key=s.type.slice(12);
  if(key.startsWith("gnss_"))return "GNSS";
  if(["display_timing","flashlight","haptic_response"].includes(key))return "Actuators";
  if(key==="charging_state")return "Electrical";
  if(key.startsWith("microphone"))return "Acoustics";
  if(key.startsWith("camera_")||key==="ois_displacement"||key.startsWith("face_geometry_"))return "Imaging";
  if(key==="scene_flicker"||key==="raw_optical_sample")return "Optics";
  if(key==="fingerprint_readiness"||key==="fingerprint_acquisition"||key==="biometric_check")return "Contact";
  if(key.startsWith("touch_")||key==="hardware_keys")return "Contact";
  if(key.startsWith("thermal_"))return "Thermal";
  if(["ble","cellular","nfc","bluetooth_classic"].includes(key)||key.startsWith("wifi_"))return "Radio";
 }
 return Object.hasOwn(sensorDomainTypes,s.type)?sensorDomainTypes[s.type]:"System";
}
function sensorReferenceProfile(){
 return window.PeaNative?.sensorResearchProfile?.()==="shiba"?hardwareResearch:[];
}
function unmatchedSensorReferences(list,profile=sensorReferenceProfile()){
 const keys=new Set(list.map(s=>JSON.stringify([s.type,s.name])));
 return profile.filter(r=>!r.match||!keys.has(JSON.stringify(r.match)));
}

function matchedSensorReference(s,profile=sensorReferenceProfile()){
 return profile.find(r=>r.match&&r.match[0]===s.type&&r.match[1]===s.name)||null;
}
function relatedSensorRows(r,rows,profile=sensorReferenceProfile()){
 const refs=profile.filter(x=>(r.related||[]).includes(x.name)&&x.match);
 return rows.filter(row=>refs.some(x=>x.match[0]===row.s.type&&x.match[1]===row.s.name)||r.streamPrefix&&row.s.type.startsWith(r.streamPrefix)||(r.relatedPrefixes||[]).some(p=>row.s.type.startsWith(p)));
}
