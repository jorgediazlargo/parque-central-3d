// G02 / G04–06 and E01–03. Coordinates are local to the moving leaf or
// measured from B01's openings. Nothing here changes the collision polygons.
import {aMetros} from './motor/datos.mjs?v=297a1df945';
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';

const bronze='#967250',rubber='#302b26',black='#171514',steel='#aba59a';
const materials=new WeakMap();

// One draw per moving leaf, one for the fixed profiles. All primitives are
// indexed. Vertex tint keeps fine beads and shadow lines in the same batch.
function batch(T,group){
  const parts=[];
  function put(g,tint,x,y,z){
    const c=new T.Color(tint),n=g.attributes.position.count,colors=new Float32Array(3*n);
    for(let i=0;i<n;i++)c.toArray(colors,3*i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    g.translate(x,y,z);parts.push(g);
  }
  function box(tint,w,h,d,x,y,z){
    put(new T.BoxGeometry(w,h,d),tint,x,y,z);
  }
  function disk(tint,r,d,x,y,z,axis='z',segments=20){
    const g=new T.CylinderGeometry(r,r,d,segments);
    if(axis==='z')g.rotateX(Math.PI/2);
    if(axis==='x')g.rotateZ(Math.PI/2);
    put(g,tint,x,y,z);
  }
  function finish(name){
    if(!parts.length)return;
    if(!materials.has(T))materials.set(T,new T.MeshStandardMaterial({
      name:'Herrajes satinados',vertexColors:true,roughness:.36,metalness:.48,
    }));
    const mesh=new T.Mesh(mergeGeometries(parts),materials.get(T));
    mesh.name=name;mesh.receiveShadow=mesh.castShadow=true;group.add(mesh);return mesh;
  }
  return {box,disk,put,finish};
}

// Link M200 by Piero Lissoni for Olivari, in satin bronze, is the design
// reference. The neck turns through 90° into a gently tapered oval grip.
// Sections in mm: centre, tangent angle, radii, and roll at the end cap.
function lever(T,b,x,y,z,side,vertical=false,tint=bronze){
  const radius=vertical ? .016:.024;
  b.disk(black,radius+.0004,.0016,x,y,z+side*.0006);
  const rose=[[radius-.001,.001],[radius,.0018],[radius,.005],[radius-.0004,.0058],
    [radius-.0012,.0061],[.012,.0061],[.0115,.0058],[.011,.0058],[.0107,.008],[.009,.008]];
  const turned=new T.LatheGeometry(rose.map(([u,v])=>new T.Vector2(u,v)),36);
  b.put(turned.rotateX(side*Math.PI/2),tint,x,y,z);
  const rows=[[0,6,0,9.6,9.6,0],[0,9,0,9.6,9.6,0],[0,11,0,9,9,0],[0,29,0,9,9,0]];
  for(let i=1;i<=9;i++){
    const a=i/9*Math.PI/2;
    rows.push([16*(Math.cos(a)-1),29+16*Math.sin(a),a,9+1.6*i/9,9-.5*i/9,0]);
  }
  for(const [u,w,h,roll] of [[-45,10.6,8.5,0],[-100,9.9,8,0],[-117,9.7,7.9,0],
    [-118.4,9.1,7.3,.785],[-119,7.7,5.9,Math.PI/2]])
    rows.push([u,45,Math.PI/2,w,h,roll]);
  const pos=[],norm=[],idx=[],n=20;
  for(const [i,[cx,cz,a,w,h,roll]] of rows.entries()){
    const ca=Math.cos(a),sa=Math.sin(a),cr=Math.cos(roll),sr=Math.sin(roll);
    for(let j=0;j<n;j++){
      const t=2*Math.PI*j/n,u=Math.cos(t),v=Math.sin(t);
      pos.push((cx+w*u*ca)/1000,h*v/1000,(cz+w*u*sa)/1000);
      const len=Math.hypot(u*h,v*w),nu=u*h/len,nv=v*w/len;
      norm.push(cr*nu*ca-sr*sa,cr*nv,cr*nu*sa+sr*ca);
      if(i){
        const p=i*n+j,q=i*n+(j+1)%n;
        idx.push(p-n,q-n,p,p,q-n,q);
      }
    }
  }
  for(let i=1,k=(rows.length-1)*n;i<n-1;i++)idx.push(k,k+i,k+i+1);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  g.setAttribute('uv',new T.BufferAttribute(new Float32Array(pos.length/3*2),2));
  g.setIndex(idx);
  if(side<0)g.rotateX(Math.PI);
  if(vertical)g.rotateZ(Math.PI/2);
  b.put(g,tint,x,y,z);
}

function latch(b,width,height){
  // Plates are sunk into the door edge; only their raised lip and fixing
  // screws show when the door opens. The magnetic tongue is flush.
  for(const [edge,centres,sign] of [[0,[.25,1.10,height-.25],-1],[width,[1.03],1]]){
    const hinge=sign<0;
    for(const y of centres){
      b.box('#49423a',.003,.14,.021,edge-sign*.001,y,0);
      b.box(black,.001,.083,.013,edge+sign*.0008,y,0);
      if(hinge){
        for(const offset of [-.024,.024])b.box('#645748',.001,.028,.009,edge+sign*.0014,y+offset,0);
      }else b.box('#716250',.001,.029,.012,edge+.0014,y,0);
      for(const off of [-.057,.057]){
        b.disk(steel,.0027,.0006,edge+sign*.0007,y+off,0,'x',10);
        b.box(black,.0004,.0008,.003,edge+sign*.001,y+off,0);
      }
    }
  }
}

function pull(b,x,y,z,side,h,tint){
  // Shallow finger recess: both faces fit between the pocket walls or the
  // adjacent sliding pane, even when the two leaves are fully stacked.
  b.box(rubber,.022,h,.0016,x,y,z+side*.0007);
  for(const v of [-1,1]){
    b.box(tint,.003,h,.005,x+v*.0095,y,z+side*.0025);
    b.box(tint,.016,.009,.005,x,y+v*(h-.009)/2,z+side*.0025);
    b.box('#745b40',.0014,h-.018,.002,x+v*.0073,y,z+side*.002);
  }
}

function seal(b,tint,left,right,bottom,top,z,w,d){
  for(const x of [left+w/2,right-w/2])b.box(tint,w,top-bottom,d,x,(top+bottom)/2,z);
  for(const y of [bottom+w/2,top-w/2])b.box(tint,right-left-2*w,w,d,(left+right)/2,y,z);
}

export function mejorarHoja(T,group,door,width,height,mats){
  if(!door)return;
  const b=batch(T,group);
  if(door.frame){
    const room=door.b[0]<door.a[0]?-1:1;
    for(const s of [-1,1]){
      const tint=s===room?mats.ral9001.color:mats.facadeGold.color;
      seal(b,tint,.037,width-.037,.05,height-.05,s*.0118,.007,.01);
      seal(b,rubber,.044,width-.044,.057,height-.057,s*.009,.003,.004);
      if(door.type==='multiSlide')pull(b,width-.012,1.05,s*.0175,s,.175,tint);
      else if(s===room)lever(T,b,width-.017,1.05,s*.0175,s,true,tint);
    }
    if(door.type==='hinge')for(const y of [.18,height-.18])
      b.disk(mats.ral9001.color,.007,.08,.005,y,room*.021,'y');
  }else if(door.type==='slide'){
    const x=door.slide[0]>0 ? .06:width-.06;
    for(const s of [-1,1])pull(b,x,1.03,s*.023,s,.28,bronze);
  }else if(door.finish==='mirror'){
    for(const s of [-1,1])seal(b,rubber,.019,width-.019,.019,height-.019,s*.008,.0028,.006);
  }else if(!door.glass){
    for(const s of [-1,1])lever(T,b,width-.065,1.03,s*.023,s);
    latch(b,width,height);
  }
  b.finish('Herrajes · '+door.name);
}

// B01, matching scripts/model_source.py. The stationary frames are already
// part of house.bin. Use the same clear spans for moving leaves, stops and
// seals so no strip of open sky remains in the 4 mm operating clearance.
export function* vanosVentana(f){
  const spans=[aMetros(f.a)[0]+f.marco,...f.montantes.map(x=>aMetros([x,0])[0]+.0375),aMetros(f.b)[0]-f.marco];
  for(let i=0;i<spans.length-1;i++){
    const left=spans[i]+(i?.0375:.075)+.004;
    const right=spans[i+1]-(i+2<spans.length?.0375:.075)-.004;
    yield {left,right,hand:i?-1:1,bottom:f.antepecho+.049,top:f.dintel-.049,z:aMetros([0,f.interior])[1]};
  }
}

function windowStops(b,f){
  for(const {left,right,hand,bottom,top,z} of vanosVentana(f)){
    const a=left-.004,d=right+.004,y0=bottom-.004,y1=top+.004;
    // The rear face of the sash closes at z - 46 mm. The compression gasket
    // stays in its rebate on the fixed side when the leaf swings inwards.
    seal(b,'#463f39',a,d,y0,y1,z-.061,.018,.020);
    seal(b,rubber,a,d,y0,y1,z-.0485,.013,.005);
    seal(b,'#665b4e',a+.013,d-.013,y0+.013,y1-.013,z-.050,.004,.002);
    const edge=hand>0?d:a;
    for(const y of [bottom+.20,(bottom+top)/2,top-.20]){
      b.box('#877969',.001,.066,.021,edge-hand*.0005,y,z-.024);
      b.box(black,.0004,.026,.009,edge-hand*.0012,y,z-.024);
      for(const sign of [-1,1])b.disk(steel,.0024,.0005,edge-hand*.0012,y+sign*.024,z-.024,'x',8);
    }
    // Drain apertures on the inner sill of the fixed frame.
    for(const x of [a+.09,d-.09]){
      b.box('#29251f',.029,.0006,.005,x,y0+.0003,z-.026);
      b.box('#685f57',.029,.001,.0012,x,y0+.0005,z-.0227);
    }
  }
}

// Two rebate steps, a perimeter seal, four inner glazing beads and a
// spacer around the insulated pane. The existing dark frame stays in the wall.
// Dimensions relative to the hinge axis, 2 mm in front of the reveal.
export function perfilarVentana(T,group,width,height,hand){
  const b=batch(T,group);
  const x0=hand>0?0:-width,x1=x0+width;
  seal(b,'#463f39',x0,x1,0,height,-.026,.041,.046);
  seal(b,'#685f57',x0+.003,x1-.003,.003,height-.003,-.002,.032,.006);
  seal(b,'#26221d',x0+.006,x1-.006,.006,height-.006,.001,.002,.001);
  seal(b,'#60584e',x0+.040,x1-.040,.040,height-.040,-.009,.008,.015);
  seal(b,rubber,x0+.048,x1-.048,.048,height-.048,-.014,.004,.006);
  seal(b,rubber,x0+.041,x1-.041,.041,height-.041,-.045,.011,.008);
  seal(b,'#acaaa4',x0+.041,x1-.041,.041,height-.041,-.029,.009,.015);
  for(const y of [.12,height-.12]){
    b.disk('#584d42',.006,.082,0,y,0,'y');
    b.disk(black,.0061,.002,0,y,0,'y');
  }
  b.finish('Cerco de hoja');
  const handle=new T.Group();
  handle.position.set(hand*(width-.022),height/2,.001);
  group.add(handle);
  const grip=batch(T,handle);
  lever(T,grip,0,0,0,1,true,'#8a7057');
  grip.finish('Cremona');
  return handle;
}

function threshold(b,d,mats){
  const {a,b:end,base,top,width:w}=d.frame;
  const x0=a[0]+w,x1=end[0]-w,z=a[1],x=(x0+x1)/2;
  for(const s of [-1,1]){
    const tint=s>0?mats.ral9001.color:mats.facadeGold.color;
    seal(b,tint,x0-.021,x1+.021,base+w-.021,top-w+.021,z+s*.036,.021,.003);
    seal(b,rubber,x0-.024,x1+.024,base+w-.024,top-w+.024,z+s*.0358,.003,.002);
  }
  for(const track of d.type==='multiSlide'?[-.03,.03]:[0]){
    const depth=track+z;
    for(const y of [base+w,top-w]){
      b.box(rubber,x1-x0,.002,.013,x,y,depth);
      b.box(steel,x1-x0,.006,.004,x,y,depth);
    }
  }
}

// Glass is already 18 mm thick. Follow the three glass collision footprints
// (skip the 40 mm cap rail) to add a clamped shoe and polished panel seams.
function balustrade(b,poly){
  const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[1]),dx=Math.max(...xs)-Math.min(...xs),dz=Math.max(...zs)-Math.min(...zs);
  if(Math.abs(Math.min(dx,dz)-.018)>.001)return;
  const alongX=dx>dz,L=Math.max(dx,dz),x=Math.min(...xs)+dx/2,z=Math.min(...zs)+dz/2;
  const strip=(color,w,h,d,u,y,v)=>b.box(color,alongX?w:d,h,alongX?d:w,
    x+(alongX?u:v),y,z+(alongX?v:u));
  strip('#594431',L,.107,.051,0,.043,0);
  strip(rubber,L,.006,.029,0,.098,0);
  strip('#a78a61',L,.003,.041,0,1.133,0);
  for(const s of [-1,1]){
    strip('#9b805b',L,.008,.013,0,.096,s*.021);
    strip('#514535',L,.005,.006,0,1.099,s*.013);
  }
  const n=Math.ceil(L/1.26);
  for(let i=1;i<n;i++){
    const u=L*(i/n-.5);
    for(const s of [-1,1])strip('#64807b',.0016,.998,.0184,u+s*.002,.6,0);
    strip('#332e27',.002,.036,.0412,u,1.117,0);
  }
}

export function mejorarFachada(T,scene,data,mats,lightRuntimeObject,casa){
  const b=batch(T,scene);
  for(const f of casa.huecos)if(f.tipo==='ventana')windowStops(b,f);
  for(const d of data.doors)if(d.frame)threshold(b,d,mats);
  for(const c of data.colliders)if(c.name==='Barandilla')balustrade(b,c.poly);
  const fixed=b.finish('Carpinterías y barandilla');
  if(fixed)lightRuntimeObject(fixed);
}
