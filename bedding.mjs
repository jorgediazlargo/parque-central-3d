import * as THREE from './assets/three.module.js';
import {GLTFLoader} from './assets/jsm/loaders/GLTFLoader.js';
import {clothPixels} from './cloth-maps.mjs?v=13691be8ab';

// Master bed dressing after render 3: washed-linen duvet draped over the sides,
// folded top sheet, two pairs of piped pillows and a taupe waffle throw at the
// foot. Simulated as cloth in Blender (scripts/bedding_blender.py →
// assets/rooms/camas/master.glb): the duvet dropped on the mattress hangs in real
// drape folds with cone folds at the corners, sheet and throw dropped on it, the
// pillows replaced here with gathered, piped cotton panels. Ambient occlusion
// on the draped layers is baked into the vertex colours. Added at run time so the exported model (and the
// baked light hashes) stay untouched; the exported duvet, pillows and blanket are
// hidden instead. World coordinates in metres: head at low X, 2 × 2 m mattress.
export const MASTER_BED={x0:.1997,x1:2.1997,z0:-8.7103,z1:-6.7101};
const TOP=.52;

// Exported bedding triangles to drop: inside the bed footprint, down to 5 cm off the
// floor (the old blanket hung lower than the simulated duvet's foot does).
export function hideExportedBedding(geo){
  const pos=geo.getAttribute('position'),keep=[],b=MASTER_BED;
  for(let i=0;i<pos.count;i+=3){
    let x=0,y=0,z=0;
    for(let k=0;k<3;k++){x+=pos.getX(i+k);y+=pos.getY(i+k);z+=pos.getZ(i+k);}
    x/=3;y/=3;z/=3;
    if(x>b.x0-.02&&x<2.245&&z>b.z0-.06&&z<b.z1+.06&&y>.05)continue;
    keep.push(i,i+1,i+2);
  }
  if(keep.length<pos.count)geo.setIndex(keep);
}

// Tileable cloth maps: colour + normal from a height field. `size` metres per tile.
// The pixels are computed in workers as soon as the page starts (prepareBedding); the
// textures exist at once and take them when they arrive, before anything is drawn.
const pixels=new Map();
function computePixels(kind){
  if(!pixels.has(kind)){
    let result;
    try{
      const worker=new Worker(new URL('./cloth-worker.mjs?v=97b3581079',import.meta.url),{type:'module'});
      result=new Promise((resolve,reject)=>{worker.onmessage=e=>{worker.terminate();resolve(e.data);};worker.onerror=e=>{worker.terminate();reject(e);};});
      worker.postMessage(kind);
      result=result.catch(()=>clothPixels(kind));
    }catch{result=Promise.resolve().then(()=>clothPixels(kind));}
    pixels.set(kind,result);
  }
  return pixels.get(kind);
}
// The simulated dressing, fetched with the cloth maps as the page starts.
let masterModel=null;
const loadMaster=()=>masterModel||=new GLTFLoader().loadAsync('./assets/rooms/camas/master.glb?v=5ea85b43f2');
export function prepareBedding(){for(const kind of ['sheet','linen','waffle'])computePixels(kind);loadMaster().catch(()=>{});}
const mapCache=new Map();
// Also for the rooms (ctx.clothMaps): cloth-maps.mjs CLOTH_KINDS.
export function clothMaps(kind){
  if(mapCache.has(kind))return mapCache.get(kind);
  const N=1024,col=document.createElement('canvas'),nor=document.createElement('canvas');col.width=col.height=nor.width=nor.height=N;
  const map=new THREE.CanvasTexture(col),normalMap=new THREE.CanvasTexture(nor);
  map.colorSpace=THREE.SRGBColorSpace;
  for(const t of [map,normalMap]){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;}
  const ready=computePixels(kind).then(({size,color,normal})=>{
    col.getContext('2d').putImageData(new ImageData(color,size,size),0,0);nor.getContext('2d').putImageData(new ImageData(normal,size,size),0,0);
    map.needsUpdate=normalMap.needsUpdate=true;
  });
  const maps={map,normalMap,ready};mapCache.set(kind,maps);return maps;
}
// Resolves when every cloth map has its pixels.
export const beddingReady=()=>Promise.all([...mapCache.values()].map(m=>m.ready));

function cloth(color,kind,{normal=.75,roughness=.92,sheen=.55,ao=false}={}){
  const {map,normalMap}=clothMaps(kind);
  return new THREE.MeshPhysicalMaterial({color,map,normalMap,normalScale:new THREE.Vector2(normal,normal),roughness,vertexColors:ao,
    sheen,sheenRoughness:.62,sheenColor:new THREE.Color(color).lerp(new THREE.Color('#ffffff'),.35),side:THREE.DoubleSide});
}

export async function masterBedding(){
  const group=new THREE.Group(),{x0,x1,z0,z1}=MASTER_BED,L=x1-x0,Wh=(z1-z0)/2,cz=(z0+z1)/2;
  const sheet=cloth('#f1eee8','sheet',{normal:.6}),
        linen=cloth('#ece6dc','linen',{ao:true}),cuff=cloth('#f1eee8','sheet',{normal:.6,ao:true}),
        throwMat=cloth('#a3968a','waffle',{normal:1,roughness:.95,sheen:.7,ao:true}),
        pillowMat=cloth('#eee9e0','sheet',{normal:.55,ao:true}),
        piping=new THREE.MeshPhysicalMaterial({color:'#dad1c4',roughness:.85,sheen:.4});

  // Mattress in a fitted sheet, soft rounded edges (the cloth simulation's collider).
  const bevel=.035,outline=new THREE.Shape(),hx=L/2-.005-bevel,hz=Wh-.005-bevel,cr=.03;
  outline.moveTo(-hx+cr,-hz);outline.lineTo(hx-cr,-hz);outline.quadraticCurveTo(hx,-hz,hx,-hz+cr);outline.lineTo(hx,hz-cr);
  outline.quadraticCurveTo(hx,hz,hx-cr,hz);outline.lineTo(-hx+cr,hz);outline.quadraticCurveTo(-hx,hz,-hx,hz-cr);outline.lineTo(-hx,-hz+cr);outline.quadraticCurveTo(-hx,-hz,-hx+cr,-hz);
  const bed=new THREE.ExtrudeGeometry(outline,{depth:TOP-.29-2*bevel,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:5,curveSegments:6});
  const buv=bed.getAttribute('uv');for(let i=0;i<buv.count;i++)buv.setXY(i,buv.getX(i)/.6,buv.getY(i)/.6);
  bed.rotateX(-Math.PI/2);bed.translate((x0+x1)/2,.29+bevel,cz);
  const mattress=new THREE.Mesh(bed,sheet);mattress.name='Sábana bajera';
  group.add(mattress);

  // Duvet, sheet cuff, throw and pillows in the bed's frame (x along from the head,
  // z across): one mesh each, UVs in cloth tiles, occlusion in the vertex colours.
  try{
    const dressing=(await loadMaster()).scene;dressing.name='Ropa de cama';
    dressing.position.set(x0,0,cz);
    for(const o of [...dressing.children]){
      if(o.name.startsWith('pillow_')){dressing.remove(o);o.geometry.dispose();continue;}
      o.material=o.name==='duvet'?linen:o.name==='cuff'?cuff:throwMat;
      drape(o);
    }
    for(const front of [false,true])for(const side of [-1,1])
      dressing.add(pillowCover(front,side,pillowMat,piping));
    group.add(dressing);
  }catch(e){console.error('[bedding] master.glb',e);}
  group.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  return group;
}

// Master suite only. Every surface below uses the mattress frame, in metres.
// The four pillows have separate pattern pieces. Their sewn perimeter keeps
// the two cotton panels together while the centre of each one billows out.
const bell=x=>Math.exp(-x*x);
const ramp=(x,lo,hi)=>THREE.MathUtils.smoothstep(x,lo,hi);
function pillowCover(front,side,material,trim){
  const W=front?.76:.83,H=(front?.316:.378)+(side>0?.004:-.003);
  const halfDepth=front?.112:.116;
  const x0=front?.423:.196,lean=front?.125:.112;
  const centre=(front?.449:.462)*side;
  const phase=side+(front?2.16:.41);
  // Model the short creases running normal to the seams as a folded ridge
  // with a shallow trough to either side. Their lateral splay varies with
  // the amount of stuffing pressing against the seam.
  const tuck=(t,d,period,seed)=>{
    const a=period*t+seed+1.5*Math.sin(48*t+seed)+d*(28*Math.sin(t*34+seed)-8);
    return Math.sin(a+.6*Math.sin(a))*(.62+.38*Math.cos(36*t-seed))*bell(d/(.089+.034*Math.cos(t*33+seed)));
  };
  function panel(u,v,sign){
    const t=u*W/2,h=v*H,top=H-h,d=(1-Math.abs(u))*W/2;
    const c=1-(2*v-1)**2,f=1-u*u;
    const rim=Math.max(0,Math.min(d,h,top));
    const fill=Math.pow(Math.max(0,(1-u**6)*(1-(2*v-1)**4)),.48);
    const seam=bell((rim-.013)/.0048);
    const small=tuck(t,h,146,phase)+tuck(t,top,123,phase+8)
      +.84*tuck(h,d,137,phase+2);
    const valley=(a,b)=>bell(a)*bell(b);
    const large=.013*valley((t+.074+.39*h+.038*side)/.022,h/.126)
      +.008*valley((h-.124-.43*d)/.017,d/.112)
      +.012*valley((t-.138+.75*top)/.024,top/.165)
      +.009*valley((h-.27+.65*d)/.019,d/.13);
    const loft=halfDepth*fill*(.97+.058*Math.sin(t*16+phase)*Math.cos(h*16)+.022*Math.cos(36*t-9*h))
      +ramp(rim,0,.022)*(.0064*small-large*.87);
    // Gather the lower panel onto the mattress, flatten its contact patch
    // and let the upper corners fold independently under their own weight.
    const bottom=front?.506:.51;
    const x=x0-lean*v+sign*(.0017+loft-.0085*seam)
      +.012*Math.sin(phase+t*10)*v+.032*bell(h/.047)+.0025*small+.007*side*Math.sin(9*t+phase+5*v);
    const y=bottom+h+.014*f*v*(1-v)-.014*v*f+.007*Math.sin(t*13+phase)*v
      -.006*bell((t+.02*side)/.045)*v+.014*Math.abs(u)**10*(1-v)
      +.003*Math.sin(32*t+phase)*v**5+.016*side*u*v-.01*sign*ramp(rim,0,.028)*bell(h/.058)-.01*u**10*v**7;
    const z=centre+t-.028*u*c-.006*u**9+.008*u*Math.sin(h*21+phase)*c+.014*side*(v-.5)
      +.006*side*Math.sin(14*h+phase)*f;
    const shadow=(.98+.022*small-.11*seam-.20*bell(rim/.005))
      *(1-.51*bell(h/.042))*(front?1:.85+.15*ramp(v,.63,.94));
    return {x,y,z,shadow};
  }
  const pos=[],uv=[],col=[],idx=[],border=[];
  const X=76,Y=42;
  // Slightly denser near the flange and at the bottom.
  const spacing=t=>t-.064*Math.sin(2*Math.PI*t);
  for(const s of [1,-1]){
    for(let j=0;j<=Y;j++)for(let i=0;i<=X;i++){
      const u=spacing(i/X)*2-1,v=spacing(j/Y);
      const {x,y,z,shadow}=panel(u,v,s),a=pos.length/3,b=a+X+1;
      pos.push(x,y,z);uv.push(u*W/1.2,v*H/.6);
      col.push(shadow,shadow,shadow);
      if(i<X&&j<Y)idx.push(...(s>0?[a,b,a+1,b,b+1,a+1]:[a,a+1,b,b,a+1,b+1]));
    }
  }
  for(let i=0;i<X;i++)border.push(i);
  for(let j=0;j<Y;j++)border.push(j*(X+1)+X);
  for(let i=X;i>0;i--)border.push(Y*(X+1)+i);
  for(let j=Y;j>0;j--)border.push(j*(X+1));
  const M=(X+1)*(Y+1);
  const points=border.map((a,i)=>{
    const b=border[(i+1)%border.length];
    idx.push(a,b,a+M,b,b+M,a+M);
    const p=new THREE.Vector3().fromArray(pos,3*a);
    return p.lerp(new THREE.Vector3().fromArray(pos,3*(a+M)),.5);
  });
  const g=new THREE.BufferGeometry();
  for(const [key,data,size] of [['position',pos,3],['uv',uv,2],['color',col,3]])
    g.setAttribute(key,new THREE.Float32BufferAttribute(data,size));
  g.setIndex(idx);g.computeVertexNormals();
  const pillow=new THREE.Mesh(g,material);
  pillow.name='pillow_'+(front?'front_':'back_')+(side>0?1:0);
  const welt=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points,true),260,.0025,6,true),trim);
  welt.name=pillow.name+'_piping';pillow.add(welt);
  return pillow;
}

// Subdivide each shared edge just once. The solidified cloth already has
// both faces, hem and self-shadowing from the Blender gravity simulation.
// Do not split either side of a fold at a UV or lighting discontinuity.
function refine(mesh){
  const old=mesh.geometry,p=old.attributes.position,uv=old.attributes.uv,c=old.attributes.color;
  const max=p.count+old.index.count,xyz=new Float32Array(max*3),tex=new Float32Array(max*2),grey=new Float32Array(max);
  let count=p.count;
  for(let i=0;i<count;i++){
    xyz.set([p.getX(i),p.getY(i),p.getZ(i)],i*3);
    tex.set([uv.getX(i),uv.getY(i)],i*2);grey[i]=c.getX(i);
  }
  const edges=new Map();
  function mid(i,j){
    const key=Math.min(i,j)*p.count+Math.max(i,j);
    if(edges.has(key))return edges.get(key);
    const k=count++;
    for(let l=0;l<3;l++)xyz[k*3+l]=(xyz[i*3+l]+xyz[j*3+l])*.5;
    for(let l=0;l<2;l++)tex[k*2+l]=(tex[i*2+l]+tex[j*2+l])*.5;
    grey[k]=(grey[i]+grey[j])*.5;
    edges.set(key,k);return k;
  }
  const ids=new Uint32Array(old.index.count*4);
  for(let o=0;o<old.index.count;o+=3){
    const a=old.index.getX(o),b=old.index.getX(o+1),d=old.index.getX(o+2);
    const ab=mid(a,b),bd=mid(b,d),da=mid(d,a);
    ids.set([a,ab,da,ab,b,bd,da,bd,d,ab,bd,da],o*4);
  }
  const data=new THREE.BufferGeometry(),col=new Float32Array(count*3);
  data.setIndex(new THREE.BufferAttribute(ids,1));
  data.setAttribute('position',new THREE.BufferAttribute(xyz.slice(0,3*count),3));
  data.setAttribute('uv',new THREE.BufferAttribute(tex.slice(0,2*count),2));
  for(let i=0;i<count;i++)col.fill(grey[i],3*i,3*i+3);
  data.setAttribute('color',new THREE.BufferAttribute(col,3));
  mesh.geometry=data;old.dispose();
}

// Apply a common displacement to all blankets so that the cotton duvet,
// folded sheet and heavy woven runner follow the same underlying bends.
// The folds retain tension across the top and fall vertically off the bed.
function drape(mesh){
  const upper=mesh.geometry.attributes.position.count/2;
  refine(mesh);
  mesh.geometry.userData.clothTopCount=upper;
  const {position:p,color,uv}=mesh.geometry.attributes;
  const throwLayer=mesh.name==='throw',sheet=mesh.name==='cuff';
  const unit=throwLayer?.5:.6;
  const [start,end]=throwLayer?[1.20,1.86]:sheet?[.47,.74]:[.46,2.28];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),w=Math.abs(z);
    const u=uv.getX(i)*unit,v=(uv.getY(i)-1)*unit;
    const edge=Math.min(u-start,end-u,(throwLayer?1.27:sheet?1.31:1.30)-Math.abs(v));
    const horizontal=ramp(y,.447,.554);
    const foot=ramp(x,1.91,2.05),side=ramp(w,.885,1.045);
    const slack=.5+.5*Math.sin(x*11+z*2.7);
    const loft=.036+.009*Math.sin(6*x-3*z)*Math.cos(5*z+2.6*x)
      +.005*Math.cos(14*z-3*x)*Math.sin(11*x+1.7*z);
    const crease=(d,l,scale)=>bell(d/scale)*bell(l);
    const pinch=.017*crease(x-1.09-.18*z+.12*z*z,(z-.36)/.47,.035)
      +.015*crease(z-.54-.36*(x-.91),(x-.94)/.25,.025)
      +.012*crease(x-.94+.35*(z+.61),(z+.79)/.34,.023)
      -.014*crease(x-.88+.24*(z+.61),(z+.79)/.36,.038)
      +.019*crease(z+.044+.085*Math.sin(3*x),(x-.49)/.29,.032)
      +.008*crease(x-1.854+.46*z,(z+.09)/.31,.026);
    const pulls=.0025*Math.sin(x*76+z*13+Math.sin(8*z)+1.4*Math.cos(x*16))*slack*bell((w-.91)/.19)
      +.0025*Math.sin(z*61-x*9+1.5*Math.sin(z*13))*bell((x-1.987)/.234);
    const drop=1-horizontal;
    const dy=(loft-.71*pinch+pulls)*horizontal*ramp(x,.40,.73);
    const herringbone=throwLayer?.014*crease(x-1.49+.12*z+.09*z*z,(z+.42)/.55,.034)
      +.008*crease(x-1.42+.18*z,(z+.5)/.43,.026)
      +.009*crease(x-1.548-.24*z,(z-.79)/.36,.04)
      +.003*(1+Math.sin(24*x-8*z))*slack:0;
    const hem=bell((edge-.018)/.008);
    const binding=bell(edge/.011);
    const bias=throwLayer?.016*Math.sin(4*z+1.2)+.012*z:sheet?.008*Math.cos(5*z):0;
    const sideFall=side*(.014+.015*Math.sin(x*26+2*y+Math.sin(x*9))+.009*Math.sin(x*43-5*y));
    const footFall=foot*(.017+.016*Math.sin(z*23-y*7+Math.sin(z*6))+.008*Math.cos(z*38+y*4));
    // The hem rolls up gently. The layer on top also pulls away from the
    // lower cloth at its outer edge, revealing the weight of the fold.
    // Short, oblique puckers from differential tension along the bound
    // edge. Use pattern coordinates so both faces keep their separation.
    const warp=(Math.min(u-start,end-u)<edge+.0001?v:u);
    const tension=.0019*bell((edge-.031)/.029)*Math.sin(89*warp+edge*25+1.6*Math.sin(warp*18));
    const lift=(throwLayer?.006:sheet?.003:0)+herringbone-.002*hem+.004*binding+tension;
    p.setXYZ(i,x+(footFall+tension*foot)*drop+bias,y+dy+horizontal*lift-drop*(.036+.012*Math.sin(7*x+4*z)),
      z+Math.sign(z)*(sideFall+lift*side)*drop);
    const creaseAO=1-.14*hem-.16*binding-.11*ramp(pinch,.001,.02);
    const contact=sheet?1-.36*bell((x-.48)/.048)*bell((w-.45)/.35):
      throwLayer?1:1-.32*bell((x-.735)/.026)-.24*bell((x-1.20)/.038)-.24*bell((x-1.86)/.036);
    const shade=color.getX(i)*creaseAO*contact;
    color.setXYZ(i,shade,shade,shade);
  }
  mesh.geometry.computeVertexNormals();
  // Follow one row of the simulated top sheet, including both hanging
  // sections. These narrow raised stitches cross from warp to weft. As
  // the stitching sits inside the folded rim, it casts its own shadow.
  if(throwLayer||sheet){
    const normal=mesh.geometry.attributes.normal;
    const thread=new THREE.MeshStandardMaterial({color:sheet?'#cdc1b0':'#998773',roughness:.92});
    for(const seam of sheet?[end]:[start,end]){
      const points=[];
      for(let i=0;i<upper;i++){
        const d=Math.abs(uv.getX(i)*unit-seam);
        if(d<.021||d>.029)continue;
        const a=new THREE.Vector3().fromBufferAttribute(p,i);
        a.addScaledVector(new THREE.Vector3().fromBufferAttribute(normal,i),.00065);
        points.push({p:a,t:uv.getY(i)});
      }
      if(points.length<4)continue;
      points.sort((a,b)=>a.t-b.t);
      const curve=new THREE.CatmullRomCurve3(points.map(q=>q.p));
      const cord=new THREE.TubeGeometry(curve,520,.00095,5,false);
      const y=cord.attributes.position;
      for(let i=0;i<=520;i++){
        const k=i*6;
        if(i%2===0)continue;
        const centre=curve.getPointAt(i/520);
        for(let j=k;j<k+6;j++){
          const a=new THREE.Vector3().fromBufferAttribute(y,j).lerp(centre,.56);
          y.setXYZ(j,a.x,a.y,a.z);
        }
      }
      cord.computeVertexNormals();
      const stitch=new THREE.Mesh(cord,thread);
      stitch.name=mesh.name+'_pespunte';mesh.add(stitch);
    }
  }
}
