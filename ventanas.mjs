// E01–03 and L01: the opening casements, roller shutters and ventilation.
// World metres; progress is 0 closed, 1 open, matching the doors and blinds.
import {aMetros} from './motor/datos.mjs?v=297a1df945';
import {footprint,overlaps} from './physics.mjs?v=c8307dd0a4';
import {perfilarVentana,vanosVentana} from './herrajes.mjs?v=57b6f7181d';
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';
import {celosiasTerraza} from './celosias.mjs?v=675b08e880';

const smooth=t=>t*t*(3-2*t);
const label=f=>f.nombre.replace('Principal','principal').replace('Estudio','estudio')
  .replace('Juegos','juegos').replace('Dormitorio secundario','infantil');
const clamp=t=>Math.min(1,Math.max(0,t));

// Replace only the five stationary panes in house.bin. Preserve the bathroom
// screen, balcony glass, light-map coordinates and every other shared vertex.
function removePanes(staticMeshes,boxes){
  for(const mesh of staticMeshes){
    const ex=mesh.userData.exported;
    if(ex?.material!=='glass'||ex.region!=='shared'||ex.layer!=='shared')continue;
    const g=mesh.geometry,p=g.attributes.position,index=g.index?.array,keep=[];
    const total=index?.length??p.count;
    for(let i=0;i<total;i+=3){
      const ids=[i,i+1,i+2].map(j=>index?index[j]:j);
      if(!boxes.some(b=>ids.every(j=>p.getX(j)>b.x0&&p.getX(j)<b.x1&&
        p.getY(j)>b.lo&&p.getY(j)<b.hi&&Math.abs(p.getZ(j)-b.z+.04)<.014)))keep.push(...ids);
    }
    if(keep.length!==total)g.setIndex(keep);
  }
}

// A rigid slat travels down the guide; only the one inside the cassette
// is partially exposed. The rolled-up slats do not protrude through the roof.
function shutter(T,s,name,material){
  const w=s.x1-s.x0,H=s.head-s.sill,x=(s.x0+s.x1)/2,z=s.z-.03;
  const group=new T.Group();group.position.set(x,s.sill,z);
  const piece=(a,h,d,u,v,k,tone=1)=>{
    const g=new T.BoxGeometry(a,h,d).translate(u,v,k);
    g.setAttribute('color',new T.BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(tone),3));
    return g;
  };
  const tracks=[];
  for(const sign of [-1,1]){
    const u=sign*(w/2-.012);
    tracks.push(piece(.014,H,.041,u+sign*.005,H/2,0),piece(.012,H,.021,u-sign*.006,H/2,0,.18));
    for(const k of [-.016,.016])tracks.push(piece(.012,H,.009,u-sign*.006,H/2,k,.9));
  }
  tracks.push(piece(w-.048,.035,.038,0,H-.0175,0,.77));
  group.add(new T.Mesh(mergeGeometries(tracks),material));
  const tread=.043,limit=Math.ceil(H/tread),width=w-.036;
  // The rolled bead catches a narrow highlight, with a dark return where
  // adjacent slats engage. End caps are concealed by the vertical guides.
  const rows=[
    [0,.0036,.72],[.0016,.005,.93],[.007,.0056,1],[.028,.0058,1],
    [.036,.005,.98],[.039,.0038,.86],[.040,.003,.6],[.043,.003,.48]
  ];
  const xyz=[],rgb=[],idx=[];
  for(const side of [-1,1]){
    for(const [j,[height,depth,tone]] of rows.entries()){
      const a=xyz.length/3;
      for(const sign of [-1,1]){
        xyz.push(sign*width/2,height,side*depth);rgb.push(tone,tone,tone);
      }
      if(j)side>0?idx.push(a-2,a-1,a,a,a-1,a+1):idx.push(a-2,a,a-1,a,a+1,a-1);
    }
  }
  const face=new T.BufferGeometry();
  face.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  face.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  face.setIndex(idx);face.computeVertexNormals();
  // Close the two returns with flat normals. No extra draw per slat.
  const caps=[0,rows.length-1].map(j=>{
    const [y,d]=rows[j],g=new T.PlaneGeometry(width,2*d).rotateX(j?-Math.PI/2:Math.PI/2).translate(0,y,0);
    g.deleteAttribute('uv');
    g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(12).fill(.45),3));
    return g;
  });
  const profile=mergeGeometries([face,...caps]);
  const slats=new T.InstancedMesh(profile,material,limit);
  slats.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const rail=new T.Mesh(mergeGeometries([
    piece(width,.042,.016,0,.026,0),piece(width-.002,.005,.009,0,.0025,0,.12),
    piece(width,.004,.018,0,.046,0,.8)]),material);
  group.add(slats,rail);
  const matrix=new T.Matrix4();
  const state={name,tipo:'persiana',t:1,goal:1,glass:true,height:H,a:[s.x0,z],b:[s.x1,z],x,z,group,
    set(t){
      this.t=t;
      const bottom=smooth(t)*(H-.061),exposed=H-bottom-.048;
      rail.position.y=bottom;
      slats.count=Math.ceil(exposed/tread);
      for(let i=0;i<slats.count;i++){
        const scale=Math.min(1,(exposed-i*tread)/tread);
        slats.setMatrixAt(i,matrix.makeScale(1,scale,1).setPosition(0,bottom+.048+i*tread,0));
      }
      slats.instanceMatrix.needsUpdate=true;slats.computeBoundingSphere();
      this.poly=s.sill<.5&&bottom+s.sill<2.04?footprint(this.a,this.b,.05):null;
    }};
  state.set(1);
  return state;
}

function casement(T,mats,f,{left,right,hand,z:plane,bottom:y,top}){
  const x=hand===1?left:right,z=plane+.003;
  const width=right-left,height=top-y;
  const group=new T.Group();group.position.set(x,y,z);
  const handle=perfilarVentana(T,group,width,height,hand);
  // Two sheets capture the environment only on their outside surfaces.
  // Single-sided glass avoids multiplying the Fresnel reflection four times.
  const glass=mats.glass.clone();
  glass.onBeforeCompile=mats.glass.onBeforeCompile;
  glass.customProgramCacheKey=mats.glass.customProgramCacheKey.bind(mats.glass);
  glass.defines={...glass.defines,SHEET:''};
  const sheets=[1,-1].map(side=>new T.PlaneGeometry(width-.088,height-.088)
    .rotateY(side===1?0:Math.PI).translate(hand*width/2,height/2,-.029+side*.012));
  const pane=new T.Mesh(mergeGeometries(sheets),glass);
  pane.name='Doble acristalamiento';group.add(pane);
  const angle=t=>smooth(clamp((t-.18)/.82))*1.36;
  const state={name:label(f),tipo:'ventana',group,height,glass:true,a:[x,z],b:[x+hand*width,z],t:0,goal:0,
    bounds(t){
      const a=angle(t);
      return footprint([x+hand*.025*Math.sin(a),z-.025*Math.cos(a)],
        [x+hand*(width*Math.cos(a)+.025*Math.sin(a)),z+width*Math.sin(a)-.025*Math.cos(a)],.055);
    },
    set(t){
      this.t=t;
      handle.rotation.z=-hand*Math.PI/2*smooth(clamp(t/.18));
      group.rotation.y=-hand*angle(t);
      this.poly=this.bounds(t);
    }};
  state.set(0);return state;
}

// A distant, filtered traffic bed and a soft electric motor. Reuse the
// viewer's gesture-unlocked context. No network, samples or autoplay.
function soundscape(ctx){
  const master=ctx.createGain(),low=ctx.createBiquadFilter(),noise=ctx.createBufferSource();
  const buffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate*5),ctx.sampleRate);
  const samples=buffer.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
  noise.buffer=buffer;noise.loop=true;low.type='lowpass';low.Q.value=.37;
  master.gain.value=0;noise.connect(low).connect(master).connect(ctx.destination);noise.start();
  const motor=ctx.createOscillator(),gain=ctx.createGain();
  motor.type='triangle';motor.frequency.value=95;gain.gain.value=0;
  motor.connect(gain).connect(ctx.destination);motor.start();
  return {ctx,level(air,drive){
    const t=ctx.currentTime;
    low.frequency.setTargetAtTime(175+air*1000,t,.3);
    master.gain.setTargetAtTime(.003+.033*air,t,.27);
    gain.gain.setTargetAtTime(.009*drive,t,.09);
  },stop(){
    const t=ctx.currentTime;
    for(const output of [master,gain]){
      output.gain.cancelScheduledValues(t);output.gain.setTargetAtTime(0,t,.012);
    }
    noise.stop(t+.08);motor.stop(t+.08);
    noise.onended=()=>master.disconnect();motor.onended=()=>gain.disconnect();
  }};
}

export function crearVentanas(T,{scene,data,casa,staticMeshes,mats,lightRuntimeObject,curtains,doors,notice=()=>{}}){
  const hojas=[],persianas=[],boxes=[],screens=[],actions=new Set();
  const fabric=curtains.find(c=>c.breeze),blinds=curtains.filter(c=>c.name.startsWith('Estor'));
  const shutters=new T.MeshStandardMaterial({name:'Aluminio marfil',color:'#ded6c5',vertexColors:true,metalness:.26,roughness:.48});
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  function add(state){
    state.group.name=state.name;
    state.group.traverse(o=>{if(o.isMesh){o.userData.door=state;staticMeshes.push(o);}});
    actions.add(state);scene.add(state.group);lightRuntimeObject(state.group);
  }
  // An invisible strip at the top of each reveal remains selectable even
  // with the shutter parked high in its box and both sliding doors open.
  const hitMaterial=new T.MeshBasicMaterial({visible:false,side:T.DoubleSide});
  const celosias=celosiasTerraza(T,{scene,data,lightRuntimeObject,hitMaterial});
  for(const panel of celosias){
    add(panel);
    // The fixed top guide stays within reach when a panel is behind a pillar.
    const [x,z]=panel.a,end=panel.b[0];
    const guide=new T.Mesh(new T.PlaneGeometry(end-x,.12),hitMaterial);
    guide.position.set((x+end)/2,2.41,z);
    guide.userData.celosia=panel;
    guide.updateMatrixWorld();staticMeshes.push(guide);
  }
  for(const s of data.sunProtection.shutters){
    const mid=(s.x0+s.x1)/2;
    const f=casa.huecos.find(q=>mid>aMetros(q.a)[0]&&mid<aMetros(q.b)[0]);
    if(!f)continue;
    const x0=aMetros(f.a)[0],x1=aMetros(f.b)[0],z=aMetros([0,f.interior])[1];
    const roller=shutter(T,s,'Persiana · '+label(f).replace(/^(Ventana|Balconera) /,''),shutters);
    add(roller);persianas.push(roller);
    const terrace=f.tipo==='balconera';
    const target=new T.Mesh(new T.PlaneGeometry(x1-x0-(terrace?.2:.35),terrace?.56:.41),hitMaterial);
    target.position.set((x0+x1)/2,s.head-(terrace?.39:.26),z+.025);
    target.userData.roller=roller;target.name='Control · '+roller.name;staticMeshes.push(target);
    target.updateMatrixWorld();
    if(terrace){
      const door=doors.find(d=>d.frame&&mid>d.frame.a[0]&&mid<d.frame.b[0]);
      if(door)screens.push({door,roller});
      continue;
    }
    const opening={x0,x1,z,lo:f.antepecho,hi:f.dintel};
    boxes.push(opening);
    for(const span of vanosVentana(f)){
      const leaf=casement(T,mats,f,span);
      const blindIndex=data.sunProtection.blinds.findIndex(a=>mid>=a.x0&&mid<=a.x1);
      leaf.blind=blinds[blindIndex];leaf.roller=roller;
      if(f.montantes.length)leaf.name+=span.hand<0?' · derecha':' · izquierda';
      add(leaf);hojas.push(leaf);
    }
  }
  removePanes(staticMeshes,boxes);
  function at(hit){
    const u=hit?.object.userData;
    if(u?.celosia)return u.celosia;
    if(u?.roller)return u.roller;
    return actions.has(u?.door)?u.door:null;
  }
  // The animation parameter is eased. Expose actual travel of the bar
  // (or the drawn width) in the controls, and invert it for partial stops.
  const shades=new Set([...curtains,...persianas,...celosias]);
  function opening(target){
    if(shades.has(target))return Math.round(100*smooth(target.goal));
  }
  function positionShade(target,goal){
    if(blinds.includes(target)&&goal<1&&hojas.some(h=>h.blind===target&&(h.t||h.goal))){
      notice('Cierra la ventana antes de bajar el estor.');return false;
    }
    target.goal=goal;target.blocked=false;return true;
  }
  function adjust(target,delta){
    if(!shades.has(target))return false;
    const value=clamp((opening(target)+Math.round(delta*100))/100);
    const t=value===0||value===1?value:.5-Math.sin(Math.asin(1-2*value)/3);
    positionShade(target,t);return true;
  }
  function toggle(target){
    if(!actions.has(target)&&!shades.has(target))return false;
    const next=target.goal>.5?0:1;
    if(shades.has(target)){
      if(!positionShade(target,next))return true;
    }else{
      target.goal=next;target.blocked=false;
      if(target.blind&&target.goal)target.blind.goal=1;
    }
    if(celosias.includes(target)){
      notice(target.name+(next?' hacia la derecha':' hacia la izquierda'));
      return true;
    }
    const vertical=persianas.includes(target)||blinds.includes(target);
    const verb=vertical?(target.goal?'Subiendo':'Bajando'):(target.goal?'Abriendo':'Cerrando');
    notice(verb+' · '+target.name);return true;
  }
  const polys=()=>[...actions].flatMap(o=>o.poly?[o.poly]:[]);
  let clock=0,lastAir=-1,lastSound=-1,audio=null,breezy=false;
  function mute(){audio?.stop();audio=null;lastSound=-1;}
  globalThis.document?.addEventListener('visibilitychange',()=>{if(document.hidden)mute();});
  function tick({dt,playing,player,radius=.22,audioCtx,sound}){
    if(!playing){if(audio)mute();return false;}
    clock+=dt;
    let changed=false,air=0,drive=0;
    const near=(x,z)=>1/(1+.24*((player[0]-x)**2+(player[1]-z)**2));
    for(const o of actions){
      if(o.goal===o.t)continue;
      if(o.blind&&o.goal&&o.blind.t<.999)continue;
      const motor=o.tipo==='persiana',panel=o.tipo==='celosia';
      const rate=panel ? .32 : motor ? .38 : .93;
      const next=o.t+Math.sign(o.goal-o.t)*Math.min(dt*rate,Math.abs(o.goal-o.t));
      const proposal=motor?(o.height>2&&next<o.t?footprint(o.a,o.b,.05):null):o.bounds(next);
      if(proposal&&overlaps(player,radius+.005,proposal)){
        if(!o.blocked)notice(panel?'Sepárate de la guía de la celosía.':motor?'Deja libre el paso de la persiana.':'Deja espacio para que gire la ventana.');
        o.blocked=true;continue;
      }
      o.blocked=false;o.set(next);changed=true;
      if(motor)drive=Math.max(drive,near(o.x,o.z));
    }
    for(const h of hojas)air=Math.max(air,h.t*h.roller.t*near((h.a[0]+h.b[0])/2,h.a[1]));
    for(const {door,roller} of screens)air=Math.max(air,door.t*roller.t*near(roller.x,roller.z));
    if(player[1]<-8.8&&player[0]>4.4&&player[0]<14.33)air=1;
    if(fabric&&(clock-lastAir>=1/24||!lastAir)){
      const open=!reduced?.matches&&screens.some(({door,roller})=>door.t*roller.t>0);
      if(open||breezy)fabric.breeze(clock,x=>{
        let gust=0;
        if(open)for(const {door,roller} of screens){
          const dx=Math.max(0,Math.abs(x-roller.x)-(roller.b[0]-roller.a[0])*.5);
          gust=Math.max(gust,door.t*roller.t/(1+dx*dx*6));
        }
        return gust;
      });
      breezy=open;lastAir=clock;
    }
    if(!sound||audioCtx?.state!=='running'||globalThis.document?.hidden){if(audio)mute();}
    else if(clock-lastSound>.08){
      if(audio&&audio.ctx!==audioCtx)mute();
      audio??=soundscape(audioCtx);
      audio.level(air,drive);lastSound=clock;
    }
    return changed;
  }
  return {hojas,persianas,celosias,at,toggle,adjust,opening,polys,tick,mute,get breezy(){return breezy;}};
}
