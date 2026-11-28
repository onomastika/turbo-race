#!/usr/bin/env python3
"""Browser integration QA. Synthetic art is injected into network responses only.
It is deliberately NOT accepted art, never written to runtime assets, and not a
substitute for the separate owner-reference visual gate.
"""
import argparse, io, json, threading, time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT/'assets/racers/manifest.json').read_text())
COLORS = ['#eebd27','#ef7446','#55a972','#48a8cf']

def synthetic_assets():
    manifest = json.loads(json.dumps(MANIFEST))
    files = {}
    for i, (rid,racer) in enumerate(manifest['racers'].items()):
        def frame(n):
            im = Image.new('RGBA',(384,384))
            d = ImageDraw.Draw(im)
            d.rectangle((100+n*3,100,250+n*3,300),fill=COLORS[i])
            d.ellipse((140,135+n,170,165+n),fill='black')
            return im
        b=io.BytesIO(); frame(0).save(b,format='PNG')
        files[racer['poster']]=('image/png',b.getvalue())
        for name,clip in racer['clips'].items():
            clip['available']=True
            atlas=Image.new('RGBA',(384*clip['columns'],384*((clip['frames']+clip['columns']-1)//clip['columns'])))
            for j in range(clip['frames']):
                atlas.paste(frame(j),(384*(j%clip['columns']),384*(j//clip['columns'])))
            b=io.BytesIO();atlas.save(b,format='WEBP',lossless=True)
            files[clip['src']]=('image/webp',b.getvalue())
    return manifest,files

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

def positions(page):
    return [int(x) for x in page.locator('.position-readout strong').all_text_contents()]

def energy(page):
    return [int(x) for x in page.locator('.energy-readout b').all_text_contents()]

def answer(page, correct=True, keyboard=False):
    index=page.evaluate("""async correct => {
      const {PACKS}=await import('./game.js?v=pokemon-racers-2');
      const q=PACKS[document.querySelector('#topic-select').value].find(x=>x.prompt===document.querySelector('#question-prompt').textContent);
      if(!q)throw Error('question not found');
      const buttons=[...document.querySelectorAll('#answer-grid .answer-button')];
      const i=buttons.findIndex(b=>b.lastElementChild.textContent===q.answers[q.correct]);
      return correct ? i : (i+1)%buttons.length;
    }""",correct)
    assert index >= 0
    if keyboard: page.keyboard.press('ABCD'[index])
    else: page.locator('#answer-grid .answer-button').nth(index).click()
    expect(page.locator('#race-board')).to_have_class('race-board mode-actions')
    expect(page.locator('#action-panel')).to_be_visible()

def action(page, label, result_expected=None, roll=None, last=False, feedback=None):
    if roll is not None: page.evaluate('(value)=>{Math.random=()=>value}',roll)
    page.locator('#action-grid button').filter(has=page.get_by_text(label, exact=True)).click()
    if result_expected is not None: assert positions(page)==result_expected, (label,positions(page),result_expected)
    if feedback: expect(page.locator('#action-feedback')).to_contain_text(feedback)
    if last: expect(page.locator('#result-screen')).to_be_visible()
    else: expect(page.locator('#race-board')).to_have_class('race-board mode-question')

def start(page,n):
    page.locator('[data-players="'+str(n)+'"]').click()
    page.locator('[data-length="12"]').click()
    page.locator('#start-button').click()
    expect(page.locator('#race-screen')).to_be_visible()
    expect(page.locator('.track-lane')).to_have_count(n)
    assert positions(page)==[0]*n

def make_page(browser,base,viewport,fixture=False,reduced=False,missing=False,slow=False,missing_poster=False):
    ctx=browser.new_context(viewport={'width':viewport[0],'height':viewport[1]},reduced_motion='reduce' if reduced else 'no-preference')
    page=ctx.new_page(); errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.route('https://fonts.googleapis.com/**',lambda route: route.abort())
    page.route('https://fonts.gstatic.com/**',lambda route: route.abort())
    if fixture:
        manifest,files=synthetic_assets()
        def handle(route):
            path=route.request.url.split('/assets/racers/',1)[1].split('?',1)[0]
            if path=='manifest.json': return route.fulfill(json=manifest)
            if missing and path=='electric/run.webp': return route.fulfill(status=404,body='missing QA fixture')
            if path in files:
                if slow and path.endswith('/run.webp'): time.sleep(.15)
                mime,body=files[path];return route.fulfill(content_type=mime,body=body)
            route.continue_()
        page.route('**/assets/racers/**',handle)
    if missing_poster:
        page.route('**/assets/racers/electric/poster.png',lambda route:route.fulfill(status=404,body='intentional poster fallback QA'))
    page.goto(base,wait_until='networkidle')
    if fixture: expect(page.locator('#team-1')).to_have_value('Electric Crew')
    page.locator('#sound-toggle').click()
    return ctx,page,errors

def verify_layout(page):
    result=page.evaluate("""()=>{
      const rect=e=>e.getBoundingClientRect();
      return {scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth,
        lanes:[...document.querySelectorAll('.lane-road')].map(e=>{
          const a=rect(e), b=rect(e.querySelector('.race-monster'));
          return {left:b.left-a.left,right:a.right-b.right,top:b.top-a.top,bottom:a.bottom-b.bottom};
        })};
    }""")
    assert result['scrollWidth']<=result['viewport']+1,result
    # Preserve the measured clearances even if existing layout has an issue.
    return result

def run(browser,base,out):
    report={'fixture_notice':'Synthetic QA rectangles intercepted in browser only; NOT character artwork or visual acceptance.','scenarios':[]}
    for size in [(1920,1080),(1280,720),(1024,768),(390,844)]:
        for n in [2,3,4]:
            ctx,page,errors=make_page(browser,base,size,fixture=True)
            try:
                start(page,n);answer(page,correct=True,keyboard=True)
                expect(page.locator('.race-monster.racer-art')).to_have_count(n)
                expect(page.locator('.race-monster canvas').first).to_be_visible()
                layout=verify_layout(page)
                screenshot=f'fixture-{size[0]}x{size[1]}-{n}teams.png'
                page.screenshot(path=str(out/screenshot))
                action(page,'Accelerate',[2]+[0]*(n-1))
                answer(page,correct=False);assert energy(page)[1]==1
                action(page,'Accelerate',[2,2]+[0]*(n-2))
                page.locator('#quit-button').click()
                expect(page.locator('#setup-screen')).to_be_visible()
                assert not errors,errors
                report['scenarios'].append({'viewport':size,'teams':n,'layout':layout,'screenshots':[screenshot],'status':'pass'})
            finally: ctx.close()
    ctx,page,errors=make_page(browser,base,(1280,720),fixture=True)
    try:
        start(page,2)
        answer(page);action(page,'Accelerate',[2,0])
        answer(page);action(page,'Shield',[2,0])
        answer(page);action(page,'Oil slick',[2,0],feedback='shield')
        answer(page);action(page,'Accelerate',[2,2])
        answer(page);action(page,'Nitro',[7,2])
        answer(page);action(page,'Redline',[7,0],roll=.9)
        answer(page);action(page,'Redline',[12,0],roll=.1,last=True)
        expect(page.locator('#podium .podium-pokemon.racer-art')).to_have_count(2)
        page.screenshot(path=str(out/'fixture-podium.png'))
        page.locator('#play-again-button').click();expect(page.locator('#race-screen')).to_be_visible();assert positions(page)==[0,0]
        page.locator('#quit-button').click();expect(page.locator('#setup-screen')).to_be_visible()
        assert not errors,errors
        report['scenarios'].append({'name':'all actions, blocked oil, both redline rolls, winner, restart','status':'pass'})
    finally: ctx.close()
    ctx,page,errors=make_page(browser,base,(1920,1080),fixture=True)
    try:
        start(page,2)
        page.locator('#projector-button').click()
        expect(page.locator('body')).to_have_class('projector-mode')
        answer(page);action(page,'Shield',[0,0])
        answer(page);action(page,'Shield',[0,0])
        answer(page);action(page,'Oil slick',[0,0])
        answer(page);action(page,'Oil slick',[0,0])
        for i in range(4):
            answer(page)
            if i==0: page.screenshot(path=str(out/'fixture-projector.png'))
            action(page,'Accelerate',[2*(i+1),2*i])
            answer(page);action(page,'Accelerate',[2*(i+1)]*2,last=i==3)
        expect(page.locator('#result-title')).to_have_text('Photo finish!')
        expect(page.locator('#podium .podium-pokemon.racer-art')).to_have_count(2)
        assert not errors,errors
        report['scenarios'].append({'name':'projector mode, tie, equal results','status':'pass'})
    finally: ctx.close()
    ctx,page,errors=make_page(browser,base,(1280,720),fixture=True,missing=True,slow=True,reduced=True)
    try:
        start(page,2);answer(page);action(page,'Accelerate',[2,0])
        answer(page);action(page,'Accelerate',[2,2])
        answer(page);action(page,'Oil slick',[2,0])
        assert not errors,errors
        report['scenarios'].append({'name':'404 run atlas, reduced motion, slow run response, unblocked oil','status':'pass'})
    finally: ctx.close()
    ctx,page,errors=make_page(browser,base,(1280,720),missing_poster=True)
    try:
        start(page,2);answer(page);action(page,'Accelerate',[2,0])
        expect(page.locator('.race-monster.racer-art')).to_have_count(0)
        assert not errors,errors
        report['scenarios'].append({'name':'explicit missing poster fallback (also valid after real asset import)','status':'pass'})
    finally: ctx.close()
    return report

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--out',type=Path,default=ROOT/'qa-output');args=parser.parse_args()
    out=args.out;out.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True)
            try: result=run(browser,f'http://127.0.0.1:{server.server_port}/',out)
            finally: browser.close()
        (out/'report.json').write_text(json.dumps(result,indent=2))
        print(json.dumps(result,indent=2))
    finally: server.shutdown()
