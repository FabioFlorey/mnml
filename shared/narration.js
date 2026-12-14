"use strict";
let narrationProfile;
/** Tokenize prose, excluding destinations that would bias the English/Italian comparison. */
function speechWords(value){
 return value.toLowerCase().replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+/gu," ").match(/[a-zàèéìòù]+/gu)||[];
}
/** Derive short character sequences and whole words from bundled bilingual text, once on first use. */
function makeNarrationProfile(){
 const weights=new Map();
 /** Count each sequence in both languages before computing its relative likelihood. */
 function add(key,lang){
  let pair=weights.get(key);
  if(!pair){pair=[0,0];weights.set(key,pair);}
  pair[lang]++;
 }
 // Short greetings and errands are rare in command labels and common in notes.
 const examples=PeaLanguage.languageExamples();
 examples.push(
  ["Hello good morning good evening thanks please goodbye welcome today tomorrow yesterday",
   "Ciao buongiorno buonasera grazie prego arrivederci benvenuto oggi domani ieri"],
  ["Buy shopping groceries milk bread eggs apples cheese fruit water coffee dinner lunch",
   "Comprare spesa alimentari latte pane uova mele formaggio frutta acqua caffè cena pranzo"],
  ["Meet call mom dad family friends appointment office school work home train station",
   "Incontrare chiamare mamma papà famiglia amici appuntamento ufficio scuola lavoro casa treno stazione"]
 );
 for(const pair of examples){
  if(pair[0]===pair[1])continue;
  for(let lang=0;lang<2;lang++)for(const word of speechWords(pair[lang])){
   const padded=" "+word+" ";
   add(":"+word,lang);
   for(let i=0;i<word.length;i++)add(padded.slice(i,i+3),lang);
  }
 }
 for(const [key,[en,it]] of weights)weights.set(key,Math.log((it+1)/(en+1)));
 return weights;
}
/** Score a bounded sample across the document. Use the interface language when evidence is weak. */
function narrationLanguage(text){
 const sample=text.length<=6000?text:[text.slice(0,2000),text.slice(text.length/2-1000,text.length/2+1000),text.slice(-2000)].join(" ");
 const words=speechWords(sample);
 if(!words.length)return PeaLanguage.current();
 const profile=narrationProfile??=makeNarrationProfile();
 let total=0;
 for(const word of words){
  const padded=" "+word+" ";
  let score=0;
  for(let i=0;i<word.length;i++)score+=profile.get(padded.slice(i,i+3))||0;
  const exact=profile.get(":"+word)||0;
  // A known word carries more evidence than a suffix shared by unrelated words.
  score=exact ? 3*exact+Math.max(-1,Math.min(1,score/word.length)) : score/Math.sqrt(word.length);
  if(/[àèéìòù]/.test(word))score+=4;
  total+=Math.max(-6,Math.min(6,score));
 }
 return Math.abs(total)<Math.max(.7,words.length*.15)?PeaLanguage.current():total>0?"it":"en";
}

/** Create one Android reader for a document. Each Play takes a fresh local text snapshot. */
function createNarration(snapshot,begin){
 const bridge=window.PeaNative,el=AppUI.element;
 if(typeof bridge?.readAloud!=="function")return null;
 const fields=el("div",undefined,"narration-fields");
 /** Show a compact command name and keep the accessible label in sync with playback. */
 function paint(control,key,label){
  control.setAttribute("aria-label",tr(label));
  control.replaceChildren(AppIcons.svg(key),el("span",tr(label)));
 }
 /** Create a non-submitting control inside either document view. */
 function command(key,label,fn){
  const button=el("button");button.type="button";paint(button,key,label);button.onclick=fn;
  return button;
 }
 /** Store only the voice ID and rate, never a document ID, its text or its playback position. */
 function pick(key,label,options,initial){
  const line=el("label",tr(label)),select=el("select");
  for(const [id,name] of options)select.add(new Option(name,String(id)));
  let value;
  try{value=localStorage.getItem(key);}catch{}
  select.value=options.some(/** Reject obsolete or tampered choices. */ entry=>String(entry[0])===value)?value:String(initial);
  select.onchange=/** Preferences are optional when local storage is unavailable. */ ()=>{
   try{localStorage.setItem(key,select.value);}catch{}
  };
  line.append(select);fields.append(line);return select;
 }
 const speakers=[[35,"Italiano · Sara"],[36,"Italiano · Nicola"],[3,"English · Heart"],[16,"English · Michael"]];
 const voice=pick("mnml-narration-mode","Voice",[["auto",tr("Automatic")],...speakers],"auto");
 /** Keep the last manually chosen voice for each language when switching back to Automatic. */
 function rememberVoice(id){
  const key=id>=35?"it":"en";
  if(speakers.some(/** Do not persist the automatic sentinel as a speaker. */ item=>item[0]===id)){
   try{localStorage.setItem("mnml-voice-"+key,String(id));}catch{}
  }
 }
 voice.addEventListener("change",/** Update just the selected language. */ ()=>rememberVoice(Number(voice.value)));
 /** Choose one voice per snapshot to avoid switching language for names or quotations. */
 function resolveVoice(text){
  if(voice.value!=="auto")return Number(voice.value);
  const lang=narrationLanguage(text),allowed=lang==="it"?[35,36]:[3,16];
  try{
   const saved=Number(localStorage.getItem("mnml-voice-"+lang)||localStorage.getItem("mnml-kokoro-voice"));
   if(allowed.includes(saved))return saved;
  }catch{}
  return allowed[0];
 }
 let currentVoice="";
 const speed=pick("mnml-kokoro-rate","Speed",[[.85,"0.85×"],[1,"1×"],[1.15,"1.15×"],[1.3,"1.3×"]],1);
 const info=el("output","Kokoro · "+tr("On device"));
 const player=el("div",undefined,"narration-player narration-controls"),message=el("output");
 player.setAttribute("role","group");player.setAttribute("aria-label",tr("Read aloud"));player.hidden=true;
 let session=0,mode="idle";
 /** Dismiss exactly the current player and ignore late completions from a previous note. */
 function stop(){
  if(!session)return;
  const old=session;session=0;mode="idle";player.hidden=true;
  bridge.readAloud("stop",old,"",0,1);
 }
 const pause=command("pause","Pause",/** Suspend and resume the same audio position. */ ()=>{
  if(session)bridge.readAloud(mode==="paused"?"resume":"pause",session,"",0,1);
 });
 const finish=command("stop","Stop",stop);
 player.append(message,pause,finish);document.body.append(player);
 window.mnmlSpeechState=/** Accept only the current native player's status, without injecting display text. */ (id,state)=>{
  if(id!==session||!session)return;
  if(["stopped","done","error"].includes(state)){
   player.hidden=true;session=0;
   if(state==="error")AppUI.ask(tr("Could not read aloud"),null,{confirmLabel:"Close"});
   return;
  }
  const paused=["paused","disconnected","interrupted"].includes(state);
  mode=paused?"paused":state;
  const label=paused?"Resume":"Pause";
  paint(pause,paused?"play":"pause",label);
  const labels={loading:"Preparing voice…",buffering:"Preparing audio…",paused:"Paused",disconnected:"Headphones disconnected",interrupted:"Audio interrupted"};
  message.textContent=labels[state]?tr(labels[state]):currentVoice;
 };
 const play=command("play","Play",/** Allow scrolling during playback without recording text or audio. */ ()=>{
  if(document.hidden)return;
  const text=snapshot();
  if(text==null)return;
  if(!/[\p{L}\p{N}]/u.test(text)){info.textContent=tr("No text to read");return;}
  if(text.length>500000){info.textContent=tr("Text too long to read");return;}
  stop();
  const speaker=resolveVoice(text);
  currentVoice=speakers.find(/** Display the actual choice, including automatic detection. */ item=>item[0]===speaker)[1];
  begin();document.activeElement?.blur();getSelection()?.removeAllRanges();
  session=crypto.getRandomValues(new Uint32Array(1))[0]>>>1||1;
  player.hidden=false;window.mnmlSpeechState(session,"loading");
  try{bridge.readAloud("play",session,text,speaker,Number(speed.value));}
  catch{window.mnmlSpeechState(session,"error");}
 });
 const start=el("div",undefined,"narration-controls");start.append(info,play);
 fields.append(start);
 window.addEventListener("pagehide",stop);
 document.addEventListener("visibilitychange",/** Never restart audio after returning to a private document. */ ()=>{
  if(document.hidden)stop();
 });
 document.addEventListener("playing",/** Muted previews must not cancel an active reading. */ event=>{
  const media=event.target;
  if(media instanceof HTMLMediaElement&&!media.muted&&media.volume>0&&!media.paused)stop();
 },true);
 return {fields,stop};
}
