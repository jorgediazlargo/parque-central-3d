// Curtains that open and close (E, like a door). Each panel hangs from a fixed end of the
// track (the anchor) and slides toward the other end; the cloth keeps its length, so the
// folds spread into soft waves when drawn and bunch into a deep stack when gathered.
//
//   createCurtain(THREE,{name,material,z,y0,y1,panels:[{anchor,dir,open,closed}]})
//
// Every panel is a ripple-fold sheet along x at depth z, from y0 to y1. `anchor` is the x
// of the fixed end, `dir` (+1/-1) the way the panel extends from it, `open` and `closed`
// its width gathered and drawn. The pleat count is fixed per panel (closed width / pitch);
// at width W the wavelength is W / pleats and the amplitude is the one that keeps the
// length of cloth of a closed pleat (pitch with amplitude `depth`).
// Returns {name,t,goal,meshes,set(t)}; t = 1 gathered (open), 0 drawn (closed). Meshes carry
// userData.curtain, so the first-person ray finds them like a door.

import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';

const TAU=Math.PI*2;

// Arc length of one period of a sine of amplitude g * wavelength, over the wavelength.
function arcRatio(g){
  let s=0;const n=48;
  for(let i=0;i<n;i++)s+=Math.hypot(1,TAU*g*Math.cos((i+.5)/n*TAU));
  return s/n;
}
// Amplitude / wavelength that gives a cloth length of `ratio` wavelengths (1 = flat).
function amplitudeFor(ratio){
  if(ratio<=1)return 0;
  let lo=0,hi=4;
  for(let i=0;i<28;i++){const mid=(lo+hi)/2;if(arcRatio(mid)<ratio)lo=mid;else hi=mid;}
  return (lo+hi)/2;
}

// Smooth 1-D value noise in [-1, 1].
function noise1(seed){
  const h=i=>{let k=Math.imul(i,374761393)+Math.imul(seed,668265263)|0;k=Math.imul(k^(k>>>13),1274126177);return ((k^(k>>>16))>>>0)/2147483648-1;};
  return x=>{const i=Math.floor(x),f=x-i,u=f*f*(3-2*f);return h(i)*(1-u)+h(i+1)*u;};
}

// Heights of the sample rows above y0 (denser at the hem and under the track).
const ROWS=[0,.004,.014,.032,.069,.075,.079,.086,.12,.17,.24,.34,.45,.58,.72,.87,1.02,1.17,1.32,1.47,1.62,1.77,1.92,2.07,2.22,2.37,2.52];

function buildPanel(THREE,{anchor,dir,open,closed,park=anchor},{z,y0,y1,pitch,depth,segments,seed}){
  const n=noise1(seed),pleats=Math.max(2,Math.round(closed/pitch)),cols=pleats*segments;
  const rows=ROWS.map(v=>y0+v).filter(y=>y<y1-.15);rows.push(y1-.14,y1-.09,y1-.06,y1-.025,y1-.012,y1);
  const H=y1-y0,W=cols+1;
  // Fabric coordinate s (distance from the anchor along the closed panel) of each column;
  // columns run left to right in the world so the winding is the same for both sides.
  const sOf=i=>dir>0?i/cols:1-i/cols;
  // Uneven wavelength: cumulative phase along the cloth, scaled to exactly `pleats` folds.
  const phase=new Float32Array(W),raw=new Float32Array(W);
  for(let k=1;k<=cols;k++){
    const s=k/cols,xs=anchor+dir*closed*s,lam=pitch*(1+.21*n(xs*4.1)+.085*n(xs*13+3));
    raw[k]=raw[k-1]+TAU*(closed/cols)/lam;
  }
  for(let i=0;i<W;i++){const k=dir>0?i:cols-i;phase[i]=raw[k]*TAU*pleats/raw[cols];}
  const fold=closed/pleats*arcRatio(depth*pleats/closed); // cloth in one closed pleat
  const J=rows.length,pos=new Float32Array(J*W*3),uv=new Float32Array(J*W*2),col=new Float32Array(J*W*3);
  const shift=new Float32Array(J*W),mod=new Float32Array(J*W),bow=new Float32Array(J*W),xs=new Float32Array(W);
  for(let i=0;i<W;i++)xs[i]=anchor+dir*closed*sOf(i);
  for(let j=0;j<J;j++){
    const y=rows[j],h=(y-y0)/H,swing=1-h;
    for(let i=0;i<W;i++){
      const x=xs[i],p=j*W+i;
      // Pinned at the track, drifting and swinging fuller toward the hem; tighter under the track.
      const top=Math.max(0,1-(y1-y)/.26),bottom=Math.max(0,1-(y-y0)/.32);
      shift[p]=1.92*swing*n(x*2.3+7)+.68*swing*n(x*6.6+1)+.82*n(x*3.1+y*.9)
        +.28*bottom*n(x*5+y*6)+.25*top*n(x*9+y*5);
      mod[p]=(.86+.19*n(x*5.3+11)+.09*n(x*9+y*1.7))*(1+.19*swing*swing)*(1-.32*top*top);
      bow[p]=swing*(.015+.02*n(x*1.8+y*.7))+.003*bottom*n(x*9+y*10);
      // Attach the weave to material coordinates rather than to the moving window.
      uv[p*2]=(1-sOf(i))*pleats*fold;uv[p*2+1]=y-y0;
    }
  }
  // Fix the heading at the track centreline at half-wave intervals. The
  // followers travel with their own column instead of stretching with the fold.
  const hangers=[];
  for(let i=0;i<cols;i+=segments/2)hangers.push(Math.round(i));
  for(let j=0;j<J;j++){
    const attach=Math.max(0,1-(y1-rows[j])/.12)**2;
    const seam=rows[j]-y0;
    for(let i=0;i<W;i++){
      const p=j*W+i;
      shift[p]+=(TAU*pleats*sOf(i)-phase[i]-shift[p])*attach;
      // The heavier, doubled hem rounds out below the line of stitching.
      mod[p]*=1+.09*Math.exp(-((seam-.032)**2)/.0007)-.07*Math.exp(-((seam-.069)**2)/.000026);
    }
  }
  const idx=[];
  for(let j=0;j<J-1;j++)for(let i=0;i<W-1;i++){const a=j*W+i,b=a+1,c=a+W,d=c+1;idx.push(a,b,d,a,d,c);}
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  geo.setAttribute('color',new THREE.BufferAttribute(col,3));geo.setIndex(idx);
  // e in [0,1]: 1 = gathered. Rewrites positions, vertex tone and normals.
  const update=e=>{
    // Release the two centre piers early in the stroke. The inner
    // glider parks beside the switch plate, the outer one keeps its path.
    const blend=Math.min(1,e*2);
    const offset=(park-anchor)*blend*blend*(3-2*blend);
    const w=closed+(open-closed)*e-dir*offset,lam=w/pleats,amp=amplitudeFor(fold/lam)*lam;
    for(let j=0;j<J;j++){
      const y=rows[j];
      for(let i=0;i<W;i++){
        const p=j*W+i,f=phase[i]+shift[p],s1=Math.sin(f),ripple=Math.sin(2*f+1.3+xs[i]*3);
        const dz=amp*mod[p]*(s1+.135*ripple*Math.min(1,(y1-y)/.11))+bow[p],s=sOf(i),swing=(y1-y)/H;
        // Weighted hem hangs just above the floor. The gather at the track is fixed.
        pos[p*3]=anchor+offset+dir*(w*s+.019*s*swing*swing*(.5+.5*Math.sin(seed+y*3))*e);
        pos[p*3+1]=y+.006*(1-Math.cos(f))*(swing**9);
        pos[p*3+2]=z+dz;
        // Shallow self occlusion between folds, stronger in the compressed stacks.
        const ao=(.85+.17*s1+.055*ripple)*(1-.19*e*(1-s1)*.5);
        col[p*3]=col[p*3+1]=col[p*3+2]=ao;
      }
    }
    // The light probes can cache a box on the gathered fabric. Picking
    // must use the current drape as it travels or billows.
    geo.attributes.position.needsUpdate=true;geo.attributes.color.needsUpdate=true;
    geo.computeVertexNormals();geo.computeBoundingSphere();
    if(geo.boundingBox)geo.computeBoundingBox();
  };
  // Keep the heading attached to the gliders. The lower rows follow one
  // another with a phase lag. Always start from the undisturbed folds.
  const rest=new Float32Array(pos.length);
  let deflected=false;
  function breeze(time,amount){
    if(!amount&&!deflected)return;
    if(!deflected)rest.set(pos);
    deflected=!!amount;
    for(let j=0;j<J;j++){
      const d=(y1-rows[j])/H,weight=amount*d*d;
      const gust=1+.38*Math.sin(time*1.35-2.1*d+seed)+.16*Math.sin(time*2.7-d);
      for(let i=0;i<W;i++){
        const p=3*(j*W+i);
        const phase=time*1.8-2.8*d-rest[p]*3;
        const dz=weight*(.042*gust+.012*Math.sin(phase));
        pos[p]=rest[p]+.013*weight*Math.cos(phase);
        pos[p+1]=rest[p+1]+dz*dz/(2*H);
        pos[p+2]=rest[p+2]+dz;
      }
    }
    geo.attributes.position.needsUpdate=true;
    geo.computeVertexNormals();geo.computeBoundingSphere();
    if(geo.boundingBox)geo.computeBoundingBox();
  }
  return {geo,breeze,update:e=>{update(e);deflected=false;},hangers:hangers.map(i=>(J-1)*W+i)};
}

export function createCurtain(THREE,{name,material,z,y0,y1,panels,pitch=.095,depth=.027,segments=12,seed=19,t=1}){
  const heading=y1-.024;
  const built=panels.map((p,k)=>buildPanel(THREE,p,{z,y0,y1:heading,pitch,depth,segments,seed:seed+k*13}));
  const curtain={name,t,goal:t,meshes:[]};
  for(const [k,b] of built.entries()){
    const mesh=new THREE.Mesh(b.geo,material);
    mesh.name=`${name} ${k+1}`;mesh.userData.curtain=curtain;mesh.receiveShadow=true;mesh.castShadow=false;
    curtain.meshes.push(mesh);
  }
  const ends=panels.flatMap(p=>[p.anchor,p.anchor+p.dir*p.closed]);
  const left=Math.min(...ends),right=Math.max(...ends),length=right-left;
  const aluminium=new THREE.MeshStandardMaterial({color:'#e4ded1',metalness:.27,roughness:.48});
  const section=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z);
  // U-channel with inward returns, recessed under the edge of the ceiling.
  const rail=[section(length,.006,.029,0,0,0)];
  for(const s of [-1,1]){
    rail.push(section(length,.010,.003,0,-.008,s*.013),
      section(length,.002,.008,0,-.014,s*.0105),
      section(.015,.015,.029,s*(length/2-.0075),-.004,0));
  }
  const track=new THREE.Mesh(mergeGeometries(rail),aluminium);
  track.position.set((left+right)/2,y1+.001,z);
  const clip=mergeGeometries([section(.012,.005,.017,0,.014,0),
    section(.004,.012,.004,0,.006,0),section(.009,.014,.003,0,-.004,0)]);
  const clips=new THREE.InstancedMesh(clip,aluminium,built.reduce((n,b)=>n+b.hangers.length,0));
  clips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  track.name=name+' · carril';clips.name=name+' · patines';
  for(const mesh of [track,clips]){mesh.userData.curtain=curtain;curtain.meshes.push(mesh);}
  const transform=new THREE.Matrix4();
  curtain.set=v=>{
    curtain.t=v;const e=v*v*(3-2*v);
    let count=0;
    for(const b of built){
      b.update(e);
      const points=b.geo.attributes.position;
      for(const i of b.hangers)clips.setMatrixAt(count++,transform.makeTranslation(points.getX(i),heading,z));
    }
    clips.instanceMatrix.needsUpdate=true;clips.computeBoundingSphere();
  };
  curtain.breeze=(time,windAt)=>{
    for(const [i,p] of panels.entries()){
      const x=p.anchor+p.dir*(p.closed+(p.open-p.closed)*curtain.t)*.65;
      built[i].breeze(time,windAt(x)*(1-.55*curtain.t));
    }
  };
  curtain.set(t);
  return curtain;
}

// Carry the weave with the bottom rail. Each opening contributes sky only
// above the sill and below its own exterior shutter, including paired windows.
function screenCloth(material,width,windows){
  const n=v=>v.toFixed(5);
  const patches=windows.map(({x0,x1,sill,head,index})=>`
    {
      float lift=rollerLift[${index}];
      float low=${n(sill+.07)};
      float high=${n(sill-.02)}+${n(head-sill-.061)}*smoothstep(0.,1.,lift);
      float dx=min(lpWorld.x-${n(x0+.085)},${n(x1-.085)}-lpWorld.x);
      float dy=min(lpWorld.y-low,high-lpWorld.y);
      float open=smoothstep(.0,.13,high-low);
      float sky=smoothstep(-.16,.19,dx)*smoothstep(-.16,.17,dy);
      float direct=smoothstep(-.05,.05,dx)*smoothstep(-.05,.05,dy);
      aperture+=open*(.76*sky+.24*direct);
    }`).join('\n');
  material.customProgramCacheKey=()=> 'roller-screen-'+width+'-'+windows.map(w=>w.index).join('-');
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 screenST;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nscreenST=uv;');
    shader.fragmentShader='varying vec2 screenST; uniform float skyScale;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        float aperture=0.;
        ${patches}
        // Cream screen fabric. Average pitches smaller than the pixel
        // footprint, preserving thicker slubs even a few metres away.
        float side=min(screenST.x,${n(width)}-screenST.x);
        float hem=1.-smoothstep(.019,.022,-screenST.y);
        float edge=max(hem,1.-smoothstep(.007,.009,side));
        vec2 st=screenST*vec2(640.,585.);
        st+=.025*sin(st.yx*.073);
        vec2 threads=cos(st*6.2831853)*(1.-smoothstep(vec2(.12),vec2(.58),fwidth(st)));
        float slub=cos(113.*screenST.x+sin(41.*screenST.x)+.8*screenST.y);
        float weave=.075*(threads.x+threads.y)+.015*slub+.009*sin(370.*screenST.y);
        float seam=1.-smoothstep(.00035,.00070+fwidth(screenST.y),abs(screenST.y+.0175));
        float stitch=seam*(.6+.4*cos(1820.*screenST.x)*(1.-smoothstep(.0006,.002,fwidth(screenST.x))));
        float trans=clamp(aperture,0.,1.)*(1.-circuitNight)*skyScale;
        float gradient=mix(.76,1.,smoothstep(.7,2.38,lpWorld.y));
        vec3 through=mix(vec3(.87,.923,1.),vec3(1.,.817,.61),golden);
        outgoingLight+=through*trans*gradient*(1.16+.42*golden)*(1.-.53*edge);
        outgoingLight*=(1.+weave-.085*edge-.14*stitch);
        #include <opaque_fragment>`);
  };
}

// Electric roller blind (L01): a cassette under the ceiling, the fabric and a weighted
// bottom bar. t = 1 rolled up (open), 0 down to `bottom`. Same interface as a curtain
// ({name,t,goal,meshes,set}): E raises and lowers it.
//
//   createBlind(THREE,{name,fabric,metal,x0,x1,z,top,bottom,t})
//
// x0..x1 along the window wall at depth z (the fabric plane), the cassette's top at
// `top`. The fabric's UVs are in metres (u along x, v up from the bar, negative above it).
export function createBlind(THREE,{name,fabric,metal,x0,x1,z,top,bottom,t=1,shutters=[],daylight=()=>{}}){
  const W=x1-x0,CASE=.085,roll=top-CASE+.012,blind={name,t,goal:t,meshes:[]};
  // Constant-section aluminium extrusions. The cap reveal and roller slot
  // share each extrusion's geometry and material, including when it moves.
  const trim=metal.clone();trim.vertexColors=true;
  const hardware=(width,height,depth,r,slot)=>{
    const pieces=[];
    const piece=(w,h,d,rad,x,y,z,tone)=>{
      const shape=new THREE.Shape(),a=d/2-rad,b=h/2-rad;
      shape.moveTo(-a,b+rad);shape.lineTo(a,b+rad);
      shape.quadraticCurveTo(a+rad,b+rad,a+rad,b);shape.lineTo(a+rad,-b);
      shape.quadraticCurveTo(a+rad,-b-rad,a,-b-rad);shape.lineTo(-a,-b-rad);
      shape.quadraticCurveTo(-a-rad,-b-rad,-a-rad,-b);shape.lineTo(-a-rad,b);
      shape.quadraticCurveTo(-a-rad,b+rad,-a,b+rad);
      const g=new THREE.ExtrudeGeometry(shape,{depth:w,bevelEnabled:false,curveSegments:4});
      g.rotateY(Math.PI/2);g.translate(x-w/2,y,z);
      g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(tone),3));
      pieces.push(g);
    };
    piece(width-.012,height,depth,r,0,0,0,1);
    for(const s of [-1,1]){
      piece(.002,height-.001,depth-.001,r,s*(width/2-.005),0,0,.18);
      piece(.004,height,depth,r,s*(width/2-.002),0,0,.84);
    }
    if(slot)piece(width-.020,.001,.012,.0003,0,-height/2,-.01,.12);
    else piece(width-.016,.002,.001,.0004,0,height*.23,depth/2,.67);
    return new THREE.Mesh(mergeGeometries(pieces),trim);
  };
  const cassette=hardware(W+.03,CASE,CASE,.015,true);
  cassette.position.set((x0+x1)/2,top-CASE/2,z+.01);
  const bar=hardware(W-.01,.03,.018,.006,false);
  // Keep the side bindings and weighted lower hem attached to the fabric as
  // it winds onto the shaft. A little slack between the two stiff profiles.
  const xs=[0,.003,.008,.012];
  for(let i=1;i<32;i++)xs.push(W*i/32);
  xs.push(W-.012,W-.008,W-.003,W);
  const nx=xs.length,ny=14,geo=new THREE.BufferGeometry(),indices=[];
  const pos=new THREE.BufferAttribute(new Float32Array(nx*ny*3),3);
  const uv=new THREE.BufferAttribute(new Float32Array(nx*ny*2),2);
  const color=new THREE.BufferAttribute(new Float32Array(nx*ny*3),3);
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
    const k=j*nx+i,x=xs[i],edge=Math.min(x,W-x);
    const c=(edge<.009?.83:1)*(j===ny-2?.79:j===ny-1?.89:1);
    color.setXYZ(k,c,c,c);
    if(i+1<nx&&j+1<ny)indices.push(k,k+nx,k+1,k+1,k+nx,k+nx+1);
  }
  geo.setAttribute('position',pos);geo.setAttribute('uv',uv);geo.setAttribute('color',color);geo.setIndex(indices);
  const textile=fabric.clone();textile.vertexColors=true;
  if(shutters.length){
    const windows=shutters.map((s,index)=>({...s,index})).filter(s=>s.x1>x0&&s.x0<x1&&Math.abs(z-s.z)<.45);
    screenCloth(textile,W,windows);
  }
  const cloth=new THREE.Mesh(geo,textile);
  for(const [k,m] of [cassette,cloth,bar].entries()){m.name=`${name} ${['cajón','tejido','contrapeso'][k]}`;m.userData.curtain=blind;blind.meshes.push(m);}
  blind.set=v=>{
    blind.t=v;const e=v*v*(3-2*v),y=bottom+(roll-.03-bottom)*e;
    // 0.90 m sill and 2.40 m head in all four E01–E03 windows.
    // Once the bar passes the sill the covered area stays constant.
    daylight(.43+.57*Math.min(1,Math.max(0,(y-.90)/1.50)));
    const drop=roll-y;
    for(let j=0;j<ny;j++){
      const d=j===ny-1?drop:(drop-.009)*j/(ny-2);
      const fullness=Math.sin(Math.PI*d/drop)*Math.min(1,drop/.45);
      for(let i=0;i<nx;i++){
        const k=j*nx+i,x=xs[i];
        const bend=fullness*(.003*Math.sin(7*x+x0)+.0018*Math.cos(21*x)+.004);
        pos.setXYZ(k,x0+x,roll-d,z+bend);uv.setXY(k,x,d-drop);
      }
    }
    pos.needsUpdate=uv.needsUpdate=true;geo.computeVertexNormals();geo.computeBoundingSphere();
    if(geo.boundingBox)geo.computeBoundingBox();
    cloth.visible=drop>.004;bar.position.set((x0+x1)/2,y-.015,z+.004);
  };
  blind.set(t);
  return blind;
}
