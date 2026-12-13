import {skyUV} from './parc-sky.mjs?v=18d06a2acf';
import * as T from './assets/three.module.js';

// This sun is a cinematic exposure, deliberately independent of the astronomical simulator.
// sol.bin contains two stacked volumes (diffuse DC and normalized first moment).
export const solar = {skyScale:{value:1},cloudTime:{value:0},cloudNight:{value:0},seasonSun:{value:0},samplePhase:{value:0},lampsOn:{value:1},sunBounce:{value:null}, golden:{value:0}, shadeDrawn:{value:0}};
export async function indirect(){
  const r=await fetch('./assets/sol.bin?v=6602e71d5b');
  if(!r.ok)throw Error('Falta el volumen de rebotes solares');
  const bytes=new Uint16Array(await r.arrayBuffer());
  if(bytes.length!==96*14*112*4)throw Error('Volumen solar incompleto');
  const tex=new T.Data3DTexture(bytes,96,14,112);
  tex.format=T.RGBAFormat;tex.type=T.HalfFloatType;tex.unpackAlignment=1;
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
  solar.sunBounce.value=tex;
}
export function sunCamera(sun,mobile){
  sun.target.position.set(9.3,1,-5.7);
  sun.position.copy(sun.target.position).addScaledVector(new T.Vector3(.54,.295,-1),24);
  sun.shadow.mapSize.set(mobile?2048:4096,mobile?1024:2048);
  Object.assign(sun.shadow.camera,{left:-11.5,right:11.5,top:5.75,bottom:-5.75,near:12,far:44});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.009;sun.shadow.bias=-.00015;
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
const veil=`float voile(vec3 p){
  float x=p.x+.54*(p.z+8.39);
  float k=smoothstep(0.,1.,1.-shadeDrawn);
  float d=min(min(abs(x-6.605)-.472*k, abs(x-8.922)-1.125*k),abs(x-11.4075)-.6305*k);
  float spread=.026+.014*abs(p.z+8.39);
  float tissue=.775+.067*cos(x*54.+1.2*sin(x*12.))*exp(-.27*abs(p.z+8.39));
  return 1.-tissue*step(-8.39,p.z)*smoothstep(5.1,5.4,x)*(1.-smoothstep(12.7,13.,x))*smoothstep(-spread,spread,d);
}`;
export const bouncePars=`
uniform float golden,shadeDrawn,lampsOn,seasonSun;
// The artistic atlas is unused by the solar study. Keep its sampler out of
// live materials, particularly on devices with 16 fragment texture units.
#ifndef LIVE_LIGHT
uniform highp sampler3D sunBounce;
vec3 bounced(vec3 p,vec3 n){
  vec3 b=vec3(.5)/vec3(96.,14.,56.);
  vec3 uv=clamp((p+n*.115-vec3(0.,0.,-11.2))/vec3(19.2,2.8,11.2),b,1.-b);
  uv.z*=.5;
  vec3 energy=texture(sunBounce,uv).rgb;
  vec3 dir=texture(sunBounce,uv+vec3(0,0,.5)).rgb;
  return energy*max(.08,1.+dot(dir,n));
}
${veil}
#endif
`;
export const bounceLight=`
#ifndef LIVE_LIGHT
  if(golden>.0){
    float cloth=voile(lpWorld);
    reflectedLight.directDiffuse*=cloth;
    reflectedLight.directSpecular*=cloth;
    float interior=smoothstep(-8.65,-8.32,lpWorld.z);
    float openLight=smoothstep(.03,1.95,dot(iblIrradiance,vec3(.2126,.7152,.0722)));
    vec3 fill=mix(vec3(.122,.158,.226),vec3(.62,.67,.76),smoothstep(-5.1,-2.,lpWorld.z));
    #if defined(SURFACE_GI) && defined(SOFA_LINEN)
      // Retain more diffuse sky on exposed faces looking away from the
      // terrace. The cosine-weighted bake already accounts for orientation.
      float away=smoothstep(.15,.95,lpNormalW.z)*smoothstep(.42,.92,localGI.a);
      fill=mix(fill,max(fill,vec3(.295,.36,.46)),away);
    #endif
    iblIrradiance*=mix(fill,vec3(.48,.58,.72),1.-interior);
    radiance*=mix(1.,mix(.4,.82,openLight),interior*roughnessFactor);
    vec3 bouncedSun=bounced(lpWorld,lpNormalW)*mix(.19,1.,openLight);
    #ifdef SURFACE_GI
      float clearance=clamp(localGI.a,0.,1.);
      iblIrradiance*=mix(.32,1.,clearance);
      radiance*=mix(.1,1.,clearance);
      bouncedSun=mix(bouncedSun*clearance,localGI.rgb,.79);
    #endif
    iblIrradiance+=1.25*PI*bouncedSun*mix(.57,.94,cloth)*golden;
  }
#endif
`;

// One shadow tap per jittered step. Reuse the AO half-resolution bilateral passes
// for the integral, so light shafts stop at the silhouette in the resolved depth.
export const air=`
#include <packing>
uniform mat4 sunVP,eyeToWorld;
uniform sampler2D sunDepth;
uniform float haze,shadeDrawn;
${veil}
float shaft(vec3 p,float jitter){
  if(haze<=0.)return 0.;
  vec3 ray=mat3(eyeToWorld)*normalize(p),start=eyeToWorld[3].xyz;
  float len=min(length(p),13.);
  vec3 origin=(sunVP*vec4(start,1.)).xyz,dir=(sunVP*vec4(ray,0.)).xyz;
  float lit=0.;
  for(int j=0;j<28;j++){
    float s=(float(j)+jitter)*(len/28.);
    vec3 q=origin+dir*s,world=start+ray*s;
    if(world.z < -10.86 || world.y<0. || world.y>2.56 || world.x<0. || world.x>18.6)continue;
    float depth=unpackRGBAToDepth(texture2D(sunDepth,q.xy));
    // Do not integrate the air of the terrace as if it were in the room.
    float facade=mix(-9.57,-8.52,smoothstep(5.42,5.55,world.x)*(1.-smoothstep(13.,13.10,world.x)));
    float interior=smoothstep(facade-.06,facade+.16,world.z);
    float fabric=mix(.14,1.,voile(world));
    lit+=step(q.z,depth)*interior*fabric;
  }
  float phase=pow(max(0.,dot(ray,normalize(vec3(.54,.295,-1.)))),5.);
  // Limit forward scattering on long, backlit views. Exponential
  // attenuation keeps the mullions legible even near the solar disc.
  float opticalDepth=(.021+.084*phase)*lit*(len/28.);
  return haze*(1.-exp(-opticalDepth));
}
`;

// First estimate blocker distance in metres, then integrate the solar disc.
// A screen-space interleaved rotation decorrelates the small Poisson kernel.
export const diskFilter=`
uniform float samplePhase;
float solarDisk(sampler2D depths, vec2 size, float strength, float bias, float radius, vec4 sc){
  vec3 q=sc.xyz/sc.w;
  q.z+=bias;
  if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return 1.;
  vec2 texel=1./size;
  float dz=0.,count=0.;
  float angle=6.283185*fract(samplePhase+52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec2 d=vec2(cos(angle),sin(angle));
  mat2 spin=mat2(-.73737,.67549,-.67549,-.73737);
  for(int i=0;i<6;i++){
    float delta=q.z-unpackRGBAToDepth(texture2D(depths,q.xy+d*(.003*float(i))*vec2(.5,1.)));
    if(delta>.0015){dz+=delta;count+=1.;}
    d=spin*d;
  }
  float penumbra=clamp(32.*dz/max(count,1.)*.007,0.,.042);
  vec2 r=texel*1.12+penumbra/vec2(23.,11.5);
  float result=0.;
  for(int i=0;i<18;i++){
    float dist=sqrt((float(i)+.5)/18.);
    float test=unpackRGBAToDepth(texture2D(depths,q.xy+d*r*dist));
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

// Scattering in the forward direction. The real photo is SDR, so reconstruct
// the solar aureole before metering and bloom. No screen-space light sprite.
export function atmosphere(material,panorama=null){
  material.onBeforeCompile=s=>{
    s.uniforms.golden=solar.golden;
    s.uniforms.cloudTime=solar.cloudTime;
    s.uniforms.cloudNight=solar.cloudNight;
    if(panorama)s.uniforms.skyline=panorama;
    // Translation-free dome, also visible to the short-range reflection cameras.
    s.vertexShader='varying vec3 skyDir;\n'+s.vertexShader.replace('#include <project_vertex>',`
      skyDir=mat3(modelMatrix)*transformed;
      vec4 mvPosition=vec4(mat3(viewMatrix)*skyDir,1.);
      gl_Position=(projectionMatrix*mvPosition).xyww;`);
    s.fragmentShader=skyUV+cloudLayer+'varying vec3 skyDir; uniform float golden;\n'+(panorama?'uniform sampler2D skyline;\n':'')+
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
        if(golden>.5){
          float h=max(0.,dot(look,normalize(vec3(.54,.295,-1.))));
          float d=1.-h;
          float sun=exp(-d*25.)*.85+exp(-d*360.)*6.+exp(-d*28000.)*110.;
          float above=smoothstep(.001,.065,look.y);
          vec3 warmBand=mix(vec3(1.23,.77,.59),vec3(.39,.58,.89),smoothstep(.04,.44,look.y));
          outgoingLight*=mix(lateLight(look),warmBand,above);
          outgoingLight+=above*vec3(1.8,.61,.18)*exp(-look.y*5.);
          outgoingLight+=vec3(1.,.61,.28)*sun;
        }
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>panorama?'cityDome':'realCity';
}

// A sparse, deterministic cloud of airborne fibres. Only motes inside
// the actual shafts, in front of opaque surfaces, are visible.
export function motes(scene,sun,camera){
  let seed=127;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const a=new Float32Array(4000*3);
  for(let i=0;i<a.length;i+=3){a[i]=rand()*18.5;a[i+1]=rand()*2.38;a[i+2]=-9.28+rand()*5.65;}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(a,3));
  const uniforms={t:{value:0},shadow:{value:null},vp:{value:sun.shadow.matrix},shadeDrawn:solar.shadeDrawn};
  const m=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      #include <common>
      #include <packing>
      uniform float t,shadeDrawn;uniform mat4 vp;uniform sampler2D shadow;
      varying float glow;
      void main(){
        float phase=position.x*37.+position.z*21.;
        vec3 p=position+.065*vec3(sin(phase+t*.38),cos(phase+t*.49),sin(phase*.7+t*.2));
        vec4 v=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        vec3 q=(vp*vec4(p,1.)).xyz;
        float visible=step(q.z,unpackRGBAToDepth(textureLod(shadow,q.xy,0.)));
        float len=length(v.xyz);
        gl_PointSize=clamp(5./max(.4,len),1.25,4.);
        glow=visible*smoothstep(.35,1.3,len)*(1.-smoothstep(3.,7.,len))*(.36+.32*sin(phase+t*.65))*(1.-shadeDrawn*.8);
      }`,
    fragmentShader:`varying float glow;
      void main(){vec2 uv=gl_PointCoord*2.-1.;gl_FragColor=vec4(1.,.81,.58,glow*exp(-dot(uv,uv)*3.5));}`});
  const cloud=new T.Points(g,m);cloud.visible=false;cloud.layers.set(4);camera.layers.enable(4);
  cloud.frustumCulled=false;scene.add(cloud);
  return t=>{uniforms.t.value=t;uniforms.shadow.value=sun.shadow.map?.texture;
    cloud.visible=!!(solar.golden.value&&uniforms.shadow.value);};
}
