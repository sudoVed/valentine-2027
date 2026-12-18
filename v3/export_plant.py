
import bpy, math, os, json, gzip, struct, numpy as np
from pathlib import Path
out=Path(os.environ.get('OUT','assets'));out.mkdir(exist_ok=True)
s=bpy.context.scene
specs=[]
for obj in s.objects:
 if obj.type!='MESH':continue
 name=obj.name.lower()
 if 'intact coat' in name:kind='seed';dims=(25,18)
 elif 'collar' in name and 'emergence' in name:kind='stem';dims=(10,13)
 elif name.startswith('single continuous'):kind='stem';dims=(19,53)
 elif name.startswith('cotyledon'):kind='leaf';dims=(13,18)
 elif 'leaflet' in name:kind='leaf';dims=(12,15)
 elif 'rachis' in name:kind='stem';dims=(9,11)
 elif 'prickle' in name:kind='thorn';dims=(9,11)
 elif 'sleeping side bud' in name:kind='leaf';dims=(9,11)
 elif 'receptacle' in name:kind='calyx';dims=(15,12)
 elif 'sepal' in name:kind='calyx';dims=(12,15)
 elif '• petal ' in name:kind='petal';dims=(17,21)
 else:continue
 srcw=obj.data.polygons[0].vertices[-1]
 srch=len(obj.data.vertices)//srcw
 assert srcw*srch==len(obj.data.vertices),(obj.name,srcw,srch)
 for m in obj.modifiers:
  m.show_viewport=False;m.show_render=False
 specs.append((obj,kind,dims,srcw,srch))
assert len([m for m in specs if m[1]=='petal'])==42
frames=list(range(1,384,6))+[384]
metadata=[];samples=[];count=0
for obj,kind,(w,h),sw,sh in specs:
 U,V=np.meshgrid(np.linspace(0,sw-1,w),np.linspace(0,sh-1,h))
 ix=np.floor(U).astype('int32');iy=np.floor(V).astype('int32')
 jx=np.minimum(ix+1,sw-1);jy=np.minimum(iy+1,sh-1)
 samples.append((ix.ravel(),iy.ravel(),jx.ravel(),jy.ravel(),(U-ix).reshape(-1,1),(V-iy).reshape(-1,1)))
 metadata.append({'name':obj.name,'kind':kind,'w':w,'h':h,'o':count,'on':None,'off':None})
 count+=w*h
poses=np.empty((len(frames),count,3),dtype='<i2')
u=10000
cameras=[]
bufs=[np.empty(len(sp[0].data.vertices)*3,dtype=np.float32) for sp in specs]
for i,f in enumerate(frames):
 s.frame_set(f);d=bpy.context.evaluated_depsgraph_get()
 cam=s.camera.evaluated_get(d)
 q=cam.matrix_world.to_quaternion();p=cam.matrix_world.translation
 cameras.append([*p,q.x,q.y,q.z,q.w,2*math.degrees(math.atan(18/cam.data.lens))])
 for k,(obj,kind,(w,h),sw,sh) in enumerate(specs):
  m=metadata[k];ev=obj.evaluated_get(d);ix,iy,jx,jy,ax,ay=samples[k]
  if not obj.hide_render:
   if m['on'] is None:m['on']=f
   m['off']=f
  b=bufs[k]
  ev.data.vertices.foreach_get('co',b)
  bt=b.reshape(sh,sw,3)
  x=(bt[iy,ix]*(1-ax)+bt[iy,jx]*ax)*(1-ay)+(bt[jy,ix]*(1-ax)+bt[jy,jx]*ax)*ay
  mw=np.asarray(ev.matrix_world)
  x=x@mw[:3,:3].T+mw[:3,3]
  assert np.abs(x).max()<3.27,(obj.name,x.max())
  poses[i,m['o']:m['o']+w*h]=np.rint(x*u).astype('<i2')
 if i%8==0:print(f'Baked frame {f}: {i+1}/{len(frames)}',flush=True)
# Continuous visibility is coded independently from pose interpolation.
for m in metadata:
 if m['on'] is None: m['on']=384
 if m['off'] is None: m['off']=384
 if m['off']==384:m['off']=999
json.dump({'objects':metadata,'frames':frames,'cam':cameras,'count':count,'unit':1/u,'fps':24},open(out/'plant.json','w'),separators=(',',':'))
samples=poses.reshape(len(frames),count*3)
temporal=samples.copy();temporal[1:]=samples[1:]-samples[:-1]
packed=temporal.copy();packed[:,3:]=temporal[:,3:]-temporal[:,:-3]
(out/'poses.bin.gz').write_bytes(gzip.compress(
 struct.pack('<4sI',b'WWE1',count*3)+packed.tobytes(),compresslevel=9,mtime=0))
print('Baked topology',count,'vertices',len(frames),'poses',len(specs),'organs',flush=True)

