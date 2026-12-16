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

export function installCulling(scene,camera,colliders){
  const walls=partitions(colliders),objects=[],hidden=[];
  const pv=new Matrix4(),frustum=new Frustum();
  scene.traverse(o=>{
    if(!o.isMesh||!o.frustumCulled||o.isSkinnedMesh||o.isReflector||o.morphTargetInfluences||
       o.material?.visible===false||o.material?.isShaderMaterial||o.geometry.attributes.position?.count<100)return;
    const source=o.isInstancedMesh?o:o.geometry;
    if(!source.boundingBox)source.computeBoundingBox();
    objects.push({o,geometry:o.geometry,positions:o.geometry.attributes.position,
      version:o.geometry.attributes.position.version,instances:o.instanceMatrix?.version,count:o.count,
      bounds:source.boundingBox,world:new Box3(),matrix:new Matrix4().makeScale(0,0,0)});
  });
  // The main render list is built before any nested reflector pass.
  // Restore first and test each mirror with its own cropped frustum.
  function restore(){
    for(const o of hidden)o.layers.mask=1;
    hidden.length=0;
  }
  scene.onBeforeRender=(renderer,_,cam)=>{
    restore();
    const glass=cam.userData.glass;
    if((cam!==camera&&!glass)||renderer.shadowMap.needsUpdate||renderer.shadowMap.autoUpdate)return;
    const solid=glass?walls.filter(({axis,at,lo,hi})=>{
      const {x,z,nx,nz}=glass;
      const front=(a,b)=>(a-x)*nx+(b-z)*nz>.02;
      return axis==='x'?front(at,lo)&&front(at,hi):front(lo,at)&&front(hi,at);
    }):walls;
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    for(const item of objects){
      const {o,geometry,positions,version,instances,count,bounds,world,matrix}=item;
      // Changing instance transforms (blinds, water, curtains) invalidate
      // their bounds. Leave them to Three instead of hiding a moving part.
      if(!o.visible||o.layers.mask!==1||geometry!==o.geometry||geometry.attributes.position!==positions||
        positions.version!==version||instances!==o.instanceMatrix?.version||count!==o.count)continue;
      if(!matrix.equals(o.matrixWorld)){
        matrix.copy(o.matrixWorld);
        world.copy(bounds).applyMatrix4(matrix).expandByScalar(.012);
      }
      if(!frustum.intersectsBox(world)||behindWall(cam.position,world,solid)){
        o.layers.mask=0;hidden.push(o);
      }
    }
  };
  scene.onAfterRender=restore;
}
