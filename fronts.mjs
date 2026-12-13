// Openable joinery fronts (scripts/proyecto.py): wardrobe and kitchen doors, drawers,
// the oven's drop-down door, lift-up doors and the breakfast unit's pocket doors.
//
// The fronts are exported in their own layer (house.json meshes with layer 'fronts'),
// merged by material like everything else, so closed they cost no extra draw calls. Each
// vertex carries its front's id (attribute frontId, from the mesh's frontRanges); room
// modules that split or restyle those meshes keep it. The first time a front opens, its
// triangles are lifted out of whatever meshes hold them into a group pivoting on its
// hinge (or sliding on its runners). They keep their material and baked light.
//
//   const fronts=createFronts(THREE,{data,staticMeshes,scene});
//   fronts.at(hit)            front under a raycast hit, or null
//   fronts.toggle(front)      opens or closes it
//   fronts.set(front,t)       puts it at t (0 closed, 1 open) at once
//   fronts.polys()            floor obstacles of deployed fronts
//   fronts.step(dt,player,radius,onBlocked) animates; returns true on movement
//
// Front spec (house.json fronts): {id, kind:'hinge'|'pocket'|'drawer'|'flap', label,
// pivot:[x,z], edge:[x,z] (free edge, hinge kinds), out:[x,z] (outward normal), angle,
// travel (drawer / pocket, m), along:[x,z] and hingeY (flap), y:[bottom, top]}.

import {overlaps} from './physics.mjs?v=c8307dd0a4';
import {THICKNESS as T,GAP,setback,CORNERS} from './armarios.mjs?v=382b5a6f13';

const ease=t=>t*t*(3-2*t);

// Keep the narrow, rotated footprint even on diagonal swings. A world-space
// box across the free corner would seal the laundry aisle halfway through.
function hull(points){
  if(points.length<3)return null;
  points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  function half(list){
    const side=[];
    for(const c of list){
      while(side.length>1){
        const a=side.at(-2),b=side.at(-1);
        if((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])>1e-10)break;
        side.pop();
      }
      side.push(c);
    }
    side.pop();return side;
  }
  const poly=half(points).concat(half(points.reverse()));
  return poly.length>=3?poly:null;
}

export function createFronts(THREE,{data,staticMeshes,scene}){
  const specs=data.fronts||[],fronts=specs.map(s=>({...s,name:s.label,t:0,goal:0,group:null}));
  function contain(doors,drawers){
    for(const door of doors)door.drawers=drawers;
    for(const drawer of drawers)drawer.doors=doors;
  }
  function interlock(f,...others){
    (f.conflicts??=[]).push(...others);
    for(const other of others)(other.conflicts??=[]).push(f);
  }
  // Opposing pulls at a common divider meet just before the two leaves
  // reach 90°. At the end of the aisle the two returns share a sweep.
  for(const [a,b] of [[0,16],[1,5],[6,10],[18,21],[30,33],[34,35],...CORNERS]){
    const left=fronts[a],right=fronts[b];
    if(left?.name==='Armario'&&right?.name==='Armario'&&
       left.pivot.every((v,i)=>v===right.pivot[i]))interlock(left,right);
  }
  // G08: the right shoe door also sweeps the adjacent double rail and
  // the heat pump door. In G09 a fully opened hanging bay crosses the
  // first part of the neighbouring shelf door's arc in A7 and A8.
  for(const [a,b] of [[35,41],[39,41],[43,48],[50,55]]){
    if([a,b].every(i=>fronts[i]?.kind==='hinge'&&fronts[i].name==='Armario'))
      interlock(fronts[a],fronts[b]);
  }
  // G07–09. The internal drawers span both leaves. A single open leaf
  // exposes the pull, but both must clear before the rails can extend.
  for(const [first,count] of [[0,3],[5,3],[10,3],[17,2],[21,2],[29,2],[42,4],[49,4]]){
    const doors=fronts.slice(first,first+2),drawers=fronts.slice(first+2,first+2+count);
    if(doors.length===2&&doors.every(f=>f.kind==='hinge'&&f.name==='Armario')&&
       drawers.length===count&&drawers.every(f=>f.kind==='drawer'))contain(doors,drawers);
  }
  // Per-vertex front ids on the exported front meshes.
  for(const mesh of staticMeshes){
    const ex=mesh.userData.exported;if(!ex||ex.layer!=='fronts')continue;
    const spec=data.meshes[ex.sourceIndex],geo=mesh.geometry,n=geo.getAttribute('position').count,ids=new Float32Array(n).fill(-1);
    for(const [id,start,count] of spec.frontRanges||[])ids.fill(id,start,start+count);
    geo.setAttribute('frontId',new THREE.BufferAttribute(ids,1));
  }
  const holders=()=>staticMeshes.filter(m=>m.geometry?.getAttribute('frontId')&&!m.userData.front);

  function at(hit){
    if(hit?.object?.userData.front)return hit.object.userData.front;
    const ids=hit?.object?.geometry?.getAttribute('frontId');if(!ids||!hit.face)return null;
    const id=ids.getX(hit.face.a);return id>=0?fronts[id]:null;
  }

  // Moves the triangles of front f into meshes of its own under a pivot group.
  function lift(f){
    const group=new THREE.Group();group.name='Frente '+f.id;group.userData.frontGroup=f;
    let [px,pz]=f.pivot||[0,0];const py=f.kind==='flap'?f.hingeY:0;
    if(f.kind==='hinge'){
      // Turn about the leaf's front edge on the hinge side (the exported pivot is on the
      // carcass front): two leaves hinged on one divider then open side by side, each
      // within its own module, instead of crossing.
      const ex=f.edge[0]-px,ez=f.edge[1]-pz,L=Math.hypot(ex,ez);
      const start=GAP/2+setback(f.id);
      px+=ex/L*start+f.out[0]*T;pz+=ez/L*start+f.out[1]*T;
    }
    // Glazed appliances can project beyond the standard timber pivot.
    // Only the rotation axis moves, the assembled leaf stays put at t=0.
    if(f.axisOffset){
      px+=f.out[0]*f.axisOffset;pz+=f.out[1]*f.axisOffset;
    }
    group.position.set(px,py,pz);scene.add(group);f.base=group.position.clone();
    for(const mesh of holders()){
      const geo=mesh.geometry,ids=geo.getAttribute('frontId'),index=geo.index,n=index?index.count:ids.count;
      const keep=[],hit=[];
      for(let i=0;i<n;i+=3){
        const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
        (ids.getX(a)===f.id?hit:keep).push(a,b,c);
      }
      if(!hit.length)continue;
      const part=new THREE.BufferGeometry();
      for(const [name,attr] of Object.entries(geo.attributes)){
        const size=attr.itemSize,src=attr.isInterleavedBufferAttribute?attr.data.array:attr.array;
        const stride=attr.isInterleavedBufferAttribute?attr.data.stride:size,offset=attr.isInterleavedBufferAttribute?attr.offset:0;
        const array=new src.constructor(hit.length*size);
        for(let i=0;i<hit.length;i++)for(let k=0;k<size;k++)array[i*size+k]=src[hit[i]*stride+offset+k];
        part.setAttribute(name,new THREE.BufferAttribute(array,size,attr.normalized));
      }
      part.computeBoundingSphere();
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(keep),1));
      const piece=new THREE.Mesh(part,mesh.material);
      piece.position.set(-px,-py,-pz);piece.castShadow=mesh.castShadow;piece.receiveShadow=mesh.receiveShadow;
      piece.userData.exported={...mesh.userData.exported,front:f.id};piece.userData.front=f;
      piece.renderOrder=mesh.renderOrder;group.add(piece);staticMeshes.push(piece);
      // The tint pass shares the pane index. Once these triangles leave the
      // batch, keep the same pass on the extracted pane, including on return.
      if(mesh.userData.frontTint){
        const tint=new THREE.Mesh(part,mesh.userData.frontTint);
        tint.name='Vestidor vidrio bronce';piece.add(tint);
      }
    }
    // Room components start at world coordinates. Reparent once, preserving
    // the closed pose and the same picking target on both sides of the leaf.
    for(const mesh of f.parts||[])group.attach(mesh);
    f.group=group;
    if(f.kind==='hinge'||f.kind==='pocket'){
      // Turning sign: the free edge must leave towards the room.
      const ex=f.edge[0]-px,ez=f.edge[1]-pz;f.sign=Math.sign(ez*f.out[0]-ex*f.out[1])||1;
    }
    if(f.kind==='flap'){
      const a=new THREE.Vector3(f.along[0],0,f.along[1]).normalize();f.axis=a;
      // a x up moves the top of the leaf; a door hinged at its top swings its bottom out.
      f.sign=Math.sign(-a.z*f.out[0]+a.x*f.out[1])*(f.up?-1:1)||1;
    }
  }

  // Collected only on the first actual motion, after appliance inserts have
  // been attached. Slide and swing preserve the projected hull. The two
  // horizontal-axis appliances require a new projection of their parts.
  function outline(f){
    const points=[],p=new THREE.Vector3();
    for(const mesh of f.group.children){
      mesh.updateMatrix();
      const geo=mesh.geometry;
      if(f.kind==='flap'){
        if(!geo.boundingBox)geo.computeBoundingBox();
        const {min,max}=geo.boundingBox;
        for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z])
          points.push(new THREE.Vector3(x,y,z).applyMatrix4(mesh.matrix));
      }else{
        const a=geo.attributes.position;
        for(let i=0;i<a.count;i++){
          p.fromBufferAttribute(a,i).applyMatrix4(mesh.matrix);
          if(p.y<1.85)points.push([p.x,p.z]);
        }
      }
    }
    return f.kind==='flap'?points:hull(points)||[];
  }
  function obstacle(f){
    const g=f.group,local=f.outline??=outline(f);
    if(!local.length)return null;
    g.updateMatrix();
    const m=g.matrix.elements;
    if(f.kind==='flap')return hull(local.map(({x,y,z})=>[
      m[0]*x+m[4]*y+m[8]*z+m[12],m[2]*x+m[6]*y+m[10]*z+m[14]]));
    return local.map(([x,z])=>[m[0]*x+m[8]*z+m[12],m[2]*x+m[10]*z+m[14]]);
  }

  function pose(f,t){
    const g=f.group;
    if(f.kind==='hinge')g.rotation.y=f.sign*f.angle*ease(t);
    else if(f.kind==='pocket'){
      // Swing to 90 degrees, then slide back into the pocket beside the opening.
      const a=ease(Math.min(1,t/.55)),s=ease(Math.max(0,(t-.55)/.45));
      g.rotation.y=f.sign*f.angle*a;
      g.position.set(f.base.x-f.out[0]*f.travel*s,f.base.y,f.base.z-f.out[1]*f.travel*s);
    }
    else if(f.kind==='drawer'){const e=ease(t)*f.travel;g.position.set(f.base.x+f.out[0]*e,f.base.y,f.base.z+f.out[1]*e);}
    else if(f.kind==='flap')g.quaternion.setFromAxisAngle(f.axis,f.sign*f.angle*ease(t));
  }
  function place(f,t,player,radius,onBlocked){
    pose(f,t);
    const poly=t?obstacle(f):null;
    if(player&&poly&&overlaps(player,radius,poly)){
      pose(f,f.t);f.group.updateMatrix();
      if(!f.blocked)onBlocked?.(f);
      f.blocked=true;
      return false;
    }
    f.t=t;f.poly=poly;f.blocked=false;
    for(const refresh of f.refresh||[])refresh();
    return true;
  }

  function close(f){
    f.goal=0;f.blocked=false;
    for(const d of f.drawers||[])d.goal=0;
  }
  function open(f){
    for(const other of f.conflicts||[])close(other);
    if(!f.group)lift(f);
    f.goal=1;f.blocked=false;
  }
  return {
    list:fronts,at,
    detail(mesh,{moving,behind=[]}){
      staticMeshes.push(mesh);
      if(moving){
        mesh.userData.front=moving;
        (moving.parts??=[]).push(mesh);
      }
      if(behind.length){
        const refresh=()=>{mesh.visible=behind.some(door=>door.t>0);};
        for(const door of behind)(door.refresh??=[]).push(refresh);
        refresh();
      }
    },
    drawer(parent,name,travel){
      const f={id:fronts.length,kind:'drawer',name,label:name,pivot:parent.pivot,
        out:parent.out,region:parent.region,travel,t:0,goal:0,group:null};
      fronts.push(f);return f;
    },
    contain,
    interlock,
    toggle(f){
      if(f.goal>.5){close(f);return;}
      for(const door of f.doors||[])open(door);
      open(f);
    },
    // Sets a front straight to t (review captures).
    set(f,t){if(!f.group)lift(f);f.goal=t;place(f,t);},
    polys(){
      const result=[];
      for(const f of fronts)if(f.poly&&f.group.visible)result.push(f.poly);
      return result;
    },
    step(dt,player,radius=.21,onBlocked){
      let moving=false;
      for(const f of fronts){
        if(!f.group||f.goal===f.t)continue;
        // Retract trays before swinging a leaf, including on mid-motion reversal.
        if(!f.goal&&f.drawers?.some(d=>d.t>0))continue;
        if(f.goal&&f.conflicts?.some(other=>other.t>0))continue;
        if(f.goal&&f.doors?.some(door=>door.t<1))continue;
        const speed=f.kind==='drawer'?1.6:f.kind==='pocket'?.75:1.1;
        // Check the sweep as well as the final position, even on slow frames.
        // Stop at the last free pose and resume when the visitor steps aside.
        const n=player?Math.max(1,Math.ceil(dt/.018)):1,delta=dt*speed/n;
        for(let i=0;i<n&&f.t!==f.goal;i++){
          const next=Math.abs(f.goal-f.t)<=delta?f.goal:f.t+Math.sign(f.goal-f.t)*delta;
          if(!place(f,next,player,radius,onBlocked))break;
          moving=true;
        }
      }
      return moving;
    }
  };
}
