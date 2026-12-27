import {remates} from './remates.mjs?v=895fe2b8c9';
// Module: what the execution project installs across the whole dwelling, drawn at
// runtime and lit by the probes (no bake, no house.bin weight). Data in house.json,
// written by export_world.py from scripts/light_layout.py and scripts/instalaciones.py.
//
// - L01 Protección solar: electric roller blinds in the master bedroom (2,53), study
//   (1,29), play room and girls' bedroom (2,08), rolled up by default; one curtain wall
//   to wall across salon and dining, gathered in the four stacks of the plan; motorised
//   exterior shutters on every window, raised (guides and bottom slat in sight).
// - F06 sockets, data points, ceiling outlets and wall devices, F05 switch banks, F04
//   extract fans and outlets, F03 grilles (supply 0,89 m, return 0,50 m: in the
//   ceiling, in a riser of a raised ceiling or high on a wall) and Airzone thermostats.
// - Terrace (F05): its wall lights and soffit points are exported fixtures; at night
//   they throw soft pools on the walls and floor (the terrace is not baked).

import {addMechanisms} from './mecanismos.mjs?v=b96bfb6902';
import {laminam,LAMINAM} from './slab.mjs?v=ab45461615';

// B01, proyecto.py C13/C14. In house.bin the two open shells became
// bevelled solid boxes: their upper faces hid both drains and the jets.
export function openBasins(ctx,map){
  const {THREE,plan}=ctx;
  for(const [name,a,b,c,d] of [['C13',1027.62,392.84,1045.68,416.03],['C14',926.19,435.53,957.06,449.75]]){
    const [x0,z0]=plan(a,b),[x1,z1]=plan(c,d),inset=plan(a+1.2,b)[0]-x0;
    // Spare the vertical cut edges shared with the vanity rim, and the I01
    // metal drain at +0.783 m. The outer wall starts inside the cut edge.
    const eps=.00001;
    ctx.removeExported({material:'stone',region:'shared',box:[[x0+eps,.779,z0+eps],[x1-eps,.89601,z1-eps]]});
    const p=[],uv=[],color=[];
    function ring(offset,y,shade){
      return [[x0+offset,z0+offset],[x1-offset,z0+offset],[x1-offset,z1-offset],[x0+offset,z1-offset]]
        .map(([x,z])=>[x,y,z,shade]);
    }
    // Unfold the vertical cuts around the bottom in the same 324 × 162 cm slab.
    function face(side,...verts){
      for(const [x,y,z,s] of verts){
        const u=x-(x0+x1)/2+(side===1?1:side===3?-1:0)*(y-.78);
        const v=z-(z0+z1)/2+(side===2?1:side===0?-1:0)*(y-.78);
        p.push(x,y,z);uv.push(.48+u/LAMINAM.slab[0],.46+v/LAMINAM.slab[1]);color.push(s,s,s);
      }
    }
    // The lightmap of the inner chamfer was baked against a solid plug.
    // Transfer just that strip to the bowl, with its exact cut and winding.
    // Keep the apron, top and outer edges on the original lightmap.
    for(const piece of ctx.staticMeshes){
      const {geometry:g,userData:{exported:ex}}=piece;
      if(ex?.material!=='stone'||ex.split!==ctx.id||!g.index)continue;
      const keep=[],v=g.attributes.position,id=g.index.array;
      for(let i=0;i<id.length;i+=3){
        const tri=[id[i],id[i+1],id[i+2]];
        const x=tri.reduce((s,k)=>s+v.getX(k),0)/3,z=tri.reduce((s,k)=>s+v.getZ(k),0)/3;
        const inside=x>=x0-.0009&&x<=x1+.0009&&z>=z0-.0009&&z<=z1+.0009&&
          tri.every(k=>v.getY(k)>.8969&&v.getY(k)<.8992);
        const side=inside?[0,1,2,3].find(s=>tri.every(k=>
          Math.abs([v.getZ(k)-z0,v.getX(k)-x1,v.getZ(k)-z1,v.getX(k)-x0][s])<.0009
        )):undefined;
        if(side===undefined)keep.push(...tri);
        else face(side,...tri.map(k=>[v.getX(k),v.getY(k),v.getZ(k),1]));
      }
      if(keep.length!==id.length)g.setIndex(keep);
    }
    // The exported bevel ends exactly 3 mm below the worktop. Meet that
    // arris directly. Overlapping the lip left a dark, baked vertical strip
    // between the cut and the new probe-lit side, especially on C13.
    let rim=ring(0,.897,1);
    for(const lower of [ring(.0001,.8945,1),ring(inset-.001,.784,.65),ring(inset,.781,.55),
      ring(inset+.002,.78,.56),ring(inset+.017,.78,.78),ring(inset+.059,.78,.91)]){
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        face(i,rim[i],lower[i],rim[j],rim[j],lower[i],lower[j]);
      }
      rim=lower;
    }
    face(-1,rim[0],rim[2],rim[1],rim[0],rim[3],rim[2]);
    const g=new THREE.BufferGeometry();
    for(const [key,arr,n] of [['position',p,3],['uv',uv,2],['color',color,3]])g.setAttribute(key,new THREE.Float32BufferAttribute(arr,n));
    g.computeVertexNormals();
    const material=new THREE.MeshStandardMaterial({map,roughness:LAMINAM.roughness,vertexColors:true});
    material.color.setRGB(.98,1,1.03);
    material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n diffuseColor.rgb*=stoneTint;');
    };
    material.customProgramCacheKey=()=>'laminam-seno';
    const bowl=new THREE.Mesh(g,material);bowl.name=name+' · seno Laminam';bowl.receiveShadow=true;
    bowl.userData.exported={material:'stone',region:'shared',split:ctx.id};
    ctx.group.add(bowl);ctx.staticMeshes.push(bowl);
  }
}

// I02 F2 / F1. Keep the existing rectangular cut and the drain at 720 mm.
// Only the ten triangles of each bowl are replaced. Approximate moulding
// radii, with a tighter return at the cut than at the bottom of the bowl.
export function schockSinks(ctx){
  const {THREE:T,plan}=ctx;
  for(const [name,a,b,c,d,roughness] of [
    ['Brooklyn',552.24,578.12,583.17,598.73,.61],
    ['Greenwich',914.49,580.67,940.77,603.35,.43]
  ]){
    const [x0,z0]=plan(a,b),[x1,z1]=plan(c,d);
    const box=[[x0+.0001,.71,z0+.0001],[x1-.0001,.8961,z1-.0001]];
    for(const piece of ctx.splitExported({material:'kitchenStone',box})){
      const points=[],normals=[],colors=[],indices=[],steps=6,stride=4*(steps+1);
      function row(y,inset,radius,tilt,shade){
        const start=points.length/3;
        for(let i=0;i<4;i++)for(let j=0;j<=steps;j++){
          const angle=(2+i+j/steps)*Math.PI/2,dx=Math.cos(angle),dz=Math.sin(angle);
          const x=(i===0||i===3)?x0+inset+radius:x1-inset-radius;
          const z=i<2?z0+inset+radius:z1-inset-radius;
          points.push(x+radius*dx,y,z+radius*dz);
          normals.push(-dx*Math.cos(tilt),Math.sin(tilt),-dz*Math.cos(tilt));
          const value=shade*(1-.09*Math.abs(dx*dz));
          colors.push(value,value,value);
          if(start){
            const k=i*(steps+1)+j,u=start+k,v=start+(k+1)%stride;
            indices.push(u-stride,u,v-stride,v-stride,u,v);
          }
        }
      }
      // The bowl used to stop 4 mm below the worktop, exposing a strip
      // baked almost black on both long side cuts. Follow the exported
      // 3 mm chamfer with a small rolled return to the underside of the lip.
      row(.89998,-.00295,.003,1.39,1.15);
      row(.89922,-.00074,.00145,.81,1.1);
      row(.8971,.00012,.0006,.18,.98);
      row(.896,.00021,.00065,.11,.9);
      row(.888,.0009,.006,.11,.92);
      row(.862,.00375,.012,.11,.97);
      row(.756,.01545,.015,.11,.79);
      for(let j=0;j<=6;j++){
        const angle=.11+(Math.PI/2-.11)*j/6;
        row(.734-.014*Math.sin(angle),.031-.014*Math.cos(angle),.015,angle,.71+.05*j/6);
      }
      row(.720,.071,.015,Math.PI/2,.965);
      const center=points.length/3;
      points.push((x0+x1)/2,.72,(z0+z1)/2);normals.push(0,1,0);colors.push(1,1,1);
      for(let i=0;i<stride;i++)indices.push(center,center-stride+(i+1)%stride,center-stride+i);
      const geo=new T.BufferGeometry();
      for(const [key,array] of [['position',points],['normal',normals],['color',colors]])
        geo.setAttribute(key,new T.Float32BufferAttribute(array,3));
      geo.setIndex(indices);piece.geometry.dispose();piece.geometry=geo;
      piece.name='Schock · '+name;
      // Brooklyn is a granular composite, Greenwich has a silkier finish.
      // Fade the millimetric aggregate as it falls below one screen pixel.
      const mat=piece.material=new T.MeshStandardMaterial({color:0xd3cabb,vertexColors:true,roughness});
      mat.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
          vec3 mineralPos=lpWorld*820.;
          float aggregateAA=1.-smoothstep(.38,1.55,length(fwidth(mineralPos)));
          vec3 grain=fract(floor(mineralPos)*vec3(.1031,.1030,.0973));
          grain+=dot(grain,grain.yzx+33.33);
          float quartz=(fract((grain.x+grain.y)*grain.z)-.5)*aggregateAA;
          diffuseColor.rgb*=1.+quartz*(roughnessFactor-.29)*.6;
          roughnessFactor+=.072*quartz;
          #include <normal_fragment_maps>`);
      };
      mat.customProgramCacheKey=()=>'schock-composite';
      ctx.lightRuntimeObject(piece);
    }
  }
}

export async function apply(ctx){
  const {THREE,data,group}=ctx;
  const sun=data.sunProtection,inst=data.installations;
  schockSinks(ctx);
  // J03-J04 vanity tops of the aseo (C14, 158 × 40) and the secondary bath (C13, 110 × 45):
  // Laminam «Taj Mahal», DNA finish (chosen 13/11/2026; rooms/slab.mjs), the same as the
  // master bath's J04 (rooms/bano.mjs) and the lavadero. Keep the baked
  // light of the rim, apron and free ends. Probe light inside the new basins.
  const vanities=[[[17.77,.74,-4.78],[18.30,.905,-3.58]],[[15.07,.74,-3.70],[16.75,.905,-3.20]]]
    .flatMap(box=>ctx.splitExported({material:'stone',box}));
  await laminam(ctx,vanities,'aseos','tm1');
  if(vanities.length)openBasins(ctx,vanities[0].material.map);
  // Door reveals over the export's jamb posts, which z-fought with the plaster reveal (a
  // jagged frame): two oak jambs as G02-G03 draw them (no head piece: the leaf reaches the
  // false ceiling), painted at the entrance (`finish`, export_world.py).
  {
    const parts={wood:[],wall:[]},DEPTH=.124,W=.03;
    for(const {name,corners:[a,b],finish='wood'} of data.jambs||[]){
      const dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz),tx=dx/L,tz=dz/L,yaw=Math.atan2(tx,tz),top=a[2];
      const put=(along,w,y0,y1)=>{const g=new THREE.BoxGeometry(DEPTH,y1-y0,w);g.rotateY(yaw);g.translate(a[0]+tx*along,(y0+y1)/2,a[1]+tz*along);parts[finish].push(g);};
      put(W/2-.002,W,0,top);put(L-W/2+.002,W,0,top);
      // Rebate and stop (4/12/2026, «si esta puerta está cerrada no debería pasar luz»): the
      // 72/82 leaves (app.js leaf()) sit 13,5 mm off these jambs, a slot that showed the lit room
      // beyond. Each jamb gets an oak rebate up to 3 mm from the leaf's edge across the leaf's
      // depth, and a 12 mm stop on the side the door does not open to, lapping the leaf by 12 mm.
      const door=data.doors?.find(d=>d.name===name&&d.type==='hinge'&&!d.glass&&d.finish!=='mirror');
      if(!door)continue;
      const along=p=>(p[0]-a[0])*tx+(p[1]-a[1])*tz,e0=Math.min(along(door.a),along(door.b))+.0015,e1=Math.max(along(door.a),along(door.b))-.0015;
      const [ddx,ddz]=[door.b[0]-door.a[0],door.b[1]-door.a[1]],sg=Math.sign(door.delta);
      const stopSide=-Math.sign(ddz*sg*tz-ddx*sg*-tx);   // the leaf swings to (ddz, -ddx)·sg; the depth axis is (tz, -tx)
      const piece=(s0,s1,d0,d1)=>{const g=new THREE.BoxGeometry(d1-d0,top,s1-s0);g.rotateY(yaw);
        const c=(s0+s1)/2,dc=(d0+d1)/2;g.translate(a[0]+tx*c+tz*dc,top/2,a[1]+tz*c-tx*dc);parts[finish].push(g);};
      const face0=W-.002,face1=L-W+.002,LEAF=.024,GAP=.003,LAP=.012,STOP=.012;
      const d0=stopSide>0?LEAF+.0005:-LEAF-.0005-STOP,d1=d0+STOP;
      if(e0-GAP>face0){piece(face0,e0-GAP,-LEAF,LEAF);piece(face0,e0+LAP,d0,d1);}   // the entrance's leaf already reaches its jambs
      if(e1+GAP<face1){piece(e1+GAP,face1,-LEAF,LEAF);piece(e1-LAP,face1,d0,d1);}
    }
    for(const [finish,name] of [['wood','Jambas de roble'],['wall','Jambas pintadas']]){
      if(!parts[finish].length)continue;
      const m=new THREE.Mesh(merge(THREE,parts[finish]),ctx.cloneMaterial(ctx.mats[finish]));m.name=name;group.add(m);ctx.lightRuntimeObject(m);
    }
  }
  const plastic=new THREE.MeshStandardMaterial({color:'#f1efea',roughness:.32});
  const metal=new THREE.MeshStandardMaterial({color:'#e7e3da',roughness:.4,metalness:.3});
  const dark=new THREE.MeshStandardMaterial({color:'#2b2a27',roughness:.6});

  // --- Blinds and curtain (L01) --------------------------------------------------------
  const fabric=new THREE.MeshStandardMaterial({color:'#e9e3d8',roughness:1,side:THREE.DoubleSide});
  fabric.userData.translucency=.25;
  for(const b of sun.blinds){
    // On the window wall, under the bedroom ceiling (2,55), down to the 10 cm upstand.
    ctx.addBlind({name:'Estor · '+b.label,fabric,metal,x0:b.x0,x1:b.x1,z:b.z+.06,top:2.55,bottom:.10,t:1});
  }
  {
    const c=sun.curtain;
    const cloth=new THREE.MeshStandardMaterial({color:'#efece6',roughness:.98,side:THREE.DoubleSide,
      vertexColors:true,transparent:true,opacity:.74,depthWrite:true});
    cloth.userData.translucency=.18;
    const daylight={value:1};
    ctx.onTimeOfDay(night=>{daylight.value=night?0:1;});
    cloth.customProgramCacheKey=()=> 'woven-voile-1';
    cloth.onBeforeCompile=shader=>{
      shader.uniforms.voileDay=daylight;
      shader.vertexShader='varying vec2 voileUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvoileUV=uv;');
      shader.fragmentShader='varying vec2 voileUV;uniform float voileDay;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        // Weighted bottom hem, doubled edge and heading tape. Resolve individual
        // warp and weft threads only when they are wide enough for a screen pixel.
        float bottom=1.-smoothstep(.073,.079,voileUV.y);
        float hem=max(bottom,max(1.-smoothstep(.013,.019,voileUV.x),smoothstep(2.208,2.214,voileUV.y)));
        float stitch=1.-smoothstep(.0008,.0016+fwidth(voileUV.y),abs(voileUV.y-.069));
        vec2 thread=voileUV*vec2(585.,545.);
        vec2 fibres=cos(6.283185*thread)*(1.-smoothstep(vec2(.12),vec2(.65),fwidth(thread)));
        float weave=.052*(fibres.x+fibres.y);
        float facing=abs(dot(normalize(vViewPosition),nonPerturbedNormal));
        float density=.98-.32*facing+.15*hem+.04*stitch+weave;
        diffuseColor.a=clamp(density,.57,.99);
        // Diffuse sky through the fabric. The pier-to-glass transitions are
        // softened by the stand-off from the glazing. Keep the actual sun shadow
        // from the terrace roof and frames for forward scattering.
        float x=lpWorld.x;
        float edge=min(min(abs(x-6.593)-.410,abs(x-8.922)-1.055),abs(x-11.872)-1.022);
        float sky=(1.-smoothstep(-.095,.185,edge))*smoothstep(.05,.4,lpWorld.y)*(1.-smoothstep(1.95,2.32,lpWorld.y));
        float beam=0.;
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          vec4 sc=vDirectionalShadowCoord[0];
          beam=golden*getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,1.,-.00018,1.,sc);
        #endif
        float weaveGain=(1.-.24*hem-.045*stitch+weave)*(.32+.68*facing);
        vec3 lightThrough=vec3(1.,.945,.84)*sky*(.83+golden*1.52)+vec3(3.0,2.21,1.51)*beam;
        vec3 softLight=reflectedLight.indirectDiffuse+reflectedLight.indirectSpecular;
        outgoingLight=softLight*(.86+.14*facing-.06*hem)+diffuseColor.rgb*weaveGain*lightThrough*voileDay*mix(.11,1.,rollerDay(lpWorld))*exp(-.38*hem-.12*(1.-facing));
        #include <opaque_fragment>`);
    };
    // Each stack parks one leaf (the end stacks) or two (the piers): leaves meet midway
    // across each window when drawn.
    const packs=c.packs,leaves=[],mid=(a,b)=>(a+b)/2;
    for(let k=0;k<packs.length;k++){
      const [p0,p1]=packs[k],centre=k===0?p0:k===packs.length-1?p1:mid(p0,p1);
      const half=k===0||k===packs.length-1?p1-p0:(p1-p0)/2;
      if(k>0){const meet=mid(packs[k-1][1],p0);leaves.push({anchor:centre,dir:-1,open:half,closed:centre-meet});}
      if(k<packs.length-1){const meet=mid(p1,packs[k+1][0]);leaves.push({anchor:centre,dir:1,open:half,closed:meet-centre});}
    }
    // F05 leaves a bank on each pier. Gather either side of the
    // faceplates so the keys stay reachable with the sheers open.
    for(const [index,park,width] of [[1,7.37,.26],[2,7.83,.21],[3,10.14,.21],[4,10.80,.21]]){
      const leaf=leaves[index];leaf.park=park;leaf.open=width+leaf.dir*(park-leaf.anchor);
    }
    ctx.addCurtain({name:'Cortina · salón y comedor',material:cloth,z:c.z+.076,y0:.014,y1:2.295,pitch:.175,depth:.042,segments:22,seed:23,t:.55,panels:leaves});
  }
  // --- Sockets, switches, thermostats ------------------------------------------------------
  const plates=[],holes=[],screens=[];
  // A plate of size w x h x d on the wall at `at` (x, z), centre height y.
  const onWall=(list,{at,normal},y,w,h,d)=>{
    const [nx,nz]=normal,g=new THREE.BoxGeometry(w,h,d);
    const yaw=Math.atan2(nx,nz);g.rotateY(yaw);
    g.translate(at[0]+nx*d/2,y,at[1]+nz*d/2);list.push(g);
  };
  addMechanisms(ctx,inst);
  remates(ctx);
  // F06 wall devices: panel, entry phone, buzzer, router, repeater.
  for(const d of inst.devices||[]){
    if(d.name==='videoportero'||d.name==='zumbador')continue;
    const deep={cuadro:.012,router:.035}[d.name]||.015;
    onWall(plates,d,d.y,d.w,d.h,deep);
    const face={at:d.at.map((v,i)=>v+d.normal[i]*deep),normal:d.normal};
    if(d.name==='cuadro')onWall(holes,face,d.y-d.h/2+.03,.05,.004,.0008);           // finger pull
    if(d.name==='router')onWall(screens,face,d.y,d.w-.02,d.h-.02,.0008);
  }
  // F06 screen connections are concealed in the ceiling. F04 extract fans retain their plates.
  const disc=(list,x,y,z,r,t)=>{const g=new THREE.CylinderGeometry(r,r,t,32);g.translate(x,y-t/2,z);list.push(g);};
  for(const [x,z,h] of inst.fans||[]){disc(plates,x,h,z,.085,.012);disc(holes,x,h-.012,z,.055,.001);}
  // F04: the kitchen's extract grille in the riser of the island coffer, and the
  // carbon-filter outlet in the island plinth.
  if(inst.riserFan){const f=inst.riserFan;onWall(plates,f,f.y,.16,.16,.008);
    for(let i=0;i<5;i++)onWall(holes,{at:f.at.map((v,k)=>v+f.normal[k]*.008),normal:f.normal},f.y-.05+i*.025,.12,.007,.0008);}
  if(inst.plinthOutlet){const [x,z]=inst.plinthOutlet,o={at:[x,z+.003],normal:[0,1]};
    for(let i=0;i<4;i++)onWall(holes,o,.025+i*.02,.21,.009,.002);}
  const add=(list,mat,name)=>{if(!list.length)return;const m=new THREE.Mesh(merge(THREE,list),mat);m.name=name;group.add(m);ctx.lightRuntimeObject(m);};
  add(plates,plastic,'Mecanismos placas');add(holes,dark,'Mecanismos tomas');add(screens,dark,'Router pantalla');

  // --- Terrace at night ------------------------------------------------------------------
  // Additive pools: a warm wash up and down the wall round each wall light, and a pool
  // on the floor under each soffit point. Off by day.
  {
    const pool=radial(THREE),warm=new THREE.Color(1,.78,.56);
    const mat=k=>new THREE.MeshBasicMaterial({map:pool,color:warm.clone().multiplyScalar(k),transparent:true,depthWrite:false,
      blending:THREE.AdditiveBlending,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
    const night=new THREE.Group();night.name='Terraza luz nocturna';
    for(const s of data.terraceLights.sconces){
      const [nx,nz]=s.normal,q=new THREE.Mesh(new THREE.PlaneGeometry(1.5,2.4),mat(1.6));
      q.rotation.y=Math.atan2(nx,nz);q.position.set(s.at[0]+nx*.004,s.y+.08,s.at[1]+nz*.004);night.add(q);
      const f=new THREE.Mesh(new THREE.PlaneGeometry(2.2,2.2),mat(.6));f.rotation.x=-Math.PI/2;
      f.position.set(s.at[0]+nx*.6,-.006,s.at[1]+nz*.6);night.add(f);
    }
    for(const [x,z] of data.terraceLights.points){
      const f=new THREE.Mesh(new THREE.PlaneGeometry(2.6,2.6),mat(.9));f.rotation.x=-Math.PI/2;f.position.set(x,-.006,z);night.add(f);
    }
    const n=data.terraceLights.sconces.length*2;
    night.userData.setPower=(spots,wall)=>{
      night.children.forEach((pool,i)=>{
        pool.material.opacity=i<n?wall:spots;
        pool.visible=pool.material.opacity>0;
      });
    };
    group.add(night);
    ctx.onTimeOfDay(n=>{night.visible=n;});
  }
  console.info(`[rooms/instalaciones] ${sun.blinds.length} blinds, curtain, ${sun.shutters.length} shutters, ${inst.sockets.length} sockets, ${inst.switches.length} switch banks, ${inst.grilles.length} grilles`);
}

function box(THREE,w,h,d,x,y,z){const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);return g;}

// Concatenates indexed geometries (position, normal, uv).
function merge(THREE,list){
  const out={position:[],normal:[],uv:[]},idx=[];let base=0;
  for(const g of list){
    for(const n of Object.keys(out))out[n].push(...g.getAttribute(n).array);
    for(const i of g.index.array)idx.push(i+base);
    base+=g.getAttribute('position').count;
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(out.position,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(out.normal,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(out.uv,2));
  geo.setIndex(idx);geo.computeBoundingSphere();return geo;
}

// Soft radial falloff (1 at the centre, 0 at the rim) for the light pools.
function radial(THREE){
  const N=128,c=document.createElement('canvas');c.width=c.height=N;const g=c.getContext('2d',{willReadFrequently:true});
  const gr=g.createRadialGradient(N/2,N/2,0,N/2,N/2,N/2);
  for(const [t,a] of [[0,1],[.25,.62],[.5,.28],[.75,.08],[1,0]])gr.addColorStop(t,`rgba(255,255,255,${a})`);
  g.fillStyle=gr;g.fillRect(0,0,N,N);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
