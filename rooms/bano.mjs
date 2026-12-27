// Room module: bano. Owned by this room's builder; see rooms.mjs for ctx.
// Use ctx.THREE (never a second copy of three), ctx.group for new objects, and keep
// edits inside this room's zone (scripts/rooms/bano.json).
//
// Render 5 against B01: the exported bath (a heavy elliptical bowl, light in real
// time, not baked) becomes a slender freestanding oval tub of the same 160 × 80 cm
// footprint and position (plan x=240.675, y=431.735), smooth cream resin-stone with a
// 2 cm rolled rim, a base that tucks in towards the floor and a soft contact shadow.
// Execution project (I02): the tub is a Riluxa Ocean in white, every tap of the suite
// (G6 basins, G7 shower, G8 bath) Zucchetti Helm in brushed copper.
// Render 5 shows a floor-standing brushed-bronze bath mixer at the near right end of
// the tub: it is added there. The vanity's thin rod taps become gooseneck mixers with
// a side lever, also in brushed bronze.
// Round 6: polished brass fixtures with contact shadows, neutral vanity top (J04 «a
// elegir», baked light kept), tub lit from above its rim (the probes
// inside the old exported bowl are dark), and a mirror reflection cropped to the
// mirror's own screen box (sharp at a fraction of the cost of a full-screen pass).

// Measures and pieces: datos/suite-bano.json (parametros and objetos, built with motor/construir.mjs),
// imported as a JSON module (fetched with this module while the house loads).
import {addSanitarios} from './sanitarios.mjs?v=60c6fd271e';
import BANO from '../datos/suite-bano.json?v=119c3c1a79' with {type:'json'};
import {construir,valor,material} from '../motor/construir.mjs?v=0d6cf5af10';
import {laminam} from './slab.mjs?v=ab45461615';
import {mergeGeometries} from '../assets/jsm/utils/BufferGeometryUtils.js';

const DATOS=BANO.parametros['rooms/bano.mjs'],S=DATOS.S;
const P=(x,y)=>[(x-106.5)/S,(y-619.85)/S];
// G6 (J05, B01): one gooseneck at the outer side of each basin, at mid-depth (plan
// y TAPS_Y), its spout turned along the vanity over the basin.
const TAPS=DATOS.TAPS;
const TOP=DATOS.TOP;   // J05: worktop at 0,90
const objeto=id=>BANO.objetos.find(o=>o.id===id);
// A data object ready for construir(): pos/rot/escala evaluated over `v` (and its own vars).
const preparar=(o,v)=>{const {nota,...out}=o,w={...v,...o.vars};for(const k of ['pos','rot','escala'])if(Array.isArray(out[k]))out[k]=out[k].map(x=>valor(x,w));out.vars=w;return out;};

export async function apply(ctx){
  const {THREE,group}=ctx;
  const T=DATOS.BANERA,[cx,cz]=P(...T.plano),A=T.semiejes[0]/S,B=T.semiejes[1]/S;

  // --- Remove exported pieces this module replaces -------------------------------
  ctx.removeExported({material:'stone',box:[[cx-A-.08,-.1,cz-B-.08],[cx+A+.08,.7,cz+B+.08]]});

  // --- Freestanding tub -------------------------------------------------------------
  const N=T.N,E=T.E;   // superellipse exponent: oval with gently flattened long sides
  const outline=t=>{const c=Math.cos(t),s=Math.sin(t);return [Math.sign(c)*Math.abs(c)**(2/E),Math.sign(s)*Math.abs(s)**(2/E)];};
  // Section as (inset from the outer rim outline in metres, height). Outer wall from
  // the floor up, rolled 2.2 cm rim, then the bowl down to its flat floor.
  // Round 6: a wider flat floor and steeper inner walls (the narrow trough read as a
  // bowl or a chair from the closet), and a 3.3 cm rolled rim with a flat crown (T.perfil, up to
  // the rim's inner edge; the rim's crown is at T.H).
  const profile=[
    ...T.perfil,
    // Bowl: an elliptical quadrant from the wall under the lip to the flat floor (round
    // 7: the tighter bend at the bottom drew a dark crease that outlined the floor like
    // a seat cut-out from the closet).
    ...Array.from({length:12},(_,k)=>{const a=k/11*Math.PI/2;return [.035+.19*(1-Math.cos(a)),.092+.438*(1-Math.sin(a))];})
  ];
  const rimIndex=14;
  const pos=[],col=[],uv=[],idx=[];
  const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
  profile.forEach(([d,y],j)=>{
    const inner=j>rimIndex+2;
    // Rim slightly brighter than both walls so the slim lip reads as a line.
    // Round 7: more contrast between the shaded bowl and the lit crown, so from the
    // closet (near end out of frame) the far rim reads as a thin lip over a bowl.
    const ao=inner?.28+.40*smooth(.10,.52,y)-(j===rimIndex+3?.06:0):j>=rimIndex-1&&j<=rimIndex+1?1.18:j===rimIndex-2||j===rimIndex+2?1.0:.48+.30*smooth(0,.22,y);
    for(let i=0;i<N;i++){
      const t=i/N*Math.PI*2,[ox,oz]=outline(t);
      pos.push(cx+(A-d)*ox,y,cz+(B-d)*oz);col.push(ao,ao,ao);uv.push(i/N*6,y*1.6+j*.002);
    }
  });
  for(let j=0;j<profile.length-1;j++)for(let i=0;i<N;i++){
    const a=j*N+i,b=j*N+(i+1)%N,c=(j+1)*N+(i+1)%N,d=(j+1)*N+i;
    idx.push(a,d,b,b,d,c);
  }
  // Flat centre of the bowl.
  const last=(profile.length-1)*N,centre=pos.length/3,yb=profile[profile.length-1][1];
  pos.push(cx,yb,cz);col.push(.27,.27,.27);uv.push(0,0);
  // Match the upward-facing last row: an inverted fan cancels its shared
  // normals, leaving a dark circular seam around the flat floor.
  for(let i=0;i<N;i++)idx.push(centre,last+(i+1)%N,last+i);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);geo.computeVertexNormals();
  // Orientation check: outward normals on the outer wall (winding may flip).
  {const n=geo.getAttribute('normal'),k=5*N;if(n.getZ(k+N/4)<0){for(let i=0;i<idx.length;i+=3){const t=idx[i+1];idx[i+1]=idx[i+2];idx[i+2]=t;}geo.setIndex(idx);geo.computeVertexNormals();}}

  // Very faint mottling: honed resin-stone, not veined travertine.
  const tex=(()=>{
    const s=256,c=document.createElement('canvas');c.width=c.height=s;const g=c.getContext('2d',{willReadFrequently:true});
    g.fillStyle='rgb(240,240,240)';g.fillRect(0,0,s,s);
    let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
    for(let k=0;k<900;k++){
      const x=rnd()*s,y=rnd()*s,r=2+rnd()*14,v=228+rnd()*24|0;
      g.fillStyle=`rgba(${v},${v},${v},.10)`;
      for(const dx of [-s,0,s])for(const dy of [-s,0,s]){g.beginPath();g.arc(x+dx,y+dy,r,0,Math.PI*2);g.fill();}
    }
    const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.anisotropy=8;return t;
  })();
  // I02 B3: Riluxa Ocean, white.
  const resin=new THREE.MeshStandardMaterial({color:T.color,map:tex,vertexColors:true,roughness:.5,
    envMapIntensity:.7,side:THREE.DoubleSide});
  const tub=new THREE.Mesh(geo,resin);tub.name='Banera exenta resina';
  // Copper waste at the east end of the bowl's flat floor, where B01 and F02 put it.
  const v={cx,cz,yb,A,B,TOP,PI:Math.PI};
  group.add(construir(preparar(objeto('suite-banera-desague'),v),{THREE}));
  tub.castShadow=tub.receiveShadow=true;group.add(tub);

  // Contact shadow on the floor (the tub is lit by probes, which cannot occlude).
  {
    const w=512,h=256,c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});
    const pad=.22,sx=w/(2*(A+pad)),sz=h/(2*(B+pad));
    const blob=(inset,blur,alpha)=>{
      g.filter=`blur(${blur}px)`;g.fillStyle=`rgba(0,0,0,${alpha})`;g.beginPath();
      for(let i=0;i<=96;i++){const [ox,oz]=outline(i/96*Math.PI*2);g.lineTo(w/2+(A-inset)*ox*sx,h/2+(B-inset)*oz*sz);}
      g.fill();
    };
    blob(-.05,30,.30);blob(.02,16,.45);blob(.08,6,.55);
    const t=new THREE.CanvasTexture(c);
    const shadow=construir(preparar(objeto('suite-banera-sombra-contacto'),v),{THREE,texturas:{sombraBanera:t}});
    // alphaMap reads green: draw the mask as luminance.
    g.globalCompositeOperation='source-over';
    const img=g.getImageData(0,0,w,h);for(let i=0;i<img.data.length;i+=4){const a=img.data[i+3];img.data[i]=img.data[i+1]=img.data[i+2]=a;img.data[i+3]=255;}
    g.filter='none';g.putImageData(img,0,0);t.needsUpdate=true;
    shadow.userData.shadowOnly=true;
    group.add(shadow);
  }

  // Probes: the baked grid still holds the old exported bowl, whose solid walls left
  // dark probes inside the tub (a brown loop on the bowl floor). The tub samples the
  // probes from above its rim instead; the vertex colours carry its own occlusion.
  const liftProbes=m=>{
    const prior=m.onBeforeCompile,key=m.customProgramCacheKey.bind(m);
    m.onBeforeCompile=(shader,r)=>{
      prior(shader,r);
      shader.fragmentShader=shader.fragmentShader.replaceAll('probeIrradiance(lpWorld+lpNormalW*.1,','probeIrradiance(vec3(lpWorld.x,max(lpWorld.y,.78),lpWorld.z)+lpNormalW*.1,')
        .replaceAll('probeInterior(lpWorld+lpNormalW*.1)','probeInterior(vec3(lpWorld.x,max(lpWorld.y,.78),lpWorld.z)+lpNormalW*.1)');
    };
    m.customProgramCacheKey=()=>key()+'|bano-tub';
    return m;
  };

  // Soft round contact shadow (alpha in the luminance, see the tub shadow above).
  const blobTex=(()=>{
    const s=128,c=document.createElement('canvas');c.width=c.height=s;const g=c.getContext('2d',{willReadFrequently:true});
    const gr=g.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2);
    gr.addColorStop(0,'#fff');gr.addColorStop(.35,'#bbb');gr.addColorStop(.7,'#333');gr.addColorStop(1,'#000');
    g.fillStyle=gr;g.fillRect(0,0,s,s);return new THREE.CanvasTexture(c);
  })();
  const shadows=[];
  const contact=(x,y,z,rx,rz,opacity,map=blobTex)=>{
    const m=new THREE.Mesh(new THREE.PlaneGeometry(2*rx,2*rz),new THREE.MeshBasicMaterial({color:0x000000,alphaMap:map,transparent:true,
      opacity,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
    m.userData.shadowOnly=true;
    m.rotation.x=-Math.PI/2;m.position.set(x,y,z);m.renderOrder=1;group.add(m);shadows.push(m);return m;
  };

  // --- Taps: brushed copper ------------------------------------------------------------
  // I02 G6-G8: Zucchetti Helm (basin mixers, shower and bath), cobre cepillado: warm
  // copper with soft, spread highlights (no lacquer).
  const cctx={THREE,mats:{bronce:material(DATOS.MATERIALES.bronce,{THREE})}},bronze=cctx.mats.bronce;
  const V=(x,y,z)=>new THREE.Vector3(x,y,z),V3=V;
  class Arc extends THREE.Curve{
    constructor(c,dir,r){super();this.c=c;this.dir=dir;this.r=r;}
    getPoint(t,out=new THREE.Vector3()){const f=Math.PI*t;return out.copy(this.c).addScaledVector(this.dir,-this.r*Math.cos(f)).add(V(0,this.r*Math.sin(f),0));}
  }
  // Column from `base` up to `top`, a half-circle gooseneck towards `dir`, and a
  // short drop to the spout. Its local frame also carries the moving valve.
  const gooseneck=(name,base,top,dir,r,drop,radius)=>{
    const path=new THREE.CurvePath();
    const t0=V(base.x,top,base.z),c=t0.clone().addScaledVector(dir,r),end=t0.clone().addScaledVector(dir,2*r);
    path.add(new THREE.LineCurve3(base.clone(),t0));path.add(new Arc(c,dir,r));path.add(new THREE.LineCurve3(end,end.clone().add(V(0,-drop,0))));
    const m=new THREE.Mesh(new THREE.TubeGeometry(path,72,radius,14,false),bronze);m.name=name;group.add(m);
    const tip=end.clone().add(V(0,-drop,0));
    const aer=new THREE.Mesh(new THREE.CylinderGeometry(radius*1.15,radius*1.15,.02,18),bronze);aer.position.copy(tip);group.add(aer);
    return m;
  };
  function mixerLever(stem,p,w){
    const bath=stem.name==='Grifo banera exento';
    const [r,,length]=p.args;
    // The bath lever's old Euler rotation put both ends beyond the column.
    // Start the pin inside the collar and extend opposite the spout instead.
    const axis=bath?Math.atan2(.8,-.6):w.s===1?0:Math.PI;
    const start=bath?.004:0;
    const profile=[[0,start],[r,start],[r,start+length-.002],[r*.89,start+length-.0006],
      [r*.7,start+length],[0,start+length]];
    const pin=new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),16).rotateZ(-Math.PI/2);
    const collar=new THREE.CylinderGeometry(r*1.52,r*1.52,.012,20).rotateZ(-Math.PI/2)
      .translate(bath?.015:.017,0,0);
    const lever=new THREE.Mesh(mergeGeometries([pin,collar]),bronze);
    lever.name=bath?'Maneta de bañera':'Maneta de lavabo';
    if(bath)lever.position.set(w.bx,.726,w.bz);
    else lever.position.set(w.wx,TOP+.066,w.lz);
    lever.rotation.order='YXZ';lever.rotation.y=axis;
    stem.moveLever=open=>{lever.rotation.z=(bath?.12:.35)+open*.43;};
    stem.moveLever(0);group.add(lever);
  }
  // The pieces of a grupoPiezas object, in order, over the variables `w`.
  const piezas=(o,w)=>{
    w={...v,...o.vars,...w};const V=x=>valor(x,w),Vs=a=>a.map(V);
    let stem;
    for(const p of o.piezas){
      if(p.tipo==='cuelloCisne')stem=gooseneck(p.nombre,V3(...Vs(p.base)),V(p.alto),V3(...Vs(p.dir)),p.r,p.caida,p.radio);
      else if(stem&&p.forma==='cilindro'&&p.rot)mixerLever(stem,p,w);
      else if(p.tipo==='contacto')contact(...Vs(p.pos),...p.r,p.opacity);
      else group.add(construir(preparar(p,w),cctx));
    }
  };

  // Floor-standing bath mixer at the near right corner of the tub, as in render 5: a
  // slender 19 mm column 1.02 m tall on a small floor rose, 10 cm off the tub's wall,
  // its gooseneck arching over the rim so the spout hangs 5 cm inside the bowl. Round 7:
  // the round-6 mixer (38 mm, 0.9 m from the camera) was huge in the bath view and
  // floated apart from the tub in the closet view; this one hugs the tub's wall.
  piezas(objeto('suite-grifo-banera'));
  // Vanity gooseneck mixers (G6) at the outer side of each basin, the neck turned along
  // the vanity so the spout falls 20 cm in, over the basin (B01, J05); the lever stands
  // behind each column. Contact shadows on the stone.
  for(const [x,s] of TAPS){const [wx,z]=P(x,DATOS.TAPS_Y);piezas(objeto('suite-grifos-lavabo'),{x,s,wx,z,lz:z+.075});}

  // --- Vanity top: Laminam «Taj Mahal» ------------------------------------------------
  // J04 (Marmolería, encimeras de lavabo), 200 × 45 cm, faldón 25 cm: Laminam porcelain
  // «Taj Mahal», DNA finish, matte and slightly textured (chosen 13/11/2026; rooms/slab.mjs),
  // the same as the aseo, the secondary bath and the lavadero. Same triangles and baked
  // light (split triangles keep their lightmap UVs).
  {
    await laminam(ctx,ctx.splitExported({material:'stone',box:[[1.5,.64,-2.46],[3.55,.92,-1.98]]}),'bano','tm1');
    // Shade where the slab meets the mirror: the counter stands off its reflection.
    const c=document.createElement('canvas');c.width=4;c.height=64;const g=c.getContext('2d',{willReadFrequently:true});
    const gr=g.createLinearGradient(0,0,0,64);gr.addColorStop(0,'#000');gr.addColorStop(.55,'#333');gr.addColorStop(1,'#fff');
    g.fillStyle=gr;g.fillRect(0,0,4,64);
    contact(2.522,TOP+.0003,-2.03,.97,.04,.55,new THREE.CanvasTexture(c));
  }

  // Two amber bottles at the east end of the vanity, beyond the right-hand tap.
  for(const k of ['ambar','etiqueta','tapon'])cctx.mats[k]=material(DATOS.MATERIALES[k],{THREE});
  {
    // Both paper sleeves share one atlas. Type is fictional. UV .5 faces
    // the visitor, leaving a narrow overlap on the back of each label.
    const canvas=document.createElement('canvas'),count=DATOS.FRASCOS.length;
    canvas.width=512;canvas.height=224*count;
    const g=canvas.getContext('2d',{willReadFrequently:true});
    g.fillStyle='#fffef9';g.fillRect(0,0,canvas.width,canvas.height);
    g.textAlign='center';g.fillStyle='#514538';
    const parts={ambar:[],etiqueta:[],tapon:[]};
    for(const [i,[x,z,h]] of DATOS.FRASCOS.entries()){
      const top=224*i;
      g.font='16px Georgia, serif';g.fillText('A Z A H A R',256,top+44);
      g.fillRect(222,top+60,68,1.8);
      g.font='23px Georgia, serif';g.fillText(i?'Crema':'Jabón',256,top+105);
      g.font='12px sans-serif';g.fillText('D E  M A N O S',256,top+129);
      g.font='italic 14px Georgia, serif';g.fillText(i?'Almendra':'Naranjo',256,top+185);
      for(const p of objeto('suite-frascos').piezas){
        if(p.tipo==='contacto'){contact(x,TOP+.0005,z,...p.r,p.opacity);continue;}
        if(p.material==='tapon'&&p.rot)continue;
        const mesh=construir(preparar(p,{...v,x,z,h}),cctx);
        if(p.material==='etiqueta'){
          const uv=mesh.geometry.attributes.uv;
          for(let k=0;k<uv.count;k++)uv.setY(k,(count-1-i+uv.getY(k))/count);
          mesh.rotation.y=i?.19:.39;
        }
        mesh.updateMatrix();
        parts[p.material].push(mesh.geometry.applyMatrix4(mesh.matrix));
      }
      // Neck, plunger and curved spout meet the closure. The original tilted
      // horizontal rod was separated from the cap by several millimetres.
      const y=TOP+.19*h+.030;
      const plunger=new THREE.CylinderGeometry(.005,.005,.012,16).translate(x,y+.005,z);
      const pad=new THREE.CylinderGeometry(.010,.009,.006,20).translate(x,y+.013,z);
      const path=new THREE.CatmullRomCurve3([V(0,0,0),V(.014,.001,0),V(.027,.0004,0),V(.031,-.003,0)]);
      const nozzle=new THREE.TubeGeometry(path,10,.0031,8,false);
      nozzle.rotateY(i?1.31:1.9).translate(x,y+.013,z);
      parts.tapon.push(plunger,pad,nozzle);
    }
    const labels=new THREE.CanvasTexture(canvas);labels.colorSpace=THREE.SRGBColorSpace;
    labels.anisotropy=4;cctx.mats.etiqueta.map=labels;
    for(const [key,geos] of Object.entries(parts)){
      const pair=new THREE.Mesh(mergeGeometries(geos),cctx.mats[key]);
      pair.name='Lavabo · dosificadores · '+key;group.add(pair);
      for(const g of geos)g.dispose();
    }
  }

  // --- Shower door: satin smoked glass in a dark frame -------------------------------
  // Round 6 critics: the clear leaf showed the shower's back wall as a flat, blown-out
  // white panel. Its own glass: a warm smoked satin body that takes half the light
  // (the shower behind is only hinted), slightly blurred room reflections at full
  // strength, and a dark bronze frame and pull. Doors are probe-lit after the modules.
  {
    const door=ctx.doors.find(d=>d.name==='Ducha suite');
    if(door){
      const glass=ctx.cloneMaterial(ctx.mats.glass);
      glass.color.set('#a39584');glass.opacity=.52;glass.roughness=.14;
      // Body shading in the leaf's own metres (box UVs are local x, y): light falling
      // off from the downlights at the top and a soft diagonal sheen across the pane.
      {
        const w=128,h=512,c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});
        const v=g.createLinearGradient(0,0,0,h);v.addColorStop(0,'#fff');v.addColorStop(.35,'#e2ddd6');v.addColorStop(1,'#a8a197');
        g.fillStyle=v;g.fillRect(0,0,w,h);
        g.globalCompositeOperation='lighter';g.filter='blur(14px)';
        g.fillStyle='rgba(80,75,70,.55)';g.beginPath();g.moveTo(0,h*.42);g.lineTo(w,h*.22);g.lineTo(w,h*.34);g.lineTo(0,h*.56);g.fill();
        g.fillStyle='rgba(55,52,48,.5)';g.beginPath();g.moveTo(0,h*.60);g.lineTo(w,h*.43);g.lineTo(w,h*.46);g.lineTo(0,h*.64);g.fill();
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
        const lw=Math.hypot(door.b[0]-door.a[0],door.b[1]-door.a[1]);
        t.repeat.set(1/lw,1/door.height);t.offset.set(.5,.5);   // box UVs are centred on the pane
        glass.map=t;
      }
      const prior=glass.onBeforeCompile;
      glass.onBeforeCompile=(shader,r)=>{
        prior.call(glass,shader,r);
        // Room reflections at full strength (the stock glass keeps 60 %).
        shader.fragmentShader=shader.fragmentShader.replace('totalSpecular*.6','totalSpecular*1.0');
      };
      glass.customProgramCacheKey=()=>'glass|bano-shower';
      const frame=ctx.cloneMaterial(ctx.mats.bronze);frame.color.set('#2a221c');frame.roughness=.38;
      for(const g of door.groups)g.traverse(o=>{
        if(!o.isMesh)return;
        if(o.material===ctx.mats.glass)o.material=glass;
        else if(o.material===ctx.mats.bronze)o.material=frame;
      });
    }
  }

  // --- Vanity mirror ----------------------------------------------------------------
  // Cropped to its screen box and multisampled like the main pass (mirrors.mjs
  // cropReflection, where the reasons are written down).
  ctx.scene.traverse(o=>{
    if(!o.isReflector||o.userData.mirror)return;
    // Bronze mirror: silver behind a tinted pane. Plain multiply instead of the stock
    // overlay blend, which bends HDR values (bright lines and shirts clipped, mid-tones
    // lifted) so the reflection never matched the room. Seen obliquely the light crosses
    // more tinted glass (deeper bronze) while the front face reflects more (Schlick,
    // n = 1.5): along the wall the mirror reads as glass, not as a flat print. Square on,
    // .04 + .92 × tint keeps the calibrated (.74, .65, .55).
    o.material.uniforms.color.value.setRGB((.74-.04)/.92,(.65-.04)/.92,(.55-.04)/.92);
    o.material.vertexShader=o.material.vertexShader.replace('varying vec4 vUv;','varying vec4 vUv;varying vec3 vMirrorView,vMirrorNormal;')
      .replace('vUv = textureMatrix','vMirrorView=(modelViewMatrix*vec4(position,1.0)).xyz;vMirrorNormal=normalMatrix*vec3(0.0,0.0,1.0);\n\t\t\tvUv = textureMatrix');
    o.material.fragmentShader=o.material.fragmentShader.replace('varying vec4 vUv;',`varying vec4 vUv;varying vec3 vMirrorView,vMirrorNormal;
      vec3 mirrorTint(){
        float c=clamp(abs(dot(normalize(vMirrorView),normalize(vMirrorNormal))),0.0,1.0);
        float F=.04+.96*pow(1.0-c,5.0),ct=sqrt(1.0-(1.0-c*c)/2.25);
        return F+(1.0-F)*(1.0-F)*pow(color,vec3(1.0/ct));
      }`).replace('blendOverlay( base.rgb, color )','base.rgb*mirrorTint()');
    o.material.needsUpdate=true;
    ctx.cropReflection(THREE,o);
  });

  for(const o of group.children)if(o.isMesh&&!shadows.includes(o)&&o.name!=='Banera sombra contacto'&&!o.userData.exported)
    ctx.lightRuntimeObject(o,{strength:o===tub?1.0:1});
  tub.material=liftProbes(ctx.cloneMaterial(tub.material));
  {const drain=group.getObjectByName('Banera desague');drain.material=liftProbes(ctx.cloneMaterial(drain.material));}
  // Brass highlight: the room probe (128 px, soft) cannot give the crisp streaks of
  // the downlights that make the brass of render 5 read as solid metal. A virtual
  // light above and in front of the viewer adds them, scaled by the probe light.
  const lit=ctx.cloneMaterial(group.children.find(o=>o.material?.userData?.runtimeLit&&o.name==='Grifo banera exento').material);
  {
    const prior=lit.onBeforeCompile,key=lit.customProgramCacheKey.bind(lit);
    lit.onBeforeCompile=(shader,r)=>{
      prior(shader,r);
      shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>',`
        {vec3 hiV=inverseTransformDirection(geometryViewDir,viewMatrix),hiN=inverseTransformDirection(normal,viewMatrix);
        vec3 hiR=reflect(-hiV,hiN),hiL=normalize(vec3(0.0,1.0,0.0)+hiV*.9);
        float hi=pow(max(dot(hiR,hiL),0.0),48.0)+.25*pow(max(dot(hiR,hiL),0.0),6.0);
        reflectedLight.indirectSpecular+=material.specularColor*hi*dot(iblIrradiance,vec3(.2126,.7152,.0722))*RECIPROCAL_PI*6.0;}
        #include <aomap_fragment>`);
    };
    lit.customProgramCacheKey=()=>key()+'|bano-brass';
    for(const o of group.children)if(o.isMesh&&o.material?.userData?.runtimeLit&&o.material.color?.getHexString()===bronze.color.getHexString()&&o.material.metalness===1)o.material=lit;
  }
  addSanitarios(ctx,contact);
}
