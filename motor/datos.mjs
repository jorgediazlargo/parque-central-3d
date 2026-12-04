// Motor 3D por datos (parte B): formato de datos, cargador y resolución de variantes. Sin three.js.
// Los JSON los escribe scripts/extraer-datos.mjs a partir del código y de house.json (no se editan
// a mano mientras el visor no los lea; después, el JSON pasa a ser la fuente y el script se retira).
//
// MARCO: metros, el del visor: x este, y arriba, z sur (z = (y_plano - 619,85) / 51,539...). Excepción:
// los campos `pt` van en puntos del PDF B01 (origen 106,5 / 619,85; 51,53901216893343 pt/m), como en
// scripts/model_source.py, para que model_source/export_world los lean sin perder precisión;
// aMetros(pt) da exactamente los metros de house.json (export_world.point, 5 decimales).
// Ningún número se reescribe: todos salen tal cual del código o de house.json.
//
// casa.json
//   {version, marco:{unidades, ejes, origenPlano, puntosPorMetro, fuentes, escala}, estado, estancias, muros,
//    suelos, huecos, techos, puertas, materiales, luces, objetos}
//   Muros, suelos, huecos y puertas son la fuente de scripts/model_source.py y export_world.py (house.json,
//   house.bin): se editan aquí y se vuelve a exportar (parte F, motor/muros.mjs).
//   estado      {id:'estado', uniformes:{...}, luz:{bake, noche, lamparas, tiempoReal}, vista:{ojos, pantallaCompleta}}
//   estancias   [{id, nombre, caja:[[x0,z0],[x1,z1]], archivo, zonas?:[[[x0,y0,z0],[x1,y1,z1]],...]}]
//   muros       [{id, tipo:'Tabique'|'Estructura', pt:[[x,y],...], fuente?, capa?, activo?}]   (fuente: sólido del PDF)
//   suelos      [{id, pt}]                                                   (acabado interior B01)
//   huecos      [{id, tipo:'ventana'|'balconera', a:pt, b:pt, antepecho?, dintel?, interior?, montantes?}]
//   techos      [{id, nombre, altura, humedo, pt:[...]}]         (D02, model_source.zones)
//   puertas     [{id, nombre, tipo, ...}]   forma de origen en `pt`: bisagra/fin/angulo/tope?/hoja?/acabado? (door()),
//               tramo+desde+hasta (M3), marco(+anchoHoja) (E01-E03) o a/b; panel?, de?, activa?; el resto de
//               claves pasa tal cual a house.json (formato completo en motor/muros.mjs)
//   materiales  [{id, def, color?, clase?, rugosidad?, metalness?, alias?}]   (referencias, no se re-ajustan)
//   luces       {lineas, apliques, fosas, fosasEncendidas, terraza}         (house.json tal cual)
//   objetos     igual que en los archivos de estancia
// <estancia>.json  (salon*.json salón+comedor, suite*.json dormitorio/baño/vestidor, estudio*.json
//   estudio+juegos, ninas*.json, cocina*.json; instalaciones.json, casa.json)
//   {version, archivo, estancias:[ids], modulos:[rutas], parametros:{ruta:{NOMBRE|NOMBRE@línea: valor}}, objetos:[...]}
// objeto  {id, tipo, estancia?, nombre?, visible?, pos?, rot?, size?, caja?, params?, ref?, url?, material?, modulo?, nota?}
//   tipo: box | panel | extrusion | frente | puerta | glb | lampara | cortina   (constructores de la parte D)
//         horneado (malla de house.bin: solo se puede ocultar/recortar sin rehornear; caja = huella xz)
//         recorte  (triángulos exportados dentro de `cajas` [[x0,y0,z0,x1,y1,z1]] que se ocultan; activo)
//         codigo   (pieza que hoy construye `modulo` en código; `ref` apunta a sus parámetros)
//         chimenea | palilleria | arco | vitrinas (piezas de variante con su módulo actual)
//   ref: 'ruta#NOMBRE' -> parametros[ruta][NOMBRE]
// variantes.json
//   {version, almacen:'parque-preferences', grupos:[{id, etiqueta, control, elemento, ajuste, url, defecto,
//    menu, requiere?}], variantes:[{id, grupo, valor, etiqueta, url:{param:valor}|null, alias?, overrides}]}
//   El visor lo lee desde la parte C (motor/variantes.mjs): ordenAlmacen, ordenMenu, menu y, en los grupos, mayusculas,
//   urlOtro, urlNumero, normalizar, detalle, oculto y marcado (descritos allí). Desde entonces el JSON es la fuente:
//   extraer-datos.mjs ya no lo reproduce.
//   override {op:'set', target:'id.ruta.a.campo', value} | {op:'add', target:'archivo:coleccion', value}
//            | {op:'remove', target:'id'}
//   Los ids son únicos en todos los archivos y no llevan puntos; la ruta tras el primer punto entra en el objeto.

export const PLANO={origen:[106.5,619.85],puntosPorMetro:51.53901216893343};
export const ARCHIVOS=['casa','salon','salon-comedor','salon-chimenea','suite','suite-bano','suite-vestidor','suite-abierta',
  'estudio','estudio-juegos','estudio-arco','ninas','cocina','instalaciones'];
const COLECCIONES=['estancias','muros','huecos','techos','puertas','materiales','objetos'];

// Puntos del plano a metros [x, z], como export_world.point (redondeo a 5 decimales).
export const aMetros=([x,y])=>[+((x-PLANO.origen[0])/PLANO.puntosPorMetro).toFixed(5),+((y-PLANO.origen[1])/PLANO.puntosPorMetro).toFixed(5)];

const cache=new Map();
export function cargar(nombre,base=new URL('../datos/',import.meta.url)){
  const url=new URL(nombre+'.json',base).href;
  if(!cache.has(url))cache.set(url,fetch(url).then(r=>{if(!r.ok)throw Error(`HTTP ${r.status}: ${nombre}.json`);return r.json();}));
  return cache.get(url);
}
// {casa, salon, ..., variantes}
export async function cargarTodo(base){
  const nombres=[...ARCHIVOS,'variantes'],datos=await Promise.all(nombres.map(n=>cargar(n,base)));
  return Object.fromEntries(nombres.map((n,i)=>[n,datos[i]]));
}

const copia=v=>JSON.parse(JSON.stringify(v));
// Índice id -> {archivo, coleccion, obj}. `estado` cuenta como objeto de casa.
export function indice(datos){
  const ids=new Map(),repetidos=[];
  for(const [archivo,d] of Object.entries(datos)){
    if(archivo==='variantes')continue;
    if(d.estado)ids.set('estado',{archivo,coleccion:'estado',obj:d.estado});
    for(const c of COLECCIONES)for(const obj of d[c]||[]){
      if(!obj||typeof obj!=='object')continue;
      if(ids.has(obj.id))repetidos.push(obj.id);else ids.set(obj.id,{archivo,coleccion:c,obj});
    }
  }
  return {ids,repetidos};
}

// Variantes activas: {grupo: valor} o lista de ids; los grupos no dados toman su `defecto`; un grupo
// cuyo `requiere` no se cumple vuelve a su defecto (como studyScreen con ?tabique=1). Devuelve una
// copia: los datos de entrada no cambian. Mismo resultado para la misma entrada (orden de los grupos).
export function elegidas(variantes,activas={}){
  const pedido=Array.isArray(activas)?Object.fromEntries(activas.map(id=>{const v=variantes.variantes.find(v=>v.id===id);
    if(!v)throw Error('Variante desconocida: '+id);return [v.grupo,v.valor];})):activas;
  const valor={};for(const g of variantes.grupos)valor[g.id]=g.id in pedido?pedido[g.id]:g.defecto;
  for(const g of variantes.grupos)if(g.requiere&&!Object.entries(g.requiere).every(([k,v])=>valor[k]===v))valor[g.id]=g.defecto;
  return variantes.grupos.map(g=>{const v=variantes.variantes.find(v=>v.grupo===g.id&&v.valor===valor[g.id]);
    if(!v)throw Error(`Grupo ${g.id}: valor desconocido ${JSON.stringify(valor[g.id])}`);return v;});
}
export function aplicarVariantes(datos,activas={}){
  const out=copia(datos),{ids}=indice(out),lista=elegidas(out.variantes,activas);
  for(const v of lista)for(const o of v.overrides){
    if(o.op==='add'){const [archivo,col]=o.target.split(':');(out[archivo][col]||=[]).push(copia(o.value));ids.set(o.value.id,{archivo,coleccion:col,obj:out[archivo][col].at(-1)});continue;}
    const [id,...ruta]=o.target.split('.'),hit=ids.get(id);
    if(!hit)throw Error(`${v.id}: no existe ${id}`);
    if(o.op==='remove'){const arr=out[hit.archivo][hit.coleccion];arr.splice(arr.indexOf(hit.obj),1);ids.delete(id);continue;}
    if(o.op!=='set')throw Error(`${v.id}: op ${o.op}`);
    if(!ruta.length)throw Error(`${v.id}: set sin ruta en ${id}`);
    let t=hit.obj;for(const k of ruta.slice(0,-1))t=t[k]??=({});
    t[ruta.at(-1)]=copia(o.value);
  }
  out.activas=lista.map(v=>v.id);
  return out;
}

// Errores (lista de textos; vacía = válido): ids únicos y sin puntos, números finitos, refs y targets que existen.
export function validar(datos){
  const err=[],{ids,repetidos}=indice(datos);
  for(const id of repetidos)err.push('id repetido: '+id);
  for(const [n,d] of Object.entries(datos))for(const c of COLECCIONES)for(const o of d[c]||[])if(o&&typeof o==='object'&&typeof o.id!=='string')err.push(`${n}.${c}: elemento sin id`);
  for(const id of ids.keys())if(id.includes('.'))err.push('id con punto: '+id);
  const numeros=(v,donde)=>{if(typeof v==='number'){if(!Number.isFinite(v))err.push('número no finito en '+donde);}
    else if(Array.isArray(v))v.forEach((x,i)=>numeros(x,donde+'['+i+']'));
    else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))numeros(x,donde+'.'+k);};
  for(const [n,d] of Object.entries(datos))numeros(d,n);
  for(const [n,d] of Object.entries(datos))for(const o of d.objetos||[]){
    if(!o.tipo)err.push(`${n}: ${o.id} sin tipo`);
    if(o.ref){const [ruta,nombre]=o.ref.split('#'),src=Object.values(datos).find(x=>x.parametros?.[ruta]);
      if(!src||!(nombre in src.parametros[ruta]))err.push(`${o.id}: ref sin resolver ${o.ref}`);}
    if(typeof o.material==='string'&&!ids.has(o.material)&&!o.material.startsWith('local:'))err.push(`${o.id}: material ${o.material} fuera del catálogo`);
  }
  const v=datos.variantes;
  if(v){
    const grupos=new Set(v.grupos.map(g=>g.id)),vistos=new Set();
    for(const x of v.variantes){
      if(vistos.has(x.id))err.push('variante repetida: '+x.id);vistos.add(x.id);
      if(!grupos.has(x.grupo))err.push(`${x.id}: grupo ${x.grupo} inexistente`);
      for(const o of x.overrides){
        if(o.op==='add'){const [a,c]=o.target.split(':');if(!datos[a]||!COLECCIONES.includes(c))err.push(`${x.id}: add a ${o.target}`);}
        else if(!ids.has(o.target.split('.')[0]))err.push(`${x.id}: target ${o.target} no existe`);
      }
    }
    for(const g of v.grupos)if(!v.variantes.some(x=>x.grupo===g.id&&x.valor===g.defecto))err.push(`grupo ${g.id}: falta la variante por defecto`);
  }
  return err;
}
