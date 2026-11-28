#!/usr/bin/env python3
"""Verify owner-approved Electric package, install assets and enable only Electric."""
import argparse, hashlib, json, math, os, shutil, tempfile
from pathlib import Path
from PIL import Image

CLIPS={'idle':(6,6,True),'run':(8,12,True),'boost':(8,16,True),'jump':(8,12,False),'victory':(10,10,False),'hit':(6,10,False),'defeat':(8,8,False)}
IDS=('electric','fire','nature','water')
def digest(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--bundle',type=Path,required=True);p.add_argument('--root',type=Path,default=Path.cwd());p.add_argument('--apply',action='store_true');a=p.parse_args()
    bundle=a.bundle.resolve(); root=a.root.resolve(); mp=root/'assets/racers/manifest.json'; m=json.loads(mp.read_text()); lock_path=bundle/'asset-lock.json'; assert digest(lock_path)=='eaee32a2745fb335da04051bcba811f1288c01b5f0ad6e11d7b1debc2ba3e3d3','Wrong approved lock'; lock=json.loads(lock_path.read_text())
    expected={f'assets/racers/{rid}/poster.png' for rid in IDS}|{f'assets/racers/electric/{k}.webp' for k in CLIPS}; assert set(lock['files'])==expected
    assert m['schemaVersion']==1 and set(m['racers'])==set(IDS)
    for rid,r in m['racers'].items():
        assert (r['frameWidth'],r['frameHeight'],r['pivot'],r['poster'])==(384,384,{'x':192,'y':336},f'{rid}/poster.png')
        assert set(r['clips'])==set(CLIPS)
        for k,(n,fps,loop) in CLIPS.items():
            c=r['clips'][k]; assert (c['frames'],c['fps'],c['loop'],c['columns'],c['src'])==(n,fps,loop,4,f'{rid}/{k}.webp')
            if not loop: assert c['end']==('hold' if k in ('victory','defeat') else 'idle')
            if rid!='electric': assert c['available'] is False,'Non-Electric availability changed; inspect before import'
    for rel,meta in lock['files'].items():
        src=bundle/rel; assert src.stat().st_size==meta['bytes'] and digest(src)==meta['sha256'],rel
        with Image.open(src) as im:
            im.load(); assert im.mode=='RGBA',rel
            if rel.endswith('poster.png'): assert im.size==(384,384) and im.getchannel('A').getbbox() and im.getchannel('A').getextrema()[0]==0
            else:
                n=CLIPS[src.stem][0]; assert im.size==(1536,384*math.ceil(n/4))
                for i in range(4*math.ceil(n/4)):
                    x=i%4*384;y=i//4*384; box=im.crop((x,y,x+384,y+384)).getchannel('A').getbbox()
                    assert (box is not None)==(i<n), (rel,i)
                    if box: assert min(box[0],box[1],384-box[2],384-box[3])>=12,(rel,i,box)
        dest=root/rel
        if dest.exists(): assert digest(dest)==meta['sha256'],f'Existing different asset: {dest}'
    assert lock['files']['assets/racers/electric/run.webp']['sha256']=='46227e5648f8da87d75b4a136aa8ca8f8597424a8cc9359b39136d2545acf427'
    if a.apply:
        for rel in sorted(expected):
            dest=root/rel;dest.parent.mkdir(parents=True,exist_ok=True)
            if not dest.exists():
                with tempfile.NamedTemporaryFile(dir=dest.parent,delete=False) as t: tmp=Path(t.name)
                try: shutil.copyfile(bundle/rel,tmp);assert digest(tmp)==lock['files'][rel]['sha256'];os.replace(tmp,dest)
                finally: tmp.unlink(missing_ok=True)
        for c in m['racers']['electric']['clips'].values():c['available']=True
        m['completion']='incomplete'
        tmp=mp.with_suffix('.json.tmp');tmp.write_text(json.dumps(m,indent=2)+'\n');os.replace(tmp,mp)
    print(json.dumps({'verified_files':len(expected),'verified_frames':sum(v[0] for v in CLIPS.values()),'applied':a.apply,'electric_clips':7,'other_clips_enabled':0}))
if __name__=='__main__':main()
