import {highDetail} from '../materiales.mjs?v=44842e3346';
import {paint,artTexture} from './arte.mjs?v=ea3764a72f';
import {Builder,armchairParts,leafJacquard,sew} from '../motor/asientos.mjs?v=8057717d43';
import {turnedClay,sprig,mitredFrame} from './ornamentos.mjs?v=81ddd621df';
import {tejido} from '../tejido.mjs?v=da40bfc57c';
// Room module: salon. Owned by this room's builder; see rooms.mjs for ctx.
// Use ctx.THREE (never a second copy of three), ctx.group for new objects, and keep
// edits inside this room's zone (scripts/rooms/salon.json).
//
// Ronda 5: the exported L sofa and the two armchairs read as soft foam blobs. They are
// rebuilt here as tailored upholstery on the same B01 footprints: modular frames, loose
// box cushions (seat and back) with crowned tops, bellied sides and sewn seams, knife-
// edge throw pillows. Contact is computed from all the geometry in the light solver.
// Ronda 6: about a quarter of the triangles (no piping tubes; each slab is one welded
// mesh with smooth normals and a sewn groove), rounder cushions and a denser sheer.
// Ronda 7: the sofa in ivory bouclé (own texture scale, cloth mottle and slubs, no
// gloss), flatter cushions, an oak plinth set back under the upholstery
// and the cove lines glowing amber instead of white.
// Ronda 8: the sofa remade after render 1 as an armless modular sofa (back and seat
// blocks, smooth ivory linen, thin rounded oak plinth); see apply().
// Ronda 9: same design and footprint, but the blocks, their piping and the throw
// pillows are sewn cloth simulated in Blender (scripts/sofa_blender.py ->
// assets/rooms/salon/sofa.glb, ≈ 88k triangles): fabric over a crowned foam core,
// slumped backs, sat-in seats, a wavy seam under the piping; knife-edge pillows
// inflated in place against seat and back. No baked occlusion (it read as stains).
// Ronda 10 (23/11/2026, Jorge: «copia las sillas del render»): the armchairs after render 2a,
// an explicit exception to the plan-first rule: warm greige leaf jacquard (leafJacquard), two
// stacked round cushions of nearly equal thickness with a deep joint, a taller, thicker back band.

// Measures, cloths and the pieces built from data: datos/salon.json (parametros of this module; the shelved
// recess and the sofa glb as objects built by motor/construir.mjs). sofa-lino.glb's ?v= there changes with every rebuild.
import {construir,valor} from '../motor/construir.mjs?v=0d6cf5af10';
import DATOS from '../datos/salon.json?v=388f1c62d8' with {type:'json'};
const P=DATOS.parametros['rooms/salon.mjs'],OBJ=Object.fromEntries(DATOS.objetos.map(o=>[o.id,o]));
export const modelURLs=[OBJ['glb-sofa'].url];
export const textureURLs=['./assets/textures/lino.webp','./assets/textures/travertino-fino.webp',
  './assets/polyhaven/white_oak_veneer/white_oak_veneer_diff_1k.webp',
  ...['detail','nor_gl'].map(kind=>`./assets/polyhaven/poly_wool_herringbone/poly_wool_herringbone_${kind}_1k.webp`)];
// Data pieces whose numbers construir.mjs takes as they are (extrusion profile and options, a part's own
// vars): their expressions resolved here over the object's vars (a part's vars in order, each seeing the last).
function resolver(o,vars){
  const out={...o};
  if(o.partes)out.partes=o.partes.map(p=>resolver(p,vars));
  if(o.vars){const v={...vars};for(const [k,x] of Object.entries(o.vars))v[k]=valor(x,v);out.vars=Object.fromEntries(Object.keys(o.vars).map(k=>[k,v[k]]));vars=v;}
  const W=x=>valor(x,vars);
  if(o.perfil?.rrect)out.perfil={...o.perfil,rrect:o.perfil.rrect.map(W)};
  if(o.opciones)out.opciones=Object.fromEntries(Object.entries(o.opciones).map(([k,x])=>[k,W(x)]));
  return out;
}



let picture;
export function preloadArt(){
  const {z0,z1,y0,y1}=P.CUADRO;
  picture??=paint('salon',1280,Math.round(1280*(y1-y0)/(z1-z0)));
}
async function painting(T,ctx){
  const {z0,z1,y0,y1,x,depth,fw}=P.CUADRO,g=new T.Group();g.name='salon:cuadro';
  const W=z1-z0,H=y1-y0,cz=(z0+z1)/2,cy=(y0+y1)/2;
  const veneer=await ctx.loadTexture('./assets/polyhaven/white_oak_veneer/white_oak_veneer_diff_1k.webp');
  const frame=new T.MeshStandardMaterial({map:veneer,color:'#906b4f',vertexColors:true,roughness:.52});
  preloadArt();
  const print=await artTexture(T,picture);
  const canvas=new T.MeshStandardMaterial({map:print,bumpMap:print,bumpScale:-.00032,roughness:.92});
  canvas.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec2 margin=min(vMapUv,1.-vMapUv)*vec2(${(W-2*fw).toFixed(4)},${(H-2*fw).toFixed(4)});
      vec2 linen=vMapUv*vec2(727.,791.);
      vec2 yarn=cos(linen*6.283)*(1.-smoothstep(vec2(.12),vec2(.6),fwidth(linen)));
      diffuseColor.rgb*=(1.+.045*(yarn.x+yarn.y))*(1.-.33*exp(-145.*min(margin.x,margin.y)));
    `);
  };
  canvas.customProgramCacheKey=()=> 'lienzo-lino';
  const face=new T.Mesh(new T.PlaneGeometry(W-2*fw,H-2*fw),canvas);face.rotation.y=Math.PI/2;face.position.set(x+depth-.006,cy,cz);g.add(face);
  const fb=new Builder(T);
  fb.add(mitredFrame(T,P.CUADRO));
  fb.add(new T.BoxGeometry(.004,H-2*fw,W-2*fw).translate(x+.002,cy,cz),.64);
  g.add(new T.Mesh(fb.build(),frame));
  ctx.lightRuntimeObject(g);return g;
}

// Ronda 7: upholstery that reads as cloth at 3–5 m. The shared linen tile (27 cm of
// fine weave) averages out to a flat white at that distance, so the sofa takes the
// photographed bouclé (Poly Haven Curly Teddy) at a tighter loop scale on its own
// texture copy, plus two things the photo tile cannot give: a cloth mottle of a few
// centimetres (yarn lots, nap direction) and slub streaks along the weft, both filtered
// by their screen footprint so they never shimmer. Lower specular: cloth has no gloss.
export const CHAIR_WEAVE=P.CHAIR_WEAVE;
export const ARMCHAIR_WEAVE=P.ARMCHAIR_WEAVE;

export async function upholstery(ctx,source,{color,tile,detail,normal,mottle=.05,slub=.04,mottleF=[16,16],slubF=[9,170],specular=.25,sheen=.45,key,cloth='curly_teddy_natural',pattern=null}){
  const T=ctx.THREE,m=ctx.cloneMaterial(source),dir=`./assets/polyhaven/${cloth}/${cloth}_`;
  const flax=['chairs','dining'].includes(key);
  const [map,nor]=await Promise.all([ctx.loadTexture(flax?'./assets/textures/lino.webp':dir+'detail_1k.webp',{srgb:false}),ctx.loadTexture(flax&&highDetail?'./assets/polyhaven/rough_linen/rough_linen_nor_gl_1k.webp':dir+'nor_gl_1k.webp',{srgb:false})]);
  for(const t of [map,nor])t.repeat.set(1/tile,1/tile);
  if(flax){
    map.wrapS=map.wrapT=T.MirroredRepeatWrapping;
    map.repeat.setScalar(1/.26);map.anisotropy=8;
    if(highDetail){nor.wrapS=nor.wrapT=T.MirroredRepeatWrapping;nor.repeat.copy(map.repeat);}
    detail=.45;normal=.24;slub=.09;mottle=.08;sheen=.13;
  }
  m.map=map;m.normalMap=nor;m.normalScale.setScalar(normal);m.vertexColors=true;m.color.set(color);
  m.specularIntensity=specular;m.sheen=sheen;m.sheenRoughness=.9;m.roughness=.96;
  const prior=m.onBeforeCompile;
  m.onBeforeCompile=(s,r)=>{
    prior.call(m,s,r);
    s.fragmentShader=s.fragmentShader.replace(/texture2D\(map,vMapUv\)\.r\*2\.0,[0-9.]+\)/,`texture2D(map,vMapUv).r*2.0,${detail.toFixed(3)})`);
    const hash='float hashHouse(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}';
    s.fragmentShader=s.fragmentShader.replace(hash,hash+'\nfloat salonVN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hashHouse(i),hashHouse(i+vec2(1,0)),f.x),mix(hashHouse(i+vec2(0,1)),hashHouse(i+1.0),f.x),f.y);}')
      .replace('#include <color_fragment>',`#include <color_fragment>
      {vec2 mo=vUv*vec2(${mottleF.map(v=>v.toFixed(1))}),sl=vUv*vec2(${slubF.map(v=>v.toFixed(1))});
      float fm=1.0-smoothstep(.35,1.2,max(fwidth(mo).x,fwidth(mo).y)),fs=1.0-smoothstep(.35,1.2,max(fwidth(sl).x,fwidth(sl).y));
      vec2 yarn=vUv*vec2(215.,290.);
      float tuft=(salonVN(yarn)+salonVN(vec2(yarn.x*.75,yarn.y*1.16)+6.1)-1.);
      float pile=1.-smoothstep(.72,2.,max(fwidth(yarn).x,fwidth(yarn).y));
      diffuseColor.rgb*=1.+tuft*pile*${flax?'.15':'.385'};
      float mot=(salonVN(mo)+.5*salonVN(mo*2.3+7.1))/1.5-.5,sb=salonVN(sl)-.5;
      diffuseColor.rgb*=1.0+${mottle.toFixed(3)}*mot*fm+${slub.toFixed(3)}*sb*fs;}`);
    // Derive a small change in fibre roughness from the same photographed
    // weave as the albedo. Its mip chain approaches neutral at a distance.
    if(flax)s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      float yarnHeight=texture2D(map,vMapUv).r-.5;
      roughnessFactor=clamp(roughnessFactor-.32*yarnHeight,.81,1.);`);
    if(pattern){
      // Woven motif (jacquard): tonal, in the yarn itself, so it fades with distance like
      // the weave (mipmapped canvas, UVs in metres).
      s.uniforms.patternMap={value:pattern.texture};
      s.fragmentShader='uniform sampler2D patternMap;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      {float jq=texture2D(patternMap,vUv/${pattern.tile.toFixed(3)}).r;diffuseColor.rgb*=1.0+${pattern.k.toFixed(3)}*(jq-.5);}`);
    }
    if(flax)sew(s,key);
  };
  m.customProgramCacheKey=()=>'salon-upholstery-'+key;
  return m;
}

// A single L-shaped oak rail. The inside elbow and the space under the
// joint are solid, even when viewed from immediately above the floor.
async function oakPlinth(ctx,boxes,height){
  const T=ctx.THREE,dir='./assets/polyhaven/white_oak_veneer/white_oak_veneer_';
  const [[x0,z0,elbowX,z1],[,elbowZ,x1]]=boxes;
  const shape=new T.Shape(),r=.012;
  shape.moveTo(x0+r,-z0);
  shape.lineTo(elbowX-r,-z0);
  shape.quadraticCurveTo(elbowX,-z0,elbowX,-z0-r);
  shape.lineTo(elbowX,-elbowZ);
  shape.lineTo(x1-r,-elbowZ);
  shape.quadraticCurveTo(x1,-elbowZ,x1,-elbowZ-r);
  shape.lineTo(x1,-z1+r);
  shape.quadraticCurveTo(x1,-z1,x1-r,-z1);
  shape.lineTo(x0+r,-z1);
  shape.quadraticCurveTo(x0,-z1,x0,-z1+r);
  shape.lineTo(x0,-z0-r);
  shape.quadraticCurveTo(x0,-z0,x0+r,-z0);
  const g=new T.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false,curveSegments:5}).rotateX(-Math.PI/2);
  const {position:p,normal:n,uv}=g.attributes;
  for(let i=0;i<p.count;i++){
    const along=Math.abs(n.getX(i))>.5?p.getZ(i):p.getX(i);
    const top=Math.abs(n.getY(i))>.5;
    uv.setXY(i,along/1.2,(top?p.getZ(i):p.getY(i))/1.2);
  }
  const [map,nor,rough]=await Promise.all(['diff_1k.webp','nor_gl_1k.webp','rough_1k.webp'].map((f,i)=>ctx.loadTexture(dir+f,{srgb:!i})));
  const m=new T.MeshStandardMaterial({map,normalMap:nor,roughnessMap:rough,roughness:1,color:'#f4e2c6'});
  m.normalScale.setScalar(.5);
  const mesh=new T.Mesh(g,m);mesh.name='salon:peana';mesh.receiveShadow=true;
  return mesh;
}

// Coffee table after render B03 (Jorge 23/11/2026, an explicit exception to following the
// plan, whose B01 draws a 73.7 x 129 cm black stone top on metal legs): one solid block of
// cream vein-cut travertine, 1,00 x 1,00 m in plan and 0,39 m high (about the sofa's seat),
// no legs, crisp edges with a 4 mm round, smooth faces with the horizontal vein, standing
// straight on the rug. Centred on the plan's table in z; 10 cm east of it in x, so 28 cm
// stay between the block and the sofa's seat (centred, 18 cm) and 82 cm to the armchairs.
// house.bin keeps the old table (changing it would invalidate the house bake): its
// triangles are removed here and the books and bowl lifted onto the new top. The block's
// light is baked per vertex like the sofa (vertex-light.mjs), and the salon bake sees it
// (bake_salon.py reads bake-runtime-salon.npz: mesa_travertino.py).
export const MESA=P.MESA;
function travertineBlock(T,{x0,x1,z0,z1,y1,r}){
  // Grid faces (5 cm, plus a row at the round) so the per-vertex light can hold the
  // sofa's shadow and the darkening at the foot; vertices rounded onto the inner box.
  const y0=0,inner=[[x0+r,x1-r],[y0,y1-r],[z0+r,z1-r]];
  const steps=(a,b)=>{const n=Math.max(1,Math.round((b-a-2*r)/.05)),out=[a];for(let i=0;i<=n;i++)out.push(a+r+(b-a-2*r)*i/n);out.push(b);return out;};
  const xs=steps(x0,x1),zs=steps(z0,z1),ys=[0,...steps(0,y1).slice(1).map(v=>v*1)];
  const pos=[],nor=[],uv=[],idx=[];
  // face(axis fixed, value, u-axis list, v-axis list, outward sign)
  const face=(fix,val,ua,ul,va,vl,flip)=>{
    const base=pos.length/3;
    for(const v of vl)for(const u of ul){
      const p=[0,0,0];p[fix]=val;p[ua]=u;p[va]=v;
      const c=p.map((q,k)=>Math.min(Math.max(q,inner[k][0]),inner[k][1])),d=p.map((q,k)=>q-c[k]);
      const len=Math.hypot(...d)||1,n=d.map(q=>q/len);
      // Points on the bottom rim stay on the floor (no round there: it stands on the rug).
      const q=c.map((cc,k)=>cc+n[k]*r);if(p[1]===0)q[1]=0;
      pos.push(...q);nor.push(...n);
      // Metric UVs: on the sides u runs round the block and v is the height (veins level
      // and continuous round the corners); on the top the vein runs east-west.
      if(fix===1)uv.push(q[0]/1.1+.31,q[2]/.4);
      else{const W=x1-x0,D=z1-z0,east=fix===0&&val===x1,south=fix===2&&val===z1;
        const run=fix===2?(south?q[0]-x0:W+D+(x1-q[0])):(east?W+(z1-q[2]):2*W+D+(q[2]-z0));
        uv.push(run/1.1,q[1]/.4+.17);}
    }
    const nu=ul.length;
    for(let j=0;j<vl.length-1;j++)for(let i=0;i<nu-1;i++){
      const a=base+j*nu+i,b=a+1,c=a+nu,d=c+1;
      if(flip)idx.push(a,c,b,b,c,d);else idx.push(a,b,c,b,d,c);
    }
  };
  face(1,y1,0,xs,2,zs,false);       // top (+y)
  face(0,x0,2,zs,1,ys,false);       // west (-x)
  face(0,x1,2,zs,1,ys,true);        // east (+x)
  face(2,z0,0,xs,1,ys,true);        // north (-z)
  face(2,z1,0,xs,1,ys,false);       // south (+z)
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);
  // Outward winding check: flip any face whose triangles look inwards.
  {const P=g.getAttribute('position'),N=g.getAttribute('normal'),I=g.index.array,A=new T.Vector3(),B=new T.Vector3(),C=new T.Vector3(),n=new T.Vector3();
    for(let t=0;t<I.length;t+=3){A.fromBufferAttribute(P,I[t]);B.fromBufferAttribute(P,I[t+1]);C.fromBufferAttribute(P,I[t+2]);
      n.subVectors(B,A).cross(C.sub(A));if(n.lengthSq()<1e-14)continue;
      if(n.dot(new T.Vector3().fromBufferAttribute(N,I[t]))<0){const k=I[t+1];I[t+1]=I[t+2];I[t+2]=k;}}}
  return g;
}

async function coffeeTable(ctx){
  const T=ctx.THREE,{group}=ctx,M=MESA;
  // The plan's table: black stone top, metal legs and frame (the book covers, also 'dark', stay).
  const removed=ctx.removeExported({material:'blackstone',region:'salon',box:[[6.40,.30,-7.45],[7.25,.40,-6.05]]})
    +ctx.removeExported({material:'dark',region:'salon',box:[[6.40,-.01,-7.45],[7.25,.355,-6.05]]});
  // Books and bowl onto the new top (2 cm higher), with the block 10 cm east; the books
  // 12 cm south so they do not overhang its north edge.
  const lift=(pieces,dx,dz,bottom=.37)=>{for(const m of pieces){m.position.set(dx,M.y1-bottom,dz);m.updateMatrix();m.updateMatrixWorld(true);}return pieces.length;};
  const books=[[6.45,.36,-7.35],[6.95,.47,-7.0]];
  lift([...ctx.splitExported({material:'white',region:'salon',box:books}),...ctx.splitExported({material:'dark',region:'salon',box:books})],.10,.12);
  lift(ctx.splitExported({material:'stone',region:'salon',box:[[6.8,.36,-6.95],[7.15,.43,-6.6]]}),.10,.06,.372);
  const map=await ctx.loadTexture('./assets/textures/travertino-fino.webp');
  map.wrapS=map.wrapT=T.MirroredRepeatWrapping;map.anisotropy=8;
  // B03's stone is a soft tan with fine level striations: the vein map stretched along the
  // block (1,10 m by 0,40 m per tile) and its contrast halved round its mean.
  const m=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.00155,color:'#f4f4f5',roughness:.36});
  m.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
    vec4 sampledDiffuseColor=texture2D(map,vMapUv);
    sampledDiffuseColor.rgb=mix(vec3(.739,.648,.513),sampledDiffuseColor.rgb,1.42);
    sampledDiffuseColor.rgb=max(sampledDiffuseColor.rgb,vec3(.035));
    diffuseColor*=sampledDiffuseColor;
  #endif`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor+=.22*(1.-smoothstep(.17,.61,sampledDiffuseColor.g));`);};
  m.customProgramCacheKey=()=>'salon-travertino';
  m.name='travertino';
  const mesh=new T.Mesh(travertineBlock(T,M),m);mesh.name='salon:mesa';mesh.castShadow=mesh.receiveShadow=true;
  const g=new T.Group();g.name='salon:mesa';g.add(mesh);group.add(g);ctx.lightRuntimeObject(g);
  // Collision: the plan's table collider takes the block's footprint (same grid cells).
  const col=ctx.data.colliders.find(c=>c.name==='Mesa centro tablero');
  if(col)col.poly.splice(0,col.poly.length,[M.x0,M.z0],[M.x1,M.z0],[M.x1,M.z1],[M.x0,M.z1]);
  console.info(`[rooms/salon] coffee table: travertine block (${removed} exported triangles)`);
}

// ---- Shelved recess behind the sofa (ronda 11, 23/11/2026, Jorge: «las baldas detrás del
// sofá, como en los renders»). The 0,30 × 0,66 recess south of the pillar (x 4.884–5.184,
// z −5.513 to −4.850, soffit at 2.20; B01 leaves it as undefined furniture with F05 «LED en
// mueble»): lined in the sofa plinth's oak (12 mm back, sides and soffit), three solid oak
// shelves 36 mm thick with eased edges housed into the sides, evenly spaced above the sofa
// back (0.80), a concealed warm LED under each shelf and under the soffit washing the back
// of the compartment below, and a few objects in the studio renders' manner: two short
// stacks of books lying flat and a clay bud vase with an olive sprig. The LED wash is
// shaded per fragment in the niche's own materials (a line light under each shelf, aimed
// down and back, seen only by the compartment below it): the bake has no such light.
const NICHE=OBJ['salon-hornacina-baldas'].vars;   // and y0, the lining's foot
function nicheLedShader(m,uniform){
  const N=NICHE,L=N.lining,zs=[N.z0+L+.02,N.z1-L-.02].map(v=>v.toFixed(3)),xs=(N.x1-.045).toFixed(3);
  const comps=N.shelfBottoms.map((b,i)=>[b+N.shelf,(N.shelfBottoms[i+1]??N.top-L)-.004]).slice(0);
  const prior=m.onBeforeCompile,priorKey=m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile=(sh,r)=>{
    if(prior&&prior!==Object.getPrototypeOf(m).onBeforeCompile)prior.call(m,sh,r);
    sh.uniforms.nicheLed=uniform;
    sh.fragmentShader='uniform float nicheLed;\n'+sh.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      {vec3 nN=normalize(inverseTransformDirection(geometryNormal,viewMatrix)),nE=vec3(0.0);
      vec3 emit=normalize(vec3(-1.0,-1.1,0.0));
      ${comps.map(([lo,hi])=>`{float inside=step(${(lo-.002).toFixed(3)},lpWorld.y)*step(lpWorld.y,${(hi+.002).toFixed(3)})*step(lpWorld.x,${(N.x1+.02).toFixed(3)});
        vec3 s=vec3(${xs},${hi.toFixed(3)},clamp(lpWorld.z,${zs[0]},${zs[1]}));vec3 l=s-lpWorld;float d=max(length(l),.05);l/=d;
        float ce=max(dot(-l,emit),0.0);nE+=inside*max(dot(nN,l),0.0)*ce/(d*d*4.0+.08);}`).join('\n      ')}
      // Angular visibility of the shelf opening from the wood and its objects.
      // The room field supplies daylight. The local strip remains inside the cavity.
      float inset=clamp(${N.x1.toFixed(3)}-lpWorld.x,0.,.30);
      float cavity=inset*inset/(inset*inset+.045);
      reflectedLight.indirectDiffuse*=1.-.41*cavity;
      vec3 oakReturn=vec3(.055,.032,.017)*cavity;
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*nicheLed*(nE*vec3(1.0,.70,.42)+oakReturn);
      // The room irradiance grid cannot resolve the recess. Shade only
      // the wood in the last few centimetres of each inside corner.
      ${m.name==='salon baldas roble'?`
        float back=lpWorld.x-${(N.x0+L).toFixed(3)};
        float side=min(lpWorld.z-(${(N.z0+L).toFixed(3)}),${(N.z1-L).toFixed(3)}-lpWorld.z);
        float shelf=1.;
        ${N.shelfBottoms.map(b=>`shelf=min(shelf,abs(lpWorld.y-${(b+N.shelf/2).toFixed(4)})-${(N.shelf/2).toFixed(4)});`).join('\n')}
        float join=(1.-abs(nN.x))*exp(-max(0.,back)*23.)+
          (1.-abs(nN.z))*exp(-max(0.,side)*24.)+(1.-abs(nN.y))*exp(-max(0.,shelf)*32.);
        reflectedLight.indirectDiffuse*=max(.44,1.-.275*join);
      `:''}}`);
  };
  m.customProgramCacheKey=()=>(priorKey?priorKey():'')+'|niche-led';
  return m;
}
async function shelvedNiche(ctx){
  const T=ctx.THREE,root=new T.Group();root.name='salon:baldas';
  const led={value:ctx.night?2.4:1.2};
  const dir='./assets/polyhaven/white_oak_veneer/white_oak_veneer_';
  const [map,nor,rough]=await Promise.all(['diff_1k.webp','nor_gl_1k.webp','rough_1k.webp'].map((f,i)=>ctx.loadTexture(dir+f,{srgb:!i})));
  const oak=nicheLedShader(new T.MeshStandardMaterial({map,normalMap:nor,roughnessMap:rough,roughness:.63,color:'#fbeedd'}),led);
  oak.normalScale.setScalar(.74);oak.name='salon baldas roble';
  const merge=list=>{
    const flat=list.map(g=>g.index?g.toNonIndexed():g),out=new T.BufferGeometry();
    for(const name of Object.keys(flat[0].attributes)){
      const size=flat[0].getAttribute(name).itemSize,total=flat.reduce((n,g)=>n+g.getAttribute(name).count,0),arr=new Float32Array(total*size);
      let o=0;for(const g of flat){arr.set(g.getAttribute(name).array,o);o+=g.getAttribute(name).array.length;}
      out.setAttribute(name,new T.BufferAttribute(arr,size));
    }
    return out;
  };
  // Pieces from datos/salon.json (salon-hornacina-baldas): the lining (subdivided so the per-vertex bake
  // can hold the light falling into the recess) and the solid shelves housed 6 mm into the sides, 2 cm
  // back from the face; then the concealed LED profiles (an aluminium channel with an opal diffuser under
  // each shelf and under the soffit, 3,5 cm in from the front edge, seen only from below).
  const D=OBJ['salon-hornacina-baldas'],stripMat=new T.MeshBasicMaterial({color:new T.Color(1.0,.78,.52).multiplyScalar(ctx.night?2.2:1.4)});stripMat.name='salon baldas led';
  const dctx={THREE:T,vars:D.vars,mats:{'local:oak':oak,'local:led':stripMat}},hacer=o=>construir(resolver(o,D.vars),dctx);
  root.add(hacer(D.piezas.madera),hacer(D.piezas.led));
  // Objects.
  const props=[];
  // Two short stacks of books lying flat (hard cover, a lighter page block set back at three edges): three
  // on the lower shelf's north side, largest at the bottom, two on the upper shelf's south side; and a clay
  // bud vase on the middle shelf (all from the data), with an olive sprig (here).
  for(const o of D.piezas.libros)props.push(hacer(o));
  const vase=hacer(D.piezas.jarron);props.push(vase);
  vase.geometry.dispose();
  vase.geometry=turnedClay(T,D.piezas.jarron.puntos);
  vase.material.vertexColors=true;
  props.push(...sprig(T,D.piezas.jarron.pos,merge));
  for(const o of props){o.traverse(m=>{if(m.isMesh){nicheLedShader(m.material,led);m.castShadow=m.receiveShadow=true;}});root.add(o);}
  ctx.group.add(root);ctx.lightRuntimeObject(root);
  // Interpret the undetailed niche strip as part of the living-room cove.
  // Three clones the Basic material when resolving the profile.
  let power=1;
  function illuminate(){
    led.value=(ctx.night?2.4:1.2)*power;
    root.children[1].traverse(m=>{
      if(m.isMesh&&m.material.isMeshBasicMaterial)
        m.material.color.setRGB(1,.78,.52).multiplyScalar(.085+power*(ctx.night?2.115:1.315));
    });
  }
  root.userData.setPower=value=>{power=value;illuminate();};
  ctx.onTimeOfDay(illuminate);
  return root;
}

// Transferir packs the simulated contact in red, panel ID in green and
// original support factors in blue. Keep vertex positions identical to the bake.
function tailored(T,mesh){
  const g=mesh.geometry,{position,color}=g.attributes;
  const rgb=new Float32Array(position.count*3);
  for(let i=0;i<position.count;i++){
    const panel=Math.round(color.getY(i)*10);
    const tint=P.COJINES[panel-5]?.tono;
    for(let k=0;k<3;k++)rgb[3*i+k]=(tint?.[k]??1)*color.getX(i);
  }
  g.setAttribute('color',new T.BufferAttribute(rgb,3));
}

// The original rear supports intersect the new thicker seat, leaving
// exposed, disconnected ends. Bend continuous tubes around its perimeter.
function chairFrames(ctx,frame){
  const T=ctx.THREE;
  ctx.removeExported({material:'dark',region:'salon',box:[[8.2,0,-7.55],[9.2,.82,-5.65]]});
  const metal=new T.MeshStandardMaterial({color:'#50473f',metalness:.39,roughness:.32});
  const m=new T.Mesh(frame,metal);m.name='salon:bastidores';
  m.castShadow=m.receiveShadow=true;ctx.group.add(m);ctx.lightRuntimeObject(m);
}

export async function apply(ctx){
  const T=ctx.THREE,{group}=ctx;
  // ---- L sofa (B01): main run against the west wall, chaise run along the south. ----
  // Two armless modules meet along FX. The longer seat extends beyond
  // its back at the terrace end. Only the four throw pillows are loose.
  // The upholstery itself comes from sofa-lino.glb, built by scripts/sofa_lino.py.
  const removed=ctx.removeExported({material:'linen',region:'salon',box:[[5.2,0,-8.4],[8.4,1.2,-4.7]]});
  const linen=await tejido(ctx,new T.MeshPhysicalMaterial({color:P.SOFA_WEAVE.color,vertexColors:true,
    sheen:.105,sheenColor:'#f0e2d2',sheenRoughness:.76,roughness:.93,side:T.DoubleSide}),'tapiz',1,{strength:1.9,relief:.94});
  // Use two scales of the same roll. Fine threads disappear into filtered
  // mips at room distance, but the thicker slubs remain legible on cushions.
  const clothShader=linen.onBeforeCompile;
  linen.onBeforeCompile=function(sh,r){
    clothShader.call(this,sh,r);
    sh.fragmentShader=sh.fragmentShader.replace('#include <color_fragment>',`
      vec2 slubUv=vMapUv*vec2(.17,.28);
      float thick=texture2D(map,slubUv).g-${highDetail?'0.5':'0.846'};
      float weft=texture2D(map,slubUv.yx*vec2(.71,.34)+.27).g-${highDetail?'0.5':'0.846'};
      diffuseColor.rgb*=clamp(1.+.49*thick+.36*weft,.73,1.22);
      #include <color_fragment>`);
  };
  linen.defines={...linen.defines,SOFA_LINEN:1};
  const {BX,FX,NZ,SZ,CX,CZ,PL,PI}=P.SOFA;
  const sofaGroup=await construir(OBJ['glb-sofa'],{THREE:T,mats:{'local:sofa':linen},loadModel:ctx.loadModel});
  tailored(T,sofaGroup.children[0]);
  group.add(sofaGroup);
  // Recessed plinth under the upholstered blocks.
  const removedPlinth=ctx.removeExported({material:'wood',region:'salon',box:[[5.24,-.01,-8.3],[8.3,.095,-4.74]]});
  const plinthBoxes=[[BX+PI,NZ+PI,FX-PI,SZ-PI],[FX-PI,CZ+PI,CX-PI,SZ-PI]];
  const plinthMesh=await oakPlinth(ctx,plinthBoxes,PL);
  const plinthGroup=new T.Group();plinthGroup.add(plinthMesh);group.add(plinthGroup);ctx.lightRuntimeObject(plinthGroup);
  // Under the sofa the nearest probes are inside the upholstery (no cover), so the
  // plinth fell back to the outdoor sky and sun and glowed. It samples the probes
  // at 28 cm above the floor and 24 cm out from the face, in the room.
  {const m=plinthMesh.material,prior=m.onBeforeCompile,key=m.customProgramCacheKey.bind(m);
    m.onBeforeCompile=(sh,r)=>{
      prior.call(m,sh,r);
      sh.uniforms.probeStrength.value=.98;
      const sample='vec3(lpWorld.x,.28,lpWorld.z)+lpNormalW*.24';
      sh.fragmentShader=sh.fragmentShader
        .replace(/lpWorld\+lpNormalW\*\.1(?=[,)])/g,sample)
        .replace('liveObjectE(lpWorld,lpNormalW)','liveObjectE('+sample+',lpNormalW)');
    };
    m.customProgramCacheKey=()=>key()+'|salon-plinth';}

  // ---- Armchairs (B01): seat shell, box seat cushion and curved back roll. ----
  // Fabric after render 1: a heathered wool weave (Poly Wool Herringbone, Poly Haven, specks
  // removed) at 40 cm with short slubs along the weft, not the pale shared bouclé. Under
  // the house's warm light a cool grey reads as the render's taupe (measured against
  // renders 1 and 2: same mean colour within 2–4 levels and the same weave contrast).
  // The dining chairs (rooms/comedor.mjs) take the same fabric, as in renders 2 and 2a.
  const removedChairs=ctx.removeExported({material:'fabric',region:'salon',box:[[8.2,.2,-7.55],[9.2,1.0,-5.65]]});
  const weave=await upholstery(ctx,ctx.mats.fabric,{...ARMCHAIR_WEAVE,key:'chairs',pattern:{texture:leafJacquard(T),tile:.185,k:.49}});
  const outlines=['norte','sur'].map(side=>{
    const poly=part=>ctx.data.colliders.find(c=>c.name==='Butaca salon '+side+' '+part+' tapizado').poly;
    const frameBack=poly('respaldo');
    return {base:poly('base asiento'),seat:poly('asiento'),arc:frameBack.slice(4,-4),frameBack};
  });
  const [cloth,frame]=armchairParts(T,outlines,{deferBands:true});
  const chairMesh=new T.Mesh(cloth,weave);chairMesh.castShadow=true;chairMesh.receiveShadow=true;
  const chairGroup=new T.Group();chairGroup.name='salon:butacas';chairGroup.add(chairMesh);group.add(chairGroup);
  ctx.lightRuntimeObject(sofaGroup);ctx.lightRuntimeObject(chairGroup);
  // The shelved recess right after the armchairs, before the cove LEDs split below: the per-
  // vertex bake keys meshes by their order (vertex-light.mjs), and the split LED piece only
  // becomes runtime-lit after the viewer applies that bake, so anything after it would shift.
  await shelvedNiche(ctx);
  // The coffee table too (its block is vertex-lit): before the cove LEDs, for the same reason.
  await coffeeTable(ctx);

  // L01: one curtain from wall to wall across salon and dining (rooms/instalaciones.mjs).
  // ---- Cove lines (ronda 7): the shared LED material (emissive ×9) clips to a white
  // wire along the coves; in render 1 the strip is hidden and only its warm wash shows.
  // This room's lines glow amber, a few times the ceiling, not a burnt line.
  const leds=ctx.splitExported({material:'led',region:'salon',box:[[5.15,2.2,-8.75],[10.1,2.5,-3.66]]});
  for(const m of leds){m.material.emissive.set('#d3b798');m.material.emissiveIntensity=.36;m.material.color.set('#f3d6b0');}
  // ---- Painting (secondary): larger canvas over the plaster/oak junction, dark lines. ----
  const removedArt=ctx.removeExported({material:'art',region:'salon',box:[[5.15,.6,-7.7],[5.3,2.1,-6.7]]})
    +ctx.removeExported({material:'wood',region:'salon',box:[[5.18,.7,-7.6],[5.22,2.0,-6.78]]});
  group.add(await painting(T,ctx));
  chairFrames(ctx,frame);
  console.info(`[rooms/salon] painting replaced (${removedArt})`);
  console.info(`[rooms/salon] plinth ${removedPlinth}, leds ${leds.length}`);
  console.info(`[rooms/salon] sofa rebuilt (${removed} exported triangles), armchairs rebuilt (${removedChairs})`);
}
