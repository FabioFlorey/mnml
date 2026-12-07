"use strict";
const assert = require("node:assert/strict");
const {create, normalize, LIMIT, FLAT} = require("../apps/codes/card-motion.js");
let queue = new Map(), seq = 0, now = 0;
global.requestAnimationFrame = fn => {queue.set(++seq,fn);return seq;};
global.cancelAnimationFrame = id => queue.delete(id);
const poses = [];
let snaps = 0;
const motion = create(p => {
  assert.ok(p.every(Number.isFinite));
  assert.ok(Math.hypot(p[0],p[1]) <= LIMIT+1e-10);
  assert.ok(Math.abs(Math.hypot(...p)-1)<1e-10);
  poses.push(p.slice());
},()=>snaps++);
function tick(ms) {
  now += ms;
  const jobs = [...queue.values()];
  queue.clear();
  assert.ok(jobs.length<=1);
  jobs.forEach(fn=>fn(now));
}
function settle(ms) {
  for(let i=0;i<300&&queue.size;i++)tick(ms);
  assert.equal(queue.size,0);
}
motion.set(normalize(.18,0));
settle(16.7);
assert.deepEqual(motion.pose, normalize(.18,0));
assert.ok(poses.some(p=>p[0]>.18001),"underdamped response overshoots");
motion.set(normalize(.18,0));
assert.equal(queue.size,0,"identical sensor reading does not restart frames");
motion.catch();
motion.throwFlat(4,2,true);
assert.equal(motion.throwing,true);
settle(50);
assert.deepEqual(motion.pose, FLAT);
assert.equal(snaps,1);
assert.equal(motion.throwing,false);
motion.throwFlat(40,40,true);
tick(16);
motion.stop();
assert.equal(queue.size,0);
motion.reset();
assert.deepEqual(motion.pose,FLAT);
motion.set(normalize(-.2,.1));
settle(8.33);
assert.equal(snaps,1,"cancelled throw cannot trigger feedback");
console.log("PASS: fixed envelope, unit vectors, overshoot, slow-frame stability, single RAF, catch, bounded throw, once-only feedback and teardown");
