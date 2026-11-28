export function animationPlan(result,before){
  const {action,team,opponent,blocked,roll,positions}=result;
  const delta=t=>positions[t]-before[t];
  const plan=(team,clip,durationMs,effect=null)=>[{team,clip,durationMs,effect,delta:delta(team)}];
  switch(action){
    case "accelerate": return plan(team,"run",650);
    case "nitro": return plan(team,"boost",800);
    case "redline": return roll==="jackpot"?plan(team,"boost",800):roll==="spinout"?plan(team,"hit",600):[];
    case "oil": return blocked?plan(opponent,"idle",0,"shield"):plan(opponent,"hit",600);
    case "shield": return plan(team,"idle",0,"shield");
    default:return [];
  }
}

export function resultPlan(positions,winner){
  const max=Math.max(...positions);
  return positions.map((p,team)=>({team,clip:(winner===-1||winner===null?p===max:team===winner)?"victory":"defeat"}));
}

export function frameAt(clip,elapsedMs,reduced=false){
  if(!clip||clip.available===false)return null;
  if(reduced)return {index:clip.end==="hold"?clip.frames-1:0,done:!clip.loop};
  const raw=Math.floor(Math.max(0,elapsedMs)*clip.fps/1000);
  return {index:clip.loop?raw%clip.frames:Math.min(raw,clip.frames-1),done:!clip.loop&&raw>=clip.frames};
}

export function frameRect(clip,index,width,height){
  return {x:(index%clip.columns)*width,y:Math.floor(index/clip.columns)*height,w:width,h:height};
}

export function validateManifest(manifest){
  const errors=[];
  const ids=["electric","fire","nature","water"];
  const expected={idle:[6,6,true],run:[8,12,true],boost:[8,16,true],jump:[8,12,false],victory:[10,10,false],hit:[6,10,false],defeat:[8,8,false]};
  if(manifest?.schemaVersion!==1)errors.push("schemaVersion");
  if(Object.keys(manifest?.racers??{}).length!==4)errors.push("racer count");
  for(const id of ids){
    const r=manifest?.racers?.[id];
    if(!r){errors.push(id);continue}
    if(r.frameWidth!==384||r.frameHeight!==384||r.pivot?.x!==192||r.pivot?.y!==336||r.poster!==`${id}/poster.png`)errors.push(`${id}: geometry/poster`);
    if(Object.keys(r.clips??{}).length!==7)errors.push(`${id}: clip count`);
    for(const [name,[frames,fps,loop]] of Object.entries(expected)){
      const c=r.clips?.[name];
      if(!c||c.src!==`${id}/${name}.webp`||c.frames!==frames||c.fps!==fps||c.loop!==loop||c.columns!==4||(!loop&&c.end!==(["victory","defeat"].includes(name)?"hold":"idle")))errors.push(`${id}/${name}: metadata`);
      else if(c.available!==true)errors.push(`${id}/${name}: missing art`);
    }
  }
  return errors;
}

export class AnimationClock {
  constructor(){
    this.members=new Set();this.request=0;
    this.media=matchMedia("(prefers-reduced-motion: reduce)");
    this.change=()=>{if(document.hidden&&this.request){cancelAnimationFrame(this.request);this.request=0}for(const m of this.members)m.invalidate();this.wake()};
    this.tick=this.tick.bind(this);
    document.addEventListener("visibilitychange",this.change);
    this.media.addEventListener?.("change",this.change);
  }
  add(member){this.members.add(member);this.wake()}
  remove(member){this.members.delete(member);if(!this.members.size&&this.request){cancelAnimationFrame(this.request);this.request=0}}
  wake(){if(!this.request&&!document.hidden&&[...this.members].some(m=>m.visible&&!m.destroyed&&m.needsFrame(this.media.matches)))this.request=requestAnimationFrame(this.tick)}
  tick(now){this.request=0;for(const m of this.members)if(m.visible&&!m.destroyed)m.draw(now,this.media.matches);this.wake()}
  destroy(){if(this.request)cancelAnimationFrame(this.request);this.request=0;document.removeEventListener("visibilitychange",this.change);this.media.removeEventListener?.("change",this.change);for(const m of [...this.members])m.destroy()}
}

export class RacerAnimator {
  constructor(element,racer,base,clock,{idlePhaseMs=0}={}){
    this.element=element;this.racer=racer;this.base=base;this.clock=clock;this.idlePhaseMs=idlePhaseMs;
    this.canvas=document.createElement("canvas");this.canvas.width=racer.frameWidth;this.canvas.height=racer.frameHeight;
    this.canvas.style.cssText="width:100%;height:100%;object-fit:contain;display:none";
    this.canvas.setAttribute("aria-hidden","true");this.ctx=this.canvas.getContext("2d");
    this.poster=document.createElement("img");this.poster.alt="";this.poster.src=new URL(racer.poster,base).href;
    this.poster.style.cssText="width:100%;height:100%;object-fit:contain;display:block";
    this.element.replaceChildren(this.poster,this.canvas);
    this.visible=true;this.destroyed=false;this.token=0;this.last=-1;this.start=performance.now();
    this.name="";this.image=null;this.durationMs=null;this.clip=null;clock.add(this);this.play("idle");
  }
  invalidate(){this.last=-1}
  needsFrame(reduced){
    if(this.durationMs!==null || (!this.image && this.clip?.end==='idle' && this.name!=='idle'))return true;
    if(!this.image)return false;
    if(this.last===-1)return true;
    if(reduced)return false;
    return this.clip.loop||this.last<this.clip.frames-1||this.clip.end==="idle";
  }
  showPoster(){this.poster.style.display="block";this.canvas.style.display="none";this.last=-1}
  play(name,{durationMs=null,restart=false}={}){
    if(this.destroyed)return;
    if(this.name===name&&!restart)return;
    if(["victory","defeat"].includes(this.name)&&!["victory","defeat"].includes(name))return;
    const token=++this.token;this.name=name;this.clip=this.racer.clips[name];this.durationMs=durationMs;
    this.start=performance.now()-(name==='idle'?this.idlePhaseMs:0);this.image=null;this.showPoster();
    if(this.clip?.available!==true||!this.ctx){this.clock.wake();return}
    const image=new Image();
    image.onload=()=>{if(this.destroyed||token!==this.token)return;
      const w=this.racer.frameWidth,h=this.racer.frameHeight,c=this.clip;
      if(image.naturalWidth!==w*c.columns||image.naturalHeight!==h*Math.ceil(c.frames/c.columns))return;
      this.image=image;this.invalidate();this.clock.wake();
    };
    image.onerror=()=>{if(token===this.token&&!this.destroyed)this.showPoster()};
    image.src=new URL(this.clip.src,this.base).href;this.clock.wake();
  }
  draw(now,reduced){
    const elapsed=now-this.start;
    if(this.durationMs!==null&&elapsed>=this.durationMs&&!["victory","defeat"].includes(this.name)){this.play("idle");return}
    if(!this.image){
      if(this.clip?.end==="idle"&&elapsed>=this.clip.frames*1000/this.clip.fps)this.play("idle");
      return;
    }
    const f=frameAt(this.clip,elapsed,reduced);if(!f)return;
    if(f.done&&this.clip.end==="idle"){this.play("idle");return}
    if(f.index===this.last)return;
    const rect=frameRect(this.clip,f.index,this.racer.frameWidth,this.racer.frameHeight);
    this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
    this.ctx.drawImage(this.image,rect.x,rect.y,rect.w,rect.h,0,0,rect.w,rect.h);
    this.poster.style.display="none";this.canvas.style.display="block";this.last=f.index;
  }
  setVisible(flag){this.visible=!!flag;if(flag){this.invalidate();this.clock.wake()}}
  reset(){this.name="";this.play("idle",{restart:true})}
  destroy(){if(this.destroyed)return;this.destroyed=true;++this.token;this.image=null;this.clock.remove(this);this.element.replaceChildren()}
}

export const RACER_IDS = ['electric','fire','nature','water'];

// Poster-only packages are permitted for branch testing, never a release approval.
export async function loadRacerArt(url = new URL('./assets/racers/manifest.json', import.meta.url)) {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const manifest = await response.json();
    const errors = validateManifest(manifest);
    if (errors.some(error => !error.endsWith(': missing art'))) return null;
    const racers = RACER_IDS.map(id => manifest.racers[id]);
    await Promise.all(racers.map(racer => new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => image.naturalWidth === racer.frameWidth && image.naturalHeight === racer.frameHeight
        ? resolve() : reject(new Error('Invalid poster geometry'));
      image.onerror = reject;
      image.src = new URL(racer.poster, url).href;
    })));
    // Warm the HTTP cache for primary clips; no waits or decoding on the critical path.
    for (const racer of racers) for (const name of ['idle','run']) {
      const clip = racer.clips[name];
      if (clip.available === true) fetch(new URL(clip.src,url)).catch(()=>{});
    }
    return { url, racers };
  } catch { return null; }
}
