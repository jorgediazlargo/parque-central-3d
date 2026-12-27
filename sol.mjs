import {skyUV} from './parc-sky.mjs?v=18d06a2acf';
import * as T from './assets/three.module.js';

// Legacy material uniforms stay neutral under seasonal lighting.
export const solar = {skyScale:{value:1},cloudTime:{value:0},cloudNight:{value:0},seasonSun:{value:0},surfaceBias:{value:0},samplePhase:{value:0},lampsOn:{value:1},golden:{value:0}, shadeDrawn:{value:0}};
// World direction towards the sun. The facade's direct-light switch only
// controls the interior, since a viewer outside can look in any direction.
export const skySunDirection={value:new T.Vector3(0,-1,0)};
export function sunCamera(sun,mobile){
  sun.target.position.set(9.3,1,-5.7);
  sun.position.copy(sun.target.position).addScaledVector(new T.Vector3(.54,.295,-1),24);
  sun.shadow.mapSize.set(mobile?2048:4096,mobile?1024:2048);
  Object.assign(sun.shadow.camera,{left:-11.5,right:11.5,top:5.75,bottom:-5.75,near:12,far:44});
  sun.shadow.camera.updateProjectionMatrix();
  // The shaders read the depth buffer itself (16 bits: 1 mm), not a copy packed in a colour texture,
  // which stays as small as a target allows. sunShadow() gives it its size when there is sun.
  sun.shadow.map??=new T.WebGLRenderTarget(4,4,{format:T.RedFormat,depthTexture:new T.DepthTexture(4,4,T.UnsignedShortType),minFilter:T.NearestFilter,magFilter:T.NearestFilter});
  sun.shadow.normalBias=.009;sun.shadow.bias=-.00015;
}
export function sunShadow(sun,lit){
  const s=sun.shadow,m=s.mapSize;s.intensity=lit?1:0;s.autoUpdate=lit;
  if(lit)s.map.setSize(m.x,m.y);else s.map.setSize(4,4);
}
export function prepareCasters(scene){
  scene.traverse(o=>{
    if(!o.isMesh||o.isReflector||o.isSkinnedMesh)return;
    const mats=[o.material].flat();
    if(!mats.some(m=>m.userData.bakedLit||m.userData.runtimeLit))return;
    o.receiveShadow=true;
    o.castShadow=!mats.some(m=>m.transparent||m.userData.translucency||m.opacity<.95);
    // Closed meshes and the single-sided terrace soffit both need to block the beam.
    if(o.castShadow)for(const m of mats)m.shadowSide=T.DoubleSide;
  });
}
T.ShaderChunk.shadowmap_pars_fragment=T.ShaderChunk.shadowmap_pars_fragment.replace('unpackRGBAToDepth( texture2D( depths, uv ) )','texture2D( depths, uv ).r');
export const bouncePars='uniform float golden,shadeDrawn,lampsOn,seasonSun;\n';

// First estimate blocker distance in metres, then integrate the solar disc.
// A screen-space interleaved rotation decorrelates the small Poisson kernel.
// Clear glass only takes the glint: four taps of the edge.
export const diskFilter=`
uniform float samplePhase;
float solarGlint(sampler2D depths, vec2 size, float strength, float bias, float radius, vec4 sc){
  if(strength<=0.)return 1.;
  vec3 q=sc.xyz/sc.w;
  q.z+=bias;
  if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return 1.;
  vec2 r=1.12/size;
  float result=0.;
  for(int i=0;i<4;i++)result+=step(q.z,texture2D(depths,q.xy+r*(vec2(float(i&1),float(i>>1))-.5)).r);
  return mix(1.,result*.25,strength);
}
float solarDisk(sampler2D depths, vec2 size, float strength, float bias, float radius, vec4 sc){
  if(strength<=0.)return 1.;   // no sun on this side of the house: its colour is 0
  vec3 q=sc.xyz/sc.w;
  q.z+=bias;
  if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return 1.;
  vec2 texel=1./size;
  float dz=0.,count=0.;
  float angle=6.283185*fract(samplePhase+52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec2 d=vec2(cos(angle),sin(angle));
  mat2 spin=mat2(-.73737,.67549,-.67549,-.73737);
  for(int i=0;i<6;i++){
    float delta=q.z-texture2D(depths,q.xy+d*(.003*float(i))*vec2(.5,1.)).r;
    if(delta>.0015){dz+=delta;count+=1.;}
    d=spin*d;
  }
  float penumbra=clamp(32.*dz/max(count,1.)*.007,0.,.042);
  vec2 r=texel*1.12+penumbra/vec2(23.,11.5);
  float result=0.;
  for(int i=0;i<18;i++){
    float dist=sqrt((float(i)+.5)/18.);
    float test=texture2D(depths,q.xy+d*r*dist).r;
    result+=step(q.z-penumbra*dist*.055,test);
    d=spin*d;
  }
  return mix(1.,result/18.,strength);
}
`;

// A high sheet of thin, wind-sheared cloud. Sample by direction so the
// photograph and continuation dome agree at the seam. Never attenuate the
// actual sun, affect its visibility test or paint over the city silhouette.
const cloudLayer=`
uniform float cloudTime,cloudNight;
float cloudHash(vec2 q){
  vec3 p=fract(q.xyx*vec3(.1031,.103,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float cloudValue(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(cloudHash(i),cloudHash(i+vec2(1.,0.)),f.x),
             mix(cloudHash(i+vec2(0.,1.)),cloudHash(i+vec2(1.)),f.x),f.y);
}
float cirrus(vec3 dir){
  vec2 p=dir.xz*vec2(2.5,4.2)/(.16+dir.y);
  p+=vec2(.019,.004)*cloudTime;
  mat2 spin=mat2(1.76,-1.12,1.12,1.76);
  float mask=cloudValue(p)*.54;
  p=spin*p+vec2(4.,2.);
  mask+=cloudValue(p)*.26;
  p=spin*p+vec2(7.,19.);
  mask+=cloudValue(p)*.13+.07*cloudValue(spin*p);
  return smoothstep(.44,.8,mask)*smoothstep(.055,.23,dir.y);
}
`;

// The dome sits at far depth. Foreground geometry clips the disc and
// aureole per pixel, including a partial sunrise over the opposite roof.
const sunlight=`
uniform vec3 skySunDirection;
vec3 sunRadiance(vec3 look){
  // Chord length for a mean angular radius of 0.266 degrees.
  float r=length(look-skySunDirection)/.00465;
  float aa=clamp(.5*fwidth(r),.001,1.);
  if(cloudNight>.5 || skySunDirection.y<=0. || look.y<=0.)return vec3(0.);
  float disc=1.-smoothstep(1.-aa,1.+aa,r);
  float haze=6./(1.+r*r*.28)+.82*exp(-r*.049);
  vec3 tint=mix(vec3(1.,.38,.12),vec3(1.,.94,.83),smoothstep(0.,.55,skySunDirection.y));
  return tint*(disc*76.+haze);
}
`;
export function atmosphere(material,panorama=null){
  material.onBeforeCompile=s=>{
    s.uniforms.skySunDirection=skySunDirection;
    s.uniforms.cloudTime=solar.cloudTime;
    s.uniforms.cloudNight=solar.cloudNight;
    if(panorama)s.uniforms.skyline=panorama;
    // Translation-free dome, also visible to the short-range reflection cameras.
    s.vertexShader='varying vec3 skyDir;\n'+s.vertexShader.replace('#include <project_vertex>',`
      skyDir=mat3(modelMatrix)*transformed;
      vec4 mvPosition=vec4(mat3(viewMatrix)*skyDir,1.);
      gl_Position=(projectionMatrix*mvPosition).xyww;`);
    s.fragmentShader=skyUV+cloudLayer+sunlight+'varying vec3 skyDir;\n'+(panorama?'uniform sampler2D skyline;\n':'')+
      s.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 look=normalize(skyDir);
        ${panorama?`
        float altitude=asin(clamp(look.y,-1.,1.));
        vec3 city=texture2D(skyline,cityUV(look)).rgb;
        outgoingLight=mix(outgoingLight,city*diffuse,1.-smoothstep(.325,.492,altitude));
        `:''}
        if(look.y>.055){
          float mist=cirrus(look);
          vec3 cloudLight=mix(vec3(.86,.90,.96),vec3(.075,.078,.115),cloudNight);
          outgoingLight=mix(outgoingLight,cloudLight*diffuse,mist*mix(.32,.44,cloudNight));
        }
        outgoingLight+=sunRadiance(look);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>panorama?'cityDome':'realCity';
}
