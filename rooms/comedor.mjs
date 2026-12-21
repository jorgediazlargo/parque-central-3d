// Room module: comedor. Owned by this room's builder; see rooms.mjs for ctx.
// Use ctx.THREE (never a second copy of three), ctx.group for new objects, and keep
// edits inside this room's zone (scripts/rooms/comedor.json).
//
// Render 2 dining chairs: the exported ones (model_source.chair) had a 12-sided tube
// for a back and baked light on a coarse atlas, so their upholstery read as faceted and
// blotchy. They are rebuilt at the same places as smooth parametric upholstery (round
// seat cushion, curved band back with rounded ends, slim dark legs whose rear pair
// rises into the back), with metric UVs for the shared linen and probe light.
// The shared catalogue batches all six chairs by material.
//
// Round 7 (render 2):
// - F05 has no wall light in the dining room (its light is the cove and the pendant
//   over the table, both exported): the linear wall light of render 2 is gone.
// - Table top rebuilt (the exported one had stretched, vertical grain on its edge):
//   100 x 237 cm, R 10 cm corners, crisp 2 cm edge with a rounded arris and an
//   undercut below, oak veneer running the length on the top and round the edge.
// - Contact at the chairs and pedestals comes from the shared light solver.
//
// Table (15 Oct, plan over renders 24 Oct): the B01 rectangle of 100 x 237 cm with
// R 10 cm corners (not the racetrack of renders 2 and 2a), at the execution project's
// B01 position (5 cm east of the older one, chairs with it); honey oak less orange; the two dark B01 drum
// pedestals become oak ones, slim under the top and flaring to the floor; and the
// small stone cylinder in the middle becomes the wide, low taupe bowl of the render.

import {oliveTree} from '../olivo.mjs?v=3acefffeba';
import {diningParts,leafJacquard} from '../motor/asientos.mjs?v=8057717d43';
import {upholstery,CHAIR_WEAVE} from './salon.mjs?v=d8f9d88ed4';
import DATOS from '../datos/salon-comedor.json?v=dd6b2cc5ea' with {type:'json'};

// All measures in datos/salon-comedor.json (parametros of this module), world metres:
//   CHAIRS     seat centres of the six exported chairs (measured from house.bin) and which side their back
//              is on: west row backs to -x, east row to +x.
//   PEDESTALS  the two table pedestals [x, z]; TABLE the top's rectangle in plan.
//   TOP        top: underside, top, corner radius, rounded arris, crisp edge, undercut.
//   PEDESTAL   radii (m) under the top, slimmest, at the floor; the waist height.
//   BOWL       at the B01 'Cuenco comedor' point: outer radius, height, wall, foot ring.
//   OAK        oak tint: cool, like the kitchen oak, because the coves and downlights over the table
//              are warm; the top then reads honey (R/G 1.34-1.45, G/B 1.4-1.55 on screen; renders 2
//              and 2a: 1.4 / 1.5), not orange. CLAY: stoneware bowl; FIGURE: share of the veneer figure kept.
//   SEAT, BACK the chairs' seat cushion and curved band back (BACK.half: 62°).
const {CHAIRS,PEDESTALS,TABLE,TOP,PEDESTAL,BOWL,OAK,CLAY,FIGURE,SEAT,BACK}=DATOS.parametros['rooms/comedor.mjs'];

export async function apply(ctx){
  const {THREE}=ctx;
  // The cove wash of the raised ceiling is now shared (lightmap.mjs upCoves).
  // Drop the exported chairs (cushions, backs, legs); the table stays.
  const boxes=CHAIRS.map(([x,z,s])=>[[x-.32,-.1,z-.26],[x+.32,1.0,z+.26]]);
  // Remove using the original drawing so the outer edge is not left behind.
  for(const [i,[x,z,side]] of CHAIRS.entries()){
    if(i===1)continue;
    const dx=x-(side<0?11.403:12.233);
    boxes[i][0][0]-=dx;boxes[i][1][0]-=dx;
    const name='Comedor '+(side<0?'oeste ':'este ')+(i%3)+' ';
    for(const c of ctx.data.colliders)if(c.name.startsWith(name))for(const p of c.poly)p[0]+=dx;
  }
  ctx.removeExported({material:['fabric','dark'],box:boxes});

  // Dining chairs use the same weave as the lounge pair, with a fainter pattern.
  const fabric=await upholstery(ctx,ctx.mats.linen,{...CHAIR_WEAVE,color:'#918477',key:'dining',pattern:{texture:leafJacquard(THREE),tile:.185,k:.41}});
  const legs=ctx.cloneMaterial(ctx.mats.dark);legs.roughness=.38;

  const [clothGeo,metalGeo]=diningParts(THREE,CHAIRS,SEAT,BACK);
  fabric.vertexColors=true;
  const chairs=new THREE.Group();chairs.name='comedor:sillas';
  chairs.add(new THREE.Mesh(clothGeo,fabric),new THREE.Mesh(metalGeo,legs));
  chairs.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=false;}});
  ctx.group.add(chairs);ctx.lightRuntimeObject(chairs);

  table(ctx);
  oliveTree(ctx);
}

// Table: the exported slab, drum pedestals and bowl go; a racetrack top with a crisp
// edge and veneer grain, oak pedestals and a ceramic bowl replace them.
function table(ctx){
  const {THREE}=ctx;
  ctx.removeExported({material:'wood',box:[[TABLE.x0-.05,TOP.y0-.02,TABLE.z0-.05],[TABLE.x1+.05,TOP.y1+.01,TABLE.z1+.05]]});
  ctx.removeExported({material:'bronze',box:PEDESTALS.map(([x,z])=>[[x-.2,-.05,z-.2],[x+.2,TOP.y0+.01,z+.2]])});
  ctx.removeExported({material:'stone',box:[[BOWL.x-.2,TOP.y1-.01,BOWL.z-.2],[BOWL.x+.2,TOP.y1+.1,BOWL.z+.2]]});
  const cx=(TABLE.x0+TABLE.x1)/2,cz=(TABLE.z0+TABLE.z1)/2,hx=(TABLE.x1-TABLE.x0)/2,hz=(TABLE.z1-TABLE.z0)/2,R=TOP.r;
  // Rounded-rectangle outline inset by o (R = half width: racetrack), points, outward
  // normals, arc length; a corner meeting the next one in the middle is not repeated.
  const outline=o=>{
    const pts=[];
    for(const [sx,sz,a0] of [[1,1,0],[-1,1,Math.PI/2],[-1,-1,Math.PI],[1,-1,1.5*Math.PI]])
      for(let k=0;k<=16;k++){
        const a=a0+k/16*Math.PI/2,c=Math.cos(a),s=Math.sin(a),p=[cx+sx*(hx-R)+(R-o)*c,cz+sz*(hz-R)+(R-o)*s,c,s];
        const q=pts[pts.length-1];if(!q||Math.hypot(p[0]-q[0],p[1]-q[1])>1e-6)pts.push(p);
      }
    pts.push(pts[0]);
    let s=0;return pts.map((p,i)=>{if(i)s+=Math.hypot(p[0]-pts[i-1][0],p[1]-pts[i-1][1]);return [...p,s];});
  };
  // Edge profile (inset, height, normal out, normal up): rounded arris, straight edge,
  // undercut to the underside.
  const {y0,y1,arris:ra,edge,under}=TOP,prof=[];
  for(let k=0;k<=4;k++){const a=Math.PI/2*(1-k/4);prof.push([ra-ra*Math.cos(a),y1-ra+ra*Math.sin(a),Math.cos(a),Math.sin(a)]);}
  prof.push([0,y1-edge,1,0]);
  const ux=under,uy=y1-edge-y0,ul=Math.hypot(ux,uy);
  prof.push([0,y1-edge,uy/ul,-ux/ul],[under,y0,uy/ul,-ux/ul]);
  const pos=[],nor=[],uv=[],idx=[],ring=outline(0).length;
  let along=0;
  for(let j=0;j<prof.length;j++){
    const [o,y,no,nu]=prof[j];if(j)along+=Math.hypot(o-prof[j-1][0],y-prof[j-1][1]);
    for(const [x,z,c,s,len] of outline(o)){pos.push(x,y,z);nor.push(c*no,nu,s*no);uv.push(along,len);}
  }
  for(let j=0;j<prof.length-1;j++)for(let i=0;i<ring-1;i++){const k=j*ring+i;idx.push(k,k+1,k+ring,k+1,k+ring+1,k+ring);}
  // Caps: top (veneer along the length: v runs with z) and underside.
  for(const [o,y,up] of [[ra,y1,1],[under,y0,-1]]){
    const base=pos.length/3,ol=outline(o).slice(0,-1);
    pos.push(cx,y,cz);nor.push(0,up,0);uv.push(cx,cz);
    for(const [x,z] of ol){pos.push(x,y,z);nor.push(0,up,0);uv.push(x,z);}
    for(let i=0;i<ol.length;i++){const a=base+1+i,b=base+1+(i+1)%ol.length;idx.push(...(up>0?[base,b,a]:[base,a,b]));}
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeBoundingSphere();
  const oak=oakMaterial(ctx),top=new THREE.Mesh(g,oak);top.name='comedor:mesa';

  // Pedestals: slim oak columns under the top that flare into a wide foot, grain
  // running up.
  const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);};
  const {top:rt,waist,foot,neck}=PEDESTAL,col=[];
  for(let i=0;i<=24;i++){
    const y=TOP.y0-.002-(TOP.y0-.012)*i/24;
    col.push([y>neck?waist+(rt-waist)*smooth((y-neck)/(TOP.y0-neck)):waist+(foot-waist)*((neck-y)/neck)**2.6,y]);
  }
  const toe=col[col.length-1][0];
  col.push([toe-.004,.0025],[toe-.012,0]);
  const stem=lathe(THREE,profile(col),40,1,(p,a)=>[a*.06,p.y]);
  const stems=merge(THREE,PEDESTALS.map(([x,z])=>[stem,new THREE.Matrix4().makeTranslation(x,0,z)]));
  const legOak=ctx.cloneMaterial(oak);
  const pedestals=new THREE.Mesh(stems,legOak);pedestals.name='comedor:pies mesa';

  // Bowl: wide and low, matte taupe stoneware (inside, over the rim, outside, foot).
  const {r,h,wall,foot:rf}=BOWL,bowl=[],ri=r-wall,yi=.016;
  for(let i=0;i<=10;i++){const f=Math.PI/2*i/10;bowl.push([ri*Math.sin(f),yi+(h-yi)*(1-Math.cos(f))]);}
  for(let i=1;i<6;i++){const t=Math.PI*(1-i/6);bowl.push([r-wall/2+wall/2*Math.cos(t),h+wall/2*Math.sin(t)]);}
  const t0=Math.asin(rf/r),c0=Math.cos(t0);
  for(let i=0;i<=10;i++){const t=Math.PI/2-(Math.PI/2-t0)*i/10;bowl.push([r*Math.sin(t),.006+(h-.006)*(c0-Math.cos(t))/c0]);}
  bowl.push([rf-.003,0],[0,0]);
  const clay=ctx.cloneMaterial(ctx.mats.clay);clay.color.set(CLAY);clay.roughness=.82;
  const dish=new THREE.Mesh(lathe(THREE,profile(bowl),48),clay);dish.name='comedor:cuenco';
  dish.position.set(BOWL.x,TOP.y1,BOWL.z);

  for(const o of [top,pedestals,dish]){o.castShadow=o.receiveShadow=false;ctx.group.add(o);ctx.lightRuntimeObject(o);}
}

// Honey white oak of render 2, satin (catches the cove in a soft sheen). The shared
// veneer map has a bold cathedral figure; the render's top shows fine straight grain,
// so the figure is blended toward its local mean (a blurred mip of the same map).
function oakMaterial(ctx){
  const m=ctx.cloneMaterial(ctx.mats.wood);m.color.set(OAK);m.roughness=.37;m.normalScale.set(.6,.6);
  const prev=m.onBeforeCompile,key=m.customProgramCacheKey();
  m.onBeforeCompile=function(shader,renderer){
    prev.call(this,shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      diffuseColor.rgb=mix(diffuse*texture2D(map,vMapUv,3.8).rgb,diffuseColor.rgb,${Math.max(.78,FIGURE).toFixed(2)});`);
  };
  const finish=m.onBeforeCompile;
  m.onBeforeCompile=function(sh,r){
    finish.call(this,sh,r);
    sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',`
      if(houseWorld.y>.759){
        float distBowl=length(houseWorld.xz-vec2(${BOWL.x},${BOWL.z}));
        outgoingLight*=.45+.55*smoothstep(.075,.205,distBowl);
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey=()=>key+'-comedorOak';
  return m;
}

// Concatenates [geometry, matrix|null] pairs (non-indexed or indexed) into one geometry.
function merge(THREE,parts,names=['position','normal','uv']){
  const out={},idx=[];let base=0;for(const n of names)out[n]=[];
  for(const [g0,mat] of parts){
    const g=mat?g0.clone().applyMatrix4(mat):g0,count=g.getAttribute('position').count;
    for(const n of names)out[n].push(...g.getAttribute(n).array);
    if(g.index)for(const i of g.index.array)idx.push(i+base);else for(let i=0;i<count;i++)idx.push(i+base);
    base+=count;
  }
  const r=new THREE.BufferGeometry();
  for(const n of names)r.setAttribute(n,new THREE.Float32BufferAttribute(out[n],n==='uv'?2:n==='color'?4:3));
  r.setIndex(idx);r.computeBoundingSphere();return r;
}

// [radius, height] points, traversed with the outside on the left (top first, then
// down the side): arc length and normals from the profile tangent.
function profile(pts){
  let s=0;return pts.map((p,i)=>{
    if(i)s+=Math.hypot(p[0]-pts[i-1][0],p[1]-pts[i-1][1]);
    const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)];
    let tr=b[0]-a[0],ty=b[1]-a[1];const l=Math.hypot(tr,ty)||1;tr/=l;ty/=l;
    return {r:p[0],y:p[1],s,nr:-ty,ny:tr};
  });
}
// Surface of revolution of a profile, squashed in z; UVs default to a polar unroll
// (planar on the top, continuing down the rim in metres, no seam).
function lathe(THREE,prof,seg,sq=1,uvOf=(p,a)=>[p.s*Math.cos(a),p.s*Math.sin(a)]){
  const pos=[],nor=[],uv=[],idx=[];
  for(const p of prof)for(let i=0;i<=seg;i++){
    const a=i/seg*Math.PI*2,c=Math.cos(a),s=Math.sin(a);
    pos.push(p.r*c,p.y,p.r*sq*s);
    const nx=p.nr*c,nz=p.nr*s/sq,l=Math.hypot(nx,p.ny,nz)||1;nor.push(nx/l,p.ny/l,nz/l);
    uv.push(...uvOf(p,a));
  }
  for(let j=0;j<prof.length-1;j++)for(let i=0;i<seg;i++){
    const k=j*(seg+1)+i;idx.push(k,k+1,k+seg+1,k+1,k+seg+2,k+seg+1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeBoundingSphere();return g;
}
