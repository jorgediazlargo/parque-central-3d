// The sun and the sky over Valencia on any day of the year, with the formulas of the full viewer (soleamiento.mjs, tiempo-real.mjs, app.js liveSky, parc-shadow.mjs).
// coc/dia.mjs checks them against what the full viewer was seen doing at every recorded hour: one part in ten thousand.
const G=Math.PI/180,LAT=39.46*G,LON=-.38,husos=new Map(),local=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',hourCycle:'h23',hour:'2-digit'});
export const RUMBO=11.3;
export function solEn({month=6,day=21,year=2026,minutes=480,orientation=RUMBO}={}){
  const noon=Date.UTC(year,month-1,day,12),base=minutes<180?noon-432e5:noon;if(!husos.has(base))husos.set(base,+local.format(base)-(minutes<180?0:12));
  const m0=minutes-60*husos.get(base),t=(noon/864e5-10957.5+(m0-720)/1440)/36525,L=((280.46646+t*(36000.76983+.0003032*t))%360)*G,m=(357.52911+t*(35999.05029-.0001537*t))*G,e=.016708634-t*(.000042037+.0000001267*t),om=(125.04-1934.136*t)*G,
    eps=(23+(26+(21.448-t*(46.815+t*(.00059-.001813*t)))/60)/60+.00256*Math.cos(om))*G,y=Math.tan(eps*.5)**2,K=(1.914602-t*(.004817+.000014*t))*Math.sin(m)+(.019993-.000101*t)*Math.sin(2*m)+.000289*Math.sin(3*m),
    dec=Math.asin(Math.sin(eps)*Math.sin(L+(K-.00569-.00478*Math.sin(om))*G)),eq=4/G*(y*Math.sin(2*L)-2*e*Math.sin(m)+4*e*y*Math.sin(m)*Math.cos(2*L)-.5*y*y*Math.sin(4*L)-1.25*e*e*Math.sin(2*m)),h=((m0+eq)/4+LON-180)*G,
    alt=Math.asin(Math.sin(LAT)*Math.sin(dec)+Math.cos(LAT)*Math.cos(dec)*Math.cos(h))/G,az=(Math.atan2(Math.sin(h),Math.cos(h)*Math.sin(LAT)-Math.tan(dec)*Math.cos(LAT))/G+540)%360,r=(az-orientation)*G,c=Math.cos(alt*G),dir=[Math.sin(r)*c,Math.sin(alt*G),-Math.cos(r)*c];
  return {alt,az,dir,frente:alt>0&&dir[2]<-1e-6};}
export const paso=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const entre=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
// scale 0: night
export function cieloEn({alt,az},orientation=RUMBO,DIA=[1,.97,.93]){const s=Math.sin(Math.max(alt,0)*G),k=paso(-7,10,alt)*(.22+.78*Math.min(1.25,(s/.5)**.6))*(1+.7*Math.max(0,Math.cos((az-orientation)*G))*(1-s)**3*paso(-3,2,alt));
  return {scale:k,color:entre(entre(DIA,[1,.9,.8],1-paso(2,28,alt)),[.42,.52,1],paso(1,-6,alt))};}
// The sun's own light, and the square of 23 m round the house that its shadow map covers.
export const rayo=({alt,frente})=>{const t=Math.max(0,Math.sin(alt*G)),q=Math.min(1,2*t),I=frente?43*Math.exp(-.145/Math.max(.001,t)):0;return [I,I*(.53+.4*q),I*(.27+.54*q)];};
export function matrizSol(d,[tx,ty,tz]=[9.3,1,-5.7]){const n=Math.hypot(d[2],d[0])||1e-9,X=[d[2]/n,0,-d[0]/n],Y=[d[1]*X[2],d[2]*X[0]-d[0]*X[2],-d[1]*X[0]],e=[tx+55*d[0],ty+55*d[1],tz+55*d[2]],p=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2],a=.5/11.6,c=-1/74,o=[];
  for(let k=0;k<3;k++)o.push(a*X[k],a*Y[k],c*d[k],0);o.push(.5-a*p(X,e),.5-a*p(Y,e),.5+.5*(-76/74)-c*p(d,e),1);return o;}
export const sombraParque=(d,[c,s])=>{const y=Math.max(d[1],.29);return [(c*d[0]-s*d[2])/y,(s*d[0]+c*d[2])/y];};
// Everything that follows the sun, for one moment. D: what coc/dia.mjs left in casa.json. antes: the values of the moment before (by night the full viewer leaves the park as it was); by night the beam is the moon's, always the same.
export function momento(D,f,antes={}){const o=f.orientation??RUMBO,s=solEn(f),{scale:k,color}=cieloEn(s,o,D.dia),noche=k===0,x=noche?D.noche:null,e=([A,B,c])=>A.map((a,i)=>(a+B[i]*k)*(c?color[i]:1)),E=q=>Object.fromEntries(Object.entries(q).map(([n,v])=>[n,e(v)]));
  const sol={sunDir:s.dir,skySunDirection:s.dir,'directionalLights[0].direction':s.dir},directo=!noche&&s.frente,q=paso(0,.24,k);
  const vivo=noche?{...x.vivo,sunDir:s.dir,skySunDirection:s.dir,strength:[0],...(antes.slope?{slope:antes.slope}:{})}:{...D.fijo,...E(D.sigue),...sol,skyScale:[k],seasonSun:[directo?1:0],'directionalLights[0].color':rayo(directo?s:{alt:s.alt}),'directionalLightShadows[0].shadowIntensity':[directo?1:0],strength:[paso(0,.24,s.dir[1])],slope:sombraParque(s.dir,D.parque)};
  if(directo)vivo.directionalShadowMatrix=matrizSol(s.dir);
  return {sol:s,noche,k,cielo:color.map(c=>c*k*D.K),vivo,propio:noche?x.propio:Object.fromEntries(Object.entries(D.propio).map(([p,v])=>[p,E(v)])),tx:noche?x.tx:{},post:noche?x.post:{...D.postFijo,...Object.fromEntries(Object.entries(D.post).map(([n,[A,B]])=>[n,A.map((a,i)=>a+B[i]*q)]))}};}
