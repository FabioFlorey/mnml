"use strict";
// Local falling-block game. No storage, DOM, or network dependencies.
const TetrisEngine=(()=>{
 const W=10,H=40,types=["I","J","L","O","S","T","Z"];
 const shapes={
  I:["....","IIII","....","...."],
  J:["J..","JJJ","..."],L:["..L","LLL","..."],
  O:["OO","OO"],S:[".SS","SS.","..."],T:[".T.","TTT","..."],Z:["ZZ.",".ZZ","..."]
 };
 const matrix=t=>shapes[t].map(row=>[...row].map(c=>c==="."?0:t));
 const blank=height=>Array.from({length:height},()=>Array(W).fill(0));
 const rotated=m=>m[0].map((_,x)=>m.map(row=>row[x]).reverse());
 class Game{
  constructor(random=Math.random){this.random=random;this.height=H;this.speed=1;this.reset();}
  col(x){return ((x%W)+W)%W;}
  reset(){this.board=blank(this.height);this.bag=[];this.queue=[];this.score=0;this.lines=0;this.level=1;this.held=null;this.canHold=true;this.over=false;this.fall=0;this.lockTime=0;this.resets=0;this.piece=null;this.fill();this.spawn();}
  fill(){while(this.queue.length<3){if(!this.bag.length){this.bag=types.slice();for(let i=this.bag.length-1;i>0;i--){const j=Math.floor(this.random()*(i+1));[this.bag[i],this.bag[j]]=[this.bag[j],this.bag[i]];}}this.queue.push(this.bag.pop());}}
  spawn(type){this.serial=(this.serial||0)+1;if(!type){this.fill();type=this.queue.shift();this.fill();}const m=matrix(type);this.piece={type,m,x:Math.floor((W-m.length)/2),y:0};this.fall=this.lockTime=this.resets=0;if(this.collides(this.piece))this.over=true;}
  collides(p){return p.m.some((row,y)=>row.some((cell,x)=>{if(!cell)return false;const a=this.col(x+p.x),b=y+p.y;return a<0||a>=W||b>=this.height||(b>=0&&!!this.board[b][a]);}));}
  grounded(){return this.collides({...this.piece,y:this.piece.y+1});}
  adjusted(p){if(this.over||this.collides(p))return false;const was=this.grounded();this.piece={...p,x:this.col(p.x)};if(was&&this.resets<15){this.lockTime=0;this.resets++;}return true;}
  move(dx){return this.adjusted({...this.piece,x:this.piece.x+dx});}
  rotate(){if(this.over)return false;if(this.piece.type==="O")return true;const m=rotated(this.piece.m);for(const [x,y] of [[0,0],[-1,0],[1,0],[-2,0],[2,0],[0,-1],[-1,-1],[1,-1],[0,-2]])if(this.adjusted({...this.piece,m,x:this.piece.x+x,y:this.piece.y+y}))return true;return false;}
  down(manual=false){if(this.over)return false;const p={...this.piece,y:this.piece.y+1};if(this.collides(p))return false;this.piece=p;if(manual)this.score++;this.lockTime=0;return true;}
  ghost(){let p={...this.piece};while(!this.collides({...p,y:p.y+1}))p.y++;return p;}
  drop(){if(this.over)return;const p=this.ghost();this.score+=2*(p.y-this.piece.y);this.piece=p;this.lock();}
  hold(){if(this.over||!this.canHold)return false;const old=this.held;this.held=this.piece.type;this.spawn(old);this.canHold=false;return true;}
  lock(){
   if(this.over)return;
   const p=this.piece;
   if(p.m.some((row,y)=>p.y+y<0&&row.some(Boolean))){this.over=true;return;}
   p.m.forEach((row,y)=>row.forEach((c,x)=>{if(c)this.board[p.y+y][this.col(p.x+x)]=c;}));
   const kept=this.board.filter(row=>!row.every(Boolean)),cleared=this.height-kept.length;
   this.board=Array.from({length:cleared},()=>Array(W).fill(0)).concat(kept);
   this.score+=[0,100,300,500,800][cleared]*this.level;
   this.lines+=cleared;this.level=1+Math.floor(this.lines/10);this.canHold=true;this.spawn();
  }
  interval(){return Math.max(60,Math.max(60,180-(this.level-1)*15)/this.speed);}
  tick(ms){
   if(this.over||!Number.isFinite(ms)||ms<0)return;
   const dt=Math.min(ms,100);this.fall+=dt;
   while(this.fall>=this.interval()){this.fall-=this.interval();if(!this.down())break;}
   if(this.grounded()){this.lockTime+=dt;if(this.lockTime>=350)this.lock();}
   else this.lockTime=0;
  }
 }
 return {Game,W,H,types,matrix};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TetrisEngine;
