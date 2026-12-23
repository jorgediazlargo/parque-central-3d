// A sparse occupancy grid for short, world-space rays. Every populated
// brick holds 8³ one-bit samples (4³ on touch devices). Its header stores an index and the mean
// diffuse reflectance of its occupants. Empty space costs one word per
// brick. No UVs, per-mesh unwraps or sampling per vertex.
export const WIDTH=2048;
const ADDRESS=0xffffff, PAGE=4096;
export function createGrid(origin,dims,brick,side=8,movable=false){
  if(side!==8&&side!==4)throw Error('Resolución de bloque no válida');
  const [nx,ny,nz]=dims,scale=side/brick,shift=side===8?3:2,mask=side-1;
  const size=nx*ny*nz,stride=side**3/32;
  // Only allocate bitsets and albedo accumulators for occupied bricks.
  // Moving parts use a sparse directory, so a door costs only its footprint.
  const header=movable?null:new Uint32Array(size),keys=movable?new Map():null;
  const pages=[];
  let count=0;
  function mark(x,y,z,rho){
    const i=((z>>shift)*ny+(y>>shift))*nx+(x>>shift);
    let b=header?header[i]:keys.get(i);
    if(!b){
      if(count%PAGE===0)pages.push({bits:new Uint32Array(PAGE*stride),weight:new Uint32Array(PAGE),sum:new Float64Array(PAGE)});
      b=++count;
      if(header)header[i]=b;else keys.set(i,b);
    }
    const a=pages[(b-1)>>12],slot=(b-1)&4095;
    const bit=(((z&mask)*side+(y&mask))*side)+(x&mask);
    a.bits[slot*stride+(bit>>5)]|=1<<(bit&31);
    // Area samples, never a vote per vertex. Integer accumulation makes
    // overlapping shells independent of asynchronous mesh loading order.
    a.weight[slot]++;a.sum[slot]+=rho;
  }

  // Dominant-axis orthographic scan conversion. Half-open intervals along
  // shared edges give a continuous sheet the same coverage whether it is
  // a quad or a million triangles. Iterate spans instead of bounding boxes
  // (long thin triangles are common in furniture and CAD imports).
  function project(axis,w,h,d,x0,y0,z0,x1,y1,z1,x2,y2,z2,rho,cut,surface){
    const ox=x0,oy=y0,ux=x1-x0,uy=y1-y0,vx=x2-x0,vy=y2-y0;
    const inverse=cut||surface?1/(ux*vy-uy*vx):0;
    if(y0>y1){let t=y0;y0=y1;y1=t;t=x0;x0=x1;x1=t;t=z0;z0=z1;z1=t;}
    if(y1>y2){let t=y1;y1=y2;y2=t;t=x1;x1=x2;x2=t;t=z1;z1=z2;z2=t;}
    if(y0>y1){let t=y0;y0=y1;y1=t;t=x0;x0=x1;x1=t;t=z0;z0=z1;z1=t;}
    const end=Math.min(h,Math.ceil(y2-.5));
    const dx1=x1-x0,dx2=x2-x0,dy1=y1-y0,dy2=y2-y0,dz1=z1-z0,dz2=z2-z0;
    const det=dx1*dy2-dx2*dy1;
    if(Math.abs(det)<1e-10)return;
    const sx=(dz1*dy2-dz2*dy1)/det,sy=(dz2*dx1-dz1*dx2)/det;
    for(let y=Math.max(0,Math.ceil(y0-.5));y<end;y++){
      const v=y+.5;
      const a=x0+dx2*((v-y0)/dy2);
      const b=v<y1?x0+dx1*((v-y0)/dy1):x1+(x2-x1)*((v-y1)/(y2-y1));
      const stop=Math.min(w,Math.ceil(Math.max(a,b)-.5));
      for(let x=Math.max(0,Math.ceil(Math.min(a,b)-.5));x<stop;x++){
        const z=Math.floor(z0+(x+.5-x0)*sx+(v-y0)*sy+.000001);
        if(z<0||z>=d)continue;
        if(cut||surface){
          const dx=x+.5-ox,dy=v-oy;
          const b=(dx*vy-dy*vx)*inverse,c=(ux*dy-uy*dx)*inverse;
          if(cut&&!cut.visible(b,c))continue;
          if(surface)rho=Math.round(65535*Math.min(1,Math.max(0,surface.sample(b,c))));
        }
        if(axis===0)mark(z,x,y,rho);
        else if(axis===1)mark(y,z,x,rho);
        else mark(x,y,z,rho);
      }
    }
  }
  function triangle(a,b,c,albedo,cut=null,surface=null){
    const x=(a.x-origin[0])*scale,y=(a.y-origin[1])*scale,z=(a.z-origin[2])*scale;
    const u=(b.x-origin[0])*scale,v=(b.y-origin[1])*scale,t=(b.z-origin[2])*scale;
    const l=(c.x-origin[0])*scale,m=(c.y-origin[1])*scale,n=(c.z-origin[2])*scale;
    const ax=Math.abs((v-y)*(n-z)-(m-y)*(t-z));
    const ay=Math.abs((u-x)*(n-z)-(l-x)*(t-z));
    const az=Math.abs((u-x)*(m-y)-(l-x)*(v-y));
    const rho=Math.round(65535*Math.min(1,Math.max(0,albedo[0]*.2126+albedo[1]*.7152+albedo[2]*.0722)));
    if(ax>ay&&ax>az)project(0,ny*side,nz*side,nx*side,y,z,x,v,t,u,m,n,l,rho,cut,surface);
    else if(ay>az)project(1,nz*side,nx*side,ny*side,z,x,y,t,u,v,n,l,m,rho,cut,surface);
    else project(2,nx*side,ny*side,nz*side,x,y,z,u,v,t,l,m,n,rho,cut,surface);
  }
  function pack(){
    if(count>ADDRESS)throw Error('Demasiadas celdas ocupadas');
    const offset=movable?count:size;
    const words=new Uint32Array(movable?count*(stride+1):Math.ceil((size+count*stride)/WIDTH)*WIDTH);
    const indices=movable?new Uint32Array(count):null;
    let next=0;
    function write(i,b){
      const a=pages[(b-1)>>12],slot=(b-1)&4095;
      const r=Math.round(a.sum[slot]/(257*a.weight[slot]));
      if(movable)indices[next]=i;
      words[movable?next:i]=(next+1)|(r<<24);
      const to=offset+next*stride,from=slot*stride;
      for(let j=0;j<stride;j++)words[to+j]=a.bits[from+j];
      next++;
    }
    if(movable){
      for(const [i,b] of keys)write(i,b);
      return {indices,words};
    }
    // Sort by location when packing for texture locality on the GPU.
    for(let i=0;i<size;i++)if(header[i])write(i,header[i]);
    return words;
  }
  return {triangle,pack,get count(){return count;}};
}

// Keep stationary bits immutable. Movable cells live in a short tail. If
// a door meets a wall, merge both bitsets. Removing a door restores exactly
// the underlying cells without rebuilding any of the room geometry.
export function withMovers(fixed,moving,size,side){
  if(!moving?.indices.length)return fixed;
  const {indices,words}=moving,stride=side**3/32;
  const first=Math.ceil((fixed.length-size)/stride);
  const out=new Uint32Array(Math.ceil((size+(first+indices.length)*stride)/WIDTH)*WIDTH);
  out.set(fixed);
  for(let j=0;j<indices.length;j++){
    const i=indices[j],base=fixed[i]&ADDRESS;
    const dst=size+(first+j)*stride,src=indices.length+j*stride;
    out[i]=(words[j]&0xff000000)|(first+j+1);
    for(let k=0;k<stride;k++)out[dst+k]=words[src+k]|(base?fixed[size+(base-1)*stride+k]:0);
  }
  return out;
}

// Two-level voxel traversal. Compute exact distances to brick and
// subcell boundaries. Rays through empty space jump a whole brick.
// Distances here are in fine-cell units.
export const worldRays=`
uniform highp usampler2D closeField;
uniform ivec3 closeDims;
uniform vec3 closeOrigin;
uniform mat4 cameraToWorld;
uniform float closeScale;
uniform int rayCount,closeShift;
uint wordAt(int i){
  return texelFetch(closeField,ivec2(i%${WIDTH},i/${WIDTH}),0).r;
}
bool inField(vec3 point){
  vec3 q=(point-closeOrigin)*(closeScale/float(1<<closeShift));
  return all(greaterThanEqual(q,vec3(0.)))&&all(lessThan(q,vec3(closeDims)));
}
vec2 shortRay(vec3 p,vec3 d,float range,float phase,bool toEmitter){
  vec3 ahead=step(vec3(0.),d);
  vec3 inv=(2.*ahead-1.)/max(abs(d),vec3(1e-7));
  int side=1<<closeShift,mask=side-1;
  int head=closeDims.x*closeDims.y*closeDims.z;
  int stride=(side*side*side)>>5;
  float t=.05+.44*phase;
  ivec3 old=closeDims;
  int address=0;
  uint entry=0u;
  for(int j=0;j<(toEmitter?96:48);j++){
    if(t>range)break;
    ivec3 q=ivec3(floor(p+d*t)),cell=q>>closeShift;
    if(any(notEqual(old,cell))){
      if(any(lessThan(cell,ivec3(0)))||any(greaterThanEqual(cell,closeDims)))break;
      entry=wordAt((cell.z*closeDims.y+cell.y)*closeDims.x+cell.x);
      old=cell;
      address=head+(int(entry&0xffffffu)-1)*stride;
    }
    vec3 boundary=(vec3(cell)+ahead)*float(side);
    if(entry!=0u){
      int bit=(((q.z&mask)*side+(q.y&mask))*side)+(q.x&mask);
      if((wordAt(address+(bit>>5))&(1u<<uint(bit&31)))!=0u){
        float a=toEmitter?1.:1.-smoothstep(.38,1.,t/range);
        return vec2(a,a*float(entry>>24u)/255.);
      }
      boundary=vec3(q)+ahead;
    }
    vec3 end=(boundary-p)*inv;
    t=max(t+.001,min(end.x,min(end.y,end.z))+.001);
  }
  return vec2(0.);
}
vec2 worldContact(vec3 p,vec3 n,float radius,float phase,float jitter){
  vec3 N=mat3(cameraToWorld)*n;
  // Centred rasterisation displaces a planar hit by at most half a cell
  // along its major axis. Clear that layer before testing for neighbours.
  vec3 P=((cameraToWorld*vec4(p,1.)).xyz-closeOrigin)*closeScale+N*1.04;
  vec3 U=normalize(cross(N,abs(N.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.)));
  vec3 W=cross(N,U);
  // Integrate over a disk in the tangent plane to avoid seeing the
  // staircase of the one-bit field on millimetre-scale edges.
  vec2 hit=vec2(0.);
  for(int i=0;i<rayCount;i++){
    float q=(float(i)+jitter)/float(rayCount);
    float phi=6.2831853*(phase+.61803399*float(i));
    vec3 wi=N*sqrt(1.-q)+(U*cos(phi)+W*sin(phi))*sqrt(q);
    float start=fract(jitter+.75487767*float(i));
    float rot=6.2831853*fract(phase*13.611+.3713*float(i));
    vec3 dp=(U*cos(rot)+W*sin(rot))*(.73*sqrt(start));
    hit+=shortRay(P+dp,wi,radius*closeScale,fract(start*7.04),false);
  }
  return hit/float(rayCount);
}`;

// Same area sources as the irradiance cache. Estimate a source's importance
// from its projected area and power, then sample a point on the source, not a
// single ray to its centre. Penumbra grows with blocker/receiver separation.
// ALL_*: a computer, where the lamps are only gone through while the light is being solved, takes
// every fixture of the rooms around. A phone goes through them for each pixel: the nearest MAX_*.
export const MAX_WIN=8,MAX_PTS=24,MAX_LNS=12,ALL_PTS=80,ALL_LNS=24;
export const sourceUniforms=['liveWindows','livePoints','liveLines','liveRooms','liveSky','liveLamps','liveMask',
  'liveWin','liveWinY','livePt','livePtInfo','livePtCol','liveLnA','liveLnB','liveLnN','liveLnCol'];
export const sourceRays=`
uniform int liveWindows,livePoints,liveLines,liveMask;
uniform highp usampler2D liveRooms;
uniform vec3 liveSky;
uniform float liveLamps;
uniform vec4 liveWin[${MAX_WIN}];
uniform vec2 liveWinY[${MAX_WIN}];
uniform vec4 livePt[${MAX_PTS}],livePtInfo[${MAX_PTS}];
uniform vec3 livePtCol[${MAX_PTS}];
uniform vec4 liveLnA[${MAX_LNS}],liveLnB[${MAX_LNS}],liveLnN[${MAX_LNS}];
uniform vec3 liveLnCol[${MAX_LNS}];
bool chooseLight(float w,vec3 point,inout float sum,inout vec3 L,inout float xi){
  if(w<=0.)return false;
  sum+=w;
  float prob=w/sum;
  // Conditionally remap the uniform variate for the next reservoir update.
  if(xi<prob){L=point;xi/=prob;return true;}
  xi=(xi-prob)/max(1.-prob,1e-6);return false;
}
// Return source share and the fraction blocked in the fine field.
// Long paths, portals and direct sunlight stay with their respective solvers.
vec2 areaShadow(vec3 p,vec3 n,float ambient,vec3 random){
  vec3 P=(cameraToWorld*vec4(p,1.)).xyz,N=mat3(cameraToWorld)*n;
  vec3 cell=(P-closeOrigin)*closeScale;
  ivec2 at=ivec2(floor((cell.xz+N.xz*closeScale*.06)/float(1<<closeShift)));
  if(any(lessThan(at,ivec2(0)))||any(greaterThanEqual(at,closeDims.xz)))return vec2(0.);
  int zone=int(texelFetch(liveRooms,at,0).r>>4);
  if(zone==0)return vec2(0.);
  vec3 L=vec3(0.);
  float sum=0.,xi=random.z;
  float sky=(liveMask&1)!=0?dot(liveSky,luma):0.;
  float lamps=(liveMask&2)!=0?liveLamps*1.6*mix(1.,.28,smoothstep(.35,3.8,sky)):0.;
  if(sky>0.)for(int i=0;i<liveWindows;i++){
    vec4 rect=liveWin[i];
    if((int(rect.w)&zone)==0)continue;
    vec2 h=liveWinY[i];
    vec3 Q=vec3(mix(rect.x,rect.y,random.x),mix(h.x,h.y,random.y),rect.z)-P;
    float a=(rect.y-rect.x)*(h.y-h.x);
    float d2=max(dot(Q,Q),.01);
    float w=sky*a*max(dot(N,Q),0.)*max(-Q.z,0.)/(d2*(d2+a/pi));
    chooseLight(w,Q,sum,L,xi);
  }
  // Test visibility right up to the sampled emitting surface. Exclude
  // its own lens or housing, and leave the shorter sky contact range intact.
  float stop=0.;
  if(lamps>0.){
    vec2 disk=sqrt(random.x)*vec2(cos(2.*pi*random.y),sin(2.*pi*random.y));
    for(int i=0;i<min(livePoints,${MAX_PTS});i++){
      vec4 info=livePtInfo[i];
      if((int(info.z)&zone)==0)continue;
      vec4 light=livePt[i];
      vec3 Q=light.xyz-P;
      float d2=max(dot(Q,Q),.01);
      if(d2>20.)continue;
      vec3 wi=Q*inversesqrt(d2);
      float w=lamps*dot(livePtCol[i],luma)*light.w*max(dot(N,wi),0.)/d2;
      if(w<=0.)continue;
      if(info.y<.5){
        w*=max(wi.y,0.)/pi;
        Q.xz+=.04*disk;
      }else{
        w*=info.x*info.x;
        vec3 U=normalize(cross(wi,abs(wi.y)<.9?vec3(0.,1.,0.):vec3(0.,0.,1.)));
        Q+=info.x*(U*disk.x+cross(wi,U)*disk.y);
      }
      if(chooseLight(w,Q,sum,L,xi))stop=info.y<.5?.075:info.x+.018;
    }
    for(int i=0;i<min(liveLines,${MAX_LNS});i++){
      vec4 info=liveLnB[i],axis=liveLnA[i],normal=liveLnN[i];
      if((int(info.z)&zone)==0||P.y<normal.w)continue;
      vec2 uv=mix(axis.xy,axis.zw,random.x);
      vec3 Q=vec3(uv.x,info.x,uv.y)-P;
      float d2=max(dot(Q,Q),.02);
      float w=lamps*dot(liveLnCol[i],luma)*info.y*distance(axis.xy,axis.zw)/pi;
      w*=max(dot(N,Q),0.)*max(-dot(normal.xyz,Q),0.)/(d2*d2);
      if(chooseLight(w,Q,sum,L,xi))stop=.06;
    }
  }
  if(sum<1e-5)return vec2(0.);
  float dist=length(L);
  if(dist<.12)return vec2(0.);
  float limit=(stop>0.?dist-stop:min(dist-.05,1.4))*closeScale;
  if(limit<=0.)return vec2(0.);
  vec3 u=normalize(cross(N,abs(N.y)<.9?vec3(0.,1.,0.):vec3(0.,0.,1.)));
  float theta=2.*pi*fract(random.x*9.571);
  vec3 dp=(u*cos(theta)+cross(N,u)*sin(theta))*(.73*sqrt(xi));
  vec2 hit=shortRay(cell+N*1.04+dp,L/dist,limit,fract(xi*11.37),stop>0.);
  return vec2(sum/(sum+ambient+.001),smoothstep(0.,.78,hit.x));
}`;
