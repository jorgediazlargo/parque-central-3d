import {Box3,Frustum,Matrix4} from './assets/three.module.js';

// Only long, solid, axis-aligned partitions. A door opening must never be
// bridged by the bounding box of two separate piers.
export function partitions(colliders){
  const walls=[];
  for(const c of colliders){
    if((c.name!=='Tabique'&&c.name!=='Estructura')||c.off||c.layer!=='shared'||c.poly.length!==4)continue;
    const xs=c.poly.map(p=>p[0]),zs=c.poly.map(p=>p[1]);
    if(new Set(xs).size!==2||new Set(zs).size!==2)continue;
    const x=Math.min(...xs),z=Math.min(...zs),w=Math.max(...xs)-x,d=Math.max(...zs)-z;
    if(Math.max(w,d)<.45||Math.min(w,d)<.045)continue;
    walls.push(w>d?{axis:'z',at:z+d/2,lo:x+.045,hi:x+w-.045}:{axis:'x',at:x+w/2,lo:z+.045,hi:z+d-.045});
  }
  return walls;
}

// Project the whole box onto a single wall. With all corners on the far
// side, the extreme coordinates occur at the nearest or farthest corner.
export function behindWall(eye,{min,max},walls){
  if(eye.y<.03||eye.y>2.17||min.y<-.01||max.y>2.18)return false;
  for(const {axis,at,lo,hi} of walls){
    const v=eye[axis],delta=at-v;
    if(Math.abs(delta)<.10||(delta>0?min[axis]<=at+.06:max[axis]>=at-.06))continue;
    const side=axis==='x'?'z':'x',u=eye[side];
    const a=delta/(min[axis]-v),b=delta/(max[axis]-v);
    const l=min[side]-u,h=max[side]-u;
    if(u+Math.min(l*a,l*b)>lo&&u+Math.max(h*a,h*b)<hi)return true;
  }
  return false;
}

// What the walls hide TOGETHER, in plan. The partitions reach the ceiling, so the house is a
// drawing in x and z: around the eye, how far each direction gets before it has gone through
// a wall. An object is hidden when that happens before reaching it in every direction it spans.
// The colliders tile the walls without gaps; one direction every 9 cm at 100 m, 1 cm at 11 m.
const RAYS=7200,TURN=RAYS/(2*Math.PI),COS=new Float64Array(RAYS),SIN=new Float64Array(RAYS);
for(let i=0;i<RAYS;i++){COS[i]=Math.cos((i+.5)/TURN);SIN[i]=Math.sin((i+.5)/TURN);}
export function planWalls(colliders){
  const out=[];
  for(const c of colliders){
    if((c.name!=='Tabique'&&c.name!=='Estructura')||c.off||c.layer!=='shared'||c.poly.length!==4)continue;
    const xs=c.poly.map(p=>p[0]),zs=c.poly.map(p=>p[1]);
    if(new Set(xs).size!==2||new Set(zs).size!==2)continue;
    out.push([Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)]);
  }
  return out;
}
// A shut leaf is as good as a wall. The box takes in the jambs, which the colliders leave out,
// except from close by, where there is a slit to look through beside the leaf.
export function shutDoor(d,x,z){
  if(d.t!==0||d.glass||d.active===false||!(d.height>2.1)||!d.a||!d.b)return null;
  for(const g of d.groups||[]){
    let clear=!g.visible;
    g.traverse(o=>{if(o.isMesh&&[o.material].flat().some(m=>m.transparent))clear=true;});
    if(clear)return null;
  }
  const [x0,x1]=[d.a[0],d.b[0]].sort((a,b)=>a-b),[z0,z1]=[d.a[1],d.b[1]].sort((a,b)=>a-b);
  const away=Math.hypot(Math.max(x0-x,0,x-x1),Math.max(z0-z,0,z-z1));
  if(away<.1)return null;
  const u=x1-x0>z1-z0,rim=away<1.5?-.005:.04;
  return u?[x0-rim,z0-.02,x1+rim,z1+.02]:[x0-.02,z0-rim,x1+.02,z1+rim];
}
// First ray and number of rays of the arc a box takes from the eye, one more at each side.
function arc(x,z,[x0,z0,x1,z1]){
  if(x>x0&&x<x1&&z>z0&&z<z1)return null;
  const mid=Math.atan2((z0+z1)/2-z,(x0+x1)/2-x);let lo=0,hi=0;
  for(const [a,b] of [[x0,z0],[x1,z0],[x0,z1],[x1,z1]]){
    let d=Math.atan2(b-z,a-x)-mid;d-=2*Math.PI*Math.round(d/(2*Math.PI));
    if(d<lo)lo=d;if(d>hi)hi=d;
  }
  const first=Math.floor((mid+lo)*TURN),last=Math.floor((mid+hi)*TURN);
  return [((first-1)%RAYS+RAYS)%RAYS,last-first+3];
}
export function sightlines(walls){
  const far=new Float64Array(RAYS);let ex=NaN,ez=NaN,seen='';
  // Where the ray enters the box, and where it leaves it (Infinity, -Infinity: it misses).
  const span=[0,0];
  const cross=(i,x,z,x0,z0,x1,z1)=>{
    const a=(x0-x)/COS[i],b=(x1-x)/COS[i],c=(z0-z)/SIN[i],d=(z1-z)/SIN[i];
    span[0]=Math.max(Math.min(a,b),Math.min(c,d));span[1]=Math.min(Math.max(a,b),Math.max(c,d));
    return span[0]<=span[1]&&span[1]>0;
  };
  return {
    look(x,z,shut=[]){
      const key=shut.join();
      if(x===ex&&z===ez&&key===seen)return;
      ex=x;ez=z;seen=key;far.fill(Infinity);
      for(const w of walls.concat(shut)){
        const r=arc(x,z,w);if(!r)continue;
        for(let k=0,i=r[0];k<r[1];k++,i=i+1===RAYS?0:i+1)
          if(cross(i,x,z,...w)&&span[1]<far[i])far[i]=span[1];
      }
    },
    // eye.y and the top of the box: a line of sight may pass over 2.18 m, where the walls of
    // some openings end.
    hides(y,{min,max}){
      const r=arc(ex,ez,[min.x,min.z,max.x,max.z]);if(!r||r[1]>RAYS/2)return false;
      const near=Math.hypot(Math.max(min.x-ex,0,ex-max.x),Math.max(min.z-ez,0,ez-max.z)),rise=max.y-y;
      for(let k=0,i=r[0];k<r[1];k++,i=i+1===RAYS?0:i+1){
        const wall=far[i];if(wall===Infinity)return false;
        const at=cross(i,ex,ez,min.x,min.z,max.x,max.z)?span[0]:near;
        if(at<wall-.01||rise>0&&y+rise*Math.min(1,wall/at)>2.18)return false;
      }
      return true;
    }
  };
}

export function installCulling(scene,camera,colliders,doors=[]){
  const walls=partitions(colliders),sight=sightlines(planWalls(colliders)),objects=[],hidden=[];
  const pv=new Matrix4(),frustum=new Frustum();
  scene.traverse(o=>{
    if(!o.isMesh||!o.frustumCulled||o.isSkinnedMesh||o.isReflector||o.morphTargetInfluences||
       o.material?.visible===false||o.material?.isShaderMaterial||!o.geometry.attributes.position)return;
    const source=o.isInstancedMesh?o:o.geometry;
    if(!source.boundingBox)source.computeBoundingBox();
    objects.push({o,geometry:o.geometry,positions:o.geometry.attributes.position,
      version:o.geometry.attributes.position.version,instances:o.instanceMatrix?.version,count:o.count,
      bounds:source.boundingBox,world:new Box3(),matrix:new Matrix4().makeScale(0,0,0)});
  });
  // The main render list is built before any nested reflector pass.
  // Restore first and test each mirror with its own cropped frustum.
  // Under about two texels of a 256 px probe face.
  const small=({min,max},eye)=>{const r=.5*Math.hypot(max.x-min.x,max.y-min.y,max.z-min.z),d=Math.hypot(Math.max(min.x-eye.x,0,eye.x-max.x),Math.max(min.y-eye.y,0,eye.y-max.y),Math.max(min.z-eye.z,0,eye.z-max.z));return r<.012*d;};
  function restore(){
    for(const o of hidden)o.layers.mask=1;
    hidden.length=0;
  }
  scene.onBeforeRender=(renderer,_,cam)=>{
    restore();
    const glass=cam.userData.glass,probe=cam.parent?.type==='CubeCamera'?cam.parent:null;
    if((cam!==camera&&!glass&&!probe)||renderer.shadowMap.needsUpdate&&!scene.userData.sunOff||renderer.shadowMap.autoUpdate)return;
    const solid=glass?walls.filter(({axis,at,lo,hi})=>{
      const {x,z,nx,nz}=glass;
      const front=(a,b)=>(a-x)*nx+(b-z)*nz>.02;
      return axis==='x'?front(at,lo)&&front(at,hi):front(lo,at)&&front(hi,at);
    }):walls;
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    const eye=probe?probe.position:cam.position,plan=!glass&&eye.y>=.03&&eye.y<=2.17&&eye.z>-8.7;   // on the terrace the few things to hide do not pay for the plan
    if(plan)sight.look(eye.x,eye.z,doors.map(d=>shutDoor(d,eye.x,eye.z)).filter(Boolean));
    for(const item of objects){
      const {o,geometry,positions,version,instances,count,bounds,world,matrix}=item;
      // Changing instance transforms (blinds, water, curtains) invalidate
      // their bounds. Leave them to Three instead of hiding a moving part.
      // One that has been given other vertices is let go, with the old ones.
      if(geometry!==o.geometry||geometry.attributes.position!==positions){item.geometry=item.positions=null;continue;}
      if(!o.visible||o.layers.mask!==1||positions.version!==version||instances!==o.instanceMatrix?.version||count!==o.count)continue;
      if(!matrix.equals(o.matrixWorld)){
        matrix.copy(o.matrixWorld);
        world.copy(bounds).applyMatrix4(matrix).expandByScalar(.012);
      }
      if(probe&&small(world,eye)||!frustum.intersectsBox(world)||(plan?sight.hides(eye.y,world):behindWall(eye,world,solid))){
        o.layers.mask=0;hidden.push(o);
      }
    }
  };
  scene.onAfterRender=restore;
}
