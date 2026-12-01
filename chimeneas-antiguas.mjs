// The fireplaces tried before the current one (chimenea.mjs, «baja»), brought back to the «Salón»
// menu on 1/12/2026 (Jorge: «recupera todas las opciones de la chimenea»). This is chimenea.mjs as
// it stood at 6333990 (16/11/2026: larga, corta and the low one flush with the column), with the
// variants that came before or after it as flags:
//   ancha       7b00672 (14/11): the first block of render 2a, 75 cm thick (9,85-10,60), a stone bench
//               44 cm past its north end, fire -7,56/-6,88 and a 27 cm log niche west of the column;
//   largaBanco  1dcd55d (#27): the long one at the column's width, the bench still past its end;
//   larga       8bc2f24 (#28) to 6333990: the same, the plinth only as long as the block;
//   corta       70e0a23 (#29): the column doubled, fire with three glass panes;
//   cortaAbierta 7b6573c (18/11): the short one with no glass and no corner posts;
//   baja1       a0823da (#31): the short one's fire half, 1,05 m, glazed, on the stone plinth;
//   baja2       6333990 (#32): the same height, flush with the column and in its finish, open.
// Below, the comment of that version as it was.
//
// Salón con chimenea (menu option, off by default = the plan): the owner's variant of
// 14/11/2026, after the studio's render «2a. Comedor con chimenea». Not in the proyecto
// de ejecución: B01 keeps the bare structural column (10,13-10,57 x -6,71/-6,17).
//
// The column grows into a lime-plaster block from the floor to the ceiling, 1,70 m along
// the salón-comedor line and as thick as the column plus its plaster (44,6 cm, Jorge 15/11/2026),
// standing on a low pale-stone plinth as long as the block (Jorge 15/11/2026: no bench past it). At
// 40-98 cm a band in black steel holds, as in 2a, a three-sided glass gas fireplace (front
// to the salón, back to the comedor and the side, so it is seen through) and a log store
// open to both rooms, split by a steel pier.
// Mirrored against the render: the fire cannot pass through the structural column, which
// sits in the block's south half and fills its whole thickness, so the fire takes the north
// end (by the windows), and the logs the 31 cm between the fire and
// the column. The south end stays 1,15 m clear of the wall for the way between salón and
// comedor.
//
// «Chimenea baja» (Jorge 15-16/11/2026): the fire is not real (LED and vapour), so it can
// stand on its own: the short one's northern half only, 1,05 m high (a 7 cm cap over the
// fire band), against the bare structural column, which stays as in the plan. It is
// exactly the column's section and finish: its faces are the column's own baked plaster
// (same materials, light read from the column face each one continues), open on three
// sides with no glass, no frame and no stone plinth.
// «Chimenea corta» (Jorge 15/11/2026): as if the column were doubled, not stretched: the
// column plus a copy of itself to the north (1,08 m), the fire in the new half and no log
// store (no room for it beside the fire).
//
// Runtime geometry, lit by the room probes like the furniture (lightObject); nothing is
// baked, so the bake still sees the bare column: the floor carries no baked shadow of the
// block (a soft contact decal stands in) and the flames light nothing (they glow through
// bloom). Hidden until the option is on; it then also blocks the way (polys, physics).
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';

// World metres (x east, y up, z south). The column is 10.129-10.567 x -6.71/-6.17; the
// block wraps it in 4 mm of plaster, so the bake never shows through.
const BX0=10.125,BX1=10.571;
const COLUMN={x0:10.129,x1:10.567,z0:-6.71,z1:-6.17};
const BAND={y0:.40,y1:.98};                                 // fire and logs opening
const STEEL=.012;                                           // lining thickness
export const VARIANTS={
  // 7b00672: 75 cm block, bench past the north end, niche west of the column with a back and the column cased.
  ancha:{Z0:-7.60,Z1:-5.90,X:[9.85,10.60],PLINTH:{x0:9.82,x1:10.63,z0:-8.04},FIRE:{z0:-7.56,z1:-6.88},PIER:{z0:-6.88,z1:-6.74},LOGS:{z0:-6.74,z1:-5.98,x1:10.12},WIDE:true},
  // 1dcd55d: the long one with the bench 44 cm past the block.
  largaBanco:{Z0:-7.60,Z1:-5.90,PLINTH:{z0:-8.04},FIRE:{z0:-7.56,z1:-7.10},PIER:{z0:-7.10,z1:-7.04},LOGS:{z0:-7.04,z1:-6.73}},
  // Block z -7.60/-5.90; fire, pier and a through log niche north of the column (-6.71).
  larga:{Z0:-7.60,Z1:-5.90,FIRE:{z0:-7.56,z1:-7.10},PIER:{z0:-7.10,z1:-7.04},LOGS:{z0:-7.04,z1:-6.73}},
  // The column twice (2 x 0,54 m) + plaster: fire in the northern copy, plaster jamb before the column.
  corta:{Z0:-7.254,Z1:-6.166,FIRE:{z0:-7.214,z1:-6.754},PIER:null,LOGS:null},
  // 7b6573c: the short one open on three sides, no glass and no corner posts.
  cortaAbierta:{Z0:-7.254,Z1:-6.166,FIRE:{z0:-7.214,z1:-6.754},PIER:null,LOGS:null,OPEN:true},
  // a0823da: the short one's fire half, capped at 1,05 m, as built like the others (plinth, glass).
  baja1:{Z0:-7.254,Z1:-6.71,FIRE:{z0:-7.214,z1:-6.754},PIER:null,LOGS:null,TOP:1.05},
  // 6333990: the short one's fire half, to the column's north face, capped at 1,05 m.
  baja2:{Z0:-7.254,Z1:-6.71,FIRE:{z0:-7.214,z1:-6.754},PIER:null,LOGS:null,TOP:1.05,AS_COLUMN:true},
};

export function createChimeneaAntigua(THREE,{scene,staticMeshes,lightObject,lighting,plaster,plasterNormal},variant='larga'){
  const {Z0,Z1,FIRE,PIER,LOGS,TOP,AS_COLUMN,X,OPEN,WIDE}=VARIANTS[variant];
  const [X0,X1]=X||(AS_COLUMN?[COLUMN.x0,COLUMN.x1]:[BX0,BX1]);
  // Plinth, the block's length (or a bench past it); the column-like one stands on the floor like the column.
  const PLINTH=AS_COLUMN?{x0:X0,x1:X1,z0:Z0,z1:Z1,y:0}:{x0:10.10,x1:10.60,z0:Z0,z1:Z1,y:.40,...VARIANTS[variant].PLINTH};
  const IN=AS_COLUMN?-.003:.004;                                // steel 3 mm inside the column-like block, 4 mm proud on the others
  const BACK=LOGS?LOGS.z1:FIRE.z1;                              // south end of the steel band
  const group=new THREE.Group();group.name='Salón con chimenea '+variant;
  const NX=LOGS?.x1??X1;                                        // the log niche's east end (ancha: before the column)
  // Ceiling over the block (D02 says 2,55 in the salón; the cove sits by the walls).
  let ceiling=2.55;
  {
    const rc=new THREE.Raycaster(new THREE.Vector3((X0+X1)/2,1.4,(Z0+Z1)/2),new THREE.Vector3(0,1,0),0,3);
    const hit=rc.intersectObjects(staticMeshes.filter(m=>m.visible),false).find(h=>h.distance>.5);
    if(hit&&hit.point.y>2.1&&hit.point.y<2.8)ceiling=hit.point.y;
  }

  // Boxes with metric UVs (u, v in metres on every face), so the plaster keeps its scale.
  const box=(x0,x1,y0,y1,z0,z1)=>{
    const g=new THREE.BoxGeometry(x1-x0,y1-y0,z1-z0);
    const p=g.getAttribute('position'),n=g.getAttribute('normal'),uv=g.getAttribute('uv');
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)+(x0+x1)/2,y=p.getY(i)+(y0+y1)/2,z=p.getZ(i)+(z0+z1)/2;
      const ax=Math.abs(n.getX(i)),ay=Math.abs(n.getY(i));
      uv.setXY(i,ax>.5?z:x,ay>.5?z:y);
    }
    g.translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);
    return g;
  };
  const lists={plaster:[],stone:[],steel:[],glass:[],char:[],bark:[],ends:[],decal:[]};

  // ---- Lime-plaster block: everything but the band, plus jambs at the south end. ----
  if(AS_COLUMN)group.add(...columnFaces(THREE,staticMeshes,{x0:X0,x1:X1,z0:Z0,z1:Z1,top:TOP,band:BAND,back:BACK}));
  else{
    lists.plaster.push(box(X0,X1,BAND.y1,TOP??ceiling-.002,Z0,Z1));
    lists.plaster.push(box(X0,X1,BAND.y0,BAND.y1,BACK,Z1));             // south of the band (column)
    if(WIDE)lists.plaster.push(box(NX,X1,BAND.y0,BAND.y1,PIER.z1,LOGS.z1)); // casing of the column
    // ---- Pale stone plinth. ----
    lists.stone.push(box(PLINTH.x0,PLINTH.x1,0,PLINTH.y,PLINTH.z0,PLINTH.z1));
  }

  // ---- Black steel: soffit, pier, the log niche lining, the fire's bed and lintel. ----
  lists.steel.push(box(X0-IN,X1+IN,BAND.y1-STEEL,BAND.y1,Z0-IN,BACK)); // soffit/lintel
  if(PIER)lists.steel.push(box(X0-.004,X1+.004,BAND.y0,BAND.y1,PIER.z0,PIER.z1)); // pier
  if(LOGS){
    lists.steel.push(box(X0,NX,BAND.y0,BAND.y0+STEEL,PIER.z1,LOGS.z1));       // niche floor
    if(WIDE)lists.steel.push(box(NX-STEEL,NX,BAND.y0,BAND.y1,PIER.z1,LOGS.z1)); // niche back (ancha)
    lists.steel.push(box(X0,NX,BAND.y0,BAND.y1,LOGS.z1-STEEL,LOGS.z1));       // niche side (no back: open to both rooms)
  }else lists.steel.push(box(X0,X1,BAND.y0,BAND.y1,FIRE.z1-STEEL,FIRE.z1)); // back of the firebox
  lists.steel.push(box(X0-IN,X1+IN,BAND.y0,BAND.y0+.07,Z0-IN,FIRE.z1));   // fire bed and front rail
  if(!AS_COLUMN&&!OPEN){
    // Corner posts of the glass box (slim), so the three panes read as one firebox.
    for(const x of [X0-.004,X1-.012])lists.steel.push(box(x,x+.016,BAND.y0+.07,BAND.y1,Z0-.004,Z0+.012));
    // ---- Glass: west, east and north panes. ----
    const gy0=BAND.y0+.07,gy1=BAND.y1-STEEL;
    lists.glass.push(box(X0-.003,X0+.003,gy0,gy1,Z0+.012,FIRE.z1));
    lists.glass.push(box(X1-.003,X1+.003,gy0,gy1,Z0+.012,FIRE.z1));
    lists.glass.push(box(X0+.012,X1-.012,gy0,gy1,Z0-.003,Z0+.003));
  }

  // ---- Ceramic logs on the burner (char) and the stacked logs of the niche. ----
  const cyl=(r,len,axis,cx,cy,cz,seg=14)=>{
    const g=new THREE.CylinderGeometry(r,r*.94,len,seg,1,false);
    if(axis==='x')g.rotateZ(Math.PI/2);else if(axis==='z')g.rotateX(Math.PI/2);
    g.translate(cx,cy,cz);return g;
  };
  const fx=(X0+X1)/2,fz=(FIRE.z0+FIRE.z1)/2,bed=BAND.y0+.07;
  const CH=WIDE?[.52,.48,.42,.40]:[.38,.35,.30,.26];             // the wide fire had longer ceramic logs
  lists.char.push(cyl(.034,CH[0],'z',fx-.07,bed+.03,fz+.01));
  lists.char.push(cyl(.031,CH[1],'z',fx+.08,bed+.03,fz-.02));
  {const g=cyl(.029,CH[2],'x',fx,bed+.075,fz);g.rotateY(0);lists.char.push(g);}
  {const g=new THREE.CylinderGeometry(.027,.025,CH[3],12);g.rotateZ(Math.PI/2);g.rotateY(.55);g.translate(fx,bed+.07,fz+.08);lists.char.push(g);}

  // Logs: rows packed like render 2a, through the block, ends to the salón and the comedor;
  // slight jitter in size and depth.
  let seed=7;const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647);
  const nz0=LOGS?LOGS.z0+.006:0,nz1=LOGS?LOGS.z1-STEEL-.004:0,ny0=BAND.y0+STEEL,top=BAND.y1-STEEL-.03;
  const r0=.052,dz=r0*2.02,dy=r0*1.75;
  for(let row=0;LOGS;row++){
    const y=ny0+r0+row*dy;if(y+r0>top)break;
    const off=row%2?r0:0,count=Math.floor((nz1-nz0-off)/dz);
    const z0=nz0+off+(nz1-nz0-off-count*dz)/2;
    for(let k=0;k<count;k++){
      const r=r0*(.88+.12*rnd()),len=WIDE?.25-.03*rnd():X1-X0-.03-.03*rnd(),x=WIDE?X0+.01+len/2+.012*rnd():(X0+X1)/2+.012*(rnd()-.5);
      const g=new THREE.CylinderGeometry(r,r,len,13,1,false);g.rotateZ(Math.PI/2);g.rotateX(rnd()*Math.PI);
      g.translate(x,y,z0+dz/2+k*dz);
      // groups: 0 side (bark), 1 and 2 caps (cut ends)
      const side=g.clone();side.clearGroups();
      const idx=g.index.array,first=g.groups[0];
      side.setIndex(Array.from(idx.slice(first.start,first.start+first.count)));
      const ends=g.clone();ends.clearGroups();
      ends.setIndex(Array.from(idx.slice(g.groups[1].start)));
      // Each log its own tone: seasoned oak and ash, a few darker.
      const tone=rnd()<.18?.62+.12*rnd():.82+.2*rnd(),warm=.96+.06*rnd();
      for(const part of [side,ends]){const n=part.getAttribute('position').count,c=new Float32Array(n*3);
        for(let i=0;i<n;i++){c[i*3]=tone*warm;c[i*3+1]=tone;c[i*3+2]=tone*(2-warm);}part.setAttribute('color',new THREE.BufferAttribute(c,3));}
      lists.bark.push(side);lists.ends.push(ends);
    }
  }

  // ---- Contact shadow round the plinth (the bake never saw it). ----
  {
    const pad=.16,w=PLINTH.x1-PLINTH.x0+2*pad,d=PLINTH.z1-PLINTH.z0+2*pad;
    const g=new THREE.PlaneGeometry(w,d);g.rotateX(-Math.PI/2);
    g.translate((PLINTH.x0+PLINTH.x1)/2,.0025,(PLINTH.z0+PLINTH.z1)/2);lists.decal.push(g);
  }

  // ---- Materials. ----
  const plasterMat=new THREE.MeshStandardMaterial({color:'#ddd3c6',roughness:.9,map:plaster||null,normalMap:plasterNormal||null});
  // plaster.webp is a detail tile centred on mid-grey (the walls' shader doubles it), 0,75 m a tile.
  if(plaster){plasterMat.map=plaster.clone();plasterMat.map.repeat.set(1/.75,1/.75);plasterMat.map.needsUpdate=true;
    plasterMat.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
      '#ifdef USE_MAP\n  diffuseColor.rgb*=1.0+(texture2D(map,vMapUv).rgb*1.9922-1.0)*.8;\n#endif');};
    plasterMat.customProgramCacheKey=()=>'chimenea-plaster';}
  if(plasterNormal){plasterMat.normalMap=plasterNormal.clone();plasterMat.normalMap.repeat.set(1/.75,1/.75);plasterMat.normalMap.needsUpdate=true;plasterMat.normalScale.set(.6,.6);}
  const mats={
    plaster:plasterMat,
    stone:new THREE.MeshStandardMaterial({color:'#e4dacb',roughness:.72,normalMap:plasterNormal||null,normalScale:new THREE.Vector2(.25,.25)}),
    steel:new THREE.MeshStandardMaterial({color:'#1b1a18',roughness:.55,metalness:.35}),
    glass:new THREE.MeshStandardMaterial({color:'#0e0d0c',roughness:.04,metalness:0,transparent:true,opacity:.16,depthWrite:false}),
    char:new THREE.MeshStandardMaterial({color:'#2b2723',roughness:.95,emissive:'#ff4a12',emissiveIntensity:.05}),
    bark:new THREE.MeshStandardMaterial({color:'#6a5a4a',roughness:.92,vertexColors:true}),
    ends:new THREE.MeshStandardMaterial({color:'#b59e84',roughness:.88,vertexColors:true}),
    decal:new THREE.MeshBasicMaterial({map:shadowTexture(THREE),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),
  };
  for(const [key,list] of Object.entries(lists)){
    if(!list.length)continue;
    const mesh=new THREE.Mesh(mergeGeometries(list.map(g=>g.index?g.toNonIndexed():g).map(g=>{for(const k of Object.keys(g.attributes))if(!['position','normal','uv','color'].includes(k))g.deleteAttribute(k);return g;})),mats[key]);
    mesh.name='chimenea:'+key;
    mesh.castShadow=!['glass','decal'].includes(key);mesh.receiveShadow=key!=='decal';
    if(key==='glass')mesh.renderOrder=2;
    if(key!=='decal')lightObject(mesh,lighting);
    group.add(mesh);
  }

  // ---- Flames: crossed animated quads (additive), and a warm glow on the bed. ----
  const flame=new THREE.ShaderMaterial({
    uniforms:{time:{value:0}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
    vertexShader:'varying vec2 vUv;varying float vSeed;attribute float seed;void main(){vUv=uv;vSeed=seed;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:`uniform float time;varying vec2 vUv;varying float vSeed;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){
        vec2 uv=vUv;float t=time*1.7+vSeed*13.0;
        float turb=n(vec2(uv.x*5.0+vSeed*7.0,uv.y*3.0-t*2.2))*.6+n(vec2(uv.x*11.0,uv.y*7.0-t*3.5))*.4;
        float x=abs(uv.x-.5+(turb-.5)*.22*uv.y)*2.0;
        float tongue=(1.0-uv.y*(1.0+.45*sin(t*1.3+vSeed*4.0)*(.6+.4*turb)))-x*x*2.2;
        float body=smoothstep(0.0,.6,tongue)*smoothstep(0.0,.12,uv.y);
        body*=.75+.5*turb;
        vec3 hot=vec3(1.0,.86,.55),warm=vec3(1.0,.45,.10),deep=vec3(.55,.10,.02);
        vec3 c=mix(deep,warm,smoothstep(.05,.45,body));c=mix(c,hot,smoothstep(.55,.95,body)*(1.0-uv.y));
        gl_FragColor=vec4(c*body*1.7,1.0);
      }`
  });
  {
    const quads=[];let s=0;
    const W=.22,H=.27;
    for(const [ox,oz,turn,scale] of WIDE?[[-.04,-.18,.3,.9],[.04,-.08,-.25,1],[-.03,.02,.15,1.15],[.05,.1,-.4,.95],[-.04,.19,.2,.85],[.02,-.13,1.4,.8],[0,.06,1.7,.9],[.06,-.02,.7,.75],[-.06,.12,-.8,.8],[0,-.23,1.2,.6]]:[[-.04,-.13,.3,.9],[.04,-.06,-.25,1],[-.03,.01,.15,1.15],[.05,.07,-.4,.95],[-.04,.13,.2,.85],[.02,-.09,1.4,.8],[0,.04,1.7,.9],[.06,-.01,.7,.75],[-.06,.09,-.8,.8],[0,-.16,1.2,.6]]){
      const q=new THREE.PlaneGeometry(W*scale,H*scale);q.translate(0,H*scale/2,0);q.rotateY(turn);
      q.translate(fx+ox,bed+.02,fz+oz);
      q.setAttribute('seed',new THREE.BufferAttribute(new Float32Array(4).fill(s++*.37),1));
      quads.push(q);
    }
    const mesh=new THREE.Mesh(mergeGeometries(quads),flame);mesh.name='chimenea:llamas';mesh.renderOrder=1;mesh.frustumCulled=false;
    group.add(mesh);
    const ember=new THREE.Mesh(new THREE.PlaneGeometry(X1-X0-.08,FIRE.z1-FIRE.z0-.10).rotateX(-Math.PI/2).translate(fx,bed+.002,fz),
      new THREE.MeshBasicMaterial({color:'#ff7a30',map:emberTexture(THREE),transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false}));
    ember.name='chimenea:brasas';group.add(ember);
  }

  scene.add(group);
  // Collision footprint (block and plinth), as physics polygons [x, z].
  const rect=(x0,x1,z0,z1)=>[[x0,z0],[x1,z0],[x1,z1],[x0,z1]];
  const polys=[...(PLINTH.y?[rect(PLINTH.x0,PLINTH.x1,PLINTH.z0,PLINTH.z1)]:[]),rect(X0,X1,Z0,Z1)];
  const state={on:false,polys,group,
    set(on){state.on=on;group.visible=on;},
    tick(t){flame.uniforms.time.value=t;const f=.9+.1*Math.sin(t*7.3)*Math.sin(t*3.1);mats.char.emissiveIntensity=.06*f;}};
  state.set(false);
  return state;
}

// The column-like block's plaster: west, east and north faces and the top of the cap, each
// with the material of the column face it continues and that face's baked light (its
// lightmap UVs, read at the matching point of the column: same height, z or x mapped
// across), so block and column are one finish in every light. The column is split in
// two exported regions at x 10,18 (salón and shared walls).
function columnFaces(THREE,staticMeshes,{x0,x1,z0,z1,top,band,back}){
  const C=COLUMN,eps=.002;
  // Column triangles per face: west (x0, normal -x), east (x1, +x), north (z0, -z).
  const faces={west:[],east:[],north:[]};
  for(const mesh of staticMeshes){
    if(mesh.userData.exported?.material!=='wall')continue;
    const g=mesh.geometry,p=g.getAttribute('position'),n=g.getAttribute('normal'),l=g.getAttribute('uv1');
    if(!l)continue;
    const count=g.index?g.index.count:p.count;
    for(let i=0;i<count;i+=3){
      const v=[0,1,2].map(k=>g.index?g.index.getX(i+k):i+k);
      const P=v.map(k=>[p.getX(k),p.getY(k),p.getZ(k)]),L=v.map(k=>[l.getX(k),l.getY(k)]),nx=n.getX(v[0]),nz=n.getZ(v[0]);
      const inZ=P.every(q=>q[2]>=C.z0-eps&&q[2]<=C.z1+eps),inX=P.every(q=>q[0]>=C.x0-eps&&q[0]<=C.x1+eps);
      if(nx<-.9&&inZ&&P.every(q=>Math.abs(q[0]-C.x0)<eps))faces.west.push({mesh,uv:P.map(q=>[-q[2],q[1]]),L});
      else if(nx>.9&&inZ&&P.every(q=>Math.abs(q[0]-C.x1)<eps))faces.east.push({mesh,uv:P.map(q=>[-q[2],q[1]]),L});
      else if(nz<-.9&&inX&&P.every(q=>Math.abs(q[2]-C.z0)<eps))faces.north.push({mesh,uv:P.map(q=>[q[0],q[1]]),L});
    }
  }
  // (mesh, lightmap UV) at a point (a, b) of a column face, in that face's (u, v) plane.
  const at=(face,a,b)=>{
    let best=null;
    for(const t of faces[face]){
      const [p,q,r]=t.uv,d=(q[0]-p[0])*(r[1]-p[1])-(r[0]-p[0])*(q[1]-p[1]);if(Math.abs(d)<1e-9)continue;
      const w1=((a-p[0])*(r[1]-p[1])-(r[0]-p[0])*(b-p[1]))/d,w2=((q[0]-p[0])*(b-p[1])-(a-p[0])*(q[1]-p[1]))/d,w0=1-w1-w2;
      const worst=Math.min(w0,w1,w2);
      if(!best||worst>best.worst)best={worst,mesh:t.mesh,uv:[0,1].map(k=>w0*t.L[0][k]+w1*t.L[1][k]+w2*t.L[2][k])};
      if(worst>=-1e-6)break;
    }
    if(!best)throw Error('Columna sin luz horneada');
    return best;
  };
  const mz=z=>C.z0+.002+(z-z0)/(z1-z0)*(C.z1-C.z0-.004);             // block z -> column z
  // The column's north face has a lightmap seam at 1,016 m: the cap reads its light just below.
  const SPLIT=10.18,NORTH_MAX=.95,clampY=y=>Math.min(Math.max(y,.002),2.5);
  const quads=new Map();                                             // material -> triangles
  // A rectangle: corners (world), normal, the column face and its (a, b) for each corner.
  const quad=(corners,normal,face,ab)=>{
    const looks=ab.map(([a,b])=>at(face,a,b));
    // The middle decides the material (a quad never crosses the region split).
    const mid=at(face,(ab[0][0]+ab[2][0])/2,(ab[0][1]+ab[2][1])/2).mesh.material;
    if(!quads.has(mid))quads.set(mid,[]);
    const list=quads.get(mid),uvOf=c=>Math.abs(normal[0])>.5?[-c[2],c[1]]:Math.abs(normal[1])>.5?[c[0],-c[2]]:[c[0],c[1]];
    for(const k of [0,1,2,0,2,3])list.push({p:corners[k],n:normal,uv:uvOf(corners[k]),l:looks[k].uv});
  };
  const side=(x,face,normal,ya,yb,za,zb)=>{
    const c=normal[0]<0?[[x,ya,za],[x,ya,zb],[x,yb,zb],[x,yb,za]]:[[x,ya,zb],[x,ya,za],[x,yb,za],[x,yb,zb]];  // counter-clockwise from outside
    quad(c,normal,face,c.map(q=>[-mz(q[2]),clampY(q[1])]));
  };
  for(const [x,face,normal] of [[x0,'west',[-1,0,0]],[x1,'east',[1,0,0]]]){
    side(x,face,normal,0,band.y0,z0,z1);                             // under the fire
    side(x,face,normal,band.y1,top,z0,z1);                           // the cap
    side(x,face,normal,band.y0,band.y1,back,z1);                     // jamb against the column
  }
  // North face and top: one piece, lit like the shared part of the column's north face (its
  // salón strip, x < 10,18, is two texels wide: read at its edge it frays into dots).
  const nx=x=>Math.max(x,SPLIT+.03);
  {
    const [xa,xb]=[x0,x1];
    for(const [ya,yb] of [[0,band.y0],[band.y1,top]]){
      const c=[[xb,ya,z0],[xa,ya,z0],[xa,yb,z0],[xb,yb,z0]];
      quad(c,[0,0,-1],'north',c.map(q=>[nx(q[0]),Math.min(clampY(q[1]),NORTH_MAX)]));
    }
    // The cap's top takes the light of the column's north face just under its height.
    const c=[[xa,top,z0],[xa,top,z1],[xb,top,z1],[xb,top,z0]];
    quad(c,[0,1,0],'north',c.map(q=>[nx(q[0]),NORTH_MAX]));
  }
  return [...quads].map(([material,list])=>{
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(list.flatMap(v=>v.p),3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(list.flatMap(v=>v.n),3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(list.flatMap(v=>v.uv),2));
    g.setAttribute('uv1',new THREE.Float32BufferAttribute(list.flatMap(v=>v.l),2));
    const mesh=new THREE.Mesh(g,material);mesh.name='chimenea:columna';mesh.castShadow=mesh.receiveShadow=true;
    return mesh;
  });
}

// Soft rectangular contact shadow (alpha falls off within the padding).
function shadowTexture(THREE){
  const s=128,c=document.createElement('canvas');c.width=c.height=s;const g=c.getContext('2d');
  const img=g.createImageData(s,s);
  for(let y=0;y<s;y++)for(let x=0;x<s;x++){
    const u=Math.min(x,s-1-x)/(s*.2),v=Math.min(y,s-1-y)/(s*.06);
    const a=Math.min(1,u)*Math.min(1,v);const k=(y*s+x)*4;
    img.data[k]=img.data[k+1]=img.data[k+2]=0;img.data[k+3]=Math.round(150*a*a);
  }
  g.putImageData(img,0,0);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}

// Glowing bed under the flames: a soft, patchy ellipse (embers), dark at the edges.
function emberTexture(THREE){
  const s=128,c=document.createElement('canvas');c.width=c.height=s;const g=c.getContext('2d');
  const img=g.createImageData(s,s);let seed=11;const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647);
  const spots=Array.from({length:40},()=>[rnd()*s,s*.15+rnd()*s*.7,4+rnd()*9]);
  for(let y=0;y<s;y++)for(let x=0;x<s;x++){
    const u=(x/s-.5)*2,v=(y/s-.5)*2,r=Math.max(0,1-(u*u*1.4+v*v*1.1));
    let e=0;for(const [px,py,pr] of spots)e+=Math.max(0,1-Math.hypot(x-px,y-py)/pr);
    const a=Math.min(1,r*r*(.25+.6*Math.min(1,e)));const k=(y*s+x)*4;
    img.data[k]=img.data[k+1]=img.data[k+2]=Math.round(255*a);img.data[k+3]=255;
  }
  g.putImageData(img,0,0);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
