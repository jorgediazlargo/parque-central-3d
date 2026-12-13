// The slender tree beside the dining curtain in Destudio view 2.
// Seeded growth and a narrow, asymmetric canopy leave the sliding leaf clear.
import * as T from './assets/three.module.js';
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';

export const treeAt=[12.616,-7.95];
export const potFootprint=Array.from({length:16},(_,i)=>[
  treeAt[0]+.176*Math.cos(i*Math.PI/8),treeAt[1]+.176*Math.sin(i*Math.PI/8)
]);

export function oliveTree({group,lightRuntimeObject}){
  let seed=547;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const V=(...v)=>new T.Vector3(...v),parts=[],up=V(0,1,0);
  function paint(g,c){
    const p=g.attributes.position,rgb=new Float32Array(p.count*3),color=new T.Color(c);
    for(let i=0;i<p.count;i++)color.toArray(rgb,i*3);
    g.deleteAttribute('uv');g.setAttribute('color',new T.BufferAttribute(rgb,3));parts.push(g);
  }
  const pot=new T.LatheGeometry([[0,.001],[.107,.001],[.11,.005],[.111,.014],[.12,.017],
    [.132,.055],[.155,.18],[.168,.306],[.169,.341],[.167,.345],[.155,.345],[.152,.341],[.151,.295],[0,.295]]
    .map(p=>new T.Vector2(...p)),44);
  paint(pot,'#b69e85');
  const p=pot.attributes.position,col=pot.attributes.color;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),f=(y<.015?.51:.96)+.035*Math.sin(y*550)+rand()*.04;
    col.setXYZ(i,col.getX(i)*f,col.getY(i)*f,col.getZ(i)*f);
  }
  paint(new T.CylinderGeometry(.151,.15,.012,40).translate(0,.307,0),'#493627');
  for(let i=0;i<80;i++){
    const a=rand()*6.28,d=.14*Math.sqrt(rand());
    const g=new T.OctahedronGeometry(.003+.007*rand()).scale(1,.55,.92).translate(d*Math.cos(a),.313,d*Math.sin(a));
    g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
    paint(g,i%3?'#685444':'#9a8162');
  }
  function twig(a,b,r,s){
    const axis=b.clone().sub(a),center=a.clone().lerp(b,.5);
    const g=new T.CylinderGeometry(s,r,axis.length()+r*.75,r>.008?9:5,1,true);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize())).translate(...center);
    paint(g,r>.008?'#79624b':'#685737');
  }
  const pos=[],rgb=[],ix=[],tints=['#768044','#636d38','#8e925d','#9d9f71','#525e35'].map(c=>new T.Color(c));
  function leaf(origin,a,tip){
    const length=.044+rand()*.042,w=.005+rand()*.006;
    const axis=V(Math.cos(a),tip,Math.sin(a)).normalize();
    const side=V(-Math.sin(a),0,Math.cos(a)).applyAxisAngle(axis,(rand()-.5)*2.8);
    const n=side.clone().cross(axis),color=tints[Math.floor(rand()*tints.length)];
    const base=pos.length/3,shade=.62+.42*(origin.y-.8)+rand()*.24;
    for(const [u,v,h,f] of [[0,0,0,.62],[.41,-1,0,1],[.46,0,.22,1.3],[.44,1,.04,.9],[1,0,-.55,1.2]]){
      const p=origin.clone().addScaledVector(axis,length*u).addScaledVector(side,w*v).addScaledVector(n,h*w);
      pos.push(...p);rgb.push(...color.clone().multiplyScalar(shade*f));
    }
    for(const i of [0,1,2,0,2,3,1,4,2,2,4,3])ix.push(base+i);
  }
  const trunk=[V(0,.31,0),V(.027,.51,0),V(-.019,.83,-.016),V(-.015,1.03,0),V(-.067,1.26,.04),V(-.039,1.415,.01),V(-.107,1.59,.055)];
  for(let i=1;i<trunk.length;i++)twig(trunk[i-1],trunk[i],.023-i*.0029,.020-i*.0029);
  for(let i=0;i<17;i++){
    const a=i*2.399,joint=2+Math.floor(i/4),start=trunk[joint].clone().lerp(trunk[Math.min(6,joint+1)],rand()*.84),dist=.117+.143*rand();
    const end=start.clone().add(V(dist*Math.cos(a)-.024,.12+rand()*.15,dist*Math.sin(a)*.75));
    const fork=start.clone().lerp(end,.55);fork.y-=.036;
    twig(start,fork,.008,.005);twig(fork,end,.005,.002);
    for(let j=0;j<6;j++){
      const origin=j<3?fork:end,angle=a+j*2.4;
      const tip=origin.clone().add(V(.107*Math.cos(angle),.05+.125*rand(),.087*Math.sin(angle)));
      tip.x=Math.max(-.394,Math.min(.24,tip.x));tip.z=Math.max(-.232,Math.min(.29,tip.z));
      twig(origin,tip,.0024,.0008);
      for(let k=0;k<14;k++)leaf(origin.clone().lerp(tip,(k+1)/14),angle+k*2.74,.94*k/14+rand()*.67-.55);
    }
  }
  const foliage=new T.BufferGeometry();
  foliage.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  foliage.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  foliage.setIndex(ix);foliage.computeVertexNormals();
  for(const [g,name,side] of [[mergeGeometries(parts),'Gres y ramas',T.FrontSide],[foliage,'Hojas',T.DoubleSide]]){
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({side,vertexColors:true,roughness:.82}));
    mesh.position.set(treeAt[0],0,treeAt[1]);mesh.name='Olivo comedor · '+name;
    group.add(mesh);lightRuntimeObject(mesh);
  }
}
