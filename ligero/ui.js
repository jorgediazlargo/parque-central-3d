// The page around the light viewer: same menu, plan and gestures as the full one. visor.js draws; here nothing is drawn.
import {menu,views} from '../visita.mjs';
import {WorldPhysics,doorSegments,footprint} from '../physics.mjs';
const $=id=>document.getElementById(id),movil=matchMedia('(pointer:coarse)').matches,hora=m=>String(m/60|0).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const fallo=t=>{$('error').textContent=t;$('error').hidden=false;$('enter').textContent='No se ha podido cargar';};
const total=+localStorage.getItem('piel-bytes')||3.2e7;let leido=0,visto=0;
const avanza=n=>{leido+=n;if(!document.body.classList.contains('loading'))return;const p=Math.min(97,leido/total*100)|0;if(p<=visto)return;visto=p;$('loadbar').firstElementChild.style.transform=`scaleX(${p/100})`;$('loadbar').setAttribute('aria-valuenow',p);$('enter').textContent=`Cargando vivienda… ${p} %`;};
globalThis.__baja=avanza;
let V,P;try{[P]=await Promise.all([fetch('datos/planta.json').then(r=>r.json()),import('./visor.js')]);V=globalThis.__v;}catch(e){console.error(e);fallo('Este navegador no puede abrir la versión ligera. Prueba la versión completa.');throw e;}
localStorage.setItem('piel-bytes',leido);V.ui=true;V.quieto=true;
const cam=V.cam;let jugando=false,arr=null,avisoT,estancia='';
const avisa=t=>{$('notice').textContent=t;$('notice').classList.add('visible');clearTimeout(avisoT);avisoT=setTimeout(()=>$('notice').classList.remove('visible'),2200);};
// ---- views and plan
// the same walls, furniture and doors in the way as in the full viewer; a view that starts inside one begins at the nearest free place
const cuerpo=new WorldPhysics(P.colliders,P.floors),hojas=()=>P.doors.flatMap((d,i)=>d.type?doorSegments(d,V.puertas[i]?.t||0).map(([a,b])=>footprint(a,b)):[]);V.libre=(x,z)=>!cuerpo.blocked([x,z],hojas())||cuerpo.blocked([cam.pos[0],cam.pos[2]],hojas())&&!cuerpo.blocked([x,z]);
const visita=menu({data:P,go:({x,y,z,angle,fov,shift,tilt,turn=0})=>{arr=null;[x,z]=cuerpo.nearest([x,z],hojas())||[x,z];const w=Math.min(1,Math.max(0,(1-innerWidth/innerHeight)/.52));V.mueve({pos:[x,y,z],yaw:(angle+w*turn)*Math.PI/180,pitch:(tilt||0)*Math.PI/180,fov,shift});}});
const Q=new URLSearchParams(location.search),h0=+Q.get('hora')||V.C.luz?.min||480;
// ---- hour
// sunrise and sunset: where the recorded sun crosses the horizon
const H=V.C.horas||[],alto=h=>h.vivo.sunDir?.[1]??(h.night?-1:1),cruza=(a,b)=>Math.round(a.min+(b.min-a.min)*alto(a)/(alto(a)-alto(b))),i0=H.findIndex(h=>alto(h)>0),i1=H.findLastIndex(h=>alto(h)>0),sale=i0>0?cruza(H[i0-1],H[i0]):360,pone=i1>=0&&H[i1+1]?cruza(H[i1],H[i1+1]):1260;let pide=null,va=false;
const ponHora=async m=>{pide=m;$('seasonTime').value=m;$('seasonClock').textContent=hora(m);if(va)return;va=true;while(pide!==null){const x=pide;pide=null;await V.hora(x);}va=false;};
$('seasonTime').oninput=e=>ponHora(+e.target.value);$('sunrise').querySelector('b').textContent=hora(sale||0);$('sunset').querySelector('b').textContent=hora(pone||0);$('sunrise').onclick=()=>ponHora(sale+30);$('sunset').onclick=()=>ponHora(pone-20);
$('seasonBar').style.setProperty('--rise',sale/14.4+'%');$('seasonBar').style.setProperty('--set',pone/14.4+'%');
$('seasonNow').onclick=()=>{const [h,m]=new Intl.DateTimeFormat('es',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date()).split(':');ponHora(h%24*60+ +m);};
const panel=v=>{$('estudioSol').hidden=!v;$('light').setAttribute('aria-expanded',v);$('menu').classList.toggle('studying',v);};$('light').onclick=()=>panel($('estudioSol').hidden);$('seasonClose').onclick=()=>panel(false);
// ---- lamps: all, or the circuit of the key one points at
const luces=new Float32Array(32).fill(1),pinta=()=>{V.lamparas(luces);const on=luces.some(x=>x);$('allLamps').textContent=on?'Apagar todas':'Encender todas';};
const todas=()=>{const on=luces.some(x=>x);luces.fill(on?0:1);pinta();avisa(on?'Luces apagadas':'Luces encendidas');};$('allLamps').onclick=todas;
const mira=(gx=0,gy=0)=>{const a=cam.yaw-gx,b=cam.pitch-gy,d=[-Math.sin(a)*Math.cos(b),Math.sin(b),-Math.cos(a)*Math.cos(b)];let t=null,m=.045;for(const k of P.teclas||[]){const v=[k[0]-cam.pos[0],k[1]-cam.pos[1],k[2]-cam.pos[2]],l=Math.hypot(...v);if(l>2.4||v[0]*k[3]+v[2]*k[4]>0)continue;const c=v[0]*d[0]+v[1]*d[1]+v[2]*d[2];if(c<=0)continue;const s=Math.sqrt(Math.max(0,l*l-c*c));if(s<m){m=s;t=k;}}if(t)return {luz:t[5]};const p=V.delante(gx);return p>=0?{puerta:p}:null;};
const texto=o=>o.luz!==undefined?(luces[o.luz]?'Apagar ':'Encender ')+P.names[o.luz].toLowerCase():(V.puertas[o.puerta].t>.5?'Cerrar ':'Abrir ')+'puerta';
const usa=o=>{if(!o)return;if(o.luz!==undefined){luces[o.luz]=luces[o.luz]?0:1;pinta();avisa(P.names[o.luz]+(luces[o.luz]?' · encendido':' · apagado'));}else V.puerta(o.puerta);};
// ---- the page over the picture. A veil as big as the window and glass that blurs what is behind make the browser keep the whole screen several times over:
// the veil is a tiny picture stretched, and while the view is still the glass is painted once, from a small photo of it. In motion the glass is the real one.
const velo=$('velo'),tinte=(g,w,h)=>{const raya=(x0,y0,x1,y1,p)=>{const d=g.createLinearGradient(x0,y0,x1,y1);for(const [t,c] of p)d.addColorStop(t,c);g.fillStyle=d;g.fillRect(0,0,w,h);},a=Math.PI/3,l=(w*Math.sin(a)+h*Math.cos(a))/2,x=Math.sin(a)*l,y=Math.cos(a)*l;
 raya(w/2-x,h/2+y,w/2+x,h/2-y,[[0,'#120a0480'],[.48,'#120a0400'],[1,'#120a0400']]);raya(0,0,0,h,[[0,'#100b065e'],[.23,'#100b0600'],[.51,'#130c0500'],[.82,'#130c0570'],[1,'#100900bf']]);};
const vela=()=>{velo.width=innerWidth>>2;velo.height=innerHeight>>2;tinte(velo.getContext('2d'),velo.width,velo.height);};vela();addEventListener('resize',vela);
const VIDRIO='nav button,.tour button,header button,#interaction,#notice,#touchDoor,#estudioSol,dialog[open]',mov=new Set();
V.alMover=()=>{for(const e of mov)e.classList.remove('fijo');mov.clear();};
V.alParar=b=>{V.alMover();const k=.25,q=document.createElement('canvas');q.width=innerWidth*k;q.height=innerHeight*k;const g=q.getContext('2d');g.drawImage(b,0,0,q.width,q.height);if(!$('menu').hidden)g.drawImage(velo,0,0,q.width,q.height);
 for(const e of document.querySelectorAll(VIDRIO)){const r=e.getBoundingClientRect(),s=getComputedStyle(e),d=/blur\(([\d.]+)px/.exec(s.backdropFilter||s.webkitBackdropFilter||'');if(!d)continue;mov.add(e);
  if(r.width&&!e.matches('#estudioSol,dialog')){const f=document.createElement('canvas'),m=+d[1]*k;f.width=Math.ceil(r.width*k);f.height=Math.ceil(r.height*k);const p=f.getContext('2d');p.filter=`blur(${m}px)`;p.drawImage(q,-r.x*k,-r.y*k);p.filter='none';p.fillStyle=s.backgroundColor;p.fillRect(0,0,f.width,f.height);e.style.setProperty('--foto',`url(${f.toDataURL()})`);}else e.style.setProperty('--foto','none');
  e.classList.add('fijo');}};
// ---- walking
const c=$('c');
const sigue=()=>{jugando=true;V.quieto=false;panel(false);$('menu').hidden=true;$('crosshair').hidden=movil;$('touch').hidden=!movil;document.body.classList.add('immersive');arr={fov:cam.fov,shift:cam.shift||0,y:cam.pos[1],pitch:cam.pitch,t:0};if(!movil)Promise.resolve(c.requestPointerLock?.()).catch(()=>avisa('Arrastra el ratón para mirar. W A S D para caminar.'));};
const pausa=()=>{if(!jugando)return;jugando=false;V.quieto=true;V.palo=null;$('menu').hidden=false;$('crosshair').hidden=$('touch').hidden=$('interaction').hidden=true;document.body.classList.remove('immersive');if(document.pointerLockElement)document.exitPointerLock();visita.position(cam.pos[0],cam.pos[2]);$('enter').textContent='Seguir recorriendo';};
$('enter').onclick=sigue;$('pause').onclick=pausa;document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement&&jugando&&!movil)pausa();});
c.addEventListener('mousemove',e=>{if(jugando&&document.pointerLockElement===c)V.mueve({yaw:cam.yaw-e.movementX*.0022,pitch:Math.max(-1.3,Math.min(1.3,cam.pitch-e.movementY*.0022))});});
c.addEventListener('click',()=>{if(jugando&&document.pointerLockElement===c)usa(mira());});
let toque=null;c.addEventListener('pointerdown',e=>toque=[e.clientX,e.clientY]);c.addEventListener('pointerup',e=>{if(jugando&&!document.pointerLockElement&&toque&&Math.hypot(e.clientX-toque[0],e.clientY-toque[1])<7){const t=Math.tan(cam.fov*Math.PI/360);usa(mira(Math.atan((e.clientX/innerWidth-.5)*2*t*innerWidth/innerHeight),Math.atan((e.clientY/innerHeight-.5)*2*t)));}toque=null;});
const pantalla=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();$('fullscreen').onchange=pantalla;document.addEventListener('fullscreenchange',()=>$('fullscreen').checked=!!document.fullscreenElement);
addEventListener('keydown',e=>{if(e.repeat||e.metaKey||e.ctrlKey||e.altKey)return;if(e.code==='KeyL')todas();if(e.code==='KeyF')pantalla();if(!jugando)return;if(e.code==='KeyE')usa(mira());if(e.code==='Escape')pausa();});
$('interaction').onclick=()=>usa(mira());$('touchDoor').onclick=()=>usa(mira());
{const j=$('joystick'),i=j.firstElementChild;let id=null;const pon=e=>{const r=j.getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/40,y=(e.clientY-r.top-r.height/2)/40;const l=Math.hypot(x,y);if(l>1){x/=l;y/=l;}V.palo=[x,y];i.style.transform=`translate(${x*30}px,${y*30}px)`;V.toca();},fin=e=>{if(e.pointerId!==id)return;id=null;V.palo=null;i.style.transform='';};j.onpointerdown=e=>{if(id!==null)return;id=e.pointerId;j.setPointerCapture(id);pon(e);};j.onpointermove=e=>{if(e.pointerId===id)pon(e);};j.onpointerup=j.onpointercancel=fin;}
let ultimo='';V.antes=dt=>{
 // from the framed view to one's own eyes, in half a second
 if(arr){arr.t=Math.min(1,arr.t+dt*2);const k=arr.t*arr.t*(3-2*arr.t);V.mueve({fov:arr.fov+(62-arr.fov)*k,shift:arr.shift*(1-k),pos:[cam.pos[0],arr.y+(1.69-arr.y)*k,cam.pos[2]]});if(arr.t===1)arr=null;}
 if(!jugando)return;const o=mira(),t=o&&!arr?texto(o):'';if(t!==ultimo){ultimo=t;$('interaction').hidden=!t;$('interaction').querySelector('span').textContent=t;$('touchDoor').disabled=!t;$('touchDoor').textContent=t||'Abrir / cerrar';}
 let n='Recibidor';const [x,,z]=cam.pos;for(const r of P.rooms){const [a,b]=r.box;if(x>=a[0]&&x<=b[0]&&z>=a[1]&&z<=b[1]){n=r.name;break;}}if(n==='Despensa')n='Vestidor interior';if(n==='Distribuidor'&&x<13.05&&x>5.2)n=x<10.6?'Salón':'Comedor';if(n!==estancia){estancia=n;$('room').textContent=n;$('room').classList.add('fresh');clearTimeout($('room').t);$('room').t=setTimeout(()=>$('room').classList.remove('fresh'),2600);}
};
visita.choose(Math.max(0,+Q.get('vista')||0));if(h0!==(V.C.luz?.min||480))await V.hora(h0);$('seasonTime').value=h0;$('seasonClock').textContent=hora(h0);pinta();
document.body.classList.remove('loading');$('loadbar').hidden=true;for(const b of ['light','enter'])$(b).disabled=false;$('enter').textContent='Entrar en la vivienda';
