import * as T from './assets/three.module.js';

// Shading reuse between frames. While the visitor walks or turns, most of the picture is the
// same surfaces seen a few centimetres further on, and nine tenths of a frame went into
// lighting them again. A first, very cheap pass draws the opaque surfaces of the house looking
// each pixel up in the previous frames, at full resolution: same point of the world, same
// depth, away from any silhouette. Where it is there, the pixel takes that radiance, a hair
// nearer than the surface, so the depth test spares the real material. Where it is not (newly
// visible, at an edge, or its turn to be refreshed) the pass leaves nothing and the material
// shades it as always. Geometry, silhouettes, MSAA, glass, sheers, mirrors and the street are
// drawn anew in every frame, and no material changes. At rest nothing is reused.
// A material that cuts its shape out or moves its vertices in the shader (`alphaTest`, or
// `userData.shaped`) stays out: this pass only knows the bare geometry.
//
// The screen is shaded in tiles, one in `reusePeriod` per frame. Each tile is kept exactly as it
// was shaded, with the view of its frame: a pixel is resampled ONCE from there, however many
// frames ago. Chaining frame to frame resamples again and again, which softens the plaster and
// the weave. The previous frame only covers what the tiles do not (their rim, new surfaces).
export const reusePeriod=8;
const TILE=7;   // log2 of the tile's side

const phase=`
int phaseOf(ivec2 p){p>>=${TILE};return (p.x+3*p.y)%${reusePeriod};}`;
const pars=`
uniform highp sampler2D colours,depths,tiles,tileDepths,details;
uniform float rough,fine,plain;
uniform highp mat4 views[${reusePeriod}],pastView;
uniform int turn;
uniform bool renew;
varying highp vec3 world;
${phase}
// Bicubic in five bilinear taps, a little sharper than Catmull-Rom (a = -.5).
const float a=-.65;
vec3 colourAt(highp sampler2D map,vec2 uv,vec2 size){
  vec2 p=uv*size,c=floor(p-.5)+.5,f=p-c;
  vec2 g=1.-f;
  vec2 w0=a*f*g*g,w1=1.+f*f*((a+2.)*f-(a+3.)),w2=1.+g*g*((a+2.)*g-(a+3.)),w3=a*g*f*f;
  vec2 w12=w1+w2,t0=(c-1.)/size,t3=(c+2.)/size,t12=(c+w2/w12)/size;
  vec4 s=vec4(textureLod(map,vec2(t12.x,t0.y),0.).rgb,1.)*(w12.x*w0.y)
    +vec4(textureLod(map,vec2(t0.x,t12.y),0.).rgb,1.)*(w0.x*w12.y)
    +vec4(textureLod(map,t12,0.).rgb,1.)*(w12.x*w12.y)
    +vec4(textureLod(map,vec2(t3.x,t12.y),0.).rgb,1.)*(w3.x*w12.y)
    +vec4(textureLod(map,vec2(t12.x,t3.y),0.).rgb,1.)*(w12.x*w3.y);
  return max(s.rgb/s.a,vec3(0.));
}
bool same(highp sampler2D map,vec2 uv,float z){
  vec2 g=textureLod(map,uv,0.).xy;
  return g.y>.999&&abs(g.x-z)<.004*z+.001;
}
bool inside(vec4 h,out vec2 uv){
  uv=h.xy/h.w*.5+.5;
  return h.w>0.&&all(lessThan(abs(uv-.5),vec2(.499)));
}
void main(){
  int own=phaseOf(ivec2(gl_FragCoord.xy));
  if(renew&&own==turn)discard;
  vec2 size=vec2(textureSize(colours,0)),uv,last;
  vec4 h=pastView*vec4(world,1.);
  bool seen=inside(h,last);
  // Fine grain loses the most in a copy: plaster every fourth frame, weaves every other one,
  // and wood grain one more in eight.
  int wait=(turn-own)&${reusePeriod-1};
  float limit=wait==4?plain:(wait&1)==0?fine:wait==3?rough:1e9;
  if(limit<1e9&&(!seen||textureLod(details,last,0.).r>limit))discard;
  // The latest frame that shaded this point in its own tile. No reads inside the search.
  int found=-1;
  float z=0.;
  for(int i=renew?1:0;i<${reusePeriod};i++){
    int k=(turn+${reusePeriod}-i)%${reusePeriod};
    vec4 t=views[k]*vec4(world,1.);
    vec2 u=t.xy/t.w*.5+.5;
    ivec2 p=ivec2(u*size),q=p&${(1<<TILE)-1};
    if(t.w>0.&&phaseOf(p)==k&&all(greaterThan(q,ivec2(1)))&&all(lessThan(q,ivec2(${(1<<TILE)-2})))
      &&all(lessThan(abs(u-.5),vec2(.499)))){found=k;uv=u;z=t.w;break;}
  }
  if(found>=0&&same(tileDepths,uv,z)){
    // The surface tag of writeSurface travels in alpha and cannot be interpolated.
    gl_FragColor=vec4(colourAt(tiles,uv,size),texelFetch(tiles,ivec2(uv*size),0).a);
    return;
  }
  // The previous frame serves once in a row: copied over and over, it would fade.
  if(!renew||!seen||!same(depths,last,h.w))discard;
  gl_FragColor=vec4(colourAt(colours,last,size),texelFetch(colours,ivec2(last*size),0).a);
}`;

export class History{
  // `openings`: GLSL that discards where the plaster is cut through (houseWorld, metres).
  constructor(renderer,openings=''){
    this.renderer=renderer;this.ready=false;this.turn=0;this.view=null;
    const target=count=>new T.WebGLRenderTarget(1,1,{count,type:T.HalfFloatType,depthBuffer:false,generateMipmaps:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
    // The previous frame. Radiance of the opaque surfaces, before the contact pass; eye depth,
    // and 1 where the texel may be read.
    this.colours=target(1);this.depths=target(1);this.depths.texture.format=T.RGFormat;
    this.tiles=target(2);this.tiles.textures[1].format=T.RGFormat;   // the same, each tile as shaded
    this.details=target(1);this.details.texture.format=T.RedFormat;   // fine grain, an eighth of the size
    this.views=Array.from({length:reusePeriod},()=>new T.Matrix4());this.pastView=new T.Matrix4();this.point=new T.Vector4();
    const cut=openings.replaceAll('houseWorld','world');
    const look=(fragmentShader,extra)=>new T.ShaderMaterial({toneMapped:false,polygonOffset:true,polygonOffsetFactor:0,fragmentShader,...extra,
      uniforms:{colours:{value:this.colours.texture},depths:{value:this.depths.texture},tiles:{value:this.tiles.textures[0]},tileDepths:{value:this.tiles.textures[1]},
        details:{value:this.details.texture},rough:{value:.014},fine:{value:.008},plain:{value:.004},turn:{value:0},renew:{value:true},pastView:{value:this.pastView},views:{value:this.views}},
      vertexShader:`varying highp vec3 world;
        void main(){
          vec4 p=vec4(position,1.);
          #ifdef USE_INSTANCING
            p=instanceMatrix*p;
          #endif
          world=(modelMatrix*p).xyz;
          gl_Position=projectionMatrix*(modelViewMatrix*p);
        }`});
    // Depth alone first, a hair behind the surfaces: the search then runs once per pixel, and
    // so does the material where it is needed.
    const depth=()=>look(`varying highp vec3 world;void main(){${cut} gl_FragColor=vec4(0.);}`,{colorWrite:false,polygonOffsetUnits:2}),seek=()=>look(pars.replace('void main(){',`void main(){${cut}`),{polygonOffsetUnits:-4});
    this.passes=[[depth(),depth()],[seek(),seek()]];   // [mesh, instanced mesh]
    [this.single,this.many]=this.passes[1];
    const pass=(fragmentShader,uniforms,extra)=>new T.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader,uniforms,...extra});
    // Mean contrast of a pixel with its neighbours over each 8 px block.
    this.grain=pass(`uniform highp sampler2D colours;
      float at(ivec2 p){return sqrt(dot(texelFetch(colours,min(p,textureSize(colours,0)-1),0).rgb,vec3(.2126,.7152,.0722)));}
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy)*8;
        float sum=0.;
        for(int i=0;i<8;i++){
          ivec2 q=p+ivec2(i,(i*3)&7);
          float c=at(q);
          sum+=abs(at(q+ivec2(-1,0))+at(q+ivec2(1,0))-2.*c)+abs(at(q+ivec2(0,1))+at(q-ivec2(0,1))-2.*c);
        }
        gl_FragColor=vec4(sum*.0625);
      }`,{colours:{value:this.colours.texture}});
    // A silhouette is a kink in inverse depth, which is linear across any plane. Its
    // antialiased pixels mix two surfaces: keep them, and their neighbours, out.
    this.edges=pass(`uniform highp sampler2D depths;uniform vec2 ab;
      float invZ(ivec2 p){return (2.*texelFetch(depths,clamp(p,ivec2(0),textureSize(depths,0)-1),0).r-1.+ab.x)/ab.y;}
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy);
        float c=invZ(p);
        float x=abs(invZ(p-ivec2(1,0))+invZ(p+ivec2(1,0))-2.*c),y=abs(invZ(p-ivec2(0,1))+invZ(p+ivec2(0,1))-2.*c);
        gl_FragColor=vec4(1./c,step(max(x,y),.006*c),0.,1.);
      }`,{depths:{value:null},ab:{value:new T.Vector2()}});
    this.keep=pass(`uniform highp sampler2D colours,depths;uniform int turn;
      layout(location=0) out highp vec4 colour;layout(location=1) out highp vec4 depth;
      ${phase}
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy);
        if(turn>=0&&phaseOf(p)!=turn)discard;
        colour=texelFetch(colours,p,0);depth=texelFetch(depths,p,0);
      }`,{colours:{value:this.colours.texture},depths:{value:this.depths.texture},turn:{value:-1}},{glslVersion:T.GLSL3});
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.edges);this.quad.frustumCulled=false;
    this.scene=new T.Scene();this.scene.add(this.quad);this.camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
    // Two marks in the draw order of the view: before the first opaque object and between the
    // last one and the first transparent one.
    const mark=(transparent,then)=>{
      const o=new T.Mesh(new T.PlaneGeometry(0,0),new T.MeshBasicMaterial({transparent,colorWrite:false,depthTest:false,depthWrite:false}));
      o.name='Historia del sombreado';o.renderOrder=-1e9;o.frustumCulled=false;o.raycast=()=>{};
      o.onBeforeRender=(_,scene,camera)=>{if(camera===this.view)then(scene,camera);};
      return o;
    };
    this.marks=[mark(false,(scene,camera)=>this.recall(scene,camera)),mark(true,()=>this.take())];
  }
  setSize(w,h){for(const t of [this.colours,this.depths,this.tiles])t.setSize(w,h);this.details.setSize(Math.ceil(w/8),Math.ceil(h/8));this.ready=false;}
  // Around the scene pass while moving: begin, render, end. Without `allowed`, all is shaded.
  begin(scene,camera,sceneRT,allowed){
    if(this.colours.width!==sceneRT.width||this.colours.height!==sceneRT.height)this.setSize(sceneRT.width,sceneRT.height);
    this.view=camera;this.source=sceneRT;this.allowed=allowed&&this.ready;
    // Shading a tile again changes it a little, even from the same place, and a whole tile that
    // changes is seen as a flicker. Only do it when the view has moved on since it was shaded.
    const next=(this.turn+1)%reusePeriod;
    this.renew=!this.allowed||this.moved(camera,this.views[next])>2;
    if(this.allowed&&this.renew)this.turn=next;
    scene.add(...this.marks);
  }
  // Pixels that the picture has shifted since a view, for what is two metres away.
  moved(camera,view){
    let most=0;
    for(const [x,y] of [[0,0],[-1,-1],[1,-1],[-1,1],[1,1]]){
      const e=camera.projectionMatrix.elements,p=this.point.set(x*2/e[0],y*2/e[5],-2,1).applyMatrix4(camera.matrixWorld).applyMatrix4(view);
      most=Math.max(most,p.w>0?Math.hypot((p.x/p.w-x)*this.source.width,(p.y/p.w-y)*this.source.height)*.5:1e9);
    }
    return most;
  }
  recall(scene,camera){
    if(!this.allowed)return;
    const r=this.renderer;
    this.single.uniforms.renew.value=this.many.uniforms.renew.value=this.renew;
    this.single.uniforms.turn.value=this.many.uniforms.turn.value=this.turn;
    const list=r.renderLists.get(scene,0).opaque.filter(({object:o,material:m})=>
      (m.userData.bakedLit||m.userData.runtimeLit)&&!m.userData.shaped&&!(m.alphaTest>0)&&!m.polygonOffset&&!m.alphaToCoverage&&!o.isSkinnedMesh&&!o.isBatchedMesh);
    for(const {object:o} of list)o.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse,o.matrixWorld);
    for(const [mesh,instanced] of this.passes)for(const {object:o,geometry,group,material} of list){
      const m=o.isInstancedMesh?instanced:mesh;
      m.side=material.side;   // a face the material does not show must not hide anything
      r.renderBufferDirect(camera,null,geometry,m,o,group);
    }
  }
  // Resolves the multisampled opaque picture straight into the history.
  take(){
    const r=this.renderer,gl=r.getContext(),{width:w,height:h}=this.source,fbo=t=>r.properties.get(t);
    if(!fbo(this.colours).__webglFramebuffer)r.initRenderTarget(this.colours);
    const from=fbo(this.source).__webglMultisampledFramebuffer;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,from);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,fbo(this.colours).__webglFramebuffer);
    gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER,from);
  }
  end(scene,camera){
    const r=this.renderer,e=camera.projectionMatrix.elements,clear=r.autoClear;
    scene.remove(...this.marks);this.view=null;
    this.edges.uniforms.depths.value=this.source.depthTexture;this.edges.uniforms.ab.value.set(e[10],e[14]);
    this.keep.uniforms.turn.value=this.allowed?this.turn:-1;
    r.autoClear=false;
    for(const [m,t] of [[this.edges,this.depths],[this.keep,this.tiles],[this.grain,this.details]])if(this.renew||m!==this.keep){this.quad.material=m;r.setRenderTarget(t);r.render(this.scene,this.camera);}
    r.autoClear=clear;
    this.pastView.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(this.allowed){if(this.renew)this.views[this.turn].copy(this.pastView);}else for(const v of this.views)v.copy(this.pastView);
    this.ready=true;
  }
}
