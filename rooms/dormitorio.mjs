import {mesilla} from '../mesilla.mjs?v=b7b64c4080';
// Room module: dormitorio. Owned by this room's builder; see rooms.mjs for ctx.
// Use ctx.THREE (never a second copy of three), ctx.group for new objects, and keep
// edits inside this room's zone (scripts/rooms/dormitorio.json).
//
// Light (F05, light_layout.py): two pendants at the bedsides, a ceiling LED profile
// washing the headboard wall and three points over the foot of the bed, all exported;
// the electric blind of L01 is added by rooms/instalaciones.mjs. Here: the rug under
// the bed (lit by the floor's own baked light), the oak and the nightstand props.

// Measures and pieces: datos/suite.json (parametros and objetos, built with motor/construir.mjs),
// imported as a JSON module (fetched with this module while the house loads).
import {tejido} from '../tejido.mjs?v=325531cedf';
import SUITE from '../datos/suite.json?v=2bb47f579f' with {type:'json'};
import {construir,valor} from '../motor/construir.mjs?v=0d6cf5af10';
const P=SUITE.parametros['rooms/dormitorio.mjs'];
const objeto=id=>SUITE.objetos.find(o=>o.id===id);
// A data object ready for construir(): pos/rot/escala evaluated over `v` (and its own vars).
const preparar=(o,v)=>{const {nota,...out}=o,w={...v,...o.vars};for(const k of ['pos','rot','escala'])if(Array.isArray(out[k]))out[k]=out[k].map(x=>valor(x,w));out.vars=w;return out;};

// Floor rug where B01 draws it: pale wool, 1.50 x 2.25 m, from 0.82 m off the
// headboard wall to 0.33 m past the foot of the bed (bed: x 0.20-2.20, z -8.71 to -6.71).
const RUG=P.RUG;

// The shared oak veneer map with its grain contrast raised (×1.75 around the mean).
function oakGrain(THREE,source){
  const img=source?.image;if(!img?.width)return null;
  const N=img.width,M=img.height,c=document.createElement('canvas');c.width=N;c.height=M;
  const g=c.getContext('2d');g.drawImage(img,0,0);
  const im=g.getImageData(0,0,N,M),d=im.data,mean=[0,0,0];
  for(let i=0;i<d.length;i+=4)for(let k=0;k<3;k++)mean[k]+=d[i+k];
  for(let k=0;k<3;k++)mean[k]/=d.length/4;
  for(let i=0;i<d.length;i+=4){
    const l=(d[i]-mean[0])*.3+(d[i+1]-mean[1])*.59+(d[i+2]-mean[2])*.11;
    for(let k=0;k<3;k++)d[i+k]=Math.max(0,Math.min(255,mean[k]+(d[i+k]-mean[k])+l*.75*mean[k]/mean[1]));
  }
  g.putImageData(im,0,0);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.repeat.copy(source.repeat);t.anisotropy=source.anisotropy;t.flipY=source.flipY;return t;
}

function rand(seed){let s=seed>>>0;return ()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}

// Continuous veneer sheet, W x H metres at 2.1 mm/px, vertical grain, cut from the shared
// 50 cm white oak tile: boards of 26-36 cm (as the panel joints of render 3), each its own
// strip of the tile, mirrored at random and stretched 2.2x along the grain, with the
// tile's next repeat replaced by a different strip cross-faded over 15 cm. Faint joints,
// ±3 % tone per board and a gentle grain lift. Columns past 3.4 m hold two wide boards
// for the bed base (grain along its length).
const VENEER=P.VENEER;
function veneerSheet(THREE,source){
  const img=source?.image;if(!img?.width)return null;
  const PX=2048,PY=1024,mx=PX/VENEER.W,my=PY/VENEER.H,r=rand(23);
  const c=document.createElement('canvas');c.width=PX;c.height=PY;const g=c.getContext('2d');
  const t=document.createElement('canvas'),tg=t.getContext('2d');
  const seg=1.1,ov=.15,edges=[0];
  while(edges.at(-1)<3.35)edges.push(edges.at(-1)+.26+r()*.10);
  edges[edges.length-1]=3.40;edges.push(3.86,4.3);
  for(let b=0;b<edges.length-1;b++){
    const x0=Math.round(edges[b]*mx),x1=Math.round(edges[b+1]*mx),bw=x1-x0;
    const srcW=Math.min(img.width-1,(edges[b+1]-edges[b])/.5*img.width),flip=r()<.5;
    for(let k=0,y=0;y<VENEER.H;k++,y+=seg-ov){
      const sh=Math.round(seg*my),dy=Math.round(y*my);
      t.width=bw;t.height=sh;tg.save();
      if(flip){tg.translate(bw,0);tg.scale(-1,1);}
      tg.drawImage(img,r()*(img.width-srcW),0,srcW,img.height,0,0,bw,sh);tg.restore();
      if(k){const gr=tg.createLinearGradient(0,0,0,ov*my);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(1,'rgba(0,0,0,1)');
        tg.globalCompositeOperation='destination-in';tg.fillStyle=gr;tg.fillRect(0,0,bw,sh);tg.globalCompositeOperation='source-over';}
      g.drawImage(t,x0,dy);
    }
    const tone=.97+r()*.03;g.globalCompositeOperation='multiply';g.fillStyle=`rgb(${[tone,tone*.995,tone*.99].map(v=>Math.round(v*255))})`;
    g.fillRect(x0,0,bw,PY);g.globalCompositeOperation='source-over';
    g.fillStyle='rgba(70,48,30,.30)';g.fillRect(x0,0,1,PY);
  }
  const im=g.getImageData(0,0,PX,PY),d=im.data,mean=[0,0,0];
  for(let i=0;i<d.length;i+=4)for(let k=0;k<3;k++)mean[k]+=d[i+k];
  for(let k=0;k<3;k++)mean[k]/=d.length/4;
  for(let i=0;i<d.length;i+=4){
    const l=(d[i]-mean[0])*.3+(d[i+1]-mean[1])*.59+(d[i+2]-mean[2])*.11;
    for(let k=0;k<3;k++)d[i+k]=Math.max(0,Math.min(255,d[i+k]+l*.35*mean[k]/mean[1]));
  }
  g.putImageData(im,0,0);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
  map.wrapS=map.wrapT=THREE.ClampToEdgeWrapping;return {map};
}
// Sheet UVs: headboard faces take the sheet by (z, y); the bed base runs its length
// along the grain (front by z, sides and top by x) on the two base boards.
function veneerUv(THREE,geo,box,isBase){
  const p=geo.getAttribute('position'),n=geo.getAttribute('normal'),uv=new Float32Array(p.count*2);
  const {W,H}=VENEER;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),nx=n?Math.abs(n.getX(i)):0,nz=n?Math.abs(n.getZ(i)):0;
    let u,v;
    if(!isBase){u=(z-box.min.z+.02)/W;v=(y-box.min.y+.4)/H;}
    else if(nx>.7){u=(3.45+(y-box.min.y))/W;v=(z-box.min.z+.03)/H;}
    else if(nz>.7){u=(3.91+(y-box.min.y))/W;v=(x-box.min.x+.03)/H;}
    else{u=(3.91+(z-box.min.z)*.17)/W;v=(x-box.min.x+.03)/H;}
    uv[i*2]=u;uv[i*2+1]=v;
  }
  geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}
// Alpha ramp for contact shadow strips: opaque at the plane's bottom edge (v = 0), soft.
function edgeFade(THREE){
  const c=document.createElement('canvas');c.width=4;c.height=64;const g=c.getContext('2d');
  const gr=g.createLinearGradient(0,64,0,0);gr.addColorStop(0,'#fff');gr.addColorStop(.25,'#7a7a7a');gr.addColorStop(1,'#000');
  g.fillStyle=gr;g.fillRect(0,0,4,64);return new THREE.CanvasTexture(c);
}

function radialShadow(THREE){
  const N=64,c=document.createElement('canvas');c.width=c.height=N;const g=c.getContext('2d');
  const grad=g.createRadialGradient(N/2,N/2,0,N/2,N/2,N/2);
  grad.addColorStop(0,'rgba(0,0,0,1)');grad.addColorStop(.5,'rgba(0,0,0,.55)');grad.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=grad;g.fillRect(0,0,N,N);return new THREE.CanvasTexture(c);
}

export async function apply(ctx){
  const {THREE}=ctx;

  // 2. Rug: its top samples the floor's baked page (planar UVs, so the bed's contact
  // shadow and the window light fall on it as on the oak around it).
  const floors=ctx.staticMeshes.filter(m=>m.userData.exported?.material==='floor'&&m.geometry.getAttribute('uv1'));
  const tris=[];
  for(const mesh of floors){
    const g=mesh.geometry,p=g.getAttribute('position'),n=g.getAttribute('normal'),l=g.getAttribute('uv1'),ix=g.index;
    const count=ix?ix.count:p.count;
    for(let i=0;i<count;i+=3){
      const v=[0,1,2].map(k=>ix?ix.getX(i+k):i+k);
      if(v.some(k=>Math.abs(p.getY(k))>.005||n.getY(k)<.9))continue;
      const xs=v.map(k=>p.getX(k)),zs=v.map(k=>p.getZ(k));
      if(Math.max(...xs)<RUG.x0||Math.min(...xs)>RUG.x1||Math.max(...zs)<RUG.z0||Math.min(...zs)>RUG.z1)continue;
      tris.push({xs,zs,uv:v.map(k=>[l.getX(k),l.getY(k)])});
    }
  }
  const lightUv=(x,z)=>{
    for(const t of tris){
      const [ax,bx,cx]=t.xs,[az,bz,cz]=t.zs,d=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);if(Math.abs(d)<1e-9)continue;
      const a=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/d,b=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/d,c=1-a-b;
      if(a>-1e-4&&b>-1e-4&&c>-1e-4)return [0,1].map(k=>a*t.uv[0][k]+b*t.uv[1][k]+c*t.uv[2][k]);
    }
    return null;
  };
  const geo=new THREE.BoxGeometry(RUG.x1-RUG.x0,RUG.h,RUG.z1-RUG.z0);
  geo.translate((RUG.x0+RUG.x1)/2,RUG.h/2,(RUG.z0+RUG.z1)/2);
  const pos=geo.getAttribute('position'),uv=geo.getAttribute('uv'),uv1=new Float32Array(pos.count*2);
  let baked=true;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),u=lightUv(x,z);
    if(!u){baked=false;break;}
    uv1[i*2]=u[0];uv1[i*2+1]=u[1];uv.setXY(i,x,z);
  }
  let rugMat;
  if(baked){
    geo.setAttribute('uv1',new THREE.BufferAttribute(uv1,2));
    rugMat=ctx.cloneMaterial(ctx.lightmap.material(ctx.mats.rug,'rug','shared'));
  }else rugMat=ctx.cloneMaterial(ctx.mats.rug);
  // Oatmeal wool: greyer than the oak and about as dark (render 3).
  rugMat.color.set(RUG.color);rugMat.sheenColor?.set(RUG.sheen);
  const rug=new THREE.Mesh(geo,rugMat);rug.name='Alfombra dormitorio principal';
  rug.receiveShadow=true;rug.userData.room='dormitorio';
  ctx.group.add(rug);ctx.staticMeshes.push(rug);
  if(!baked)ctx.lightRuntimeObject(rug);

  // 3. Oak of render 3: pale, neutral white oak. The baked light and the grade push
  // mid-dark wood to orange, so the tint is cool. Nightstands keep the shared 50 cm
  // veneer tile (grain raised); the headboard and the bed base get one continuous
  // veneer sheet each (see veneerSheet): no tile repeats across their 3.3 and 2 m.
  const grain=oakGrain(THREE,ctx.mats.wood.map);
  for(const piece of ctx.splitExported({material:'wood',box:P.MESILLAS.caja})){
    piece.material.color.set(P.MESILLAS.tinte);
    if(grain){piece.material.map=grain;piece.material.needsUpdate=true;}
  }
  const sheet=veneerSheet(THREE,ctx.mats.wood.map);
  const headboard=ctx.splitExported({material:'wood',box:P.CABECERO.caja});
  const base=ctx.splitExported({material:'wood',box:P.BANCADA.caja});
  let panel=null;
  for(const [pieces,tint,isBase] of [[headboard,P.CABECERO.tinte,false],[base,P.BANCADA.tinte,true]]){
    const box=new THREE.Box3();for(const p of pieces){p.geometry.computeBoundingBox();box.union(p.geometry.boundingBox);}
    if(!isBase)panel=box;
    for(const piece of pieces){
      const m=piece.material;m.color.set(tint);
      if(!sheet)continue;
      veneerUv(THREE,piece.geometry,box,isBase);
      m.map=sheet.map;
      for(const k of ['normalMap','roughnessMap'])if(m[k]){m[k]=m[k].clone();m[k].repeat.set(VENEER.W/.5,VENEER.H/.5);m[k].needsUpdate=true;}
      m.needsUpdate=true;
    }
  }
  // Soft contact shadow where the 4.5 cm panel stands off the wall (top and both ends),
  // so it sits in the plaster instead of reading as a sticker.
  // Data: suite-cabecero-sombra-* over the panel's box (wallX, alto: its top, W, cz, zN/zS: its ends).
  if(panel&&!panel.isEmpty()){
    const texturas={fade:edgeFade(THREE)};
    const v={wallX:panel.min.x+.0015,alto:panel.max.y,W:panel.max.z-panel.min.z,cz:(panel.max.z+panel.min.z)/2,zS:panel.max.z,zN:panel.min.z};
    // Plane v (the fade) runs up for the top strip, away from the panel for the ends.
    for(const id of ['suite-cabecero-sombra-arriba','suite-cabecero-sombra-sur','suite-cabecero-sombra-norte'])
      ctx.group.add(construir(preparar(objeto(id),v),{THREE,texturas}));
  }

  // 6. Nightstand props of render 3 (tops at y 0.49): left, a stoneware bud vase with a
  // branch and two books; right, a low ceramic bowl. Lathes and boxes, a few hundred
  // triangles in all, probe lit, with soft contact shadows.
  // Data: suite-objetos-mesillas (vase, books and bowl; the branch is code) and suite-sombra-*.
  const top=P.TOP,v={top},cctx={THREE,texturas:{}};
  const spec=objeto('suite-objetos-mesillas'),props=new THREE.Group();props.name=spec.nombre;
  for(const o of spec.hijos){
    if(o.id!=='suite-rama'){props.add(construir(preparar(o,v),cctx));continue;}
    // Branch: thin stems with small leaves.
    const r=rand(5),stemPos=[],leafPos=[];
    for(const [x,z,,h,dx,dz] of P.RAMA.tallos){
      const a=new THREE.Vector3(x,top+.22,z),b=new THREE.Vector3(x+dx,top+.22+h,z+dz),m=a.clone().lerp(b,.5).add(new THREE.Vector3(dx*.4,0,dz*.4));
      const curve=new THREE.QuadraticBezierCurve3(a,m,b);
      stemPos.push(new THREE.TubeGeometry(curve,6,.0035,4,false));
      for(let i=0;i<9;i++){
        const t=.25+.75*i/9,p=curve.getPoint(t),side=i%2?1:-1;
        const leaf=new THREE.PlaneGeometry(.026,.06);leaf.translate(0,.03,0);
        leaf.rotateZ(side*(.7+r()*.4));leaf.rotateY(r()*Math.PI*2);leaf.translate(p.x,p.y,p.z);leafPos.push(leaf);
      }
    }
    const stemMesh=new THREE.Mesh(mergeGeometries(THREE,stemPos),new THREE.MeshStandardMaterial({color:P.RAMA.tallo,roughness:.9}));
    const leafMesh=new THREE.Mesh(mergeGeometries(THREE,leafPos),new THREE.MeshStandardMaterial({color:P.RAMA.hoja,roughness:.8,side:THREE.DoubleSide}));
    props.add(stemMesh,leafMesh);
  }
  ctx.group.add(props);await mesilla(ctx);ctx.lightRuntimeObject(props);
  cctx.texturas.blob=radialShadow(THREE);
  for(const id of ['suite-sombra-jarron','suite-sombra-libros','suite-sombra-cuenco'])ctx.group.add(construir(preparar(objeto(id),v),cctx));
  // 7. Use metric swatches on the master bed only. The dressing has been
  // built by masterBedding and receives its probe lighting after applyRooms.
  const bedding=ctx.scene.getObjectByName('Ropa de cama');
  if(bedding){
    const layers=bedding.children.filter(o=>o.isMesh);
    const mattress=bedding.parent.children.find(o=>o.name==='Sábana bajera');
    if(mattress)layers.push(mattress);
    await Promise.all(layers.map(async o=>{
      const heavy=o.name==='throw';
      o.material=await tejido(ctx,o.material,heavy?'manta':'sabana',heavy?.5:.6);
    }));
  }
}

// Minimal non-indexed merge of position/normal/uv (same attribute set).
function mergeGeometries(THREE,list){
  const flat=list.map(g=>g.index?g.toNonIndexed():g),out=new THREE.BufferGeometry();
  for(const name of ['position','normal','uv']){
    const size=flat[0].getAttribute(name).itemSize,total=flat.reduce((n,g)=>n+g.getAttribute(name).count,0),arr=new Float32Array(total*size);
    let o=0;for(const g of flat){arr.set(g.getAttribute(name).array,o);o+=g.getAttribute(name).array.length;}
    out.setAttribute(name,new THREE.BufferAttribute(arr,size));
  }
  return out;
}
