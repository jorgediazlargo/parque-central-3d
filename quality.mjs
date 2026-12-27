// Changing the MSAA count mid-turn can rebuild Metal pipelines for every
// visible material. Vary only the resolution and occlusion in automatic
// mode. Preserve the original sample counts for pinned reference captures.
export function qualityLevels(base,fixed=false){
  const top=Math.min(base,1.5);
  const steps=[1,fixed?1:.92,.83,.67,.5].map((k,i)=>({
    ratio:Math.max(.6,Math.round(top*k*100)/100),
    samples:fixed&&i>0?2:4,ao:i<3
  }));
  if(base>top)steps.unshift({ratio:Math.round(base*100)/100,samples:4,ao:true});
  return steps.filter((l,i)=>i===0||l.ratio!==steps[i-1].ratio||l.samples!==steps[i-1].samples||l.ao!==steps[i-1].ao);
}

const WINDOW=45;          // frames averaged before judging
const SLOW=1/50;          // mean frame time above this (< 50 fps) is too slow
const FAST=1/57;          // mean frame time below this has headroom
const HOLD=[12,24,48,96]; // seconds at a level before trying one better, per failed attempt

export class AdaptiveQuality{
  // apply(level) resizes the renderer; save(index) persists the level for the next visit.
  constructor(levels,{apply,save=()=>{},start=0,fixed=false}){
    Object.assign(this,{levels,apply,save,fixed});
    this.index=Math.min(Math.max(0,start),levels.length-1);
    this.failures=new Array(levels.length).fill(0); // times a climb back to this level fell straight back
    this.reset();
  }
  reset(){this.sum=0;this.count=0;this.slowWindows=0;this.since=0;}
  get level(){return this.levels[this.index];}
  // dt: seconds since the previous frame, as the browser reports it; call while playing.
  // A fast reduced-resolution frame is not evidence that the full view can climb.
  frame(dt,full=true){
    if(this.fixed)return;
    // Do not resize on the first few frames of a turn because the previous
    // full-resolution pose was slow. Judge each resolution independently.
    if(this.full!==full){this.full=full;this.sum=0;this.count=0;this.slowWindows=0;}
    if(!(dt>0)||dt>.25){this.sum=0;this.count=0;return;} // tab switch, pause, big stall: not a measure
    this.sum+=dt;this.count++;if(full)this.since+=dt;
    if(this.count<WINDOW)return;
    const mean=this.sum/this.count;this.sum=0;this.count=0;
    if(mean>SLOW){
      // Only sustained slowness counts (a door's shadow update or a GC pause is one window).
      this.slowWindows++;
      const severe=mean>1/20?3:mean>1/30?2:1;
      if(this.slowWindows>=2||severe>1)this.step(severe);
    }else{
      this.slowWindows=0;
      const wait=HOLD[Math.min(HOLD.length-1,this.failures[this.index-1]||0)];
      if(full&&mean<FAST&&this.index>0&&this.failures[this.index-1]<HOLD.length&&this.since>=wait)this.step(-1);
    }
  }
  step(by){
    const next=Math.min(this.levels.length-1,Math.max(0,this.index+by));
    if(next===this.index){this.slowWindows=0;return;}
    // Falling back soon after a climb marks the better level as not sustainable.
    if(by>0&&this.climbedAt!==undefined&&this.index===this.climbedAt&&this.since<20)this.failures[this.index]++;
    this.climbedAt=by<0?next:undefined;
    this.index=next;this.slowWindows=0;this.since=0;
    this.apply(this.level);this.save(this.index);
  }
}

// Computers. The tour runs at full resolution unless the chip or the memory is an old one, or
// walking proves slow. Only the number of pixels changes: samples, occlusion, mirrors and light
// stay as they are. It never climbs back during a visit: each change of resolution is a visible
// step, and one that goes to and fro would be a flicker.
const BUDGET=[Infinity,6e6,3.4e6,2.3e6,1.5e6,1e6]; // pixels of the canvas, best first
const STEADY=30;                              // walking frames judged at a time
const SETTLE=8;                               // frames skipped after a change (new buffers)
const KEEP=7*864e5;                           // a measured level is forgotten after a week

// The name of the GPU, when the browser gives it. Safari only says «Apple GPU».
let name;
export function gpuName(gl){
  if(name!==undefined)return name;
  try{
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    return name=String(gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER)||'');
  }catch{return '';}
}
// start: the level a first visit opens with. slow: mean walking frame, in seconds, that is too
// slow. A recent chip keeps its full resolution down to 15 fps; the others, down to 28.
export function computerClass(gpu,memory){
  const m=/Apple M(\d+)(?: (Pro|Max|Ultra))?/.exec(gpu),n=m?+m[1]:0;
  let start=0,slow=1/28;
  if(m){
    if(n>=4||m[2]&&n>=3)slow=1/15;
    // Measured on an M2 at 1440x820: level 4 is the best one that walks at 30 fps in most rooms.
    else if(!m[2])start=4;
  }else if(/Intel|UHD|Iris|SwiftShader|llvmpipe|Mali|Adreno|PowerVR/i.test(gpu)&&!/Arc/i.test(gpu))start=4;
  else if(/GeForce (GT |MX|GTX? ?[4-9]\d\d\b|GTX 10)|Radeon( |\(TM\) )(HD|R\d|Pro [45]\d\d|Graphics|Vega)/i.test(gpu))start=3;
  // Browsers round the memory, and many stop at 8 GB: only less than that says anything.
  if(memory&&memory<8){start=Math.max(start,3);slow=1/28;}
  return {start,slow};
}
export class ComputerQuality{
  // apply() resizes the renderer; saved/save: {level,time} of the last measured visit.
  constructor({base,gpu='',memory,apply,saved=null,save=()=>{},now=Date.now()}){
    Object.assign(this,computerClass(gpu,memory),{base,gpu,apply,save,fixed:false,full:false});
    this.auto=saved&&now-saved.time<KEEP&&saved.level<BUDGET.length?Math.max(this.start,saved.level):this.start;
    this.reset();
  }
  // Full: the visitor asked for every pixel (menu «Resolución»).
  get index(){return this.full?0:this.auto;}
  reset(){this.times=[];this.skip=SETTLE;}
  // Pixel ratio for a canvas of w x h CSS pixels.
  ratio(w,h,index=this.index){
    return Math.min(this.base,Math.max(.75,Math.round(Math.sqrt(BUDGET[index]/(w*h))*100)/100));
  }
  // dt: seconds since the previous frame. steady: walking or turning, with nothing else (a door,
  // the light being solved) to pay for.
  frame(dt,steady,w,h){
    if(this.full||!steady){this.skip=Math.max(this.skip,2);return;}
    if(this.skip>0){this.skip--;return;}
    if(!(dt>0)||dt>2)return;
    this.times.push(dt);
    // At a crawl, do not wait for all of them.
    if(this.times.length<STEADY&&(this.times.length<9||this.times.reduce((a,b)=>a+b)<2.5))return;
    const typical=this.times.sort((a,b)=>a-b)[this.times.length>>1];
    this.reset();
    if(typical<=this.slow)return;
    // The best level that would be fast enough if the time went with the pixels. In a small
    // window the first budgets change nothing.
    const now=this.ratio(w,h),short=i=>{const r=this.ratio(w,h,i)/now;return r>=1||typical*r*r>this.slow;};
    let next=this.auto;
    while(next<BUDGET.length-1&&short(next))next++;
    if(this.ratio(w,h,next)>=now)return;
    this.auto=next;this.save({level:next,time:Date.now()});this.apply();
  }
}
