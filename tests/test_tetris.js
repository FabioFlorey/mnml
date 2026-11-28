"use strict";
const assert=require("node:assert/strict");
const {Game,W,H,types,matrix}=require("../apps/games/tetris-engine.js");
const g=new Game(()=>.5);
const pieces=[g.piece.type];
for(let i=0;i<6;i++){g.spawn();pieces.push(g.piece.type);}
assert.deepEqual(pieces.slice().sort(),types.slice().sort(),"Seven-piece bag");
g.reset();const first=g.piece.type,second=g.queue[0];
assert.ok(g.hold());assert.equal(g.held,first);assert.equal(g.piece.type,second);assert.equal(g.hold(),false);
g.drop();assert.equal(g.canHold,true);assert.ok(g.score>0);assert.ok(g.hold());assert.equal(g.piece.type,first);
g.reset();
const initialX=g.piece.x;for(let i=0;i<W;i++)assert.equal(g.move(-1),true);
assert.equal(g.piece.x,initialX);assert.equal(g.collides(g.piece),false);
assert.ok(g.rotate());assert.equal(g.collides(g.piece),false);
g.reset();g.board[H-1].fill("Z");g.board[H-1].fill(0,0,4);
g.piece={type:"I",m:matrix("I"),x:0,y:H-2};g.drop();
assert.equal(g.lines,1);assert.equal(g.score,100);assert.ok(g.board[H-1].every(c=>!c));
g.reset();g.lines=9;g.board[H-1].fill("Z");g.board[H-1].fill(0,0,4);
g.piece={type:"I",m:matrix("I"),x:0,y:H-2};g.drop();
assert.equal(g.level,2);assert.ok(g.interval()<180);
g.reset();const y=g.piece.y;g.tick(100);g.tick(80);assert.equal(g.piece.y,y+1);
g.piece=g.ghost();for(let i=0;i<5;i++)g.tick(100);assert.equal(g.board.flat().filter(Boolean).length,4);
g.reset();g.board[0].fill("T");g.board[1].fill("T");g.spawn("I");assert.ok(g.over);
g.reset();assert.equal(g.over,false);assert.equal(g.score,0);assert.equal(g.lines,0);
for(let round=0;round<20;round++){
 g.reset();
 for(let i=0;i<200&&!g.over;i++){
  for(let n=0;n<i%4;n++)g.rotate();
  for(let n=0;n<i%7;n++)g.move(i%2?-1:1);
  if(i%5===0)g.hold();
  g.drop();
  assert.equal(g.board.length,H);assert.ok(g.board.every(row=>row.length===W));assert.ok(Number.isFinite(g.score));
 }
}
const wrap=new Game(()=>.5);
assert.equal(wrap.height,40);assert.equal(wrap.board.length,40);
wrap.piece={type:"I",m:matrix("I"),x:8,y:38};
assert.equal(wrap.collides(wrap.piece),false);
wrap.drop();assert.deepEqual(wrap.board[39].map((c,i)=>c?i:null).filter(x=>x!==null),[0,1,8,9]);
wrap.reset();wrap.piece={type:"O",m:matrix("O"),x:0,y:0};
assert.equal(wrap.move(-1),true);assert.equal(wrap.piece.x,9);
assert.equal(wrap.interval(),180);wrap.speed=.5;assert.equal(wrap.interval(),360);
console.log("PASS: projection wraparound, 40 rows, speed setting");
console.log("PASS: seven-bag, movement, rotation, hold, line clears, levels, gravity, lock, game over");
