// The page around the light viewer: same menu, plan and gestures as the full one. visor.js draws; here nothing is drawn.
import {menu,views,startIndex,inspectionViews} from '../visita.mjs';
import {sonidos} from './sonido.mjs?v=5817b4bae1';
import {WorldPhysics,doorSegments,footprint} from '../physics.mjs';
if(/[?&](prueba|pasea)\b/.test(location.search))import('./prueba.mjs');   // the viewer tests itself and writes the result on the screen
const $=id=>document.getElementById(id),movil=matchMedia('(pointer:coarse)').matches,hora=m=>String(m/60|0).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const fallo=t=>{$('error').textContent=t;$('error').hidden=false;$('enter').textContent='No se ha podido cargar';};
if(document.documentElement.dataset.sin){fallo('Este navegador no puede mostrar la casa: su tarjeta gráfica no lee las texturas comprimidas. Prueba con Chrome, Edge o Safari al día.');throw Error('sin ASTC ni BC7');}
const total=+localStorage.getItem('piel-bytes')||3.2e7;let leido=0,visto=0;
const avanza=n=>{leido+=n;if(!document.body.classList.contains('loading'))return;const p=Math.min(97,leido/(globalThis.__v?.espera||total)*100)|0;if(p<=visto)return;visto=p;$('loadbar').firstElementChild.style.transform=`scaleX(${p/100})`;$('loadbar').setAttribute('aria-valuenow',p);$('enter').textContent=`Cargando vivienda… ${p} %`;};
globalThis.__baja=avanza;
let V,P;try{[P]=await Promise.all([fetch('datos/planta.json').then(r=>r.json()),import('./visor.js?v=92d12e267b')]);V=globalThis.__v;}catch(e){console.error(e);fallo('No se ha podido abrir la casa. Recarga la página; si sigue igual, prueba con Chrome o Safari al día.');throw e;}
if(!V.espera)localStorage.setItem('piel-bytes',leido);V.ui=true;V.quieto=true;
const cam=V.cam;let jugando=false,arr=null,avisoT,estancia='';
const avisa=t=>{$('notice').textContent=t;$('notice').classList.add('visible');clearTimeout(avisoT);avisoT=setTimeout(()=>$('notice').classList.remove('visible'),2200);};
// the first visit comes in parts: who walks faster than the line is told
let dicho=0;V.alFaltar=()=>{if(jugando&&performance.now()-dicho>6e3){dicho=performance.now();avisa('Trayendo esta estancia…');}};
// ---- views and plan
// the same walls, furniture and doors in the way as in the full viewer; a view that starts inside one begins at the nearest free place
const son=sonidos(V,P);try{son.on=localStorage.getItem('ligero-sonido')!=='0';}catch{}$('ambience').checked=son.on;$('ambience').onchange=()=>{son.on=$('ambience').checked;try{localStorage.setItem('ligero-sonido',son.on?'1':'0');}catch{}};
const cuerpo=new WorldPhysics(P.colliders,P.floors),hojas=()=>P.doors.flatMap((d,i)=>d.type?doorSegments(d,V.puertas[i]?.t||0).map(([a,b])=>footprint(a,b)):[]);V.libre=(x,z)=>!cuerpo.blocked([x,z],hojas())||cuerpo.blocked([cam.pos[0],cam.pos[2]],hojas())&&!cuerpo.blocked([x,z]);
const enseña=({x,y,z,angle,fov,shift,tilt,turn=0})=>{arr=null;[x,z]=cuerpo.nearest([x,z],hojas())||[x,z];const w=Math.min(1,Math.max(0,(1-innerWidth/innerHeight)/.52));V.mueve({pos:[x,y,z],yaw:(angle+w*turn)*Math.PI/180,pitch:(tilt||0)*Math.PI/180,fov,shift});},visita=menu({data:P,go:enseña});
globalThis.caches?.delete('parque-central-1').catch(()=>{});   // what the full viewer kept in this browser: it is no longer published
const Q=new URLSearchParams(location.search),h0=(()=>{const q=Q.get('hora'),m=/^(\d{1,2}):?(\d{2})?$/.exec(q||'');return m&&+m[1]<24&&+(m[2]||0)<60?+m[1]*60+ +(m[2]||0):+q||480;})();
// ---- day and hour. The panel is the full viewer's own (seasons, calendar, where the sun comes in): it is fetched when it is opened for the first time.
const sol={year:2026,month:6,day:21,minutes:h0,orientation:V.fecha.orientation,mode:'attic'};let pide=null,va=false,panelSol=null;
{const e={invierno:[12,21,720],primavera:[3,20,450],verano:[6,21,480],otono:[9,23,495]}[Q.get('estacion')],m=+Q.get('mes');if(Q.get('estacion')==='ahora')Object.assign(sol,(await import('../soleamiento.mjs')).valenciaNow());if(e){[sol.month,sol.day]=e;if(!Q.has('hora'))sol.minutes=e[2];}else if(m>=1&&m<=12){sol.month=m;sol.day=15;}}
const ponHora=async()=>{pide={...sol};if(va)return;va=true;while(pide){const x=pide;pide=null;await V.hora(x.minutes,{month:x.month,day:x.day,year:x.year,orientation:x.orientation});}va=false;};
const panel=async v=>{if(!panelSol){if(!v)return;panelSol=(async()=>{const [{initSolar},casa]=await Promise.all([import('../panel-sol.mjs'),fetch('../datos/casa.json').then(r=>r.json())]);return initSolar({state:sol,casa,data:P,choose:i=>visita.choose(i),onChange:ponHora});})().catch(e=>{console.error(e);panelSol=null;avisa('No se ha podido abrir el panel de la luz');});}(await panelSol)?.show(v);};
$('light').onclick=()=>panel(true);
// ---- lamps: all, or the circuit of the key one points at
const luces=new Float32Array(32).fill(1),pinta=()=>{V.lamparas(luces);const on=luces.some(x=>x);$('lamps').checked=on;$('allLamps').textContent=on?'Apagar todas':'Encender todas';};
const todas=()=>{const on=luces.some(x=>x);luces.fill(on?0:1);pinta();avisa(on?'Luces apagadas':'Luces encendidas');};$('allLamps').onclick=$('lamps').onclick=todas;
const mira=(gx=0,gy=0)=>{const a=cam.yaw-gx,b=cam.pitch-gy,d=[-Math.sin(a)*Math.cos(b),Math.sin(b),-Math.cos(a)*Math.cos(b)];let t=null,m=.045;for(const k of P.teclas||[]){const v=[k[0]-cam.pos[0],k[1]-cam.pos[1],k[2]-cam.pos[2]],l=Math.hypot(...v);if(l>2.4||v[0]*k[3]+v[2]*k[4]>0)continue;const c=v[0]*d[0]+v[1]*d[1]+v[2]*d[2];if(c<=0)continue;const s=Math.sqrt(Math.max(0,l*l-c*c));if(s<m){m=s;t=k;}}if(t)return {luz:t[5]};
 // of what opens, the nearest that is not behind a wall; a door of the house wins when it is nearer
 const q=V.cosas?.length?V.apunta(cam.pos,d):null,p=V.delante(gx);if(q&&!muro(d,q.lejos-.12)){if(p<0)return {cosa:q.i};const D=V.puertas[p],l=Math.hypot((D.a[0]+D.b[0])/2-cam.pos[0],(D.a[1]+D.b[1])/2-cam.pos[2]);if(q.lejos<l+.3)return {cosa:q.i};}if(p<0)return null;{const D=V.puertas[p],l=Math.hypot((D.a[0]+D.b[0])/2-cam.pos[0],(D.a[1]+D.b[1])/2-cam.pos[2])/Math.max(.2,Math.cos(b)),c=V.arriba(cam.pos.map((x,r)=>x+d[r]*l));if(c>=0)return {cosa:c};}return {puerta:p};};
const muros=P.colliders.filter(c=>/^(estructura|tabique|hornacina)/i.test(c.name||'')).map(c=>c.poly),dentro=(x,z,p)=>{let y=false;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>z)!==(p[j][1]>z)&&x<(p[j][0]-p[i][0])*(z-p[i][1])/(p[j][1]-p[i][1])+p[i][0])y=!y;return y;},muro=(d,l)=>{for(let k=.1;k<l;k+=.05){const x=cam.pos[0]+d[0]*k,z=cam.pos[2]+d[2]*k;if(muros.some(p=>dentro(x,z,p)))return true;}return false;};
const verbo=c=>{const v=c.tipo==='pantalla'?['Encender','Apagar']:c.tipo==='persiana'||c.tipo==='estor'?['Subir','Bajar']:['Abrir','Cerrar'];return v[c.meta>.5?1:0];},nombre=c=>'· '+c.name;
const texto=o=>o.cosa!==undefined?verbo(V.cosas[o.cosa])+' '+nombre(V.cosas[o.cosa]):o.luz!==undefined?(luces[o.luz]?'Apagar ':'Encender ')+P.names[o.luz].toLowerCase():(V.puertas[o.puerta].t>.5?'Cerrar ':'Abrir ')+'puerta';
const usa=o=>{if(!o)return;if(o.cosa!==undefined){const c=V.cosas[o.cosa];if(!V.cosa(o.cosa))avisa('Cierra la ventana antes de bajar el estor.');return;}if(o.luz!==undefined){luces[o.luz]=luces[o.luz]?0:1;pinta();avisa(P.names[o.luz]+(luces[o.luz]?' · encendido':' · apagado'));}else V.puerta(o.puerta);};
// ---- more and less: lamps, shutters, blinds, the curtain and the lattices, in tenths, as in the full viewer (the travel is eased: what is shown is how far it really is)
const gradual=o=>o&&(o.luz!==undefined||o.cosa!==undefined&&['persiana','estor','cortina','celosia'].includes(V.cosas[o.cosa].tipo)),cuanto=o=>{if(o.luz!==undefined)return Math.round(100*luces[o.luz]);const t=V.cosas[o.cosa].meta;return Math.round(100*t*t*(3-2*t));};
const ajusta=d=>{const o=jugando&&mira();if(!gradual(o))return;const v=Math.max(0,Math.min(1,(cuanto(o)+Math.round(d*100))/100));if(o.luz!==undefined){luces[o.luz]=v;pinta();}else if(!V.cosa(o.cosa,v===0||v===1?v:.5-Math.sin(Math.asin(1-2*v)/3)))avisa('Cierra la ventana antes de bajar el estor.');};
// the screen of the projector, from anywhere in its room (key P of the full viewer)
const pantallaDe=()=>{const [x,,z]=cam.pos,n=x>5.18&&x<13.02&&z<-4.25&&z>-8.74?'salón':x>.19&&x<5.09&&z<-5.7&&z>-9.73?'dormitorio':'',c=n&&(V.cosas||[]).find(c=>c.tipo==='pantalla'&&c.name.endsWith(n));if(!c)return avisa('Acércate al salón o al dormitorio principal');V.cosa(c.i);avisa((c.meta>.5?'Desplegando':'Recogiendo')+' pantalla · '+n);};
$('lessLight').onclick=()=>ajusta(-.1);$('moreLight').onclick=()=>ajusta(.1);
const panelillo=o=>{const si=gradual(o),d=$('dimmer');if(d.hidden===si)d.hidden=!si;if(!si)return;const de=o.cosa!==undefined&&V.cosas[o.cosa].tipo==='celosia',t=(o.luz!==undefined?'Intensidad':de?'Posición':'Apertura')+' · '+cuanto(o)+' %',s=d.querySelector('span');if(s.textContent!==t){s.textContent=t;$('lessLight').textContent=de?'←':'−';$('moreLight').textContent=de?'→':'+';}};
// ---- the page over the picture. A veil as big as the window and glass that blurs what is behind make the browser keep the whole screen several times over:
// the veil is a tiny picture stretched, and while the view is still the glass is painted once, from a small photo of it. In motion the glass is the real one.
const velo=$('velo'),tinte=(g,w,h)=>{const raya=(x0,y0,x1,y1,p)=>{const d=g.createLinearGradient(x0,y0,x1,y1);for(const [t,c] of p)d.addColorStop(t,c);g.fillStyle=d;g.fillRect(0,0,w,h);},a=Math.PI/3,l=(w*Math.sin(a)+h*Math.cos(a))/2,x=Math.sin(a)*l,y=Math.cos(a)*l;
 raya(w/2-x,h/2+y,w/2+x,h/2-y,[[0,'#120a0480'],[.48,'#120a0400'],[1,'#120a0400']]);raya(0,0,0,h,[[0,'#100b065e'],[.23,'#100b0600'],[.51,'#130c0500'],[.82,'#130c0570'],[1,'#100900bf']]);};
const vela=()=>{velo.width=innerWidth>>2;velo.height=innerHeight>>2;tinte(velo.getContext('2d'),velo.width,velo.height);};vela();addEventListener('resize',vela);
const VIDRIO='#dimmer,nav button,.tour button,header button,#interaction,#notice,#touchDoor,#estudioSol,dialog[open]',mov=new Set();
V.alMover=()=>{for(const e of mov)e.classList.remove('fijo');mov.clear();};
V.alParar=b=>{V.alMover();const k=.25,q=document.createElement('canvas');q.width=innerWidth*k;q.height=innerHeight*k;const g=q.getContext('2d');g.drawImage(b,0,0,q.width,q.height);if(!$('menu').hidden)g.drawImage(velo,0,0,q.width,q.height);
 for(const e of document.querySelectorAll(VIDRIO)){const r=e.getBoundingClientRect(),s=getComputedStyle(e),d=/blur\(([\d.]+)px/.exec(s.backdropFilter||s.webkitBackdropFilter||'');if(!d)continue;mov.add(e);
  if(r.width&&!e.matches('#estudioSol,dialog')){const f=document.createElement('canvas'),m=+d[1]*k;f.width=Math.ceil(r.width*k);f.height=Math.ceil(r.height*k);const p=f.getContext('2d');p.filter=`blur(${m}px)`;p.drawImage(q,-r.x*k,-r.y*k);p.filter='none';p.fillStyle=s.backgroundColor;p.fillRect(0,0,f.width,f.height);e.style.setProperty('--foto',`url(${f.toDataURL()})`);}else e.style.setProperty('--foto','none');
  e.classList.add('fijo');}};
// ---- walking
const c=$('c');
c.addEventListener('wheel',e=>{if(e.deltaY)ajusta(e.deltaY>0?-.1:.1);},{passive:true});
const sigue=()=>{jugando=true;son.empieza();V.quieto=false;panel(false);$('menu').hidden=true;$('crosshair').hidden=movil;$('touch').hidden=!movil;document.body.classList.add('immersive');arr={fov:cam.fov,shift:cam.shift||0,y:cam.pos[1],pitch:cam.pitch,t:0};if(!movil)Promise.resolve(c.requestPointerLock?.()).catch(()=>avisa('Arrastra el ratón para mirar. W A S D para caminar.'));};
const pausa=()=>{if(!jugando)return;jugando=false;son.para();V.quieto=true;V.palo=null;$('menu').hidden=false;$('crosshair').hidden=$('touch').hidden=$('interaction').hidden=true;$('dimmer').hidden=true;document.body.classList.remove('immersive');if(document.pointerLockElement)document.exitPointerLock();visita.position(cam.pos[0],cam.pos[2]);$('enter').textContent='Seguir recorriendo';};
$('enter').onclick=sigue;$('pause').onclick=pausa;document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement&&jugando&&!movil)pausa();});
c.addEventListener('mousemove',e=>{if(jugando&&document.pointerLockElement===c)V.mueve({yaw:cam.yaw-e.movementX*.0022,pitch:Math.max(-1.3,Math.min(1.3,cam.pitch-e.movementY*.0022))});});
c.addEventListener('click',()=>{if(jugando&&document.pointerLockElement===c)usa(mira());});
let toque=null;c.addEventListener('pointerdown',e=>toque=[e.clientX,e.clientY]);c.addEventListener('pointerup',e=>{if(jugando&&!document.pointerLockElement&&toque&&Math.hypot(e.clientX-toque[0],e.clientY-toque[1])<7){const t=Math.tan(cam.fov*Math.PI/360);usa(mira(Math.atan((e.clientX/innerWidth-.5)*2*t*innerWidth/innerHeight),Math.atan((e.clientY/innerHeight-.5)*2*t)));}toque=null;});
// ---- settings: exposure, finishes, floor, height of the eyes
$('ev').oninput=()=>{const e=+$('ev').value;$('evText').textContent=(e>0?'+':'')+e.toFixed(1).replace('.',',')+' EV';V.exposicion(e);};
const tonos=()=>V.acabado({madera:$('sampleOak').selectedIndex,piedra:$('sampleStone').selectedIndex,metal:$('sampleMetal').selectedIndex});for(const n of ['sampleOak','sampleStone','sampleMetal'])$(n).onchange=tonos;$('original').onclick=()=>{for(const n of ['sampleOak','sampleStone','sampleMetal'])$(n).selectedIndex=0;tonos();};
for(const o of [...$('suelo').options])if(!V.suelos.includes(o.value))o.remove();
$('suelo').onchange=()=>V.suelo($('suelo').value).catch(e=>{console.error(e);$('suelo').value='actual';avisa('No se ha podido cargar el suelo propuesto');});
let ojos=1.69;$('eye').onchange=()=>{ojos=+$('eye').value;if(jugando)V.mueve({pos:[cam.pos[0],ojos,cam.pos[2]]});};
const pantalla=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();$('fullscreen').onchange=pantalla;document.addEventListener('fullscreenchange',()=>$('fullscreen').checked=!!document.fullscreenElement);
addEventListener('keydown',e=>{if(e.repeat||e.metaKey||e.ctrlKey||e.altKey)return;if(e.code==='KeyL')todas();if(e.code==='KeyF')pantalla();if(!jugando&&/^Key[WASD]$/.test(e.code)&&!$('enter').disabled&&!document.querySelector('dialog[open]')&&!e.target.matches?.('input,select,textarea'))return sigue();if(!jugando)return;if(e.code==='KeyP')pantallaDe();if(e.code==='KeyE')usa(mira());if(e.key==='+'||e.key==='=')ajusta(.1);if(e.key==='-')ajusta(-.1);if(e.code==='Escape')pausa();});
$('interaction').onclick=()=>usa(mira());$('touchDoor').onclick=()=>usa(mira());
{const j=$('joystick'),i=j.firstElementChild;let id=null;const pon=e=>{const r=j.getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/40,y=(e.clientY-r.top-r.height/2)/40;const l=Math.hypot(x,y);if(l>1){x/=l;y/=l;}V.palo=[x,y];i.style.transform=`translate(${x*30}px,${y*30}px)`;V.toca();},fin=e=>{if(e.pointerId!==id)return;id=null;V.palo=null;i.style.transform='';};j.onpointerdown=e=>{if(id!==null)return;id=e.pointerId;j.setPointerCapture(id);pon(e);};j.onpointermove=e=>{if(e.pointerId===id)pon(e);};j.onpointerup=j.onpointercancel=fin;}
let ultimo='';V.antes=dt=>{
 // from the framed view to one's own eyes, in half a second
 if(arr){arr.t=Math.min(1,arr.t+dt*2);const k=arr.t*arr.t*(3-2*arr.t);V.mueve({fov:arr.fov+(62-arr.fov)*k,shift:arr.shift*(1-k),pos:[cam.pos[0],arr.y+(ojos-arr.y)*k,cam.pos[2]]});if(arr.t===1)arr=null;}
 if(!jugando)return;son.tic(dt,cam.pos);const o=mira(),t=o&&!arr?texto(o):'';panelillo(arr?null:o);if(t!==ultimo){ultimo=t;$('interaction').hidden=!t;$('interaction').querySelector('span').textContent=t;$('touchDoor').disabled=!t;$('touchDoor').textContent=t||'Abrir / cerrar';}
 let n='Recibidor';const [x,,z]=cam.pos;for(const r of P.rooms){const [a,b]=r.box;if(x>=a[0]&&x<=b[0]&&z>=a[1]&&z<=b[1]){n=r.name;break;}}if(n==='Despensa')n='Vestidor interior';if(n==='Distribuidor'&&x<13.05&&x>5.2)n=x<10.6?'Salón':'Comedor';if(n!==estancia){estancia=n;$('room').textContent=n;$('room').classList.add('fresh');clearTimeout($('room').t);$('room').t=setTimeout(()=>$('room').classList.remove('fresh'),2600);}
};
// ---- links of the full viewer: ?start= room or close view, ?cerca, ?suelo=, ?altura=, ?luces=0
{const s=Q.get('start'),e=Object.hasOwn(inspectionViews,s)?inspectionViews[s]:null,otra={patio:{x:16.21,y:1.66,z:-9.05,angle:-35,fov:40,shift:-.09},'ala-j':{x:7.55,y:1.66,z:-10.42,angle:-55,fov:50,shift:.035},suelo:{x:12.3,y:1.69,z:-4.3,angle:62,fov:62,shift:-.2},celosias:{x:7.44,y:1.55,z:-9.4,angle:34,fov:68,shift:-.075}};
 visita.choose(s?startIndex(s):Math.max(0,+Q.get('vista')||0),!!e||Q.get('cerca')==='1');const v=Object.hasOwn(otra,s)?otra[s]:e;if(v)enseña(v);
 const a={180:'1.69',120:'1.2',95:'0.95'}[Q.get('altura')],q=Q.get('suelo');if(a){$('eye').value=a;$('eye').onchange();}if(q&&V.suelos.includes(q)){$('suelo').value=q;$('suelo').onchange();}if(Q.get('luces')==='0')luces.fill(0);}
if(sol.minutes!==(V.C.luz?.min||480)||sol.month!==6||sol.day!==21)await ponHora();if(Q.has('estacion'))panel(true);pinta();
document.body.classList.remove('loading');$('loadbar').hidden=true;for(const b of ['light','enter'])$(b).disabled=false;$('enter').textContent='Entrar en la vivienda';
