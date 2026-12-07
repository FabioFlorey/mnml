import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {auditFixture} from "./browser-fixture.mjs";

const output = await fs.mkdtemp(path.join(os.tmpdir(), "mnml-media-density-"));
let fixture;
try {
  fixture = await auditFixture("", output);
  const {ev, go, until, send, sleep} = fixture;
  await go("/media/#images");
  assert.equal(await ev(`(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 640; canvas.height = 480;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#7095b0"; ctx.fillRect(0,0,640,480);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,"image/png"));
    return MediaImports.image(new File([blob],"fixture.png",{type:"image/png"}));
  })()`), true);
  const videoFile = path.join(output,"fixture.mp4");
  execFileSync("ffmpeg", ["-nostdin","-hide_banner","-loglevel","error",
    "-f","lavfi","-i","color=c=blue:s=96x64:r=10:d=2",
    "-c:v","libx264","-pix_fmt","yuv420p","-threads","1",videoFile]);
  const video = (await fs.readFile(videoFile)).toString("base64");

  for (const prefix of ["","video-"]) {
    if (prefix) {
      await ev("location.hash='video'");
      await until("!document.querySelector('#video').hidden","Video view");
      assert.equal(await ev(`MediaImports.video(new File([
        Uint8Array.from(atob(${JSON.stringify(video)}),c=>c.charCodeAt(0))
      ],"fixture.mp4",{type:"video/mp4"}),true)`),true);
    }
    const id = name => "#"+prefix+name;
    const click = selector => ev(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await click(prefix ? "#video-filters-tab" : "#tool-filters");
    await until(`!document.querySelector(${JSON.stringify(id("filters-options"))}).hidden`,"Filter editor");
    await click(id("filter-list")+" [data-preset=portra400]");
    assert.equal(await ev(`document.querySelector(${JSON.stringify(id("filter-strength"))}).getAttribute("aria-label")`),"Strength · Portra 400");
    const favorite = id("filter-favorite");
    // Toggling favorites changes only intentional user preferences.
    const before = await ev(`document.querySelector(${JSON.stringify(favorite)}).getAttribute("aria-pressed")`);
    await click(favorite);
    assert.notEqual(await ev(`document.querySelector(${JSON.stringify(favorite)}).getAttribute("aria-pressed")`),before);
    await click(favorite);
    await click(id("filter-categories")+" [data-category=Portrait]");
    assert.equal(await ev(`document.querySelector(${JSON.stringify(id("filter-strength"))}).previousElementSibling.textContent`),"Portra 400");
    await ev(`(() => {
      const field = document.querySelector(${JSON.stringify(id("filter-strength"))});
      field.value = "42"; field.dispatchEvent(new Event("input",{bubbles:true}));
    })()`);
    assert.equal(await ev(`document.querySelector(${JSON.stringify(id("filter-number"))}).textContent`),"42%");
    // Keyboard context help remains available even when the chosen preset
    // is not present in the filtered gallery.
    await ev(`document.querySelector(${JSON.stringify(favorite)}).dispatchEvent(
        new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true}))`);
    await until("document.querySelector('#app-icon-help')?.open","Filter help");
    assert.match(await ev("document.querySelector('#app-icon-help').textContent"),/Soft warm portrait negative/);
    await ev("peaBack()");
    await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
    const point=await ev(`(() => {
      const rect=document.querySelector(${JSON.stringify(favorite)}).getBoundingClientRect();
      return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};
    })()`);
    const favoriteBeforeHold=await ev(`document.querySelector(${JSON.stringify(favorite)}).getAttribute("aria-pressed")`);
    await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
    await sleep(650);
    await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await until("document.querySelector('#app-icon-help')?.open","Touch hold help");
    assert.match(await ev("document.querySelector('#app-icon-help').textContent"),/Soft warm portrait negative/);
    assert.equal(await ev(`document.querySelector(${JSON.stringify(favorite)}).getAttribute("aria-pressed")`),favoriteBeforeHold);
    await ev("peaBack()");
    await click(id("filter-categories")+" [data-category=All]");
    const measurements=[];
    for (const [width,height] of [[320,480],[393,873],[740,393],[1280,900]]) {
      await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
      await sleep(120);
      const geometry=await ev(`(() => {
        const panel=document.querySelector(${JSON.stringify(id("filters-options"))});
        const row=panel.querySelector(".filter-controls");
        const r=n=>n.getBoundingClientRect();
        const bounds=r(row), range=r(row.querySelector("input"));
        const buttons=[...row.querySelectorAll("button")].map(r);
        const gallery=panel.querySelector(".filter-strip");
        const stage=document.querySelector(${JSON.stringify(prefix?"#video .media-stage":"#images .media-stage")});
        const enclosing=document.querySelector(${JSON.stringify(prefix?"#video-editor":"#image-tools")});
        return {height:bounds.height,rangeWidth:range.width,rangeHeight:range.height,
          buttons:buttons.map(b=>[b.width,b.height,b.top,b.bottom]),
          rowTop:bounds.top,rowBottom:bounds.bottom,editorBottom:r(enclosing).bottom,
          rowRight:bounds.right,overflow:row.scrollWidth>row.clientWidth+1,
          stage:r(stage).height,gallery:r(gallery).height,
          separator:getComputedStyle(panel.querySelector(".filter-categories")).boxShadow,
          descriptions:panel.querySelectorAll(".filter-info,[id$='filter-description']").length};
      })()`);
      assert.ok(geometry.height<=46 && geometry.rangeWidth>=44 &&
        geometry.rangeHeight>=44 && !geometry.overflow &&
        geometry.stage>0 && geometry.gallery>0 &&
        geometry.rowBottom<=geometry.editorBottom+1 &&
        geometry.buttons.every(([w,h,top,bottom])=>w>=44 && h>=44 &&
          top>=geometry.rowTop-1 && bottom<=geometry.rowBottom+1),
        JSON.stringify({prefix,width,height,geometry}));
      assert.equal(geometry.descriptions,0);
      assert.match(geometry.separator,/inset/);
      measurements.push({width,height,row:geometry.height,slider:Math.round(geometry.rangeWidth),stage:Math.round(geometry.stage)});
    }
    console.log("PASS: "+(prefix?"video":"image")+" compact filters "+JSON.stringify(measurements));
    await click(id("filter-apply"));
    const originalSelected = `document.querySelector(${JSON.stringify(id("filter-list")+" [data-preset=original]")}).getAttribute("aria-pressed")==="true"`;
    await until(originalSelected,"Applied grade reset");
    assert.equal(await ev(`document.querySelector(${JSON.stringify(id("filter-strength"))}).disabled`),true);
    if (!prefix) assert.equal(await ev("MediaUnsaved.image()"),true);
    else assert.equal(await ev("MediaUnsaved.video()"),true);
  }
  assert.deepEqual(fixture.errors,[]);
  assert.deepEqual(fixture.outside,[]);
  console.log("PASS: favorite toggle, category navigation, accessible help, strength, real image and video Apply");
} finally {
  await fixture?.close();
  await fs.rm(output,{recursive:true,force:true});
}
