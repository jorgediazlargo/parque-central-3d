// Light baked per vertex for the salon's furniture (sofa, armchairs, plinth), which the room
// module builds at run time (rooms/salon.mjs) and the lightmap cannot hold: without it they
// take the probes (a 30 cm grid of ambient light, no sun or self-shadowing). Cycles bakes
// each vertex's irradiance with the house bake's lights, samples and clamp
// (scripts/luz_salon_cycles.py --vertex-bake): day, day without lights and night, RGBM
// like the lightmaps. A mesh takes it only if its key, vertex count and positions match
// the bake (the room module builds the same geometry every time); otherwise it keeps the probes.
const MODES={day:0,dayoff:1,night:2};
export function fetchVertexLight({url='./assets/salon-lino.json?v=b80eea29c4',bin='./assets/salon-lino.bin?v=f743f23d38'}={}){
  return Promise.all([fetch(url).then(r=>r.json()),fetch(bin).then(r=>r.arrayBuffer()),
    fetch('./assets/tapiceria.bin?v=8c4aedfc6a').then(r=>r.ok?r.arrayBuffer():null)]);
}
export async function applyVertexLight(THREE,{scene,lightmap,prefetched,url,bin}){
  const salon=scene.getObjectByName('room:salon');if(!salon||!lightmap.data.salonVertex)return 0;
  const [data,buffer,detail]=await (prefetched||fetchVertexLight({url,bin}));
  if(data.houseContextSha256!==lightmap.data.contextSha256||data.encoding!==lightmap.data.encoding)return 0;
  // Surface pass follows the Cycles mesh order, skipping the oak plinth.
  const offsets=new Map();
  let total=0;
  for(const m of data.meshes){
    if(![0,2,17].includes(Number(m.key.split('#')[1])))continue;
    offsets.set(m.key,total);
    total+=m.count;
  }
  const byKey=new Map(data.meshes.map(m=>[m.key,m]));
  const mode={value:0},PI_RANGE=(data.range*Math.PI).toFixed(4);
  const meshes=[];let k=0;
  salon.traverse(o=>{if(o.isMesh&&o.visible&&[o.material].flat()[0]?.userData?.runtimeLit)meshes.push([o,'salon#'+(k++)+'#'+o.geometry.getAttribute('position').count]);});
  // The picture and the shelved recess keep the probes: a few vertices on a canvas or on a
  // shelf housed into its sides cannot hold their light (buried edge vertices smear black).
  // They still take a key, so the order matches the bake (scripts/luz_salon.mjs).
  const inPicture=o=>{for(let p=o;p;p=p.parent)if(p.name==='salon:cuadro'||p.name==='salon:baldas')return true;return false;};
  let applied=0;
  for(const [mesh,key] of meshes){
    // Both rows of the recessed oak rail touch other surfaces. Interpolating
    // their occluded samples across its entire height turns the rail black.
    if(mesh.name==='salon:peana')continue;
    const m=byKey.get(key),pos=mesh.geometry.getAttribute('position');if(!m||m.count!==pos.count||inPicture(mesh))continue;
    // Same geometry as baked: mean and first vertices within 1 mm.
    const mean=[0,0,0];for(let i=0;i<pos.count;i++){mean[0]+=pos.getX(i);mean[1]+=pos.getY(i);mean[2]+=pos.getZ(i);}
    if(mean.some((v,a)=>Math.abs(v/pos.count-m.mean[a])>1.6e-3)||m.first.some((p,i)=>Math.abs(pos.getX(i)-p[0])+Math.abs(pos.getY(i)-p[1])+Math.abs(pos.getZ(i)-p[2])>3e-3)){console.warn('Luz por vértice: geometría distinta en',key);continue;}
    const geo=mesh.geometry,n=m.count*4;
    ['vlDay','vlOff','vlNight'].forEach((name,i)=>geo.setAttribute(name,new THREE.BufferAttribute(new Uint8Array(buffer,m.offset+i*n,n),4,true)));
    const local=detail?.byteLength===total*8&&offsets.has(key);
    if(local){
      const samples=new Uint16Array(detail,offsets.get(key)*8,n);
      geo.setAttribute('giSurface',new THREE.Float32BufferAttribute(Float32Array.from(samples,v=>THREE.DataUtils.fromHalfFloat(v)),4));
    }
    const wrap=source=>{
      const mat=source.clone();mat.defines={...(source.defines||{}),VERTEX_LIT:''};mat.userData={...source.userData,vertexLit:true};
      if(local)mat.defines.SURFACE_GI=1;
      const prior=source.onBeforeCompile,key=source.customProgramCacheKey.bind(source);
      mat.onBeforeCompile=(shader,r)=>{
        prior.call(mat,shader,r);
        if(local){
          shader.vertexShader='attribute vec4 giSurface;varying vec4 localGI;\n'+shader.vertexShader.replace('#include <project_vertex>','localGI=giSurface;\n#include <project_vertex>');
          shader.fragmentShader='varying vec4 localGI;\n'+shader.fragmentShader;
        }
        shader.uniforms.vlMode=mode;
        shader.vertexShader='attribute vec4 vlDay,vlOff,vlNight;\nuniform float vlMode;\nvarying vec3 vVertexE;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          {vec4 c=vlMode<.5?vlDay:vlMode<1.5?vlOff:vlNight;vec3 s=c.rgb*c.a;vVertexE=s*s*${PI_RANGE};}`);
        const fs=shader.fragmentShader.replace(/float lpCover=probeInterior\(lpWorld\+lpNormalW\*\.1\);\s*vec3 lpE=probeIrradiance\([^;]*;/,'float lpCover=1.0;vec3 lpE=vVertexE;');
        if(fs===shader.fragmentShader)console.warn('Luz por vértice: sombreador sin sondas en',source.name);
        shader.fragmentShader='varying vec3 vVertexE;\n'+fs;
      };
      mat.customProgramCacheKey=()=>key()+'|vertex-lit'+(local?'|local':'');return mat;
    };
    mesh.material=Array.isArray(mesh.material)?mesh.material.map(wrap):wrap(mesh.material);
    mesh.onBeforeRender=()=>{mode.value=MODES[lightmap.mode]??0;};
    applied++;
  }
  return applied;
}
