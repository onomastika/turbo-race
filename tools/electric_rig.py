#!/usr/bin/env python3
"""Electric v1 skeletal art pilot. Original pixels only, plus local hidden-surface reconstruction.
Offline export; no runtime dependency. Requires Python, numpy, Pillow, OpenCV.
"""
import argparse, json, math, hashlib
from pathlib import Path
import cv2
from scipy.ndimage import distance_transform_edt
import numpy as np
from PIL import Image, ImageDraw

# Native 563x602 coordinates on the approved Electric master (not a generated redesign).
# Each visible limb has shoulder/hip, elbow/knee, wrist/ankle, toe landmarks.
# Polygons follow visible overlap seams; proximal edges are overlapped by the torso.
PARTS = {
 'far_hind': {'polygon':[(181,493),(212,465),(249,467),(270,487),(252,510),(231,534),(210,541),(177,535)], 'joints':[(269,465),(231,490),(216,515),(196,529)],'order':0},
 'far_fore': {'polygon':[(420,442),(455,437),(479,429),(563,423),(563,513),(456,510),(422,484)],'joints':[(439,457),(475,459),(510,468),(550,479)],'order':1},
 'near_hind': {'polygon':[(220,383),(246,381),(283,391),(302,410),(302,436),(282,458),(253,474),(222,483),(191,469),(165,476),(143,500),(119,532),(105,557),(76,561),(65,543),(65,520),(94,475),(141,433),(184,402)],'joints':[(255,414),(193,445),(139,492),(90,540)],'order':3},
 'near_fore': {'polygon':[(329,418),(349,416),(372,421),(391,433),(412,443),(424,464),(440,493),(461,521),(483,537),(524,531),(550,548),(555,582),(540,601),(479,602),(442,583),(409,550),(376,513),(346,480),(331,451)],'joints':[(365,441),(405,500),(452,549),(514,578)],'order':4},
}
# Local body controls: head rotates about neck, ears move about their roots, tail is rigid.
TAIL_ROOT=(282,374); HEAD_ROOT=(437,391); EAR_NEAR=(393,228); EAR_FAR=(481,166)
# Pose arrays: four sets of 3 relative bone angles, then head, ears, tail, root offset.
# Native angles are relative to the master; rotations in screen coordinates.
# Idle: planted stance approximation with subtle breathing / ear flick.
IDLE=[
 ([-22,-25,32],[45,36,-42],[-24,-24,37],[53,-49,1],-2,0,0,0,0,0),
 ([-22,-25,32],[45,36,-42],[-24,-24,37],[53,-49,1],-3,-2,1,-2,0,-2),
 ([-22,-25,32],[45,36,-42],[-24,-24,37],[53,-49,1],-4,-4,2,-4,0,-3),
 ([-22,-25,32],[45,36,-42],[-24,-24,37],[53,-49,1],-2,4,-3,-2,0,-2),
 ([-22,-25,32],[45,36,-42],[-24,-24,37],[53,-49,1],-1,2,-1,1,0,-1),
 ([-22,-25,32],[45,36,-42],[-24,-24,37],[53,-49,1],-2,1,0,1,0,0),
]
# Run keyposes: first contact, compression, gather, push-off, flight,
# alternate contact preparation, second contact, recovery. Four legs independent.
RUN=[
 ([-18,22,-10],[47,-20,-7],[-16,-20,4],[16,3,-8],-3,7,5,-3,0,-8),
 ([-35,24,10],[66,-12,-15],[-35,28,-7],[37,12,-14],1,12,7,-5,0,-20),
 ([-64,35,-12],[90,-43,-15],[-65,47,-5],[52,-40,-12],3,10,9,-7,0,-5),
 ([-10,-22,8],[3,19,-9],[12,-16,2],[8,4,-4],-2,8,12,-5,0,-9),
 ([12,-6,4],[-10,8,0],[12,5,-3],[-8,3,0],-5,1,6,1,0,-16),
 ([-30,25,-10],[56,-5,-10],[-10,-20,0],[18,-18,1],-4,-4,2,4,0,-7),
 ([-54,20,4],[69,3,-16],[-25,25,-12],[38,10,-9],0,3,-1,0,0,-21),
 ([-32,27,-7],[30,-7,1],[-42,36,-8],[20,-15,-5],0,8,3,-2,0,-2),
]

def mask_polygon(shape, points):
    m=np.zeros(shape,np.uint8); cv2.fillPoly(m,[np.array(points,np.int32)],255);return m

def rot(p,angle):
    r=math.radians(angle);c,s=math.cos(r),math.sin(r)
    return np.asarray(p) @ np.array([[c,s],[-s,c]])

def posed_joints(joints, angles):
    j=np.asarray(joints,float);d=[j[0]];a=0
    for i,angle in enumerate(angles):
        a+=angle;d.append(d[-1]+rot(j[i+1]-j[i],a))
    return np.array(d)

def inverse_warp(image, src, dst, size):
    # Piecewise-affine texture skinning over a Delaunay mesh; each segment carries
    # native source pixels, not a regenerated or globally rotated sprite.
    from scipy.spatial import Delaunay
    src=np.asarray(src,float);dst=np.asarray(dst,float)
    mesh=Delaunay(src);h,w=size[1],size[0]
    mx=np.full((h,w),-1,np.float32);my=mx.copy()
    for ids in mesh.simplices:
        a=src[ids].astype(np.float32);b=dst[ids].astype(np.float32)
        if abs(cv2.contourArea(b))<.01: continue
        x0=max(0,int(np.floor(b[:,0].min())));x1=min(w,int(np.ceil(b[:,0].max()))+1)
        y0=max(0,int(np.floor(b[:,1].min())));y1=min(h,int(np.ceil(b[:,1].max()))+1)
        if x1<=x0 or y1<=y0:continue
        xx,yy=np.meshgrid(np.arange(x0,x1,dtype=np.float32),np.arange(y0,y1,dtype=np.float32))
        mat=cv2.getAffineTransform(b,a);m=mat[:,0,None,None]*xx+mat[:,1,None,None]*yy+mat[:,2,None,None]
        inside=np.zeros((y1-y0,x1-x0),np.uint8);cv2.fillConvexPoly(inside,np.round((b-[x0,y0])*16).astype(np.int32),255,shift=4)
        use=inside>0;mx[y0:y1,x0:x1][use]=m[0][use];my[y0:y1,x0:x1][use]=m[1][use]
    # Interpolate premultiplied alpha so no dark fringe is created.
    raw=image.astype(np.float32)/255;raw[:,:,:3]*=raw[:,:,3:4]
    out=cv2.remap(raw,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=0)
    out[:,:,:3]=np.divide(out[:,:,:3],out[:,:,3:4],out=np.zeros_like(out[:,:,:3]),where=out[:,:,3:4]>1e-6)
    return np.round(np.clip(out,0,1)*255).astype(np.uint8)

def limb_warp(layer,joints,angles,size):
    j=np.asarray(joints,float);d=posed_joints(j,angles)
    # Longitudinal skinning by inverse distance to each bone. End points and
    # paw retain shape; blending around joints keeps elbow/ankle continuous.
    ys,xs=np.where(layer[:,:,3]>0);x0,y0,x1,y1=xs.min()-8,ys.min()-8,xs.max()+9,ys.max()+9
    x0=max(0,x0);y0=max(0,y0);x1=min(size[0]-1,x1);y1=min(size[1]-1,y1)
    X,Y=np.meshgrid(np.linspace(x0,x1,max(4,int((x1-x0)/12)+1)),np.linspace(y0,y1,max(4,int((y1-y0)/12)+1)))
    p=np.c_[X.ravel(),Y.ravel()];trans=[];weights=[];a=0
    for i,angle in enumerate(angles):
        a+=angle;v=j[i+1]-j[i];t=np.clip(((p-j[i])@v)/(v@v),0,1);q=j[i]+t[:,None]*v
        distance=np.sum((p-q)**2,axis=1);weights.append(1/(distance+140)**2)
        trans.append(d[i]+rot(p-j[i],a))
    weights=np.array(weights);weights/=weights.sum(axis=0)
    target=np.sum(np.array(trans)*weights[:,:,None],axis=0)
    return inverse_warp(layer,p,target,size)

def prepare(master):
    # Work on padded native canvas, leaving head and tail enough motion margin.
    im=np.array(Image.open(master).convert('RGBA'));h,w=im.shape[:2];pad=96
    src=np.zeros((h+2*pad,w+2*pad,4),np.uint8);src[pad:pad+h,pad:pad+w]=im
    # Layer separation is performed in native coordinates, then padded. Visible
    # leg pixels are never recolored; only hidden torso pixels are reconstructed.
    alpha=im[:,:,3]; used=np.zeros((h,w),np.uint8);parts={}
    torso=mask_polygon((h,w),[(210,389),(250,371),(303,365),(350,374),(395,385),(438,404),(461,434),(459,468),(433,489),(401,500),(354,501),(313,501),(276,500),(245,487),(220,462),(205,427)])
    names=['near_fore','near_hind','far_fore','far_hind']
    labels=np.zeros((h,w),np.uint8)
    for i,name in enumerate(names,1):
        mask=mask_polygon((h,w),PARTS[name]['polygon']);labels[(mask>0)&(labels==0)]=i
    # Assign every residual leg-contour pixel to its closest annotated limb.
    # The annotations themselves control overlaps; no leftover leg scraps in the torso.
    yy,xx=np.indices((h,w));residual=(labels==0)&(alpha>0)&(torso==0)&(yy>=416)
    distances=np.stack([distance_transform_edt(labels!=i) for i in range(1,5)])
    nearest=distances.argmin(axis=0)+1;labels[residual]=nearest[residual]
    for i,name in enumerate(names,1):
        mask=(labels==i).astype(np.uint8)*255;used=cv2.bitwise_or(used,mask);layer=im.copy()
        # Feather only the cut INSIDE the original silhouette and overlapping
        # the painted body patch; preserve actual outside outline and toes.
        inside=(mask>0)&(torso>0)&(alpha>230)
        dist=cv2.distanceTransform(mask,cv2.DIST_L2,5)
        feather=np.ones((h,w),float);feather[inside]=np.clip(dist[inside]/8,0,1)
        layer[:,:,3]=np.round(alpha*(mask>0)*feather).astype(np.uint8)
        tmp=np.zeros_like(src);tmp[pad:pad+h,pad:pad+w]=layer;parts[name]=tmp
    fill=(used>0)&(torso>0)&(alpha>0)
    body=im.copy();body[:,:,3]=np.where(used>0,0,alpha)
    # Inpaint using surviving source color. Restrict reconstructed pixels to
    # anatomically plausible underlap; retain original contour everywhere else.
    rgb=im[:,:,:3].copy(); rgb[alpha==0]=(222,154,30)
    reconstructed=cv2.inpaint(rgb,(fill*255).astype(np.uint8),7,cv2.INPAINT_TELEA)
    body[fill,:3]=reconstructed[fill];body[fill,3]=255
    # Soft shoulder overlay from the original ruff on top of proximal limb seam.
    ruff=im.copy();ruff_mask=mask_polygon((h,w),[(321,397),(357,384),(395,387),(438,403),(457,408),(451,431),(431,450),(408,449),(395,432),(368,421),(339,416)])
    ruff[:,:,3]=(alpha.astype(np.uint16)*ruff_mask//255).astype(np.uint8)
    for name,layer in [('body',body),('ruff',ruff)]:
        tmp=np.zeros_like(src);tmp[pad:pad+h,pad:pad+w]=layer;parts[name]=tmp
    return parts,pad,(src.shape[1],src.shape[0])

def render_pose(parts,pad,size,pose,scale=.47,planted=False):
    # Native coordinates converted to padded frame. Shift body/ear/tail control
    # positions by temporarily evaluating body warp in native-padded geometry.
    fh,ff,nh,nf,head,ear1,ear2,tail,dx,dy=pose
    # Whole-body warp uses the original coordinate system, then is positioned.
    # Use padded-origin-adjusted local control functions below.
    body=warp_body_padded(parts['body'],head,ear1,ear2,tail,size,pad,breath=dy if planted else 0)
    ruff=warp_body_padded(parts['ruff'],head,ear1,ear2,tail,size,pad,breath=dy if planted else 0)
    if planted: dy=0
    layers=[]
    for name,angles in [('far_hind',fh),('far_fore',ff),('near_hind',nh),('near_fore',nf)]:
        joints=np.array(PARTS[name]['joints'])+pad
        layers.append(Image.fromarray(limb_warp(parts[name],joints,angles,size)))
    comp=Image.new('RGBA',size)
    for layer in [layers[0],layers[1],Image.fromarray(body),layers[2],layers[3],Image.fromarray(ruff)]:comp.alpha_composite(layer)
    # Remove tiny isolated matte slivers from the traced masks. A disconnected
    # real limb is never erased: anything substantial remains for QA to flag.
    raw=np.array(comp);opaque=(raw[:,:,3]>24).astype(np.uint8)
    n,lab,stats,_=cv2.connectedComponentsWithStats(opaque)
    largest=stats[1:,4].max() if n>1 else 0
    for i in range(1,n):
        if stats[i,4]<min(200,largest*.003):
            small=cv2.dilate((lab==i).astype(np.uint8),np.ones((3,3),np.uint8))>0
            raw[small]=0
    # A second pass catches slivers connected only by low-alpha matte pixels.
    n,lab,stats,_=cv2.connectedComponentsWithStats((raw[:,:,3]>100).astype(np.uint8))
    largest=stats[1:,4].max() if n>1 else 0
    for i in range(1,n):
        if stats[i,4]<min(400,largest*.004):
            small=cv2.dilate((lab==i).astype(np.uint8),np.ones((7,7),np.uint8))>0
            raw[small]=0
    comp=Image.fromarray(raw)
    # One fixed camera and anchor for every frame, no bounding-box normalization.
    out=Image.new('RGBA',(512,512)); scaled=comp.resize((round(size[0]*scale*4/3),round(size[1]*scale*4/3)),Image.Resampling.LANCZOS)
    k=scale*4/3;anchor_native=(310+pad,617+pad)
    pos=(round(256-anchor_native[0]*k+dx*4/3),round(448-anchor_native[1]*k+dy*4/3))
    out.alpha_composite(scaled,pos);return out

def warp_body_padded(layer,head,near,far,tail,size,pad,breath=0):
    # Shift all control points and grid tests into padded coordinates.
    xs=np.unique(np.r_[np.arange(0,size[0],18),size[0]-1]);ys=np.unique(np.r_[np.arange(0,size[1],18),size[1]-1]);X,Y=np.meshgrid(xs,ys);p=np.c_[X.ravel(),Y.ravel()].astype(float);x,y=(p-pad).T
    def smooth(v):v=np.clip(v,0,1);return v*v*(3-2*v)
    q=p.copy()
    for pivot,angle,weight in [(TAIL_ROOT,tail,smooth((300-x)/60)*smooth((418-y)/45)),(HEAD_ROOT,head,smooth((415-y)/65)*smooth((x-260)/100)),(EAR_NEAR,near,smooth((265-y)/70)*smooth((400-x)/45)*smooth((x-95)/40)),(EAR_FAR,far,smooth((210-y)/75)*smooth((x-340)/65))]:
        pivot=np.asarray(pivot)+pad;q+=(pivot+rot(p-pivot,angle)-p)*weight[:,None]
    q[:,1]+=breath*1.5*np.exp(-((x-363)/87)**2-((y-401)/66)**2)
    return inverse_warp(layer,p,q,size)

def export(master,root,rig_path=None):
    global PARTS,TAIL_ROOT,HEAD_ROOT,EAR_NEAR,EAR_FAR,IDLE,RUN
    if rig_path:
        config=json.loads(Path(rig_path).read_text())
        if config['sourceSha256']!=hashlib.sha256(Path(master).read_bytes()).hexdigest():raise ValueError('Master hash differs from rig reference')
        if config['nativeSize']!=[563,602] or config['frameSize']!=384 or config['pivot']!=[192,336] or config['scale']!=.47 or config['nativeGround']!=[310,617]:raise ValueError('Pilot geometry must remain canonical')
        PARTS=config['parts'];ctrl=config['bodyControls'];TAIL_ROOT=ctrl['tail'];HEAD_ROOT=ctrl['head'];EAR_NEAR=ctrl['nearEar'];EAR_FAR=ctrl['farEar'];IDLE=config['keyframes']['idle'];RUN=config['keyframes']['run']
        if len(IDLE)!=6 or len(RUN)!=8:raise ValueError('Incorrect clip counts')
    root=Path(root);parts,pad,size=prepare(master)
    art=root/'art'/'electric-rig';art.mkdir(parents=True,exist_ok=True)
    assets=root/'assets'/'racers'/'electric';assets.mkdir(parents=True,exist_ok=True)
    preview=root/'preview';preview.mkdir(parents=True,exist_ok=True)
    for name,layer in parts.items():
        layer[layer[:,:,3]==0,:3]=0
        Image.fromarray(layer).save(art/f'{name}.png')
    rig={'source':str(Path(master).name),'sourceSha256':hashlib.sha256(Path(master).read_bytes()).hexdigest(),'nativeSize':[563,602],'padding':pad,'parts':PARTS,'bodyControls':{'tail':TAIL_ROOT,'head':HEAD_ROOT,'nearEar':EAR_NEAR,'farEar':EAR_FAR},'keyframes':{'idle':IDLE,'run':RUN},'frameSize':384,'pivot':[192,336],'scale':.47,'nativeGround':[310,617],'status':'pilot-unaccepted'}
    (art/'rig.json').write_text(json.dumps(rig,indent=2))
    report={}
    for name,poses,fps in [('idle',IDLE,6),('run',RUN,12)]:
        frames=[];folder=art/name;folder.mkdir(exist_ok=True)
        for i,pose in enumerate(poses):
            m=render_pose(parts,pad,size,pose,planted=(name=='idle'));m.save(folder/f'{i:02d}.png');frames.append(m.resize((384,384),Image.Resampling.LANCZOS))
        atlas=Image.new('RGBA',(1536,384*math.ceil(len(frames)/4)))
        for i,f in enumerate(frames):atlas.alpha_composite(f,((i%4)*384,(i//4)*384))
        atlas.save(assets/f'{name}.webp',lossless=True,method=6)
        sheet=Image.new('RGB',(len(frames)*192,216),'#49566a');d=ImageDraw.Draw(sheet)
        for i,f in enumerate(frames):
            f=f.resize((192,192),Image.Resampling.LANCZOS);sheet.paste(f,(i*192,0),f);d.text((i*192+5,196),f'{name} {i}',fill='white')
        sheet.save(preview/f'{name}-contact.png')
        gif=[]
        for f in frames:
            bg=Image.new('RGBA',(384,384),'#49566a');bg.alpha_composite(f);gif.append(bg.convert('RGB'))
        gif[0].save(preview/f'{name}.gif',save_all=True,append_images=gif[1:],duration=round(1000/fps),loop=0,disposal=2)
        report[name]={'frames':len(frames),'unique':len(set(hashlib.sha256(f.tobytes()).hexdigest() for f in frames)),'alpha_bboxes':[f.getchannel('A').getbbox() for f in frames],'atlas_bytes':(assets/f'{name}.webp').stat().st_size,'status':'visual QA pending'}
    (root/'pilot-report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--master',required=True);p.add_argument('--out',required=True);p.add_argument('--rig');a=p.parse_args();export(a.master,a.out,a.rig)
