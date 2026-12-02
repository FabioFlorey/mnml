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
function readButton(i){const b=btn("",()=>mark(i,!i.read),i.read?"envelope":"envelope-open",i.read?"Mark unread":"Mark read");b.setAttribute("aria-pressed",String(!i.read));return b;}
async function api(name,body){
 const opt={headers:{"X-Local-RSS":"1"},cache:"no-store",signal:AbortSignal.timeout(30000)};
 if(body!==undefined){opt.method="POST";opt.headers["Content-Type"]="application/json";opt.body=JSON.stringify(body);}
 const r=await fetch("/api/rss/"+name,opt),d=await r.json();if(!r.ok)throw Error(d.error||"Request failed");return d;
}
function updateChrome(){
 const unreadCount=data.unread??data.feeds.reduce((n,f)=>n+f.unread,0);
 $("nav-unread").textContent=unreadCount?String(unreadCount):"";
 $("nav-saved").textContent=data.bookmarks?String(data.bookmarks):"";
 $("nav-reader").setAttribute("aria-label",tr("Categories")+", "+unreadCount+" "+tr("unread"));
 $("nav-saved").parentElement.setAttribute("aria-label",tr("Bookmarks")+", "+(data.bookmarks||0)+" "+tr("articles"));
 document.body.dataset.rssLayout=data.preferences.layout?"expanded":"compact";
 syncSortButtons();
 const originPath=view==="article"&&readingContext?new URL(readingContext.origin,location.origin).pathname:"";
 const path=reading?"/rss/":view==="article"?(["/rss/search/","/rss/bookmarks/","/rss/history/"].includes(originPath)?originPath:"/rss/"):"/rss/"+view+"/";
 for(const a of document.querySelectorAll(".rss-views button[data-route]"))if(a.dataset.route===path)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
}
// Gesture-only explanations use the same shared hold behavior and modal
// visual language as Sensors. A normal tap still performs the icon action.
const rssNavHelp={
 "/rss/":["Categories","Browse your feeds by folder and open a category to read its articles."],
 "/rss/search/":["Search","Find articles by title, source or content."],
 "/rss/bookmarks/":["Bookmarks","Open articles you have saved for later."],
 "/rss/history/":["History","Revisit articles you have opened."],
 "/rss/settings/":["Settings","Manage refresh intervals, reading preferences, filter rules and backups."]
};
const rssActionHelp={
 "unread":()=>["All posts / Unread only","All posts shows every article, including ones already read. Unread only hides articles you have read. Tap to switch."],
 "refresh-feeds":()=>["Refresh feeds",view==="category"?"Check the feeds in this category for new articles.":"Check all subscribed feeds for new articles."],
 "mark-all":()=>["Mark all read",view==="category"?"Mark articles in this category as read after confirmation.":"Mark all articles as read after confirmation."],
 "new-folder":()=>["New folder","Create a folder here to organize your feeds."],
 "add":()=>["Add feed","Subscribe to a website, channel or RSS feed."],
 "sort-newest":()=>["Newest","Show the most recently published articles first."],
 "sort-oldest":()=>["Oldest","Show the earliest published articles first."],
 "sort-source":()=>["Source","Group articles by source name, with the newest articles first within each source."],
 "sort-recent":()=>["Recently opened","Show articles in the order you last opened them, most recent first."],
 "folder-search-toggle":()=>["Search in folder","Find articles by title, source or content within this folder. Tap again to clear the search."],
 "folder-up":()=>["Parent folder","Return to the parent folder without changing its articles or subscriptions."],
 "new-rule":()=>["Add rule","Create a rule to hide, highlight or notify about matching articles."],
 "backup":()=>["Export backup","Export subscriptions, articles, bookmarks, settings and rules to a backup file."],
 "restore":()=>["Restore backup","Choose a backup file to restore RSS data after confirmation."],
 "export":()=>["Export OPML","Export the subscription list and folder structure as an OPML file."],
 "import":()=>["Import OPML","Import subscriptions and folders from an OPML file."],
 "rss-notification-enable":()=>["Enable RSS notifications","Allow Android to show notifications for matching RSS rules."],
 "previous-articles":()=>["Previous batch of articles","Show the previous group of articles in the current list."],
 "more":()=>["More articles","Load more articles or open the next group in the current list."],
 "save-feed":()=>["Save feed","Save the subscription URL, name and selected folder."]
};
const detailHelp={
 bookmark:["Bookmark article / Remove bookmark","Save this article for later in Bookmarks, or remove it from Bookmarks."],
 read:["Mark read / Mark unread","Change whether this article is counted as unread and shown by the unread filter."],
 extract:["Fetch article","Try to load the full article from its source without opening an external browser."],
 share:["Share article","Share the original article link using the system share menu."],
 copy:["Copy article link","Copy the original article URL to the clipboard."],
 note:["Save to Notes","Create a note containing the article title and original link."],
 previous:["Previous article","Open the preceding article in the originating reading list."],
 next:["Next article","Open the following article in the originating reading list."],
 play:["Play / Pause","Start or pause playback of this media."],
 stop:["Stop","Stop playback and release the media source."],
 fullscreen:["Fullscreen","Show the playing video in fullscreen."],
 stream:["Play","Open this stream in the native media player."],
 drm:["Widevine","Enter an HTTPS license URL to play a protected stream."],
 saveRule:["Save rule","Save this filter rule with its selected scope, match and action."]
};
function setupRssHelp(){
 const dialog=el("dialog");dialog.id="rss-icon-help";dialog.setAttribute("aria-labelledby","rss-help-title");
 const head=el("div",undefined,"app-dialog-head"),title=el("h2");title.id="rss-help-title";
 const close=btn("",()=>dialog.close(),"xmark","Close explanation");close.id="rss-help-close";
 const body=el("p");body.id="rss-help-body";head.append(title,close);dialog.append(head,body);document.body.append(dialog);
 // Only a new tap beginning and ending outside the panel dismisses it.
 // Releasing the original long press must not immediately close the help.
 const outside=e=>{
  const box=dialog.getBoundingClientRect();
  return e.target===dialog&&(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom);
 };
 let backdropPress=false;
 dialog.addEventListener("pointerdown",e=>{backdropPress=e.isPrimary&&e.button===0&&outside(e);});
 dialog.addEventListener("pointercancel",()=>{backdropPress=false;});
 dialog.addEventListener("click",e=>{const dismiss=backdropPress&&outside(e);backdropPress=false;if(dismiss){e.preventDefault();dialog.close();}});
 dialog.addEventListener("close",()=>{backdropPress=false;});
 const active=new Set(),bound=new WeakSet();
 const open=(definition,node)=>{
  const modal=[...document.querySelectorAll("dialog[open]")].at(-1);
  if(document.hidden||!node.isConnected||(modal&&!modal.contains(node)))return;
  const [name,description]=definition();title.textContent=tr(name);body.textContent=tr(description);document.body.append(dialog);dialog.showModal();
 };
 function bind(node,definition){
  if(bound.has(node))return node;bound.add(node);
  node.setAttribute("aria-description",tr("hold for explanation"));
  node.classList.add("rss-explain");
  const stop=AppUI.holdAction(node,()=>open(definition,node));
  node.addEventListener("pointerdown",e=>{if(e.isPrimary&&e.button===0)active.add(stop);});
  return node;
 }
 function withDisabled(node,definition){
  bind(node,definition);
  const target=el("span",undefined,"rss-disabled-help");node.before(target);target.append(node);
  bind(target,definition);
  const sync=()=>{
   target.classList.toggle("help-disabled",node.disabled);
   if(node.disabled){
    target.tabIndex=0;target.setAttribute("role","button");target.setAttribute("aria-label",tr(definition()[0]));
   }else{target.removeAttribute("tabindex");target.removeAttribute("role");target.removeAttribute("aria-label");}
  };
  new MutationObserver(sync).observe(node,{attributes:true,attributeFilter:["disabled"]});sync();
  target.addEventListener("keydown",e=>{if(node.disabled&&e.target===target&&["Enter"," "].includes(e.key)){e.preventDefault();open(definition,target);}});
  return target;
 }
 for(const node of document.querySelectorAll(".rss-views button[data-route]")){
  const route=node.dataset.route,definition=rssNavHelp[route];
  if(definition){bind(node,()=>definition);node.onclick=()=>location.assign(route);}
 }
 for(const [id,definition] of Object.entries(rssActionHelp)){
  const node=$(id);if(!node)continue;
  if(["refresh-feeds","mark-all"].includes(id))withDisabled(node,definition);else bind(node,definition);
 }
 const cancel=()=>{for(const stop of active)stop();active.clear();};
 for(const event of ["pointerup","pointercancel"])document.addEventListener(event,cancel);
 document.addEventListener("pointerdown",e=>{if(!e.isPrimary)cancel();},true);
 document.addEventListener("touchstart",e=>{if(e.touches.length!==1)cancel();},{passive:true,capture:true});
 document.addEventListener("scroll",cancel,true);
 document.addEventListener("visibilitychange",()=>{cancel();if(document.hidden&&dialog.open)dialog.close();});
 addEventListener("pagehide",cancel);
 return {bind,withDisabled};
}
const rssHelp=setupRssHelp();
const ruleSave=document.querySelector("#rule-form button[type=submit]");
if(ruleSave)rssHelp.bind(ruleSave,()=>detailHelp.saveRule);
function explain(node,key){return rssHelp.bind(node,()=>detailHelp[key]);}
function explainDisabled(node,key){return rssHelp.withDisabled(node,()=>detailHelp[key]);}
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
 AppIcons.set(b,shareIcons[kind],label);b.dataset.shareKind=kind;
 b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn(b);}catch(e){if(e.name!=="AbortError")status(e.message||"Action failed");}finally{b.disabled=false;}};
 return b;
}
async function copyArticleLink(url){
 try{if(!navigator.clipboard?.writeText)throw Error("Clipboard unavailable");await navigator.clipboard.writeText(url);status("Link copied");}
 catch{await AppUI.ask("Copy article link",url,{maxLength:2048});}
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
// Article menus must escape the swipe clipping area, remain above the
// next row, and fit in the viewport even beside the bottom edge.
function placeArticleMenu(menu){
 const panel=menu.querySelector(".app-menu-panel"),anchor=menu.closest(".rss-item")?.querySelector(".rss-article-title");
 if(!menu.open||!panel||!anchor)return;
 const viewport=window.visualViewport,w=viewport?.width||innerWidth,h=viewport?.height||innerHeight;
 const left=viewport?.offsetLeft||0,top=viewport?.offsetTop||0,gap=8;
 const a=anchor.getBoundingClientRect(),point=menu.articlePress;
 const r=point?{right:point.x,top:point.y,bottom:point.y}:a;
 panel.style.maxWidth=Math.max(0,w-gap*2)+"px";
 panel.style.maxHeight=Math.max(44,h-gap*2)+"px";
 const height=panel.getBoundingClientRect().height,below=top+h-gap-r.bottom,above=r.top-top-gap;
 const up=below<height&&above>below;
 panel.style.maxHeight=Math.max(44,up?above:below)+"px";
 const p=panel.getBoundingClientRect();
 panel.style.left=Math.max(left+gap,Math.min(r.right-p.width,left+w-p.width-gap))+"px";
 panel.style.top=Math.max(top+gap,Math.min(up?r.top-p.height:r.bottom,top+h-p.height-gap))+"px";
}
document.addEventListener("toggle",e=>{
 const menu=e.target;
 if(menu.matches?.(".rss-item-controls .app-action-menu")&&menu.open)placeArticleMenu(menu);
},true);
document.addEventListener("keydown",e=>{
 if(e.key==="Escape"){
  const menu=document.querySelector(".rss-item-controls .app-action-menu[open]");
  if(menu){menu.open=false;menu.closest(".rss-item")?.querySelector(".rss-article-title")?.focus({preventScroll:true});}
 }
},true);
function closeArticleMenus(e){
 for(const menu of document.querySelectorAll(".rss-item-controls .app-action-menu[open]")){
  // Scrolling the menu itself is allowed.
  if(e?.target instanceof Node&&menu.contains(e.target))continue;
  menu.open=false;
 }
}
document.addEventListener("scroll",closeArticleMenus,true);
window.addEventListener("resize",closeArticleMenus);
window.visualViewport?.addEventListener("resize",closeArticleMenus);
function card(i){
 const a=el("article",undefined,"rss-item"+(i.read?" read":"")),body=el("div",undefined,"rss-article-body"),txt=el("div",undefined,"rss-article-text");
 a.dataset.id=String(i.id);a.dataset.signature=JSON.stringify(i);
 if(i.highlighted)a.classList.add("highlighted");
 const title=el("a",i.title,"rss-article-title");title.href="/rss/article/?id="+i.id;
 title.addEventListener("click",()=>{
  const filter=articleFilter();if(view==="category")filter.unread=true;
  const origin=view==="search"?"/rss/search/?"+new URLSearchParams({q:filter.q}):location.pathname+location.search;
  const order=view==="history"?[...document.querySelectorAll("#articles article")].map(x=>Number(x.dataset.id)):null;
  rememberPosition();rememberReading(i.id,{filter,origin,order});
 });
 if(i.video){const video=el("span",undefined,"rss-video-label");video.append(AppIcons.svg("play"));video.setAttribute("aria-label","Video");txt.append(video);}
 txt.append(title);if(i.summary)txt.append(el("p",i.summary.length>180?i.summary.slice(0,180)+"…":i.summary));
 const img=thumb(i,i.video?"video-thumbnail":"");if(img){body.classList.add("has-image");body.append(img);}
 body.append(txt);
 const meta=el("div",undefined,"rss-meta"),controls=el("div",undefined,"rss-item-controls");
 const source=el("span",undefined,"rss-source");
 if(data.preferences.images){const icon=el("img",undefined,"rss-favicon");icon.alt="";icon.loading="lazy";icon.src="/api/rss/icon/"+i.feed_id;icon.onerror=()=>icon.remove();source.append(icon);}
 source.append(el("span",[i.source||names().get(i.feed_id),stamp(i.published)].filter(Boolean).join(" · ")));meta.append(source);
 const menu=AppUI.menu("Article actions",[bookmarkButton(i),readButton(i),...shareActions(i).children]);
 menu.querySelector("summary").hidden=true;
 menu.querySelector("summary").tabIndex=-1;
 controls.append(menu);
 meta.append(controls);a.append(body,meta);
 const feedback=el("div",undefined,"rss-swipe-action"),surface=el("div",undefined,"rss-swipe-surface");feedback.hidden=true;surface.append(body,meta);a.replaceChildren(feedback,surface);
 let start=null,suppress=false,axis=null;
 const reset=()=>{start=null;axis=null;delete a.dataset.swiping;surface.style.transform="";feedback.hidden=true;};
 holdContext(a,point=>{
  reset();
  if(!menu.isConnected)return;
  menu.articlePress=point;
  menu.open=true;
  placeArticleMenu(menu);
  menu.querySelector(".app-menu-panel button:not(:disabled)")?.focus({preventScroll:true});
 },{article:true});
 const actionName=dx=>dx>0?(i.read?"Mark unread":"Mark read"):(i.bookmarked?"Remove bookmark":"Bookmark");
 a.addEventListener("touchstart",e=>{reset();if(e.target.closest("button,details")||a.querySelector(".app-action-menu[open]")||e.touches.length!==1)return;start=[e.touches[0].clientX,e.touches[0].clientY];},{passive:true});
 a.addEventListener("touchmove",e=>{
  if(!start||e.touches.length!==1){reset();return;}
  const t=e.touches[0],dx=t.clientX-start[0],dy=t.clientY-start[1];
  if(!axis&&Math.max(Math.abs(dx),Math.abs(dy))>10)axis=Math.abs(dx)>Math.abs(dy)*1.5?"x":"y";
  if(axis!=="x")return;
  if(e.cancelable)e.preventDefault();
  a.dataset.swiping="true";feedback.hidden=false;feedback.textContent=tr(actionName(dx));feedback.classList.toggle("right",dx<0);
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
function holdContext(node,openMenu,{article=false}={}){
 let press=null,timer=0,held=false,suppressUntil=0;
 const stop=()=>{clearTimeout(timer);timer=0;press=null;};
 const open=point=>{const modal=[...document.querySelectorAll("dialog[open]")].at(-1);if(!modal||modal.contains(node))openMenu(point);};
 const insideMenu=e=>article&&!!e.target.closest(".app-action-menu");
 const menuOpen=()=>article&&!!node.querySelector(".app-action-menu[open]");
 node.classList.add(article?"rss-hold-article":"rss-hold-folder");

 node.addEventListener("pointerdown",e=>{
  if(insideMenu(e)||menuOpen())return;
  if(!e.isPrimary||e.button!==0){stop();return;}
  stop();held=false;suppressUntil=0;press={id:e.pointerId,x:e.clientX,y:e.clientY};
  timer=setTimeout(()=>{if(!press)return;const point={x:press.x,y:press.y};held=true;suppressUntil=performance.now()+1200;stop();open(point);},500);
 });
 node.addEventListener("pointermove",e=>{if(press&&e.pointerId===press.id&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)stop();});
 for(const type of ["pointerup","pointercancel","pointerleave","lostpointercapture"])node.addEventListener(type,stop);
 node.addEventListener("click",e=>{if(insideMenu(e))return;if(held||performance.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();held=false;}},true);
 node.addEventListener("contextmenu",e=>{if(insideMenu(e))return;e.preventDefault();if(menuOpen())return;stop();held=true;suppressUntil=performance.now()+1200;open({x:e.clientX,y:e.clientY});});
 node.addEventListener("keydown",e=>{if(!insideMenu(e)&&(e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10"))){e.preventDefault();open();}});
 if(article)node.addEventListener("touchstart",e=>{if(e.touches.length!==1)stop();},{passive:true});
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
 const n=unread?counts.unread:counts.total,end=el("span",undefined,"rss-folder-open"),count=el("span",undefined,"rss-row-count");
 count.append(el("span",String(n)),el("small",tr(unread?"unread":n===1?"article":"articles")));
 end.append(count,AppIcons.svg("chevron-right"));link.append(end);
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
  const up=$("folder-up");up.dataset.route="subcategory" in scope?categoryURL(scope.category):"/rss/";
  up.onclick=()=>location.assign(up.dataset.route);
  up.setAttribute("aria-label","subcategory" in scope?tr("Parent folder")+": "+scope.category:tr("Back to folders"));
  if(!("subcategory" in scope))for(const c of data.categories.filter(c=>c.category===scope.category&&c.subcategory))nav.append(categoryLink(c.category,c.subcategory,countsFor(c.category,c.subcategory)));
  return results(true,true);
 }
 const list=$("articles");list.replaceChildren();
 const cats=data.categories.filter(c=>!c.subcategory);
 listInitialized=true;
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
function syncSortButtons(){
 for(const button of document.querySelectorAll(".rss-list-toolbar [data-sort]"))button.setAttribute("aria-pressed",String(button.dataset.sort===sort));
}
function articleFilter(){
 const input=view==="search"?$("search-query"):view==="category"?$("folder-search-query"):null;
 return {...scope,q:input?.value.trim()||"",bookmarked:view==="bookmarks",history:view==="history",unread:view==="category"&&unread,sort:sort==="recent"?undefined:sort};
}
function articleCount(total=null){
 const node=$("rss-count");if(!node)return;
 $("rss-count-value").textContent=total===null?"—":String(total);
 $("rss-count-label").textContent=tr(total===1?"article":"articles");
 node.setAttribute("aria-label",tr("Article count")+(total===null?"":": "+total));
}
const LIST_LIMIT=120;
let listStart=0,restoringPosition=false,listInitialized=false;
function positionRoute(){return view==="search"?"/rss/search/":location.pathname+location.search;}
function articleRows(){return $("articles")?.querySelectorAll("article[data-id]")||[];}
const savedPosition=(listView||view==="reader")?AppUI.position.get(positionRoute()):null;
function rememberPosition(){
 if(!listInitialized||restoringPosition||loadingResults)return;
 const filter=listView?articleFilter():null;
 AppUI.position.put(positionRoute(),AppUI.position.capture(articleRows(),{filter,start:listStart,count:offset-listStart}));
}
if(listView||view==="reader")window.addEventListener("pagehide",rememberPosition);

function observeMore(){
 const more=$("more");if(!paginationObserver||!more)return;
 paginationObserver.disconnect();
 if(!more.hidden&&!document.hidden&&!restoringPosition&&offset-listStart<LIST_LIMIT)paginationObserver.observe(more);
}
async function results(reset=true,preserve=false,target=null){
 if((!reset||target!==null)&&(loadingResults||(!reset&&$("more").hidden)))return;
 const version=++queryVersion,list=$("articles"),filter=articleFilter();
 paginationObserver?.disconnect();loadingResults=true;$("more").disabled=true;
 try{
  if(view==="search"&&!filter.q){list.replaceChildren();$("more").hidden=true;$("previous-articles").hidden=true;offset=listStart=0;articleCount();status("");return;}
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
  articleCount(total);status("");
  if(!total)list.replaceChildren(el("p",tr(view==="bookmarks"?"No bookmarks.":view==="history"?"No reading history.":view==="category"&&unread&&!filter.q?"No unread articles.":"No matching articles."),"rss-empty"));
  listInitialized=true;observeMore();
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
 if(!detail||extracting||!canExtract(detail)||detail.extracted||!detail.url)return;
 extracting=true;renderArticle();status("Fetching…");
 try{
  const d=await api("extract",{id:detail.id});
  // Keep the latest local bookmark/read state if changed while fetching.
  detail.content=d.content;detail.blocks=d.blocks;detail.extracted=d.extracted;renderArticle();status("");
 }catch(e){status(e.message||"Could not fetch full article");}
 finally{extracting=false;renderArticle();}
}
function translationActions(i){
 const url=articleURL(i.url);if(!url)return null;
 const group=el("div",undefined,"rss-translation-actions");
 const original=el("a","ORIGINAL","rss-original");original.href=url;original.target="_blank";original.rel="noopener noreferrer";original.setAttribute("aria-label",youtubeArticle(i)?"Watch on YouTube":"Open original article");group.append(original);
 if(!youtubeArticle(i))for(const [lang,label] of [["en","ENG"],["it","ITA"]]){
  const a=el("a",label),target=new URL("https://translate.google.com/translate");
  target.search=new URLSearchParams({sl:"auto",tl:lang,u:url}).toString();
  a.href=target.href;a.target="_blank";a.rel="noopener noreferrer";a.setAttribute("aria-label","Translate website to "+(lang==="en"?"English":"Italian")+" with Google Translate");
  group.append(a);
 }
 return group;
}
// A single safe article renderer. The API returns typed blocks, never
// publisher HTML; resource URLs are opaque same-origin item/media keys.
function youtubeArticle(i){try{return ["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com","youtu.be","www.youtu.be"].includes(new URL(i.url).hostname);}catch{return false;}}
function canExtract(i){try{return !youtubeArticle(i)&&!/[.](mp4|webm|mov|m4v|ogv|mp3|m4a|aac|ogg|wav|flac|opus|m3u8|mpd)$/i.test(new URL(i.url).pathname);}catch{return false;}}
let articleBody=null,articleBodyKey="",activeMedia=null;
function disposeMedia(){
 if(!articleBody)return;
 for(const m of articleBody.querySelectorAll("audio,video")){m.pause();m.removeAttribute("src");m.load();}
 activeMedia=null;articleBody=null;articleBodyKey="";
}
function playbackBlock(i,b,url){
 const box=el("figure",undefined,"rss-player "+(b.kind==="video"?"rss-player-video":"rss-player-audio"));
 const m=el(b.kind);m.preload="none";m.setAttribute("playsinline","");m.setAttribute("aria-label",b.label||tr(b.kind==="video"?"Video":"Audio"));m.hidden=true;
 const tools=el("div",undefined,"rss-player-controls"),play=btn("",()=>{},"play","Play"),stop=btn("",()=>{},"stop","Stop"),seek=el("input"),time=el("span","0:00","rss-player-time"),notice=el("span","","rss-player-status");
 seek.type="range";seek.min="0";seek.max="1";seek.step=".1";seek.value="0";seek.disabled=true;seek.setAttribute("aria-label",tr("Seek"));
 notice.setAttribute("role","status");notice.hidden=true;
 const stamp=t=>Number.isFinite(t)?Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0"):"—";
 const sync=()=>{const paused=m.paused||m.ended;const label=paused?"Play":"Pause";if(play.getAttribute("aria-label")!==tr(label))AppIcons.set(play,paused?"play":"pause",label);seek.disabled=!Number.isFinite(m.duration)||m.duration<=0;if(!seek.disabled){seek.max=String(m.duration);seek.value=String(m.currentTime);}time.textContent=stamp(m.currentTime)+(Number.isFinite(m.duration)?" / "+stamp(m.duration):"");};
 play.onclick=async()=>{
  if(!m.paused){m.pause();return;}
  if(activeMedia&&activeMedia!==m)activeMedia.pause();
  activeMedia=m;notice.hidden=true;
  if(!m.hasAttribute("src")){m.src=url;if(b.kind==="video")m.hidden=false;}
  try{await m.play();}catch{notice.hidden=false;notice.textContent=tr("Media unavailable");sync();}
 };
 stop.onclick=()=>{m.pause();if(m.readyState)try{m.currentTime=0;}catch{}m.removeAttribute("src");m.load();if(b.kind==="video")m.hidden=true;notice.hidden=true;sync();};
 seek.oninput=()=>{if(Number.isFinite(m.duration))m.currentTime=Number(seek.value);};
 for(const event of ["loadedmetadata","durationchange","timeupdate","play","pause","ended","emptied"])m.addEventListener(event,sync);
 m.addEventListener("error",()=>{if(!m.hasAttribute("src"))return;notice.hidden=false;notice.textContent=tr("Media unavailable");sync();});
 tools.append(explain(play,"play"),explain(stop,"stop"),seek,time);
 if(b.kind==="video"){
  const full=btn("",()=>{if(m.hasAttribute("src"))(m.requestFullscreen?.()||Promise.resolve()).catch(()=>{});},"expand","Fullscreen");tools.append(explain(full,"fullscreen"));
 }
 const cap=el("figcaption",b.label||tr(b.kind==="video"?"Video":"Audio"));box.append(cap,m,tools,notice);
 return box;
}
let streamToken=0,streamPending=null;
window.peaRssStreamResult=(token,error)=>{
 if(!streamPending||token!==streamPending.token)return;
 const {buttons,notice}=streamPending;clearTimeout(streamPending.timer);streamPending=null;
 for(const b of buttons)b.disabled=false;
 notice.hidden=!error;notice.textContent=error?tr(error):"";
};
function streamBlock(i,b){
 const box=el("figure",undefined,"rss-player rss-stream"),cap=el("figcaption",b.label||b.kind.toUpperCase()),tools=el("div",undefined,"rss-player-controls"),notice=el("span","","rss-player-status");
 notice.hidden=true;notice.setAttribute("role","status");
 if(!window.PeaNative?.rssPlayStream){
  const a=el("a",undefined,"rss-external-media");a.href=articleURL(b.url);a.target="_blank";a.rel="noopener noreferrer";a.append(AppIcons.svg("play"),el("span",tr("Open stream")));box.append(cap,a);return box;
 }
 const open=license=>{
  if(streamPending||!box.isConnected||!detail||detail.id!==i.id||document.hidden)return;
  for(const m of articleBody?.querySelectorAll("audio,video")||[])m.pause();
  notice.hidden=true;const token=++streamToken,buttons=[play,drm];for(const n of buttons)n.disabled=true;
  streamPending={token,buttons,notice,timer:setTimeout(()=>window.peaRssStreamResult(token,"Stream unavailable"),15000)};
  window.PeaNative.rssPlayStream(i.id,b.key,license,token);
 };
 const play=btn("",()=>open(""),"play","Play"),drm=btn("",async()=>{
  const license=await AppUI.ask("Widevine license URL","",{title:"Widevine",inputMode:"url",maxLength:2048,confirmLabel:"Play"});
  if(!license?.trim())return;
  try{const u=new URL(license.trim());if(u.protocol!=="https:"||u.username||u.password||u.hash||u.port)throw Error();open(u.href);}catch{notice.hidden=false;notice.textContent=tr("Use an HTTPS license URL");}
 },"gear","Widevine");
 tools.append(play,drm,el("span",b.kind.toUpperCase(),"rss-player-time"));explainDisabled(play,"stream");explainDisabled(drm,"drm");box.append(cap,tools,notice);return box;
}
function renderArticleBody(i){
 const blocks=Array.isArray(i.blocks)?i.blocks:[];
 const key=JSON.stringify([i.id,i.content,i.summary,blocks,!!data.preferences.images]);
 if(articleBody&&key===articleBodyKey)return articleBody;
 disposeMedia();articleBodyKey=key;
 const body=el("div",undefined,"rss-detail-content");articleBody=body;
 if(!blocks.some(b=>b.kind==="text")&&(i.content||i.summary))body.append(el("p",i.content||i.summary));
 if(!blocks.length)return body;
 for(const b of blocks){
  if(b.kind==="text"){body.append(el("p",b.text));continue;}
  if(b.kind==="external"){
   const url=articleURL(b.url);if(!url)continue;
   const a=el("a",undefined,"rss-external-media");a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.append(AppIcons.svg("play"),el("span",b.label||tr("Watch on YouTube")));body.append(a);continue;
  }
  if(!/^[a-f0-9]{32}$/.test(b.key||""))continue;
  const url="/api/rss/media/"+i.id+"/"+b.key;
  if(b.kind==="image"){
   if(!data.preferences.images)continue;
   const f=el("figure",undefined,"rss-inline-image"),img=el("img");img.alt=b.label||"";img.loading="lazy";img.decoding="async";img.src=url;
   img.onerror=()=>{f.remove();};f.append(img);if(b.label)f.append(el("figcaption",b.label));body.append(f);
  }else if(b.kind==="video"||b.kind==="audio")body.append(playbackBlock(i,b,url));
  else if(b.kind==="hls"||b.kind==="dash")body.append(streamBlock(i,b));
 }
 return body;
}
window.addEventListener("pagehide",disposeMedia);
document.addEventListener("visibilitychange",()=>{if(document.hidden)for(const m of articleBody?.querySelectorAll("audio,video")||[])m.pause();});
function renderArticle(){
 const p=$("article-detail");if(!detail){disposeMedia();p.replaceChildren();return;}
 const i=detail,title=el("h2",i.title,"rss-detail-title"),meta=el("p",[i.source,stamp(i.published)].filter(Boolean).join(" · "),"rss-empty"),actions=el("div",undefined,"rss-article-actions"),img=Array.isArray(i.blocks)&&i.blocks.some(b=>b.kind==="image"&&b.url===i.image)?null:thumb(i,"rss-detail-image");
 const head=document.createDocumentFragment();if(i.video){const video=el("span",undefined,"rss-video-label");video.append(AppIcons.svg("play"));video.setAttribute("aria-label","Video");head.append(video);}
 head.append(title,meta);
 actions.setAttribute("role","group");actions.setAttribute("aria-label",tr("Article actions"));
 actions.append(explain(bookmarkButton(i),"bookmark"),explain(readButton(i),"read"));
 if(canExtract(i)&&i.url&&!i.extracted){const fetch=btn("FETCH ARTICLE",fetchFullArticle);fetch.disabled=extracting;actions.append(fetch);explainDisabled(fetch,"extract");}
 const shares=shareActions(i);for(const button of [...shares.children])actions.append(explain(button,button.dataset.shareKind));
 head.append(actions);const links=translationActions(i);if(links)head.append(links);if(img)head.append(img);const body=renderArticleBody(i);
 for(const child of [...p.children])if(child!==body)child.remove();
 p.prepend(head);if(body.parentElement!==p)p.append(body);
 const nav=el("div",undefined,"rss-detail-nav");
 for(const [label,id,icon] of [["Previous article",articleNeighbors.previous,"arrow-left"],["Next article",articleNeighbors.next,"arrow-right"]])if(id){
  const direction=label==="Previous article"?"previous":"next";
  const button=explain(btn("",()=>navigateArticle(id),icon,label),direction);button.dataset.direction=direction;nav.append(button);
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
async function draw(){renderSubscriptions();if(reading)await renderReader();else if(listView)await results(true,restoringPosition);else if(view==="settings")renderSettings();}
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
 const rows=el("div",undefined,"rss-subscription-rows"),add=rssHelp.bind(btn("",()=>form(null,c),"plus","Add feed"),rssActionHelp.add);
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
 else label.append(el("small",String(f.total)+" "+tr(f.total===1?"article":"articles")));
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
 $("rss-alert-status").textContent=tr(!native?"Native Android notifications are available in mnml.":!allowed?"Enable notifications in Android.":"Matching new articles will notify.")+" · "+tr(data.preferences.background?"Background refresh on":"Background refresh off");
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
 $("rss-rule-count").textContent=rules.length+" "+tr(rules.length===1?"rule":"rules");
 for(const r of rules){
  const target=ruleTargetName(r);
  if(ruleScopeView!=="general"&&target!==lastTarget){list.append(el("h3",target,"rss-rule-target"));lastTarget=target;}
  const row=el("div",undefined,"rss-feed-row rss-rule-row"),open=btn("",()=>openRuleEditor(r));
  open.className="rss-rule-open";open.append(el("strong",r.keyword),el("small",tr(r.kind==="regex"?"Regex":"Keyword")+" · "+tr(fieldNames[r.field||"all"])+" · "+tr(r.mode)));
  open.setAttribute("aria-label","Edit rule "+r.keyword);
  const remove=btn("DELETE",async()=>{if(await AppUI.ask("Delete this rule?",null,{title:"Delete rule",confirmLabel:"Delete"})){await api("rule",{id:r.id,remove:true});await load();}});
  const menu=AppUI.menu(tr("Rule actions"),[btn("",()=>openRuleEditor(r),"pen","Edit rule"),remove]);
  menu.classList.add("rss-folder-menu","rss-rule-menu");menu.querySelector("summary").hidden=true;
  open.setAttribute("aria-description",tr("Hold for rule actions"));
  AppUI.holdAction(open,()=>openFolderMenu(menu));
  row.append(open,menu);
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
// A sectioned control panel. Keep existing preference IDs/API and save
// semantics; selectors are presentation, not a new settings schema.
const SETTINGS_SECTIONS={
 refresh:["Refresh","Choose when feeds refresh and which conditions apply."],
 reading:["Reading","Choose article appearance and reading behavior."],
 storage:["Storage","Manage article retention and the local image cache."],
 filters:["Filters","Manage rules that hide, highlight or notify about articles."],
 data:["Data","Export, restore or transfer RSS data and subscriptions."]
};
const PREF_NUMBERS={
 foreground:{title:"While open",presets:[0,1,5,15,30,60,120,360,1440,10080],unit:"min",zero:"Off",help:"Refresh interval while browsing RSS. Off disables automatic refresh while open."},
 background:{title:"While closed",presets:[0,15,30,60,120,360,720,1440,10080],unit:"min",zero:"Off",help:"Refresh when RSS is closed. Android background checks run no more often than every 15 minutes and may be delayed."},
 retention:{title:"Articles per feed",presets:[1,50,100,250,500,1000,2500,5000,10000],unit:"articles",help:"Limit the number of unbookmarked articles retained per feed. Bookmarked articles are protected."},
 days:{title:"Delete unbookmarked after",presets:[0,7,14,30,90,180,365,730,36500],unit:"days",zero:"Never",help:"Remove older unbookmarked articles during refresh. Never disables the age limit."},
 image_mb:{title:"Image cache",presets:[0,10,20,40,80,120,160,200],unit:"MiB",help:"Maximum disk space for downloaded images. Zero disables the image cache."}
};
const PREF_TOGGLES={
 adaptive:["Adaptive intervals","Check quiet feeds less often, without going below the chosen interval."],
 wifi_only:["Background: Wi-Fi only","Allow background refresh only on Wi-Fi."],
 charging_only:["Background: charging only","Allow background refresh only while charging."],
 auto_extract:["Fetch full articles on open","Try to load the full article when opening it. Off uses the feed content until requested."],
 dedup:["Hide duplicate links","Show one entry when several feeds contain the same article URL."],
 images:["Remote images and icons","Load remote article images and feed icons. Off reduces network use."]
};
let settingsSection="refresh",preferenceQueue=Promise.resolve(),prefFeedbackTimer=0,confirmingPreference=false,prefFailure=false;
const pendingPreferences=new Map();
function selectSettingsSection(key){
 if(!Object.hasOwn(SETTINGS_SECTIONS,key))return;
 for(const menu of document.querySelectorAll(".rss-rule-menu[open]"))menu.open=false;
 settingsSection=key;
 $("rss-settings-title").textContent=tr(SETTINGS_SECTIONS[key][0]);
 for(const button of document.querySelectorAll(".rss-settings-nav [data-section]"))button.setAttribute("aria-pressed",String(button.dataset.section===key));
 for(const panel of document.querySelectorAll("[data-settings-panel]"))panel.hidden=panel.dataset.settingsPanel!==key;
}
function effectivePreference(key){return pendingPreferences.get(key)?.value??data.preferences[key];}
function numberParts(key,value){
 const p=PREF_NUMBERS[key];
 if(!Number.isInteger(value))return ["—",""];
 if(value===0&&p.zero)return [tr(p.zero),""];
 if(p.unit==="min"&&value>=60&&value%60===0){
  if(value%1440===0)return [String(value/1440),tr(value===1440?"day":"days")];
  return [String(value/60),tr(value===60?"hour":"hours")];
 }
 return [String(value),tr(p.unit==="articles"&&value===1?"article":p.unit==="days"&&value===1?"day":p.unit)];
}
function renderPreferenceControls(){
 for(const [key,value] of Object.entries(data.preferences)){
  const field=$("pref-"+key);if(!field)continue;
  const shown=effectivePreference(key);
  if(field.type==="checkbox")field.checked=Boolean(shown);else field.value=String(shown);
  const number=PREF_NUMBERS[key];
  if(number){
   const row=field.closest(".rss-pref-number"),[amount,unit]=numberParts(key,shown);
   row.querySelector(".rss-pref-amount").textContent=amount;row.querySelector(".rss-pref-unit").textContent=unit;
   const pick=row.querySelector("[data-pick]");pick.setAttribute("aria-label",tr(number.title)+": "+[amount,unit].filter(Boolean).join(" "));
   for(const arrow of row.querySelectorAll("[data-step]"))arrow.disabled=Number(arrow.dataset.step)<0?!number.presets.some(n=>n<shown):!number.presets.some(n=>n>shown);
  }
  if(key==="layout")for(const button of $("rss-layout-options").children)button.setAttribute("aria-pressed",String(Number(button.dataset.layout)===shown));
 }
 const hasBackground=effectivePreference("background")>0;
 $("android-rss-schedule").hidden=!window.PeaNative||!hasBackground;
 for(const key of ["wifi_only","charging_only"]){
  const field=$("pref-"+key);
  // Preserve the saved state even while background refresh is off.
  field.closest("label").classList.toggle("rss-inactive-pref",!hasBackground);
 }
}
function preferenceFeedback(text){
 clearTimeout(prefFeedbackTimer);
 const node=$("rss-pref-feedback");node.textContent=tr(text);
 if(text==="Saved.")prefFeedbackTimer=setTimeout(()=>{if(!pendingPreferences.size)node.textContent="";},1400);
}
function enqueuePreference(key,value){
 if(!pendingPreferences.size){prefFailure=false;status("");}
 const request={value};pendingPreferences.set(key,request);renderPreferenceControls();preferenceFeedback("Saving");
 preferenceQueue=preferenceQueue.then(async()=>{
  try{data.preferences=await api("preferences",{[key]:value});updateChrome();alertControls();}
  catch(err){prefFailure=true;status(err.message);}
  finally{
   if(pendingPreferences.get(key)===request)pendingPreferences.delete(key);
   renderPreferenceControls();
   if(!pendingPreferences.size)preferenceFeedback(prefFailure?"Not saved":"Saved.");
  }
 });
}
async function setPreference(key,value){
 const field=$("pref-"+key);if(!field||!ready||confirmingPreference)return;
 const old=effectivePreference(key);
 const number=PREF_NUMBERS[key];
 if(!Number.isInteger(value)||(number?(value<Number(field.min)||value>Number(field.max)):(value!==0&&value!==1))){
  status("Enter a valid whole number.");renderPreferenceControls();return;
 }
 if(value===old){renderPreferenceControls();return;}
 // Retention is applied on subsequent refreshes and can discard old data.
 const restrictive=key==="retention"&&value<old||key==="days"&&value>0&&(old===0||value<old);
 if(restrictive){
  renderPreferenceControls();confirmingPreference=true;
  let answer=false;
  try{answer=await AppUI.ask("This limit can delete older unbookmarked articles during refresh. Bookmarked articles are kept. Continue?",null,{title:tr(number.title),confirmLabel:"Confirm"});}
  finally{confirmingPreference=false;}
  if(!answer)return;
 }
 enqueuePreference(key,value);
}
async function choosePreference(key){
 if(!ready||confirmingPreference)return;
 const p=PREF_NUMBERS[key],field=$("pref-"+key),current=effectivePreference(key);
 const values=[...new Set([...p.presets,current])].sort((a,b)=>a-b);
 const choosing=AppUI.choose(tr(p.title),[...values.map(n=>({value:String(n),label:numberParts(key,n).filter(Boolean).join(" ")})),{value:"custom",label:tr("Custom")}],String(current));
 const chooser=[...document.querySelectorAll(".app-choice-dialog[open]")].at(-1);
 if(chooser){
  const outside=e=>{const box=chooser.getBoundingClientRect();return e.target===chooser&&(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom);};
  let pressed=false;
  chooser.addEventListener("pointerdown",e=>{pressed=e.isPrimary&&e.button===0&&outside(e);});
  chooser.addEventListener("pointercancel",()=>{pressed=false;});
  chooser.addEventListener("click",e=>{const dismiss=pressed&&outside(e);pressed=false;if(dismiss){e.preventDefault();chooser.close();}});
 }
 const answer=await choosing;
 if(answer===null)return;
 if(answer==="custom"){
  const input=await AppUI.ask(tr(p.title)+" ("+field.min+"–"+field.max+" "+tr(p.unit)+")",String(current),{title:tr("Custom"),maxLength:5,inputMode:"numeric",confirmLabel:"Confirm"});
  if(input===null)return;
  if(!/^\d+$/.test(input.trim())){status("Enter a valid whole number.");return;}
  return setPreference(key,Number(input.trim()));
 }
 return setPreference(key,Number(answer));
}
function makeLayoutPreview(expanded){
 // Representative local article using the actual list geometry classes.
 // No publisher data, remote image or canvas simulation is needed.
 const preview=el("span",undefined,"rss-layout-preview");preview.dataset.rssLayout=expanded?"expanded":"compact";
 preview.setAttribute("aria-hidden","true");
 const body=el("span",undefined,"rss-article-body has-image"),image=el("span",undefined,"rss-layout-image"),copy=el("span",undefined,"rss-article-text");
 image.append(AppIcons.svg("image"));
 copy.append(el("span",tr("Article title"),"rss-layout-sample-title"),el("span",tr("Article summary"),"rss-layout-sample-summary"));
 body.append(image,copy);preview.append(body,el("span",tr("Source")+" · 12:00","rss-layout-sample-meta"));return preview;
}
function initSettingsPanel(){
 const initial=params.get("section");
 const deep=params.has("rule_scope")||location.hash==="#manage-rules";
 selectSettingsSection(deep?"filters":location.hash==="#manage-data"?"data":Object.hasOwn(SETTINGS_SECTIONS,initial)?initial:"refresh");
 for(const button of document.querySelectorAll(".rss-settings-nav [data-section]")){
  const key=button.dataset.section;button.onclick=()=>selectSettingsSection(key);
  rssHelp.bind(button,()=>SETTINGS_SECTIONS[key]);
 }
 for(const [key,p] of Object.entries(PREF_NUMBERS)){
  const row=$("pref-"+key).closest(".rss-pref-number"),pick=row.querySelector("[data-pick]");
  pick.onclick=()=>choosePreference(key).catch(err=>status(err.message));rssHelp.bind(pick,()=>[p.title,p.help]);
  for(const arrow of row.querySelectorAll("[data-step]")){
   const direction=Number(arrow.dataset.step);
   arrow.onclick=()=>{
    if(!ready||confirmingPreference)return;
    const value=effectivePreference(key),next=direction<0?p.presets.filter(n=>n<value).at(-1):p.presets.find(n=>n>value);
    if(next!==undefined)setPreference(key,next).catch(err=>status(err.message));
   };
   rssHelp.bind(arrow,()=>[direction<0?"Previous preset":"Next preset",p.help]);
  }
 }
 for(const [key,help] of Object.entries(PREF_TOGGLES)){
  const field=$("pref-"+key),label=field.closest("label");
  rssHelp.bind(label,()=>help);rssHelp.bind(field,()=>help);
 }
 for(const n of [0,1]){
  const label=n?"Expanded":"Compact",b=btn("",()=>setPreference("layout",n));
  b.dataset.layout=n;b.className="rss-layout-option";b.setAttribute("aria-pressed","false");
  b.append(makeLayoutPreview(!!n),el("span",tr(label),"rss-layout-name"));
  rssHelp.bind(b,()=>[label,n?"Show a wide image above the article title and summary.":"Show a smaller image beside the article title and summary."]);
  $("rss-layout-options").append(b);
 }
 for(const key of [...Object.keys(PREF_NUMBERS),...Object.keys(PREF_TOGGLES),"layout"]){
  const field=$("pref-"+key);
  field.onchange=()=>setPreference(key,field.type==="checkbox"?Number(field.checked):field.type==="number"?field.valueAsNumber:Number(field.value)).catch(err=>status(err.message));
 }
 // Finish already-admitted preference saves before leaving the view.
 let leaving=false;
 const leave=route=>{if(leaving)return;leaving=true;preferenceQueue.then(()=>location.assign(route));};
 for(const button of document.querySelectorAll(".rss-views button[data-route]"))button.onclick=()=>{if(button.dataset.route!=="/rss/settings/")leave(button.dataset.route);};
 const home=document.querySelector("header a[href='/']");home?.addEventListener("click",e=>{e.preventDefault();leave("/");});
 window.peaAppBack=()=>{leave("/rss/");return true;};
}
function renderSettings(){
 renderPreferenceControls();alertControls();renderRules();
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
 if(view==="category"){const heading=$("category-title");heading.tabIndex=0;heading.setAttribute("aria-description",tr("Hold for folder actions"));holdFolder(heading,()=>$("category-menu").firstElementChild);window.peaAppBack=()=>{location.replace(scope.subcategory?categoryURL(scope.category):"/rss/");return true;};}
 $("unread").onclick=()=>setUnread(!unread);
 $("refresh-feeds").onclick=()=>refresh(data.feeds.filter(f=>view!=="category"||f.category===scope.category&&(!("subcategory" in scope)||f.subcategory===scope.subcategory))).catch(e=>status(e.message));
 $("mark-all").onclick=async()=>{try{if((await AppUI.ask(view==="category"?"Mark this category as read?":"Mark all articles as read?"))){await api("mark_all",scope);await load();}}catch(e){status(e.message);}};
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
  paginationObserver=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)&&!document.hidden&&!restoringPosition&&!loadingResults&&!$("more").hidden&&offset-listStart<LIST_LIMIT){paginationObserver.disconnect();results(false).catch(e=>status(e.message));}},{rootMargin:"320px"});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)observeMore();});
 }
 for(const button of document.querySelectorAll(".rss-list-toolbar [data-sort]")){
  button.onclick=()=>{
   const next=button.dataset.sort;if(next===sort)return;
   sort=next;syncSortButtons();try{if(view!=="history")localStorage.setItem("rss-sort",sort);}catch{}
   results().catch(e=>status(e.message));
  };
 }
 syncSortButtons();
 if(view==="category"){
  const input=$("folder-search-query"),row=$("folder-search-row"),toggle=$("folder-search-toggle");
  input.value=typeof savedPosition?.filter?.q==="string"?savedPosition.filter.q:"";
  let timer=0;
  const setOpen=(open,focus=false)=>{
   row.hidden=!open;toggle.setAttribute("aria-expanded",String(open));
   if(open&&focus)input.focus();
  };
  setOpen(!!input.value);
  const close=()=>{
   clearTimeout(timer);const changed=!!input.value.trim();input.value="";setOpen(false);input.blur();
   if(changed)results().catch(e=>status(e.message));
  };
  toggle.onclick=()=>{if(row.hidden)setOpen(true,true);else close();};
  input.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>results().catch(e=>status(e.message)),250);};
  input.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();close();toggle.focus();}});
 }
 $("previous-articles").onclick=()=>results(true,false,Math.max(0,listStart-LIST_LIMIT)).catch(e=>status(e.message));
 $("more").onclick=()=>results(false).catch(e=>status(e.message));if(view==="search"){$("search-query").value=params.has("q")?params.get("q"):(savedPosition?.filter?.q||"");let timer;$("search-query").oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>results().catch(e=>status(e.message)),250);};}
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
   if(editing&&url!==originalUrl&&!(await AppUI.ask("Changing the feed URL removes articles from the old URL, including saved articles. Continue?")))return;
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
 $("backup").onclick=async()=>{if(workingBackup)return;try{backupBusy(true);await preferenceQueue;backupReport("Preparing backup…");const saved=await LocalBackup.save("RSS");backupReport(saved?(window.PeaNative?.beginExport?"Backup exported.":"Backup download started."):"Export cancelled.");}catch(e){backupReport(e.message);}finally{backupBusy(false);}};
 $("restore").onclick=()=>{if(!workingBackup)$("backup-file").click();};
 $("backup-file").onchange=async e=>{const f=e.target.files[0];if(!f||workingBackup)return;backupBusy(true);try{await preferenceQueue;if(!await AppUI.ask("Replace the RSS database with this backup? A local recovery copy will be kept.",null,{title:"Restore backup",confirmLabel:"Restore"}))return;backupReport("Restoring…");const d=await LocalBackup.restore("RSS",f);await load();backupReport(d.feeds+" "+tr("feeds")+" · "+d.articles+" "+tr("articles restored"));}catch(err){backupReport(err.message);}finally{backupBusy(false);e.target.value="";}};
 $("import").onclick=()=>$("opml-file").click();
 $("opml-file").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>1024*1024)throw Error("OPML must be under 1 MiB");const d=await api("import",{xml:await f.text()});await load();status(d.added+" added · "+d.existing+" existing · "+d.skipped+" skipped");}catch(err){status(err.message);}finally{e.target.value="";}};
}
if(view==="settings")initSettingsPanel();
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
 if(view==="article")await loadArticle();else{
  restoringPosition=!!savedPosition&&(view==="reader"||listView&&JSON.stringify(savedPosition.filter)===JSON.stringify(articleFilter()));
  if(restoringPosition&&listView){
   listStart=Math.max(0,Math.min(100000,Number(savedPosition.start)||0));
   offset=listStart+Math.min(LIST_LIMIT,Math.max(40,Number(savedPosition.count)||40));
  }
  await draw();
  if(restoringPosition)await AppUI.position.restore(savedPosition,articleRows);
  restoringPosition=false;observeMore();await autoRefresh();
 }
}catch(e){status(e.message);}})();
