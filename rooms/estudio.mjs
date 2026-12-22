// Room module: estudio. Owned by this room's builder; see rooms.mjs for ctx.
// Use ctx.THREE (never a second copy of three), ctx.group for new objects, and keep
// edits inside this room's zone (scripts/rooms/estudio.json).
//
// Render 4: the screen (built in app.js, layout unchanged) gets slimmer, rounded oak
// profiles with a lit and a shaded edge, a deeper outer frame and shadow lines at the
// joints, merged into one mesh per group; the glass has a faint body, reflections,
// sheen and a glint along the profiles. The desk chairs follow render 4: upholstered
// tub swivel chairs on a dark five-star base; the desk wall between the worktop and the shelf is
// plaster, so the oak top reads against it.

import {mergeGeometries} from '../assets/jsm/utils/BufferGeometryUtils.js';
import {construir,valor} from '../motor/construir.mjs?v=0d6cf5af10';
import DATOS from '../datos/estudio.json?v=24054b49e2' with {type:'json'};

// Measures, chairs, books and decor in datos/estudio.json (parametros['rooms/estudio.mjs'], objetos):
// edit there and reload. STILE, RAIL: app.js STUDY section (face widths); SLIM_STILE, SLIM_RAIL:
// render 4's finer carpentry (paired stiles show a gap).
const P=DATOS.parametros['rooms/estudio.mjs'];
const {STILE,RAIL,SLIM_STILE,SLIM_RAIL,GLINT_Z,WIN,SHELF,COVERS,SILLAS,LIBROS,DECOR}=P;
const PIEZA=Object.fromEntries(DATOS.objetos.filter(o=>o.id.startsWith('estudio-')).map(o=>[o.id,o]));

export async function apply(ctx){
  const {THREE}=ctx;
  screen(ctx,THREE);
  chairs(ctx,THREE);
  deskWall(ctx,THREE);
  decor(ctx,THREE);
}

// --- Screen -------------------------------------------------------------------------
// G06. The exported lintel is rectangular. Continue the same 100 mm plaster
// down to the oak arches, keeping the open part and the stiles untouched.
export function spandrels(T,span,h,r){
  const [[x,z0],[,z1]]=span,L=z1-z0,cy=h-r;
  const left=new T.Shape(),right=new T.Shape();
  left.moveTo(0,h);left.lineTo(0,cy);left.absarc(r,cy,r,Math.PI,Math.PI/2,true);left.closePath();
  right.moveTo(L,h);right.lineTo(L,cy);right.absarc(L-r,cy,r,0,Math.PI/2,false);right.closePath();
  const g=new T.ExtrudeGeometry([left,right],{depth:.1,bevelEnabled:false,curveSegments:32})
    .translate(0,0,-.05).rotateY(-Math.PI/2).translate(x,0,z0);
  const {position:p,normal:n,uv}=g.attributes;
  // The G06 lintel uses the (1,1) probe sentinel in house-light.bin.
  // Match that lighting and the lime plaster coordinates on both faces.
  g.setAttribute('uv1',new T.BufferAttribute(new Float32Array(p.count*2).fill(1),2));
  for(let i=0;i<p.count;i++){
    const face=Math.abs(n.getX(i))>.99;
    uv.setXY(i,face?-p.getZ(i):p.getX(i),face?p.getY(i):-p.getZ(i));
  }
  return g;
}

// The single arched M3 fits between the two masonry returns, below the lintel.
function screen(ctx,THREE){
  const study=ctx.doors?.find(d=>d.name==='Estudio'),fixed=ctx.scene.getObjectByName('Mampara estudio');if(!study||!fixed)return;
  let frame=null;
  for(const g of study.groups)g.traverse(o=>{if(!frame&&o.isMesh&&o.material?.visible!==false&&!o.material.transparent)frame=o.material;});
  if(!frame)return;
  const groups=[...study.groups];
  groups.push(fixed);

  // Oak profiles of render 4: mid oak, satin, light enough to read as timber against
  // the plaster (the bronze-dark profiles read as a wireframe). Vertex shade: the faces
  // keep full colour, the rounded edges and returns fall off, so each member shows
  // its section.
  // Round 7: the house's photographed oak veneer (grain along each member, its normal
  // and roughness for the satin sheen), tinted to the mid oak of render 4 and with the
  // grain contrast raised (the veneer is very even at 2 cm width).
  const oak=ctx.cloneMaterial(frame),wood=ctx.mats.wood;
  oak.color.set('#b2ab9c');oak.metalness=0;oak.roughness=.6;oak.vertexColors=true;
  if(wood.map){oak.map=wood.map;oak.normalMap=wood.normalMap;oak.roughnessMap=wood.roughnessMap;oak.normalScale=new THREE.Vector2(.7,.7);}
  {
    const prior=oak.onBeforeCompile,priorKey=oak.customProgramCacheKey?.bind(oak);
    oak.onBeforeCompile=(shader,r)=>{
      prior.call(oak,shader,r);
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
        {vec3 oakT=texture2D(map,vMapUv).rgb;
        // Grain contrast x3 in luminance (hue kept); a slow figure along the member.
        float oakL=dot(oakT,vec3(.2126,.7152,.0722))/.2024;
        vec3 oakC=oakT*clamp(1.0+(oakL-1.0)*2.0,.35,1.8);
        oakC*=.93+.07*texture2D(map,vMapUv*vec2(.13,.031)+.37).g/.191;
        diffuseColor.rgb*=oakC;}
        #endif`);
    };
    oak.customProgramCacheKey=()=>(priorKey?priorKey():'')+'|estudio-oak-7';
  }
  // Glint lines: the fixed screen's stiles (world z) and the rails (world y).
  const stileZ=[];
  for(const g of groups)if(!study.groups.includes(g)){
    g.updateMatrixWorld(true);
    for(const o of g.children)if(o.isMesh&&o.material===frame&&o.geometry.type==='BoxGeometry'&&Math.abs(o.geometry.parameters.width-STILE)<1e-4)stileZ.push(o.getWorldPosition(new THREE.Vector3()).z);
  }
  const rails=study.groups[0].children.filter(o=>o.material===frame&&o.geometry.parameters?.height===RAIL&&
    o.position.y>.05&&o.position.y<study.height-.05).map(o=>o.position.y);
  const glass=studyGlass(THREE,stileZ,rails);
  ctx.onTimeOfDay(night=>{PANE_GLOW.value=night?.3:1;});

  // Rounded section: every member is its face outline extruded through the depth with
  // a rounded bevel inside the outline, so edges catch the light like turned timber.
  const bevel=(w,h)=>Math.min(.0075,Math.min(w,h)*.36);
  const extrudeShape=(shape,depth,r)=>{
    const t=Math.min(r,depth*.3);
    const geo=new THREE.ExtrudeGeometry(shape,{depth:depth-2*t,bevelEnabled:true,bevelThickness:t,bevelSize:r,bevelOffset:-r,bevelSegments:3,curveSegments:32});
    geo.translate(0,0,-(depth-2*t)/2);return geo;
  };
  const rect=(w,h)=>{const s=new THREE.Shape();s.moveTo(-w/2,-h/2);s.lineTo(w/2,-h/2);s.lineTo(w/2,h/2);s.lineTo(-w/2,h/2);s.lineTo(-w/2,-h/2);return s;};
  const bar=(w,h,d)=>{const g=extrudeShape(rect(w,h),d,bevel(w,h));memberUv(THREE,g,h>=w?'v':'h');return g;};
  // Door opening in the fixed screen's own x (it runs south from fixedStudy[0]).
  const z0=fixed.position.z,doorFrom=Math.min(study.a[1],study.b[1])-z0,doorTo=Math.max(study.a[1],study.b[1])-z0;
  for(const g of groups){
    const parts=[],drop=[];
    // Paired stiles leave a 5 mm slot: a recessed dark web fills it, as the shadow
    // line between the two members of render 4 (the room showed through it).
    const stiles=g.children.filter(o=>o.isMesh&&o.material===frame&&o.geometry.type==='BoxGeometry'&&Math.abs(o.geometry.parameters.width-STILE)<1e-4&&o.geometry.parameters.height>.1);
    for(const a of stiles)for(const b of stiles){
      if(b.position.x-a.position.x>STILE-1e-4&&b.position.x-a.position.x<STILE+1e-4&&Math.abs(a.position.y-b.position.y)<1e-3){
        const p=a.geometry.parameters,web=bar(STILE-SLIM_STILE+.002,p.height-.01,p.depth-.014);
        web.translate((a.position.x+b.position.x)/2,a.position.y,a.position.z);shade(THREE,web,.32);parts.push(web);
      }
    }
    for(const o of [...g.children]){
      if(!o.isMesh)continue;
      if(o.material===ctx.mats.glass){o.material=glass;o.castShadow=false;paneRect(THREE,o.geometry,study.groups.includes(g)?0:1);continue;}
      if(o.material!==frame)continue;
      const geo=o.geometry,p=geo.parameters||{},leaf=study.groups.includes(g);let out,dx=0;
      if(geo.type==='BoxGeometry'){
        let {width:w,height:h,depth:d}=p;
        if(Math.abs(w-STILE)<1e-4&&h>.1){
          // Stiles; a leaf's stiles keep its outer edges, so no slot opens at the joints.
          // Same for the fixed stiles that frame the door opening.
          w=SLIM_STILE;const shift=(STILE-SLIM_STILE)/2;
          if(leaf)dx=(o.position.x<STILE?-1:1)*shift;
          else if(Math.abs(o.position.x-(doorFrom-STILE/2))<2e-3)dx=shift;
          else if(Math.abs(o.position.x-(doorTo+STILE/2))<2e-3)dx=-shift;
        }else if(Math.abs(h-RAIL)<1e-4&&w>.1)h=SLIM_RAIL;       // rails and sill/head of leaves
        out=bar(w,h,d);
      }else if(geo.type==='ExtrudeGeometry'){
        const shape=p.shapes,opt=p.options||{},depth=opt.depth;
        const shapes=(Array.isArray(shape)?shape:[shape]).map(s=>{
          const arcs=s.curves.filter(c=>c.isEllipseCurve);
          if(!s.holes.length&&arcs.length===2){
            // Inner concentric arc of a side lite: same centre line, slimmer.
            const [a,b]=arcs,rm=(a.xRadius+b.xRadius)/2,a0=Math.min(a.aStartAngle,a.aEndAngle),a1=Math.max(a.aStartAngle,a.aEndAngle);
            const n=new THREE.Shape();n.absarc(a.aX,a.aY,rm+SLIM_STILE/2,a0,a1,false);n.absarc(a.aX,a.aY,rm-SLIM_STILE/2,a1,a0,true);return n;
          }
          return s;
        });
        // app.js translated its extrusion to the panel centre (z - depth/2), already done here.
        // The outer arched frame (the one with a hole) is deeper, so its reveal shows. It is
        // rebuilt as its members (sill, jambs, arcs, head) with a joint between them, so the
        // grain follows each member (one cap with a hole spans long triangles across them).
        const outer=shapes.find(s=>s.holes.length);
        if(outer){
          const arcO=outer.curves.find(c=>c.isEllipseCurve),arcI=outer.holes[0].curves.find(c=>c.isEllipseCurve);
          const b=new THREE.Box2();for(const q of outer.getPoints())b.expandByPoint(q);
          const L=b.max.x,H=b.max.y,r=arcO.xRadius,f=r-arcI.xRadius,cy=H-r;
          const wall=ctx.staticMeshes.find(m=>m.userData.exported?.material==='wall'&&m.userData.exported.region==='shared');
          const fill=spandrels(THREE,ctx.data.fixedStudy,H,r);
          const plaster=new THREE.Mesh(fill,wall?.material??ctx.cloneMaterial(ctx.mats.wall));
          plaster.name='M3 · enjutas de yeso';plaster.castShadow=plaster.receiveShadow=true;
          if(!wall)ctx.lightRuntimeObject(plaster);
          ctx.group.add(plaster);ctx.staticMeshes.push(plaster);
          const box2=(x0,y0,x1,y1)=>{const s=new THREE.Shape();s.moveTo(x0,y0);s.lineTo(x1,y0);s.lineTo(x1,y1);s.lineTo(x0,y1);s.lineTo(x0,y0);return s;};
          const ring=(cx,a0,a1)=>{const s=new THREE.Shape();s.absarc(cx,cy,r,a0,a1,false);s.absarc(cx,cy,r-f,a1,a0,true);return s;};
          out=[];const j=.0015; // joint
          for(const [s,how] of [[box2(0,0,L,f-j),'h'],[box2(0,f,f,cy-j),'v'],[box2(L-f,f,L,cy-j),'v'],[box2(r+j,H-f,L-r-j,H),'h'],
                                [ring(r,Math.PI/2,Math.PI),null],[ring(L-r,0,Math.PI/2),null]]){
            const g=extrudeShape(s,.06,.0075);memberUv(THREE,g,how||[s]);out.push(g);
          }
        }else{
          out=extrudeShape(shapes.length===1?shapes[0]:shapes,depth,.0075);
          memberUv(THREE,out,shapes);
        }
      }else continue;
      o.updateMatrix();
      for(const piece of Array.isArray(out)?out:[out]){piece.applyMatrix4(o.matrix);piece.translate(dx,0,0);shade(THREE,piece,.92+.16*rand());parts.push(piece);}
      geo.dispose();drop.push(o);
    }
    if(!parts.length)continue;
    // One mesh per group (fixed screen, each leaf): ~40 draw calls fewer.
    const merged=new THREE.Mesh(mergeGeometries(parts),oak);
    merged.castShadow=true;merged.receiveShadow=true;merged.userData={...drop[0].userData};
    for(const o of drop){g.remove(o);o.visible=false;} // detached; hidden for the door raycast
    g.add(merged);
    if(!study.groups.includes(g))ctx.staticMeshes.push(merged);
  }
}
// Vertex shade of a profile: faces (local ±z) full, the rounded edges and returns
// darker, except those turned up and towards the window side (local -x), which catch
// the light as in render 4: each member shows a lit and a shaded edge.
function shade(THREE,geo,base){
  const n=geo.getAttribute('normal'),c=new Float32Array(n.count*3),lx=-.6,ly=.8;
  for(let i=0;i<n.count;i++){
    const nz=Math.abs(n.getZ(i)),side=1-nz,nx=n.getX(i),ny=n.getY(i),l=Math.hypot(nx,ny)||1;
    const k=base*(.5+.5*Math.pow(nz,.7)+.75*side*Math.max(0,(nx*lx+ny*ly)/l));
    c[i*3]=c[i*3+1]=c[i*3+2]=k;
  }
  geo.setAttribute('color',new THREE.BufferAttribute(c,3));
  if(!geo.getAttribute('uv'))geo.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(n.count*2),2));
}
// Grain along each member (the veneer's grain runs along v; 1 uv = 1 m): stiles along
// y, rails along x, arcs along their curve. A random offset per member, so no two
// pieces show the same figure. `how`: 'v', 'h' or the extruded shapes (arcs inside).
let seed=7;
function rand(){seed=(seed*16807)%2147483647;return (seed-1)/2147483646;}
function memberUv(THREE,geo,how){
  const pos=geo.getAttribute('position'),uv=new Float32Array(pos.count*2),ou=rand(),ov=rand()*2;
  const arcs=[];
  if(Array.isArray(how))for(const s of how)for(const path of [s,...s.holes])for(const c of path.curves)if(c.isEllipseCurve){
    const mid=(c.aStartAngle+c.aEndAngle)/2;arcs.push({x:c.aX,y:c.aY,r:c.xRadius,left:Math.cos(mid)<0});
  }
  let x0=Infinity,x1=-Infinity;
  if(Array.isArray(how)){for(let i=0;i<pos.count;i++){x0=Math.min(x0,pos.getX(i));x1=Math.max(x1,pos.getX(i));}}
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);let u,v;
    const arc=arcs.find(a=>y>=a.y-1e-4&&(a.left?x<=a.x+1e-4:x>=a.x-1e-4));
    if(arc){const dx=x-arc.x,dy=y-arc.y;u=Math.hypot(dx,dy)+z;v=Math.atan2(dy,dx)*arc.r;}
    else if(how==='v'||(Array.isArray(how)&&(x<x0+.08||x>x1-.08))){u=x+z;v=y;}
    else{u=y+z;v=x;}
    uv[i*2]=u+ou;uv[i*2+1]=v+ov;
  }
  geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}
// Pane outline (local x/y bounds) and whether it is a fixed pane, for the edge glint.
function paneRect(THREE,geo,fixed){
  geo.computeBoundingBox();const b=geo.boundingBox,n=geo.getAttribute('position').count,a=new Float32Array(n*4),f=new Float32Array(n).fill(fixed);
  for(let i=0;i<n;i++)a.set([b.min.x,b.min.y,b.max.x,b.max.y],i*4);
  geo.setAttribute('paneRect',new THREE.BufferAttribute(a,4));geo.setAttribute('paneFixed',new THREE.BufferAttribute(f,1));
}

// WIN: bedroom window wall (north wall of the suite): its electric blind (L01) is raised by
// default, so the windows themselves are reflected.
// Sheen, glints and the reflected window are painted light: at night (ctx.onTimeOfDay)
// only the lamps are there to reflect, so they drop.
const PANE_GLOW={value:1};
function studyGlass(THREE,stileZ,[lower=.78,upper=1.87]){
  const zs=[...stileZ.slice(0,GLINT_Z)];while(zs.length<GLINT_Z)zs.push(-1e3);
  // Float glass: a faint warm body that dims the study behind it by ~9 %, room
  // reflections with Fresnel (two faces), soft diagonal sheen bands and a thin glint
  // where each pane meets its frame, so the panes read as glass between the profiles.
  // Round 7: the body is a light warm haze lit by the bedroom (it veils the study a
  // little: less contrast, warmer), the room reflection is stronger, and the bedroom
  // window wall (WIN) is reflected analytically on the left panes and moves with the
  // viewer.
  const m=new THREE.MeshPhysicalMaterial({color:'#8f7d6a',transparent:true,premultipliedAlpha:true,opacity:.12,roughness:.02,metalness:0,depthWrite:false,envMapIntensity:1});
  m.onBeforeCompile=shader=>{
    shader.uniforms.paneStileZ={value:zs};shader.uniforms.paneGlow=PANE_GLOW;
    shader.vertexShader='attribute vec4 paneRect;\nattribute float paneFixed;\nvarying vec4 vPaneRect;\nvarying float vPaneFixed;\nvarying vec2 vPaneLocal;\nvarying vec3 vPaneWorld;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvPaneRect=paneRect;vPaneFixed=paneFixed;vPaneLocal=position.xy;vPaneWorld=(modelMatrix*vec4(position,1.0)).xyz;');
    shader.fragmentShader=`uniform float paneStileZ[${GLINT_Z}];\nuniform float paneGlow;\nvarying vec4 vPaneRect;\nvarying float vPaneFixed;\nvarying vec2 vPaneLocal;\nvarying vec3 vPaneWorld;\n`+shader.fragmentShader.replace('#include <premultiplied_alpha_fragment>',`
      {float glassNV=saturate(abs(dot(normal,geometryViewDir)));
      float glassF=.07+.93*pow(1.0-glassNV,5.0);
      // Edge: distance to the pane outline (straight edges), a hairline and a soft halo.
      vec2 lo=vPaneLocal-vPaneRect.xy,hi=vPaneRect.zw-vPaneLocal;
      float edge=min(min(lo.x,hi.x),min(lo.y,hi.y));
      for(int i=0;i<2;i++)edge=min(edge,abs(vPaneWorld.y-(i==0?${lower.toFixed(4)}:${upper.toFixed(4)}))-${(SLIM_RAIL/2).toFixed(4)});
      if(vPaneFixed>.5)for(int i=0;i<${GLINT_Z};i++)edge=min(edge,abs(vPaneWorld.z-paneStileZ[i])-${(SLIM_STILE/2).toFixed(4)});
      float glint=exp(-max(edge,0.0)/.004)*.8+exp(-max(edge,0.0)/.025)*.25;
      // Window: the view ray mirrored in the screen plane (normal x) meets the sheers.
      vec3 winV=normalize(vPaneWorld-cameraPosition),winR=vec3(-winV.x,winV.y,winV.z);float win=0.0;
      if(winR.z<-.01){
        vec3 h=vPaneWorld+winR*((${WIN.z.toFixed(3)}-vPaneWorld.z)/winR.z);
        float inX=smoothstep(${WIN.x0.toFixed(3)},${(WIN.x0+.2).toFixed(3)},h.x)*(1.0-smoothstep(${(WIN.x1-.15).toFixed(3)},${WIN.x1.toFixed(3)},h.x));
        float inY=smoothstep(.10,.55,h.y)*(1.0-smoothstep(2.20,2.45,h.y));
        win=inX*inY*.7*(.75+.25*smoothstep(.3,2.2,h.y));
      }
      // Sheen: soft vertical bands keyed to the reflected azimuth (the bedroom's window
      // light), so they slide across the panes as the viewer moves.
      vec3 shV=normalize(vPaneWorld-cameraPosition);
      float t=atan(shV.z,abs(shV.x))*6.5+vPaneWorld.y*.2;
      float sheen=(pow(max(0.0,sin(t)),4.0)*.75+pow(max(0.0,sin(t*2.9+1.3)),8.0)*.25)*smoothstep(.2,1.0,vPaneWorld.y)*(1.0-.4*smoothstep(1.6,2.4,vPaneWorld.y));
      vec3 glow=(vec3(1.0,.95,.88)*(glint*.18+sheen*.2)+vec3(1.0,.96,.90)*win*${WIN.k.toFixed(3)}*(.6+4.0*glassF))*paneGlow;
      gl_FragColor=vec4(totalDiffuse*diffuseColor.a+totalSpecular*2.0+glow,diffuseColor.a+(1.0-diffuseColor.a)*glassF*.85+glint*.05+win*.03);
      gl_FragColor*=2.0-gl_FragColor.a;}  // both faces of the pane at once (app.js, glassMaterial)`);
  };
  m.customProgramCacheKey=()=>'glass-estudio-9';
  return m;
}

// --- Chairs ---------------------------------------------------------------------------
// Render 4 (Jorge, 2026-11-15: "mejora las sillas del despacho"): two upholstered tub
// swivel chairs in grey-beige fabric (shell wrapping into low arms, loose seat pad) on a
// dark five-star base with casters, on the B01 chair symbols, tucked under the desk
// (arms 0,645 < worktop underside 0,70). Runtime meshes, no rebake.
function chairs(ctx,THREE){
  // Exported chairs (small seat and back pad on a dark base): replaced.
  ctx.removeExported({material:'fabric',box:[[4.30,.37,-8.46],[4.77,.84,-7.20]]});
  ctx.removeExported({material:'dark',box:[[4.30,0,-8.43],[4.81,.74,-7.19]]});
  const fabric=ctx.cloneMaterial(ctx.mats.fabric);fabric.color.set('#a39c92');
  const dark=ctx.cloneMaterial(ctx.mats.dark);dark.color.set('#262422');dark.roughness=.45;
  const geo=tubChairGeometry(THREE);
  const shadowMat=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  // SILLAS: B01, the two chairs at y 196.8 and 236.5, facing the desk, each swivelled a little.
  for(const [x,z,turn,name] of SILLAS){
    const chair=new THREE.Group();chair.name=name;chair.position.set(x,0,z);chair.rotation.y=turn;
    chair.add(new THREE.Mesh(geo.fabric,fabric),new THREE.Mesh(geo.dark,dark));
    chair.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
    ctx.lightRuntimeObject(chair);
    const shadow=new THREE.Mesh(geo.shadow,shadowMat);
    shadow.userData.shadowOnly=true;
    shadow.position.y=.0015;shadow.renderOrder=1;chair.add(shadow);
    ctx.group.add(chair);
  }
}

function contactShadow(THREE,k=1){
  // Soft dark disc under the base (probe light casts no shadow): radial falloff in the shader.
  return new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'varying vec2 vUv;void main(){float d=length(vUv-.5)*2.0;float a=.80*pow(1.0-smoothstep(0.0,1.0,d),1.6)+.25*(1.0-smoothstep(.15,.45,d));gl_FragColor=vec4(0.0,0.0,0.0,min(a,.9)*'+k.toFixed(3)+');}'});
}

// --- Desk wall ------------------------------------------------------------------------
// The oak back panel of the desk niche (x 5.035, y 0.75-2.50) is one baked quad. Its
// light stays; below the shelf (y < 1.90, G15) it takes the plaster finish.
function deskWall(ctx,THREE){
  const parts=ctx.splitExported({material:'wood',box:[[5.03,.7,-8.86],[5.04,2.55,-6.72]]});
  const wall=ctx.mats.wall,plaster=wall.map;
  for(const piece of parts){
    const m=piece.material,prior=m.onBeforeCompile,priorKey=m.customProgramCacheKey?.bind(m);
    m.onBeforeCompile=(shader,r)=>{
      prior.call(m,shader,r);
      shader.uniforms.deskPlaster={value:plaster};
      shader.uniforms.deskPlasterColor={value:wall.color.clone()};
      shader.fragmentShader='uniform sampler2D deskPlaster;\nuniform vec3 deskPlasterColor;\n'+shader.fragmentShader
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          bool deskIsPlaster=houseWorld.y<1.90;
          if(deskIsPlaster){
            vec3 lime=texture2D(deskPlaster,houseWorld.zy*.6).rgb;
            diffuseColor.rgb=deskPlasterColor*lime;roughnessFactor=.92;
          }`)
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nif(houseWorld.y<1.90)normal=nonPerturbedNormal;');
    };
    m.customProgramCacheKey=()=>(priorKey?priorKey():'')+'|estudio-desk-wall';
    m.needsUpdate=true;
  }
}

// --- Shelf and desk decor -------------------------------------------------------------
// Render 4: books in groups (upright rows and lying stacks, paper, linen and grey
// covers), a black glazed bowl, a cream vase, a trailing plant over the right end of
// the shelf, a bronze mushroom lamp and a stone bowl on the desk. Replaces the
// exported row of 13 evenly spaced books, the T lamp and the stacked-disc plant.
// One mesh per material; contact shades under each piece.
// SHELF: C9 (proyecto de ejecución, G15): desk top at 0.76, shelves at 1.90 and 2.185 (0.03
// thick), bays of 0.47 / 0.94 / 0.47. LIBROS (rows and stacks, in order: the layout is seeded)
// and DECOR (ceramics, the plant, the lamp, each with its contact shade) in datos/estudio.json.
function decor(ctx,THREE){
  ctx.removeExported({material:['fabric','clay'],box:[[4.70,1.92,-8.35],[4.93,2.22,-7.45]]});
  ctx.removeExported({material:'clay',box:[[4.64,1.92,-7.10],[4.81,2.10,-6.94]]});
  ctx.removeExported({material:'sage',box:[[4.58,1.40,-7.14],[4.82,2.10,-6.88]]});
  ctx.removeExported({material:['dark','bronze','led'],box:[[4.49,.755,-8.43],[4.73,1.09,-8.17]]});

  seed=4242;
  const books=[],shades=[];
  const book=(t,h,d,cover)=>{
    // Canonical: depth along x (spine at -x), height y, thickness z; covers on ±z.
    const g=new THREE.BoxGeometry(d,h,t).toNonIndexed(),n=g.getAttribute('normal'),c=new Float32Array(n.count*3);
    const cv=new THREE.Color(cover),paper=new THREE.Color('#e9e2d2').multiplyScalar(.92+.08*rand());
    for(let i=0;i<n.count;i++){
      const nx=n.getX(i),nz=n.getZ(i),col=(nx<-.5||Math.abs(nz)>.5)?cv:paper;
      c[i*3]=col.r;c[i*3+1]=col.g;c[i*3+2]=col.b;
    }
    g.setAttribute('color',new THREE.BufferAttribute(c,3));return g;
  };
  const pick=()=>COVERS[Math.floor(rand()*COVERS.length)];
  // Upright row from z0 towards +z; the last book leans on the row when lean is set.
  const row=(y0,z0,count,{hMin=.20,hMax=.27,lean=0}={})=>{
    let z=z0;
    for(let i=0;i<count;i++){
      const t=.016+rand()*.026,h=hMin+rand()*(hMax-hMin),d=Math.min(.21,h*.68+rand()*.03),g=book(t,h,d,pick());
      const x=SHELF.front+.05+rand()*.025+d/2;
      if(lean&&i===count-1){
        // Pivot on the bottom edge nearest the row, lean back onto it.
        const pz=z+h*Math.sin(lean)*.92;g.translate(0,h/2,t/2);g.rotateX(-lean);g.translate(x,y0,pz);z=pz+t;
      }else{g.translate(x,y0+h/2,z+t/2);z+=t+.0008+(rand()<.15?.004:0);}
      books.push(g);
    }
    return z;
  };
  const stack=(y0,zc,count)=>{
    let y=y0;
    for(let i=0;i<count;i++){
      const t=.02+rand()*.025,h=.20+rand()*.07,d=Math.min(.20,h*.7),g=book(t,h,d,pick());
      g.rotateX(Math.PI/2);g.rotateY((rand()-.5)*.12);g.translate(SHELF.front+.06+d/2,y+t/2,zc+(rand()-.5)*.02);y+=t;books.push(g);
    }
    return y;
  };
  const V=(x,v=P)=>valor(x,v);
  for(const l of LIBROS){
    if(l.fila)row(V(l.y),l.z,l.n,{hMin:l.hMin,hMax:l.hMax,lean:l.lean});
    else stack(V(l.y),l.z,l.n);
  }

  const vars={...P,shelfX:SHELF.front+.16};
  // Ceramics share one mesh (vertex colour); placed by translating their geometry.
  const pots=[],items=[];
  const ceramic=(geo,color)=>{
    const g=geo.index?geo.toNonIndexed():geo,c=new THREE.Color(color),n=g.getAttribute('position').count,a=new Float32Array(n*3);
    for(let i=0;i<n;i++)a.set([c.r,c.g,c.b],i*3);g.setAttribute('color',new THREE.BufferAttribute(a,3));pots.push(g);return g;
  };
  for(const d of DECOR){
    if(d.pieza){
      // Desk lamp (objetos): bronze mushroom lamp where the T lamp stood.
      const o={...PIEZA[d.pieza]};o.pos=o.pos.map(x=>V(x,vars));
      items.push(construir(o,{THREE}));shades.push([...o.pos,d.sombra]);continue;
    }
    const [x,y,z]=d.pos.map(x=>V(x,vars));
    ceramic(lathe(THREE,d.perfil,d.seg),d.color).translate(x,y,z);
    shades.push([x,y,z,d.sombra]);
    // Pothos trailing from the pot over the right end of the lower shelf (over the desk).
    if(d.planta)items.push(new THREE.Mesh(trailingPlant(THREE,x,y+.12,z),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.55,side:THREE.DoubleSide})));
  }

  const paper=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82});
  const glaze=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.45,side:THREE.DoubleSide});
  const decorGroup=new THREE.Group();decorGroup.add(new THREE.Mesh(mergeGeometries(books),paper),new THREE.Mesh(mergeGeometries(pots),glaze),...items);
  decorGroup.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  ctx.lightRuntimeObject(decorGroup);
  const quads=shades.map(([x,y,z,size])=>{const q=new THREE.PlaneGeometry(size,size);q.rotateX(-Math.PI/2);q.translate(x,y+.002,z);return q;});
  const shadeMesh=new THREE.Mesh(mergeGeometries(quads),contactShadow(THREE,.75));shadeMesh.renderOrder=1;decorGroup.add(shadeMesh);
  shadeMesh.userData.shadowOnly=true;
  ctx.group.add(decorGroup);
}
function lathe(THREE,pts,segments){
  const g=new THREE.LatheGeometry(pts.map(([r,y])=>new THREE.Vector2(r,y)),segments);g.computeVertexNormals();return g;
}
// Pothos-like trailing plant: a mound of leaves over the pot and strands that run to
// the shelf edge and hang down the desk wall, leaves every ~3 cm turned to the room.
function trailingPlant(THREE,px,py,pz){
  const pos=[],col=[],green=['#4c5c33','#5b6b3c','#3f4e2b','#687845','#53643a'].map(c=>new THREE.Color(c));
  const leaf=(x,y,z,size,yaw,pitch,roll,tone)=>{
    const l=size,w=size*.62,fold=size*.12;
    const v=[[0,0,0],[-w/2,l*.42,0],[0,l,0],[w/2,l*.42,0],[0,l*.45,-fold]];
    const e=new THREE.Euler(pitch,yaw,roll,'YXZ'),q=new THREE.Quaternion().setFromEuler(e);
    const p=v.map(a=>new THREE.Vector3(...a).applyQuaternion(q).add(new THREE.Vector3(x,y,z)));
    const c=green[Math.floor(tone*green.length)%green.length];
    for(const [a,b,d] of [[0,1,4],[1,2,4],[2,3,4],[3,0,4]]){
      for(const k of [a,b,d]){pos.push(p[k].x,p[k].y,p[k].z);const s=k===4?1.12:.9;col.push(c.r*s,c.g*s,c.b*s);}
    }
  };
  // Mound over the pot.
  for(let i=0;i<26;i++){
    const a=rand()*Math.PI*2,r=rand()*.07;
    leaf(px+Math.cos(a)*r,py+rand()*.05,pz+Math.sin(a)*r,.045+rand()*.025,a+Math.PI/2+(rand()-.5),-.4-rand()*.8,(rand()-.5)*.6,rand());
  }
  // Strands: out to the shelf front edge, then down.
  for(let s=0;s<9;s++){
    const a=Math.PI+(rand()-.5)*2.2,len=.12+rand()*.5;
    let x=px+Math.cos(a)*.05,y=py+.01,z=pz+Math.sin(a)*.05;
    const edge=SHELF.front-.01,dz=(rand()-.5)*.35;
    const steps=Math.round((Math.abs(x-edge)+len)/.028);
    for(let k=0;k<steps;k++){
      if(x>edge){x-=.028;z+=dz*.028;y=Math.max(SHELF.lower+.005,y-.006);}
      else{y-=.022;x-=.002+rand()*.003;z+=Math.sin(k*.7+s)*.006;}
      const size=.032+rand()*.02-(k/steps)*.01;
      leaf(x,y,z+(rand()-.5)*.02,size,-Math.PI/2+(rand()-.5)*1.4,(rand()-.5)*.9+(x<=edge?.6:-.8),(rand()-.5)*.9,rand());
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.computeVertexNormals();return g;
}

// Render 4 desk chair: upholstered tub shell (grey-beige), loose seat cushion, swivel
// column and a dark five-star base on casters. Local frame: faces +x, back at -x, y up.
// Returns two geometries (fabric, dark), non-indexed, with normals and uvs.
export function tubChairGeometry(THREE){
  const fabric=[],dark=[],shadows=[];
  const flat=g=>(g.index?g.toNonIndexed():g);

  // --- Shell: an elliptic band around the back that becomes the arms. ---------------
  // s in [-1,1] runs from one arm end round the back (s=0) to the other.
  const A=.235,B=.255,CX=.005;        // inner radii at the seat (depth, width), centre
  const PHI=.60*Math.PI;              // arm ends a little forward of the sides
  const Y0=.36,TOP=.79,ARM=.645,T=.065;
  const NS=72;
  const height=s=>{
    const a=Math.abs(s);
    let h=ARM+(TOP-ARM)*Math.pow(Math.cos(Math.min(a,1)*Math.PI/2),1.4);
    if(a>.80){const k=(a-.80)/.20;h=Y0+.10+(h-Y0-.10)*Math.sqrt(Math.max(0,1-k*k));}  // rounded arm front
    return h;
  };
  // Cross-section loop (u = outward from the inner ellipse, y), inner bottom ->
  // inner face up -> rounded top -> outer face down -> under the shell.
  const section=s=>{
    const H=height(s),pts=[],lean=.045*(H-Y0)/(TOP-Y0);
    const nIn=8,nTop=9,nOut=8;
    for(let i=0;i<nIn;i++){const t=i/nIn;const y=Y0+(H-T/2-Y0)*t;pts.push([lean*Math.pow(t,1.6),y]);}
    const cu=lean+T/2,cy=H-T/2;
    for(let i=0;i<=nTop;i++){const a=Math.PI-Math.PI*i/nTop;pts.push([cu+T/2*Math.cos(a),cy+T/2*Math.sin(a)]);}
    for(let i=1;i<=nOut;i++){const t=i/nOut;const y=cy-(cy-Y0+.01)*t;
      // the outer face tucks in under the seat
      const u=lean+T-(lean+T*.55)*Math.pow(t,3)+T*.12*Math.sin(Math.PI*t);pts.push([u,y]);}
    pts.push([.0,Y0-.012]);
    return pts;
  };
  {
    const loops=[];
    for(let i=0;i<=NS;i++){
      const s=-1+2*i/NS,phi=s*PHI;
      loops.push(section(s).map(([u,y])=>new THREE.Vector3(CX-(A+u)*Math.cos(phi),y,(B+u)*Math.sin(phi))));
    }
    const M=loops[0].length,pos=[],uv=[],idx=[];
    for(let i=0;i<=NS;i++){
      let v=0;
      for(let j=0;j<M;j++){
        const p=loops[i][j];pos.push(p.x,p.y,p.z);
        if(j)v+=p.distanceTo(loops[i][j-1]);
        uv.push(i/NS*1.6,v);
      }
    }
    for(let i=0;i<NS;i++)for(let j=0;j<M-1;j++){
      const a=i*M+j,b=(i+1)*M+j,c=(i+1)*M+j+1,d=i*M+j+1;
      idx.push(a,b,d,b,c,d);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(idx);g.computeVertexNormals();
    // Facing check: the loop winds so the normals point out; flip if not.
    const n=g.attributes.normal,p0=new THREE.Vector3().fromBufferAttribute(g.attributes.position,Math.round(NS/2)*M+M-4);
    const n0=new THREE.Vector3().fromBufferAttribute(n,Math.round(NS/2)*M+M-4);
    if(n0.x>0&&p0.x<0){for(let k=0;k<idx.length;k+=3){const t=idx[k];idx[k]=idx[k+1];idx[k+1]=t;}g.setIndex(idx);g.computeVertexNormals();}
    fabric.push(flat(g));
    // Arm-end caps (small after the rounding): fans from the section centroid.
    for(const i of [0,NS]){
      const L=loops[i],c=L.reduce((a,p)=>a.add(p),new THREE.Vector3()).multiplyScalar(1/L.length);
      const cp=[];for(let j=0;j<M-1;j++){const a=L[j],b=L[j+1];cp.push(c.x,c.y,c.z,a.x,a.y,a.z,b.x,b.y,b.z);}
      const cg=new THREE.BufferGeometry();cg.setAttribute('position',new THREE.Float32BufferAttribute(cp,3));
      cg.setAttribute('uv',new THREE.Float32BufferAttribute(new Array(cp.length/3*2).fill(0),2));
      cg.computeVertexNormals();
      const nn=new THREE.Vector3().fromBufferAttribute(cg.attributes.normal,0);
      if(nn.z*Math.sign(L[0].z)<0){const P=cg.attributes.position.array;for(let k=0;k<P.length;k+=9)for(let q=0;q<3;q++){const t=P[k+3+q];P[k+3+q]=P[k+6+q];P[k+6+q]=t;}cg.computeVertexNormals();}
      fabric.push(cg);
    }
  }

  // --- Seat cushion: a soft superelliptic pad, front just past the arms. -------------
  {
    const sh=new THREE.Shape(),n=48,ax=.245,az=.235,cx=.035,e=2/4.2;
    for(let k=0;k<n;k++){
      const t=k/n*Math.PI*2,c=Math.cos(t),s=Math.sin(t);
      const x=cx+ax*Math.sign(c)*Math.pow(Math.abs(c),e),y=az*Math.sign(s)*Math.pow(Math.abs(s),e);
      k?sh.lineTo(x,y):sh.moveTo(x,y);
    }
    const g=new THREE.ExtrudeGeometry(sh,{depth:.045,bevelEnabled:true,bevelThickness:.022,bevelSize:.022,bevelSegments:4,curveSegments:8});
    g.rotateX(-Math.PI/2).translate(0,.405,0);   // y .383-.472
    g.computeVertexNormals();
    fabric.push(flat(g));
  }

  // Shallow upholstered pan spanning the original 13 mm gap between
  // mechanism and pad. It also seats the lower edge of the tub shell.
  const pan=new THREE.LatheGeometry([[0,.357],[.2,.357],[.239,.358],[.252,.363],
    [.257,.372],[.257,.381],[.25,.388],[0,.388]].map(p=>new THREE.Vector2(...p)),40);
  pan.scale(.98,1,1).translate(.008,0,0);
  const {position,uv}=pan.attributes;
  for(let i=0;i<position.count;i++)uv.setXY(i,position.getX(i),position.getZ(i));
  fabric.push(flat(pan));

  // A broad, soft occlusion beneath the seat plus smaller patches at the
  // actual contacts. The layout follows each swivel chair.
  function shade(dx,dz,rx,rz,a,alpha){
    const g=new THREE.RingGeometry(0,1,16,4),p=g.attributes.position;
    const rgba=new Float32Array(p.count*4);
    for(let i=0;i<p.count;i++){
      const d=Math.hypot(p.getX(i),p.getY(i));
      rgba[i*4+3]=alpha*Math.pow(Math.max(0,1-d*d),2.6);
    }
    g.setAttribute('color',new THREE.BufferAttribute(rgba,4));
    shadows.push(g.scale(rx,rz,1).rotateX(-Math.PI/2).translate(dx,0,dz).rotateY(a));
  }
  shade(0,0,.37,.37,0,.19);

  // --- Swivel and five-star base (dark, satin). ---------------------------------------
  const cyl=(rt,rb,h,y,seg=20)=>new THREE.CylinderGeometry(rt,rb,h,seg).translate(0,y,0);
  dark.push(flat(new THREE.BoxGeometry(.24,.03,.26).translate(.02,.355,0)));   // seat plate
  dark.push(flat(new THREE.BoxGeometry(.12,.05,.16).translate(.02,.318,0)));   // tilt mechanism
  dark.push(flat(cyl(.026,.026,.20,.21)));                                     // gas column
  dark.push(flat(cyl(.034,.046,.12,.135)));                                    // column shroud
  dark.push(flat(cyl(.052,.058,.05,.092)));                                    // hub
  const tire=flat(new THREE.LatheGeometry([[0,-.0065],[.022,-.0065],[.026,-.004],
    [.026,.004],[.022,.0065],[.017,.0065],[.016,.005],[0,.005]].map(p=>new THREE.Vector2(...p)),16)
    .rotateX(Math.PI/2));
  for(let k=0;k<5;k++){
    const a=k/5*Math.PI*2+Math.PI/10;
    // Leg: tapered, falling slightly to the caster.
    const leg=new THREE.BoxGeometry(.29,.032,.042,4,1,1);
    const P=leg.attributes.position;
    for(let i=0;i<P.count;i++){const x=P.getX(i),t=(x+.145)/.29;P.setZ(i,P.getZ(i)*(1-.35*t));P.setY(i,P.getY(i)*(1-.25*t)-.022*t);}
    leg.computeVertexNormals();
    leg.translate(.035+.145,.098,0).rotateY(a);
    dark.push(flat(leg));
    // Swivel pin, fork and axle through a pair of separately rolled tyres.
    const wheelX=.327;
    dark.push(flat(cyl(.013,.014,.028,.065,12).translate(.315,0,0).rotateY(a)));
    dark.push(flat(new THREE.BoxGeometry(.028,.036,.009).translate(.322,.039,0).rotateY(a)));
    dark.push(flat(new THREE.CylinderGeometry(.006,.006,.04,12).rotateX(Math.PI/2)
      .translate(wheelX,.026,0).rotateY(a)));
    shade(.198,0,.184,.078,a,.085);
    shade(wheelX,0,.059,.055,a,.19);
    for(const z of [-.012,.012]){
      dark.push(tire.clone().translate(wheelX,.026,z).rotateY(a));
      shade(wheelX,z,.024,.015,a,.37);
    }
  }
  const clean=gs=>gs.map(g=>{for(const k of Object.keys(g.attributes))if(!['position','normal','uv'].includes(k))g.deleteAttribute(k);return g;});
  return {fabric:mergeGeometries(clean(fabric)),dark:mergeGeometries(clean(dark)),shadow:mergeGeometries(shadows)};
}
