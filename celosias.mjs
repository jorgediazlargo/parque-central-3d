// One rigid sliding panel per half of the terrace. Dimensions of the profiles
// and travel stops are estimates from the facade, in world metres.
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';
import {footprint} from './physics.mjs?v=c8307dd0a4';

// Only the corner on the left looking out has a fixed return.
export const parapet=.42, glassStart=5.96;
const width=.75,depth=.056,slats=9,face=.044;
const bottom=parapet+.047,top=2.394;
const smooth=t=>t*t*(3-2*t);

// Satin copper profiles. Tint the returns and bevels separately so the thin
// blades remain legible both against the sky and in the shade of the slab.
function profiles(T,material){
  const parts=[];
  function put(g,tint,x,y,z){
    const c=new T.Color(tint),p=g.attributes.position;
    const rgb=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++)c.toArray(rgb,i*3);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    g.deleteAttribute('uv');
    parts.push(g.translate(x,y,z));
  }
  function box(tint,w,h,d,x,y,z=0){
    put(new T.BoxGeometry(w,h,d),tint,x,y,z);
  }
  function blade(x){
    const a=face/2,b=depth/2,r=.002;
    const section=[[-a+r,b],[a-r,b],[a,b-r],[a,-b+r],[a-r,-b],[-a+r,-b],[-a,-b+r],[-a,b-r]];
    const pos=[],rgb=[],idx=[];
    for(const [i,[u,v]] of section.entries()){
      const [s,t]=section[(i+1)%section.length],k=pos.length/3;
      const tint=new T.Color(i%2?'#b69875':i%4?'#705943':'#947659');
      for(const [X,Z] of [[u,v],[s,t]]){
        for(const y of [bottom,top]){
          pos.push(X,y,Z);
          rgb.push(tint.r,tint.g,tint.b);
        }
      }
      idx.push(k,k+2,k+1,k+1,k+2,k+3);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.setIndex(idx);g.computeVertexNormals();parts.push(g.translate(x,0,0));
  }
  function finish(name){
    const mesh=new T.Mesh(mergeGeometries(parts),material);
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;
    return mesh;
  }
  return {box,blade,finish};
}

export function celosiasTerraza(T,{scene,data,lightRuntimeObject,hitMaterial}){
  const [[left,edge],[right]]=data.floors[3],mid=(left+right)/2;
  const z=edge+.064,corner=left+.056,start=glassStart+.018,end=right-.06;
  const metal=new T.MeshStandardMaterial({name:'Cobre satinado',vertexColors:true,metalness:.45,roughness:.48});
  // Reflections of the interior rooms end at the slab. Use the same sky
  // on both sides of that boundary, with a satin highlight on the bevels.
  metal.customProgramCacheKey=()=>"copperScreens";
  metal.onBeforeCompile=shader=>{
    shader.fragmentShader='uniform float skyScale;\n'+shader.fragmentShader
      .replace('#include <lights_fragment_maps>','')
      .replace('#include <opaque_fragment>',`
        float rim=pow(1.-abs(dot(normal,geometryViewDir)),3.);
        vec3 fill=vec3(1.,.96,.89)*skyScale*(.84+.24*lpNormalW.x+.46*rim)
          +vec3(1.,.71,.48)*fieldLight.r*.28;
        outgoingLight=reflectedLight.directDiffuse+reflectedLight.directSpecular+diffuseColor.rgb*fill;
        #include <opaque_fragment>`);
  };
  function fixed(mesh){
    scene.add(mesh);lightRuntimeObject(mesh);
  }
  function screen(length,n,moving){
    const panel=profiles(T,metal);
    for(let i=0;i<n;i++)panel.blade((length-face)*(i/(n-1)-.5));
    for(const y of [bottom-.008,top+.008])
      panel.box('#83674b',length,.016,depth,0,y);
    if(moving){
      for(const sign of [-1,1]){
        panel.box('#48392c',.026,.03,.021,sign*.282,top+.031);
        panel.box('#48392c',.026,.025,.021,sign*.282,parapet+.019);
      }
    }else{
      panel.box('#73593f',length,.031,depth,0,parapet+.0155);
      panel.box('#73593f',length,.06,depth,0,2.44);
    }
    return panel.finish(moving?'Lamas verticales':'Celosía fija');
  }
  // Butt joint at the outer corner. Glass begins after the last front blade.
  const a=corner-depth/2,b=z+depth/2,back=data.floors[3][7][1];
  const front=screen(glassStart-a,18,false),side=screen(back-b,12,false);
  front.geometry.translate((a+glassStart)/2,0,z);
  side.geometry.rotateY(-Math.PI/2).translate(corner,0,(b+back)/2);
  front.geometry=mergeGeometries([front.geometry,side.geometry]);
  front.name='Celosía fija · esquina';
  fixed(front);

  const track=profiles(T,metal),length=end-start,centerX=(start+end)/2;
  track.box('#614f3f',length,.008,.055,centerX,parapet+.004,z);
  track.box('#967859',length,.011,.013,centerX,parapet+.0135,z);
  track.box('#563e2d',length,.009,.075,centerX,2.4655,z);
  for(const sign of [-1,1]){
    track.box('#82694e',length,.035,.009,centerX,2.444,z+sign*.033);
    track.box('#a38969',length,.004,.019,centerX,2.428,z+sign*.028);
  }
  for(const stop of [start,mid,end]){
    track.box('#422d22',.022,.025,.048,stop,2.415,z);
    track.box('#422d22',.022,.026,.035,stop,parapet+.021,z);
  }
  fixed(track.finish('Guías de las celosías'));

  const leaf=screen(width,slats,true);
  const area=new T.PlaneGeometry(width,top-bottom);
  return ['salón','comedor'].map((room,i)=>{
    const group=new T.Group(),lo=(i?mid:start)+.02,hi=(i?end:mid)-.02;
    group.add(leaf.clone());
    // The gaps are transparent to light but still part of the same handle.
    const hit=new T.Mesh(area,hitMaterial);
    hit.position.y=(bottom+top)/2;group.add(hit);
    const center=t=>lo+width/2+(hi-lo-width)*smooth(t);
    const state={name:'Celosía · '+room,tipo:'celosia',group,a:[lo,z],b:[hi,z],
      bounds(t){
        const x=center(t);
        return footprint([x-width/2,z],[x+width/2,z],depth+.001);
      },
      set(t){
        this.t=t;this.poly=this.bounds(t);
        group.position.set(center(t),0,z);
      }};
    state.goal=i ? .5 : .16;
    state.set(state.goal);
    return state;
  });
}
