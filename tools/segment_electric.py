"""Articulated segment pilot; original rig and atlas exporter retained."""
import argparse, hashlib, json, math
from pathlib import Path
import numpy as np, cv2
from PIL import Image
import electric_rig as base
import refine_electric as refine
NAMES=refine.NAMES
LEG_MESH=base.limb_warp
COLLARS={'far_hind':(10,9),'far_fore':(17,15),'near_hind':(22,18),'near_fore':(23,21)}
TARGETS=[((284,519),8),((496,523),8),((285,552),8),((426,545),8)]
def smooth(t):
    t=np.clip(t,0,1);return t*t*(3-2*t)
def unit(v):return v/np.linalg.norm(v)
def split(layer,joints,radii):
    """Three independent source textures and two locally reconstructed collars."""
    j=np.asarray(joints,float);h,w=layer.shape[:2];yy,xx=np.indices((h,w),np.float32);planes=[]
    for k,r in zip((1,2),radii):
        axis=unit(unit(j[k]-j[k-1])+unit(j[k+1]-j[k]))
        planes.append((xx-j[k,0])*axis[0]+(yy-j[k,1])*axis[1])
    a,b=planes;r1,r2=radii
    weights=[1-smooth((a-r1*.12)/(r1*.88)),smooth((a+r1)/r1)*(1-smooth((b-r2*.12)/(r2*.88))),smooth((b+r2)/r2)]
    segments=[]
    for weight in weights:
        out=layer.copy();out[:,:,3]=np.round(layer[:,:,3]*weight).astype(np.uint8);out[out[:,:,3]==0,:3]=0;segments.append(out)
    caps=[]
    for k,r in zip((1,2),radii):
        x,y=j[k];dist=np.sqrt((xx-x)**2+(yy-y)**2);pick=(dist<r*.7)&(layer[:,:,3]>180)
        if not pick.any():pick=(dist<r*1.6)&(layer[:,:,3]>160)
        color=np.median(layer[pick,:3],axis=0) if pick.any() else np.array([214,149,34])
        tone=np.clip(1.04-.16*(yy-y)/r-.07*(xx-x)/r,.78,1.15)
        cap=np.zeros_like(layer);cap[:,:,:3]=np.clip(color[None,None,:]*tone[:,:,None],0,255).astype(np.uint8)
        cap[:,:,3]=np.round(255*smooth((r*.82-dist)/(r*.20))).astype(np.uint8)
        local=(layer[:,:,3]>200)&(dist<r*.82);cap[local,:3]=layer[local,:3];cap[cap[:,:,3]==0,:3]=0;caps.append(cap)
    return segments,caps
def warp(layer,src,dst,angle,size):
    a=math.radians(angle);c,s=math.cos(a),math.sin(a);rot=np.array([[c,-s],[s,c]])
    shift=np.array(dst)-rot@src;mat=np.c_[rot,shift]
    raw=layer.astype(np.float32)/255;raw[:,:,:3]*=raw[:,:,3:4]
    v=cv2.warpAffine(raw,mat,size,flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=0)
    v[:,:,:3]=np.divide(v[:,:,:3],v[:,:,3:4],out=np.zeros_like(v[:,:,:3]),where=v[:,:,3:4]>1e-6)
    return Image.fromarray(np.round(np.clip(v,0,1)*255).astype(np.uint8))
class Segments:
    def __init__(self,parts,pad,out):
        self.items={};self.pad=pad;dest=Path(out)/'art'/'electric-rig'/'segments';dest.mkdir(parents=True,exist_ok=True)
        for name in NAMES:
            j=np.asarray(base.PARTS[name]['joints'])+pad;seg,caps=split(parts[name],j,COLLARS[name]);self.items[name]=(seg,caps)
            for label,im in zip(('upper','lower','paw','elbow-cap','wrist-cap'),seg+caps):Image.fromarray(im).save(dest/f'{name}-{label}.png')
        (dest/'segment-config.json').write_text(json.dumps({'collars':COLLARS,'toeTargets':TARGETS,'status':'candidate'},indent=2))
    def render(self,layer,joints,angles,size):
        j=np.asarray(joints,float);name=next(n for n in NAMES if np.array_equal(j,np.asarray(base.PARTS[n]['joints'])+self.pad));segments,caps=self.items[name]
        d=base.posed_joints(j,angles);a=np.cumsum(angles);comp=Image.new('RGBA',size)
        for k,cap in enumerate(caps,1):comp.alpha_composite(warp(cap,j[k],d[k],(a[k-1]+a[k])/2,size))
        for i,segment in enumerate(segments):comp.alpha_composite(warp(segment,j[i],d[i],a[i],size))
        # Blend the compact joint neighborhoods against continuous source
        # mesh skinning, avoiding hard segment cut planes; distal paws stay rigid.
        rigid=np.array(comp).astype(np.float32)/255
        continuous=LEG_MESH(layer,j,angles,size).astype(np.float32)/255
        yy,xx=np.indices(rigid.shape[:2],np.float32)
        weight=np.zeros(rigid.shape[:2],np.float32)
        for k,r in zip((1,2),COLLARS[name]):
            dist=np.hypot(xx-d[k,0],yy-d[k,1]);weight=np.maximum(weight,1-smooth((dist-r*.55)/(r*1.35)))
        # Continuous proximal hip/shoulder blend (source texture, not flat fill).
        dist=np.hypot(xx-d[0,0],yy-d[0,1]);weight=np.maximum(weight,1-smooth((dist-18)/35))
        rigid[:,:,:3]*=rigid[:,:,3:4];continuous[:,:,:3]*=continuous[:,:,3:4]
        result=rigid*(1-weight[:,:,None])+continuous*weight[:,:,None]
        result[:,:,:3]=np.divide(result[:,:,:3],result[:,:,3:4],out=np.zeros_like(result[:,:,:3]),where=result[:,:,3:4]>1e-6)
        return np.round(np.clip(result,0,1)*255).astype(np.uint8)
def main():
    p=argparse.ArgumentParser();p.add_argument('--master',required=True);p.add_argument('--rig',required=True);p.add_argument('--out',required=True);a=p.parse_args();out=Path(a.out)
    cfg=json.loads(Path(a.rig).read_text());digest=hashlib.sha256(Path(a.master).read_bytes()).hexdigest()
    if digest!=cfg['sourceSha256'] or digest!='fe556f31cd3d5deba87b6acf18f340771f38c8efd015e0e1675cd8f24812d9af':raise ValueError('Wrong master')
    if cfg['nativeSize']!=[563,602] or cfg['frameSize']!=384 or cfg['pivot']!=[192,336]:raise ValueError('Wrong geometry')
    base.PARTS=cfg['parts'];controls=cfg['bodyControls'];base.TAIL_ROOT=controls['tail'];base.HEAD_ROOT=controls['head'];base.EAR_NEAR=controls['nearEar'];base.EAR_FAR=controls['farEar'];base.IDLE=cfg['keyframes']['idle'];base.RUN=cfg['keyframes']['run']
    refine.TARGETS=TARGETS;base.IDLE,base.RUN=refine.poses();original_prepare=base.prepare
    def prepare(master):
        parts,pad,size=original_prepare(master);parts=refine.retouch(parts,pad,master);segs=Segments(parts,pad,out);base.limb_warp=segs.render;return parts,pad,size
    base.prepare=prepare
    original_render=base.render_pose
    def render(parts,pad,size,pose,scale=.47,planted=False):
        im=original_render(parts,pad,size,pose,scale,planted)
        if planted:
            # Fixed idle-camera adjustment for the authored ground plane.
            canvas=Image.new('RGBA',im.size);canvas.alpha_composite(im,(0,19));return canvas
        return im
    base.render_pose=render;base.export(a.master,a.out)
if __name__=='__main__':main()
