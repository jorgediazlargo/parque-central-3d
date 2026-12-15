// F05 / F06. Visual interpretation of Simon 270 Mínima, cava finish.
// Profiles in mm in the plane of the wall, +Z towards the room. One shared
// geometry per layout, including the two mirrored vanity combinations.
const PITCH=71, FACE=7.6;

function layouts(inst){
  const sockets=new Set(inst.sockets),groups=new Map();
  function add(layout,point){
    if(!groups.has(layout))groups.set(layout,[]);
    groups.get(layout).push(point);
  }
  for(const s of inst.switches){
    // G05/J05: join consecutive modules on the mirror. Keep the actual axis
    // of the middle socket (the plan rounds the 71 mm pitch to 70–72 mm).
    const [nx,nz]=s.normal;
    const adjacent=mm=>[...sockets].find(p=>p.y===s.y&&p.normal[0]===nx&&p.normal[1]===nz&&
      Math.hypot(p.at[0]-s.at[0]-nz*mm/1000,p.at[1]-s.at[1]+nx*mm/1000)<.0025);
    let joined=false;
    if(s.gangs===1)for(const step of [PITCH,-PITCH]){
      const near=adjacent(step),far=adjacent(2*step);
      if(!near||!far)continue;
      add(step>0?'TSS':'SST',near);
      sockets.delete(near);sockets.delete(far);joined=true;break;
    }
    if(!joined)add('T'.repeat(s.gangs),s);
  }
  for(const s of sockets)add('S',s);
  for(const s of inst.data||[])add('D',s);
  return groups;
}

// Finish beyond the model's reference face, measured on the visible meshes.
// Leave loose fabric and movable fronts out of the support plane.
function finish({at:[x,z],y}){
  if(z===-1.9901&&y===1.035)return 7; // bronze mirror
  if(x===4.8837&&z===-4.973)return 12.3; // oak shelf lining
  if(x===7.315||z===-.22&&y===1.5)return 12;
  if(z===-.2596)return y===.4?12:1.1;
  if(z===-.8597)return .7;
  if(z===-3.73&&x===5.737)return 35;
  if(z===-3.73&&x===7.338)return 30;
  return 0;
}

function model(T,layout){
  const position=[],normal=[],color=[],index=[];
  // Contours run counterclockwise. Each sample stores the planar normal too,
  // so straight runs stay flat right up to each rounded corner.
  function rect(x,y,w,h,r,steps=3){
    const points=[];
    for(let i=0;i<4;i++)for(let j=0;j<=steps;j++){
      const a=(i+j/steps)*Math.PI/2,u=Math.cos(a),v=Math.sin(a);
      points.push([x+(i===0||i===3?1:-1)*(w/2-r)+r*u,y+(i<2?1:-1)*(h/2-r)+r*v,u,v]);
    }
    return points;
  }
  const circle=(x,r,n=64)=>Array.from({length:n},(_,i)=>{
    const a=2*Math.PI*i/n,u=Math.cos(a),v=Math.sin(a);
    return [x+r*u,r*v,u,v];
  });
  // Each cross section is [outset, depth, angle from +Z, relative albedo].
  // The bevels roll the highlights. Darker inner steps approximate occlusion
  // in the sub-millimetre gaps that are finer than the room's light probes.
  function profile(loop,steps){
    const n=loop.length;
    for(const [k,[offset,z,angle,tone]] of steps.entries()){
      const a=angle*Math.PI/180,base=position.length/3;
      for(const [i,[x,y,u,v]] of loop.entries()){
        position.push(x+offset*u,y+offset*v,z);
        normal.push(u*Math.sin(a),v*Math.sin(a),Math.cos(a));
        color.push(tone,tone,tone);
        if(k){
          const p=base+i,q=base+(i+1)%n;
          index.push(p-n,q-n,p,p,q-n,q);
        }
      }
    }
    const [offset]=steps.at(-1);
    return loop.map(([x,y,u,v])=>[x+offset*u,y+offset*v]);
  }
  function face(loop,z,tone,holes=[]){
    const base=position.length/3;
    const points=ring=>ring.map(([x,y])=>{
      position.push(x,y,z);normal.push(0,0,1);
      if(Array.isArray(tone))color.push(...tone);else color.push(tone,tone,tone);
      return new T.Vector2(x,y);
    });
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(points(loop),holes.map(points)))
      index.push(base+a,base+b,base+c);
  }
  const rim=rect(0,0,83+PITCH*(layout.length-1),83,1.8,5);
  profile(rim,[[-1,-1,90,.16],[-1,1,90,.22],[.8,1.5,90,.55],[1,2,90,.82],
    [1,FACE-1,90,1],[.71,FACE-.29,45,1],[0,FACE,0,1]]);
  const openings=[];
  for(const [i,kind] of [...layout].entries()){
    const x=(i-(layout.length-1)/2)*PITCH;
    if(kind==='D'){
      // RJ45, with a stepped latch recess and a row of eight contacts.
      const port=rect(x,0,15,12,1);
      openings.push(port);
      const back=profile(port,[[0,FACE,0,1],[-.7,FACE-.6,-75,.3],[-.7,2,-90,.035]]);
      face(back,2,.014);
      face(rect(x,-4.55,5.6,1.5,.15),2.1,.004);
      for(let j=0;j<8;j++)face(rect(x+(j-3.5)*1.02,3,.44,3.8,.12,1),2.2,[.63,.43,.14]);
      continue;
    }
    const key=kind==='T',cut=key?rect(x,0,28.8,57.8,2):circle(x,22.2);
    openings.push(cut);
    // Continuous fascia with real apertures, a recessed reveal and an
    // independently radiused key or flush sliding socket cover.
    const top=key?FACE+1.65:FACE-.18;
    const cover=profile(cut,[[0,FACE,0,1],[-.5,FACE-.4,-75,.69],[-.5,FACE-1.45,-90,.15],
      [-1.25,FACE-1.45,0,.055],[-1.25,top-.6,90,.71],[-1.44,top-.16,45,.93],[-1.85,top,0,1]]);
    if(key){
      const mark=rect(x,-19,6,1.15,.52);
      face(cover,top,1,[mark]);
      const markBase=profile(mark,[[0,top,0,.7],[-.18,top-.24,-65,.24]]);
      face(markBase,top-.24,.35);
    }else{
      const pins=[x-9.5,x+9.5];
      const contacts=[-1,1].map(side=>rect(x,side*17.85,6.6,3,.75,2));
      face(cover,top,1,[...pins.map(cx=>circle(cx,3.15,20)),...contacts]);
      for(const cx of pins){
        const well=profile(circle(cx,3.15,20),[[0,top,0,1],[-.55,top-.45,-70,.45],[-.55,top-3.4,-90,.018]]);
        face(well,top-3.4,.009);
      }
      for(const slot of contacts){
        // Recessed earth contacts, with a bright folded lip.
        const lip=profile(slot,[[0,top,-65,.35],[0,top-1.2,-90,.07],[-.5,top-1.2,0,.04],
          [-.5,top-.24,90,.52],[-.7,top-.05,0,1.38]]);
        face(lip,top-.05,[.66,.78,1.13]);
      }
    }
  }
  face(rim,FACE,1,openings);
  const g=new T.BufferGeometry();
  for(const [name,values] of Object.entries({position,normal,color}))
    g.setAttribute(name,new T.Float32BufferAttribute(values,3));
  g.setIndex(index);g.scale(.001,.001,.001);
  return g;
}

// Tight occlusion at the backing plate, widening slightly below it.
// The probe grid is much coarser than this 8 mm setback. Keep the
// falloff on the wall plane, behind the rim and out of the hit list.
function seat(T,layout){
  const pos=[],rgb=[],idx=[],w=41.5+.5*PITCH*(layout.length-1),h=41.5;
  const bands=[[-.7,.53],[1,.74],[2,.89],[4,.97],[7,1]];
  const count=20;
  for(const [k,[d,value]] of bands.entries()){
    for(let i=0;i<count;i++){
      const corner=Math.floor(i/5),a=(corner+i%5/4)*Math.PI/2;
      const x=(corner===0||corner===3?1:-1)*(w-1.8)+(1.8+d)*Math.cos(a);
      const y=(corner<2?1:-1)*(h-1.8)+(1.8+d)*Math.sin(a)-Math.max(0,d)*.38;
      pos.push(x*.001,y*.001,.00032);
      rgb.push(value,value,value);
      if(k){
        const p=k*count+i,q=k*count+(i+1)%count;
        idx.push(p-count,p,q-count,p,q,q-count);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.setIndex(idx);return g;
}

export function addMechanisms({THREE:T,group,lightRuntimeObject},inst){
  const material=new T.MeshStandardMaterial({name:'Cava satinado',color:'#dac7a9',
    metalness:.24,roughness:.39,vertexColors:true});
  // The key has a 0.75 mm reveal. At room scale its bevel can cover a
  // single MSAA subsample, with the pixel centre outside the triangle.
  // Interpolate at covered samples to keep the dark recess and its normal
  // from extrapolating across the bright fascia.
  material.onBeforeCompile=shader=>{
    for(const stage of ['vertex','fragment'])for(const kind of ['color','normal']){
      const key=kind+'_pars_'+stage,source=stage+'Shader';
      shader[source]=shader[source].replace('#include <'+key+'>',
        T.ShaderChunk[key].replace(/varying vec3 v(Color|Normal);/g,'centroid $&'));
    }
  };
  material.customProgramCacheKey=()=>'cava-centroid';
  const occlusion=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    toneMapped:false,blending:T.MultiplyBlending,premultipliedAlpha:true});
  // Keep the expensive pin wells local to each wing. The geometry is
  // shared, and the pick lookup below uses the new local instance index.
  for(const [layout,all] of layouts(inst)){
    const geometry=model(T,layout),contact=seat(T,layout);
    const areas=Map.groupBy(all,s=>all.length<6?0:(s.at[0]<5.2?0:s.at[0]<13?1:2)*2+(s.at[1]<-4.8?1:0));
    for(const points of areas.values()){
      const mesh=new T.InstancedMesh(geometry,material,points.length);
      mesh.name='Mecanismos · '+layout;
      mesh.userData.mechanism=true;
      mesh.userData.layout=layout;
      mesh.userData.banks=points.map(s=>layout.includes('S')&&layout.includes('T')
        ?inst.switches.findIndex(k=>k.y===s.y&&Math.hypot(s.at[0]-k.at[0],s.at[1]-k.at[1])<.074)
        :inst.switches.indexOf(s));
      points.forEach((s,i)=>{
        const [x,z]=s.at,[nx,nz]=s.normal,d=finish(s)/1000;
        mesh.setMatrixAt(i,new T.Matrix4().makeRotationY(Math.atan2(nx,nz)).setPosition(x+nx*d,s.y,z+nz*d));
      });
      const back=new T.InstancedMesh(contact,occlusion,points.length);
      back.name='Apoyo · '+layout;
      back.userData.shadowOnly=true;
      back.instanceMatrix=mesh.instanceMatrix;back.raycast=()=>{};
      mesh.add(back);
      group.add(mesh);lightRuntimeObject(mesh);
    }
  }
}
