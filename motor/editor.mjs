// Motor 3D por datos (parte G): editor de objetos de datos. Solo se descarga con ?editar=1 (o ?edicion=<nombre>):
// app.js lo importa dinámicamente; sin esos parámetros el visor no cambia en nada.
//
// USO (?editar=1)
//   1. Abre el visor con ?editar=1 (se puede sumar ?edicion=<nombre> para seguir editando una edición guardada).
//   2. Elige un objeto: tecla G durante el recorrido (lo que hay en el punto de mira) o, con el menú abierto
//      (Esc), clic sobre la escena. Se recuadra en amarillo; el panel muestra su id, archivo y tipo.
//      «Conjunto» sube al objeto de datos que lo contiene (p. ej. de un libro de la hornacina a la hornacina).
//   3. Posición (±1 cm), giro (±5°), escala (±5 %) y material (catálogo de casa.json). Se ve al momento: se
//      mueve el objeto ya construido (la luz horneada, las sondas y los reflejos NO se recalculan).
//   4. «Guardar como variante»: pide un nombre y produce la variante (formato de variantes.json)
//        {id:'edicion-<nombre>', grupo:'edicion', valor:'<nombre>', etiqueta, url:{edicion:'<nombre>'},
//         overrides:[{op:'set', target:'<id>[.<ruta>].pos', value:[x,y,z]}, ...rot, escala, material]}
//      la copia al portapapeles, la descarga (edicion-<nombre>.json) y la guarda en este navegador
//      (localStorage 'parque-ediciones'): ?edicion=<nombre> ya la muestra aquí sin tocar ningún archivo.
//   «Deshacer» vuelve un paso atrás; «Restablecer» deja todo como estaba al cargar.
//
// PASAR UNA EDICIÓN AL PROYECTO (para todos los navegadores)
//   1. En dist/datos/variantes.json, la primera vez, añade a "grupos" (sin tocar ordenAlmacen ni ordenMenu:
//      el menú no la muestra)
//        {"id":"edicion","etiqueta":"Edición","control":"select","url":"edicion","defecto":"","menu":false}
//      y a "variantes" su valor por defecto
//        {"id":"edicion-ninguna","grupo":"edicion","valor":"","etiqueta":"Sin edición","url":null,"overrides":[]}
//   2. Pega la variante copiada en "variantes". 3. node scripts/version.mjs. 4. Ábrela con ?edicion=<nombre>.
//   Con ?edicion=<nombre> este módulo aplica sus overrides: los `set` de los datos antes de que los módulos
//   de las estancias construyan (pos/rot/escala... salvo material), y pos/rot/escala/visible/material sobre
//   lo ya construido al terminar la carga (los grupos hechos en código y los materiales, que el contexto de
//   cada estancia no siempre tiene). add/remove no se aplican aquí.
//
// QUÉ SE PUEDE EDITAR
//   Los objetos de datos que construye motor/construir.mjs (box, panel, extrusion, lampara, grupo, frente,
//   glb...), incluidas las piezas sin id dentro de objetos de código (las de la hornacina del salón: ruta
//   'salon-hornacina-baldas.piezas.libros.0'), y los grupos de código con nombre en los datos (la chimenea:
//   'Salón con chimenea <variante>'; la hornacina entera: 'salon:baldas'). Para reconocerlos, este módulo
//   marca cada objeto de datos con userData.dato (la clave del override) en los mismos módulos JSON que
//   importan las estancias (mismas URL con ?v=, una sola instancia), antes de que se construyan; construir()
//   lo copia a lo construido (acabar: userData). Lo horneado (house.bin) y lo hecho solo en código no se
//   puede editar: el panel lo dice. Un dato construido varias veces (p. ej. el zócalo de cada cama) admite
//   material, no posición.
import * as THREE from '../assets/three.module.js';
import CASA from '../datos/casa.json?v=c7004cc599' with {type:'json'};
import SALON from '../datos/salon.json?v=4a5386b1ad' with {type:'json'};
import COMEDOR from '../datos/salon-comedor.json?v=bdc9f8bebb' with {type:'json'};
import CHIMENEA from '../datos/salon-chimenea.json?v=67b17469a9' with {type:'json'};
import SUITE from '../datos/suite.json?v=2bb47f579f' with {type:'json'};
import BANO from '../datos/suite-bano.json?v=2fd20aeeae' with {type:'json'};
import VESTIDOR from '../datos/suite-vestidor.json?v=bacd0f80b9' with {type:'json'};
import ABIERTA from '../datos/suite-abierta.json?v=1e65740e90' with {type:'json'};
import ESTUDIO from '../datos/estudio.json?v=24054b49e2' with {type:'json'};
import JUEGOS from '../datos/estudio-juegos.json?v=327a141844' with {type:'json'};
import ARCO from '../datos/estudio-arco.json?v=e6c97736a1' with {type:'json'};
import NINAS from '../datos/ninas.json?v=5e51ebf1bc' with {type:'json'};
import COCINA from '../datos/cocina.json?v=24b45b0ff5' with {type:'json'};
import INSTALACIONES from '../datos/instalaciones.json?v=98d27a0500' with {type:'json'};
import VARIANTES from '../datos/variantes.json?v=b0b05b3203' with {type:'json'};

const ARCHIVOS={casa:CASA,salon:SALON,'salon-comedor':COMEDOR,'salon-chimenea':CHIMENEA,suite:SUITE,'suite-bano':BANO,
  'suite-vestidor':VESTIDOR,'suite-abierta':ABIERTA,estudio:ESTUDIO,'estudio-juegos':JUEGOS,'estudio-arco':ARCO,ninas:NINAS,
  cocina:COCINA,instalaciones:INSTALACIONES};
const CONSTRUIBLES=new Set(['box','panel','extrusion','lampara','grupo','frente','puerta','glb']);
const ALMACEN='parque-ediciones';
const r4=x=>Math.round(x*1e4)/1e4,r5=x=>Math.round(x*1e5)/1e5;
const iguales=(a,b)=>a.length===b.length&&a.every((x,i)=>typeof x==='number'?Math.abs(x-b[i])<1e-6:x===b[i]);
const copia=v=>JSON.parse(JSON.stringify(v));

// clave -> {clave, archivo, id, ruta, nodo, tipo, codigo, objetos:[Object3D]}
const registro=new Map();
const topes=new Map();   // id -> {archivo, obj}

// Marca los objetos de datos (y las piezas construibles sin id de los objetos de código) con userData.dato.
function marcar(nodo,archivo,id,ruta,dentro){
  if(Array.isArray(nodo)){nodo.forEach((x,i)=>marcar(x,archivo,id,[...ruta,i],dentro));return;}
  if(!nodo||typeof nodo!=='object')return;
  const construible=CONSTRUIBLES.has(nodo.tipo),marca=construible&&(!dentro||nodo.id!=null&&ruta.length>0);
  if(marca){
    const clave=[id,...ruta].join('.');
    nodo.userData={...nodo.userData,dato:clave};
    registro.set(clave,{clave,archivo,id,ruta:ruta.join('.'),nodo,tipo:nodo.tipo,codigo:false,objetos:[]});
  }
  for(const [k,v] of Object.entries(nodo))if(k!=='userData'&&v&&typeof v==='object')marcar(v,archivo,id,[...ruta,k],dentro||construible);
}
for(const [archivo,d] of Object.entries(ARCHIVOS))for(const o of d.objetos||[]){
  topes.set(o.id,{archivo,obj:o});
  if(o.tipo==='horneado'||o.tipo==='recorte')continue;
  marcar(o,archivo,o.id,[],false);
}
// Grupos hechos en código que los datos nombran: se marcan en la escena al terminar la carga.
const NOMBRADOS=[];
for(const [archivo,d] of Object.entries(ARCHIVOS))for(const o of d.objetos||[]){
  if(o.tipo==='chimenea')NOMBRADOS.push({archivo,o,nombre:'Salón con chimenea '+o.variante});
  else if(o.tipo==='codigo'&&o.nombre)NOMBRADOS.push({archivo,o,nombre:o.nombre});
}

// Ediciones guardadas en este navegador y las de variantes.json.
const guardadas=()=>{try{return JSON.parse(localStorage.getItem(ALMACEN)||'{}');}catch{return {};}};
function edicionPedida(q){
  const v=q.get('edicion');if(v==null)return null;
  return VARIANTES.variantes.find(x=>x.grupo==='edicion'&&x.url?.edicion===v)||guardadas()[v]||(console.warn('[editor] no hay edición',v),null);
}
// Los `set` sobre los datos, antes de construir (no material: el contexto de cada estancia tiene sus propios mats).
function aplicarDatos(overrides){
  for(const o of overrides){
    if(o.op!=='set'){console.warn('[editor] op no aplicada:',o.op,o.target);continue;}
    const [id,...ruta]=o.target.split('.'),top=topes.get(id);
    if(!top||!ruta.length||ruta.at(-1)==='material')continue;
    let t=top.obj;for(const k of ruta.slice(0,-1))t=t[k]??={};
    t[ruta.at(-1)]=copia(o.value);
  }
}

export function iniciar({canvas,mats,estado}){
  const q=new URLSearchParams(location.search),editar=q.has('editar'),edicion=edicionPedida(q);
  if(edicion)aplicarDatos(edicion.overrides);
  const api={registro,listo:null};
  if(editar)window.__editor=api;
  api.listo=new Promise(fin=>{const mirar=()=>estado().ready?fin():setTimeout(mirar,150);mirar();}).then(()=>{
    const {scene}=estado();
    for(const n of NOMBRADOS){
      const g=scene.getObjectByName(n.nombre);if(!g)continue;
      g.userData.dato=n.o.id;
      registro.set(n.o.id,{clave:n.o.id,archivo:n.archivo,id:n.o.id,ruta:'',nodo:n.o,tipo:n.o.tipo,codigo:true,objetos:[]});
    }
    scene.traverse(o=>{const e=o.userData.dato!=null&&registro.get(o.userData.dato);if(e)e.objetos.push(o);});
    // Ninguna pieza construida marcada: el editor llegó después de que las estancias se construyeran.
    const tarde=![...registro.values()].some(e=>!e.codigo&&e.objetos.length);
    if(tarde)console.warn('[editor] cargado con las estancias ya construidas: no reconoce sus piezas (recarga)');
    if(edicion)aplicarEscena(edicion.overrides,mats,estado);
    if(editar)panel(api,{canvas,mats,estado,edicion,tarde});
  });
  return api;
}

// pos/rot/escala/visible/material sobre lo construido.
function aplicarEscena(overrides,mats,estado){
  for(const o of overrides){
    if(o.op!=='set')continue;
    const i=o.target.lastIndexOf('.'),e=registro.get(o.target.slice(0,i)),campo=o.target.slice(i+1);
    if(!e)continue;
    for(const obj of e.objetos){
      if(campo==='pos')obj.position.set(...o.value);
      else if(campo==='rot')obj.rotation.set(...o.value);
      else if(campo==='escala')Array.isArray(o.value)?obj.scale.set(...o.value):obj.scale.setScalar(o.value);
      else if(campo==='visible')obj.visible=o.value;
      else if(campo==='material'){const m=mats[String(o.value).replace(/^mat-/,'')];if(m)mallas(obj).forEach(x=>{x.material=m;});}
    }
  }
  estado().renderer.shadowMap.needsUpdate=true;
}
// Las mallas a las que un cambio de material llega: las de material iluminado (no llamas, manchas ni LED).
const mallas=obj=>{const out=[];obj.traverse(m=>{if(m.isMesh&&m.material?.visible!==false&&(m.material.isMeshStandardMaterial||m.material.isMeshLambertMaterial))out.push(m);});return out;};

// ---------------------------------------------------------------- panel
const CSS=`#editor{position:fixed;top:80px;right:16px;width:300px;z-index:7;background:#18251ef2;border:1px solid #d5c29a66;border-radius:9px;padding:12px 14px;font:13px Inter,Arial,sans-serif;color:#f4f0e9;max-height:calc(100vh - 100px);overflow:auto}
#editor h2{font:600 14px Inter,Arial,sans-serif;margin:0 0 6px;color:#dfc595}#editor p{margin:4px 0;color:#cdd5cc;line-height:1.4}#editor small{color:#9faa9f}
#editor .fila{display:flex;align-items:center;gap:4px;margin:3px 0}#editor .fila b{width:58px;font-weight:500}
#editor input{width:58px;font:12px monospace;color:#f4f0e9;background:#101a15;border:1px solid #ffffff30;border-radius:4px;padding:3px}
#editor select{width:100%;font:inherit;color:#f4f0e9;background:#101a15;border:1px solid #ffffff30;border-radius:4px;padding:4px}
#editor button{font:12px Inter,Arial,sans-serif;color:#17241e;background:#dbc397;border-radius:4px;padding:3px 6px}#editor button.s{background:#2c3d33;color:#f4f0e9}
#editor button:disabled{opacity:.4;cursor:default}#editor .bloque{border-top:1px solid #ffffff20;margin-top:8px;padding-top:8px}#editor .aviso{color:#ffd9a8}`;

function panel(api,{canvas,mats,estado,edicion,tarde}){
  const doc=document,css=doc.createElement('style');css.textContent=CSS;doc.head.append(css);
  const el=doc.createElement('section');el.id='editor';el.setAttribute('aria-label','Editor de objetos');doc.body.append(el);
  for(const t of ['keydown','keyup','pointerdown','wheel'])el.addEventListener(t,e=>e.stopPropagation());
  const catalogo=CASA.materiales.map(m=>m.id).filter(id=>mats[id.replace(/^mat-/,'')]);
  const editables=[...registro.values()].filter(e=>e.objetos.length);
  const raycaster=new THREE.Raycaster(),cuadro=new THREE.Box3Helper(new THREE.Box3(),0xffcc33);
  cuadro.material.depthTest=false;cuadro.material.transparent=true;cuadro.renderOrder=999;cuadro.visible=false;
  cuadro.userData.editor=true;estado().scene.add(cuadro);
  const base=new Map(),historia=[];   // clave -> estado inicial; [{clave, antes}]
  const previas=edicion?.overrides?copia(edicion.overrides):[];
  let sel=null,aviso='';

  // Estado de una entrada: {pos, rot:[x,y,z,orden], escala, mat (id del catálogo o null = el suyo)}.
  const leer=e=>{const o=e.objetos[0];return {pos:o.position.toArray(),rot:o.rotation.toArray(),escala:o.scale.toArray(),mat:e.mat??null};};
  const inicial=e=>{if(!base.has(e.clave))base.set(e.clave,{...leer(e),mats:new Map(e.objetos.flatMap(mallas).map(m=>[m,m.material]))});return base.get(e.clave);};
  const poner=(e,s)=>{
    const b=inicial(e);
    for(const o of e.objetos){
      if(e.objetos.length===1){o.position.fromArray(s.pos);o.rotation.fromArray(s.rot);o.scale.fromArray(s.escala);}
      for(const m of mallas(o))m.material=s.mat?mats[s.mat.replace(/^mat-/,'')]:b.mats.get(m)??m.material;
    }
    e.mat=s.mat;estado().renderer.shadowMap.needsUpdate=true;
  };
  const cambiar=(e,f)=>{inicial(e);const antes=leer(e),s=copia(antes);f(s);historia.push({clave:e.clave,antes});poner(e,s);pintar();};

  // Los overrides: los de la edición de partida y, encima, lo cambiado ahora respecto al estado inicial.
  function overrides(){
    const out=new Map(previas.map(o=>[o.target,o]));
    for(const [clave,b] of base){
      const e=registro.get(clave),s=leer(e),set=(campo,value)=>out.set(clave+'.'+campo,{op:'set',target:clave+'.'+campo,value});
      if(!iguales(s.pos,b.pos))set('pos',s.pos.map(r4));
      if(!iguales(s.rot,b.rot))set('rot',s.rot[3]==='XYZ'?s.rot.slice(0,3).map(r5):[...s.rot.slice(0,3).map(r5),s.rot[3]]);
      if(!iguales(s.escala,b.escala))set('escala',s.escala.every(x=>Math.abs(x-s.escala[0])<1e-9)?r4(s.escala[0]):s.escala.map(r4));
      if(s.mat!==b.mat&&s.mat)set('material',s.mat);
    }
    return [...out.values()];
  }
  api.variante=nombre=>{
    const valor=String(nombre).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'sin-nombre';
    return {id:'edicion-'+valor,grupo:'edicion',valor,etiqueta:String(nombre),url:{edicion:valor},overrides:overrides()};
  };
  api.guardar=async nombre=>{
    const v=api.variante(nombre),texto=JSON.stringify(v,null,1);
    try{await navigator.clipboard.writeText(texto);}catch(e){console.warn('[editor] portapapeles:',e);}
    const a=doc.createElement('a');a.href=URL.createObjectURL(new Blob([texto+'\n'],{type:'application/json'}));a.download=v.id+'.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    try{const g=guardadas();g[v.valor]=v;localStorage.setItem(ALMACEN,JSON.stringify(g));}catch{}
    aviso=`Guardada «${v.etiqueta}»: copiada y descargada. En este navegador: ?edicion=${v.valor}`;pintar();
    return v;
  };

  // Elegir: el primer objeto visible bajo el punto (coordenadas normalizadas), y su objeto de datos.
  const visible=o=>{for(let n=o;n;n=n.parent)if(!n.visible)return false;return true;};
  function elegir(x,y){
    const {scene,camera}=estado();
    raycaster.setFromCamera(new THREE.Vector2(x,y),camera);
    const hit=raycaster.intersectObject(scene,true).find(h=>h.object.isMesh&&!h.object.userData.editor&&h.object.material?.visible!==false&&visible(h.object));
    if(!hit){seleccionar(null,'Nada bajo el punto.');return;}
    let n=hit.object;while(n&&!(n.userData.dato!=null&&registro.get(n.userData.dato)?.objetos.length))n=n.parent;
    if(n)return seleccionar(registro.get(n.userData.dato));
    const x0=hit.object.userData.exported;
    seleccionar(null,x0?`No editable: pieza horneada de house.bin (${x0.material}, ${x0.region}${x0.layer?', '+x0.layer:''}); moverla pide rehornear.`
      :`No editable: pieza hecha en código${hit.object.name?` («${hit.object.name}»)`:''}, no viene de los datos.`);
  }
  function seleccionar(e,texto=''){
    sel=e||null;aviso=texto;
    if(sel){cuadro.visible=true;inicial(sel);}else cuadro.visible=false;
    pintar();return sel;
  }
  api.seleccionar=clave=>seleccionar(registro.get(clave));
  api.elegir=elegir;
  // Del objeto elegido al objeto de datos que lo contiene.
  const conjunto=()=>{let n=sel.objetos[0].parent;while(n&&!(n.userData.dato!=null&&registro.get(n.userData.dato)?.objetos.length))n=n.parent;return n&&registro.get(n.userData.dato);};

  const mover=(i,d)=>cambiar(sel,s=>{s.pos[i]+=d;});
  const girar=(i,d)=>cambiar(sel,s=>{s.rot[i]+=d*Math.PI/180;});
  const escalar=(i,d)=>cambiar(sel,s=>{if(i<0)s.escala=s.escala.map(x=>x*(1+d));else s.escala[i]+=d;});
  const fijar=(campo,i,v)=>cambiar(sel,s=>{s[campo][i]=campo==='rot'?v*Math.PI/180:v;});
  api.mover=mover;api.girar=girar;api.escalar=escalar;api.material=id=>cambiar(sel,s=>{s.mat=id||null;});
  api.deshacer=()=>{const h=historia.pop();if(h)poner(registro.get(h.clave),h.antes);pintar();};
  api.restablecer=()=>{for(const [clave,b] of base)poner(registro.get(clave),b);historia.length=0;base.clear();pintar();};

  // Clic con el menú abierto (sobre el fondo, no la tarjeta) o G en el punto de mira.
  doc.getElementById('menu')?.addEventListener('pointerdown',e=>{
    if(e.target.id!=='menu'||!estado().ready)return;
    const r=canvas.getBoundingClientRect();elegir((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);
  });
  addEventListener('keydown',e=>{if(e.code==='KeyG'&&!e.repeat&&estado().ready)elegir(0,0);});

  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
  function pintar(){
    const n=historia.length,cambios=overrides().length;
    let h=`<h2>Editor</h2><p><small>G: elegir lo que hay en el punto de mira · Esc y clic en la escena: elegir con el ratón.
      ${editables.length} objetos de datos editables.</small></p>`;
    if(tarde)h+=`<p class="aviso">El editor llegó tarde a la carga: recarga para que reconozca todo.</p>`;
    if(edicion)h+=`<p><small>Partiendo de la edición «${esc(edicion.etiqueta)}».</small></p>`;
    if(sel){
      if(sel.objetos[0])cuadro.box.setFromObject(sel.objetos[0]);
      const s=leer(sel),varias=sel.objetos.length>1,dis=varias?' disabled':'';
      const fila=(nombre,campo,i,v,paso,f)=>`<div class="fila"><b>${nombre}</b><button class="s" data-a="${campo}" data-i="${i}" data-d="-${paso}"${dis}>−</button>`+
        `<input data-f="${campo}" data-i="${i}" value="${f(v)}"${dis}><button class="s" data-a="${campo}" data-i="${i}" data-d="${paso}"${dis}>+</button></div>`;
      h+=`<div class="bloque"><p><b>${esc(sel.clave)}</b><br><small>${esc(sel.archivo)}.json · ${esc(sel.tipo)}${sel.codigo?' (grupo de código)':''}</small></p>`;
      if(varias)h+=`<p class="aviso">Se construye ${sel.objetos.length} veces desde este dato: solo material.</p>`;
      if(sel.codigo&&sel.tipo==='chimenea')h+=`<p><small>La colisión de la chimenea se mueve al aplicar la edición al cargar, no aquí.</small></p>`;
      ['x','y','z'].forEach((a,i)=>{h+=fila('pos '+a,'pos',i,s.pos[i],.01,v=>v.toFixed(3));});
      ['x','y','z'].forEach((a,i)=>{h+=fila('giro '+a+'°','rot',i,s.rot[i]*180/Math.PI,5,v=>v.toFixed(1));});
      ['x','y','z'].forEach((a,i)=>{h+=fila('escala '+a,'escala',i,s.escala[i],.05,v=>v.toFixed(3));});
      h+=`<div class="fila"><b>escala</b><button class="s" data-a="escala" data-i="-1" data-d="-.05"${dis}>−5 %</button><button class="s" data-a="escala" data-i="-1" data-d=".05"${dis}>+5 %</button>`+
        (conjunto()?`<button class="s" data-b="conjunto" style="margin-left:auto">Conjunto</button>`:'')+`</div>`;
      h+=`<div class="fila"><b>material</b><select data-m><option value="">(el suyo)</option>${catalogo.map(id=>`<option${s.mat===id?' selected':''}>${id}</option>`).join('')}</select></div>`;
      h+=`<p class="aviso"><small>La luz horneada, las sondas y los reflejos no se recalculan: al moverla, la pieza conserva la luz de su sitio.</small></p></div>`;
    }
    if(aviso)h+=`<p class="aviso">${esc(aviso)}</p>`;
    h+=`<div class="bloque fila"><button class="s" data-b="deshacer"${n?'':' disabled'}>Deshacer</button><button class="s" data-b="restablecer"${base.size?'':' disabled'}>Restablecer</button>`+
      `<button data-b="guardar" style="margin-left:auto"${cambios?'':' disabled'}>Guardar como variante</button></div><p><small>${cambios} cambio${cambios===1?'':'s'} para la variante.</small></p>`;
    el.innerHTML=h;
  }
  el.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.a){const i=+b.dataset.i,d=+b.dataset.d;({pos:mover,rot:girar,escala:escalar})[b.dataset.a](i,d);}
    else if(b.dataset.b==='conjunto')seleccionar(conjunto());
    else if(b.dataset.b==='deshacer')api.deshacer();
    else if(b.dataset.b==='restablecer')api.restablecer();
    else if(b.dataset.b==='guardar'){const nombre=prompt('Nombre de la variante');if(nombre)api.guardar(nombre);}
  });
  el.addEventListener('change',e=>{
    const t=e.target;
    if(t.dataset.f){const v=parseFloat(String(t.value).replace(',','.'));if(Number.isFinite(v))fijar(t.dataset.f,+t.dataset.i,v);else pintar();}
    else if('m' in t.dataset)api.material(t.value);
  });
  pintar();
}
