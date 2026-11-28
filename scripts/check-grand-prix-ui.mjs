import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';
import { PACKS } from '../game.js';

const base = process.env.UI_TEST_URL || 'http://127.0.0.1:4173/';
const engine=process.env.UI_ENGINE || 'chromium';
const browser = await ({chromium,firefox,webkit}[engine]).launch({ headless: true });
const viewports = [
  { width: 1920, height: 1080, projector: true },
  { width: 1280, height: 720, projector: true },
  { width: 1024, height: 768, projector: true },
  { width: 1366, height: 768, projector: true },
  { width: 800, height: 600, projector: true },
  { width: 1280, height: 600, projector: true },
  { width: 1024, height: 576, projector: true },
  { width: 2560, height: 1440, projector: true },
  { width: 390, height: 844, projector: false },
  { width: 320, height: 568, projector: false },
];
const capture = async (page, name) => {
  if (!process.env.UI_SCREENSHOTS) return;
  await mkdir(process.env.UI_SCREENSHOTS,{recursive:true});
  await page.screenshot({path:process.env.UI_SCREENSHOTS+'/'+name+'.png',animations:'disabled'});
};
const properties = ['width','height','animationName','animationDuration','animationDelay','transformOrigin','objectFit','filter'];
async function start(page, vp, teams=4, length=12) {
  await page.addInitScript(() => {
    Math.random = () => 0.25;
    // Preserve the requested emulated viewport. Native fullscreen may switch
    // Firefox to the host screen size; separately test real fullscreen below.
    Object.defineProperty(Element.prototype, 'requestFullscreen', {
      configurable: true, value: function () { return Promise.reject(new Error('Fullscreen disabled for viewport matrix')); }
    });
  });
  await page.goto(base, {waitUntil:'load'});
  await page.locator('[data-players="'+teams+'"]').click();
  for (let i=1;i<=teams;i++) await page.locator('#team-'+i).fill('LongTeamName000'+i);
  await page.locator('[data-length="'+length+'"]').click();
  await page.locator('#start-button').click();
  if (vp.projector) {
    await page.locator('#projector-button').click();
    assert(await page.locator('body').evaluate(e=>e.classList.contains('projector-mode')));
  }
}
async function settleFit(page) {
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function bounds(page, selector, label, withinViewport = false) {
  await settleFit(page);
  const viewport = await page.evaluate(()=>({width:innerWidth,height:innerHeight}));
  const list = page.locator(selector);
  assert(await list.count(), 'Missing '+label);
  for (const elem of await list.all()) {
    assert(await elem.isVisible(), label+' invisible');
    const b = await elem.boundingBox();
    assert(b && b.width > 0 && b.height > 0, label+' empty');
    assert(b.x >= -1 && b.x+b.width <= viewport.width+1, label+' horizontally clipped: '+JSON.stringify(b));
    if (withinViewport) assert(b.y >= -1 && b.y+b.height <= viewport.height+1, label+' outside projector: '+JSON.stringify(b));
  }
}
async function noOverflow(page) {
  const overflow = await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,culprits:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&getComputedStyle(e).display!=='none').slice(0,8).map(e=>[e.className,e.getBoundingClientRect().right])}));
  assert(overflow.scroll<=overflow.width+1,'Horizontal document overflow: '+JSON.stringify(overflow));
}
async function animations(page) {
  return page.locator('.race-monster').evaluateAll((es, props)=>es.map(e=>{
    const s=getComputedStyle(e);
    return Object.fromEntries(props.map(k=>[k,s[k]]));
  }),properties);
}
async function answer(page, first=false, virtualTime=false) {
  if (first) await page.keyboard.press('a');
  else {
    const prompt=await page.locator('#question-prompt').textContent();
    const q=PACKS.flyers.find(q=>q.prompt===prompt);
    assert(q, 'Unknown question: '+prompt);
    await page.locator('.answer-button').filter({has:page.getByText(q.answers[q.correct],{exact:true})}).click();
  }
  if (virtualTime) await page.clock.runFor(550);
  await page.locator('#action-panel').waitFor({state:'visible'});
}
try {
  for (const vp of [...viewports].sort((a,b)=>a.width-b.width)) {
    const context=await browser.newContext({viewport:{width:vp.width,height:vp.height}});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const external=[];
    await page.route('**/*', route=>{
      if(new URL(route.request().url()).origin===new URL(base).origin) return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    await page.goto(base);
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
    await page.locator('#theme-setup').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.locator('#theme-setup').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
    await page.locator('[data-players="4"]').click();
    assert.equal(await page.locator('#team-fields input').count(),4);
    await bounds(page,'#team-fields input','setup input');
    try {
      await bounds(page,'#start-button','start');
    } catch (error) {
      const geometry=await page.locator('#start-button').evaluate(el=>{
        const chain=[];
        for(let node=el;node;node=node.parentElement){
          const box=node.getBoundingClientRect(), css=getComputedStyle(node);
          chain.push({tag:node.tagName,id:node.id,cls:node.className,x:box.x,width:box.width,scrollLeft:node.scrollLeft,scrollWidth:node.scrollWidth,clientWidth:node.clientWidth,overflowX:css.overflowX,display:css.display,transform:css.transform});
        }
        return {innerWidth,scrollX,visualViewport:window.visualViewport&&{offsetLeft:visualViewport.offsetLeft,width:visualViewport.width},chain,activeElement:document.activeElement?.outerHTML?.slice(0,300)};
      });
      console.error('Setup geometry '+engine+' '+vp.width+'x'+vp.height+' '+JSON.stringify(geometry));
      await capture(page,'FAIL-setup-'+vp.width+'x'+vp.height);
      throw error;
    }
    await noOverflow(page);
    if(vp.width===1920) await capture(page,'01-setup');
    await start(page,vp);
    assert.deepEqual(await page.evaluate(()=>({width:innerWidth,height:innerHeight})),{width:vp.width,height:vp.height},'Viewport matrix must use the actual requested dimensions');
    await page.locator('.answer-button').first().waitFor();
    await bounds(page,'.answer-button','answer',vp.projector);
    await bounds(page,'#question-prompt','question',vp.projector);
    assert.equal(await page.locator('.race-track-card').isVisible(),false);
    assert.equal(await page.locator('#action-panel').isVisible(),false);
    if(vp.width===1920) await capture(page,'02-question');
    await answer(page,true);
    assert.equal(await page.locator('.track-lane').count(),4);
    assert.equal(await page.locator('.action-button').count(),5);
    const iconUrls=await page.locator('.action-icon').evaluateAll(es=>es.map(e=>getComputedStyle(e).backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1]));
    assert.equal(new Set(iconUrls).size,5,'Custom icons must be distinct');
    assert(iconUrls.every(url=>url?.includes('/assets/ui-comic/')),'Missing Comic Sports action icon');
    for(const url of iconUrls) {
      const response=await page.request.get(url);
      assert(response.ok() && (await response.text()).includes('<svg'),'Invalid SVG icon: '+url);
    }
    await page.waitForTimeout(330);
    await bounds(page,'.track-lane','lane',vp.projector);
    await page.locator('#theme-race').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await bounds(page,'.action-button','dark action',vp.projector);
    const nightUrls=await page.locator('.action-icon').evaluateAll(es=>es.map(e=>getComputedStyle(e).backgroundImage));
    assert.equal(new Set(nightUrls).size,5,'Night icon set must remain distinct');
    assert(nightUrls.every(url=>url.includes('/assets/ui-night/')),'Night icon set changed');
    if(vp.width===1920) await capture(page,'05-night-arena');
    await page.locator('#theme-race').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
    await bounds(page,'.action-button','action',vp.projector);
    assert.equal(await page.locator('#question-card').isVisible(),false);
    assert.equal(await page.locator('.comic-active-team').count(),1);
    const energy=Number(await page.locator('#active-energy').textContent());
    assert.equal(await page.locator('.comic-energy-scale [data-filled="true"]').count(),energy);
    await settleFit(page);
    const ratios=await page.evaluate(()=>['.race-header','.race-track-card','#action-panel'].map(s=>Math.round(document.querySelector(s).getBoundingClientRect().height/innerHeight*1000)/10));
    console.log('Comic Sports '+engine+' '+vp.width+'x'+vp.height+' header/arena/dock: '+ratios.join('/')+'%');
    if(vp.width>=1280 && vp.height>=720) for(let i=0;i<3;i++) assert(Math.abs(ratios[i]-[15,70,15][i])<=3,'Comic layout ratio: '+ratios.join('/'));
    await noOverflow(page);
    await page.waitForFunction(()=>[...document.querySelectorAll('.race-monster')].every(e=>{const img=e instanceof HTMLImageElement?e:e.querySelector('img');return !!img&&img.complete&&img.naturalWidth>0}),null,{timeout:15000});
    assert(await page.locator('.race-monster').evaluateAll(es=>es.every(e=>{const img=e instanceof HTMLImageElement?e:e.querySelector('img');return !!img&&img.complete&&img.naturalWidth>0})), 'Racer asset failed');
    await bounds(page,'.race-monster','racer',vp.projector);
    assert.equal(external.length,0,'Unexpected external dependency: '+external.join(','));
    if(vp.projector) {
      const scale=Number(await page.locator('#race-screen').getAttribute('data-fit-scale'));
      assert(scale>0 && scale<=1,'Invalid stage fit: '+scale);
    }
    if(vp.width<=1920) await capture(page,'03-arena-'+vp.width+'x'+vp.height);
    if(!vp.projector) {
      await page.locator('#action-grid').scrollIntoViewIfNeeded();
      await capture(page,'06-mobile-dock-'+vp.width+'x'+vp.height);
    }
    const original=await context.newPage();
    await original.route('**/ui-grand-prix.css*', route=>route.abort());
    await original.route('**/comic-daylight.css*', route=>route.abort());
    await start(original,vp);
    await answer(original,true);
    assert.deepEqual(await animations(page),await animations(original),'Racer computed styles changed');
    await original.close();
    if(vp.width===800) {
      // Simulate a teacher resizing a window or changing projector resolution.
      await page.setViewportSize({width:1024,height:576});
      await settleFit(page);
      await bounds(page,'.track-lane','resized lane',true);
      await bounds(page,'.action-button','resized action',true);
    }
    if(vp.width===1920) {
      // Exercise the actual browser loop through a finish, not a fabricated result screen.
      await page.clock.install();
      let turns=0;
      while(await page.locator('#race-screen').isVisible() && turns++<30) {
        await page.getByRole('button',{name:/Accelerate, costs/}).click();
        await page.clock.runFor(1500);
        await page.waitForFunction(()=>!document.querySelector('#result-screen').classList.contains('hidden') || document.querySelector('#race-board').classList.contains('mode-question'));
        if(await page.locator('#result-screen').isVisible()) break;
        await answer(page,false,true);
      }
      assert(await page.locator('#result-screen').isVisible(),'Race did not finish');
      assert.equal(await page.locator('.podium-card').count(),4);
      await bounds(page,'.podium-card','result card');
      await capture(page,'04-results');
      await page.locator('#play-again-button').click();
      assert(await page.locator('#question-card').isVisible(),'Replay did not start');
    }
    assert.deepEqual(errors,[]);
    await context.close();
    console.log('PASS '+engine+' '+vp.width+'x'+vp.height+' / '+(vp.projector?'projector':'mobile'));
  }
  // Check the same real game loop with two and three teams as well as the four-team matrix.
  for(const vp of [{width:1920,height:1080,projector:true},{width:1280,height:720,projector:true},{width:800,height:600,projector:true},{width:390,height:844,projector:false}]) {
    for(const teams of [2,3]) {
      const ctx=await browser.newContext({viewport:{width:vp.width,height:vp.height}});
      const page=await ctx.newPage();
      await start(page,vp,teams);
      await answer(page,true);
      assert.equal(await page.locator('.track-lane').count(),teams);
      assert.equal(await page.locator('.action-button').count(),5);
      await bounds(page,'.track-lane','team-count lane',vp.projector);
      await bounds(page,'.action-button','team-count action',vp.projector);
      await noOverflow(page);
      await settleFit(page);
      const ratios=await page.evaluate(()=>['.race-header','.race-track-card','#action-panel'].map(s=>Math.round(document.querySelector(s).getBoundingClientRect().height/innerHeight*1000)/10));
      console.log('Comic Sports '+engine+' '+teams+' teams '+vp.width+'x'+vp.height+' header/arena/dock: '+ratios.join('/')+'%');
      if(vp.width>=1280&&vp.height>=720) for(let i=0;i<3;i++) assert(Math.abs(ratios[i]-[15,70,15][i])<=3,'Team-count ratio: '+ratios.join('/'));
      if(vp.width===1920 || vp.width===800) await capture(page,'07-arena-'+teams+'teams-'+vp.width+'x'+vp.height);
      await ctx.close();
    }
  }
  // End-to-end ability acceptance: drive real questions and buttons, never inject race state.
  {
    const ctx=await browser.newContext({viewport:{width:1920,height:1080}});
    const page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await start(page,{projector:true},2,24);
    await page.clock.install();
    const state=()=>page.locator('.track-lane').evaluateAll(es=>es.map(e=>({
      position:Number(e.querySelector('.position-readout strong').textContent),
      energy:Number(e.querySelector('.energy-readout b').textContent),
      shield:!e.querySelector('.shield-badge').classList.contains('hidden')
    })));
    const choose=async(correct=true,shot=null)=>{
      assert.equal(await page.locator('.answer-button.correct,.answer-button.incorrect').count(),0);
      const prompt=await page.locator('#question-prompt').textContent();
      const question=PACKS.flyers.find(q=>q.prompt===prompt);
      assert(question,'Unknown question '+prompt);
      // The game deliberately shuffles answer order. Select by canonical answer text.
      const expectedText=question.answers[correct?question.correct:(question.correct+1)%question.answers.length];
      const button=page.locator('.answer-button').filter({has:page.getByText(expectedText,{exact:true})});
      assert.equal(await button.count(),1,'Answer not uniquely identified: '+expectedText);
      await button.click();
      assert.equal(await page.locator('.answer-button.correct').count(),1);
      assert.equal(await page.locator('.answer-button.incorrect').count(),correct?0:1);
      assert.equal(await page.locator('.answer-button:disabled').count(),4);
      if(shot) await capture(page,shot);
      await page.clock.runFor(550);
      await page.locator('#action-panel').waitFor({state:'visible'});
      const energy=Number(await page.locator('#active-energy').textContent());
      assert.equal(await page.locator('.comic-energy-scale [data-filled="true"]').count(),energy);
      return energy;
    };
    const move=async(name,expected,shot=null,random=.25)=>{
      await page.evaluate(n=>{Math.random=()=>n},random);
      await page.getByRole('button',{name:new RegExp('^'+name+', costs','i')}).click();
      assert.equal(await page.locator('.action-button:disabled').count(),5);
      assert.deepEqual(await state(),expected.map(([position,energy,shield])=>({position,energy,shield:!!shield})),name+' state mismatch');
      if(shot) await capture(page,shot);
      await page.clock.runFor(1500);
      await page.locator('#question-card').waitFor({state:'visible'});
    };
    assert.equal(await choose(true,'08-correct-answer'),2);
    assert(await page.getByRole('button',{name:/^Nitro, costs/}).isDisabled());
    await move('Accelerate',[[2,1,0],[0,0,0]],'09-accelerate');
    assert.equal(await choose(false,'10-wrong-answer'),1);
    assert(await page.getByRole('button',{name:/^Redline, costs/}).isDisabled());
    await move('Shield',[[2,1,0],[0,0,1]],'11-shield');
    assert.equal(await choose(),3);
    await move('Oil slick',[[2,1,0],[0,0,0]],'12-oil-blocked');
    assert.equal(await choose(),2);
    await move('Accelerate',[[2,1,0],[2,1,0]]);
    assert.equal(await choose(),4); // A: third consecutive correct answer grants three.
    await move('Oil slick',[[2,2,0],[0,1,0]],'13-oil-hit');
    assert.equal(await choose(),3);
    await move('Redline',[[2,2,0],[7,1,0]],'14-redline-jackpot',.25);
    assert.equal(await choose(),4);
    await move('Redline',[[0,2,0],[7,1,0]],'15-redline-spinout',.75);
    assert.equal(await choose(),4); // B: third consecutive correct.
    await move('Nitro',[[0,2,0],[12,1,0]],'16-nitro');
    assert.equal(await choose(),4);
    await move('Shield',[[0,3,1],[12,1,0]]);
    assert.equal(await choose(),3);
    await move('Accelerate',[[0,3,1],[14,2,0]]);
    assert.equal(await choose(),6);
    assert(await page.getByRole('button',{name:/^Shield, costs/}).isDisabled());
    await capture(page,'17-energy-cap-shield-locked');
    const before=await state();
    await page.locator('#theme-race').click();
    assert.deepEqual(await state(),before);
    await page.locator('#theme-race').click();
    assert.deepEqual(await state(),before);
    await move('Accelerate',[[2,5,1],[14,2,0]]);
    await page.locator('#quit-button').click();
    assert(await page.locator('#setup-screen').isVisible());
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log('PASS '+engine+' all abilities, both Redline outcomes, blocked and unblocked oil, wrong/correct answer, streak, cap, locked shield, theme state and back');
  }
  const nativeContext=await browser.newContext({viewport:{width:1280,height:720}});
  const nativePage=await nativeContext.newPage();
  await nativePage.goto(base);
  await nativePage.locator('[data-players="4"]').click();
  await nativePage.locator('#start-button').click();
  await nativePage.locator('#projector-button').click();
  await answer(nativePage,true);
  await nativePage.waitForTimeout(500);
  await bounds(nativePage,'.track-lane','native fullscreen lane',true);
  await bounds(nativePage,'.action-button','native fullscreen action',true);
  await nativeContext.close();
  console.log('PASS '+engine+' native fullscreen or browser fallback');
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const page=await context.newPage();
  // Simulate older DOM APIs and exercise the real compatibility polyfill.
  await page.addInitScript(()=>{ delete Element.prototype.replaceChildren; });
  await page.goto(base);
  assert.equal(await page.locator('#start-button').evaluate(e=>getComputedStyle(e).transitionProperty),'none');
  await page.locator('#start-button').click();
  assert.equal(await page.locator('.answer-button').first().evaluate(e=>getComputedStyle(e).animationName),'none');
  await answer(page,true);
  assert.equal(await page.locator('.action-button').first().evaluate(e=>getComputedStyle(e).animationName),'none');
  assert.equal(await page.locator('.energy-total').evaluate(e=>getComputedStyle(e).animationName),'none');
  await capture(page,'05-two-team-mobile');
  await context.close();
  console.log('PASS '+engine+' reduced motion and DOM polyfill');
} finally { await browser.close(); }
