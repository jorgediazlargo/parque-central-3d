import {crearCompresor,comprimirTexturas} from './compresor.mjs?v=0f142eb19d';
import {limePieces,layLime} from './cal.mjs?v=0b5356b71a';
import {programsAhead} from './programas.mjs?v=99a07d73bd';
import {soportal,footShadow} from './soportal.mjs?v=f44fdd064a';
import {lavadero} from './lavadero.mjs?v=65130d6e7b';
import {potFootprint} from './olivo.mjs?v=3acefffeba';
import {installCulling} from './descarte.mjs?v=07831352d6';
import {crearReposo} from './reposo.mjs?v=e031c09e9a';
import {aparcaVertices,soltarAtributos,soltarImagenes} from './soltar.mjs?v=f2cfc73e82';
import {parkShadows} from './parc-shadow.mjs?v=97b54615e9';
import {parc} from './parc.mjs?v=9b2e092665';
import {finishOptions,finishes} from './acabados.mjs?v=42b27ab1ee';
import {crearVentanas} from './ventanas.mjs?v=2c0d7b11db';
import {vida,portOpenings} from './vida.mjs?v=d3eab84bd1';
import {attach,field,wireLamp} from './circuitos.mjs?v=f232b6bdee';
import {porcelainGLSL,floorGLSL,measureFloorPalette,FLOORS} from './pavimento.mjs?v=e314eaa14b';
import {createReflections} from './reflejos.mjs?v=14f7872837';
import {profile} from './materiales.mjs?v=71ad5edd43';
let refreshPlanes;
let ventanas,grifos,cotidianos,circuitos,localLight;
import {preparePicking} from './picking.mjs?v=52f02c971b';
import {joinery} from './rooms/remates.mjs?v=895fe2b8c9';
import {mejorarHoja,mejorarFachada} from './herrajes.mjs?v=57b6f7181d';
import {detallesTextiles} from './detalles-textiles.mjs?v=1049c5a905';
import {detallesObjetos} from './detalles-objetos.mjs?v=c1955c12e2';
import {seasons,bearing,valenciaNow} from './soleamiento.mjs?v=1f02e64c4b';
import {entorno} from './entorno.mjs?v=5847685a41';
import {initSolar} from './panel-sol.mjs?v=852b6e9e27';
import {styling} from './styling.mjs?v=f75b4241d5';
import {previewYaw,menu,startIndex,inspectionViews,views as visitViews} from './visita.mjs?v=6e14a3585e';
import {solar, atmosphere, skySunDirection, sunCamera, sunShadow, prepareCasters} from './sol.mjs?v=a8dae8e84e';
import * as THREE from './assets/three.module.js';
import {Reflector} from './assets/Reflector.js';
import {sunGates,ReflectionProbes,captureSize,probeRooms,lightObject,pocketUniforms} from './lighting.mjs?v=3f26e794f3';
import {Post} from './post.mjs?v=78917e051f';
import {artwork,curtainMaterial} from './salon.mjs?v=b7250cae86';
import {loadLightmap,fetchLightmap,versionOf} from './lightmap.mjs?v=d84c9a1eb5';
import {kitchenColliders} from './kitchen.mjs?v=b9b650fbe8';
import {textile,textileNormal,textileDetail,textileNormalScale} from './textiles.mjs?v=38a84f72f7';
import {masterBedding,hideExportedBedding,prepareBedding,beddingReady} from './bedding.mjs?v=b890fc39fc';
import {WorldPhysics,doorSegments,footprint,overlaps,inside} from './physics.mjs?v=c8307dd0a4';
import {applyRooms,preloadRooms,cloneMaterial,ROOM_IDS} from './rooms.mjs?v=95804917fb';
import {loadImageTexture,imagesReady,olvidaImagenes} from './images.mjs?v=17817cf51a';
import {AdaptiveQuality,ComputerQuality,gpuName,qualityLevels} from './quality.mjs?v=17e2ba8a83';
import {mirrorSight,WALL_NAMES} from './visibility.mjs?v=679d6be4a6';
import {createFronts} from './fronts.mjs?v=90ec2c566f';
import {createVitrinas} from './vitrinas.mjs?v=ded16fb544';
import {createMirrors} from './mirrors.mjs?v=92ecb3a94b';
import {finishBands} from './motor/asientos.mjs?v=909db34571';
import {applyVertexLight,fetchVertexLight} from './vertex-light.mjs?v=a104a19d2d';
import {createAvatar} from './avatar.mjs?v=b88073821d';
import {crearVariantes} from './motor/variantes.mjs?v=a7e4063ffd';

const $=id=>document.getElementById(id),canvas=$('world');
let scene,camera,renderer,composer,quality,data,physics,player,doors=[],curtains=[],staticMeshes=[],target=null,fronts={list:[],at:()=>null,step:()=>false};
let lightmap,roomStatus={},reflections,mirrorSpan=()=>{},wallMirrors=null,avatar=null;const runtimeObjects=[],toiletLids=[];
// Día / Noche: the night bake (artificial light only, same UVs) swapped into the same
// lightmap and probe textures, the outdoor lights and backdrop, and the room modules'
// daylight effects (ctx.onTimeOfDay). Reflections are captured again after each switch.
const timeOfDay={night:false,listeners:new Set()},outdoor={};
// Probe and reflection uniforms shared by every lit material (filled in initScene).
const lighting={uniforms:{}};
let visit,preview=false,entryHeight=0,entryTime=0;
let playing=false,ready=false,yaw=.05,pitch=0,velocity=[0,0],keys=new Set(),last=0,walkPhase=0,bobAmount=0,stepDistance=0;
let touchVector=[0,0],touchLook=null,dragLook=null,audioCtx,noticeTimer,roomTimer,rayTime=0,roomTime=0;
const mobile=matchMedia('(pointer:coarse)').matches;
const limeByPiece=!mobile&&profile==='visita';
let eye=1.69;
const raycaster=new THREE.Raycaster();raycaster.far=2.25;
// Las preferencias solo afectan a la visita y la iluminación.
// Respect reduced motion for head bob. The audio control also covers the exterior and shutter motors.
const variants=crearVariantes(await fetch('./datos/variantes.json?v=3ba4d2b4b3').then(r=>r.json()),{base:{sound:true,bob:!matchMedia('(prefers-reduced-motion:reduce)').matches}});
const settings=variants.ajustes;
settings.reduceOnMove=false;settings.fullResolution=false;
try{
  const saved=JSON.parse(localStorage.getItem('parque-atardecer')||'{}');
  settings.sound=saved.sound!==false;
  settings.reduceOnMove=saved.reduceOnMove===true;
  settings.fullResolution=saved.fullResolution===true;
}catch{}
$('ambience').checked=settings.sound;
$('ambience').onchange=()=>{settings.sound=$('ambience').checked;variants.guardar();if(!settings.sound)ventanas?.mute();};
eye=settings.eye;
const seasonKey=new URLSearchParams(location.search).get('estacion');
const initialSeason=Object.hasOwn(seasons,seasonKey)?seasons[seasonKey]:null;
const [month,day,minutes]=initialSeason??seasons.verano;
const liveClock={year:2026,month,day,minutes,orientation:bearing,mode:'attic'};
if(seasonKey==='ahora')Object.assign(liveClock,valenciaNow());
let solarPanel,wing;
{const q=new URLSearchParams(location.search),h=q.get('hora')?.match(/^(\d{1,2}):?(\d{2})?$/),m=+q.get('mes');
  if(h&&+h[1]<24&&+(h[2]||0)<60)liveClock.minutes=+h[1]*60+(+h[2]||0);
  if(Number.isInteger(m)&&m>=1&&m<=12){liveClock.month=m;liveClock.day=15}}
variants.conectar({luces:()=>setLight(),suelo:id=>{if(ready)setFloor(id).then(()=>{floorTransitions();composer.first=true;if(live)liveRecapture();});},pantallaCompleta:on=>{if(!on)screenMode.exit();},
  altura:h=>{eye=h;if(camera)camera.position.y=eye;$('eyeMeta').textContent=eyeMeta();}});
$('eyeMeta').textContent=eyeMeta();
function eyeMeta(){return 'Ojos a '+eye.toFixed(2).replace('.',',')+' m';}
// Pantalla completa: Entrar fills the screen with the whole page (menu and prompts stay on
// top) when the option is on, and F switches it while walking. Walking full screen hides the
// header and the room label (shown for a moment on each change, .immersive). The keyboard
// lock keeps Esc for the pause; holding Esc still leaves full screen, as Chrome tells. Phones
// without the API (iPhone) get it from the home-screen icon (manifest, display: fullscreen).
const screenMode={
  supported:!!(document.fullscreenEnabled||document.webkitFullscreenEnabled),
  get on(){return !!(document.fullscreenElement||document.webkitFullscreenElement);},
  enter(){
    const root=document.documentElement,request=root.requestFullscreen?.bind(root)||root.webkitRequestFullscreen?.bind(root);
    if(!this.supported||this.on||!request)return;
    Promise.resolve(request({navigationUI:'hide'})).then(()=>navigator.keyboard?.lock?.(['Escape'])).catch(()=>{});
  },
  exit(){if(!this.on)return;navigator.keyboard?.unlock?.();(document.exitFullscreen||document.webkitExitFullscreen).call(document)?.catch?.(()=>{});},
  sync(){document.body.classList.toggle('immersive',playing&&this.on);}
};
if(!screenMode.supported)$('fullscreen').closest('label').hidden=true;
for(const type of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(type,()=>{
  screenMode.sync();
  // Switching screens can drop the capture (or it was refused): full screen lets it back without a click.
  if(playing&&!mobile&&!document.pointerLockElement)Promise.resolve(canvas.requestPointerLock?.()).catch(()=>{});
});
$('lamps').disabled=true;  // until the house is lit (load)
// The lamp switch is available once the unlit bake has loaded.
const syncLampsOption=()=>{$('lamps').closest('label').hidden=!variants.cumple('luces')||!lightmap?.data.dayOff;};syncLampsOption();
function notice(text){$('notice').textContent=text;$('notice').classList.add('visible');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').classList.remove('visible'),2600);}

const porcelainMap={value:null},poreMap={value:null},stoneGrainMap={value:null};
const floorPalette={value:new Float32Array(27)};
// Menu group «suelo»: the current floor or the one Destudio proposes in H01 rev05. The
// second one borrows poreMap's texture unit, so its map loads only when it is chosen.
const floorOrigin={value:new THREE.Vector2(...FLOORS.actual.origin)},floorGrid={value:new THREE.Vector3(...FLOORS.actual.grid)},floorAxes={value:new Float32Array(FLOORS.actual.axes)},floorKind={value:0};
const floorMaps={};
async function setFloor(id){
  const floor=FLOORS[id]??FLOORS.actual;
  if(floor.map&&!floorMaps[id]){
    try{
      const t=await loadImageTexture(floor.map);
      if(floor.colour)t.colorSpace=THREE.SRGBColorSpace;
      t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());floorMaps[id]=t;
    }catch(e){console.warn('[suelo]',e);variants.fijar('suelo','actual');notice('No se ha podido cargar ese suelo');return;}
    if(settings.suelo!==id)return;   // changed again while it loaded
  }
  poreMap.value=floorMaps[id]??floorMaps.actual;
  floorOrigin.value.fromArray(floor.origin);floorGrid.value.fromArray(floor.grid);floorAxes.value.set(floor.axes);floorKind.value=floor.tipo;
}
// Champagne inserts follow the oak / porcelain line of the chosen plan.
function floorTransitions(){
  scene?.traverse(o=>{if(o.userData.suelo)o.visible=o.userData.suelo===(floorKind.value===FLOORS.bilbao.tipo?'bilbao':'actual');});
}
const recibidorCal={value:0},crosscutNormal={value:null},plasterMap={value:null},plasterNormal={value:null},limeMask={value:null},limeBox={value:new THREE.Vector4(0,0,1,1)};
const PLASTER_TILE=1.28;  // metres per scan of the lime finish
// Clear glass: a faint tinted body, reflections (box-projected room probes) at full
// strength and the background let through by what neither takes (Schlick Fresnel),
// in premultiplied alpha. A plain transparent material scaled its reflections by its
// 13 % opacity, so glazing read as a smoky film with no reflections.
function glassMaterial(){
  // Each face takes 4 % (8 % a pane) with a faint bronze body; the lit body colour is
  // kept low, since added light is what made the glazing read as a milky veil.
  const m=new THREE.MeshPhysicalMaterial({color:'#6f6355',transparent:true,premultipliedAlpha:true,opacity:.04,roughness:.03,metalness:0,depthWrite:false});
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <premultiplied_alpha_fragment>',`
      // Room reflections at 60 %: a 128 px probe reflected at grazing angles read as a
      // frosted smear over whatever is behind the glass.
      {float glassNV=saturate(abs(dot(normal,geometryViewDir)));
      float glassF=(.04+.96*pow(1.0-glassNV,5.0))*.6;
      gl_FragColor=vec4(totalDiffuse*diffuseColor.a+totalSpecular*.6,diffuseColor.a+(1.0-diffuseColor.a)*glassF);
      // The panes are closed: every ray that enters one leaves it. Both faces reflect the same
      // room, so the near one is shaded once and laid twice. SHEET: a single face.
      #ifndef SHEET
        gl_FragColor*=2.0-gl_FragColor.a;
      #endif
      }`);
  };
  m.customProgramCacheKey=()=>'glass';
  return m;
}
function material(color,kind,roughness=.7){
  const m=kind==='fabric'||kind==='linen'||kind==='rug'?new THREE.MeshPhysicalMaterial({color,roughness,sheen:.38,sheenRoughness:.85,sheenColor:'#e8dfd0',side:THREE.DoubleSide}):new THREE.MeshStandardMaterial({color,roughness,side:THREE.DoubleSide});
  m.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 houseWorld;\nvarying vec3 houseNormal;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nhouseWorld=(modelMatrix*vec4(position,1.0)).xyz;houseNormal=normalize(mat3(modelMatrix)*normal);');
      shader.fragmentShader='varying vec3 houseWorld;\nvarying vec3 houseNormal;\nfloat hashHouse(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n'+shader.fragmentShader;
      // Rugs are flat: a world-space projection gives every rug a knotted surface,
      // including the round ones whose exported UVs collapse.
      if(kind==='rug')shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
        {vec2 rugUv=(modelMatrix*vec4(position,1.0)).xz;
        #ifdef USE_MAP
        vMapUv=rugUv;
        #endif
        #ifdef USE_NORMALMAP
        vNormalMapUv=rugUv;
        #endif
        }`);
      if(['fabric','linen','rug'].includes(kind)){
        // Photographed fabric (textiles.mjs): grey detail on the material's own colour.
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
          diffuseColor.rgb*=mix(1.0,texture2D(map,vMapUv).r*2.0,${textileDetail[kind].toFixed(3)});
        #endif`);
        // Derivative-filtered weave remains stable at walking distance.
        const freq=kind==='rug'?240:kind==='linen'?1350:950;
        shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
          vec2 clothUv=vUv*${freq.toFixed(1)};
          vec2 footprintCloth=fwidth(clothUv);
          float fadeCloth=1.0-smoothstep(.8,2.8,max(footprintCloth.x,footprintCloth.y));
          float weaveCloth=sin(clothUv.x)*sin(clothUv.y);
          float yarnCloth=sin(clothUv.x*.081+sin(clothUv.y*.061))*sin(clothUv.y*.077);
          diffuseColor.rgb*=.975+weaveCloth*fadeCloth*.035+yarnCloth*.018;
        `);
      }
      if(kind==='kitchenStone'){
        shader.vertexShader='varying vec3 stoneWorldNormal;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstoneWorldNormal=normalize(mat3(modelMatrix)*normal);');
        shader.fragmentShader='varying vec3 stoneWorldNormal;\n'+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
          vec3 weight=pow(abs(normalize(stoneWorldNormal)),vec3(4.0));weight/=dot(weight,vec3(1.0));
          vec3 stoneSurface=texture2D(map,houseWorld.zy*1.1).rgb*weight.x
            +texture2D(map,houseWorld.xz*1.1).rgb*weight.y+texture2D(map,houseWorld.xy*1.1).rgb*weight.z;
          diffuseColor.rgb*=stoneSurface;
        #endif`);
      }
      if(kind==='crosscut'){
        // Kitchen travertine of render 9 (style_textures.py crosscut): colour and relief
        // projected in world metres (0.91 m tile), so the island ends, worktop and tall
        // panel share one continuous figure; the relief is a world-space normal map
        // blended per axis (UDN), so its curled strokes catch the cove light.
        shader.uniforms.crosscutNormal=crosscutNormal;
        shader.vertexShader='varying vec3 stoneWorldNormal;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstoneWorldNormal=normalize(mat3(modelMatrix)*normal);');
        shader.fragmentShader='uniform sampler2D crosscutNormal;\nvarying vec3 stoneWorldNormal;\n'+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
          vec3 ccW=pow(abs(normalize(stoneWorldNormal)),vec3(4.0));ccW/=dot(ccW,vec3(1.0));
          vec2 ccX=houseWorld.zy*1.1,ccY=houseWorld.xz*1.1,ccZ=houseWorld.xy*1.1;
          #ifdef USE_MAP
          diffuseColor.rgb*=texture2D(map,ccX,CROSSCUT_BIAS).rgb*ccW.x+texture2D(map,ccY,CROSSCUT_BIAS).rgb*ccW.y+texture2D(map,ccZ,CROSSCUT_BIAS).rgb*ccW.z;
          #endif`);
        shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          {vec3 ccN=inverseTransformDirection(normal,viewMatrix);
          vec2 ccTX=(texture2D(crosscutNormal,ccX).xy*2.0-1.0)*CROSSCUT_RELIEF,ccTY=(texture2D(crosscutNormal,ccY).xy*2.0-1.0)*CROSSCUT_RELIEF,
            ccTZ=(texture2D(crosscutNormal,ccZ).xy*2.0-1.0)*CROSSCUT_RELIEF;
          ccN=normalize(vec3(ccN.x,ccTX.y+ccN.y,ccTX.x+ccN.z)*ccW.x+vec3(ccTY.x+ccN.x,ccN.y,ccTY.y+ccN.z)*ccW.y+vec3(ccTZ.xy+ccN.xy,ccN.z)*ccW.z);
          normal=normalize((viewMatrix*vec4(ccN,0.0)).xyz);}`).replace('void main() {','#define CROSSCUT_RELIEF 1.0\n#define CROSSCUT_BIAS -0.8\nvoid main() {');
      }
      if(kind==='terrace'){
        // Terrace porcelain (photo colour): pale warm-grey squares on the B01 / H01 grid
        // (0,889 m, joints from x 378.99, y 71.12), fine joints, each piece a touch lighter
        // or darker, with a soft mottle.
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          vec2 terraceAt=(houseWorld.xz-vec2(5.287,-10.647))/.889;
          vec2 terraceCell=floor(terraceAt),terraceF=fract(terraceAt);
          float terraceEdge=min(min(terraceF.x,1.0-terraceF.x),min(terraceF.y,1.0-terraceF.y));
          float pixel=max(fwidth(terraceEdge)*.52,.0001);
          float terraceJoint=(1.-smoothstep(.0012-pixel,.0012+pixel,terraceEdge))*min(1.,.0018/pixel);
          float terraceTone=hashHouse(terraceCell);
          float terraceMottle=sin(houseWorld.x*5.3+sin(houseWorld.z*3.1)*2.0)*sin(houseWorld.z*4.7+sin(houseWorld.x*2.3)*1.7);
          vec3 terraceColour=vec3(.64,.663,.684)*(1.0+.042*(terraceTone-.5))*(1.0+.025*terraceMottle);
          diffuseColor.rgb=mix(terraceColour,terraceColour*.67,terraceJoint);
          ${footShadow}`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          roughnessFactor=clamp(roughnessFactor+.12*terraceJoint+.04*terraceMottle,.68,.96);`);
        shader.fragmentShader='uniform float skyScale;\n'+shader.fragmentShader
          .replace('#include <lights_fragment_maps>','')
          .replace('#include <opaque_fragment>',`
            float openSide=1.-smoothstep(-10.68,-8.7,houseWorld.z);
            vec3 fill=vec3(1.,.985,.97)*skyScale*(.92+.40*openSide)
              +vec3(1.,.74,.51)*(.37*fieldLight.r+.46*fieldLight.g);
            outgoingLight=reflectedLight.directDiffuse+reflectedLight.directSpecular+diffuseColor.rgb*fill;
            #include <opaque_fragment>`);
      }
      if(kind==='stone')shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#ifdef USE_MAP\nvec2 stoneUv=vec2(.045,.25)+fract(vMapUv)*vec2(.26,.17);diffuseColor*=texture2D(map,stoneUv);\n#endif');
      if(kind==='wall'){
        // Lime plaster of renders 1, 3 and 4 (style_textures.py plaster): sand grain,
        // pores, calcite flecks and trowelled streaks, projected in world metres as the
        // export lays its UVs. Two samples of the tile at unrelated scales and turns hide
        // the repeat; the relief tilts the normal in the same frame. Over it the
        // limewash clouds, now a faint breath (at ±13 % they read as stains).
        // H03: lime paint only on the faces the plan marks (cal-mask.png, sampled 1 cm in
        // front of the wall); every other wall and every ceiling (H04) is smooth white
        // plastic paint.
        shader.uniforms.plasterMap=plasterMap;shader.uniforms.plasterNormal=plasterNormal;
        shader.uniforms.limeMask=limeMask;shader.uniforms.limeBox=limeBox;
        shader.fragmentShader='uniform sampler2D plasterMap,plasterNormal,limeMask;\nuniform vec4 limeBox;\n'+shader.fragmentShader.replace('void main() {',`
          #define PLASTER_TILE ${PLASTER_TILE.toFixed(2)}
          #define PLASTER_RELIEF 1.25
          const mat2 plasterTurn=mat2(.8387,.5446,-.5446,.8387),plasterBack=mat2(.8387,-.5446,.5446,.8387);
          void main() {`).replace('#include <map_fragment>',`
          ${portOpenings(data)}
          float limeCeiling=smoothstep(-.45,-.85,houseNormal.y);
          vec2 limeN=houseNormal.xz;limeN=length(limeN)>.001?normalize(limeN):vec2(0.0);
          float limeF=texture2D(limeMask,(houseWorld.xz+limeN*.01-limeBox.xy)/(limeBox.zw-limeBox.xy)).r*step(abs(houseNormal.y),.5);
          vec3 plasterAxis=abs(houseNormal),plasterT=vec3(1.0,0.0,0.0),plasterB=vec3(0.0,1.0,0.0);vec2 plasterAt=houseWorld.xy;
          if(plasterAxis.y>max(plasterAxis.x,plasterAxis.z)){plasterAt=vec2(houseWorld.x,-houseWorld.z);plasterB=vec3(0.0,0.0,-1.0);}
          else if(plasterAxis.x>plasterAxis.z){plasterAt=vec2(-houseWorld.z,houseWorld.y);plasterT=vec3(0.0,0.0,-1.0);}
          vec2 plasterUvA=plasterAt/PLASTER_TILE,plasterUvB=plasterTurn*plasterAt/(PLASTER_TILE*1.61)+vec2(.37,.61);
          float plasterAmount=mix(.22,1.04,limeF);
          // Broad overlapping passes of limewash. Keep the white ceilings clean.
          vec2 sweep=plasterAt*vec2(4.6,6.1);
          float trowel=sin(sweep.x+.68*sin(sweep.y*.82))*cos(sweep.y*.44+sin(sweep.x*.42));
          diffuseColor.rgb*=1.+limeF*trowel*vec3(.018,.021,.023);
          diffuseColor.rgb*=1.0+((texture2D(plasterMap,plasterUvA).rgb*1.9922-1.0)+(texture2D(plasterMap,plasterUvB).rgb*1.9922-1.0)*.7)*plasterAmount;
          #ifdef USE_MAP
          float lime=(texture2D(map,vMapUv).r-.5)*.5+(texture2D(map,vMapUv*.37+vec2(.31,.17)).r-.5)*.4;
          diffuseColor.rgb*=1.0+lime*mix(.44,.28,limeCeiling)*limeF*vec3(.92,1.0,1.15);
          #endif
          // White plastic paint (#f2efea) where there is no lime (#e0d3c8).
          diffuseColor.rgb*=mix(vec3(1.19,1.326,1.424),vec3(1.0),limeF);`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          {vec2 plasterTilt=((texture2D(plasterNormal,plasterUvA).xy*2.0-1.0)+plasterBack*(texture2D(plasterNormal,plasterUvB).xy*2.0-1.0)*.7)*PLASTER_RELIEF*plasterAmount;
          vec3 plasterN=inverseTransformDirection(normal,viewMatrix);
          normal=normalize((viewMatrix*vec4(normalize(plasterN+plasterT*plasterTilt.x+plasterB*plasterTilt.y),0.0)).xyz);}`);
      }
      if(kind==='floor'||kind==='wood'){
        shader.uniforms.oakTint=finishes.oakTint;
        shader.fragmentShader='uniform vec3 oakTint;\n'+shader.fragmentShader;
      }
      if(kind==='floor'){
        // H01 pavements: oak planks (no herringbone) in bedrooms, the play room, their
        // hall and the closet beside the kitchen. Keep the existing 1.20 m
        // module at 45° here. H01 lists 90 cm, the supply estimate lists 120 cm.
        Object.assign(shader.uniforms,{floorPalette,floorOrigin,floorGrid,floorAxes,floorKind});
        shader.uniforms.poreMap=poreMap;
        shader.uniforms.stoneGrainMap=stoneGrainMap;
        shader.fragmentShader=floorGLSL+'float floorRect(vec2 p,vec4 r){return step(r.x,p.x)*step(p.x,r.z)*step(r.y,p.y)*step(p.y,r.w);}\n'+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          vec2 floorAt=houseWorld.xz;
          float porcelainMask=(1.0-clamp(floorRect(floorAt,vec4(-2.0,-12.0,5.113,-5.896))+floorRect(floorAt,vec4(13.019,-12.0,20.0,-4.799))
            +floorRect(floorAt,vec4(15.008,-5.0,16.774,-3.664))+floorRect(floorAt,vec4(5.084,-3.674,7.295,1.0))
            +floorRect(floorAt,vec4(4.783,-2.791,5.113,1.0)),0.0,1.0));
          // H01 rev05 lays the porcelain in the bedrooms' hall too, up to both door lines.
          porcelainMask=max(porcelainMask,float(floorKind==1.)*floorRect(floorAt,vec4(15.002,-5.650,16.774,-3.664)));
          // Long pale planks of natural oak, warm honey as in the renders.
          float oakValue=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
          vec3 oakFloor=mix(vec3(oakValue),diffuseColor.rgb,.9)*vec3(1.14,1.0,.83)*1.30;
          // Setting-out point and direction of the chosen floor (FLOORS in pavimento.mjs).
          vec2 porcelainAt=floorAt-floorOrigin;
          vec2 porcelainUv=floorAxes*porcelainAt/floorGrid.x+floorGrid.z;
          float floorPore;vec2 grainSlope;
          vec3 porcelainFloor=stoneFloor(floorAt,porcelainUv,floorPore,grainSlope)*.96;
          // Vestidor en piedra y vitrinas (vitrinas.mjs): the vestidor interior
          // and its passage take the porcelain of the rest of the house instead of oak.
          porcelainMask=max(porcelainMask,clamp(floorRect(floorAt,vec4(5.084,-3.674,7.295,1.0))+floorRect(floorAt,vec4(4.783,-2.791,5.113,1.0)),0.0,1.0));
          // Integrate the 2 mm mortar strip over the projected pixel in metres.
          // The nearest signed edge is also the origin of the eased rim normal.
          vec2 jointAt=fract(porcelainUv)*floorGrid.x;
          vec2 outerD=jointAt-floorGrid.x*step(vec2(.5*floorGrid.x),jointAt);
          vec2 innerD=jointAt-floorGrid.x*floorGrid.y;
          vec2 signedD=mix(outerD,innerD,lessThan(abs(innerD),abs(outerD)));
          vec2 halfPixel=max(.5*floorGrid.x*fwidth(porcelainUv),vec2(.00003));
          vec2 line=clamp((min(signedD+halfPixel,vec2(.001))-max(signedD-halfPixel,vec2(-.001)))/(2.*halfPixel),0.,1.);
          float porcelainJoint=1.-(1.-line.x)*(1.-line.y);
          porcelainFloor=mix(porcelainFloor,floorKind>1.5?vec3(.085,.062,.050):vec3(.39,.335,.28),porcelainJoint);
          // The planks run north to south. Use a slow streak across each
          // strip rather than stamping disconnected noise on individual triangles.
          float rayOak=sin(28.*floorAt.x+.72*sin(2.4*floorAt.y));
          oakFloor*=oakTint*(1.+.025*rayOak);
          diffuseColor.rgb=mix(oakFloor,porcelainFloor,porcelainMask);
        `);
        // Matte finish. The recessed joint and fine pores scatter the diffuse light.
        // No planar reflection or relief taken from the layout photograph.
        shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          float matteTile=mix(.845+.082*floorPore,.96,porcelainJoint);
          roughnessFactor=mix(clamp(.68+.30*roughnessFactor,.68,.91),matteTile,porcelainMask);`)
          .replace('#include <normal_fragment_maps>',THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;','mapN.xy *= normalScale*(1.0-porcelainMask);')+`
          if(porcelainMask>0.0){
            vec2 rimWidth=vec2(.0012)+2.*halfPixel;
            vec2 t=clamp((abs(signedD)-.001+halfPixel)/rimWidth,0.,1.);
            vec2 slope=sign(signedD)*6.*t*(1.-t)*(.00032/rimWidth)*(1.-line.yx);
            vec2 tilt=floorAxes*slope+grainSlope*(1.-porcelainJoint);
            normal=normalize(normal-porcelainMask*(viewMatrix*vec4(tilt.x,0.,tilt.y,0.)).xyz);
          }`);
      }
      if(kind==='wood'){
        // Recibidor en cal (owner's variant of 26/10/2026, always on since 19/11): the oak panelling
        // between the recibidor doors (G13 C5, H03) and the strip over them read as lime
        // plaster, like the walls; doors, coat cupboard and niche stay oak. Same triangles
        // and baked light (the bake stores light, not colour), so nothing to rebake.
        const lime=new THREE.Color('#e0d3c8');
        shader.uniforms.recibidorCal=recibidorCal;shader.uniforms.plasterMap=plasterMap;
        shader.fragmentShader='uniform float recibidorCal;\nuniform sampler2D plasterMap;\nfloat calSpan(float z,float a,float b){return step(a-.002,z)*step(z,b+.002);}\n'+shader.fragmentShader.replace('void main() {',`void main() {
          vec3 calW=houseWorld,calN=houseNormal;
          float calPanel=step(14.983,calW.x)*step(calW.x,15.004)*step(calW.y,2.205)*step(.5,max(-calN.x,abs(calN.z)))
            *clamp(calSpan(calW.z,-4.7499,-4.6398)+calSpan(calW.z,-3.84,-3.2498)+calSpan(calW.z,-2.45,-2.3499)+calSpan(calW.z,-1.7893,-1.6892)+calSpan(calW.z,-.8894,-.22),0.0,1.0);
          float calStrip=step(14.983,calW.x)*step(calW.x,15.004)*step(2.195,calW.y)*step(calW.y,2.305)*step(.5,-calN.x)*calSpan(calW.z,-4.7499,-.22);
          float cal=recibidorCal*max(calPanel,calStrip);`).replace('#include <map_fragment>',`#include <map_fragment>
        // Natural oak veneer of the renders (photographed white oak): sandy, muted, never orange.
        float veneerValue=dot(diffuseColor.rgb,vec3(.28,.59,.13));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(veneerValue),.12)*vec3(1.0,.975,.95);
        vec2 calAt=vec2(-calW.z,calW.y)/${PLASTER_TILE.toFixed(2)};
        vec3 calColour=vec3(${[lime.r,lime.g,lime.b].map(v=>v.toFixed(4))})*(1.0+(texture2D(plasterMap,calAt).rgb*1.9922-1.0));
        float fibre=0.;
        #ifdef USE_MAP
        vec2 fibreUv=vec2(vMapUv.x*310.,vMapUv.y*8.);
        float footprint=length(fwidth(fibreUv));
        fibre=sin(fibreUv.x*6.283+sin(fibreUv.y+fibreUv.x*.24)*1.3)*(1.-smoothstep(.24,1.52,footprint));
        #endif
        diffuseColor.rgb=mix(diffuseColor.rgb*oakTint*(1.+.016*fibre),calColour,cal);
      `).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor+.026*fibre,.92,cal);')
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nonPerturbedNormal,cal));');
      }
      if(kind==='wallTile'){
        // H03 wall porcelain (baths and showers): the floor's porcelain in 120 cm squares
        // laid square on the wall without the decorative bands.
        shader.uniforms.porcelainMap=porcelainMap;
        shader.fragmentShader=porcelainGLSL+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          vec3 tileN=abs(houseNormal);
          vec2 tileAt=tileN.x>tileN.z?vec2(houseWorld.z,houseWorld.y):vec2(houseWorld.x,houseWorld.y);
          if(tileN.y>.5)tileAt=houseWorld.xz;
          vec2 tileUv=tileAt/1.20+vec2(.13,0.0),tileF=fract(tileUv);
          vec3 tileColour=wallPorcelain(tileUv)*.96;
          float tileEdge=min(min(tileF.x,1.0-tileF.x),min(tileF.y,1.0-tileF.y));
          float tileJoint=1.0-smoothstep(.0015,.0015+max(fwidth(tileEdge),1e-4)*1.5,tileEdge);
          diffuseColor.rgb=mix(tileColour,tileColour*.6,tileJoint);`);
      }
      if(kind==='lacquer'){
        const [sage,cream]=['#c6c4a6','#e6e0d6'].map(c=>new THREE.Color(c));
        shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
          float girlsRoom=step(15.78,houseWorld.x)*step(houseWorld.z,-4.80);
          float playRoom=step(13.0,houseWorld.x)*(1.0-step(15.78,houseWorld.x))*step(houseWorld.z,-4.70);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(${[cream.r,cream.g,cream.b].map(v=>v.toFixed(4))}),playRoom);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(${[sage.r,sage.g,sage.b].map(v=>v.toFixed(4))}),girlsRoom);
        `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          // Sprayed lacquer (colour not in the plan, satin kept neutral): a faint orange peel,
          // ~3 mm cells in world space, that breaks the probe reflection like a real panel. Faded
          // out once a cell is under two pixels, where it would only shimmer.
          {vec3 peelP=houseWorld*330.0,peelI=floor(peelP),peelF=fract(peelP);peelF=peelF*peelF*(3.0-2.0*peelF);
          float peel=mix(mix(mix(hashHouse(peelI.xy+peelI.z*7.1),hashHouse(peelI.xy+vec2(1.0,0.0)+peelI.z*7.1),peelF.x),
            mix(hashHouse(peelI.xy+vec2(0.0,1.0)+peelI.z*7.1),hashHouse(peelI.xy+vec2(1.0)+peelI.z*7.1),peelF.x),peelF.y),
            mix(mix(hashHouse(peelI.xy+(peelI.z+1.0)*7.1),hashHouse(peelI.xy+vec2(1.0,0.0)+(peelI.z+1.0)*7.1),peelF.x),
            mix(hashHouse(peelI.xy+vec2(0.0,1.0)+(peelI.z+1.0)*7.1),hashHouse(peelI.xy+vec2(1.0)+(peelI.z+1.0)*7.1),peelF.x),peelF.y),peelF.z);
          float peelFade=1.0-smoothstep(.5,1.0,length(fwidth(peelP)));
          vec3 peelGrad=vec3(dFdx(peel),dFdy(peel),0.0)*peelFade*.35;
          normal=normalize(normal-peelGrad);}`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=.46;');
      }
      if(kind==='wall'){
        let glow='float cove=0.0;';
        for(const i of data?.litCoves||[]){
          const [x0,z0,x1,z1,h]=data.coves[i];
          glow+=`{vec2 q=houseWorld.xz;vec2 lo=vec2(${x0.toFixed(5)},${z0.toFixed(5)}),hi=vec2(${x1.toFixed(5)},${z1.toFixed(5)});vec2 outer=max(max(lo-q,q-hi),vec2(0.0));float edge=min(min(abs(q.x-lo.x),abs(q.x-hi.x)),min(abs(q.y-lo.y),abs(q.y-hi.y)));cove+=exp(-edge*7.0-length(outer)*13.0-abs(houseWorld.y-${(h+.07).toFixed(3)})*6.0)*.42;}`;
        }
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',glow+'\noutgoingLight+=vec3(1.0,.62,.32)*cove;\n#include <opaque_fragment>');
      }
    };m.customProgramCacheKey=()=>kind||'plain';
  if(['fabric','linen','rug'].includes(kind))m.defines={USE_UV:''};
  return m;
}
const mats={wall:material('#e0d3c8','wall',.92),stone:material('#ebe5dc','kitchenStone',.5),kitchenStone:material('#f2e7d7','stone',.38),floor:material('#ffffff','floor',.62),
  wood:material('#ffffff','wood',.51),terrace:material('#d6d5d1','terrace',.78),white:material('#ece8e0'),fabric:material('#aa9f98','fabric',.9),linen:material('#ece8e1','linen',.93),
  bronze:material('#5e4733',null,.36),dark:material('#28251f','trim',.42),glass:glassMaterial(),
  led:new THREE.MeshStandardMaterial({color:'#ffe1a3',emissive:'#ffc98a',emissiveIntensity:9}),
  sage:material('#797e59','fabric'),lacquer:material('#d8ccba','lacquer',.58),rug:material('#b8aa95','rug',.96),
  blackstone:material('#39362d','stone',.35),clay:material('#a9613f',null,.65),curtain:material('#e9e0cf','fabric')};
// F05 opal globes. Fresnel rolloff and the shadow from the brass socket
// are restricted to the three glass spheres, even when fixtures share a mesh.
mats.led.onBeforeCompile=sh=>{
  wireLamp(sh);
  sh.vertexShader='varying vec3 fixture;\n'+sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nfixture=(modelMatrix*vec4(transformed,1.)).xyz;');
  sh.fragmentShader='varying vec3 fixture;\n'+sh.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 hub=fixture.x>5.?vec3(11.818,1.72,-6.44):vec3(.74,1.24,fixture.z< -7.7?-8.999:-6.422);
    vec3 opal=(fixture-hub)/(fixture.x>5.?.17:.09);
    if(dot(opal,opal)<1.1 && totalEmissiveRadiance.r>.1){
      float cosine=max(0.,dot(normalize(opal),normalize(cameraPosition-fixture)));
      float socket=1.-.75*smoothstep(.71,1.,opal.y);
      vec3 bulb=totalEmissiveRadiance*(.26+.92*pow(cosine,.73))*socket;
      outgoingLight=bulb+min(vec3(.33),totalDiffuse)*.37+totalSpecular;
    }
    #include <opaque_fragment>`);
};
mats.led.customProgramCacheKey=()=>'opal';
Object.assign(mats,{
  kitchenFabric:material('#a69a89','fabric',.94),shirt:material('#8ea7c6','linen',.9),
  kitchenBronze:material('#66513a',null,.38),kitchenDark:material('#262622',null,.42),
  ovenGlass:material('#141916',null,.20),ovenWindow:material('#202820',null,.27),
  ovenDisplay:material('#556158',null,.38),sinkSteel:material('#969c95',null,.36),hobMark:material('#575a52',null,.4)
});
mats.kitchenBronze.metalness=.72;mats.sinkSteel.metalness=.72;mats.ovenGlass.metalness=.28;
// Separate cream stone uses continuous metric UVs and matching surface maps.
mats.kitchenStone=material('#e9e1d6','kitchenStone',.55);
// Kitchen island, worktops and tall panel (region kitchen): cross-cut travertine.
mats.kitchenCrosscut=material('#e9f2ff','crosscut',.5);
mats.bronze.metalness=.65;
// Proyecto de ejecución: textured melamine (wardrobe interiors), anthracite (kitchen
// interiors), wall porcelain, and the cabinet LED strips the bake leaves out (they only
// glow when a front opens).
Object.assign(mats,{melamine:material('#ded8cd',null,.75),anthracite:material('#3b3a37',null,.6),wallTile:material('#ffffff','wallTile',.72),
  ledStrip:new THREE.MeshStandardMaterial({color:'#ffe1a3',emissive:'#ffcf96',emissiveIntensity:4})});
mats.ledStrip.onBeforeCompile=wireLamp;
// E01-E03 bicolour aluminium; M2 mirror leaves (probe reflections, no second pass).
mats.ral9001=material('#e9e2d0',null,.45);mats.facadeGold=material('#a88a52',null,.4);mats.facadeGold.metalness=.6;
mats.mirrorLeaf=new THREE.MeshStandardMaterial({color:'#e4e4de',metalness:1,roughness:.18});
// K01-K02 mirrors (silvered glass, probe reflections); I02 finishes: Tece flush plates
// in gloss white, taps in brushed nickel (G4, G5), raw brushed metal (G3), copper (G7).
// The room probes give these small mirrors almost no reflection (a black pane), so they
// read as pale silvered glass: probe-lit grey with a glossy sheen, no second pass.
mats.mirror=new THREE.MeshStandardMaterial({color:'#b9bcba',metalness:.35,roughness:.12});
Object.assign(mats,{glossWhite:material('#f3f1ec',null,.14),nickel:material('#bdb8ae',null,.3),rawMetal:material('#93897b',null,.4),copper:material('#b39280',null,.36)});
mats.nickel.metalness=.9;mats.rawMetal.metalness=.85;mats.copper.metalness=.9;
// Wet-zone slabs share the floor: porcelain of the H01 plan.
mats.tile=mats.floor;
mats.curtain.transparent=true;mats.curtain.opacity=.62;mats.curtain.depthWrite=false;mats.curtain.userData.translucency=.75;

// Every surface map is requested (and decoded off the main thread) when the page starts;
// surfaceTextures assigns them once the renderer exists.
function loadSurfaceMaps(){
  const image=loadImageTexture;
  const sets=[['laminate_floor_02',['floor'],.59,.28,'2k'],['marble_01',['blackstone'],.55,.12]].map(([asset,targets,scale,strength,colour='1k'])=>
    Promise.all([['diff',colour],['nor_gl','1k'],['rough','1k']].map(([c,r])=>image(`./assets/textures/${asset}_${c}_${r}.${r==='2k'?'webp':'jpg'}`))).then(maps=>({maps,targets,scale,strength})));
  return Promise.all([Promise.all(sets),
    image('./assets/textures/porcelanico-zonas-comunes.jpg?v=159977ecc6',{flipY:false}),
    image('./assets/textures/piedra-referencia.png?v=e15e5f63b1',{flipY:false}),
    image('./assets/textures/piedra.webp?v=cc85a1c3a1'),
    // Shared flipped bitmaps, including the bedroom veneer.
    Promise.all([image('./assets/polyhaven/white_oak_veneer/white_oak_veneer_diff_1k.webp?v=2fbb230119'),
      ...['nor_gl','rough'].map(m=>image(`./assets/polyhaven/white_oak_veneer/white_oak_veneer_${m}_1k.webp`))]),
    image('./assets/textures/travertine.webp?v=2bc29d0cfa'),
    Promise.all(['stone_crosscut','stone_crosscut_nor'].map(n=>image(`./assets/textures/${n}.webp`))),
    Promise.all(['./assets/textures/limewash.webp?v=76a3d72611',...(limeByPiece?[]:['./assets/textures/plaster.webp?v=c910d3af3d',
      './assets/textures/plaster_nor.webp?v=70c8c6dff6']),'./assets/textures/white_plaster_02_rough_1k.jpg?v=4ff1fe957c'].map(n=>image(n))),
    image('./assets/cal-mask.png?v=68aeaac54e',{flipY:false}),limeByPiece?limePieces():null]);
}
async function surfaceTextures(loading){
  const [sets,porcelain,pores,grain,oak,stone,[crosscut,crosscutNor],walls,mask,pieces]=await loading;
  const lime=walls[0],plasterRough=walls.at(-1),[plaster,plasterNor]=pieces?layLime(renderer,compressor,pieces,Math.min(8,renderer.capabilities.getMaxAnisotropy())):walls.slice(1,3);
  for(const {maps,targets,scale,strength} of sets){
    maps.forEach((t,i)=>{t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(scale,scale);t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());if(i===0)t.colorSpace=THREE.SRGBColorSpace;});
    for(const key of targets){mats[key].map=maps[0];mats[key].normalMap=maps[1];mats[key].roughnessMap=maps[2];mats[key].normalScale.set(strength,strength);mats[key].needsUpdate=true;}
    // H01 draws the oak boards running north-south: the laminate's planks run along u.
    if(targets.includes('floor'))maps.forEach(t=>{t.rotation=Math.PI/2;});

  }
  porcelain.colorSpace=THREE.SRGBColorSpace;porcelain.wrapS=porcelain.wrapT=THREE.ClampToEdgeWrapping;
  porcelain.anisotropy=Math.min(16,renderer.capabilities.getMaxAnisotropy());porcelainMap.value=porcelain;
  floorPalette.value=measureFloorPalette(porcelain.image);
  // Both are signal maps. The shader removes the local mean in sample
  // space, then modulates the linear base colour from the layout photo.
  pores.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());poreMap.value=floorMaps.actual=pores;
  await setFloor(settings.suelo);
  grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
  grain.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());stoneGrainMap.value=grain;
  // Dedicated veneer: no flooring seams on cabinetry, doors, tables or slats.
  // Photographed CC0 white oak veneer (Poly Haven), 50 cm tile, vertical grain; its own
  // normal and roughness give the satin sheen and pores the renders show.
  oak.forEach((t,i)=>{t.colorSpace=i?THREE.NoColorSpace:THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(2,2);t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());});
  {const m=mats.wood;m.map=oak[0];m.normalMap=oak[1];m.roughnessMap=oak[2];m.normalScale.set(.72,.72);m.bumpMap=null;m.needsUpdate=true;}
  stone.colorSpace=THREE.SRGBColorSpace;stone.wrapS=stone.wrapT=THREE.RepeatWrapping;stone.anisotropy=8;
  for(const key of ['kitchenStone','stone']){mats[key].map=stone;mats[key].bumpMap=stone;mats[key].bumpScale=.0012;mats[key].needsUpdate=true;}
  for(const t of [crosscut,crosscutNor]){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());}
  crosscut.colorSpace=THREE.SRGBColorSpace;mats.kitchenCrosscut.map=crosscut;mats.kitchenCrosscut.needsUpdate=true;crosscutNormal.value=crosscutNor;
  // Walls: lime plaster colour and relief (shader uniforms), limewash clouds as the
  // map and the roughness of Poly Haven's White Plaster 02.
  for(const t of [lime,plaster,plasterNor,plasterRough]){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());}
  lime.repeat.set(.6,.6);plasterRough.repeat.set(.8,.8);plasterMap.value=plaster;plasterNormal.value=plasterNor;
  mats.wall.map=lime;mats.wall.roughnessMap=plasterRough;mats.wall.needsUpdate=true;
  // H03 lime-paint mask (export_world.py, acabados.py): 1 cm per pixel over data.limeMask.box.
  mask.format=THREE.RedFormat;mask.generateMipmaps=false;mask.minFilter=mask.magFilter=THREE.LinearFilter;mask.colorSpace=THREE.NoColorSpace;limeMask.value=mask;
  if(data?.limeMask)limeBox.value.set(...data.limeMask.box);
  // Bouclé, slub linen and knotted rug read as real textiles at walking distance.
  for(const [key,kind] of [['fabric','fabric'],['kitchenFabric','fabric'],['sage','fabric'],['clay','fabric'],['linen','linen'],['shirt','linen'],['rug','rug']]){
    const m=mats[key];m.map=textile(kind);m.normalMap=textileNormal(kind);m.normalScale.setScalar(textileNormalScale[kind]);m.bumpMap=null;m.needsUpdate=true;
  }

}

function box(group,w,h,d,x,y,z,mat){
  const geo=new THREE.BoxGeometry(w,h,d),uv=geo.getAttribute('uv'),pos=geo.getAttribute('position'),norm=geo.getAttribute('normal');
  for(let i=0;i<uv.count;i++){
    if(Math.abs(norm.getY(i))>.5)uv.setXY(i,pos.getX(i),-pos.getZ(i));
    else uv.setXY(i,Math.abs(norm.getX(i))>.5?-pos.getZ(i):pos.getX(i),pos.getY(i));
  }
  const o=new THREE.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=mat!==mats.glass;o.receiveShadow=true;group.add(o);return o;
}
// Studio screen after render 4: warm bronze-oak profiles, paired stiles at every joint,
// rails at hand and transom height and arched side lites with an inner concentric arc.
// M3 (G06): oak frame 3.00 x 2.20, rails at 0.78 and 1.87, arcs of 0.30 at the top corners.
const STUDY={frame:.035,stile:.026,depth:.045,rails:[.78,1.87],height:2.20,side:.11,radius:.30};
const studyFrame=material('#ffffff','wood',.55);
function studyPanel(group,width,height){
  const {stile,depth,rails}=STUDY;
  box(group,width-.02,height-.02,.010,width/2,height/2,0,mats.glass);
  for(const x of [stile/2,width-stile/2])box(group,stile,height,depth,x,height/2,0,studyFrame);
  for(const y of [.015,...rails,height-.015])box(group,width,.032,depth,width/2,y,0,studyFrame);
  // G06 draws no pull on the M3 leaves.
}
function leaf(width,height,glass,door){
  const group=new THREE.Group();
  if(glass&&door?.name==='Estudio')studyPanel(group,width,height);
  else if(door?.finish==='mirror'){
    // M2 (G05): mirror leaf in a slim Rimex bronze frame, the same on both faces.
    box(group,width-.03,height-.03,.012,width/2,height/2,0,mats.mirrorLeaf);
    // The stiles reach 4 mm past the leaf's ends: 3 mm from the bronze posts (7 mm before, a slot of light).
    for(const x of [.008,width-.008])box(group,.024,height,.032,x,height/2,0,mats.bronze);
    for(const y of [.01,height-.01])box(group,width,.02,.032,width/2,y,0,mats.bronze);
  }
  else if(glass){
    box(group,width-.035,height-.035,.014,width/2,height/2,0,mats.glass);
    const terrace=door?.name?.startsWith('Terraza');
    // E01-E03: bicolour aluminium, RAL 9001 on the room side and gold outside. The
    // room is +Z in the world; a leaf drawn westwards (E3) has its local +Z outside.
    const room=terrace&&door.b[0]<door.a[0]?-1:1;
    const profile=(w,h,x,y,depth=.035)=>{
      if(!terrace)return box(group,w,h,depth,x,y,0,mats.bronze);
      box(group,w,h,depth/2,x,y,room*depth/4,mats.ral9001);box(group,w,h,depth/2,x,y,-room*depth/4,mats.facadeGold);
    };
    for(const x of [.012,width-.012])profile(terrace?.05:.024,height,x,height/2);
    for(const y of terrace?[.025,height-.025]:[.012,height-.012,.73,height-.40])profile(width,terrace?.05:.020,width/2,y,.034);
  }else{
    // Floor-to-ceiling oak leaf with fine shadow gaps.
    box(group,width-.008,height-.012,.046,width/2,height/2,0,mats.wood);
    for(const x of [.003,width-.003])box(group,.003,height,.048,x,height/2,0,mats.dark);
  }
  mejorarHoja(THREE,group,door,width,height,mats);
  // An invisible full panel makes even thin glass easy to select.
  const hit=box(group,width,height,.055,width/2,height/2,0,new THREE.MeshBasicMaterial({visible:false}));
  hit.userData.door=door;group.traverse(o=>{if(o.isMesh)o.userData.door=door;});
  return group;
}
function poseDoor(d,t){
  const seg=doorSegments(d,t);
  seg.forEach(([a,b],i)=>{const g=d.groups[i];g.position.set(a[0],d.base||0,a[1]);g.rotation.y=-Math.atan2(b[1]-a[1],b[0]-a[0]);});
  return seg;
}
function placeDoor(d,t){d.polys=poseDoor(d,t).map(([a,b])=>footprint(a,b));}
// The light behind a door is solved before it opens (tiempo-real.mjs foresee).
const foresee=(d,goal)=>live?.foresee(d,goal,t=>{poseDoor(d,t);for(const g of d.groups)g.updateMatrixWorld(true);});
function setupDoors(){
  doors=data.doors.map(spec=>{
    const t=spec.open||0,d={...spec,t,goal:t,groups:[],polys:[]};
    const n=d.panels||1,w=Math.hypot(d.b[0]-d.a[0],d.b[1]-d.a[1])/n;
    for(let i=0;i<n;i++){const g=leaf(w,d.height,d.glass,d);d.groups.push(g);scene.add(g);runtimeObjects.push(g);}
    placeDoor(d,t);return d;
  });
  // E01-E03 (E02): the fixed 0.10 m frame round each terrace opening, the leaves inside it;
  // bicolour like the leaves, RAL 9001 to the room (+z) and gold outside.
  for(const d of doors){
    const f=d.frame;if(!f)continue;
    const g=new THREE.Group(),L=Math.hypot(f.b[0]-f.a[0],f.b[1]-f.a[1]),w=f.width,h=f.top-f.base,depth=.07;
    g.position.set(f.a[0],f.base,f.a[1]);g.rotation.y=-Math.atan2(f.b[1]-f.a[1],f.b[0]-f.a[0]);
    const piece=(bw,bh,x,y)=>{box(g,bw,bh,depth/2,x,y,depth/4,mats.ral9001);box(g,bw,bh,depth/2,x,y,-depth/4,mats.facadeGold);};
    piece(w,h,w/2,h/2);piece(w,h,L-w/2,h/2);piece(L-2*w,w,L/2,h-w/2);piece(L-2*w,w,L/2,w/2);
    scene.add(g);runtimeObjects.push(g);
  }
  studyScreenGroup('Mampara estudio',data.fixedStudy,'Estudio',STUDY.height);
}
function studyScreenGroup(name,span,doorName,h){
  const [a,b]=span,g=new THREE.Group(),length=Math.hypot(b[0]-a[0],b[1]-a[1]);g.name=name;
  g.position.set(a[0],0,a[1]);g.rotation.y=-Math.atan2(b[1]-a[1],b[0]-a[0]);scene.add(g);runtimeObjects.push(g);
  const study=doors.find(d=>d.name===doorName),along=p=>((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/length;
  const {frame:f,stile,depth,rails,side,radius:r}=STUDY,doorFrom=along(study.a),doorTo=along(study.b);
  const extrude=(shape,z=0,mat=studyFrame,d=depth)=>{
    const geo=new THREE.ExtrudeGeometry(shape,{depth:d,bevelEnabled:false,curveSegments:24});geo.translate(0,0,z-d/2);
    const o=new THREE.Mesh(geo,mat);o.castShadow=mat!==mats.glass;o.receiveShadow=true;g.add(o);return o;
  };
  const arched=(inset,x0=inset,x1=length-inset)=>{
    const s=new THREE.Shape(),rr=r-inset;
    s.moveTo(x0,inset);s.lineTo(x1,inset);
    if(x1>length-r)s.lineTo(x1,h-r),s.absarc(length-r,h-r,rr,0,Math.PI/2,false);else s.lineTo(x1,h-inset);
    if(x0<r)s.lineTo(r,h-inset),s.absarc(r,h-r,rr,Math.PI/2,Math.PI,false);else s.lineTo(x0,h-inset);
    s.lineTo(x0,inset);return s;
  };
  // Outer frame with rounded upper corners, sill included.
  const outer=arched(0);outer.holes.push(arched(f));extrude(outer);
  // Fixed glazing on both sides of the French pair.
  for(const [x0,x1] of [[f,doorFrom],[doorTo,length-f]])extrude(arched(f,x0,x1),0,mats.glass,.010);
  // Stiles at the door opening; rails across the fixed panels.
  box(g,stile,h-2*f,depth,doorFrom-stile/2,h/2,0,studyFrame);box(g,stile,h-2*f,depth,doorTo+stile/2,h/2,0,studyFrame);
  for(const y of rails)for(const [x0,x1] of [[f,doorFrom],[doorTo,length-f]])box(g,x1-x0,.032,depth,(x0+x1)/2,y,0,studyFrame);
  // Narrow side lite of each fixed panel: a stile `side` in from the jamb that turns
  // into an arc concentric with the frame's corner and runs on as a top rail.
  const ri=r-side;
  for(const [x,cx,a0,a1,x0,x1] of [[side,r,Math.PI/2,Math.PI,r,doorFrom],[length-side,length-r,0,Math.PI/2,doorTo,length-r]]){
    const arc=new THREE.Shape();
    arc.absarc(cx,h-r,ri+stile/2,a0,a1,false);arc.absarc(cx,h-r,ri-stile/2,a1,a0,true);extrude(arc);
    box(g,stile,h-r-f,depth,x,(h-r+f)/2,0,studyFrame);
    box(g,x1-x0,stile,depth,(x0+x1)/2,h-side,0,studyFrame);
  }
  g.traverse(o=>{if(o.isMesh)staticMeshes.push(o);});
  return g;
}
// Every texture the scene draws with goes to the GPU now (while the GPU process compiles
// the programs) rather than during the first capture. Same data: only the time changes.
const uploaded=new Set();
function drawnTextures(){
  const seen=new Set(),visit=t=>{if(t?.isTexture&&!t.isRenderTargetTexture&&t.version>0)seen.add(t);};
  scene.traverse(o=>{
    for(const m of [o.material].flat()){
      if(!m)continue;for(const v of Object.values(m))visit(v);
      for(const u of Object.values(renderer.properties.get(m).uniforms||m.uniforms||{}))visit(u?.value);
    }
  });
  return seen;
}
async function uploadTextures(onProgress){
  const seen=drawnTextures();
  let completed=0;
  const batch=Math.ceil(seen.size/10);
  for(const texture of seen){
    renderer.initTexture(texture);uploaded.add(texture);
    completed++;
    if(onProgress&&completed%batch===0&&completed<seen.size)await onProgress(completed/seen.size);
  }
}
// Once every material has its program, and with it the whole list of its textures: compressed on
// the GPU, and their decoded images let go. `rest`: awaited between one and the next.
let compressor=null;
async function settleTextures(rest){
  const seen=drawnTextures();
  for(const t of seen)if(!renderer.properties.get(t).__webglTexture){renderer.initTexture(t);await rest?.();}
  // What the first pass sent and a later material replaced (the plain cloths of the beds).
  for(const t of uploaded)if(!seen.has(t))t.dispose();
  uploaded.clear();
  if(!mobile){
    if(compressor)for(const step of comprimirTexturas(renderer,seen,compressor))await rest?.();
    compressor=null;
    for(const t of seen){const im=t.image;if(!t.generateMipmaps||t.isDataTexture)continue;if(im instanceof ImageBitmap)im.close();else if(im instanceof HTMLCanvasElement)im.width=im.height=1;}
  }
  soltarImagenes({scene,renderer,olvida:c=>{olvidaImagenes(c);lightmap.olvida?.(c);}});
  performance.mark('casa:texturas-listas');
}
function activeDoorPolys(){
  return doors.flatMap(d=>d.polys).concat(ventanas?.polys()||[],cotidianos?.obstacles||[],fronts.polys());
}
// Glass doors (the shower's) do not hide the mirror.
function opaqueDoorPolys(){return doors.filter(d=>d.active!==false&&!d.glass).flatMap(d=>d.polys);}
function shown(o){for(let n=o;n;n=n.parent)if(!n.visible)return false;return true;}
function startRenderer(){
  // Only a full-screen quad reaches the canvas. The HDR scene has its own MSAA.
  renderer=new THREE.WebGLRenderer({canvas,antialias:false,depth:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,mobile?1.5:2));renderer.setSize(innerWidth,innerHeight);
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.AgXToneMapping;renderer.toneMappingExposure=1;
  renderer.info.autoReset=false;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  // Checked before its first draw, each program costs four synchronous round trips to the
  // GPU process: reportShaderErrors does it once the tour is ready.
  renderer.debug.checkShaderErrors=false;renderer.letShadersGo=!mobile;
  // Its program goes first in the queue: asked for after the others, it would wait for all of them.
  if(!mobile)compressor=crearCompresor(renderer.getContext());
  // Anything asked of the GPU once they are in the queue waits for all of them.
  renderer.capabilities.getMaxAnisotropy();gpuName(renderer.getContext());
  if(!mobile)programsAhead(renderer,captureSize(renderer,mobile)).then(p=>{if(ready)p?.dispose();else renderer.programsAhead=p;performance.mark('casa:programas-pedidos');});
  if(window.loadProgress)window.loadProgress.between=()=>renderer.programsAhead?.tick();
}
async function initScene(buffer,bake){
  scene=new THREE.Scene();scene.background=new THREE.Color('#c4d7de');
  camera=new THREE.PerspectiveCamera(65,innerWidth/innerHeight,.035,580);camera.rotation.order='YXZ';
  // A single solar projection feeds both surface shadows and participating media.
  const sky=new THREE.HemisphereLight('#dfe9f2','#8a7a64',.9);scene.add(sky);
  const sun=new THREE.DirectionalLight('#ffe2bd',2.1);Object.assign(outdoor,{sky,sun});sun.castShadow=true;sunCamera(sun,mobile);scene.add(sun,sun.target);
  const hash=crypto.subtle.digest('SHA-256',buffer).then(h=>Array.from(new Uint8Array(h),v=>v.toString(16).padStart(2,'0')).join(''));
  lightmap=await loadLightmap(renderer,hash,lighting,{upCoves:(data.litCoves||[]).map(i=>data.coves[i]),prefetched:bake});
  reflections=new ReflectionProbes(probeRooms(data),captureSize(renderer,mobile));
  const grid=async file=>new Uint16Array(await (await fetch('./assets/'+file+'?v='+versionOf(file,lightmap.data.contextSha256))).arrayBuffer());
  localLight=field(data,lightmap.data.probes,...await Promise.all([grid(lightmap.data.dayOff.probes),grid(lightmap.data.night.probes)]));
  lighting.uniforms={...finishes,circuitField:{value:localLight.tex},circuitNight:{value:0},rollerLift:{value:new Float32Array(8).fill(1)},blindDay:{value:new THREE.Vector4(1,1,1,1)},...solar,...lightmap.probes.uniforms,...reflections.uniforms,...pocketUniforms(data)};
  mats.art=artwork();const sheer=curtainMaterial(mats.curtain);sheer.userData.translucency=.75;
  for(const [sourceIndex,spec] of data.meshes.entries()){
    if(spec.layer==='alternative')continue;
    const stride=data.stride||6,floats=new Float32Array(buffer.slice(spec.offset,spec.offset+4*spec.count*stride)),inter=new THREE.InterleavedBuffer(floats,stride),geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.InterleavedBufferAttribute(inter,3,0));geo.setAttribute('normal',new THREE.InterleavedBufferAttribute(inter,3,3));
    if(stride>=8)geo.setAttribute('uv',new THREE.InterleavedBufferAttribute(inter,2,6));
    // Sheers hang along the facade (x): their pleats turn the normals up to ±45°, which
    // striped them hard in the probe light. Soft cloth scatters more evenly: damp the
    // pleat component of the shading normals.
    if(spec.material==='curtain')for(let i=0;i<spec.count;i++){
      const o=i*stride+3,nx=floats[o]*.45,ny=floats[o+1],nz=floats[o+2],l=Math.hypot(nx,ny,nz)||1;
      floats[o]=nx/l;floats[o+1]=ny/l;floats[o+2]=nz/l;
    }
    geo.computeBoundingSphere();
    const key=spec.region==='kitchen'&&spec.material==='kitchenStone'?'kitchenCrosscut':spec.material;
    let finish=mats[key]||mats.wall;
    if(lightmap.bind(geo,sourceIndex))finish=lightmap.material(finish,key,spec.region);
    if(spec.region==='shared'&&['linen','fabric'].includes(spec.material))hideExportedBedding(geo);
    else if(spec.material==='curtain')finish=sheer;
    if(spec.material==='art'){const uv=geo.getAttribute('uv'),pos=geo.getAttribute('position');for(let i=0;i<uv.count;i++)uv.setXY(i,(pos.getZ(i)+7.543)/(36.8/51.53901216893343),(pos.getY(i)-.74)/1.21);}
    const mesh=new THREE.Mesh(geo,finish);mesh.userData.exported={material:spec.material,region:spec.region,layer:spec.layer,sourceIndex};
    mesh.receiveShadow=true;mesh.castShadow=!['glass','led','curtain'].includes(spec.material);scene.add(mesh);staticMeshes.push(mesh);
    renderer.programsAhead?.tick();
  }
  // Joinery fronts: per-vertex ids now, so room modules that split their meshes keep them.
  fronts=createFronts(THREE,{data,staticMeshes,scene});
  // The master bed dressing replaces the exported duvet, pillows and blanket.
  const bedding=await masterBedding();scene.add(bedding);runtimeObjects.push(bedding);bedding.traverse(o=>{if(o.isMesh)staticMeshes.push(o);});
  physics=new WorldPhysics([...kitchenColliders(data),{name:"Olivo comedor",poly:potFootprint}],data.floors);player=[...data.spawn];setupDoors();
  const m=data.vanityMirror;
  if(m){
    const mirror=new Reflector(new THREE.PlaneGeometry(m.width,m.top-m.bottom),{color:0xc9c9c9,textureWidth:512,textureHeight:512,clipBias:.003,multisample:0});
    mirror.position.set(m.center[0],(m.top+m.bottom)/2,m.center[1]);mirror.rotation.y=Math.PI;
    scene.add(mirror);staticMeshes.push(mirror);
    // The mirror draws the house a second time (rooms/bano.mjs): only while a line of sight reaches it.
    const walls=kitchenColliders(data).filter(c=>WALL_NAMES.test(c.name)),sight=mirrorSight(m,walls.map(c=>c.poly));
    mirror.userData.inSight=cam=>{const e=cam.matrixWorld.elements;return sight.visible([e[12],e[14]],opaqueDoorPolys());};
    // M2: the mirror leaves on either side of the vanity are coplanar with its mirror. A
    // closed leaf joins the reflection (the probes alone left them a dark grey); an
    // opening one leaves it and keeps its own probe reflection.
    const leaves=doors.filter(d=>d.finish==='mirror');
    mirrorSpan=()=>{
      let x0=m.center[0]-m.width/2,x1=m.center[0]+m.width/2;
      for(const d of leaves){
        if(d.t>.01)continue;
        const lo=Math.min(d.a[0],d.b[0])-.02,hi=Math.max(d.a[0],d.b[0])+.02;
        if(hi<=x0+.05)x0=Math.min(x0,lo);else if(lo>=x1-.05)x1=Math.max(x1,hi);
      }
      mirror.scale.x=(x1-x0)/m.width;mirror.position.x=(x0+x1)/2;
    };
    mirrorSpan();
    // The stretched mirror sits a few cm in front of the closed leaves and would catch the
    // aiming ray: a hit on it over a closed leaf targets that leaf (updateTarget).
    mirror.userData.leafAt=p=>leaves.find(d=>d.active!==false&&d.t<=.01&&p.x>=Math.min(d.a[0],d.b[0])&&p.x<=Math.max(d.a[0],d.b[0]))||null;
  }
  if(physics.blocked(player,activeDoorPolys()))throw Error('El punto de entrada no está libre.');
  camera.position.set(player[0],eye,player[1]);
  // HDR scene, contact occlusion, auto exposure, bloom, tone mapping and grain (post.mjs).
  composer=new Post(renderer,scene,camera,{grain:.006,contrast:.62,white:[.91,1,1.17]});composer.sun=sun;
  // The grain keeps its pattern: nothing in the picture changes unless something in the house does.
  composer.settings.stillGrain=true;
  // Night exposure: a lower key and floor so the auto exposure keeps it an evening (pools
  // of lamplight, dark corners) instead of lifting it back to daylight brightness.
  const {key,minExposure,contrast,vignette,white}=composer.settings;
  outdoor.post=[{key,minExposure,contrast,vignette,white},{key:.11,minExposure:.2,contrast:.5,vignette:.38,white:[1.06,1,.9]}];
  // A slow full-resolution still must not lower desktop light or mirror quality: on a
  // computer only the resolution adapts, to the chip and to the frames of the walk.
  const pinned=new URLSearchParams(location.search).get('calidad');
  composer.navigation=pinned===null;
  const reduce=$('reduceOnMove');
  reduce.parentElement.hidden=mobile||!composer.navigation;
  reduce.checked=settings.reduceOnMove;
  reduce.onchange=()=>{settings.reduceOnMove=reduce.checked;variants.guardar();};
  if(!mobile&&pinned===null)computerQuality();
  else{
  const levels=qualityLevels(renderer.getPixelRatio(),pinned!==null);
  let saved=0;try{saved=+localStorage.getItem('parque-quality')||0;}catch{}
  quality=new AdaptiveQuality(levels,{start:pinned!==null?+pinned:mobile?saved:0,fixed:pinned!==null,apply:applyQuality,
    save:i=>{try{localStorage.setItem('parque-quality',i);}catch{}}});
  }
  applyQuality(quality.level);
}
// Menu «Resolución»: automatic, or always full.
function computerQuality(){
  let saved=null;try{saved=JSON.parse(localStorage.getItem('parque-resolucion'));}catch{}
  quality=new ComputerQuality({base:renderer.getPixelRatio(),gpu:gpuName(renderer.getContext()),memory:navigator.deviceMemory,
    saved,save:v=>{try{localStorage.setItem('parque-resolucion',JSON.stringify(v));}catch{}},
    apply:()=>{applyQuality();composer.first=true;stir();}});
  quality.full=settings.fullResolution;
  const select=$('resolution');
  select.closest('label').hidden=false;select.value=quality.full?'full':'auto';
  select.onchange=()=>{settings.fullResolution=quality.full=select.value==='full';variants.guardar();quality.reset();applyQuality();composer.first=true;};
}
function applyQuality({ratio,samples,ao}=quality.level??{samples:4,ao:true}){
  // Keep the display, exposure and lighting independent of navigation speed.
  if(!quality.fixed){
    ao=true;
    if(!mobile)ratio=quality.ratio(innerWidth,innerHeight);
    composer.motionPixels=mobile?8e5:1.02e6;
  }
  composer.settings.ao=ao?1:0;tune();live?.quality(mobile||quality.fixed?quality.index:0);
  if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
  if(composer.sceneRT.samples!==samples){composer.sceneRT.samples=samples;composer.sceneRT.dispose();}
  const size=renderer.getDrawingBufferSize(new THREE.Vector2());composer.setSize(size.x,size.y);
}
// Project the real skyline at infinity. The park and streets use metric
// geometry and their own depth buffer all the way down to the pavement.
const loadViews=()=>Promise.all([
  loadImageTexture('./assets/vista-terraza.webp?v=4caf839e65'),
  loadImageTexture('./assets/vista-terraza-noche.webp?v=3392a2d48d'),
  loadImageTexture('./assets/parc-pnoa.jpg?v=8caa546f69')
]);
async function exterior(loading){
  const [tex,night,ground]=await loading;
  for(const t of [tex,night,ground]){
    t.colorSpace=THREE.SRGBColorSpace;
    t.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),4);
  }
  outdoor.ground=ground;
  const gradient=stops=>{const c=document.createElement('canvas');c.width=4;c.height=512;const g=c.getContext('2d',{willReadFrequently:true}),gr=g.createLinearGradient(0,0,0,512);
    for(const [t,col] of stops)gr.addColorStop(t,col);
    g.fillStyle=gr;g.fillRect(0,0,4,512);const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;return tex;};
  outdoor.skies=[gradient([[0,'#3469bd'],[.33,'#477dc6'],[.42,'#74a6db'],[.47,'#99bad5'],[.5,'#a7b4bf'],[.515,'#8d9588'],[.6,'#7e8873'],[1,'#6e7663']]),
    gradient([[0,'#05070f'],[.33,'#0f1423'],[.42,'#1d1f2c'],[.47,'#40353a'],[.5,'#57443a'],[.515,'#15141a'],[.6,'#0c0c0f'],[1,'#08080a']])];
  const dome=new THREE.Mesh(new THREE.SphereGeometry(150,32,24),new THREE.MeshBasicMaterial({map:outdoor.skies[0],side:THREE.BackSide,toneMapped:false,depthWrite:false}));
  dome.frustumCulled=false;dome.renderOrder=10;scene.add(dome);outdoor.dome=dome.material;outdoor.city={value:tex};outdoor.horizon=[tex,night];atmosphere(dome.material,outdoor.city);
  outdoorLight(timeOfDay.night);
}
// The seasonal renderer sets the sun direction and intensity before the first frame.
function outdoorLight(night){
  const {sky,sun}=outdoor;solar.skyScale.value=night?0:1;
  composer.settings.maxExposure=2.6;composer.settings.shadowAdapt=0;
  sky.color.set(night?'#3a4866':'#e4ecf3');sky.groundColor.set(night?'#1a1712':'#8a7f70');sky.intensity=night?.22:1.9;
  solar.seasonSun.value=0;
  sunCamera(sun,mobile);
  sun.intensity=0;
  if(night){sun.color.set('#a9bde0');sun.intensity=.18;}
  sunShadow(sun,night);
  renderer.shadowMap.needsUpdate=true;
  scene.background.set(night?'#06080f':'#c4d7de');
  Object.assign(composer.settings,outdoor.post[night?1:0],{haze:0,bloom:.075,base:.5,saturation:1});
  tune();
  if(outdoor.dome){
    outdoor.dome.color.setRGB(...(night?[1,1,1]:[3.4,3.4,3.4]));
    outdoor.city.value=outdoor.horizon[Number(night)];
    outdoor.dome.map=outdoor.skies[Number(night)];
  }
}
const lightMode=()=>settings.lamps||!lightmap.data.dayOff?'day':'dayoff';
// Unlit, the LED strips stop glowing and the curtain pockets stop washing the sheers.
const pocketPower=[];
function lampGlow(on){
  solar.lampsOn.value=on?1:0;
  circuitos?.reset(lightmap.mode);
  if(circuitos)live?.circuitsChanged(circuitos.levels);
  lighting.uniforms.pocketB.value.forEach((v,i)=>{pocketPower[i]??=v.y;v.y=on?pocketPower[i]:0;});
}
let timeSwitch=Promise.resolve();
function setLight(mode=lightMode()){
  timeSwitch=timeSwitch.then(async()=>{
    if(!ready||mode===lightmap.mode)return;
    notice(mode==='dayoff'?'Apagando las luces…':'Encendiendo las luces…');
    await lightmap.setMode(mode);
    lampGlow(mode!=='dayoff');
    liveSky();
    if(live)liveRecapture();else reflections.capture(renderer,scene);
    renderer.shadowMap.needsUpdate=true;idle(reportShaderErrors);
    notice(mode==='dayoff'?'Luces apagadas':'Luces encendidas');
  }).catch(e=>{
    console.error(e);notice('No se ha podido cambiar la luz.');
    variants.fijar('luces',lightmap.mode!=='dayoff');
  }).finally(syncLampsOption);
  return timeSwitch;
}

// A single solar clock drives the scene and the seasonal panel.
let live=null,liveModule=null;
function liveSky(refreshPanel=true){
  if(!live)return;
  // A dark sky changes the exterior independently of the user's lamp switch.
  const {sun,sky}=live.set({...liveClock,night:lightmap.mode==='night',lamps:circuitos.levels.some(Boolean)});
  const night=sky.scale===0;
  if(night!==timeOfDay.night){
    timeOfDay.night=night;outdoorLight(night);
    for(const fn of timeOfDay.listeners)fn(night);
  }
  // Allow the eye to adapt when looking into an interior lit only by
  // reflected daylight. The metering curve stays unchanged in bright rooms.
  composer.settings.maxExposure=timeOfDay.night?2.6:12;
  composer.settings.shadowAdapt=timeOfDay.night?0:.32;
  // The exterior keeps the solar colour. Compensate warm interior bounce as
  // a camera would, fading into the existing evening profile through twilight.
  const dayMix=THREE.MathUtils.smoothstep(sky.scale,0,.24);
  composer.settings.white=[1.035-.055*dayMix,1,.95+.11*dayMix];
  composer.settings.contrast=.43+.035*dayMix;
  composer.settings.bloom=.052;
  const direct=!timeOfDay.night&&sun.front;
  skySunDirection.value.fromArray(sun.dir);
  solar.seasonSun.value=direct?1:0;
  wing(liveClock.mode,true,timeOfDay.night,sky.scale);
  const light=outdoor.sun;
  if(!timeOfDay.night){
    const t=Math.max(0,Math.sin(sun.alt*Math.PI/180));
    light.position.copy(light.target.position).addScaledVector(skySunDirection.value,55);
    Object.assign(light.shadow.camera,{left:-11.6,right:11.6,bottom:-11.6,top:11.6,near:1,far:75});
    light.shadow.camera.updateProjectionMatrix();
    light.color.setRGB(1,.53+.4*Math.min(1,t*2),.27+.54*Math.min(1,t*2));
    light.intensity=direct?43*Math.exp(-.145/Math.max(.001,t)):0;
    outdoor.parkSun(false,sun.dir);
    outdoor.sky.intensity=1.9*sky.scale;solar.skyScale.value=sky.scale;
    outdoor.dome.color.setRGB(...sky.color.map(c=>c*(.14+3.26*sky.scale)));
  }
  // No direct sun on this side of the house: its shadow map would be multiplied by nothing.
  const lit=light.intensity>0;sunShadow(light,lit);scene.userData.sunOff=!lit;
  renderer.shadowMap.needsUpdate=true;
  if(refreshPanel&&solarPanel&&!$('estudioSol').hidden)solarPanel.refresh();
}
// Do not photograph the previous lighting while a door or the slider is moving.
let captureAfter=Infinity,liveDoors=0,aimed=null,aimedAt=0,lampEdit=false;
const pendingRooms=new Set();
let capturing=null,capturedRoom=0;   // the room being photographed, two faces a frame
let reflectedActive='';
function liveRecapture(){
  captureAfter=performance.now()+600;
  if(capturing){capturing=null;pendingRooms.add(capturedRoom);}   // half of it would show how things were
  // Refresh nearby cubes only. Distant rooms are recaptured on activation.
  const active=new Set(live?.active?.split('|'));
  reflections.rooms.forEach((room,i)=>{
    if(!live||active.has(room.name)||room.center.distanceToSquared(camera.position)<32)pendingRooms.add(i);
  });
}
function refreshLiveReflections(time){
  if(live&&!live.ready)return;
  // A room entering the active set now has its own live light. Replace the
  // reflection taken while it was still using the fallback illumination.
  if(live&&reflectedActive!==live.active){
    const was=new Set(reflectedActive.split('|')),now=new Set(live.active.split('|'));
    reflections.rooms.forEach(({name},i)=>{if(now.has(name)&&!was.has(name))pendingRooms.add(i);});
    reflectedActive=live.active;
    if(captureAfter===Infinity&&pendingRooms.size)captureAfter=time;
  }
  // A probe costs six scene draws and a PMREM. Keep it out of active turns.
  if(time<captureAfter||(playing&&time<movingUntil))return;
  if(capturing){if(capturing.next().done)capturing=null;return;}
  // One room after another, the closest first, instead of 90 scene draws at once.
  const distance=i=>reflections.rooms[i].center.distanceToSquared(camera.position);
  let nearest;
  for(const i of pendingRooms)if(nearest===undefined||distance(i)<distance(nearest))nearest=i;
  if(nearest!==undefined){
    pendingRooms.delete(nearest);
    capturing=reflections.captureSteps(renderer,scene,reflections.size,capturedRoom=nearest);
  }else{captureAfter=Infinity;reflections.rest();}
}
async function enableLive(initial){
  scene.updateMatrixWorld(true);
  live=await liveModule.createLiveLight({renderer,scene,data,lighting,mobile,refreshPicking,initial,mode:lightmap.mode,levels:circuitos.levels});
  composer.setContactField(live.contactField,live.uniforms);
  Object.assign(lighting.uniforms,live.uniforms);
  live.settledDoor=liveRecapture;
  live.quality(mobile||quality.fixed?quality.index:0);liveSky();
  liveModule.setLiveDefine(scene,true);
  if(mobile)for(let i=0;i<8;i++)live.frame(camera.position);
  else{
    const [x,y,z,angle,fov,shift]=visitViews[startIndex(new URLSearchParams(location.search).get('start'))].slice(3),a=previewYaw({x,y,z,angle,fov,shift},camera.aspect);
    live.ahead({x,y,z},new THREE.Vector3(-Math.sin(a),0,-Math.cos(a)));
  }
}
// Link errors, reported as three would at first draw (renderer.debug.checkShaderErrors).
const checkedPrograms=new Set();
const idle=fn=>(window.requestIdleCallback||setTimeout)(fn);
function reportShaderErrors(){
  const gl=renderer.getContext();
  for(const p of renderer.info.programs){
    if(checkedPrograms.has(p))continue;checkedPrograms.add(p);
    if(gl.getProgramParameter(p.program,gl.LINK_STATUS))continue;
    const [vs,fs]=gl.getAttachedShaders(p.program),log=s=>gl.getShaderInfoLog(s)?.trim()||'';
    console.error(`THREE.WebGLProgram: Shader Error ${gl.getError()} - VALIDATE_STATUS ${gl.getProgramParameter(p.program,gl.VALIDATE_STATUS)}\n\n`+
      `Program: ${p.name}\n\nProgram Info Log: ${gl.getProgramInfoLog(p.program)?.trim()||''}\n${log(vs)}\n${log(fs)}`);
  }
}

function pause(){
  if(!ready||!playing)return;playing=false;target=null;ventanas?.mute();$('dimmer').hidden=true;visit.position(...player);quality.reset();keys.clear();velocity=[0,0];touchVector=[0,0];dragLook=null;touchLook=null;joyId=null;$('joystick').firstElementChild.style.transform='';
  $('menu').hidden=false;$('crosshair').hidden=true;$('interaction').hidden=true;$('touch').hidden=true;$('enter').textContent='Continuar recorrido';screenMode.sync();
  if(document.pointerLockElement)document.exitPointerLock();$('enter').focus();
}
async function enter(){
  if(!ready)return;
  entryHeight=camera.position.y-eye;entryTime=0;
  if(preview){preview=false;pitch=-.095;camera.clearViewOffset();camera.fov=camera.aspect<1?72:57;camera.updateProjectionMatrix();}
  playing=true;roomTime=rayTime=1;quality.reset();$('menu').hidden=true;$('reset').hidden=false;$('crosshair').hidden=false;$('touch').hidden=!mobile;
  // Mouse capture and full screen both need the click: ask for them before any await.
  if(!mobile)Promise.resolve(canvas.requestPointerLock?.()).catch(()=>notice('Arrastra el ratón para mirar. W A S D para caminar.'));
  if(settings.fullscreen)screenMode.enter();screenMode.sync();
  if(settings.sound){try{audioCtx??=new (window.AudioContext||window.webkitAudioContext)();await audioCtx.resume();}catch{settings.sound=false;}}
}
function toggleProjection(screen){
  if(!screen)return notice('Acércate al salón o al dormitorio principal');
  if(!screen.goal&&screen.t<.24&&screen.blocked())return notice('Da un paso atrás para bajar la pantalla');
  screen.goal=1-screen.goal;
  notice((screen.goal?'Desplegando pantalla · ':'Recogiendo pantalla · ')+screen.name.split(' · ')[1]);
  rayTime=1;
}
function interact(){
  if(!playing)return;
  updateTarget();if(!target)return;
  if(cotidianos.screens.includes(target))return toggleProjection(target);
  if(ventanas.toggle(target)||circuitos.change(target)){rayTime=1;return;}
  if(fronts.list.includes(target))fronts.toggle(target);else target.goal=target.goal>.5?0:1;
  notice((target.media?(target.goal?'Encendiendo · ':'Apagando · '):(target.goal?'Abriendo · ':'Cerrando · '))+label(target.name));rayTime=1;
}
function label(s){return ({'Terraza salon':'Terraza · salón','Terraza comedor':'Terraza · comedor','Terraza izquierda':'Terraza','Bano secundario':'Baño','WC suite':'WC suite','Ducha suite':'Ducha suite','Suite izquierda':'Suite · vestidor','Suite derecha':'Suite · baño','Suite principal':'Dormitorio principal','Distribuidor dormitorios':'Distribuidor','Paso despensa bano':'Paso al baño','Dormitorio secundario':'Dormitorio niñas','Cortinas salón':'Cortinas · salón','Cortinas dormitorio':'Cortinas · dormitorio'})[s]||s;}
function step(){
  if(!settings.sound||!audioCtx||audioCtx.state!=='running')return;
  const now=audioCtx.currentTime,duration=.115,buffer=audioCtx.createBuffer(1,Math.floor(audioCtx.sampleRate*duration),audioCtx.sampleRate);
  const channel=buffer.getChannelData(0);for(let i=0;i<channel.length;i++)channel[i]=(Math.random()*2-1)*Math.exp(-i/channel.length*6);
  const noise=audioCtx.createBufferSource();noise.buffer=buffer;
  const filter=audioCtx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=350+Math.random()*120;
  const gain=audioCtx.createGain();gain.gain.setValueAtTime(.10,now);gain.gain.exponentialRampToValueAtTime(.001,now+duration);
  noise.connect(filter).connect(gain).connect(audioCtx.destination);noise.start(now);noise.stop(now+duration);
  noise.onended=()=>{noise.disconnect();filter.disconnect();gain.disconnect();};
}
// Keep the control under the same aim while the screen travels out of
// the centre of view. Release it on looking away, moving or pausing.
const screenAim=new THREE.Ray();
function updateTarget(){
  raycaster.setFromCamera({x:0,y:0},camera);
  const hits=raycaster.intersectObjects([...staticMeshes.filter(shown),...grifos.hits.filter(shown),...circuitos.hits.filter(shown),...toiletLids,...doors.filter(d=>d.active!==false).flatMap(d=>d.groups)],true);
  const previous=target;
  target=circuitos.at(hits[0])||ventanas.at(hits[0])||hits[0]?.object.userData.grifo||hits[0]?.object.userData.media||hits[0]?.object.userData.lid||hits[0]?.object.userData.door||hits[0]?.object.userData.curtain||hits[0]?.object.userData.leafAt?.(hits[0].point)||fronts.at(hits[0])||null;
  const ray=raycaster.ray;
  if(!target&&previous?.tipo==='celosia'&&screenAim.direction.dot(ray.direction)>.9994&&
      screenAim.origin.distanceToSquared(ray.origin)<.003&&(!hits[0]||hits[0].point.z<=previous.a[1])){
    target=previous;
  }else if(target?.tipo==='celosia')screenAim.copy(ray);
  $('interaction').hidden=!target||!playing;
  const dim=target?.percent!==undefined,opening=ventanas.opening(target),sliding=target?.tipo==='celosia';
  const control=dim||opening!==undefined;
  const panel=$('dimmer');
  panel.hidden=!playing||!control;
  if(control){
    const type=dim?'intensidad':sliding?'posición':'apertura';
    if(panel.dataset.type!==type){
      panel.dataset.type=type;
      $('lessLight').setAttribute('aria-label',sliding?'Mover a la izquierda':'Reducir '+type);
      $('moreLight').setAttribute('aria-label',sliding?'Mover a la derecha':'Aumentar '+type);
      $('lessLight').textContent=sliding?'←':'−';
      $('moreLight').textContent=sliding?'→':'+';
    }
    const caption=(dim?'Intensidad':sliding?'Posición':'Apertura')+' · '+(dim?target.percent:opening)+' %';
    const value=panel.querySelector('span');
    if(value.textContent!==caption)value.textContent=caption;
  }
  if(target){
    const verbs=sliding?['A la derecha','A la izquierda']:dim||target.media?['Encender','Apagar']:target.tipo==='persiana'||target.name.startsWith('Estor')?['Subir','Bajar']:['Abrir','Cerrar'];
    $('interaction').querySelector('span').textContent=verbs[+(target.goal>.5)]+' · '+label(target.name);
    $('touchDoor').textContent=verbs[+(target.goal>.5)];
  }else $('touchDoor').textContent='Interactuar';
  $('touchDoor').disabled=!target;
}
// Do not queue multiple expensive stills ahead of the next input. Test
// completion without blocking and keep simulating and baking in the meantime.
let stillFence=null,lastDraw=0;
function deferStill(time,moving,changed){
  const gl=renderer.getContext();
  if(stillFence){
    const waiting=gl.clientWaitSync(stillFence,0,0)===gl.TIMEOUT_EXPIRED;
    if(waiting&&!moving&&!changed)return true;
    gl.deleteSync(stillFence);stillFence=null;
  }
  // The atlas is double-buffered. While it is still writing the hidden
  // page, give it the spare frames instead of repeating an identical view.
  return !moving&&!changed&&!live.ready&&time-lastDraw<66&&live.cache?.phase!=='fade'&&!live.contact?.fading;
}
let movingUntil=0,refreshPicking,settledSince=0;
// A finished still is not drawn again, so whatever may change the picture has to say so: every
// click, key or option, and every texture or model that arrives late.
let contactSeen=0,contactQuiet=0,swung=false;   // swung: something of the house has moved in this frame
const stir=()=>{settledSince=0;if(composer)composer.follow=Math.max(composer.follow,8);};
for(const type of ['pointerup','click','keyup','input','change'])addEventListener(type,stir,{capture:true,passive:true});
document.addEventListener('visibilitychange',stir);THREE.DefaultLoadingManager.onLoad=stir;
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const editing=/[?&](editar|edicion)(=|&|$)/.test(location.search);
// Memory given back while nothing moves (reposo.mjs). Not while the page still prepares in the background.
let reposo=null,settled=false;
function startRest(){
  const mirrors=[];scene.traverse(o=>{if(o.isReflector)mirrors.push(o);});
  reposo=crearReposo({canvas,renderer,
    puede:hidden=>ready&&settled&&composer.frame>0&&(!hidden||!quality.fixed&&!editing&&!avatar),
    presenta:()=>composer.present(),
    pinta(){composer.settings.stirred=false;composer.render(1/60,false,settings.reduceOnMove);lastDraw=performance.now();},
    suelta(){composer.release();for(const o of mirrors)o.getRenderTarget().dispose();},
    sueltaMas(){
      if(live&&!live.park())return false;
      if(!scene.userData.sunOff&&!renderer.shadowMap.needsUpdate)outdoor.sun.shadow.map.dispose();
      return true;
    },
    recuperaMas(){
      live?.unpark();
      // The same sun over the same house: the same shadows.
      if(!scene.userData.sunOff){renderer.shadowMap.needsUpdate=true;shadowsAlone();}
    }});
}
// Keep the last composited image once the aperture, the exposure and the room reflections have
// converged, for as long as nothing changes. The simulation still runs at the display cadence.
// Outside, cars and foliage need continuous frames even with a fixed camera.
function restView(time,moving,changed){
  const lens=composer.lens;
  if(moving||changed||avatar||editing||quality.fixed||!live.ready||pendingRooms.size||capturing||playing&&ventanas.breezy||
     composer.settings.flow||lens.shade!==solar.shadeDrawn.value||!lens.proj.equals(camera.projectionMatrix)||
     grifos.taps.some(t=>t.active)||camera.position.z< -8&&!calm.matches){
    settledSince=0;
    return false;
  }
  if(!settledSince)settledSince=time;
  return lens.count>=40&&time-settledSince>1800;
}
function frame(time){
  requestAnimationFrame(frame);const raw=(time-last)/1000,dt=Math.min(raw||0,.045);last=time;
  if(!ready)return;
  const cambiaVentana=ventanas.tick({dt,playing,player,radius:physics.radius,audioCtx,sound:settings.sound});
  if(cambiaVentana){
    ventanas.persianas.forEach((v,i)=>lighting.uniforms.rollerLift.value[i]=v.t);
    renderer.shadowMap.needsUpdate=true;composer.first=true;
  }
  const mediaChanged=cotidianos.step(dt);
  for(const s of cotidianos.screens)s.wash.value=timeOfDay.night?.023:.078;
  // Do not blend the retracting roller or a dark monitor with 32 older
  // exposures. Camera adaptation remains independent of object motion.
  if(mediaChanged)composer.lens.count=0;
  if(playing){
    grifos.step(dt);

    if(mobile)quality.frame(raw,!composer.moving);
    else if(!quality.fixed)quality.frame(raw,time<movingUntil&&live?.ready!==false&&!liveDoors&&!renderer.shadowMap.needsUpdate&&!composer.moving,innerWidth,innerHeight);
    let doorChanged=cambiaVentana;
    // In real time even when the frames are slow: a door in slow motion looks heavier than the wait.
    const swing=Math.min(raw||0,.1)*.85;
    for(const d of doors){
      if(d.active===false||d.goal===d.t)continue;
      const next=Math.abs(d.goal-d.t)<=swing?d.goal:d.t+Math.sign(d.goal-d.t)*swing;
      const proposed=doorSegments(d,next).map(([a,b])=>footprint(a,b));
      if(proposed.some(p=>overlaps(player,physics.radius+.025,p))){
        if(!d.blocked){notice('Deja espacio para que se mueva la puerta.');d.blocked=true;}continue;
      }
      foresee(d,d.goal);d.blocked=false;d.t=next;placeDoor(d,next);live?.turning(d);doorChanged=true;
      if(sunTouches(d))renderer.shadowMap.needsUpdate=true;
    }
    if(doorChanged)liveDoors=time;
    // Aimed at for a moment: it may be the next to open.
    if(doors.includes(target)&&target.goal===target.t){if(aimed!==target){aimed=target;aimedAt=time;}else if(time-aimedAt>120)foresee(target,target.goal>.5?0:1);}else aimed=null;
    let x=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0)+touchVector[0];
    let forward=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-touchVector[1];
    const mag=Math.hypot(x,forward);if(mag>1){x/=mag;forward/=mag;}
    const speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?2.05:1.32;
    const desired=[(Math.cos(yaw)*x-Math.sin(yaw)*forward)*speed,(-Math.sin(yaw)*x-Math.cos(yaw)*forward)*speed];
    const smoothing=1-Math.exp(-dt*(mag>.01?8:12));velocity=velocity.map((v,i)=>v+(desired[i]-v)*smoothing);
    // At rest or turning in place, there is no swept segment to test.
    const next=velocity[0]||velocity[1]?physics.move(player,velocity[0]*dt,velocity[1]*dt,activeDoorPolys()):player;
    const dist=Math.hypot(next[0]-player[0],next[1]-player[1]);player=next;
    stepDistance+=dist;walkPhase+=dist*Math.PI/.62;
    if(stepDistance>.62){stepDistance%=.62;step();}
    bobAmount+=(Math.min(1,dist/(dt*1.1||1))*(settings.bob?1:0)-bobAmount)*(1-Math.exp(-dt*10));
    // Match the initial velocity of the old exponential, but come to
    // rest at eye height in a finite time so turns can reuse depth.
    entryTime+=dt;
    const lift=entryHeight*Math.max(0,1-entryTime*1.75)**4;
    if(!mag&&Math.hypot(...velocity)<.001)velocity=[0,0];
    if(bobAmount<.001)bobAmount=0;
    camera.position.set(player[0],eye+lift+Math.sin(walkPhase*2)*.012*bobAmount,player[1]);
    // Bridge small gaps between mouse/touch events. Keep explicit quality pins exact.
    if(Math.abs(lift)>.002||dist>.0005||Math.abs(camera.rotation.y-yaw)>.0001||Math.abs(camera.rotation.x-pitch)>.0001)
      movingUntil=time+120;
    camera.rotation.set(pitch,yaw,Math.sin(walkPhase)*.002*bobAmount,'YXZ');
    for(const c of curtains){
      if(Math.abs(c.goal-c.t)<.00001)continue;

      c.set(c.t+Math.sign(c.goal-c.t)*Math.min(dt*.5,Math.abs(c.goal-c.t)));
      if(c.name.startsWith('Cortina'))solar.shadeDrawn.value=1-c.t;
      else renderer.shadowMap.needsUpdate=true;
    }
    if(doorChanged){swung=true;mirrorSpan();}
    for(const lid of toiletLids){
      const state=lid.userData.lid;
      if(state.goal===state.t)continue;
      state.t+=Math.sign(state.goal-state.t)*Math.min(dt*1.35,Math.abs(state.goal-state.t));
      lid.rotation.x=-1.674*state.t**2*(3-2*state.t);
      composer.first=true;
    }
    if(fronts.step(dt,player,physics.radius,()=>notice('Deja espacio para que se mueva el frente.')))renderer.shadowMap.needsUpdate=true;
    rayTime+=dt;roomTime+=dt;
    if(roomTime>.4){
      let name='Recibidor';
      if(inside(player,data.floors[3]))name='Terraza';
      else for(const r of data.rooms.slice(1)){const [a,b]=r.box;if(player[0]>=a[0]&&player[0]<=b[0]&&player[1]>=a[1]&&player[1]<=b[1]){name=r.name;break;}}
      if(name==='Despensa')name='Vestidor interior';
      if(name==='Distribuidor'&&player[0]<13.05&&player[0]>5.2)name=player[0]<10.6?'Salón':'Comedor';
      if($('room').textContent!==name){$('room').textContent=name;$('room').classList.add('fresh');clearTimeout(roomTimer);roomTimer=setTimeout(()=>$('room').classList.remove('fresh'),2600);}roomTime=0;
    }
  }
  // Luz en tiempo real: once every door has stopped, or the tour has paused, its leaf back in the
  // distance field. Counted in frames that moved nothing: a timer went off in the middle of a turn
  // after one slow frame.
  if(liveDoors&&time-liveDoors>50){liveDoors=0;if(live){live.doorsMoved();liveRecapture();}}
  if(avatar){avatar.root.visible=playing;if(playing)avatar.update(dt||1/60,{x:player[0],z:player[1],yaw,pitch,eye});}
  wing?.tick?.(time/1000);
  renderer.info.reset();
  const moving=playing&&!quality.fixed&&time<movingUntil;
  live?.frame(camera.position,moving,playing&&!quality.fixed);
  const flow=playing&&grifos.near(camera.position);
  const pace=!quality.fixed&&!mobile;
  // With the sun's shadows pending the picture would draw the whole house, walls or no walls.
  if(renderer.shadowMap.needsUpdate&&!scene.userData.sunOff){swung=true;shadowsAlone();}
  const changed=swung||renderer.shadowMap.needsUpdate||composer.first||mediaChanged||flow||
    composer.moving||composer.lens.pos.distanceToSquared(camera.position)>1e-8||composer.lens.rot.angleTo(camera.quaternion)>.00004;
  // The kept contact shadows have a new piece in place: the still takes it in.
  if(live?.contact&&live.contact.version!==contactSeen){contactSeen=live.contact.version;settledSince=0;}
  if(live?.contact&&live.contact.quiet!==contactQuiet){contactQuiet=live.contact.quiet;settledSince=0;composer.lens.count=Math.min(composer.lens.count,32);}
  if(restView(time,moving,changed)){reposo?.quieto(time);return;}
  reposo?.vuelve();   // something moved without a gesture: the still goes once there is a new frame under it
  if(pace&&deferStill(time,moving,changed)){
    if(playing&&rayTime>.12){updateTarget();rayTime=0;}
    return;
  }
  wallMirrors?.update(camera);
  outdoor.traffic?.(solar.cloudTime.value);
  refreshLiveReflections(time);
  refreshPlanes?.(renderer,camera,time,moving,swung||renderer.shadowMap.needsUpdate||composer.first);
  if(composer.settings.flow&&!flow)composer.lens.count=0;
  composer.settings.flow=flow;
  const stable=!moving&&!mediaChanged&&live?.ready!==false;
  // On a computer the still keeps its samples while the light is being solved again: starting
  // over would draw every edge raw for a moment.
  composer.settings.optics=!mobile&&!moving&&!mediaChanged;
  composer.settings.accumulateLight=stable&&mobile;
  composer.settings.dynamic=mediaChanged||!!avatar;
  // Things that move by themselves in front of a camera at rest: a short mean follows them.
  composer.settings.follow=!!live?.contact?.fading;
  composer.settings.lively=playing&&(ventanas.breezy||camera.position.z< -8);
  composer.settings.relight=live?.cache?.phase==='fade'||(mobile&&live?.ready===false);
  // A background room prefetch is independent of the light at the eye.
  composer.settings.meterLight=lampEdit||composer.settings.relight&&(!playing||composer.lightChange>0);
  lampEdit=false;
  camera.userData.turning=moving&&!mobile&&!mediaChanged&&!avatar&&!swung&&!renderer.shadowMap.needsUpdate&&!composer.first;
  const exposureDt=pace&&lastDraw?Math.min(.15,(time-lastDraw)/1000):dt;
  // Keep movement detection and exposure independent of the lower-resolution pass.
  composer.settings.stirred=swung;swung=false;
  composer.render(exposureDt||1/60,moving,mobile||settings.reduceOnMove);
  reposo?.quita();
  lastDraw=time;
  if(pace&&!moving){
    const gl=renderer.getContext();
    stillFence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  }
  // Use the matrices just rendered, after the lens restores the central ray.
  if(playing&&rayTime>.12){updateTarget();rayTime=0;}
}
function look(dx,dy){yaw-=dx*.0021;pitch=THREE.MathUtils.clamp(pitch-dy*.0021,-1.3,1.3);}
function adjustTarget(amount){
  if(!playing||!target)return;
  if(ventanas.adjust(target,amount)||circuitos.change(target,amount))rayTime=1;
}
$('lessLight').onclick=()=>adjustTarget(-.1);
$('moreLight').onclick=()=>adjustTarget(.1);
canvas.addEventListener('wheel',e=>{if(e.deltaY)adjustTarget(e.deltaY>0?-.1:.1);});
$('enter').onclick=enter;$('pause').onclick=pause;$('interaction').onclick=interact;$('touchDoor').onclick=interact;
$('reset').onclick=()=>{$('options').close();visit.choose(10);};
addEventListener('keydown',e=>{
  if(e.code==='Escape'){if(playing)pause();else if(!document.querySelector('dialog[open]'))solarPanel?.show(false);return;}
  if(e.metaKey||e.ctrlKey||e.altKey||(!playing&&e.target.matches?.('input,select,textarea')))return;
  if(!playing&&ready&&!document.querySelector('dialog[open]')&&['KeyW','KeyA','KeyS','KeyD'].includes(e.code))enter();
  if(!playing)return;
  if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyE','KeyF'].includes(e.code))e.preventDefault();
  if(e.key==='+'||e.key==='=')adjustTarget(.1);
  if(e.key==='-')adjustTarget(-.1);
  keys.add(e.code);if(e.code==='KeyE'&&!e.repeat)interact();
  if(e.code==='KeyP'&&!e.repeat)toggleProjection(cotidianos.screenHere(player));
  if(e.code==='KeyL'&&!e.repeat&&variants.cumple('luces')&&lightmap.data.dayOff)variants.poner('luces',!settings.lamps);
  if(e.code==='KeyF'&&!e.repeat&&screenMode.supported){variants.fijar('pantallaCompleta',!screenMode.on);if(settings.fullscreen)screenMode.enter();else screenMode.exit();}
});
addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement&&playing&&!mobile)pause();});
canvas.addEventListener('mousemove',e=>{if(playing&&document.pointerLockElement===canvas)look(e.movementX,e.movementY);});
canvas.addEventListener('pointerdown',e=>{
  if(!playing)return;
  if(e.pointerType==='touch'){if(touchLook)return;touchLook={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);}
  else if(document.pointerLockElement===canvas)interact();
  else{dragLook={id:e.pointerId,x:e.clientX,y:e.clientY,moved:0};canvas.setPointerCapture(e.pointerId);}
});
canvas.addEventListener('pointermove',e=>{
  const state=e.pointerType==='touch'?touchLook:dragLook;if(!playing||!state||state.id!==e.pointerId)return;
  const dx=e.clientX-state.x,dy=e.clientY-state.y;look(dx,dy);state.x=e.clientX;state.y=e.clientY;state.moved=(state.moved||0)+Math.abs(dx)+Math.abs(dy);
});
function releaseLook(e){if(dragLook?.id===e.pointerId){if(e.type==='pointerup'&&dragLook.moved<5)interact();dragLook=null;}if(touchLook?.id===e.pointerId)touchLook=null;}
canvas.addEventListener('pointerup',releaseLook);canvas.addEventListener('pointercancel',releaseLook);
let joyId=null;
function joystick(e){const r=$('joystick').getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/40,y=(e.clientY-r.top-r.height/2)/40;const len=Math.hypot(x,y);if(len>1){x/=len;y/=len;}touchVector=[x,y];$('joystick').firstElementChild.style.transform=`translate(${x*30}px,${y*30}px)`;}
$('joystick').onpointerdown=e=>{if(joyId!==null)return;joyId=e.pointerId;$('joystick').setPointerCapture(e.pointerId);joystick(e);};
$('joystick').onpointermove=e=>{if(e.pointerId===joyId)joystick(e);};
function stopJoy(e){if(e.pointerId!==joyId)return;joyId=null;touchVector=[0,0];$('joystick').firstElementChild.style.transform='';}
$('joystick').onpointerup=stopJoy;$('joystick').onpointercancel=stopJoy;
addEventListener('resize',()=>{if(!renderer)return;camera.aspect=innerWidth/innerHeight;if(preview)framePreview();camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);
  if(composer&&quality&&!mobile&&!quality.fixed){applyQuality();return;}
  const size=renderer.getDrawingBufferSize(new THREE.Vector2());composer?.setSize(size.x,size.y);});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();pause();$('error').hidden=false;$('error').textContent='Se ha interrumpido la vista 3D. Recarga la página para recuperarla.';$('enter').disabled=true;});
// The programs of these objects, as the tour will draw them.
function compileObjects(list){
  const prior=renderer.getRenderTarget(),environment=scene.environment,shadows=renderer.shadowMap.needsUpdate;
  renderer.shadowMap.needsUpdate=false;scene.environment=reflections.blank;renderer.setRenderTarget(composer.sceneRT);
  renderer.compile({traverse:f=>list.forEach(f),traverseVisible(){}},camera,scene);
  renderer.setRenderTarget(prior);scene.environment=environment;renderer.shadowMap.needsUpdate=shadows;
}
// Those the opening view draws with, and no others: what stands inside the camera's cone and is not
// behind a wall.
function compileView(){
  const shadows=renderer.shadowMap.needsUpdate;renderer.shadowMap.needsUpdate=false;   // with them pending nothing is hidden
  camera.updateMatrixWorld();scene.updateMatrixWorld();scene.onBeforeRender(renderer,scene,camera);
  const cone=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)),seen=[];
  scene.traverseVisible(o=>{if(o.isMesh&&o.layers.mask&&(!o.frustumCulled||cone.intersectsObject(o)))seen.push(o);});
  compileObjects(seen);scene.onAfterRender(renderer,scene,camera);renderer.shadowMap.needsUpdate=shadows;
}
// The rest, once the visitor already has a picture: little by little, so that neither the picture nor
// the walk waits for them.
async function compileRest(){
  const frame=()=>new Promise(requestAnimationFrame),pause=ms=>new Promise(r=>setTimeout(r,ms)),{programsAhead:ahead}=renderer;
  await frame();await frame();await pause(50);
  if(ahead){
    ahead.quiet=()=>!playing||performance.now()>movingUntil;
    while(!ahead.others.next().done)await frame();
    while(!ahead.ready)await pause(60);
  }
  const all=[];scene.traverse(o=>{if(o.material)all.push(o);});
  for(let i=0;i<all.length;){
    const t=performance.now();
    do{compileObjects(all.slice(i,i+40));i+=40;}while(i<all.length&&performance.now()-t<5);
    await frame();
  }
  while(!renderer.info.programs.every(p=>p.isReady()))await pause(60);
  // Asking whether they linked waits for the GPU: only when it is done with them.
  const check=()=>idle(reportShaderErrors);
  if(ahead)ahead.finish(check);else check();
  renderer.programsAhead=null;
}
// Whether the sun reaches a leaf anywhere on its way. Behind a wall or under a roof, turning it changes
// nothing in the shadow map, and nearly all the doors of the house are.
const towardsSun=new THREE.Raycaster();let lastShade=null;
function sunTouches(d){
  if(scene.userData.sunOff)return false;
  const {sun}=outdoor,key=[d.goal,...sun.position].join();
  if(d.sunKey===key)return d.sunlit;
  const dir=sun.position.clone().sub(sun.target.position).normalize(),from=new THREE.Vector3(),hits=[],own=new Set();
  for(const g of d.groups)g.traverse(o=>own.add(o));
  const casts=o=>o?.isMesh&&o.castShadow&&!own.has(o)&&shown(o),others=[];scene.traverse(o=>{if(casts(o))others.push(o);});
  const shaded=o=>{o.raycast(towardsSun,hits);const hit=hits.length>0;hits.length=0;if(hit)lastShade=o;return hit;};
  d.sunKey=key;d.sunlit=[d.t,(d.t+d.goal)/2,d.goal].some(t=>doorSegments(d,t).some(([a,b])=>[0,.5,1].some(k=>[.15,1.1,2].some(y=>{
    towardsSun.set(from.set(a[0]+(b[0]-a[0])*k,y,a[1]+(b[1]-a[1])*k),dir);towardsSun.far=60;
    return !(casts(lastShade)&&shaded(lastShade))&&!others.some(shaded);
  }))));
  return d.sunlit;
}
// The sun's shadow map on its own. With it pending, a frame would draw the whole house
// (installCulling steps aside) and wait for the programs of every room.
function shadowsAlone(){
  if(!renderer.shadowMap.needsUpdate)return;
  const away=new THREE.PerspectiveCamera(1,1,.1,.2),target=new THREE.WebGLRenderTarget(1,1),prior=renderer.getRenderTarget(),show=[];
  away.position.set(0,-900,0);away.lookAt(0,-901,.001);away.updateMatrixWorld();
  scene.traverse(o=>{if(o.isMesh&&!o.frustumCulled&&!o.castShadow&&o.visible){o.visible=false;show.push(o);}});
  renderer.setRenderTarget(target);renderer.render(scene,away);renderer.setRenderTarget(prior);
  for(const o of show)o.visible=true;target.dispose();
}
// What the saved reflections were taken with. Anything else is captured on this computer.
const openingState=()=>JSON.stringify([liveClock.month,liveClock.day,liveClock.minutes,liveClock.mode,lightmap.mode,settings.suelo,
  [...circuitos.levels].map(v=>+v.toFixed(2)),reflections.width,reflections.height]);
async function savedReflections(){
  if(mobile)return null;
  try{
    const [state,image]=await Promise.all([fetch('./assets/reflejos-inicio.json?v=5fdba642ca').then(r=>r.json()),
      fetch('./assets/reflejos-inicio.webp?v=2b4298d71a').then(r=>r.ok?r.blob():Promise.reject()).then(b=>createImageBitmap(b,{premultiplyAlpha:'none',colorSpaceConversion:'none'}))]);
    return {image,...state};
  }catch{return null;}
}
async function load(){performance.mark('casa:inicio');
  try{
    startRenderer();
    // On loopback, start decoding in parallel with the model and geometry.
    const savedStart=savedReflections();
    const solarStart=import('./tiempo-real.mjs?v=1c955a08f2').then(m=>{
      liveModule=m;
      if(editing||new URLSearchParams(location.search).has('avatar'))return null;
      return m.preloadField(profile,mobile);
    });
    solarStart.catch(()=>{}); // handled when the scene is complete
    const get=(url,read)=>fetch(url,{priority:'high'}).then(r=>{if(!r.ok)throw Error('No se ha podido descargar el modelo.');return read(r);});
    const house=window.houseReady??Promise.all([get('./assets/house.json?v=aa349572c0',r=>r.json()),get('./assets/house.bin?v=3d5f678295',r=>r.arrayBuffer())]);
    const surfaceMaps=loadSurfaceMaps(),views=loadViews();
    const vertexLight=fetchVertexLight();
    const plans=get('./datos/casa.json?v=3babedfb0f',r=>r.json());
    for(const kind of ['fabric','linen','rug']){textile(kind);textileNormal(kind);}
    preloadRooms();prepareBedding();
    for(const p of [surfaceMaps,views,plans,vertexLight])p.catch(()=>{});  // reported where awaited
    const bake=fetchLightmap(timeOfDay.night?'night':settings.lamps?'day':'dayoff');
    const [json,buffer]=await house;
    // Endpoints follow measured shares of startup time on desktop. Keep the
    // last quarter for the reflection atlas and first visible frame.
    const progress=window.loadProgress;
    await progress?.stage(8);
    data=json;performance.mark('casa:modelo');
    (data.sunProtection?.shutters||[]).slice(0,8).forEach((s,i)=>{sunGates.at.value[i].set(s.x0,s.x1,s.z,0);sunGates.y.value[i].set(s.sill,s.head);});
    await initScene(buffer,bake);
    await progress?.stage(13);
    await Promise.all([exterior(views),surfaceTextures(surfaceMaps)]);
    performance.mark('casa:escena');
    await progress?.stage(16);
    lightmap.syncTextures();
    // Upload the base surfaces while room modules prepare the furnishings.
    await uploadTextures();
    // Per-room refinements (rooms/<id>.mjs); a failing module is logged and skipped.
    roomStatus=await applyRooms({scene,camera,renderer,mats,staticMeshes,lightmap,data,doors,curtains,lighting,timeOfDay,fronts},
      ROOM_IDS,fraction=>progress?.stage(18+25*fraction));
    performance.mark('casa:estancias');
    scene.traverse(o=>{if(o.userData.lid)toiletLids.push(o);});
    solar.shadeDrawn.value=1-(curtains.find(c=>c.name.startsWith('Cortina'))?.t??1);
    // The salon's furniture: light baked per vertex instead of the probes (vertex-light.mjs).
    await applyVertexLight(THREE,{scene,lightmap,prefetched:vertexLight}).catch(e=>console.warn('Sin luz por vértice en el salón:',e));
    // Split the UV cut only after copying the original vertex lighting.
    scene.getObjectByName('salon:butacas')?.traverse(o=>{
      if(o.isMesh)finishBands(THREE,o.geometry);
    });
    const casa=await plans;
    const lightRuntimeObject=g=>lightObject(g,lighting);
    joinery({group:scene,data,staticMeshes,lightRuntimeObject});
    soportal({scene,data,staticMeshes,lightRuntimeObject,glass:mats.glass,maps:{
      plaster:plasterMap.value,normal:plasterNormal.value,stone:mats.kitchenCrosscut.map,roughness:mats.wall.roughnessMap
    }});
    mejorarFachada(THREE,scene,data,mats,lightRuntimeObject,casa);
    ventanas=crearVentanas(THREE,{scene,data,casa,staticMeshes,mats,lightRuntimeObject,curtains,doors,notice});
    detallesTextiles(THREE,scene,lightObject,lighting);
    styling(scene);
    await progress?.stage(48);
    grifos=detallesObjetos(THREE,scene,data,mats,lightRuntimeObject,staticMeshes,lighting,fronts);
    lavadero({scene,data,staticMeshes,fronts,lightRuntimeObject});
    createVitrinas(THREE,{data,staticMeshes,scene,mats,cloneMaterial,lightObject,lighting});
    recibidorCal.value=1;   // Recibidor en cal: the panelling between its doors in lime plaster, always
    cotidianos=vida({THREE,scene,data,lighting,lightObject,staticMeshes,getPlayer:()=>player});
    // K01-K02 mirrors C01-C03 reflect the room for real at the two best quality levels on a
    // computer; on phones and lower levels they keep the probe-lit silvered pane.
    wallMirrors=createMirrors(THREE,Reflector,{scene,walls:kitchenColliders(data).filter(c=>WALL_NAMES.test(c.name)).map(c=>c.poly),
      doors:opaqueDoorPolys,mirrorSight,enabled:()=>!mobile&&(!quality.fixed||quality.index<=1)});
    // The visitor's body in those mirrors (avatar.mjs): computer only, loaded in the background.
    if(!mobile&&new URLSearchParams(location.search).has('avatar'))createAvatar(THREE,{scene,lightObject,lighting}).then(a=>{avatar=a;}).catch(e=>console.warn('[avatar]',e));
    // Doors, the study screen, the master bedding and the mirror frame are not baked:
    // they take the probes. Then each room is captured for its reflections, props included.
    for(const o of runtimeObjects)lightObject(o,lighting);
    for(const o of staticMeshes)if(o.userData.exported&&!o.material.userData?.bakedLit)lightObject(o,lighting);
    circuitos=attach({scene,data,lighting,curtains,ventanas,refresh:localLight.refresh,notice,changed:()=>{
      live?.circuitsChanged(circuitos.levels);
      lampEdit=true;composer.first=true;
      reflections.rooms.forEach((room,i)=>{if(room.center.distanceToSquared(camera.position)<32)pendingRooms.add(i);});
      captureAfter=performance.now()+400;
    }});
    lampGlow(lightmap.mode!=='dayoff');
    finishOptions(()=>{composer.first=true;liveRecapture();});
    prepareCasters(scene);
    refreshPicking=preparePicking(scene);
    const park=parc(scene,outdoor.ground,outdoor.dome.color,solar,outdoor.city);
    outdoor.traffic=park.userData.update;
    outdoor.parkSun=parkShadows(renderer,park,mobile);
    wing=entorno(scene);wing("attic",false,timeOfDay.night);
    for(const c of curtains)if(c.name.startsWith('Estor'))for(const mesh of c.meshes)mesh.castShadow=true;
    await progress?.stage(54);
    await Promise.all([beddingReady(),imagesReady(),lightmap.loaded,lightmap.sharp]);
    await enableLive(await solarStart);
    window.houseReady=null;soltarAtributos({scene,doors,curtains,Int8:THREE.BufferAttribute});
    await progress?.stage(60);
    // With the reflections of the opening state at hand, the first picture needs only the programs
    // of what it shows. Without them every room has to be drawn first, with all of theirs.
    const saved=await savedStart,opening=!!saved&&!mobile&&!quality.fixed&&!!live&&saved.state===openingState()&&reflections.restore(renderer,scene,saved.image);
    if(!opening)reflections.compile(renderer,scene,camera,composer.sceneRT,{wait:false});
    composer.compile();performance.mark('casa:materiales');
    await progress?.stage(65);
    renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
    visit=menu({data,go:showRoom});
    const params=new URLSearchParams(location.search);
    solarPanel=initSolar({state:liveClock,casa,data,choose:visit.choose,onChange:()=>{
      liveSky(false);liveRecapture();
    }});
    if(initialSeason||seasonKey==='ahora')solarPanel.show(true);
    const start=params.get('start');
    const inspectionView=Object.hasOwn(inspectionViews,start)?inspectionViews[start]:null;
    visit.choose(startIndex(start),!!inspectionView||params.get('cerca')==='1');
    if(inspectionView)showRoom(inspectionView);
    // Close views of the return without changing the route or its room markers.
    if(start==='patio')showRoom({x:16.21,y:1.66,z:-9.05,angle:-35,fov:40,shift:-.09});
    // Keep the morning sun above J clear of the header and solar panel.
    if(start==='ala-j')showRoom({x:7.55,y:1.66,z:-10.42,angle:-55,fov:50,shift:.035});
    // The living room from the dining side, with the floor in the foreground.
    if(start==='suelo')showRoom({x:12.3,y:1.69,z:-4.3,angle:62,fov:62,shift:-.2});
    if(start==='celosias')showRoom({x:7.44,y:1.55,z:-9.40,angle:34,fov:68,shift:-.075});
    scene.userData.openings=portOpenings(data);
    installCulling(scene,camera,kitchenColliders(data),doors);
    if(opening)compileView();
    await uploadTextures(fraction=>progress?.stage(65+10*fraction));
    if(!opening)await settleTextures();
    performance.mark('casa:texturas');
    await progress?.stage(75);
    const reflectionStart=live&&!mobile?82:75;
    await live?.prepare(camera.position,fraction=>progress?.stage(75+(reflectionStart-75)*fraction),camera.getWorldDirection(new THREE.Vector3()));
    await progress?.stage(reflectionStart);
    performance.mark('casa:luz-inicial');
    // Capture the opening room and its neighbours at full resolution now.
    // Finish the distant tiles with the same per-frame queue used by the
    // lighting controls. Pinned reference shots always get the entire atlas.
    const near=new Set();
    reflections.rooms.forEach(({min,max},i)=>{
      const p=camera.position;
      const d=Math.hypot(Math.max(min.x-p.x,0,p.x-max.x),Math.max(min.z-p.z,0,p.z-max.z));
      if(quality.fixed||d<3.2){near.add(i);pendingRooms.delete(i);}
      else pendingRooms.add(i);
    });
    const reflectionEnd=quality.fixed?88:94;
    if(opening){pendingRooms.clear();shadowsAlone();}
    else for(const fraction of reflections.captureSteps(renderer,scene,reflections.size,near.size?near:null)){
      await progress?.stage(reflectionStart+(reflectionEnd-reflectionStart)*fraction);
    }
    if(live?.ready){
      reflectedActive=opening?saved.active:live.active;
      captureAfter=pendingRooms.size?performance.now()+600:Infinity;
    }else if(live)liveRecapture();
    performance.mark('casa:reflejos');
    await progress?.stage(reflectionEnd);
    // Reference renders need a fully warmed pipeline. In interactive mode
    // the first frame below draws directly into the visible target.
    if(quality.fixed){
      await composer.warmup(false);
      await progress?.stage(94);
    }
    if(!mobile)refreshPlanes=createReflections(scene);
    if(!live&&pendingRooms.size)captureAfter=performance.now()+80;
    const time=await new Promise(resolve=>requestAnimationFrame(resolve));
    floorTransitions();
    ready=true;
    frame(time);
    performance.mark('casa:primer-render');
    // The other rooms' programs, now that there is something to look at. No reflection is refreshed
    // until they are ready: drawing with an unfinished one would stop the tour.
    if(!mobile)startRest();   // on touch screens it gave back 3 % of the memory: not worth the wait on waking
    if(!opening){renderer.programsAhead?.dispose();renderer.programsAhead=null;settled=true;}
    else{
      const due=captureAfter;captureAfter=Infinity;
      const later=()=>new Promise(requestAnimationFrame);
      compileRest().then(()=>settleTextures(later)).then(async()=>{for(const _ of aparcaVertices({scene,renderer}))await later();}).then(()=>{performance.mark('casa:resto-compilado');if(captureAfter===Infinity)captureAfter=pendingRooms.size||reflectedActive!==live.active?performance.now()+300:due;settled=true;});
    }
    progress?.done();
    $('lamps').disabled=false;syncLampsOption();
    $('enter').disabled=false;$('enter').textContent='Entrar en casa';
    document.body.classList.remove('loading');
    if(!opening)idle(reportShaderErrors);
    // scripts/hornear-arranque.mjs reads the finished state from here.
    globalThis.__hornear?.({captureSize:reflections.size,doors,poseDoor,camera,renderer,scene,reflections,live,THREE,state:openingState(),pending:()=>pendingRooms.size||capturing||captureAfter!==Infinity||!live.ready});
  }catch(e){
    ready=false;
    console.error(e);window.loadProgress?.fail();$('error').hidden=false;$('error').textContent='No se ha podido iniciar el recorrido. Comprueba la conexión y que Chrome tenga la aceleración gráfica activada, y recarga la página.';
    $('enter').textContent='Recargar';$('enter').disabled=false;$('enter').onclick=()=>location.reload();
  }
}
if(/[?&](editar|edicion)(=|&|$)/.test(location.search))import('./motor/editor.mjs?v=7dde66d428').then(m=>m.iniciar({canvas,mats,estado:()=>({scene,camera,renderer,ready,playing})})).catch(e=>console.error('[editor]',e));
load();

function framePreview(){
  const {fov,shift}=preview;
  camera.rotation.x=(preview.tilt||0)*Math.PI/180;
  yaw=previewYaw(preview,camera.aspect);camera.rotation.y=yaw;
  camera.fov=Math.min(86,Math.max(fov,fov*Math.sqrt(1.34/camera.aspect)));
  camera.setViewOffset(innerWidth,innerHeight,0,-shift*innerHeight,innerWidth,innerHeight);
}
function showRoom(pose){
  const {x,y,z}=pose,dynamic=activeDoorPolys();
  // Already open doors change the free area. Resolve to the
  // nearest clear patch before enabling locomotion.
  const free=physics.nearest([x,z],dynamic);
  if(!free){notice('Esta posición está ocupada.');return;}
  preview=pose;player=free;velocity=[0,0];pitch=0;
  camera.position.set(player[0],y,player[1]);camera.rotation.set(0,0,0,'YXZ');
  framePreview();composer.first=true;roomTime=1;rayTime=1;
}

function tune(){
  const ev=+$('ev').value;
  $('evText').textContent=(ev>0?'+':'')+ev.toFixed(1).replace('.',',')+' EV';
  if(composer)composer.settings.base=.5*Math.pow(2,ev);
}
$('ev').oninput=()=>{tune();settledSince=0;};

