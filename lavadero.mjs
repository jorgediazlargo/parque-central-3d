// G14, C6. The parallel machines keep the exported cabinet, floor level
// and B01 collision envelopes. Fittings and hinges are visual interpretations.
import * as T from './assets/three.module.js';
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';

const PI=Math.PI, floor=.55, top=1.37, axis=floor+(top-floor)*.42;
const white=0xeeeae3, graphite=0x25282a, charcoal=0x42474a, rubber=0x656669,
  nickel=0xb6b8ba, silver=0xdad9d6;
const skin=[.35,.04],steel=[.25,.78],trim=[.23,.14],seal=[.68,.04],drum=[.36,.63,1];

// Restrict the replacement to machine geometry in C6. Retain all original
// attributes, including lightmap coordinates, on the shared buffers.
function removeProxies(meshes,units){
  for(const mesh of meshes){
    const info=mesh.userData.exported;
    if(info?.region!=='shared'||info.layer!=='shared'||!['white','ovenDisplay','ovenGlass'].includes(info.material))continue;
    const g=mesh.geometry,p=g.attributes.position,index=g.index?.array,keep=[];
    const n=index?.length??p.count;
    for(let i=0;i<n;i+=3){
      const a=index?.[i]??i,b=index?.[i+1]??i+1,c=index?.[i+2]??i+2;
      const x=(p.getX(a)+p.getX(b)+p.getX(c))/3,y=(p.getY(a)+p.getY(b)+p.getY(c))/3;
      const z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;
      if(y>floor-.001&&y<top+.001&&units.some(u=>Math.abs(x-u.x)<u.w/2+.001&&z>u.z-.02&&z<u.back+.001))continue;
      keep.push(a,b,c);
    }
    if(keep.length!==n)g.setIndex(keep);
  }
}

// One shared shader and one opaque draw per independently moving part.
// The repeating holes are filtered to their mean coverage at a distance.
function finish(){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:1});
  m.customProgramCacheKey=()=>'lavadero-c6';
  m.onBeforeCompile=s=>{
    s.vertexShader='attribute vec3 surface; varying vec3 vSurface; varying vec2 vDrum;\n'+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n vSurface=surface;vDrum=uv;');
    s.fragmentShader='varying vec3 vSurface; varying vec2 vDrum;\n'+s.fragmentShader
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor=vSurface.x;')
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        metalnessFactor=vSurface.y;
        vec2 cell=vDrum*vec2(136.,36.);
        float fp=max(fwidth(cell.x),fwidth(cell.y));
        if(vSurface.z>.5){
          cell.x+=.5*mod(floor(cell.y),2.);
          float hole=length(fract(cell)-.5);
          float aa=clamp(fp*.47,.025,.38);
          float cover=mix(smoothstep(.19-aa,.19+aa,hole),.887,smoothstep(.30,.9,fp));
          diffuseColor.rgb*=mix(.12,1.,cover);
        }`);
  };
  return m;
}

// Construct locally, +z facing the observer, with all dimensions in metres.
function machine(unit,dryer,arrays){
  const {w,x,z,back}=unit,H=top-floor,side=dryer?-1:1;
  const transform=new T.Matrix4().makeRotationY(PI).setPosition(x,0,z);
  let parts=arrays.fixed;
  function put(g,tint,material){
    const p=g.attributes.position,c=new T.Color(tint);
    const colors=new Float32Array(p.count*3),surface=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const shade=1-.70*T.MathUtils.smoothstep(-p.getZ(i),.01,.36);
      colors.set([c.r*shade,c.g*shade,c.b*shade],i*3);
      surface.set([material[0],material[1],material[2]||0],i*3);
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    g.setAttribute('surface',new T.BufferAttribute(surface,3));
    parts.push(g.applyMatrix4(transform));
  }
  const box=(cx,y,d,a,b,t,c,k=skin)=>put(new T.BoxGeometry(a,b,t).translate(cx,y,d),c,k);
  const turned=(cx,y,profile,c,k,n=56)=>{
    const g=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),n);
    put(g.rotateX(PI/2).translate(cx,y,0),c,k);
  };
  // Closed rear and returns, single-piece pressed face with an open throat.
  const depth=back-z;
  box(0,floor+H/2,-depth+.006,w-.004,H-.005,.012,white);
  for(const sign of [-1,1]){
    box(sign*(w/2-.006),floor+H/2,-depth/2,.01,H-.005,depth-.001,white);
    box(0,floor+H/2+sign*(H/2-.007),-depth/2,w-.005,.01,depth-.001,white);
  }
  const face=new T.Shape(),a=w/2-.001,b=floor+.002,h=top-.002,r=.008;
  face.moveTo(-a+r,b);face.lineTo(a-r,b);face.quadraticCurveTo(a,b,a,b+r);
  face.lineTo(a,h-r);face.quadraticCurveTo(a,h,a-r,h);face.lineTo(-a+r,h);
  face.quadraticCurveTo(-a,h,-a,h-r);face.lineTo(-a,b+r);face.quadraticCurveTo(-a,b,-a+r,b);
  const hole=new T.Path();hole.absarc(0,axis,.178,0,2*PI,true);face.holes.push(hole);
  put(new T.ShapeGeometry(face,28),white,skin);
  // Rubber bellows, a rolled steel lip and the perforated drum with lifters.
  turned(0,axis,[[.193,-.002],[.19,.002],[.185,.004],[.179,.004],[.176,-.007],
    [.17,-.017],[.166,-.012],[.158,-.011],[.152,-.019],[.151,-.035],[.157,-.051],
    [.164,-.055],[.16,-.062],[.151,-.062]],rubber,seal);
  turned(0,axis,[[.152,-.062],[.149,-.065],[.151,-.072],[.188,-.078],[.203,-.091]],nickel,steel);
  turned(0,axis,[[.203,-.091],[.203,-.435]],0xadb4b7,drum);
  turned(0,axis,[[.203,-.435],[.196,-.449],[.174,-.455],[.16,-.444],
    [.139,-.44],[.131,-.447],[.055,-.447],[.04,-.426],[0,-.426]],nickel,steel);
  for(let i=0;i<3;i++){
    const lifter=new T.CylinderGeometry(.017,.023,.31,9).scale(.98,1,1.3);
    put(lifter.rotateX(PI/2).translate(0,.202,-.263).rotateZ(i*2*PI/3).translate(0,axis,0),silver,skin);
  }
  // An unlit display, physical selector, index marks, power and start icons.
  const cy=top-.072;
  box(0,cy,.001,w-.017,.128,.002,graphite,trim);
  box(0,cy+.001,.003,w-.018,.124,.003,white);
  box(-.182,cy,.005,.146,.094,.002,rubber);
  box(-.182,cy,.006,.144,.092,.002,white);
  box(-.182,cy-.025,.008,.102,.018,.002,graphite,trim);
  box(-.182,cy-.019,.011,.106,.007,.006,silver,steel);
  turned(-.016,cy,[[.043,.004],[.042,.006],[.038,.009],[.034,.009]],graphite,trim,40);
  turned(-.016,cy,[[.035,.007],[.035,.025],[.033,.028],[.03,.028],[.029,.026],[0,.026]],nickel,steel,40);
  box(-.016,cy+.026,.028,.002,.013,.002,graphite);
  for(let j=-5;j<=5;j++){
    const tick=new T.BoxGeometry(.0018,j%2?.004:.006,.001).translate(0,.049,0);
    put(tick.rotateZ(j*.46).translate(-.016,cy,.005),charcoal,skin);
  }
  box(.16,cy,.006,.195,.079,.004,graphite,trim);
  for(let i=0;i<4;i++)box(.094+i*.031,cy-.023,.0084,.015,.0016,.0009,nickel);
  for(const s of [-1,1]){
    const bar=new T.BoxGeometry(.011,.0015,.001);
    put(bar.rotateZ(s*.54).translate(.226,cy-s*.003,.0085),silver,skin);
  }
  box(.221,cy,.0085,.0015,.013,.001,silver);
  box(0,floor+.112,.0007,w-.019,.002,.001,charcoal);
  if(dryer){
    for(let i=0;i<7;i++)box(0,floor+.027+i*.009,.001,.395,.0035,.002,charcoal,trim);
  }else{
    turned(.186,floor+.061,[[.04,0],[.04,.0015],[.038,.002]],rubber,seal,36);
    turned(.186,floor+.061,[[.038,.002],[0,.002]],white,skin,36);
    box(.186,floor+.088,.0025,.022,.003,.001,charcoal);
  }
  box(side*.203,axis,.007,.034,.084,.014,charcoal,trim);
  put(new T.CylinderGeometry(.007,.007,.087,12).translate(side*.205,axis,.019),nickel,steel);
  // A hinged rim with a pronounced finger recess opposite the pivot.
  parts=arrays.rim;
  turned(0,axis,[[.161,.007],[.195,.006],[.202,.009],[.205,.015],[.202,.024],
    [.197,.028],[.177,.029],[.167,.023],[.161,.018],[.161,.007]],graphite,trim);
  turned(0,axis,[[.205,.014],[.206,.017],[.204,.023],[.2,.027],[.196,.029],
    [.193,.029],[.193,.027]],dryer?nickel:silver,steel);
  turned(0,axis,[[.177,.027],[.175,.029],[.172,.028],[.17,.024]],nickel,steel);
  box(-side*.19,axis,.029,.015,.067,.006,charcoal,trim);
  box(-side*.196,axis,.032,.004,.066,.005,nickel,steel);
  for(const s of [-1,1])box(side*.201,axis+s*.027,.019,.016,.018,.016,silver,steel);
  const glass=new T.LatheGeometry([[.164,.017],[.158,.02],[.15,.016],[.135,-.013],
    [.127,-.021],[.108,-.023],[.067,-.018],[0,-.015]].map(p=>new T.Vector2(...p)),56);
  arrays.pane=glass.rotateX(PI/2).translate(0,axis,0).applyMatrix4(transform);
  return {pivot:[x-side*.205,z],edge:[x+side*.205,z],out:[0,-1],y:[axis-.206,axis+.206],
    kind:'hinge',angle:(dryer?88:95)*PI/180,region:'shared',t:0,goal:0,group:null};
}

// G14. The exported perpendicular leaves both extend to the carcass line.
// Split off their concealed overlap into a fixed corner return. Keep module
// widths, pulls, front planes, opening angles and the two sliding strokes.
function airer({fronts,staticMeshes},side,fixed,attach,opaque){
  const rack=fronts.list.find(f=>f.name==='Tendedero'&&f.kind==='drawer');
  if(!rack||!side)return;
  const [x,z]=rack.pivot,limit=side.pivot[0]-.020,corner=z-.020;
  const ends=[99,100,101,103];
  for(const id of [99,103])fronts.list[id].pivot=[limit+.00125,z];
  const dataCorner=side.pivot[1];
  side.pivot=[side.pivot[0],corner+.00125];
  fronts.interlock(side,...[99,100,103].map(i=>fronts.list[i]));
  for(const mesh of staticMeshes){
    const g=mesh.geometry,ids=g.attributes.frontId,material=mesh.userData.exported?.material;
    if(!ids)continue;
    if(material==='melamine'){
      const idx=g.index?.array,n=idx?.length??ids.count,keep=[];
      for(let i=0;i<n;i+=3)if(ids.getX(idx?.[i]??i)!==rack.id)
        keep.push(idx?.[i]??i,idx?.[i+1]??i+1,idx?.[i+2]??i+2);
      if(keep.length!==n)g.setIndex(keep);
    }
    if(material!=='wood'&&material!=='melamine')continue;
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const id=ids.getX(i);
      if(ends.includes(id)&&p.getX(i)>limit){
        const edge=side.pivot[0]-(material==='wood'?.00125:.00525);
        p.setX(i,p.getX(i)+limit-edge);
      }else if(id===side.id&&p.getZ(i)>corner){
        p.setZ(i,p.getZ(i)+corner-(dataCorner-.00125));
      }
    }
    p.needsUpdate=true;
  }
  const moving=[],y=(rack.y[0]+rack.y[1])/2;
  function part(parts,g,dx,dy,d,tint,material=steel){
    const n=g.attributes.position.count,c=new T.Color(tint);
    const col=new Float32Array(n*3),surface=new Float32Array(n*3);
    for(let i=0;i<n;i++){c.toArray(col,3*i);surface.set(material,i*3);}
    g.setAttribute('color',new T.BufferAttribute(col,3));
    g.setAttribute('surface',new T.BufferAttribute(surface,3));
    parts.push(g.translate(x+dx,y+dy,z+d));
  }
  part(fixed,new T.BoxGeometry(.019,2.197,.019),limit+.0105-x,1.1015-y,-.0095,0xa37e60,skin);
  const cylinder=(r,w)=>new T.CylinderGeometry(r,r,w,12).rotateZ(PI/2);
  for(const s of [-1,1]){
    // Outer slide fixed to the melamine. The carriage overlaps it by 105 mm
    // even at maximum travel and carries two small captive rollers.
    part(fixed,new T.BoxGeometry(.010,.046,.470),s*.577,0,.242,rubber,seal);
    for(const k of [-1,1])
      part(fixed,new T.BoxGeometry(.025,.004,.470),s*.569,k*.021,.242,nickel);
    part(moving,new T.BoxGeometry(.016,.033,.475),s*.550,0,.2375,nickel);
    part(moving,new T.BoxGeometry(.016,.004,.453),s*.550,.017,.238,silver);
    for(const d of [.385,.46]){
      part(moving,cylinder(.018,.012),s*.565,0,d,charcoal,seal);
      part(moving,cylinder(.006,.016),s*.563,0,d,silver);
    }
    part(moving,new T.BoxGeometry(.046,.060,.005),s*.536,0,.0025,charcoal);
    for(const h of [-.018,.018]){
      const screw=new T.CylinderGeometry(.004,.004,.003,10).rotateX(PI/2);
      part(moving,screw,s*.526,h,.006,silver);
    }
  }
  part(moving,new T.BoxGeometry(1.084,.025,.013),0,0,.466,nickel);
  for(let i=0;i<8;i++){
    const d=.040+i*.055;
    part(moving,cylinder(.0045,1.084),0,.005,d,silver);
    for(const s of [-1,1]){
      part(moving,cylinder(.009,.010),s*.537,.005,d,graphite,seal);
      part(moving,cylinder(.007,.003),s*.531,.005,d,nickel);
    }
  }
  attach(mergeGeometries(moving),opaque,'Lavadero · varillas',rack,[rack]);
  fronts.interlock(side,rack);
}

export function lavadero({scene,data,staticMeshes,fronts,lightRuntimeObject}){
  const names=['Lavadora','Secadora'];
  const units=names.map(name=>{
    const p=data.colliders.find(c=>c.name==='Lavadero C6 '+name+' cuerpo')?.poly;
    return p&&{x:(p[0][0]+p[1][0])/2,w:p[1][0]-p[0][0],z:p[0][1],back:p[2][1]};
  });
  if(!units.every(u=>u&&u.w>.55&&u.w<.59))return [];
  removeProxies(staticMeshes,units);
  const fixed=[],opaque=finish();
  const glass=new T.MeshStandardMaterial({color:0x51606a,roughness:.13,metalness:.1,
    transparent:true,opacity:.48,depthWrite:false,side:T.DoubleSide});
  glass.forceSinglePass=true;
  function attach(g,m,name,moving,behind){
    const mesh=new T.Mesh(g,m);mesh.name=name;mesh.receiveShadow=true;
    scene.add(mesh);lightRuntimeObject(mesh);fronts.detail(mesh,{moving,behind});
  }
  const doors=units.map((unit,i)=>{
    const arrays={fixed,rim:[]},name=names[i];
    const door={...machine(unit,i===1,arrays),name,label:name,id:fronts.list.length};
    fronts.list.push(door);
    attach(mergeGeometries(arrays.rim),opaque,name+' · aro',door);
    attach(arrays.pane,glass,name+' · vidrio',door);
    return door;
  });
  const side=fronts.list[107];
  if(side?.pivot?.[0]>17.5&&side.name==='Armario'){
    fronts.interlock(side,doors[1]);
    airer({fronts,staticMeshes},side,fixed,attach,opaque);
  }
  attach(mergeGeometries(fixed),opaque,'Lavadero · C6');
  return doors;
}
