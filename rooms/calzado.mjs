// The imported uppers have an open collar and no lining. Follow the
// actual last sections for the rolled edge and welt, before mirroring.
import {mergeGeometries} from '../assets/jsm/utils/BufferGeometryUtils.js';

function sections(T,geometry){
  const rows=new Map(),p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const v=new T.Vector3().fromBufferAttribute(p,i);
    if(!rows.has(v.z))rows.set(v.z,new Map());
    rows.get(v.z).set(v.x+','+v.y,v);
  }
  return [...rows].sort(([a],[b])=>a-b).map(([,row])=>[...row.values()]);
}

function finishUpper(T,g,type){
  const pieces=[g],edges=[];
  function pipe(points,radius,tint,closed=false){
    const curve=new T.CatmullRomCurve3(points,closed);
    const tube=new T.TubeGeometry(curve,Math.max(14,points.length*2),radius,5,closed);
    tube.deleteAttribute('uv');
    const n=tube.attributes.position.count;
    tube.setAttribute('color',new T.BufferAttribute(new Float32Array(n*3).fill(tint),3));
    pieces.push(tube);
  }
  // The tongue is a separate five-point strip in the same mesh.
  const rows=sections(T,g).filter(r=>r.length>=7);
  for(const row of rows){
    const y=Math.max(...row.map(p=>p.y));
    const ends=row.filter(p=>Math.abs(p.y-y)<.00001).sort((a,b)=>a.x-b.x);
    edges.push([ends[0],ends.at(-1)]);
    if(edges.length>1&&ends[0].distanceTo(ends.at(-1))<.001)break;
  }
  const edge=edges.map(r=>r[0]).concat(edges.slice(1,-1).reverse().map(r=>r[1]));
  pipe(edge,type==='sneaker'?.0023:.0014,.67,true);
  if(type==='loafer'){
    const sides=rows.filter(r=>r[0].z>.135&&r[0].z<.275).map(row=>{
      const sorted=row.sort((a,b)=>a.x-b.x);return [sorted[3],sorted.at(-4)];
    });
    const last=rows.at(-1).sort((a,b)=>b.y-a.y);
    pipe([...sides.map(r=>r[0]),last[1],...sides.reverse().map(r=>r[1])],.00145,.54);
  }
  if(type==='sneaker'){
    const cap=rows.find(r=>r[0].z>.20).sort((a,b)=>a.x-b.x);
    pipe(cap,.0011,.64);
  }
  for(const name of Object.keys(g.attributes))if(!['position','normal','color'].includes(name))g.deleteAttribute(name);
  return mergeGeometries(pieces);
}

// Flat soles have just 15 stations with sharp vertical corners. Interpolate
// the same outline, round the two arrises and recess the strip under the welt.
function finishSole(T,g,type){
  const rows=sections(T,g),h=Math.max(...rows[0].map(v=>v.y));
  const points=rows.map(r=>r.sort((a,b)=>a.x-b.x));
  const path=points.map(r=>r[0].clone()).concat(points.slice(1,-1).reverse().map(r=>r.at(-1).clone()));
  path.forEach(p=>p.y=0);
  for(const k of [0,points.length-1]){
    const a=path[(k+path.length-1)%path.length],b=path[k+1];
    path[k].x=(a.x+b.x)/2;
  }
  const n=56,curve=new T.CatmullRomCurve3(path,true);
  const pos=[],rgb=[],idx=[],band=type==='sneaker'?.006:.0038;
  const profile=[[0,.0013,.54],[.0009,.00025,.6],[.0018,0,.92],[h-band-.001,0,1],
    [h-band,.0006,.58],[h-band+.00065,0,.86],[h-.0009,0,1],[h,.0012,.78]];
  for(const [k,[y,inset,v]] of profile.entries()){
    for(let i=0;i<n;i++){
      const p=curve.getPoint(i/n),d=curve.getTangent(i/n);
      pos.push(p.x+d.z*inset,y,p.z-d.x*inset);rgb.push(v,v,v);
      if(k){
        const a=k*n+i,b=k*n+(i+1)%n;
        idx.push(a-n,b-n,a,b-n,b,a);
      }
    }
  }
  // Separate caps keep their normals vertical up to the eased edge.
  for(const top of [false,true]){
    const start=pos.length/3,from=top?(profile.length-1)*n:0;
    pos.push(0,top?h:0,.14);rgb.push(.64,.64,.64);
    for(let i=0;i<n;i++){
      const k=(from+i)*3,a=start+1+i,b=start+1+(i+1)%n;
      pos.push(pos[k],pos[k+1],pos[k+2]);rgb.push(.7,.7,.7);
      if(top)idx.push(start,a,b);else idx.push(start,b,a);
    }
  }
  const out=new T.BufferGeometry();
  out.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  out.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  out.setIndex(idx);out.computeVertexNormals();return out;
}

// Drape the two sides of the lace over the tongue. The glTF gives the
// location of the throat but its straight loose ends project into space.
function sneakerLaces(T,upper,source){
  const bounds=new T.Box3().setFromBufferAttribute(source.attributes.position);
  const last=new T.Mesh(upper,new T.MeshBasicMaterial({side:T.DoubleSide}));
  const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0),pieces=[];
  function surface(x,z){
    ray.set(new T.Vector3(x,.2,z),down);
    const [hit]=ray.intersectObject(last,false);
    return hit?hit.point:new T.Vector3(x,bounds.max.y,z);
  }
  const centre=(bounds.min.x+bounds.max.x)/2;
  const row=(i,side)=>surface(centre+side*(.018+i*.0008),bounds.min.z+.018+i*.014);
  for(let i=0;i<6;i++)for(const side of [-1,1]){
    const a=row(i,side),b=row(i+1,-side);
    const points=[];
    for(let k=0;k<=8;k++){
      const {x,z}=a.clone().lerp(b,k/8),p=surface(x,z);
      p.y+=k===0||k===8?-.001:.00165+(side>0?.0032:0)*Math.sin(k*Math.PI/8);
      points.push(p);
    }
    const tube=new T.TubeGeometry(new T.CatmullRomCurve3(points),12,.00175,5);
    pieces.push(tube);
  }
  last.material.dispose();
  return mergeGeometries(pieces);
}

// The pump's curved sole was triangulated as one planar polygon, leaving
// a dark spur through the leather at the toe. Connect the existing matching
// stations across the width, preserving the rim, heel and contact points.
function fitPumpSole(g){
  const {position:p,normal}=g.attributes, src=g.index.array, next=[];
  // The two sloped caps have their own flat normals in zapatos.glb.
  // The separate heel has horizontal caps and the welt is vertical.
  const caps=[new Map(),new Map()];
  for(let i=0;i<src.length;i+=3){
    const ny=normal.getY(src[i]);
    if(Math.abs(ny)>.90&&Math.abs(ny)<.99){
      const rows=caps[ny>0?1:0];
      for(const id of src.subarray(i,i+3)){
        const z=p.getZ(id);
        if(!rows.has(z))rows.set(z,new Set());
        rows.get(z).add(id);
      }
    }else next.push(src[i],src[i+1],src[i+2]);
  }
  for(const [top,rows] of caps.entries()){
    const strip=[...rows].sort(([a],[b])=>a-b).map(([,s])=>[...s].sort((a,b)=>p.getX(a)-p.getX(b)));
    if(strip.length<3||strip.some((r,i)=>r.length!==(i===0||i===strip.length-1?1:2)))return;
    const triangle=(a,b,c)=>top?next.push(a,b,c):next.push(a,c,b);
    for(let i=1;i<strip.length;i++){
      const a=strip[i-1],b=strip[i];
      if(a.length===2)triangle(a[0],b[0],a[1]);
      if(b.length===2)triangle(b[0],b[1],a.at(-1));
    }
  }
  if(next.length===src.length){g.setIndex(next);g.computeVertexNormals();}
}

export function finishShoes(T,lib){
  for(const [type,parts] of Object.entries(lib)){
    if(type==='sneaker')parts.laces.geometry=sneakerLaces(T,parts.cloth.geometry,parts.laces.geometry);
    parts.cloth.geometry=finishUpper(T,parts.cloth.geometry,type);
    if(type==='pump')fitPumpSole(parts.sole.geometry);
    else parts.sole.geometry=finishSole(T,parts.sole.geometry,type);
  }
}
