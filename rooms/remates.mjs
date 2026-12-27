// Additional geometry on the export, in metres. Batch by finish and preserve
// frontId so the existing picker and pivot can lift individual cabinet parts.
import * as T from '../assets/three.module.js';
import {CORNERS,GLAZED,THICKNESS,setback,glassFront,glassBack} from '../armarios.mjs?v=382b5a6f13';
import schedule from '../datos/perfiles.json?v=f25ea63806' with {type:'json'};

const graphite='#302e2a',black='#161513',champagne='#c5aa87',ivory='#e9e4da',silver='#a7a29b';
const frame=(x,y,z,angle=0)=>new T.Matrix4().makeRotationY(angle).setPosition(x,y,z);
const wall=({at:[x,z],normal:[a,b],y})=>frame(x,y,z,Math.atan2(a,b));
const block=(w,h,d)=>new T.BoxGeometry(w,h,d);
const disc=(r,d,n=20)=>new T.CylinderGeometry(r,r,d,n).rotateX(Math.PI/2);
function rounded(w,h,d,r){
  const x=w/2,y=h/2,b=Math.min(.00065,d*.22,r*.35);
  const s=new T.Shape();
  s.moveTo(x-r,y-b);s.lineTo(-x+r,y-b);s.quadraticCurveTo(-x+b,y-b,-x+b,y-r);
  s.lineTo(-x+b,-y+r);s.quadraticCurveTo(-x+b,-y+b,-x+r,-y+b);
  s.lineTo(x-r,-y+b);s.quadraticCurveTo(x-b,-y+b,x-b,-y+r);
  s.lineTo(x-b,y-r);s.quadraticCurveTo(x-b,y-b,x-r,y-b);
  return new T.ExtrudeGeometry(s,{depth:d-2*b,bevelThickness:b,bevelSize:b,bevelSegments:2,curveSegments:4}).translate(0,0,b-d/2);
}

class Batch {
  pos=[];norm=[];rgb=[];ids=[];indices=[];
  at(matrix,id=-1){
    this.matrix=matrix;this.id=id;
    return (g,tint,x=0,y=0,z=0)=>this.put(g,tint,x,y,z);
  }
  put(g,tint,x,y,z){
    const base=this.ids.length,c=new T.Color(tint);
    g.translate(x,y,z).applyMatrix4(this.matrix);
    const {position,normal}=g.attributes;
    for(let i=0;i<position.count;i++){
      this.pos.push(position.getX(i),position.getY(i),position.getZ(i));
      this.norm.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      this.rgb.push(c.r,c.g,c.b);this.ids.push(this.id);
    }
    for(let i=0;i<(g.index?.count??position.count);i++)this.indices.push(base+(g.index?g.index.getX(i):i));
  }
  finish(ctx,name,roughness,metalness,front=false){
    if(!this.pos.length)return;
    const g=new T.BufferGeometry();
    for(const [key,values] of [['position',this.pos],['normal',this.norm],['color',this.rgb]])
      g.setAttribute(key,new T.Float32BufferAttribute(values,3));
    if(front)g.setAttribute('frontId',new T.Float32BufferAttribute(this.ids,1));
    g.setIndex(this.indices);g.computeBoundingSphere();
    const m=new T.Mesh(g,new T.MeshStandardMaterial({roughness,metalness,vertexColors:true}));
    m.name=name;m.userData.detail=true;m.receiveShadow=true;
    ctx.group.add(m);ctx.lightRuntimeObject(m);
    if(front)ctx.staticMeshes.push(m);
    return m;
  }
}

// Profiles run from the outer wall around the lip to the inside of the
// reflector. Keep the centre open to the original switchable LED diffuser.
function lamps(ctx){
  const batch=new Batch();
  const turn=rows=>new T.LatheGeometry(rows.map(([r,y])=>new T.Vector2(r/1000,-y/1000)).reverse(),32);
  function optic(x,y,z,r,spot=false){
    const put=batch.at(frame(x,y,z)),hole=spot?22:r*.64;
    const ring=(points,color)=>put(turn(points),color);
    ring([[r+.5,1],[r+.5,6.6],[r,7.3],[r-1.6,7.6],[hole+1.6,7.6],[hole,7.1]],spot?graphite:'#9e805e');
    ring([[hole+1,7.5],[hole+.5,11],[hole-.4,11.4],[hole-1,11.4],[hole-1,10]],black);
    ring([[hole-1,10.8],[hole-2,10.7],[hole-4,9.2],[hole-5,8.35]],'#b8a892');
    if(r===45)ring([[20.7,8.3],[20.7,9.35],[20.1,9.8],[19,9.8],[18.7,9]],champagne);
    if(spot){
      // BlackFoster rail: knuckle, side pins, retaining band and lens hood.
      put(block(.019,.024,.038),graphite,0,.097,0);
      for(const sign of [-1,1]){
        put(disc(.007,.003),black,0,.098,sign*.0195);
        put(disc(.004,.003),silver,0,.098,sign*.020);
      }
      ring([[30.2,-85],[30.8,-84],[30.8,-81],[30.2,-80]],'#494744');
      ring([[30.3,-4],[30.6,-3.6],[30.6,-2],[30,-1.7]],'#59544c');
    }
  }
  for(const p of schedule.points)optic(...p);
  for(const [x,z,y] of ctx.data.terraceLights.points)optic(x,y,z,45);
  for(const [x,y,z] of schedule.spots)optic(x,y-.113,z,30,true);
  for(const [[ax,az],[bx,bz]] of schedule.tracks){
    const h=schedule.spots.find(([x,,z])=>ax===bx?x===ax:z===az)[1];
    const put=batch.at(frame((ax+bx)/2,h,(az+bz)/2,ax===bx?Math.PI/2:0)),length=Math.hypot(ax-bx,az-bz);
    for(const side of [-1,1]){
      put(block(length,.006,.003),graphite,0,-.006,side*.0225);
      put(block(length,.001,.0016),'#796950',0,-.0048,side*.016);
      put(block(.004,.006,.045),graphite,side*(length/2-.002),-.006,0);
    }
  }
  for(const s of ctx.data.wallLights.filter(s=>s.y===1.8)){
    const put=batch.at(wall(s));
    put(rounded(.112,.044,.005,.0025),ivory,0,.009,.007);
    put(block(.098,.002,.006),champagne,0,-.013,.008);
    for(const side of [-1,1])put(block(.009,.015,.006),ivory,side*.0505,-.021,.006);
  }
  batch.finish(ctx,'Ópticas · F05',.34,.42);
}

function vents(ctx){
  const batch=new Batch();
  for(const g of ctx.data.installations.grilles){
    const [ax,az]=g.a,[bx,bz]=g.b,len=g.length||(g.kind==='supply'?.89:.5);
    const yaw=g.normal?Math.atan2(...g.normal):Math.atan2(az-bz,bx-ax);
    const plane=frame((ax+bx)/2,g.y,(az+bz)/2,yaw);
    // D02 locates the riser by its axis. Its finished face is 7.5 mm closer.
    if(g.where==='riser')plane.multiply(new T.Matrix4().makeTranslation(0,0,.0075));
    if(g.where==='ceiling')plane.multiply(new T.Matrix4().makeRotationX(Math.PI/2));
    const put=batch.at(plane);
    put(block(len-.008,.092,.002),black,0,0,.0013);
    for(const side of [-1,1]){
      put(block(len,.007,.008),ivory,0,side*.0465,.004);
      put(block(.009,.086,.008),ivory,side*(len/2-.0045),0,.004);
      put(block(.003,.084,.004),'#69645a',side*len*.25,0,.0045);
    }
    const n=g.kind==='supply'?5:8;
    for(let i=0;i<n;i++){
      const tilt=(g.kind==='supply'?1:-1)*.52,y=(i-(n-1)/2)*.086/n;
      put(block(len-.018,.004,.006).rotateX(tilt),ivory,0,y,.006);
      put(block(len-.018,.001,.001),'#c5bcae',0,y-.001,.00945);
    }
  }
  for(const [x,z,y] of ctx.data.installations.fans){
    const put=batch.at(frame(x,y,z).multiply(new T.Matrix4().makeRotationX(Math.PI/2)));
    put(disc(.046,.004,40),ivory,0,0,.016);
    put(new T.TorusGeometry(.056,.0013,6,40),silver,0,0,.012);
  }
  batch.finish(ctx,'Difusores lineales · F03 y F04',.46,.16);
}

// Printed line art under smoked glass. These are illustrative standby screens.
function display(entry){
  const c=document.createElement('canvas');c.width=512;c.height=entry?356:512;
  const p=c.getContext('2d',{willReadFrequently:true}),h=c.height;
  const glass=p.createLinearGradient(0,0,420,h);
  glass.addColorStop(0,'#383d40');glass.addColorStop(.55,'#1b2024');glass.addColorStop(1,'#101417');
  p.fillStyle=glass;p.fillRect(0,0,512,h);
  p.textAlign='center';p.fillStyle='#eee6d4';p.strokeStyle='#cbb897';p.lineWidth=5;p.lineCap='round';
  function arc(x,y,r,a,b){p.beginPath();p.arc(x,y,r,a,b);p.stroke();}
  if(entry){
    p.beginPath();p.moveTo(201,143);p.lineTo(256,96);p.lineTo(311,143);p.moveTo(215,138);
    p.lineTo(215,192);p.lineTo(297,192);p.lineTo(297,138);p.moveTo(252,192);p.lineTo(252,158);p.lineTo(270,158);p.lineTo(270,192);p.stroke();
    p.font='500 27px sans-serif';p.fillText('P O R T A L',256,254);
  }else{
    arc(256,239,177,.79*Math.PI,2.21*Math.PI);
    p.strokeStyle='#879595';arc(256,239,177,1.8*Math.PI,2.21*Math.PI);
    p.font='300 130px sans-serif';p.fillText('22°',267,273);
    p.font='500 26px sans-serif';p.fillText('A U T O',256,335);
    p.font='42px sans-serif';p.fillText('−',108,455);p.fillText('+',404,455);
    p.strokeStyle='#fff5df';arc(256,438,15,-1.1,4.24);p.fillRect(254,414,4,22);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.MeshStandardMaterial({map,emissiveMap:map,emissive:'#ffffff',emissiveIntensity:.46,roughness:.19,metalness:.15});
}

function controls(ctx){
  const batch=new Batch(),screens=[display(false),display(true)],inst=ctx.data.installations;
  for(const s of [...inst.thermostats,...inst.devices.filter(d=>d.name==='videoportero')]){
    const entry=!!s.name,w=s.w||.09,h=s.h||.09,depth=entry?.02:.016;
    const plane=wall(s),put=batch.at(plane),cy=entry?.025:0,sw=entry?.109:.078,sh=entry?.076:.078;
    put(rounded(w-.006,h-.006,.005,.005),graphite,0,0,.0025);
    put(rounded(w,h,depth-.003,.006),champagne,0,0,(depth+.003)/2);
    put(rounded(w-.002,h-.002,.002,.005),entry?ivory:graphite,0,0,depth+.0008);
    put(rounded(sw+.005,sh+.005,.002,.003),black,0,cy,depth+.002);
    const m=new T.Mesh(new T.PlaneGeometry(sw,sh),screens[+entry]);
    m.position.set(0,cy,depth+.00315);m.applyMatrix4(plane);m.name=entry?'Videoportero · reposo':'Climatización · reposo';
    m.userData.detail=true;ctx.group.add(m);ctx.lightRuntimeObject(m);
    if(entry){
      for(let i=-6;i<=6;i++)put(rounded(.0018,.009,.001,.0008),graphite,i*.004,.08,depth+.0018);
      for(let i=-1;i<=1;i++)put(disc(.009,.002),champagne,i*.032,-.045,depth+.002);
      put(disc(.004,.0008),graphite,-.032,-.045,depth+.0032);
      put(disc(.003,.0009),ivory,-.032,-.045,depth+.0037);
      put(block(.009,.001,.001),graphite,0,-.045,depth+.0032);
      put(block(.001,.009,.001),graphite,0,-.045,depth+.0032);
      put(block(.009,.001,.001),graphite,.032,-.045,depth+.0032);
      for(let i=-2;i<=2;i++)put(disc(.0008,.001,10),graphite,i*.003,-.084,depth+.002);
    }
  }
  for(const s of inst.devices.filter(d=>d.name==='zumbador')){
    const put=batch.at(wall(s));
    put(rounded(.081,.081,.013,.004),ivory,0,0,.007);
    for(let i=-5;i<=5;i++){
      const len=2*Math.sqrt(.027**2-(i*.0046)**2);
      put(rounded(len,.0016,.001,.00075),'#786c5e',0,i*.0046,.0136);
    }
  }
  batch.finish(ctx,'Mandos · vidrio y cava',.34,.22);
}

export function remates(ctx){
  lamps(ctx);vents(ctx);controls(ctx);skirting(ctx);
}

// H02 lists the front edges in run order. Adjacent runs can end on
// opposite sides of a 12 mm board. Intersect the actual planes at each
// depth of the moulding, including oblique corners in the laundry.
export function skirtingRun(boards,i){
  const [x,z,bx,bz,nx,nz]=boards[i],cx=(x+bx)/2,cz=(z+bz)/2;
  const length=Math.hypot(bx-x,bz-z),yaw=Math.atan2(nx,nz);
  const ux=Math.sin(yaw),uz=Math.cos(yaw);
  const forward=(bx-x)*uz-(bz-z)*ux>0;
  const cut=(side,neighbor,point)=>{
    const square={joined:false,at:()=>side*length/2};
    if(!neighbor)return square;
    const [a,b,c,d,ax,az]=neighbor;
    const end=point===0?[c,d]:[a,b];
    const other=Math.atan2(ax,az),vx=Math.sin(other),vz=Math.cos(other);
    const dot=ux*vx+uz*vz,cross=uz*vx-ux*vz;
    if(Math.abs(dot)>.15||Math.hypot(boards[i][point]-end[0],boards[i][point+1]-end[1])>.018)return square;
    const dist=(end[0]-cx)*vx+(end[1]-cz)*vz;
    return {joined:true,at:depth=>(dist+depth*(1-dot))/cross};
  };
  const start=cut(forward?-1:1,boards[i-1],0),end=cut(forward?1:-1,boards[i+1],2);
  return {length,plane:frame(cx,0,cz,yaw),start,end,left:forward?start:end,right:forward?end:start};
}

// Keep the baked board untouched. Only the added round, top edge and
// grout need a mitre. Discard coincident end caps at each shared cut.
function skirting(ctx){
  const batch=new Batch();
  for(let i=0;i<schedule.boards.length;i++){
    const {length,plane,left,right}=skirtingRun(schedule.boards,i),put=batch.at(plane);
    const trim=(g,tint,y,z)=>{
      g.translate(0,y,z);
      const p=g.attributes.position,keep=[],ix=g.index.array;
      for(let j=0;j<ix.length;j+=3){
        const a=ix[j],b=ix[j+1],c=ix[j+2],x=p.getX(a);
        if(x===p.getX(b)&&x===p.getX(c)&&(x<0?left:right).joined)continue;
        keep.push(a,b,c);
      }
      for(let j=0;j<p.count;j++)p.setX(j,(p.getX(j)<0?left:right).at(p.getZ(j)));
      g.setIndex(keep);put(g,tint);
    };
    trim(block(length,.002,.0016),'#766d60',.0013,.0005);
    trim(block(length,.0016,.011),'#e7e1d7',.08065,-.0052);
    trim(new T.CylinderGeometry(.0017,.0017,length,8).rotateZ(Math.PI/2),'#ede7dd',.0798,-.00015);
    trim(block(length,.002,.0015),'#887f73',.081,-.0109);
    for(const [side,cut] of [[-1,left],[1,right]])if(!cut.joined)
      put(block(.0011,.076,.001),'#c4baaa',side*(length/2-.00065),.040,.00025);
  }
  batch.finish(ctx,'Rodapié · remate y junta H02',.65,0);
  // A 5 mm flush champagne insert on the actual H01 porcelain / oak
  // boundaries. The two P8/P9 transitions follow the central block variant.
  // H01 rev05 (menu group «suelo») moves the bedrooms' hall to porcelain, so its
  // inserts sit at the doors of the play room and of the girls' room instead.
  const strip=new Batch(),suite=new Batch(),rev05=new Batch();
  for(const [x,z,span,yaw] of [[15.008,-4.24,.748,Math.PI/2],[16.774,-4.24,.748,Math.PI/2],
    [1.123,-5.896,.799,0],[4.084,-5.896,.799,0]]){
    const put=(z===-5.896?suite:strip).at(frame(x,0,z,yaw));
    put(block(span,.001,.006),'#695b4a',0,.0001,0);
    put(block(span,.001,.0046),champagne,0,.00044,0);
  }
  for(const [x,z,span,yaw] of [[15.002,-5.245,.748,Math.PI/2],[16.222,-5.650,.748,0]]){
    const put=rev05.at(frame(x,0,z,yaw));
    put(block(span,.001,.006),'#695b4a',0,.0001,0);
    put(block(span,.001,.0046),champagne,0,.00044,0);
  }
  suite.finish(ctx,'Umbrales P8 y P9',.36,.5);
  strip.finish(ctx,'Transiciones de pavimento · H01',.36,.5).userData.suelo='actual';
  const proposed=rev05.finish(ctx,'Transiciones de pavimento · H01 rev05',.36,.5);
  proposed.userData.suelo='bilbao';proposed.visible=false;   // floorTransitions (app.js)
}

// Read the living, indexed triangles after room-specific replacements.
// The pull centres and drawer widths then agree even on asymmetric fronts.
export function joinery(ctx){
  const batch=new Batch(),bounds=new Map(),pulls=new Map();
  const v=new T.Vector3(),specs=ctx.data.fronts;
  for(const mesh of ctx.staticMeshes){
    const ex=mesh.userData.exported,g=mesh.geometry,ids=g?.attributes.frontId;
    if(!ids||ex?.layer!=='fronts')continue;
    const p=g.attributes.position,keep=[],n=g.index?.count??p.count;
    const pullIDs=ex.material==='bronze'?new Set(ctx.data.meshes[ex.sourceIndex].frontRanges
      .filter(([,,count])=>count===108).map(([id])=>id)):null;
    let removed=false;
    for(let i=0;i<n;i+=3){
      const a=g.index?g.index.getX(i):i,id=ids.getX(a),f=specs[id];
      // The three bronze blocks are the grip and its two posts. Leave the
      // five-piece glass doors intact, including their integrated handles.
      const grip=pullIDs?.has(id);
      if(grip)removed=true;
      for(let j=0;j<3;j++){
        const k=g.index?g.index.getX(i+j):i+j;
        if(!grip)keep.push(k);
        if(!f||(!grip&&f.kind!=='drawer'))continue;
        const boxes=grip?pulls:bounds;
        if(!boxes.has(id))boxes.set(id,new T.Box3());
        boxes.get(id).expandByPoint(v.fromBufferAttribute(p,k));
      }
    }
    if(removed)g.setIndex(keep);
  }
  // Fixed bronze posts occupy the two original intersections. A frontId
  // of -1 keeps them in the existing hardware batch when the doors turn.
  for(const [side,shoe] of CORNERS){
    const a=specs[side],b=specs[shoe];
    if(!a||!b)continue;
    const [x,z]=a.pivot,h=a.y[1]-a.y[0];
    const put=batch.at(frame(x+a.out[0]*THICKNESS/2,a.y[0]+h/2,z+b.out[1]*THICKNESS/2));
    put(block(THICKNESS,h,THICKNESS),'#85674a');
  }
  for(const [id,b] of pulls){
    const f=specs[id],c=b.getCenter(new T.Vector3()),horizontal=f.kind==='drawer';
    const plane=frame(c.x,c.y,c.z,Math.atan2(...f.out));
    if(horizontal)plane.multiply(new T.Matrix4().makeRotationZ(Math.PI/2));
    const put=batch.at(plane,id);
    put(rounded(.012,.15,.012,.003),'#a17a54',0,0,.009);
    for(const y of [-.065,.065]){
      if(GLAZED.includes(id)){
        // The stems used to end at the old oak face, 7.6 mm clear of
        // the pane. Seat both washers against the actual recessed glass.
        const depth=(c.x-f.pivot[0])*f.out[0]+(c.z-f.pivot[1])*f.out[1];
        const front=glassFront-depth,back=glassBack-depth;
        put(disc(.008,.0008),graphite,0,y,front+.0004);
        const ring=(profile,tint)=>put(new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),20)
          .rotateX(Math.PI/2),tint,0,y,0);
        ring([[.0072,front+.0008],[.0072,front+.0023],[.0062,front+.0031],
          [.0062,-.012],[.0058,-.0114],[.0048,-.0114]],'#b78d61');
        put(disc(.008,.0008),graphite,0,y,back-.0004);
        ring([[0,back-.004],[.006,back-.004],[.0072,back-.0033],
          [.0072,back-.0008]],'#937250');
      }else{
        put(disc(.007,.002),graphite,0,y,-.014);
        put(disc(.0065,.003),'#c29c72',0,y,-.0125);
      }
      put(disc(.005,.016),'#98734e',0,y,-.004);
    }
  }
  for(const f of specs){
    const [nx,nz]=f.out,[px,pz]=f.pivot;
    if(f.kind==='hinge'&&f.label==='Armario'){
      const [x,z]=f.edge,dir=Math.sign((x-px)*nz-(z-pz)*nx),h=f.y[1]-f.y[0];
      const start=dir*setback(f.id);
      const put=batch.at(frame(px+nz*start,0,pz-nx*start,Math.atan2(nx,nz)),f.id);
      const glazed=GLAZED.includes(f.id)||ctx.data.wardrobes.glass.some(({box:[a,b]})=>
        px>=a[0]-.001&&px<=b[0]+.001&&pz>=a[2]-.001&&pz<=b[2]+.001);
      const count=h>1.7?4:h>1?3:2,offset=Math.min(.115,h*.24);
      for(let k=0;k<count;k++){
        const y=f.y[0]+offset+(h-offset*2)*k/(count-1),cx=dir*(glazed?.014:.026);
        put(block(glazed?.022:.039,.053,.003),graphite,cx,y,-.001);
        put(block(.019,.032,.008),silver,cx,y,-.005);
        put(new T.CylinderGeometry(.004,.004,.042,12),'#70675a',dir*.006,y,-.004);
        for(const s of [-1,1])put(disc(.0025,.001,8),silver,cx,y+s*.021,-.003);
      }
    }else if(f.kind==='drawer'&&f.region!=='kitchen'&&bounds.has(f.id)&&f.label==='Cajón'){
      const size=bounds.get(f.id).getSize(new T.Vector3());
      const w=nx?size.z:size.x,len=Math.min(f.travel/.75-.045,(nx?size.x:size.z)-.055);
      if(w<.15||len<.08)continue;
      const put=batch.at(frame(px,f.y[0]+.039,pz,Math.atan2(nx,nz)),f.id);
      for(const sign of [-1,1]){
        const x=sign*(w/2-.003);
        put(block(.003,.026,len),'#69655f',x,0,-len/2-.027);
        put(block(.003,.015,len-.012),silver,x+.002*sign,0,-len/2-.027);
        put(block(.003,.003,len-.021),'#494944',x+.0025*sign,.003,-len/2-.027);
      }
    }
  }
  batch.finish(ctx,'Armarios · guías, bisagras y tiradores',.36,.45,true);
}
