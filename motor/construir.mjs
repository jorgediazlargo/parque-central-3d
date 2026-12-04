// Motor 3D por datos (parte D): constructores genéricos. Convierten objetos de datos (motor/datos.mjs,
// datos/*.json) en objetos de three.js con la MISMA geometría (tipo, orden de vértices, atributos),
// materiales y banderas que el código escrito a mano al que sustituyen; motor/construir.mjs no decide
// nada visible por su cuenta: cada variante de los módulos actuales es una opción de los datos.
//
//   construir(objeto, ctx) -> Object3D (o Promise<Object3D> para glb)
//   construirTodos(lista, ctx) -> Promise<Group>   (los objetos de otros tipos se saltan)
//   ctx: {THREE, mats, cloneMaterial?, texturas?, luz?(obj), loadModel?(url), frentes?, puertas?, vars?}
//     mats       catálogo de materiales compartidos (app.js mats; 'mat-wood' o 'wood')
//     luz        se llama con cada malla de `luz:true` (lightObject(o,lighting) o ctx.lightRuntimeObject)
//     frentes    house.json fronts (por id); puertas: casa.json puertas (por id)
//
// Campos comunes: id, tipo, nombre (name), pos [x,y,z], rot [x,y,z(,orden)], escala, visible,
//   sombra [proyecta, recibe] (a todas sus mallas), renderOrder, frustumCulled, userData, luz.
// material: 'wood' | 'mat-wood' (compartido) | 'oculto' (MeshBasic invisible, nuevo)
//   | {clonar:'wood', ...props}            (ctx.cloneMaterial, luego props)
//   | {clase:'standard'|'basic'|'physical'|'lambert'|'MeshXxxMaterial', ...params, comparte?}
//   params tal cual de three (color '#...'); side/blending como nombre ('DoubleSide'); map:'nombre'
//   -> ctx.texturas.nombre. comparte:true reutiliza el mismo material para los mismos params.
//
// Geometría (pieza): {forma, ..., ops}
//   caja       size [w,h,d] (o caja [[x0,y0,z0],[x1,y1,z1]]), seg [ws,hs,ds]
//   plano      size [w,h], seg
//   cilindro / esfera   args (los de CylinderGeometry / SphereGeometry)
//   torno      puntos [[r,y],...], seg
//   extrusion  perfil, opciones (las de ExtrudeGeometry tal cual: depth, bevelEnabled, bevelThickness,
//              bevelSize, bevelOffset, bevelSegments, curveSegments)
//     perfil: {rrect:[x0,y0,x1,y1,r]} (rectángulo de esquinas cuadráticas, el de easedBox / colchones)
//             | {ruta:[orden...], huecos:[[orden...]]} | [orden...]
//     orden:  ['M',x,y] ['L',x,y] ['Q',cx,cy,x,y] ['A',cx,cy,r,a0,a1,horario]
//   ops, en orden: ['translate'|'rotateX'|'rotateY'|'rotateZ'|'scale', ...] ['toNonIndexed']
//     ['computeVertexNormals'] ['deleteAttribute',n] ['atributo',n,valor] (Float32, 1 por vértice)
//     ['uv','local']         uv de app.js box(): x/-z arriba, -z|x,y en los lados (coordenadas locales)
//     ['uv','mundo',cx,cy,cz] uv métricas de chimenea.mjs box() (posición local + centro, en doble)
//     ['uv','caras',grano,k] uv de la hornacina del salón (sobre la posición ya trasladada) / k
//     ['uv','facetas',grano,k] uv de easedBox (salón) / k
//     ['uv','escala',k]      uv / k (colchones de ninas.mjs y bedding.mjs)
//   Números o expresiones ('b-F', 'cx') sobre las variables: ctx.vars, objeto.vars y las de la pieza
//   (caja: w,h,d,cx,cy,cz; frente: w,a,b,y0,y1 y las derivadas).
//
// Tipos
//   box / panel / extrusion   una pieza (forma caja / plano / extrusion por defecto) o `partes`
//     (lista de piezas) fundidas en una malla: fusion 'indexada' (mergeGeometries tal cual) | 'plana'
//     (toNonIndexed antes, como chimenea.mjs y la lámpara del estudio); conservar [atributos] borra
//     los demás antes de fundir (chimenea.mjs: position, normal, uv, color).
//   lampara   como box con fusion 'plana' por defecto, dentro de un Group (pos/rot van al Group).
//   grupo     hijos: [objetos]
//   frente    hojas de frentes (vitrinas.mjs, armario de ninas.mjs) sobre los frentes de house.json:
//     {frentes:[ids], vars, derivadas:{n:expr}, mallas:[{id, material, nombre, sombra, luz}],
//      piezas:[{malla, para:{var:[valores]}, s:[s0,s1], t:[t0,t1], y:[y0,y1]}]}
//     s a lo largo de la hoja desde la bisagra, t hacia fuera, y arriba; cada caja lleva frontId.
//     Variables por frente: w (ancho), a=GAP/2, b=w-GAP/2, y0, y1 (GAP 0,0025 por defecto).
//   puerta    hojas (y marco de terraza) de una puerta de casa.json / house.json, como app.js leaf():
//     el objeto es la puerta, o {puerta: id | objeto}. estilo: estudio | espejo | vidrio | terraza |
//     cocina | roble (por defecto, el que app.js deduce de name, glass y finish). Devuelve un Group con
//     las hojas sin colocar (userData.hojas; placeDoor las mueve) y el marco (userData.marco).
//   glb       {url, malla: true (la primera) | nombre, aislar (fuera de su padre, transformación
//     a cero), envolver: nombre de un Group que la contiene, material, gris:{ao?} (COLOR_0 a gris)}
import {mergeGeometries} from '../assets/jsm/utils/BufferGeometryUtils.js';

const fns=new Map();
// Número o expresión sobre `v` (los datos son nuestros: Function sin sandbox).
export const valor=(x,v={})=>typeof x!=='string'?x:(fns.get(x)||fns.set(x,Function('v','with(v)return('+x+')')).get(x))(v);

const CLASES={standard:'MeshStandardMaterial',basic:'MeshBasicMaterial',physical:'MeshPhysicalMaterial',lambert:'MeshLambertMaterial'};
const COLORES=['color','emissive','sheenColor','specularColor','attenuationColor'];
export function material(m,ctx){
  const {THREE}=ctx;
  if(m==null||m.isMaterial)return m;
  if(typeof m==='string'){
    if(m==='oculto')return new THREE.MeshBasicMaterial({visible:false});
    const k=m.replace(/^mat-/,''),r=ctx.mats?.[k];if(!r)throw Error('Material desconocido: '+m);return r;
  }
  const {clonar,clase,comparte,...p}=m;
  for(const k of ['side','blending','shadowSide'])if(typeof p[k]==='string')p[k]=THREE[p[k]];
  for(const k of Object.keys(p))if(/map$|Map$/.test(k)&&typeof p[k]==='string')p[k]=ctx.texturas?.[p[k]]??null;
  if(clonar){
    const c=ctx.cloneMaterial(material(clonar,ctx));
    for(const [k,v] of Object.entries(p))if(COLORES.includes(k))c[k].set(v);else c[k]=v;
    return c;
  }
  const cache=comparte&&(ctx.cacheMateriales??=new Map()),key=comparte&&JSON.stringify(m);
  if(cache?.has(key))return cache.get(key);
  const out=new THREE[CLASES[clase||'standard']||clase](p);
  cache?.set(key,out);return out;
}

function perfil(p,THREE){
  if(p.rrect){
    const [x0,y0,x1,y1,r]=p.rrect;
    p={ruta:[['M',x0+r,y0],['L',x1-r,y0],['Q',x1,y0,x1,y0+r],['L',x1,y1-r],['Q',x1,y1,x1-r,y1],
      ['L',x0+r,y1],['Q',x0,y1,x0,y1-r],['L',x0,y0+r],['Q',x0,y0,x0+r,y0]]};
  }
  const ruta=(cmds,s)=>{
    for(const [c,...a] of cmds){
      if(c==='M')s.moveTo(...a);else if(c==='L')s.lineTo(...a);else if(c==='Q')s.quadraticCurveTo(...a);
      else if(c==='A')s.absarc(...a);else throw Error('Orden de perfil: '+c);
    }
    return s;
  };
  const s=ruta(Array.isArray(p)?p:p.ruta,new THREE.Shape());
  for(const h of p.huecos||[])s.holes.push(ruta(h,new THREE.Shape()));
  return s;
}

function uvs(g,modo,a){
  const p=g.getAttribute('position'),n=g.getAttribute('normal'),uv=g.getAttribute('uv');
  for(let i=0;i<p.count;i++){
    const nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)),nz=Math.abs(n.getZ(i));
    if(modo==='local'){
      if(ny>.5)uv.setXY(i,p.getX(i),-p.getZ(i));
      else uv.setXY(i,nx>.5?-p.getZ(i):p.getX(i),p.getY(i));
    }else if(modo==='mundo'){
      const x=p.getX(i)+a[0],y=p.getY(i)+a[1],z=p.getZ(i)+a[2];
      uv.setXY(i,nx>.5?z:x,ny>.5?z:y);
    }else if(modo==='caras'){
      const [grano,k]=a,X=p.getX(i),Y=p.getY(i),Z=p.getZ(i),hor=ny>.5;
      uv.setXY(i,(nx>.5?Z:X)/k,(hor?(grano==='z'?Z:X):Y)/k);
    }else if(modo==='facetas'){
      const [grano,k]=a,X=p.getX(i),Y=p.getY(i),Z=p.getZ(i);
      const along=grano==='z'?Z:grano==='y'?Y:X;
      const across=nx>=ny&&nx>=nz?(grano==='y'?Z:Y):ny>=nz?(grano==='z'?X:Z):(grano==='y'?X:Y);
      uv.setXY(i,across/k,along/k);
    }else if(modo==='escala')uv.setXY(i,uv.getX(i)/a[0],uv.getY(i)/a[0]);
    else throw Error('uv: '+modo);
  }
}

// Una pieza -> BufferGeometry.
export function geometria(p,THREE,vars={}){
  const v={...vars,...p.vars},V=x=>valor(x,v);
  let g;
  switch(p.forma){
    case 'caja':{
      let [w,h,d]=(p.size||[]).map(V);
      if(p.caja){const [[x0,y0,z0],[x1,y1,z1]]=p.caja.map(c=>c.map(V));w=x1-x0;h=y1-y0;d=z1-z0;Object.assign(v,{cx:(x0+x1)/2,cy:(y0+y1)/2,cz:(z0+z1)/2});}
      Object.assign(v,{w,h,d});g=new THREE.BoxGeometry(w,h,d,...(p.seg||[]));
      if(p.caja&&!p.ops)p={...p,ops:[['translate','cx','cy','cz']]};
      break;
    }
    case 'plano':g=new THREE.PlaneGeometry(...p.size.map(V),...(p.seg||[]));break;
    case 'cilindro':g=new THREE.CylinderGeometry(...p.args.map(V));break;
    case 'esfera':g=new THREE.SphereGeometry(...p.args.map(V));break;
    case 'torno':g=new THREE.LatheGeometry(p.puntos.map(([r,y])=>new THREE.Vector2(V(r),V(y))),p.seg);break;
    case 'extrusion':g=new THREE.ExtrudeGeometry(perfil(p.perfil,THREE),p.opciones);break;
    default:throw Error('Forma desconocida: '+p.forma);
  }
  for(const [op,...a] of p.ops||[]){
    if(op==='uv')uvs(g,a[0],a[0]==='mundo'?a.slice(1).map(V):a.slice(1));
    else if(op==='toNonIndexed')g=g.toNonIndexed();
    else if(op==='atributo')g.setAttribute(a[0],new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(V(a[1])),1));
    else if(['translate','rotateX','rotateY','rotateZ','scale','computeVertexNormals','deleteAttribute'].includes(op))g[op](...a.map(x=>op==='deleteAttribute'?x:V(x)));
    else throw Error('Operación desconocida: '+op);
  }
  return g;
}

function fundir(list,{fusion='indexada',conservar}={}){
  if(fusion==='plana')list=list.map(g=>g.index?g.toNonIndexed():g);
  if(conservar)for(const g of list)for(const k of Object.keys(g.attributes))if(!conservar.includes(k))g.deleteAttribute(k);
  return mergeGeometries(list);
}

// Campos comunes sobre el objeto ya hecho.
function acabar(obj,o,ctx){
  if(o.nombre!=null)obj.name=o.nombre;
  if(o.pos)obj.position.set(...o.pos);
  if(o.rot)obj.rotation.set(...o.rot);
  if(o.escala!=null)Array.isArray(o.escala)?obj.scale.set(...o.escala):obj.scale.setScalar(o.escala);
  if(o.sombra)obj.traverse(m=>{if(m.isMesh)[m.castShadow,m.receiveShadow]=o.sombra;});
  if(o.renderOrder!=null)obj.renderOrder=o.renderOrder;
  if(o.frustumCulled!=null)obj.frustumCulled=o.frustumCulled;
  if(o.userData)Object.assign(obj.userData,o.userData);
  if(o.luz)ctx.luz?.(obj);
  if(o.visible!=null)obj.visible=o.visible;
  return obj;
}

const FORMA={box:'caja',panel:'plano',extrusion:'extrusion'};
function malla(o,ctx){
  const {THREE}=ctx,vars={...ctx.vars,...o.vars};
  const geo=o.partes?fundir(o.partes.map(p=>geometria(p,THREE,vars)),o):geometria({forma:FORMA[o.tipo],...o},THREE,vars);
  return new THREE.Mesh(geo,material(o.material,ctx));
}

function frente(o,ctx){
  const {THREE}=ctx,listas=Object.fromEntries(o.mallas.map(m=>[m.id,[]]));
  for(const id of o.frentes){
    const f=typeof id==='object'?id:ctx.frentes.find(f=>f.id===id);
    const P=new THREE.Vector3(f.pivot[0],0,f.pivot[1]),E=new THREE.Vector3(f.edge[0],0,f.edge[1]);
    const along=E.clone().sub(P),w=along.length();along.normalize();
    const out=new THREE.Vector3(f.out[0],0,f.out[1]),turn=Math.atan2(-along.z,along.x);
    const v={GAP:.0025,...ctx.vars,...o.vars,w,y0:f.y[0],y1:f.y[1],id:f.id};
    v.a=v.GAP/2;v.b=w-v.GAP/2;
    for(const [k,e] of Object.entries(o.derivadas||{}))v[k]=valor(e,v);
    const caja=(lista,pz)=>{
      const [s0,s1]=pz.s.map(x=>valor(x,v)),[t0,t1]=pz.t.map(x=>valor(x,v)),[z0,z1]=pz.y.map(x=>valor(x,v));
      const g=new THREE.BoxGeometry(s1-s0,z1-z0,t1-t0);g.rotateY(turn);
      const c=P.clone().addScaledVector(along,(s0+s1)/2).addScaledVector(out,(t0+t1)/2);
      g.translate(c.x,(z0+z1)/2,c.z);
      g.setAttribute('frontId',new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(f.id),1));
      lista.push(g);
    };
    for(const pz of o.piezas){
      const lista=listas[pz.malla];
      if(!pz.para){caja(lista,pz);continue;}
      const [[k,vals]]=Object.entries(pz.para);
      for(const x of vals){v[k]=valor(x,v);caja(lista,pz);}
    }
  }
  const group=new THREE.Group();
  for(const m of o.mallas){
    if(!listas[m.id].length)continue;
    const mesh=new THREE.Mesh(mergeGeometries(listas[m.id]),material(m.material,ctx));
    group.add(acabar(mesh,m,ctx));
  }
  return group;
}

// app.js leaf(): una hoja de `ancho` de la puerta `door` (casa.json / house.json; app.js le pasa su objeto
// de puerta, que acaba en userData.door de cada malla). M = medidas de la mampara del estudio (app.js STUDY).
const MAMPARA={stile:.026,depth:.045,rails:[.78,1.87],height:2.55,side:.11};
export function estiloPuerta(d){
  const name=d.name??d.nombre;
  return d.estilo||(d.glass&&(name==='Estudio'||name==='Estudio arco')?'estudio':d.finish==='mirror'?'espejo':
    !d.glass?'roble':name?.startsWith('Terraza')?'terraza':name==='Cocina'?'cocina':'vidrio');
}
export function hojaPuerta(door,width,ctx){
  const {THREE,mats}=ctx,height=door.height,group=new THREE.Group(),estilo=estiloPuerta(door);
  const box=(w,h,d,x,y,z,mat)=>{
    const geo=new THREE.BoxGeometry(w,h,d);uvs(geo,'local');
    const o=new THREE.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=mat!==mats.glass;o.receiveShadow=true;group.add(o);return o;
  };
  if(estilo==='estudio'){
    const {stile,depth,rails,side}={...MAMPARA,...door.mampara},frame=mats.studyFrame;
    box(width-.02,height-.02,.010,width/2,height/2,0,mats.glass);
    for(const x of [stile/2,width-stile/2])box(stile,height,depth,x,height/2,0,frame);
    for(const y of [.015,...rails,(door.mampara?.height??MAMPARA.height)-side,height-.015].filter(y=>y<=height-.015))box(width,.032,depth,width/2,y,0,frame);
  }else if(estilo==='espejo'){
    box(width-.03,height-.03,.012,width/2,height/2,0,mats.mirrorLeaf);
    for(const x of [.008,width-.008])box(.024,height,.032,x,height/2,0,mats.bronze);
    for(const y of [.01,height-.01])box(width,.02,.032,width/2,y,0,mats.bronze);
  }else if(estilo!=='roble'){
    box(width-.035,height-.035,.014,width/2,height/2,0,mats.glass);
    const terrace=estilo==='terraza',kitchen=estilo==='cocina';
    const room=terrace&&door.b[0]<door.a[0]?-1:1;
    const profile=(w,h,x,y,depth=.035)=>{
      if(!terrace)return box(w,h,depth,x,y,0,mats.bronze);
      box(w,h,depth/2,x,y,room*depth/4,mats.ral9001);box(w,h,depth/2,x,y,-room*depth/4,mats.facadeGold);
    };
    for(const x of [.012,width-.012])profile(terrace?.05:.024,height,x,height/2);
    for(const y of terrace?[.025,height-.025]:kitchen?[.012,height-.012,1.01,1.13]:[.012,height-.012,.73,height-.40])profile(width,terrace?.05:.020,width/2,y,.034);
    if(kitchen)for(const x of [.13,.25,width-.25,width-.13])box(.02,height,.024,x,height/2,0,mats.bronze);
    if(!kitchen)for(const side of [-1,1]){
      if(door.type==='slide'){box(.014,.29,.012,Math.max(.06,width-.075),1.02,side*.022,mats.bronze);continue;}
      if(terrace){box(.022,.16,.02,width-.03,1.05,side*.04,side*room>0?mats.ral9001:mats.facadeGold);continue;}
      box(.014,.29,.018,Math.max(.06,width-.075),1.02,side*.06,mats.bronze);
      for(const y of [.90,1.14])box(.014,.014,.055,Math.max(.06,width-.075),y,side*.036,mats.bronze);
    }
  }else{
    box(width-.008,height-.012,.046,width/2,height/2,0,mats.wood);
    for(const x of [.003,width-.003])box(.003,height,.048,x,height/2,0,mats.dark);
    if(door.type==='slide'){for(const z of [-.024,.024])box(.016,.30,.004,width-.06,1.03,z,mats.bronze);}
    else{box(.003,.12,.02,width-.0015,1.03,0,mats.dark);for(const y of [.25,1.10,1.95])box(.003,.10,.016,.0015,y,0,mats.dark);}
    if(door.type!=='slide')for(const z of [-.048,.048]){
      box(.11,.018,.025,width-.10,1.03,z,mats.bronze);
      const rose=new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,.010,24),mats.bronze);
      rose.rotation.x=Math.PI/2;rose.position.set(width-.065,1.03,z*.58);group.add(rose);
    }
  }
  const hit=box(width,height,.055,width/2,height/2,0,new THREE.MeshBasicMaterial({visible:false}));
  hit.userData.door=door;group.traverse(o=>{if(o.isMesh)o.userData.door=door;});
  if(estilo==='cocina')group.traverse(o=>{if(o.material===mats.bronze)o.material=mats.screenCopper;});
  return group;
}
// app.js setupDoors: el marco fijo de 0,10 de las terrazas (door.frame), bicolor, ya colocado.
export function marcoPuerta(door,ctx){
  const {THREE,mats}=ctx,f=door.frame;if(!f)return null;
  const g=new THREE.Group(),L=Math.hypot(f.b[0]-f.a[0],f.b[1]-f.a[1]),w=f.width,h=f.top-f.base,depth=.07;
  g.position.set(f.a[0],f.base,f.a[1]);g.rotation.y=-Math.atan2(f.b[1]-f.a[1],f.b[0]-f.a[0]);
  const box=(bw,bh,bd,x,y,z,mat)=>{
    const geo=new THREE.BoxGeometry(bw,bh,bd);uvs(geo,'local');
    const o=new THREE.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=mat!==mats.glass;o.receiveShadow=true;g.add(o);
  };
  const piece=(bw,bh,x,y)=>{box(bw,bh,depth/2,x,y,depth/4,mats.ral9001);box(bw,bh,depth/2,x,y,-depth/4,mats.facadeGold);};
  piece(w,h,w/2,h/2);piece(w,h,L-w/2,h/2);piece(L-2*w,w,L/2,h-w/2);piece(L-2*w,w,L/2,w/2);
  return g;
}
function puerta(o,ctx){
  const d=typeof o.puerta==='string'?ctx.puertas.find(p=>p.id===o.puerta):o.puerta||o;
  const n=d.panels||1,w=Math.hypot(d.b[0]-d.a[0],d.b[1]-d.a[1])/n,group=new ctx.THREE.Group();
  const hojas=Array.from({length:n},()=>hojaPuerta(d,w,ctx)),marco=marcoPuerta(d,ctx);
  group.add(...hojas);if(marco)group.add(marco);
  Object.assign(group.userData,{hojas,marco,puerta:d});return group;
}

// GLB por ctx.loadModel (GLTFLoader de rooms.mjs), cargado una vez por url: la primera instancia usa la
// escena cargada, las siguientes un clone() (geometrías y materiales compartidos).
const modelos=new WeakMap();
async function glb(o,ctx){
  const cache=modelos.get(ctx.loadModel)||new Map();modelos.set(ctx.loadModel,cache);
  let entry=cache.get(o.url);
  if(!entry)cache.set(o.url,entry={gltf:ctx.loadModel(o.url),usos:0});
  const scene=(await entry.gltf).scene,root=entry.usos++?scene.clone():scene;
  let obj=o.malla===true?root.getObjectByProperty('isMesh',true):o.malla?root.getObjectByName(o.malla):root;
  if(!obj)throw Error(`${o.url}: sin malla ${o.malla}`);
  if(o.gris){
    const c=obj.geometry.getAttribute('color'),out=new Float32Array(c.count*3);
    for(let i=0;i<c.count;i++){let v=Math.min(1,c.getX(i));if(o.gris.ao!=null)v=1-o.gris.ao*(1-v);out[i*3]=out[i*3+1]=out[i*3+2]=v;}
    obj.geometry.setAttribute('color',new ctx.THREE.Float32BufferAttribute(out,3));
  }
  if(o.material)obj.material=material(o.material,ctx);
  if(o.aislar){obj.removeFromParent();obj.position.set(0,0,0);obj.rotation.set(0,0,0);obj.scale.set(1,1,1);}
  if(o.envolver==null)return acabar(obj,o,ctx);
  if(o.nombre!=null)obj.name=o.nombre;
  if(o.sombra)[obj.castShadow,obj.receiveShadow]=o.sombra;
  const g=new ctx.THREE.Group();g.name=o.envolver;g.add(obj);
  return acabar(g,{...o,nombre:null,sombra:null},ctx);
}

export const TIPOS=['box','panel','extrusion','lampara','grupo','frente','puerta','glb'];
export function construir(o,ctx){
  switch(o.tipo){
    case 'box':case 'panel':case 'extrusion':return acabar(malla(o,ctx),o,ctx);
    case 'lampara':{
      const m=malla({fusion:'plana',...o},ctx),g=new ctx.THREE.Group();g.add(m);
      if(o.nombreMalla!=null)m.name=o.nombreMalla;
      return acabar(g,o,ctx);
    }
    case 'grupo':{const g=new ctx.THREE.Group();for(const h of o.hijos)g.add(construir(h,ctx));return acabar(g,o,ctx);}
    case 'frente':return acabar(frente(o,ctx),{...o,sombra:null,luz:false},ctx);
    case 'puerta':return acabar(puerta(o,ctx),o,ctx);
    case 'glb':return glb(o,ctx);
    default:throw Error(`${o.id}: tipo sin constructor ${o.tipo}`);
  }
}
export async function construirTodos(lista,ctx){
  const g=new ctx.THREE.Group();
  for(const o of await Promise.all(lista.filter(o=>TIPOS.includes(o.tipo)).map(o=>construir(o,ctx))))g.add(o);
  return g;
}
