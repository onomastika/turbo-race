import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {animationPlan,resultPlan,frameAt,frameRect,validateManifest} from '../racer-animation.js';
const manifest=JSON.parse(readFileSync(new URL('../assets/racers/manifest.json',import.meta.url),'utf8'));
const r=(action,other={})=>({action,team:0,opponent:1,positions:[2,0],...other});
test('all actions, both risky outcomes, oil at zero and shield',()=>{
  for(const [event,clip,team,delta] of [
    [r('accelerate'),'run',0,2],[r('nitro',{positions:[5,0]}),'boost',0,5],
    [r('redline',{roll:'jackpot',positions:[7,0]}),'boost',0,7],
    [r('redline',{roll:'spinout',positions:[0,0]}),'hit',0,0],
    [r('oil',{positions:[0,0],blocked:false}),'hit',1,0],
    [r('oil',{positions:[0,0],blocked:true}),'idle',1,0],
    [r('shield',{positions:[0,0]}),'idle',0,0]
  ]){const p=animationPlan(event,[0,0])[0];assert.deepEqual([p.clip,p.team,p.delta],[clip,team,delta]);}
  assert.deepEqual(animationPlan(r('jump'),[0,0]),[]);
  assert.equal(animationPlan(r('nitro',{positions:[12,0]}),[11,0])[0].delta,1);
});
test('2–4 teams, sole winner and ties',()=>{
  assert.deepEqual(resultPlan([12,11],0).map(x=>x.clip),['victory','defeat']);
  assert.deepEqual(resultPlan([8,9,9],-1).map(x=>x.clip),['defeat','victory','victory']);
  assert.deepEqual(resultPlan([7,7,7,4],-1).map(x=>x.clip),['victory','victory','victory','defeat']);
});
test('frame timing, wrap, hold, reduced motion, missing art',()=>{
  const run={frames:8,columns:4,fps:12,loop:true,available:true};
  assert.equal(frameAt(run,0).index,0);assert.equal(frameAt(run,334).index,4);
  assert.equal(frameAt(run,667).index,0);assert.equal(frameAt(run,999,true).index,0);
  assert.deepEqual(frameRect(run,5,384,384),{x:384,y:384,w:384,h:384});
  const win={frames:10,fps:10,loop:false,end:'hold',available:true};
  assert.deepEqual(frameAt(win,1000),{index:9,done:true});
  assert.equal(frameAt(win,0,true).index,9);
  assert.equal(frameAt({...run,available:false},0),null);
});
test('manifest distinguishes missing artwork from metadata errors',()=>{
  const errors=validateManifest(manifest);assert.ok(errors.every(x=>x.endsWith('missing art')));
  assert.equal(errors.length,Object.values(manifest.racers).flatMap(r=>Object.values(r.clips)).filter(c=>c.available!==true).length);
});

test('loading art is opt-in and missing art never blocks game logic', async()=>{
  const {loadRacerArt}=await import('../racer-animation.js');
  const old=globalThis.fetch;
  globalThis.fetch=async()=>({ok:false});
  try{assert.equal(await loadRacerArt(new URL('https://invalid.example/manifest.json')),null)}finally{globalThis.fetch=old}
});
