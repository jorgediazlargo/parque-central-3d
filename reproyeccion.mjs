import {Matrix4,Vector3,Vector4} from './assets/three.module.js';

// A rotation about the eye is a homography at *every* depth. Include a
// border in the HDR render, then take another view only if all four corners
// still fit. A translation, even a head bob, requires a fresh depth buffer.
export const border=1.13;
export class TurnView{
  constructor(){
    this.eye=new Vector3();
    this.capture=new Matrix4();
    this.previousView=new Matrix4();
    this.lead=new Vector3();
    this.warp=new Matrix4();
    this.corner=new Vector4();
    this.age=Infinity;
  }
  reuse(camera,dt,allowed){
    this.warp.identity();
    // Place more of the existing border on the side the eye is turning
    // towards. A reversal just fails the regular corner containment test.
    if(allowed&&Number.isFinite(this.age)){
      this.lead.set(0,0,-1).transformDirection(camera.matrixWorld).transformDirection(this.previousView);
      const e=camera.projectionMatrix.elements;
      this.lead.set(this.lead.x*e[0]*5,this.lead.y*e[5]*5,0).clampScalar(-.09,.09);
    }else this.lead.set(0,0,0);
    this.previousView.copy(camera.matrixWorldInverse);
    this.age+=dt;
    // After a slow frame allow one more display interval, bounded so
    // animated details still refresh. Never relax the spatial checks.
    const maxAge=dt>.025?Math.min(.135,.085+dt):.085;
    if(!allowed||this.age>maxAge||this.eye.distanceToSquared(camera.position)>1e-10)return false;
    const m=this.warp.copy(this.capture).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    for(let i=0;i<4;i++){
      const p=this.corner.set(i&1?1:-1,i&2?1:-1,0,1).applyMatrix4(m);
      if(Math.max(Math.abs(p.x),Math.abs(p.y))>=.993*p.w){
        m.identity();return false;
      }
    }
    return true;
  }
  begin(camera,allowed){
    this.age=Infinity;
    if(!allowed)return;
    const k=1/border;
    const e=camera.projectionMatrix.elements;
    for(const i of [0,5,8,9])e[i]*=k;
    e[8]+=this.lead.x*k;e[9]+=this.lead.y*k;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    this.capture.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    this.eye.copy(camera.position);
    this.warp.makeScale(k,k,1).setPosition(-this.lead.x*k,-this.lead.y*k,0);
    this.age=0;
  }
}

// Current pixel footprint in the unjittered output. History is linear
// radiance with eye depth in alpha, never exposed or sharpened colour.
// Reject newly visible geometry and bound highlights by nearby samples.
export const reconstruct=`
uniform sampler2D current,previous,stillDepth;
uniform vec2 depthAB;
uniform bool fromStill;
uniform mat4 toPrevious;
uniform vec2 jitter;
uniform float valid;
varying vec2 vUv;
void main(){
  vec2 size=vec2(textureSize(current,0));
  vec2 p=(vUv-jitter)*size;
  ivec2 at=clamp(ivec2(p),ivec2(0),ivec2(size)-1);
  vec4 c=texelFetch(current,at,0);
  vec2 delta=p-(vec2(at)+.5);
  vec3 now=texture2D(current,p/size).rgb;
  gl_FragColor=vec4(now,c.a);
  if(valid==0.)return;
  // The input is perspective: (x_ndc, y_ndc, 1, 1/z) maps to
  // (x_view, y_view, -z, 1) / z before the relative camera transform.
  vec4 h=toPrevious*vec4(vUv*2.-1.,1.,1./max(c.a,.001));
  vec2 uv=h.xy/h.w*.5+.5;
  if(h.w<=0.||any(greaterThan(abs(uv-.5),vec2(.499))))return;
  vec4 old=texture2D(previous,uv);
  if(fromStill)old.a=depthAB.y/(2.*texture2D(stillDepth,uv).r-1.+depthAB.x);
  float err=abs(old.a-c.a*h.w);
  float trust=1.-smoothstep(.003,.018,err/max(.1,c.a*h.w));
  vec2 dx=vec2(1./size.x,0.),dy=vec2(0.,1./size.y);
  vec2 st=(vec2(at)+.5)/size;
  vec3 a=texture2D(current,st+dx).rgb,b=texture2D(current,st-dx).rgb;
  vec3 d=texture2D(current,st+dy).rgb,e=texture2D(current,st-dy).rgb;
  vec3 lo=min(c.rgb,min(min(a,b),min(d,e)));
  vec3 hi=max(c.rgb,max(max(a,b),max(d,e)));
  vec3 pad=.04*(hi-lo)+.025*now;
  vec3 prior=clamp(old.rgb,lo-pad,hi+pad);
  // A well-centred new sample carries more information than a bilinear
  // interpolation halfway between pixels. Accumulate at the output grid.
  float centre=exp(-5.*dot(delta,delta));
  vec3 sharp=clamp(c.rgb+.32*(c.rgb-.25*(a+b+d+e)),lo,hi);
  vec3 fresh=mix(now,sharp,sqrt(centre));
  gl_FragColor.rgb=mix(now,mix(fresh,prior,.91-.39*centre),trust);
}`;
