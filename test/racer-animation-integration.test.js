import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PACKS,createRace,answerQuestion,takeAction} from '../game.js';
import {animationPlan,resultPlan,RacerAnimator,AnimationClock,loadRacerArt} from '../racer-animation.js';

const manifest=JSON.parse(readFileSync(new URL('../assets/racers/manifest.json',import.meta.url),'utf8'));
const cases=[
  ['accelerate',null,false,'run',0,2],
  ['nitro',null,false,'boost',0,5],
  ['redline','jackpot',false,'boost',0,7],
  ['redline','spinout',false,'hit',0,-3],
  ['oil',null,false,'hit',1,-2],
  ['oil',null,true,'idle',1,0],
  ['shield',null,false,'idle',0,0]
];
for(const count of [2,3,4]) for(const [action,roll,blocked,clip,team,delta] of cases){
  test(count+' teams: '+action+'/'+roll+'/'+blocked,()=>{
    const race=createRace({names:Array.from({length:count},(_,i)=>'Team '+(i+1)),length:12,pack:PACKS.flyers,random:()=>.5});
    race.positions[0]=4;race.positions[1]=5;race.energy[0]=6;
    if(blocked)race.shields[1]=1;
    answerQuestion(race,race.questions[0].correct);
    const before=[...race.positions];
    const result=takeAction(race,action,()=>roll==='spinout'?.9:.1,1);
    const plan=animationPlan(result,before)[0];
    assert.deepEqual([plan.clip,plan.team,plan.delta],[clip,team,delta]);
    assert.equal(race.positions[team],before[team]+delta);
    assert.equal(race.pendingAnswer,null);
  });
}
test('all tied leaders get victory, sole winner gets victory',()=>{
  assert.deepEqual(resultPlan([5,8,8,7],-1).map(x=>x.clip),['defeat','victory','victory','defeat']);
  assert.deepEqual(resultPlan([12,11],0).map(x=>x.clip),['victory','defeat']);
});

test('animation clock stops absent idle, handles delayed load, reduced motion, reset and destruction', async()=>{
  const original=new Map();
  function mock(key,value){original.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true})}
  const callbacks=new Map(),images=[];
  let next=0;
  const media={matches:false,addEventListener(){},removeEventListener(){}};
  const eventHandlers=new Map();
  const element=tag=>({tag,style:{},children:[],setAttribute(){},replaceChildren(...children){this.children=children},
    getContext(){return {clearRect(){},drawImage(){}}}});
  const doc={hidden:false,createElement:element,addEventListener(name,fn){eventHandlers.set(name,fn)},removeEventListener(name){eventHandlers.delete(name)}};
  mock('document',doc);mock('matchMedia',()=>media);
  mock('requestAnimationFrame',cb=>{callbacks.set(++next,cb);return next});
  mock('cancelAnimationFrame',id=>callbacks.delete(id));
  mock('Image',class {constructor(){images.push(this)}});
  mock('fetch',async()=>({ok:false}));
  const tick=now=>{for(const [id,cb] of [...callbacks]){callbacks.delete(id);cb(now)}};
  let clock,player;
  try{
    clock=new AnimationClock();
    const racer=structuredClone(manifest.racers.electric);
    for(const clip of Object.values(racer.clips))clip.available=false;
    player=new RacerAnimator(element('div'),racer,new URL('https://example.invalid/manifest.json'),clock);
    assert.equal(callbacks.size,0);
    player.play('run',{durationMs:650});assert.equal(callbacks.size,1);
    tick(player.start+651);assert.equal(player.name,'idle');assert.equal(callbacks.size,0);
    racer.clips.run.available=true;player.play('run',{durationMs:650});
    const old=images.at(-1);player.play('hit',{durationMs:600});
    old.naturalWidth=1536;old.naturalHeight=768;old.onload();
    assert.equal(player.image,null);assert.equal(player.name,'hit');
    player.reset();assert.equal(player.name,'idle');
    racer.clips.victory.available=true;
    player.play('victory');const victory=images.at(-1);victory.naturalWidth=1536;victory.naturalHeight=1152;victory.onload();
    media.matches=true;tick(player.start);assert.equal(player.last,9);assert.equal(callbacks.size,0);
    player.play('run');assert.equal(player.name,'victory');
    player.reset();player.play('run',{durationMs:650});
    doc.hidden=true;eventHandlers.get('visibilitychange')();
    assert.equal(callbacks.size,0);
    doc.hidden=false;eventHandlers.get('visibilitychange')();assert.equal(callbacks.size,1);
    player.destroy();clock.destroy();assert.equal(callbacks.size,0);assert.equal(clock.members.size,0);
    assert.equal(await loadRacerArt(new URL('https://example.invalid/manifest.json')),null);
  }finally{
    player?.destroy();clock?.destroy();
    for(const [key,descriptor] of original)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
  }
});
