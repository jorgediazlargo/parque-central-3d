import * as T from './assets/three.module.js';
import atlas from './assets/casa-circuitos.json?v=1297053b62' with {type:'json'};

// One texture in the desktop UV bake only. Do not stall the tour on a failed download.
export async function houseMaps(){
  if(!globalThis.DecompressionStream)return null;
  try{
    const response=await fetch('./assets/casa-circuitos.bin.gz?v=6e6f8b1f4b',{signal:AbortSignal.timeout(12000)});
    if(!response.ok)return null;
    const raw=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if(raw.byteLength!==atlas.width*atlas.height)return null;
    const t=new T.DataTexture(new Uint8Array(raw),atlas.width,atlas.height,T.RedFormat);
    t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;
    t.onUpdate=()=>queueMicrotask(()=>{t.image.data=new Uint8Array(0);});   // it lives on the GPU from then on
    return t;
  }catch{return null;}
}

// Most tiles do not overlap. Test one box per group, sample only enabled
// circuits, and add in linear irradiance, never in log space.
const groups=new Map();
for(const [id,x,z,w,h,u,v] of atlas.tiles){
  const key=[x,z,w,h].join(',');
  if(!groups.has(key))groups.set(key,{x,z,w,h,tiles:[]});
  groups.get(key).tiles.push({id,u,v});
}
const code=[...groups.values()].map(({x,z,w,h,tiles})=>{
  const sky=tiles[0].id===-2;
  return `if(${sky?'!':''}electric){
    vec2 uv=px-vec2(${x}.,${z}.);
    vec2 edge=min(uv,vec2(${w}.,${h}.)-uv);
    float d=min(edge.x,edge.y);
    if(d>1.){
      if(!floorFace)uv.y+=${h}.;
      float taper=smoothstep(1.,10.,d);
      ${tiles.map(({id,u,v})=>{
        const power=sky?'1.':`housePower[${id}]`;
        return `if(${power}>0.){
          float r=textureLod(houseMapsTex,(uv+vec2(${u}.,${v}.))/vec2(${atlas.width}.,${atlas.height}.),0.).r;
          target+=${power}*taper*(exp2(7.*r)-1.);
          weight=max(weight,taper);
        }`;
      }).join('\n')}
    }
  }`;
}).join('\n');

export const housePass=`
uniform sampler2D houseMapsTex;
uniform float housePower[32];
uniform bool houseAvailable;
vec3 houseLight(vec3 p,vec3 n,vec3 e){
  if(!houseAvailable||abs(n.y)<.99||liveMask!=15)return e;
  bool floorFace=n.y>0.;
  if(floorFace?abs(p.y)>.025:(p.y<2.10||p.y>2.66))return e;
  vec2 px=(p.xz+vec2(0.,10.))*${atlas.ppm}.;
  bool electric=liveLamps>.5;
  float target=0.,weight=0.;
  ${code}
  // A black reference in a closed room must not erase a newly opened door's spill.
  float y=dot(e,vec3(.2126,.7152,.0722));
  float support=weight*smoothstep(.002,.045,target);
  float gain=clamp(target/max(.015,y),.32,2.4);
  return e*mix(1.,gain,support*(electric?.54:.38));
}`;
