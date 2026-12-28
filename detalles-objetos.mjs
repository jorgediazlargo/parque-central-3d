import {accessories} from './accesorios.mjs?v=f964ea8d66';
// Final detailing of loose objects and mixers. Called after styling() to leave
// both the salon vertex bake and the original lightmapped ornaments intact.
import {runningWater} from './agua.mjs?v=0606e206a6';
import {makeContext} from './rooms.mjs?v=95804917fb';
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';

function replace(mesh,g){
  mesh.geometry.dispose();mesh.geometry=g;
  mesh.material.needsUpdate=true;
}

// Keep the original branching and each leaf's exact petiole. ShapeGeometry
// uses the two local coordinates as its UVs, even after the world transform.
function sprig(T,mesh,random){
  const {position:p,uv}=mesh.geometry.attributes;
  const roots=[];
  for(let i=0;i<p.count;i++){
    if(uv.getY(i)!==0)continue;
    const a=new T.Vector3().fromBufferAttribute(p,i);
    if(!roots.length||a.distanceToSquared(roots.at(-1))>1e-12)roots.push(a);
  }
  if(!roots.length||p.count%roots.length)return;
  const stride=p.count/roots.length,position=[],index=[],color=[],tex=[];
  for(const [k,origin] of roots.entries()){
    let end=k*stride,edge=end;
    for(let i=end;i<(k+1)*stride;i++){
      if(uv.getY(i)>uv.getY(end))end=i;
      if(uv.getX(i)>uv.getX(edge))edge=i;
    }
    const axis=new T.Vector3().fromBufferAttribute(p,end).sub(origin);
    const across=new T.Vector3().fromBufferAttribute(p,edge).sub(origin);
    const normal=axis.clone().cross(across).normalize();
    across.crossVectors(normal,axis).normalize();
    const length=axis.length(),twist=random()-.5,base=position.length/3;
    const hue=new T.Color('#53613c').lerp(new T.Color('#99a775'),random());
    for(let i=0;i<=8;i++){
      const t=i/8,w=length*.179*Math.pow(Math.sin(Math.PI*t),.8);
      const side=across.clone().applyAxisAngle(axis.clone().normalize(),twist*t);
      const up=axis.clone().cross(side).normalize();
      for(const [j,l] of [-1,-.09,0,.09,1].entries()){
        const v=origin.clone().addScaledVector(axis,t).addScaledVector(side,w*l)
          .addScaledVector(up,w*(Math.abs(l)*.28+(j===2?.067:0)));
        v.y-=length*.19*t*t;
        const tone=(.65+.46*t)*(j===2?1.55:1)*(l>0?.96:1);
        position.push(...v.toArray());color.push(hue.r*tone,hue.g*tone,hue.b*tone);
        tex.push((l+1)/2,t);
        const b=base+i*5+j;
        if(i&&j)index.push(b-6,b-1,b,b-6,b,b-5);
      }
    }
  }
  const g=new T.BufferGeometry();
  for(const [attr,a] of Object.entries({position,color,uv:tex}))
    g.setAttribute(attr,new T.Float32BufferAttribute(a,attr==='uv'?2:3));
  g.setIndex(index);g.computeVertexNormals();
  mesh.material.vertexColors=true;mesh.material.color.set(0xffffff);mesh.material.roughness=.58;
  mesh.name='Cocina · hojas de olivo';replace(mesh,g);
}

// A single tile for the stoneware. Uneven glaze, dark inclusions and fine
// horizontal ridges from turning the clay on a wheel.
function glaze(T,random){
  const n=256,a=new Uint8Array(4*n*n);
  for(let j=0;j<n;j++){
    const band=241+5*Math.sin(j*Math.PI/4)+random()*5;
    for(let i=0;i<n;i++){
      const v=band-random()*9-random()**85*127;
      a.set([v,v-2,v-5,255],4*(j*n+i));
    }
  }
  const t=new T.DataTexture(a,n,n);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(3,1);
  t.generateMipmaps=true;t.minFilter=T.LinearMipMapLinearFilter;t.magFilter=T.LinearFilter;
  t.needsUpdate=true;return t;
}
function pottery(T,mesh,tex){
  const g=mesh.geometry,profile=g.parameters?.points;
  if(!profile||profile.length<5)return;
  g.computeBoundingBox();
  const centre=g.boundingBox.getCenter(new T.Vector3());
  const curve=new T.CatmullRomCurve3(profile.slice(1).map(p=>new T.Vector3(p.x,p.y,0)));
  const points=[profile[0],...curve.getPoints(48).map(p=>new T.Vector2(Math.max(0,p.x),Math.max(0,p.y)))];
  const turned=new T.LatheGeometry(points,64),p=turned.attributes.position;
  const tone=new T.BufferAttribute(new Float32Array(p.count*3),3);
  const height=g.boundingBox.max.y-g.boundingBox.min.y;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(x,z);
    const k=1+.0035*Math.sin(y*452)+.005*Math.sin(a*3+13*y);
    const rim=Math.max(0,(y-height+.0035)/.0035);
    p.setXYZ(i,x*k,y+.00062*Math.sin(5*a+2)*rim,z*k);
    const t=1-.32*Math.exp(-y*390);
    tone.setXYZ(i,t,t*(1-.12*rim),t*(1-.25*rim));
  }
  turned.setAttribute('color',tone);turned.computeVertexNormals();
  turned.translate(centre.x,0,centre.z);
  turned.computeBoundingBox();turned.translate(0,g.boundingBox.min.y-turned.boundingBox.min.y,0);
  const m=mesh.material;
  m.map=m.bumpMap=tex;m.bumpScale=.00029;m.roughness=.39;m.vertexColors=true;
  replace(mesh,turned);
}

// Recover the oriented frames of the study's merged book blocks. Each box
// was translated and rotated independently, including the leaning volumes.
function bindings(T,mesh,random){
  const {position:p,normal:n,color:c}=mesh.geometry.attributes;
  if(!c||p.count%36||!p.count)return;
  const atlas=document.createElement('canvas');atlas.width=1024;atlas.height=1024;
  const ink=atlas.getContext('2d',{willReadFrequently:true});
  ink.fillStyle='#fff';ink.fillRect(0,0,1024,1024);
  const titles=['La Albufera','Tierra y cal','VALÈNCIA','Jardines','La huerta','Talleres','Materia','La costa','Arquitectura','Sombras','Pátina','Paisaje'];
  titles.forEach((s,i)=>{
    const y=i*72;
    ink.fillStyle='#4b3b2b';ink.font=i%2?'italic 42px Georgia':'36px Georgia';
    ink.fillText(s,114,y+49,660);ink.font='22px Georgia';
    ink.fillText(String(i+1).padStart(2,'0'),46,y+44);
    ink.fillRect(89,y+12,2,48);ink.fillRect(923,y+18,5,36);ink.fillRect(935,y+18,2,36);
  });
  for(let j=905;j<1020;j++){
    ink.fillStyle='rgba(87,58,43,'+random()*.39+')';ink.fillRect(0,j,1024,1);
  }
  const parts=[];
  for(let i=0;i<p.count;i+=36){
    const vector=offset=>new T.Vector3().fromBufferAttribute(n,i+offset);
    const basis=new T.Matrix4().makeBasis(vector(0),vector(12),vector(24));
    const local=basis.clone().transpose(),bounds=new T.Box3();
    for(let j=0;j<36;j++)bounds.expandByPoint(new T.Vector3().fromBufferAttribute(p,i+j).applyMatrix4(local));
    const {x:d,y:h,z:t}=bounds.getSize(new T.Vector3());
    if(d<.08||h<.1||t<.009)return;
    const tint=new T.Color().fromBufferAttribute(c,i+6);
    basis.setPosition(bounds.getCenter(new T.Vector3()).applyMatrix4(basis));
    function part(g,kind){
      const {uv,position}=g.attributes,colors=new T.BufferAttribute(new Float32Array(3*uv.count),3);
      for(let j=0;j<uv.count;j++){
        const u=uv.getX(j),v=uv.getY(j);
        if(kind==='spine'){
          const s=position.getZ(j)/t;
          position.setX(j,position.getX(j)-.0018*(1-4*s*s));
          uv.setXY(j,.04+.92*v,1-((i/36%12)*72+36+70*s)/1024);
        }else if(kind==='paper')uv.setXY(j,.04+.92*u,1-(908+108*v)/1024);
        else uv.setXY(j,.5,1-884/1024);
        if(kind==='paper')colors.setXYZ(j,.85,.77,.67);else colors.setXYZ(j,tint.r,tint.g,tint.b);
      }
      g.setAttribute('color',colors);g.computeVertexNormals();parts.push(g.applyMatrix4(basis));
    }
    for(const side of [-1,1])part(new T.BoxGeometry(d-.003,h,.0017).translate(.0015,0,side*(t-.0017)/2),'cover');
    part(new T.BoxGeometry(d-.006,h-.005,t-.0034),'paper');
    part(new T.BoxGeometry(.003,h,t,1,1,6).translate((.003-d)/2,0,0),'spine');
  }
  const map=new T.CanvasTexture(atlas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  mesh.material.map=map;mesh.name='Estudio · encuadernaciones';replace(mesh,mergeGeometries(parts));
}

// J01 / J06 and J03 / J04. Remove only the original proxy taps, keeping
// the countertop, sink, splashback and their baked shadows. Local +Z points
// out of the wall, +Y up, all fittings below in metres.
function taps(ctx,water){
  const {THREE:T,scene,group,plan}=ctx;
  const metal=new Map(),dark=[],bathMetal=[],bathDark=[];
  let bathAnchor;
  let frame=new T.Matrix4(),parts;
  const v=(...p)=>new T.Vector3(...p);
  const place=(g,dest=parts)=>dest.push(g.applyMatrix4(frame));
  function finish(id){
    if(!metal.has(id))metal.set(id,[]);
    parts=metal.get(id);
  }
  function cylinder(x,y,z,r,h,axis='y',dest=parts){
    const g=new T.CylinderGeometry(r,r,h,28);
    if(axis==='z')g.rotateX(Math.PI/2);
    if(axis==='x')g.rotateZ(Math.PI/2);
    place(g.translate(x,y,z),dest);
  }
  function ring(x,y,z,r,b,axis='y',dest=parts){
    const g=new T.TorusGeometry(r,b,6,36);
    if(axis==='y')g.rotateX(Math.PI/2);
    if(axis==='x')g.rotateY(Math.PI/2);
    place(g.translate(x,y,z),dest);
  }
  function aerator(x,y,z,r){
    cylinder(x,y-.002,z,r,.004);
    ring(x,y-.004,z,r-.0008,.0009);
    ring(x,y+.0003,z,r,.00038,'y',dark);
    cylinder(x,y-.0041,z,r*.84,.0005,'y',dark);
    for(let i=-4;i<=4;i++){
      const d=i*r*.17,w=2*Math.sqrt((r*.81)**2-d*d);
      place(new T.BoxGeometry(w,.00023,.0003).translate(x,y-.0045,z+d));
      place(new T.BoxGeometry(.0003,.00023,w).translate(x+d,y-.0046,z));
    }
  }
  // Principal suite. Use the existing curved spouts, preserving the copper
  // shader and locations from the bathroom module.
  finish('copper');
  const bathroom=scene.getObjectByName('room:bano');
  for(const tap of bathroom?.children||[]){
    if(!['Grifo lavabo cuello cisne','Grifo banera exento'].includes(tap.name))continue;
    const {path,radius}=tap.geometry.parameters;
    const a=path.getPoint(0),b=path.getPoint(1);
    const basin=radius>.012;
    const firstMetal=parts.length,firstDark=dark.length;
    aerator(b.x,b.y-.01,b.z,radius*1.15);
    const boxes=basin?[[a.x,1.08,a.z+.021,.113,.36,.19],[(a.x+b.x)/2,1.202,b.z,.26,.17,.1]]:
      [[a.x,.735,a.z,.15,.61,.15],[(a.x+b.x)/2,1,(a.z+b.z)/2,.23,.22,.24]];
    // The bath outlet is over the curved end of the tub. Stop the stream
    // on that surface and orient the splash to the local slope.
    const tub=!basin&&bathroom.getObjectByName('Banera exenta resina');
    const hit=tub&&new T.Raycaster(b,v(0,-1,0)).intersectObject(tub,false)[0];
    const control=water.add(basin?'Grifo del lavabo '+(a.x<2.5?'izquierdo':'derecho'):'Grifo de la bañera',
      [b.x,b.y-.014,b.z],basin?.815:hit?.point.y??.092,basin?.0066:.008,boxes,basin?group:tap);
    control.moveLever=tap.moveLever;
    if(hit)control.slope=hit.face.normal.clone();
    ring(a.x,a.y+.014,a.z,radius+.0004,.0011);
    if(radius>.012){
      ring(a.x,a.y+.053,a.z+.075,.0201,.00052,'y',dark);
      ring(a.x,a.y+.051,a.z+.075,.0201,.00068);
      ring(a.x,a.y+.001,a.z,.0317,.00068,'y',dark);
    }else{
      // The tub and its floor mixer turn together in both open layouts.
      // Keep the aerator, pick volumes and water in the spout's own frame.
      bathAnchor=tap;
      bathMetal.push(...parts.splice(firstMetal));
      bathDark.push(...dark.splice(firstDark));
    }
  }
  // Kitchen black metal and laundry stainless steel. The axis, height and
  // reach are those of proyecto.py counter(). Rounded elbow and swivel base.
  for(const [id,px,py] of [['kitchenDark',567.705,600.93],['sinkSteel',927.63,605.55]]){
    const [x,z]=plan(px,py);
    if(!ctx.removeExported({material:id,box:[[x-.035,.897,z-.19],[x+.035,1.30,z+.035]]}))continue;
    finish(id);frame=new T.Matrix4().makeRotationY(Math.PI).setPosition(x,.9,z);
    cylinder(0,.004,0,.024,.008);
    ring(0,.001,0,.024,.00075,'y',dark);
    ring(0,.008,0,.0224,.0014);
    cylinder(0,.061,0,.019,.106);
    ring(0,.114,0,.018,.0011);
    cylinder(0,.117,0,.015,.004,'y',dark);
    cylinder(0,.125,0,.016,.014);
    const path=new T.CurvePath();
    path.add(new T.LineCurve3(v(0,.13,0),v(0,.34,0)));
    path.add(new T.QuadraticBezierCurve3(v(0,.34,0),v(0,.375,0),v(0,.375,.035)));
    path.add(new T.LineCurve3(v(0,.375,.035),v(0,.375,.153)));
    path.add(new T.QuadraticBezierCurve3(v(0,.375,.153),v(0,.375,.175),v(0,.353,.175)));
    path.add(new T.LineCurve3(v(0,.353,.175),v(0,.325,.175)));
    place(new T.TubeGeometry(path,52,.012,24,false));
    cylinder(0,.327,.175,.013,.028);aerator(0,.313,.175,.013);
    ring(0,.342,.175,.012,.00065,'y',dark);
    cylinder(.022,.073,0,.016,.027,'x');
    ring(.036,.073,0,.014,.001,'x',dark);
    cylinder(.041,.073,0,.015,.009,'x');
    const tap=water.add(id==='kitchenDark'?'Grifo de cocina':'Grifo del lavadero',
      [x,1.209,z-.175],.72,.0065,[[x-.01,1.091,z,.135,.38,.085],[x,1.24,z-.102,.095,.105,.224]]);
    const lever=new T.Mesh(new T.CylinderGeometry(.0036,.0036,.098,20).translate(0,.041,0),
      new T.MeshStandardMaterial({color:ctx.mats[id].color,metalness:.58,roughness:.32}));
    lever.name=tap.name+' · palanca';lever.position.set(x-.041,.973,z);
    group.add(lever);ctx.lightRuntimeObject(lever);tap.lever=lever;
  }
  // Wall-mounted Sanycces Pool basin mixers. Keep the 100 mm centre spacing.
  for(const [id,px,py,yaw] of [['rawMetal',941.625,431.72,0],['nickel',1048.23,404.435,-Math.PI/2]]){
    const [x,z]=plan(px,py);
    if(!ctx.removeExported({material:id,box:[[x-.19,.99,z-.04],[x+.14,1.08,z+.19]]}))continue;
    finish(id);frame=new T.Matrix4().makeRotationY(yaw).setPosition(x,1.035,z);
    for(const [u,r] of [[0,.03],[.1,.025]]){
      cylinder(u,0,.012,r,.009,'z');
      ring(u,0,.016,u?.024:.029,.001,'z');
      ring(u,0,.009,r,.0005,'z',dark);
    }
    cylinder(0,0,.087,.0095,.14,'z');
    ring(0,0,.02,.0101,.001,'z');
    const bend=new T.QuadraticBezierCurve3(v(0,0,.157),v(0,0,.17),v(0,-.013,.17));
    place(new T.TubeGeometry(bend,12,.0095,24,false));
    cylinder(0,-.019,.17,.0095,.012);
    aerator(0,-.025,.17,.0095);
    cylinder(.1,0,.032,.016,.031,'z');
    cylinder(.1,0,.048,.015,.002,'z',dark);
    cylinder(.1,0,.058,.015,.018,'z');
    cylinder(.1,.022,.062,.0036,.047);
    const a=v(0,-.029,.17).applyMatrix4(frame),b=v(.044,0,.081).applyMatrix4(frame);
    water.add(id==='rawMetal'?'Grifo del aseo':'Grifo del baño',[a.x,a.y,a.z],.78,.0055,
      [[b.x,b.y,b.z,yaw?.198:.234,.125,yaw?.234:.198]]);
  }
  const add=(name,geos,mat,parent=group)=>{
    if(!geos.length)return;
    const mesh=new T.Mesh(mergeGeometries(geos),mat);
    mesh.name=name;mesh.receiveShadow=mesh.castShadow=true;
    parent.add(mesh);ctx.lightRuntimeObject(mesh);
  };
  for(const [key,geos] of metal){
    const mat=new T.MeshStandardMaterial({color:ctx.mats[key].color,roughness:.335,
      metalness:key==='kitchenDark'?.53:.84,envMapIntensity:1.55});
    add('Grifería · '+key,geos,mat);
    if(key==='copper')add('Bañera · aireador',bathMetal,mat,bathAnchor);
  }
  const seals=new T.MeshStandardMaterial({color:0x201e1c,roughness:.73});
  add('Grifería · juntas y aireadores',dark,seals);
  add('Bañera · juntas',bathDark,seals,bathAnchor);
}

export function detallesObjetos(THREE,scene,data,mats,lightRuntimeObject,staticMeshes,lighting,fronts){
  const existing=scene.getObjectByName('room:objetos');
  if(existing)return existing.water;
  const ctx=makeContext({id:'objetos',scene,staticMeshes,lighting,mats,data});
  let seed=127;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  const kitchen=scene.getObjectByName('Cocina atrezo');
  const tex=glaze(THREE,random);
  if(kitchen){
    const [vase,,leaves,dish]=kitchen.children;
    pottery(THREE,vase,tex);pottery(THREE,dish,tex);
    sprig(THREE,leaves,random);
  }
  const bowl=scene.getObjectByName('comedor:cuenco');
  if(bowl){
    // Its section runs from inside to outside. Retain the original winding.
    const m=bowl.material;
    m.map=m.bumpMap=tex;m.bumpScale=.00025;m.roughness=.53;m.needsUpdate=true;
    const p=bowl.geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),y=p.getY(i),a=Math.atan2(x,z);
      const k=1+.003*Math.sin(5*a+11*y);
      p.setXYZ(i,x*k,y*(1+.008*Math.cos(a*4)),z*k);
    }
    p.needsUpdate=true;bowl.geometry.computeVertexNormals();
  }
  const study=scene.getObjectByName('room:estudio');
  const shelf=study?.children.find(o=>o.isGroup&&o.children[0]?.material?.vertexColors&&
    o.children[0].material.roughness===.82&&o.children[1]?.material?.roughness===.45);
  if(shelf)bindings(THREE,shelf.children[0],random);
  const water=runningWater(ctx);
  ctx.group.water=water;
  taps(ctx,water);
  accessories(ctx,fronts);
  // Locate the actual sloped floor of each carved basin. The terrace,
  // taps themselves and fronts must never intercept this ray.
  const bowls=staticMeshes.filter(o=>['stone','kitchenStone'].includes(o.userData.exported?.material));
  for(const tap of water.taps){
    if(tap.slope)continue;
    const [x,y,z]=tap.tip;
    const hit=new THREE.Raycaster(new THREE.Vector3(x,y-.01,z),new THREE.Vector3(0,-1,0),0,.62)
      .intersectObjects(bowls,false).find(h=>Math.abs(h.point.y-tap.floor)<.085);
    if(!hit)continue;
    tap.floor=hit.point.y;
    tap.slope=hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    if(tap.slope.y<0)tap.slope.negate();
  }
  return water;
}
