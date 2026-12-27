import {TurnView,reconstruct} from './reproyeccion.mjs?v=0fdd38a6b6';
import {sourceUniforms} from './geometria-luz.mjs?v=0e647dae60';
import {refreshPeriod,contactShader,filterShader,resolveShader,transferShader,transportPass} from './transporte.mjs?v=344ba87e6b';
import {Lens} from './optica.mjs?v=32d5a8db23';
import {solar} from './sol.mjs?v=a8dae8e84e';
import {contactGLSL} from './contacto.mjs?v=404816351c';
import {History} from './reuso.mjs?v=768ae8689f';
import * as THREE from './assets/three.module.js';

// HDR post-processing after one multisampled scene render:
//  1. view-dependent diffuse exchange at contact, with bilateral reconstruction;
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
  return {sceneRT,history:target(),aoRT:[target(),target(),target()],mips:Array.from({length:5},target)};
}
function resize({sceneRT,history,aoRT,mips},w,h){
  sceneRT.setSize(w,h);history.setSize(w,h);
  for(const t of aoRT)t.setSize(Math.max(1,w>>1),Math.max(1,h>>1));
  for(const m of mips){w=Math.max(1,w>>1);h=Math.max(1,h>>1);m.setSize(w,h);}
}

export class Post{
  constructor(renderer,scene,camera,{bloom=.15,threshold=.95,knee=.7,key=.40,adapt=.35,minExposure=.55,maxExposure=2.6,base=.5,grain=.018,vignette=.30,
    white=[1.03,1,.95],saturation=1.0,contrast=.5,ao=1,aoRadius=1.08,aoBias=.028}={}){
    Object.assign(this,{renderer,scene,camera});
    this.settings={bloom,threshold,knee,key,adapt,minExposure,maxExposure,base,grain,vignette,white,saturation,contrast,ao,aoRadius,aoBias};
    this.lens=new Lens(camera,scene);
    this.full=buffers(4);this.sceneRT=this.full.sceneRT;
    // The reflection atlas already warms single-sample HDR pipelines.
    // In motion antialias at the reconstruction grid, across subpixel views.
    this.motion=buffers(0);this.moving=false;this.navigating=false;
    this.turn=new TurnView();this.elapsed=0;
    this.meterPosition=new THREE.Vector3();this.exposureIndex=0;
    this.lightChange=0;this.shadowVP=new THREE.Matrix4();
    this.shadowGrid=new THREE.Matrix4();
    this.pair=[target(),target()];
    this.previousVP=new THREE.Matrix4();
    this.lastColour=null;
    this.viewRay=new THREE.Matrix4();
    this.lumRT=new THREE.WebGLRenderTarget(64,64,{...half,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
    this.expRT=[0,1].map(()=>new THREE.WebGLRenderTarget(1,1,{...half,type:THREE.FloatType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter}));
    this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2));this.quad.frustumCulled=false;
    this.quadScene=new THREE.Scene();this.quadScene.add(this.quad);this.quadCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    const mat=(fragmentShader,uniforms,extra={})=>new THREE.ShaderMaterial({uniforms,vertexShader:quadVertex,fragmentShader,depthTest:false,depthWrite:false,toneMapped:false,...extra});
    this.reconstruct=mat(reconstruct,{current:{value:null},previous:{value:null},valid:{value:0},
      stillDepth:{value:null},fromStill:{value:false},depthAB:{value:new THREE.Vector2()},
      toPrevious:{value:new THREE.Matrix4()},jitter:{value:new THREE.Vector2()}});
    this.emptyField=new THREE.DataTexture(new Uint32Array(1),1,1,THREE.RedIntegerFormat,THREE.UnsignedIntType);
    this.emptyField.internalFormat='R32UI';this.emptyField.needsUpdate=true;
    // Shadow history uses the actual optical pose (including jitter), even
    // when the colour history switches between navigation and MSAA.
    const history={previousShadow:{value:null},shadowTransform:{value:new THREE.Matrix4()},reuseShadow:{value:false},still:{value:false}};
    this.aoMat=mat(contactShader,{...history,refreshTile:{value:-1},refresh:{value:refreshPeriod},depthTex:{value:null},src:{value:null},projInv:{value:new THREE.Matrix4()},
      cameraToWorld:{value:camera.matrixWorld},closeField:{value:this.emptyField},closeDims:{value:new THREE.Vector3()},
      closeOrigin:{value:new THREE.Vector3()},closeScale:{value:0},closeShift:{value:3},rayCount:{value:0},
      samplePhase:solar.samplePhase,projScale:{value:new THREE.Vector2()},radius:{value:aoRadius},bias:{value:aoBias}});
    this.aoBlur=mat(filterShader,{...history,priorWeight:{value:0},depthTex:this.aoMat.uniforms.depthTex,src:{value:null},dir:{value:new THREE.Vector2()}});
    this.meter=mat(`uniform sampler2D src;uniform vec3 crop;varying vec2 vUv;
      void main(){
        vec3 c=texture2D(src,(vUv-.5)*crop.x+crop.yz+.5).rgb;float l=dot(c,vec3(.2126,.7152,.0722));
        // A NaN or Inf pixel would make the mean, then the exposure (fed back each frame), NaN for good.
        l=(floatBitsToUint(l)&0x7f800000u)==0x7f800000u?1e-4:clamp(l,1e-4,6e4);
        vec2 d=(vUv-.5)*vec2(1.3,1.0);float w=exp(-dot(d,d)*5.0);
        gl_FragColor=vec4(w*log(l),w,w*smoothstep(3.,16.,l),0.0);
      }`,{src:{value:null},crop:{value:new THREE.Vector3(1,0,0)}});
    this.adaptMat=mat(`uniform sampler2D lum,prev;uniform bool walking;uniform float rate,key,strength,shadowAdapt,lo,hi,first;varying vec2 vUv;
      void main(){
        vec4 m=textureLod(lum,vec2(.5),8.0);float avg=exp(m.x/max(m.y,1e-6));
        float target=pow(key/avg,strength);
        target*=pow(max(1.0,.026/avg),shadowAdapt);
        // Preserve the window when a substantial part of the frame is very bright.
        target*=1.-.16*smoothstep(.025,.24,m.z/max(m.y,1e-6));
        target=clamp(target,lo,hi);
        float p=texture2D(prev,vec2(.5)).r;
        bool badT=(floatBitsToUint(target)&0x7f800000u)==0x7f800000u,badP=(floatBitsToUint(p)&0x7f800000u)==0x7f800000u;
        if(badT)target=badP?1.0:p;
        // Ignore small metering differences between neighbouring views.
        // Bound the change per metre in stops, including near a window.
        if(walking&&!badP&&p>0.){
          float ev=log2(target/p);
          target=p*exp2(sign(ev)*clamp(abs(ev)-.12,0.,.65));
        }
        gl_FragColor=vec4(first>.5||badP?target:mix(p,target,1.-pow(1.-rate,target<p?1.52:.72)),0.0,0.0,1.0);
      }`,{walking:{value:false},lum:{value:null},prev:{value:null},rate:{value:1},key:{value:key},strength:{value:adapt},shadowAdapt:{value:0},lo:{value:minExposure},hi:{value:maxExposure},first:{value:1}});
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
      uniforms:{navigation:{value:false},kept:{value:0},weight:{value:1},src:{value:null},aoTex:{value:null},depthTex:{value:null},
        cameraToWorld:{value:new THREE.Matrix4()},projInv:{value:new THREE.Matrix4()},aoTexel:{value:new THREE.Vector2(1,1)},aoStrength:{value:ao}},
      vertexShader:quadVertex,depthTest:false,depthWrite:false,
      fragmentShader:`uniform bool navigation;uniform float kept,weight,aoStrength;uniform sampler2D src,aoTex,depthTex;
        uniform mat4 projInv;uniform vec2 aoTexel;varying vec2 vUv;
        ${resolveShader}
        #ifdef KEPT
        ${contactGLSL}
        vec3 eyeAt(ivec2 q,vec2 pixel){
          vec4 v=projInv*vec4((vec2(q)+.5)*pixel*2.-1.,texelFetch(depthTex,q,0).r*2.-1.,1.);return v.xyz/v.w;
        }
        // The kept shadow of the surface in this pixel: its place and its face come from the depth.
        float storedContact(vec2 uv,vec4 beauty){
          ivec2 size=textureSize(depthTex,0),mx=size-1,q=min(ivec2(uv*vec2(size)),mx);vec2 pixel=1./vec2(size);
          if(texelFetch(depthTex,q,0).r>=1.)return 1.;
          vec3 p=eyeAt(q,pixel);
          if(-p.z>32.)return 1.;
          vec3 r=eyeAt(min(q+ivec2(1,0),mx),pixel)-p,l=p-eyeAt(max(q-ivec2(1,0),ivec2(0)),pixel);
          vec3 t=eyeAt(min(q+ivec2(0,1),mx),pixel)-p,b=p-eyeAt(max(q-ivec2(0,1),ivec2(0)),pixel);
          vec3 N=cross(abs(r.z)<abs(l.z)&&q.x<mx.x||q.x==0?r:l,abs(t.z)<abs(b.z)&&q.y<mx.y||q.y==0?t:b);
          N=dot(N,N)>1e-24?normalize(N):normalize(-p);
          // A multisampled depth is that of one sample, up to half a pixel off the centre: on a
          // surface seen at a slant the point can fall behind it. With large pixels (a screen of
          // scale 1, a lowered resolution) the crease test then met the wall itself and darkened
          // all of it. Half a pixel of clearance along the normal; nothing on a face seen head on.
          p-=N*(length(N.xy)*p.z*pixel.y*projInv[1][1]);
          vec2 mat=surface(beauty.a);
          float Y=max(dot(beauty.rgb,vec3(.2126,.7152,.0722)),.0001);
          float light=contactLight((cameraToWorld*vec4(p,1.)).xyz,mat3(cameraToWorld)*N,mat.x,3.14159265*Y*mat.y/max(.05,mat.x));
          return mix(1.,light,mat.y*kept*(1.-smoothstep(16.,32.,-p.z)));
        }
        #endif
        void main(){
          vec4 sampleHDR=texture2D(src,vUv);
          vec3 colour=aoStrength>0.?contact(vUv,sampleHDR):sampleHDR.rgb;
          #ifdef KEPT
          if(kept>0.)colour*=storedContact(vUv,sampleHDR);
          #endif
          if(navigation){gl_FragColor=vec4(colour,viewZ(vUv));return;}
          // The street marks moving lanes in alpha. Ignore transparency
          // within the apartment and retain its full temporal integration.
          float traffic=sampleHDR.a<.99&&viewZ(vUv)>24.?1.-sampleHDR.a:0.;
          gl_FragColor=vec4(colour,max(weight,traffic));
        }`,
      transparent:true,toneMapped:false,blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,
      blendDst:THREE.OneMinusSrcAlphaFactor,blendEquation:THREE.AddEquation
    });
    this.final=new THREE.ShaderMaterial({
      uniforms:{warp:{value:this.turn.warp},src:{value:null},bloomTex:{value:null},aoTex:{value:null},exposure:{value:null},bloom:{value:bloom},base:{value:base},grain:{value:grain},vignette:{value:vignette},
        time:{value:0},resolution:{value:new THREE.Vector2()},depthTex:{value:null},projInv:{value:new THREE.Matrix4()},aoTexel:{value:new THREE.Vector2(1,1)},white:{value:new THREE.Vector3(...white)},saturation:{value:saturation},contrast:{value:contrast},aoStrength:{value:ao},showAO:{value:0}},
      vertexShader:`uniform mat4 warp;varying vec3 ray;varying vec2 vUv;
        void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);
          ray=(warp*vec4(position.xy,0.,1.)).xyw;}`,depthTest:false,depthWrite:false,
      fragmentShader:`varying vec3 ray;uniform sampler2D src,bloomTex,aoTex,exposure,depthTex;uniform mat4 projInv;uniform vec2 aoTexel;uniform float bloom,base,grain,vignette,time,saturation,contrast,aoStrength,showAO;uniform vec2 resolution;uniform vec3 white;varying vec2 vUv;
        ${transferShader}
        float grainHash(vec2 p){p=fract(p*vec2(443.897,441.423));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
        void main(){
          float e=texture2D(exposure,vec2(.5)).r*base;

          // Bounded local contrast after the aperture integration. Preserve
          // saturated highlights at the boundary between the sheers and the sky.
          vec2 uv=ray.xy/ray.z*.5+.5;
          vec2 dp=1.15/resolution;
          vec3 center=texture2D(src,uv).rgb;
          vec3 mean=.25*(texture2D(src,uv+dp).rgb+texture2D(src,uv-dp).rgb
            +texture2D(src,uv+vec2(dp.x,-dp.y)).rgb+texture2D(src,uv+vec2(-dp.x,dp.y)).rgb);
          vec3 detail=clamp(.44*(center-mean),-.068*center,.075*center);
          vec3 c=(center+detail)*e*white+texture2D(bloomTex,uv).rgb*bloom;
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
          if(showAO>.5)gl_FragColor=vec4(vec3(diffuseTransfer(texture2D(aoTex,vUv).rgb,.5)),1.);
        }`
    });
    // Stands in for the occlusion when the quality level turns the pass off (settings.ao 0).
    this.noAO=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);this.noAO.needsUpdate=true;
    this.first=true;this.frame=0;this.time=0;this.follow=0;this.recent=5;this.swinging=0;
  }
  setContactField(field,uniforms){
    this.lastShadow=null;this.contactField=field;this.contactKept=uniforms.contactOn;
    for(const name in uniforms)if(/^contact|^live(Sky|Lamps|Mask)$/.test(name))this.integrate.uniforms[name]=uniforms[name];
    const kept=!!uniforms.contactAtlas?.value;
    if(kept!==!!this.integrate.defines?.KEPT){this.integrate.defines=kept?{KEPT:1}:{};this.integrate.needsUpdate=true;}
    for(const name of sourceUniforms)if(uniforms[name])this.aoMat.uniforms[name]=uniforms[name];
  }
  setSize(w,h){
    resize(this.full,w,h);this.lens.count=0;
    // Keep the canvas and exposure stable. A second, bounded set avoids
    // reallocating multisampled buffers every time the pointer starts/stops.
    this.turn.age=Infinity;this.lastColour=this.lastShadow=null;
    const scale=Math.min(1,Math.sqrt((this.motionPixels??1.02e6)/(w*h)));
    this.canScale=scale<.97;
    const mw=Math.max(1,Math.round(w*scale)),mh=Math.max(1,Math.round(h*scale));
    resize(this.motion,mw,mh);
    const out=Math.min(1,scale*1.6);
    for(const t of this.pair)t.setSize(Math.max(1,Math.round(w*out)),Math.max(1,Math.round(h*out)));
  }
  // Starts compiling every pass's program (in the GPU process) before the first frame:
  // into a linear target as the passes do, the composite to the screen.
  compile(){
    const r=this.renderer,prior=r.getRenderTarget();
    for(const m of [this.aoMat,this.aoBlur,this.meter,this.adaptMat,this.prefilter,this.down,this.up,this.integrate,this.reconstruct,this.final]){
      this.quad.material=m;r.setRenderTarget(m===this.final?null:this.full.aoRT[0]);r.compile(this.quadScene,this.quadCam);
    }
    if(this.navigation&&this.reduces){
      const {sceneRT,history,aoRT,mips}=this.motion;
      for(const t of [sceneRT,history,...aoRT,...mips,...this.pair])r.initRenderTarget(t);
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
  // The light may change under a camera at rest; the mean of its samples goes on from there.
  keeps(c){return !this.first||this.lens.count>12&&this.lens.pos.distanceToSquared(c.position)<1e-8;}
  // The buffers the size of the screen are given back while a finished still is on show (reposo.mjs):
  // three makes them again when next drawn into. Not the mean of its samples nor the exposure: with
  // them the picture goes on from where it was.
  release(){
    const {full,motion,past}=this;
    for(const {sceneRT,aoRT,mips} of [full,motion])for(const t of [sceneRT,...aoRT,...mips])t.dispose();
    motion.history.dispose();for(const t of this.pair)t.dispose();
    if(past){for(const t of [past.colours,past.depths,past.tiles,past.details])t.dispose();past.ready=false;}
    if(this.lastColour!==full.history.texture)this.lastColour=null;
    this.lastShadow=null;this.turn.age=Infinity;this.noDepth=true;
  }
  // The last picture again, as it was.
  present(){this.pass(this.final,null);}
  pass(material,target){
    this.quad.material=material;this.renderer.setRenderTarget(target);this.renderer.render(this.quadScene,this.quadCam);
  }
  render(dt=1/60,motion=false,reduce=true){
    const r=this.renderer,s=this.settings;
    // Full-resolution navigation reuses only shadows. Colour and depth stay fresh.
    const c=this.camera,navigating=!!(motion&&this.navigation),reduced=navigating&&reduce;
    // The full target still contains the pose from *before* navigation.
    // Always replace it on exit, even if the last two eye poses coincide.
    const stopping=this.moving&&!reduced;
    if(this.moving!==reduced||this.navigating!==navigating)this.lens.count=0;
    this.navigating=navigating;
    this.moving=reduced;
    const dirty=this.first||s.stirred||r.shadowMap.needsUpdate;
    const reset=dirty||s.flow||s.dynamic||this.lens.shade!==solar.shadeDrawn.value;
    if(this.first)this.lightChange=0;
    if(s.meterLight||(!this.first&&(dirty||this.lens.shade!==solar.shadeDrawn.value)))this.lightChange=1.6;
    const turn=reduced&&c.userData.turning&&!reset&&!s.relight&&this.lens.pos.distanceToSquared(c.position)<1e-10;
    this.elapsed+=dt;
    if(reset)this.lastColour=null;
    c.updateMatrixWorld();
    if(this.turn.reuse(c,dt,turn)){
      this.pass(this.final,null);
      return;
    }
    if(this.noDepth){if(reduced)this.lastColour=null;this.noDepth=false;}   // a turn starts from the depth of the still
    const {sceneRT,history,aoRT,mips}=reduced?this.motion:this.full;
    solar.samplePhase.value=this.lens.begin(sceneRT.width,sceneRT.height,
      navigating||dirty&&!this.keeps(c),s.ao&&(s.optics!==false||s.accumulateLight),solar.shadeDrawn.value,s.optics!==false);
    this.turn.begin(c,turn);
    if(reduced){
      const u=this.reconstruct.uniforms;
      const e=c.projectionMatrix.elements;
      this.viewRay.set(1/e[0],0,e[8]/e[0],0, 0,1/e[5],e[9]/e[5],0, 0,0,-1,0, 0,0,0,1);
      u.toPrevious.value.copy(this.previousVP).multiply(c.matrixWorld).multiply(this.viewRay);
      this.previousVP.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
      const i=this.frame%8;
      solar.samplePhase.value=(i*.618033989)%1;
      u.jitter.value.set(((i+.5)/8-.5)/sceneRT.width,(((i*3)%8+.5)/8-.5)/sceneRT.height);
      if(!this.lastColour)u.jitter.value.set(0,0);
      e[8]+=2*u.jitter.value.x;e[9]+=2*u.jitter.value.y;
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    }
    r.setRenderTarget(sceneRT);
    const contactEnabled=this.aoMat.uniforms.liveMask?.value??15;
    // Kept on the surfaces (contacto.mjs) there is nothing to trace: the materials read it.
    const kept=this.contactKept?.value||0,ao=contactEnabled&8?s.ao*(1-kept):0;
    solar.surfaceBias.value=reduced?Math.max(-1,Math.log2(sceneRT.width/this.full.sceneRT.width)):0;
    transportPass.value=!!(contactEnabled&8)&&s.ao>0;
    // On a computer the opaque surfaces keep the shading of the previous frame while moving.
    // Not on the terrace: the view is the street, cheaper to draw than to look up.
    const past=navigating&&!reduce&&c.position.z>-8.7?this.past??=new History(r,this.scene.userData.openings):null;
    if(!past&&this.past)this.past.ready=false;
    past?.begin(this.scene,c,sceneRT,!reset&&!s.relight&&!s.meterLight);
    try{r.render(this.scene,this.camera);}finally{
      solar.surfaceBias.value=0;transportPass.value=false;past?.end(this.scene,c);
    }
    let src=history.texture;
    // Contact occlusion (half resolution), unless the quality level turned it off.
    // A turn can start from a still in the very same buffers. Keep the last
    // filtered shadow intact for both the trace and the vertical filter.
    const reuse=!!(ao&&(navigating||this.navigation)&&this.lastColour&&this.lastShadow&&!s.relight&&!s.meterLight);
    if(reuse&&this.lastShadow===aoRT[0].texture)[aoRT[0],aoRT[2]]=[aoRT[2],aoRT[0]];
    const [aoA,aoB]=aoRT;
    if(ao>0){
      const ao=this.aoMat.uniforms,P=this.camera.projectionMatrix.elements;
      ao.depthTex.value=sceneRT.depthTexture;ao.projInv.value.copy(this.camera.projectionMatrixInverse);
      ao.src.value=sceneRT.texture;ao.projScale.value.set(P[0]*.5,P[5]*.5);ao.radius.value=s.aoRadius;ao.bias.value=s.aoBias;
      const grid=this.contactField;
      ao.closeField.value=grid?.texture||this.emptyField;
      const compact=grid?.side===4;
      ao.closeShift.value=compact?2:3;
      const fast=motion||s.optics===false&&!s.accumulateLight;
      ao.rayCount.value=grid?.texture?(fast?(compact||reduced?1:2):3):0;
      if(grid){ao.closeDims.value.copy(grid.dimensions);ao.closeOrigin.value.copy(grid.origin);ao.closeScale.value=grid.scale;}
      ao.reuseShadow.value=reuse;
      ao.still.value=!navigating&&this.lens.count>1;
      this.aoBlur.uniforms.priorWeight.value=stopping?.72:.42;
      ao.previousShadow.value=reuse?this.lastShadow:this.noAO;
      // A still picture is a mean of a dozen frames: a quarter of the rays in each is enough.
      ao.refresh.value=navigating?refreshPeriod:4;
      ao.refreshTile.value=reuse&&(navigating||ao.still.value)?this.frame%ao.refresh.value:-1;
      if(reuse)ao.shadowTransform.value.copy(this.shadowVP).multiply(c.matrixWorld).multiply(c.projectionMatrixInverse);
      // Each half-resolution sample is taken at pixel (2i+1, 2j+1).
      // Register that half-pixel offset, including on odd-sized targets.
      const w=2*aoA.width,h=2*aoA.height;
      this.shadowGrid.set(sceneRT.width/w,0,0,(sceneRT.width-w-1)/w,
        0,sceneRT.height/h,0,(sceneRT.height-h-1)/h, 0,0,1,0, 0,0,0,1);
      this.shadowVP.multiplyMatrices(this.shadowGrid,c.projectionMatrix).multiply(c.matrixWorldInverse);
      this.pass(this.aoMat,aoA);
      const b=this.aoBlur.uniforms;
      // Only a cold history needs the wide filter. Preserve fine contact
      // detail once the reconstructed radiance has temporal support.
      for(let stride=1;stride<=(motion&&!this.lastColour?3:1);stride+=2){
        b.src.value=aoA.texture;b.dir.value.set(stride/aoA.width,0);this.pass(this.aoBlur,aoB);
        b.src.value=aoB.texture;b.dir.value.set(0,stride/aoA.height);this.pass(this.aoBlur,aoA);
      }
    }
    this.lastShadow=ao>0&&!s.relight?aoA.texture:null;
    // Running linear HDR mean, before exposure, bloom or display transform.
    // The navigation pass writes eye depth instead of a blending weight.
    const u=this.integrate.uniforms;
    u.src.value=sceneRT.texture;u.depthTex.value=sceneRT.depthTexture;
    u.projInv.value.copy(this.camera.projectionMatrixInverse);u.aoTex.value=ao>0?aoA.texture:this.noAO;
    u.aoTexel.value.set(1/aoA.width,1/aoA.height);u.aoStrength.value=ao;
    // Keep fine jets and droplets responsive at a stationary viewpoint.
    // At rest, the plain mean of all the samples: it settles. Not while the light is changing.
    // While it is, and for as long as the mean takes to catch up, only the last few count.
    // Few enough not to trail behind a door; a dozen where only light changes, or the edges shimmer.
    // A lamp or the hour redraws the shadow map once; a door, frame after frame.
    this.swinging=dirty?this.swinging+1:0;
    if(s.relight||s.follow||dirty){const quick=this.swinging>2;this.follow=quick?14:24;this.recent=quick?5:12;}
    if(this.follow>0){this.follow--;this.lens.count=Math.min(this.lens.count,this.recent);}
    u.weight.value=1/Math.min(s.flow?3:s.lively?12:64,this.lens.count);
    u.kept.value=contactEnabled&8?s.ao*kept:0;u.cameraToWorld.value.copy(this.camera.matrixWorld);
    u.navigation.value=reduced;
    this.integrate.blending=reduced?THREE.NoBlending:THREE.CustomBlending;
    const clear=r.autoClear;r.autoClear=false;
    this.pass(this.integrate,history);r.autoClear=clear;
    this.lens.end();solar.samplePhase.value=0;
    if(reduced){
      const h=this.reconstruct.uniforms;
      h.fromStill.value=this.lastColour===this.full.history.texture;
      h.stillDepth.value=this.full.sceneRT.depthTexture;
      const projection=c.projectionMatrix.elements;
      h.depthAB.value.set(projection[10],projection[14]);
      h.valid.value=this.lastColour?1:0;h.current.value=src;h.previous.value=this.lastColour||this.pair[0].texture;
      this.pass(this.reconstruct,this.pair[1]);
      this.pair.reverse();src=this.pair[0].texture;
    }else if(this.navigation){
      // Seed the next turn with the converged full-resolution photograph.
      this.previousVP.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
    }
    this.lastColour=s.dynamic||s.flow?null:src;
    this.final.uniforms.resolution.value.set(src.image.width,src.image.height);
    // A turn or the end of a step must not change the exposure. Adapt
    // per metre travelled, ignoring vertical head bob. Actual lighting
    // edits and reference captures keep time-based metering.
    const distance=Math.hypot(c.position.x-this.meterPosition.x,c.position.z-this.meterPosition.z);
    const walking=this.navigation&&!this.first&&!this.lightChange;
    const rate=walking?distance*1.35:this.elapsed*2.2;
    this.meterPosition.copy(c.position);
    this.lightChange=Math.max(0,this.lightChange-this.elapsed);
    this.elapsed=0;this.frame++;
    if(this.first||rate>1e-5){
      const warp=this.turn.warp.elements;
      this.meter.uniforms.crop.value.set(warp[0],warp[12]*.5,warp[13]*.5);
      this.meter.uniforms.src.value=src;this.pass(this.meter,this.lumRT);
      const prev=this.expRT[this.exposureIndex];
      this.exposureIndex=1-this.exposureIndex;
      const a=this.adaptMat.uniforms;a.lum.value=this.lumRT.texture;a.prev.value=prev.texture;
      a.walking.value=walking;a.rate.value=1-Math.exp(-rate);a.first.value=this.first?1:0;
      a.key.value=s.key;a.strength.value=s.adapt;a.shadowAdapt.value=s.shadowAdapt||0;a.lo.value=s.minExposure;a.hi.value=s.maxExposure;
      this.pass(this.adaptMat,this.expRT[this.exposureIndex]);this.first=false;
    }
    const next=this.expRT[this.exposureIndex];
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
