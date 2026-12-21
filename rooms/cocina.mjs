// Room module: cocina. Owned by this room's builder; see rooms.mjs for ctx.
// Use ctx.THREE (never a second copy of three), ctx.group for new objects, and keep
// edits inside this room's zone (scripts/rooms/cocina.json).
//
// Render 9, round 5 (owner's notes):
// - Stone: the kitchen's own stone (region kitchen, and the laundry's worktop and
//   splashback, G14 / J06) takes a calm "fiorito" map made by scripts/cocina_textures.py.
// - Oak: the photographed white oak veneer (Poly Haven, CC0, already loaded for `wood`)
//   with a longer tile, more grain contrast and a warm mid-brown tint.
// - Ceiling (H04, D02): white plastic paint at 2.20 m with the coffer at 2.55 m over the
//   island and the two F05 rails along it (all exported; the paint is the house's).
// Round 6:
// - Stools: the exported ones were replaced by G12 / J02's oak stools until 18/11/2026;
//   now render 9's upholstered ones (owner), see stools().
// - Contact shadows (soft decals) along the island base (the stools' are baked since 18/11/2026).
// - The induction hob (seen edge-on, it read as a black sink) gets a satin sheen.
// - The back wall darkens a little more towards the worktop, as in render 9.
// - Props of render 9: a ceramic vase with leafy branches on the back worktop and a
//   bowl of fruit on the island.
// Round 7 (critics: flat dull light, no contact shadows, plastic stools, repeated
// low-resolution wood and stone without credible joints):
// - Light profile of the back wall measured on render 9 against our capture: a short
//   bright wash under the slot, a plateau and a lighter backsplash (material gains by
//   height, no light added), and the stone relief catches that light from above.
// - Island in shade: the cheeks lose the round-5 boost, the recessed front darkens under
//   the overhang, the worktop takes the light. Ceiling paint lighter and less orange.
// - Contact shadows in the kitchen floor's own shader (its baked light, analytically
//   occluded by the island footprint and each stool leg), replacing round 6's decals.
// - Stools: felted wool upholstery (Poly Haven Caban, CC0) instead of channel seams,
//   glides under the legs.
// - Oak fronts: Oak Veneer 01 (Poly Haven, CC0, 2k, real 1.83 m scale); every front its
//   own cut of the veneer and its own tone. Stone: every slab its own cut, the print
//   contrast lowered and a large-scale cloud so the 1.82 m tile no longer repeats.
// Stone from the render (owner: the stone was the biggest difference with render 9):
// - The procedural strokes read as embossed wallpaper. Both maps are now synthesised
//   from render 9's own stone (scripts/cocina_textures.py): small dense curls on the back
//   wall, larger ochre swirls on a cleaner cream ground on the island. No relief.
// - The island cheeks keep the bake's light (r7 darkened them to 0.66: measured on the
//   render, the cheek in shade is as light as ours without it).
// Designer's stone (15/10/2026): render 9's travertine gives way to the quartzite the
// designer sent (white-grey, olive-beige veins; scripts/cocina_textures.py), one photo
// of a whole 320 x 195 cm slab. Every piece is cut from inside one slab, lying or
// standing, whichever fits; the tall wall panel (3.4 m) is two bookmatched halves.
// No cloud: the slab has its own.
// Taj Mahal (13/11/2026, owner's choice): worktops, island, desayunador and wall linings
// are natural Taj Mahal quartzite, 2 cm, polished (roughness .14, the room's reflections),
// in the photo's own warm cream; the photo is one 320 x 240 cm slab. The lavadero
// is Laminam «Taj Mahal» porcelain (DNA finish: matte, slightly textured), as are the
// vanity tops of the three baths. Slab layout shared with them in rooms/slab.mjs.

import {planar} from '../reflejos.mjs?v=14f7872837';
import {kitchenInteriors} from './interiores-cocina.mjs?v=cd361452d1';
import {mergeGeometries} from '../assets/jsm/utils/BufferGeometryUtils.js';
import {upholstery,CHAIR_WEAVE} from './salon.mjs?v=b73884353d';
import {QUARTZITE,STONE_WHITE,pieceSeeds,slabLayout,slabStone,laminam} from './slab.mjs?v=ab45461615';
import {construir} from '../motor/construir.mjs?v=0d6cf5af10';
import DATOS from '../datos/cocina.json?v=24b45b0ff5' with {type:'json'};

// Measures and pieces in datos/cocina.json (parametros['rooms/cocina.mjs'], objetos): edit there and
// reload. LAUNDRY: lavadero worktop, front, upstands and splashback (G14 / J06). VERSION: texture and
// shader keys (slab.mjs is imported as ?v=tm1 above). STOOLS: B01 stool footprints (plan x ranges)
// on the island's north side, their centre at plan y STOOL_Y (back band 467.7-471.4). ISLAND
// (kitchen_geometry.py, plan units): stone cheeks, recessed front, worktop.
const P=DATOS.parametros['rooms/cocina.mjs'];
const {ZONE,LAUNDRY,VERSION,STOOLS,STOOL_Y,ISLAND,WALL_GAIN}=P;
export const textureURLs=[`./assets/rooms/cocina/stone.webp?v=${VERSION}`,
  ...['laminam','laminam_nor'].map(n=>`./assets/rooms/banos/${n}.webp?v=${VERSION}`)];
const PIEZA=Object.fromEntries(DATOS.objetos.filter(o=>o.id.startsWith('cocina-')).map(o=>[o.id,o]));
// WALL_GAIN: back wall stone, height (m) -> gain over the baked light. Baked irradiance measured on
// the wall (main run, x 10.1-12.6): 1.73 at 0.95 m, 2.2 at 1.3, 2.57 at 1.5, 3.9 at 1.75,
// 5.2 at 1.85, 10.8 at 1.95, 19.5 at 2.0, 40.5 at 2.1 (the wash tails off over 60 cm).
// Render 9 has a bright band only 15-20 cm deep over an even plateau that is a little
// lighter towards the worktop and 1.3x ours: the product here is 2.9-3.3 from 0.95 to
// 1.85 m, then the band rises to 4x the plateau (see review-loop/proposals/r7-cocina.md).
const curve=(pts,v)=>pts.slice(1).reduce((s,[x,g],i)=>`mix(${s},${g.toFixed(3)},smoothstep(${pts[i][0].toFixed(3)},${x.toFixed(3)},${v}))`,pts[0][1].toFixed(3));

export async function apply(ctx){
  const {THREE,mats}=ctx;
  const stoneMap=await ctx.loadTexture(`./assets/rooms/cocina/stone.webp?v=${VERSION}`);

  // --- Stone (back wall lining, worktops, island) -----------------------------------
  const [cx0]=ctx.plan(ISLAND.cheeks[0][1],0),[cx1]=ctx.plan(ISLAND.cheeks[1][0],0);
  const [,frontZ]=ctx.plan(0,ISLAND.front);
  // The back-wall lining has no joints since 18/11/2026 (owner): its 2.78 m fit one slab.
  const joints=[];
  // Mirrored repeat: a piece larger than the slab meets the slab's own edge, no seam.
  stoneMap.wrapS=stoneMap.wrapT=THREE.MirroredRepeatWrapping;
  for(const piece of ctx.splitExported({material:'kitchenStone',region:'kitchen',box:ZONE})){
    // instalaciones can finish the two Schock sinks while the stone map
    // is still loading. As in the lavadero, a bowl has no baked UV set.
    // Keep its probe-lit composite instead of reapplying the quartzite.
    if(!piece.geometry.getAttribute('uv1'))continue;
    const m=piece.material;
    slabLayout(THREE,piece.geometry,pieceSeeds(THREE,piece.geometry),joints,QUARTZITE.slab);
    const island=piece.userData.exported.layer==='island';
    // The photo's own cream, at the luminance the bluish crosscut base had; polished. The
    // kitchen's warm baked light over-saturates it (tan, not cream): a slightly cooler tint.
    m.color.setScalar(STONE_WHITE).multiply(new THREE.Color().setRGB(.96,1.0,1.07));m.roughness=QUARTZITE.roughness;
    slabStone(m,{map:stoneMap,shade:`{float vert=1.0-smoothstep(.5,.8,abs(houseNormal.y));
        ${island?`
        // Island in the shade of its worktop: the cheeks (x outside the recess) keep the
        // bake's light; the recessed front keeps the bake's own shade under the 36 cm
        // overhang (0.63 at 0.8 m, 1.2 at 0.3 m).
        float cheek=1.0-step(${cx0.toFixed(3)},houseWorld.x)*step(houseWorld.x,${cx1.toFixed(3)});
        float recess=(1.0-cheek)*step(${(frontZ-.03).toFixed(3)},houseWorld.z);
        float body=mix(1.0,1.1,recess)*mix(.8,1.0,smoothstep(.02,.22,houseWorld.y));
        diffuseColor.rgb*=houseWorld.y>.875?1.9:mix(1.0,body,vert);
        #ifndef LIVE_LIGHT
        // Contact of the raised glass in the baked fallback.
        vec2 rimDist=abs(houseWorld.xz-vec2(9.59855,-2.11005))-vec2(.32985,.25224);
        float contact=(1.-smoothstep(.0,.005,length(max(rimDist,vec2(0.)))))*step(.899,houseWorld.y);
        diffuseColor.rgb*=1.-.33*contact;
        #endif
        `:`
        diffuseColor.rgb*=mix(1.5,${curve(WALL_GAIN,'houseWorld.y')},vert);
        // Warm golden band under the slot, a calmer cream below (render 9).
        diffuseColor.rgb*=mix(vec3(1.0),mix(vec3(1.0),vec3(1.05,.98,.86),smoothstep(1.8,2.1,houseWorld.y)),vert);`}}`,
      key:'cocina-stone-'+VERSION+(island?'-island':'')});
  }
  // Lavadero (G14 / J06): Laminam «Taj Mahal» (front, upstand, splashback, worktop), on
  // its own baked light. The sink bowl is probe-lit granite composite (I02 Schock,
  // rooms/instalaciones.mjs dropped its lightmap UVs): it is left to that module.
  await laminam(ctx,ctx.splitExported({material:'kitchenStone',region:'shared',box:LAUNDRY}).filter(p=>p.geometry.getAttribute('uv1')),'lavadero',VERSION);

  // The kitchen fronts are «rechapado de roble natural» (G10-G12), the same oak as every
  // other piece of joinery: export_world.py gives them the shared 'wood' material.

  // --- Induction hob on the island ---------------------------------------------------
  // The dark glass and its four white printed zones use the B01 island
  // dimensions. Filter the print to the screen footprint on oblique views.
  {
    const box=[[9.25,.89,-2.38],[9.95,.92,-1.84]];
    ctx.removeExported({material:'hobMark',region:'kitchen',box});
    for(const piece of ctx.splitExported({material:'ovenGlass',region:'kitchen',box})){
      const m=piece.material,prior=m.onBeforeCompile;m.color.set('#202224');m.roughness=.113;m.metalness=0;
      m.onBeforeCompile=(shader,r)=>{
        prior.call(m,shader,r);
        planar(shader,'hob');
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec2 hPos=lpWorld.xz;
          float zoneLine=min(min(abs(length(hPos-vec2(9.4445,-2.2051))-.105),abs(length(hPos-vec2(9.7513,-2.015))-.105)),
            min(abs(length(hPos-vec2(9.4427,-1.9781))-.055),abs(length(hPos-vec2(9.753,-2.242))-.055)));
          vec2 control=hPos-vec2(9.598,-1.896);
          // Screen print, no lit indicator on an idle appliance. Leave
          // a notch in the power ring for the centre stroke.
          float pad=max(abs(length(control)-.008),min(.003-abs(control.x),-control.y));
          pad=min(pad,max(abs(control.x),abs(control.y+.006)-.005));
          vec2 slider=vec2(abs(control.x)-.038,control.y);
          float keys=min(max(abs(slider.x)-.006,abs(slider.y)),max(abs(slider.x),abs(slider.y)-.006)+(control.x>0.?0.:1.));
          vec2 selectButtons=abs(vec2(abs(control.x)-.082,control.y))-vec2(.0056);
          float selector=abs(length(selectButtons)-.0032);
          vec2 timer=control-vec2(.130,0.);
          float dial=abs(length(timer)-.008);
          dial=min(dial,max(abs(timer.x),abs(timer.y+.0026)-.0026));
          dial=min(dial,max(abs(timer.y),abs(timer.x-.002)-.002));
          float dPrint=min(min(zoneLine,selector),min(dial,min(pad,keys)));
          float footprint=max(.0004,.54*length(fwidth(hPos)));
          float ink=(1.-smoothstep(.00035,.00035+footprint,dPrint))*min(1.,.0011/footprint);
          float fGlass=pow(1.-abs(dot(normal,normalize(vViewPosition))),4.);
          // Sample above the hob, clear of the old discs in the bake.
          vec3 overhead=probeIrradiance(lpWorld+vec3(0.,.16,0.),vec3(0.,1.,0.))*RECIPROCAL_PI*gain;
          vec2 edgeDist=vec2(.32985,.25224)-abs(hPos-vec2(9.59855,-2.11005));
          float lip=min(edgeDist.x,edgeDist.y);
          float border=smoothstep(.002,.0035,lip);
          vec3 enamel=vec3(.017,.020,.023)*overhead*mix(.48,1.,border);
          vec3 hob=enamel;
          #ifdef USE_ENVMAP
            vec3 glassEnv=getIBLRadiance(geometryViewDir,normal,.102);
            if(reflEnabled>.5)glassEnv=surfaceReflection(glassEnv,lpWorld,inverseTransformDirection(normal,viewMatrix),.065);
            hob+=min(glassEnv,vec3(5.))*(.042+.31*fGlass);
          #endif
          float polish=(1.-smoothstep(.00022,.00022+footprint,abs(lip-.0026)))*min(1.,.00068/footprint);
          hob+=overhead*.068*polish;
          outgoingLight=mix(hob,vec3(.47,.47,.455)*overhead,ink*.76);
          #include <opaque_fragment>`);
      };
      m.customProgramCacheKey=()=>'cocina-hob-'+VERSION;m.needsUpdate=true;
    }
  }

  floorContact(ctx);
  await stools(ctx);
  props(ctx);
  if(ctx.fronts)kitchenInteriors(ctx);
}

// --- Contact shadows in the floor ---------------------------------------------------------
// The kitchen floor keeps its baked light and material; its own copy multiplies the light
// by an analytic occlusion: the island footprint (cheeks and the recessed carcass under
// the overhang). The stools' broad shadow is in the bake. Only resolve
// the last few millimetres of ambient contact around each actual glide.
function floorContact(ctx){
  const plan=(x,y)=>ctx.plan(x,y).map(v=>v.toFixed(4));
  const box=(x0,y0,x1,y1)=>{const [a,b]=plan(x0,y0),[c,d]=plan(x1,y1);return `vec4(${a},${b},${c},${d})`;};
  const centres=STOOLS.map(([x0,x1])=>plan((x0+x1)/2,STOOL_Y));
  const rects=[box(563.12,ISLAND.y0,576.58,ISLAND.y1),box(702.41,ISLAND.y0,715.87,ISLAND.y1),box(576.58,ISLAND.front,702.41,ISLAND.y1)];
  const code=`
    #ifndef LIVE_LIGHT
    float cocinaAO=1.0;
    {vec2 q=houseWorld.xz;
    float d=1e3;
    ${rects.map(r=>`{vec4 r=${r};vec2 c=(r.xy+r.zw)*.5,h=abs(r.zw-r.xy)*.5;vec2 o=abs(q-c)-h+.12;d=min(d,length(max(o,0.0))+min(max(o.x,o.y),0.0)-.12);}`).join('\n')}
    d=max(d,0.0);
    cocinaAO*=1.0-.38*exp(-d/.04)-.15*exp(-d/.25);
    vec2 legs=vec2(${P.TABURETE.L.toFixed(5)});
    float footD=1e3;
    ${centres.map(([x,z])=>`footD=min(footD,length(abs(q-vec2(${x},${z}))-legs));`).join('\n')}
    cocinaAO*=1.-.53*exp(-max(0.,footD-.012)/.009);
    }
    bakedE*=cocinaAO;radiance*=cocinaAO;
    #endif
  `;
  for(const piece of ctx.splitExported({material:'floor',region:'kitchen',box:[[7.3,-.2,-3.66],[13.4,.2,-.2]]})){
    const m=piece.material,prior=m.onBeforeCompile;
    m.onBeforeCompile=(shader,r)=>{
      prior.call(m,shader,r);
      shader.fragmentShader=shader.fragmentShader.replace('float inside=max(baked,lpCover);',code+'\nfloat inside=max(baked,lpCover);');
    };
    m.customProgramCacheKey=()=>'cocina-floor-'+VERSION;m.needsUpdate=true;
  }
}

// --- Stools of render 9 ----------------------------------------------------------------
// Owner, 18/11/2026: the stools of render 9, not G12 / J02's oak ones. A round upholstered
// seat (Ø 40 cm, top at 0,70) with a low upholstered back band round its rear half on a
// bronze hoop, four straight bronze legs (Ø 19 mm) and a footrest frame at 0,27. Four, on
// the B01 footprints (the render has five on a longer island).
async function stools(ctx){
  const {THREE}=ctx;
  // Drop the exported stools: upholstery (kitchenFabric) and frames (kitchenBronze).
  const [bx0,bz0]=ctx.plan(570,458),[bx1,bz1]=ctx.plan(710,500);
  ctx.removeExported({material:['kitchenFabric','kitchenBronze'],region:'kitchen',box:[[bx0,-.1,bz0],[bx1,1.0,bz1]]});
  const fabric=await upholstery(ctx,ctx.mats.kitchenFabric,{...CHAIR_WEAVE,color:'#958a7f',key:'cocina-taburete'});
  const bronze=ctx.cloneMaterial(ctx.mats.kitchenBronze);bronze.color.set('#c09a62');bronze.metalness=.7;bronze.roughness=.32;  // satin brass-bronze of render 9
  bronze.vertexColors=true;
  const {soft,metal}=stoolGeometry(THREE),softAll=[],metalAll=[];
  for(const [x0,x1] of STOOLS){
    const [x,z]=ctx.plan((x0+x1)/2,STOOL_Y),cover=soft.clone();
    const uv=cover.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)+.053*softAll.length);
    softAll.push(cover.translate(x,0,z));metalAll.push(metal.clone().translate(x,0,z));
  }
  const g=new THREE.Group();g.name='Cocina taburetes';
  g.add(new THREE.Mesh(mergeGeometries(softAll),fabric),new THREE.Mesh(mergeGeometries(metalAll),bronze));
  ctx.group.add(g);ctx.lightRuntimeObject(g);
}

// Local axes: seat faces +Z. Indexed buffers for the four stools, two draws.
export function stoolGeometry(T){
  const {SEAT,HOOP,BACK,L}=P.TABURETE;
  const {r,edge,y0,y1}=SEAT,metal=[],glides=new Set();
  const profile=[new T.Vector2(0,y0+.004)];
  for(const upper of [false,true]){
    for(let i=0;i<=6;i++){
      const a=(i/6-(upper?0:1))*Math.PI/2;
      profile.push(new T.Vector2(r-edge+edge*Math.cos(a),(upper?y1-edge:y0+edge)+edge*Math.sin(a)));
    }
  }
  profile.push(new T.Vector2(r*.55,y1+.006),new T.Vector2(0,y1+.008));
  // Flat cuts on the cushion's top and bottom, cylindrical grain on the
  // separate edge band. Keep the angular seam outside the triangles.
  const cuts=[[0,5],[4,11],[10,profile.length]].map(([start,end],panel)=>{
    const g=new T.LatheGeometry(profile.slice(start,end),40),{uv,position:p,normal:n}=g.attributes;
    for(let i=0;i<p.count;i++){
      if(panel===1)uv.setXY(i,uv.getX(i)*2*Math.PI*r,p.getY(i));
      else uv.setXY(i,p.getX(i),p.getZ(i));
      n.setXYZ(i,...new T.Vector3().fromBufferAttribute(n,i).normalize());
    }
    return g;
  });
  const soft=mergeGeometries([...cuts,backCover(T,BACK)]);
  const {normal,position}=soft.attributes,colors=new Float32Array(normal.count*3);
  for(let i=0;i<normal.count;i++){
    const radial=Math.hypot(position.getX(i),position.getZ(i));
    const inward=(normal.getX(i)*position.getX(i)+normal.getZ(i)*position.getZ(i))<0;
    const inside=position.getY(i)>HOOP.y&&inward&&radial<BACK.r;
    const v=(.62+.38*T.MathUtils.smoothstep(normal.getY(i),-.9,.4))*(inside?.85:1);
    colors.fill(v,3*i,3*i+3);
  }
  soft.setAttribute('color',new T.BufferAttribute(colors,3));

  const arc=[],a0=-Math.PI/2-BACK.arc/2;
  for(let i=0;i<=24;i++){
    const a=a0+BACK.arc*i/24;
    arc.push(new T.Vector3(Math.cos(a)*HOOP.r,HOOP.y,Math.sin(a)*HOOP.r));
  }
  metal.push(new T.TubeGeometry(new T.CatmullRomCurve3(arc),40,.0075,10,false));
  for(const p of [arc[0],arc.at(-1)])metal.push(new T.SphereGeometry(.0075,10,6).translate(...p));
  const legs=[[-L,-L],[L,-L],[L,L],[-L,L]];
  for(const [x,z] of legs){
    metal.push(rod(T,[x,.008,z],[x,y0-.005,z],.0095,14));
    const glide=new T.CylinderGeometry(.011,.012,.008,14).translate(x,.004,z);
    glides.add(glide);metal.push(glide);
    if(z<0){
      // A 33 mm offset separates the leg centres from the hoop. Return the
      // rear posts to it, clearing the upholstered seat and preserving B01.
      const k=(HOOP.r+.011)/Math.hypot(x,z);
      metal.push(tubeAlong(T,[[x,y0-.005,z],[x,y0+.014,z],[x*k,y1-.006,z*k],
        [x*k,HOOP.y-.012,z*k],[x*k,HOOP.y,z*k]],.0095,9,12));
      metal.push(new T.SphereGeometry(.0095,12,6).translate(x*k,HOOP.y,z*k));
    }else metal.push(new T.SphereGeometry(.0095,12,6).translate(x,y0-.005,z));
  }
  for(let i=0;i<4;i++){
    const [x0,z0]=legs[i],[x1,z1]=legs[(i+1)%4];
    metal.push(rod(T,[x0,.27,z0],[x1,.27,z1],.0075,10));
  }
  for(const z of [-L,L])metal.push(rod(T,[-L,y0-.005,z],[L,y0-.005,z],.0075,10));
  // Contact on the glides, below the seat and at the backrest ring.
  for(const part of metal){
    const {position:p,normal:n}=part.attributes,shade=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const h=p.getY(i),d=Math.hypot(p.getX(i),p.getZ(i));
      const contact=.36*Math.exp(-Math.abs(h-y0)*66)*(1-T.MathUtils.smoothstep(r-.015,r+.03,d))
        +.47*Math.exp(-Math.abs(h-HOOP.y)*90)*T.MathUtils.smoothstep(-1,1,n.getY(i));
      const ao=(.76+.18*n.getY(i))*(1-contact);
      shade.fill(glides.has(part)?.12:ao,3*i,3*i+3);
    }
    part.setAttribute('color',new T.BufferAttribute(shade,3));
  }
  return {soft,metal:mergeGeometries(metal)};
}

// A continuous upholstered back, with rounded ends and shallow compression
// at the seven stitch lines seen on the studio perspective.
function backCover(T,{r,y,arc,tube,squash}){
  const rows=[],sides=14,points=[],uv=[],indices=[];
  for(let i=4;i>0;i--)rows.push([0,-i*Math.PI/8,0]);
  for(let i=0;i<8;i++)for(const f of [0,.045,.24,.50,.76,.955]){
    const tuck=i&&f===0?.0015:0;
    rows.push([(i+f)/8,0,tuck]);
  }
  for(let i=0;i<=4;i++)rows.push([1,i*Math.PI/8,0]);
  for(const [i,[t,cap,tuck]] of rows.entries()){
    const a=(t-.5)*arc-Math.PI/2,c=Math.cos(a),s=Math.sin(a);
    const radius=(tube-tuck)*Math.cos(cap),offset=tube*Math.sin(cap);
    for(let j=0;j<=sides;j++){
      const b=2*Math.PI*j/sides-Math.PI/2,d=r+radius*Math.cos(b);
      points.push(d*c-offset*s,y+radius*Math.sin(b)*squash,d*s+offset*c);
      uv.push(t*arc*r+tube*cap,b*tube*(1+squash)*.5);
      if(i&&j){
        const p=points.length/3-1,q=p-sides-1;
        if(i>1)indices.push(q-1,q,p);
        if(i<rows.length-1)indices.push(q-1,p,p-1);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  // Smooth the joined edge and give the end poles their exact tangent.
  const n=g.attributes.normal,v=new T.Vector3(),w=new T.Vector3();
  for(let i=1;i<rows.length-1;i++){
    const k=i*(sides+1);
    v.fromBufferAttribute(n,k).add(w.fromBufferAttribute(n,k+sides)).normalize();
    n.setXYZ(k,...v);n.setXYZ(k+sides,...v);
  }
  for(const sign of [-1,1]){
    const a=sign*arc/2-Math.PI/2,k=sign<0?0:(rows.length-1)*(sides+1);
    for(let j=0;j<=sides;j++)n.setXYZ(k+j,-sign*Math.sin(a),0,sign*Math.cos(a));
  }
  return g;
}

function rod(THREE,a,b,r,seg,rTop=r){
  const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),d=B.clone().sub(A),L=d.length();
  const g=new THREE.CylinderGeometry(rTop,r,L,seg,1,true);g.translate(0,L/2,0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()));
  return g.translate(A.x,A.y,A.z);
}
function tubeAlong(THREE,points,r,seg=12,rad=5){
  const g=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),seg,r,rad,false);
  return g;
}

// --- Props of render 9: vase with branches, fruit bowl ----------------------------------
function props(ctx){
  const {THREE}=ctx;
  let seed=9;const rnd=()=>((seed=(seed*16807)%2147483647)-1)/2147483646;

  // Vase on the back worktop, right of the tap (seen from the pose), against the wall; the fruit
  // bowl on the island, on the side away from the hob: objetos cocina-jarron, cocina-frutero and
  // cocina-fruta (built below). The branches start at the vase's mouth (FLORERO).
  const pieza=id=>construir(PIEZA[id],{THREE,vars:{...P,plan:ctx.plan}});
  const [vx,vz]=ctx.plan(...P.FLORERO.plano),vy=P.FLORERO.y;
  const twigs=[],leaves=[];
  const leafShape=new THREE.Shape();leafShape.moveTo(0,0);leafShape.quadraticCurveTo(.009,.012,0,.03);leafShape.quadraticCurveTo(-.009,.012,0,0);
  const leafBase=new THREE.ShapeGeometry(leafShape,3);
  const stem=(start,dir,len,depth)=>{
    const pts=[start];let p=new THREE.Vector3(...start),d=new THREE.Vector3(...dir).normalize();
    const n=5;for(let i=1;i<=n;i++){
      d.add(new THREE.Vector3((rnd()-.5)*.35,.05,(rnd()-.5)*.35)).normalize();
      p=p.clone().addScaledVector(d,len/n);pts.push(p.toArray());
    }
    twigs.push(tubeAlong(THREE,pts,depth?.0012:.0022,10,4));
    const curve=new THREE.CatmullRomCurve3(pts.map(q=>new THREE.Vector3(...q)));
    const count=depth?7:10;
    for(let i=0;i<count;i++){
      const t=.25+.75*i/(count-1),q=curve.getPoint(t),tan=curve.getTangent(t);
      const l=leafBase.clone(),s=.75+rnd()*.5;l.scale(s,s,s);
      const side=i%2?1:-1;
      l.rotateZ(side*(.7+rnd()*.5));l.rotateX(-.3+rnd()*.6);
      l.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),tan));
      l.translate(q.x,q.y,q.z);leaves.push(l);
    }
    if(!depth)for(let k=0;k<2;k++){
      const t=.35+.3*k,q=curve.getPoint(t),tan=curve.getTangent(t);
      const off=new THREE.Vector3(rnd()-.5,0,rnd()-.5).normalize().multiplyScalar(.9);
      stem(q.toArray(),tan.clone().add(off).toArray(),len*.45,1);
    }
  };
  const mouth=[vx,vy+P.FLORERO.boca,vz];
  for(const [dx,dz,len] of [[-.35,.05,.36],[.3,-.1,.42],[.05,-.25,.3],[-.1,.2,.33],[.45,.15,.27]])stem(mouth,[dx,1,dz],len,0);

  const g=new THREE.Group();g.name='Cocina atrezo';
  const twigMat=new THREE.MeshStandardMaterial({color:'#4a3b2c',roughness:.8});
  const leafMat=new THREE.MeshStandardMaterial({color:'#6c7048',roughness:.7,side:THREE.DoubleSide});
  g.add(pieza('cocina-jarron'),new THREE.Mesh(mergeGeometries(twigs),twigMat),
    new THREE.Mesh(mergeGeometries(leaves.map(l=>l.toNonIndexed())),leafMat),
    pieza('cocina-frutero'),pieza('cocina-fruta'));
  ctx.group.add(g);ctx.lightRuntimeObject(g);
}

