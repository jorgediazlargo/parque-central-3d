import {Color} from './assets/three.module.js';

// The programs the first picture draws with, asked for before anything else. The computer needs
// seconds to prepare them the first time it opens the house, and three only knows which ones they are
// once every room is built. Their final texts are always the same, so they are served
// (assets/programas.json, written by scripts/hornear-arranque.mjs): the GPU prepares them while the
// house downloads, and three finds them done (WebGLProgram in assets/three.module.js calls take()).
// One whose text has changed since is compiled as usual: after touching a shader, bake again.
// `looks`: how the materials that use it are blended, blending + 8 (premultiplied) + 16 (alpha to coverage), or
// [that, factors] when the material has its own (CustomBlending).
const black=new Color(0);
const text=(lines,runs)=>{const out=[];for(let i=0;i<runs.length;i+=2)for(let k=0;k<runs[i+1];k++)out.push(lines[runs[i]+k]);return out.join('\n');};
const done=0x91B1;   // COMPLETION_STATUS_KHR
const UNITS=['SAMPLER_2D','SAMPLER_3D','UNSIGNED_INT_SAMPLER_2D','SAMPLER_CUBE','SAMPLER_2D_SHADOW','SAMPLER_2D_ARRAY','INT_SAMPLER_2D','UNSIGNED_INT_SAMPLER_3D'];
// As Post's scene target (post.mjs).
function target(gl){
  const frame=gl.createFramebuffer(),empty=gl.createVertexArray(),buffers=[];gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
  for(const [format,at] of [[gl.RGBA16F,gl.COLOR_ATTACHMENT0],[gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT]]){
    const b=gl.createRenderbuffer();buffers.push(b);gl.bindRenderbuffer(gl.RENDERBUFFER,b);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,4,format,4,4);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,at,gl.RENDERBUFFER,b);
  }
  return {frame,empty,buffers};
}
export class ProgramsAhead{
  constructor(renderer,{lines,programs,first}){
    const gl=renderer.getContext();
    this.renderer=renderer;this.gl=gl;this.parallel=!!gl.getExtension('KHR_parallel_shader_compile');
    this.list=programs.map(([v,f,at,looks])=>({v:text(lines,v),f:text(lines,f),at,looks}));
    this.first=first;this.waiting=new Map();this.pending=[];this.taken=0;this.cold=[];
    for(const e of this.list.slice(0,first))this.ask(e);
    this.others=this.rest();
    this.quiet=()=>true;this.at=0;
    if(this.parallel)this.again(30);
  }
  again(wait){clearTimeout(this.warming);this.warming=setTimeout(()=>this.warm(),wait);}
  // Long stretches of the page's own work let it have its turn.
  tick(){if(this.parallel&&performance.now()-this.at>8)this.warm();}
  ask(e){
    const gl=this.gl,p=gl.createProgram(),shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);gl.attachShader(p,s);return s;};
    const vertex=shader(gl.VERTEX_SHADER,e.v),fragment=shader(gl.FRAGMENT_SHADER,e.f);
    if(e.at)gl.bindAttribLocation(p,0,e.at);
    gl.linkProgram(p);
    const entry={program:p,vertex,fragment,used:false,gone:false,free:false,looks:e.looks};
    this.waiting.set(e.v+e.f+(e.at||''),entry);this.pending.push(entry);
    if(e.looks?.length)this.cold.push(entry);
  }
  linked(e){return !!this.gl.getProgramParameter(e.program,done);}
  // Metal finishes a program at its first draw, one after another, and again for each way of blending:
  // seconds for those of a room. A triangle of nothing with each, into a target like the tour's, does
  // it while the page is still building the house. One at a time, and the next only once the GPU is
  // through with it: anything asked of the GPU meanwhile would have to wait for all of them.
  // With the visitor walking (`quiet` false) they come well apart: each one holds a frame back.
  // `used` and `gone`: three has already drawn with it, or thrown it away; `free`: its texts are gone
  // (assets/three.module.js).
  warm(){
    const {gl}=this;let wait=16;this.at=performance.now();
    if(!this.fence||gl.clientWaitSync(this.fence,0,0)!==gl.TIMEOUT_EXPIRED){
      if(this.fence){gl.deleteSync(this.fence);this.fence=null;}
      this.cold=this.cold.filter(e=>!e.gone&&!(e.used&&e.looks.length<2));
      const next=this.cold.findIndex(e=>this.linked(e));
      if(next>=0){this.draw(...this.cold.splice(next,1));wait=this.quiet()?8:400;}
      // With the queue nearly done there is room for those of the other rooms.
      if(this.ready||this.pending.length<7)for(let i=0;i<3;i++)this.others.next();
      if(this.finished&&!this.cold.length&&!this.fence){this.dispose();return;}
    }
    this.again(wait);
  }
  draw(e){
    const {gl,renderer}=this,prior=renderer.getRenderTarget();
    this.target??=target(gl);gl.bindFramebuffer(gl.FRAMEBUFFER,this.target.frame);gl.bindVertexArray(this.target.empty);
    for(const c of [gl.CULL_FACE,gl.SCISSOR_TEST,gl.STENCIL_TEST,gl.POLYGON_OFFSET_FILL])gl.disable(c);gl.colorMask(true,true,true,true);
    for(let unit=0;unit<UNITS.length;unit++){gl.activeTexture(gl.TEXTURE0+unit);for(const k of ['TEXTURE_2D','TEXTURE_3D','TEXTURE_2D_ARRAY','TEXTURE_CUBE_MAP'])gl.bindTexture(gl[k],null);}
    gl.useProgram(e.program);
    // Its texts are not needed any more, unless it is to say why it did not link.
    if(!e.used&&gl.getProgramParameter(e.program,gl.LINK_STATUS)){
      e.free=true;for(const s of [e.vertex,e.fragment]){gl.detachShader(e.program,s);gl.deleteShader(s);}
    }
    // Samplers of different kinds cannot share a unit. Once three has used it, they are its own.
    if(!e.used)for(let i=gl.getProgramParameter(e.program,gl.ACTIVE_UNIFORMS);i-->0;){
      const {name,type,size}=gl.getActiveUniform(e.program,i),unit=UNITS.findIndex(k=>gl[k]===type);
      if(unit>0)gl.uniform1iv(gl.getUniformLocation(e.program,name),new Int32Array(size).fill(unit));
    }
    for(const look of e.looks){
      renderer.state.reset();gl.useProgram(e.program);gl.bindFramebuffer(gl.FRAMEBUFFER,this.target.frame);gl.viewport(0,0,4,4);gl.enable(gl.DEPTH_TEST);
      const [kind,factors=Array(6)]=[look].flat(1);
      gl[kind&16?'enable':'disable'](gl.SAMPLE_ALPHA_TO_COVERAGE);
      renderer.state.setBlending(kind&7,...factors,black,0,!!(kind&8));
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    this.warmed=(this.warmed||0)+e.looks.length;
    this.fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
    renderer.resetState();renderer.setRenderTarget(prior);
  }
  // Those of the other rooms, one per step.
  *rest(){for(const e of this.list.splice(0).slice(this.first)){if(!this.waiting.has(e.v+e.f+(e.at||''))){this.ask(e);yield;}}}
  take(v,f,at){
    const key=v+f+(at||''),found=this.waiting.get(key);
    if(found){this.waiting.delete(key);this.taken++;}
    return found;
  }
  get ready(){
    this.pending=this.parallel?this.pending.filter(e=>!e.gone&&!this.linked(e)):[];
    return !this.pending.length;
  }
  // Three has asked for all of its own: what is left is only to have them drawn once.
  // `then`: once the GPU has nothing left to do for them.
  finish(then){this.then=then;if(this.parallel){this.finished=true;this.again(16);}else this.dispose();}
  dispose(){
    const {gl}=this;clearTimeout(this.warming);
    if(this.waiting.size>this.taken)console.warn(`programas.json no corresponde a estos sombreadores (${this.waiting.size} sin usar): hay que volver a hornearlo`);
    for(const {program,vertex,fragment} of this.waiting.values()){gl.deleteProgram(program);gl.deleteShader(vertex);gl.deleteShader(fragment);}
    this.waiting.clear();this.list=[];this.pending=[];this.cold=[];
    if(this.fence)gl.deleteSync(this.fence);
    if(this.target){gl.deleteFramebuffer(this.target.frame);gl.deleteVertexArray(this.target.empty);for(const b of this.target.buffers)gl.deleteRenderbuffer(b);this.target=null;}
    this.then?.();
  }
}
// size: that of the reflections, part of every text. A computer with another one compiles as usual.
export async function programsAhead(renderer,size){
  try{
    const r=await fetch('./assets/programas.json?v=017494f297');if(!r.ok)return null;
    const data=await r.json();return data.size===size?new ProgramsAhead(renderer,data):null;
  }catch{return null;}
}
