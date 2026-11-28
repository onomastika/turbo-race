"""Electric pilot refinement, using the existing exporter and original master."""
import numpy as np, cv2
import hashlib, json
from pathlib import Path
from scipy.optimize import least_squares
import electric_rig as base
NAMES=['far_hind','far_fore','near_hind','near_fore']
TARGETS=[((275,537),30),((480,552),25),((245,568),35),((418,568),20)]
def solve(name,toe,paw_angle,seed):
    j=np.asarray(base.PARTS[name]['joints'],float)
    orig=np.degrees(np.arctan2(*(j[-1]-j[-2])[::-1]))
    def residual(a):
        posed=base.posed_joints(j,a)
        ang=(orig+sum(a)-paw_angle+180)%360-180
        return np.r_[posed[-1]-toe,ang*.9,(a-np.asarray(seed))*.07]
    return least_squares(residual,seed,bounds=([-160,-150,-160],[160,150,160]),max_nfev=150).x.round(2).tolist()

def retouch(parts,pad,master):
    # Hand-annotated feathered texture transfers restricted to hidden underlaps.
    original=parts['body'].copy();body=original.copy()
    h,w=body.shape[:2];yy,xx=np.indices((h,w),np.float32);x=xx-pad;y=yy-pad
    # Replace the smeared underpaint with locally painted warm light/shadow.
    # These patches are restricted to opaque reconstructed underlap and leave
    # the dark lightning mark on the upper back and original cream ruff intact.
    for cx,cy,rx,ry,light,dark in [
        (241,454,33,37,(255,203,44),(182,111,17)),
        (398,474,37,23,(255,218,104),(171,108,36)),
        (441,472,18,17,(243,198,94),(160,98,31))]:
        dist=((x-cx)/rx)**2+((y-cy)/ry)**2
        blend=np.clip((1-dist)*2.8,0,1)*.92*(original[:,:,3]>230)
        # Warm directional shading matching the original light from upper left.
        t=np.clip(.48+(y-cy)/(ry*2.4)+(x-cx)/(rx*4.5),0,1)
        paint=np.array(light)[None,None,:]*(1-t[:,:,None])+np.array(dark)[None,None,:]*t[:,:,None]
        body[:,:,:3]=np.round(body[:,:,:3]*(1-blend[:,:,None])+paint*blend[:,:,None]).astype(np.uint8)
    # The traced far forelimb includes a detached cream ruff shard above the
    # true shoulder; remove the detached scrap instead of rotating it with the paw.
    src=np.zeros_like(body);m=np.array(base.Image.open(master).convert('RGBA'))
    src[pad:pad+m.shape[0],pad:pad+m.shape[1]]=m
    far=parts['far_fore'];restore=(far[:,:,3]>0)&(y<435)
    far[restore]=0
    # Remove tiny disconnected contour scraps from limbs before deformation.
    for name in NAMES:
        layer=parts[name];n,labels,stats,_=cv2.connectedComponentsWithStats((layer[:,:,3]>24).astype(np.uint8))
        if n>1:
            largest=1+stats[1:,4].argmax()
            for i in range(1,n):
                if i!=largest and stats[i,4]<300:
                    region=cv2.dilate((labels==i).astype(np.uint8),np.ones((3,3),np.uint8))>0
                    layer[region]=0
    # Reconstruct the occluded chest silhouette as one continuous contour,
    # rather than inheriting the arbitrary mask's flat lower edge. Keep the
    # true original face and upper ruff untouched.
    lower=np.interp(x,[320,340,365,390,414,435,460],[494,487,480,476,473,465,449])
    trim=(x>=320)&(y>=448)&(y>lower)
    body[:,:,3]=np.where(trim,np.round(body[:,:,3]*np.clip((lower+2-y)/2,0,1)),body[:,:,3]).astype(np.uint8)
    # Paint a continuous warm cream-to-ochre underlap under the original chest.
    # Its light is upper-left; taper the patch to preserve the source's white
    # fur edge, belly and the near forelimb's original dark pattern.
    d=((x-410)/44)**2+((y-464)/23)**2
    blend=np.clip((1-d)*2.4,0,1)*.94*(body[:,:,3]>230)
    t=np.clip((y-438)/45+(x-410)/200,0,1)
    cream=np.array([248,227,183]);shade=np.array([188,126,57])
    paint=cream[None,None,:]*(1-t[:,:,None])+shade[None,None,:]*t[:,:,None]
    body[:,:,:3]=np.round(body[:,:,:3]*(1-blend[:,:,None])+paint*blend[:,:,None]).astype(np.uint8)
    # Add a feathered proximal shoulder overlap from intact original gold
    # texture, retaining its local highlight. No repeated distal paw or mark.
    # This overlay covers the joint seam without flattening the leg animation.
    ruff=parts['ruff'].copy();a=ruff[:,:,3];distance=cv2.distanceTransform((a>0).astype(np.uint8),cv2.DIST_L2,5)
    ruff[:,:,3]=np.round(a*np.clip(distance/5,0,1)).astype(np.uint8)
    from PIL import Image
    overlay=Image.fromarray(ruff)
    for polygon in [[(330,419),(350,417),(374,425),(389,438),(386,451),(370,459),(349,456),(333,445)]]:
        mask=base.mask_polygon(body.shape[:2],[(u+pad,v+pad) for u,v in polygon]);dist=cv2.distanceTransform(mask,cv2.DIST_L2,5)
        cap=src.copy();cap[:,:,3]=np.round(src[:,:,3]*np.clip(dist/9,0,1)).astype(np.uint8)
        overlay.alpha_composite(Image.fromarray(cap))
    ruff=np.array(overlay)
    parts['body']=body;parts['ruff']=ruff
    return parts

def poses():
    solved=[solve(n,toe,ang,seed) for n,(toe,ang),seed in zip(NAMES,TARGETS,base.IDLE[0][:4])]
    idle=[[*solved,*p[4:]] for p in base.IDLE]
    run=[list(map(lambda x:list(x) if isinstance(x,(tuple,list)) else x,p)) for p in base.RUN]
    for i in (0,1,2,5,6,7):
        for leg in range(4):run[i][leg][2]=round(run[i][leg][2]*.7,2)
    for leg in range(4):run[7][leg]=[round(.65*a+.35*b,2) for a,b in zip(run[7][leg],run[0][leg])]
    run[7][4:8]=[round(.65*a+.35*b,2) for a,b in zip(run[7][4:8],run[0][4:8])]
    return idle,run

if __name__=='__main__':
    import argparse
    p=argparse.ArgumentParser();p.add_argument('--master',required=True);p.add_argument('--rig',required=True);p.add_argument('--out',required=True);a=p.parse_args()
    cfg=json.loads(Path(a.rig).read_text())
    expected='fe556f31cd3d5deba87b6acf18f340771f38c8efd015e0e1675cd8f24812d9af'
    if hashlib.sha256(Path(a.master).read_bytes()).hexdigest()!=expected or cfg['sourceSha256']!=expected:raise ValueError('Master hash mismatch')
    if cfg['nativeSize']!=[563,602] or cfg['frameSize']!=384 or cfg['pivot']!=[192,336] or cfg['scale']!=.47 or cfg['nativeGround']!=[310,617]:raise ValueError('Geometry differs from original rig')
    base.PARTS=cfg['parts'];controls=cfg['bodyControls']
    base.TAIL_ROOT=controls['tail'];base.HEAD_ROOT=controls['head'];base.EAR_NEAR=controls['nearEar'];base.EAR_FAR=controls['farEar']
    base.IDLE=cfg['keyframes']['idle'];base.RUN=cfg['keyframes']['run']
    if len(base.IDLE)!=6 or len(base.RUN)!=8:raise ValueError('Unexpected baseline pose counts')
    original_prepare=base.prepare
    def prepare(master):
        parts,pad,size=original_prepare(master);return retouch(parts,pad,master),pad,size
    original_render=base.render_pose
    def render(parts,pad,size,pose,scale=.47,planted=False):
        m=original_render(parts,pad,size,pose,scale,planted)
        from PIL import Image
        raw=np.array(m);alpha=raw[:,:,3]
        # Remove only tiny detached matte islands at final resolution; larger
        # components remain visible and must fail the independent QA gate.
        n,labels,stats,_=cv2.connectedComponentsWithStats((alpha>12).astype(np.uint8))
        if n>1:
            largest=1+stats[1:,4].argmax()
            for i in range(1,n):
                if i!=largest and stats[i,4]<=100:
                    region=cv2.dilate((labels==i).astype(np.uint8),np.ones((5,5),np.uint8))>0
                    raw[region]=0
        m=Image.fromarray(raw)
        if planted:
            # One authored stance offset for the entire idle clip; no per-frame
            # bounding-box normalization, camera change, or scale change.
            shifted=Image.new('RGBA',m.size);shifted.alpha_composite(m,(0,10));m=shifted
        return m
    base.prepare=prepare;base.render_pose=render;base.IDLE,base.RUN=poses();base.export(a.master,a.out)
