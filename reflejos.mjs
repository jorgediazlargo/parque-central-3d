import * as T from './assets/three.module.js';
import {Reflector} from './assets/Reflector.js';

// One HDR capture for the polished kitchen island and its hob. The matte
// flooring never uses this camera. The oblique near plane clips
// geometry below the finish. Its texture matrix takes reflector-local positions.
function surface(y,width,height){
  const uniforms={planeImage:{value:null},planeMatrix:{value:new T.Matrix4()},planeActive:{value:0}};
  let mirror,last=-Infinity;
  const eye=new T.PerspectiveCamera(),inverse=new T.Matrix4();
  eye.up.set(0,0,-1);
  function update(renderer,scene,camera,mirrors,time,dirty,visible,moving,top){
    const p=camera.position;
    uniforms.planeActive.value=0;
    if(dirty)last=-Infinity;
    if(!visible||renderer.shadowMap.needsUpdate||p.y<=y+.04)return;
    // Cover the entire slab from the reflected eye. Its rays only depend
    // on eye position, not yaw or pitch. Reuse across turns and short steps.
    if(time-last>900||eye.position.distanceToSquared(p)>(moving?.0025:1e-10)){
      eye.position.copy(p);eye.lookAt(p.x,y,p.z);eye.updateMatrixWorld();
      const f=eye.near/(p.y-y-.001),pad=.16;
      // Reflector reverses the camera's right axis. Leave a border for
      // roughness mip levels and the normal map at the edge of the stone.
      eye.projectionMatrix.makePerspective((p.x-top.max.x-pad)*f,(p.x-top.min.x+pad)*f,
        (p.z-top.min.z+pad)*f,(p.z-top.max.z-pad)*f,eye.near,camera.far);
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      if(!mirror){
        mirror=new Reflector(new T.PlaneGeometry(1,1),{textureWidth:width,textureHeight:height,multisample:0});
        mirror.rotation.x=-Math.PI/2;mirror.position.y=y+.001;
        mirror.updateMatrixWorld();inverse.copy(mirror.matrixWorld).invert();
        const t=mirror.getRenderTarget().texture;
        t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;
      }
      const hidden=mirrors.filter(o=>o.visible);
      const shadow=renderer.shadowMap.needsUpdate;
      try{
        // Never sample the attachment being rendered or trigger a wall mirror.
        uniforms.planeImage.value=null;
        for(const m of hidden)m.visible=false;
        renderer.shadowMap.needsUpdate=false;
        mirror.onBeforeRender(renderer,scene,eye);
      }finally{
        renderer.shadowMap.needsUpdate=shadow;
        for(const m of hidden)m.visible=true;
      }
      uniforms.planeMatrix.value.multiplyMatrices(mirror.material.uniforms.textureMatrix.value,inverse);
      uniforms.planeImage.value=mirror.getRenderTarget().texture;
      last=time;
    }
    uniforms.planeActive.value=1;
  }
  return {uniforms,update};
}
const island=surface(.905,1024,576);
export function createReflections(scene){
  const mirrors=[],frustum=new T.Frustum(),pv=new T.Matrix4();
  const top=new T.Box3(new T.Vector3(8.82,.89,-2.74),new T.Vector3(11.86,.92,-1.81));
  scene.traverse(o=>{if(o.isReflector)mirrors.push(o)});
  return (renderer,camera,time,moving,dirty)=>{
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const {x,z}=camera.position;
    island.update(renderer,scene,camera,mirrors,time,dirty,x>7&&x<13.2&&z> -6.4&&frustum.intersectsBox(top),moving,top);
  };
}

// Replace only the environment radiance. Three retains the material's own
// Fresnel, visibility and roughness response. No emission or diffuse light.
export function planar(shader,kind){
  const hob=kind==='hob';
  Object.assign(shader.uniforms,island.uniforms);
  shader.fragmentShader=`uniform sampler2D planeImage;
    uniform mat4 planeMatrix;
    uniform float planeActive;
    vec3 surfaceReflection(vec3 env,vec3 p,vec3 n,float r){
      if(planeActive<.5||abs(p.y-.905)>.014||n.y<.85)return env;
      vec4 q=planeMatrix*vec4(p,1.);
      if(q.w<=0.)return env;
      vec2 uv=q.xy/q.w+vec2(-n.x,n.z)*.012;
      vec2 edge=min(uv,1.-uv);
      float weight=smoothstep(.002,.038,min(edge.x,edge.y));
      float lod=clamp(log2(1.+r*r*114.),0.,6.);
      vec3 samplePlane=textureLod(planeImage,uv,lod).rgb;
      return mix(env,samplePlane,weight);
    }
    `+shader.fragmentShader;
  if(!hob)shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`
    #ifdef USE_ENVMAP
      if(reflEnabled>.5)radiance=surfaceReflection(radiance,lpWorld,inverseTransformDirection(normal,viewMatrix),roughnessFactor);
    #endif
    #include <lights_fragment_end>`);
}
