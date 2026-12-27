import {worldRays,MAX_WIN} from './geometria-luz.mjs?v=0e647dae60';
import * as THREE from './assets/three.module.js';
// Contact shadows kept on the surfaces of the house. They used to be traced again for every
// picture, with one to three rays per pixel and a noise that changed from frame to frame: the
// light never stood still. Everything they depend on (the occupancy of the house at 9 mm, the
// openings, the fixtures) is in world space and only changes when something is moved or switched,
// so here each piece of surface is solved ONCE, with many rays and no noise, and then only read.
//
// Storage. The occupancy field is made of 7 cm bricks. Each brick that holds a surface facing one
// of the six axes gets a tile for that side: 5 x 5 values 17.5 mm apart, or its four corners
// where a plane has nothing near it. The values on the border of a tile are those of the next
// one, so a tile is filtered on its own. No UVs, no charts, no limit on what may be furniture.
// One integer texture holds it all: first the directory, two words per brick (first tile |
// sides << 20, small and large tiles), then the tiles. Two words per value:
//     r  covered part of the hemisphere, the same times the neighbour's reflectance, blocked part
//        of the sky and sky received (log2)
//     g  blocked part of the fixtures, light received from them (log2), height in the brick
// Sky and fixtures are apart and per unit of power: the time of day only scales them.
export const ATLAS=4096;
const EMPTY=0xffffff;

const LARGE=25,SMALL=4,ACROSS={[LARGE]:163,[SMALL]:1024};   // values of a tile, tiles in a row of the atlas

// Which tiles the bricks of a packed field (createGrid's, 8³ cells a brick) need.
export class TileLayout{
  constructor(dims){
    const N=this.N=dims[0]*dims[1]*dims[2];this.dims=dims;this.step=[1,dims[0],dims[0]*dims[1]];
    // Per brick: first and last occupied cell along each axis, and whether that layer is full.
    this.lo=[0,1,2].map(()=>new Int8Array(N).fill(8));this.hi=[0,1,2].map(()=>new Int8Array(N).fill(-1));this.full=new Uint8Array(N);
  }
  measure(words,i){
    const {lo,hi,full,N}=this,b=words[i]&EMPTY;
    if(!b){for(let a=0;a<3;a++){lo[a][i]=8;hi[a][i]=-1;}full[i]=0;return;}
    const at=N+(b-1)*16;
    let any=0,rows0=0,rows1=0,z0=8,z1=-1;
    for(let z=0;z<8;z++){const p=words[at+2*z],q=words[at+2*z+1];if(p|q){if(z0>z)z0=z;z1=z;}rows0|=p;rows1|=q;}
    any=rows0|rows1;any|=any>>>16;any=(any|any>>>8)&255;
    let ys=0;for(let k=0;k<4;k++){if(rows0>>>(8*k)&255)ys|=1<<k;if(rows1>>>(8*k)&255)ys|=16<<k;}
    lo[0][i]=31-Math.clz32(any&-any);hi[0][i]=31-Math.clz32(any);
    lo[1][i]=31-Math.clz32(ys&-ys);hi[1][i]=31-Math.clz32(ys);lo[2][i]=z0;hi[2][i]=z1;
    let f=0;
    for(let s=0;s<2;s++){
      const ends=s?lo:hi,mx=(0x01010101<<ends[0][i])>>>0,y=ends[1][i],z=ends[2][i];
      let a=1,c=1;
      for(let w=0;w<16;w++)if(((words[at+w]&mx)>>>0)!==mx){a=0;break;}
      for(let k=0;k<8;k++)if((words[at+2*k+(y>>2)]>>>(8*(y&3))&255)!==255){c=0;break;}
      if(a)f|=1<<s;if(c)f|=4<<s;
      if(words[at+2*z]===0xffffffff&&words[at+2*z+1]===0xffffffff)f|=16<<s;
    }
    full[i]=f;
  }
  // Sides of brick i with a tile: small ones | large ones << 6. inView (one bit per side, baked by
  // scripts/contacto-visto.mjs with every door and front open): what no eye can reach has none.
  sides(words,i){
    const b=words[i]&EMPTY,seen=this.inView?this.inView[i]:63;if(!b||!seen)return 0;
    const {lo,hi,full,N,dims,step}=this,nx=dims[0],x=i%nx,y=Math.floor(i/nx)%dims[1],z=Math.floor(i/(nx*dims[1]));
    const at=N+(b-1)*16,c=[x,y,z];let mask=0;
    for(let d=0;d<6;d++){
      const a=d>>1,plus=!(d&1);
      // Never in view: the top of what is above the eye, and the underside of the floor.
      if(d===2&&y>26||d===3&&y<1||!(seen>>d&1))continue;
      const edge=plus?c[a]+1<dims[a]:c[a]>0,next=edge?words[i+(plus?step[a]:-step[a])]&EMPTY:0;
      // Alone on its plane: this layer is full, nothing in front and nothing higher around it.
      let alone=full[i]>>(2*a+(plus?0:1))&1;
      if(alone){
        const u=(a+1)%3,v=(a+2)%3,h=plus?hi[a][i]:lo[a][i];
        for(let q=-1;q<2&&alone;q++)for(let p=-1;p<2;p++){
          if(c[u]+p<0||c[u]+p>=dims[u]||c[v]+q<0||c[v]+q>=dims[v])continue;
          const j=i+p*step[u]+q*step[v];
          if(plus?hi[a][j]>h+1:lo[a][j]<h-1){alone=0;break;}
          if(edge&&hi[a][j+(plus?step[a]:-step[a])]>=0){alone=0;break;}
        }
      }
      let open=alone;
      if(!open){
        const nb=next?N+(next-1)*16:-1;
        for(let w=0;w<16&&!open;w++){
          const v=words[at+w];if(!v)continue;
          let s;
          if(a===0)s=plus?v>>>1&0x7f7f7f7f|(nb<0?0:(words[nb+w]&0x01010101)<<7):v<<1&0xfefefefe|(nb<0?0:words[nb+w]>>>7&0x01010101);
          else if(a===1){
            if(plus)s=v>>>8|(w&1?(nb<0?0:words[nb+w-1]<<24):words[at+w+1]<<24);
            else s=v<<8|(w&1?words[at+w-1]>>>24:(nb<0?0:words[nb+w+1]>>>24));
          }else s=plus?(w<14?words[at+w+2]:nb<0?0:words[nb+w-14]):(w>1?words[at+w-2]:nb<0?0:words[nb+w+14]);
          if(v&~s)open=1;
        }
      }
      if(open)mask|=1<<(alone?d:d+6);
    }
    return mask;
  }
}

const address=`ivec2 texel(int i){return ivec2(i&${ATLAS-1},i>>${Math.log2(ATLAS)});}`;
const tileAt=`ivec2 tileAt(int t,bool large,ivec2 pools){return large?ivec2(t%${ACROSS[LARGE]}*${LARGE},pools.y+t/${ACROSS[LARGE]}):ivec2(t%${ACROSS[SMALL]}*${SMALL},pools.x+t/${ACROSS[SMALL]});}`;
// A job (RGBA32UI): brick | side << 21 | large << 24 | fixtures only << 25; the tile that has the
// values it fades from (NONE: from no shadow at all; NOW: no fade); the tile it is for.
const NONE=0xffffffff,NOW=0xfffffffe,WIDE=ACROSS[LARGE]*LARGE;

// -------------------------------------------------------------- solving a value
const LAMPS=96,LINES=32,RAYS=64,LIGHT_RAYS=32,CREASE=16;
const solve=`
precision highp float;precision highp int;precision highp usampler2D;
#define varying in
layout(location=0) out highp uvec4 result;
#define SOURCES ${LAMPS+LINES}
const float pi=3.14159265;const vec3 luma=vec3(.2126,.7152,.0722);
${worldRays}
uniform usampler2D jobs,rooms,surfaceField,contactAtlas;uniform ivec2 pools;
uniform float reach;
uniform int windowCount,lampCount,lineCount;
uniform int rays,aims;   // per point, and per group of sources: fewer for a first draft
uniform vec4 windows[${MAX_WIN}],windowY[${MAX_WIN}],lampAt[${LAMPS}],lampInfo[${LAMPS}],lampTint[${LAMPS}],lineAt[${LINES}],lineInfo[${LINES}],lineTo[${LINES}],lineTint[${LINES}];
${tileAt}
uint surfaceWord(int i){return texelFetch(surfaceField,ivec2(i%2048,i/2048),0).r;}
// Surfaces to solve: those of the occupancy field and what receives without casting (glass).
bool solid(ivec3 q){
  if(any(lessThan(q,ivec3(0)))||any(greaterThanEqual(q,closeDims*8)))return false;
  ivec3 c=q>>3;uint e=surfaceWord((c.z*closeDims.y+c.y)*closeDims.x+c.x)&0xffffffu;
  if(e==0u)return false;
  int bit=(((q.z&7)*8+(q.y&7))*8)+(q.x&7);
  return (surfaceWord(closeDims.x*closeDims.y*closeDims.z+(int(e)-1)*16+(bit>>5))&(1u<<uint(bit&31)))!=0u;
}
// shortRay (geometria-luz.mjs) with longer strides: the top byte of surfaceField says how many
// bricks round this one are empty, so a ray crosses a room in a few steps instead of one per brick.
vec2 ray(vec3 p,vec3 d,float range,float phase,bool toEmitter){
  vec3 ahead=step(vec3(0.),d),inv=(2.*ahead-1.)/max(abs(d),vec3(1e-7));
  int head=closeDims.x*closeDims.y*closeDims.z,address=0;
  float t=.05+.44*phase;ivec3 old=closeDims;uint entry=0u;float clear=0.;
  for(int j=0;j<(toEmitter?96:48);j++){
    if(t>range)break;
    ivec3 q=ivec3(floor(p+d*t)),cell=q>>3;
    if(any(notEqual(old,cell))){
      if(any(lessThan(cell,ivec3(0)))||any(greaterThanEqual(cell,closeDims)))break;
      int i=(cell.z*closeDims.y+cell.y)*closeDims.x+cell.x;old=cell;
      clear=float(surfaceWord(i)>>24);
      if(clear<.5){entry=wordAt(i);address=head+(int(entry&0xffffffu)-1)*16;}
    }
    vec3 boundary;
    if(clear>.5)boundary=(vec3(cell)+mix(vec3(1.-clear),vec3(clear),ahead))*8.;
    else{
      int bit=((q.z&7)*8+(q.y&7))*8+(q.x&7);
      if((wordAt(address+(bit>>5))&(1u<<uint(bit&31)))!=0u){
        float a=toEmitter?1.:1.-smoothstep(.38,1.,t/range);
        return vec2(a,a*float(entry>>24u)/255.);
      }
      boundary=vec3(q)+ahead;
    }
    vec3 end=(boundary-p)*inv;
    t=max(t,min(end.x,min(end.y,end.z)))+.001;
  }
  return vec2(0.);
}
float inverse2(uint b){b=(b<<16u)|(b>>16u);b=((b&0x55555555u)<<1u)|((b&0xAAAAAAAAu)>>1u);b=((b&0x33333333u)<<2u)|((b&0xCCCCCCCCu)>>2u);
  b=((b&0x0F0F0F0Fu)<<4u)|((b&0xF0F0F0F0u)>>4u);b=((b&0x00FF00FFu)<<8u)|((b&0xFF00FF00u)>>8u);return float(b)*2.3283064e-10;}
uint pack4(vec4 v){uvec4 q=uvec4(clamp(v,0.,1.)*255.+.5);return q.x|q.y<<8u|q.z<<16u|q.w<<24u;}
float code(float e){return e<=0.?0.:clamp((log2(e)+12.)/20.,1./255.,1.);}
vec3 target(int i,bool sky,vec3 P,vec2 r,out float stop){
  if(sky){vec4 q=windows[i];vec2 h=windowY[i].xy;stop=0.;return vec3(mix(q.x,q.y,r.x),mix(h.x,h.y,r.y),q.z)-P;}
  if(i>=lampCount){vec4 a=lineAt[i-lampCount];vec2 q=mix(a.xy,a.zw,r.x);stop=.06;return vec3(q.x,lineInfo[i-lampCount].x,q.y)-P;}
  vec4 info=lampInfo[i];vec3 Q=lampAt[i].xyz-P;vec2 disk=sqrt(r.x)*vec2(cos(2.*pi*r.y),sin(2.*pi*r.y));
  if(info.y<.5){stop=.075;Q.xz+=.04*disk;return Q;}
  vec3 wi=normalize(Q),U=normalize(cross(wi,abs(wi.y)<.9?vec3(0.,1.,0.):vec3(0.,0.,1.)));
  stop=info.x+.018;return Q+info.x*(U*disk.x+cross(wi,U)*disk.y);
}
float power(int i,bool sky,int zone,vec3 P,vec3 N,vec2 r){
  float stop;
  if(sky){
    vec4 q=windows[i];vec2 h=windowY[i].xy;if((int(q.w)&zone)==0)return 0.;
    vec3 Q=target(i,true,P,r,stop);float a=(q.y-q.x)*(h.y-h.x),d2=max(dot(Q,Q),.01);
    return a*max(dot(N,Q),0.)*max(-Q.z,0.)/(d2*(d2+a/pi));
  }
  if(i>=lampCount){
    int j=i-lampCount;vec4 info=lineInfo[j],a=lineAt[j],to=lineTo[j];if((int(info.z)&zone)==0||P.y<to.w)return 0.;
    vec3 Q=target(i,false,P,r,stop);float d2=max(dot(Q,Q),.02);
    return dot(lineTint[j].rgb,luma)*info.y*distance(a.xy,a.zw)/pi*max(dot(N,Q),0.)*max(-dot(to.xyz,Q),0.)/(d2*d2);
  }
  vec4 info=lampInfo[i],lamp=lampAt[i];if((int(info.z)&zone)==0)return 0.;
  vec3 Q=lamp.xyz-P;float d2=max(dot(Q,Q),.01);if(d2>20.)return 0.;
  vec3 wi=Q*inversesqrt(d2);float e=dot(lampTint[i].rgb,luma)*lamp.w*max(dot(N,wi),0.)/d2;
  // The gather leaves out what is farther than 4.5 m: let it go to nothing, not to a step.
  return e*(info.y<.5?max(wi.y,0.)/pi:info.x*info.x)*smoothstep(20.,14.,d2);
}
// Light received from the openings (or the fixtures) and the part of it that is blocked.
vec2 sources(vec3 P,vec3 cell,vec3 N,float lift,bool sky,bool deep){
  ivec2 at=ivec2(floor((cell.xz+N.xz*closeScale*.06)/8.));
  if(any(lessThan(at,ivec2(0)))||any(greaterThanEqual(at,closeDims.xz)))return vec2(0.);
  int zone=int(texelFetch(rooms,at,0).r>>4);if(zone==0)return vec2(0.);
  float total=0.,blocked=0.,w[SOURCES];
  int count=sky?windowCount:lampCount+lineCount;
  vec3 u=normalize(cross(N,abs(N.y)<.9?vec3(0.,1.,0.):vec3(0.,0.,1.))),v=cross(N,u);
  for(int g=0;g<4;g++){
    // How much each source gives, at one point of each. The rays of the group share it out.
    vec2 r=fract((float(g)+.5)*vec2(.7548777,.5698403)+.13);
    float sum=0.;
    for(int i=0;i<count;i++){w[i]=power(i,sky,zone,P,N,r);sum+=w[i];}
    total+=sum*.25;
    if(sum<1e-6||deep||g>1&&blocked<=0.)continue;
    int i=-1;float upto=0.;
    for(int k=0;k<aims;k++){
      float aim=(float(k)+fract(float(g)*.618034+.31))/float(aims)*sum,j=float(g*aims+k)+.5;
      while(upto<=aim&&i<count-1)upto+=w[++i];
      vec3 s=fract(j*vec3(.7548777,.5698403,.4142136));float stop;
      vec3 L=target(i,sky,P,s.xy,stop);
      float dist=length(L),limit=(stop>0.?dist-stop:min(dist-.05,1.4))*closeScale;
      if(dist<.12||limit<=0.)continue;
      float t=2.*pi*fract(s.x*9.571);
      vec3 dp=(u*cos(t)+v*sin(t))*(.73*sqrt(fract(j*.6180340)));
      if(solid(ivec3(floor(cell+N*lift+dp))))dp=vec3(0.);
      blocked+=sum*smoothstep(0.,.78,ray(cell+N*lift+dp,L/dist,limit,s.z,stop>0.).x);
    }
  }
  return vec2(total,deep?1.:total>0.?blocked/(float(4*aims)*total):0.);
}
// The open cell of a column closest in height to k0, or -99.
int surfaceAt(ivec3 corner,int a,int u,int v,bool plus,ivec2 c,int k0,int range){
  ivec3 q=corner;q[u]+=c.x;q[v]+=c.y;int s=plus?1:-1,base=corner[a]+(plus?0:7);
  for(int j=0;j<=range;j++)for(int i=0;i<(j==0?1:2);i++){
    int k=k0+(i==0?j:-j);q[a]=base+s*k;
    if(!solid(q))continue;
    q[a]+=s;if(!solid(q))return k;
  }
  return -99;
}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy);
  int slot=px.x/${LARGE},node=px.x-slot*${LARGE};
  uvec4 job=texelFetch(jobs,ivec2(slot,px.y),0);uint what=job.x;
  int nodes=(what>>24&1u)!=0u?${LARGE}:${SMALL};bool fixturesOnly=(what>>25&1u)!=0u;
  if(what==0xffffffffu||node>=nodes)discard;
  int brick=int(what&0x1fffffu),d=int(what>>21)&7,a=d>>1,u=(a+1)%3,v=(a+2)%3;
  bool plus=(d&1)==0;
  ivec3 b=ivec3(brick%closeDims.x,(brick/closeDims.x)%closeDims.y,brick/(closeDims.x*closeDims.y)),corner=b*8;
  int side=nodes==4?2:5;
  vec2 g=vec2(node%side,node/side)*(nodes==4?8.:2.),slope=vec2(0.);
  float height=0.;
  if(nodes==4){   // a full layer
    for(int k=7;k>=0;k--){ivec3 q=ivec3(3);q[a]=plus?k:7-k;if(solid(corner+q)){height=float(k)+.5;break;}}
  }else{
    // Outermost open cell in each column of the brick, seen from this side.
    int at=closeDims.x*closeDims.y*closeDims.z+(int(surfaceWord(brick)&0xffffffu)-1)*16;
    uint B[16];for(int k=0;k<16;k++)B[k]=surfaceWord(at+k);
    // Start from the nearest column that has this surface.
    float best=1e9;ivec2 from=ivec2(0);int k0=-1;
    for(int c=0;c<64;c++){
      ivec3 q;q[u]=c&7;q[v]=c>>3;
      vec2 e=vec2(c&7,c>>3)+.5-g;
      if(dot(e,e)>best)continue;
      q[a]=plus?8:-1;bool front=solid(corner+q);
      for(int k=7;k>=0;k--){
        q[a]=plus?k:7-k;int bit=(q.z*8+q.y)*8+q.x;
        bool here=(B[bit>>5]&(1u<<uint(bit&31)))!=0u,buried=front;front=here;
        if(!here||buried)continue;
        best=dot(e,e);from=ivec2(c&7,c>>3);k0=k;break;
      }
    }
    if(k0<0){result=uvec4(0u);return;}
    // Follow the surface from there to the value, also out of the brick: the tiles on both
    // sides of a seam then solve the very same point. Past the edge of an object, stay on it.
    vec2 stop=vec2(from)+.5,to=g-stop;
    float far=max(abs(to.x),abs(to.y));
    for(float t=1.;t<=far+.49&&far>.6;t+=1.){
      ivec2 c=ivec2(floor(stop+to*min(1.,t/far)*.999));
      int k=surfaceAt(corner,a,u,v,plus,c,k0,2);
      if(k<-90)break;
      k0=k;from=c;
    }
    vec2 reached=vec2(from)+.5;
    if(max(abs(g.x-reached.x),abs(g.y-reached.y))>.6)g=reached;
    // On a seam both tiles must start from the same column: the outermost of the four round it.
    {int top=k0;ivec2 o=ivec2(floor(g+.01));
    for(int j=-1;j<1;j++)for(int i=-1;i<1;i++){int k=surfaceAt(corner,a,u,v,plus,o+ivec2(i,j),k0,3);if(k>top)top=k;}
    k0=top;}
    // Plane through the columns round it.
    vec2 sum=vec2(0.),cross_=vec2(0.);float w=0.,m=0.;mat2 M=mat2(.3,0.,0.,.3);
    vec3 pts[36];int count=0;
    for(int j=-3;j<3;j++)for(int i=-3;i<3;i++){
      ivec2 c=ivec2(floor(g+.01))+ivec2(i,j);vec2 e=vec2(c)+.5-g;
      if(dot(e,e)>9.)continue;
      int k=surfaceAt(corner,a,u,v,plus,c,k0,1+int(length(e)*.8));
      if(k<-90)continue;
      pts[count++]=vec3(e,float(k-k0));
    }
    for(int i=0;i<count;i++){sum+=pts[i].xy;m+=pts[i].z;}
    w=max(1.,float(count));sum/=w;m/=w;
    for(int i=0;i<count;i++){vec2 k=pts[i].xy-sum;M+=outerProduct(k,k);cross_+=k*(pts[i].z-m);}
    if(count>4)slope=clamp(inverse(M)*cross_,-2.5,2.5);
    height=float(k0)+.5+clamp(m-dot(slope,sum),-1.5,1.5);
  }
  vec3 p,N;p[u]=g.x;p[v]=g.y;p[a]=plus?height:8.-height;
  N[u]=-slope.x;N[v]=-slope.y;N[a]=plus?1.:-1.;
  N=normalize(N);p+=vec3(corner);
  // Start clear of the surface itself, and in a corner clear of the other wall.
  float lift=1.04;
  for(int k=0;k<3&&solid(ivec3(floor(p+N*lift)));k++)lift+=.5;
  if(solid(ivec3(floor(p+N*lift)))){
    lift=1.04;
    vec3 U=vec3(0.),V=vec3(0.);U[u]=1.;V[v]=1.;
    // Just clear of it: a point against a wall has part of its disk behind the face, as it had.
    bool clear=false;
    for(int k=0;k<72;k++){
      float t=float(k&7)*.7853982;vec3 q=p+(U*cos(t)+V*sin(t))*(.27*float((k>>3)+1));
      if(!solid(ivec3(floor(q+N*1.04)))){p=q;clear=true;break;}
    }
    if(!clear){result=uvec4(0u);return;}   // buried: another tile knows this point
  }
  vec3 world=closeOrigin+p/closeScale;
  vec3 X=normalize(cross(N,abs(N.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),Y=cross(N,X);
  vec2 hit=vec2(0.);float open=0.;bool deep=false;
  if(fixturesOnly){deep=float(texelFetch(contactAtlas,tileAt(int(job.z),nodes==${LARGE},pools)+ivec2(node,0),0).r&255u)>247.;}
  else for(int i=0;i<rays;i++){
    // The order spreads every quarter of the rays over the whole hemisphere: where the first
    // ones all meet something, or none does, the rest would say the same.
    if(i==max(8,rays/4)){if(hit.x<=0.)break;if(hit.x>=.97*open){deep=true;break;}}
    float q=inverse2(uint(i))+.5/float(rays),phi=6.2831853*fract(float(i)*.6180340+.37),t=6.2831853*fract(float(i)*.7548777+.11);
    vec3 dp=(X*cos(t)+Y*sin(t))*(.73*sqrt(fract(float(i)*.5698403+.29)));
    if(solid(ivec3(floor(p+N*lift+dp))))continue;
    open+=1.;
    hit+=ray(p+N*lift+dp,N*sqrt(1.-q)+(X*cos(phi)+Y*sin(phi))*sqrt(q),reach*closeScale,fract(float(i)*.4142136),false);
  }
  hit/=max(1.,open);
  vec2 fixtures=sources(world,p,N,lift,false,deep);
  uint second=pack4(vec4(fixtures.y,code(fixtures.x),(height+4.)/16.,1.));
  if(fixturesOnly){result=uvec4(texelFetch(contactAtlas,tileAt(int(job.z),nodes==${LARGE},pools)+ivec2(node,0),0).r,second,0u,0u);return;}
  vec2 sky=sources(world,p,N,lift,true,deep);
  result=uvec4(pack4(vec4(hit,sky.y,code(sky.x))),second,0u,0u);
}`;

// Which of the bricks in a list the eye can reach, whatever way it looks: those go first.
const glimpse=`
precision highp float;precision highp int;precision highp usampler2D;
layout(location=0) out highp vec4 result;
${worldRays}
uniform usampler2D list,surfaceField;uniform vec3 eye;uniform vec4 gaze;   // gaze.w: cosine of the widest angle that counts
uint surfaceWord(int i){return texelFetch(surfaceField,ivec2(i%2048,i/2048),0).r;}
// Cells from p along d to the first thing in the way, or range.
float free(vec3 p,vec3 d,float range){
  vec3 ahead=step(vec3(0.),d),inv=(2.*ahead-1.)/max(abs(d),vec3(1e-7));
  int head=closeDims.x*closeDims.y*closeDims.z;float t=.05;
  for(int j=0;j<160;j++){
    if(t>range)break;
    ivec3 q=ivec3(floor(p+d*t)),cell=q>>3;
    if(any(lessThan(cell,ivec3(0)))||any(greaterThanEqual(cell,closeDims)))break;
    int i=(cell.z*closeDims.y+cell.y)*closeDims.x+cell.x;float clear=float(surfaceWord(i)>>24);
    vec3 boundary;
    if(clear>.5)boundary=(vec3(cell)+mix(vec3(1.-clear),vec3(clear),ahead))*8.;
    else{
      int bit=((q.z&7)*8+(q.y&7))*8+(q.x&7),at=head+(int(wordAt(i)&0xffffffu)-1)*16;
      if((wordAt(at+(bit>>5))&(1u<<uint(bit&31)))!=0u)return t;
      boundary=vec3(q)+ahead;
    }
    vec3 end=(boundary-p)*inv;t=max(t,min(end.x,min(end.y,end.z)))+.001;
  }
  return range;
}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy);uint i=texelFetch(list,px,0).r;if(i==0xffffffffu)discard;
  int b=int(i);vec3 low=vec3(b%closeDims.x,(b/closeDims.x)%closeDims.y,b/(closeDims.x*closeDims.y))*8.,from=(eye-closeOrigin)*closeScale;
  float seen=0.;
  for(int k=0;k<9;k++){
    vec3 to=low+(k==8?vec3(4.):vec3((k&1)==0?.6:7.4,(k&2)==0?.6:7.4,(k&4)==0?.6:7.4))-from;float l=length(to);
    if(dot(to,gaze.xyz)<gaze.w*l)continue;
    if(free(from,to/l,l)>l-26.){seen=1.;break;}
  }
  result=vec4(seen);
}`;

// The values a job fades from, and the fade: old and new are mixed into the atlas for a few frames.
const before=`
precision highp float;precision highp int;precision highp usampler2D;
layout(location=0) out highp uvec4 result;
uniform usampler2D jobs,fresh,contactAtlas;uniform ivec2 pools;
${tileAt}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy);int slot=px.x/${LARGE},node=px.x-slot*${LARGE};
  uvec4 job=texelFetch(jobs,ivec2(slot,px.y),0);
  if(job.x==0xffffffffu||node>=((job.x>>24&1u)!=0u?${LARGE}:${SMALL}))discard;
  uvec4 now=texelFetch(fresh,px,0);
  if(job.y==${NONE}u)now=uvec4(now.r&0xff000000u,now.g&0xffffff00u,0u,0u);
  else if(job.y!=${NOW}u){uvec4 old=texelFetch(contactAtlas,tileAt(int(job.y),(job.x>>24&1u)!=0u,pools)+ivec2(node,0),0);if(old.g>>24!=0u&&now.g>>24!=0u)now=old;}
  result=now;
}`;
const placeVertex=`
precision highp int;precision highp usampler2D;
uniform usampler2D jobs;uniform ivec2 pools;uniform vec2 size;
flat out ivec2 to,from;
${tileAt}
void main(){
  int slot=gl_InstanceID;ivec2 at=ivec2(slot%${ACROSS[LARGE]},slot/${ACROSS[LARGE]});
  uvec4 job=texelFetch(jobs,at,0);
  bool large=(job.x>>24&1u)!=0u;
  from=ivec2(at.x*${LARGE},at.y);to=tileAt(int(job.z),large,pools);
  vec2 p=vec2(to)+(position.xy*.5+.5)*vec2(large?${LARGE}:${SMALL},1);
  gl_Position=job.x==0xffffffffu?vec4(2.,2.,2.,1.):vec4(p/size*2.-1.,0.,1.);
}`;
const placeFragment=`
precision highp float;precision highp int;precision highp usampler2D;
layout(location=0) out highp uvec4 result;
uniform usampler2D fresh,stale;uniform float t;flat in ivec2 to,from;
vec4 parts(uint v){return vec4(uvec4(v,v>>8,v>>16,v>>24)&255u);}
uint whole(vec4 v){uvec4 q=uvec4(v+.5);return q.x|q.y<<8u|q.z<<16u|q.w<<24u;}
void main(){
  ivec2 at=from+ivec2(gl_FragCoord.xy)-to;uvec2 b=texelFetch(fresh,at,0).rg;
  if(t<1.){uvec2 a=texelFetch(stale,at,0).rg;b=uvec2(whole(mix(parts(a.x),parts(b.x),t)),whole(mix(parts(a.y),parts(b.y),t)));}
  result=uvec4(b,0u,0u);
}`;

// -------------------------------------------------------------- reading it, once per pixel (post.mjs)
// Not in the materials: there every hidden surface and every glass in front would pay for it.
export const contactGLSL=`
uniform highp usampler2D contactAtlas;uniform vec3 liveSky;uniform float liveLamps;uniform int liveMask;uniform mat4 cameraToWorld;
uniform float contactOn;uniform ivec3 contactDims;uniform ivec2 contactPools;uniform vec3 contactOrigin;uniform float contactScale;
${address}
${tileAt}
int contactRank(uint mask,int d){uint m=mask&((1u<<uint(d))-1u);m=m-((m>>1)&0x55u);m=(m&0x33u)+((m>>2)&0x33u);return int((m+(m>>4))&0xfu);}
vec4 contactByte(uint v){return vec4(uvec4(v,v>>8,v>>16,v>>24)&255u)/255.;}
// The weight that comes back is how well this side of the brick knows the point: a fold behind
// another has the values of the front one there, and the next axis knows better.
float contactTile(ivec3 c,vec3 q,vec3 m,int d,out vec4 A,out vec4 B){
  if(any(lessThan(c,ivec3(0)))||any(greaterThanEqual(c,contactDims)))return 0.;
  uvec2 e=texelFetch(contactAtlas,texel((c.z*contactDims.y+c.y)*contactDims.x+c.x),0).rg;
  uvec2 has=(e>>uint(20+d))&1u;
  if((has.x|has.y)==0u)return 0.;
  int a=d>>1,u=(a+1)%3,v=(a+2)%3;
  vec3 f=clamp(q-vec3(c*8),0.,8.);
  float h=(d&1)==0?f[a]:8.-f[a];
  vec2 slope=clamp(-vec2(m[u],m[v])/max(abs(m[a]),.05),-2.5,2.5);
  bool fine=has.y==1u;
  int side=fine?5:2,tile=int((fine?e.y:e.x)&0xfffffu)+contactRank((fine?e.y:e.x)>>20,d);ivec2 first=tileAt(tile,fine,contactPools);
  vec2 g=vec2(f[u],f[v])/(fine?2.:8.),b=min(floor(g),vec2(side-2)),t=g-b;
  float sum=0.;A=vec4(0.);B=vec4(0.);
  for(int i=0;i<4;i++){
    ivec2 o=ivec2(i&1,i>>1),n=ivec2(b)+o;
    uvec2 s=texelFetch(contactAtlas,first+ivec2(n.y*side+n.x,0),0).rg;
    vec4 y=contactByte(s.y);
    vec2 k=mix(1.-t,t,vec2(o));
    // Do not mix a book with the table under it.
    float off=max(0.,abs(y.z*16.-4.-h-dot(slope,vec2(n)*2.-vec2(f[u],f[v])))-1.);
    float w=(k.x*k.y+1e-4)*(fine?exp(-.6*off*off)+1e-5:1.)*y.w+1e-12;
    // A value with everything covered lies between two sheets: it only counts where there is no other.
    vec4 x=contactByte(s.x);w*=1.-.97*smoothstep(.86,1.,x.x);
    A+=w*x;B+=w*y;sum+=w;
  }
  A/=sum;B/=sum;return B.w>.5?clamp(sum,1e-4,1.):0.;
}
// Where the surface at p facing n keeps its values: in its own brick, or in the one across the
// boundary its plane lies on.
float contactSide(vec3 q,vec3 n,int a,out vec4 A,out vec4 B){
  int d=2*a+(n[a]<0.?1:0);
  ivec3 c=ivec3(floor((q+vec3(.02))/8.));
  float k=contactTile(c,q,n,d,A,B);
  float f=q[a]-float(c[a]*8);
  if(k<.9&&(f<1.6||f>6.4)){
    vec4 C,D;c[a]+=f<4.?-1:1;
    float o=contactTile(c,q,n,d,C,D);
    if(o>0.){float s=k*k+o*o;A=(A*k*k+C*o*o)/s;B=(B*k*k+D*o*o)/s;k=max(k,o);}
    c[a]-=f<4.?-1:1;
  }
  // The last millimetres of a wall behind the floor's own thickness, the lip of a shelf: ask next door.
  for(int j=1;j<3&&k<=0.;j++){
    int u=(a+j)%3;float g=q[u]-float(c[u]*8);
    if(g>1.6&&g<6.4)continue;
    ivec3 e=c;e[u]+=g<4.?-1:1;k=contactTile(e,q,n,d,A,B);
  }
  return k;
}
bool contactAt(vec3 p,vec3 n,out vec4 A,out vec4 B){
  vec3 q=(p-contactOrigin)*contactScale,m=n*n;m*=m;
  // A wall is one cell thick to the solver and may be hollow. The last millimetres of a floor
  // beside it would read what lies behind: look from the side of the eye, that is always open.
  vec3 e=normalize(cameraToWorld[3].xyz-p);e-=n*dot(e,n);q+=e*.8;
  float sum=0.;A=vec4(0.);B=vec4(0.);
  for(int a=0;a<3;a++){
    if(m[a]<.02)continue;
    vec4 C,D;float w=contactSide(q,n,a,C,D)*m[a];
    A+=w*C;B+=w*D;sum+=w;
  }
  if(sum<=0.)return false;
  A/=sum;B/=sum;return true;
}
uniform highp usampler2D contactSolid;
// The last centimetre before a corner, finer than the kept values: how much of the ground just
// over the surface is inside its neighbour. Exact, from the house, the same in every picture.
float contactCrease(vec3 p,vec3 n){
  // The same disk of starting points that the solver and the old tracer use, with fixed places.
  vec3 q=(p-contactOrigin)*contactScale+n*1.04,U=normalize(cross(n,abs(n.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),V=cross(n,U);
  float sum=0.;ivec3 old=ivec3(-1);int first=0;bool empty=true;
  int size=contactDims.x*contactDims.y*contactDims.z;
  for(int i=0;i<${CREASE};i++){
    float t=float(i)*2.3999632;
    ivec3 c=ivec3(floor(q+(U*cos(t)+V*sin(t))*(.73*sqrt((float(i)+.5)/${CREASE}.)))),b=c>>3;
    if(b!=old){
      old=b;empty=any(lessThan(b,ivec3(0)))||any(greaterThanEqual(b,contactDims));
      if(!empty){int k=(b.z*contactDims.y+b.y)*contactDims.x+b.x;uint e=texelFetch(contactSolid,ivec2(k%2048,k/2048),0).r&0xffffffu;empty=e==0u;first=size+(int(e)-1)*16;}
    }
    if(empty)continue;
    int bit=((c.z&7)*8+(c.y&7))*8+(c.x&7),k=first+(bit>>5);
    sum+=float((texelFetch(contactSolid,ivec2(k%2048,k/2048),0).r>>uint(bit&31))&1u);
  }
  sum/=${CREASE}.;
  // A few points inside are the steps of a round thing or of cloth, not a corner.
  return .65*sum*smoothstep(.12,.55,sum);
}
float contactEnergy(float v){return v<=.002?0.:exp2(v*20.-12.);}
// Share of the diffuse light that stays, for a surface of reflectance rho that receives
// "ambient" (transporte.mjs solves the same exchange from the picture, on phones).
float contactLight(vec3 p,vec3 n,float rho,float ambient){
  vec4 A,B;
  // A side that no eye reached when the house was measured keeps no values. In sight after all, it is
  // the inside of a joint, as dark as its neighbours are near, or something with nothing around it.
  if(!contactAt(p,n,A,B))return mix(1.,.2,smoothstep(.2,.8,contactCrease(p,n)/.65));
  float inside=contactCrease(p,n);
  A=mix(A,vec4(1.,A.y/max(A.x,.2),1.,A.w),vec4(inside,inside,inside,0.));B.x=mix(B.x,1.,inside);
  const vec3 l=vec3(.2126,.7152,.0722);
  float sky=(liveMask&1)!=0?dot(liveSky,l):0.;
  float lamps=(liveMask&2)!=0?liveLamps*1.6*mix(1.,.28,smoothstep(.35,3.8,sky)):0.;
  float s=sky*contactEnergy(A.w),e=lamps*contactEnergy(B.y),sum=s+e;
  float blocked=sum>1e-5?(s*A.z+e*B.x)/sum:0.,share=sum>1e-5?.82*sum/(sum+ambient+.001):0.;
  // What the picture alone could see of a deep hollow was part of the look: keep that measure.
  float F=.82*A.x+.18*min(A.x,.45),loss=mix(F,blocked,share),returned=(1.-share+.25*share*blocked)*min(A.y,F);
  float reverse=.82*F,indirect=returned*(1.-reverse);
  return clamp((1.-loss+indirect)/max(.04,1.-returned*reverse*rho),0.,1.);
}`;

// -------------------------------------------------------------- the texture and its upkeep
// Nothing here runs while the house stays as it is. A change marks the bricks it can reach; they
// are solved again nearest first, a few milliseconds of GPU per frame, and fade in.
const ALL=1,FIXTURES=2,FADE=180,CHUNK=512,SPEED=3000;   // SPEED: values solved per ms
const REACH=22;   // bricks: the longest ray (1.4 m) and the brick it starts from
export class ContactCache{
  constructor(renderer,{dims,origin,scale,reach=1.08}){
    Object.assign(this,{renderer,dims,N:dims[0]*dims[1]*dims[2]});
    this.layout=new TileLayout(dims);this.words=null;this.zones=null;
    this.pending=new Uint8Array(this.N);this.solved=new Uint8Array(this.N);this.left=0;this.version=0;this.quiet=0;this.wait=null;this.drafts=null;
    this.queue=null;this.cursor=0;this.eye=[0,1.6,0];this.sight=null;this.chunk=null;this.fence=null;
    this.uniforms={contactOn:{value:1},contactAtlas:{value:null},contactSolid:{value:null},contactDims:{value:new THREE.Vector3(...dims)},contactPools:{value:new Int32Array(2)},
      contactOrigin:{value:new THREE.Vector3(...origin)},contactScale:{value:scale}};
    const v4=n=>Array.from({length:n},()=>new THREE.Vector4()),pools=this.uniforms.contactPools,contactAtlas=this.uniforms.contactAtlas,jobs={value:null},fresh={value:null};
    const mat=(fragmentShader,uniforms,vertexShader='void main(){gl_Position=vec4(position.xy,0.,1.);}')=>
      new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,depthTest:false,depthWrite:false,toneMapped:false,vertexShader,fragmentShader,uniforms});
    this.material=mat(solve,{
        closeField:{value:null},closeDims:{value:new THREE.Vector3(...dims)},closeOrigin:{value:new THREE.Vector3(...origin)},closeScale:{value:scale},closeShift:{value:3},rayCount:{value:0},cameraToWorld:{value:new THREE.Matrix4()},
        rays:{value:RAYS},aims:{value:LIGHT_RAYS/4},surfaceField:{value:null},rooms:{value:null},jobs,pools,contactAtlas,reach:{value:reach},
        windowCount:{value:0},lampCount:{value:0},lineCount:{value:0},windows:{value:v4(MAX_WIN)},windowY:{value:v4(MAX_WIN)},
        lampAt:{value:v4(LAMPS)},lampInfo:{value:v4(LAMPS)},lampTint:{value:v4(LAMPS)},lineAt:{value:v4(LINES)},lineInfo:{value:v4(LINES)},lineTo:{value:v4(LINES)},lineTint:{value:v4(LINES)}});
    const u=this.material.uniforms;
    this.glimpse=mat(glimpse,{list:{value:null},eye:{value:new THREE.Vector3()},gaze:{value:new THREE.Vector4(0,0,0,-1)},closeField:u.closeField,surfaceField:u.surfaceField,closeDims:u.closeDims,closeOrigin:u.closeOrigin,closeScale:u.closeScale,closeShift:u.closeShift,rayCount:u.rayCount,cameraToWorld:u.cameraToWorld});
    this.before=mat(before,{jobs,fresh,pools,contactAtlas});
    this.place=mat(placeFragment,{jobs,fresh,stale:{value:null},pools,size:{value:new THREE.Vector2()},t:{value:1}},placeVertex);
    const plane=new THREE.PlaneGeometry(2,2);
    this.quad=new THREE.Mesh(plane,this.material);
    const many=new THREE.InstancedBufferGeometry();many.index=plane.index;many.setAttribute('position',plane.attributes.position);many.instanceCount=0;
    this.tiles=new THREE.Mesh(many,this.place);
    this.camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    for(const m of [this.quad,this.tiles]){m.frustumCulled=false;m.scene=new THREE.Scene();m.scene.add(m);}
  }
  static integer(data,w,h,format,internal){const t=new THREE.DataTexture(data,w,h,format,THREE.UnsignedIntType);t.internalFormat=internal;t.needsUpdate=true;return t;}
  static target(w,h){
    const t=new THREE.WebGLRenderTarget(w,h,{format:THREE.RGIntegerFormat,type:THREE.UnsignedIntType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false,generateMipmaps:false});
    t.texture.internalFormat='RG32UI';return t;
  }
  draw(target,mesh,material,rect){
    const r=this.renderer,prior=r.getRenderTarget(),auto=r.autoClear;
    r.autoClear=false;mesh.material=material;target.viewport.set(0,0,target.width,target.height);
    if(rect){target.scissorTest=true;target.scissor.set(...rect);}
    r.setRenderTarget(target);r.render(mesh.scene,this.camera);target.scissorTest=false;r.setRenderTarget(prior);r.autoClear=auto;
  }
  // -------- the house as it is now. words: the packed field with what only receives.
  // close: texture of the field that casts; zones: rooms (4 bits up) of each brick column.
  // loose: bricks of doors, fronts and glass, which the baked view does not know: they count whole.
  // box: [lo,hi) in bricks, when only what is inside can have changed (a door).
  setHouse(words,close,rooms,zones,loose=[],box=null){
    const {layout,N}=this,u=this.material.uniforms,prior=this.words;
    const casts=close.image.data,far=this.clearance(casts,prior&&box);
    if(words===casts)words=words.slice();
    const albedo=new Uint8Array(N);
    for(let i=0;i<N;i++){albedo[i]=casts[i]>>>24;words[i]=(words[i]&EMPTY|far[i]<<24)>>>0;}
    this.words=words;this.zones=zones;
    if(layout.inView)for(const list of loose)for(const i of list)this.reveal(i);
    u.closeField.value=this.uniforms.contactSolid.value=close;u.rooms.value=rooms;
    this.field?.dispose();this.field=ContactCache.integer(words,2048,words.length/2048,THREE.RedIntegerFormat,'R32UI');u.surfaceField.value=this.field;
    if(!prior){for(let i=0;i<N;i++)if(words[i]&EMPTY)layout.measure(words,i);this.albedo=albedo;this.allocate();return;}
    const changed=[],[nx,ny]=this.dims,[lo,hi]=box||[[0,0,0],this.dims];
    for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0],i=(z*ny+y)*nx+x;x<hi[0];x++,i++){
      const a=prior[i],b=words[i];if(!((a|b)&EMPTY))continue;
      let same=albedo[i]===this.albedo[i]&&!(a&EMPTY)===!(b&EMPTY);
      if(same&&a&EMPTY){const p=N+((a&EMPTY)-1)*16,q=N+((b&EMPTY)-1)*16;for(let w=0;w<16;w++)if(prior[p+w]!==words[q+w]){same=false;break;}}
      if(!same)changed.push(i);
    }
    for(const i of changed)layout.measure(words,i);
    this.albedo=albedo;this.touch(changed);
  }
  // Brick i and those around it.
  reveal(i){
    const view=this.layout.inView,[nx,ny,nz]=this.dims,x=i%nx,y=Math.floor(i/nx)%ny,z=Math.floor(i/(nx*ny));
    for(let c=Math.max(0,z-1);c<=Math.min(nz-1,z+1);c++)for(let b=Math.max(0,y-1);b<=Math.min(ny-1,y+1);b++)for(let a=Math.max(0,x-1);a<=Math.min(nx-1,x+1);a++)view[(c*ny+b)*nx+a]=63;
  }
  // Bricks to the nearest one that casts, diagonals counting as one (at most 24). With a box, only
  // round it: farther than that nothing changes.
  clearance(casts,box=null){
    const {dims}=this,[nx,ny,nz]=dims,N=this.N,X=nx,Y=nx*ny,far=new Uint8Array(N);
    if(box)for(let i=0;i<N;i++)far[i]=this.words[i]>>>24;
    const lo=[0,1,2].map(a=>box?Math.max(0,box[0][a]-24):0),hi=[0,1,2].map(a=>box?Math.min(dims[a],box[1][a]+24):dims[a]);
    for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0],i=z*Y+y*X+x;x<hi[0];x++,i++)far[i]=casts[i]?0:24;
    for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0],i=z*Y+y*X+x;x<hi[0];x++,i++){
      let m=far[i];if(!m)continue;
      const l=x>0,h=x<nx-1;
      if(l)m=Math.min(m,far[i-1]+1);
      if(y>0){m=Math.min(m,far[i-X]+1);if(l)m=Math.min(m,far[i-X-1]+1);if(h)m=Math.min(m,far[i-X+1]+1);}
      if(z>0){const k=i-Y;m=Math.min(m,far[k]+1);if(l)m=Math.min(m,far[k-1]+1);if(h)m=Math.min(m,far[k+1]+1);
        if(y>0){m=Math.min(m,far[k-X]+1);if(l)m=Math.min(m,far[k-X-1]+1);if(h)m=Math.min(m,far[k-X+1]+1);}
        if(y<ny-1){m=Math.min(m,far[k+X]+1);if(l)m=Math.min(m,far[k+X-1]+1);if(h)m=Math.min(m,far[k+X+1]+1);}}
      far[i]=m;
    }
    for(let z=hi[2]-1;z>=lo[2];z--)for(let y=hi[1]-1;y>=lo[1];y--)for(let x=hi[0]-1,i=z*Y+y*X+x;x>=lo[0];x--,i--){
      let m=far[i];if(!m)continue;
      const l=x>0,h=x<nx-1;
      if(h)m=Math.min(m,far[i+1]+1);
      if(y<ny-1){m=Math.min(m,far[i+X]+1);if(l)m=Math.min(m,far[i+X-1]+1);if(h)m=Math.min(m,far[i+X+1]+1);}
      if(z<nz-1){const k=i+Y;m=Math.min(m,far[k]+1);if(l)m=Math.min(m,far[k-1]+1);if(h)m=Math.min(m,far[k+1]+1);
        if(y>0){m=Math.min(m,far[k-X]+1);if(l)m=Math.min(m,far[k-X-1]+1);if(h)m=Math.min(m,far[k-X+1]+1);}
        if(y<ny-1){m=Math.min(m,far[k+X]+1);if(l)m=Math.min(m,far[k+X-1]+1);if(h)m=Math.min(m,far[k+X+1]+1);}}
      far[i]=m;
    }
    return far;
  }
  // Bricks within reach of the changed ones: on a grid of 4 bricks, by distance.
  touch(changed){
    if(!changed.length)return;
    const [nx,ny,nz]=this.dims,gx=Math.ceil(nx/4),gy=Math.ceil(ny/4),gz=Math.ceil(nz/4),seeds=new Set(),near=new Uint8Array(gx*gy*gz);
    for(const i of changed){const x=i%nx,y=Math.floor(i/nx)%ny,z=Math.floor(i/(nx*ny));seeds.add(((z>>2)*gy+(y>>2))*gx+(x>>2));}
    const R=Math.ceil(REACH/4)+1,lo=[gx,gy,gz],hi=[-1,-1,-1];
    for(const s of seeds){
      const x=s%gx,y=Math.floor(s/gx)%gy,z=Math.floor(s/(gx*gy));
      for(let k=Math.max(0,z-R);k<=Math.min(gz-1,z+R);k++)for(let j=Math.max(0,y-R);j<=Math.min(gy-1,y+R);j++)for(let i=Math.max(0,x-R);i<=Math.min(gx-1,x+R);i++){
        const d=Math.hypot(Math.max(0,Math.abs(i-x)-1),Math.max(0,Math.abs(j-y)-1),Math.max(0,Math.abs(k-z)-1))*4;
        if(d<REACH){near[(k*gy+j)*gx+i]=1;[i,j,k].forEach((v,a)=>{lo[a]=Math.min(lo[a],v);hi[a]=Math.max(hi[a],v);});}
      }
    }
    for(let z=4*lo[2];z<Math.min(nz,4*hi[2]+4);z++)for(let y=4*lo[1];y<Math.min(ny,4*hi[1]+4);y++)for(let x=4*lo[0],i=(z*ny+y)*nx+x;x<Math.min(nx,4*hi[0]+4);x++,i++)if(this.words[i]&EMPTY||this.directory[2*i]|this.directory[2*i+1]){
      if(near[((z>>2)*gy+(y>>2))*gx+(x>>2)])this.pending[i]|=ALL;
    }
    this.sort();
  }
  allocate(){
    const {N,layout,words}=this,directory=this.directory=new Uint32Array(2*N),count=[0,0];
    this.solved.fill(0);this.pending.fill(0);
    for(let i=0;i<N;i++){
      if(!(words[i]&EMPTY))continue;
      const m=layout.sides(words,i),s=m&63,l=m>>6;
      if(s){directory[2*i]=count[0]|s<<20;count[0]+=bits(s);}
      if(l){directory[2*i+1]=count[1]|l<<20;count[1]+=bits(l);}
      if(m)this.pending[i]=ALL;
    }
    // Room to spare for what moves. Freed runs are used again, by length.
    this.end=count;this.free=[[],[]].map(()=>Array.from({length:7},()=>[]));
    const rows=[ACROSS[SMALL],ACROSS[LARGE]].map((w,k)=>Math.ceil((count[k]*1.08+6000)/w)),head=Math.ceil(N/ATLAS),height=head+rows[0]+rows[1];
    this.room=[rows[0]*ACROSS[SMALL],rows[1]*ACROSS[LARGE]];
    if(this.target?.height!==height){this.target?.dispose();this.target=ContactCache.target(ATLAS,height);}
    this.renderer.initRenderTarget(this.target);
    this.uniforms.contactPools.value.set([head,head+rows[0]]);this.uniforms.contactAtlas.value=this.target.texture;
    this.place.uniforms.size.value.set(ATLAS,height);
    const r=this.renderer,prior=r.getRenderTarget();r.setRenderTarget(this.target);r.getContext().clearBufferuiv(0x1800,0,new Uint32Array(4));r.setRenderTarget(prior);
    this.entries(0,head-1);this.bytes=ATLAS*height*8+words.byteLength;this.chunk=null;this.sort();
  }
  entries(y0,y1){
    const n=2*ATLAS,h=y1-y0+1;let data=this.directory.subarray(y0*n,(y1+1)*n);
    if(data.length<h*n){const whole=new Uint32Array(h*n);whole.set(data);data=whole;}
    const r=this.renderer,gl=r.getContext();
    r.state.activeTexture(gl.TEXTURE0);r.state.bindTexture(gl.TEXTURE_2D,r.properties.get(this.target.texture).__webglTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,y0,ATLAS,h,gl.RG_INTEGER,gl.UNSIGNED_INT,data);r.state.unbindTexture();
  }
  // -------- the fixtures. zones: rooms of those that changed (all, unless given).
  setLights(lights,zones=-1){
    this.lights={...lights,power:lights.power.slice()};
    if(!this.words)return;
    const [nx,ny]=this.dims,plane=nx*ny;
    for(let i=0;i<this.N;i++)if((this.directory[2*i]|this.directory[2*i+1])&&this.zones[Math.floor(i/plane)*nx+i%nx]>>4&zones)this.pending[i]|=FIXTURES;
    this.sort();
  }
  applyLights(){
    if(!this.lights)return;
    const {windows,points,lines,power}=this.lights;this.lights=null;
    const u=this.material.uniforms,on=l=>power[l.circuit]>0,ps=points.filter(on).slice(0,LAMPS),ls=lines.filter(on).slice(0,LINES);
    u.windowCount.value=Math.min(MAX_WIN,windows.length);u.lampCount.value=ps.length;u.lineCount.value=ls.length;
    windows.slice(0,MAX_WIN).forEach((w,i)=>{u.windows.value[i].set(w.x0,w.x1,w.z+.02,w.zone);u.windowY.value[i].set(w.sill,w.head,0,0);});
    ps.forEach((p,i)=>{u.lampAt.value[i].set(...p.p,p.power*power[p.circuit]);u.lampInfo.value[i].set(p.r||0,p.kind,p.zone,0);u.lampTint.value[i].set(...p.color,0);});
    ls.forEach((l,i)=>{u.lineAt.value[i].set(...l.a);u.lineInfo.value[i].set(l.y,l.power*power[l.circuit],l.zone,0);u.lineTo.value[i].set(...l.n,l.lip);u.lineTint.value[i].set(...l.color,0);});
  }
  // -------- what is left, nearest first (a counting sort by plan distance)
  sort(gaze=null){
    const {pending,N}=this,[nx,ny]=this.dims,plane=nx*ny,zones=this.zones,ex=(this.eye[0]-this.uniforms.contactOrigin.value.x)/.07,ez=(this.eye[2]-this.uniforms.contactOrigin.value.z)/.07;
    const here=zones[Math.max(0,Math.min(this.dims[2]-1,Math.floor(ez)))*nx+Math.max(0,Math.min(nx-1,Math.floor(ex)))]>>4;
    const far=new Uint16Array(nx*this.dims[2]);
    for(let z=0,c=0;z<this.dims[2];z++)for(let x=0;x<nx;x++,c++){const q=zones[c]>>4;far[c]=Math.min(255,Math.floor(Math.hypot(x-ex,z-ez)/4)+(q&here?0:q?q&&Math.hypot(x-ex,z-ez)<43?14:100:150));}
    const count=new Uint32Array(257);let n=0;
    for(let i=0;i<N;i++)if(pending[i]){count[far[Math.floor(i/plane)*nx+i%nx]+1]++;n++;}
    this.seen=0;for(let b=0;b<256;b++){if(b===SEEN)this.seen=count[b];count[b+1]+=count[b];}
    const queue=new Uint32Array(n);
    for(let i=0;i<N;i++)if(pending[i])queue[count[far[Math.floor(i/plane)*nx+i%nx]]++]=i;
    this.queue=queue;this.cursor=0;this.near=0;this.sortedAt=this.eye.slice();this.look(gaze);
  }
  // Asks the GPU which of them are in sight. The answer (seeing) comes a frame or two later.
  look(gaze){
    const n=this.queue.length,gl=this.renderer.getContext();this.forget();
    if(!n)return;
    const w=1024,h=Math.ceil(n/w),list=new Uint32Array(w*h).fill(NONE);list.set(this.queue);
    const from=ContactCache.integer(list,w,h,THREE.RedIntegerFormat,'R32UI'),to=new THREE.WebGLRenderTarget(w,h,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false,generateMipmaps:false});
    this.glimpse.uniforms.list.value=from;this.glimpse.uniforms.eye.value.set(...this.eye);this.glimpse.uniforms.gaze.value.set(...(gaze||[0,0,0,-1]));
    this.draw(to,this.quad,this.glimpse);
    const r=this.renderer,prior=r.getRenderTarget(),buffer=gl.createBuffer();r.setRenderTarget(to);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,buffer);gl.bufferData(gl.PIXEL_PACK_BUFFER,w*h*4,gl.STREAM_READ);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,0);gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
    r.setRenderTarget(prior);from.dispose();to.dispose();
    this.sight={buffer,bytes:w*h*4,fence:gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)};gl.flush();
  }
  forget(){const gl=this.renderer.getContext();if(this.sight){gl.deleteBuffer(this.sight.buffer);gl.deleteSync(this.sight.fence);this.sight=null;}}
  // Those in sight to the front, both parts still nearest first. False: no answer yet.
  seeing(wait){
    if(!this.sight)return true;
    const gl=this.renderer.getContext(),{buffer,bytes,fence}=this.sight;
    if(!wait&&gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED)return false;
    const out=new Uint8Array(bytes);gl.bindBuffer(gl.PIXEL_PACK_BUFFER,buffer);gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,out);gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);this.forget();
    const q=this.queue,first=[],rest=[];let open=0;
    for(let i=0;i<q.length;i++){if(out[4*i]>127)first.push(q[i]);else{rest.push(q[i]);if(i<this.seen)open++;}}
    this.near=first.length;this.seen=this.near+open;
    // From the start: some may have been solved while the answer came, and another now has their place.
    q.set(first);q.set(rest,first.length);this.cursor=0;return true;
  }
  take(k,length){
    const list=this.free[k][length];if(list.length)return list.pop();
    if(this.end[k]+length>this.room[k])return -1;
    const first=this.end[k];this.end[k]+=length;return first;
  }
  // The next bricks, as many as fit in `rows` rows of jobs.
  next(rows){
    const {queue,pending,directory,words,layout}=this,most=rows*ACROSS[LARGE],data=[];let n=0;
    const moved=[];this.applyLights();
    const near=this.cursor<this.near,seen=this.cursor<this.seen,stop=near?this.near:seen?this.seen:queue.length;
    while(this.cursor<stop&&n<=most-12){
      const i=queue[this.cursor++],what=pending[i];if(!what)continue;
      pending[i]=0;
      const m=what&ALL?layout.sides(words,i):(directory[2*i]>>>20)|(directory[2*i+1]>>>20)<<6,known=this.solved[i],kinds=[m&63,m>>6];
      const run=[0,1].map(k=>{
        const had=directory[2*i+k],mask=kinds[k];
        if(had>>>20===mask)return had&0xfffff;
        const first=mask?this.take(k,bits(mask)):0;if(first<0)return -1;
        moved.push([2*i+k,mask?first|mask<<20:0]);return first;
      });
      if(run[0]<0||run[1]<0){this.allocate();return this.next(rows);}   // full: lay the whole house again
      for(let k=0;k<2;k++)for(let d=0,j=0;d<6;d++){
        if(!(kinds[k]>>d&1))continue;
        const had=directory[2*i+k],other=directory[2*i+1-k];
        const from=!known?NONE:had>>>20>>d&1?(had&0xfffff)+bits(had>>>20&(1<<d)-1):other>>>20>>d&1?NOW:NONE;
        data.push(i|d<<21|k<<24|(what===FIXTURES&&known?1<<25:0),from,run[k]+j++,0);n++;
      }
      this.solved[i]=1;this.drafts?.push(i);
    }
    this.left=queue.length-this.cursor;
    if(!n&&!moved.length)return null;
    const height=Math.max(1,Math.ceil(n/ACROSS[LARGE])),jobs=new Uint32Array(4*ACROSS[LARGE]*height).fill(NONE);jobs.set(data.map(v=>v>>>0));
    if(!this.fresh||this.fresh.height<height){this.fresh?.dispose();this.stale?.dispose();this.fresh=ContactCache.target(WIDE,height);this.stale=ContactCache.target(WIDE,height);}
    this.jobs?.dispose();this.jobs=ContactCache.integer(jobs,ACROSS[LARGE],height,THREE.RGBAIntegerFormat,'RGBA32UI');
    this.before.uniforms.jobs.value=this.jobs;this.before.uniforms.fresh.value=this.fresh.texture;this.place.uniforms.stale.value=this.stale.texture;
    return {n,height,row:0,moved,near,seen,start:0};
  }
  // Everything in sight at once, with an eighth of the rays: the page is still loading. Those bricks
  // are solved again in full once it is open (refine).
  draft(gaze){
    const u=this.material.uniforms,redo=this.redo||(this.redo=[]);this.drafts=redo;
    u.rays.value=RAYS/8;u.aims.value=LIGHT_RAYS/16;
    this.sort(gaze);
    while(this.busy){this.step(40,true);this.renderer.getContext().flush();}
    u.rays.value=RAYS;u.aims.value=LIGHT_RAYS/4;this.drafts=null;
  }
  refine(){for(const i of this.redo||[])this.pending[i]=ALL;this.redo=null;this.sort();}
  // Solves up to `ms` of GPU time, or moves the fade on. `direct`: nobody is looking yet.
  step(ms,direct=false){
    if(!this.words)return false;
    if(!this.chunk){
      if(!this.seeing(direct))return true;
      if(this.lights&&this.cursor>=this.queue.length)this.applyLights();
      if(this.cursor>=this.queue.length){
        if(this.fresh?.height>64){this.fresh.dispose();this.stale.dispose();this.fresh=this.stale=null;}
        return false;
      }
      if(this.cursor>=this.near&&Math.hypot(this.eye[0]-this.sortedAt[0],this.eye[2]-this.sortedAt[2])>1.5)this.sort();
      this.chunk=this.next(this.cursor<this.near&&!direct?CHUNK:64);
      if(!this.chunk)return this.left>0;
    }
    // On the move the GPU is for the picture: what is out of sight waits for a stop.
    if(!ms&&!this.chunk.near&&!direct)return true;
    const c=this.chunk,gl=this.renderer.getContext();
    if(this.fence){
      if(!direct&&gl.clientWaitSync(this.fence,0,0)===gl.TIMEOUT_EXPIRED)return true;
      gl.deleteSync(this.fence);this.fence=null;
    }
    if(c.row<c.height){
      const h=Math.min(c.height-c.row,Math.max(1,Math.round(ms*SPEED/WIDE)));
      this.draw(this.fresh,this.quad,this.material,[0,c.row,WIDE,h]);c.row+=h;
      if(!direct){this.fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();return true;}
      if(c.row<c.height)return true;
    }
    const now=performance.now();
    if(!c.start){
      c.start=now;this.tiles.geometry.instanceCount=c.n;
      this.draw(this.stale,this.quad,this.before,[0,0,WIDE,c.height]);
      let y0=Infinity,y1=-1;
      const old=c.moved.map(([at,entry])=>{const was=this.directory[at];this.directory[at]=entry;const y=Math.floor(at/2/ATLAS);y0=Math.min(y0,y);y1=Math.max(y1,y);return [at&1,was];});
      this.place.uniforms.t.value=direct||!c.near?1:0;   // only what is in sight fades
      if(c.n)this.draw(this.target,this.tiles,this.place);
      if(y1>=0)this.entries(y0,y1);
      for(const [k,was] of old)if(was>>>20)this.free[k][bits(was>>>20)].push(was&0xfffff);
    }else{
      this.place.uniforms.t.value=Math.min(1,(now-c.start)/FADE);if(c.n)this.draw(this.target,this.tiles,this.place);
    }
    if(c.near)this.version++;else this.quiet++;
    if(this.place.uniforms.t.value>=1)this.chunk=null;
    return true;
  }
  // Something close to the eye is still on its way; the rest of the house can wait.
  get busy(){return !!this.words&&(!!this.sight||this.cursor<this.near||!!this.chunk?.near);}
  get idle(){return !this.words||this.wait===null&&!this.sight&&!this.chunk&&this.cursor>=this.queue.length;}
  get fading(){return !!(this.chunk?.near&&this.chunk.start);}
  dispose(){
    this.forget();
    for(const t of [this.glimpse,this.target,this.fresh,this.stale,this.jobs,this.field,this.material,this.before,this.place,this.quad.geometry,this.tiles.geometry])t?.dispose();
    this.words=null;
  }
}
const SEEN=100;   // steps of 28 cm
function bits(m){let n=0;for(;m;m&=m-1)n++;return n;}
