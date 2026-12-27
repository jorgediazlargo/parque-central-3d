// Lime plaster from a small piece of its photograph. The wall needs 4096 texels per 1.28 m tile, but
// plaster has no figure to remember: any arrangement of its grain is the same plaster. So the visit
// downloads a 1024 px piece (0.9 MB instead of 8) and the GPU lays the full tile once, at load, by
// blending three random cuts of it at each point (Heitz and Neyret 2018, "High-Performance By-Example
// Noise"): the piece is stored as normal deviates, which keeps contrast and histogram through the blend.
// Colour and relief take the same cuts, so pores and their shadows stay together. The tile repeats.
import * as THREE from './assets/three.module.js';
import {imageTexture,loadImageTexture} from './images.mjs?v=17817cf51a';
const CELLS=14;   // cuts per side of the tile, even
const LUT=[62,63,63,64,65,65,66,66,68,68,68,69,69,70,70,71,72,72,73,73,75,75,75,76,76,77,77,78,79,79,80,80,81,81,83,83,84,84,85,85,86,86,87,87,88,88,90,90,91,91,92,92,93,93,94,94,95,95,97,97,98,98,99,99,100,100,101,101,102,102,102,104,104,105,105,106,106,107,107,108,108,108,109,109,111,111,111,112,112,113,113,113,114,114,115,115,116,116,116,118,118,118,119,119,119,120,120,121,121,121,122,122,123,123,123,125,125,125,126,126,126,127,127,127,128,128,128,129,129,129,130,130,130,132,132,132,133,133,133,134,134,134,135,135,135,136,136,136,137,137,137,139,139,139,140,140,140,141,141,141,142,142,142,143,143,143,144,144,144,146,146,146,146,147,147,147,148,148,148,149,149,149,150,150,150,151,151,151,153,153,153,154,154,154,155,155,155,156,156,156,157,157,157,158,158,158,160,160,160,161,161,161,162,162,162,163,163,163,164,164,164,165,165,165,166,166,166,168,168,168,169,169,169,170,170,170,171,171,171,172,172,172,173,173,173,175,175,175,176,176,176,176,177,177,177,178];
const FS=`
uniform sampler2D piece;uniform float lut[64];uniform bool relief;uniform float tile;varying vec2 vUv;
vec2 hash(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
// Corners that meet again across the edge of the tile are the same corner.
vec2 cut(vec2 v){float k=floor(v.y/${CELLS}.);return hash(vec2(mod(v.x+k*${CELLS/2}.,${CELLS}.),v.y-k*${CELLS}.)+17.);}
void main(){
  vec2 s=vec2(vUv.x-vUv.y*.5,vUv.y)*${CELLS}.,i=floor(s),f=s-i;float z=1.-f.x-f.y;
  bool low=z>0.;vec3 w=low?vec3(z,f.y,f.x):vec3(-z,1.-f.y,1.-f.x);
  vec2 a=low?i:i+1.,b=low?i+vec2(0,1):i+vec2(1,0),c=low?i+vec2(1,0):i+vec2(0,1);
  w*=w;w/=length(w);
  vec2 at=vUv*tile;
  vec4 g=w.x*(textureLod(piece,at+cut(a),0.)-.5)+w.y*(textureLod(piece,at+cut(b),0.)-.5)+w.z*(textureLod(piece,at+cut(c),0.)-.5);
  if(relief){vec2 n=g.xy/3.;gl_FragColor=vec4(n+vec2(.508),sqrt(max(0.,1.-4.*dot(n,n)))*.5+.5,1.);return;}
  float x=clamp((g.r+.5)*63.,0.,63.),k=min(floor(x),62.);
  gl_FragColor=vec4(vec3(mix(lut[int(k)],lut[int(k)+1],x-k)),1.);
}`;
function lay(renderer,press,piece,size,tile,relief,anisotropy){
  const target=new THREE.WebGLRenderTarget(size,size,{depthBuffer:false,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter,magFilter:THREE.LinearFilter,wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping,anisotropy});
  const lut=Array.from({length:64},(_,i)=>{const x=i/63*255,k=Math.min(254,Math.floor(x));return (LUT[k]+(LUT[k+1]-LUT[k])*(x-k))/255;});
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:{piece:{value:piece},lut:{value:lut},relief:{value:relief},tile:{value:tile}},depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:FS}));
  quad.frustumCulled=false;
  const prior=renderer.getRenderTarget(),scene=new THREE.Scene();scene.add(quad);
  renderer.setRenderTarget(target);renderer.render(scene,new THREE.Camera());renderer.setRenderTarget(prior);
  quad.geometry.dispose();quad.material.dispose();
  if(!press)return target.texture;
  const out=press.comprimir(renderer.properties.get(target.texture).__webglTexture,size,size,{anisotropy});
  renderer.resetState();target.dispose();
  const t=new THREE.ExternalTexture(out);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=anisotropy;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=false;t.flipY=false;return t;
}
export const limePieces=()=>Promise.all(['cal-trozo','cal-relieve-trozo'].map(n=>loadImageTexture(`./assets/visita/${n}.webp?v=1`)));
// press: the compressor of compresor.mjs, or null where the GPU has none.
export function layLime(renderer,press,[grain,relief],anisotropy){
  for(const t of [grain,relief]){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;}
  const maps=[lay(renderer,press,grain,4096,4,false,anisotropy),lay(renderer,press,relief,2048,4,true,anisotropy)];
  for(const t of [grain,relief])t.dispose();
  return maps;
}
