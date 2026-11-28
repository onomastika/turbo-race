import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { PACKS } from '../game.js';

const base = process.env.UI_TEST_URL || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({ headless: true });
const viewports = [
  { width: 1920, height: 1080, projector: true },
  { width: 1280, height: 720, projector: true },
  { width: 1024, height: 768, projector: true },
  { width: 390, height: 844, projector: false },
  { width: 320, height: 568, projector: false },
];
const properties = ['width','height','animationName','animationDuration','animationDelay','transformOrigin','objectFit','filter'];
async function start(page, vp) {
  await page.addInitScript(() => { Math.random = () => 0.25; });
  await page.goto(base, {waitUntil:'load'});
  await page.locator('[data-players="4"]').click();
  for (let i=1;i<=4;i++) await page.locator('#team-'+i).fill('LongTeamName000'+i);
  await page.locator('[data-length="12"]').click();
  await page.locator('#start-button').click();
  if (vp.projector) {
    await page.locator('#projector-button').click();
    assert(await page.locator('body').evaluate(e=>e.classList.contains('projector-mode')));
  }
}
async function bounds(page, selector, label, withinViewport = false) {
  const list = page.locator(selector);
  assert(await list.count(), 'Missing '+label);
  for (const elem of await list.all()) {
    assert(await elem.isVisible(), label+' invisible');
    const b = await elem.boundingBox();
    assert(b && b.width > 0 && b.height > 0, label+' empty');
    assert(b.x >= -1 && b.x+b.width <= page.viewportSize().width+1, label+' horizontally clipped: '+JSON.stringify(b));
    if (withinViewport) assert(b.y >= -1 && b.y+b.height <= page.viewportSize().height+1, label+' outside projector: '+JSON.stringify(b));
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
  for (const vp of viewports) {
    const context=await browser.newContext({viewport:{width:vp.width,height:vp.height}});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base);
    await page.locator('[data-players="4"]').click();
    assert.equal(await page.locator('#team-fields input').count(),4);
    await bounds(page,'#team-fields input','setup input');
    await bounds(page,'#start-button','start');
    await noOverflow(page);
    await start(page,vp);
    await page.locator('.answer-button').first().waitFor();
    await bounds(page,'.answer-button','answer',vp.projector);
    await bounds(page,'#question-prompt','question',vp.projector);
    await answer(page,true);
    assert.equal(await page.locator('.track-lane').count(),4);
    assert.equal(await page.locator('.action-button').count(),5);
    await bounds(page,'.track-lane','lane',vp.projector);
    await bounds(page,'.action-button','action',vp.projector);
    await noOverflow(page);
    assert(await page.locator('.race-monster').evaluateAll(es=>es.every(e=>e.complete&&e.naturalWidth>0)), 'Racer asset failed');
    const original=await context.newPage();
    await original.route('**/ui-grand-prix.css*', route=>route.abort());
    await start(original,vp);
    await answer(original,true);
    assert.deepEqual(await animations(page),await animations(original),'Racer computed styles changed');
    await original.close();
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
      await page.locator('#play-again-button').click();
      assert(await page.locator('#question-card').isVisible(),'Replay did not start');
    }
    assert.deepEqual(errors,[]);
    await context.close();
    console.log('PASS '+vp.width+'x'+vp.height+' / '+(vp.projector?'projector':'mobile'));
  }
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const page=await context.newPage(); await page.goto(base);
  assert.equal(await page.locator('#start-button').evaluate(e=>getComputedStyle(e).transitionProperty),'none');
  await context.close();
  console.log('PASS reduced motion');
} finally { await browser.close(); }
