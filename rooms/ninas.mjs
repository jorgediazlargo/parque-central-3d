import {paint,artTexture} from './arte.mjs?v=ea3764a72f';
// Room module: ninas. Owned by this room's builder; see rooms.mjs for ctx.
// Use ctx.THREE (never a second copy of three), ctx.group for new objects, and keep
// edits inside this room's zone (scripts/rooms/ninas.json).
import {tejido} from '../tejido.mjs?v=325531cedf';
import {construir,valor} from '../motor/construir.mjs?v=0d6cf5af10';
import DATOS from '../datos/ninas.json?v=5e51ebf1bc' with {type:'json'};
//
// Render 7 and B01. Each bed has its own cloth drop, pressure-inflated cushions,
// edge piping and vertex AO. See scripts/camas-ninas.py. The padded base and the
// wall are the plan's originals, the arch-shaped headboards aren't in B01.

// Measures and pieces in datos/ninas.json (parametros['rooms/ninas.mjs'], objetos): edit there and
// reload. Beds (B01 'Cama secundaria 1/2'): head at the east wall (HEAD_X), BED_L long towards -x,
// half width WH; HEAD_S 0: B01 has no headboard, the beds reach the wall. NIGHTSTANDS: B01 bedside
// drums [x, z, radius], the two 0,46 circles at plan (1042.16, 216.52) and (1042.16, 293.83), DRUM_H high.
const P=DATOS.parametros['rooms/ninas.mjs'];
const {ZONE,HEAD_X,BED_L,WH,BEDS,TOP,NIGHTSTANDS,DRUM_H,A7}=P;
const PIEZA=Object.fromEntries(DATOS.objetos.filter(o=>o.id.startsWith('ninas-')).map(o=>[o.id,o]));
// A piece of datos/ninas.json with its expressions (over P and `extra`) resolved, built by motor/construir.mjs.
function pieza(ctx,id,mats,extra={}){
  const v={...P,...extra},E=x=>valor(x,v),o={...PIEZA[id]};
  if(o.pos)o.pos=o.pos.map(E);
  if(o.perfil?.rrect)o.perfil={...o.perfil,rrect:o.perfil.rrect.map(E)};
  if(o.opciones)o.opciones=Object.fromEntries(Object.entries(o.opciones).map(([k,x])=>[k,E(x)]));
  // Materials: the house's (ctx.mats) and the room's own as 'local:<name>'.
  const all={...ctx.mats,...Object.fromEntries(Object.entries(mats).map(([k,m])=>['local:'+k,m]))};
  return construir(o,{THREE:ctx.THREE,mats:all,cloneMaterial:ctx.cloneMaterial,frentes:ctx.data?.fronts,vars:v});
}

// Soft occlusion on the floor (rug) round a rectangular footprint: half-size hx, hz
// (m), blurred over `soft` m outside it.
function rectShadow(THREE,x,z,hx,hz,soft,alpha){
  const R=soft*2.2,PX=200,wx=hx+R,wz=hz+R,c=document.createElement('canvas');
  c.width=Math.round(PX*2*wx);c.height=Math.round(PX*2*wz);const k=c.getContext('2d');
  k.filter=`blur(${Math.round(soft*PX/2)}px)`;k.fillStyle=`rgba(0,0,0,${alpha})`;
  k.fillRect(R*PX-.01*PX,R*PX-.01*PX,(2*hx+.02)*PX,(2*hz+.02)*PX);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(2*wx,2*wz),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false,color:'#1a120c'}));
  m.rotation.x=-Math.PI/2;m.position.set(x,.0135,z);m.renderOrder=1;return m;
}

const models={
  51: new URL('../assets/rooms/camas/ninas-51.glb?v=ad53c083fc',import.meta.url).href,
  67: new URL('../assets/rooms/camas/ninas-67.glb?v=287540740b',import.meta.url).href
};

export const modelURLs=Object.values(models);

// Sew a narrow cord along the turned-down cuff. At each UV row the cloth
// simulation exported both sides of the filled edge. Follow its upper surface.
function sewnEdge(T,geo){
  const {uv,position}=geo.attributes,rows=new Map();
  let end=-Infinity;
  for(let i=0;i<uv.count;i++)end=Math.max(end,uv.getX(i));
  for(let i=0;i<uv.count;i++){
    if(uv.getX(i)!==end)continue;
    const v=uv.getY(i),p=new T.Vector3().fromBufferAttribute(position,i);
    if(!rows.has(v)||p.y>rows.get(v).y)rows.set(v,p);
  }
  const path=[...rows.entries()].sort((a,b)=>a[0]-b[0]).map(([,p])=>p);
  const g=new T.TubeGeometry(new T.CatmullRomCurve3(path),path.length*2,.0014,6,false);
  return new T.Mesh(g,new T.MeshStandardMaterial({color:'#d6c6b7',roughness:.9}));
}

async function bed(ctx,{cz,seed},m){
  const {THREE}=ctx,group=new THREE.Group();
  group.add(pieza(ctx,'ninas-cama-zocalo',m,{cz}));
  group.add(pieza(ctx,'ninas-cama-colchon',m,{cz}));

  const {scene}=await ctx.loadModel(models[seed]);
  scene.name='Textiles · '+seed;
  // From bed coordinates (head to foot, y upwards) to the east wall.
  scene.rotation.y=Math.PI;
  scene.position.set(HEAD_X,TOP-.50,cz);
  const materials={duvet:m.duvet,cuff:m.cuff,cushion_sage:m.sage,cushion_sand:m.sand,
    cushion_sage_piping:m.sageSeam,cushion_sand_piping:m.sandSeam};
  scene.traverse(o=>{
    if(!o.isMesh)return;
    o.material=materials[o.name];
    // Let the lower piping compress into the mattress instead of balancing on
    // its two low corners. Move both halves and the cord together.
    if(o.name.startsWith('cushion_'))o.position.y-=o.name.startsWith('cushion_sage')?.018:.009;
  });
  scene.add(sewnEdge(THREE,scene.getObjectByName('cuff').geometry));
  group.add(scene);
  return group;
}

// Upholstered drum: flush on the floor, eased top edge and a lid seam 5 cm down.
function drum(THREE,x,z,r,mat){
  const H=DRUM_H,L=H-.055;   // lid seam
  const P=[[0,0],[r-.004,0],[r,.004],[r,L],[r-.0035,L+.0025],[r-.0035,L+.0075],[r,L+.01],[r,H-.014],[r-.002,H-.007],[r-.006,H-.0025],[r-.012,H-.0005],[r-.02,H],[0,H]];
  const g=new THREE.LatheGeometry(P.map(([a,b])=>new THREE.Vector2(a,b)),56);
  const uv=g.getAttribute('uv'),pos=g.getAttribute('position');
  for(let i=0;i<uv.count;i++){
    const y=pos.getY(i);
    if(y>H-.001||y<.001)uv.setXY(i,pos.getX(i)/.32,pos.getZ(i)/.32);
    else uv.setXY(i,uv.getX(i)*Math.PI*2*r/.32,y/.32);       // finer weave than the duvet
  }
  const m=new THREE.Mesh(g,mat);m.position.set(x,0,z);return m;
}

// Soft occlusion on the floor round a drum (the probes alone leave it floating).
function contactShadow(THREE,x,z,r){
  const R=r+.11,c=document.createElement('canvas');c.width=c.height=128;const k=c.getContext('2d');
  const gr=k.createRadialGradient(64,64,0,64,64,64),e=r/R;
  gr.addColorStop(0,'rgba(0,0,0,.55)');gr.addColorStop(e*.98,'rgba(0,0,0,.55)');gr.addColorStop(Math.min(1,e+.06),'rgba(0,0,0,.28)');
  gr.addColorStop(Math.min(1,e+.25),'rgba(0,0,0,.08)');gr.addColorStop(1,'rgba(0,0,0,0)');
  k.fillStyle=gr;k.fillRect(0,0,128,128);
  const tex=new THREE.CanvasTexture(c);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(2*R,2*R),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,color:'#1a120c'}));
  m.rotation.x=-Math.PI/2;m.position.set(x,.0135,z);m.renderOrder=1;return m;
}

// Oak-framed print with a cream mount: an elephant on a crescent moon among clouds,
// drawn on a canvas (render 7). Hung on the east wall (x 18.432).
let picture;
const printWidth=.48,printHeight=.68;
export function preloadArt(){picture??=paint('ninas',printWidth,printHeight);}
async function print(ctx){
  // Raised 12 cm over the F05 bedside wall light (1,20-1,37).
  const {THREE}=ctx,W=printWidth,H=printHeight,Z=-7.836,Y=1.83,X=18.432,g=new THREE.Group();g.name='ninas:cuadro';
  preloadArt();
  const tex=await artTexture(THREE,picture);
  const paper=new THREE.Mesh(new THREE.PlaneGeometry(W-.04,H-.04),new THREE.MeshStandardMaterial({map:tex,roughness:.9}));
  paper.rotation.y=-Math.PI/2;paper.position.set(X-.012,Y,Z);g.add(paper);
  const oak=ctx.cloneMaterial(ctx.mats.wood),f=.02,d=.025;
  for(const [w,h,y,z] of [[W,f,Y+H/2-f/2,Z],[W,f,Y-H/2+f/2,Z],[f,H-2*f,Y,Z-W/2+f/2],[f,H-2*f,Y,Z+W/2-f/2]]){
    const bar=new THREE.Mesh(new THREE.BoxGeometry(d,h,w),oak);bar.position.set(X-d/2,y,z);g.add(bar);
  }
  // Glazing over the print: the house glass (4 % a face, room reflections).
  const glass=new THREE.Mesh(new THREE.PlaneGeometry(W-2*f+.004,H-2*f+.004),ctx.cloneMaterial(ctx.mats.glass));
  glass.rotation.y=-Math.PI/2;glass.position.set(X-.021,Y,Z);g.add(glass);
  // Faint diagonal sheen of the window on the glass.
  const sc=document.createElement('canvas');sc.width=64;sc.height=128;const sk=sc.getContext('2d');
  const sg=sk.createLinearGradient(0,0,64,128);
  for(const [t,a] of [[0,0],[.30,0],[.38,.10],[.46,.03],[.55,.07],[.62,0],[1,0]])sg.addColorStop(t,`rgba(255,250,240,${a})`);
  sk.fillStyle=sg;sk.fillRect(0,0,64,128);
  const sheen=new THREE.Mesh(new THREE.PlaneGeometry(W-2*f,H-2*f),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(sc),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:.5}));
  sheen.rotation.y=-Math.PI/2;sheen.position.set(X-.0215,Y,Z);g.add(sheen);
  // Soft shadow of the frame on the wall, a little below it.
  const wc=document.createElement('canvas');wc.width=96;wc.height=128;const wk=wc.getContext('2d');
  wk.filter='blur(5px)';wk.fillStyle='rgba(0,0,0,.42)';wk.fillRect(12,14,72,104);
  const shade=new THREE.Mesh(new THREE.PlaneGeometry(W*1.25,H*1.2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(wc),transparent:true,depthWrite:false,color:'#2a1d12'}));
  shade.rotation.y=-Math.PI/2;shade.position.set(X-.001,Y-.014,Z+.004);g.add(shade);
  return g;
}

// A7 (G09, 'A7 Armario dormitorio secundario'): render 7 rules here, not the plan's oak
// veneer (owner, 1/12/2026). The carcass and its three leaves (fronts 42, 43: the pair
// over the hanging module; 48: the shelves) become satin sage lacquer (app.js 'lacquer',
// girls' room tint), each leaf a shaker door (6,5 cm stiles and rails standing 6 mm proud,
// a mid rail low down at 0,84) with a 40 cm oak bar pull on its free edge centred at 1,05
// instead of the Formani pull. Front ids from house.json (proyecto.py build order); the
// frames and pulls carry them, so fronts.mjs swings them with their leaves. A7.box: the carcass;
// the leaves, frames and pulls: object 'ninas-armario-a7' (a `frente`) in datos/ninas.json.

function wardrobe(ctx){
  const {THREE,data,mats,staticMeshes}=ctx;
  // Formani pulls of the three leaves (bronze, 15 cm at 1,00).
  ctx.removeExported({material:'bronze',box:[[16.81,.90,-5.60],[18.44,1.10,-5.525]]});
  // Oak carcass and leaves -> lacquer, keeping their baked light where they have it.
  const pieces=ctx.splitExported({material:'wood',box:A7.box});
  for(const piece of pieces){
    const baked=piece.geometry.getAttribute('uv1')&&ctx.lightmap?.material;
    piece.material=ctx.cloneMaterial(baked?ctx.lightmap.material(mats.lacquer,'lacquer',piece.userData.exported.region):mats.lacquer);
    piece.userData.exported={...piece.userData.exported,material:'lacquer'};
  }
  // The pulls' oak is cloned before the frames' lacquer (as the meshes were built here before).
  const {children:[pulls,frames]}=pieza(ctx,'ninas-armario-a7',{});
  const out=[frames,pulls];
  for(const mesh of out){ctx.group.add(mesh);ctx.lightRuntimeObject(mesh);staticMeshes.push(mesh);}
  return {pieces:pieces.length,meshes:out};
}

export async function apply(ctx){
  const {THREE}=ctx;
  wardrobe(ctx);

  // Exported mattress cloth, pillow and round cushions of both beds.
  ctx.removeExported({material:['linen','sage'],box:ZONE});
  ctx.removeExported({material:'fabric',box:[[17.70,.40,-9.1],[18.25,1.0,-6.5]]});

  // Unrolled cloth UVs are in 60 cm lengths, consistent across the two beds.
  const cloth=(color,tipo='sabana',ao=true)=>tejido(ctx,new THREE.MeshPhysicalMaterial({
    color,roughness:.92,sheen:.32,sheenRoughness:.65,vertexColors:ao,
    sheenColor:new THREE.Color(color).lerp(new THREE.Color('#ffffff'),.3),side:THREE.DoubleSide
  }),tipo,.6);
  const [duvet,cuff,sheet,sage,sand]=await Promise.all([
    cloth('#eee5db'),cloth('#f6f0e5'),cloth('#ebe3d8','sabana',false),
    cloth('#bec4a8','tapiz'),cloth('#dfbe99','tapiz')
  ]);
  const m={duvet,cuff,sheet,sage,sand,
    sageSeam:new THREE.MeshPhysicalMaterial({color:'#adb294',roughness:1,sheen:.2,vertexColors:true}),
    sandSeam:new THREE.MeshPhysicalMaterial({color:'#bd9e82',roughness:1,sheen:.2,vertexColors:true}),
    plinth:new THREE.MeshStandardMaterial({color:'#4a4239',roughness:.95})
  };
  const beds=new THREE.Group();beds.name='ninas:camas';
  beds.add(...await Promise.all(BEDS.map(b=>bed(ctx,b,m))));
  beds.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  ctx.group.add(beds);ctx.lightRuntimeObject(beds);
  beds.traverse(o=>{if(o.isMesh)ctx.staticMeshes.push(o);});
  // Contact shade on the rug round each base.
  const bedShadows=new THREE.Group();bedShadows.name='ninas:sombras-camas';
  for(const {cz} of BEDS)bedShadows.add(rectShadow(THREE,HEAD_X-BED_L/2,cz,BED_L/2,WH,.07,.5));
  ctx.group.add(bedShadows);

  // Bedside drums (B01 'Mesilla dormitorio secundario' and '... inferior'): the B01
  // 0,46 circles, 45 cm high, standing on the floor in greige linen with a lid seam and
  // a soft contact shadow; they replace the exported wooden cylinders.
  ctx.removeExported({material:'wood',box:[[17.85,0,-8.10],[18.43,.6,-7.55]]});
  ctx.removeExported({material:'wood',box:[[17.85,0,-6.6],[18.43,.6,-6.05]]});
  const drums=new THREE.Group();drums.name='ninas:mesillas';
  const drumMat=await tejido(ctx,new THREE.MeshPhysicalMaterial({color:'#c9b9a6',roughness:.95,sheen:.25,sheenRoughness:.7,sheenColor:'#efe4d6'}),'tapiz',.32);
  for(const [x,z,r] of NIGHTSTANDS)drums.add(drum(THREE,x,z,r,drumMat));
  ctx.group.add(drums);ctx.lightRuntimeObject(drums);
  const shadows=new THREE.Group();shadows.name='ninas:sombras';
  for(const [x,z,r] of NIGHTSTANDS)shadows.add(contactShadow(THREE,x,z,r));
  ctx.group.add(shadows);

  // Upholstered bed bases in the light greige linen of render 7, a step darker
  // than the duvet so the drop reads against them.
  for(const piece of ctx.splitExported({material:'fabric',box:[[16.3,.05,-9.1],[18.45,.32,-6.55]]})){
    piece.material=await tejido(ctx,piece.material,'tapiz',1);
    piece.material.color.set('#b5a796');
  }

  // Framed nursery print centred between the two beds, clear of the F05 fixtures.
  const art=await print(ctx);ctx.group.add(art);ctx.lightRuntimeObject(art);

}
