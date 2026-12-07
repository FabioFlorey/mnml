package local.pea.preview;

import android.webkit.WebView;

/**
 * Motion acquisition for games, RSS, cards and battery. Admission and dispatch remain owned by the
 * originating Activity bridge.
 */
final class MotionBridge {
  interface Host {
    boolean admitted();

    void dispatch(Runnable operation);

    boolean resumed();

    String path();

    WebView web();

    boolean onPage(String path);

    boolean rssReaderPage();

    boolean tetrisPath();

    boolean tetrisPage();

    DiceShake shake();

    TetrisTilt tilt();

    int displayRotation();
  }

  private final WebView owner;
  private final Host host;
  private int cardToken;
  private boolean cardEnabled;
  private long lastHaptic;

  MotionBridge(WebView owner, Host host) {
    this.owner = owner;
    this.host = host;
  }

  boolean diceShakeAvailable() {
    return host.admitted()
        && "/games/chance/".equals(host.path())
        && host.shake() != null
        && host.shake().available();
  }

  void setDiceShake(boolean enabled, int token) {
    host.dispatch(
        () -> {
          if (host.shake() == null || !"/games/chance/".equals(host.path())) return;
          host.shake().stop();
          if (!enabled || !host.resumed() || !host.onPage("/games/chance/")) return;
          boolean ok =
              host.shake()
                  .start(
                      (strength, x, y, z) -> {
                        if (!host.resumed() || !host.onPage("/games/chance/")) {
                          host.shake().stop();
                          return;
                        }
                        host.web()
                            .evaluateJavascript(
                                "window.peaDiceShake&&window.peaDiceShake("
                                    + token
                                    + ","
                                    + strength
                                    + ","
                                    + x
                                    + ","
                                    + y
                                    + ","
                                    + z
                                    + ")",
                                null);
                      });
          if (!ok && host.onPage("/games/chance/"))
            host.web()
                .evaluateJavascript(
                    "window.peaDiceShakeUnavailable&&window.peaDiceShakeUnavailable(" + token + ")",
                    null);
        });
  }

  void setRssShake(boolean enabled, int token) {
    host.dispatch(
        () -> {
          if (host.shake() == null || !host.rssReaderPage()) return;
          host.shake().stop();
          if (!enabled || !host.resumed()) return;
          host.shake()
              .start(
                  (strength, x, y, z) -> {
                    if (!host.resumed() || !host.rssReaderPage()) {
                      host.shake().stop();
                      return;
                    }
                    host.web()
                        .evaluateJavascript(
                            "window.peaRssShake&&window.peaRssShake("
                                + token
                                + ","
                                + strength
                                + ")",
                            null);
                  });
        });
  }

  void setDiceTilt(boolean enabled, int token, boolean absolute) {
    host.dispatch(
        () -> {
          if (host.tilt() == null || !"/games/chance/".equals(host.path())) return;
          host.tilt().stop();
          if (!enabled || !host.resumed() || !host.onPage("/games/chance/")) return;
          host.tilt()
              .start(
                  (roll, pitch) -> {
                    if (!host.resumed() || !host.onPage("/games/chance/")) {
                      host.tilt().stop();
                      return;
                    }
                    host.web()
                        .evaluateJavascript(
                            "window.peaDiceTilt&&window.peaDiceTilt("
                                + token
                                + ","
                                + roll
                                + ","
                                + pitch
                                + ")",
                            null);
                  },
                  absolute);
        });
  }

  void setCardTilt(boolean enabled, int token) {
    host.dispatch(
        () -> {
          if (owner != host.web() || host.tilt() == null || !host.onPage("/codes/")) return;
          cardToken = token;
          cardEnabled = enabled && host.resumed();
          host.tilt().stop();
          if (!enabled || !host.resumed()) return;
          boolean ok =
              host.tilt()
                  .startPose(
                      (x, y, z) -> {
                        if (owner != host.web() || !host.resumed() || !host.onPage("/codes/")) {
                          host.tilt().stop();
                          return;
                        }
                        int rotation = host.displayRotation();
                        owner.evaluateJavascript(
                            "window.peaCardTilt&&window.peaCardTilt("
                                + token
                                + ","
                                + x
                                + ","
                                + y
                                + ","
                                + z
                                + ","
                                + rotation
                                + ")",
                            null);
                      });
          if (!ok)
            owner.evaluateJavascript(
                "window.peaCardTiltUnavailable&&window.peaCardTiltUnavailable(" + token + ")",
                null);
        });
  }

  void cardHaptic(int token) {
    host.dispatch(
        () -> {
          long now = android.os.SystemClock.elapsedRealtime();
          if (cardEnabled
              && token == cardToken
              && owner == host.web()
              && host.resumed()
              && host.onPage("/codes/")
              && now - lastHaptic >= 250) {
            lastHaptic = now;
            owner.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK);
          }
        });
  }

  String batteryReading() {
    if (owner != host.web() || !host.resumed() || !"/device/".equals(host.path())) return "null";
    try {
      return AndroidSystem.batteryJson();
    } catch (RuntimeException e) {
      return "null";
    }
  }

  void setBatteryMotion(boolean enabled, int token) {
    host.dispatch(
        () -> {
          if (owner != host.web()
              || host.tilt() == null
              || host.shake() == null
              || !host.onPage("/device/")) return;
          host.tilt().stop();
          host.shake().stop();
          if (!enabled || !host.resumed()) return;
          host.tilt()
              .startPose(
                  (x, y, z) -> {
                    if (owner != host.web() || !host.resumed() || !host.onPage("/device/")) {
                      host.tilt().stop();
                      return;
                    }
                    owner.evaluateJavascript(
                        "window.peaBatteryPose&&window.peaBatteryPose("
                            + token
                            + ","
                            + x
                            + ","
                            + y
                            + ","
                            + z
                            + ")",
                        null);
                  });
          host.shake()
              .start(
                  (strength, x, y, z) -> {
                    if (owner != host.web() || !host.resumed() || !host.onPage("/device/")) {
                      host.shake().stop();
                      return;
                    }
                    // ShakeDetector uses screen-down Y; the model uses +Y up.
                    owner.evaluateJavascript(
                        "window.peaBatteryShake&&window.peaBatteryShake("
                            + token
                            + ","
                            + strength
                            + ","
                            + x
                            + ","
                            + (-y)
                            + ","
                            + z
                            + ")",
                        null);
                  });
        });
  }

  boolean tetrisTiltAvailable() {
    return host.admitted() && host.tetrisPath() && host.tilt() != null && host.tilt().available();
  }

  void setTetrisTilt(boolean enabled, int token) {
    host.dispatch(
        () -> {
          if (host.tilt() == null) return;
          host.tilt().stop();
          if (!enabled || !host.resumed() || !host.tetrisPage()) return;
          boolean ok =
              host.tilt()
                  .start(
                      (roll, pitch) -> {
                        if (!host.resumed() || !host.tetrisPage()) {
                          host.tilt().stop();
                          return;
                        }
                        host.web()
                            .evaluateJavascript(
                                "window.peaTetrisTilt&&window.peaTetrisTilt("
                                    + token
                                    + ","
                                    + roll
                                    + ","
                                    + pitch
                                    + ")",
                                null);
                      });
          if (!ok && host.tetrisPage())
            host.web()
                .evaluateJavascript(
                    "window.peaTetrisTiltUnavailable&&window.peaTetrisTiltUnavailable("
                        + token
                        + ")",
                    null);
        });
  }
}
