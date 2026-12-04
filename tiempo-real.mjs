// Luz en tiempo real (menu option, ?tiempoReal=1, 3/12/2026): the living room, dining room,
// hall strip and kitchen drop the Cycles bake and are lit in the fragment shader, every frame.
// "Less data, more math": nothing is downloaded. When the option is switched on:
//
// - The scene the visitor sees (house.bin meshes and the room modules' furniture: sofa,
//   armchairs, olive tree, chairs) is voxelised at 7 cm into an unsigned distance field
//   (exact 3D Euclidean distance transform, Felzenszwalb) and an albedo grid: two small 3D
//   textures (≈ 0.7 MB R8 + 2.8 MB RGBA8 of GPU memory). Glass, sheers and LEDs stay out.
// - Daylight is what the bake models (scripts/bake_house.py): each L01 opening is a sky panel
//   (the flat never gets direct sun: owner, 23/11/2026). Each pixel takes the exact irradiance
//   of the three salon/dining panels (Lambert's polygon formula) times a soft shadow, one cone
//   march through the distance field per window, plus 5-tap distance-field occlusion.
// - The sky's radiance and colour follow the real sun over Valencia (39.46 N, 0.38 W) for the
//   chosen month and hour; the facade looks to azimuth 10° (north turned 10° east), so the sun
//   never shines in except grazing on summer mornings: its direct light is left out and only
//   the sky seen through the windows changes (dimmer and warmer as the sun goes down, brighter
//   when the low sun stands in front of the facade).
// - At night (or by day with the lights on) F05's fixtures as the bake places them
//   (light_layout.py): the salon's eight downlights, the dining pendant, the kitchen rail spots
//   (closed-form discs and a sphere, the two strongest with distance-field shadows), the cove
//   strips (only the raised ceiling sees them) and the kitchen washes.
// - Bounced light: 14 x 4 x 14 irradiance probes (ambient cube + mean free depth per face), a
//   simplified DDGI. Each frame a fragment pass shoots a few cosine rays per probe face through
//   the distance field; hits are shaded with the same direct light and last frame's probes
//   (so the bounces add up over frames) and blended in. Changing the hour or the lights
//   relights the bounce within half a second.
// With the option off nothing here is loaded and no shader changes (liveHooks.on false, no
// LIVE_LIGHT define): the tour is the baked one, pixel for pixel.
import * as THREE from './assets/three.module.js';
import {liveHooks} from './lighting.mjs?v=e32c65cfe0';

const VOX=.07,MIN=[4.9,-.07,-9.25],MAX=[13.85,2.87,.12];
const DIMS=MIN.map((m,i)=>Math.ceil((MAX[i]-m)/VOX));
const PROBE={origin:[5.45,.30,-8.45],step:[.6,.63,.6],dims:[14,4,14]};   // y 0.30 to 2.19: none in the false-ceiling void
const SKY=180*.30/Math.PI;     // bake_house.py: SKY W/m² sky panels, area() power ×.30, Lambertian
const DAY=[1,.97,.93],WARM=[1,.84,.68],LED=[1,.78,.58];
// F05 in the live area: 8 salon downlights, 10 kitchen rail spots, the dining pendant; 8 cove strips
// and 3 kitchen washes. Exact loop counts: the shader compiler unrolls them (constant indices).
const MAX_PTS=19,MAX_LNS=11;
const SKIP=new Set(['glass','curtain','led','ledStrip']);

// ---------------------------------------------------------------- GLSL shared by surfaces and probes
const GLSL=`
#ifndef LIVE_LIGHT
#define LIVE_SHEER_F 1.0
#else
#define LIVE_SHEER_F mix(1.0,liveSheer,liveWeight(lpWorld))
uniform highp sampler3D liveSdf,liveAlb;uniform vec3 liveMin,liveSize;
uniform highp sampler2D liveProbe;uniform vec3 liveProbeOrigin,liveProbeStep;uniform ivec3 liveProbeDims;
uniform int liveMask;uniform vec4 liveWin[3];uniform vec2 liveWinY[3];uniform vec3 liveSky;uniform float liveSteps,liveLamps,liveSheer;
uniform vec4 livePt[${MAX_PTS}],livePtInfo[${MAX_PTS}];uniform vec3 livePtCol[${MAX_PTS}];uniform int livePtCount;
uniform vec4 liveLnA[${MAX_LNS}],liveLnB[${MAX_LNS}],liveLnN[${MAX_LNS}];uniform vec3 liveLnCol[${MAX_LNS}];uniform int liveLnCount;
// Unsigned distance to the voxelised scene (metres), less half a voxel: about 0 on surfaces.
float liveDist(vec3 p){
  vec3 u=(p-liveMin)/liveSize;
  if(any(lessThan(u,vec3(0.0)))||any(greaterThan(u,vec3(1.0))))return .5;
  return texture(liveSdf,u).r*2.55-${(VOX*.55).toFixed(4)};
}
bool liveOutside(vec3 p){vec3 u=(p-liveMin)/liveSize;return any(lessThan(u,vec3(-.02)))||any(greaterThan(u,vec3(1.02)));}
vec3 liveGrad(vec3 p){const vec2 k=vec2(1.0,-1.0);const float e=.05;
  vec3 g=k.xyy*liveDist(p+k.xyy*e)+k.yyx*liveDist(p+k.yyx*e)+k.yxy*liveDist(p+k.yxy*e)+k.xxx*liveDist(p+k.xxx*e);
  return g/max(length(g),1e-5);}
vec3 liveAlbedo(vec3 p){vec4 a=texture(liveAlb,(p-liveMin)/liveSize);return a.a>.02?a.rgb/a.a:vec3(.5);}
// Where the live light replaces the bake: salon + dining, hall strip and kitchen (not the vestidor
// interior west of the kitchen); toward the entrance hall it fades into the bake.
float liveWeight(vec3 p){
  if(p.y<-.05||p.y>2.8||p.x<5.12)return 0.0;
  if(p.z>=-8.80&&p.z<=-4.62)return step(p.x,13.03);
  if(p.z>-4.62&&p.z<=-3.62)return 1.0-smoothstep(13.0,13.8,p.x);
  if(p.z>-3.62&&p.z<=-.18)return step(7.25,p.x)*step(p.x,13.40);
  return 0.0;
}
// Soft shadow toward a light: cone march through the distance field (k: 1/tan of the cone).
float liveShadow(vec3 ro,vec3 rd,float tmax,float k,float steps){
  float res=1.0,t=.10;   // the first 10 cm (plus the 9 cm offset) are left to the screen-space contact shadows
  for(int i=0;i<24;i++){
    if(float(i)>=steps||t>tmax)break;
    float h=liveDist(ro+rd*t);
    res=min(res,k*h/t);if(res<.02)break;
    t+=clamp(h,.04,.6);
  }
  res=clamp(res,0.0,1.0);return res*res*(3.0-2.0*res);
}
// Irradiance from a Lambertian rectangle of unit radiance (Lambert's formula).
// Edge term with a fitted arccos (Heitz et al. 2016, LTC): no acos per edge.
float liveEdge(vec3 a,vec3 b,vec3 n){
  float x=dot(a,b),y=abs(x),v=(.8543985+(.4965155+.0145206*y)*y)/(3.4175940+(4.1616724+y)*y);
  v=x>0.0?v:.5*inversesqrt(max(1.0-x*x,1e-7))-v;
  return dot(cross(a,b)*v,n);
}
// Sky panel i: x0..x1 at z (liveWin), sill..head (liveWinY).
float liveWindow(vec3 p,vec3 n,vec4 w,vec2 yy){
  vec3 a=normalize(vec3(w.x,yy.x,w.z)-p),b=normalize(vec3(w.y,yy.x,w.z)-p),c=normalize(vec3(w.y,yy.y,w.z)-p),d=normalize(vec3(w.x,yy.y,w.z)-p);
  return max(0.0,-.5*(liveEdge(a,b,n)+liveEdge(b,c,n)+liveEdge(c,d,n)+liveEdge(d,a,n)));
}
vec3 liveSkyE(vec3 p,vec3 n,vec3 o,float steps){
  vec3 e=vec3(0.0);
  if(liveSky.r+liveSky.g+liveSky.b<1e-5)return e;
  for(int i=0;i<3;i++){
    vec4 w=liveWin[i];vec2 yy=liveWinY[i];
    if(p.z<=w.z+.005)continue;
    float ff=liveWindow(p,n,w,yy);if(ff<1e-4)continue;
    float v=1.0;
    if(steps>0.5){
      vec3 t=vec3(mix(clamp(o.x,w.x,w.y),(w.x+w.y)*.5,.5),mix(clamp(o.y,yy.x,yy.y),(yy.x+yy.y)*.5,.5),w.z);
      vec3 d=t-o;float dist=length(d);d/=dist;
      v=liveShadow(o,d,dist-.06,clamp(dist/(.5*min(w.y-w.x,yy.y-yy.x)),1.5,14.0),steps);
    }
    e+=liveSky*ff*v;
  }
  return e;
}
bool liveInWindow(vec3 h){
  for(int i=0;i<3;i++){vec4 w=liveWin[i];vec2 yy=liveWinY[i];if(h.x>w.x&&h.x<w.y&&h.y>yy.x&&h.y<yy.y)return true;}
  return false;
}
// F05 fixtures: discs aimed down (downlights, rail spots), a sphere (the dining pendant) and lines
// (cove strips: only above their lip; kitchen washes), as bake_house.py places them.
vec3 liveLampE(vec3 p,vec3 n,vec3 o,float shadowSteps){
  vec3 e=vec3(0.0);if(liveLamps<.01)return e;
  vec3 c1=vec3(0.0),c2=vec3(0.0),l1=vec3(0.0),l2=vec3(0.0);float s1=0.0,s2=0.0,t1=0.0,t2=0.0;
  for(int i=0;i<${MAX_PTS};i++){
    vec3 L=livePt[i].xyz-p;float d2=dot(L,L);if(d2>20.0)continue;   // beyond 4.5 m a fixture adds under 2 % of the bounce
    float d=sqrt(d2);vec3 l=L/d;
    float cr=max(dot(n,l),0.0);if(cr<=0.0)continue;
    vec3 c;
    if(livePtInfo[i].y<.5)c=livePtCol[i]*(livePt[i].w/PI*max(l.y,0.0)*cr/max(d2,.01));
    else{float r=livePtInfo[i].x;c=livePtCol[i]*(livePt[i].w*r*r/max(d2,r*r)*cr);}
    e+=c;float s=dot(c,vec3(.2126,.7152,.0722));
    if(s>s1){s2=s1;c2=c1;l2=l1;t2=t1;s1=s;c1=c;l1=l;t1=d;}else if(s>s2){s2=s;c2=c;l2=l;t2=d;}
  }
  if(shadowSteps>.5){
    if(s1>0.0)e-=c1*(1.0-liveShadow(o,l1,t1-.12,10.0,shadowSteps));
    if(s2>0.0)e-=c2*(1.0-liveShadow(o,l2,t2-.12,10.0,shadowSteps));
  }
  for(int i=0;i<${MAX_LNS};i++){
    if(p.y<liveLnN[i].w||(liveLnN[i].w<-1.0&&p.z<-4.2))continue;   // coves: their raised ceiling; washes: the kitchen
    vec3 a=vec3(liveLnA[i].x,liveLnB[i].x,liveLnA[i].y),b=vec3(liveLnA[i].z,liveLnB[i].x,liveLnA[i].w);
    vec3 axis=b-a;float len=length(axis);axis/=len;
    float s=dot(p-a,axis);vec3 u=p-(a+axis*s);float r=max(length(u),.025);u/=r;
    float ce=max(dot(liveLnN[i].xyz,u),0.0),cr=max(dot(n,-u),0.0);
    float q0=-s,q1=len-s;
    float g=q1/(2.0*(r*r+q1*q1))+atan(q1/r)/(2.0*r)-q0/(2.0*(r*r+q0*q0))-atan(q0/r)/(2.0*r);
    e+=liveLnCol[i]*(liveLnB[i].y/PI*ce*cr*g);
  }
  return e*liveLamps;
}
vec4 liveProbeAt(ivec3 c,int face){return texelFetch(liveProbe,ivec2(face*liveProbeDims.x+c.x,c.z*liveProbeDims.y+c.y),0);}
// Bounced light from the probes: trilinear over the 8 around, each weighted by facing and by
// whether p lies within the free depth the probe measured toward it (no light through walls).
vec3 liveBounce(vec3 p,vec3 n){
  vec3 q=p+n*.1,f=clamp((q-liveProbeOrigin)/liveProbeStep,vec3(0.0),vec3(liveProbeDims)-1.001),b=floor(f),t=f-b;
  vec3 sum=vec3(0.0),n2=n*n;float wsum=0.0;
  ivec3 fn=ivec3(n.x>=0.0?0:1,n.y>=0.0?2:3,n.z>=0.0?4:5);
  for(int i=0;i<8;i++){
    vec3 o=vec3(float(i&1),float((i>>1)&1),float((i>>2)&1));
    ivec3 c=ivec3(b+o);vec3 w3=mix(1.0-t,t,o);float w=w3.x*w3.y*w3.z+1e-4;
    vec3 d=q-(liveProbeOrigin+vec3(c)*liveProbeStep),ad=abs(d);float len=length(d);
    float bf=dot(-d/max(len,1e-4),n)*.5+.5;w*=bf*bf+.08;
    int face;float axial;
    if(ad.x>=ad.y&&ad.x>=ad.z){face=d.x>=0.0?0:1;axial=ad.x;}else if(ad.y>=ad.z){face=d.y>=0.0?2:3;axial=ad.y;}else{face=d.z>=0.0?4:5;axial=ad.z;}
    {float md=liveProbeAt(c,face).a;w*=mix(.02,1.0,1.0-smoothstep(md+.02,md+.30,axial));}
    sum+=w*(n2.x*liveProbeAt(c,fn.x).rgb+n2.y*liveProbeAt(c,fn.y).rgb+n2.z*liveProbeAt(c,fn.z).rgb);wsum+=w;
  }
  return PI*sum/max(wsum,1e-5);
}
float liveAO(vec3 p,vec3 n){
  float occ=0.0,sca=1.0;
  for(int i=0;i<5;i++){float h=.10+.12*float(i);occ+=(h-clamp(liveDist(p+n*h),0.0,h))*sca;sca*=.65;}
  return clamp(1.0-occ,.35,1.0);
}
// Irradiance (W/m², as the lightmaps × PI) on a surface at p facing n.
vec3 liveIrradiance(vec3 p,vec3 n){
  vec3 o=p+n*.09,e=vec3(0.0);
  if((liveMask&1)!=0)e+=liveSkyE(p,n,o,liveSteps);
  // By day the sky dominates: the fixtures' shadows are traced at night only.
  if((liveMask&2)!=0)e+=liveLampE(p,n,o,liveSky.r+liveSky.g>1e-3?0.0:liveSteps*.75);
  if((liveMask&4)!=0)e+=liveBounce(p,n)*((liveMask&8)!=0?liveAO(p+n*.02,n):1.0);
  return e;
}
#endif
`;

// Fragment pass that updates the probes (one texel per probe face, ping-pong targets).
const PROBE_FS=`
#define LIVE_LIGHT
${GLSL}
uniform highp sampler2D prevProbe;uniform int frameSeed,rays;uniform float blend;
uvec3 livePcg(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 liveTrace(vec3 q,vec3 dir,out float hitT){
  float tPlane=dir.z<-1e-4?(liveWin[0].z+.02-q.z)/dir.z:1e9,t=.05;
  for(int i=0;i<64;i++){
    if(t>tPlane){hitT=tPlane;return liveInWindow(q+dir*tPlane)?liveSky:vec3(0.0);}
    vec3 p=q+dir*t;if(liveOutside(p))break;
    float d=liveDist(p);
    if(d<.02){
      hitT=t;vec3 n=liveGrad(p);if(dot(n,dir)>0.0)n=-n;
      vec3 o=p+n*.09;
      vec3 e=liveSkyE(p,n,o,6.0)+liveLampE(p,n,o,0.0)+liveBounce(p,n);
      return liveAlbedo(p-n*${(VOX*.5).toFixed(3)})/PI*e;
    }
    t+=max(d,.03);if(t>14.0)break;
  }
  hitT=6.0;return vec3(0.0);
}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy);int nx=liveProbeDims.x,ny=liveProbeDims.y;
  int face=px.x/nx,ix=px.x-face*nx,iz=px.y/ny,iy=px.y-iz*ny;
  vec3 q=liveProbeOrigin+vec3(ix,iy,iz)*liveProbeStep;
  for(int k=0;k<4;k++){float d=liveDist(q);if(d>.14)break;q+=liveGrad(q)*(.17-d);}
  vec4 prev=texelFetch(prevProbe,px,0);
  if(liveDist(q)<.03){gl_FragColor=vec4(0.0);return;}
  vec3 axis=vec3(0.0);axis[face/2]=(face&1)==0?1.0:-1.0;
  vec3 tx=normalize(cross(abs(axis.y)<.9?vec3(0.0,1.0,0.0):vec3(1.0,0.0,0.0),axis)),ty=cross(axis,tx);
  vec3 sum=vec3(0.0);float dsum=0.0,dn=0.0;
  for(int r=0;r<16;r++){
    if(r>=rays)break;
    uvec3 h=livePcg(uvec3(uint(px.x),uint(px.y),uint(frameSeed*16+r)));vec2 u=vec2(h.xy)/4294967295.0;
    float phi=6.2831853*u.x,ct=sqrt(1.0-u.y),st=sqrt(u.y);
    vec3 dir=normalize(tx*cos(phi)*st+ty*sin(phi)*st+axis*ct);
    float hitT;sum+=liveTrace(q,dir,hitT);
    if(ct>.5){dsum+=min(hitT,6.0)*ct;dn+=1.0;}
  }
  vec4 next=vec4(sum/float(rays),dn>0.0?dsum/dn:prev.a);
  gl_FragColor=mix(prev,next,blend);
}`;

// ---------------------------------------------------------------- the sun over Valencia
const LAT=39.46,LON=-.38,FACADE_AZ=10;
const DOY=[15,46,74,105,135,166,196,227,258,288,319,349];
const zone=month=>month>=4&&month<=10?2:1;  // CEST / CET (the switch days themselves are ignored)
// Solar altitude and azimuth (degrees; azimuth from north, clockwise) on the 15th of `month` at
// `minutes` of local clock time (NOAA's approximation, ≈ 0.5° here).
export function sunAt(month,minutes){
  const g=2*Math.PI/365*(DOY[month-1]-1+(minutes/60-12)/24);
  const eqt=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
  const decl=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
  const ha=((minutes+eqt+4*LON-60*zone(month))/4-180)*Math.PI/180,lat=LAT*Math.PI/180;
  const cz=Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.cos(ha);
  const alt=90-Math.acos(Math.max(-1,Math.min(1,cz)))*180/Math.PI;
  const az=(Math.atan2(Math.sin(ha),Math.cos(ha)*Math.sin(lat)-Math.tan(decl)*Math.cos(lat))*180/Math.PI+540)%360;
  return {alt,az};
}
// Sunrise and sunset (minutes of local time) of the 15th of `month`.
export function daylight(month){
  const cross=(a,b)=>{for(let i=0;i<30;i++){const m=(a+b)/2;(sunAt(month,m).alt> -.833)===(sunAt(month,a).alt> -.833)?a=m:b=m;}return (a+b)/2;};
  return {rise:cross(180,720),set:cross(720,1320)};
}
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const mix3=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
// The sky seen through the facade (radiance and colour) for the sun at alt/az. 1 at 30° of sun:
// the bake's sky panels. Lower sun, dimmer and warmer; under the horizon, blue twilight. When the
// low sun stands in front of the facade (summer mornings and evenings) the window sees the bright
// sky around it. The sun's own beam never comes in (owner): it is not modelled.
export function skyFor(alt,az){
  const s=Math.sin(Math.max(alt,0)*Math.PI/180),ref=Math.sin(30*Math.PI/180);
  let k=smooth(-7,10,alt)*(.22+.78*Math.min(1.25,Math.pow(s/ref,.6)));
  const facing=Math.max(0,Math.cos((az-FACADE_AZ)*Math.PI/180));
  k*=1+.7*facing*Math.pow(1-s,3)*smooth(-3,2,alt);
  let col=mix3(DAY,[1,.64,.42],1-smooth(2,28,alt));
  col=mix3(col,[.42,.52,1],smooth(1,-6,alt));
  return {scale:k,color:col,sunInFront:alt>0&&facing>.02};
}

// ---------------------------------------------------------------- voxels and distance field
function edt1d(f,n,d,v,z){
  let k=0;v[0]=0;z[0]=-1e20;z[1]=1e20;
  for(let q=1;q<n;q++){
    let s;
    for(;;){const p=v[k];s=((f[q]+q*q)-(f[p]+p*p))/(2*q-2*p);if(s<=z[k]){k--;if(k<0){k=0;break;}}else break;}
    if(k===0&&s<=z[0]){v[0]=q;z[0]=-1e20;z[1]=1e20;continue;}
    k++;v[k]=q;z[k]=s;z[k+1]=1e20;
  }
  k=0;for(let q=0;q<n;q++){while(z[k+1]<q)k++;const p=v[k];d[q]=(q-p)*(q-p)+f[p];}
}
const avgCache=new WeakMap();
function averageColor(tex){
  const img=tex?.image;if(!img||!img.width)return null;
  if(avgCache.has(img))return avgCache.get(img);
  let out=null;
  try{
    const c=document.createElement('canvas');c.width=c.height=8;const g=c.getContext('2d',{willReadFrequently:true});
    g.drawImage(img,0,0,8,8);const px=g.getImageData(0,0,8,8).data;const sum=[0,0,0];
    for(let i=0;i<px.length;i+=4)for(let a=0;a<3;a++){const v=px[i+a]/255;sum[a]+=v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);}
    out=sum.map(v=>v/64);
    if(tex.colorSpace!==THREE.SRGBColorSpace)out=out.map(v=>Math.pow(v,1/2.2));  // data textures: rough guess
  }catch{out=null;}
  avgCache.set(img,out);return out;
}
// Albedos of the exported surfaces as the bake has them (bake_house.py `colors`): walls in lime
// paint, ceilings in white plastic paint, porcelain floors (oak east of the salon's west wall
// in the vestidor interior only). The room modules' furniture: colour × mean of its map, as
// dump_runtime.js gives the bake's occluders.
const BAKE={wall:[.70,.63,.55],paint:[.82,.80,.76],floor:[.46,.37,.28],porcelain:[.64,.60,.53],wood:[.38,.31,.23],linen:[.83,.79,.70],fabric:[.34,.29,.24],rug:[.45,.38,.29],
  dark:[.025,.022,.018],bronze:[.12,.07,.035],white:[.8,.78,.72],stone:[.64,.58,.50],kitchenStone:[.64,.58,.50],kitchenCrosscut:[.64,.58,.50],blackstone:[.045,.038,.029],art:[.69,.62,.51],
  kitchenOak:[.30,.22,.15],kitchenFabric:[.34,.29,.23],kitchenBronze:[.16,.11,.06],kitchenDark:[.025,.022,.018],ovenGlass:[.012,.014,.012],ovenWindow:[.015,.018,.015],
  ovenDisplay:[.05,.08,.07],sinkSteel:[.23,.24,.22],hobMark:[.08,.08,.07],lacquer:[.62,.57,.49],sage:[.19,.20,.12],clay:[.40,.13,.06],melamine:[.66,.62,.56],
  anthracite:[.045,.045,.042],wallTile:[.66,.62,.56],glossWhite:[.85,.84,.82],mirror:[.05,.05,.05],copper:[.45,.25,.15],nickel:[.45,.44,.42],rawMetal:[.38,.37,.35]};
const OAK=[[5.084,-3.674,7.295,1.0]];
function exportedAlbedo(ex,cx,cz,ny){
  if(ex==='wall')return Math.abs(ny)>.5?BAKE.paint:BAKE.wall;
  if(ex==='floor'||ex==='tile')return OAK.some(([x0,z0,x1,z1])=>cx>=x0&&cx<=x1&&cz>=z0&&cz<=z1)?BAKE.floor:BAKE.porcelain;
  return BAKE[ex]||null;
}
function albedoOf(m,exported){
  const base=m.color?[m.color.r,m.color.g,m.color.b]:[.6,.6,.6];
  const t=averageColor(m.map);const a=t?base.map((v,i)=>v*t[i]):base;
  if(exported==='dark'||exported==='blackstone')return a.map(v=>Math.min(v,.12));
  return a.map(v=>Math.min(.86,Math.max(.02,v)));
}
function shownChain(o){for(let n=o;n;n=n.parent)if(!n.visible)return false;return true;}
// Occupancy + albedo of every opaque surface in the grid, then the exact distance transform.
// Door leaves (userData.door) are voxelized apart from the rest, so that opening or closing one
// only redoes their few triangles and the distance transform (doorsMoved below): a closed door
// blocks the live light and the probes, an open one lets them through.
export function buildField(scene){
  const fixed=voxelize(scene,o=>!doorOf(o)),field=finishField(fixed,voxelize(scene,doorOf));
  field.fixed=fixed;return field;
}
function doorOf(o){return !!o.userData.door;}
function voxelize(scene,want){
  const [nx,ny,nz]=DIMS,N=nx*ny*nz,occ=new Uint8Array(N),alb=new Float32Array(N*3);
  const box=new THREE.Box3(new THREE.Vector3(...MIN),new THREE.Vector3(...MAX)),wb=new THREE.Box3();
  const A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),M=new THREE.Matrix4(),IM=new THREE.Matrix4();
  let tris=0;const albedos={};
  const mark=(x,y,z,c)=>{
    const i=Math.floor((x-MIN[0])/VOX),j=Math.floor((y-MIN[1])/VOX),k=Math.floor((z-MIN[2])/VOX);
    if(i<0||j<0||k<0||i>=nx||j>=ny||k>=nz)return;
    const v=(k*ny+j)*nx+i;if(occ[v]<255){occ[v]++;alb[v*3]+=c[0];alb[v*3+1]+=c[1];alb[v*3+2]+=c[2];}
  };
  scene.traverse(o=>{
    if(!o.isMesh||o.isSkinnedMesh||!want(o)||!shownChain(o))return;
    const m=[o.material].flat()[0];if(!m||m.isShaderMaterial||m.isMeshBasicMaterial)return;
    const ex=o.userData.exported?.material;if(SKIP.has(ex))return;
    if((m.transmission||0)>0||(m.transparent&&m.opacity<.6)||m.userData?.translucency>0||/^(Cortina|Estor)/.test(o.name))return;  // sheers and blinds scatter the light
    const geo=o.geometry,pos=geo.getAttribute('position');if(!pos)return;
    if(!geo.boundingBox)geo.computeBoundingBox();
    const count=o.isInstancedMesh?o.count:1,col=albedoOf(m,ex),index=geo.index;albedos[(ex||o.name||m.name||m.type)]=col.map(v=>+v.toFixed(2));
    for(let n=0;n<count;n++){
      M.copy(o.matrixWorld);if(o.isInstancedMesh){o.getMatrixAt(n,IM);M.multiply(IM);}
      wb.copy(geo.boundingBox).applyMatrix4(M);if(!wb.intersectsBox(box))continue;
      const start=geo.drawRange.start,end=Math.min(index?index.count:pos.count,start+geo.drawRange.count);
      for(let t=start;t+2<end;t+=3){
        const a=index?index.getX(t):t,b=index?index.getX(t+1):t+1,c=index?index.getX(t+2):t+2;
        A.fromBufferAttribute(pos,a).applyMatrix4(M);B.fromBufferAttribute(pos,b).applyMatrix4(M);C.fromBufferAttribute(pos,c).applyMatrix4(M);
        if(Math.max(A.x,B.x,C.x)<MIN[0]||Math.min(A.x,B.x,C.x)>MAX[0]||Math.max(A.z,B.z,C.z)<MIN[2]||Math.min(A.z,B.z,C.z)>MAX[2]||Math.max(A.y,B.y,C.y)<MIN[1]||Math.min(A.y,B.y,C.y)>MAX[1])continue;
        tris++;
        let tc=col;
        if(ex&&o.userData.exported){
          const ux=B.x-A.x,uy=B.y-A.y,uz=B.z-A.z,vx=C.x-A.x,vy=C.y-A.y,vz=C.z-A.z,nx_=uy*vz-uz*vy,ny_=uz*vx-ux*vz,nz_=ux*vy-uy*vx,l=Math.hypot(nx_,ny_,nz_)||1;
          tc=exportedAlbedo(ex,(A.x+B.x+C.x)/3,(A.z+B.z+C.z)/3,ny_/l)||col;
        }
        const e=Math.max(A.distanceTo(B),B.distanceTo(C),C.distanceTo(A)),s=Math.max(1,Math.ceil(e/(VOX*.5)));
        for(let i=0;i<=s;i++)for(let j=0;i+j<=s;j++){
          const u=i/s,v=j/s,w=1-u-v;
          mark(A.x*w+B.x*u+C.x*v,A.y*w+B.y*u+C.y*v,A.z*w+B.z*u+C.z*v,tc);
        }
      }
    }
  });
  return {occ,alb,tris,albedos};
}
// Both occupancies together, then the exact distance transform (≈ 40 ms of the build).
function finishField(a,b){
  const [nx,ny,nz]=DIMS,N=nx*ny*nz,occ=new Uint8Array(N),alb=new Float32Array(N*3);
  for(let v=0;v<N;v++){
    const n=a.occ[v]+b.occ[v];if(!n)continue;occ[v]=Math.min(255,n);
    for(let c=0;c<3;c++)alb[v*3+c]=a.alb[v*3+c]+b.alb[v*3+c];
  }
  const tris=a.tris+b.tris,albedos={...a.albedos,...b.albedos};
  // Squared distance in voxels: separable 1D transforms along x, y and z.
  const f=new Float32Array(N);for(let v=0;v<N;v++)f[v]=occ[v]?0:1e10;
  const L=Math.max(nx,ny,nz),src=new Float32Array(L),dst=new Float32Array(L),vv=new Int32Array(L),zz=new Float32Array(L+1);
  for(let k=0;k<nz;k++)for(let j=0;j<ny;j++){const o=(k*ny+j)*nx;for(let i=0;i<nx;i++)src[i]=f[o+i];edt1d(src,nx,dst,vv,zz);for(let i=0;i<nx;i++)f[o+i]=dst[i];}
  for(let k=0;k<nz;k++)for(let i=0;i<nx;i++){for(let j=0;j<ny;j++)src[j]=f[(k*ny+j)*nx+i];edt1d(src,ny,dst,vv,zz);for(let j=0;j<ny;j++)f[(k*ny+j)*nx+i]=dst[j];}
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){for(let k=0;k<nz;k++)src[k]=f[(k*ny+j)*nx+i];edt1d(src,nz,dst,vv,zz);for(let k=0;k<nz;k++)f[(k*ny+j)*nx+i]=dst[k];}
  const sdf=new Uint8Array(N),albedo=new Uint8Array(N*4);
  for(let v=0;v<N;v++){
    sdf[v]=Math.min(255,Math.round(Math.sqrt(f[v])*VOX*100));
    if(occ[v]){const n=a.occ[v]+b.occ[v];for(let c=0;c<3;c++)albedo[v*4+c]=Math.round(Math.min(1,alb[v*3+c]/n)*255);albedo[v*4+3]=255;}
  }
  return {sdf,albedo,occ,tris,albedos};
}
function texture3D(data,format){
  const [nx,ny,nz]=DIMS,t=new THREE.Data3DTexture(data,nx,ny,nz);
  t.format=format;t.type=THREE.UnsignedByteType;t.minFilter=t.magFilter=THREE.LinearFilter;
  t.wrapS=t.wrapT=t.wrapR=THREE.ClampToEdgeWrapping;t.unpackAlignment=1;t.generateMipmaps=false;t.needsUpdate=true;return t;
}
// Ceiling height over (x, z): the first occupied voxel above 1.8 m.
function ceilingAt(occ,x,z){
  const [nx,ny]=DIMS,i=Math.floor((x-MIN[0])/VOX),k=Math.floor((z-MIN[2])/VOX);
  for(let j=Math.ceil((1.8-MIN[1])/VOX);j<ny;j++)if(occ[(k*ny+j)*nx+i])return MIN[1]+j*VOX;
  return 2.5;
}

// ---------------------------------------------------------------- lights of F05 in the live area
function fixtures(data,occ){
  const pts=[],lns=[];
  // light_layout.DOWNLIGHTS (salon), rail_spots() (kitchen) and PENDANTS (dining), bake_house.py placement.
  for(const x of [6.743,8.566])for(const z of [-7.171,-6.971,-5.673,-5.472])pts.push({p:[x,ceilingAt(occ,x,z)-.02,z],power:14*.3,kind:0,color:WARM});
  for(const z of [-3.388,-1.111])for(const x of [8.479,9.409,10.339,11.268,12.197])pts.push({p:[x,ceilingAt(occ,x,z)-.125,z],power:22*.3,kind:0,color:WARM});
  pts.push({p:[11.818,1.55+.17,-6.44],power:70,kind:1,r:.17,color:LED});
  for(const ln of data.lightLines||[]){
    if(!/^Cove (Salon|Comedor)|^Wash Cocina/.test(ln.name))continue;
    const [ax,az]=ln.a,[bx,bz]=ln.b,[tx,tz]=ln.toward,up=ln.kind==='up';
    const y=Math.min(ln.y,ceilingAt(occ,(ax+bx)/2,(az+bz)/2)-.03);
    const [h,v]=up?[.12,.30]:[.30,-1],l=Math.hypot(tx*h,v,tz*h);
    lns.push({a:[ax,az,bx,bz],y,power:ln.power*.3,n:[tx*h/l,v/l,tz*h/l],lip:up?ln.y-.10:-9,color:ln.color});
  }
  if(pts.length!==MAX_PTS||lns.length!==MAX_LNS)console.warn('Luz en tiempo real: luminarias',pts.length,lns.length);
  return {pts:pts.slice(0,MAX_PTS),lns:lns.slice(0,MAX_LNS)};
}

// ---------------------------------------------------------------- the controller
// One controller per page: the materials' programs keep the uniform objects they were first
// compiled with, so switching the option off and on again reuses them (rebuild() refreshes the
// field for what changed meanwhile: doors, fireplace, layout variants).
export function createLiveLight({renderer,scene,data,lighting,mobile}){
  let t0=performance.now();
  let field=buildField(scene);
  let buildMs=performance.now()-t0;
  let sdf=texture3D(field.sdf,THREE.RedFormat),alb=texture3D(field.albedo,THREE.RGBAFormat);
  const [pnx,pny,pnz]=PROBE.dims,W=pnx*6,H=pny*pnz;
  const target=()=>new THREE.WebGLRenderTarget(W,H,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false,generateMipmaps:false});
  const rts=[target(),target()];let cur=0;
  const {pts,lns}=fixtures(data,field.occ);
  const pad=(list,f)=>Array.from({length:list.max},(_,i)=>i<list.items.length?f(list.items[i]):f(null));
  const V4=(...a)=>new THREE.Vector4(...a),V3=(...a)=>new THREE.Vector3(...a);
  const wins=(data.sunProtection?.shutters||[]).filter(s=>s.z>-9&&s.x1>MIN[0]&&s.x0<MAX[0]).slice(0,3);
  const uniforms={
    liveSdf:{value:sdf},liveAlb:{value:alb},liveMin:{value:V3(...MIN)},liveSize:{value:V3(...DIMS.map(d=>d*VOX))},
    liveProbe:{value:rts[0].texture},liveProbeOrigin:{value:V3(...PROBE.origin)},liveProbeStep:{value:V3(...PROBE.step)},liveProbeDims:{value:PROBE.dims},
    liveWin:{value:[0,1,2].map(i=>wins[i]?V4(wins[i].x0,wins[i].x1,wins[i].z+.02,0):V4(0,0,-99,0))},
    liveWinY:{value:[0,1,2].map(i=>wins[i]?new THREE.Vector2(wins[i].sill,wins[i].head):new THREE.Vector2())},
    liveMask:{value:15},liveSky:{value:V3()},liveSheer:{value:1},liveSteps:{value:mobile?8:12},liveLamps:{value:1},
    livePt:{value:pad({items:pts,max:MAX_PTS},p=>p?V4(...p.p,p.power):V4())},
    livePtInfo:{value:pad({items:pts,max:MAX_PTS},p=>p?V4(p.r||0,p.kind,0,0):V4())},
    livePtCol:{value:pad({items:pts,max:MAX_PTS},p=>p?V3(...p.color):V3())},livePtCount:{value:pts.length},
    liveLnA:{value:pad({items:lns,max:MAX_LNS},l=>l?V4(...l.a):V4())},
    liveLnB:{value:pad({items:lns,max:MAX_LNS},l=>l?V4(l.y,l.power,0,0):V4())},
    liveLnN:{value:pad({items:lns,max:MAX_LNS},l=>l?V4(...l.n,l.lip):V4())},
    liveLnCol:{value:pad({items:lns,max:MAX_LNS},l=>l?V3(...l.color):V3())},liveLnCount:{value:lns.length}
  };
  const pass=new THREE.ShaderMaterial({uniforms:{...uniforms,prevProbe:{value:rts[0].texture},frameSeed:{value:0},rays:{value:mobile?4:8},blend:{value:1}},
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',fragmentShader:'#define PI 3.141592653589793\n'+PROBE_FS,depthTest:false,depthWrite:false});
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),pass);quad.frustumCulled=false;
  const passScene=new THREE.Scene();passScene.add(quad);const passCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  for(const rt of rts){renderer.setRenderTarget(rt);renderer.setClearColor(0x000000,0);renderer.clear();}
  renderer.setRenderTarget(null);
  let frames=0,warm=60,stable=0;
  // calib: matched to the bake (scripts/tiempo-real.mjs calib, mean luminance of the three salon views):
// sky ×1.25 at the reference sun (the light the live path leaves out: Cycles' world through the
// openings, a second sheer bounce), fixtures ×1.35 (the joinery LED strips and the shelf lights,
// not modelled live).
const state={month:new Date().getMonth()+1,minutes:13*60,night:false,lamps:true,calib:1.25,lampGain:1.35};
  function applySky(){
    const sun=sunAt(state.month,state.minutes),sky=state.night?{scale:0,color:DAY}:skyFor(sun.alt,sun.az);
    uniforms.liveSky.value.set(...sky.color.map(c=>c*sky.scale*SKY*state.calib));
    uniforms.liveLamps.value=state.night||state.lamps?state.lampGain:0;uniforms.liveSheer.value=state.night?1:Math.max(.03,sky.scale);
    warm=Math.max(warm,30);stable=0;
    return {sun,sky};
  }
  applySky();
  return {
    uniforms,get buildMs(){return buildMs;},get tris(){return field.tris;},get albedos(){return field.albedos;},dims:DIMS,state,
    rebuild(){
      t0=performance.now();field=buildField(scene);buildMs=performance.now()-t0;
      sdf.dispose();alb.dispose();sdf=texture3D(field.sdf,THREE.RedFormat);alb=texture3D(field.albedo,THREE.RGBAFormat);
      uniforms.liveSdf.value=pass.uniforms.liveSdf.value=sdf;uniforms.liveAlb.value=pass.uniforms.liveAlb.value=alb;warm=60;stable=0;
    },
    // A door finished opening or closing: its leaves again in the field, the rest as built.
    doorsMoved(){
      t0=performance.now();field={...finishField(field.fixed,voxelize(scene,doorOf)),fixed:field.fixed};
      sdf.image.data.set(field.sdf);alb.image.data.set(field.albedo);sdf.needsUpdate=alb.needsUpdate=true;
      warm=Math.max(warm,30);stable=0;return performance.now()-t0;
    },
    set(next){Object.assign(state,next);return applySky();},
    // Adaptive quality (quality.mjs index, 0 best): fewer shadow steps and probe rays when slow.
    quality(index){uniforms.liveSteps.value=Math.max(4,(mobile?8:12)-2*index);pass.uniforms.rays.value=Math.max(2,(mobile?4:8)-index);},
    // Once per frame before the scene: one probe update (every frame while the light changes,
    // every fourth once it has settled; the probes converge in ~2 s).
    frame(){
      frames++;
      if(warm<=0&&stable++%4!==0)return;
      const next=1-cur;
      pass.uniforms.prevProbe.value=rts[cur].texture;pass.uniforms.frameSeed.value=frames;
      pass.uniforms.blend.value=frames<=1?1:warm>0?.18:.06;
      const prior=renderer.getRenderTarget(),auto=renderer.autoClear;renderer.autoClear=false;
      renderer.setRenderTarget(rts[next]);renderer.render(passScene,passCam);renderer.setRenderTarget(prior);renderer.autoClear=auto;
      cur=next;uniforms.liveProbe.value=rts[cur].texture;if(warm>0)warm--;
    },
    dispose(){sdf.dispose();alb.dispose();rts.forEach(r=>r.dispose());pass.dispose();quad.geometry.dispose();}
  };
}
export const LIVE_GLSL=GLSL;
// Switches every lit material of the scene to the live light (or back): the LIVE_LIGHT define
// gives them their own programs; off, they go back to the very programs of the bake.
export function setLiveDefine(scene,on){
  liveHooks.on=on;liveHooks.pars=on?GLSL:'';
  const seen=new Set();let n=0;
  scene.traverse(o=>{for(const m of [o.material].flat()){
    if(!m||seen.has(m))continue;seen.add(m);
    if(!(m.userData?.bakedLit||m.userData?.runtimeLit||m.userData?.vertexLit))continue;
    m.defines??={};if(on)m.defines.LIVE_LIGHT='';else delete m.defines.LIVE_LIGHT;m.needsUpdate=true;n++;
  }});
  return n;
}
