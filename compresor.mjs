// Comprime en la GPU, al cargar, cada textura RGBA8 con mipmaps ya subida: BC7 modo 6 (16 B por
// bloque de 4x4, 1 B/texel). La red sigue siendo WebP; el bloque pasa de un destino RGBA32UI a la
// textura comprimida por un PIXEL_PACK/UNPACK_BUFFER, sin volver a la CPU.
const VS=`#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`;
const FS=`#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
uniform sampler2D src;uniform int lod;uniform bool srgb,exact;uniform ivec2 size;   // size: del nivel de salida
layout(location=0) out highp uvec4 o;
vec4 at(ivec2 p){
  p=min(p,size-1);
  vec4 c=exact?texelFetch(src,p,lod):textureLod(src,(vec2(p)+.5)/vec2(size),float(lod));
  if(srgb)c.rgb=mix(12.92*c.rgb,1.055*pow(max(c.rgb,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c.rgb));
  return c*255.;
}
uvec4 q7(vec4 e,float p){return uvec4(clamp(floor((e-p)*.5+.5),0.,127.));}
void main(){
  ivec2 b=ivec2(gl_FragCoord.xy)*4;vec4 c[16],m=vec4(0.);
  for(int i=0;i<16;i++){c[i]=at(b+ivec2(i&3,i>>2));m+=c[i];}
  m/=16.;
  mat4 M=mat4(0.);for(int i=0;i<16;i++){vec4 d=c[i]-m;M+=outerProduct(d,d);}
  vec4 v=vec4(.9,1.,.8,.1);
  {float best=-1.;for(int k=0;k<4;k++)if(M[k][k]>best){best=M[k][k];v=M[k];}}
  for(int k=0;k<6;k++){v=M*v;float l=max(max(abs(v.x),abs(v.y)),max(abs(v.z),abs(v.w)));if(l<1e-6){v=vec4(0.);break;}v/=l;}
  float l=length(v);if(l>1e-6)v/=l;
  float t0=1e9,t1=-1e9;for(int i=0;i<16;i++){float t=dot(c[i]-m,v);t0=min(t0,t);t1=max(t1,t);}
  vec4 A=m+v*t0,B=m+v*t1;
  // Un ajuste por mínimos cuadrados con los índices de 16 niveles.
  for(int pass=0;pass<2;pass++){
    vec4 D=B-A;float dd=dot(D,D);if(dd<1e-3)break;
    float aa=0.,ab=0.,bb=0.;vec4 ax=vec4(0.),bx=vec4(0.);
    for(int i=0;i<16;i++){float w=floor(clamp(dot(c[i]-A,D)/dd,0.,1.)*15.+.5)/15.,u=1.-w;aa+=u*u;ab+=u*w;bb+=w*w;ax+=u*c[i];bx+=w*c[i];}
    float det=aa*bb-ab*ab;if(abs(det)<1e-4)break;
    A=clamp((ax*bb-bx*ab)/det,0.,255.);B=clamp((bx*aa-ax*ab)/det,0.,255.);
  }
  // Bit P de cada extremo: el que menos error deja (opaca: 1, para que el alfa sea 255 exacto).
  uint p0,p1;uvec4 a,z;
  {uvec4 x=q7(A,0.),y=q7(A,1.);vec4 ex=vec4(x*2u)-A,ey=vec4(y*2u+1u)-A;bool k=m.a>254.9||dot(ey,ey)<dot(ex,ex);p0=k?1u:0u;a=k?y:x;}
  {uvec4 x=q7(B,0.),y=q7(B,1.);vec4 ex=vec4(x*2u)-B,ey=vec4(y*2u+1u)-B;bool k=m.a>254.9||dot(ey,ey)<dot(ex,ex);p1=k?1u:0u;z=k?y:x;}
  vec4 E0=vec4(a*2u+p0),E1=vec4(z*2u+p1),D=E1-E0;float dd=max(dot(D,D),1e-6);
  uint ix[16];for(int i=0;i<16;i++)ix[i]=uint(clamp(floor(dot(c[i]-E0,D)/dd*15.+.5),0.,15.));
  if(ix[0]>7u){uvec4 s=a;a=z;z=s;uint q=p0;p0=p1;p1=q;for(int i=0;i<16;i++)ix[i]=15u-ix[i];}
  o.x=64u|a.r<<7|z.r<<14|a.g<<21|z.g<<28;
  o.y=z.g>>4|a.b<<3|z.b<<10|a.a<<17|z.a<<24|p0<<31;
  o.z=p1|ix[0]<<1;for(int i=1;i<8;i++)o.z|=ix[i]<<(4*i);
  o.w=0u;for(int i=8;i<16;i++)o.w|=ix[i]<<(4*(i-8));
}`;
export function crearCompresor(gl){
  const ext=gl.getExtension('EXT_texture_compression_bptc');if(!ext)return null;
  const aniso=gl.getExtension('EXT_texture_filter_anisotropic');
  const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);return x;};
  const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,VS));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(p);
  let u=null;
  const fb=gl.createFramebuffer(),vao=gl.createVertexArray();let grid=null,gw=0,gh=0,pbo=null,pn=0;
  // tex: textura GL RGBA8/SRGB8_ALPHA8 de w x h con todos sus niveles. Devuelve la comprimida.
  function comprimir(tex,w,h,{srgb=false,wrapS=gl.REPEAT,wrapT=gl.REPEAT,anisotropy=1}={}){
    const W=Math.max(4,Math.round(w/4)*4),H=Math.max(4,Math.round(h/4)*4),levels=Math.floor(Math.log2(Math.max(W,H)))+1;
    const out=gl.createTexture(),format=srgb?ext.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT:ext.COMPRESSED_RGBA_BPTC_UNORM_EXT;
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,out);gl.texStorage2D(gl.TEXTURE_2D,levels,format,W,H);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrapS);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrapT);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,anisotropy);
    const bw=W/4,bh=H/4;
    if(gw<bw||gh<bh){gl.deleteTexture(grid);grid=gl.createTexture();gw=Math.max(gw,bw);gh=Math.max(gh,bh);gl.bindTexture(gl.TEXTURE_2D,grid);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32UI,gw,gh);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,grid,0);}
    if(!pbo||pn<bw*bh*16){gl.deleteBuffer(pbo);pbo=gl.createBuffer();pn=bw*bh*16;gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pbo);gl.bufferData(gl.PIXEL_PACK_BUFFER,pn,gl.STREAM_COPY);}
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.bindVertexArray(vao);gl.useProgram(p);
    for(const c of [gl.DEPTH_TEST,gl.BLEND,gl.CULL_FACE,gl.SCISSOR_TEST,gl.STENCIL_TEST])gl.disable(c);gl.colorMask(true,true,true,true);
    gl.pixelStorei(gl.PACK_ALIGNMENT,4);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);
    if(!u){const U=n=>gl.getUniformLocation(p,n);u={src:U('src'),lod:U('lod'),srgb:U('srgb'),exact:U('exact'),size:U('size')};}
    gl.uniform1i(u.src,0);gl.uniform1i(u.srgb,srgb?1:0);gl.uniform1i(u.exact,W===w&&H===h?1:0);
    for(let l=0;l<levels;l++){
      const lw=Math.max(1,W>>l),lh=Math.max(1,H>>l),x=Math.ceil(lw/4),y=Math.ceil(lh/4);
      gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(u.lod,l);gl.uniform2i(u.size,lw,lh);gl.viewport(0,0,x,y);gl.drawArrays(gl.TRIANGLES,0,3);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pbo);gl.readPixels(0,0,x,y,gl.RGBA_INTEGER,gl.UNSIGNED_INT,0);gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,pbo);gl.bindTexture(gl.TEXTURE_2D,out);
      gl.compressedTexSubImage2D(gl.TEXTURE_2D,l,0,0,lw,lh,format,x*y*16,0);gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER,null);
    }
    gl.bindVertexArray(null);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    return out;
  }
  const libre=()=>{gl.deleteTexture(grid);gl.deleteBuffer(pbo);gl.deleteFramebuffer(fb);gl.deleteVertexArray(vao);gl.deleteProgram(p);grid=pbo=null;};
  return {comprimir,libre};
}
// Sustituye las texturas ya subidas por three por su versión comprimida, sin tocar three. Una por
// paso. `texturas` ha de tener todas las que usan los materiales: las que comparten imagen comparten
// también la textura de la GPU, y la que faltara se quedaría apuntando a una ya borrada.
export function* comprimirTexturas(renderer,texturas,c){
  const gl=renderer.getContext(),grupos=new Map();
  for(const t of texturas){
    const im=t.image;if(!t.generateMipmaps||t.isData3DTexture||t.isDataTexture||t.isDataArrayTexture||!im?.width||im.width*im.height<65536||t.format!==1023||t.type!==1009)continue;
    const old=renderer.properties.get(t).__webglTexture;if(!old)continue;
    if(grupos.has(old))grupos.get(old).push(t);else grupos.set(old,[t]);
  }
  const wrap=w=>w===1000?gl.REPEAT:w===1002?gl.MIRRORED_REPEAT:gl.CLAMP_TO_EDGE;
  for(const [old,iguales] of grupos){
    const [t]=iguales,nueva=c.comprimir(old,t.image.width,t.image.height,{srgb:t.colorSpace==='srgb',wrapS:wrap(t.wrapS),wrapT:wrap(t.wrapT),anisotropy:t.anisotropy});
    for(const u of iguales)renderer.properties.get(u).__webglTexture=nueva;
    gl.deleteTexture(old);renderer.resetState();yield;
  }
  c.libre();renderer.resetState();
}
