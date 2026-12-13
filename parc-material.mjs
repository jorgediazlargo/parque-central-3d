import {projection} from './parc-shadow.mjs?v=67f0efc45a';
import {foliage} from './arbolado.mjs?v=104520407f';
import {skyUV} from './parc-sky.mjs?v=18d06a2acf';
import * as T from './assets/three.module.js';

// All of the street is outside the indoor probes. Work in the same linear
// radiance range as the photographic skyline, including in the solar study.
// R = contact / tree shadow, G = light spilling from street lamps at night.
export function streetMap(){
  const size=1024,bytes=new Uint8Array(size*size*2);
  function spot([x,z],radius,amount,light=false){
    const u=599+x/.614,v=686+z/.614,r=radius/.614;
    for(let j=Math.max(0,Math.floor(v-r));j<=Math.min(size-1,v+r);j++){
      for(let i=Math.max(0,Math.floor(u-r));i<=Math.min(size-1,u+r);i++){
        const d=Math.max(0,1-((i-u)**2+(j-v)**2)/(r*r));
        const k=2*(j*size+i)+Number(light);
        bytes[k]=Math.max(bytes[k],Math.min(255,255*amount*d*d));
      }
    }
  }
  const map=new T.DataTexture(bytes,size,size,T.RGFormat);
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return {map,spot};
}
export function streetMaterial(ortho,shade,sky,solar,city){
  return new T.ShaderMaterial({
    side:T.DoubleSide,toneMapped:false,
    uniforms:{multisample:{value:false},skyline:city,cover:{value:null},delta:{value:0},slope:{value:new T.Vector2()},strength:{value:1},
      leaves:{value:foliage(T)},ortho:{value:ortho},shade:{value:shade},irradiance:{value:sky},
      night:solar.cloudNight,golden:solar.golden,time:solar.cloudTime},
    vertexShader:`
      attribute vec3 pigment;
      attribute vec4 surface;
      varying vec3 tint,ray;
      centroid varying vec3 local;
      centroid varying vec2 q;
      flat out vec2 feature;
      void main(){
        ray=(modelMatrix*vec4(position,1.)).xyz-cameraPosition; tint=pigment;local=position;
        // Interpolate coordinates, never the material id or window seed.
        q=surface.xy;feature=surface.zw;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        // At 200 m ground paint and pavement may fall into the same
        // depth bin. Spread only the few centimetres below the curbs.
        gl_Position.z+=max(0.,.26-position.y)*.000018*gl_Position.w;
      }`,
    fragmentShader:projection+skyUV+`
      uniform sampler2D leaves,cover,skyline;
      uniform float delta,strength;
      uniform bool multisample;
      float shadow(vec3 p){
        vec2 st=groundUV(p);
        if(any(greaterThan(abs(st-.5),vec2(.499))))return 0.;
        vec2 center=(floor(st/delta-.5)+.5)*delta;
        vec2 f=(st-center)/delta;
        float z=.01+p.y*.0175+.0045;
        vec4 h=vec4(texture2D(cover,center).r,texture2D(cover,center+vec2(delta,0.)).r,
                    texture2D(cover,center+vec2(0.,delta)).r,texture2D(cover,center+vec2(delta)).r);
        vec4 occlusion=smoothstep(z,z+.003,h);
        return mix(mix(occlusion.x,occlusion.y,f.x),mix(occlusion.z,occlusion.w,f.x),f.y)*strength;
      }
      uniform vec3 irradiance;
      uniform sampler2D ortho,shade;
      uniform float night,golden,time;
      varying vec3 tint,ray;
      centroid varying vec3 local;
      centroid varying vec2 q;
      flat in vec2 feature;
      float hash(vec2 p){
        vec3 a=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
        a+=dot(a,a.yzx+19.19);
        return fract((a.x+a.y)*a.z);
      }
      void main(){
        vec2 st=(local.xz/.307+vec2(1198.,1372.))/2048.;
        vec2 lights=texture2D(shade,st).rg;
        vec3 c=tint,emit=vec3(0.);
        float coverage=1.;
        float d=length(local.xz);
        float id=feature.x,key=feature.y;
        vec2 pixel=max(fwidth(q),vec2(.0001));
        vec3 amber=vec3(1.,.51,.19);
        // Filter world-space grain as it becomes smaller than a pixel.
        vec2 cell=(local.xz+local.y*.873)*6.;
        float grit=mix(hash(floor(cell)),.5,smoothstep(.22,1.,length(fwidth(cell))));
        if(id==1.){
          // PNOA MA, north up. Keep the high-frequency ballast and paving.
          c=texture2D(ortho,vec2(st.x,1.-st.y)).rgb;
          float green=smoothstep(.0,.049,c.g-c.r*.89);
          c*=mix(vec3(1.19,1.04,.91),vec3(1.18,1.15,.88),green);
          c*=.76+.38*grit;
          float plant=smoothstep(.0,.046,c.g-c.r*.97);
          c=mix(c,c*vec3(.83,.9,.51),plant);
          float drift=hash(floor((local.xz+.12*grit)*1.6));
          c*=.93+.14*drift;
        }else if(id==2.){
          // Rows of curved terracotta tiles. Attenuate the fluting at grazing angles.
          vec2 uv=q*vec2(5.1,3.55);
          float fade=1.-smoothstep(.4,1.4,length(fwidth(uv)));
          c*=.79+.31*hash(floor(uv*.31))+fade*(.35*sin(uv.x*6.283)+.22*fract(uv.y)-.11);
          c*=.78+.22*smoothstep(.0,.35,mod(q.x,5.));
          float moss=hash(floor(q*vec2(.86,1.45)));
          c*=.91+.18*moss;
          c+=vec3(.066,.043,.027)*step(.89,moss)*grit;
          c*=.76+.25*smoothstep(.0,.31,q.y);
          c*=.91+.18*grit;
        }else if(id==3.){
          // Window bays, rolled blinds, mullions and recessed balcony shade.
          vec2 bay=fract(q);
          float r=hash(floor(q)+key*111.);
          float edge=abs(bay.x-.5);
          float wide=step(.49,key);
          // Analytic coverage for edges that move by fractions of a pixel.
          // Evaluate widths before fract(), including across window bays.
          vec2 aa=min(.56*pixel,vec2(.22));
          float side=.246+.13*wide,sill=.19-.11*wide;
          float pane=(1.-smoothstep(side-aa.x,side+aa.x,edge))
            *smoothstep(sill-aa.y,sill+aa.y,bay.y)*(1.-smoothstep(.81-aa.y,.81+aa.y,bay.y));
          float course=mix(fract(37.*q.y),.5,smoothstep(.25,1.,37.*pixel.y));
          c*=.94+.08*course;
          float shadeTop=smoothstep(.75,.85,bay.y)*(1.-smoothstep(.85,1.,bay.y));
          c*=1.-.28*shadeTop;
          float lintel=(smoothstep(.79-aa.y,.79+aa.y,bay.y)-smoothstep(.85-aa.y,.85+aa.y,bay.y))
            *(1.-smoothstep(.365-aa.x,.365+aa.x,edge));
          c*=.82+.13*bay.y+.11*grit-.44*lintel;
          float drop=.78-max(0.,r-.62)*1.5;
          float shutter=smoothstep(drop-aa.y,drop+aa.y,bay.y);
          vec3 glass=mix(vec3(.009,.013,.022),vec3(.22,.26,.285),r*bay.y);
          glass*=.65+.35*smoothstep(.08,.35,bay.y)-.43*smoothstep(.63,.82,bay.y);
          glass*=.73+.27*smoothstep(.5-aa.x,.5+aa.x,bay.x);
          glass*=1.-.68*smoothstep(side-.021-aa.x,side-.021+aa.x,edge);
          float bar=smoothstep(-.014-aa.x,-.014+aa.x,edge)-smoothstep(.014-aa.x,.014+aa.x,edge);
          c=mix(c,mix(glass,vec3(.59,.53,.42),shutter)*(1.-.32*bar),pane);
          emit=mix(amber,vec3(.79,.88,1.),step(.88,r))*(.21+1.6*r*r)
               *step(.57,r)*(.57+.43*hash(floor(q)+71.))*(1.-shutter)*(1.-.54*bar)*pane;
        }else if(id==4.){
          // Refraction over the pool steps, with small moving highlights.
          vec2 p=local.xz;
          p+=vec2(.17*sin(p.y*4.+time*.27),.16*cos(p.x*3.+time*.61));
          float wave=sin(p.x*7.+sin(p.y*4.+time*.56)*1.4+time*.43)
                    +sin(p.y*13.+sin(4.5*p.x+time*.4));
          c*=.92+.09*wave+.2*grit;
          c+=vec3(.24,.35,.37)*smoothstep(1.78,2.,wave);
          c*=.81+.12*sin(p.x*3.+sin(p.y*.93)+time*.14);
          emit=c*vec3(.32,.65,.87);
        }else if(id==5.){
          emit=c*key;
        }else if(id==6.){
          c*=.76+.47*grit;
        }else if(id==7.){
          float seam=min(fract(local.x*1.3),fract(local.z*1.3));
          c*=(.88+.12*smoothstep(0.,.07,seam))*(.94+.12*grit);
        }else if(id==8.){
          vec4 shoot=texture2D(leaves,q);
          // Soften the leaf cutout across MSAA samples. Reflection probes
          // have no sample coverage and still need a binary silhouette.
          if(multisample){
            float width=max(.10,.65*fwidth(shoot.a));
            coverage=smoothstep(.57-width,.57+width,shoot.a);
            if(coverage<=0.)discard;
          }else if(shoot.a<.57)discard;
          c*=(.12+1.19*shoot.r)*(.31+grit*1.26);
        }else if(id==9.){
          c*=.69+.22*grit+.14*hash(floor(local.xz*1.7));
          float lane=abs(fract(q.y*3.)-.5);
          c*=1.-.19*smoothstep(.12,.22,lane)*(1.-smoothstep(.22,.34,lane));
        }else if(id==10.){
          if(night<.5)discard;
          float width=abs(q.y-.5);
          float lamp=exp(-pow(abs(width-.29)*7./(.54+q.x),2.));
          emit=vec3(.39,.36,.25)*lamp*(1.-q.x);
        }else c*=.84+.26*grit;
        float low=1.-smoothstep(.35,6.,local.y);
        c*=1.-lights.r*low*.84;
        vec3 day=c*irradiance*mix(vec3(1.),vec3(1.44,1.31,1.33),golden);
        day*=mix(vec3(1.),mix(vec3(.32,.377,.49),vec3(.21,.265,.42),golden),shadow(local));
        vec3 dark=c*(vec3(.093,.12,.19)+lights.g*amber*1.9*low)+emit;
        vec3 haze=mix(vec3(.54,.603,.68)*irradiance,vec3(.057,.043,.044),night);
        float air=.056*smoothstep(15.,230.,d);
        vec3 town=mix(mix(day,dark,night),haze,air);
        if(d>246.&&ray.y>-.24*length(ray)){
          vec3 farCity=textureLod(skyline,cityUV(normalize(ray)),.2).rgb*irradiance;
          town=mix(town,farCity*mix(vec3(1.),lateLight(normalize(ray)),golden),smoothstep(246.,334.,d)*smoothstep(-.24,-.16,normalize(ray).y));
        }
        // The opaque HDR pass has an unused alpha channel. Flag both
        // traffic lanes (including the road exposed behind moving cars)
        // for short temporal integration, leaving the trees and roofs sharp.
        float lane=dot(local.xz-vec2(7.368,-41.752),normalize(vec2(798.,-410.)));
        bool moving=local.y<3.6&&(abs(lane)<5.4||abs(lane-32.8)<3.62);
        #ifdef ALPHA_TO_COVERAGE
          gl_FragColor=vec4(town,coverage);
        #else
          gl_FragColor=vec4(town,moving?.34:1.);
        #endif
      }`
  });
}
