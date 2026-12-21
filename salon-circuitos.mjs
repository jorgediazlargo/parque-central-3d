import * as T from './assets/three.module.js';

// Only used by the desktop UV bake. The visitor's materials need no new samplers.
export async function salonMaps(){
  if(!globalThis.DecompressionStream)return null;
  try{
    const response=await fetch('./assets/salon-circuitos.bin.gz?v=ea6a8f969e');
    if(!response.ok)return null;
    const raw=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const count=384*480;
    if(raw.byteLength!==count*5)return null;
    function plane(offset,format){
      const t=new T.DataTexture(new Uint8Array(raw,offset,offset?count:4*count),384,480,format);
      t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;
      return t;
    }
    return {lamps:plane(0,T.RGBAFormat),sky:plane(4*count,T.RedFormat)};
  }catch{return null;} // The dynamic solver remains usable offline.
}

export const salonPass=`
uniform sampler2D salonBanks,salonSky;
uniform vec4 salonPower;
uniform bool salonAvailable;
// Apply the static reference only to the same horizontal receiving surfaces.
// Keep directional colour, visibility, moving shadows and spill from other rooms.
vec3 salonLight(vec3 p,vec3 n,vec3 e){
  if(!salonAvailable||abs(n.y)<.99||liveMask!=15)return e;
  bool floorFace=n.y>0.;
  if(floorFace?abs(p.y)>.025:(p.y<2.25||p.y>2.66))return e;
  vec2 q=(p.xz-vec2(5.,-8.75))/vec2(8.,5.);
  vec2 edge=min(q,1.-q)*vec2(8.,5.);
  float w=smoothstep(.06,.43,min(edge.x,edge.y));
  if(w<=0.)return e;
  q.y=.5*(q.y+(floorFace?0.:1.));
  float target;
  if(liveLamps>.5){
    if(dot(salonPower,vec4(1.))<.001)return e;
    target=dot(exp2(7.*textureLod(salonBanks,q,0.).rgba)-1.,salonPower);
  }else{
    target=exp2(7.*textureLod(salonSky,q,0.).r)-1.;
  }
  float y=dot(e,vec3(.2126,.7152,.0722));
  // Cap both directions. Never illuminate a texel occluded in the current scene.
  float gain=clamp(target/max(.015,y),.32,2.4);
  return e*mix(1.,gain,w*(liveLamps>.5?.54:.38));
}`;
