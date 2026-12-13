import {Lens} from './optica.mjs?v=aa76140f22';
import {air,solar} from './sol.mjs?v=dba9f56aa2';
import * as THREE from './assets/three.module.js';

// HDR post-processing after one multisampled scene render:
//  1. contact occlusion: scalable ambient obscurance (SAO) from the resolved depth at
//     half resolution, small radius, two depth-aware blur passes, and a depth-aware
//     (joint bilateral) upsampling in the composite. The bake carries the
//     room-scale shading; this only adds the contact darkening its texels are too coarse
//     for (feet, plinths, cushions, props added at runtime);
//  2. metering: centre-weighted log-average luminance of a 64² copy (mipmapped to 1 texel);
//  3. adaptation: a 1×1 target eases the exposure toward the metered value, only part of
//     the way, so dark rooms stay darker than bright ones (as in a photograph);
//  4. bloom: soft-knee threshold at half resolution, five-level dual-filter blur;
//  5. final composite from accumulated HDR radiance, exposure, bloom, tone mapping
//     (renderer.toneMapping), sRGB, then white balance, saturation, a gentle S-curve,
//     vignette and fine animated grain in display space.
const quadVertex='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';

const half={type:THREE.HalfFloatType,depthBuffer:false,generateMipmaps:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter};
const target=()=>new THREE.WebGLRenderTarget(1,1,half);
function buffers(samples){
  const sceneRT=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples});
  sceneRT.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
  return {sceneRT,history:target(),aoRT:[target(),target()],mips:Array.from({length:5},target)};
}
function resize({sceneRT,history,aoRT,mips},w,h){
  sceneRT.setSize(w,h);history.setSize(w,h);
  for(const t of aoRT)t.setSize(Math.max(1,w>>1),Math.max(1,h>>1));
  for(const m of mips){w=Math.max(1,w>>1);h=Math.max(1,h>>1);m.setSize(w,h);}
}

export class Post{
  constructor(renderer,scene,camera,{bloom=.15,threshold=.95,knee=.7,key=.40,adapt=.35,minExposure=.55,maxExposure=2.6,base=.5,grain=.018,vignette=.30,
    white=[1.03,1,.95],saturation=1.0,contrast=.5,ao=1,aoRadius=.30,aoBias=.03,aoIntensity=3.2}={}){
    Object.assign(this,{renderer,scene,camera});
    this.settings={bloom,threshold,knee,key,adapt,minExposure,maxExposure,base,grain,vignette,white,saturation,contrast,ao,aoRadius,aoBias,aoIntensity};
    this.lens=new Lens(camera,scene);
    this.full=buffers(4);this.sceneRT=this.full.sceneRT;
    // Match the first scene pass to reuse Metal pipelines on the first turn.
    this.motion=buffers(4);this.moving=false;
    this.lumRT=new THREE.WebGLRenderTarget(64,64,{...half,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
    this.expRT=[0,1].map(()=>new THREE.WebGLRenderTarget(1,1,{...half,type:THREE.FloatType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter}));
    this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2));this.quad.frustumCulled=false;
    this.quadScene=new THREE.Scene();this.quadScene.add(this.quad);this.quadCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    const mat=(fragmentShader,uniforms,extra={})=>new THREE.ShaderMaterial({uniforms,vertexShader:quadVertex,fragmentShader,depthTest:false,depthWrite:false,toneMapped:false,...extra});
    const viewPos=`uniform sampler2D depthTex;uniform mat4 projInv;
      // Reconstruct at the centre of the depth texel actually read (nearest): otherwise
      // grazing planes self-occlude by slope × sub-texel offset and show vertical stripes.
      vec3 viewPos(vec2 uv){vec2 ds=vec2(textureSize(depthTex,0));uv=(floor(uv*ds)+.5)/ds;float d=texture2D(depthTex,uv).r;vec4 v=projInv*vec4(uv*2.0-1.0,d*2.0-1.0,1.0);return v.xyz/v.w;}`;
    // SAO: 16 samples on a rotated spiral within aoRadius metres; normal from depth.
    // Output r = visibility (1 = open), g = view depth (for the bilateral blur).
    this.aoMat=mat(`${air}
${viewPos}uniform vec2 texel,projScale;uniform float radius,bias,intensity,samplePhase;varying vec2 vUv;
      void main(){
        float d=texture2D(depthTex,vUv).r;
        if(d>=1.0){gl_FragColor=vec4(1.0,1e4,0.0,1.0);return;}
        vec3 p=viewPos(vUv);
        // Beyond the apartment, depth quantization destabilises normals on
        // flat walls. The park has its own contact and directional shadows.
        float contact=1.-smoothstep(20.,48.,-p.z);
        float noise=fract(samplePhase+52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(contact<=0.){gl_FragColor=vec4(1.,-p.z,shaft(p,noise),1.);return;}
        vec3 px=viewPos(vUv+vec2(texel.x,0.0)),nx=viewPos(vUv-vec2(texel.x,0.0));
        vec3 py=viewPos(vUv+vec2(0.0,texel.y)),ny=viewPos(vUv-vec2(0.0,texel.y));
        vec3 dx=abs(px.z-p.z)<abs(nx.z-p.z)?px-p:p-nx,dy=abs(py.z-p.z)<abs(ny.z-p.z)?py-p:p-ny;
        vec3 n=normalize(cross(dx,dy));
        vec2 ssR=projScale*radius/max(-p.z,.05);
        float occ=0.0;
        for(int i=0;i<16;i++){
          float a=(float(i)+.5)/16.0;float ang=a*38.3994+noise*6.2832;
          a*=.29+1.14*a;
          vec2 off=vec2(cos(ang),sin(ang))*a*ssR;
          vec3 v=viewPos(vUv+off)-p;float vv=dot(v,v);
          float f=1./(1.+vv*3.4/(radius*radius)); f*=1.-smoothstep(.65,2.1,vv/(radius*radius));
          occ+=f*max(dot(v,n)/sqrt(vv+3.6e-5)-bias,0.0);
        }
        gl_FragColor=vec4(exp2(-occ/16.0*intensity*1.72*contact),-p.z,shaft(p,noise),1.0);
      }`,{depthTex:{value:null},projInv:{value:new THREE.Matrix4()},sunVP:{value:new THREE.Matrix4()},eyeToWorld:{value:new THREE.Matrix4()},sunDepth:{value:null},haze:{value:0},samplePhase:solar.samplePhase,shadeDrawn:solar.shadeDrawn,texel:{value:new THREE.Vector2()},projScale:{value:new THREE.Vector2()},radius:{value:aoRadius},bias:{value:aoBias},intensity:{value:aoIntensity}});
    this.aoBlur=mat(`uniform sampler2D src;uniform vec2 dir;varying vec2 vUv;
      void main(){
        vec3 c=texture2D(src,vUv).rgb;float sum=c.r,w=1.0,light=c.b;
        for(int i=-4;i<=4;i++){
          if(i==0)continue;
          vec3 s=texture2D(src,vUv+dir*float(i)).rgb;
          float k=exp(-float(i*i)/12.5)*exp(-abs(s.g-c.g)/(.011*c.g+.003));
          sum+=s.r*k;light+=s.b*k;w+=k;
        }
        gl_FragColor=vec4(sum/w,c.g,light/w,1.0);
      }`,{src:{value:null},dir:{value:new THREE.Vector2()}});
    this.meter=mat(`uniform sampler2D src;varying vec2 vUv;
      void main(){
        vec3 c=texture2D(src,vUv).rgb;float l=dot(c,vec3(.2126,.7152,.0722));
        // A NaN or Inf pixel would make the mean, then the exposure (fed back each frame), NaN for good.
        l=(floatBitsToUint(l)&0x7f800000u)==0x7f800000u?1e-4:clamp(l,1e-4,6e4);
        vec2 d=(vUv-.5)*vec2(1.3,1.0);float w=exp(-dot(d,d)*5.0);
        gl_FragColor=vec4(w*log(l),w,0.0,1.0);
      }`,{src:{value:null}});
    this.adaptMat=mat(`uniform sampler2D lum,prev;uniform float rate,key,strength,shadowAdapt,lo,hi,first;varying vec2 vUv;
      void main(){
        vec4 m=textureLod(lum,vec2(.5),8.0);float avg=exp(m.x/max(m.y,1e-6));
        float target=pow(key/avg,strength);
        target*=pow(max(1.0,.026/avg),shadowAdapt);
        target=clamp(target,lo,hi);
        float p=texture2D(prev,vec2(.5)).r;
        bool badT=(floatBitsToUint(target)&0x7f800000u)==0x7f800000u,badP=(floatBitsToUint(p)&0x7f800000u)==0x7f800000u;
        if(badT)target=badP?1.0:p;
        gl_FragColor=vec4(first>.5||badP?target:mix(p,target,1.-pow(1.-rate,target<p?1.52:.72)),0.0,0.0,1.0);
      }`,{lum:{value:null},prev:{value:null},rate:{value:1},key:{value:key},strength:{value:adapt},shadowAdapt:{value:0},lo:{value:minExposure},hi:{value:maxExposure},first:{value:1}});
    this.prefilter=mat(`uniform sampler2D src,exposure;uniform float threshold,knee;uniform vec2 texel;varying vec2 vUv;
      void main(){
        vec3 c=(texture2D(src,vUv+texel*vec2(-.5,-.5)).rgb+texture2D(src,vUv+texel*vec2(.5,-.5)).rgb
          +texture2D(src,vUv+texel*vec2(-.5,.5)).rgb+texture2D(src,vUv+texel*vec2(.5,.5)).rgb)*.25*texture2D(exposure,vec2(.5)).r;
        float b=max(max(c.r,c.g),c.b);float s=clamp(b-threshold+knee,0.0,2.0*knee);s=s*s/(4.0*knee+1e-4);
        gl_FragColor=vec4(min(c*max(s,b-threshold)/max(b,1e-4),vec3(64.0)),1.0);
      }`,{src:{value:null},exposure:{value:null},threshold:{value:threshold},knee:{value:knee},texel:{value:new THREE.Vector2()}});
    this.down=mat(`uniform sampler2D src;uniform vec2 texel;varying vec2 vUv;
      void main(){
        vec3 c=texture2D(src,vUv).rgb*4.0;
        c+=texture2D(src,vUv+texel*vec2(-1.0,-1.0)).rgb+texture2D(src,vUv+texel*vec2(1.0,-1.0)).rgb
          +texture2D(src,vUv+texel*vec2(-1.0,1.0)).rgb+texture2D(src,vUv+texel*vec2(1.0,1.0)).rgb;
        gl_FragColor=vec4(c/8.0,1.0);
      }`,{src:{value:null},texel:{value:new THREE.Vector2()}});
    this.up=mat(`uniform sampler2D src;uniform vec2 texel;varying vec2 vUv;
      void main(){
        vec3 c=(texture2D(src,vUv+texel*vec2(-1.0,0.0)).rgb+texture2D(src,vUv+texel*vec2(1.0,0.0)).rgb
          +texture2D(src,vUv+texel*vec2(0.0,-1.0)).rgb+texture2D(src,vUv+texel*vec2(0.0,1.0)).rgb)*2.0
          +texture2D(src,vUv+texel*vec2(-1.0,-1.0)).rgb+texture2D(src,vUv+texel*vec2(1.0,-1.0)).rgb
          +texture2D(src,vUv+texel*vec2(-1.0,1.0)).rgb+texture2D(src,vUv+texel*vec2(1.0,1.0)).rgb;
        gl_FragColor=vec4(c/12.0,1.0);
      }`,{src:{value:null},texel:{value:new THREE.Vector2()}},{blending:THREE.AdditiveBlending,transparent:true});
    this.integrate=new THREE.ShaderMaterial({
      uniforms:{weight:{value:1},src:{value:null},aoTex:{value:null},depthTex:{value:null},
        projInv:{value:new THREE.Matrix4()},aoTexel:{value:new THREE.Vector2(1,1)},aoStrength:{value:ao}},
      vertexShader:quadVertex,depthTest:false,depthWrite:false,
      fragmentShader:`uniform float weight,aoStrength;uniform sampler2D src,aoTex,depthTex;
        uniform mat4 projInv;uniform vec2 aoTexel;varying vec2 vUv;
        // Joint bilateral upsampling of the half-resolution occlusion: of its four nearest
        // texels, those at another depth than this pixel (their g = view depth) weigh
        // nothing, so a pillow in front of the back cushion keeps a clean edge instead of
        // the half-resolution stair-steps and dark fringe of a plain bilinear read.
        float viewZ(vec2 uv){float d=texture2D(depthTex,uv).r;if(d>=1.0)return 1e4;vec4 v=projInv*vec4(uv*2.0-1.0,d*2.0-1.0,1.0);return -v.z/v.w;}
        vec2 aoUp(vec2 uv){
          float z=viewZ(uv);vec2 q=uv/aoTexel-.5,f=fract(q),b=(floor(q)+.5)*aoTexel;vec2 sum=vec2(0.);float w=0.0;
          for(int j=0;j<2;j++)for(int i=0;i<2;i++){
            vec3 t=texture2D(aoTex,b+vec2(float(i),float(j))*aoTexel).rgb;
            float k=(i==0?1.0-f.x:f.x)*(j==0?1.0-f.y:f.y)*exp(-abs(t.g-z)/(.008*z+.003))+1e-6;
            sum+=t.rb*k;w+=k;
          }
          return sum/w;
        }

        void main(){
          vec2 info=aoStrength>0.?aoUp(vUv):vec2(1.,0.);
          vec4 sampleHDR=texture2D(src,vUv);
          vec3 colour=sampleHDR.rgb*info.x+info.y*vec3(1.,.79,.57);
          // The street marks moving lanes in alpha. Ignore transparency
          // within the apartment and retain its full 32-sample lens.
          float traffic=sampleHDR.a<.99&&viewZ(vUv)>24.?1.-sampleHDR.a:0.;
          gl_FragColor=vec4(colour,max(weight,traffic));
        }`,
      transparent:true,toneMapped:false,blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,
      blendDst:THREE.OneMinusSrcAlphaFactor,blendEquation:THREE.AddEquation
    });
    this.final=new THREE.ShaderMaterial({
      uniforms:{src:{value:null},bloomTex:{value:null},aoTex:{value:null},exposure:{value:null},bloom:{value:bloom},base:{value:base},grain:{value:grain},vignette:{value:vignette},
        time:{value:0},resolution:{value:new THREE.Vector2()},depthTex:{value:null},projInv:{value:new THREE.Matrix4()},aoTexel:{value:new THREE.Vector2(1,1)},white:{value:new THREE.Vector3(...white)},saturation:{value:saturation},contrast:{value:contrast},aoStrength:{value:ao},showAO:{value:0}},
      vertexShader:quadVertex,depthTest:false,depthWrite:false,
      fragmentShader:`uniform sampler2D src,bloomTex,aoTex,exposure,depthTex;uniform mat4 projInv;uniform vec2 aoTexel;uniform float bloom,base,grain,vignette,time,saturation,contrast,aoStrength,showAO;uniform vec2 resolution;uniform vec3 white;varying vec2 vUv;
        float grainHash(vec2 p){p=fract(p*vec2(443.897,441.423));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
        void main(){
          float e=texture2D(exposure,vec2(.5)).r*base;

          // Bounded local contrast after the aperture integration. Preserve
          // saturated highlights at the boundary between the sheers and the sky.
          vec2 dp=1.15/resolution;
          vec3 center=texture2D(src,vUv).rgb;
          vec3 mean=.25*(texture2D(src,vUv+dp).rgb+texture2D(src,vUv-dp).rgb
            +texture2D(src,vUv+vec2(dp.x,-dp.y)).rgb+texture2D(src,vUv+vec2(-dp.x,dp.y)).rgb);
          vec3 detail=clamp(.44*(center-mean),-.068*center,.075*center);
          vec3 c=(center+detail)*e*white+texture2D(bloomTex,vUv).rgb*bloom;
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // Saturation and a gentle S-curve around mid grey (blacks stay black).
          vec3 d=gl_FragColor.rgb;
          float dl=dot(d,vec3(.2126,.7152,.0722));d=max(mix(vec3(dl),d,saturation),0.0);
          d=clamp(d,0.0,1.0);d=mix(d,d*d*(3.0-2.0*d),contrast);
          vec2 v=vUv-.5;d*=1.0-dot(v,v)*vignette;
          float n=grainHash(floor(vUv*resolution)+fract(time*7.31)*vec2(97.0,61.0))-.5;
          d+=n*grain*(1.0-d*.6);
          d+=vec3(.001,.0035,.007)*(1.-smoothstep(.0,.48,dl));
          gl_FragColor=vec4(clamp(d,0.0,1.0),1.0);
          if(showAO>.5)gl_FragColor=vec4(vec3(texture2D(aoTex,vUv).r),1.0);
        }`
    });
    // Stands in for the occlusion when the quality level turns the pass off (settings.ao 0).
    this.noAO=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1);this.noAO.needsUpdate=true;
    this.first=true;this.frame=0;this.time=0;
  }
  setSize(w,h){
    resize(this.full,w,h);this.lens.count=0;
    // Keep the canvas and exposure stable. A second, bounded set avoids
    // reallocating multisampled buffers every time the pointer starts/stops.
    const scale=Math.sqrt(1.55e6/(w*h));
    this.canScale=scale<.93;
    if(this.motion.sceneRT.samples!==this.sceneRT.samples){
      this.motion.sceneRT.samples=this.sceneRT.samples;this.motion.sceneRT.dispose();
    }
    if(this.canScale)resize(this.motion,Math.round(w*scale),Math.round(h*scale));
    else resize(this.motion,1,1);
  }
  // Starts compiling every pass's program (in the GPU process) before the first frame:
  // into a linear target as the passes do, the composite to the screen.
  compile(){
    const r=this.renderer,prior=r.getRenderTarget();
    for(const m of [this.aoMat,this.aoBlur,this.meter,this.adaptMat,this.prefilter,this.down,this.up,this.integrate,this.final]){
      this.quad.material=m;r.setRenderTarget(m===this.final?null:this.full.aoRT[0]);r.compile(this.quadScene,this.quadCam);
    }
    if(this.canScale){
      const {sceneRT,history,aoRT,mips}=this.motion;
      for(const t of [sceneRT,history,...aoRT,...mips])r.initRenderTarget(t);
    }
    r.setRenderTarget(prior);
  }
  // compileAsync links shaders but the driver can still build a pipeline
  // on the first actual draw with HDR + MSAA. Include off-camera materials
  // in one tiny pass so looking behind you doesn't trigger that work.
  async warmup(auto){
    const r=this.renderer,prior=r.getRenderTarget(),unculled=[];
    const tiny=new THREE.WebGLRenderTarget(32,32,{type:THREE.HalfFloatType,samples:this.sceneRT.samples});
    try{
      this.scene.traverseVisible(o=>{
        if(o.isMesh&&!o.isReflector&&o.frustumCulled){unculled.push(o);o.frustumCulled=false;}
      });
      r.setRenderTarget(tiny);r.render(this.scene,this.camera);
    }finally{
      for(const o of unculled)o.frustumCulled=true;
      r.setRenderTarget(prior);tiny.dispose();
    }
    this.render(1/60,auto);this.first=true;this.lens.count=0;
    const gl=r.getContext(),sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(!sync)return;
    gl.flush();
    while(gl.clientWaitSync(sync,0,0)===gl.TIMEOUT_EXPIRED)
      await new Promise(resolve=>setTimeout(resolve,16));
    gl.deleteSync(sync);
  }
  pass(material,target){
    this.quad.material=material;this.renderer.setRenderTarget(target);this.renderer.render(this.quadScene,this.quadCam);
  }
  render(dt=1/60,motion=false){
    const r=this.renderer,s=this.settings;
    const moving=motion&&this.canScale;
    if(this.moving!==moving){this.moving=moving;this.lens.count=0;}
    const {sceneRT,history,aoRT,mips}=moving?this.motion:this.full;
    this.final.uniforms.resolution.value.set(sceneRT.width,sceneRT.height);
    solar.samplePhase.value=this.lens.begin(sceneRT.width,sceneRT.height,
      this.first||r.shadowMap.needsUpdate||this.lastHaze!==s.haze,s.ao&&s.optics!==false,solar.shadeDrawn.value);
    this.lastHaze=s.haze;
    r.setRenderTarget(sceneRT);r.render(this.scene,this.camera);
    const src=history.texture,ao=s.ao;
    // Contact occlusion (half resolution), unless the quality level turned it off.
    const [aoA,aoB]=aoRT;
    if(ao>0){
      const ao=this.aoMat.uniforms,P=this.camera.projectionMatrix.elements;
      ao.sunVP.value.copy(this.sun.shadow.matrix);ao.sunDepth.value=this.sun.shadow.map?.texture||this.noAO;
      ao.eyeToWorld.value.copy(this.camera.matrixWorld);ao.haze.value=s.haze||0;
      ao.depthTex.value=sceneRT.depthTexture;ao.projInv.value.copy(this.camera.projectionMatrixInverse);
      ao.texel.value.set(1/aoA.width,1/aoA.height);ao.projScale.value.set(P[0]*.5,P[5]*.5);ao.radius.value=s.aoRadius;ao.bias.value=s.aoBias;ao.intensity.value=s.aoIntensity;
      this.pass(this.aoMat,aoA);
      const b=this.aoBlur.uniforms;
      b.src.value=aoA.texture;b.dir.value.set(1/aoA.width,0);this.pass(this.aoBlur,aoB);
      b.src.value=aoB.texture;b.dir.value.set(0,1/aoA.height);this.pass(this.aoBlur,aoA);
    }
    // Running linear HDR mean, before exposure, bloom or display transform.
    // Motion replaces the entire previous frame. No velocity estimates or reprojection.
    const u=this.integrate.uniforms;
    u.src.value=sceneRT.texture;u.depthTex.value=sceneRT.depthTexture;
    u.projInv.value.copy(this.camera.projectionMatrixInverse);u.aoTex.value=ao>0?aoA.texture:this.noAO;
    u.aoTexel.value.set(1/aoA.width,1/aoA.height);u.aoStrength.value=ao;
    // Keep fine jets and droplets responsive at a stationary viewpoint.
    u.weight.value=1/Math.min(s.flow?3:32,this.lens.count);
    const clear=r.autoClear;r.autoClear=false;
    this.pass(this.integrate,history);r.autoClear=clear;
    this.lens.end();solar.samplePhase.value=0;
    // Metering every frame is cheap (64²); adaptation eases over ~1.5 s.
    this.meter.uniforms.src.value=src;this.pass(this.meter,this.lumRT);
    const [prev,next]=this.frame%2?[this.expRT[1],this.expRT[0]]:[this.expRT[0],this.expRT[1]];this.frame++;
    const a=this.adaptMat.uniforms;a.lum.value=this.lumRT.texture;a.prev.value=prev.texture;a.rate.value=1-Math.exp(-dt*2.2);a.first.value=this.first?1:0;
    a.key.value=s.key;a.strength.value=s.adapt;a.shadowAdapt.value=s.shadowAdapt||0;a.lo.value=s.minExposure;a.hi.value=s.maxExposure;
    this.pass(this.adaptMat,next);this.first=false;
    // Bloom chain.
    const p=this.prefilter.uniforms;p.src.value=src;p.exposure.value=next.texture;p.threshold.value=s.threshold;p.knee.value=s.knee;
    p.texel.value.set(1/sceneRT.width,1/sceneRT.height);this.pass(this.prefilter,mips[0]);
    for(let i=1;i<mips.length;i++){
      const u=this.down.uniforms;u.src.value=mips[i-1].texture;u.texel.value.set(1/mips[i-1].width,1/mips[i-1].height);this.pass(this.down,mips[i]);
    }
    for(let i=mips.length-1;i>0;i--){
      const u=this.up.uniforms;u.src.value=mips[i].texture;u.texel.value.set(1/mips[i].width,1/mips[i].height);this.pass(this.up,mips[i-1]);
    }
    if(!s.stillGrain)this.time+=dt;
    const f=this.final.uniforms;f.src.value=src;f.bloomTex.value=mips[0].texture;f.aoTex.value=ao>0?aoA.texture:this.noAO;f.exposure.value=next.texture;
    f.bloom.value=s.bloom/mips.length;f.base.value=s.base;f.grain.value=s.grain;f.vignette.value=s.vignette;f.time.value=this.time;
    f.white.value.set(...s.white);f.saturation.value=s.saturation;f.contrast.value=s.contrast;f.aoStrength.value=ao;f.showAO.value=s.showAO?1:0;

    this.pass(this.final,null);
  }
}
