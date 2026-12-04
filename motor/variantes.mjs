// Motor 3D por datos (parte C): las variantes del menú desde datos/variantes.json (formato en datos.mjs).
// Lee la elección (preferencias guardadas, luego parámetros de la URL), la guarda, mantiene el menú
// (#menu .settings) al día con el JSON y llama a la acción de cada grupo cuando cambia. Lo que hace
// cada variante en la escena sigue en app.js y en sus módulos (chimenea.mjs, suite-abierta.mjs...).
//
// Campos de grupo que se usan aquí (además de id, etiqueta, control, elemento, ajuste, url, defecto, tecla):
//   mayusculas:false   el parámetro de la URL se compara sin distinguir mayúsculas
//   urlOtro            valor para un parámetro presente que no es el de ninguna variante (ni alias)
//   urlNumero          sin urlOtro: el parámetro / urlNumero, si es el valor de una variante (si no, se ignora)
//                      (sin ninguno de los dos, el texto tal cual, que luego pasa por `normalizar`)
//   normalizar         valor guardado (o de la URL) que no es de ninguna variante: 'defecto', o {si, no}
//                      según sea verdadero o falso; sin él se guarda tal cual (casillas)
//   detalle, oculto, marcado   el texto <small>(…)</small>, el atributo hidden y el checked de la casilla en el HTML
// Raíz: ordenAlmacen (orden de las claves en localStorage), ordenMenu, menu (selector del contenedor).

const grupoDe=(def,id)=>def.grupos.find(g=>g.id===id);
const deGrupo=(def,g)=>def.variantes.filter(v=>v.grupo===g.id);

// Valor del parámetro `q` (no nulo) para el grupo, o undefined si no cambia nada.
function deUrl(def,g,q){
  const igual=g.mayusculas===false?(a,b)=>a.toLowerCase()===b.toLowerCase():(a,b)=>a===b;
  for(const v of deGrupo(def,g))
    if([v.url?.[g.url],...(v.alias?.[g.url]||[])].some(u=>u!=null&&igual(u,q)))return {valor:v.valor};
  if('urlOtro' in g)return {valor:g.urlOtro};
  if(g.urlNumero){const n=+q/g.urlNumero;return deGrupo(def,g).some(v=>v.valor===n)?{valor:n}:undefined;}
  return {valor:q};
}
function normal(def,g,x){
  if(!g.normalizar||deGrupo(def,g).some(v=>v.valor===x))return x;
  return g.normalizar==='defecto'?g.defecto:x?g.normalizar.si:g.normalizar.no;
}

const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function etiquetaHTML(def,g){
  if(g.control==='checkbox')return `<label${g.oculto?' hidden':''}><input id="${esc(g.elemento)}" type="checkbox"${(g.marcado??g.defecto)===true?' checked':''}> ${esc(g.etiqueta)}`+
    (g.tecla?` <kbd>${esc(g.tecla)}</kbd>`:'')+(g.detalle?` <small>(${esc(g.detalle)})</small>`:'')+'</label>';
  return `<label${g.oculto?' hidden':''}>${esc(g.etiqueta)} <select id="${esc(g.elemento)}">`+
    deGrupo(def,g).map(v=>`<option value="${esc(v.valor)}">${esc(v.etiqueta)}</option>`).join('')+'</select></label>';
}
// El menú del HTML, al día con el JSON: cada grupo de ordenMenu, su etiqueta tal como la escribiría
// etiquetaHTML y en su sitio (tras la del grupo anterior y lo que la sigue, p. ej. el panel de la luz en
// tiempo real). Si ya lo está (hoy, siempre), no se toca nada.
function menu(def,doc){
  const caja=doc.querySelector(def.menu||'#menu .settings');if(!caja)return 0;
  const ids=new Set(def.ordenMenu.map(id=>grupoDe(def,id).elemento));
  const esGrupo=n=>n.nodeType===1&&n.tagName==='LABEL'&&[...n.querySelectorAll('input,select')].some(e=>ids.has(e.id));
  const t=doc.createElement('template');let antes=null,cambios=0;
  for(const id of def.ordenMenu){
    const g=grupoDe(def,id);t.innerHTML=etiquetaHTML(def,g);
    const nueva=t.content.firstElementChild,actual=doc.getElementById(g.elemento)?.closest('label');
    let sitio=antes?antes.nextSibling:caja.firstChild;while(sitio&&!esGrupo(sitio))sitio=sitio.nextSibling;
    if(actual&&actual.outerHTML===nueva.outerHTML){if(sitio!==actual){caja.insertBefore(actual,sitio);cambios++;}antes=actual;continue;}
    if(actual&&sitio===actual)actual.replaceWith(nueva);else{actual?.remove();caja.insertBefore(nueva,sitio);}
    antes=nueva;cambios++;
  }
  if(cambios)console.info(`[variantes] menú actualizado desde variantes.json (${cambios})`);
  return cambios;
}

// def: el JSON. base: ajustes que no son variantes (van primero en lo guardado). acciones: {grupo: valor=>...}.
export function crearVariantes(def,{base={},search=location.search,doc=document,storage=globalThis.localStorage}={}){
  const grupos=def.ordenAlmacen.map(id=>grupoDe(def,id));
  const ajustes=Object.assign(base,Object.fromEntries(grupos.map(g=>[g.ajuste,g.defecto])));
  try{const saved=JSON.parse(storage.getItem(def.almacen)||'{}');for(const g of grupos)if(g.ajuste in saved)ajustes[g.ajuste]=saved[g.ajuste];}catch{}
  const q=new URLSearchParams(search);
  for(const g of grupos){
    const p=g.url?q.get(g.url):null,u=p===null?undefined:deUrl(def,g,p);
    if(u)ajustes[g.ajuste]=u.valor;
    ajustes[g.ajuste]=normal(def,g,ajustes[g.ajuste]);
  }
  const guardar=()=>{try{storage.setItem(def.almacen,JSON.stringify(ajustes));}catch{}};
  const control=g=>doc.getElementById(g.elemento);
  const mostrar=g=>{const el=control(g);if(g.control==='checkbox')el.checked=ajustes[g.ajuste];else el.value=String(ajustes[g.ajuste]);};
  let acciones={};
  const api={
    ajustes,guardar,
    grupo:id=>grupoDe(def,id),
    // Valor en el ajuste, el menú y lo guardado, sin aplicarlo (p. ej. para deshacer un cambio fallido).
    fijar(id,valor){const g=grupoDe(def,id);ajustes[g.ajuste]=valor;mostrar(g);guardar();},
    // Como elegirlo en el menú (o con su tecla): fijar y aplicar.
    poner(id,valor){api.fijar(id,valor);acciones[id]?.(ajustes[grupoDe(def,id).ajuste]);},
    // `requiere` del grupo cumplido con los ajustes de ahora (casillas por su verdad).
    cumple(id){return Object.entries(grupoDe(def,id).requiere||{}).every(([k,v])=>{const x=ajustes[grupoDe(def,k).ajuste];return typeof v==='boolean'?!!x===v:x===v;});},
    // Cada control del menú con su valor y, al cambiar, guardar y llamar a acciones[grupo](valor).
    conectar(a){
      acciones=a;
      for(const id of def.ordenMenu){
        const g=grupoDe(def,id),el=control(g),numero=deGrupo(def,g).every(v=>typeof v.valor==='number');
        if(!g.ajuste)continue;mostrar(g);
        el.onchange=()=>{ajustes[g.ajuste]=g.control==='checkbox'?el.checked:numero?+el.value:el.value;guardar();acciones[id]?.(ajustes[g.ajuste]);};
      }
    }
  };
  menu(def,doc);
  return api;
}
