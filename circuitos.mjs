// Grupos de mando propuestos sobre los bancos de F05. Los códigos de una
// letra son mandos de L01. Los números corresponden a circuitos de luz.
import * as T from './assets/three.module.js';
import schedule from './datos/perfiles.json?v=f25ea63806' with {type:'json'};
const names=['Dormitorio','Mesilla interior','Mesilla de ventana','Despacho','Vestidor','Lavabo doble','Ducha','WC suite','Vestidor interior','Vitrinas','Focos del salón','Foseado del salón','Globo del comedor','Foseado del comedor','Carriles de cocina','Encimera','Recibidor','Apliques de entrada','Distribuidor','Juegos','Lectura en juegos','Dormitorio infantil','Lectura junto a la ventana','Lectura interior','Baño','Espejo del baño','Aseo','Lavabo del aseo','Lavadero','Focos de terraza','Apliques de terraza','Balizamiento'];
export const banks=[
  [1,0,'d'],[2,0,'d'],[0],[4],[6],[7],['d','p'],['e'],['c'],['j'],
  [0],[0,3,4],[4],[4],[31],[8,9],[4],[8],[30],[14,15],
  [10,11,12,13,29],[29],[10,11,12],[30],[14],[15],[29],[12,13],[14,15],[29],
  [10,12],[19],[16,17],[18],[16],[19],[28],[26,27],[18],[26],
  [20],[21],[24],[18],[24,25],[21,22],[21,23],[5],[5],[3]
];
// Direct assignment at emitters, with different sets for the pendants,
// perimeter strips, reading lights and the two rows of track lights.
export function circuit(x,y,z,strip=false){
  if(x>4.7&&x<14.2&&z<(x>13||x<5.2?-9.62:-8.7))return y<2.25?30:29;
  if(x<5.14&&z< -5.9)return x>3.1?3:(y<1.6&&x<1.2?(z< -7.7?2:1):0);
  if(x<4.8||x<5.13&&z< -3.68)return z> -1.92?(x<2.65?6:7):y<.49?31:z> -2.57?5:4;
  if(x<7.27&&z> -3.68)return strip||y<2.2?9:8;
  if(x<13.36&&z> -3.68)return strip||z> -1||y<2?15:14;
  if(x<13.06)return x<10.15?(y>2.43?10:11):(y<2.04?12:13);
  if(z< -5.68||z< -4.78&&(x<15.06||x>16.78)){
    if(x<15.79)return x>15.45&&y<1.6?20:19;
    return x>18.25&&y<1.6?(z< -7.07?22:23):21;
  }
  if(x>16.78&&z< -2.1)return z> -2.68||y<2.08?25:24;
  if(z< -3.69)return 18;
  if(x<15.07)return y<2.02?17:16;
  if(z> -1.75)return 28;
  return z< -2.79?27:26;
}
const groups=[[0,1,2],[3],[4,31],[5],[6],[7],[8,9],[10,11],[12,13],[14,15],[16,17],[18],[19,20],[21,22,23],[24,25],[26,27],[28],[29,30]];
const group=id=>groups.find(a=>a.includes(id));
const levels=new Float32Array(32).fill(1);
export function wireLamp(shader){
  shader.uniforms.switchPower={value:levels};
  shader.vertexShader='attribute float circuitId; uniform float switchPower[32]; varying float localPower;\n'+shader.vertexShader.replace('#include <project_vertex>','localPower=switchPower[int(circuitId)];\n#include <project_vertex>');
  shader.fragmentShader='varying float localPower;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    totalEmissiveRadiance*=localPower;
    diffuseColor.rgb=mix(vec3(.78,.75,.70),diffuseColor.rgb,localPower);`);
}
function tagLamp(o){
  const g=o.geometry,p=g.attributes.position,v=new T.Vector3(),ids=new Float32Array(p.count);
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);
    ids[i]=circuit(v.x,v.y,v.z,o.userData.exported.material==='ledStrip');
  }
  g.setAttribute('circuitId',new T.BufferAttribute(ids,1));
}
// Approximate warm share from the two Cycles grids, independently of
// the currently loaded atlas. A single trilinear lookup per fragment.
// Angular lobes fit Philips GU10 36°/650 cd and 60°/400 cd at half peak.
const X=112,Y=12,Z=66,N=X*Y*Z;
export function field(data,info,day,night){
  const bytes=new Uint8Array(N*4),tex=new T.Data3DTexture(bytes,X,Z,Y);
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.unpackAlignment=1;
  const byGroup=new Map(groups.map(g=>[g,[]]));
  const spot=(x,y,z,wide)=>byGroup.get(group(circuit(x,y,z))).push([x,y,z,wide?400:650,Math.log(.5)/Math.log(Math.cos((wide?30:18)*Math.PI/180))]);
  for(const [x,y,z,r] of schedule.points)spot(x,y,z,r===45);
  for(const [x,y,z] of schedule.spots)spot(x,y-.12,z,false);
  for(const [x,z,y] of data.terraceLights.points)spot(x,y,z,true);
  const weights=levels.map(()=>0),terms=Array.from(levels,()=>[]);
  const extras=[[1,.74,1.24,-6.42],[2,.74,1.24,-9],[20,15.7,1.2,-6.65],[22,18.43,1.2,-7.82],[23,18.43,1.2,-6.32]];
  const {dims:[nx,ny,nz],step,origin}=info,half=T.DataUtils.fromHalfFloat;
  const probe=(x,i,n)=>Math.max(0,Math.min(n-1,Math.round((x-origin[i])/step[i])));
  const energy=(a,k)=>{
    let sum=0;
    for(let i=0;i<6;i++)sum+=half(a[k+i*nx*ny*nz*4]);
    return sum/6;
  };
  for(let k=0;k<N;k++){
    const x=(k%X+.5)/6,z=(Math.floor(k/X)%Z+.5)/6-11,y=(Math.floor(k/(X*Z))+.5)/4;
    const g=group(circuit(x,2.52,z)),i=4*k;
    const p=4*(probe(x,0,nx)+nx*(probe(z,2,nz)+nz*probe(y,1,ny)));
    const n=energy(night,p),d=energy(day,p);
    bytes[i+2]=Math.round(255*Math.min(.96,(n+.003)/(d+n+.009)));
    bytes[i+3]=Math.min(255,Math.round(255*Math.sqrt(Math.min(1,n))));
    for(const id of g)weights[id]=id===31?.06:id===9?.19:.43;
    for(const [id,a,b,c] of extras)if(g.includes(id))weights[id]=.54/(.2+(x-a)**2+(y-b)**2+(z-c)**2);
    let beam=0;
    for(const [a,b,c,peak,power] of byGroup.get(g)){
      const h=b-y;if(h<.05)continue;
      const r2=(a-x)**2+(c-z)**2+h*h;
      beam+=peak*(h/Math.sqrt(r2))**power/Math.max(.45,r2);
    }
    const focus=Math.min(1,beam/290);
    weights[g[0]]+=.31+focus;
    if(g[0]===12)weights[12]+=.66/(.45+(x-11.82)**2+(z+6.44)**2+(y-1.72)**2);
    if(g[0]===4)weights[31]+=.44*Math.exp(-y*4);
    if(g[0]===14)weights[15]+=.63*Math.exp(-Math.abs(z+.83));
    const total=g.reduce((s,j)=>s+weights[j],0);
    for(const j of g)terms[j].push(i,weights[j]/total,j===g[0]?focus:0);
  }
  const sums=new Float32Array(N*4);
  function refresh(){
    sums.fill(0);
    terms.forEach((list,j)=>{
      const power=255*levels[j];if(!power)return;
      for(let m=0;m<list.length;m+=3){
        const i=list[m];sums[i]+=list[m+1]*power;sums[i+1]+=list[m+2]*power;
      }
    });
    for(let i=0;i<bytes.length;i+=4){bytes[i]=Math.round(sums[i]);bytes[i+1]=Math.round(sums[i+1]);}
    // No wall between seating and dining. Let both pools overlap
    // across the open space instead of a hard change at the room box.
    for(let y=0;y<Y;y++)for(let z=15;z<44;z++){
      const i=(y*X*Z+z*X+55)*4;
      for(let j=1;j<12;j++){
        const w=(j/12)**2*(3-2*j/12);
        bytes[i+j*4]=Math.round((1-w)*bytes[i]+w*bytes[i+48]);
      }
    }
    tex.needsUpdate=true;
  }
  refresh();return {tex,refresh};
}
export function attach({scene,data,lighting,curtains,ventanas,refresh,notice,changed}){
  let wardrobe;
  const hits=[],matrix=new T.Matrix4(),local=new T.Vector3(),last=levels.slice();
  scene.updateMatrixWorld(true);
  scene.traverse(o=>{
    if(o.userData.setWardrobePower)wardrobe=o.userData.setWardrobePower;
    if(o.userData.mechanism&&o.userData.layout.includes('T'))hits.push(o);
    if(['led','ledStrip'].includes(o.userData.exported?.material))tagLamp(o);
  });
  const blinds=curtains.filter(c=>c.name.startsWith('Estor'));
  const motors={d:blinds[0],e:blinds[1],j:blinds[2],c:curtains.find(c=>c.name.startsWith('Cortina')),p:ventanas.persianas[1]};
  const terrace=scene.getObjectByName('Terraza luz nocturna')?.userData.setPower;
  const niche=scene.getObjectByName('salon:baldas')?.userData.setPower;
  const actions=names.map((name,id)=>({name,id,get goal(){return levels[id]>0?1:0;},get percent(){return Math.round(100*levels[id]);}}));
  function at(hit){
    const o=hit?.object;if(!o?.userData.mechanism)return null;
    const {layout,banks:ids}=o.userData;
    o.getMatrixAt(hit.instanceId,matrix);matrix.premultiply(o.matrixWorld).invert();
    local.copy(hit.point).applyMatrix4(matrix);
    const slot=T.MathUtils.clamp(Math.round(local.x/.071+(layout.length-1)/2),0,layout.length-1);
    if(layout[slot]!=='T')return null;
    const id=banks[ids[hit.instanceId]][layout.includes('S')?0:slot];
    return typeof id==='string'?motors[id]:actions[id];
  }
  function change(t,delta=0){
    if(!t||actions[t.id]!==t)return false;
    const i=t.id;
    levels[i]=delta?T.MathUtils.clamp(Math.round((levels[i]+delta)*10)/10,0,1):levels[i]?0:last[i];
    if(levels[i])last[i]=levels[i];
    if(i===4||i===5)wardrobe?.(levels[4],levels[5]);
    if(i===29||i===30)terrace?.(levels[29],levels[30]);
    if(i===11)niche?.(levels[i]);
    refresh();changed();notice(t.name+' · '+t.percent+' %');return true;
  }
  function reset(mode){
    levels.fill(mode==='dayoff'?0:1);last.fill(1);
    wardrobe?.(levels[4],levels[5]);
    terrace?.(levels[29],levels[30]);
    niche?.(levels[11]);
    lighting.uniforms.circuitNight.value=mode==='night'?1:0;refresh();
  }
  return {at,change,reset,hits,levels,actions,motors};
}
