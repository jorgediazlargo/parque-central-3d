import {Vector3} from './assets/three.module.js';

// Linear reflectance multipliers over the original maps. The first entry
// always uses the specified finish. Alternatives are previews for this visit.
const oak=[[1,1,1],[1.27,1.36,1.51],[.48,.395,.35]];
const stone=[[1,1,1],[1.04,1.085,1.16],[.73,.69,.65]];
const metal=[[1,1,1],[1.23,.87,.52],[.46,.47,.49]];
export const finishes={
  oakTint:{value:new Vector3(1,1,1)},stoneTint:{value:new Vector3(1,1,1)},
  alloyTint:{value:new Vector3(1,1,1)},stoneSheen:{value:0},alloyMix:{value:0}
};
export function finishOptions(changed){
  function apply(){
    const wood=document.getElementById('sampleOak').selectedIndex;
    const mineral=document.getElementById('sampleStone').selectedIndex;
    const alloy=document.getElementById('sampleMetal').selectedIndex;
    finishes.oakTint.value.fromArray(oak[wood]);
    finishes.stoneTint.value.fromArray(stone[mineral]);
    finishes.stoneSheen.value=[0,.16,.28][mineral];
    finishes.alloyTint.value.fromArray(metal[alloy]);
    finishes.alloyMix.value=alloy?1:0;
    changed();
  }
  const selects=document.querySelectorAll('#samples select');
  for(const s of selects)s.onchange=apply;
  document.getElementById('original').onclick=()=>{for(const s of selects)s.selectedIndex=0;apply();};
}
export const alloyShader=`
  // Fine drawn lines in the plane of the metal. Fade below pixel size.
  if(metalnessFactor>.49 && roughnessFactor>.205){
    vec3 nBrush=abs(inverseTransformDirection(normal,viewMatrix));
    float lineCoord=(nBrush.y>.72?lpWorld.z:lpWorld.y)*1210.;
    float brushFade=1.-smoothstep(.21,1.36,fwidth(lineCoord));
    float brushWave=sin(lineCoord*6.283+sin(lineCoord*1.65))*.6+.4*sin(lineCoord*2.18);
    float brush=brushWave*brushFade;
    float valueMetal=dot(diffuseColor.rgb,vec3(.25,.65,.1));
    vec3 neutralMetal=vec3(max(.16,valueMetal));
    diffuseColor.rgb=mix(diffuseColor.rgb,neutralMetal*alloyTint,alloyMix)*(.998+.048*brush);
    roughnessFactor=clamp(roughnessFactor+.075*brush+.014*sin(.031*lineCoord),.17,.9);
  }`;
