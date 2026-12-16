import {worldRays,sourceRays} from './geometria-luz.mjs?v=15bdc0f7ef';
// Near-field diffuse exchange for the HDR camera. Distances are in metres.
// No dependency on object IDs, vertex attributes, UV charts or triangle count.
// Keep the post buffer single-target (WebGL 2 + multisampling). Opaque faces
// have a free half-float alpha channel. Store two quantities in nine bits:
// diffuse reflectance AFTER the map/vertex colour, and the share of the
// outgoing light due to diffuse room lighting. Sun, metal, emission and
// reflections need no second contact shadow. Leave transparent alpha alone.
export const transportPass={value:false};
export const writeSurface=`
#include <opaque_fragment>
#if defined(OPAQUE) && !defined(USE_TRANSMISSION) && !defined(ALPHA_TO_COVERAGE)
  if(transportPass){
    const vec3 luma=vec3(.2126,.7152,.0722);
    float rho=clamp(dot(material.diffuseColor,luma),0.,1.);
    float share=clamp(dot(reflectedLight.indirectDiffuse,luma)/max(1e-5,dot(outgoingLight,luma)),0.,1.);
    gl_FragColor.a=(floor(share*31.+.5)*16.+floor(rho*15.+.5)+.5)/512.;
  }
#endif`;
const readSurface=`
vec2 surface(float a){
  // Untagged materials participate through their depth and radiance.
  if(a>=1.||a<=0.)return vec2(.5,.8);
  float q=floor(a*512.);
  return vec2(mod(q,16.)/15.,floor(q/16.)/31.);
}`;

export const contactShader=`
uniform sampler2D depthTex,src;
uniform mat4 projInv;
uniform vec2 projScale;
uniform float radius,bias,samplePhase;
varying vec2 vUv;
${worldRays}
const float pi=3.14159265;
const vec3 luma=vec3(.2126,.7152,.0722);
${readSurface}
${sourceRays}
vec3 atPixel(ivec2 tc,vec2 pixel){
  float d=texelFetch(depthTex,tc,0).r;
  vec4 v=projInv*vec4((vec2(tc)+.5)*pixel*2.-1.,d*2.-1.,1.);
  return v.xyz/v.w;
}
// Primitive of the projected solid angle. Integrate max(N·D,0) sin(theta)
// from a blocker to the tangent horizon in the (camera, slice) plane.
// As a consequence a surface split into many depth samples only obscures
// its arc once, and a flat receiver of any slope covers exactly zero.
float arc(float c,float s,float nt,float nv,float end){
  float theta=acos(clamp(c,-1.,1.));
  return .5*(nt*(end-theta+s*c)+nv*c*c);
}
void main(){
  ivec2 size=textureSize(depthTex,0),mx=size-1;
  vec2 pixel=1./vec2(size);
  ivec2 tc=ivec2(vUv*vec2(size));
  vec3 p=atPixel(tc,pixel);
  float z=-p.z;
  if(z>32.||z<=0.){gl_FragColor=vec4(0.,0.,0.,max(0.,z));return;}
  vec3 r=atPixel(min(tc+ivec2(1,0),mx),pixel)-p;
  vec3 l=p-atPixel(max(tc-ivec2(1,0),ivec2(0)),pixel);
  vec3 t=atPixel(min(tc+ivec2(0,1),mx),pixel)-p;
  vec3 b=p-atPixel(max(tc-ivec2(0,1),ivec2(0)),pixel);
  vec3 dx=abs(r.z)<abs(l.z)&&tc.x<mx.x||tc.x==0?r:l;
  vec3 dy=abs(t.z)<abs(b.z)&&tc.y<mx.y||tc.y==0?t:b;
  vec3 N=cross(dx,dy),V=normalize(-p);
  N=dot(N,N)>1e-24?normalize(N):V;
  float nv=clamp(dot(N,V),0.,1.);
  vec4 centre=texelFetch(src,tc,0);
  vec2 mat=surface(centre.a);
  float rho=mat.x;
  float Y=max(dot(centre.rgb,luma),.0001);
  // Radius in raster pixels. A quadratic radial walk gives sub-centimetre
  // detail close to the receiver, and covers the whole penumbra at depth.
  float radiusScreen=rayCount>0?min(radius,.21+.16*z/projScale.y):min(radius,.45);
  float R=radiusScreen*projScale.y/(z*pixel.y);
  float phase=fract(samplePhase+52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float jitter=fract(phase*23.71);
  // With only one or two rays and no temporal average, deriving both
  // angles from the same phase leaves visible bands on flat surfaces.
  // Stratify the two disk coordinates independently in each 4x4 tile.
  bool sparse=rayCount>0&&rayCount<=2;
  if(sparse){
    vec2 cell=floor(gl_FragCoord.xy);
    // Rotate the strata as well as the jitter. A fixed stratum at a
    // silhouette would keep missing the same side of the hemisphere.
    vec2 strata=mod(cell+2.*cell.yx+floor(samplePhase*vec2(4.,12.)),4.);
    phase=(strata.x+phase)*.25;
    jitter=(strata.y+jitter)*.25;
  }
  float obscured=0.,openArc=0.,other=0.;
  float bounce=0.;
  // Adapt the angular quadrature while navigating. Retain the same
  // radius and surface response, including at the lowest resolution.
  int slices=sparse?2:3;
  int steps=sparse?4:6;
  for(int i=0;i<slices;i++){
    float angle=(float(i)+phase)*pi/float(slices);
    vec2 axis=vec2(cos(angle),sin(angle));
    vec3 T=normalize(vec3(axis,0.)-V*dot(V.xy,axis));
    for(int k=0;k<2;k++){
      float side=float(k*2-1);
      float nt=side*dot(N,T);
      float end=.5*pi+atan(nt,max(nv,.0001));
      float total=max(.5*(nt*end+nv),0.);
      openArc+=total;
      if(total<.001)continue;
      float horizon=0.;
      for(int j=0;j<steps;j++){
        float f=(float(j)+.32+.68*jitter)/float(steps);
        ivec2 q=tc+ivec2(round(axis*side*(1.+f*f*R)));
        if(any(lessThan(q,ivec2(0)))||any(greaterThan(q,mx)))break;
        vec3 delta=atPixel(q,pixel)-p;
        float d2=dot(delta,delta);
        if(d2>=radiusScreen*radiusScreen||d2<1e-10)continue;
        float dist=sqrt(d2);
        // Reject nearly coplanar samples before taking acos. A metric
        // tolerance only for depth quantisation, not a polygon offset.
        if(dot(N,delta)<=bias*dist+.000035*z)continue;
        float c=dot(delta,V)/dist, s=sqrt(max(0.,1.-c*c));
        float a=clamp(arc(c,s,nt,nv,end),0.,total);
        if(a<=horizon)continue;
        // A foreground silhouette has finite thickness. It cannot cover
        // the entire quadrant behind a chair leg or a leaf.
        float reach=s*dist;
        float back=c*dist-(.024+.45*reach);
        float len=max(length(vec2(reach,back)),1e-6);
        float h=nt*reach+nv*back>0.?arc(back/len,reach/len,nt,nv,end):0.;
        float da=max(0.,a-max(horizon,h));
        horizon+=da;
        float w=da*(1.-smoothstep(.035,1.,dist/radiusScreen));
        vec4 hit=texelFetch(src,q,0);
        // Use the radiance reaching this point, before display mapping.
        // Bound very bright out-of-plane emitters.
        bounce+=w*clamp(dot(hit.rgb,luma)/Y,0.,2.);
        other+=w*surface(hit.a).x;
        obscured+=w;
      }
    }
  }
  float norm=1./max(openArc,1e-4);
  vec3 moments=vec3(obscured,rho*bounce,other)*norm;
  vec2 direct=vec2(0.);
  if(rayCount>0&&inField((cameraToWorld*vec4(p,1.)).xyz)){
    vec2 hit=worldContact(p,N,radius,phase,jitter);
    // Both estimators measure the SAME hemisphere. Blend their estimates,
    // never multiply their visibilities. The depth buffer resolves finer
    // details, the sparse grid also sees beyond the edge of the frame.
    // When a single cell projects across many pixels, let the measured
    // horizon resolve the silhouette. Use the world-space estimate for
    // a wide shot and for neighbours that have left the viewport.
    float trust=smoothstep(.06,.68,z/projScale.y);
    moments=mix(moments,hit.xyy,mix(.47,.86,trust));
    float ambient=pi*Y*mat.y/max(.05,rho);
    vec3 seed=fract(vec3(phase,jitter,phase*71.73)+vec3(.373,.173,.513));
    direct=areaShadow(p,N,ambient,seed);
  }
  // Integrate three linear quantities before solving the local exchange.
  // Squaring the visibility estimate here would bias shadows towards
  // black at low sample counts, especially during motion or on a phone.
  // F is the cosine-weighted fraction of the covered hemisphere.
  float F=clamp(moments.x,0.,1.);
  float neighbour=clamp(mix(moments.y,moments.z,.7),0.,F);
  float share=direct.x*.82;
  float loss=mix(F,direct.y,share);
  float returned=(1.-share+.25*share*direct.y)*neighbour;
  moments=vec3(loss,returned,F);
  gl_FragColor=vec4(moments*(1.-smoothstep(16.,32.,z)),z);
}`;

// Denoise only transport. Filtering the beauty image here blurs the weave.
// The alpha channel carries view depth through both passes.
export const filterShader=`
uniform sampler2D src;
uniform vec2 dir,jitter,lastJitter;
uniform bool reuseShadow;
uniform sampler2D previousShadow;
uniform mat4 toPrevious;
varying vec2 vUv;
void main(){
  vec4 c=texture2D(src,vUv);
  // Inverse depth is affine on a plane. Respect its slope when filtering
  // oblique surfaces, rejecting samples on the far side of a silhouette.
  float z=max(c.a,.001);
  float l=z/max(texture2D(src,vUv-dir).a,.001)-1.;
  float r=1.-z/max(texture2D(src,vUv+dir).a,.001);
  float slope=abs(l)<abs(r)?l:r;
  vec3 sum=c.rgb;
  float w=1.;
  for(int i=-3;i<=3;i++){
    if(i==0)continue;
    vec4 s=texture2D(src,vUv+dir*float(i));
    float dz=abs((1.-slope*float(i))*s.a-z);
    float k=exp(-float(i*i)*.32-dz/(.004*z+.002));
    sum+=s.rgb*k; w+=k;
  }
  vec3 moments=sum/w;
  // Reproject linear shadow and bounce estimates before the nonlinear
  // diffuse solve. Keep the centre depth current, including at a jamb.
  if(reuseShadow&&dir.y>0.&&z<32.){
    vec4 h=toPrevious*vec4((vUv+jitter)*2.-1.,1.,1./z);
    vec2 uv=.5*h.xy/h.w+.5-lastJitter;
    if(h.w>0.&&all(lessThan(abs(uv-.5),vec2(.499)))){
      vec4 old=texture2D(previousShadow,uv);
      float dz=abs(old.a-z*h.w);
      float confidence=1.-smoothstep(.0015,.008,dz/max(.1,z*h.w));
      moments+=.78*confidence*clamp(old.rgb-moments,vec3(-.25),vec3(.25));
    }
  }
  gl_FragColor=vec4(moments,c.a);
}`;

export const transferShader=`
// Irradiance ratio of two diffuse patches. Only a fraction of the
// neighbouring patch faces the receiver. Its remaining view is open to
// the room. Sum the geometric series of interreflections in linear light.
float diffuseTransfer(vec3 moments,float rho){
  float reverse=.82*moments.z;
  float indirect=moments.y*(1.-reverse);
  float feedback=moments.y*reverse*rho;
  return clamp((1.-moments.x+indirect)/max(.04,1.-feedback),0.,1.);
}`;

export const resolveShader=`
${readSurface}
${transferShader}
float viewZ(vec2 uv){
  float d=texture2D(depthTex,uv).r;
  if(d>=1.)return 1e4;
  vec4 v=projInv*vec4(uv*2.-1.,d*2.-1.,1.);
  return -v.z/v.w;
}
vec3 contact(vec2 uv,vec4 beauty){
  float z=viewZ(uv);
  vec2 q=uv/aoTexel-.5,f=fract(q),b=(floor(q)+.5)*aoTexel;
  vec3 sum=vec3(0.);
  float w=0.;
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    vec4 s=texture2D(aoTex,b+vec2(float(i),float(j))*aoTexel);
    float a=(i==0?1.-f.x:f.x)*(j==0?1.-f.y:f.y)*exp(-abs(s.a-z)/(.005*z+.0015));
    sum+=s.rgb*a;w+=a;
  }
  // With no matching sample, prefer the existing world-space solution.
  vec3 moments=sum/(w+.004);
  vec2 mat=surface(beauty.a);
  return beauty.rgb*mix(1.,diffuseTransfer(moments,mat.x),mat.y*aoStrength);
}`;
