"use strict";
const ReminderEditor=(()=>{
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const reminderIcons={"×":["xmark","Close"],"‹":["chevron-left","Previous month"],"›":["chevron-right","Next month"],Cancel:["xmark","Cancel"],"Save reminder":["check","Save reminder"]};
 const btn=(text,fn)=>{const b=el("button",tr(text));b.type="button";b.onclick=fn;if(reminderIcons[text])AppIcons.set(b,...reminderIcons[text]);return b;};
 const dateLabel=d=>new Intl.DateTimeFormat(PeaLanguage.locale(),{weekday:"short",day:"numeric",month:"short",year:"numeric"}).format(d);
 const timeLabel=d=>new Intl.DateTimeFormat(PeaLanguage.locale(),{hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(d);
 const labels={once:"",daily:"Daily",weekly:"Weekly",weekdays:"Selected weekdays",monthly:"Monthly",custom:"Custom interval"};
 const key=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
 function summary(b){
  const box=el("span",undefined,"reminder-summary-text");
  box.append(el("strong",b.title||"Reminder"));
  const d=new Date(b.due*1000),parts=[b.due?dateLabel(d)+" · "+timeLabel(d):"No date"];
  if(b.repeat!=="once")parts.push(b.repeat==="custom"?"Every "+b.minutes+" min":tr(labels[b.repeat]));
  if(!b.enabled)parts.push(tr("Disabled"));
  box.append(el("small",parts.join(" · ")));
  return box;
 }
 function open(block,onSave,onCancel=()=>{}){
  const b=structuredClone(block),initial=new Date((b.due||Math.ceil(Date.now()/60000)*60+300)*1000);
  let finished=false,closing=false;
  const dialog=el("dialog",undefined,"reminder-dialog");
  const form=el("form");form.method="dialog";dialog.append(form);
  const header=el("div",undefined,"reminder-dialog-head");header.append(el("h2",tr("Reminder")),btn("×",()=>cancel()));header.lastChild.setAttribute("aria-label",tr("Close"));form.append(header);
  function field(label,input,container=form){const w=el("label",tr(label),"reminder-field");w.append(input);container.append(w);return input;}
  const title=el("input");title.type="text";title.maxLength=100;title.value=b.title||"";title.placeholder=tr("Reminder title");field("Title",title);
  const description=el("textarea");description.value=b.description||"";description.maxLength=1000;description.rows=2;field("Description (optional)",description);
  const times=el("div",undefined,"reminder-time-row"),date=el("input"),time=el("input");
  date.type="date";date.id="reminder-due-date";date.value=key(initial);
  time.type="time";time.id="reminder-due-time";time.step="60";time.value=String(initial.getHours()).padStart(2,"0")+":"+String(initial.getMinutes()).padStart(2,"0");time.required=true;
  field("Date",date,times);field("Time",time,times);form.append(times);
  // One explicit 24-hour time selector; exact entry is always available.
  time.hidden=true;const timeButton=btn(time.value,()=>openClock());
  timeButton.className="app-selection-button reminder-clock-button";timeButton.setAttribute("aria-haspopup","dialog");time.after(timeButton);
  function showTime(){timeButton.textContent=time.value||"—";timeButton.setAttribute("aria-label",tr("Time")+": "+timeButton.textContent);}
  showTime();AppUI.explain(timeButton,"Time","Choose the local time of day in 24-hour format.");
  function openClock(){
   const picker=el("dialog",undefined,"app-choice-dialog reminder-clock-dialog"),head=el("div",undefined,"app-dialog-head");
   const close=btn("×",()=>picker.close());head.append(el("h2",tr("Time")),close);
   const fields=el("div",undefined,"reminder-clock-fields"),f=el("form");f.append(head,fields);picker.append(f);
   const parts=time.value.split(":").map(Number),pad=n=>String(n).padStart(2,"0");
   function part(name,value,max){
    const wrapper=el("div",undefined,"reminder-clock-part"),label=el("label",tr(name)),input=el("input");
    input.type="number";input.inputMode="numeric";input.min="0";input.max=String(max);input.step="1";input.required=true;input.value=pad(value);input.setAttribute("aria-label",tr(name));
    label.append(input);
    const step=(delta)=>{const n=Number(input.value)+delta;if(Number.isInteger(n)&&n>=0&&n<=max){input.value=pad(n);sync();}};
    const prev=btn("",()=>step(-1)),next=btn("",()=>step(1));AppIcons.set(prev,"chevron-left","Previous preset");AppIcons.set(next,"chevron-right","Next preset");
    const sync=()=>{prev.disabled=Number(input.value)<=0;next.disabled=Number(input.value)>=max;};input.oninput=sync;sync();
    wrapper.append(prev,label,next);fields.append(wrapper);return input;
   }
   const hour=part("Hour (24h)",parts[0],23),minute=part("Minute",parts[1],59);
   const apply=btn("Confirm",()=>{});AppIcons.set(apply,"check","Confirm");apply.type="submit";f.append(apply);
   f.onsubmit=e=>{e.preventDefault();if(!f.checkValidity())return;time.value=pad(hour.valueAsNumber)+":"+pad(minute.valueAsNumber);showTime();picker.close();};
   picker.addEventListener("close",()=>{picker.remove();timeButton.focus({preventScroll:true});},{once:true});AppUI.lightDismiss(picker);document.body.append(picker);picker.showModal();
  }
  function duration(n){if(n%1440===0)return n/1440+" "+tr(n===1440?"day":"days");if(n%60===0)return n/60+" "+tr(n===60?"hour":"hours");return n+" min";}
  function select(values,value){const n=el("select");for(const [v,l] of values){const o=el("option",tr(l));o.value=v;n.append(o);}n.value=value;return n;}
  const repeat=field("Repeat",select([["once","Does not repeat"],["daily","Every day"],["weekly","Every week"],["weekdays","Selected weekdays"],["monthly","Every month"],["custom","Custom interval"]],b.repeat||"once"));repeat.id="reminder-repeat";
  const days=el("div",undefined,"reminder-weekdays");for(const [i,label] of ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].entries()){const w=el("label",undefined,"reminder-weekday"),n=el("input");n.type="checkbox";n.value=i;n.checked=(b.weekdays||[0,1,2,3,4]).includes(i);w.append(n,el("span",tr(label)));n.setAttribute("aria-label",tr(label));days.append(w);}form.append(days);
  const interval=el("input");interval.type="number";interval.min=1;interval.max=525600;interval.value=b.minutes||60;field("Repeat interval",interval);interval.id="reminder-interval";
  const end=field("Ends",select([["never","Never"],["date","On a date"],["count","After occurrences"]],b.end||"never"));end.id="reminder-end";
  const until=el("input");until.type="date";until.value=b.until?key(new Date(b.until*1000)):key(initial);field("End date",until);until.id="reminder-until";
  const count=el("input");count.type="number";count.min=1;count.max=100000;count.value=b.count||10;field("Occurrences",count);count.id="reminder-count";
  const lead=field("Notify",select([[0,"At scheduled time"],[5,"5 minutes before"],[10,"10 minutes before"],[15,"15 minutes before"],[30,"30 minutes before"],[60,"1 hour before"],[1440,"1 day before"]],b.lead||0));lead.id="reminder-lead";
  if(!lead.value){const o=el("option",b.lead+" minutes before");o.value=b.lead;lead.append(o);lead.value=b.lead;}
  const enabled=el("input");enabled.type="checkbox";enabled.checked=!!b.enabled;field("Enabled",enabled).parentElement.classList.add("reminder-enable");enabled.id="reminder-enabled";enabled.parentElement.append(el("span",undefined,"notes-switch"));AppUI.explain(enabled,"Enabled","Enable or disable this reminder without deleting it.");
  function conditional(){const recurring=repeat.value!=="once";days.hidden=repeat.value!=="weekdays";interval.parentElement.hidden=repeat.value!=="custom";end.parentElement.hidden=!recurring;until.parentElement.hidden=!recurring||end.value!=="date";count.parentElement.hidden=!recurring||end.value!=="count";}
  repeat.onchange=end.onchange=conditional;conditional();
  AppUI.bounded(interval,{title:"Repeat interval",presets:[1,5,10,15,30,60,120,360,720,1440,10080,43200,525600],format:duration,unit:"min",help:"Repeat after this elapsed duration, rather than at a fixed calendar time."});
  AppUI.bounded(count,{title:"Occurrences",presets:[1,2,3,5,10,20,50,100,500,1000,10000,100000],format:String,unit:"occurrences",help:"Stop after this many occurrences."});
  // Optional description stays available but does not occupy space when empty.
  const descriptionField=description.parentElement;
  const details=el("details",undefined,"reminder-description"),summary=el("summary",tr("Description (optional)"));
  descriptionField.before(details);details.append(summary,descriptionField);details.open=!!description.value;
  const snapshot=()=>JSON.stringify([title.value,description.value,date.value,time.value,repeat.value,[...days.querySelectorAll("input")].map(n=>n.checked),interval.value,end.value,until.value,count.value,lead.value,enabled.checked]);
  const original=snapshot();
  async function cancel(){if(closing||finished)return;closing=true;try{if(snapshot()===original||await AppUI.ask("Discard changes?",null,{title:"Cancel",confirmLabel:"Discard"}))dialog.close();}finally{closing=false;}}
  dialog.addEventListener("cancel",e=>{e.preventDefault();cancel();});
  const capability=el("p","","app-status");
  const permissions=el("div",undefined,"action-group");
  if(window.PeaNative?.notificationsReady){
   const allow=btn("Enable notifications",()=>PeaNative.requestNotifications());
   const settings=btn("Notification settings",()=>PeaNative.notificationSettings());
   const exact=btn("Precise alarms",()=>PeaNative.requestExactAlarms());
   permissions.append(allow,settings,exact);form.append(capability,permissions);
   function refresh(){const ready=PeaNative.notificationsReady(),precise=PeaNative.exactAlarmsReady();allow.hidden=ready;settings.hidden=ready;exact.hidden=precise;capability.textContent=!ready?"Notifications are disabled. Reminders will be kept until enabled.":!precise?"Android may delay reminders. Enable precise alarms for on-time delivery.":"Notifications enabled." ;}
   window.peaReminderCapabilities=refresh;window.peaNotificationPermission=refresh;refresh();
   dialog.addEventListener("close",()=>{if(window.peaReminderCapabilities===refresh)delete window.peaReminderCapabilities;if(window.peaNotificationPermission===refresh)delete window.peaNotificationPermission;},{once:true});
  }
  const error=el("p",undefined,"reminder-error");error.setAttribute("role","alert");form.append(error);
  const footer=el("div",undefined,"reminder-dialog-foot");footer.append(btn("Cancel",()=>cancel()),btn("Save reminder",()=>{
   const due=Math.floor(new Date(date.value+"T"+time.value+":00").getTime()/1000);
   const weekdays=[...days.querySelectorAll("input:checked")].map(n=>+n.value),mins=+interval.value,occ=+count.value,stop=until.value?Math.floor(new Date(until.value+"T23:59:59").getTime()/1000):0;
   if(!date.value||!time.value||!Number.isFinite(due)||due<0||due>4102444800||repeat.value==="weekdays"&&!weekdays.length||repeat.value==="custom"&&(!Number.isInteger(mins)||mins<1||mins>525600)||repeat.value!=="once"&&end.value==="count"&&(!Number.isInteger(occ)||occ<1||occ>100000)||repeat.value!=="once"&&end.value==="date"&&(!stop||stop<due)){error.textContent=tr("Check the date and recurrence settings.");return;}
   const result={type:"reminder",id:b.id,title:title.value.trim(),description:description.value,due,repeat:repeat.value,minutes:repeat.value==="custom"?mins:60,enabled:enabled.checked};
   if(result.repeat==="weekdays")result.weekdays=weekdays;
   if(result.repeat!=="once"&&end.value!=="never"){result.end=end.value;result[end.value==="date"?"until":"count"]=end.value==="date"?stop:occ;}
   if(+lead.value)result.lead=+lead.value;
   finished=true;onSave(result);dialog.close();
   if(result.enabled&&window.PeaNative?.notificationsReady&&!PeaNative.notificationsReady())PeaNative.requestNotifications();
  }));form.append(footer);
  form.onsubmit=e=>e.preventDefault();
  dialog.addEventListener("close",()=>{dialog.remove();if(!finished)onCancel();},{once:true});
  document.body.append(dialog);dialog.showModal();
  // Managed date/select launchers are generated after insertion.
  queueMicrotask(()=>{for(const [id,title,help] of [
   ["reminder-due-date","Date","Choose the local calendar date of the first occurrence."],
   ["reminder-repeat","Repeat","Choose whether and how the reminder repeats."],
   ["reminder-end","Ends","Choose when a repeating reminder stops."],
   ["reminder-until","End date","Choose the final calendar date of recurrence."],
   ["reminder-lead","Notify","Choose how long before the scheduled time to notify."]]){
    AppUI.explain(dialog.querySelector("#"+id+" + .app-date-button")||dialog.querySelector("#"+id+" + .app-selection button"),title,help);
   }});
 }
 return {open,summary};
})();
