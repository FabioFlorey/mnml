// Verify settings navigation and ownership against isolated fixture data.
import assert from "node:assert/strict";
import {auditFixture} from "./browser-fixture.mjs";
const fixture=await auditFixture(`
 window.calls=[];window.PeaNative={meshAllowed:()=>true,meshPrepare:token=>calls.push({kind:"prepare",token}),meshStart:()=>{},meshStop:()=>{},meshCreateGroup:()=>{},meshNfc:()=>{},meshTrustTap:()=>{},meshVisibleRoom:()=>{},meshPrivacy:()=>{},meshNotificationsAllowed:()=>false,meshCapture:()=>{},notificationsReady:()=>true,exactAlarmsReady:()=>true,remindersAllowed:()=>true,requestReminderPermission:()=>{},nfcAvailable:()=>true,readNfc:()=>{},stopNfc:()=>{},monitorToolAllowed:()=>false,monitorActivityAllowed:()=>false,pointsAllowed:()=>true,opticalAllowed:()=>false,acousticAllowed:()=>false,setMonitorSensors:()=>{},setMonitorTool:()=>{},setPointSession:()=>{},setOpticalSession:()=>{},setAcousticSession:()=>{},setDiceShake:()=>{},setDiceTilt:()=>{},setTetrisTilt:()=>{},setRssShake:()=>{},setTheme:()=>{}};
 `);
const {send,ev,until,go,errors,close}=fixture;
try {
  for(const path of ["/device/","/tools/","/points/","/codes/#scan","/codes/#cards","/games/","/games/chance/","/nfc/#read"]) {
    await go(path);
    await until("!!document.getElementById('view-settings')","Settings entry "+path);
    for(const width of [320,393]){
      await send("Emulation.setDeviceMetricsOverride",{width,height:740,deviceScaleFactor:1,mobile:true});
      await ev("window.beforeSettingsURL=location.href;document.getElementById('view-settings').click()");
      await until("ViewSettings.isOpen","Settings open "+path);
      assert.equal(await ev("(()=>{const d=document.getElementById('view-settings-screen'),r=d.getBoundingClientRect();return Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2&&!!d.querySelector('[data-settings-back]')})()"),true,path);
      await ev("document.querySelector('#view-settings-screen [data-settings-back]').click()");
      await until("!ViewSettings.isOpen&&!document.getElementById('view-settings-body').children.length","Settings restored "+path);
      assert.equal(await ev("location.href===beforeSettingsURL"),true,path);
    }
    console.log("Settings screen: "+path);
  }
  await go("/rss/category/?category=Folder");
  await until("!!document.querySelector('button[data-route=\"/rss/settings/\"]')","RSS settings link");
  await ev("document.querySelector('button[data-route=\"/rss/settings/\"]').click()");
  await until("location.pathname==='/rss/settings/'&&document.readyState==='complete'","RSS settings");
  assert.equal(await ev("new URLSearchParams(location.search).get('section')"),"reading");
  assert.equal(await ev("ViewSettings.returnURL()"),"/rss/category/?category=Folder");
  await ev("document.querySelector('[data-settings-back]').click()");
  await until("location.pathname==='/rss/category/'&&document.readyState==='complete'","RSS returned");
  await go("/rss/settings/?return=https%3A%2F%2Fexample.invalid%2F");
  assert.equal(await ev("ViewSettings.returnURL()"),"/rss/");
  await go("/planner/edit/");
  await until("!!document.getElementById('title')&&!!document.getElementById('focus')","Editor controls");
  await ev("window.originalTitle=document.getElementById('title');window.originalFocus=document.getElementById('focus');originalTitle.value='Unsaved settings fixture';originalTitle.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('view-settings').click()");
  await until("ViewSettings.isOpen","Editor settings");
  assert.equal(await ev("document.getElementById('view-settings-screen').contains(originalFocus)"),true);
  await ev("document.querySelector('#view-settings-screen [data-settings-back]').click()");
  await until("!ViewSettings.isOpen&&!document.getElementById('view-settings-body').children.length","Editor restored");
  assert.equal(await ev("document.getElementById('title')===originalTitle&&originalTitle.value==='Unsaved settings fixture'&&document.getElementById('focus')===originalFocus"),true);
  assert.deepEqual(errors,[]);
  console.log("PASS: view settings, viewport geometry, safe return paths and editor draft/control identity");
} finally {await close();}
