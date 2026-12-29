// Luz estacional. Desktop caches separate sky and fixture irradiance
// in a surface atlas and a volume. Phones shade per pixel with two sets of bounce probes.
// Date, time and orientation scale the sky without restarting either solver.
// A direct link may reuse the initial field from scripts/precalcular-luz.mjs.
// After any interaction the normal solver works from the current geometry.
//
// - The scene the visitor sees (house.bin and the room modules' furniture) is voxelised at 7 cm
//   into a coverage and distance field of the whole flat (weighted 3D Euclidean distance transform,
//   Felzenszwalb; RG8, 270 × 42 × 144, 3.3 MB of GPU memory) and an albedo grid at 14 cm (RGBA8,
//   0.8 MB). Glass, sheers and LEDs stay out of it; LEDs go to an emission volume (14 cm, 1.6 MB). The build is sliced over frames (the tour keeps
//   running). Door leaves are voxelized apart: when one stops moving only its region of the field
//   is redone (≈ 30 ms), so a closed door blocks the light and the probes and an open one lets
//   them through.
// - Rooms: data.rooms boxes plus the entrance and the bedrooms' hall, grouped in light zones
//   (rooms open to each other share one: day zone, suite...). A fixture or window lights only
//   pixels of its own zone (no light through walls without tracing every lamp). The live light
//   covers the rooms around the camera (its zone and the rooms within reach, eight boxes at most),
//   fading in over half a second as their probes settle; the rest of the flat keeps the bake.
// - Daylight is what the bake models (scripts/bake_house.py): each L01 opening is a sky panel
//   (north-facing facade). Each pixel
//   takes the exact irradiance of the nearest panels of its zone (Lambert's polygon formula)
//   times a soft shadow. A finer two-level grid resolves the remaining near-field light
//   exchange once in the camera pass, including the surfaces outside the frame.
// - The sky's radiance and colour follow the real sun over Valencia (39.46 N, 0.38 W) for the
//   chosen date and time. Only the diffuse sky enters this pass.
// - At night (or by day with the lights on) F05's fixtures as the bake places them
//   (light_layout.py): downlights, rail spots, pendants (discs and spheres in closed form, the two
//   strongest with distance-field shadows), recessed wall lights and sconces, cove strips and
//   washes; the nearest of the active zones (24 points, 12 lines).
// - Bounced light: 31 x 4 x 16 irradiance probes over the flat (ambient cube + mean free depth
//   per face), a simplified DDGI, updated only around the camera. Each frame a fragment pass
//   shoots a few cosine rays per probe face through the distance field; hits are shaded with
//   the same direct light and last frame's probes (so the bounces add up over frames).
// With the option off nothing here is loaded and no shader changes (liveHooks.on false, no
// LIVE_LIGHT define): the tour is the baked one, pixel for pixel.
import {houseMaps,housePass} from '../../casa-circuitos.mjs?v=1fff40809d';
import {circuit} from '../../circuitos.mjs?v=f232b6bdee';
import {surfaceDraws,cutout,averageColor,diffuseSurface,canvasSignature} from '../../superficies-luz.mjs?v=c82d135667';
import {createGrid,withMovers,WIDTH,MAX_WIN,MAX_PTS,MAX_LNS,ALL_PTS,ALL_LNS} from '../../geometria-luz.mjs?v=0e647dae60';
import {ContactCache} from '../../contacto.mjs?v=404816351c';
import {SOLID,cellRaster,opacity,distanceSeed,shadowFieldGLSL} from '../../sombras.mjs?v=a3a9bc1ee2';
import * as THREE from '../../assets/three.module.js';
import {liveHooks,EXTRA_ROOMS} from '../../lighting.mjs?v=3f26e794f3';

// The flat (L01, x 0-18.63, z -9.76-0), even sizes so the 14 cm albedo grid spans the same box.
const VOX=.07,MIN=[-.07,-.07,-9.87];
const DIMS=[18.80,2.94,9.99].map(s=>2*Math.ceil(s/VOX/2)),ADIMS=DIMS.map(d=>d/2);
const MAX=MIN.map((m,i)=>m+DIMS[i]*VOX);
const PROBE={origin:[.35,.30,-9.45],step:[.6,.63,.6],dims:[31,4,16]};   // y 0.30 to 2.19: none in the false-ceiling void
const SKY=180*.30/Math.PI;     // bake_house.py: SKY W/m² sky panels, area() power ×.30, Lambertian
const DAY=[1,.97,.93],WARM=[1,.84,.68],LED=[1,.78,.58];
// Array capacities. Keep expensive loop bounds in uniforms to limit shader expansion.
const MAX_PORTALS=10,MAX_ROOMS=8,ROOM_IDS=16;
const SKIP=new Set(['glass','curtain','led','ledStrip']);
// Desktop (computed once): gains of the sky, fixtures and bounce against the Cycles reference.
const CAL=[1,1.6,2.0],CAL_MOBILE=[1,1.6,1.6];   // phones: v2's (no final gather)
const GATHER_RAYS=32,GATHER_GAIN=1.1;
// The bake's level per room against local Cycles renders (median log2 ratio of the baked viewer,
// v3 references, day and night averaged): games room −1.1 stops, girls' room −0.7, entrance
// +0.2; the rest within ±0.05. With «Luz en tiempo real» on, rooms still on the bake are scaled by
// this so they meet the live rooms (calibrated against Cycles) at the same level. Desktop only.
const BAKED_GAIN={'*':1,'Juegos e invitados':2.1,'Dormitorio niñas':1.6,'Recibidor':.87};
const REACH=4.5,LEAVE=5.5;   // a room box within REACH of the camera turns live; beyond LEAVE it goes back to the bake

// Irradiance is linear per colour channel. Store two independent solutions for
// the current geometry: white sky at SKY and fixtures at unit gain. Sun direction
// and direct shadows are independent of these solutions (app.js).
// ---------------------------------------------------------------- GLSL shared by surfaces and probes
const GLSL=`
#ifndef LIVE_LIGHT
#define LIVE_SHEER_F 1.0
#else
uniform vec3 liveCal;   // gains of sky, fixtures and bounce against Cycles (scripts/tiempo-real-calib.py)
#define LIVE_SHEER_F mix(1.0,liveSheer,liveWeight(lpWorld))
uniform highp sampler3D liveSdf,liveAlb,liveEmit;uniform vec3 liveMin,liveSize;uniform float liveLed;
uniform int liveProbeY;uniform highp sampler2D liveProbe;uniform vec3 liveProbeOrigin,liveProbeStep;uniform ivec3 liveProbeDims;
// Keep the eight neighbours in a loop. A literal bound lets Metal inline
// every texture lookup in both revisions, for every material in the home.
uniform int liveCorners,liveWindows,livePoints,liveLines,livePanels,liveGatherRays,liveMarchSteps;
uniform int livePortalCount;
uniform vec2 livePortalReturn[${MAX_PORTALS}];
uniform vec4 livePortal[${MAX_PORTALS}],livePortalInfo[${MAX_PORTALS}];
uniform int liveMask;uniform vec4 liveWin[${MAX_WIN}];uniform vec2 liveWinY[${MAX_WIN}];uniform vec3 liveSky;uniform float liveSteps,liveLamps,liveSheer;
#if defined(LIVE_MOBILE)||defined(LIVE_FEW)
#define LIVE_PTS ${MAX_PTS}
#define LIVE_LNS ${MAX_LNS}
#else
#define LIVE_PTS ${ALL_PTS}
#define LIVE_LNS ${ALL_LNS}
#endif
uniform vec4 livePt[LIVE_PTS],livePtInfo[LIVE_PTS];uniform vec3 livePtCol[LIVE_PTS];
uniform vec4 liveLnA[LIVE_LNS],liveLnB[LIVE_LNS],liveLnN[LIVE_LNS];uniform vec3 liveLnCol[LIVE_LNS];
uniform highp usampler2D liveRooms;uniform int liveSlotOf[${ROOM_IDS}];uniform float liveRoomW[${MAX_ROOMS}];uniform int liveRoomZ[${MAX_ROOMS}];uniform vec2 liveRoomG[${MAX_ROOMS}];
${shadowFieldGLSL(VOX)}
bool liveOutside(vec3 p){vec3 u=(p-liveMin)/liveSize;return any(lessThan(u,vec3(-.02)))||any(greaterThan(u,vec3(1.02)));}
vec3 liveGrad(vec3 p){const vec2 k=vec2(1.0,-1.0);const float e=.05;
  vec3 g=k.xyy*liveDist(p+k.xyy*e)+k.yyx*liveDist(p+k.yyx*e)+k.yxy*liveDist(p+k.yxy*e)+k.xxx*liveDist(p+k.xxx*e);
  return g/max(length(g),1e-5);}
// Non-finite (NaN, ±Inf) to 0 and the rest clamped to what a half float holds: one bad sample
// must not reach the probes, which feed each other, or the temporal history of the frame.
// Bit test, not isnan(): fast-math compilers may fold that away.
vec3 liveFinite(vec3 v){
  bvec3 bad=equal(floatBitsToUint(v)&uvec3(0x7f800000u),uvec3(0x7f800000u));
  return any(bad)?vec3(0.0):clamp(v,vec3(0.0),vec3(6e4));
}
// Light map and volume in RGB10_A2 (4 bytes a texel instead of 8): each channel log2 of the
// irradiance over 2^-12..2^8 W/m² in 1024 steps (1.4 % each, dithered when written), alpha the
// coverage; filtered premultiplied like before, so texels with no triangle stay out of the mean.
vec3 liveEnc(vec3 e,vec2 seed){float d=(fract(sin(dot(seed,vec2(12.9898,78.233)))*43758.5453)-.5)/1023.0;
  return clamp((log2(max(e,vec3(2.45e-4)))+12.0)/20.0+d,0.0,1.0);}
vec3 liveDec(vec3 c){return exp2(c*20.0-12.0)-2.44e-4;}
vec3 liveAlbedo(vec3 p){vec4 a=texture(liveAlb,(p-liveMin)/liveSize);return a.a>.02?a.rgb/a.a:vec3(.5);}
// Rooms: a 7 cm plan map of which room each cell belongs to (flooded from the plan's room boxes
// through free space, walls and closed doors as borders, then into the walls up to their
// middle), so a room's light ends inside its walls and doors, never on a straight line across
// its floor or ceiling where a plan box happens to stop. liveSlotOf: the active slot of each
// room (-1: not active, baked).
int liveSlot(vec3 p){
  ivec2 c=ivec2(floor((p.xz-liveMin.xz)/${VOX.toFixed(2)}));
  if(c.x<0||c.y<0||c.x>=${DIMS[0]}||c.y>=${DIMS[2]})return -1;
  int id=int(texelFetch(liveRooms,c,0).r&15u);
  return id==0?-1:liveSlotOf[id];
}
// Where the live light replaces the bake: the active rooms (each fading in as its probes
// settle), indoors only.
float liveWeight(vec3 p){
  if(p.y<-.05||p.y>2.9)return 0.0;
  int s=liveSlot(p);return s<0?0.0:liveRoomW[s];
}
// The bake where the live light is not (rooms out of reach, and under a room's fade-in), scaled
// per room to the live light's level (BAKED_GAIN): the bake clamps the indirect light and is
// darker than the live light calibrated against Cycles, so far rooms looked darker than near ones.
uniform float liveBakeG[${ROOM_IDS}];
float liveBakedGain(vec3 p,vec3 n){
  p+=n*.1;   // the room the face looks into: a wall's two faces belong to two rooms
  ivec2 c=ivec2(floor((p.xz-liveMin.xz)/${VOX.toFixed(2)}));
  if(c.x<0||c.y<0||c.x>=${DIMS[0]}||c.y>=${DIMS[2]}||p.y<-.05||p.y>2.9)return 1.0;
  return liveBakeG[int(texelFetch(liveRooms,c,0).r&15u)];
}
// Gain of the room p is in (x: sky, y: fixtures), calibrated against the bake per room.
vec2 liveGain(vec3 p){int s=liveSlot(p);return s<0?vec2(1.0):liveRoomG[s];}
// Use the cell on the lit face of a partition. Unioning neighbours here
// admitted the windows of the room behind thin walls and closed doors.
int liveZone(vec3 p){
  ivec2 c=ivec2(floor((p.xz-liveMin.xz)/${VOX.toFixed(2)}));
  if(c.x<0||c.y<0||c.x>=${DIMS[0]}||c.y>=${DIMS[2]})return 0;
  return int(texelFetch(liveRooms,c,0).r>>4);
}
// Soft shadow toward a light: cone march through the distance field (k: 1/tan of the cone).
float liveShadow(vec3 ro,vec3 rd,float tmax,float k,float steps){
  float res=1.0,depth=0.0,t=.10;   // the fine field handles the first few centimetres
  for(int i=0;i<24;i++){
    if(float(i)>=steps||t>tmax)break;
    vec2 field=liveField(ro+rd*t);
    float stepLength=clamp(field.x,.04,.6);
    depth+=liveExtinction(field,min(stepLength,tmax-t));
    res=min(res,k*field.x/t);if(res<.02)break;
    t+=stepLength;
  }
  res=clamp(res,0.0,1.0);return exp(-depth)*res*res*(3.0-2.0*res);
}
// Irradiance from a Lambertian rectangle of unit radiance (Lambert's formula).
// Edge term with a fitted arccos (Heitz et al. 2016, LTC): no acos per edge.
float liveEdge(vec3 a,vec3 b,vec3 n){
  float x=dot(a,b),y=abs(x),v=(.8543985+(.4965155+.0145206*y)*y)/(3.4175940+(4.1616724+y)*y);
  v=x>0.0?v:.5*inversesqrt(max(1.0-x*x,1e-7))-v;
  return dot(cross(a,b)*v,n);
}
// Sky panel i: x0..x1 at z (liveWin.xyz; w: its zone bit), sill..head (liveWinY). All openings
// of L01 are on the north facade: the room lies at larger z.
vec3 liveDir(vec3 v){return v*inversesqrt(max(dot(v,v),1e-8));}
float liveWindow(vec3 p,vec3 n,vec4 w,vec2 yy){
  vec3 a=liveDir(vec3(w.x,yy.x,w.z)-p),b=liveDir(vec3(w.y,yy.x,w.z)-p),c=liveDir(vec3(w.y,yy.y,w.z)-p),d=liveDir(vec3(w.x,yy.y,w.z)-p);
  return max(0.0,-.5*(liveEdge(a,b,n)+liveEdge(b,c,n)+liveEdge(c,d,n)+liveEdge(d,a,n)));
}
vec3 liveSkyE(vec3 p,vec3 n,vec3 o,float steps,int zone){
  vec3 e=vec3(0.0);
  if(liveSky.r+liveSky.g+liveSky.b<1e-5)return e;
  for(int i=0;i<liveWindows;i++){
    vec4 w=liveWin[i];vec2 yy=liveWinY[i];
    if((zone&int(w.w))==0||p.z<=w.z+.005)continue;
    float ff=liveWindow(p,n,w,yy);if(ff<1e-4)continue;
    float v=1.0;
    if(steps>0.5){
      vec3 t=vec3(mix(clamp(o.x,w.x,w.y),(w.x+w.y)*.5,.5),mix(clamp(o.y,yy.x,yy.y),(yy.x+yy.y)*.5,.5),w.z);
      vec3 d=t-o;float dist=max(length(d),1e-3);d/=dist;
      v=liveShadow(o,d,dist-.06,clamp(dist/(.5*min(w.y-w.x,yy.y-yy.x)),1.5,14.0),steps);
    }
    e+=liveSky*ff*v;
  }
  return e;
}
// Cove strips (only above their lip) and washes: Lambertian lines in closed form.
float lineIntegral(float q,float r){
  return .5*(q/(r*r+q*q)+atan(q/r)/r);
}
vec3 liveLinesE(vec3 p,vec3 n,int zone){
  vec3 e=vec3(0.0);
  for(int i=0;i<liveLines;i++){
    if((zone&int(liveLnB[i].z))==0||p.y<liveLnN[i].w)continue;   // coves: only their raised ceiling
    vec3 a=vec3(liveLnA[i].x,liveLnB[i].x,liveLnA[i].y),b=vec3(liveLnA[i].z,liveLnB[i].x,liveLnA[i].w);
    vec3 axis=b-a;float len=max(length(axis),1e-3);axis/=len;
    float s=dot(p-a,axis);vec3 u=p-(a+axis*s);float r=max(length(u),.025);u/=r;
    float ce=max(dot(liveLnN[i].xyz,u),0.0),cr=max(dot(n,-u),0.0);
    float q0=-s,q1=len-s;
    if(ce*cr<=0.)continue;
    float g=lineIntegral(q1,r)-lineIntegral(q0,r);
#ifdef LIVE_HQ
    // Sample equal angles, not equal lengths. The nearest part of a long
    // strip subtends most of the light. Each interval keeps its exact flux.
    // Recessed coves light only the short path to their ceiling.
    if(liveLnN[i].w<0.&&r>.26&&g*ce*cr>.0005){
      float start=atan(q0/r),stepAngle=(atan(q1/r)-start)/3.;
      float prev=lineIntegral(q0,r);
      for(int j=0;j<3;j++){
        float angle=start+stepAngle*float(j+1);
        float end=lineIntegral(r*tan(angle),r);
        vec3 ray=axis*(r*tan(angle-.5*stepAngle))-r*u-n*.08;
        float d=max(.001,length(ray));
        float vis=liveShadow(p+n*.08,ray/d,d-.16,clamp(2./stepAngle,2.,12.),16.);
        g-=(1.-vis)*(end-prev);
        prev=end;
      }
    }
#endif
    e+=liveLnCol[i]*(liveLnB[i].y/PI*ce*cr*max(0.,g));
  }
  return e;
}
// F05 fixtures of p's zone: discs aimed down (downlights, rail spots, wall lights), spheres
// (pendants) and lines (cove strips: only above their lip; washes), as bake_house.py places them.
vec3 liveLampE(vec3 p,vec3 n,vec3 o,float shadowSteps,int zone){
  vec3 e=vec3(0.0);if(liveLamps<.01||zone==0)return e;
  vec3 c1=vec3(0.0),c2=vec3(0.0),l1=vec3(0.0),l2=vec3(0.0);float s1=0.0,s2=0.0,t1=0.0,t2=0.0;
  for(int i=0;i<livePoints;i++){
    if((zone&int(livePtInfo[i].z))==0)continue;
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
    // The march stops 35 cm short of the fixture: near a ceiling the 7 cm field is too coarse
    // for a ray that grazes it (blotches on walls and ceilings of the low bedrooms).
    if(s1>0.0&&t1>.6)e-=c1*(1.0-liveShadow(o,l1,t1-.35,8.0,shadowSteps));
    if(s2>0.0&&t2>.6)e-=c2*(1.0-liveShadow(o,l2,t2-.35,8.0,shadowSteps));
  }
  return (e+liveLinesE(p,n,zone))*liveLamps;
}
// Probe texture: x = probe x · 6 + face, y = probe z · ny + probe y (a box of probes is one rectangle).
vec3 liveSkyFactor(){return liveSky/${SKY.toFixed(8)};}
vec4 liveProbeAt(ivec3 c,int face){
  ivec2 at=ivec2(c.x*6+face,c.z*liveProbeDims.y+c.y);
#ifdef LIVE_MOBILE
  vec4 v=texelFetch(liveProbe,at,0);
  v.rgb*=liveSkyFactor();
  if(liveLamps>0.0)v.rgb+=liveLamps*texelFetch(liveProbe,at+ivec2(0,${PROBE.dims[1]*PROBE.dims[2]}),0).rgb;
  return v;
#else
  return texelFetch(liveProbe,at+ivec2(0,liveProbeY),0);
#endif
}
// Bounced light from the probes: trilinear over the 8 around, each weighted by facing and by
// whether p lies within the free depth the probe measured toward it (no light through walls).
vec3 liveBounce(vec3 p,vec3 n){
  vec3 q=p+n*.1,f=clamp((q-liveProbeOrigin)/liveProbeStep,vec3(0.0),vec3(liveProbeDims)-1.001),b=floor(f),t=f-b;
  vec3 sum=vec3(0.0),n2=n*n;float wsum=0.0;
  int zone=liveZone(q);
  ivec3 fn=ivec3(n.x>=0.0?0:1,n.y>=0.0?2:3,n.z>=0.0?4:5);
  for(int i=0;i<liveCorners;i++){
    vec3 o=vec3(float(i&1),float((i>>1)&1),float((i>>2)&1));
    ivec3 c=ivec3(b+o);vec3 w3=mix(1.0-t,t,o);float w=w3.x*w3.y*w3.z+1e-4;
    vec3 centre=liveProbeOrigin+vec3(c)*liveProbeStep;
    vec3 d=q-centre,ad=abs(d);float len=length(d);
    if((zone&liveZone(centre))==0)continue;
    float bf=dot(-d/max(len,1e-4),n)*.5+.5;w*=bf*bf+.08;
    int face;float axial;
    if(ad.x>=ad.y&&ad.x>=ad.z){face=d.x>=0.0?0:1;axial=ad.x;}else if(ad.y>=ad.z){face=d.y>=0.0?2:3;axial=ad.y;}else{face=d.z>=0.0?4:5;axial=ad.z;}
    {float md=liveProbeAt(c,face).a;if(md<=0.0)continue;w*=mix(.02,1.0,1.0-smoothstep(md+.02,md+.30,axial));}
    sum+=w*(n2.x*liveProbeAt(c,fn.x).rgb+n2.y*liveProbeAt(c,fn.y).rgb+n2.z*liveProbeAt(c,fn.z).rgb);wsum+=w;
  }
  return liveFinite(PI*sum/max(wsum,1e-5));
}
// A doorway subtends a finite solid angle. Integrate the rectangle against
// the receiving normal and sample the incident hemisphere on the source
// side. This supplements paths missed by the sparse gather in dark rooms.
// Use the larger estimate, since both estimators sample the same transport.
vec3 liveThroughDoors(vec3 p,vec3 n,int zone){
  vec3 e=vec3(0.0);
  for(int i=0;i<livePortalCount;i++){
    vec4 meta=livePortalInfo[i],door=livePortal[i];
    vec2 axis=normalize(door.zw-door.xy),across=vec2(-axis.y,axis.x);
    vec2 mid=(door.xy+door.zw)*.5;
    float side=dot(p.xz-mid,across);
    int target=side>0.0?int(meta.x):int(meta.y);
    if((target&zone)==0||abs(side)<.03)continue;
    vec3 centre=vec3(mid.x,meta.z*.5,mid.y);
    vec3 d=centre-(p+.09*n);
    float len=length(d);if(len>5.0||len<.05)continue;
    vec3 source=-sign(side)*vec3(across.x,0.0,across.y);
    vec3 halfWidth=vec3(axis.x,0.0,axis.y)*(.5*distance(door.xy,door.zw));
    vec3 up=vec3(0.0,meta.z*.5,0.0);
    vec3 a=liveDir(d-halfWidth-up),b=liveDir(d+halfWidth-up),c=liveDir(d+halfWidth+up),h=liveDir(d-halfWidth+up);
    float ff=max(0.0,-sign(side)*.5*(liveEdge(a,b,n)+liveEdge(b,c,n)+liveEdge(c,h,n)+liveEdge(h,a,n)));
    float vis=ff>1e-5?liveShadow(p+.09*n,d/len,len-.1,8.0,24.0):0.0;
    vec3 incoming=liveBounce(centre+source*.21,source);
    // Diffuse return off the receiving room. Even a surface facing away
    // from the opening sees light reflected off its opposite wall.
    float back=side>0.0?livePortalReturn[i].x:livePortalReturn[i].y;
    back*=1.0-smoothstep(2.0,5.0,len);
    e+=(ff*vis+back)*incoming*meta.w;
  }
  return e;
}
// LED strips: their power per 14 cm cell. Near them (35 cm along the normal) a local glow, as
// the shelves and wardrobe interiors get it in the bake; the probes see them as they hit them.
vec3 liveEmitAt(vec3 p){return texture(liveEmit,(p-liveMin)/liveSize).rgb;}
vec3 liveLedE(vec3 p,vec3 n){
  if(liveLed*liveLamps<.001)return vec3(0.0);
  return (liveEmitAt(p+n*.07)+.6*liveEmitAt(p+n*.21)+.35*liveEmitAt(p+n*.35))*liveLed*liveLamps;
}
// Irradiance (W/m², as the lightmaps × PI) on a surface at p facing n.
vec3 liveIrradiance(vec3 p,vec3 n){
  n=liveDir(n);
  vec3 o=p+n*.09,e=vec3(0.0);int zone=liveZone(o);vec2 g=liveGain(p);
  if((liveMask&1)!=0)e+=g.x*liveSkyE(p,n,o,liveSteps,zone);
  // The strongest two direct sources still cast in mixed daylight.
  if((liveMask&2)!=0)e+=g.y*(liveLampE(p,n,o,liveSteps*.75,zone)+liveLedE(p,n));
  // The probe field already contains geometric visibility. Applying
  // short-range occlusion here would darken the same fold a second time.
  if((liveMask&4)!=0)e+=liveBounce(p,n);
  if((liveMask&4)!=0)e=max(e,liveThroughDoors(p,n,zone));
  return liveFinite(e);
}
#ifdef LIVE_HQ
// ---- Computed once per change (bake passes only: the light map and the volume, see createLiveLight)
// Soft shadow, finer than the per-pixel one: smaller steps, up to 64 of them.
float liveShadowHQ(vec3 ro,vec3 rd,float tmax,float k){
  float res=1.0,depth=0.0,t=.08;
  for(int i=0;i<liveMarchSteps;i++){
    if(t>tmax)break;
    vec2 field=liveField(ro+rd*t);
    float stepLength=clamp(field.x,.025,.5);
    depth+=liveExtinction(field,min(stepLength,tmax-t));
    res=min(res,k*field.x/t);if(res<.01)break;
    t+=stepLength;
  }
  res=clamp(res,0.0,1.0);return exp(-depth)*res*res*(3.0-2.0*res);
}
// Each window as 3 x 2 panels, each with its exact irradiance and its own soft shadow: mullions,
// jambs and furniture shade the part of the window they hide, not the whole of it.
vec3 liveSkyHQ(vec3 p,vec3 n,vec3 o,int zone){
  vec3 e=vec3(0.0);
  if(liveSky.r+liveSky.g+liveSky.b<1e-5)return e;
  for(int i=0;i<liveWindows;i++){
    vec4 w=liveWin[i];vec2 yy=liveWinY[i];
    if((zone&int(w.w))==0||p.z<=w.z+.005)continue;
    if(liveWindow(p,n,w,yy)<1e-5)continue;
    float dx=(w.y-w.x)/3.0,dy=(yy.y-yy.x)*.5;
    for(int j=0;j<livePanels;j++){
      int a=j/2,b=j%2;
      vec4 sw=vec4(w.x+dx*float(a),w.x+dx*float(a+1),w.z,w.w);vec2 sy=vec2(yy.x+dy*float(b),yy.x+dy*float(b+1));
      float ff=liveWindow(p,n,sw,sy);if(ff<1e-5)continue;
      vec3 d=vec3((sw.x+sw.y)*.5,(sy.x+sy.y)*.5,w.z)-o;float dist=max(length(d),1e-3);d/=dist;
      e+=liveSky*ff*liveShadowHQ(o,d,dist-.06,clamp(dist/(.5*min(dx,dy)),1.5,20.0));
    }
  }
  return e;
}
// Every fixture that adds light here casts its own shadow (per pixel only the two strongest).
vec3 liveLampHQ(vec3 p,vec3 n,vec3 o,int zone){
  vec3 e=vec3(0.0);if(liveLamps<.01||zone==0)return e;
  for(int i=0;i<livePoints;i++){
    if((zone&int(livePtInfo[i].z))==0)continue;
    vec3 L=livePt[i].xyz-p;float d2=dot(L,L);if(d2>30.0)continue;
    float d=sqrt(d2);vec3 l=L/d;
    float cr=max(dot(n,l),0.0);if(cr<=0.0)continue;
    vec3 c;
    if(livePtInfo[i].y<.5)c=livePtCol[i]*(livePt[i].w/PI*max(l.y,0.0)*cr/max(d2,.01));
    else{float r=livePtInfo[i].x;c=livePtCol[i]*(livePt[i].w*r*r/max(d2,r*r)*cr);}
    if(d>.6&&dot(c,vec3(.2126,.7152,.0722))>.002){
      float radius=max(.04,livePtInfo[i].x);
      c*=liveShadowHQ(o,l,d-.35,clamp(d/radius,3.,12.));
    }
    e+=c;
  }
  return (e+liveLinesE(p,n,zone))*liveLamps;
}
#ifdef LIVE_GATHER
// Final gather (light map only): ${GATHER_RAYS} cosine rays per texel through the distance field,
// each hit shaded with the 14 cm volume just computed (the work half: direct light and the
// probes' bounce there), times its albedo. Rays out of the flat (windows: their sky is in the
// direct term already) bring nothing. Corners, contact and the floor's bounce onto ceilings and
// window reveals come out at texel scale, where the 60 cm probes only had a smooth field.
uniform highp sampler2D liveVol;uniform int liveGatherX0,liveVolY0;uniform float liveGatherGain;
// The volume's ambient cubes round p (trilinear, cells behind the surface left out), work half.
vec4 liveVolNear(vec3 p,vec3 n){
  const vec3 st=vec3(${(2*VOX).toFixed(2)});vec3 o0=liveMin+st*.5;
  vec3 q=p+n*.07,f=clamp((q-o0)/st,vec3(0.0),vec3(${ADIMS.map(d=>d-1).join(',')})-.001),b=floor(f),t=f-b;
  vec3 sum=vec3(0.0),n2=n*n;float ws=0.0;
  ivec3 fn=ivec3(n.x>=0.0?0:1,n.y>=0.0?2:3,n.z>=0.0?4:5);
  for(int i=0;i<liveCorners;i++){
    vec3 o=vec3(float(i&1),float((i>>1)&1),float((i>>2)&1));
    ivec3 c=ivec3(b+o);vec3 w3=mix(1.0-t,t,o);float w=w3.x*w3.y*w3.z;
    w*=smoothstep(-.04,.06,dot(o0+vec3(c)*st-p,n))+.002;
    ivec2 at=ivec2(liveGatherX0+c.x*6,liveVolY0+c.z*${ADIMS[1]}+c.y);
    vec4 ex=texelFetch(liveVol,at+ivec2(fn.x,0),0),ey=texelFetch(liveVol,at+ivec2(fn.y,0),0),ez=texelFetch(liveVol,at+ivec2(fn.z,0),0);
    w*=ex.a;sum+=w*(n2.x*liveDec(ex.rgb)+n2.y*liveDec(ey.rgb)+n2.z*liveDec(ez.rgb));ws+=w;
  }
  return ws>1e-3?vec4(sum/ws,1.0):vec4(0.0);
}
float liveRadInv(uint b){b=(b<<16u)|(b>>16u);b=((b&0x55555555u)<<1u)|((b&0xAAAAAAAAu)>>1u);b=((b&0x33333333u)<<2u)|((b&0xCCCCCCCCu)>>2u);
  b=((b&0x0F0F0F0Fu)<<4u)|((b&0xF0F0F0F0u)>>4u);b=((b&0x00FF00FFu)<<8u)|((b&0xFF00FF00u)>>8u);return float(b)*2.3283064e-10;}
// A probe in a narrow gap can see almost no incident energy. Use a
// compact kernel on the receiving side of the plane for the broad bounce.
// The final gather and short geometric rays still resolve local changes.
vec3 liveDiffuseField(vec3 p,vec3 n,int zone,vec3 fallback){
  vec3 q=(p+.18*n-liveProbeOrigin)/liveProbeStep;
  ivec3 base=ivec3(floor(q+.5));
  vec3 sum=vec3(0.),n2=n*n;
  float weight=0.;
  ivec3 face=ivec3(n.x>=0.?0:1,n.y>=0.?2:3,n.z>=0.?4:5);
  for(int j=0;j<27;j++){
    ivec3 c=base+ivec3(j%3,(j/3)%3,j/9)-1;
    if(any(lessThan(c,ivec3(0)))||any(greaterThanEqual(c,liveProbeDims)))continue;
    vec3 centre=liveProbeOrigin+vec3(c)*liveProbeStep;
    if((liveZone(centre)&zone)==0)continue;
    vec3 d=vec3(c)-q;
    // Quadratic B-spline. Zero at 1.5 cells, including when the set
    // of neighbours changes at a half-cell boundary.
    vec3 a=abs(d),b=max(1.5-a,vec3(0.));
    vec3 k=mix(.75-a*a,.5*b*b,step(vec3(.5),a));
    float w=k.x*k.y*k.z*smoothstep(-.16,.19,dot(centre-p,n));
    if(w<=0.)continue;
    vec4 probe=n2.x*liveProbeAt(c,face.x)+n2.y*liveProbeAt(c,face.y)+n2.z*liveProbeAt(c,face.z);
    if(probe.a<=0.)continue;
    w*=mix(.22,1.,smoothstep(.10,.82,probe.a));
    sum+=w*probe.rgb;weight+=w;
  }
  return weight>1e-4?PI*sum/weight:fallback;
}
vec3 liveGather(vec3 p,vec3 n,vec2 seed){
  vec3 tx=normalize(cross(abs(n.y)<.9?vec3(0.0,1.0,0.0):vec3(1.0,0.0,0.0),n)),ty=cross(n,tx);
  // One Hammersley set for every texel (in each texel's own frame): neighbours send the same rays,
  // so the result changes smoothly along a surface. Rotated per texel it was noise: 7 cm blotches
  // on ceilings lit only by the bounce.
  const float rot=.37,sh=.61;
  vec3 sum=vec3(0.0);float wn=0.0;
  for(int r=0;r<liveGatherRays;r++){
    vec2 u=vec2(fract((float(r)+.5)/${GATHER_RAYS}.0+sh),fract(liveRadInv(uint(r))+rot));
    float phi=6.2831853*u.x,ct=sqrt(1.0-u.y),s=sqrt(u.y);
    vec3 dir=tx*(cos(phi)*s)+ty*(sin(phi)*s)+n*ct;
    // From 8 cm off the surface; grazing rays that touch the texel's own plane (the 7 cm field
    // is blurred there) go on: only a hit off that plane counts.
    vec3 p0=p+n*.08;float t=.0,depth=0.;bool hit=false;vec3 q;
    for(int i=0;i<48;i++){
      q=p0+dir*t;if(liveOutside(q))break;
      vec2 field=liveField(q);float d=field.x;
      if(d<.015){if(dot(q-p,n)>.10){hit=true;break;}d=.05;}
      depth+=liveExtinction(field,max(d,.025));
      t+=max(d,.025);if(t>9.0)break;
    }
    if(!hit){if(liveOutside(q))wn+=1.0;continue;}   // out of the flat: no light (windows' sky is direct)
    vec3 hn=liveGrad(q);if(dot(hn,dir)>0.0)hn=-hn;
    vec4 v=liveVolNear(q,hn);if(v.a<.5)continue;    // a cell with no value (outside the live area): not counted
    sum+=exp(-depth)*liveAlbedo(q-hn*${(VOX*.5).toFixed(3)})*v.rgb;wn+=1.0;
  }
  return wn>0.0?sum/wn:liveBounce(p,n);
}
#endif
vec3 liveIrradianceHQ(vec3 p,vec3 n){
  n=liveDir(n);
  vec3 o=p+n*.09,e=vec3(0.0);int zone=liveZone(o);vec2 g=liveGain(p);
  if((liveMask&1)!=0)e+=liveCal.x*g.x*liveSkyHQ(p,n,o,zone);
  if((liveMask&2)!=0)e+=liveCal.y*g.y*(liveLampHQ(p,n,o,zone)+liveLedE(p,n));
#ifdef LIVE_GATHER
  if((liveMask&4)!=0){
    vec3 gathered=liveGatherGain*liveGather(p+n*.01,n,gl_FragCoord.xy);
    vec3 fill=liveDiffuseField(p,n,zone,gathered);
    // Near blockers the gather's 7 cm footprint overlaps both surfaces.
    // Increase the support of the incident field there instead of storing
    // a second copy of the contact shadow in the surface irradiance.
    float close=1.-smoothstep(.025,.23,liveDist(p+n*.26));
    float shade=1.-smoothstep(.025,.38,dot(e,vec3(.2126,.7152,.0722)));
    float support=mix(.32,.85,max(close,shade*.82));
    e+=mix(gathered,fill,support);
  }
#else
  if((liveMask&4)!=0)e+=liveCal.z*liveBounce(p,n);
#endif
  if((liveMask&4)!=0)e=max(e,liveThroughDoors(p,n,zone));
  return liveFinite(e);
}
#endif
// ---- What the visitor's frame reads.
// Desktop (LIVE_CACHE): the light computed once per change and kept: a light map in the bake's
// own UVs for the house (premultiplied by coverage: texels no triangle reached are left out of
// the bilinear filter) and a 14 cm volume (ambient cube per cell) for doors, furniture and the
// rest; the old and new results crossfade (liveMapT). Phones: computed per pixel, every frame.
// .a: 1 where the live value exists, 0 where the bake must stay.
#ifdef LIVE_CACHE
// Left/right are the two geometry revisions. Bottom/top are sky and fixtures.
// Visibility is identical in both lighting passes. Apply gains AFTER decoding.
uniform highp sampler2D liveMap,liveVol,litVol;uniform float liveMapT;uniform int liveOld;
uniform ivec2 liveSkyPages;
int skyPage(int page){return page==liveOld?liveSkyPages.x:liveSkyPages.y;}
vec4 liveBlend(vec3 eo,float vo,vec3 en,float vn){
  float a=(1.0-liveMapT)*vo,b=liveMapT*vn;
  if(a+b<1e-4){a=vo;b=vn;}
  if(a+b<1e-4)return vec4(0.0);
  return vec4((a*eo+b*en)/(a+b),1.0);
}
// Attenuate only the artificial fill where the sky layer has energy.
 // Enclosed rooms and night retain their full fixture contribution.
float electricFill(vec3 skylight){
  return liveLamps*(1.-.72*smoothstep(.035,.48,dot(skylight,vec3(.2126,.7152,.0722))));
}
vec3 liveVolLight(ivec2 at,vec4 sky){
  vec3 e=liveSkyFactor()*liveDec(sky.rgb);
  if(liveLamps>0.0)e+=electricFill(e)*liveDec(texelFetch(liveVol,at+ivec2(0,${ADIMS[1]*ADIMS[2]}),0).rgb);
  return e;
}
// litVol: liveVolLight() of every cell, decoded and mixed once per change (LIT_FS).
vec3 liveVolSide(int half_,vec3 p,vec3 n,out float ws){
  const vec3 st=vec3(${(2*VOX).toFixed(2)});vec3 o0=liveMin+st*.5;
  vec3 q=p+n*.07,f=clamp((q-o0)/st,vec3(0.0),vec3(${ADIMS.map(d=>d-1).join(',')})-.001),b=floor(f),t=f-b;
  vec3 sum=vec3(0.0),n2=n*n;ws=0.0;int zone=liveZone(p+n*.1);
  ivec3 fn=ivec3(n.x>=0.0?0:1,n.y>=0.0?2:3,n.z>=0.0?4:5);
  for(int i=0;i<liveCorners;i++){
    vec3 o=vec3(float(i&1),float((i>>1)&1),float((i>>2)&1));
    ivec3 c=ivec3(b+o);vec3 w3=mix(1.0-t,t,o);float w=w3.x*w3.y*w3.z;
    // Reject the far side of a partition, even if it is only a few cm thick.
    if(zone!=0&&(zone&liveZone(o0+vec3(c)*st))==0)continue;
    w*=smoothstep(-.04,.06,dot(o0+vec3(c)*st-p,n))+.002;
    ivec2 at=ivec2(half_*${ADIMS[0]*6}+c.x*6,c.z*${ADIMS[1]}+c.y);
    vec4 ex=texelFetch(litVol,at+ivec2(fn.x,0),0),ey=texelFetch(litVol,at+ivec2(fn.y,0),0),ez=texelFetch(litVol,at+ivec2(fn.z,0),0);
    w*=ex.a;
    vec3 A=ex.rgb;
    vec3 B=ey.rgb;
    vec3 C=ez.rgb;
    ivec2 ix=at+ivec2(1-fn.x,0),iy=at+ivec2(5-fn.y,0),iz=at+ivec2(9-fn.z,0);
    vec3 a=texelFetch(litVol,ix,0).rgb;
    vec3 b_=texelFetch(litVol,iy,0).rgb;
    vec3 c_=texelFetch(litVol,iz,0).rgb;
    // Opposed samples give the odd (directional) part of the irradiance
    // polynomial. Squaring the normal for both parts flattens relief when
    // a source grazes a surface. Limit undershoot where the lobe is sharp.
    vec3 even=n2.x*A+n2.y*B+n2.z*C;
    vec3 k=.5*(abs(n)-n2);
    vec3 odd=k.x*(A-a)+k.y*(B-b_)+k.z*(C-c_);
    vec3 corrected=even+odd/(1.+abs(odd)/max(even,vec3(.001)));
    sum+=w*mix(corrected,(A+B+C+a+b_+c_)/6.,.09);ws+=w;
  }
  return sum;
}
vec4 liveVolE(vec3 p,vec3 n){
  n=liveDir(n);float wo,wn;vec3 so=liveVolSide(liveOld,p,n,wo);
  if(liveMapT<=0.0)return vec4(so/max(wo,1e-5),step(1e-3,wo));
  vec3 sn=liveVolSide(1-liveOld,p,n,wn);
  return liveBlend(so/max(wo,1e-5),step(1e-3,wo),sn/max(wn,1e-5),step(1e-3,wn));
}
// Clear glass returns 4 % of this light: the face it looks to is enough, not the whole cube.
vec3 liveGlassSide(int half_,vec3 p,vec3 n,out float ws){
  const vec3 st=vec3(${(2*VOX).toFixed(2)});vec3 o0=liveMin+st*.5,a=abs(n);
  vec3 f=clamp((p+n*.07-o0)/st,vec3(0.0),vec3(${ADIMS.map(d=>d-1).join(',')})-.001),b=floor(f),t=f-b;
  int face=a.x>max(a.y,a.z)?(n.x>=0.0?0:1):a.y>a.z?(n.y>=0.0?2:3):(n.z>=0.0?4:5);
  vec3 sum=vec3(0.0);ws=0.0;int zone=liveZone(p+n*.1);
  for(int i=0;i<liveCorners;i++){
    vec3 o=vec3(float(i&1),float((i>>1)&1),float((i>>2)&1));
    ivec3 c=ivec3(b+o);vec3 w3=mix(1.0-t,t,o);float w=w3.x*w3.y*w3.z;
    if(zone!=0&&(zone&liveZone(o0+vec3(c)*st))==0)continue;
    ivec2 at=ivec2(half_*${ADIMS[0]*6}+c.x*6+face,c.z*${ADIMS[1]}+c.y);
    vec4 e=texelFetch(litVol,at,0);
    w*=(smoothstep(-.04,.06,dot(o0+vec3(c)*st-p,n))+.002)*e.a;
    sum+=w*e.rgb;ws+=w;
  }
  return sum;
}
vec4 liveGlassE(vec3 p,vec3 n){
  n=liveDir(n);float wo,wn;vec3 so=liveGlassSide(liveOld,p,n,wo);
  if(liveMapT<=0.0)return vec4(so/max(wo,1e-5),step(1e-3,wo));
  vec3 sn=liveGlassSide(1-liveOld,p,n,wn);
  return liveBlend(so/max(wo,1e-5),step(1e-3,wo),sn/max(wn,1e-5),step(1e-3,wn));
}
// Atlas of the live map: page 0 of the bake at half its size on the left (2048²), page 1 at
// its own size on the right (1024², lower half).
vec4 liveMapSide(vec2 st,int page){
  vec4 a=texture(liveMap,st+vec2(float(skyPage(page))*.5,0.));
  vec3 e=liveSkyFactor()*liveDec(a.rgb/max(a.a,1e-3));
  if(liveLamps>0.0){
    vec4 b=texture(liveMap,st+vec2(float(page)*.5,.5));
    e+=electricFill(e)*liveDec(b.rgb/max(b.a,1e-3));
  }
  return vec4(e,step(.04,a.a));
}
// Use a single volume fallback for uncharted pieces and empty map texels.
// Sharing the call site avoids compiling the same 3D interpolation three times.
vec4 liveSurfaceEU(vec3 p,vec3 n,vec2 uv,vec2 luv){
  vec2 u=vec2(uv.x*2.0,uv.y);
  if(u.x<1.999||luv.x>=.5){
    vec2 st=u.x>=1.999?luv:(u.x<1.0?vec2(u.x*${(2/3).toFixed(7)},u.y):vec2((u.x+1.0)/3.0,u.y*.5));
    st*=.5;
    vec4 a=liveMapSide(st,liveOld);
    vec4 b=vec4(0.0);
    if(liveMapT>0.0)b=liveMapSide(st,1-liveOld);
    if(a.a+b.a>=.5)return liveBlend(a.rgb,a.a,b.rgb,b.a);
  }
  return liveVolE(p,n);
}
// Short visibility is kept apart, on the surfaces (contacto.mjs).
vec4 liveObjectE(vec3 p,vec3 n){return liveVolE(p,n);}
#else
vec4 liveSurfaceE(vec3 p,vec3 n,vec2 uv){return vec4(liveIrradiance(p,n),1.0);}
vec4 liveSurfaceEU(vec3 p,vec3 n,vec2 uv,vec2 luv){return vec4(liveIrradiance(p,n),1.0);}
vec4 liveObjectE(vec3 p,vec3 n){return vec4(liveIrradiance(p,n),1.0);}
vec4 liveGlassE(vec3 p,vec3 n){return liveObjectE(p,n);}
#endif
#endif
`;

// Fragment pass that updates the probes (one texel per probe face, ping-pong targets; drawn with
// a scissor over the probes around the camera).
const PROBE_FS=`
#define LIVE_LIGHT
${GLSL}
uniform highp sampler2D prevProbe;uniform int frameSeed,rays;uniform float blend;
uvec3 livePcg(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 liveTrace(vec3 q,vec3 dir,out float hitT){
  // The nearest live window the ray leaves through: beyond it, the sky.
  float tWin=1e9;
  if(dir.z<-1e-4)for(int i=0;i<liveWindows;i++){
    vec4 w=liveWin[i];vec2 yy=liveWinY[i];if(w.y<=w.x)continue;
    float t=(w.z+.02-q.z)/dir.z;if(t<=0.0||t>=tWin)continue;
    vec3 h=q+dir*t;if(h.x>w.x&&h.x<w.y&&h.y>yy.x&&h.y<yy.y)tWin=t;
  }
  float t=.05,depth=0.;
  for(int i=0;i<liveMarchSteps;i++){
    if(t>tWin){hitT=tWin;return exp(-depth)*liveSky;}
    vec3 p=q+dir*t;if(liveOutside(p))break;
    vec2 field=liveField(p);float d=field.x;
    if(d<.02){
      hitT=t;vec3 n=liveGrad(p);if(dot(n,dir)>0.0)n=-n;
      vec3 o=p+n*.09;int zone=liveZone(o);
      vec2 g=liveGain(p);
      vec3 e=g.x*liveSkyE(p,n,o,6.0,zone)+g.y*(liveLampE(p,n,o,0.0,zone)+liveLedE(p,n))+liveBounce(p,n);
      return exp(-depth)*liveFinite(liveAlbedo(p-n*${(VOX*.5).toFixed(3)})/PI*e+liveEmitAt(p)*liveLed*liveLamps/PI);
    }
    depth+=liveExtinction(field,max(d,.03));
    t+=max(d,.03);if(t>14.0)break;
  }
  hitT=6.0;return vec3(0.0);
}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy)-ivec2(0,liveProbeY);int ny=liveProbeDims.y;
  int ix=px.x/6,face=px.x-ix*6,iz=px.y/ny,iy=px.y-iz*ny;
  vec3 q=liveProbeOrigin+vec3(ix,iy,iz)*liveProbeStep;
  for(int k=0;k<4;k++){float d=liveDist(q);if(d>.14)break;q+=liveGrad(q)*(.17-d);}
  vec4 prev=texelFetch(prevProbe,px+ivec2(0,liveProbeY),0);prev=vec4(liveFinite(prev.rgb),liveFinite(prev.aaa).x);
  if(liveDist(q)<.03||liveZone(q)!=liveZone(liveProbeOrigin+vec3(ix,iy,iz)*liveProbeStep)){
    gl_FragColor=vec4(0.0);return;
  }
  vec3 axis=vec3(0.0);axis[face/2]=(face&1)==0?1.0:-1.0;
  vec3 tx=normalize(cross(abs(axis.y)<.9?vec3(0.0,1.0,0.0):vec3(1.0,0.0,0.0),axis)),ty=cross(axis,tx);
  vec3 sum=vec3(0.0);float dsum=0.0,dn=0.0;
  for(int r=0;r<rays;r++){
    uvec3 h=livePcg(uvec3(uint(px.x),uint(px.y),uint(frameSeed*16+r)));vec2 u=vec2(h.xy)/4294967295.0;
    float phi=6.2831853*u.x,ct=sqrt(1.0-u.y),st=sqrt(u.y);
    vec3 dir=normalize(tx*cos(phi)*st+ty*sin(phi)*st+axis*ct);
    float hitT;sum+=liveTrace(q,dir,hitT);
    if(ct>.5){dsum+=min(hitT,6.0)*ct;dn+=1.0;}
  }
  vec4 next=vec4(liveFinite(sum/float(max(rays,1))),dn>0.0?dsum/dn:prev.a);
  gl_FragColor=mix(prev,next,blend);
}`;

// Bake passes (desktop): the light map, drawn in the house's lightmap UVs (one active room per
// draw), and the 14 cm volume (one texel per cell face, laid out like the probes).
const MAP_VS=`
attribute vec2 uv1;varying vec3 vP,vN;varying float vBaked;
attribute vec2 liveUv;
void main(){
  vec4 w=modelMatrix*vec4(position,1.0);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);
  vec2 u=vec2(uv1.x*2.0,uv1.y);vBaked=u.x<1.999?1.0:0.0;
  vec2 st=u.x<1.0?vec2(u.x*${(2/3).toFixed(7)},u.y):vec2((u.x+1.0)/3.0,u.y*.5);
  if(vBaked<.5&&liveUv.x>.5){vBaked=1.0;st=liveUv;}   // pieces no bake has (liveCharts)
  // A rug shares the planar floor UVs. Its underside must never overwrite
  // the upward-facing irradiance in that same part of the atlas.
  if(u.x>=1.0&&u.x<1.999&&abs(vP.y)<.05&&vN.y<-.98)vBaked=0.0;
  gl_Position=vec4(st*2.0-1.0,0.0,1.0);
}`;
const MAP_FS=`
#define LIVE_LIGHT
#define LIVE_HQ
#define LIVE_GATHER
${GLSL}
${housePass}
uniform int liveBakeSlot;varying vec3 vP,vN;varying float vBaked;
void main(){
  if(vBaked<.999||liveSlot(vP)!=liveBakeSlot)discard;
  gl_FragColor=vec4(liveEnc(houseLight(vP,vN,liveIrradianceHQ(vP,vN)),gl_FragCoord.xy),1.0);
}`;
const VOL_FS=`
#define LIVE_LIGHT
#define LIVE_HQ
${GLSL}
uniform int liveVolX0,liveVolY0;
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy)-ivec2(liveVolX0,liveVolY0);const int ny=${ADIMS[1]};
  int ix=px.x/6,face=px.x-ix*6,iz=px.y/ny,iy=px.y-iz*ny;
  vec3 q=liveMin+(vec3(ix,iy,iz)+.5)*${(2*VOX).toFixed(2)};
  if(liveSlot(q)<0){gl_FragColor=vec4(0.0);return;}
  // Never borrow a sample displaced through a partition by the distance field.
  int zone=liveZone(q);
  for(int k=0;k<4;k++){float d=liveDist(q);if(d>.10)break;q+=liveGrad(q)*(.12-d);}
  if(liveDist(q)<.03||zone!=liveZone(q)){gl_FragColor=vec4(0.0);return;}
  vec3 axis=vec3(0.0);axis[face/2]=(face&1)==0?1.0:-1.0;
  gl_FragColor=vec4(liveEnc(liveIrradianceHQ(q,axis),gl_FragCoord.xy),1.0);
}`;

// ---------------------------------------------------------------- the sun over Valencia
import {sunAt,daylight,bearing} from '../../soleamiento.mjs?v=1f02e64c4b';
export {sunAt,daylight};
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const mix3=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
// The sky seen through the facade (radiance and colour) for the sun at alt/az. 1 at 30° of sun:
// the bake's sky panels. Lower sun, dimmer and warmer; under the horizon, blue twilight. When the
// low sun stands in front of the facade (summer mornings and evenings) the window sees the bright
// sky around it. The separate directional light in app.js projects the direct beam.
export function skyFor(alt,az,orientation=bearing){
  const s=Math.sin(Math.max(alt,0)*Math.PI/180),ref=Math.sin(30*Math.PI/180);
  let k=smooth(-7,10,alt)*(.22+.78*Math.min(1.25,Math.pow(s/ref,.6)));
  const facing=Math.max(0,Math.cos((az-orientation)*Math.PI/180));
  k*=1+.7*facing*Math.pow(1-s,3)*smooth(-3,2,alt);
  // A low sun colours the beam much more than the diffuse sky at a north window.
  let col=mix3(DAY,[1,.90,.80],1-smooth(2,28,alt));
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
// Albedos of the exported surfaces as the bake has them (bake_house.py `colors`): walls in lime
// paint, ceilings in white plastic paint, porcelain floors (oak east of the salon's west wall
// in the vestidor interior only). The room modules' furniture: colour × mean of its map, as
// dump_runtime.js gives the bake's occluders.
const BAKE={wall:[.70,.63,.55],paint:[.82,.80,.76],floor:[.46,.37,.28],porcelain:[.64,.60,.53],wood:[.38,.31,.23],linen:[.83,.79,.70],fabric:[.34,.29,.24],rug:[.45,.38,.29],
  dark:[.025,.022,.018],bronze:[.12,.07,.035],white:[.8,.78,.72],stone:[.64,.58,.50],kitchenStone:[.64,.58,.50],kitchenCrosscut:[.64,.58,.50],blackstone:[.045,.038,.029],art:[.69,.62,.51],
  kitchenOak:[.30,.22,.15],kitchenFabric:[.34,.29,.23],kitchenBronze:[.16,.11,.06],kitchenDark:[.025,.022,.018],ovenGlass:[.012,.014,.012],ovenWindow:[.015,.018,.015],
  ovenDisplay:[.05,.08,.07],sinkSteel:[.23,.24,.22],hobMark:[.08,.08,.07],lacquer:[.62,.57,.49],sage:[.19,.20,.12],clay:[.40,.13,.06],melamine:[.66,.62,.56],
  anthracite:[.045,.045,.042],wallTile:[.66,.62,.56],glossWhite:[.85,.84,.82],mirror:[.05,.05,.05],copper:[.45,.25,.15],nickel:[.45,.44,.42],rawMetal:[.38,.37,.35]};

// Porcelain floors and oak (bake_house.py OAK: bedrooms, play room and their hall, vestidor interior).
const OAK=[[-2.0,-12.0,5.113,-5.896],[13.019,-12.0,20.0,-4.799],[15.008,-5.0,16.774,-3.664],[5.084,-3.674,7.295,1.0],[4.783,-2.791,5.113,1.0]];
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
// The field is built by generators: run whole (a door's region, a few ms) or sliced over frames
// (the whole flat, the tour keeps running).
function runSync(gen){let r;while(!(r=gen.next()).done);return r.value;}
async function runSliced(gen,budget=8){
  let t=performance.now(),r;
  while(!(r=gen.next()).done)if(performance.now()-t>budget){await new Promise(res=>setTimeout(res,0));t=performance.now();}
  return r.value;
}
function doorOf(o){return !!o.userData.door;}
const N=DIMS[0]*DIMS[1]*DIMS[2],AN=ADIMS[0]*ADIMS[1]*ADIMS[2];
// Occupancy (opacity per 7 cm voxel) and albedo sums (r, g, b, count per 14 cm cell) of the
// opaque surfaces `want` accepts.
function surfaces(scene,want,receivers=false){
  const meshes=[],leds=[];
  scene.traverseVisible(o=>{
    if(!o.isMesh||o.isReflector||o.userData.shadowOnly||!want(o))return;
    const ex=o.userData.exported?.material;
    for(const draw of surfaceDraws(o)){
      const {m}=draw;
      if(isLed(o,m,ex)){leds.push(draw);continue;}
      // Animated skins and procedural backgrounds opt in to an explicit
      // pose snapshot with castShadow. Their live depth always participates.
      if((m.isShaderMaterial||o.isSkinnedMesh)&&!o.castShadow)continue;
      const clear=SKIP.has(ex)||m.transmission>0||m.userData.translucency>0||m.transparent&&!m.alphaTest&&(m.opacity<1||m.map||m.alphaMap);
      if(!m.depthWrite||!!clear!==receivers)continue;
      meshes.push(draw);
    }
  });
  return {meshes,leds};
}
// Hash the inputs that distinguish the initial geometry from an edited house.
// Ignore traversal order: rooms finish asynchronously. Shared buffers need only
// one pass, including the interleaved vertices and indices of the exported mesh.
function fieldKey(scene){
  const hashes=new Map();
  function hash(a){
    if(!a)return 0;
    if(hashes.has(a))return hashes.get(a);
    const aligned=(a.byteOffset|a.byteLength)%4===0;
    const words=aligned?new Uint32Array(a.buffer,a.byteOffset,a.byteLength/4):new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
    let h=2166136261;
    for(let i=0;i<words.length;i++)h=Math.imul(h^words[i],16777619);
    hashes.set(a,h);return h;
  }
  const {meshes,leds}=surfaces(scene,()=>true);
  const attribute=a=>a&&[hash(a.isInterleavedBufferAttribute?a.data.array:a.array),a.itemSize,a.data?.stride,a.offset,a.normalized];
  const canvases=new Map();
  function sampler(s,canvas=false){
    if(!s)return null;
    if(canvas&&!canvases.has(s.data))canvases.set(s.data,canvasSignature(s));
    return [hash(canvas?canvases.get(s.data):s.data),s.w,s.h,attribute(s.uv)];
  }
  const items=[...meshes,...leds].map(({o,m,start,end},i)=>{
    const g=o.geometry,cut=cutout(g,m),surface=i<meshes.length&&diffuseSurface(g,m);
    const mask=cut&&[m.alphaTest,m.opacity,attribute(cut.color),cut.unreadable,cut.maps.map(s=>sampler(s))];
    const images=[m.map,m.alphaMap].map(t=>t&&[t.matrix.elements,t.wrapS,t.wrapT,t.flipY,t.type,t.colorSpace,t.channel]);
    return JSON.stringify([doorOf(o),o.userData.exported?.material,
      attribute(g.attributes.position),hash(g.index?.array),start,end,
      hash(o.instanceMatrix?.array),hash(o.instanceColor?.array),o.count,o.matrixWorld.elements,m.side,mask,
      o.morphTargetInfluences,g.morphTargetsRelative,g.morphAttributes.position?.map(attribute),
      o.skeleton?.bones.map(b=>b.matrixWorld.elements),o.skeleton?.boneInverses.map(b=>b.elements),
      attribute(g.attributes.skinIndex),attribute(g.attributes.skinWeight),o.bindMatrix?.elements,
      i>=meshes.length?null:[m.color?.toArray(),m.metalness,images,sampler(surface?.map,m.map?.isCanvasTexture),attribute(surface?.color)]]);
  });
  return hash(new TextEncoder().encode(JSON.stringify([5,VOX,DIMS,MIN,items.sort()])));
}

// The published field is only good for the house it was made from. Its test must give the same
// answer on every computer, so it looks at the shape of each mesh (box, triangles, plain colour)
// with a tolerance, never at pixels a canvas drew: fonts and image scaling differ between machines.
const MARKS=16,mark=(i,j)=>{const x=Math.sin(i*127.1+j*311.7)*43758.5453;return x-Math.floor(x);};
export function fieldShape(scene){
  const {meshes,leds}=surfaces(scene,()=>true),out=new Float64Array(MARKS+2),b=new THREE.Box3(),M=new THREE.Matrix4();
  for(const [i,{o,m,start,end}] of [...meshes,...leds].entries()){
    const g=o.geometry;if(!g.boundingBox)g.computeBoundingBox();
    b.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
    let id=i<meshes.length?1:2;for(const c of o.userData.exported?.material||'')id=(id*31+c.charCodeAt(0))%9973;
    const v=[...b.min.toArray(),...b.max.toArray(),...(m.color?.toArray()||[]),m.metalness||0,doorOf(o)?1:0];
    if(o.isInstancedMesh){const s=[0,0,0];for(let k=0;k<o.count;k++){o.getMatrixAt(k,M);for(let c=0;c<3;c++)s[c]+=M.elements[12+c]/o.count;}v.push(...s);}
    for(let j=0;j<MARKS;j++){let a=id*mark(j,99);for(let k=0;k<v.length;k++)a+=v[k]*(4+16*mark(j,k));out[j]+=Math.sin(a);}
    out[MARKS]++;out[MARKS+1]+=(end-start)*(o.isInstancedMesh?o.count:1);
  }
  return [...out].map(x=>+x.toFixed(5));
}
const sameShape=(a,b)=>!!a&&!!b&&a.length===b.length&&a.every((x,i)=>Math.abs(x-b[i])<(i<MARKS?.02:.5));

let pendingHouseMaps;
export async function preloadField(profile='4k',mobile=false){
  if(!mobile)pendingHouseMaps??=houseMaps();
  if(!globalThis.DecompressionStream)return null;
  const url=mobile?(profile==='auto'?'./assets/solar-movil.bin.gz?v=1658ae3cb9':null):
    profile==='visita'?'./assets/solar-visita.bin.gz?v=a3e7d9e489':
    profile==='4k'?'./assets/solar-inicial.bin.gz?v=030388452d':null;
  if(!url)return null;
  try{
    // The sides of the house that can be seen at all, for the contact shadows (contacto.mjs).
    const view=mobile?null:fetch('./assets/contacto-visto.bin.gz?v=df77f21f35').then(r=>r.ok?new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():null).then(b=>b?.byteLength===N?new Uint8Array(b):null).catch(()=>null);
    const r=await fetch(url);
    if(!r.ok)return null;
    const buffer=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    let offset=0;
    function take(Type,count){
      // Each its own copy: a view of any of them would keep the whole file.
      const a=new Type(buffer.slice(offset,offset+count*Type.BYTES_PER_ELEMENT));offset+=a.byteLength;return a;
    }
    const fixed={occ:take(Uint8Array,N),alb:take(Float32Array,AN*4)};
    const occ=take(Uint8Array,N),sdf=take(Uint8Array,N*2),albedo=take(Uint8Array,AN*4);
    const emit={};
    for(const mode of ['day','dayoff','night'])emit[mode]=take(Uint16Array,AN*4);
    const size=take(Uint32Array,1)[0];
    if(!size||size%WIDTH||size>N*17+WIDTH)return null;
    fixed.near=take(Uint32Array,size);
    const {key,shape,tris,albedos}=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,offset)));
    return {key,shape,inView:await view,side:mobile?4:8,fixed,occ,sdf,albedo,emit,tris,albedos};
  }catch(e){console.warn('Se calculará el campo solar localmente.',e);return null;}
}
function* voxelize(scene,want,near=null,onlyNear=false,groupLED=null,receivers=false){
  const [nx,ny]=DIMS,[ax,ay]=ADIMS;
  const occ=onlyNear?null:new Uint8Array(N);
  const alb=onlyNear?null:new Float32Array(AN*4),emit=onlyNear?null:new Float32Array(AN*3);
  const box=new THREE.Box3(new THREE.Vector3(...MIN),new THREE.Vector3(...MAX)),wb=new THREE.Box3();
  const A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),M=new THREE.Matrix4(),IM=new THREE.Matrix4();
  const coverage=onlyNear?null:new Float32Array(N);
  const {meshes,leds}=surfaces(scene,want,receivers),albedos={};
  let tris=0,solid=false,projected=0,tc,source;
  const raster=cellRaster(MIN,DIMS,VOX,(x,y,z,area)=>{
    const v=(z*ny+y)*nx+x;
    coverage[v]=solid?1:coverage[v]+area*projected;
    const a=(((z>>1)*ay+(y>>1))*ax+(x>>1))*4;
    alb[a]+=tc[0]*area;alb[a+1]+=tc[1]*area;alb[a+2]+=tc[2]*area;alb[a+3]+=area;
  });
  const emitter=cellRaster(MIN,ADIMS,2*VOX,(x,y,z,area)=>{
    const q=((z*ay+y)*ax+x)*3;
    if(groupLED){groupLED(q/3,source,area,tc);return;}
    emit[q]+=tc[0]*area;emit[q+1]+=tc[1]*area;emit[q+2]+=tc[2]*area;
  });
  const all=groupLED?leds:onlyNear?meshes:meshes.concat(leds);
  for(let j=0;j<all.length;j++){
    const {o,m,start,end}=all[j],ex=o.userData.exported?.material,geo=o.geometry;
    const pos=geo.attributes.position,index=geo.index,cut=cutout(geo,m);
    if(cut?.unreadable)continue;
    const emitting=!!groupLED||j>=meshes.length,deformed=o.isSkinnedMesh||o.morphTargetInfluences?.some(x=>x!==0);
    const surface=near&&!emitting?diffuseSurface(geo,m):null;
    if(!geo.boundingBox)geo.computeBoundingBox();
    // Structural boundaries and movable doors must remain watertight.
    solid=doorOf(o)||ex==='wall'||ex==='floor'||ex==='tile';
    // Isotropic mean projection of a sheet. For closed shells a ray
    // crosses both entry and exit, hence half the weight per face.
    projected=m.side===THREE.DoubleSide?.5:.25;
    const count=o.isInstancedMesh?o.count:1;
    const col=emitting?(m.emissive?m.emissive.toArray().map(c=>c*(m.emissiveIntensity??1)):m.color?.toArray()||[1,.8,.6]):albedoOf(m,ex);
    if(!emitting)albedos[ex||o.name||m.name||m.type]=col.map(v=>+v.toFixed(2));
    for(let n=0;n<count;n++){
      M.copy(o.matrixWorld);
      if(o.isInstancedMesh){o.getMatrixAt(n,IM);M.multiply(IM);}
      if(!deformed&&!wb.copy(geo.boundingBox).applyMatrix4(M).intersectsBox(box))continue;
      const base=o.instanceColor?col.map((v,k)=>v*o.instanceColor.getComponent(n,k)):col;
      if(surface&&o.instanceColor)surface.instance(o.instanceColor,n);
      for(let t=start;t+2<end;t+=3){
        if((t&2047)===0)yield;
        const a=index?index.getX(t):t,b=index?index.getX(t+1):t+1,c=index?index.getX(t+2):t+2;
        if(deformed){
          o.getVertexPosition(a,A);o.getVertexPosition(b,B);o.getVertexPosition(c,C);
        }else{
          A.fromBufferAttribute(pos,a);B.fromBufferAttribute(pos,b);C.fromBufferAttribute(pos,c);
        }
        A.applyMatrix4(M);B.applyMatrix4(M);C.applyMatrix4(M);
        if(Math.max(A.x,B.x,C.x)<MIN[0]||Math.min(A.x,B.x,C.x)>MAX[0]||Math.max(A.z,B.z,C.z)<MIN[2]||Math.min(A.z,B.z,C.z)>MAX[2]||Math.max(A.y,B.y,C.y)<MIN[1]||Math.min(A.y,B.y,C.y)>MAX[1])continue;
        if(cut)cut.bind(a,b,c);
        tc=base;
        if(emitting){
          if(groupLED)source=geo.attributes.circuitId?.getX(a)??circuit((A.x+B.x+C.x)/3,(A.y+B.y+C.y)/3,(A.z+B.z+C.z)/3,ex==='ledStrip');
          emitter(A,B,C,cut);continue;
        }
        tris++;
        if(ex){
          const ux=B.x-A.x,uy=B.y-A.y,uz=B.z-A.z,vx=C.x-A.x,vy=C.y-A.y,vz=C.z-A.z;
          const nx_=uy*vz-uz*vy,ny_=uz*vx-ux*vz,nz_=ux*vy-uy*vx;
          tc=exportedAlbedo(ex,(A.x+B.x+C.x)/3,(A.z+B.z+C.z)/3,ny_/(Math.hypot(nx_,ny_,nz_)||1))||base;
        }
        if(near){
          if(surface)surface.bind(a,b,c);
          near.triangle(A,B,C,tc,cut,surface);
        }
        if(!onlyNear)raster(A,B,C,cut);
      }
    }
    yield;
  }
  if(!onlyNear)for(let i=0;i<N;i++)occ[i]=opacity(coverage[i]);
  return {coverage,occ,alb,emit,tris,albedos,near:near?.pack()};
}
const isLed=(o,m,ex)=>ex==='led'||ex==='ledStrip'||/\bled\b/i.test(m?.name||'')||/\bLED\b/.test(o.name||'');
// The fixed scene and the door leaves together; distances over the voxel box lo..hi (exact
// inside it), written to `sdf` over in0..in1 (null: the whole grid). A door's region: the
// written box 1.2 m round its swing, the box searched 2.4 m round it, so every distance up to
// 1.2 m there is exact (the shadow march steps at most 0.6 m: a longer one, still a lower
// bound of the true one or past 1.2 m, never steps through a wall).
function* distances(fixed,doors,occ,sdf,lo=[0,0,0],hi=DIMS,in0=lo,in1=hi){
  const [nx,ny]=DIMS,sx=hi[0]-lo[0],sy=hi[1]-lo[1],sz=hi[2]-lo[2];
  for(let k=lo[2];k<hi[2];k++){for(let j=lo[1];j<hi[1];j++){const o=(k*ny+j)*nx;for(let i=lo[0];i<hi[0];i++)occ[o+i]=Math.max(fixed.occ[o+i],doors.occ[o+i]);}if((k&7)===0)yield;}
  const f=new Float32Array(sx*sy*sz),at=(i,j,k)=>(k*sy+j)*sx+i;
  for(let k=0;k<sz;k++)for(let j=0;j<sy;j++)for(let i=0;i<sx;i++)f[at(i,j,k)]=distanceSeed(occ[((k+lo[2])*ny+j+lo[1])*nx+i+lo[0]]);
  yield;
  const L=Math.max(sx,sy,sz),src=new Float32Array(L),dst=new Float32Array(L),vv=new Int32Array(L),zz=new Float32Array(L+1);
  for(let k=0;k<sz;k++){for(let j=0;j<sy;j++){const o=at(0,j,k);for(let i=0;i<sx;i++)src[i]=f[o+i];edt1d(src,sx,dst,vv,zz);for(let i=0;i<sx;i++)f[o+i]=dst[i];}if((k&7)===0)yield;}
  for(let k=0;k<sz;k++){for(let i=0;i<sx;i++){for(let j=0;j<sy;j++)src[j]=f[at(i,j,k)];edt1d(src,sy,dst,vv,zz);for(let j=0;j<sy;j++)f[at(i,j,k)]=dst[j];}if((k&7)===0)yield;}
  for(let j=0;j<sy;j++){for(let i=0;i<sx;i++){for(let k=0;k<sz;k++)src[k]=f[at(i,j,k)];edt1d(src,sz,dst,vv,zz);for(let k=0;k<sz;k++)f[at(i,j,k)]=dst[k];}yield;}
  for(let k=in0[2];k<in1[2];k++)for(let j=in0[1];j<in1[1];j++)for(let i=in0[0];i<in1[0];i++){
    const v=(k*ny+j)*nx+i;
    sdf[2*v]=Math.min(255,Math.round(Math.sqrt(f[at(i-lo[0],j-lo[1],k-lo[2])])*VOX*100));
    sdf[2*v+1]=occ[v]===SOLID?0:occ[v];
  }
}
const finite=(v,max=6e4)=>Number.isFinite(v)?Math.min(Math.max(v,0),max):0;
function emitGrid(fixed,out){for(let v=0;v<AN;v++)for(let c=0;c<3;c++)out[v*4+c]=THREE.DataUtils.toHalfFloat(finite(fixed.emit[v*3+c]));}
function albedoGrid(fixed,doors,out){
  for(let v=0;v<AN;v++){
    const a=v*4,n=fixed.alb[a+3]+doors.alb[a+3];
    if(!n){out[a]=out[a+1]=out[a+2]=out[a+3]=0;continue;}
    for(let c=0;c<3;c++)out[a+c]=Math.round(finite((fixed.alb[a+c]+doors.alb[a+c])/n,1)*255);out[a+3]=255;
  }
}
// The whole field (sliced): fixed scene, door leaves, distances and albedo.
function* buildField(scene,side=8){
  const fixed=yield* voxelize(scene,o=>!doorOf(o),side?createGrid(MIN,DIMS,VOX,side):null);
  const doors=yield* voxelize(scene,doorOf,side?createGrid(MIN,DIMS,VOX,side,true):null);
  const occ=new Uint8Array(N),sdf=new Uint8Array(2*N),albedo=new Uint8Array(AN*4);
  yield* distances(fixed,doors,occ,sdf);albedoGrid(fixed,doors,albedo);
  const emit=new Uint16Array(AN*4);emitGrid(fixed,emit);
  return {fixed,doors,occ,sdf,albedo,emit,tris:fixed.tris+doors.tris,albedos:{...fixed.albedos,...doors.albedos}};
}
function texture3D(data,dims,format,type=THREE.UnsignedByteType){
  const [nx,ny,nz]=dims,t=new THREE.Data3DTexture(data,nx,ny,nz);
  t.format=format;t.type=type;t.minFilter=t.magFilter=THREE.LinearFilter;
  t.wrapS=t.wrapT=t.wrapR=THREE.ClampToEdgeWrapping;t.unpackAlignment=1;t.generateMipmaps=false;t.needsUpdate=true;return t;
}
// Ceiling height over (x, z): the first occupied voxel above 1.8 m.
function ceilingAt(occ,x,z){
  const [nx,ny]=DIMS,i=Math.floor((x-MIN[0])/VOX),k=Math.floor((z-MIN[2])/VOX);
  for(let j=Math.ceil((1.8-MIN[1])/VOX);j<ny;j++)if(occ[(k*ny+j)*nx+i]===SOLID)return MIN[1]+j*VOX;
  return 2.5;
}

// ---------------------------------------------------------------- rooms, zones and fixtures
// data.rooms (Terraza left out: outdoors) plus the entrance and the bedrooms' hall, which have
// no box there. Zones: rooms open to each other (no door between them) share their light.
// Per-room calibration (sky, fixtures) against the bake, scripts/tiempo-real.mjs calib --views
// scripts/tiempo-real-casa-views.json: the suite's joinery strips, cove and glass partitions return
// more light in Cycles than the live path keeps.
const GAINS={'Dormitorio principal':[1.45,2.15],'Estudio':[1.45,2.15]};  // one value: no step at the glass partition

const ZONES={'Salón':0,'Comedor':0,'Cocina':0,'Distribuidor':0,'Recibidor':0,'Dormitorio principal':1,'Estudio':1,'Vestidor y baño':1,
  'Despensa':2,'Juegos e invitados':3,'Dormitorio niñas':4,'Baño':5,'Aseo':6,'Lavadero':7,'Distribuidor dormitorios':8};
function houseRooms(data){
  return [...(data.rooms||[]),...EXTRA_ROOMS].filter(r=>r.name in ZONES)
    .map((r,i)=>({name:r.name,id:i+1,box:[r.box[0][0],r.box[0][1],r.box[1][0],r.box[1][1]],zone:1<<ZONES[r.name]}));
}
// The room map (see liveSlot): 1 + room index per plan cell at 7 cm, 0 outside. Seeds: the free
// cells of each plan box; flood through free cells (occupancy at 1.9 m: above the furniture,
// under the door heads) at most 1.1 m beyond the boxes, never across a door's closed line or a
// window; then up to 12 rings (84 cm) into walls and furniture (deep wardrobes are solid at 1.9 m). Each room's box becomes the bounds of its cells.
function roomMap(rooms,occ,data){
  const [nx,ny,nz]=DIMS,j=Math.round((1.9-MIN[1])/VOX),free=new Uint8Array(nx*nz),map=new Uint8Array(nx*nz),dist=new Uint8Array(nx*nz);
  const ci=x=>Math.floor((x-MIN[0])/VOX),ck=z=>Math.floor((z-MIN[2])/VOX);
  for(let k=0;k<nz;k++)for(let i=0;i<nx;i++)free[k*nx+i]=occ[(k*ny+j)*nx+i]===SOLID?0:1;
  const line=(a,b)=>{const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(VOX*.4))+1;
    for(let t=0;t<=n;t++){const x=a[0]+(b[0]-a[0])*t/n,z=a[1]+(b[1]-a[1])*t/n,i=ci(x),k=ck(z);if(i>=0&&k>=0&&i<nx&&k<nz)free[k*nx+i]=0;}};
  for(const d of data.doors||[])if(d.a&&d.b)line(d.a,d.b);
  // Glass the voxels leave out (window panes, fixed glass, shower screens), railings and jambs
  // (house.json colliders), sampled every 2 cm.
  const inside=(p,x,z)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>z)!==(p[j][1]>z)&&x<(p[j][0]-p[i][0])*(z-p[i][1])/(p[j][1]-p[i][1])+p[i][0])c=!c;return c;};
  for(const c of data.colliders||[]){
    if(!/^(Vidrio fijo|Ventana .* vidrio|Mampara|Barandilla)|jamba$/.test(c.name||''))continue;   // walls are already in the voxel field
    const p=c.poly,xs=p.map(v=>v[0]),zs=p.map(v=>v[1]);
    for(let x=Math.min(...xs)+.005;x<Math.max(...xs);x+=.02)for(let z=Math.min(...zs)+.005;z<Math.max(...zs);z+=.02)
      if(inside(p,x,z)){const i=ci(x),k=ck(z);if(i>=0&&k>=0&&i<nx&&k<nz)free[k*nx+i]=0;}
  }
  for(const w of data.sunProtection?.shutters||[])line([w.x0,w.z],[w.x1,w.z]);
  let q=[];
  // Seeds: cells in one box only (where two plan boxes overlap, the flood decides).
  const boxes=new Uint8Array(nx*nz);
  for(const r of rooms){const [x0,z0,x1,z1]=r.box;
    for(let k=Math.max(0,ck(z0));k<=Math.min(nz-1,ck(z1));k++)for(let i=Math.max(0,ci(x0));i<=Math.min(nx-1,ci(x1));i++){const c=k*nx+i;boxes[c]++;if(free[c]&&!map[c])map[c]=r.id;}}
  for(let c=0;c<nx*nz;c++)if(map[c]){if(boxes[c]>1)map[c]=0;else q.push(c);}
  const nb=c=>{const i=c%nx,o=[];if(i>0)o.push(c-1);if(i<nx-1)o.push(c+1);if(c>=nx)o.push(c-nx);if(c<nx*(nz-1))o.push(c+nx);return o;};
  for(let step=1;step<=16&&q.length;step++){const next=[];for(const c of q)for(const n of nb(c))if(free[n]&&!map[n]){map[n]=map[c];dist[n]=step;next.push(n);}q=next;}
  // Seams: free cells next to free cells of another room (no wall or door between): where a
  // room's light meets the next one's in open space (scripts/tiempo-real.mjs seams).
  const seams={};
  for(let c=0;c<nx*nz;c++)if(free[c]&&map[c])for(const n of [c+1,c+nx])if(n<nx*nz&&free[n]&&map[n]&&map[n]!==map[c]){
    const a=rooms[map[c]-1],b=rooms[map[n]-1],key=[a.name,b.name].sort().join(' | ');const i=c%nx,k=(c-i)/nx;
    const e=seams[key]??={cells:0,at:[]};e.cells++;if(e.at.length<40)e.at.push([+(MIN[0]+(i+.5)*VOX).toFixed(2),+(MIN[2]+(k+.5)*VOX).toFixed(2),n===c+1?"x":"z"]);}
  rooms.seams=seams;
  q=[];for(let c=0;c<nx*nz;c++)if(map[c])q.push(c);
  // Light zones per cell: rooms open to each other (no wall, door or window between them, as
  // the dressing room and the pantry) share their zones over the whole open space, so a lamp's
  // light is never cut on a line across a floor; the distance field shades it as it should.
  const label=new Int32Array(nx*nz).fill(-1),compZone=[];
  for(let c0=0;c0<nx*nz;c0++){if(!free[c0]||label[c0]>=0)continue;const id=compZone.length;let z=0,st=[c0];label[c0]=id;
    while(st.length){const c=st.pop();if(map[c])z|=rooms[map[c]-1].zone;for(const n of nb(c))if(free[n]&&label[n]<0){label[n]=id;st.push(n);}}compZone.push(z);}
  const zmap=new Uint16Array(nx*nz);for(let c=0;c<nx*nz;c++)if(map[c])zmap[c]=compZone[label[c]];
  for(const e of Object.values(seams))e.sameZones=e.at.every(([x,z])=>true);
  let zoneSteps=0;for(let c=0;c<nx*nz;c++)if(free[c])for(const n of [c+1,c+nx])if(n<nx*nz&&free[n]&&zmap[n]!==zmap[c])zoneSteps++;rooms.zoneSteps=zoneSteps;
  q=[];for(let c=0;c<nx*nz;c++)if(map[c])q.push(c);
  for(let ring=0;ring<12;ring++){const next=[];for(const c of q)for(const n of nb(c))if(!free[n]&&!map[n]){map[n]=map[c];zmap[n]=zmap[c];next.push(n);}q=next;}
  for(const r of rooms){let x0=1e9,z0=1e9,x1=-1e9,z1=-1e9;
    for(let c=0;c<nx*nz;c++)if(map[c]===r.id){const i=c%nx,k=(c-i)/nx;x0=Math.min(x0,i);x1=Math.max(x1,i);z0=Math.min(z0,k);z1=Math.max(z1,k);}
    if(x1>=x0)r.cells=[MIN[0]+x0*VOX,MIN[2]+z0*VOX,MIN[0]+(x1+1)*VOX,MIN[2]+(z1+1)*VOX];}
  rooms.cellMap=map;rooms.zoneMap=zmap;return map;
}
// The zone of the room at x, z: the room map once built, the plan boxes before.
const zoneAt=(rooms,x,z)=>{
  if(rooms.cellMap){const i=Math.floor((x-MIN[0])/VOX),k=Math.floor((z-MIN[2])/VOX);if(i<0||k<0||i>=DIMS[0]||k>=DIMS[2])return 0;
    const zm=rooms.zoneMap[k*DIMS[0]+i];if(zm)return zm;}
  for(const r of rooms){const [x0,z0,x1,z1]=r.box;if(x>=x0&&x<=x1&&z>=z0&&z<=z1)return r.zone;}return 0;};
// light_layout.py, as bake_house.py places them: DOWNLIGHTS (x, z, power), rail_spots(), PENDANTS
// (x, z, globe bottom, diameter, W/m²). wallLights and lightLines come with the house data.
const DOWNLIGHTS=[
  ...[6.743,8.566].flatMap(x=>[-7.171,-6.971,-5.673,-5.472].map(z=>[x,z,14])),
  ...[-8.374,-7.711,-7.048].map(z=>[2.475,z,16]),[4.184,-9.173,22],[4.184,-6.473,22],
  ...[1.939,3.249].flatMap(x=>[-3.736,-3.586].map(z=>[x,z,12])),...[1.878,2.524,3.169].flatMap(x=>[-2.317,-2.167].map(z=>[x,z,10])),
  [3.188,-1.597,12],[3.188,-1.024,12],[6.05,-3.151,22],[6.05,-2.19,22],[6.05,-1.23,22],
  [13.372,-7.943,22],[13.372,-6.888,22],...[13.927,15.402].flatMap(x=>[-9.18,-8.881].map(z=>[x,z,14])),
  [16.118,-8.576,24],[16.118,-7.076,24],[15.803,-3.439,10],[16.604,-3.439,10],[15.917,-2.217,12],[16.49,-2.217,12],
  [18.047,-4.505,10],[18.047,-3.855,10],[18.116,-3.502,12],[18.116,-2.929,12],[16.102,-1.29,24],[17.132,-1.29,24]];
const RAIL_SPOTS=[...[-3.388,-1.111].flatMap(z=>[8.479,9.409,10.339,11.268,12.197].map(x=>[x,z,22])),
  ...[13.791,14.679].flatMap(x=>[-3.16,-1.96].map(z=>[x,z,24]))];
const PENDANTS=[[.74,-8.999,1.15,.18,70],[.74,-6.422,1.15,.18,70],[11.818,-6.44,1.55,.34,70]];
const WALL_LIGHT_POWER=6;
// Fixtures' own gain per room, against local Cycles renders (scripts/luz_salon_cycles.py, v3): the
// entrance's rail spots and wall light are narrow beams in Cycles, a cosine disc here, so in a
// 1.7 m corridor the live light came out ≈ 0.9 stops too bright. On the source, not the receiver:
// no step where the entrance opens to the living room.
const FIXTURE_GAINS={'Recibidor':.48,'Juegos e invitados':1.18};
function fixtures(data,occ,rooms,gains=FIXTURE_GAINS){
  const pts=[],lns=[],z=(x,zz)=>zoneAt(rooms,x,zz);
  const gain=(x,zz)=>{for(const r of rooms){const [x0,z0,x1,z1]=r.box;if(r.name in gains&&x>=x0&&x<=x1&&zz>=z0&&zz<=z1)return gains[r.name];}return 1;};
  for(const [x,zz,power] of DOWNLIGHTS)pts.push({p:[x,ceilingAt(occ,x,zz)-.02,zz],power:power*.3*gain(x,zz),kind:0,color:WARM,zone:z(x,zz)});
  for(const [x,zz,power] of RAIL_SPOTS)pts.push({p:[x,ceilingAt(occ,x,zz)-.125,zz],power:power*.3*gain(x,zz),kind:0,color:WARM,zone:z(x,zz)});
  for(const [x,zz,y,d,power] of PENDANTS)pts.push({p:[x,y+d/2,zz],power,kind:1,r:d/2,color:LED,zone:z(x,zz)});
  // Recessed wall lights and sconces: a slot lit downwards 2 cm off its wall (a disc aimed down).
  for(const w of data.wallLights||[]){const [x,zz]=w.at,[nx,nz]=w.normal;pts.push({p:[x+nx*.04,w.y-.03,zz+nz*.04],power:WALL_LIGHT_POWER*.3*gain(x,zz),kind:0,color:WARM,zone:z(x+nx*.2,zz+nz*.2)});}
  for(const ln of data.lightLines||[]){
    const [ax,az]=ln.a,[bx,bz]=ln.b,[tx,tz]=ln.toward,up=ln.kind==='up',mx=(ax+bx)/2,mz=(az+bz)/2;
    // Wall strips have a measured diffuser height and aim in house.json.
    // Snapping them to the voxel ceiling leaves an unlit band above the beam.
    const y=ln.aim!=null?ln.y:Math.min(ln.y,ceilingAt(occ,mx,mz)-.03);
    const [h,v]=up?[.12,.30]:[ln.aim??.30,-1],l=Math.hypot(tx*h,v,tz*h);
    lns.push({a:[ax,az,bx,bz],y,power:ln.power*.3*gain(mx,mz),n:[tx*h/l,v/l,tz*h/l],lip:up?ln.y-.10:-9,color:ln.color,zone:z(mx,mz)||z(mx+tx*.25,mz+tz*.25)||z(mx-tx*.25,mz-tz*.25),mid:[mx,mz]});
  }
  for(const p of pts)p.circuit=circuit(...p.p);
  for(const l of lns)l.circuit=circuit(l.mid[0],l.y,l.mid[1],true);
  return {pts:pts.filter(p=>p.zone),lns:lns.filter(l=>l.zone)};
}

// ---------------------------------------------------------------- UVs for what no bake has
// Faces of the lightmapped meshes that neither bake covers (house uv 1,1: the salon's soffits
// and their risers, window reveals, sofa plinths… ≈ 600 m², most of it outside or hidden) fell
// back to the 14 cm volume: dark bands under the coves and on the reveals. Here they get a place
// in the live map: per mesh, faces grouped by their main direction (±x, ±y, ±z) and by shared
// corners, each group projected on its plane, shelf-packed in the atlas's free corner (right
// third, upper half: 1024² texels) at ≈ 4 cm, never under 4 texels across (risers are 9 cm
// tall). Indexed meshes with such faces are made non-indexed first (a corner shared by two
// groups needs two UVs). liveUv: the atlas position (half-atlas coordinates); 0,0 elsewhere.
const CHART={x0:2048,y0:1024,w:1024,h:1024,margin:1,min:4,texel:.04};
function chartPacker(){
  let x=0,y=0,row=0;
  return (tw,th)=>{const W=tw+2*CHART.margin,H=th+2*CHART.margin;
    if(x+W>CHART.w){x=0;y+=row;row=0;}
    if(y+H>CHART.h||W>CHART.w)return null;
    const at=[x+CHART.margin,y+CHART.margin];x+=W;row=Math.max(row,H);return at;};
}
function liveCharts(meshes,pack,inRoom){
  const A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),E1=new THREE.Vector3(),E2=new THREE.Vector3(),Nn=new THREE.Vector3();
  const charts=[];let full=0;
  for(const o of meshes){
    if(o.userData.liveCharts)continue;o.userData.liveCharts=true;
    let g=o.geometry;const u=g.attributes.uv1,s=g.attributes.salonUv;if(!u||o.isInstancedMesh)continue;
    const bad=(i)=>u.getX(i)*2>=1.999&&(!s||s.getX(i)*2>=1.999);
    const tri=(t,idx)=>idx?[idx.getX(t),idx.getX(t+1),idx.getX(t+2)]:[t,t+1,t+2];
    let any=false;{const idx=g.index,n=idx?idx.count:g.attributes.position.count;for(let t=0;t+2<n;t+=3){if(bad(tri(t,idx)[0])){any=true;break;}}}
    if(!any)continue;
    if(g.index){const ng=g.toNonIndexed();ng.userData={...g.userData};o.geometry=ng;g=ng;}
    const pos=g.attributes.position,uv1=g.attributes.uv1,n=pos.count,liveUv=new Float32Array(n*2);
    // Faces by direction, joined by shared corners (1 mm) within a direction.
    const groups=new Map();
    for(let t=0;t+2<n;t+=3){
      if(!(uv1.getX(t)*2>=1.999&&(!g.attributes.salonUv||g.attributes.salonUv.getX(t)*2>=1.999)))continue;
      A.fromBufferAttribute(pos,t).applyMatrix4(o.matrixWorld);B.fromBufferAttribute(pos,t+1).applyMatrix4(o.matrixWorld);C.fromBufferAttribute(pos,t+2).applyMatrix4(o.matrixWorld);
      const cx=(A.x+B.x+C.x)/3,cy=(A.y+B.y+C.y)/3,cz=(A.z+B.z+C.z)/3;
      if(cx<MIN[0]||cx>MAX[0]||cy<MIN[1]||cy>MAX[1]||cz<MIN[2]||cz>MAX[2]||!inRoom(cx,cz))continue;
      Nn.crossVectors(E1.subVectors(B,A),E2.subVectors(C,A));if(Nn.lengthSq()<1e-12)continue;
      Nn.normalize();if((Nn.y>.5&&cy>2.0)||(Nn.y<-.5&&cy<.25))continue;   // tops of walls and soffits, undersides at the floor: never seen
      const ax=Math.abs(Nn.x),ay=Math.abs(Nn.y),az=Math.abs(Nn.z),axis=ax>=ay&&ax>=az?0:ay>=az?1:2,d=axis*2+(Nn.getComponent(axis)<0?1:0);
      (groups.get(d)||groups.set(d,[]).get(d)).push([t,[A.clone(),B.clone(),C.clone()]]);
    }
    for(const [d,tris] of groups){
      const parent=tris.map((_,i)=>i),find=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i;},seen=new Map();
      tris.forEach(([,P],i)=>{for(const v of P){const k=`${Math.round(v.x*1e3)},${Math.round(v.y*1e3)},${Math.round(v.z*1e3)}`;if(seen.has(k))parent[find(i)]=find(seen.get(k));else seen.set(k,i);}});
      const comps=new Map();tris.forEach((tr,i)=>{const r=find(i);(comps.get(r)||comps.set(r,[]).get(r)).push(tr);});
      const axis=d>>1,[ua,va]=axis===0?['z','y']:axis===1?['x','z']:['x','y'];
      for(const list of comps.values()){
        let u0=1e9,v0=1e9,u1=-1e9,v1=-1e9;for(const [,P] of list)for(const v of P){u0=Math.min(u0,v[ua]);u1=Math.max(u1,v[ua]);v0=Math.min(v0,v[va]);v1=Math.max(v1,v[va]);}
        if(u1-u0<.03&&v1-v0<.03)continue;   // crumbs (cushion folds, trims): the volume is enough
        charts.push({o,liveUv,list,ua,va,u0,v0,w:Math.max(u1-u0,1e-4),h:Math.max(v1-v0,1e-4)});
      }
    }
    o.userData.liveUv=liveUv;
  }
  charts.sort((a,b)=>b.h-a.h);
  for(const c of charts){
    const tw=Math.max(CHART.min,Math.ceil(c.w/CHART.texel)),th=Math.max(CHART.min,Math.ceil(c.h/CHART.texel)),at=pack(tw,th);
    if(!at){full++;continue;}
    for(const [t,P] of c.list)P.forEach((v,k)=>{
      c.liveUv[(t+k)*2]=(CHART.x0+at[0]+(v[c.ua]-c.u0)/c.w*tw)/3072;c.liveUv[(t+k)*2+1]=(CHART.y0+at[1]+(v[c.va]-c.v0)/c.h*th)/2048;});
  }
  for(const o of meshes)if(o.userData.liveUv){o.geometry.setAttribute('liveUv',new THREE.BufferAttribute(o.userData.liveUv,2));delete o.userData.liveUv;}
  return {charts:charts.length,full,area:+charts.reduce((a,c)=>a+c.w*c.h,0).toFixed(1),big:charts.slice().sort((a,b)=>b.w*b.h-a.w*a.h).slice(0,15).map(c=>[[c.o.material].flat()[0].customProgramCacheKey(),c.ua+c.va,+c.u0.toFixed(2),+c.v0.toFixed(2),+c.w.toFixed(2),+c.h.toFixed(2),c.list.length])};
}

// ---------------------------------------------------------------- the controller
// One controller per page: the materials' programs keep the uniform objects they were first
// compiled with, so switching the option off and on again reuses them (rebuild() refreshes the
// field for any doors moved in the meantime).
// The field takes each map's mean colour: wait (4 s at most) for the images still loading, or
// a slow network would leave their furniture with the fallback albedo until the next rebuild.
async function texturesReady(scene){
  const waits=new Set();
  scene.traverseVisible(o=>{if(!o.isMesh)return;for(const m of [o.material].flat())for(const img of [m?.map?.image,m?.alphaMap?.image]){
    if(img instanceof HTMLImageElement&&!(img.complete&&img.naturalWidth))waits.add(img.decode().catch(()=>{}));}});
  if(waits.size)await Promise.race([Promise.all(waits),new Promise(r=>setTimeout(r,4000))]);
}
export async function createLiveLight({renderer,scene,data,lighting,mobile,refreshPicking,initial,mode,levels}){
  const mapsReady=mobile?null:(pendingHouseMaps??houseMaps());
  pendingHouseMaps=undefined;
  await texturesReady(scene);
  let t0=performance.now();
  const side=mobile?4:8;
  if(globalThis.__hornear)globalThis.__forma=fieldShape(scene);
  const cached=initial?.side===side&&initial.emit[mode]&&(initial.shape?sameShape(initial.shape,fieldShape(scene)):initial.key===fieldKey(scene));
  let field=cached?{...initial,emit:initial.emit[mode]}:await runSliced(buildField(scene,side));
  if(cached)field.doors=runSync(voxelize(scene,doorOf,createGrid(MIN,DIMS,VOX,side,true),true));
  initial=null;
  performance.mark(cached?'casa:campo-precargado':'casa:campo-calculado');
  let buildMs=performance.now()-t0,regionMs=0;
  let detailTex=null;
  function uploadDetail(){
    const a=withMovers(field.fixed.near,field.doors.near,N,side);
    detailTex?.dispose();detailTex=null;
    if(!a||a.length/WIDTH>renderer.capabilities.maxTextureSize)return;
    const t=new THREE.DataTexture(a,WIDTH,a.length/WIDTH,THREE.RedIntegerFormat,THREE.UnsignedIntType);
    t.internalFormat='R32UI';t.needsUpdate=true;
    // The page keeps no second copy of what the GPU already holds.
    detailTex=t;t.onUpdate=()=>{if(!contact||contact.words)queueMicrotask(()=>{if(detailTex===t)t.image.data=new Uint32Array(0);});};
  }
  uploadDetail();
  const contactField={get texture(){return detailTex;},origin:new THREE.Vector3(...MIN),dimensions:new THREE.Vector3(...DIMS),side,scale:side/VOX};
  const sdf=texture3D(field.sdf,DIMS,THREE.RGFormat),alb=texture3D(field.albedo,ADIMS,THREE.RGBAFormat),emit=texture3D(field.emit.slice(),ADIMS,THREE.RGBAFormat,THREE.HalfFloatType);
  const [pnx,pny,pnz]=PROBE.dims,W=pnx*6,H=pny*pnz;
  const target=()=>new THREE.WebGLRenderTarget(W,mobile?2*H:H,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false,generateMipmaps:false});
  const rts=[target(),target()];let cur=0;
  const rooms=houseRooms(data);
  // One R16UI texel per plan cell: room id (bits 0-3) and light zones (bits 4-12).
  const packRooms=(out=new Uint16Array(DIMS[0]*DIMS[2]))=>{roomMap(rooms,field.occ,data);for(let c=0;c<out.length;c++)out[c]=rooms.cellMap[c]|rooms.zoneMap[c]<<4;return out;};
  const roomTex=new THREE.DataTexture(packRooms(),DIMS[0],DIMS[2],THREE.RedIntegerFormat,THREE.UnsignedShortType);
  roomTex.internalFormat='R16UI';roomTex.minFilter=roomTex.magFilter=THREE.NearestFilter;roomTex.generateMipmaps=false;roomTex.unpackAlignment=2;roomTex.needsUpdate=true;
  const fixGains=mobile?{}:FIXTURE_GAINS;   // phones as in v2
  let fx=fixtures(data,field.occ,rooms,fixGains);
  const power=levels?.slice()||new Float32Array(32).fill(mode==='dayoff'?0:1);
  // A cached emission voxel may contain several ribbons. Keep the unscaled
  // flux per circuit, rasterising just the emitters on first local edit.
  let links;
  function updateEmitters(){
    const out=emit.image.data;
    emit.needsUpdate=true;
    if(power.every(x=>x===1)){out.set(field.emit);return;}
    out.fill(0);
    if(!power.some(Boolean))return;
    if(!links){
      links=new Map();
      runSync(voxelize(scene,()=>true,null,true,(v,id,area,col)=>{
        let parts=links.get(v);
        if(!parts)links.set(v,parts=new Map());
        let rgb=parts.get(id);
        if(!rgb)parts.set(id,rgb=[0,0,0]);
        for(let c=0;c<3;c++)rgb[c]+=area*col[c];
      }));
    }
    for(const [v,parts] of links){
      for(let c=0;c<3;c++){
        let flux=0;
        for(const [id,rgb] of parts)flux+=power[id]*rgb[c];
        out[v*4+c]=THREE.DataUtils.toHalfFloat(finite(flux));
      }
    }
  }
  if(power.some(x=>x!==1))updateEmitters();
  const bakeGains=()=>{const g=uniforms.liveBakeG.value;g.fill(1);if(!mobile)for(const r of rooms)g[r.id]=BAKED_GAIN[r.name]??BAKED_GAIN['*'];};
  const V4=(...a)=>new THREE.Vector4(...a),V3=(...a)=>new THREE.Vector3(...a),V2=(...a)=>new THREE.Vector2(...a),fill=(n,f)=>Array.from({length:n},f);
  const windows=(data.sunProtection?.shutters||[]).map(s=>({...s,zone:zoneAt(rooms,(s.x0+s.x1)/2,s.z+.4)})).filter(w=>w.zone);
  const PTS=mobile?MAX_PTS:ALL_PTS,LNS=mobile?MAX_LNS:ALL_LNS;
  const uniforms={
    liveSdf:{value:sdf},liveAlb:{value:alb},liveEmit:{value:emit},liveLed:{value:1},liveMin:{value:V3(...MIN)},liveSize:{value:V3(...DIMS.map(d=>d*VOX))},
    liveProbe:{value:rts[0].texture},liveProbeOrigin:{value:V3(...PROBE.origin)},liveProbeStep:{value:V3(...PROBE.step)},liveProbeDims:{value:PROBE.dims},
    liveWin:{value:fill(MAX_WIN,()=>V4(0,0,-99,0))},liveWinY:{value:fill(MAX_WIN,()=>V2())},
    liveCorners:{value:8},liveWindows:{value:MAX_WIN},livePoints:{value:PTS},liveLines:{value:LNS},
    livePanels:{value:6},liveGatherRays:{value:GATHER_RAYS},liveMarchSteps:{value:64},
    livePortalCount:{value:0},livePortalReturn:{value:fill(MAX_PORTALS,()=>V2())},livePortal:{value:fill(MAX_PORTALS,()=>V4())},livePortalInfo:{value:fill(MAX_PORTALS,()=>V4())},
    liveMask:{value:15},liveCal:{value:V3(...(mobile?CAL_MOBILE:CAL))},liveGatherGain:{value:GATHER_GAIN},liveSky:{value:V3()},liveSheer:{value:1},liveSteps:{value:mobile?8:12},liveLamps:{value:1},
    livePt:{value:fill(PTS,()=>V4())},livePtInfo:{value:fill(PTS,()=>V4())},livePtCol:{value:fill(PTS,()=>V3())},
    liveLnA:{value:fill(LNS,()=>V4())},liveLnB:{value:fill(LNS,()=>V4())},liveLnN:{value:fill(LNS,()=>V4())},liveLnCol:{value:fill(LNS,()=>V3())},
    liveRooms:{value:roomTex},liveBakeG:{value:new Float32Array(ROOM_IDS).fill(1)},liveSlotOf:{value:new Int32Array(ROOM_IDS).fill(-1)},liveRoomW:{value:new Float32Array(MAX_ROOMS)},liveRoomZ:{value:new Int32Array(MAX_ROOMS)},liveRoomG:{value:fill(MAX_ROOMS,()=>new THREE.Vector2(1,1))}
  };
  bakeGains();
  // Test parameter ?luzMask=N (1 sky, 2 fixtures, 4 bounce, 8 its occlusion): one part of the light alone, for the calibration against Cycles.
  {const q=new URLSearchParams(globalThis.location?.search||'');if(q.has('luzMask'))uniforms.liveMask.value=+q.get('luzMask')||0;
    if(q.has('luzCal')){const c=q.get('luzCal').split(',').map(Number);uniforms.liveCal.value.set(c[0],c[1],c[2]);if(c.length>3)uniforms.liveGatherGain.value=c[3];}}
  // Never change a bake's inputs when the user scrubs the clock.
  const basis={liveSky:{value:V3()},liveLamps:{value:0},liveVolY0:{value:0},liveGatherX0:{value:0},liveProbeY:{value:0}};
  function selectBasis(lamps){
    basis.liveSky.value.setScalar(lamps?0:SKY);
    basis.liveLamps.value=lamps?1:0;
    basis.liveVolY0.value=lamps?VH:0;
    basis.liveProbeY.value=mobile&&lamps?H:0;
  }
  const pass=new THREE.ShaderMaterial({uniforms:{...uniforms,...basis,prevProbe:{value:rts[0].texture},frameSeed:{value:0},rays:{value:mobile?4:8},blend:{value:1}},
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',fragmentShader:(mobile?'#define LIVE_FEW\n':'')+'#define PI 3.141592653589793\n'+PROBE_FS,depthTest:false,depthWrite:false});
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),pass);quad.frustumCulled=false;
  const passScene=new THREE.Scene();passScene.add(quad);const passCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  for(const rt of rts){renderer.setRenderTarget(rt);renderer.setClearColor(0x000000,0);renderer.clear();}
  renderer.setRenderTarget(null);
  // -------- desktop: computed once per geometry and kept (see the GLSL's LIVE_CACHE)
  const cacheOn=!mobile;liveCache=cacheOn;
  const MAP=[3072,2048],VW=ADIMS[0]*6,VH=ADIMS[2]*ADIMS[1];
  // Left/right: old and new geometry. Lower/upper: sky and lamps. Two samplers total.
  const rt10=(w,h,filter)=>{const rt=new THREE.WebGLRenderTarget(w,h,{type:THREE.UnsignedByteType,format:THREE.RGBAFormat,minFilter:filter,magFilter:filter,depthBuffer:false,generateMipmaps:false});rt.texture.internalFormat='RGB10_A2';rt.texture.type='UNSIGNED_INT_2_10_10_10_REV';return rt;};   // three r180 maps a GL constant's name straight to it (WebGLUtils.convert)
  const mapRT=cacheOn?rt10(2*MAP[0],2*MAP[1],THREE.LinearFilter):null,volRT=cacheOn?rt10(2*VW,2*VH,THREE.NearestFilter):null;
  const litRT=cacheOn?new THREE.WebGLRenderTarget(2*VW,VH,{type:THREE.HalfFloatType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false,generateMipmaps:false}):null;
  let shown=0,awake=true;
  const clearHalf=(rt,half,upper)=>{
    const prior=renderer.getRenderTarget(),w=rt.width/2,h=rt.height/2;
    rt.scissorTest=true;rt.scissor.set(half*w,upper?h:0,w,upper===undefined?rt.height:h);rt.viewport.set(0,0,rt.width,rt.height);
    renderer.setRenderTarget(rt);renderer.setClearColor(0x000000,0);renderer.clear(true,false,false);rt.scissorTest=false;renderer.setRenderTarget(prior);};
  if(cacheOn)for(const h of [0,1]){clearHalf(mapRT,h);clearHalf(volRT,h);}
  Object.assign(uniforms,{liveMap:{value:mapRT?.texture||null},liveVol:{value:volRT?.texture||null},litVol:{value:litRT?.texture||null},liveMapT:{value:0},liveOld:{value:0},liveSkyPages:{value:new Int32Array(2)}});
  const maps=await mapsReady;
  const houseUniforms={houseAvailable:{value:!!maps},houseMapsTex:{value:maps},housePower:{value:power}};
  const mapMat=new THREE.ShaderMaterial({uniforms:{...uniforms,...basis,...houseUniforms,liveBakeSlot:{value:-1}},vertexShader:MAP_VS,fragmentShader:'#define PI 3.141592653589793\n'+MAP_FS,side:THREE.DoubleSide,depthTest:false,depthWrite:false});
  const volMat=new THREE.ShaderMaterial({uniforms:{...uniforms,...basis,liveVolX0:{value:0}},vertexShader:'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',fragmentShader:'#define PI 3.141592653589793\n'+VOL_FS,depthTest:false,depthWrite:false});
  const litMat=new THREE.ShaderMaterial({uniforms,defines:{LIVE_LIGHT:'',LIVE_CACHE:''},vertexShader:'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',fragmentShader:'#define PI 3.141592653589793\n'+GLSL+`
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy);int page=at.x/${ADIMS[0]*6};
  vec4 s=texelFetch(liveVol,at+ivec2((skyPage(page)-page)*${ADIMS[0]*6},0),0);
  gl_FragColor=vec4(liveVolLight(at,s),s.a);
}`,depthTest:false,depthWrite:false});
  const litScene=new THREE.Scene(),litQuad=new THREE.Mesh(quad.geometry,litMat);litQuad.frustumCulled=false;litScene.add(litQuad);
  const volScene=new THREE.Scene(),volQuad=new THREE.Mesh(quad.geometry,volMat);volQuad.frustumCulled=false;volScene.add(volQuad);
  // The house's lightmapped meshes, drawn again in their lightmap UVs (same geometry, no copy).
  const mapScene=new THREE.Scene(),proxies=new Map();mapScene.matrixWorldAutoUpdate=false;
  const shownInScene=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true;};
  const packChart=chartPacker();let chartInfo=null;
  function syncProxies(){
    const live=new Set(),lit=[];
    scene.traverse(o=>{if(o.isMesh&&o.geometry?.attributes?.uv1&&[o.material].flat().some(m=>m?.userData?.bakedLit))lit.push(o);});
    const ci=liveCharts(lit,packChart,(x,z)=>{const i=Math.floor((x-MIN[0])/VOX),k=Math.floor((z-MIN[2])/VOX);return i>=0&&k>=0&&i<DIMS[0]&&k<DIMS[2]&&rooms.cellMap[k*DIMS[0]+i]>0;});if(ci.charts)chartInfo=ci;
    // UV charting may have replaced indexed geometry since the last frame.
    refreshPicking?.();
    scene.traverse(o=>{
      if(!o.isMesh||!o.geometry?.attributes?.uv1||![o.material].flat().some(m=>m?.userData?.bakedLit))return;
      let px=proxies.get(o);
      if(!px){px=new THREE.Mesh(o.geometry,mapMat);px.matrixAutoUpdate=false;px.frustumCulled=false;proxies.set(o,px);mapScene.add(px);}
      px.geometry=o.geometry;px.matrix.copy(o.matrixWorld);px.matrixWorld.copy(o.matrixWorld);px.visible=shownInScene(o);live.add(o);
    });
    for(const [o,px] of proxies)if(!live.has(o)){mapScene.remove(px);proxies.delete(o);}
  }
  // Where each room's texels lie in the atlas: per mesh (cached until it moves) the texel area of
  // its faces by atlas row band (ROWS of 16 px) and 7 cm cell, then summed per room through the
  // room map. The map pass draws a room in row ranges of about MAP_TEXELS texels each (the gather
  // costs per texel), rows a room has nothing in are skipped: even frames, fewer of them.
  const ROWS=128,MAP_TEXELS=15000;
  const meshRows=new WeakMap(),V=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
  function rowsOf(o){
    const g=o.geometry,key=o.matrixWorld.elements.join(',');let c=meshRows.get(o);
    if(c&&c.g===g&&c.key===key)return c.bins;
    const pos=g.attributes.position,u=g.attributes.uv1,lu=g.attributes.liveUv,idx=g.index,n=idx?idx.count:pos.count,bins=new Map();
    const at=i=>idx?idx.getX(i):i;
    const st=(i,out)=>{const ux=u.getX(i)*2,uy=u.getY(i);
      if(ux<1.999){out[0]=ux<1?ux*2/3:(ux+1)/3;out[1]=ux<1?uy:uy*.5;}else if(lu&&lu.getX(i)>.5){out[0]=lu.getX(i);out[1]=lu.getY(i);}else return false;return true;};
    const a=[0,0],b=[0,0],c2=[0,0];
    for(let t=0;t+2<n;t+=3){const i0=at(t),i1=at(t+1),i2=at(t+2);
      if(!st(i0,a)||!st(i1,b)||!st(i2,c2))continue;
      const area=Math.abs((b[0]-a[0])*(c2[1]-a[1])-(c2[0]-a[0])*(b[1]-a[1]))*.5*MAP[0]*MAP[1];if(!(area>0))continue;
      V[0].fromBufferAttribute(pos,i0);V[1].fromBufferAttribute(pos,i1);V[2].fromBufferAttribute(pos,i2);
      V[0].add(V[1]).add(V[2]).multiplyScalar(1/3).applyMatrix4(o.matrixWorld);
      const ci=Math.floor((V[0].x-MIN[0])/VOX),ck=Math.floor((V[0].z-MIN[2])/VOX);if(ci<0||ck<0||ci>=DIMS[0]||ck>=DIMS[2])continue;
      const y0=Math.min(a[1],b[1],c2[1]),y1=Math.max(a[1],b[1],c2[1]),r0=Math.max(0,Math.floor(y0*ROWS)),r1=Math.min(ROWS-1,Math.floor(y1*ROWS));
      const per=area/(r1-r0+1),cell=ck*DIMS[0]+ci;
      for(let r=r0;r<=r1;r++){const k=r*DIMS[0]*DIMS[2]+cell;bins.set(k,(bins.get(k)||0)+per);}
    }
    meshRows.set(o,{g,key,bins});return bins;
  }
  // [{y0,h}] pixel row ranges for one room id.
  function mapChunks(roomId){
    const rows=new Float64Array(ROWS),NC=DIMS[0]*DIMS[2];
    for(const [o,px] of proxies){if(!px.visible)continue;for(const [k,v] of rowsOf(o)){if(rooms.cellMap[k%NC]===roomId)rows[(k/NC)|0]+=v;}}
    const out=[],hr=MAP[1]/ROWS;let start=-1,acc=0;
    for(let r=0;r<=ROWS;r++){
      const v=r<ROWS?rows[r]:0;
      if(start>=0&&(r===ROWS||acc+v>MAP_TEXELS)){out.push({y0:start*hr,h:(r-start)*hr,texels:Math.round(acc)});start=-1;acc=0;}
      if(v>0){if(start<0)start=r;acc+=v;}   // empty rows inside a range cost nothing; before one, skipped
    }
    return out;
  }
  // Rebuild after geometry or active rooms change. Each basis uses the same
  // 20 probe iterations, volume and map chunks. Crossfade only complete pairs.
  const PROBE_IT=20,VOL_ROWS=24,FADE_MS=400;
  let job=null;const timing={last:null};
  const draw=(target,sceneToDraw,rectPx,view=null)=>{
    const prior=renderer.getRenderTarget(),auto=renderer.autoClear;renderer.autoClear=false;
    if(rectPx){target.scissorTest=true;target.scissor.set(...rectPx);}target.viewport.set(...(view||[0,0,target.width,target.height]));
    renderer.setRenderTarget(target);renderer.render(sceneToDraw,passCam);
    target.scissorTest=false;renderer.setRenderTarget(prior);renderer.autoClear=auto;
  };
  // The furniture's light again only when something it depends on changed.
  // At rest only one page of each atlas is read: the sky's and the lamps' may be different ones.
  // park() keeps those halves and gives the rest back; unpark() puts them where they were.
  let parked=null;
  function copy(from,to,x,y,w,h,X,Y){
    const gl=renderer.getContext(),{state,properties}=renderer,fb=gl.createFramebuffer();
    state.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,properties.get(from.texture).__webglTexture,0);
    state.activeTexture(gl.TEXTURE0);state.bindTexture(gl.TEXTURE_2D,properties.get(to.texture).__webglTexture);
    gl.copyTexSubImage2D(gl.TEXTURE_2D,0,X,Y,x,y,w,h);state.unbindTexture();
    state.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);
  }
  function park(){
    if(parked||!cacheOn||!awake||job||coming||dirty||building||uniforms.liveMapT.value)return false;
    const prior=renderer.getRenderTarget(),pages=[uniforms.liveSkyPages.value[0],shown];
    parked=[[mapRT,THREE.LinearFilter],[volRT,THREE.NearestFilter]].map(([rt,filter])=>{
      const w=rt.width/2,h=rt.height/2,half=rt10(w,2*h,filter);renderer.initRenderTarget(half);
      pages.forEach((p,k)=>copy(rt,half,p*w,k*h,w,h,0,k*h));rt.dispose();return {rt,half,w,h,pages};
    });
    litRT.dispose();litKey='';renderer.setRenderTarget(prior);return true;
  }
  function unpark(){
    if(!parked)return;
    const prior=renderer.getRenderTarget(),list=parked;parked=null;
    for(const {rt,half,w,h,pages} of list){
      renderer.initRenderTarget(rt);clearHalf(rt,0);clearHalf(rt,1);
      pages.forEach((p,k)=>copy(half,rt,0,k*h,w,h,p*w,k*h));half.dispose();
    }
    renderer.setRenderTarget(prior);lightVolume();
  }
  let litKey='';
  function lightVolume(){
    if(!cacheOn||!awake||parked)return;
    const u=uniforms,key=[...u.liveSky.value.toArray(),u.liveLamps.value,u.liveOld.value,...u.liveSkyPages.value,job?.phase==='fade'?job.t0:coming?.ready?coming.job.t0:0].join();
    if(key===litKey)return;
    litKey=key;draw(litRT,litScene,null);
  }
  function probeStep(it){
    const next=1-cur;
    // Fixed seeds and a fixed count: the same change gives the same light, whatever the frame rate.
    pass.uniforms.prevProbe.value=rts[cur].texture;pass.uniforms.frameSeed.value=it;
    // From zero; bounces build up over the first passes (half the old value kept each time), then a running mean.
    pass.uniforms.blend.value=it===0?1:it<12?.5:1/(it-10);
    draw(rts[next],passScene,rect);
    cur=next;uniforms.liveProbe.value=rts[cur].texture;
  }
  function startBasis(lamps){
    selectBasis(lamps);
    job.work=lamps?job.light:job.sky;
    basis.liveGatherX0.value=volMat.uniforms.liveVolX0.value=job.work*VW;
    for(const rt of rts){clearHalf(rt,0);clearHalf(rt,1);}
    Object.assign(job,{phase:'probes',it:0,lamps,rows:0,todo:null,done:[]});
  }
  function startJob(beforehand=false){
    unpark();
    if(!beforehand)dirty=false;
    // Independent ping-pong pages let a switch reuse the sky solution.
    // Never abandon a pending geometry/room refresh for a light edit.
    const lampsOnly=!beforehand&&!skyDirty&&(!job||job.lampsOnly);
    const pages=uniforms.liveSkyPages.value;
    const sky=lampsOnly?pages[0]:1-pages[0],light=1-shown;
    if(!beforehand)skyDirty=false;
    pages[1]=sky;
    for(const rt of [mapRT,volRT]){
      clearHalf(rt,light,true);
      if(!lampsOnly)clearHalf(rt,sky,false);
    }
    job={t0:performance.now(),sky,light,lampsOnly,gpu:0};
    if(lampsOnly&&!state.lamps){
      // The global multiplier already hides the previous layer. Adopt the
      // empty one now so a rapid restart never brings an old lamp back.
      shown=light;uniforms.liveOld.value=shown;uniforms.liveMapT.value=0;
      timing.last={ms:0,gpuMs:0,rooms:0,lampsOnly:true};job=null;return;
    }
    startBasis(lampsOnly);
    pass.uniforms.rays.value=16;
  }
  function stepJob(immediate=false){
    const t=performance.now();
    if(job.phase==='probes'){
      probeStep(job.it++);
      if(job.it>=PROBE_IT){job.phase='volume';const c=(v,a)=>Math.max(0,Math.min(ADIMS[a],Math.floor((v-MIN[a])/(2*VOX))));job.vol=[c(area[0]-.3,0),c(area[1]-.3,2),c(area[2]+.3,0)+1,c(area[3]+.3,2)+1];job.rows=job.vol[1];}
    }else if(job.phase==='volume'){
      const [i0,,i1,k1]=job.vol,k0=job.rows,k=Math.min(k1,k0+VOL_ROWS);
      draw(volRT,volScene,[job.work*VW+i0*6,basis.liveVolY0.value+k0*ADIMS[1],(i1-i0)*6,(k-k0)*ADIMS[1]]);
      job.rows=k;if(k>=k1){job.phase='map';
        if(!job.chunks){
          syncProxies();
          job.chunks=slots.map((s,i)=>({i,room:s.room})).filter(e=>e.room).sort((a,b)=>distTo(a.room,...cam)-distTo(b.room,...cam))
          .flatMap(e=>{const ch=mapChunks(e.room.id);return ch.length?ch.map((c,k)=>({...e,...c,last:k===ch.length-1})):[{...e,y0:0,h:0,last:true}];});
        }
        job.todo=job.chunks.slice();
      }
    }else if(job.phase==='map'){
      const e=job.todo.shift();
      if(e&&slots[e.i].room===e.room){
        mapMat.uniforms.liveBakeSlot.value=e.i;
        const x=job.work*MAP[0],y=job.lamps?MAP[1]:0;
        if(e.h)draw(mapRT,mapScene,[x,y+e.y0,MAP[0],e.h],[x,y,MAP[0],MAP[1]]);
        if(e.last)job.done.push(e);
      }
      if(!job.todo.length){
        if(!job.lamps&&uniforms.liveLamps.value>0){job.gpu+=performance.now()-t;startBasis(true);return;}
        job.phase='fade';job.fade0=performance.now();job.ms=job.fade0-job.t0;
        for(const d of job.done)if(slots[d.i].room===d.room)slots[d.i].ready=true;}
    }else if(job.phase==='fade'){
      const f=immediate?1:Math.min(1,(performance.now()-job.fade0)/(job.lampsOnly?140:FADE_MS));uniforms.liveMapT.value=f;
      if(f>=1){
        shown=job.light;uniforms.liveSkyPages.value[0]=job.sky;
        uniforms.liveOld.value=shown;uniforms.liveMapT.value=0;
        timing.last={ms:job.ms,gpuMs:job.gpu,rooms:job.done.length,lampsOnly:job.lampsOnly};job=null;return;
      }
    }
    job.gpu+=performance.now()-t;
  }
  // Mobile: exponentially forget the previous geometry before starting the
  // running mean. Keeping it as a fixed number of samples in the final mean
  // left daylight in a room indefinitely after closing its door.
  const CONVERGED=96,WARMUP=24;
  let frames=0,acc=0,lastFrame=0;
  let dirty=true,skyDirty=true;
  const restart=(lampsOnly=false)=>{
    if(!lampsOnly)skyDirty=true;
    acc=mobile&&!skyDirty&&!power.some(Boolean)?CONVERGED:0;
    dirty=true;
  };
  // calib: matched to the bake (scripts/tiempo-real.mjs calib, mean luminance of the three salon views):
  // sky ×1.25 at the reference sun (the light the live path leaves out: Cycles' world through the
  // openings, a second sheer bounce), fixtures ×1.35 (the joinery LED strips and the shelf lights,
  // not modelled live).
  const state={month:new Date().getMonth()+1,minutes:13*60,night:false,lamps:power.some(Boolean),calib:1.25,lampGain:1.35};
  function applySky(){
    const sun=sunAt(state.month,state.minutes,state.day,state.orientation,state.year),sky=state.night?{scale:0,color:DAY}:skyFor(sun.alt,sun.az,state.orientation);
    const hadLamps=uniforms.liveLamps.value>0;
    uniforms.liveSky.value.set(...sky.color.map(c=>finite(c*sky.scale*SKY*state.calib)));
    uniforms.liveLamps.value=state.lamps?state.lampGain:0;uniforms.liveSheer.value=state.night?1:Math.max(.03,finite(sky.scale,10));
    // A lamp layer is optional. Rebuild if it was omitted and is now needed.
    if(uniforms.liveLamps.value>0&&!hadLamps)restart(true);
    return {sun,sky};
  }
  applySky();

  // -------- the contact shadows, kept on the surfaces (contacto.mjs)
  const contact=cacheOn&&detailTex?new ContactCache(renderer,{dims:DIMS,origin:MIN,scale:side/VOX}):null;
  if(contact&&cached)contact.layout.inView=field.inView||null;
  let glass=null;
  function layContact(again=true,box=null){
    if(!contact)return;
    const t=performance.now();
    // Glass receives (what is behind it is seen through its shadow) but does not cast.
    if(again||!glass)glass=runSync(voxelize(scene,()=>true,createGrid(MIN,DIMS,VOX,side,true),true,null,true)).near;
    contact.setHouse(withMovers(detailTex.image.data,glass,N,side),detailTex,roomTex,roomTex.image.data,[field.doors.near.indices,glass.indices],box);
    contact.layoutMs=performance.now()-t;
  }
  const contactLights=zones=>contact?.setLights({windows,points:fx.pts,lines:fx.lns,power},zones);
  if(contact){Object.assign(uniforms,contact.uniforms);{const [x,z]=data.spawn||[9,-4];contact.eye=[x,1.6,z];}layContact();contactLights();}

  // -------- the active area: room boxes near the camera, their fixtures and windows
  const slots=fill(MAX_ROOMS,()=>({room:null,w:0,age:0,ready:false}));let rect=[0,0,W,H],area=[0,0,0,0],activeKey='',lacking=0,chosen=0,cam=[...(data.spawn||[9,-4])];
  const distTo=(r,x,z)=>{const [x0,z0,x1,z1]=r.cells||r.box;return Math.hypot(Math.max(x0-x,0,x-x1),Math.max(z0-z,0,z-z1));};
  // The cache must switch a whole open space together. Otherwise a walk
  // from the study leaves the dining floor on the daylight bake while the
  // adjacent living area already shows the current lamps.
  const zonesById=new Map();
  for(const room of rooms){
    if(!zonesById.has(room.zone))zonesById.set(room.zone,[]);
    zonesById.get(room.zone).push(room);
  }
  function nearbyRooms(x,z,primary,here,held){
    const candidates=[];
    for(const [zone,members] of zonesById){
      const priority=(zone&primary)?2:(zone&here)?1:0;
      let d=Infinity;
      for(const r of members)d=Math.min(d,distTo(r,x,z));
      if(priority||d<(held.has(members[0])?LEAVE:REACH))candidates.push({members,priority,d});
    }
    const pick=[];
    for(const {members} of candidates.sort((a,b)=>b.priority-a.priority||a.d-b.d)){
      if(pick.length+members.length<=MAX_ROOMS)pick.push(...members);
    }
    return pick;
  }
  function activate(x,z,lightsOnly=false,touring=false){
    // The camera's zones: those within 60 cm (standing in a doorway or an arch, both rooms).
    const primary=zoneAt(rooms,x,z);
    let here=primary;for(let a=0;a<8;a++)here|=zoneAt(rooms,x+.6*Math.cos(a*Math.PI/4),z+.6*Math.sin(a*Math.PI/4));
    const held=new Set(slots.filter(s=>s.room).map(s=>s.room));
    // Keep the solved rooms for the whole walk, including short pauses.
    // Do not rebake both atlases solely because the eye stopped. The menu,
    // a lighting edit or approaching a new zone still selects a full set.
    // A room already solved whose fixtures did not fit in the list: once in it, choose them again.
    const dark=lacking&here&~chosen;
    if(cacheOn&&touring&&activeKey&&!dark&&!rooms.some(r=>!held.has(r)&&((r.zone&here)||distTo(r,x,z)<1.5)))return;
    const pick=nearbyRooms(x,z,primary,here,held);
    const key=pick.map(r=>r.name).sort().join('|');const same=key===activeKey;if(same&&!lightsOnly&&!dark)return;if(same&&dark)lightsOnly=true;activeKey=key;
    // Keep the slots of rooms that stay (their fade), fill the free ones.
    for(const s of slots)if(s.room&&!pick.includes(s.room)){s.room=null;s.w=0;s.ready=false;}
    for(const r of pick)if(!slots.some(s=>s.room===r)){const s=slots.find(s=>!s.room);s.room=r;s.w=0;s.age=0;s.ready=false;}
    let zones=0,bx0=1e9,bz0=1e9,bx1=-1e9,bz1=-1e9;
    uniforms.liveSlotOf.value.fill(-1);
    slots.forEach((s,i)=>{
      const b=s.room?.cells||s.room?.box;if(s.room)uniforms.liveSlotOf.value[s.room.id]=i;uniforms.liveRoomZ.value[i]=s.room?s.room.zone:0;uniforms.liveRoomG.value[i].set(...(GAINS[s.room?.name]||[1,1]));
      if(b){zones|=s.room.zone;bx0=Math.min(bx0,b[0]);bz0=Math.min(bz0,b[1]);bx1=Math.max(bx1,b[2]);bz1=Math.max(bz1,b[3]);}
    });
    // The camera's zones first (nearest first), then the others' by distance.
    const near=(list,max,at)=>list.filter(l=>l.zone&zones).map(l=>({l,d:Math.hypot(at(l)[0]-x,at(l)[1]-z)+(l.zone&here?0:100)})).sort((a,b)=>a.d-b.d).slice(0,max).map(p=>p.l);
    const enabled=l=>power[l.circuit]>0;
    const pts=near(fx.pts.filter(enabled),PTS,p=>[p.p[0],p.p[2]]),lns=near(fx.lns.filter(enabled),LNS,l=>l.mid),wins=near(windows,MAX_WIN,w=>[(w.x0+w.x1)/2,w.z]);
    lacking=0;chosen=here;for(const [all,used] of [[fx.pts,pts],[fx.lns,lns]])for(const l of all)if((l.zone&zones)&&enabled(l)&&!used.includes(l))lacking|=l.zone;
    uniforms.livePoints.value=pts.length;uniforms.liveLines.value=lns.length;uniforms.liveWindows.value=wins.length;
    for(let i=0;i<PTS;i++){const p=pts[i];
      uniforms.livePt.value[i].set(...(p?[...p.p,p.power*power[p.circuit]]:[0,-99,0,0]));uniforms.livePtInfo.value[i].set(p?.r||0,p?.kind||0,p?.zone||0,p?.circuit??-1);uniforms.livePtCol.value[i].set(...(p?.color||[0,0,0]));}
    for(let i=0;i<LNS;i++){const l=lns[i];
      uniforms.liveLnA.value[i].set(...(l?l.a:[0,0,1,0]));uniforms.liveLnB.value[i].set(l?.y||0,l?l.power*power[l.circuit]:0,l?.zone||0,l?.circuit??-1);
      uniforms.liveLnN.value[i].set(...(l?[...l.n,l.lip]:[0,-1,0,9]));uniforms.liveLnCol.value[i].set(...(l?.color||[0,0,0]));}
    for(let i=0;i<MAX_WIN;i++){const w=wins[i];
      uniforms.liveWin.value[i].set(...(w?[w.x0,w.x1,w.z+.02,w.zone]:[0,0,-99,0]));uniforms.liveWinY.value[i].set(w?.sill||0,w?.head||0);}
    // Probes updated: those over the active boxes, one more all round.
    const P=PROBE,ix=v=>Math.round((v-P.origin[0])/P.step[0]),iz=v=>Math.round((v-P.origin[2])/P.step[2]);
    const i0=Math.max(0,ix(bx0)-1),i1=Math.min(pnx,ix(bx1)+2),k0=Math.max(0,iz(bz0)-1),k1=Math.min(pnz,iz(bz1)+2);
    rect=[i0*6,k0*pny,(i1-i0)*6,(k1-k0)*pny];area=[bx0,bz0,bx1,bz1];
    restart(lightsOnly);
  }
  activate(...cam);

  // -------- doors
  const doorState=new Map();
  // Diffuse enclosure approximation. A fraction rho of the flux entering
  // through the opening is reflected at each bounce, distributed over the
  // floor, ceiling and walls. Leave the aperture out of the reflecting area.
  const enclosureArea=rooms.map(({box:[x0,z0,x1,z1]})=>{
    const w=x1-x0,d=z1-z0;
    return 2*(w*d+(w+d)*2.4);
  });
  function doorReturn(x,z,opening){
    const i=Math.floor((x-MIN[0])/VOX),k=Math.floor((z-MIN[2])/VOX);
    const area=enclosureArea[rooms.cellMap[k*DIMS[0]+i]-1];
    if(!area)return 0;
    const rho=.50;
    return opening*rho/(area*(1-rho)+opening*rho);
  }
  // u: whose uniforms; at(d): how far each door is open.
  function updatePortals(doors,u=uniforms,at=d=>d.t){
    let i=0;
    for(const d of doors){
      const t=at(d);
      if(!t||d.active===false||d.glass||d.name==='Entrada'||!d.a||!d.b||i>=MAX_PORTALS)continue;
      const [x,z]=d.a,[x1,z1]=d.b,w=Math.hypot(x1-x,z1-z);
      if(w<.01||!(d.height>0))continue;
      const dx=(z-z1)/w,dz=(x1-x)/w,mx=(x+x1)/2,mz=(z+z1)/2;
      const left=zoneAt(rooms,mx+dx*.28,mz+dz*.28),right=zoneAt(rooms,mx-dx*.28,mz-dz*.28);
      if(!left||!right||left===right)continue;
      const open=d.type==='hinge'?Math.abs(Math.sin(d.delta*t)):t;
      u.livePortal.value[i].set(x,z,x1,z1);
      const area=w*d.height;
      u.livePortalReturn.value[i].set(doorReturn(mx+dx*.28,mz+dz*.28,area),doorReturn(mx-dx*.28,mz-dz*.28,area));
      u.livePortalInfo.value[i++].set(left,right,d.height,open);
    }
    u.livePortalCount.value=i;
  }
  const doorPose=d=>`${d.t}|${d.active!==false}`;
  const snapshotDoors=()=>{const moved=[];const seen=new Set();
    scene.traverse(o=>{const d=o.userData.door;if(!d||seen.has(d))return;seen.add(d);const t=doorPose(d);if(doorState.has(d)&&doorState.get(d)!==t)moved.push(d);doorState.set(d,t);});
    updatePortals(seen);return moved;};
  snapshotDoors();
  const toVox=(v,a)=>Math.max(0,Math.min(DIMS[a],Math.floor((v-MIN[a])/VOX)));
  // The bricks a door can sweep, `margin` metres wider.
  function swept(d,margin){
    const r=Math.hypot(d.b[0]-d.a[0],d.b[1]-d.a[1])+.1+margin,xs=[d.a[0],d.b[0]],zs=[d.a[1],d.b[1]];
    return [[toVox(Math.min(...xs)-r,0),0,toVox(Math.min(...zs)-r,2)],[toVox(Math.max(...xs)+r,0),DIMS[1],toVox(Math.max(...zs)+r,2)]];
  }
  // -------- the light of a door that is about to move
  // The map has two pages and at rest only one is read. As soon as a door is aimed at, the light
  // with its leaf where it would go is solved into the other one; as the leaf turns, the two are
  // mixed by how far it has gone, so the light comes in with it. Both ends are full solutions.
  let coming=null,second=null;
  const PORTALS=['livePortal','livePortalInfo','livePortalReturn'];
  function* foreseen(n){
    // Where every other leaf is in this field: one that moves meanwhile has to be done again.
    n.poses=new Map([...doorState.keys()].map(d=>[d,d.t===d.goal?doorPose(d):'']));
    n.doors=yield* voxelize(scene,doorOf,createGrid(MIN,DIMS,VOX,side,true));
    n.posed=true;
    n.occ=field.occ.slice();n.sdf=field.sdf.slice();n.albedo=field.albedo.slice();yield;
    yield* distances(field.fixed,n.doors,n.occ,n.sdf,...swept(n.door,2.4),...swept(n.door,1.2));
    albedoGrid(field.fixed,n.doors,n.albedo);
    // A second pair of small volumes (4 MB), kept from the first door on.
    if(!second)second={sdf:texture3D(n.sdf,DIMS,THREE.RGFormat),alb:texture3D(n.albedo,ADIMS,THREE.RGBAFormat)};
    else{second.sdf.image.data=n.sdf;second.alb.image.data=n.albedo;second.sdf.needsUpdate=second.alb.needsUpdate=true;}
    n.own={liveSdf:{value:second.sdf},liveAlb:{value:second.alb},livePortalCount:{value:0}};
    for(const k of PORTALS)n.own[k]={value:uniforms[k].value.map(v=>v.clone())};
    updatePortals(doorState.keys(),n.own,d=>d===n.door?n.goal:d.t);
  }
  // The solver sees the house as it will be; the picture, as it is.
  function beforehand(n,work){
    const now={},held=job;for(const k in n.own){now[k]=uniforms[k].value;uniforms[k].value=n.own[k].value;}
    job=n.job;work();n.job=job;job=held;
    for(const k in now)uniforms[k].value=now[k];
  }
  function forget(){coming=null;uniforms.liveMapT.value=0;uniforms.liveSkyPages.value[1]=uniforms.liveSkyPages.value[0];}
  function advance(dt,moving){
    const n=coming,t=performance.now();
    if(n.work){
      let r;const at=n.door.t;if(!n.posed)n.pose(n.goal);
      do r=n.work.next();while(!r.done&&performance.now()-t<(n.turning||!moving?8:4));
      n.pose(at);
      if(r.done){n.work=null;beforehand(n,()=>startJob(true));}
      return;
    }
    if(!n.ready){
      // About 1 ms of GPU each on an M1, some 200 in all.
      const steps=n.turning?12:moving?3:10;
      beforehand(n,()=>{for(let i=0;i<steps&&job.phase!=='fade'&&performance.now()-t<7;i++)stepJob();});
      n.ready=n.job.phase==='fade';
    }
    if(!n.ready||!n.turning)return;
    // Whatever the leaf is ahead of the light is caught up in a quarter of a second. A leaf held
    // halfway keeps the mix, unless something else has changed and needs the hidden page.
    n.held=n.astray&&n.door.t!==n.door.goal&&!dirty;
    const goal=n.astray&&!n.held?0:Math.min(1,Math.max(0,(n.door.t-n.from)/(n.goal-n.from))),step=Math.min(dt,50)/250;
    n.mix+=Math.min(step,Math.max(-step,goal-n.mix));uniforms.liveMapT.value=n.mix;
    if(n.mix===goal&&n.landed&&!n.held){
      if(goal===1)settle(n);else if(n.astray){forget();api.doorsMoved();}else n.turning=n.landed=false;
    }
  }
  // The leaf is there: the hidden page is the one shown, and the house, the one it was solved with.
  function settle(n){
    shown=n.job.light;uniforms.liveSkyPages.value[0]=n.job.sky;uniforms.liveOld.value=shown;forget();
    for(const d of n.job.done){const s=slots[d.i];if(s.room===d.room)s.ready=true;}
    timing.last={ms:n.job.ms,gpuMs:n.job.gpu,rooms:n.job.done.length,lampsOnly:false};
    field.doors=n.doors;field.occ.set(n.occ);field.sdf.set(n.sdf);field.albedo.set(n.albedo);
    sdf.image.data=field.sdf;alb.image.data=field.albedo;sdf.needsUpdate=alb.needsUpdate=true;
    for(const [d,pose] of n.poses)doorState.set(d,pose);
    doorState.set(n.door,doorPose(n.door));updatePortals(doorState.keys());
    uploadDetail();layContact(false,swept(n.door,.1));
    // Another one stopped while this was on: it has not been seen yet.
    if([...doorState].some(([d,pose])=>d.t===d.goal&&pose!==doorPose(d)))api.doorsMoved();
    api.settledDoor?.();
  }
  const upload=()=>{sdf.image.data.set(field.sdf);alb.image.data.set(field.albedo);sdf.needsUpdate=alb.needsUpdate=true;restart();};
  let building=null,again=false;
  async function rebuildAll(){
    if(building){again=true;return building;}
    if(coming)forget();
    building=(async()=>{
      do{
        again=false;
        houseUniforms.houseAvailable.value=false; // edited furniture no longer matches Cycles
        await texturesReady(scene);
        scene.updateMatrixWorld(true);
        const t=performance.now();
        field=await runSliced(buildField(scene,side));
        buildMs=performance.now()-t;
      }while(again);
      uploadDetail();packRooms(roomTex.image.data);roomTex.needsUpdate=true;
      fx=fixtures(data,field.occ,rooms,fixGains);
      if(contact)contact.layout.inView=null;   // the house itself changed
      links=null;updateEmitters();layContact();contactLights();
      activeKey='';activate(...cam);snapshotDoors();upload();
    })().finally(()=>{building=null;});
    return building;
  }
  const api={
    contactField,contact,uniforms,get buildMs(){return buildMs;},get regionMs(){return regionMs;},get tris(){return field.tris;},get albedos(){return field.albedos;},dims:DIMS,state,
    get rooms(){return rooms;},get charts(){return chartInfo;},get memory(){return {casa:maps?.image.data.byteLength||0,near:detailTex?.image.data.byteLength||0,sdf:2*N,albedo:AN*4,emit:AN*8,probes:W*H*8*2*(mobile?2:1),rooms:DIMS[0]*DIMS[2]*2,map:cacheOn&&awake?MAP[0]*MAP[1]*4*(parked?2:4):0,volume:cacheOn&&awake?VW*VH*4*(parked?2:4):0};},get active(){return activeKey;},
    rebuild:rebuildAll,refresh:rebuildAll,
    // door may go to `goal` (0..1). pose(t): puts its leaves there, without anything else noticing.
    foresee(door,goal,pose){
      if(!cacheOn||!awake||building||door.glass||door.active===false||door.t===goal)return;
      const n=coming;if(n){if(n.door===door&&(n.goal===goal||n.from===goal)||n.turning)return;forget();}
      if(job||dirty)return;   // first, the light there is now
      coming={door,goal,from:door.t,pose,mix:0};coming.work=foreseen(coming);
    },
    // Each frame a door moves.
    turning(door){
      if(coming?.door===door){coming.turning=true;coming.landed=coming.astray=coming.held=false;}
      else coming?.poses?.set(door,'');
    },
    // Doors that finished opening or closing: their leaves again in the field, the distances
    // redone round their swing only.
    doorsMoved(){
      if(building){again=true;return 0;}
      // Already solved, or on its way: it is shown when the mix gets there.
      if(coming?.turning){
        const n=coming;n.landed=true;n.astray=n.door.t!==n.goal&&n.door.t!==n.from;
        if(!n.astray||n.ready)return 0;
      }
      if(coming)forget();
      const moved=snapshotDoors();if(!moved.length)return 0;
      const t=performance.now();
      field.doors=runSync(voxelize(scene,doorOf,createGrid(MIN,DIMS,VOX,side,true)));
      uploadDetail();layContact(moved.some(d=>d.glass),moved.length===1&&!moved[0].glass?swept(moved[0],.1):null);
      for(const d of moved)runSync(distances(field.fixed,field.doors,field.occ,field.sdf,...swept(d,2.4),...swept(d,1.2)));
      albedoGrid(field.fixed,field.doors,field.albedo);upload();
      return regionMs=performance.now()-t;
    },
    circuitsChanged(next){
      if(!power.some((v,i)=>v!==next[i]))return;
      let zones=0;for(const l of [...fx.pts,...fx.lns])if(power[l.circuit]!==next[l.circuit])zones|=l.zone;
      power.set(next);
      state.lamps=power.some(Boolean);
      if(zones)contactLights(zones);
      applySky();
      updateEmitters();
      activate(...cam,true);
    },
    set(next){Object.assign(state,next);return applySky();},
    // Adaptive quality (quality.mjs index, 0 best): fewer shadow steps and probe rays when slow.
    quality(index){uniforms.liveSteps.value=Math.max(4,(mobile?8:12)-2*index);if(!cacheOn)pass.uniforms.rays.value=Math.max(2,(mobile?4:8)-index);},
    // Desktop: the last recompute (ms from the change to the crossfade, rooms baked) and whether one is running.
    get cache(){const e=job?.todo?.[0];return cacheOn?{...timing,busy:!!job,dirty,phase:coming?.turning&&coming.ready?'fade':job?.phase||null,coming:coming&&{ready:!!coming.ready,mix:coming.mix,turning:!!coming.turning},next:e&&job.phase==='map'?`${e.room.name} ${e.y0}+${e.h} ${e.texels}`:null}:null;},
    // Settled: nothing left to recompute and every active room faded in (desktop), or the probes
    // converged (phones). settled() resolves then (window.__tiempoReal for review hooks).
    get ready(){return !building&&!contact?.busy&&(cacheOn?!job&&!dirty&&!(coming&&(!coming.ready||coming.turning&&!coming.held)):acc>=CONVERGED)&&slots.every(s=>!s.room||s.w>=1);},
    settled(){return new Promise(r=>{const f=()=>this.ready?r(true):requestAnimationFrame(f);f();});},
    // Finish the initial pair before capturing reflections. No previous
    // image is visible yet, so neither the atlas nor the rooms need a fade.
    // The shadows in sight of an eye, all at once: nobody is looking yet. As soon as the opening
    // view is known, so the GPU does it while the page is still busy with everything else.
    ahead(position,gaze=null){
      if(!contact)return;
      const t=performance.now();contact.eye=[position.x,position.y,position.z];contact.draft(gaze&&[gaze.x,gaze.y,gaze.z,.5]);
      contact.solveMs=performance.now()-t;
    },
    async prepare(position,progress,gaze=null){
      if(!cacheOn)return;
      cam[0]=position.x;cam[1]=position.z;activate(...cam);
      this.ahead(position,gaze);if(contact)contact.wait=0;
      if(dirty)startJob();
      while(job){
        for(let i=0;i<16&&job;i++)stepJob(true);
        if(!job)break;
        const part=job.phase==='probes'?.2*job.it/PROBE_IT:job.phase==='volume'?.2:
          job.phase==='map'?1-.75*job.todo.length/Math.max(1,job.chunks.length):1;
        await progress?.(uniforms.liveLamps.value>0?(Number(job.lamps)+part)/2:part);
      }
      slots.forEach((s,i)=>{uniforms.liveRoomW.value[i]=s.w=s.room&&s.ready?1:0;});
      lightVolume();
    },
    // Test hook: runs a whole recompute at once, waiting for the GPU after each step (its real cost).
    bakeNow(){if(!cacheOn)return null;const px=new Uint16Array(4),gl={finish:()=>renderer.readRenderTargetPixels(rts[cur],0,0,1,1,px)};const out={};let t=performance.now();
      if(!job){restart();startJob();}
      while(job){const p=job.phase;if(p==='fade'){gl.finish();stepJob(true);break;}stepJob();gl.finish();
        const now=performance.now();out[p]=(out[p]||0)+now-t;t=now;}
      return out;},
    // Update active rooms before drawing. Once converged, a sky change only
    // affects the uniforms read by the scene materials.
    frame(...args){this.step(...args);lightVolume();},
    step(position,moving=false,touring=moving){
      frames++;
      if(contact){if(position)contact.eye=[position.x,position.y,position.z];
        // The opening view is solved; let its first frames out before going on with the rest.
        const now=performance.now();
        if(contact.wait===0)contact.wait=now+300;
        if(contact.wait&&now>contact.wait){contact.wait=null;contact.refine();}
        if(!contact.wait)contact.step(moving?contact.busy?3:0:contact.busy?24:16);
      }
      if(position&&(!touring||position.x!==cam[0]||position.z!==cam[1])){
        cam[0]=position.x;cam[1]=position.z;activate(cam[0],cam[1],false,touring);
      }
      slots.forEach((s,i)=>{if(!s.room)return;s.age++;if((cacheOn?s.ready:s.age>12)&&s.w<1)s.w=Math.min(1,s.w+1/24);uniforms.liveRoomW.value[i]=s.w;});
      slots.forEach((s,i)=>{if(!s.room)uniforms.liveRoomW.value[i]=0;});
      if(cacheOn){
        const now=performance.now(),dt=now-lastFrame;lastFrame=now;
        // Something else changed: it waits for a leaf already turning with its light, and no more.
        if(dirty&&coming&&!(coming.ready&&coming.turning))forget();
        if(coming){advance(dt,moving);return;}
        if(dirty&&job?.phase!=='fade')startJob();
        // Submit small batches while the GPU has headroom, one chunk on slow frames.
        // Keep a pending bake progressing under load without queueing
        // another map pass on every slow frame. Fades remain continuous.
        if(moving&&job&&!job.lampsOnly&&job.phase!=='fade'&&dt>22&&frames%3)return;
        const budget=moving?1:job?.lampsOnly&&job.phase==='probes'?6:dt<21?4:dt<33?2:1;
        for(let i=0;job&&i<budget;i++){
          stepJob();
          if(job?.phase==='fade'||performance.now()-now>5)break;
        }
        return;
      }
      if(acc>=CONVERGED)return;
      const next=1-cur;
      pass.uniforms.prevProbe.value=rts[cur].texture;pass.uniforms.frameSeed.value=acc;
      acc++;pass.uniforms.blend.value=1/(3+Math.max(0,acc-WARMUP));
      // Two small probe fields share one sampler. Use identical rays and depths.
      // A dimmer change must not resample daylight. Once both ping-pong
      // targets have converged, only changes of geometry invalidate the sky.
      if(skyDirty){
        selectBasis(false);
        draw(rts[next],passScene,rect);
        if(acc===CONVERGED)skyDirty=false;
      }
      if(uniforms.liveLamps.value>0){
        selectBasis(true);
        draw(rts[next],passScene,[rect[0],rect[1]+H,rect[2],rect[3]]);
      }
      cur=next;uniforms.liveProbe.value=rts[cur].texture;
    },
    // Option off: the map and the volume (120 MB) are given back; on again, rebuild() recomputes them.
    park,unpark,
    sleep(){if(!cacheOn||!awake)return;unpark();awake=false;job=null;if(coming)forget();mapRT.dispose();volRT.dispose();litRT.dispose();litKey='';slots.forEach(s=>{s.ready=false;s.w=0;});dirty=true;},
    wake(){if(!cacheOn||awake)return;awake=true;for(const h of [0,1]){clearHalf(mapRT,h);clearHalf(volRT,h);}shown=0;uniforms.liveOld.value=0;uniforms.liveSkyPages.value.fill(0);uniforms.liveMapT.value=0;restart();},
    dispose(){maps?.dispose();detailTex?.dispose();roomTex.dispose();sdf.dispose();alb.dispose();second?.sdf.dispose();second?.alb.dispose();emit.dispose();rts.forEach(r=>r.dispose());contact?.dispose();mapRT?.dispose();volRT?.dispose();litRT?.dispose();litMat.dispose();pass.dispose();mapMat.dispose();volMat.dispose();quad.geometry.dispose();}
  };
  globalThis.__tiempoReal=api;  // review hooks: await __tiempoReal.settled()
  return api;
}
export const LIVE_GLSL=GLSL;
// Switches every lit material of the scene to the live light (or back): the LIVE_LIGHT define
// gives them their own programs; off, they go back to the very programs of the bake.
let liveCache=false;
export function setLiveDefine(scene,on){
  liveHooks.on=on;liveHooks.pars=on?(liveCache?'':'#define LIVE_MOBILE\n')+GLSL:'';
  const seen=new Set();let n=0;
  scene.traverse(o=>{
    // Contact overlays belong to the old baked lighting only. The terrace
    // is outside the indoor light volume and retains its own lighting.
    if(o.userData.shadowOnly&&!o.userData.outdoor)o.visible=!on;
    for(const m of [o.material].flat()){
      if(!m||seen.has(m))continue;seen.add(m);
      if(!(m.userData?.bakedLit||m.userData?.runtimeLit||m.userData?.vertexLit))continue;
      m.defines??={};if(on)m.defines.LIVE_LIGHT='';else delete m.defines.LIVE_LIGHT;if(on&&liveCache)m.defines.LIVE_CACHE='';else delete m.defines.LIVE_CACHE;m.needsUpdate=true;n++;
    }
  });
  return n;
}


export {voxelize,distances,albedoGrid,doorOf,runSync,N,AN,DIMS,ADIMS,MIN,VOX,PROBE,SKY,MAP_FS,VOL_FS,PROBE_FS,GLSL,opacity,createGrid,withMovers};