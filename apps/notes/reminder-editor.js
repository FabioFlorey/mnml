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
  let selected=new Date(initial.getFullYear(),initial.getMonth(),initial.getDate()),month=new Date(selected.getFullYear(),selected.getMonth(),1),finished=false;
  const dialog=el("dialog",undefined,"reminder-dialog");
  const form=el("form");form.method="dialog";dialog.append(form);
  const header=el("div",undefined,"reminder-dialog-head");header.append(el("h2",tr("Reminder")),btn("×",()=>dialog.close()));header.lastChild.setAttribute("aria-label",tr("Close"));form.append(header);
  function field(label,input,container=form){const w=el("label",tr(label),"reminder-field");w.append(input);container.append(w);return input;}
  const title=el("input");title.type="text";title.maxLength=100;title.value=b.title||"";title.placeholder=tr("Reminder title");field("Title",title);
  const description=el("textarea");description.value=b.description||"";description.maxLength=1000;description.rows=2;field("Description (optional)",description);
  const cal=el("section",undefined,"reminder-calendar");
  const nav=el("div",undefined,"calendar-head"),heading=el("strong");
  nav.append(btn("‹",()=>{month.setMonth(month.getMonth()-1);draw();}),heading,btn("›",()=>{month.setMonth(month.getMonth()+1);draw();}));nav.firstChild.setAttribute("aria-label",tr("Previous month"));nav.lastChild.setAttribute("aria-label",tr("Next month"));cal.append(nav);
  const grid=el("div",undefined,"calendar-grid"),chosen=el("p",undefined,"calendar-chosen");cal.append(grid,chosen);form.append(cal);
  function draw(){
   heading.textContent=new Intl.DateTimeFormat(PeaLanguage.locale(),{month:"long",year:"numeric"}).format(month);grid.replaceChildren();
   for(const t of (PeaLanguage.current()==="it"?["L","M","M","G","V","S","D"]:["M","T","W","T","F","S","S"]))grid.append(el("span",t,"calendar-weekday"));
   const start=new Date(month.getFullYear(),month.getMonth(),1),offset=(start.getDay()+6)%7,count=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
   for(let i=0;i<offset;i++)grid.append(el("span"));
   for(let i=1;i<=count;i++){const d=new Date(month.getFullYear(),month.getMonth(),i);const button=btn(String(i),()=>{selected=d;draw();});button.setAttribute("aria-label",dateLabel(d));button.setAttribute("aria-pressed",String(key(d)===key(selected)));if(key(d)===key(new Date()))button.classList.add("today");grid.append(button);}
   chosen.textContent=dateLabel(selected);
  }draw();
  const times=el("div",undefined,"reminder-time-row"),hour=el("select"),minute=el("select");
  for(let i=0;i<24;i++){const o=el("option",String(i).padStart(2,"0"));o.value=i;hour.append(o);}
  for(let i=0;i<60;i++){const o=el("option",String(i).padStart(2,"0"));o.value=i;minute.append(o);}
  hour.value=initial.getHours();minute.value=initial.getMinutes();field("Hour (24h)",hour,times);field("Minute",minute,times);form.append(times);
  function select(values,value){const n=el("select");for(const [v,l] of values){const o=el("option",tr(l));o.value=v;n.append(o);}n.value=value;return n;}
  const repeat=field("Repeat",select([["once","Does not repeat"],["daily","Every day"],["weekly","Every week"],["weekdays","Selected weekdays"],["monthly","Every month"],["custom","Custom interval"]],b.repeat||"once"));
  const days=el("div",undefined,"reminder-weekdays");for(const [i,label] of ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].entries()){const w=el("label",tr(label)),n=el("input");n.type="checkbox";n.value=i;n.checked=(b.weekdays||[0,1,2,3,4]).includes(i);w.prepend(n);days.append(w);}form.append(days);
  const interval=el("input");interval.type="number";interval.min=1;interval.max=525600;interval.value=b.minutes||60;field("Repeat every (minutes)",interval);
  const end=field("Ends",select([["never","Never"],["date","On a date"],["count","After occurrences"]],b.end||"never"));
  const until=el("input");until.type="date";until.value=b.until?key(new Date(b.until*1000)):key(selected);field("End date",until);
  const count=el("input");count.type="number";count.min=1;count.max=100000;count.value=b.count||10;field("Occurrences",count);
  const lead=field("Notify",select([[0,"At scheduled time"],[5,"5 minutes before"],[10,"10 minutes before"],[15,"15 minutes before"],[30,"30 minutes before"],[60,"1 hour before"],[1440,"1 day before"]],b.lead||0));
  if(!lead.value){const o=el("option",b.lead+" minutes before");o.value=b.lead;lead.append(o);lead.value=b.lead;}
  const enabled=el("input");enabled.type="checkbox";enabled.checked=!!b.enabled;field("Enabled",enabled).parentElement.classList.add("reminder-enable");
  function conditional(){const recurring=repeat.value!=="once";days.hidden=repeat.value!=="weekdays";interval.parentElement.hidden=repeat.value!=="custom";end.parentElement.hidden=!recurring;until.parentElement.hidden=!recurring||end.value!=="date";count.parentElement.hidden=!recurring||end.value!=="count";}
  repeat.onchange=end.onchange=conditional;conditional();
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
  const footer=el("div",undefined,"reminder-dialog-foot");footer.append(btn("Cancel",()=>dialog.close()),btn("Save reminder",()=>{
   const due=Math.floor(new Date(selected.getFullYear(),selected.getMonth(),selected.getDate(),+hour.value,+minute.value).getTime()/1000);
   const weekdays=[...days.querySelectorAll("input:checked")].map(n=>+n.value),mins=+interval.value,occ=+count.value,stop=until.value?Math.floor(new Date(until.value+"T23:59:59").getTime()/1000):0;
   if(!Number.isFinite(due)||due<0||due>4102444800||repeat.value==="weekdays"&&!weekdays.length||repeat.value==="custom"&&(!Number.isInteger(mins)||mins<1||mins>525600)||repeat.value!=="once"&&end.value==="count"&&(!Number.isInteger(occ)||occ<1||occ>100000)||repeat.value!=="once"&&end.value==="date"&&(!stop||stop<due)){error.textContent="Check the date and recurrence settings.";return;}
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
 }
 return {open,summary};
})();
