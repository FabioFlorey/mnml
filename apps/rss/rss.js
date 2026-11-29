"use strict";
const $=id=>document.getElementById(id),view=document.body.dataset.rssView;
const params=new URLSearchParams(location.search),scope={};
if(view==="category"){scope.category=params.get("category")||"";if(params.has("subcategory"))scope.subcategory=params.get("subcategory");}
const currentFolder={category:scope.category||"",subcategory:scope.subcategory||""};
let savingFeed=false,feedTarget=null,subscriptionsTarget=null;
let readingContext=null,articleNeighbors={previous:null,next:null},extracting=false,loadingResults=false,paginationObserver=null;
const reading=["reader","category"].includes(view),listView=["category","search","bookmarks","history"].includes(view);
let sort=view==="history"?"recent":"newest";
try{if(view!=="history"&&["newest","oldest","source"].includes(localStorage.getItem("rss-sort")))sort=localStorage.getItem("rss-sort");}catch{}
let data={feeds:[],categories:[],preferences:{foreground:15,background:0}},busy=false,ready=false,unread=true,editing=null,discovered=null,originalUrl="",queryVersion=0,offset=0,detail=null;
const attempts=new Map();
try{unread=localStorage.getItem("rss-unread")!=="false";}catch{}
const status=t=>{const node=$("feed-dialog")?.open?$("feed-status"):$("rule-dialog")?.open?$("rule-status"):$("rss-status");node.textContent=tr(t);AppUI.report(node,t);};
function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
const actionIcons={"↑":["arrow-up","Move up"],"↓":["arrow-down","Move down"],RENAME:["pen","Rename"],EDIT:["pen","Edit feed"],REFRESH:["arrows-rotate","Refresh"],DELETE:["trash-can","Delete"],"FETCH ARTICLE":["file-arrow-down","Fetch article"]};
function btn(t,fn,icon=null,label=t){const x=el("button",tr(t));x.type="button";const def=icon?[icon,label]:actionIcons[t];if(def)AppIcons.set(x,...def);x.onclick=()=>Promise.resolve().then(fn).catch(e=>status(e.message));return x;}
function bookmarkButton(i){const b=btn("",()=>save(i,!i.bookmarked),"bookmark",i.bookmarked?"Remove bookmark":"Bookmark article");b.setAttribute("aria-pressed",String(!!i.bookmarked));return b;}
function readButton(i){const b=btn("",()=>mark(i,!i.read),i.read?"envelope":"envelope-open",i.read?"Mark unread":"Mark read");return b;}
async function api(name,body){
 const opt={headers:{"X-Local-RSS":"1"},cache:"no-store",signal:AbortSignal.timeout(30000)};
 if(body!==undefined){opt.method="POST";opt.headers["Content-Type"]="application/json";opt.body=JSON.stringify(body);}
 const r=await fetch("/api/rss/"+name,opt),d=await r.json();if(!r.ok)throw Error(d.error||"Request failed");return d;
}
function updateChrome(){
 const unreadCount=data.unread??data.feeds.reduce((n,f)=>n+f.unread,0);
 $("nav-unread").textContent=unreadCount?String(unreadCount):"";
 $("nav-saved").textContent=data.bookmarks?String(data.bookmarks):"";
 $("nav-reader").setAttribute("aria-label",tr("Reader")+", "+unreadCount+" "+tr("unread"));
 $("nav-saved").parentElement.setAttribute("aria-label",tr("Saved")+", "+(data.bookmarks||0)+" "+tr("articles"));
 document.body.dataset.rssLayout=data.preferences.layout?"expanded":"compact";
 if($("sort"))$("sort").value=sort;
 const path=reading||view==="article"?"/rss/":"/rss/"+view+"/";
 for(const a of document.querySelectorAll(".rss-views a"))if(a.getAttribute("href")===path)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
}
async function load(render=true){data=await api("state");ready=true;updateChrome();if(render)await draw();}
const names=()=>new Map(data.feeds.map(f=>[f.id,f.title]));
const stamp=t=>t?new Date(t*1000).toLocaleDateString(PeaLanguage.locale(),{day:"numeric",month:"short",year:"numeric"}):"";
function thumb(i,cls){
 if(!i.image||!data.preferences.images)return null;
 const img=el("img",undefined,cls);img.alt="";img.loading="lazy";img.decoding="async";img.src="/api/rss/image/"+i.id;
 img.onerror=()=>{img.parentElement?.classList.remove("has-image");img.remove();};return img;
}
// Local icon actions; no external sharing scripts or tracking services.
const shareIcons={share:"share-nodes",copy:"copy",note:"file-circle-plus"};
function articleURL(value){
 try{const u=new URL(value);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u.href:"";}catch{return "";}
}
function iconAction(kind,label,fn){
 const b=el("button",undefined,"rss-icon-action");b.type="button";b.setAttribute("aria-label",label);
 AppIcons.set(b,shareIcons[kind],label);
 b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn(b);}catch(e){if(e.name!=="AbortError")status(e.message||"Action failed");}finally{b.disabled=false;}};
 return b;
}
async function copyArticleLink(url){
 try{if(!navigator.clipboard?.writeText)throw Error("Clipboard unavailable");await navigator.clipboard.writeText(url);status("Link copied");}
 catch{prompt(tr("Copy article link"),url);}
}
async function shareArticle(i,url){
 if(!navigator.share)return copyArticleLink(url);
 const payload={title:i.title||"",url};
 if(navigator.canShare&&!navigator.canShare(payload))return copyArticleLink(url);
 try{await navigator.share(payload);}catch(e){if(e.name==="AbortError")return;await copyArticleLink(url);}
}
async function articleToNote(i,url){
 // Use native Notes blocks, not Markdown or a localhost article address.
 const title=[...(i.title||"Article")].slice(0,240).join("");
 const payload={id:crypto.randomUUID(),revision:0,title,blocks:[{type:"web",url,label:"Open original"}],folder:"",tags:[],assets:[]};
 const response=await fetch("/api/notes/save",{method:"POST",headers:{"X-Local-Notes":"1","Content-Type":"application/json"},cache:"no-store",signal:AbortSignal.timeout(15000),body:JSON.stringify(payload)});
 const result=await response.json();if(!response.ok)throw Error(result.error||"Could not save note");
 status("Saved to Notes");
}
function shareActions(i){
 const group=el("div",undefined,"rss-share-actions"),url=articleURL(i.url);
 if(!url)return group;
 if(navigator.share&&(!navigator.canShare||navigator.canShare({title:i.title||"",url})))group.append(iconAction("share","Share article",()=>shareArticle(i,url)));
 group.append(iconAction("copy","Copy article link",()=>copyArticleLink(url)),iconAction("note","Save to Notes",()=>articleToNote(i,url)));
 return group;
}
function card(i){
 const a=el("article",undefined,"rss-item"+(i.read?" read":"")),body=el("div",undefined,"rss-article-body"),txt=el("div",undefined,"rss-article-text");
 a.dataset.id=String(i.id);a.dataset.signature=JSON.stringify(i);
 if(i.highlighted)a.classList.add("highlighted");
 const title=el("a",i.title,"rss-article-title");title.href="/rss/article/?id="+i.id;
 title.addEventListener("click",()=>{
  const filter=articleFilter();if(view==="category")filter.unread=true;
  const origin=view==="search"?"/rss/search/?"+new URLSearchParams({q:filter.q}):location.pathname+location.search;
  const order=view==="history"?[...document.querySelectorAll("#articles article")].map(x=>Number(x.dataset.id)):null;
  rememberReading(i.id,{filter,origin,order});
 });
 if(i.video){const video=el("span",undefined,"rss-video-label");video.append(AppIcons.svg("play"));video.setAttribute("aria-label","Video");txt.append(video);}
 txt.append(title);if(i.summary)txt.append(el("p",i.summary.length>180?i.summary.slice(0,180)+"…":i.summary));
 const img=thumb(i,i.video?"video-thumbnail":"");if(img){body.classList.add("has-image");body.append(img);}
 body.append(txt);
 const meta=el("div",undefined,"rss-meta"),controls=el("div",undefined,"rss-item-controls");
 const source=el("span",undefined,"rss-source");
 if(data.preferences.images){const icon=el("img",undefined,"rss-favicon");icon.alt="";icon.loading="lazy";icon.src="/api/rss/icon/"+i.feed_id;icon.onerror=()=>icon.remove();source.append(icon);}
 source.append(el("span",[i.source||names().get(i.feed_id),stamp(i.published)].filter(Boolean).join(" · ")));meta.append(source);
 controls.append(AppUI.menu("Article actions",[bookmarkButton(i),readButton(i),...shareActions(i).children]));
 meta.append(controls);a.append(body,meta);
 const feedback=el("div",undefined,"rss-swipe-action"),surface=el("div",undefined,"rss-swipe-surface");feedback.hidden=true;surface.append(body,meta);a.replaceChildren(feedback,surface);
 let start=null,suppress=false,axis=null;
 const reset=()=>{start=null;axis=null;surface.style.transform="";feedback.hidden=true;};
 const actionName=dx=>dx>0?(i.read?"Mark unread":"Mark read"):(i.bookmarked?"Remove bookmark":"Bookmark");
 a.addEventListener("touchstart",e=>{reset();if(e.target.closest("button,details")||e.touches.length!==1)return;start=[e.touches[0].clientX,e.touches[0].clientY];},{passive:true});
 a.addEventListener("touchmove",e=>{
  if(!start||e.touches.length!==1){reset();return;}
  const t=e.touches[0],dx=t.clientX-start[0],dy=t.clientY-start[1];
  if(!axis&&Math.max(Math.abs(dx),Math.abs(dy))>10)axis=Math.abs(dx)>Math.abs(dy)*1.5?"x":"y";
  if(axis!=="x")return;
  if(e.cancelable)e.preventDefault();
  feedback.hidden=false;feedback.textContent=tr(actionName(dx));feedback.classList.toggle("right",dx<0);
  surface.style.transform="translateX("+Math.sign(dx)*Math.min(126,Math.abs(dx))+"px)";
 },{passive:false});
 a.addEventListener("touchend",e=>{
  if(!start)return;const t=e.changedTouches[0],dx=t.clientX-start[0],dy=t.clientY-start[1],commit=Math.abs(dx)>75&&Math.abs(dx)>Math.abs(dy)*1.7&&axis!=="y";reset();
  if(commit){suppress=true;setTimeout(()=>suppress=false,400);const read=dx>0,old=!!(read?i.read:i.bookmarked),change=read?mark:save;change(i,!old).then(()=>showSwipeUndo(actionName(dx),()=>change(i,old))).catch(err=>status(err.message));}
 },{passive:true});
 a.addEventListener("touchcancel",reset,{passive:true});
 a.addEventListener("click",e=>{if(suppress){e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
 return a;
}
let swipeUndoTimer=0,swipeUndoNode=null;
function showSwipeUndo(label,undo){
 clearTimeout(swipeUndoTimer);swipeUndoNode?.remove();
 const node=el("div",undefined,"rss-swipe-undo"),text=el("span",tr(label)),button=btn("Undo",async()=>{clearTimeout(swipeUndoTimer);node.remove();await undo();});
 node.setAttribute("role","status");node.append(text,button);document.body.append(node);swipeUndoNode=node;
 swipeUndoTimer=setTimeout(()=>{node.remove();if(swipeUndoNode===node)swipeUndoNode=null;},7000);
}
async function save(i,saved){
 await api("bookmark",{id:i.id,saved});
 if(view==="article"){detail.bookmarked=+saved;await updateArticleNeighbors();renderArticle();await load(false);}
 else{await load(false);await results(true,true);}
}
async function mark(i,read){
 await api("read",{ids:[i.id],read});
 if(view==="article"){detail.read=+read;await updateArticleNeighbors();renderArticle();await load(false);}
 else{await load(false);await results(true,true);}
}
function categoryURL(cat,sub=""){
 const p=new URLSearchParams({category:cat});if(sub)p.set("subcategory",sub);
 return "/rss/category/?"+p.toString();
}
function folderPath(c){return [c.category,c.subcategory].filter(Boolean).join(" / ");}
function sameFolder(a,b){return a.category===b.category&&a.subcategory===b.subcategory;}
// A folder is a normal navigation link. Holding it opens the context menu.
// Cancel on scrolling/multitouch, and suppress the synthetic click after hold.
function holdContext(node,openMenu){
 let press=null,timer=0,held=false,suppressUntil=0;
 const stop=()=>{clearTimeout(timer);timer=0;press=null;};
 const open=()=>{const modal=[...document.querySelectorAll("dialog[open]")].at(-1);if(!modal||modal.contains(node))openMenu();};
 node.classList.add("rss-hold-folder");

 node.addEventListener("pointerdown",e=>{
  if(!e.isPrimary||e.button!==0)return;
  stop();held=false;suppressUntil=0;press={id:e.pointerId,x:e.clientX,y:e.clientY};
  timer=setTimeout(()=>{if(!press)return;held=true;suppressUntil=performance.now()+1200;stop();open();},500);
 });
 node.addEventListener("pointermove",e=>{if(press&&e.pointerId===press.id&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)stop();});
 for(const type of ["pointerup","pointercancel","pointerleave","lostpointercapture"])node.addEventListener(type,stop);
 node.addEventListener("click",e=>{if(held||performance.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();held=false;}},true);
 node.addEventListener("contextmenu",e=>{e.preventDefault();stop();held=true;suppressUntil=performance.now()+1200;open();});
 node.addEventListener("keydown",e=>{if(e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10")){e.preventDefault();open();}});
 return node;
}
function openFolderMenu(menu){
 if(!menu?.isConnected)return;
 menu.open=true;menu.querySelector(".app-menu-panel button:not(:disabled)")?.focus({preventScroll:true});
}
function holdFolder(node,getMenu){return holdContext(node,()=>openFolderMenu(getMenu()));}
function categoryLink(cat,sub,counts){
 const row=el("div",undefined,"rss-category-row"+(sub?" sub":"")),c=data.categories.find(x=>x.category===cat&&x.subcategory===(sub||""));
 const link=el("a",undefined,"rss-folder-name");link.href=categoryURL(cat,sub);
 link.setAttribute("aria-label","Open "+folderPath(c));
 link.append(AppIcons.svg("folder"),el("span",sub||cat));
 const end=el("span",undefined,"rss-folder-open");end.append(el("span",String(unread?counts.unread:counts.total)),AppIcons.svg("chevron-right"));link.append(end);
 const menu=folderMenu(c);row.append(holdFolder(link,()=>menu),menu);return row;
}
function countsFor(cat,sub){
 const row=data.categories.find(c=>c.category===cat&&c.subcategory===(sub||""));
 if(row&&row.total!==undefined)return row;
 return data.feeds.filter(f=>f.category===cat&&(!sub||f.subcategory===sub)).reduce((a,f)=>({unread:a.unread+f.unread,total:a.total+f.total}),{unread:0,total:0});
}
async function renderReader(){
 const filter=$("unread");
 filter.setAttribute("aria-pressed",String(unread));
 AppIcons.set(filter,unread?"envelope":"envelope-open",unread?"Unread only":"All posts");

 $("new-folder").hidden=!!currentFolder.subcategory;
 const selected=data.feeds.filter(f=>view!=="category"||f.category===scope.category&&(!("subcategory" in scope)||f.subcategory===scope.subcategory));
 $("mark-all").disabled=busy||!selected.some(f=>f.unread);$("refresh-feeds").disabled=busy||!selected.length;
 if(view==="category"){
  if(!data.categories.some(c=>sameFolder(c,currentFolder))){location.replace(currentFolder.subcategory&&data.categories.some(c=>c.category===currentFolder.category&&!c.subcategory)?categoryURL(currentFolder.category):"/rss/");return;}
  $("category-title").textContent=[scope.category,scope.subcategory].filter(Boolean).join(" / ")||"Category";
  const current=data.categories.find(c=>sameFolder(c,currentFolder));
  $("category-menu").replaceChildren(folderMenu(current));
  const nav=$("category-links");nav.replaceChildren();
  const up=$("folder-up");up.href="subcategory" in scope?categoryURL(scope.category):"/rss/";
  up.setAttribute("aria-label","subcategory" in scope?"Back to "+scope.category:"Back to folders");
  if(!("subcategory" in scope))for(const c of data.categories.filter(c=>c.category===scope.category&&c.subcategory))nav.append(categoryLink(c.category,c.subcategory,countsFor(c.category,c.subcategory)));
  return results(true,true);
 }
 const list=$("articles");list.replaceChildren();
 const cats=data.categories.filter(c=>!c.subcategory);
 if(!cats.length){list.append(el("p",tr("No subscriptions."),"rss-empty"));return;}
 for(const c of cats){
  list.append(categoryLink(c.category,"",countsFor(c.category,"")));

 }
}
function reconcile(list,items){
 const old=new Map([...list.querySelectorAll("article[data-id]")].map(n=>[n.dataset.id,n]));
 for(const n of [...list.children])if(!n.matches("article[data-id]"))n.remove();
 const keep=new Set(items.map(i=>String(i.id)));
 for(const [id,n] of old)if(!keep.has(id))n.remove();
 let cursor=list.firstElementChild;
 for(const i of items){
  let n=old.get(String(i.id));
  if(!n||n.dataset.signature!==JSON.stringify(i)){const fresh=card(i);if(n&&n.isConnected){if(cursor===n)cursor=fresh;n.replaceWith(fresh);}n=fresh;}
  if(n!==cursor)list.insertBefore(n,cursor);cursor=n.nextElementSibling;
 }
}
function articleFilter(){
 return {...scope,q:view==="search"?$("search-query").value.trim():"",bookmarked:view==="bookmarks",history:view==="history",unread:view==="category"&&unread,sort:sort==="recent"?undefined:sort};
}
const LIST_LIMIT=120;
let listStart=0;
function observeMore(){
 const more=$("more");if(!paginationObserver||!more)return;
 paginationObserver.disconnect();
 if(!more.hidden&&!document.hidden&&offset-listStart<LIST_LIMIT)paginationObserver.observe(more);
}
async function results(reset=true,preserve=false,target=null){
 if((!reset||target!==null)&&(loadingResults||(!reset&&$("more").hidden)))return;
 const version=++queryVersion,list=$("articles"),filter=articleFilter();
 paginationObserver?.disconnect();loadingResults=true;$("more").disabled=true;
 try{
  if(view==="search"&&!filter.q){list.replaceChildren();$("more").hidden=true;$("previous-articles").hidden=true;offset=listStart=0;status("");return;}
  const moving=target!==null||(!reset&&offset-listStart>=LIST_LIMIT);
  const start=target!==null?Math.max(0,target):reset?(preserve?listStart:0):offset;
  const wanted=moving?40:reset?(preserve?Math.min(LIST_LIMIT,Math.max(40,offset-listStart)):40):Math.min(40,LIST_LIMIT-(offset-listStart)),items=[];
  const replace=reset||moving;
  let total=0;
  for(let i=0;i<wanted;i+=40){
   const r=await api("query",{...filter,preview:true,offset:start+i,limit:Math.min(40,wanted-i)});
   if(version!==queryVersion)return;total=r.total;items.push(...r.items);
   if(start+i+r.items.length>=total)break;
  }
  if(replace){reconcile(list,items);listStart=start;offset=start+items.length;}
  if(replace&&start>0&&!items.length&&total>0){
   loadingResults=false;return results(true,false,Math.max(0,Math.floor((total-1)/LIST_LIMIT)*LIST_LIMIT));
  }
  else if(!replace){const existing=new Set([...list.querySelectorAll("article[data-id]")].map(n=>n.dataset.id));list.append(...items.filter(i=>!existing.has(String(i.id))).map(card));offset+=items.length;}
  $("more").hidden=offset>=total||!items.length;
  $("previous-articles").hidden=listStart===0;
  AppIcons.set($("more"),offset-listStart>=LIST_LIMIT?"chevron-right":"chevron-down",offset-listStart>=LIST_LIMIT?"Next batch of articles":"More articles");
  if(moving){$("articles").scrollIntoView({block:"start"});}
  $("rss-status").textContent=String(total);AppUI.report($("rss-status"),"");
  if(!total)list.replaceChildren(el("p",tr(view==="bookmarks"?"No bookmarks.":view==="history"?"No reading history.":view==="category"&&unread?"No unread articles.":"No matching articles."),"rss-empty"));
  observeMore();
 }finally{if(version===queryVersion){loadingResults=false;$("more").disabled=false;}}
}
function rememberReading(id,context){
 try{sessionStorage.setItem("rss-reading-context",JSON.stringify({id,filter:context.filter,origin:context.origin,order:context.order}));}catch{}
}
function getReadingContext(i){
 try{
  const c=JSON.parse(sessionStorage.getItem("rss-reading-context")||"null");
  if(!params.has("alert")&&c?.id===i.id&&c.filter&&typeof c.origin==="string"){
   const u=new URL(c.origin,location.origin);
   if(u.origin===location.origin&&["/rss/category/","/rss/search/","/rss/bookmarks/","/rss/history/"].includes(u.pathname))return {filter:c.filter,origin:u.pathname+u.search,order:u.pathname==="/rss/history/"&&Array.isArray(c.order)?c.order:null};
  }
 }catch{}
 return {filter:{category:i.category,subcategory:i.subcategory,unread:true,sort:"newest"},origin:categoryURL(i.category,i.subcategory)};
}
async function updateArticleNeighbors(){
 const i=detail;if(!i||!readingContext)return;
 if(readingContext.order){const idx=readingContext.order.indexOf(i.id);articleNeighbors={previous:idx>0?readingContext.order[idx-1]:null,next:idx>=0?readingContext.order[idx+1]||null:null};return;}
 articleNeighbors=await api("query",{...readingContext.filter,anchor:i.id});
}
function navigateArticle(id){
 if(!id||!readingContext)return;
 rememberReading(id,readingContext);location.replace("/rss/article/?id="+id);
}
async function fetchFullArticle(){
 if(!detail||extracting||detail.video||detail.extracted||!detail.url)return;
 extracting=true;renderArticle();status("Fetching…");
 try{
  const d=await api("extract",{id:detail.id});
  // Keep the latest local bookmark/read state if changed while fetching.
  detail.content=d.content;detail.extracted=d.extracted;renderArticle();status("");
 }catch(e){status(e.message||"Could not fetch full article");}
 finally{extracting=false;renderArticle();}
}
function translationActions(i){
 const url=articleURL(i.url);if(!url)return null;
 const group=el("div",undefined,"rss-translation-actions");
 const original=el("a","ORIGINAL","rss-original");original.href=url;original.target="_blank";original.rel="noopener noreferrer";original.setAttribute("aria-label",i.video?"Watch on YouTube":"Open original article");group.append(original);
 if(!i.video)for(const [lang,label] of [["en","ENG"],["it","ITA"]]){
  const a=el("a",label),target=new URL("https://translate.google.com/translate");
  target.search=new URLSearchParams({sl:"auto",tl:lang,u:url}).toString();
  a.href=target.href;a.target="_blank";a.rel="noopener noreferrer";a.setAttribute("aria-label","Translate website to "+(lang==="en"?"English":"Italian")+" with Google Translate");
  group.append(a);
 }
 return group;
}
function renderArticle(){
 const p=$("article-detail");p.replaceChildren();if(!detail)return;
 const i=detail,title=el("h1",i.title,"rss-detail-title"),meta=el("p",[i.source,stamp(i.published)].filter(Boolean).join(" · "),"rss-empty"),actions=el("div",undefined,"rss-actions"),img=thumb(i,"rss-detail-image");
 if(i.video){const video=el("span",undefined,"rss-video-label");video.append(AppIcons.svg("play"));video.setAttribute("aria-label","YouTube video");p.append(video);}
 p.append(title,meta);const links=translationActions(i);if(links)p.append(links);if(img)p.append(img);
 actions.append(bookmarkButton(i),readButton(i));
 if(!i.video&&i.url&&!i.extracted){const fetch=btn("FETCH ARTICLE",fetchFullArticle);fetch.disabled=extracting;actions.append(fetch);}
 const shares=shareActions(i);if(shares.childElementCount)actions.append(shares);p.append(actions);if(i.content||i.summary)p.append(el("div",i.content||i.summary,"rss-detail-content"));
 const nav=el("div",undefined,"rss-detail-nav");
 for(const [label,id,icon] of [["Previous article",articleNeighbors.previous,"arrow-left"],["Next article",articleNeighbors.next,"arrow-right"]])if(id){
  const a=el("a");a.href="/rss/article/?id="+id;AppIcons.set(a,icon,label);a.addEventListener("click",e=>{if(e.button===0&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();navigateArticle(id);}});nav.append(a);
 }
 if(nav.childElementCount)p.append(nav);
}
async function loadArticle(){
 const id=Number(new URL(location.href).searchParams.get("id"));if(!Number.isInteger(id)||id<=0)throw Error("Article not found");
 const alert=params.get("alert");detail=await api("article",{id,...(alert?{alert}:{})});readingContext=getReadingContext(detail);
 if(!detail.read){await api("read",{ids:[id],read:true});detail.read=1;}
 renderArticle();await load(false);
 await updateArticleNeighbors();renderArticle();
 if(data.preferences.auto_extract)await fetchFullArticle();
}
async function draw(){renderSubscriptions();if(reading)await renderReader();else if(listView)await results();else if(view==="settings")renderSettings();}
async function catAction(operation,c,extra={}){
 await api("category",{operation,category:c.category,subcategory:c.subcategory,...extra});
 const current=view==="category"&&scope.category===c.category&&(!c.subcategory||scope.subcategory===c.subcategory);
 if(current&&operation==="remove"){location.replace(c.subcategory?categoryURL(c.category):"/rss/");return;}
 if(current&&operation==="rename"){
  const name=extra.name.trim().replace(/\s+/gu," ");
  location.replace(categoryURL(c.subcategory?c.category:name,c.subcategory?name:scope.subcategory));return;
 }
 await load();
}
async function renameFolder(c){
 const name=await AppUI.ask("Folder name",c.subcategory||c.category,{title:"Rename folder",maxLength:200,confirmLabel:"Save"});
 if(name?.trim())await catAction("rename",c,{name:name.trim()});
}
async function removeFolder(c){
 const target=c.subcategory?c.category:"Uncategorized";
 if(await AppUI.ask("Feeds in "+(c.subcategory||c.category)+" will move to "+target+". Subscriptions, articles and bookmarks will be kept. Rules attached to deleted folders will be removed.",null,{title:"Delete folder",confirmLabel:"Delete"}))
  await catAction("remove",c);
}
function folderMenu(c){
 const siblings=data.categories.filter(x=>c.subcategory?x.category===c.category&&x.subcategory:!x.subcategory);
 const idx=siblings.findIndex(x=>sameFolder(x,c));
 const buttons=[];
 for(const [icon,label,fn,disabled] of [
  ["rss","Subscriptions",()=>showSubscriptions(c),false],
  ["gear","Filter rules",()=>{location.href=ruleLink("folder",c.id);},false],
  ["pen","Rename folder",()=>renameFolder(c),false],
  ["arrow-up","Move up",()=>catAction("move",c,{direction:-1}),idx<=0],
  ["arrow-down","Move down",()=>catAction("move",c,{direction:1}),idx<0||idx===siblings.length-1],
  ["trash-can","Delete folder",()=>removeFolder(c),!c.subcategory&&c.category==="Uncategorized"]
 ]){
  const button=btn("",fn,icon,label);AppIcons.set(button,icon,label,true);button.disabled=disabled;buttons.push(button);
 }
 const menu=AppUI.menu("Folder actions",buttons);
 menu.classList.add("rss-folder-menu","row-menu");menu.dataset.folderId=String(c.id);
 menu.firstElementChild.setAttribute("aria-label",tr("Folder actions")+": "+folderPath(c));menu.firstElementChild.hidden=true;menu.firstElementChild.tabIndex=-1;
 return menu;
}
function showSubscriptions(c){
 const dialog=el("dialog");dialog.className="rss-subscriptions-dialog";dialog.setAttribute("aria-label","Subscriptions");
 const head=el("div",undefined,"app-dialog-head");head.append(el("h2",folderPath(c)),btn("",()=>dialog.close(),"xmark","Close"));
 const rows=el("div",undefined,"rss-subscription-rows"),add=btn("",()=>form(null,c),"plus","Add feed");
 const actions=el("div",undefined,"action-group");actions.append(add);
 dialog.append(head,actions,rows);document.body.append(dialog);
 subscriptionsTarget={category:c.category,subcategory:c.subcategory||""};
 dialog.addEventListener("close",()=>{dialog.remove();subscriptionsTarget=null;},{once:true});
 renderSubscriptions();dialog.showModal();
}
function renderSubscriptions(){
 const rows=document.querySelector(".rss-subscription-rows");if(!rows||!subscriptionsTarget)return;
 rows.replaceChildren();
 const feeds=data.feeds.filter(f=>sameFolder(f,subscriptionsTarget));
 for(const f of feeds)rows.append(feedRow(f));
 if(!feeds.length)rows.append(el("p",tr("No subscriptions here."),"rss-empty"));
}
function feedRow(f){
 const row=el("div",undefined,"rss-library-row");
 const label=btn("",()=>form(f));label.className="rss-library-open";
 label.setAttribute("aria-label","Edit "+f.title);
 label.append(AppIcons.svg("rss"),el("span",f.title));
 if(f.error||f.failures)label.append(el("small","!", "rss-feed-health failed"));
 else label.append(el("small",String(f.total)));
 row.append(holdContext(label,()=>feedOptions(f)));return row;
}
function feedOptions(f){
 const dialog=el("dialog");dialog.setAttribute("aria-label","Feed options");
 const head=el("div",undefined,"app-dialog-head");head.append(el("h2",f.title),btn("",()=>dialog.close(),"xmark","Close"));
 dialog.append(head,el("p",f.url,"rss-empty"));
 const health=f.failures?f.failures+" consecutive failures":f.last_new&&Date.now()/1000-f.last_new>7*86400?"Inactive · no new articles for 7+ days":f.empty>=3?"Quiet · "+f.empty+" unchanged checks":f.last_fetch?"Healthy":"Not refreshed";
 dialog.append(el("p",health,"rss-feed-health"+(f.failures?" failed":"")));
 if(f.last_new)dialog.append(el("p","Last new article "+stamp(f.last_new),"rss-empty"));
 if(f.last_fetch)dialog.append(el("p","Updated "+new Date(f.last_fetch*1000).toLocaleString("en-GB"),"rss-empty"));
 if(f.error)dialog.append(el("p",f.error,"rss-empty"));
 if(data.preferences.foreground&&f.last_attempt)dialog.append(el("p","Next auto-check "+new Date(f.next_foreground*1000).toLocaleString("en-GB"),"rss-empty"));
 const actions=el("div",undefined,"rss-folder-options");
 for(const [icon,label,fn] of [
  ["gear","Filter rules",()=>{location.href=ruleLink("feed",f.id);}],
  ["pen","Edit or move feed",()=>form(f)],
  ["arrows-rotate","Refresh",()=>refresh([f])],
  ["trash-can","Delete feed",async()=>{if(await AppUI.ask("Delete "+f.title+" and its articles, saved articles and feed-specific rules?",null,{title:"Delete feed",confirmLabel:"Delete"})){await api("delete",{id:f.id});await load();}}]
 ]){
  const button=btn("",()=>{dialog.close();return fn();},icon,label);AppIcons.set(button,icon,label,true);actions.append(button);
 }
 dialog.append(actions);document.body.append(dialog);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
async function newFolder(){
 if(!ready||currentFolder.subcategory)return;
 const name=await AppUI.ask("Folder name","",{title:"New folder",maxLength:200,confirmLabel:"Create"});
 const clean=name?.trim().replace(/\s+/gu," ");if(!clean)return;
 const target={category:currentFolder.category||clean,subcategory:currentFolder.category?clean:""};
 if(data.categories.some(c=>sameFolder(c,target))){status("Folder already exists");return;}
 await api("category",{operation:"add",...target});
 location.href=categoryURL(target.category,target.subcategory);
}
function alertControls(){
 if(view!=="settings")return;
 const enabled=($("rule-dialog").open&&$("rule-mode").value==="notify")||data.rules?.some(r=>r.mode==="notify");
 $("rss-alert-controls").hidden=!enabled;$("rule-example").hidden=$("rule-kind").value!=="regex";
 if(!enabled)return;
 const native=window.PeaNative?.rssNotificationsReady;
 const allowed=native?PeaNative.rssNotificationsReady():false;
 $("rss-notification-enable").hidden=!native||allowed;
 $("rss-alert-status").textContent=(!native?"Native Android notifications are available in mnml.":!allowed?"Enable notifications in Android.":"Matching new articles will notify.")+
   (data.preferences.background?" Background refresh: "+data.preferences.background+" min (Android scheduling may delay it).":" Background refresh is off; alerts depend on refreshing while open.");
}
window.peaRssNotificationPermission=alertControls;
const RULE_SCOPES={general:"General",folder:"Folder",feed:"Feed"};
let ruleScopeView="general",ruleEditId=null;
const ruleLink=(kind,id)=>"/rss/settings/?rule_scope="+kind+"&rule_target="+id+"#manage-rules";
function ruleTargetName(r){
 if(r.scope==="folder"){const c=data.categories.find(c=>c.id===r.folder_id);return c?folderPath(c):"Missing folder";}
 if(r.scope==="feed"){const f=data.feeds.find(f=>f.id===r.feed_id);return f?f.title+" · "+folderPath(f):"Missing feed";}
 return "General";
}
function renderRules(){
 const list=$("rules");if(!list)return;list.replaceChildren();
 for(const button of $("rule-scopes").children)button.setAttribute("aria-pressed",String(button.dataset.scope===ruleScopeView));
 const fieldNames={all:"All text",title:"Title",body:"Article text",link:"Link",source:"Source"};
 let lastTarget=null;
 const rules=(data.rules||[]).filter(r=>(r.scope||"general")===ruleScopeView).sort((a,b)=>ruleTargetName(a).localeCompare(ruleTargetName(b))||a.id-b.id);
 for(const r of rules){
  const target=ruleTargetName(r);
  if(ruleScopeView!=="general"&&target!==lastTarget){list.append(el("h3",target,"rss-rule-target"));lastTarget=target;}
  const row=el("div",undefined,"rss-feed-row rss-rule-row"),open=btn("",()=>openRuleEditor(r));
  open.className="rss-rule-open";open.append(el("strong",r.keyword),el("small",tr(r.kind==="regex"?"Regex":"Keyword")+" · "+tr(fieldNames[r.field||"all"])+" · "+tr(r.mode)));
  open.setAttribute("aria-label","Edit rule "+r.keyword);
  row.append(open,btn("DELETE",async()=>{if(await AppUI.ask("Delete this rule?",null,{title:"Delete rule",confirmLabel:"Delete"})){await api("rule",{id:r.id,remove:true});await load();}}));
  list.append(row);
 }
}
const RULE_CHOICES={"rule-scope":"Scope","rule-target":"Target","rule-kind":"Match","rule-field":"Field","rule-mode":"Action"};
function syncRuleChoices(){
 for(const [id,title] of Object.entries(RULE_CHOICES)){
  const field=$(id),button=document.querySelector('[data-choice="'+id+'"]');
  if(!field||!button)continue;
  const label=field.selectedOptions[0]?.textContent||"Choose "+(id==="rule-target"?$("rule-scope").value:title.toLowerCase());
  button.replaceChildren(el("span",label),AppIcons.svg("chevron-right"));
  button.setAttribute("aria-label",title+": "+label);
 }
 alertControls();
}
function updateRuleTargets(selected=null){
 const scope=$("rule-scope").value,field=$("rule-target"),old=selected===null?field.value:String(selected);
 $("rule-target-row").hidden=scope==="general";$("rule-target-label").textContent=tr(RULE_SCOPES[scope]||"Target");
 const rows=scope==="folder"?data.categories.map(c=>[c.id,folderPath(c)]):scope==="feed"?data.feeds.map(f=>[f.id,f.title+" · "+folderPath(f)]):[];
 field.replaceChildren(...rows.map(([id,label])=>{const option=el("option",label);option.value=String(id);return option;}));
 field.value=rows.some(([id])=>String(id)===old)?old:"";
 syncRuleChoices();
}
function openRuleEditor(r=null,preset=null){
 if(!ready||$("rule-dialog").open)return;
 ruleEditId=r?.id??null;$("rule-form").reset();
 $("rule-title").textContent=tr(r?"Edit rule":"Add rule");
 $("rule-word").value=r?.keyword||"";$("rule-kind").value=r?.kind||"keyword";$("rule-field").value=r?.field||"all";$("rule-mode").value=r?.mode||"hide";
 $("rule-scope").value=r?.scope||preset?.scope||ruleScopeView;
 updateRuleTargets(r?.folder_id??r?.feed_id??preset?.target??"");
 $("rule-status").textContent="";
 const dialog=$("rule-dialog");dialog.append($("rss-alert-controls"));document.body.append(dialog);dialog.showModal();syncRuleChoices();
}
function openRuleChoice(id){
 const field=$(id),dialog=$("rule-choice-dialog"),list=$("rule-choice-list");
 if(!field||!$("rule-dialog").open)return;
 $("rule-choice-title").textContent=tr(id==="rule-target"?RULE_SCOPES[$("rule-scope").value]:RULE_CHOICES[id]);
 list.replaceChildren();
 for(const option of field.options){
  const button=btn("",()=>{
   const changed=field.value!==option.value;field.value=option.value;dialog.close();
   if(changed)field.dispatchEvent(new Event("change",{bubbles:true}));else syncRuleChoices();
  });
  button.className="rss-choice-option";button.setAttribute("aria-pressed",String(field.value===option.value));
  button.append(el("span",option.textContent));if(field.value===option.value)button.append(AppIcons.svg("check"));
  list.append(button);
 }
 if(!field.options.length)list.append(el("p",tr($("rule-scope").value==="folder"?"No folders available.":"No feeds available."),"rss-empty"));
 document.body.append(dialog);dialog.showModal();
}
function renderSettings(){
 if($("android-rss-schedule"))$("android-rss-schedule").hidden=!window.PeaNative;
 for(const [key,value] of Object.entries(data.preferences)){const field=$("pref-"+key);if(field){if(field.type==="checkbox")field.checked=Boolean(value);else field.value=String(value);}}
 alertControls();
 renderRules();
}
function form(f,target=currentFolder){
 if(!ready||savingFeed||$("feed-dialog").open)return;
 if(busy){status("Refresh in progress.");return;}
 const current=target;
 if(!f&&current.category&&!data.categories.some(c=>sameFolder(c,current))){status("Folder no longer exists.");return;}
 editing=f?.id||null;originalUrl=f?.url||"";discovered=null;$("discovery-choice").hidden=true;$("form-title").textContent=tr(f?"Edit feed":"Add feed");
 feedTarget=f?{category:f.category,subcategory:f.subcategory}:{category:current.category||"Uncategorized",subcategory:current.subcategory};
 $("feed-url").value=f?.url||"";$("feed-name").value=f?.title||"";$("feed-name-row").hidden=false;
 $("feed-location").textContent=folderPath(feedTarget);
 $("feed-location").hidden=!!f;
 $("feed-destination-row").hidden=!f;
 const choices=data.categories.slice();if(!choices.some(c=>c.category==="Uncategorized"&&!c.subcategory))choices.push({category:"Uncategorized",subcategory:""});
 const select=$("feed-destination");select.replaceChildren(...choices.map(c=>{const option=el("option",folderPath(c));option.value=JSON.stringify([c.category,c.subcategory]);return option;}));
 select.value=JSON.stringify([feedTarget.category,feedTarget.subcategory]);
 $("feed-status").textContent="";document.body.append($("feed-dialog"));$("feed-dialog").showModal();$("feed-url").focus();
}
async function refresh(feeds=data.feeds,automatic=false){
 if(busy||!feeds.length)return;busy=true;let done=0,added=0,errors=0;status("0 / "+feeds.length);
 try{
  const queue=[...feeds];async function worker(){while(queue.length){if(automatic&&document.hidden)break;const f=queue.shift();attempts.set(f.id,Date.now());try{const r=await api("refresh",{id:f.id});if(r.error)errors++;else added+=r.new||0;}catch{errors++;}status(++done+" / "+feeds.length);}}
  await Promise.all([worker(),worker()]);await load();status("+"+added+" new"+(errors?" · "+errors+" failed":""));
 }finally{busy=false;if(reading)await renderReader();}
}
let filterBusy=false;
async function setUnread(value){
 if(!reading||!ready||filterBusy)return;
 filterBusy=true;offset=listStart=0;unread=value;
 try{localStorage.setItem("rss-unread",String(unread));}catch{}
 try{await load();}catch(e){status(e.message);}finally{filterBusy=false;}
}
let shakeToken=0,shakeEnabled=false,shakeForeground=true,lastShake=-Infinity;
function syncRssShake(){
 const on=reading&&shakeForeground&&!document.hidden;
 if(on===shakeEnabled)return;
 shakeEnabled=on;shakeToken++;
 window.PeaNative?.setRssShake?.(on,shakeToken);
}
window.peaRssShake=(token,strength)=>{
 if(!shakeEnabled||token!==shakeToken||document.hidden||!shakeForeground||!ready||strength<1.8||document.querySelector("dialog[open]")||performance.now()-lastShake<1200)return;
 lastShake=performance.now();setUnread(true);
};
window.peaRssForeground=()=>{shakeForeground=true;shakeEnabled=false;syncRssShake();if(reading&&ready)load().catch(e=>status(e.message));};
window.peaRssBackground=()=>{shakeForeground=false;syncRssShake();};
if(reading){
 document.addEventListener("visibilitychange",syncRssShake);
 addEventListener("pagehide",()=>{shakeForeground=false;syncRssShake();});
 addEventListener("pageshow",e=>{shakeForeground=true;syncRssShake();if(e.persisted){try{unread=localStorage.getItem("rss-unread")!=="false";}catch{}load().catch(e=>status(e.message));}});
 syncRssShake();
}
if(reading){
 $("new-folder").onclick=()=>newFolder().catch(e=>status(e.message));
 if(view==="category"){const heading=$("category-title");heading.tabIndex=0;holdFolder(heading,()=>$("category-menu").firstElementChild);window.peaAppBack=()=>{location.replace(scope.subcategory?categoryURL(scope.category):"/rss/");return true;};}
 $("unread").onclick=()=>setUnread(!unread);
 $("refresh-feeds").onclick=()=>refresh(data.feeds.filter(f=>view!=="category"||f.category===scope.category&&(!("subcategory" in scope)||f.subcategory===scope.subcategory))).catch(e=>status(e.message));
 $("mark-all").onclick=async()=>{try{if(confirm(tr(view==="category"?"Mark this category as read?":"Mark all articles as read?"))){await api("mark_all",scope);await load();}}catch(e){status(e.message);}};
}
if(view==="article"){
 const panel=$("article-detail");let start=null;
 panel.addEventListener("touchstart",e=>{const t=e.touches[0];start=e.touches.length===1&&t.clientX>24&&t.clientX<innerWidth-24&&!e.target.closest("a,button,input,select")?[t.clientX,t.clientY]:null;},{passive:true});
 panel.addEventListener("touchcancel",()=>{start=null;},{passive:true});
 panel.addEventListener("touchend",e=>{
  if(!start)return;const t=e.changedTouches[0],dx=t.clientX-start[0],dy=t.clientY-start[1];start=null;
  if(Math.abs(dx)>=75&&Math.abs(dx)>Math.abs(dy)*1.7&&!window.getSelection()?.toString())navigateArticle(dx<0?articleNeighbors.next:articleNeighbors.previous);
 },{passive:true});
 window.peaAppBack=()=>{if(!readingContext)return false;location.replace(readingContext.origin);return true;};
}
if(listView){
 if("IntersectionObserver" in window){
  paginationObserver=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)&&!document.hidden&&!loadingResults&&!$("more").hidden&&offset-listStart<LIST_LIMIT){paginationObserver.disconnect();results(false).catch(e=>status(e.message));}},{rootMargin:"320px"});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)observeMore();});
 }
 $("sort").onchange=()=>{sort=$("sort").value;try{if(view!=="history")localStorage.setItem("rss-sort",sort);}catch{}results().catch(e=>status(e.message));};
 $("previous-articles").onclick=()=>results(true,false,Math.max(0,listStart-LIST_LIMIT)).catch(e=>status(e.message));
 $("more").onclick=()=>results(false).catch(e=>status(e.message));if(view==="search"){$("search-query").value=params.get("q")||"";let timer;$("search-query").oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>results().catch(e=>status(e.message)),250);};}
}
if($("feed-dialog")){
 $("add").onclick=()=>form();$("cancel").onclick=()=>{if(!savingFeed)$("feed-dialog").close();};
 $("feed-dialog").addEventListener("cancel",e=>{if(savingFeed)e.preventDefault();});
 $("feed-url").oninput=()=>{discovered=null;$("discovery-choice").hidden=true;};
 $("feed-form").onsubmit=async e=>{
  e.preventDefault();if(savingFeed)return;savingFeed=true;for(const id of ["save-feed","cancel","feed-url","feed-name","feed-destination","discovered-feeds"])$(id).disabled=true;
  try{
   let url=$("feed-url").value.trim(),name=$("feed-name").value.trim();
   if(url!==originalUrl){
    if(!discovered||discovered.input!==url){status("Finding feed…");const d=await api("discover",{url});discovered={input:url,feeds:d.feeds};
     if(d.feeds.length>1){$("discovered-feeds").replaceChildren(...d.feeds.map((f,i)=>{const x=el("option",(f.title?f.title+" · ":"")+f.url);x.value=String(i);return x;}));$("discovery-choice").hidden=false;status("Select feed");return;}}
    const f=discovered.feeds[Number($("discovered-feeds").value||0)]||discovered.feeds[0];url=f.url;name=name||f.title||"";
   }
   const destination=editing?JSON.parse($("feed-destination").value):[feedTarget.category,feedTarget.subcategory];
   if(editing&&url!==originalUrl&&!confirm(tr("Changing the feed URL removes articles from the old URL, including saved articles. Continue?")))return;
   const d=await api("feed",{id:editing,url,title:name,category:destination[0],subcategory:destination[1]});
   $("feed-dialog").close();await load();if(!editing||url!==originalUrl)await refresh(data.feeds.filter(f=>f.id===d.id));
   if(!subscriptionsTarget&&!editing&&view==="reader")location.href=categoryURL(...destination);
  }catch(err){status(err.message);}finally{savingFeed=false;for(const id of ["save-feed","cancel","feed-url","feed-name","feed-destination","discovered-feeds"])$(id).disabled=false;}
 };
}
if(view==="settings"){
 $("export").onclick=async()=>{try{const d=await api("export",{});await AppUI.download(new Blob([d.xml],{type:"text/x-opml"}),"subscriptions.opml");}catch(e){status(e.message);}};
 const ruleDialog=$("rule-dialog"),ruleAlerts=$("rss-alert-controls");let savingRule=false;
 const initialScope=params.get("rule_scope"),initialTarget=Number(params.get("rule_target"));
 if(Object.hasOwn(RULE_SCOPES,initialScope))ruleScopeView=initialScope;
 let initialPreset=initialScope===ruleScopeView&&initialTarget>0?{scope:initialScope,target:initialTarget}:null;
 $("new-rule").onclick=()=>openRuleEditor(null,initialPreset?.scope===ruleScopeView?initialPreset:null);
 for(const button of $("rule-scopes").children)button.onclick=()=>{ruleScopeView=button.dataset.scope;initialPreset=null;renderRules();};
 for(const id of Object.keys(RULE_CHOICES)){
  document.querySelector('[data-choice="'+id+'"]').onclick=()=>openRuleChoice(id);
  $(id).onchange=()=>{if(id==="rule-scope")updateRuleTargets("");else syncRuleChoices();};
 }
 $("rule-choice-close").onclick=()=>$("rule-choice-dialog").close();
 $("rule-choice-dialog").addEventListener("close",()=>{if(!$("rule-choice-dialog").open)$("rule-choice-list").replaceChildren();});
 $("close-rule").onclick=()=>{if(!savingRule)ruleDialog.close();};
 ruleDialog.addEventListener("cancel",e=>{if(savingRule)e.preventDefault();});
 ruleDialog.addEventListener("close",()=>{if(!ruleDialog.open){$("manage-rules").append(ruleAlerts);ruleEditId=null;alertControls();}});
 $("hide-shorts").onclick=async()=>{try{
  $("rule-word").value="^https?://(?:[a-z0-9-]+[.])*youtube[.]com/shorts/";
  $("rule-kind").value="regex";$("rule-field").value="link";$("rule-mode").value="hide";
  syncRuleChoices();$("rule-word").focus();
 }catch(e){status(e.message);}};
 $("rss-notification-enable").onclick=()=>window.PeaNative?.requestRssNotifications?.();
 $("rule-form").onsubmit=async e=>{
  e.preventDefault();if(savingRule)return;savingRule=true;
  const fields=[...e.target.querySelectorAll("input,select,button"),$("close-rule"),$("hide-shorts")];
  const scope=$("rule-scope").value,target=Number($("rule-target").value);
  if(scope!=="general"&&(!Number.isInteger(target)||target<=0)){savingRule=false;status("Choose a "+scope+".");return;}
  const rule={keyword:$("rule-word").value,kind:$("rule-kind").value,field:$("rule-field").value,mode:$("rule-mode").value,scope,folder_id:scope==="folder"?target:null,feed_id:scope==="feed"?target:null,...(ruleEditId===null?{}:{id:ruleEditId})};
  for(const field of fields)field.disabled=true;
  try{await api("rule",rule);ruleScopeView=scope;e.target.reset();ruleDialog.close();await load();}
  catch(err){status(err.message);}finally{savingRule=false;for(const field of fields)field.disabled=false;}
 };
 let workingBackup=false;
 const backupBusy=value=>{workingBackup=value;$("backup").disabled=$("restore").disabled=$("export").disabled=$("import").disabled=value;};
 const backupReport=text=>{const out=$("data-status");out.textContent=tr(text);out.hidden=!text;};
 $("backup").onclick=async()=>{if(workingBackup)return;try{backupBusy(true);backupReport("Preparing backup…");const saved=await LocalBackup.save("RSS");backupReport(saved?(window.PeaNative?.beginExport?"Backup exported.":"Backup download started."):"Export cancelled.");}catch(e){backupReport(e.message);}finally{backupBusy(false);}};
 $("restore").onclick=()=>{if(!workingBackup)$("backup-file").click();};
 $("backup-file").onchange=async e=>{const f=e.target.files[0];if(!f||workingBackup)return;backupBusy(true);try{if(!await AppUI.ask("Replace the RSS database with this backup? A local recovery copy will be kept.",null,{title:"Restore backup",confirmLabel:"Restore"}))return;backupReport("Restoring…");const d=await LocalBackup.restore("RSS",f);await load();backupReport(d.feeds+" "+tr("feeds")+" · "+d.articles+" "+tr("articles restored"));}catch(err){backupReport(err.message);}finally{backupBusy(false);e.target.value="";}};
 $("import").onclick=()=>$("opml-file").click();
 $("opml-file").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>1024*1024)throw Error("OPML must be under 1 MiB");const d=await api("import",{xml:await f.text()});await load();status(d.added+" added · "+d.existing+" existing · "+d.skipped+" skipped");}catch(err){status(err.message);}finally{e.target.value="";}};
}
if(view==="settings"){
 let preferenceQueue=Promise.resolve();
 for(const key of ["foreground","background","retention","days","image_mb","images","layout","dedup","adaptive","wifi_only","charging_only","auto_extract"]){
  const field=$("pref-"+key);
  field.onchange=()=>{
   const value=field.type==="checkbox"?Number(field.checked):field.type==="number"?field.valueAsNumber:Number(field.value);
   if(!field.checkValidity()||!Number.isInteger(value)){status("Enter a valid whole number.");renderSettings();return;}
   preferenceQueue=preferenceQueue.then(async()=>{try{data.preferences=await api("preferences",{[key]:value});updateChrome();alertControls();status("");}catch(err){status(err.message);renderSettings();}});
  };
 }
}
async function autoRefresh(){
 if(!ready||busy||savingFeed||document.querySelector("dialog[open]")||document.hidden||!reading)return;
 const min=data.preferences.foreground;if(!min)return;
 const due=data.feeds.filter(f=>Date.now()>=Math.max((f.next_foreground||0)*1000,(attempts.get(f.id)||0)+min*60000));
 if(due.length)await refresh(due,true);
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&reading)load().then(autoRefresh).catch(e=>status(e.message));});
if(reading)setInterval(async()=>{if(document.hidden||busy||document.querySelector("dialog[open]"))return;try{
 const old=JSON.stringify([data.categories,data.rules,data.feeds.map(f=>[f.id,f.last_fetch,f.unread,f.total])]);
 await load(false);if(old!==JSON.stringify([data.categories,data.rules,data.feeds.map(f=>[f.id,f.last_fetch,f.unread,f.total])]))await renderReader();
 await autoRefresh();
}catch(e){status(e.message);}},30000);
(async()=>{try{if(location.pathname==="/rss/manage/"){const c=params.get("category");location.replace(c?categoryURL(c,params.get("subcategory")||""):"/rss/");return;}await load(false);
 if(!localStorage.getItem("rss-preferences-migrated")){
  const old=localStorage.getItem("rss-auto-refresh");
  if(old!==null&&[0,5,15,30,60].includes(Number(old)))data.preferences=await api("preferences",{foreground:Number(old)});
  localStorage.setItem("rss-preferences-migrated","1");
 }
 if(view==="article")await loadArticle();else{await draw();await autoRefresh();}
}catch(e){status(e.message);}})();
