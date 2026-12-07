package local.pea.preview;

/** Sensor selection for an instrument. The bridge owns session admission. */
final class InstrumentSensorPlan {
  private InstrumentSensorPlan() {}

  static int[] select(MonitorSensors monitorSensors, String tool) {
    int[] types;
    switch (tool) {
      case "compass":
        {
          int rotation =
              monitorSensors.firstAvailable(
                  android.hardware.Sensor.TYPE_ROTATION_VECTOR,
                  android.hardware.Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR);
          types =
              rotation >= 0
                  ? new int[] {rotation}
                  : new int[] {
                    monitorSensors.firstAvailable(
                        android.hardware.Sensor.TYPE_GRAVITY,
                        android.hardware.Sensor.TYPE_ACCELEROMETER),
                    android.hardware.Sensor.TYPE_MAGNETIC_FIELD
                  };
          break;
        }
      case "magnetic":
        {
          int absolute =
              monitorSensors.firstAvailable(
                  android.hardware.Sensor.TYPE_ROTATION_VECTOR,
                  android.hardware.Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR);
          types =
              new int[] {
                android.hardware.Sensor.TYPE_MAGNETIC_FIELD,
                absolute,
                android.hardware.Sensor.TYPE_GAME_ROTATION_VECTOR
              };
          break;
        }
      case "magnetic_ac":
      case "magnetic_finder":
        types = new int[] {android.hardware.Sensor.TYPE_MAGNETIC_FIELD};
        break;
      case "level_absolute":
        types =
            new int[] {
              monitorSensors.firstAvailable(
                  android.hardware.Sensor.TYPE_GRAVITY, android.hardware.Sensor.TYPE_ACCELEROMETER)
            };
        break;
      case "level":
        types =
            new int[] {
              monitorSensors.firstAvailable(
                  android.hardware.Sensor.TYPE_GRAVITY, android.hardware.Sensor.TYPE_ACCELEROMETER),
              android.hardware.Sensor.TYPE_GYROSCOPE
            };
        break;
      case "orientation":
        types =
            new int[] {
              monitorSensors.firstAvailable(
                  android.hardware.Sensor.TYPE_ROTATION_VECTOR,
                  android.hardware.Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR,
                  android.hardware.Sensor.TYPE_GAME_ROTATION_VECTOR)
            };
        break;
      case "altitude":
        types = new int[] {android.hardware.Sensor.TYPE_PRESSURE};
        break;
      case "vibration":
        types = new int[] {android.hardware.Sensor.TYPE_LINEAR_ACCELERATION};
        break;
      case "motion_acceleration":
        types =
            new int[] {
              android.hardware.Sensor.TYPE_ACCELEROMETER,
              android.hardware.Sensor.TYPE_LINEAR_ACCELERATION
            };
        break;
      case "motion_rotation":
        types =
            new int[] {
              android.hardware.Sensor.TYPE_GYROSCOPE,
              android.hardware.Sensor.TYPE_GYROSCOPE_UNCALIBRATED
            };
        break;
      case "motion":
        types =
            new int[] {
              android.hardware.Sensor.TYPE_ACCELEROMETER,
              android.hardware.Sensor.TYPE_LINEAR_ACCELERATION,
              android.hardware.Sensor.TYPE_GYROSCOPE,
              android.hardware.Sensor.TYPE_GYROSCOPE_UNCALIBRATED
            };
        break;
      case "environment_light":
        types = new int[] {android.hardware.Sensor.TYPE_LIGHT};
        break;
      case "environment_proximity":
        types = new int[] {android.hardware.Sensor.TYPE_PROXIMITY};
        break;
      case "environment_temperature":
        types = new int[] {android.hardware.Sensor.TYPE_AMBIENT_TEMPERATURE};
        break;
      case "environment_humidity":
        types = new int[] {android.hardware.Sensor.TYPE_RELATIVE_HUMIDITY};
        break;
      case "environment":
        types =
            new int[] {
              android.hardware.Sensor.TYPE_LIGHT,
              android.hardware.Sensor.TYPE_PROXIMITY,
              android.hardware.Sensor.TYPE_AMBIENT_TEMPERATURE,
              android.hardware.Sensor.TYPE_RELATIVE_HUMIDITY
            };
        break;
      case "activity":
        types =
            new int[] {
              android.hardware.Sensor.TYPE_STEP_COUNTER,
              android.hardware.Sensor.TYPE_STEP_DETECTOR,
              android.hardware.Sensor.TYPE_SIGNIFICANT_MOTION
            };
        break;
      default:
        return null;
    }
    if ("magnetic".equals(tool)
        || "magnetic_finder".equals(tool)
        || "magnetic_ac".equals(tool)
        || tool.startsWith("motion")
        || "vibration".equals(tool)
        || tool.startsWith("environment_")
        || "activity".equals(tool)) {
      int gravity =
          monitorSensors.firstAvailable(
              android.hardware.Sensor.TYPE_GRAVITY, android.hardware.Sensor.TYPE_ACCELEROMETER);
      if (gravity >= 0 && !java.util.Arrays.stream(types).anyMatch(t -> t == gravity)) {
        types = java.util.Arrays.copyOf(types, types.length + 1);
        types[types.length - 1] = gravity;
      }
    }
    return types;
  }
}
