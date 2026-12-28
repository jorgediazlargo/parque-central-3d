import {writeSurface,transportPass} from './transporte.mjs?v=344ba87e6b';
import {alloyShader} from './acabados.mjs?v=42b27ab1ee';
import {skySunDirection,solar,bouncePars,diskFilter} from './sol.mjs?v=a8dae8e84e';
// Openings the sun can come in by (house.json shutters): x0, x1, z | sill, head. A point indoors whose
// line to the sun crosses none of them is in shadow: no need to look at the shadow map 24 times.
export const sunGates={at:{value:Array.from({length:8},()=>new THREE.Vector4(0,-1,-99,0))},y:{value:Array.from({length:8},()=>new THREE.Vector2())}};
const sunReaches=`
uniform vec3 sunDir;uniform vec4 sunGate[8];uniform vec2 sunGateY[8];
bool sunReaches(vec3 p){
  if(p.z<-8.6||p.z>.1||p.x<-.1||p.x>18.75||p.y<-.05||p.y>2.9)return true;
  if(sunDir.z>-1e-4)return false;
  for(int i=0;i<8;i++){
    vec3 q=p+sunDir*((sunGate[i].z-p.z)/sunDir.z);
    if(q.x>sunGate[i].x-.12&&q.x<sunGate[i].y+.12&&q.y>sunGateY[i].x-.12&&q.y<sunGateY[i].y+.12)return true;
  }
  return false;
}
`;
import * as THREE from './assets/three.module.js';

// Shared lighting for every surface of the house, baked or not.
//
// - Irradiance probes (house-probes.bin, baked by Cycles with the lightmaps): an
//   ambient cube every 30 x 40 x 30 cm. Runtime objects (doors, bedding, room props)
//   take their diffuse light from them instead of generic fill lights, so they sit
//   in the same light as the baked surfaces around them.
// - Reflection probes: one HDR cube capture per room, taken in the viewer itself
//   (real textures, baked light), prefiltered with PMREM and packed side by side in
//   one CubeUV atlas. Each fragment picks the room it faces and samples it with a
//   box (parallax) projection, so floors, wood, stone, glass and metal reflect the
//   room they are in and not a generic studio.
// - Baked irradiance is routed through three's image-based diffuse path, so the
//   Fresnel energy split, the multiscattering and the fabric sheen all see it.

export const ROOM_HEIGHT=2.5;

// Luz en tiempo real (tiempo-real.mjs, loaded only when the option is on): its GLSL and the
// hooks below enter the shaders only while `on`, behind the LIVE_LIGHT define of the
// materials it switches. Off, every shader is the baked one, character for character.
export const liveHooks={on:false,pars:''};
const LIVE_RUNTIME=`
      #ifdef LIVE_LIGHT
      {lpE*=mix(1.0,liveBakedGain(lpWorld,lpNormalW),lpCover);float liveW=liveWeight(lpWorld+lpNormalW*.1)*lpCover;if(liveW>0.0){
      // Every live receiver samples the incident radiance field. Legacy
      // vertex light is only a fallback in rooms outside its coverage.
      vec4 liveE4=liveObjectE(lpWorld,lpNormalW);
      liveResolved=liveW*liveE4.a;
      lpE=mix(lpE,liveE4.rgb*probeStrength,liveResolved);
      // As for baked surfaces, occlude the environment in deep shade.
      float envY=dot(iblIrradiance,vec3(.2126,.7152,.0722));
      float localY=dot(lpE,vec3(.2126,.7152,.0722));
      radiance*=mix(1.0,min(1.0,1.5*localY/max(envY,1e-4)),liveW);
      }}
      #endif`;
// Sheers (translucent) keep the baked probes, scaled with the live sky: lit through from
// behind, the distance field (which leaves them out) cannot shade them.
const LIVE_SHEER=`
      #ifdef LIVE_LIGHT
      lpE*=mix(1.0,liveSheer,liveWeight(lpWorld));
      #endif`;

// Raw float16 probe grid (day: info.file; night: house-light.json night.probes).
export async function fetchProbeData(file,version){
  const res=await fetch('./assets/'+file+'?v='+version,{cache:'no-cache'});
  if(!res.ok)throw Error('No se han podido descargar las sondas de luz.');
  return new Uint16Array(await res.arrayBuffer());
}
// The probe volume for the grid of `info`; its data (fetchProbeData) may come later.
export function probeVolume(info,data=null){
  const [nx,ny,nz]=info.dims;
  const tex=new THREE.Data3DTexture(data,nx,nz,6*ny);
  tex.type=THREE.HalfFloatType;tex.format=THREE.RGBAFormat;tex.minFilter=tex.magFilter=THREE.LinearFilter;
  tex.wrapS=tex.wrapT=tex.wrapR=THREE.ClampToEdgeWrapping;tex.unpackAlignment=1;tex.generateMipmaps=false;if(data)tex.needsUpdate=true;
  return {texture:tex,uniforms:{
    probeVolume:{value:tex},
    probeOrigin:{value:new THREE.Vector3(...info.origin)},
    probeStep:{value:new THREE.Vector3(...info.step)},
    probeDims:{value:new THREE.Vector3(nx,ny,nz)}
  }};
}

// Separate captures for the two halls so the back of a closed door never
// reflects the adjacent bedroom just because its box is nearest.
export const EXTRA_ROOMS=[{name:'Recibidor',box:[[13.36,-3.66],[15.05,0]]},{name:'Distribuidor dormitorios',box:[[15.05,-5.70],[16.84,-3.66]]}];
// Room boxes for the reflection probes: the plan rooms of house.json (minus the terrace).
export function probeRooms(data){
  return [...EXTRA_ROOMS,...data.rooms].filter(r=>r.name!=='Terraza').map(r=>{
    const [[x0,z0],[x1,z1]]=r.box;
    return {name:r.name,min:new THREE.Vector3(x0,0,z0),max:new THREE.Vector3(x1,ROOM_HEIGHT,z1),center:new THREE.Vector3((x0+x1)/2,1.35,(z0+z1)/2)};
  });
}

// Curtain pockets (scripts/light_layout.py, house.json lightLines): a concealed line
// just under the ceiling in front of the sheers, aimed down. The bake lights the room
// with it; the sheers themselves are not baked, so they take its irradiance here, in
// closed form for a Lambertian strip (the same light, units and colour as Cycles).
const MAX_POCKETS=8;
export function pocketUniforms(data){
  const lines=(data.lightLines||[]).filter(l=>l.kind==='pocket').slice(0,MAX_POCKETS);
  const pad=(list,v)=>[...list,...Array(MAX_POCKETS-list.length).fill(v)];
  return {
    pocketCount:{value:lines.length},
    // a.x, a.z, b.x, b.z | y, power per metre (W/m, as bake_house area()), lean x, lean z
    pocketA:{value:pad(lines.map(l=>new THREE.Vector4(l.a[0],l.a[1],l.b[0],l.b[1])),new THREE.Vector4())},
    pocketB:{value:pad(lines.map(l=>new THREE.Vector4(l.y,l.power*.30,l.toward[0],l.toward[1])),new THREE.Vector4())},
    pocketColor:{value:pad(lines.map(l=>new THREE.Vector3(...l.color)),new THREE.Vector3())}
  };
}

const MAX_ROOMS=16,CAPTURE_SIZE=128;
// Capture size per room: 256 px on a desktop GPU that holds the wider atlas (15 rooms ×
// 768 px), so satin oak, bronze, glass and the honed floor reflect the room crisply;
// 128 px on phones and small GPUs (a quarter of the memory and of the capture time).
export function captureSize(renderer,mobile){
  return !mobile&&renderer.capabilities.maxTextureSize>=16384?256:CAPTURE_SIZE;
}
export class ReflectionProbes{
  constructor(rooms,size=CAPTURE_SIZE){
    this.rooms=rooms.slice(0,MAX_ROOMS);this.size=size;
    const pad=(list,v)=>[...list,...Array(MAX_ROOMS-list.length).fill(v)];
    // On desktop, reserve two full-height tiles for polished stone and
    // brass. The remaining captures share two rows at their original size.
    const sharp=r=>size>=256&&['Cocina','Vestidor y baño'].includes(r.name);
    const big=this.rooms.filter(sharp).length,rows=big?2:1;
    const cols=big*2+Math.ceil((this.rooms.length-big)/rows);
    this.width=cols*3*size;this.height=rows*4*size;
    let a=0,b=0;
    this.tiles=this.rooms.map(r=>{
      const scale=sharp(r)?2:1;
      const col=scale===2?2*a++:big*2+Math.floor(b/rows),row=scale===2?0:(b++%rows);
      return new THREE.Vector4(col/cols,row/rows,scale/cols,scale/rows);
    });
    this.uniforms={
      reflArea:{value:pad(this.tiles,new THREE.Vector4(0,0,1,1))},
      reflCount:{value:this.rooms.length},
      reflMin:{value:pad(this.rooms.map(r=>r.min.clone()),new THREE.Vector3(1e5,1e5,1e5))},
      reflMax:{value:pad(this.rooms.map(r=>r.max.clone()),new THREE.Vector3(1e5,1e5,1e5))},
      reflCenter:{value:pad(this.rooms.map(r=>r.center.clone()),new THREE.Vector3())},
      reflEnabled:{value:0}
    };
    this.atlas=null;this.kits=new Map();
    // Black CubeUV environment as tall as the atlas (PMREM: 4 × the cube size, the only
    // part of the atlas that enters a program). The captures see it, with reflEnabled 0:
    // no reflection reaches them, as without an environment, but every material compiles
    // to the very program the tour draws with.
    const height=this.height;
    this.blank=new THREE.DataTexture(new Uint16Array(4*height),1,height,THREE.RGBAFormat,THREE.HalfFloatType);
    this.blank.mapping=THREE.CubeUVReflectionMapping;this.blank.needsUpdate=true;
  }
  // Compiles every program the captures and the tour draw with, in parallel where the
  // browser can (KHR_parallel_shader_compile): into an HDR target, as the composer and
  // the captures do, with a CubeUV environment.
  // wait false: only starts them (no polling), for a compile that overlaps other work.
  compile(renderer,scene,camera,target,{wait=true}={}){
    const prior=renderer.getRenderTarget(),environment=scene.environment;
    scene.environment=this.blank;renderer.setRenderTarget(target);
    const ready=wait?renderer.compileAsync(scene,camera):renderer.compile(scene,camera);
    renderer.setRenderTarget(prior);scene.environment=environment;
    return ready;
  }
  // Refresh a single tile in place during the tour. Full captures also build
  // the atlas used as scene.environment at startup and on mode changes.
  capture(renderer,scene,size=this.size,tile=null){
    // Interactive refreshes finish synchronously before the next scene draw.
    for(const _ of this.captureSteps(renderer,scene,size,tile)){}
    return this.atlas;
  }
  // The atlas of the opening state, captured once on a real GPU (scripts/hornear-arranque.mjs): the
  // visit starts with it instead of drawing 90 views of the house. An ordinary image, one byte per
  // channel in steps of 5 %: log2 of the radiance from 2^-9 to 2^9.
  restore(renderer,scene,image){
    if(image.width!==this.width||image.height!==this.height){image.close();return false;}
    const src=new THREE.Texture(image);src.flipY=false;src.generateMipmaps=false;src.minFilter=src.magFilter=THREE.NearestFilter;src.needsUpdate=true;
    const atlas=this.target(),decode=new THREE.ShaderMaterial({uniforms:{src:{value:src}},depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',
      fragmentShader:'uniform sampler2D src;void main(){gl_FragColor=vec4(exp2(texelFetch(src,ivec2(gl_FragCoord.xy),0).rgb*18.0-9.0)-exp2(-9.0),1.0);}'});
    const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),decode),own=new THREE.Scene(),prior=renderer.getRenderTarget();quad.frustumCulled=false;own.add(quad);
    renderer.setRenderTarget(atlas);renderer.render(own,new THREE.OrthographicCamera(-1,1,1,-1,0,1));renderer.setRenderTarget(prior);
    src.dispose();decode.dispose();quad.geometry.dispose();image.close();
    this.atlas=atlas;scene.environment=atlas.texture;scene.environmentIntensity=1;this.uniforms.reflEnabled.value=1;
    return true;
  }
  target(){
    const t=new THREE.WebGLRenderTarget(this.width,this.height,{type:THREE.HalfFloatType,format:THREE.RGBFormat,internalFormat:'R11F_G11F_B10F',depthBuffer:false,generateMipmaps:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
    t.texture.mapping=THREE.CubeUVReflectionMapping;return t;
  }
  // What every capture needs, kept from one to the next: their programs would be compiled again each
  // time. The faces are drawn into a target with the samples of the tour's: into any other, the
  // computer has to finish the program of every material once more, seconds at the first door.
  tools(renderer,s){
    let k=this.kits.get(s);if(k){renderer.initRenderTarget(k.face);renderer.initRenderTarget(k.cube);return k;}
    const type=THREE.HalfFloatType,face=new THREE.WebGLRenderTarget(s,s,{type,samples:4,generateMipmaps:false}),cube=new THREE.WebGLCubeRenderTarget(s,{type,generateMipmaps:false,depthBuffer:false});
    const cam=new THREE.CubeCamera(.05,580,cube);cam.coordinateSystem=renderer.coordinateSystem;cam.updateCoordinateSystem();
    renderer.initRenderTarget(face);renderer.initRenderTarget(cube);
    const pass=(src,fragmentShader)=>new THREE.ShaderMaterial({uniforms:{src:{value:src}},depthTest:false,depthWrite:false,fragmentShader,
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}'});
    // A sample at the very edge of a triangle can shine a thousand times too much: no texel stays
    // brighter than its second brightest neighbour, and a thin line of light has two as bright.
    const clean=pass(face.texture,`uniform sampler2D src;
      vec3 at(int x,int y){return texelFetch(src,clamp(ivec2(gl_FragCoord.xy)+ivec2(x,y),ivec2(0),textureSize(src,0)-1),0).rgb;}
      void main(){
        vec3 a=vec3(0.),b=a;   // the two brightest neighbours
        for(int i=0;i<9;i++)if(i!=4){vec3 c=at(i%3-1,i/3-1);b=max(b,min(a,c));a=max(a,c);}
        gl_FragColor=vec4(min(at(0,0),b),1.);
      }`);
    const copy=pass(null,'uniform sampler2D src;varying vec2 vUv;void main(){gl_FragColor=texture2D(src,vUv);}');
    const pmrem=new THREE.PMREMGenerator(renderer),quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),copy),flat=new THREE.Scene();quad.frustumCulled=false;flat.add(quad);
    k={face,cube,cam,pmrem,copy,clean,quad,flat,eye:new THREE.OrthographicCamera(-1,1,1,-1,0,1)};this.kits.set(s,k);return k;
  }
  // Between one round and the next only the programs stay: the targets are 100 MB.
  rest(){for(const {face,cube,blurred,pmrem} of this.kits.values())for(const t of [face,cube,blurred,pmrem._pingPongRenderTarget])t?.dispose();}
  // Their programs, before the first round needs them.
  *warm(renderer){
    for(const s of new Set(this.tiles.map(t=>Math.round(t.w*this.height/4)))){
      const k=this.tools(renderer,s);yield;pmremOf(k);yield;
      for(const m of [k.clean,k.copy]){k.quad.material=m;renderer.setRenderTarget(k.face);renderer.compile(k.flat,k.eye);renderer.setRenderTarget(null);yield;}
    }
    this.rest();
  }
  face(renderer,scene,k,i){
    renderer.setRenderTarget(k.face);renderer.render(scene,k.cam.children[i]);
    k.quad.material=k.clean;renderer.setRenderTarget(k.cube,i);renderer.render(k.flat,k.eye);renderer.setRenderTarget(null);
  }
  // At startup the caller can yield to the browser between complete tiles. With one tile, between
  // every two faces: nothing of what is on screen changes until the last step.
  *captureSteps(renderer,scene,size=this.size,tile=null){
    // A set requests a fresh, partially populated atlas at startup.
    const initial=tile instanceof Set?tile:null;
    if(initial||!this.atlas||this.atlas.height!==this.height)tile=null;
    let atlas=tile===null?null:this.atlas,kept;
    const enter=()=>{kept=[renderer.toneMapping,scene.environment,scene.background,this.uniforms.reflEnabled.value];this.uniforms.reflEnabled.value=0;scene.environment=this.blank;};
    const leave=()=>{[renderer.toneMapping,scene.environment,scene.background,this.uniforms.reflEnabled.value]=kept;};
    const order=this.rooms.map((_,i)=>i)
      .filter(i=>(!initial||initial.has(i))&&(tile===null||tile===i))
      .sort((a,b)=>this.tiles[a].w-this.tiles[b].w);
    enter();
    for(const [index,i] of order.entries()){
      const area=this.tiles[i],k=this.tools(renderer,Math.round(area.w*this.height/4));
      k.cam.position.copy(this.rooms[i].center);k.cam.updateMatrixWorld();
      for(let f=0;f<6;f++){
        this.face(renderer,scene,k,f);
        if(tile!==null&&f%2){leave();yield (f+1)/7;enter();}
      }
      const rt=pmremOf(k);
      atlas??=this.target();
      k.quad.material=k.copy;k.copy.uniforms.src.value=rt.texture;
      // WebGL clear ignores the viewport. Restrict it to this room's tile.
      atlas.viewport.set(Math.round(area.x*this.width),Math.round(area.y*this.height),rt.width,rt.height);
      atlas.scissor.copy(atlas.viewport);atlas.scissorTest=true;
      renderer.setRenderTarget(atlas);renderer.render(k.flat,k.eye);renderer.setRenderTarget(null);
      if(index+1<order.length){leave();yield (index+1)/order.length;enter();}
    }
    leave();
    atlas.scissorTest=false;atlas.viewport.set(0,0,atlas.width,atlas.height);
    if(this.atlas&&this.atlas!==atlas)this.atlas.dispose();
    this.atlas=atlas;scene.environment=atlas.texture;scene.environmentIntensity=1;
    this.uniforms.reflEnabled.value=1;if(tile===null)this.rest();
  }
}
const pmremOf=k=>k.blurred=k.pmrem.fromCubemap(k.cube.texture,k.blurred);

// GLSL shared by all patched materials. Needs the varying lpWorld (world position).
export const LIGHTING_PARS=`
varying vec3 lpWorld;
uniform vec3 stoneTint,alloyTint;
uniform float alloyMix,stoneSheen;
float liveResolved=0.;
uniform highp sampler3D circuitField;
uniform float circuitNight,rollerLift[8];
uniform vec4 blindDay;
float rollerDay(vec3 p){
  if(p.z> -3.7||p.z< -9.75)return 1.;
  float t=p.x<1.86?rollerLift[0]:p.x<3.12?rollerLift[1]:p.x<5.13?rollerLift[2]:
    p.x<7.45?rollerLift[3]:p.x<10.36?rollerLift[4]:p.x<13.08?rollerLift[5]:p.x<15.8?rollerLift[6]:rollerLift[7];
  // Blend across the glazed partition between the study and the bedroom.
  float west=mix(blindDay.x,blindDay.y,smoothstep(2.61,3.55,p.x));
  float east=mix(blindDay.z,blindDay.w,smoothstep(15.68,16.05,p.x));
  float screen=mix(west,1.,smoothstep(4.41,5.4,p.x));
  screen=mix(screen,east,smoothstep(13.02,13.66,p.x));
  return mix(1.,smoothstep(0.,1.,t)*screen,smoothstep(3.7,7.8,-p.z));
}
uniform highp sampler3D probeVolume;uniform vec3 probeOrigin,probeStep,probeDims;
uniform vec3 reflMin[${MAX_ROOMS}],reflMax[${MAX_ROOMS}],reflCenter[${MAX_ROOMS}];uniform int reflCount;uniform float reflEnabled;
uniform vec4 reflArea[${MAX_ROOMS}];
vec4 tileRect=vec4(0.,0.,1.,1.);
float reflTile=0.0;vec3 reflBoxMin=vec3(-1e5),reflBoxMax=vec3(1e5),reflBoxCenter=vec3(0.0);
vec4 probeFetch(vec3 f,float dir){
  vec3 c=vec3((f.x+.5)/probeDims.x,(f.z+.5)/probeDims.z,(dir*probeDims.y+clamp(f.y,0.0,probeDims.y-1.0)+.5)/(6.0*probeDims.y));
  return texture(probeVolume,c);
}
uniform vec4 pocketA[${MAX_POCKETS}],pocketB[${MAX_POCKETS}];uniform vec3 pocketColor[${MAX_POCKETS}];uniform int pocketCount;
// Irradiance (W/m²) on a surface at p facing n from the pocket strips. Strip of power
// P per metre, Lambertian, normal ne perpendicular to its axis: with r the distance to
// the axis and t along it, E = P/PI * cos_e * cos_r * [t/(2(r²+t²)) + atan(t/r)/(2r)].
vec3 pocketWash(vec3 p,vec3 n){
  vec3 e=vec3(0.0);
  for(int i=0;i<${MAX_POCKETS};i++){
    if(i>=pocketCount)break;
    vec3 a=vec3(pocketA[i].x,pocketB[i].x,pocketA[i].y),b=vec3(pocketA[i].z,pocketB[i].x,pocketA[i].w);
    vec3 axis=b-a;float len=length(axis);axis/=len;
    float s=dot(p-a,axis);vec3 u=p-(a+axis*s);float r=max(length(u),.025);u/=r;
    vec3 ne=normalize(vec3(pocketB[i].z*.22,-1.0,pocketB[i].w*.22));
    float ce=max(dot(ne,u),0.0),cr=max(dot(n,-u),0.0);
    float t0=-s,t1=len-s;
    float g=t1/(2.0*(r*r+t1*t1))+atan(t1/r)/(2.0*r)-t0/(2.0*(r*r+t0*t0))-atan(t0/r)/(2.0*r);
    e+=pocketColor[i]*(pocketB[i].y/PI*ce*cr*g);
  }
  return e;
}
// Ambient cube: irradiance (W/m², as the lightmaps × PI) on a surface facing n at p (world).
vec3 probeIrradiance(vec3 p,vec3 n){
  vec3 f=(p-probeOrigin)/probeStep,n2=n*n;
  return PI*(n2.x*probeFetch(f,n.x>=0.0?0.0:1.0).rgb+n2.y*probeFetch(f,n.y>=0.0?2.0:3.0).rgb+n2.z*probeFetch(f,n.z>=0.0?4.0:5.0).rgb);
}
// 1 inside the dwelling, 0 outdoors (terrace, facade).
float probeInterior(vec3 p){return probeFetch((p-probeOrigin)/probeStep,2.0).a;}
// Picks the room box the surface faces (point pushed 12 cm along its normal).
void selectReflection(vec3 p,vec3 n){
  vec3 q=p+n*.12;float best=1e9;
  for(int i=0;i<${MAX_ROOMS};i++){
    if(i>=reflCount)break;
    vec3 d=max(max(reflMin[i]-q,q-reflMax[i]),vec3(0.0));float dist=dot(d,d);
    if(dist<best){best=dist;reflTile=float(i);reflBoxMin=reflMin[i];reflBoxMax=reflMax[i];reflBoxCenter=reflCenter[i];}
  }
  tileRect=reflArea[int(reflTile)];
}
vec3 boxProject(vec3 p,vec3 r){
  p=clamp(p,reflBoxMin+.02,reflBoxMax-.02);
  vec3 t=max((reflBoxMax-p)/r,(reflBoxMin-p)/r);float s=min(min(t.x,t.y),t.z);
  return p+r*max(s,0.0)-reflBoxCenter;
}
`;

// Box-projected replacement of three's getIBLRadiance.
const IBL_RADIANCE=`
  vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
    #ifdef ENVMAP_TYPE_CUBE_UV
      vec3 reflectVec = reflect( - viewDir, normal );
      reflectVec = normalize( mix( reflectVec, normal, roughness * roughness) );
      reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
      vec3 projected = normalize( boxProject( lpWorld, reflectVec ) );
      reflectVec = normalize( mix( projected, reflectVec, roughness * roughness ) );
      vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
      return envMapColor.rgb * envMapIntensity * reflEnabled;
    #else
      return vec3( 0.0 );
    #endif
  }`;

// The satin floor (Mandola) shows the edge between the captures of two rooms, which the matte
// floors hide: every room fades in over the 45 cm outside its box, in the reflection and in the
// irradiance that its occlusion is measured against. Only in the floor's program.
const blendRooms=(name,args,call)=>`
  vec3 ${name}( ${args} ) {
    if(floorKind<1.5)return ${call};
    vec3 q=lpWorld+vec3(0.,.12,0.);vec4 sum=vec4(0.);
    vec4 tile=tileRect;vec3 a=reflBoxMin,b=reflBoxMax,c=reflBoxCenter;
    for(int i=0;i<${MAX_ROOMS};i++){
      if(i>=reflCount)break;
      float share=1.-smoothstep(0.,.45,length(max(max(reflMin[i]-q,q-reflMax[i]),vec3(0.))));
      if(share<=0.)continue;
      tileRect=reflArea[i];reflBoxMin=reflMin[i];reflBoxMax=reflMax[i];reflBoxCenter=reflCenter[i];
      sum+=share*vec4(${call},1.);
    }
    tileRect=tile;reflBoxMin=a;reflBoxMax=b;reflBoxCenter=c;
    return sum.a>0.?sum.rgb/sum.a:${call};
  }
`;
const floorRooms=pars=>pars
  .replace('vec3 getIBLIrradiance(','vec3 roomIrradiance(').replace('vec3 getIBLRadiance(','vec3 roomRadiance(')
  .replace(/(vec3 roomRadiance\()/,blendRooms('getIBLIrradiance','const in vec3 normal','roomIrradiance(normal)')+'$1')
  .replace(/(\t#ifdef USE_ANISOTROPY)/,blendRooms('getIBLRadiance','const in vec3 viewDir, const in vec3 normal, const in float roughness','roomRadiance(viewDir,normal,roughness)')+'$1');

// three's CubeUV lookup, the same numbers with a third of the code. The face is found once for both
// levels, and the fully rough one is a single level. Every material carries it several times over:
// it was a third of what the computer had to compile before the first picture.
export const cubeAtlas=THREE.ShaderChunk.cube_uv_reflection_fragment.replace(/\tfloat getFace[\s\S]*?(?=\t#define cubeUV_r0)/,`
  vec3 cubeFace(vec3 d){
    vec3 a=abs(d);
    if(a.x>a.z&&a.x>a.y)return d.x>0.0?vec3(d.zy/a.x,0.0):vec3(vec2(-d.z,d.y)/a.x,3.0);
    if(a.z>=a.x&&a.z>a.y)return d.z>0.0?vec3(vec2(-d.x,d.y)/a.z,2.0):vec3(d.xy/a.z,5.0);
    return d.y>0.0?vec3(-d.xz/a.y,1.0):vec3(vec2(-d.x,d.z)/a.y,4.0);
  }
  vec3 cubeLevel(sampler2D env,vec3 at,float mip){
    float level=max(mip,cubeUV_minMipLevel),side=exp2(level);
    vec2 uv=(at.xy*.5+.5)*(side-2.0)+1.0+side*vec2(mod(at.z,3.0),step(2.5,at.z));
    uv+=vec2((level-mip)*3.0*cubeUV_minTileSize,4.0*(exp2(CUBEUV_MAX_MIP+log2(tileRect.w))-side));
    return texture2DGradEXT(env,tileRect.xy+uv*vec2(CUBEUV_TEXEL_WIDTH*tileRect.z/tileRect.w,CUBEUV_TEXEL_HEIGHT),vec2(0.0),vec2(0.0)).rgb;
  }
  vec4 cubeIrradiance(sampler2D env,vec3 d){return vec4(cubeLevel(env,cubeFace(d),-2.0),1.0);}
`).replace(/\tvec4 textureCubeUV[\s\S]*?(?=#endif)/,`
  vec4 textureCubeUV(sampler2D env,vec3 d,float roughness){
    float mip=clamp(roughnessToMip(roughness),cubeUV_m0,CUBEUV_MAX_MIP+log2(tileRect.w)),low=floor(mip);
    vec3 at=cubeFace(d);
    return vec4(mix(cubeLevel(env,at,low),cubeLevel(env,at,low+1.0),mip-low),1.0);
  }
`);

export function lightingUniforms(probes,reflections){return {...probes.uniforms,...reflections.uniforms};}

// Patches a MeshStandard/Physical shader (call last in onBeforeCompile).
// mode 'baked': lightmap materials (the fragment code sets bakedE / baked before
// lights_fragment_end); 'runtime': probe-lit runtime objects.
export function patchLighting(shader,uniforms,mode,{strength=1,translucency=0,glass=false}={}){
  Object.assign(shader.uniforms,uniforms);
  shader.uniforms.probeStrength={value:strength};
  shader.uniforms.sunDir=skySunDirection;shader.uniforms.sunGate=sunGates.at;shader.uniforms.sunGateY=sunGates.y;
  shader.vertexShader='varying vec3 lpWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
    {vec4 lpw=vec4(transformed,1.0);
    #ifdef USE_INSTANCING
    lpw=instanceMatrix*lpw;
    #endif
    #ifdef USE_BATCHING
    lpw=batchingMatrix*lpw;
    #endif
    lpWorld=(modelMatrix*lpw).xyz;}`);
  let fs=shader.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+alloyShader);
  // CubeUV atlas: one tile per room, side by side.
  fs=fs.replace('#include <cube_uv_reflection_fragment>',cubeAtlas);
  const environment=THREE.ShaderChunk.envmap_physical_pars_fragment.replace(/vec3 getIBLRadiance\([\s\S]*?\n\t}\n/,IBL_RADIANCE+'\n')
    .replace('textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 )','cubeIrradiance(envMap,envMapRotation*worldNormal)');
  fs=fs.replace('#include <envmap_physical_pars_fragment>',fs.includes('uniform float floorKind')?floorRooms(environment):environment);
  fs=fs.replace('#include <common>','#include <common>\n'+LIGHTING_PARS+'\nuniform float probeStrength;\n'+(liveHooks.on?liveHooks.pars:''));
  fs=fs.replace('#include <lights_fragment_begin>',`
    vec3 lpNormalW=normalize(inverseTransformDirection(nonPerturbedNormal,viewMatrix));
    selectReflection(lpWorld,lpNormalW);
    #include <lights_fragment_begin>`);
  if(mode==='runtime'){
    fs=fs.replace('#include <lights_fragment_end>',`
      {float lpCover=probeInterior(lpWorld+lpNormalW*.1);
      vec3 lpE=probeIrradiance(lpWorld+lpNormalW*.1,inverseTransformDirection(geometryNormal,viewMatrix))*probeStrength;${liveHooks.on?(translucency>0?LIVE_SHEER:glass?LIVE_RUNTIME.replace('liveObjectE','liveGlassE'):LIVE_RUNTIME):''}
      irradiance*=1.0-lpCover;
      iblIrradiance=mix(iblIrradiance,lpE,lpCover);
      reflectedLight.directDiffuse*=1.0-lpCover;
      reflectedLight.directSpecular*=1.0-lpCover;
      ${translucency>0?`// Sheers and blinds: daylight from behind shines through (diffuse transmission).
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*probeIrradiance(lpWorld-lpNormalW*.12,-lpNormalW)*RECIPROCAL_PI*${translucency.toFixed(3)}*lpCover${liveHooks.on?'*LIVE_SHEER_F':''};
      // Curtain pockets wash the room face of the sheers (both faces: the folds turn).
      {vec3 lpN=normalize(inverseTransformDirection(normal,viewMatrix));
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*(pocketWash(lpWorld,lpN)+pocketWash(lpWorld,-lpN)*.35)*RECIPROCAL_PI*lpCover*probeStrength;}`:''}}
      #include <lights_fragment_end>`);
  }
  fs=fs.replace('#include <common>','#include <common>\n'+bouncePars)
    .replace(/(reflectedLight\.direct(?:Diffuse|Specular)\*=)1\.0-(inside|lpCover);/g,'$1mix(1.0-$2,1.0,max(golden,seasonSun));')
    .replace('#include <lights_fragment_end>',`
      // Only indirect room light is scaled. The actual sun and its shadows
      // are evaluated separately, and the sky still reaches an unlit room.
      vec3 zone=lpWorld+.085*lpNormalW;
      vec4 fieldLight=texture(circuitField,vec3(zone.x*6./112.,(zone.z+11.)/11.,zone.y*.3333333));
      float lamps=fieldLight.r;
      float warmShare=mix(fieldLight.b*lampsOn,.964,circuitNight);
      float natural=mix(.18,1.,rollerDay(zone));
      // The live solution already integrated each switched source.
      float gain=(1.-warmShare)*natural+warmShare*mix(lamps,1.,liveResolved);
      iblIrradiance*=gain;
      reflectedLight.indirectDiffuse*=gain;
      vec3 glow=vec3(1.,.664,.391);
      iblIrradiance+=glow*(1.-liveResolved)*(fieldLight.a*fieldLight.a*PI*lamps*(1.-lampsOn)
        +fieldLight.g*.125*max(0.,lpNormalW.y));
      #include <lights_fragment_end>`);
  // Keep the material footprint close to display resolution during temporal
  // sampling. Irradiance, environment LOD and shadow lookups stay untouched.
  shader.uniforms.surfaceBias=solar.surfaceBias;
  fs='uniform float surfaceBias;\n'+fs.replace('#include <map_fragment>',THREE.ShaderChunk.map_fragment)
    .replace(/texture2D\(\s*map,\s*vMapUv\s*\)/g,'texture2D(map,vMapUv,surfaceBias)');
  shader.uniforms.transportPass=transportPass;
  fs='uniform bool transportPass;\n'+fs.replace('#include <opaque_fragment>',writeSurface);
  shader.fragmentShader=fs.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n'+diskFilter+sunReaches)
    .replace('#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin.replace('getShadow( directionalShadowMap',`dot( geometryNormal, directLight.direction ) <= 0. || !sunReaches( lpWorld ) ? 0. : ${glass?'solarGlint':'solarDisk'}( directionalShadowMap`));
  return shader;
}

// Material clone lit like the baked rooms (see rooms.mjs lightRuntimeObject).
const runtimeCache=new Map();
export function runtimeLit(source,lighting,strength=1){
  if(!source||source.userData?.runtimeLit||source.userData?.bakedLit||!/MeshStandardMaterial|MeshPhysicalMaterial/.test(source.type))return source;
  const key=source.uuid+'@'+strength;if(runtimeCache.has(key))return runtimeCache.get(key);
  const m=source.clone();m.defines={...(source.defines||{}),...(m.defines||{})};
  // A tap first opened during the solar study missed setLiveDefine's scene
  // traversal. A populated volume means the desktop cached shader is ready.
  if(liveHooks.on){
    m.defines.LIVE_LIGHT='';
    if(lighting.uniforms.liveVol?.value)m.defines.LIVE_CACHE='';
  }
  const glass=source.transparent&&source.premultipliedAlpha&&source.opacity<.2;
  const prior=source.onBeforeCompile,priorKey=Object.prototype.hasOwnProperty.call(source,'customProgramCacheKey')?source.customProgramCacheKey.bind(source):()=>'';
  m.userData={...source.userData,runtimeLit:true};
  m.onBeforeCompile=(shader,r)=>{
    if(prior!==THREE.Material.prototype.onBeforeCompile)prior.call(m,shader,r);
    patchLighting(shader,lighting.uniforms,'runtime',{strength,translucency:source.userData?.translucency||0,glass});
  };
  m.customProgramCacheKey=()=>priorKey()+'|runtime-lit'+(source.userData?.translucency||0)+(glass?'glass':'');
  runtimeCache.set(key,m);return m;
}
export function lightObject(object,lighting,strength=1){
  object.traverse(o=>{
    if(!o.isMesh&&!o.isSkinnedMesh&&!o.isInstancedMesh)return;
    o.material=Array.isArray(o.material)?o.material.map(m=>runtimeLit(m,lighting,strength)):runtimeLit(o.material,lighting,strength);
  });
  return object;
}
