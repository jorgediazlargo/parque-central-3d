// Piedra y vitrinas. Se conserva el herraje original en cada hoja.
// - Vestidor interior: the clothes wall A4 (six doors) and the shoe cabinet A6 (two) get
//   bronze-framed glass leaves like the suite's A1-A3 (proyecto.py door(glass=True):
//   2.6 cm frame, pane in the middle of the leaf), keeping their Formani pulls; the linen
//   cupboard and the heat-pump door (A5) stay oak, so what is shown is clothes and shoes.
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';
import {GLAZED,THICKNESS as T,GAP,setback,glassBack,glassFront} from './armarios.mjs?v=382b5a6f13';

export {GLAZED};
const FRAME=.026;   // proyecto.py: glass frame

// Section of the 26 mm bronze extrusion. Walk around its outside, the
// two eased edges and the thin glazing seals, meeting at mitres. A single
// closed section avoids coincident faces at each corner of the assembly.
function profile(THREE,w,h){
  // inset, depth from the cabinet, relative brightness of the next face
  const rows=[
    [0,.0007,.78],[0,T-.0009,1.24],[.00028,T-.00027,1.24],[.0009,T,1],
    [FRAME-.002,T,1.32],[FRAME-.0013,T-.00029,1.1],[FRAME-.001,T-.001,.82],
    [FRAME-.001,glassFront+.0017,.38],[FRAME+.00025,glassFront+.0017,.26],
    [FRAME+.0013,glassFront+.0005,.24],[FRAME+.0013,glassFront,.24],
    [FRAME,glassFront,.24],[FRAME,glassBack,.24],[FRAME+.0013,glassBack,.24],
    [FRAME+.0013,glassBack-.0005,.26],[FRAME-.001,glassBack-.0017,.75],
    [FRAME-.001,.0007,1.15],[FRAME-.0017,0,.92],[.0007,0,1.12]
  ];
  const pos=[],rgb=[],index=[],corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  for(let i=0;i<rows.length;i++){
    const row=rows[i],next=rows[(i+1)%rows.length],v=row[2];
    for(let j=0;j<4;j++){
      const a=pos.length/3;
      for(const [d,z] of [row,next])for(const [sx,sy] of [corners[j],corners[(j+1)%4]]){
        pos.push(sx*(w/2-d),sy*(h/2-d),z);rgb.push(v,v,v);
      }
      index.push(a,a+1,a+2,a+2,a+1,a+3);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  g.setIndex(index);g.computeVertexNormals();return g;
}

export function createVitrinas(THREE,{data,staticMeshes,scene,mats,cloneMaterial,lightObject,lighting}){
  const glazed=new Set(GLAZED);
  // Oak leaves: split out of every mesh holding front triangles (fronts.mjs frontId).
  for(const mesh of [...staticMeshes]){
    const geo=mesh.geometry,ids=geo.getAttribute('frontId');
    if(!ids||mesh.userData.front||mesh.userData.exported?.material!=='wood')continue;
    // The heat-pump door (A5) stays oak. Move just its bevel on the hinge
    // edge, leaving its lightmap UVs and the other end of the door intact.
    const oak=data.fronts[39],p=geo.attributes.position;
    if(oak?.label==='Armario'){
      const edge=oak.pivot[1],offset=setback(oak.id);
      for(let i=0;i<ids.count;i++)if(ids.getX(i)===oak.id&&p.getZ(i)>edge-.005)
        p.setZ(i,p.getZ(i)-offset);
      p.needsUpdate=true;
    }
    const index=geo.index,n=index?index.count:ids.count,keep=[];
    for(let i=0;i<n;i+=3){
      const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
      if(!glazed.has(ids.getX(a)))keep.push(a,b,c);
    }
    if(keep.length!==n)geo.setIndex(keep);
  }

  // Glass leaves, in world space, over the same span as the oak ones.
  const frames=[],panes=[];
  for(const f of data.fronts.filter(f=>glazed.has(f.id))){
    const P=new THREE.Vector3(f.pivot[0],0,f.pivot[1]),E=new THREE.Vector3(f.edge[0],0,f.edge[1]);
    const along=E.clone().sub(P),w=along.length();along.normalize();
    const out=new THREE.Vector3(f.out[0],0,f.out[1]),turn=Math.atan2(...f.out);
    const [y0,y1]=f.y,a=GAP/2+setback(f.id),b=w-GAP/2;
    const add=(list,g,depth)=>{
      const c=P.clone().addScaledVector(along,(a+b)/2).addScaledVector(out,depth);
      g.rotateY(turn).translate(c.x,(y0+y1)/2,c.z);
      g.setAttribute('frontId',new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(f.id),1));
      list.push(g);
    };
    add(frames,profile(THREE,b-a,y1-y0),0);
    add(panes,new THREE.BoxGeometry(b-a-2*FRAME,y1-y0-2*FRAME,glassFront-glassBack),T/2);
  }
  for(const [list,material,shadow] of [[frames,mats.bronze,true],[panes,mats.glass,false]]){
    const mesh=new THREE.Mesh(mergeGeometries(list),cloneMaterial(material));
    if(list===frames)mesh.material.vertexColors=true;
    mesh.name='Vitrinas vestidor interior';mesh.castShadow=shadow;mesh.receiveShadow=true;
    lightObject(mesh,lighting);scene.add(mesh);staticMeshes.push(mesh);
  }
}
