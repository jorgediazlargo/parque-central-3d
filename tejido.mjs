import {highDetail} from './materiales.mjs?v=44842e3346';
// Centimetres on the bolt, independent of vertex density, canvas size or field of view.
const rolls={
  sabana:['./assets/textures/sabana-pc.webp?v=bb66ada955','./assets/textures/sabana-pc-normal.webp?v=0ca6881ef1',.17,.837,.74,.36],
  tapiz:['./assets/textures/tapiz-pc.webp?v=1e5a38e3cd','./assets/textures/tapiz-pc-normal.webp?v=0777b95bf6',.25,highDetail?.5:.846,1.28,.65],
  manta:['./assets/textures/manta-pc.webp?v=93ebc6ff22','./assets/textures/manta-pc-normal.webp?v=b750edad39',.34,.686,1.13,.77]
};
import {prefetchImage} from './images.mjs?v=6ea8decb58';
export function preloadRolls(){
  for(const [color,normal] of Object.values(rolls)){prefetchImage(color);prefetchImage(normal);}
}
const cache=new Map();
export async function tejido(ctx,material,tipo='sabana',metrosPorUV=1,ajuste={}){
  const [colorPath,normalPath,width,average,contrast,depth]=rolls[tipo];
  const {strength=contrast,relief=depth}=ajuste;
  const id=tipo+'-'+metrosPorUV;
  if(!cache.has(id))cache.set(id,Promise.all([colorPath,normalPath].map(async url=>{
    const t=await ctx.loadTexture(url,{srgb:false});
    t.repeat.setScalar(metrosPorUV/width);t.wrapS=t.wrapT=ctx.THREE.MirroredRepeatWrapping;
    t.anisotropy=Math.min(12,ctx.renderer.capabilities.getMaxAnisotropy());
    return t;
  })));
  const [map,normalMap]=await cache.get(id);
  const m=ctx.cloneMaterial(material);
  m.map=map;m.normalMap=normalMap;m.normalScale.setScalar(relief);m.roughness=.92;
  const old=m.onBeforeCompile,key=m.customProgramCacheKey();
  m.onBeforeCompile=function(sh,r){
    // Separate the neutral yarn variation from the interior designer's base colour.
    // Replace the default map stage before any room-specific shader is injected.
    sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`
      vec3 threadColor=texture2D(map,vMapUv).rgb;
      float yarn=dot(threadColor,vec3(.2126,.7152,.0722));
      float reliefGain=clamp(1.+(yarn-${average.toFixed(3)})*${(strength*1.65).toFixed(3)},.25,1.65);
      diffuseColor.rgb*=reliefGain*(1.+.11*(threadColor-yarn));`);
    // Use the same filtered thread sample for colour and fibre response.
    sh.fragmentShader=sh.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor-.18*(reliefGain-1.),.78,1.);`);
    old.call(this,sh,r);
  };
  m.customProgramCacheKey=()=>key+'-pc-roll-'+id+'-'+strength;
  return m;
}
