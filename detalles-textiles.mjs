// The original lightmapped surface and the simulated cloth stay intact.
// New geometry only along exposed edges, lit from the room probes.
export function detallesTextiles(T,scene,lightObject,lighting){
  const rugs=[],duvets=[];
  scene.traverse(o=>{
    if(!o.isMesh)return;
    if(o.userData.exported?.material==='rug'||o.name==='Alfombra dormitorio principal')rugs.push(o);
    if(o.name==='duvet'&&o.geometry.attributes.uv)duvets.push(o);
  });
  const border=new T.MeshStandardMaterial({color:'#a1927c',roughness:.98,vertexColors:true,side:T.DoubleSide});
  for(const rug of rugs){
    const master=rug.name==='Alfombra dormitorio principal';
    // The exported shared mesh also contains a round play rug. It already
    // has its own scalloped braid and is replaced by the play-room module.
    const shared=rug.userData.exported?.region==='shared';
    const box=new T.Box3(),p=rug.geometry.attributes.position,pt=new T.Vector3();
    for(let i=0;i<p.count;i++){
      pt.fromBufferAttribute(p,i);
      if(!shared||pt.x>16)box.expandByPoint(pt);
    }
    if(box.isEmpty())continue;
    const edge=new T.Mesh(overlock(T,box,master ? .003 : 2/51.53901216893343),border);
    edge.name='Orillo de lana';edge.receiveShadow=true;
    rug.add(edge);lightObject(edge,lighting);
  }
  const cord=new T.MeshStandardMaterial({color:'#c6b7a5',roughness:.89});
  for(const duvet of duvets){
    const path=boundEdge(T,duvet.geometry);
    if(!path)continue;
    const g=new T.TubeGeometry(path,450,.00195,6,false);
    const trim=new T.Mesh(g,cord);trim.name='Ribete del nórdico';
    trim.receiveShadow=true;
    duvet.add(trim);lightObject(trim,lighting);
  }
}

// Sample the original upper cloth by its cutting pattern, before subdivision.
// Moving along the two hanging sides and across the foot preserves every fold.
function boundEdge(T,g){
  const {position:p,uv}=g.attributes;
  const n=g.userData.clothTopCount||p.count/2;
  let uMax=-Infinity,vMin=Infinity,vMax=-Infinity;
  for(let i=0;i<n;i++){
    uMax=Math.max(uMax,uv.getX(i));vMin=Math.min(vMin,uv.getY(i));vMax=Math.max(vMax,uv.getY(i));
  }
  const edge=[];
  for(let i=0;i<n;i++){
    const u=uv.getX(i),v=uv.getY(i);
    if(v!==vMax&&u!==uMax&&v!==vMin)continue;
    const t=v===vMax?u-uMax:v===vMin?vMax-vMin+uMax-u:vMax-v;
    edge.push({t,p:new T.Vector3().fromBufferAttribute(p,i)});
  }
  if(edge.length<4)return null;
  edge.sort((a,b)=>a.t-b.t);
  return new T.CatmullRomCurve3(edge.map(a=>a.p));
}

// Rounded binding with a row of short irregular wool loops wrapping the
// edge. A single indexed mesh per rug, independent of the baked UV charts.
function overlock(T,box,r){
  const {min:a,max:b}=box,h=b.y;
  const xyz=[],rgb=[],idx=[],directions=[[1,0],[0,1],[-1,0],[0,-1]];
  const profile=[[-.014,-.0002,.58],[-.012,.001,.93],[-.009,.0001,.61],
    [-.005,.0008,.92],[0,.0004,.84],[.002,-.002,.66],[.001,-.006,.47],[0,-.008,.3]];
  const stride=profile.length+4;
  let seed=812;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function sample(x,z,nx,nz){
    const start=xyz.length/3,shade=.87+.23*rand();
    for(const [j,[out,dy,c]] of profile.entries()){
      // On the square suite rug, taper the inner corner into a mitre
      // before the inset would cross the centre of its small fillet.
      const taper=Math.max(0,-out-r+.0005);
      const px=x+nx*(out+taper),pz=z+nz*(out+taper);
      xyz.push(px+taper*(a.x+b.x-2*px)/(b.x-a.x),h+dy,pz+taper*(a.z+b.z-2*pz)/(b.z-a.z));
      rgb.push(c*shade,c*shade,c*shade);
      if(j&&start){
        const i=start+j;
        idx.push(i-stride-1,i-1,i,i-stride-1,i,i-stride);
      }
    }
    // A curling tuft, rooted on the top surface, with two free triangles
    // rolling over the outside edge. Vary length and lay by a few mm.
    const reach=.003+rand()*.005,drift=(rand()-.5)*.004;
    for(const [off,y,d,k] of [[-.004,.0005,-.0017,.7],[-.004,.0005,.0017,.7],
        [.001,.001+rand()*.002,0,1.14],[reach,-.001-rand()*.005,drift,.76]]){
      xyz.push(x+nx*off-nz*d,h+y,z+nz*off+nx*d);
      rgb.push(k*shade,k*shade,k*shade);
    }
    const i=start+profile.length;
    idx.push(i,i+1,i+2,i+1,i+3,i+2);
  }
  for(const [q,[nx,nz]] of directions.entries()){
    const x=nx===1||nz===-1?b.x-r:a.x+r,z=nz===1||nx===1?b.z-r:a.z+r;
    const len=(nx?b.z-a.z:b.x-a.x)-2*r,steps=Math.ceil(len/.009);
    for(let j=0;j<steps;j++){
      const d=(1-j/steps)*len;
      sample(x+r*nx+nz*d,z+r*nz-nx*d,nx,nz);
    }
    for(let j=0;j<8;j++){
      const t=(q+j/8)*Math.PI/2,u=Math.cos(t),v=Math.sin(t);
      sample(x+r*u,z+r*v,u,v);
    }
  }
  const last=xyz.length/3-stride;
  for(let i=1;i<profile.length;i++)idx.push(last+i-1,i-1,i,last+i-1,i,last+i);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setIndex(idx);geo.computeVertexNormals();return geo;
}
