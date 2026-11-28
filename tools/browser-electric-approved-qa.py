#!/usr/bin/env python3
"""Real Turbo Race UI acceptance after import; no synthetic atlases or deployment."""
import argparse, importlib.util, json, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',type=Path,required=True);a=p.parse_args();out=a.out.resolve();out.mkdir(parents=True,exist_ok=True)
    spec=importlib.util.spec_from_file_location('existing_qa',ROOT/'tools/browser-racer-qa.py');qa=importlib.util.module_from_spec(spec);spec.loader.exec_module(qa)
    manifest=qa.MANIFEST
    assert all(c['available'] is True for c in manifest['racers']['electric']['clips'].values())
    assert all(c['available'] is False for rid,r in manifest['racers'].items() if rid!='electric' for c in r['clips'].values())
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(qa.QuietHandler,directory=str(ROOT)));threading.Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}/'
    report={'scope':'Actual game UI with real imported assets, no synthetic fixtures','cases':[],'unwired_clip':'jump: controller supports it, current gameplay action mapping does not trigger it'}
    def observe(browser,size,reduced=False,missing=False):
        ctx=browser.new_context(viewport={'width':size[0],'height':size[1]},reduced_motion='reduce' if reduced else 'no-preference');page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("""window.electricDraws=[];const orig=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(img,...args){const src=img?.src||'';const r=orig.call(this,img,...args);if(src.includes('/assets/racers/electric/')&&src.includes('.webp'))window.electricDraws.push(src.split('/').pop());return r};""")
        page.route('https://fonts.googleapis.com/**',lambda route:route.abort());page.route('https://fonts.gstatic.com/**',lambda route:route.abort())
        if missing:page.route('**/assets/racers/electric/run.webp',lambda route:route.fulfill(status=404,body='intentional fallback test'))
        page.goto(base,wait_until='networkidle');expect(page.locator('#team-1')).to_have_value('Electric Crew');page.locator('#sound-toggle').click();return ctx,page,errors
    def check(page,name):
        page.wait_for_function('(n)=>window.electricDraws.includes(n+".webp")',arg=name,timeout=5000)
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True)
            for size in [(1920,1080),(1280,720),(1024,768),(390,844)]:
                for n in (2,3,4):
                    ctx,page,errors=observe(browser,size)
                    try:
                        qa.start(page,n);qa.answer(page,keyboard=True);check(page,'idle');layout=qa.verify_layout(page);qa.action(page,'Accelerate',[2]+[0]*(n-1));check(page,'run')
                        expect(page.locator('.race-monster.racer-art')).to_have_count(n);assert not errors,errors
                        shot=f'game-{size[0]}x{size[1]}-{n}.png';page.screenshot(path=str(out/shot));page.locator('#quit-button').click();expect(page.locator('#setup-screen')).to_be_visible();report['cases'].append({'viewport':size,'teams':n,'layout':layout,'screenshots':[shot],'status':'pass'})
                    finally:ctx.close()
            ctx,page,errors=observe(browser,(1280,720))
            try:
                qa.start(page,2);qa.answer(page);qa.action(page,'Accelerate',[2,0]);qa.answer(page);qa.action(page,'Shield',[2,0]);qa.answer(page);qa.action(page,'Oil slick',[2,0],feedback='shield');qa.answer(page);qa.action(page,'Accelerate',[2,2]);qa.answer(page);qa.action(page,'Nitro',[7,2]);check(page,'boost');qa.answer(page);qa.action(page,'Redline',[7,0],roll=.9);qa.answer(page);qa.action(page,'Redline',[12,0],roll=.1,last=True);check(page,'victory');page.screenshot(path=str(out/'electric-victory.png'));page.locator('#play-again-button').click();expect(page.locator('#race-screen')).to_be_visible();assert qa.positions(page)==[0,0];assert not errors,errors;report['cases'].append({'name':'actual actions, blocked oil, redline outcomes, Electric victory, restart','status':'pass'})
            finally:ctx.close()
            ctx,page,errors=observe(browser,(1280,720))
            try:
                qa.start(page,2);qa.answer(page);qa.action(page,'Accelerate',[2,0]);qa.answer(page);qa.action(page,'Oil slick',[0,0]);check(page,'hit');qa.answer(page);qa.action(page,'Shield',[0,0]);qa.answer(page);qa.action(page,'Redline',[0,7],roll=.1);qa.answer(page);qa.action(page,'Redline',[0,7],roll=.9);qa.answer(page);qa.action(page,'Nitro',[0,12],last=True)
                check(page,'defeat');page.screenshot(path=str(out/'electric-defeat.png'));assert not errors,errors;report['cases'].append({'name':'actual Electric hit and defeat','status':'pass'})
            finally:ctx.close()
            ctx,page,errors=observe(browser,(1920,1080),reduced=True,missing=True)
            try:
                qa.start(page,2);page.locator('#projector-button').click();qa.answer(page);qa.action(page,'Accelerate',[2,0]);assert not errors,errors;assert 'run.webp' not in page.evaluate('window.electricDraws');page.screenshot(path=str(out/'projector-fallback.png'));report['cases'].append({'name':'projector mode, reduced motion, missing run fallback','status':'pass'})
            finally:ctx.close()
            browser.close()
    except Exception as e:report['failure']=repr(e);raise
    finally:
        (out/'report.json').write_text(json.dumps(report,indent=2)+'\n');server.shutdown()
if __name__=='__main__':main()
