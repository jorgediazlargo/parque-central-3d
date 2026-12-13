// Metres in the hanger frame. X across the shoulders, +Z towards the buttons.
// All the pattern pieces of a garment share one indexed buffer. Shade is linear
// ambient occlusion, multiplied by the room lighting after placement.
const {sin,cos,abs,PI,min,max}=Math;
const mix=(a,b,t)=>a+(b-a)*t;
const ease=(a,b,x)=>{const t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const bell=x=>Math.exp(-x*x);

function pattern(THREE){
  const pos=[],uv=[],shade=[],idx=[];
  // Rows follow the fall of the fabric. A closed contour shares its seam normals.
  function panel(rows,cols,point,wrap=false,reverse=false){
    const base=shade.length,n=wrap?cols:cols+1;
    for(let j=0;j<=rows;j++)for(let i=0;i<n;i++){
      const [x,y,z,ao,u=x,v=y]=point(i/cols,j/rows,i,j);
      pos.push(x,y,z);uv.push(u,v);shade.push(ao);
      if(j===rows||i===cols)continue;
      const a=base+j*n+i,b=base+j*n+(i+1)%n;
      if(reverse)idx.push(a,b,a+n,b,b+n,a+n);
      else idx.push(a,a+n,b,b,a+n,b+n);
    }
  }
  // The cut edge of the last panel, closed with a triangle fan.
  function cap(n,x,y,z,ao){
    const base=shade.length;
    pos.push(x,y,z);uv.push(x,y);shade.push(ao);
    for(let i=0;i<n;i++)idx.push(base,base-n+i,base-n+(i+1)%n);
  }
  function finish(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setAttribute('ao',new THREE.Float32BufferAttribute(shade,1));
    g.setIndex(idx);g.computeVertexNormals();
    return g;
  }
  return {panel,cap,finish};
}

export const HANG=.08;
export const hangerY=(x,w)=>-HANG-.040*min(1,abs(x)/(w-.012))**1.4;

export function hanging(THREE,type,spec,room,rnd){
  const {panel,cap,finish}=pattern(THREE);
  const shirt=type==='shirt',knit=type==='knit',dress=type==='dress';
  const tailored=type==='jacket'||type==='coat';
  const W=spec.W,L=min(room,mix(...spec.L,rnd()));
  const phase=rnd()*2*PI,phase2=rnd()*2*PI;
  const neck=knit?.088:dress?.079:tailored?.067:.061;
  const width=t=>W*(1-(1-spec.waist)*ease(.18,.56,t))+spec.flare*ease(.48,1,t)
    -(knit?.013*ease(.85,.93,t):0);
  // Height of the neck varies independently on front and back. The two
  // panels meet over the hanger and roll round the side seams.
  const top=(x,side)=>{
    const u=abs(x)/W;
    const dip=dress?(side>0?.168:.119):knit?(side>0?.071:.028):side>0?.049:.01;
    const cut=dress?ease(.64,.99,u)*.15:(spec.drop+.019)*ease(.84,1,u);
    return hangerY(x,W)+.017-cut-dip*Math.sqrt(max(0,1-(x/neck)**2));
  };
  function bodice(q,t,side){
    const w=width(t),x=q*w,a=abs(q),edge=Math.sqrt(max(0,1-a**18));
    const y0=top(q*W,side);
    const hem=-HANG-L+spec.hem*a*a+.006*sin(22*x+phase)+.0035*sin(56*x+phase2);
    // Level the grain below the neckline, keeping pockets and the belt straight.
    const y=mix(mix(y0,-HANG,ease(0,dress?.4:.2,t)),hem,t);
    const depth=mix(spec.depth[0],spec.depth[1],ease(.18,1,t));
    const roll=ease(0,.034,t),open=1-ease(neck-.003,neck+.012,abs(q*W));
    const d=mix(.0003+open*.015,depth,Math.sqrt(roll))*(1-.38*ease(.82,1,a));
    // Folds hang from the shoulders, diverge at the skirt and flatten under
    // the placket. The two layers move together so the thin hem stays open.
    const drape=(dress?1.55:tailored?.64:1.04)*(.13+.87*ease(.025,.85,t));
    const u=q*W+.012*sin(4*t+phase+q*3)+.008*t*q;
    const wave=.009*sin(45*u+phase)+.005*sin(86*u+phase2-2*t)+.0025*sin(124*u-4*t+phase);
    const drag=.004*sin(85*(abs(x)+.16*t)+phase)*bell((t-.24)/.16);
    const tension=sin(57*t+23*abs(x)+phase2)*bell((t-.33)/.14)*ease(.24,.91,a);
    const ribs=sin(68*u+phase2+1.5*t);
    // Oblique creases leave the underarm, then relax around the placket.
    const tuck=shirt?sin(35*t+11*q+phase)*bell((t-.36)/.22)*ease(.14,.81,a):0;
    const z=edge*(side*d+roll*(drape*wave+drag+.005*tuck+side*(.003*ribs+.003*tension)))+.006*t*t*sin(phase);
    let ao=1-.45*ease(.69,.94,a)*ease(0,.15,t)-.14*(1-ribs)*drape;
    ao*=1+.105*tension;
    if(side<0)ao*=.47+.53*ease(0,.095,t);
    if(!dress)ao*=1-.32*bell((a-.82)/.055)*bell((t-.074)/.07);
    if(side>0&&shirt){
      ao*=1-.36*bell((abs(x)-.015)/.006);
      ao*=1-.44*bell((abs(x)-.047)/.034)*bell(t/.104);
      ao*=(1+.12*tuck)*(1-.19*bell((t-.042)/.016)*ease(.36,.6,a));
    }
    if(side>0&&tailored)ao*=.48+.52*ease(.062,.085,abs(x)+t*.16);
    if(knit)ao*=1-.27*bell((t-.916)/.012);
    if(dress)ao*=1-.26*bell((t-.44)/.02);
    return [x,y,z,ao];
  }
  const levels=[0,.009,.023,.042,.08,.14,.22,.31,.41,.5,.61,.72,.81,.875,.914,.925,.966,.987,1];
  for(const side of [-1,1]){
    panel(levels.length-1,30,(u,v,i,j)=>bodice(2*u-1,levels[j],side),false,side<0);
    // Folded-under return along the open bottom edge.
    panel(2,30,(u,v)=>{
      const [x,y,z,ao]=bodice(2*u-1,1,side);
      return [x,y+.006*v*v,z-side*.003*v,ao*(1-.5*v)];
    },false,side>0);
  }

  // Buttons have a raised rim, recessed centre and a narrow contact shadow.
  function button(x,y,z,r){
    // Eight sectors leave room for two crossed stitches. Four recesses
    // receive their ends.
    panel(3,8,(u,v,i,j)=>{
      const a=u*2*PI,d=r*[1.22,1,.76,.35][j];
      const hole=j===3&&i%2;
      return [x+d*cos(a),y+d*sin(a),z+[0,.0018,.003,.002][j],
        (tailored?.26:1)*(hole?.12:[.24,.85,1.4,.74][j])];
    },true,true);
    cap(8,x,y,z+.0017,tailored?.22:.68);
    for(const dir of [-1,1]){
      panel(2,1,(u,v)=>{
        const t=(v-.5)*.51*r,w=(u-.5)*.12*r;
        return [x+t+w,y+dir*(t-w),z+.0017+.00085*sin(v*PI)+dir*.00012,
          (tailored?.55:1.04)*(v===.5?1:.4)];
      },false,dir<0);
    }
  }
  if(shirt){
    // Separate continuous strip with turned edges, following the centre fold.
    const line=t=>bodice(0,t,1);
    panel(24,6,(u,t,i)=>{
      const x=[-.016,-.014,-.012,0,.012,.014,.016][i],[,y,z]=line(t);
      const seam=i===1||i===5;
      return [x,y,z+.004+.002*sin(PI*u)-(seam?.00065:0),seam?.69:i===0||i===6?.87:1.04];
    });
    // A stitched breast pocket on the more casual shirts. Sample the front
    // directly so the turned lip and the point follow the same drape.
    if(phase<4.8){
      const rows=[0,.02,.08,.105,.15,.4,.7,.96,1];
      panel(rows.length-1,10,(u,v,i,j)=>{
        const t=rows[j],q=.234+.46*u;
        const [x,y,z]=bodice(q,.194+.163*t+.034*t**5*(1-abs(2*u-1)),1);
        const seam=j===0||j===3||j===rows.length-1||i===0||i===10;
        return [x,y,z+.004+.002*sin(PI*u)+.002*bell((t-.05)/.05),seam?.62:.98];
      });
    }
    for(let i=0;i<=7;i++){
      const [,y,z]=line(.018+i*.118);
      button(0,y,z+.0063,.0049);
    }
  }

  // Crew neck or collar stand, then two individually rolled collar points.
  if(!dress){
    panel(4,36,(u,v)=>{
      const a=u*2*PI,s=sin(a),f=max(0,s),x=cos(a)*neck;
      const y=top(x,s>0?1:-1);
      const rim=knit?y+.007:-.045-.043*f*f;
      return [x*(1+.045*v),mix(rim,y-.013,v),
        s*(.021+.005*sin(PI*v)+.003*f),(knit?.9:.32)+.11*sin(PI*v)-.18*v**4,.33*u,.034*v];
    },true,true);
  }
  if(shirt||tailored)for(const side of [-1,1]){
    const edge=shirt?[[.004,-.078,.028,.058,-.044,.004],[.012,-.106,.037,.087,-.085,.024],[.04,-.142,.036,.041,-.142,.036]]:
      [[.019,-.085,.029,.065,-.044,.008],[.051,-.099,.039,.102,-.101,.031],[.071,-.145,.044,.116,-.126,.037]];
    panel(6,5,(u,v,i)=>{
      const k=v<.5?0:1;
      const p=edge[k].map((value,i)=>mix(value,edge[k+1][i],2*v-k));
      const seam=i===1||i===4;
      const w=[0,.052,.32,.68,.948,1][i],round=sin(PI*v);
      const tip=shirt?.006*sin(phase+side)*v*v:0;
      return [side*(mix(p[0],p[3],w)+.003*round),mix(p[1],p[4],w)+tip,
        mix(p[2],p[5],w)+.005*sin(PI*w)+.003*round-(seam?.00045:0),
        (seam?.71:.97)+.12*sin(PI*w)-.20*v**6];
    },false,side<0);
    if(tailored){
      panel(12,5,(u,v)=>{
        const x=side*mix(.068*(1-v),.127*(1-v)+.006,u);
        const y=mix(-.132+.016*u,-.415,v);
        return [x,y,.039+.006*sin(v*PI)+.006*sin(u*PI),.8+.28*sin(PI*u)-.23*u**8];
      },false,side<0);
      // Slanted pocket welts.
      panel(3,8,(u,v)=>{
        const q=side*(.29+u*.48),[x,y,z]=bodice(q,.62+.016*u,1);
        return [x,y-v*.019,z+.006+.002*sin(PI*v),v===1?.52:1.04];
      },false,side<0);
    }
  }
  if(tailored){
    panel(14,3,(u,v)=>{
      const [x,y,z]=bodice(.04*u,.45+.55*v,1);
      return [x,y,z+.003,u===0?.34:.95];
    });
    for(const t of [.47,.61]){
      const [x,y,z]=bodice(.025,t,1);button(x,y,z+.004,.0085);
    }
  }
  if(dress){
    panel(3,52,(u,v)=>{
      const [x,y,z]=bodice(cos(2*PI*u),.402+.042*v,u<.5?1:-1);
      return [x*1.02,y,z+sin(2*PI*u)*.005,v===1?.54:1.1];
    },true,true);
  }else for(const side of [-1,1]){
    // Sleeve head overlaps the armhole, descends under its own weight and
    // turns forward below the elbow. Gathers stop at the cuff seam.
    const p=rnd()*2*PI,swing=(rnd()-.5)*.019;
    const start=hangerY(W-.022,W)+.015;
    const len=min(L+HANG+start-.009,spec.sleeve*(.98+.04*rnd()));
    const rows=[0,.012,.026,.045,.07,.10,.14,.19,.25,.31,.38,.43,.47,.5,.53,.56,.59,.62,.65,.69,.73,.77,.81,.84,.868,.885,.893,.9,.946,.989,1,1];
    const sleeve=(u,t,lip=false)=>{
      const a=2*PI*u+.53*t*side,c=cos(a),s=sin(a);
      const cuff=ease(.875,.899,t);
      const flex=sin(43*t+2*c+p)+.44*sin(66*t+3*s-p);
      const rumple=(.0011+.0033*bell((t-.56)/.13)+.0022*bell((t-.82)/.07))*
        flex*ease(.09,.24,t)*(1-cuff)*(tailored?.48:1);
      const cap=Math.sqrt(1-max(0,1-t/.13)**2);
      const radius=mix(...spec.sr,ease(.17,.95,t))*(.12+.88*cap)*(1-(knit?.18:.04)*cuff);
      const rx=radius*.94+rumple-(lip?.003:0),rz=spec.sz*(.25+.75*cap)*(1-.18*t)+rumple*.55-(lip?.003:0);
      const centre=W-.031+.043*(1-Math.exp(-t*15))+.004*sin(t*PI)+swing*t-.024*ease(.37,1,t);
      const x=side*(centre+rx*c);
      const pleat=cos(3*a+p*.5+t*2);
      const z=.002+.032*ease(.015,.39,t)+.01*t+.003*sin(7*t+p)+rz*s+.005*pleat*cap;
      const y=start-len*t-.005*c*cap+.003*s*t+(lip?.003:0);
      const shade=(1-.44*max(0,-c))*(.91+.14*pleat+58*rumple)*
        (t===.885?.47:lip?.36:1)*(.68+.32*ease(.025,.11,t));
      return [x,y,z,shade,u*.2,t*len];
    };
    // Cut at the inside of the sleeve so the last facet does not sample
    // a whole circumference of the photographed knit in one narrow strip.
    panel(rows.length-1,14,(u,v,i,j)=>sleeve(u+.5,rows[j],j===rows.length-1),false,side>0);
    if(shirt){
      const [x,y,z]=sleeve(.25-.53*.946*side/(2*PI),.946);
      button(x,y,z+.0008,.0043);
    }
  }
  return finish();
}

// A folded sweater has a continuous rolled edge facing the door, with the
// two turned-back layers just visible at its ends. Height is the stack pitch.
export function folded(THREE,w,d,h,phase){
  const {panel,finish}=pattern(THREE);
  const split=phase<3.6;
  const profile=[[-1,.1],[-.64,.015],[.4,0],[.85,.02],[.96,.07],[.992,.18],
    ...(split?[[1,.31],[.988,.45],[.952,.53],[.89,.56],[.94,.6],[.962,.72],[.954,.83]]:
      [[1,.38],[.997,.64],[.974,.83]]),
    [.92,.94],[.82,.985],[.4,1],[-.6,1],[-.97,.91],[-1,.67],[-.93,.48],[-1,.34]];
  function point(r,k){
    const [z,y]=profile[k],a=abs(r);
    const corner=ease(.84,1,a),crease=sin(r*9+phase)+.46*sin(r*21-phase);
    const x=r*(w/2-.006*z*z-.003*cos(PI*2*y));
    const lift=.0015*crease*(.4+.6*z)+.0018*sin(phase+z*4+r);
    return [x,h*(.5+(y-.5)*(1-.25*corner))+lift*sin(y*PI)+.002*(1-a*a)*y,
      z*(d/2-.014*corner)+.0035*crease,
      (.36+.65*sin(PI*y)**.6-.08*corner+.035*crease)*(split?1-.67*bell((y-.565)/.071):1),x,z*d/2+y*h];
  }
  const n=profile.length;
  panel(16,n,(u,v,i)=>point(2*v-1,i),true);
  for(const side of [-1,1]){
    panel(3,n,(u,v,i)=>{
      const [x,y,z,ao]=point(side,i);
      return [x-side*v*.007,mix(y,h*.5,v),z,ao*(1-v*.65),z,y];
    },true,side>0);
  }
  return finish();
}

// Keep placement independent of lighting so every rail can be checked against
// its real tray, partitions and other shelves without a WebGL context.
export function* railGarments(THREE,rails,{SETS,PRENDAS:TYPES},rnd){
  const V=(x,y,z)=>new THREE.Vector3(x,y,z),up=V(0,1,0);
  for(const [index,bay] of rails.entries()){
    const set=SETS[index%SETS.length];
    const len=bay.span[1]-bay.span[0],mid=(bay.span[0]+bay.span[1])/2;
    const dir=bay.axis==='z'?V(0,0,1):V(1,0,0),out=V(bay.out[0],0,bay.out[1]);
    const room=bay.y-HANG-(bay.bottom??.10)-.021;
    // Reserve room on both sides for the rotated shoulders. Shallow turns
    // and slightly smaller hangers fit the shortest rails.
    const narrow=len<.64,angle=narrow?19:bay.turn;
    const margin=narrow?.124:.208;
    const spacing=Math.min(.143,(len-2*margin)/Math.max(1,bay.n-1));
    for(let k=0;k<bay.n;k++){
      // Bring the long dress to the front of the full-height rail.
      const lastDress=room>=TYPES.dress.L[0]&&set[bay.n]?.[0]==='dress'&&k===bay.n-1;
      let [type,color]=set[lastDress?bay.n:k%set.length];
      if(room<TYPES[type].L[0])type=type==='coat'?'jacket':type==='dress'?'shirt':'knit';
      if(room<TYPES[type].L[0])continue;
      // The single laundry hanger stays by the machines, clear of the tap.
      const along=bay.n===1?bay.span[1]-.21:mid+(k-(bay.n-1)/2)*spacing+(rnd()-.5)*.009;
      const c=bay.axis==='z'?V(bay.at,bay.y,along):V(along,bay.y,bay.at);
      const turn=THREE.MathUtils.degToRad(angle+(rnd()-.5)*5);
      const front=dir.clone().multiplyScalar(Math.cos(turn)).addScaledVector(out,Math.sin(turn));
      const X=new THREE.Vector3().crossVectors(up,front);
      const tilt=new THREE.Matrix4().makeRotationAxis(X,(rnd()-.5)*.017);
      const basis=new THREE.Matrix4().makeBasis(X,up,front).premultiply(tilt).setPosition(c);
      const spec=TYPES[type],structured=type==='jacket'||type==='coat';
      const scale=(narrow?.84:structured?.96:1)*(.965+.04*rnd());
      const g=hanging(THREE,type,spec,room,rnd);
      g.scale(scale,1,narrow?.82:1).applyMatrix4(basis);
      yield {bay,k,type,color,g,spec,scale,basis,front,c,out};
    }
  }
}
