// The dimensions are those of the existing still life in datos/salon.json.
// Four rails cut at 45°. Each rail has its own longitudinal veneer direction.
// World +X points into the room, Y is vertical, Z runs along the wall.
export function mitredFrame(T,{z0,z1,y0,y1,x,depth,fw}){
  const vertices=[],uv=[],tone=[],indices=[];
  const section=[
    [0,0,.62],[0,depth-.0019,.85],[.0005,depth-.00055,.96],
    [.0019,depth,1],[fw-.0013,depth,1],[fw-.0003,depth-.00045,.91],
    [fw,depth-.0014,.80],[fw,0,.54],[0,0,.62]
  ];
  for(let side=0;side<4;side++){
    for(let i=1;i<section.length;i++){
      const k=vertices.length/3;
      for(const [inset,d,shade] of [section[i-1],section[i]]){
        const ring=[[y0+inset,z0+inset],[y1-inset,z0+inset],
          [y1-inset,z1-inset],[y0+inset,z1-inset]];
        for(const [y,z] of [ring[side],ring[(side+1)%4]]){
          vertices.push(x+d,y,z);
          uv.push(.09+side*.22+(inset+d)*1.48,.06+(side%2?z-z0:y-y0)*.695);
          tone.push(shade,shade,shade);
        }
      }
      indices.push(k,k+1,k+2,k+2,k+1,k+3);
    }
  }
  const geo=new T.BufferGeometry();
  for(const [name,arr,size] of [['position',vertices,3],['uv',uv,2],['color',tone,3]])
    geo.setAttribute(name,new T.Float32BufferAttribute(arr,size));
  geo.setIndex(indices);geo.computeVertexNormals();return geo;
}

// Turn the same measured profile with a rounded lip and a closed dark interior.
// Map by distance along the arc to avoid stretching the glaze at the shoulder.
export function turnedClay(T,profile){
  const points=profile.map(([x,y])=>new T.Vector2(x,y));
  points.push(new T.Vector2(.023,.132),new T.Vector2(.026,.12),new T.Vector2(0,.12));
  let rows=points;
  for(let k=0;k<3;k++){
    const next=[rows[0]];
    for(let j=1;j<rows.length;j++){
      next.push(rows[j-1].clone().lerp(rows[j],.25),rows[j-1].clone().lerp(rows[j],.75));
    }
    next.push(rows.at(-1));rows=next;
  }
  const segments=64,geo=new T.LatheGeometry(rows,segments);
  const {position:p,uv}=geo.attributes,colors=new Float32Array(p.count*3);
  const arc=[0];
  for(let i=1;i<rows.length;i++)arc.push(arc[i-1]+rows[i].distanceTo(rows[i-1]));
  const lip=rows.reduce((i,a,j)=>a.y>rows[i].y?j:i,0);
  for(let i=0;i<p.count;i++){
    const row=i%rows.length,y=p.getY(i),angle=uv.getX(i)*Math.PI*2;
    const wave=1+.008*Math.sin(3*angle+y*28)+.004*Math.sin(7*angle-y*18)+.002*Math.sin(y*1030);
    p.setXYZ(i,p.getX(i)*wave,y,p.getZ(i)*wave);
    uv.setY(i,arc[row]/arc[lip]);
    const occlusion=row>lip?.06+.7*T.MathUtils.smoothstep(y,.16,.184):.66+.34*T.MathUtils.smoothstep(y,0,.019);
    colors.fill(occlusion,3*i,3*i+3);
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3));geo.computeVertexNormals();
  // Share the normal across the meridian, retaining distinct UVs.
  const norm=geo.attributes.normal,n=new T.Vector3(),v=new T.Vector3();
  for(let j=0;j<rows.length;j++){
    const end=segments*rows.length+j;
    n.fromBufferAttribute(norm,j).add(v.fromBufferAttribute(norm,end)).normalize();
    for(const i of [j,end])norm.setXYZ(i,n.x,n.y,n.z);
  }
  return geo;
}

// Paired, lanceolate leaves with a folded midrib, asymmetrical edges
// and a silver underside. The stem enters the neck before it branches.
export function sprig(T,[vx,vy,vz],merge){
  const stems=[],leaves=[];
  let seed=41;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const V=(...a)=>new T.Vector3(...a);
  function blade(start,a,len,rise){
    const g=new T.PlaneGeometry(1,1,4,9),pos=g.attributes.position;
    const width=.0054+.0025*rand(),droop=.007+.010*rand(),curl=.55*(rand()-.5);
    for(let j=0;j<=9;j++){
      const t=j/9,w=width*(.026+.974*Math.sin(t*Math.PI)**.8);
      const yaw=a+curl*t;
      for(let k=-2;k<=2;k++){
        const s=k*.5,l=t*len*Math.cos(rise),d=-w*s;
        pos.setXYZ(5*j+k+2,start.x+Math.cos(yaw)*l-Math.sin(yaw)*d,
          start.y+len*Math.sin(rise)*t-droop*t*t+.0014*(1-s*s)*Math.sin(t*Math.PI)+d*curl,
          start.z+Math.sin(yaw)*l+Math.cos(yaw)*d);
      }
    }
    g.computeVertexNormals();
    const c=new T.Color('#53613a').lerp(new T.Color('#9caa74'),rand()*.78);
    const col=new Float32Array(pos.count*3);
    for(let i=0;i<pos.count;i++){
      const tone=(.65+.46*Math.floor(i/5)/9)*(i%5===2?1.26:1);
      c.clone().multiplyScalar(tone).toArray(col,3*i);
    }
    g.setAttribute('color',new T.BufferAttribute(col,3));leaves.push(g);
  }
  for(const [dx,dz,h,count] of [[-.049,-.103,.176,8],[.022,.083,.159,7],[.035,-.028,.114,5],[-.018,.034,.138,6]]){
    const foot=V(vx+dx*.045,vy+.153,vz+dz*.045);
    const branch=new T.CatmullRomCurve3([foot,V(vx+dx*.061,vy+.186,vz+dz*.062),
      V(vx+dx*.55,vy+.184+h*.54,vz+dz*.64),V(vx+dx,vy+.184+h,vz+dz)]);
    const twig=new T.TubeGeometry(branch,18,.00185,7,false);
    const p=twig.attributes.position;
    for(let j=0;j<=18;j++){
      const center=branch.getPointAt(j/18);
      for(let i=j*8;i<j*8+8;i++){
        const v=V().fromBufferAttribute(p,i).lerp(center,.72*j/18);
        p.setXYZ(i,v.x,v.y,v.z);
      }
    }
    twig.computeVertexNormals();stems.push(twig);
    const initial=rand()*Math.PI;
    for(let j=0;j<count;j++){
      const t=.31+.67*j/(count-1),a=initial+j*1.52;
      for(const side of [0,1]){
        const base=branch.getPointAt(t+.004*side);
        const length=(.046+.016*rand())*(1-.34*t*t);
        blade(base,a+Math.PI*side+.15*rand(),length,.39+.46*t+.26*rand());
      }
    }
  }
  const foliage=merge(leaves);
  const mat=new T.MeshStandardMaterial({roughness:.65,vertexColors:true,side:T.DoubleSide});
  mat.onBeforeCompile=sh=>{
    sh.fragmentShader=sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      if(!gl_FrontFacing) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.405,.28),.38);`);
  };
  mat.customProgramCacheKey=()=> 'ramita-olivo';
  const branch=new T.Mesh(merge(stems),new T.MeshStandardMaterial({color:'#695534',roughness:.92}));
  const leavesMesh=new T.Mesh(foliage,mat);
  branch.name='Hornacina · tallos';leavesMesh.name='Hornacina · olivo';
  return [branch,leavesMesh];
}
