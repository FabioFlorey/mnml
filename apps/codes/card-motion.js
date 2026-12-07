"use strict";

// Pure two-axis spring. The unit gravity vector and original 18-degree
// envelope are preserved. Substeps keep integration stable after a slow frame.
const CardMotion = (() => {
  const LIMIT = Math.sin(18 * Math.PI / 180);
  const FLAT = Object.freeze([0, 0, 1]);
  const K = 180, C = 22, EPS = .001, STEP = 1 / 120, MAX_SPEED = 5;

  function normalize(x, y) {
    const magnitude = Math.hypot(x, y);
    const length = Math.min(LIMIT, magnitude);
    const scale = magnitude ? length / magnitude : 0;
    return [x * scale, y * scale, Math.sqrt(1 - length * length)];
  }

  function create(draw, settled = () => {}) {
    let pose = FLAT.slice(), target = FLAT.slice();
    let vx = 0, vy = 0, frame = 0, last = null, feedback = false, throwing = false;

    function stop() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      last = null;
      vx = vy = 0;
      feedback = false;
      throwing = false;
    }

    function reset() {
      stop();
      pose = target = FLAT.slice();
      draw(pose);
    }

    function advance(now) {
      frame = 0;
      const elapsed = last === null ? 1 / 60 : Math.min(.05, Math.max(0, (now - last) / 1000));
      last = now;
      const count = Math.max(1, Math.ceil(elapsed / STEP));
      const dt = elapsed / count;
      for (let i = 0; i < count; i++) {
        vx += (-K * (pose[0] - target[0]) - C * vx) * dt;
        vy += (-K * (pose[1] - target[1]) - C * vy) * dt;
        const x = pose[0] + vx * dt, y = pose[1] + vy * dt;
        pose = normalize(x, y);
        if (Math.hypot(x, y) > LIMIT) {
          // Remove outward radial momentum at the physical stop.
          const outward = (vx * pose[0] + vy * pose[1]) / (LIMIT * LIMIT);
          if (outward > 0) {
            vx -= outward * pose[0];
            vy -= outward * pose[1];
          }
        }
      }
      const close = Math.hypot(pose[0] - target[0], pose[1] - target[1]) < EPS &&
        Math.hypot(vx, vy) < EPS;
      if (close) {
        const snap = feedback;
        stop();
        pose = target.slice();
        draw(pose);
        if (snap) settled();
      } else {
        draw(pose);
        frame = requestAnimationFrame(advance);
      }
    }

    function set(next) {
      if (Math.hypot(target[0] - next[0], target[1] - next[1]) < EPS) return;
      target = next.slice();
      if (!frame) frame = requestAnimationFrame(advance);
    }

    function catchPose() {
      stop();
      target = pose.slice();
    }

    function throwFlat(x, y, haptic) {
      const speed = Math.hypot(x, y);
      const scale = speed > MAX_SPEED ? MAX_SPEED / speed : 1;
      vx = x * scale;
      vy = y * scale;
      target = FLAT.slice();
      feedback = haptic;
      throwing = true;
      if (!frame) frame = requestAnimationFrame(advance);
    }

    return {set, stop, reset, catch: catchPose, throwFlat,
      get pose() { return pose; }, get target() { return target; }, get throwing() { return throwing; }};
  }

  return {create, normalize, LIMIT, FLAT};
})();

if (typeof module !== "undefined") module.exports = CardMotion;
