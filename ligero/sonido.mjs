// What the full viewer lets one hear, without files: steps, the street through open windows and shutter motors. Same numbers as its app.js (step) and ventanas.mjs (soundscape).
export function sonidos(V,P){
 let ctx=null,air=null,on=true,camino=0,antes=null,reloj=0;
 const entre=(a,b,t)=>1/(1+.24*((t[0]-a)**2+(t[2]-b)**2)),suave=t=>t*t*(3-2*t);
 const calla=()=>{if(!air)return;const t=ctx.currentTime,{master,gain,noise,motor}=air;for(const g of [master,gain]){g.gain.cancelScheduledValues(t);g.gain.setTargetAtTime(0,t,.012);}noise.stop(t+.08);motor.stop(t+.08);noise.onended=()=>master.disconnect();motor.onended=()=>gain.disconnect();air=null;};
 const paisaje=()=>{const master=ctx.createGain(),low=ctx.createBiquadFilter(),noise=ctx.createBufferSource(),b=ctx.createBuffer(1,ctx.sampleRate*5|0,ctx.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  noise.buffer=b;noise.loop=true;low.type='lowpass';low.Q.value=.37;master.gain.value=0;noise.connect(low).connect(master).connect(ctx.destination);noise.start();
  const motor=ctx.createOscillator(),gain=ctx.createGain();motor.type='triangle';motor.frequency.value=95;gain.gain.value=0;motor.connect(gain).connect(ctx.destination);motor.start();return {master,low,noise,motor,gain};};
 const paso=()=>{const t=ctx.currentTime,s=.115,b=ctx.createBuffer(1,ctx.sampleRate*s|0,ctx.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.exp(-i/d.length*6);
  const n=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();n.buffer=b;f.type='lowpass';f.frequency.value=350+Math.random()*120;g.gain.setValueAtTime(.1,t);g.gain.exponentialRampToValueAtTime(.001,t+s);n.connect(f).connect(g).connect(ctx.destination);n.start(t);n.stop(t+s);};
 // the big sliding doors, each with its own shutter, and the hinged one of the terrace
 const cosas=V.cosas||[],persiana=(x,z)=>cosas.filter(c=>c.tipo==='persiana').find(c=>x>c.caja[0]-.3&&x<c.caja[3]+.3&&Math.abs(z-(c.caja[2]+c.caja[5])/2)<1),
  puertas=P.doors.map((d,i)=>({i,x:(d.a[0]+d.b[0])/2,z:(d.a[1]+d.b[1])/2})).filter(d=>d.z< -8.4).map(d=>({...d,p:persiana(d.x,d.z)})),
  ventanas=cosas.filter(c=>c.tipo==='ventana').map(c=>({c,x:(c.caja[0]+c.caja[3])/2,z:c.caja[5]})),motores=cosas.filter(c=>c.tipo==='persiana');
 return {
  get on(){return on;},set on(v){on=v;if(!v)this.para();},
  // needs the click that enters the house
  empieza(){if(!on)return;try{ctx??=new (globalThis.AudioContext||globalThis.webkitAudioContext)();ctx.resume().catch(()=>{});antes=null;}catch{on=false;}},
  para(){calla();ctx?.suspend?.().catch(()=>{});},
  tic(dt,pos){
   if(!on||!ctx||ctx.state!=='running'||document.hidden)return calla();
   if(antes){const l=Math.hypot(pos[0]-antes[0],pos[2]-antes[2]);if(l<1){camino+=l;if(camino>.62){camino%=.62;paso();}}}antes=[...pos];
   reloj+=dt;if(reloj<.08)return;reloj=0;let a=0,m=0;
   for(const v of ventanas)a=Math.max(a,v.c.t*(cosas[v.c.estor]?.t??1)*entre(v.x,v.z,pos));
   for(const d of puertas)a=Math.max(a,(V.puertas[d.i]?.t||0)*(d.p?.t??1)*entre(d.x,d.z,pos));
   if(pos[2]< -8.8&&pos[0]>4.4&&pos[0]<14.33)a=1;
   for(const c of motores)if(c.t!==c.meta)m=Math.max(m,entre((c.caja[0]+c.caja[3])/2,c.caja[5],pos));
   air??=paisaje();const t=ctx.currentTime;air.low.frequency.setTargetAtTime(175+a*1000,t,.3);air.master.gain.setTargetAtTime(.003+.033*a,t,.27);air.gain.gain.setTargetAtTime(.009*m,t,.09);this.nivel=[a,m,camino];
  }};
}
