// Motor 3D por datos (parte F): muros, huecos y puertas. Sin three.js.
// La fuente es dist/datos/casa.json (`muros`, `suelos`, `huecos`, `puertas`, en puntos del PDF B01).
// scripts/model_source.py y scripts/export_world.py la leen para hacer house.json y house.bin; el visor
// sigue cargando house.json con sus muros y puertas a medida. puertasEnMetros() es la misma
// cuenta que export_world.house_door, para comprobar (comprobar) o para construir.mjs (ctx.puertas).
//
// Puertas de casa.json (forma de origen; `pt` = puntos de B01):
//   {id, nombre, tipo:'hinge'|'doubleHinge'|'slide'|'multiSlide', ...}
//   bisagra, fin, angulo, tope?, hoja?, acabado?, vidrio?   batiente de model_source door(): dintel, jambas y
//                       tarja; hoja (m) centrada entre las jambas; altura = tope o el falso techo D02 más bajo
//                       a sus dos lados (door_top); delta = ±90° según el signo de angulo
//   tramo:[pt,pt], desde, hasta   M3: hojas de `desde` a `hasta` metros a lo largo del bastidor; fijos a los lados
//   marco:{a,b,base,top,width}    E01-E03: hojas dentro del marco fijo; anchoHoja: una hoja con la bisagra en b
//   a, b                          el resto (correderas); panel:[pt,pt] = door_panel (tarja sobre la puerta)
//   Las demás claves (delta, panels, pivot, slide, height, base, glass) pasan
//   tal cual a house.json.
import {aMetros,PLANO} from './datos.mjs?v=297a1df945';

const S=PLANO.puntosPorMetro;
const CLAVES_ORIGEN=new Set(['id','nombre','tipo','a','b','bisagra','fin','angulo','vidrio','tope','hoja','acabado',
  'tramo','desde','hasta','marco','anchoHoja','panel','nota']);
// Punto a d puntos de p hacia q (export_world.along).
const hacia=(p,q,d)=>{const L=Math.hypot(q[0]-p[0],q[1]-p[1]);return [p[0]+d*((q[0]-p[0])/L),p[1]+d*((q[1]-p[1])/L)];};

// Una puerta de casa.json en metros, como la escribe export_world.py en house.json `doors`. `altura`: la de
// una batiente sin `tope` (export_world la toma del falso techo, model_source door_top).
export function puertaEnMetros(p,altura){
  const out={name:p.nombre,type:p.tipo};
  if(p.bisagra){
    let a=p.bisagra,b=p.fin;
    if(p.hoja){const L=Math.hypot(b[0]-a[0],b[1]-a[1]),k=(1-p.hoja*S/L)/2;
      [a,b]=[[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k],[b[0]-(b[0]-a[0])*k,b[1]-(b[1]-a[1])*k]];}
    return Object.assign(out,{a:aMetros(a),b:aMetros(b),delta:(p.angulo>0?-1:1)*Math.PI/2,height:p.tope||altura,glass:!!p.vidrio},
      'acabado' in p?{finish:p.acabado}:{});
  }
  let a=p.a,b=p.b;
  if(p.tramo){const [t0,t1]=p.tramo;a=hacia(t0,t1,p.desde*S);b=hacia(t0,t1,p.hasta*S);}
  else if(p.marco){const m=p.marco,F=m.width*S;a=hacia(m.a,m.b,F);b=hacia(m.b,m.a,F);if('anchoHoja' in p)[a,b]=[b,hacia(b,m.a,p.anchoHoja*S)];}
  Object.assign(out,{a:aMetros(a),b:aMetros(b)});
  for(const [k,v] of Object.entries(p))if(!CLAVES_ORIGEN.has(k))out[k]=v;
  if(p.marco){const m=p.marco;out.frame={a:aMetros(m.a),b:aMetros(m.b),base:m.base,top:m.top,width:m.width};}
  return out;
}
// Las puertas exportadas. alturas: {nombre: altura} de las batientes sin tope.
export const puertasEnMetros=(casa,alturas={})=>casa.puertas.map(p=>puertaEnMetros(p,alturas[p.nombre]));

// casa.json frente a house.json (sin re-exportar): muros = colliders (nombre, capa y polígono), puertas = doors
// (todas las claves; la altura de las batientes sin tope sale de house.json) y el bastidor de M3 = fixedStudy.
// Lista de errores; vacía = casa.json y house.json dicen lo mismo.
export function comprobar(casa,house){
  const err=[],igual=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
  casa.muros.forEach((m,i)=>{const c=house.colliders[i];
    if(!c||c.name!==m.tipo||(c.layer||'shared')!==(m.capa||'shared')||!igual(m.pt.map(aMetros),c.poly))err.push(`${m.id} no es house.json colliders[${i}]`);});
  const alturas=Object.fromEntries(house.doors.map(d=>[d.name,d.height]));
  const puertas=puertasEnMetros(casa,alturas);
  if(puertas.length!==house.doors.length)err.push(`puertas: ${puertas.length} en casa.json, ${house.doors.length} en house.json`);
  puertas.forEach((p,i)=>{const d=house.doors[i];
    // Las claves en el mismo orden y los números como los lee JSON (2.0 = 2).
    if(!d||!igual(p,d))err.push(`puerta ${p.name} no es house.json doors[${i}]: ${JSON.stringify(p)} / ${JSON.stringify(d)}`);});
  const m3=casa.puertas.find(p=>p.id==='puerta-estudio');
  if(!m3?.tramo||!igual(m3.tramo.map(aMetros),house.fixedStudy))err.push('puerta-estudio.tramo no es house.json fixedStudy');
  const glass=casa.objetos.find(o=>o.id==='mampara-estudio');
  const panes=house.colliders.filter(c=>c.name==='Vidrio fijo estudio').map(c=>c.poly);
  if(!glass?.visible||glass.altura!==m3?.height||!igual(glass.tramo,house.fixedStudy)||!igual(glass.colisiones,panes))err.push('M3 no coincide con sus fijos en house.json');
  return err;
}
