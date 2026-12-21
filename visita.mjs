// The first coordinates mark the room in plan. The second set is a camera
// on a walkable approach to that room, so the very first step is continuous.
export const views=[
  ['Salón',7.4,-6.15,9.79,1.24,-4.18,51.2,46.5,-.073],
  ['Comedor',11.64,-6.56,10.48,1.32,-4.14,-34,53,-.093],
  ['Cocina',10.27,-1.98,10.48,1.3,-5.77,178,55,-.06],
  ['Terraza',9.39,-9.8,9.39,1.68,-10.59,42,61,-.208],
  ['Dormitorio principal',1.64,-7.7,2.78,1.20,-6.18,57,62,-.13],
  ['Estudio',4.05,-7.7,3.54,1.34,-6.32,-27,70,-.06],
  ['Vestidor',2.45,-4.65,4.24,1.3,-3.3,65,66,-.03],
  ['Baño principal',2.54,-2.61,2.6,1.4,-4.75,180,62,-.1],
  ['Juegos',14.3,-7.55,13.9,1.3,-5.17,-10,66,-.045],
  ['Dormitorio infantil',17.07,-7.75,16.11,1.20,-6.14,-49,63,-.12],
  ['Recibidor',14.28,-1.62,14.32,1.48,-1.2,3,65,-.04],
  ['Lavadero',16.65,-1.21,15.34,1.36,-1.35,-116,72,-.06],
  ['Aseo',15.96,-2.73,15.57,1.4,-2.16,-19,76,-.07],
  ['Baño secundario',17.59,-3.52,17.13,1.43,-4.41,-147,77,-.085],
  ['Vestidor interior',6.05,-2.0,5.75,1.38,-3.38,-165,68,-.06]
];
// In portrait the horizontal field can shrink to 44°. Re-centre the
// subject from the same standing point, fading out as the screen widens.
// Close views in the same order as the plan. No changes to doors, lighting or screens.
export const closeups=[
  [6.28, 1.52, -5.22, 115, 17, 0, -0.5] /* ceramica */,
  [11.09, 1.36, -6.47, -44, 55, 0, -7] /* comedor */,
  [9.6, 1.53, -1.38, 0, 45, 0, -41] /* placa */,
  [5.58, 1.32, -10.07, 67, 34, 0, 2] /* hojas */,
  [1.42, 1.56, -8.96, -11, 32, -0.05] /* perfil */,
  [3.84, 1.45, -7.65, -109, 20, 0, -39.5] /* teclado */,
  [1.62, 1.14, -4.14, 90, 54, 0] /* vidrio-cerrado */,
  [3.12, 1.155, -2.47, -145, 41, 0, -11] /* frascos */,
  [14.918, 0.784, -6.544, -43, 31, 0, -16] /* tren */,
  [17.542, 0.833, -6.163, -75, 26, 0, -29] /* cuentos */,
  [14.67, 1.386, -0.919, 181, 60, 0, -3] /* recibidor */,
  [16.7, 1.025, -1.58, 178, 42, -0.19] /* portilla */,
  [15.99, 1.3, -2.81, -18, 56, 0, -31] /* aseo */,
  [17.5, 1.155, -4.21, -115, 28, 0, -17] /* jabonera */,
  [6.327, 1.035, -2.729, -33, 29, 0, -4] /* tiradores */
];
const portraitTurn={estudio:-10,entrada:18,aseo:-16,interior:9};
export function previewYaw({angle,turn=0},aspect){
  const weight=Math.min(1,Math.max(0,(1-aspect)/.52));
  return (angle+weight*turn)*Math.PI/180;
}
export const destinations=['salon','comedor','cocina','terraza','dormitorio','estudio','vestidor','bano','juegos','infantil','entrada','lavadero','aseo','secundario','interior'];
// Inspection links share the ordinary tour controls and its room index.
export const floorViews={
  suelo:{room:'salon',x:10.25,y:.36,z:-4.13,angle:0,tilt:-23,fov:54,shift:0},
  piedra:{room:'salon',x:10.47,y:1.28,z:-3.56,angle:0,tilt:-32,fov:57,shift:0},
  junta:{room:'salon',x:10.25,y:.255,z:-4.13,angle:8,tilt:-51,fov:38,shift:0},
  isla:{room:'cocina',x:10.36,y:.41,z:-4.67,angle:177,tilt:-20,fov:51,shift:0},
  tarima:{room:'dormitorio',x:2.78,y:.41,z:-6.18,angle:7,tilt:-24,fov:52,shift:0}
};
// Fixed close views for the wall-to-ceiling lighting comparison.
export const wallViews={
  duchaprincipal:{room:'bano',label:'Ducha principal',x:1.5,y:1.42,z:-1.69,angle:180,fov:73,tilt:28,shift:0},
  duchasecundaria:{room:'secundario',label:'Ducha secundaria',x:17.57,y:1.53,z:-3.85,angle:180,fov:51,tilt:14,shift:0},
  cabecero:{room:'dormitorio',label:'Cabecero',x:2.64,y:1.52,z:-7.5,angle:90,fov:49,tilt:14,shift:0}
};
export const inspectionViews={
  ...wallViews,
  ...floorViews,
  almohadas:{room:'dormitorio',x:2.78,y:1.2,z:-6.18,angle:57,tilt:0,fov:22,shift:-.408},
  mesilla:{room:'dormitorio',x:1.19,y:1.23,z:-6.42,angle:103,tilt:-26,fov:53,shift:0}
};
export function startIndex(name){
  if(Object.hasOwn(inspectionViews,name))return destinations.indexOf(inspectionViews[name].room);
  const alias=new Map([['kitchen','cocina'],['patio','infantil'],['celosias','terraza'],['parque','terraza'],['ala-j','terraza']]);
  return Math.max(0,destinations.indexOf(alias.get(name)??name));
}
const $=id=>document.getElementById(id);
const number=n=>String(n).padStart(2,'0');
export function menu({data,go}){
  let current=0,detail=false;
  function setDetail(value){
    detail=value;
    $('menu').classList.toggle('detail',detail);
    $('closeups').setAttribute('aria-pressed',String(detail));
    $('closeups').title=detail?'Volver a la vista general':'Ver de cerca';
    $('closeups').querySelector('span').textContent=detail?'Vista general':'De cerca';
  }
  function mark(){
    document.querySelectorAll('[data-stop]').forEach(b=>{
      const active=Number(b.dataset.stop)===current;
      b.classList.toggle('active',active);
      if(active)b.setAttribute('aria-current','location');
      else b.removeAttribute('aria-current');
    });
  }
  const choose=(index,near=false)=>{
    setDetail(near);
    current=(index+views.length)%views.length;
    const [label]=views[current];
    const [x,y,z,angle,fov,shift,tilt=0]=detail?closeups[current]:views[current].slice(3);
    go({x,y,z,angle,fov,shift,tilt,turn:detail?0:portraitTurn[destinations[current]]});
    $('counter').textContent=number(current+1)+' / '+views.length;
    $('spot').textContent=label;
    mark();
  };
  $('closeups').onclick=()=>choose(current,!detail);
  $('next').onclick=()=>choose(current+1,detail);
  $('prev').onclick=()=>choose(current-1,detail);
  const polygon=(points,fill)=>'<polygon fill="'+fill+'" points="'+points.map(p=>p.join(',')).join(' ')+'"/>';
  $('drawing').innerHTML='<svg viewBox="-.4 -11.3 19.5 11.7" aria-hidden="true">'+
    data.floors.map(f=>polygon(f,'#ffffff0d')).join('')+
    data.colliders.filter(c=>c.layer!=='alternative'&&!c.off).map(c=>polygon(c.poly,/Tabique|Estructura|jamba/.test(c.name)?'#dfd4c3':'#ab93795a')).join('')+
    data.doors.map(d=>'<line stroke="#d4b68e" stroke-width=".046" x1="'+d.a[0]+'" x2="'+d.b[0]+'" y1="'+d.a[1]+'" y2="'+d.b[1]+'"/>').join('')+'</svg>';
  views.forEach(([label,x,z],i)=>{
    for(const id of ['drawing','stops']){
      const b=document.createElement('button');
      if(id==='drawing'){
        b.textContent=i+1;b.style.left=(x+.4)/19.5*100+'%';b.style.top=(z+11.3)/11.7*100+'%';
        b.title=label;b.setAttribute('aria-label',label);
      }else b.innerHTML='<b>'+number(i+1)+'</b>'+label;
      b.dataset.stop=i;b.onclick=()=>{$('map').close();choose(i);};$(id).append(b);
    }
  });
  document.querySelectorAll('dialog').forEach(panel=>{
    const close=document.createElement('button');close.className='close';close.setAttribute('aria-label','Cerrar');
    close.innerHTML='<svg viewBox="0 0 24 24"><path d="M6 6l12 12M6 18 18 6"/></svg>';
    close.onclick=()=>panel.close();panel.append(close);
    panel.addEventListener('click',e=>{
      const r=panel.getBoundingClientRect();
      if(e.target===panel&&(e.clientX<r.x||e.clientX>r.right||e.clientY<r.y||e.clientY>r.bottom))panel.close();
    });
  });
  document.querySelectorAll('[data-show]').forEach(b=>b.onclick=()=>$(b.dataset.show).showModal());
  document.querySelectorAll('[data-show],#next,#prev,#closeups').forEach(b=>b.disabled=false);
  document.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.target.matches?.('input,select,textarea')||
       $('menu').hidden||document.querySelector('dialog[open]'))return;
    if(e.code==='ArrowRight')choose(current+1,detail);
    if(e.code==='ArrowLeft')choose(current-1,detail);
  });
  return {choose,position:(x,z)=>{
    setDetail(false);
    const i=views.findIndex(([label])=>label===$('room').textContent);
    current=i>=0?i:views.reduce((best,_,j)=>Math.hypot(x-views[j][1],z-views[j][2])<Math.hypot(x-views[best][1],z-views[best][2])?j:best,0);
    $('spot').textContent=$('room').textContent;
    $('counter').textContent='EN PAUSA';
    mark();
  }};
}
