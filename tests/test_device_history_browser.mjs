import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {auditFixture} from "./browser-fixture.mjs";

const output = await fs.mkdtemp(path.join(os.tmpdir(), "mnml-device-history-"));
let fixture;
try {
  fixture = await auditFixture("", output);
  const {ev, go, until, send, sleep} = fixture;
  await go("/device/");
  await until("!running", "Initial telemetry settled");
  assert.deepEqual(await ev("Object.keys(history).sort()"), ["ping","system"]);
  assert.equal(await ev("history.system.length+history.ping.length"), 0);
  assert.equal(await ev("document.querySelector('#connection-events,#clear-history,[data-network=history]')===null"), true);
  await ev(`(() => {
    window.redraws = [];
    const originalChart = chart;
    chart = (...args) => { redraws.push(args[0]); return originalChart(...args); };
    window.sample = {timestamp:new Date().toISOString(),
      memory:{total:100,available:50},
      cpu:{clusters:[{cores:[0,1],currentKHz:1200000}]}};
    recordSystem(sample);
  })()`);
  assert.deepEqual(await ev("redraws"), []);
  assert.equal(await ev("history.system.length"), 0, "Overview collects no history");
  for (const [section, mode, expected] of [
    ["memory-section", "info", "ram-chart"],
    ["cpu-section", "info", "cpu-chart"],
    ["network-section", "latency", "ping-chart"],
  ]) {
    await ev(`selectNetwork(${JSON.stringify(mode)});selectPanel(${JSON.stringify(section)});`);
    await until("!running", "Telemetry settled");
    await sleep(100);
    await ev("redraws.length=0;recordSystem({...sample,timestamp:new Date().toISOString()})");
    assert.deepEqual(await ev("redraws"), [expected], section+" "+mode);
    if (expected !== "ping-chart") {
      const keys = await ev("Object.keys(history.system.at(-1)).sort()");
      assert.deepEqual(keys, expected === "ram-chart" ? ["ram","t"] : ["cpu","t"]);
    } else {
      assert.equal(await ev("history.system.length"), 0);
    }
    await ev("redraws.length=0");
    await send("Emulation.setDeviceMetricsOverride", {
      width: 410, height: 900, deviceScaleFactor: 1, mobile: true,
    });
    await sleep(120);
    assert.ok((await ev("redraws")).every(id => id === expected));
    await send("Emulation.setDeviceMetricsOverride", {
      width: 393, height: 873, deviceScaleFactor: 1, mobile: true,
    });
    await sleep(100);
    await ev("selectPanel('overview')");
    assert.equal(await ev("history.system.length+history.ping.length"), 0);
    assert.equal(await ev("document.querySelector('#'+\"" + expected + "\").childElementCount"), 0);
  }
  await ev(`selectPanel("network-section");selectNetwork("latency");
    history.ping = Array.from({length:21},(_,i)=>({
      t:Date.now()-(21-i)*1000,state:i===20?"timeout":"reply",
      rttMs:i===20?null:i+1,route:1,
    }));drawActiveHistory()`);
  const stats = await ev(`Object.fromEntries([...document.querySelectorAll(
      '#ping-details>div')].map(row=>[row.querySelector('dt').textContent,
      row.querySelector('dd').textContent]))`);
  assert.equal(stats["Median (p50)"], "10.0 ms");
  assert.equal(stats["p95"], "19.0 ms");
  assert.equal(stats["Average RTT"], "10.5 ms");
  assert.equal(stats["Minimum"], "1.0 ms");
  assert.equal(stats["Maximum"], "20.0 ms");
  assert.equal(stats["Jitter (mean RTT change)"], "1.0 ms");
  assert.equal(stats["Packet loss"], "4.8%");
  await ev("selectNetwork('info')");
  assert.equal(await ev("history.ping.length"), 0);
  await ev("selectPanel('memory-section');recordSystem({...sample,timestamp:new Date().toISOString()})");
  assert.ok(await ev("history.system.length>0"));
  await ev("peaMonitorBackground()");
  assert.equal(await ev("history.system.length+history.ping.length"), 0);
  assert.equal(await ev("document.querySelector('#ram-chart').childElementCount"), 0);
  assert.equal(await ev("localStorage.getItem('phone-monitor-history-v1')"), null);
  assert.deepEqual(fixture.errors, []);
  console.log("PASS: active-view-only live samples, navigation/background cleanup, no archive UI, scoped chart redraws and correct latency statistics");
} finally {
  await fixture?.close();
  await fs.rm(output, {recursive: true, force: true});
}
