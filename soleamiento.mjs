// Geometric solar centre, azimuth clockwise from true north. Valencia.
// Solar longitude, obliquity and equation of time following Meeus / NOAA.
const rad=Math.PI/180,lat=39.46*rad,lon=-.38,offsets=new Map();
const madrid={timeZone:'Europe/Madrid',hourCycle:'h23',hour:'2-digit'};
const localHour=new Intl.DateTimeFormat('es-ES',madrid);
const localDate=new Intl.DateTimeFormat('es-ES',{...madrid,year:'numeric',month:'numeric',day:'numeric',minute:'2-digit'});
export function valenciaNow(now=new Date()){
  const {year,month,day,hour,minute}=Object.fromEntries(localDate.formatToParts(now).map(p=>[p.type,+p.value]));
  return {year,month,day,minutes:hour*60+minute};
}
export const seasons={invierno:[12,21,720],primavera:[3,20,450],verano:[6,21,480],otono:[9,23,495]};
export const bearing=11.3;
export const clock=m=>[Math.floor(Math.round(m)/60),Math.round(m)%60].map(n=>String(n).padStart(2,'0')).join(':');
export function sunAt(month,minutes,day=15,orientation=bearing,year=2026){
  const noon=Date.UTC(year,month-1,day,12);
  // Use the pre-transition offset before 03:00 on clock change days.
  const base=minutes<180?noon-12*3600000:noon;
  if(!offsets.has(base))offsets.set(base,+localHour.format(base)-(minutes<180?0:12));
  const local=minutes-60*offsets.get(base);
  const t=(noon/86400000-10957.5+(local-720)/1440)/36525;
  const L=((280.46646+t*(36000.76983+.0003032*t))%360)*rad;
  const m=(357.52911+t*(35999.05029-.0001537*t))*rad;
  const e=.016708634-t*(.000042037+.0000001267*t);
  const omega=(125.04-1934.136*t)*rad;
  const eps=(23+(26+(21.448-t*(46.815+t*(.00059-.001813*t)))/60)/60+.00256*Math.cos(omega))*rad;
  const y=Math.tan(eps*.5)**2;
  const C=(1.914602-t*(.004817+.000014*t))*Math.sin(m)+(.019993-.000101*t)*Math.sin(2*m)+.000289*Math.sin(3*m);
  const lambda=L+(C-.00569-.00478*Math.sin(omega))*rad;
  const dec=Math.asin(Math.sin(eps)*Math.sin(lambda));
  const eq=4/rad*(y*Math.sin(2*L)-2*e*Math.sin(m)+4*e*y*Math.sin(m)*Math.cos(2*L)-.5*y*y*Math.sin(4*L)-1.25*e*e*Math.sin(2*m));
  const h=((local+eq)/4+lon-180)*rad;
  const alt=Math.asin(Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(h))/rad;
  const az=(Math.atan2(Math.sin(h),Math.cos(h)*Math.sin(lat)-Math.tan(dec)*Math.cos(lat))/rad+540)%360;
  const r=(az-orientation)*rad,c=Math.cos(alt*rad);
  const dir=[Math.sin(r)*c,Math.sin(alt*rad),-Math.cos(r)*c];
  return {alt,az,dir,front:alt>0&&dir[2]<-1e-6};
}
const daylightByDate=new Map();
export function daylight(month,day=15,year=2026){
  const key=Date.UTC(year,month-1,day);
  if(daylightByDate.has(key))return daylightByDate.get(key);
  const cross=(a,b)=>{for(let i=0;i<24;i++){
    const m=(a+b)/2;
    (sunAt(month,m,day,bearing,year).alt>-.833)===(sunAt(month,a,day,bearing,year).alt>-.833)?a=m:b=m;
  }return (a+b)/2};
  const result=Object.freeze({rise:cross(180,720),set:cross(720,1380)});
  daylightByDate.set(key,result);
  return result;
}

// Trace aperture strips from the interior face. X sampled every 2 cm, vertical
// bounds intersected analytically. No furniture, weather, glazing loss or curtains.
export function openings(casa){
  const {puntosPorMetro:s,origenPlano:[x,z]}=casa.marco;
  return casa.huecos.filter(h=>h.tipo==='balconera'||h.id==='ventana-dormitorio-secundario').map(h=>{
    const door=h.tipo==='balconera',a=(h.a[0]-x)/s,b=(h.b[0]-x)/s;
    const split=door?(a+b)/2:(h.montantes[0]-x)/s+.0375;
    const edge=door?1.3/s:.175,mid=door?1.3/s:.0375;
    return {room:door?(a>10.11855?'comedor':'salon'):'infantil',z:(h.interior-z)/s,
      depth:(h.interior-h.a[1])/s+.09,a,b,low:h.antepecho+.045,high:h.dintel-.045,
      panes:[[a+edge,split-mid],[split+mid,b-edge]]};
  });
}
// Avantespacia, Plano 13-A / 13-B, vector inset rotated clockwise. The two
// drawing axes are (south, west). Register the facade of A and the full B+A
// width against B01, keeping a single scale for both axes. Coordinates are
// centre lines of the outer ink strokes, rounded to the drawing grid.
const scale13=18.632/(206.56-159.52);
const plan=(west,south)=>[(206.56-west)*scale13,(south-205.92)*scale13-9.76];
const jCorner=plan(168.16,190.24),jReturn=plan(162.16,190.24);
const bend=plan(147.04,207.04),landing=plan(155.76,214.88),party=plan(159.52,214.88);
const north=plan(168.16,166.88),step=plan(160.4,166.88),recess=plan(160.4,164);
// The black outline is continuous through J, the common landing and A.
// Close the south side against the existing flat, keeping its interior free.
export const wings=[[
  jCorner,jReturn,bend,landing,party,[party[0],0],[0,0],
  plan(206.56,255.68),plan(130.4,255.68),plan(130.4,258.56),plan(129.76,258.56),
  plan(129.76,261.04),plan(106.72,261.04),plan(106.72,246.72),plan(100.56,232.56),
  plan(90.24,223.28),plan(105.44,206.4),plan(109.28,209.84),plan(139.84,175.84),
  plan(137.84,173.92),plan(146.8,164),recess,step,north
]];
// Snap the grey balcony lines to the black diagonal. A separate tracing
// of their endpoints would leave cracks at the joins. Each path begins
// with its exposed edges, followed by its connections to the walls.
function diagonal(z){
  return [jReturn[0]+(bend[0]-jReturn[0])*(z-jReturn[1])/(bend[1]-jReturn[1]),z];
}
const start=plan(159.52,202.88);
export const balconies=[
  {rail:2,points:[plan(165.44,190.24),plan(158.72,197.76),diagonal(plan(156.96,196)[1]),jReturn]},
  {rail:2,points:[plan(159.52,205.92),start,diagonal(start[1]),bend,landing,party]},
  {rail:3,points:[north,plan(168.16,161.44),plan(156.8,161.44),plan(156.8,164),recess,step]}
];
// The inset only describes level 13. Keep the setback and heights of the
// existing sensitivity study separate from the measured plan.
export const attic=[[17.21,-17.97],[22,-17.97],[25,-21.5],[23,-24.4],[17.21,-24.4]];
export function obstructions(mode='attic'){
  if(mode==='off')return [];
  const all=wings.map(poly=>[poly,mode==='base'?2.9:mode==='high'?3.9:3.2]);
  if(mode==='attic'||mode==='high')all.push([attic,5.8]);
  return all;
}
// Parameter t is distance north, so a ray in plan is (x+sx*t,z-t).
function bottom(x,z,sx,sy,obstacles,level){
  for(const [poly,height] of obstacles){
    for(let i=0;i<poly.length;i++){
      const [a,b]=poly[i],[c,d]=poly[(i+1)%poly.length];
      const den=c-a+sx*(d-b);
      if(Math.abs(den)<1e-8)continue;
      const u=(x-a+sx*(z-b))/den;
      if(u<0||u>1)continue;
      const t=z-b-u*(d-b);
      if(t>0)level=Math.max(level,height-t*sy);
    }
  }
  return level;
}
export function access(sun,windows,mode='attic',roof=true,trace=null){
  const out={salon:[0,0],comedor:[0,0],infantil:[0,0]};
  if(!sun.front)return out;
  const [dx,dy,dz]=sun.dir,sx=dx/-dz,sy=dy/-dz;
  const obstacles=obstructions(mode);
  for(const w of windows){
    const living=w.room!=='infantil';

    const xMin=living?5.19:15.804,xMax=living?12.97:18.423,zEnd=living?-4.751:-4.867;
    for(const [a,b] of w.panes){
      // Stay in the same pane across the frame and inside the masonry reveal.
      const x0=Math.max(a,a-sx*.08,w.a-sx*w.depth);
      const x1=Math.min(b,b-sx*.08,w.b-sx*w.depth);
      if(x0>=x1)continue;
      const n=Math.ceil((x1-x0)/.02),step=(x1-x0)/n;
      for(let i=0;i<n;i++){
        const x=x0+(i+.5)*step;
        let hi=Math.min(w.high-.08*sy,w.high+.045-w.depth*sy);
        if(living){
          // Recessed balcony between projecting bedrooms. The side is open
          // only beyond the neighbouring facade. Slab follows the L01 outline.
          const side=sx>0?(13.017-x)/sx:(5.514-x)/sx;
          if(side<w.z+(sx>0?9.760:9.730))continue;
          const exit=Math.min(w.z+10.879,sx>0?(14.334-x)/sx:(4.399-x)/sx);
          if(roof)hi=Math.min(hi,2.47-exit*sy);
        }
        if(hi<=w.low)continue;
        const lo=bottom(x,w.z,sx,sy,obstacles,w.low);
        if(hi<=lo)continue;
        out[w.room][0]+=step*(hi-lo);
        const length=Math.min(zEnd-w.z,sx>0?(x-xMin)/sx:(x-xMax)/sx);
        const start=lo/sy,end=Math.min(hi/sy,length);
        if(trace)trace(x,w.z,sx,start,end,step);
        if(end<=start)continue;
        if(!living)out.infantil[1]+=step*(end-start);
        else {
          const boundary=Math.max(start,Math.min(end,(x-10.11855)/sx));
          out.salon[1]+=step*(sx>0?end-boundary:boundary-start);
          out.comedor[1]+=step*(sx>0?boundary-start:end-boundary);
        }
      }
    }
  }
  return out;
}
export function daily(state,windows,roof=true){
  const {year,month,day,orientation,mode}=state,{rise,set}=daylight(month,day,year);
  const data={front:[],dining:[],salon:[],floor:[],child:[],childFloor:[]};
  const add=(arr,m)=>{if(arr.length&&arr.at(-1)[1]===m)arr.at(-1)[1]+=5;else arr.push([m,m+5])};
  for(let m=Math.floor(rise/5)*5;m<set;m+=5){
    const s=sunAt(month,m+2.5,day,orientation,year);
    if(!s.front)continue;
    add(data.front,m);
    const {salon,comedor,infantil}=access(s,windows,mode,roof);
    if(comedor[0]>.01)add(data.dining,m);
    if(salon[0]>.01)add(data.salon,m);
    if(salon[1]>.01)add(data.floor,m);
    if(infantil[0]>.01)add(data.child,m);
    if(infantil[1]>.01)add(data.childFloor,m);
  }
  return data;
}
export const hours=arr=>arr.map(([a,b])=>clock(a)+'–'+clock(b)).join(' · ')||'Sin sol directo';
