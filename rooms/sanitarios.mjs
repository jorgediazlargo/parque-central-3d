// Plan B01, finishes I02. Coordinates are in metres, Y up. Each fixture has
// its own frame: local +Z comes out of the wall, X runs along it.
import {mergeGeometries} from '../assets/jsm/utils/BufferGeometryUtils.js';

const PI=Math.PI,TAU=2*PI;
const pow=(v,e)=>Math.sign(v)*Math.abs(v)**e;

// Continue the fictional Azahar range on the suite vanity. The seam
// of the cylindrical unwrap is hidden at the back of each bottle.
function showerLabels(T){
  if(typeof document==='undefined')return new T.Texture();
  const c=document.createElement('canvas');
  c.width=768;c.height=768;
  const g=c.getContext('2d',{willReadFrequently:true});
  g.fillStyle='#fffcf3';g.fillRect(0,0,768,768);
  g.textAlign='center';
  for(const [i,[name,scent,ink]] of [
    ['Gel de ducha','Naranjo','#784426'],['Champú','Romero','#475841'],['Bálsamo','Almendra','#755f47']
  ].entries()){
    g.save();g.translate(384,256*i);
    g.fillStyle=g.strokeStyle=ink;
    g.font='20px Georgia, serif';g.fillText('A Z A H A R',0,54);
    g.fillRect(-39,70,78,2);
    g.font='30px Georgia, serif';g.fillText(name,0,118);
    g.font='italic 20px Georgia, serif';g.fillText(scent,0,151);
    // Botanical mark.
    g.lineWidth=2;g.beginPath();g.moveTo(-14,218);g.quadraticCurveTo(-3,195,14,188);g.stroke();
    for(const [x,y,a] of [[-9,197,-.18],[4,206,1.08],[14,188,.95]]){
      g.beginPath();g.ellipse(x,y,4.7,12,a,0,TAU);g.fill();
    }
    g.restore();
  }
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

// Rear centre, yaw in degrees, depth and width. Keep the existing colliders.
const toilets=[
  {name:'suite',at:[3.03033,-1.33006],yaw:90,length:.560,width:.360,roll:[3.48,-.750,180]},
  {name:'aseo',at:[16.20326,-2.068],yaw:180,length:.496,width:.370,roll:[15.711,-2.43,90]},
  {name:'secundario',at:[18.264,-3.21455],yaw:-90,length:.495,width:.371,roll:[18.05,-3.63,0]}
];
// Wall mounting point, projection of rain head, mixer centre and niche depth.
const showers=[
  {at:[.2815,-1.2800],yaw:90,arm:.2886,mixer:[1.6589,-.6983],depth:.12,finish:'cobre'},
  {at:[18.2637,-2.5297],yaw:-90,arm:.2884,mixer:[17.4528,-2.138],depth:.10,finish:'niquel'}
];

// A short, broad reflection from the ceiling supplements the low-resolution
// room probes. Its brightness follows the irradiance in each lighting mode.
function highlights(m){
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>',`
      {
        vec3 nW=inverseTransformDirection(normal,viewMatrix);
        vec3 vW=inverseTransformDirection(geometryViewDir,viewMatrix);
        vec3 rW=reflect(-vW,nW);
        float top=pow(max(0.,dot(rW,normalize(vec3(.25,1.,.15)+.75*vW))),36.);
        float strip=pow(max(0.,dot(rW,normalize(vec3(-.72,.35,.3)+vW))),22.);
        float illumination=dot(iblIrradiance,vec3(.2126,.7152,.0722))*RECIPROCAL_PI;
        reflectedLight.indirectSpecular+=material.specularColor*illumination*(top*4.6+strip*1.75);
      }
      #include <aomap_fragment>`);
  };
  m.customProgramCacheKey=()=>'sanitarios-satin';
  return m;
}

export function addSanitarios(ctx,contact){
  const {THREE:T,group}=ctx;
  const V=(...a)=>new T.Vector3(...a),Y=V(0,1,0);
  const surface=(color,roughness,metalness=0)=>new T.MeshStandardMaterial({
    color,roughness,metalness,vertexColors:true,side:T.DoubleSide});
  const ceramic=highlights(surface('#fffefa',.17)),seat=highlights(surface('#f9f8f4',.24));
  const metals={cobre:highlights(surface('#c89374',.3,.77)),niquel:highlights(surface('#d8d6cf',.29,.72))};
  const steel=metals.niquel,dark=surface('#352f2b',.42,.25),paper=surface('#faf7ed',.91);
  const amber=highlights(surface('#7e4324',.23)),clay=surface('#b3a188',.56),sage=surface('#65705e',.44);
  const sleeve=surface('#fffef6',.81);sleeve.map=showerLabels(T);
  const water=highlights(surface('#a6bfbb',.07));
  const batches=new Map();
  let world=new T.Matrix4();
  function frame([x,z],yaw){
    world=new T.Matrix4().makeRotationY(yaw*PI/180).setPosition(x,0,z);
  }
  function put(g,m,shade=1){
    const p=g.attributes.position;
    if(!g.attributes.color)g.setAttribute('color',new T.BufferAttribute(new Float32Array(p.count*3).fill(shade),3));
    if(!g.index)g.setIndex(Array.from({length:p.count},(_,i)=>i));
    if(!m.map)g.deleteAttribute('uv');
    g.applyMatrix4(world);
    if(!batches.has(m))batches.set(m,[]);
    batches.get(m).push(g);
  }
  function flush(name){
    for(const [m,parts] of batches){
      const o=new T.Mesh(mergeGeometries(parts),m);
      o.name=name;o.receiveShadow=true;group.add(o);
      ctx.lightRuntimeObject(o,{strength:m===ceramic||m===seat?1.13:1});
      for(const g of parts)g.dispose();
    }
    batches.clear();
  }
  function rod(m,a,b,r,r2=r,n=24,shade=1){
    const start=V(...a),end=V(...b),dir=end.clone().sub(start);
    const g=new T.CylinderGeometry(r2,r,dir.length(),n);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(Y,dir.normalize()));
    put(g.translate(...start.lerp(end,.5).toArray()),m,shade);
  }
  const disc=(m,x,y,z,r,h,shade=1)=>rod(m,[x,y,z],[x,y,z+h],r,r,40,shade);
  function plate(m,x,y,z,w,h,d,r,shade=1){
    const a=w/2-r,b=h/2-r,s=new T.Shape();
    s.moveTo(-a,-b-r);s.lineTo(a,-b-r);
    s.absarc(a,-b,r,-PI/2,0);s.absarc(a,b,r,0,PI/2);
    s.absarc(-a,b,r,PI/2,PI);s.absarc(-a,-b,r,PI,1.5*PI);
    const e=Math.min(.0015,d*.25);
    const g=new T.ExtrudeGeometry(s,{depth:d-2*e,bevelThickness:e,bevelSize:e,bevelSegments:3,curveSegments:5});
    put(g.translate(x,y,z+e),m,shade);
  }
  function tube(m,points,r,n=28){
    const path=new T.CatmullRomCurve3(points.map(p=>V(...p)));
    put(new T.TubeGeometry(path,n,r,12,false),m);
  }
  // Loft continuous D-shaped cross sections. Each row gives the extent at
  // the back and front, half-width, height, roundness of the back and AO.
  function loft(rows,wallMount=false){
    const pos=[],col=[],idx=[],N=80;
    rows.forEach(([rear,tip,w,y,round,ao],j)=>{
      const centre=tip-Math.min(w,(tip-rear)*.49);
      for(let i=0;i<N;i++){
        const a=i*TAU/N,c=Math.cos(a),s=Math.sin(a);
        const x=w*pow(s,c>=0?.94:round);
        const z=centre+(c>=0?(tip-centre)*pow(c,.94):(centre-rear)*pow(c,round));
        const l=ao*(.82+.18*Math.min(1,Math.max(0,z)/.085));
        // The back of the porcelain follows the mounting wall. Raise the
        // rear ledge to the top of the original 435 mm sanitary fitting.
        const back=wallMount&&z<.115;
        const t=back?Math.max(0,Math.min(1,(.069-z)/.044)):0;
        const rise=.044*t*t*(3-2*t)*Math.max(0,Math.min(1,(y-.29)/.10));
        pos.push(x,y+rise,back?Math.max(-.002,z-.016*(1-z/.115)):z);
        col.push(l,l,l);
        const k=j*N+i,b=j*N+(i+1)%N;
        if(j)idx.push(k-N,b-N,k,b-N,b,k);
      }
    });
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();
    return g;
  }

  function wc({name,at,yaw,length:L,width,roll}){
    frame(at,yaw);
    const w=width/2;
    const removal=new T.Box3(V(-w-.01,.14,-.014),V(w+.01,1.115,L+.014)).applyMatrix4(world);
    ctx.removeExported({region:'shared',material:'glossWhite',box:removal});
    // A continuous vitreous china shell, undercut underneath, turning inwards
    // over the rim into the bowl. At the rear it sits tight against the wall.
    put(loft([
      [.115,.116,.001,.169,1,.37],[0,L-.22,w*.54,.17,.48,.42],
      [0,L-.17,w*.70,.177,.48,.56],[0,L-.114,w*.82,.197,.49,.73],
      [0,L-.066,w*.91,.224,.49,.87],[0,L-.032,w*.955,.258,.45,.96],
      [0,L-.012,w*.98,.297,.42,1],[0,L-.002,w*.997,.343,.4,1],
      [0,L,w,.377,.25,1],[0,L-.001,w-.001,.386,.25,1.06],
      [0,L-.005,w-.005,.391,.25,1.04],[0,L-.012,w-.012,.393,.25,.96],
      [.105,L-.033,w-.034,.393,.8,.82],[.116,L-.041,w-.041,.39,.85,.85],
      [.119,L-.044,w-.044,.384,.87,.82],[.118,L-.043,w-.043,.368,.9,.65],
      [.118,L-.041,w-.041,.354,.92,.72],[.123,L-.049,w-.045,.33,.94,.88],
      [.133,L-.075,w-.058,.296,.98,.89],[.145,L-.118,w-.078,.27,1,.76],
      [.149,.304,.075,.248,1,.63],[.15,.282,.064,.224,1,.48],
      [.158,.271,.055,.207,1,.33],[.211,.212,.001,.204,1,.25]
    ],true),ceramic);
    rod(water,[0,.235,.22],[0,.237,.22],.074,.074,48);
    // Separate soft-close seat with a rolled inside edge.
    put(loft([
      [.112,L-.048,w-.054,.401,.85,.48],[.08,L-.014,w-.016,.4,.55,.57],
      [.077,L-.01,w-.01,.403,.52,.78],[.076,L-.009,w-.009,.41,.52,1],
      [.077,L-.011,w-.011,.415,.52,1],[.081,L-.018,w-.016,.418,.54,1],
      [.119,L-.054,w-.056,.418,.86,1],[.127,L-.063,w-.065,.414,.95,.93],
      [.129,L-.064,w-.066,.407,.96,.78],[.125,L-.062,w-.064,.402,.95,.59],
      [.112,L-.048,w-.054,.401,.85,.48]
    ]),seat);
    for(const side of [-1,1]){
      const x=side*.081;
      rod(steel,[x,.393,.058],[x,.398,.058],.019);
      rod(steel,[x,.397,.058],[x,.425,.075],.008);
      rod(steel,[x-.021,.424,.075],[x+.021,.424,.075],.010);
      for(const z of [.145,L-.167])rod(paper,[side*(w-.036),.393,z],[side*(w-.036),.401,z],.011,.011,14,.62);
    }
    const lid=new T.Mesh(loft([
      [.17,.171,.001,.422,1,.64],[.08,L-.017,w-.02,.422,.5,.75],
      [.076,L-.009,w-.012,.423,.49,.9],[.075,L-.007,w-.01,.426,.48,1],
      [.075,L-.007,w-.01,.431,.48,1],[.077,L-.01,w-.013,.435,.5,1.06],
      [.086,L-.018,w-.021,.437,.5,1],[.13,L-.087,w-.082,.44,.68,1],
      [.265,.266,.001,.441,1,1]
    ]).translate(0,-.424,-.075),seat);
    lid.name='Tapa WC '+name;lid.position.set(0,.424,.075).applyMatrix4(world);
    lid.rotation.order='YXZ';lid.rotation.y=yaw*PI/180;
    lid.userData.lid={name:'Tapa del inodoro',goal:0,t:0};
    group.add(lid);ctx.lightRuntimeObject(lid,{strength:1.13});
    // Tecebase 220 × 150 mm, two independent key faces and fine reveals.
    plate(dark,0,1.025,0,.217,.147,.004,.006);
    plate(seat,0,1.025,.003,.218,.148,.009,.006);
    for(const [x,a] of [[-.028,.098],[.05,.051]]){
      plate(dark,x,1.025,.012,a+.002,.068,.002,.005);
      plate(ceramic,x,1.025,.013,a-.003,.063,.005,.004);
    }
    const c=V(0,.013,.235).applyMatrix4(world);
    contact(c.x,c.y,c.z,yaw===180?.27:.32,yaw===180?.32:.27,.33);
    // Bent spindle and a short loose sheet over the front of the roll.
    frame(roll.slice(0,2),roll[2]);
    const metal=name==='suite'?metals.cobre:steel;
    disc(metal,-.071,.68,-.002,.024,.014);
    tube(metal,[[-.071,.68,.007],[-.071,.68,.067],[-.068,.68,.077],[-.059,.68,.081],[.056,.68,.081],[.068,.68,.081],[.071,.69,.081]],.006);
    rod(paper,[-.052,.68,.081],[.052,.68,.081],.055,.055,48);
    for(const side of [-1,1]){
      rod(clay,[side*.052,.68,.081],[side*.053,.68,.081],.02,.02,32);
      rod(dark,[side*.053,.68,.081],[side*.0535,.68,.081],.016,.016,32);
    }
    const sheet=new T.PlaneGeometry(.102,.115,8,12),p=sheet.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),t=.5-p.getY(i)/.115,a=Math.max(0,.8-t*2);
      p.setXYZ(i,x,.68+.056*Math.sin(a)-.115*Math.max(0,t-.4)+.003*t*x/.05,
        .081+.056*Math.cos(a)+.008*t*t+.002*t*Math.sin(50*x));
    }
    sheet.computeVertexNormals();put(sheet,paper);
    flush('WC '+name);
  }

  // Turned bottles, paper bands, pump heads and a low stoneware soap dish.
  function niche(depth,side){
    // Centre the feet on the tile, including the narrower secondary sill.
    const base=1.212,z=-depth/2;
    const turn=rows=>new T.LatheGeometry(rows.map(p=>new T.Vector2(...p)),48);
    function bottle(x,m,h,r,i){
      const shape=[[0,.002],[r-.009,.002],[r-.007,0],[r-.004,0],[r-.001,.002],
        [r,.006],[r,h-.023],[r-.0007,h-.018],[r-.003,h-.013],
        [r-.008,h-.009],[.015,h-.005],[.012,h-.002],[.012,h+.002]];
      put(turn(shape).translate(x,base,z),m);
      const y=base+h;
      const wrap=new T.CylinderGeometry(r+.00038,r+.00038,.064,48,1,true,-PI);
      const uv=wrap.attributes.uv;
      for(let k=0;k<uv.count;k++)uv.setY(k,(2-i+uv.getY(k))/3);
      put(wrap.rotateY(side*[.1,-.12,.06][i]).translate(x,y-.073,z),sleeve);
      put(turn([[0,0],[.014,0],[.0145,.001],[.0145,.003],[.014,.0035],[.0145,.004],
        [.0145,.016],[.014,.0175],[.013,.018],[0,.018]]).translate(x,y,z),dark);
      if(i<2){
        rod(dark,[x,y+.018,z],[x,y+.035,z],.005);
        put(turn([[0,.032],[.009,.032],[.011,.0335],[.011,.038],[.009,.04],[0,.04]]).translate(x,y,z),dark);
        const dz=i?.014:.008;
        tube(dark,[[x,y+.036,z],[x+.013,y+.036,z+dz*.4],[x+.032,y+.035,z+dz],[x+.04,y+.032,z+dz]],.0036,12);
      }
      const c=V(x,base+.0006,z).applyMatrix4(world);
      contact(c.x,c.y,c.z,Math.min(r*1.5,depth/2-.009),r*1.5,.7);
    }
    bottle(-side*.256,amber,.181,.036,0);
    bottle(-side*.167,sage,.155,.032,1);
    bottle(-side*.088,clay,.124,.03,2);
    const x=side*.216;
    // The former overlapping ellipsoids sank 3 mm into the tile. The
    // stoneware now has a flat well, a rolled edge and a raised foot.
    const dish=turn([[0,.0015],[.041,.0015],[.043,0],[.05,0],[.052,.002],
      [.052,.004],[.072,.009],[.081,.015],[.083,.019],[.082,.021],
      [.079,.021],[.075,.018],[.069,.015],[.06,.013],[0,.013]]);
    const p=dish.attributes.position,tones=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const a=.43+.57*T.MathUtils.smoothstep(Math.hypot(p.getX(i),p.getZ(i)),.038,.073);
      tones.fill(a,i*3,i*3+3);
    }
    dish.setAttribute('color',new T.BufferAttribute(tones,3));
    put(dish.scale(1,1,.46).translate(x,base,z),clay);
    const bar=turn([[0,.013],[.037,.013],[.048,.014],[.054,.018],[.056,.023],
      [.056,.038],[.054,.043],[.049,.047],[.04,.049],[.025,.05],[0,.05]]);
    put(bar.scale(1,1,.49).rotateY(-.1*side).translate(x,base,z),paper);
    const c=V(x,base+.0006,z).applyMatrix4(world);
    contact(c.x,c.y,c.z,Math.min(.047,depth/2-.009),.097,.56);
  }

  function shower({at,yaw,arm,mixer,depth,finish}){
    frame(at,yaw);
    const metal=metals[finish],suite=finish==='cobre';
    const tip=V(0,1.997,arm).applyMatrix4(world),nozzles=[];
    const box=new T.Box3(V(-.136,.30,-.01),V(.136,2.14,.43)).applyMatrix4(world);
    ctx.removeExported({region:'shared',material:[suite?'copper':'nickel','dark'],box});
    // 240 mm rain head, swivel, rolled perimeter and concentric silicone jets.
    disc(metal,0,2.10,0,.033,.009);
    tube(metal,[[0,2.10,.006],[0,2.10,arm-.055],[0,2.10,arm-.018],[0,2.096,arm-.006],
      [0,2.084,arm],[0,2.043,arm]],.011);
    rod(metal,[0,2.018,arm],[0,2.05,arm],.018,.014);
    put(new T.SphereGeometry(.017,20,12).translate(0,2.021,arm),metal);
    const profile=[[.0001,2.0],[.111,2.0],[.114,1.999],[.117,1.998],[.12,2.001],
      [.12,2.009],[.117,2.012],[.035,2.015],[.018,2.019],[.0001,2.019]];
    put(new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),64).translate(0,0,arm),metal);
    put(new T.TorusGeometry(.111,.001,6,64).rotateX(PI/2).translate(0,2,arm),dark);
    for(let k=0;k<=6;k++){
      const n=k===0?1:k*6;
      for(let j=0;j<n;j++){
        const a=TAU*(j+k*.19)/n,x=.0168*k*Math.cos(a),z=arm+.0168*k*Math.sin(a);
        rod(dark,[x,1.997,z],[x,2.0005,z],.0021,.0032,8);
        const outlet=V(x,1.997,z).applyMatrix4(world).sub(tip);
        nozzles.push([outlet.x,outlet.z]);
      }
    }
    // Wand on its bracket, with a recessed spray face and two metal hose ferrules.
    const x=suite?.03:-.03;
    disc(metal,x,.865,0,.029,.009);disc(metal,x,.865,.008,.013,.055);
    rod(metal,[x,.845,.063],[x,.889,.063],.019,.02);
    rod(metal,[x,.875,.063],[x,1.09,.063],.014,.016,32);
    rod(dark,[x,1.001,.063],[x,1.003,.063],.0155);
    plate(dark,x,1.045,.076,.018,.071,.003,.008);
    for(let j=0;j<10;j++)for(const u of [-.005,0,.005])
      rod(steel,[x+u,1.017+j*.006,.079],[x+u,1.017+j*.006,.080],.0011,.001,6);
    rod(metal,[x,.821,.063],[x,.847,.063],.009,.013);
    const q=suite?-.005:.005;
    disc(metal,q,.36,0,.028,.009);disc(metal,q,.36,.008,.014,.036);
    rod(metal,[q,.319,.044],[q,.365,.044],.01,.013);
    // The outlet is much lower than the handset. The loop falls away from
    // the wall before curling back to the downward-facing connection.
    const sign=suite?1:-1;
    tube(metal,[[x,.823,.063],[x,.73,.067],[x+sign*.012,.47,.088],
      [x+sign*.034,.266,.095],[sign*.055,.177,.088],[sign*.015,.144,.078],
      [-sign*.031,.169,.062],[-sign*.037,.222,.052],[q,.29,.044],[q,.321,.044]],.007,60);
    niche(depth,sign);
    if(suite){
      // Narrow perimeter slots around a flush stone infill, Evolux Integra.
      const area=[[.28,.009,-1.85],[.35,.016,-.77]];
      ctx.removeExported({material:['dark','sinkSteel'],region:'shared',box:area});
      for(const [mat,w,d,y] of [[steel,1.062,.054,.0128],[dark,1.057,.05,.0134],[clay,1.044,.035,.014]]){
        put(new T.BoxGeometry(w,.001,d).translate(.0297,y,.031),mat);
      }
    }else{
      ctx.removeExported({material:'dark',region:'shared',box:[[18.13,.04,-2.58],[18.23,.045,-2.48]]});
      rod(dark,[0,.04,.083],[0,.042,.083],.041,.041,40);
      rod(steel,[0,.042,.083],[0,.044,.083],.035,.034,40);
    }
    frame(mixer,180);
    ctx.removeExported({region:'shared',material:suite?'copper':'nickel',
      box:new T.Box3(V(-.05,.82,-.006),V(.05,.92,.09)).applyMatrix4(world)});
    // Concealed mixer with trim plate, diverter and slim lever.
    disc(metal,0,.87,0,.059,.006);
    disc(dark,0,.87,.006,.029,.002);
    disc(metal,0,.87,.008,.026,.034);
    disc(dark,0,.87,.042,.025,.002);
    disc(metal,.077,.87,0,.022,.005);
    disc(metal,.077,.87,.005,.014,.023);
    disc(metal,.077,.87,.028,.018,.008);
    flush('Ducha '+finish);
    // Keep the pivot on the mixer's axis. Only the spindle and handle move.
    const pivot=V(0,.87,.044).applyMatrix4(world);
    disc(metal,0,.87,.044,.026,.022);
    rod(metal,[0,.866,.06],[0,.801,.06],.005);
    flush('Mando de ducha '+finish);
    const knob=group.children.at(-1);
    knob.geometry.translate(-pivot.x,-pivot.y,-pivot.z);
    knob.position.copy(pivot);
    // Both floor levels come from house.bin (tile over slab vs. raised tray).
    // Share the actual 127 outlet positions with the animated water.
    (group.showers??=[]).push({
      name:suite?'Ducha principal':'Ducha secundaria',tip:tip.toArray(),nozzles,knob,
      floor:suite?.012:.040,
      boxes:[[mixer[0]-.028,.86,mixer[1]-.042,.218,.164,.082],
        [tip.x,tip.y+.012,tip.z,.24,.046,.24]]
    });
  }

  for(const wcSpec of toilets)wc(wcSpec);
  for(const spec of showers)shower(spec);
}
