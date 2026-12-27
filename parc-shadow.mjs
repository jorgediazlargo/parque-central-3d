import * as T from './assets/three.module.js';

// A separate orthographic projection for the park. The apartment's
// high-resolution 23 m solar map stays entirely independent of this one.
// In plan a point at height h casts its shadow at xz - h * sun.xz / sun.y.
export const projection=`
  uniform vec2 slope;
  vec2 groundUV(vec3 p){
    return (p.xz-p.y*slope+vec2(57.,79.))/330.+.5;
  }`;
export function parkShadows(renderer,group,mobile){
  const n=mobile?1024:2048;
  const target=new T.WebGLRenderTarget(n,n,{format:T.RedFormat,minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthTexture:new T.DepthTexture(n,n,T.UnsignedShortType)});
  const uniforms=group.children[0].material.uniforms;
  uniforms.cover.value=target.texture;
  uniforms.delta.value=1/n;
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,toneMapped:false,
    uniforms:{slope:uniforms.slope,leaves:uniforms.leaves},
    vertexShader:projection+`
      attribute vec4 surface;
      varying vec3 detail;
      void main(){
        detail=surface.xyz;
        gl_Position=vec4(groundUV(position)*2.-1.,.98-position.y*.035,1.);
      }`,
    fragmentShader:`
      uniform sampler2D leaves;
      varying vec3 detail;
      void main(){
        if(detail.z>7.5&&detail.z<8.5&&texture2D(leaves,detail.xy).a<.45)discard;
        gl_FragColor=vec4(1.-gl_FragCoord.z,0.,0.,1.);
      }`
  });
  const scene=new T.Scene(),camera=new T.Camera();
  for(const source of group.children){
    if(source.userData.traffic)continue;
    const caster=new T.Mesh(source.geometry,material);
    caster.frustumCulled=false;scene.add(caster);
  }
  scene.background=new T.Color(0);
  const a=group.rotation.y,c=Math.cos(a),s=Math.sin(a);
  return function update(golden,direction){
    // A soft afternoon key for the photographic daylight preset.
    const [x,y,z]=direction||(golden?[.54,.4,-1]:[.78,1.12,.32]);
    const dy=Math.max(y,.29);
    const slope=new T.Vector2((c*x-s*z)/dy,(s*x+c*z)/dy);
    uniforms.strength.value=direction?T.MathUtils.smoothstep(y,0,.24):1;
    if(slope.distanceToSquared(uniforms.slope.value)<.00001)return;
    uniforms.slope.value.copy(slope);
    const previous=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(target);renderer.render(scene,camera);
    }finally{renderer.setRenderTarget(previous);}
  };
}
