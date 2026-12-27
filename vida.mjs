// Furnishing detail in the existing B01 footprints. All coordinates in metres.
// Vertex colours let objects on each shelf or table share a draw call.
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';

const {PI,sin,cos}=Math;
const bone='#ece1cb',oak='#bf946c',brass='#bf925e',cognac='#9f5938',ink='#302c2c',sage='#838e75';
const metal={roughness:.36,metalness:.52},soft={roughness:.96};
function batch(T,parent,name,finish={}){
  const shapes=[];
  function put(g,c,x=0,y=0,z=0){
    g.translate(x,y,z);
    if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
    const col=new T.Color(c),a=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<a.length;i+=3)col.toArray(a,i);
    g.setAttribute('color',new T.BufferAttribute(a,3));
    if(!finish.map)g.deleteAttribute('uv');
    shapes.push(g);return g;
  }
  function block(c,x,y,z,w,h,d,r=0){
    if(!r)return put(new T.BoxGeometry(w,h,d),c,x,y,z);
    // Filleted boxes project the subdivided corners onto a sphere; the
    // parallel faces stay flat and the tangent normals meet across the seam.
    r=Math.min(w*.49,h*.49,d*.49,r);
    const g=new T.BoxGeometry(w,h,d,4,4,4),p=g.attributes.position,n=g.attributes.normal;
    const hi=new T.Vector3(w/2-r,h/2-r,d/2-r),lo=hi.clone().negate(),q=new T.Vector3(),v=new T.Vector3();
    for(let i=0;i<p.count;i++){
      q.fromBufferAttribute(p,i);
      // Move the inner subdivision next to the fillet, even on a long,
      // thin part like a monitor chin or the stitched leather flap.
      for(const axis of ['x','y','z']){
        const value=Math.abs(q[axis]);
        if(value>1e-8&&value<hi[axis]+r-1e-6)q[axis]=Math.sign(q[axis])*hi[axis];
      }
      v.copy(q).clamp(lo,hi);q.sub(v).normalize();
      v.addScaledVector(q,r);p.setXYZ(i,v.x,v.y,v.z);n.setXYZ(i,q.x,q.y,q.z);
    }
    return put(g,c,x,y,z);
  }
  const ball=(c,x,y,z,a,b=a,d=a,n=16)=>put(new T.SphereGeometry(1,n,Math.ceil(n*.65)).scale(a,b,d),c,x,y,z);
  const drum=(c,x,y,z,r,h,b=r,n=24)=>put(new T.CylinderGeometry(r,b,h,n),c,x,y,z);
  const tube=(c,path,r,n=12,sides=6)=>put(new T.TubeGeometry(new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p))),n,r,sides,false),c);
  const turn=(c,x,y,z,profile,n=32)=>put(new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),n),c,x,y,z);
  function finishMesh(){
    if(!shapes.length)return;
    const mesh=new T.Mesh(mergeGeometries(shapes),new T.MeshStandardMaterial({roughness:.76,vertexColors:true,...finish}));
    mesh.name=name;parent.add(mesh);return mesh;
  }
  return {block,ball,drum,tube,turn,put,finish:finishMesh};
}
function at(T,parent,pos,yaw=0){
  const g=new T.Group();g.position.set(...pos);g.rotation.y=yaw;parent.add(g);return g;
}

function closet(T,root,data){
  const bags=batch(T,root,'Vestidor · bolsos de piel y costuras');
  const fittings=batch(T,root,'Vestidor · herrajes de latón',metal);
  // A3, empty upper shelf above the folded jumpers.
  for(const [z,c,trim,w] of [[-5.323,cognac,'#613a2a',.256],[-5.036,'#c1aa89','#97694f',.219]]){
    const x=4.616,y=1.833;
    const body=bags.block(c,x,y+.094,z,.14,.188,w,.027);
    const p=body.attributes.position;
    for(let i=0;i<p.count;i++){
      const v=(p.getY(i)-y)/.188;
      p.setX(i,x+(p.getX(i)-x)*(1-.4*v));p.setZ(i,z+(p.getZ(i)-z)*(1+.08*v));
    }
    body.computeVertexNormals();
    bags.block(trim,x-.045,y+.155,z,.017,.065,w*.985,.008);
    bags.block(c,x-.055,y+.149,z,.012,.09,.04,.006);
    fittings.block(brass,x-.063,y+.119,z,.009,.021,.036,.004);
    for(const s of [-1,1]){
      const a=x+s*.037;
      bags.tube(trim,[[a,y+.176,z-.068],[a,y+.26,z-.051],[a,y+.283,z],[a,y+.26,z+.051],[a,y+.176,z+.068]],.006,24);
      for(const k of [-1,1])fittings.ball(brass,a,y+.185,z+k*.068,.008,.01,.008,10);
      bags.tube(trim,[[x-.055,y+.006,z+s*w*.42],[x-.067,y+.022,z+s*w*.47],[x-.052,y+.109,z+s*w*.502],[x-.042,y+.172,z+s*w*.51]],.0022);
    }
    for(let j=-15;j<=15;j++)bags.block('#e4b782',x-.054,y+.131,z+j*w*.03,.001,.001,.004);
  }
  // Opposite shallow cabinet, felt-lined compartment tray and coiled belts.
  bags.block('#6d5244',.555,1.843,-4.995,.182,.02,.65,.009);
  for(let i=0;i<=4;i++)bags.block(oak,.555,1.875,-5.309+i*.157,.18,.069,.009,.004);
  for(const x of [.465,.645])bags.block(oak,x,1.864,-4.995,.012,.05,.645,.005);
  for(let j=0;j<3;j++){
    const z=-5.23+j*.157,c=[ink,cognac,'#83563c','#b5976e'][j];
    for(let i=0;i<5;i++){
      const r=.034+i*.005;
      bags.turn(c,.555,1.853,z,[[r,0],[r,.04],[r-.003,.04],[r-.003,0]],24);
    }
    fittings.tube(brass,[[.607,1.864,z-.018],[.623,1.864,z-.018],[.623,1.903,z-.018],[.607,1.903,z-.018]],.0024,9);
  }
  // Leather strap folded on a padded roll in the last felt compartment.
  {
    const z=-4.759,x=.555;
    bags.ball('#b79772',x,1.874,z,.048,.021,.044);
    bags.tube(cognac,[[x-.041,1.863,z],[x-.027,1.891,z],[x,1.899,z],[x+.027,1.891,z],[x+.041,1.863,z]],.0048);
    bags.block(cognac,x,1.894,z,.072,.005,.019,.002);
    fittings.drum(brass,x,1.9,z,.020,.009);
    bags.drum('#ede5d4',x,1.9048,z,.0178,.001);
    for(let i=0;i<12;i++){
      const a=i*PI/6;
      fittings.drum(ink,x+.015*sin(a),1.9056,z+.015*cos(a),.00068,.0006);
    }
    for(const [a,d] of [[-.68,.012],[.88,.008]])fittings.tube(ink,[[x,1.906,z],[x+sin(a)*d,1.906,z+cos(a)*d]],.0006,4);
    fittings.ball(brass,x,1.9,z+.021,.002);
  }
  // Empty valet hangers in the spare space beyond the last rotated shoulder.
  for(const rail of data.wardrobes.rails.slice(0,3)){
    const {at:x,y}=rail,z=rail.span[1]-.029;
    bags.tube(oak,[[x-.2,y-.121,z],[x-.14,y-.111,z],[x,y-.071,z],[x+.14,y-.111,z],[x+.2,y-.121,z]],.009,20);
    bags.tube(oak,[[x-.196,y-.122,z],[x,y-.123,z],[x+.196,y-.122,z]],.0048);
    fittings.tube(brass,[[x,y-.07,z],[x,y-.026,z],[x-.013,y,z],[x,y+.014,z],[x+.012,y,z]],.0023,16);
  }
  bags.finish();fittings.finish();
}

// Two illustrated jackets and six spines drawn into one local atlas.
// The boards, linen hinge and the inset paper blocks are separate solids.
function pictureBooks(T,root){
  const c=document.createElement('canvas');c.width=1024;c.height=832;
  const g=c.getContext('2d',{willReadFrequently:true}),cream='#fff0cc',gold='#fdce77',blue='#366069';
  const titles=['El jardín de abril','Pájaros de papel','La luna y el zorro',
    'Caminos de mar','La isla pequeña','Viaje al faro'];
  const covers=[sage,'#a85d44',blue,'#567580',sage,'#bc6847'];
  g.fillStyle='white';g.fillRect(0,0,c.width,c.height);
  const oval=(colour,x,y,w,h=w,rot=0)=>{
    g.fillStyle=colour;g.beginPath();g.ellipse(x,y,w,h,rot,0,2*PI);g.fill();
  };
  const polygon=(colour,...points)=>{
    g.fillStyle=colour;g.beginPath();for(const [x,y] of points)g.lineTo(x,y);g.closePath();g.fill();
  };
  g.textAlign='center';g.textBaseline='middle';
  for(let n=0;n<2;n++){
    g.save();g.translate(n*512,0);
    g.beginPath();g.rect(0,0,512,640);g.clip();
    const sky=g.createLinearGradient(0,0,0,640);
    sky.addColorStop(0,covers[n*3+2]);sky.addColorStop(.8,n?'#efb880':'#699696');
    g.fillStyle=sky;g.fillRect(0,0,512,640);
    g.font='bold 46px Georgia, serif';g.fillStyle=cream;
    g.fillText(n?'Viaje al faro':'La luna y el zorro',262,88,436);
    for(let i=0;i<35;i++){
      const x=52+(i*181)%420,y=139+(i*97)%266,r=2+(i*7)%4;
      oval(cream,x,y,r*.44,r);oval(cream,x,y,r,r*.44);
    }
    oval(gold,354,224,69);
    if(n===0){
      oval('#47645c',167,636,429,223,.13);oval('#294c48',475,645,388,191,-.15);
      // Sitting fox with a cream-tipped tail and a white bib.
      oval('#d9723d',236,460,74,114,.18);oval('#fbe1b6',234,437,45,79,.04);
      oval('#e38a4d',338,514,118,49,-.31);
      polygon(cream,[390,452],[448,444],[419,496],[402,485],[407,474],[387,468]);
      polygon('#b75337',[138,340],[148,229],[222,302],[273,300],[341,228],[343,342]);
      polygon('#fbc7a2',[159,295],[161,261],[195,302]);
      polygon('#fbc7a2',[297,299],[329,261],[324,306]);
      oval('#ee9556',241,342,107,70);oval(cream,190,360,61,34,.5);oval(cream,293,360,61,34,-.5);
      oval(ink,241,383,15,10);oval(ink,203,336,7,9);oval(ink,279,336,7,9);
    }else{
      polygon('#616960',[0,492],[138,383],[223,445],[340,399],[512,462],[512,640],[0,640]);
      polygon(cream,[153,420],[177,248],[234,248],[255,420]);
      polygon('#b84536',[170,300],[239,300],[244,342],[164,342]);
      g.fillStyle=blue;g.fillRect(156,235,98,17);g.fillRect(174,184,63,52);
      g.fillStyle=gold;g.fillRect(181,189,49,42);
      polygon(blue,[158,185],[207,150],[251,185]);
      for(let j=0;j<4;j++)oval(['#7baa9f',blue,'#508391','#2a525d'][j],j%2?0:512,566+j*51,638,140);
      polygon(cream,[324,490],[324,367],[257,490]);polygon(cream,[334,490],[334,393],[404,490]);
      polygon(ink,[253,501],[418,501],[387,526],[269,526]);
    }
    g.strokeStyle='#ffebbd8c';g.lineWidth=2;g.strokeRect(29,21,462,598);
    g.fillStyle='#19272538';g.fillRect(14,0,4,640);g.fillStyle='#fff4c633';g.fillRect(18,0,2,640);
    g.restore();
  }
  for(let i=0;i<6;i++){
    const x=(i%2)*512,y=644+Math.floor(i/2)*56;
    g.fillStyle=covers[i];g.fillRect(x,y,512,54);
    g.fillStyle=cream;g.font='23px Georgia, serif';g.fillText(titles[i],x+256,y+26);
    for(const a of [34,42,468,476])g.fillRect(x+a,y+5,2,44);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const books=batch(T,root,'Cuentos ilustrados',{map,roughness:.83});
  for(const [n,[x,y,z]] of [[18.14,.45,-6.32],[13.294,.74,-7.487]].entries()){
    let h=y;
    for(let j=0;j<3;j++){
      const i=n*3+j,t=[.019,.016,.02][j],a=[.034,-.061,-PI/2+.088][j]+n*(PI+.06);
      const w=[.18,.167,.155][j],d=[.224,.216,.194][j],col=covers[i];
      // Plane origin is at the centre of its book. The jackets face their
      // respective reader. No gap or coincident planes on the top surface.
      const place=geo=>geo.rotateY(a).translate(x+(1-2*n)*(j===2?.028:j*.004),h,z+(j===1?.006:0));
      const solid=(...arg)=>{
        const geo=books.block(...arg);
        const uv=geo.attributes.uv;
        for(let l=0;l<uv.count;l++)uv.setXY(l,.5,8/c.height);
        place(geo);
      };
      solid(col,0,.001,0,w,.002,d,.00072);
      solid('#eee6d4',.001,t/2,0,w-.008,t-.004,d-.007);
      for(const ratio of [.34,.54,.69])
        solid('#d3c4ab',.001,t*ratio,0,w-.0077,.00022,d-.0067);
      solid(col,-w/2+.002,t/2,0,.005,t-.001,d,.0022);
      solid(col,0,t-.001,0,w,.002,d,.00072);
      function print(panel,u,v,du,dv){
        const uv=panel.attributes.uv;
        for(let j=0;j<uv.count;j++)uv.setXY(j,(u+du*uv.getX(j))/c.width,1-(v+dv*(1-uv.getY(j)))/c.height);
        place(books.put(panel,'white'));
      }
      if(j===2)print(new T.PlaneGeometry(w-.0015,d-.0015).rotateX(-PI/2).translate(0,t+.00018,0),
        512*n+2,2,508,636);
      print(new T.PlaneGeometry(d-.005,t-.005).rotateY(-PI/2).translate(-w/2-.00075,t/2,0),
        i%2*512+2,647+Math.floor(i/2)*56,508,48);
      h+=t;
    }
  }
  books.finish();
}

function children(T,root){
  // One repeatable, mip-filtered fleck for the two fabrics. Local metric
  // coordinates keep the weave fixed to each piece, even on the turned head.
  let seed=2473;
  const N=128,texels=new Uint8Array(N*N*4);
  for(let j=0;j<N*N;j++){
    const v=(seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>24;
    const q=161+Math.floor(v*.32)+((j^(j>>7))&1)*12;
    texels.set([q,q,q,255],4*j);
  }
  const fleece=new T.DataTexture(texels,N,N);
  fleece.wrapS=fleece.wrapT=T.RepeatWrapping;
  fleece.magFilter=T.LinearFilter;fleece.minFilter=T.LinearMipmapLinearFilter;
  fleece.generateMipmaps=true;fleece.needsUpdate=true;
  function bear(x,y,z,yaw,rabbit,scale=1){
    const stand=at(T,root,[x,y,z],yaw);stand.scale.setScalar(scale);
    const parts=batch(T,stand,rabbit?'Conejo de lino':'Oso de felpa',{...soft,map:fleece,bumpMap:fleece,bumpScale:.0008});
    const {tube,block,finish}=parts,period=rabbit?.098:.148;
    // Scale each panel before turning it. A whole number of tiles around
    // the equator avoids a discontinuity on the reverse of the ears.
    function ball(col,x,y,z,rx,ry,rz,n){
      const g=parts.ball(col,x,y,z,rx,ry,rz,n),uv=g.attributes.uv;
      const perimeter=Math.max(1,Math.round(PI*(rx+rz)/period));
      for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*perimeter,uv.getY(i)*PI*(ry+rz)*.5/period);
      return g;
    }
    const c=rabbit?'#ddc9aa':'#b98961',pad=rabbit?'#bd8063':'#d9b795';
    const head=g=>g.translate(0,-.183,0).rotateZ(rabbit?-.091:.084)
      .rotateY(rabbit?.193:-.13).translate(0,.183,0);
    ball(c,0,.101,0,.085,.105,.07,24);
    head(ball(c,0,.231,0,.096,.088,.085,32));
    for(const s of [-1,1]){
      const h=rabbit?.087:.036,lean=rabbit?(s>0?-.44:.20):-.32*s;
      const ear=g=>head(g.rotateZ(lean).translate(s*.056,.28+h*.7,-.004));
      ear(ball(c,0,0,0,.033,h,.026,24));
      ear(ball(pad,0,0,.017,.021,h*.76,.012,24));
      head(ball(ink,s*.035,.237,.078,.0075,.0085,.007,12));
      head(ball(bone,s*.035-.002,.24,.084,.002,.002,.002,8));
      ball(c,0,0,0,.035,.067,.04,20).rotateX(-.42).rotateZ(-s*.23)
        .translate(s*.081,.112,.032);
      ball(c,s*.059,.042,.061,.047,.044,.077,24);
      ball(pad,s*.059,.045,.128,.031,.032,.014,20);
      // Blanket stitch on each pad. The thread lies on the ellipsoid.
      for(let j=0;j<14;j++){
        const a=j*PI/7;
        const stitch=t=>[s*.059+.025*cos(t),.045+.026*sin(t),.1362];
        tube(bone,[stitch(a),stitch(a+.12),stitch(a+.24)],.00093,2,4);
      }
    }
    head(ball(bone,0,.205,.076,.044,.033,.026,24));
    head(ball('#49332a',0,.213,.101,.012,.008,.006,18));
    head(tube('#5f4031',[[0,.209,.102],[0,.199,.102],[.008,.196,.1]],.0015));
    head(tube('#5f4031',[[0,.199,.102],[-.006,.195,.100],[-.011,.197,.100]],.0014,6));
    const scarf=rabbit?sage:'#8b4e3c';
    ball(scarf,0,.164,0,.081,.017,.071,24);
    const tuck=g=>g.rotateZ(.18).rotateX(.10).translate(.033,.127,.069);
    tuck(block(scarf,0,0,0,.034,.078,.013,.006));
    for(const dy of [-.031,-.026])tuck(block(bone,0,dy,.0065,.027,.0015,.0006));
    for(let i=-3;i<=3;i++){
      const dx=.004*i;
      tuck(tube(scarf,[[dx,-.036,0],[dx-.001,-.043,.001],[dx+.001,-.050+.002*sin(i),.004]],.00145,4,5));
    }
    // The stuffed seat and both feet flatten against the actual support.
    const mesh=finish(),g=mesh.geometry,{position:p,color}=g.attributes;
    for(let i=0;i<p.count;i++){
      const v=Math.max(0,p.getY(i));
      // Local tangent of the bench crown at the seated position. Limit
      // the adjustment to the very bottom of the stuffing.
      const slope=rabbit?-.016*p.getX(i)-.026*p.getZ(i):0;
      p.setY(i,v+slope*Math.max(0,1-v/.02));
      const ao=1-.36*Math.exp(-v/.015)-.2*Math.exp(-Math.abs(v-.159)/.014);
      color.setXYZ(i,ao*color.getX(i),ao*color.getY(i),ao*color.getZ(i));
    }
    mesh.material.color.setScalar(1.22);
    if(!rabbit)contacts(T,stand,[[-.059,0,.062,.060,.086],[.059,0,.062,.060,.086]]);
  }
  bear(18.17,.45,-7.84,-1.69,false,.85);
  bear(14.135,.4859,-8.836,-.16,true,1.04);
  const b=batch(T,root,'Juegos de madera');
  pictureBooks(T,root);
  // The train sits on the 52 cm table. Keep the 15 cm pitch and the
  // existing colours, but leave air under the deck and through the cab.
  const wheel='#835639',maple='#d9b386',teal='#436867';
  for(let i=0;i<3;i++){
    const x=15.252+i*.15,y=.52,z=-7.065;
    b.block(oak,x,y+.036,z,.133,.023,.076,.007);
    for(const s of [-1,1]){
      const axle=x+s*.041;
      b.put(new T.CylinderGeometry(.004,.004,.094,8).rotateX(PI/2),wheel,axle,y+.024,z);
      for(const k of [-1,1]){
        // Even segment count divisible by four seats the rim on the table.
        const rim=b.turn(wheel,0,0,0,[[0,-.007],[.022,-.007],[.024,-.005],[.024,.005],[.022,.007],[0,.007]],20);
        rim.rotateX(k*PI/2).translate(axle,y+.024,z+k*.046);
        b.put(new T.CylinderGeometry(.008,.009,.003,12).rotateX(k*PI/2),maple,axle,y+.024,z+k*.0545);
        b.put(new T.CylinderGeometry(.003,.003,.0015,8).rotateX(k*PI/2),wheel,axle,y+.024,z+k*.05675);
      }
    }
    if(i===0){
      b.block(cognac,x+.031,y+.063,z,.059,.031,.068,.004);
      for(const side of [-1,1])for(const dx of [.008,.054])
        b.drum(cognac,x+dx,y+.097,z+side*.027,.006,.041,.006,10);
      b.block(sage,x+.031,y+.122,z,.074,.012,.08,.005);
      const tank=(dx,r,w,c)=>b.put(new T.CylinderGeometry(r,r,w,24).rotateZ(PI/2),c,x+dx,y+.075,z);
      tank(-.033,.028,.069,teal);
      for(const dx of [-.059,-.012])tank(dx,.0286,.004,maple);
      tank(-.069,.023,.003,oak);tank(-.072,.009,.003,bone);
      b.turn(wheel,x-.044,y+.1,z,[[.008,0],[.008,.014],[.014,.024],[.014,.028],[.009,.028],[.006,.017],[0,.017]],16);
      b.turn(maple,x-.044,y+.1,z,[[.012,.020],[.0144,.024],[.014,.024]],16);
    }else{
      // Stacking pieces on pegs (render 8), each seated on its lower neighbour.
      for(const side of [-1,1]){
        const peg=x+side*.029;
        if(side>0){
          b.block(i===1?teal:cognac,peg,y+.0685,z,.05,.042,.053,.004);
        }else{
          b.drum(i===1?'#d79e59':sage,peg,y+.0595,z,.026,.024,.026,16);
          b.drum(maple,peg,y+.0805,z,.023,.018,.023,16);
        }
        b.drum(oak,peg,y+.096,z,.007,.013,.007,12);
      }
      b.block(wheel,x-.075,y+.033,z,.026,.008,.012);
    }
  }
  const train=b.finish(),geometry=train.geometry,{position:p}=geometry.attributes;
  const grain=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i++){
    grain[2*i]=p.getX(i)*2+p.getZ(i)*3;
    grain[2*i+1]=p.getY(i)*11-p.getZ(i)*9;
  }
  geometry.setAttribute('uv',new T.BufferAttribute(grain,2));
  train.material.map=fleece;train.material.color.setScalar(1.22);
}

const pots=[[4.85,-10.36,.98],[13.84,-10.34,.83]];
function terrace(T,root){
  const b=batch(T,root,'Terraza · barro, teca y vajilla');
  const green=batch(T,root,'Terraza · olivos y aromáticas',{roughness:.8,side:T.DoubleSide});
  let seed=76214;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const tone=(g,i,f)=>{
    const c=g.attributes.color;
    c.setXYZ(i,f*c.getX(i),f*c.getY(i),f*c.getZ(i));
  };
  // One 16 KiB noise tile. Stretch along bark and teak fibres, isotropic
  // across the porous clay and potting soil. Mipmaps filter distant grain.
  let grainSeed=7911;
  const noise=new T.DataTexture(Uint8Array.from({length:128*128},()=>
    (grainSeed=Math.imul(grainSeed,1664525)+1013904223)>>>24),128,128,T.RedFormat);
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.magFilter=T.LinearFilter;noise.minFilter=T.LinearMipmapLinearFilter;
  noise.generateMipmaps=true;noise.needsUpdate=true;
  const detail=[];
  function grain(mesh,samples){
    const data=new Float32Array(mesh.geometry.attributes.position.count*3);
    data.set(samples);
    mesh.geometry.setAttribute('grainUv',new T.BufferAttribute(data,3));
    mesh.material.customProgramCacheKey=()=>'terraza-fibras';
    mesh.material.onBeforeCompile=shader=>{
      shader.uniforms.grainMap={value:noise};
      shader.vertexShader='attribute vec3 grainUv; varying vec3 vGrain;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\n vGrain=grainUv;');
      shader.fragmentShader='uniform sampler2D grainMap; varying vec3 vGrain;\n'+shader.fragmentShader
        .replace('#include <color_fragment>',`
          #include <color_fragment>
          float fibres=texture2D(grainMap,vGrain.xy).r-.5;
          float flecks=texture2D(grainMap,vGrain.xy*.243).r-.5;
          diffuseColor.rgb*=max(.15,1.+vGrain.z*(fibres+.48*flecks));
        `);
    };
  }
  // Align each graft with the actual curved stem, including near the elbow.
  // Fluted bark tapers towards the tips. No extra material or texture pass.
  function branch(points,r,color,trunk=false,steps=trunk?16:6){
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    const n=trunk?20:5;
    const g=b.put(new T.TubeGeometry(path,steps,r,n,false),color);
    const p=g.attributes.position,normal=g.attributes.normal;
    for(let i=0;i<p.count;i++){
      const t=Math.floor(i/(n+1))/steps;
      const a=i%(n+1)*2*PI/n;
      const rib=trunk?.14*sin(5*a+2*t)+.06*cos(3*a-5*t):0;
      // The collar flares where the roots start to emerge from the soil.
      const collar=trunk?.61*Math.exp(-19*t)*(1+.57*sin(5*a+1.6)):0;
      const taper=(trunk?.48:.12)*Math.pow(t,6);
      const dr=r*((trunk?1.52:1)-.68*t+rib+collar-taper-1);
      p.setXYZ(i,p.getX(i)+dr*normal.getX(i),p.getY(i)+dr*normal.getY(i),p.getZ(i)+dr*normal.getZ(i));
      tone(g,i,(.84+rib*1.6+.12*t)*(trunk?1-.51*Math.exp(-22*t):1));
      detail.push((i%(n+1)/n+.026*sin(9*t+2*a))*(trunk?2:1),t*(trunk?1.52:.31),trunk?.9:.42);
    }
    if(trunk)g.computeVertexNormals();
    return path;
  }
  const flex=[],blade=[];
  function plant(x,y,z,s,tree){
    const c=tree?'#b9704d':'#d7c6ad';
    const profile=[[.146,0],[.159,.006],[.163,.03],[.212,.25],[.218,.326],[.227,.332],[.227,.36],[.222,.365],[.202,.365],[.201,.329]];
    const pot=b.turn(c,x,y,z,profile.map(([u,v])=>[u*s,v*s]),tree?40:24);
    for(let i=0;i<pot.attributes.position.count;i++){
      const row=i%profile.length;
      const a=Math.floor(i/profile.length)*2*PI/(tree?40:24);
      tone(pot,i,[.52,.62,.75,1,.75,.91,1,1.08,.96,.33][row]+.038*sin(6*a+row)+.045*cos(3*a));
      // Follow the turn of the lip, not just its height. Otherwise the
      // horizontal edge stretches a single row of pores along the radius.
      detail.push(a/(2*PI)*(tree?8:3),(profile[row][1]+(row>6?.227-profile[row][0]:0))*s*4,.31);
    }
    // Keep branch growth independent from the local relief of the compost.
    let earthSeed=Math.floor(x*103+z*13);
    const earth=()=>((earthSeed=Math.imul(earthSeed,1664525)+1013904223>>>0)/4294967296);
    const soil=tree?b.turn('#513d2d',x,y,z,[[.202,.328],[.202,.340],[.173,.340],[.114,.340],[.065,.343],[0,.343]]
      .map(([r,h])=>[r*s,h*s]),32):b.drum('#513d2d',x,y+.333*s,z,.201*s,.014*s);
    const surface=soil.attributes.position;
    for(let i=0;i<surface.count;i++){
      const u=surface.getX(i)-x,v=surface.getZ(i)-z;
      if(tree){
        const row=i%6;
        if(row>=2&&row<5)surface.setY(i,surface.getY(i)+.0023*s*sin(78*u+134*v));
        tone(soil,i,[.22,.47,.95,1,.48,.21][row]*(.88+.24*earth()));
      }else tone(soil,i,Math.hypot(u,v)<.01?.53:1);
      detail.push(u*2.7,v*2.7,1.41);
    }
    if(tree)soil.computeVertexNormals();
    for(let i=0;i<(tree?52:9);i++){
      const rng=i<23?rand:earth;
      const a=i*2.39,d=(.055+.132*Math.sqrt(rng()))*s,r=(.005+rng()*.009)*s;
      const chip=new T.OctahedronGeometry(r,0).scale(.85+.48*earth(),.61,.62+.3*earth()).rotateY(a).rotateZ(.71*sin(i));
      b.put(chip,['#80624c','#604839','#4a352a','#92775c'][i%4],x+d*sin(a),y+.34*s,z+d*cos(a));
      const p=chip.attributes.position;
      for(let k=0;k<p.count;k++)detail.push(p.getX(k)*4,p.getZ(k)*4,.65);
    }
    const trunk=[[0,.33,0],[.012,.56,.025],[-.03,.82,.018],[.006,1.08,-.02]];
    const world=([u,v,w])=>[x+u*s,y+v*s,z+w*s];
    const bole=tree&&branch(trunk.map(world),s*.03,'#76624e',true);
    if(tree)for(let j=0;j<5;j++){
      const a=2*PI*j/5+.28*sin(23*j+x);
      const root=(r,h,turn=0)=>world([r*cos(a+turn),h,r*sin(a+turn)]);
      branch([root(.018,.403),root(.049,.364),root(.075,.343,.115),
        root(.107+.02*sin(a*2),.329,.14)],s*(.011+.005*earth()),'#66503b',false,4);
    }
    // Olive leaves grow in opposed pairs. A slightly brighter ridge picks
    // up the light as the shoot turns, with a silvery underside in shade.
    const leaf=new T.BufferGeometry();
    const shape=[0,0,0,-1,.22,-.07,0,.47,-.15,1,.22,.09,-1,.72,.07,1,.72,.18,.08,1,.42];
    leaf.setAttribute('position',new T.Float32BufferAttribute(shape,3));
    leaf.setIndex([0,1,2,0,2,3,1,4,2,4,6,2,2,5,3,2,6,5]);leaf.computeVertexNormals();
    const colors=tree?['#556d48','#849665','#9fa878','#627349','#5d7752','#899962']:
      ['#596846','#768864','#95a378','#647050','#698056','#8b9974'];
    for(let i=0;i<(tree?10:11);i++){
      const a=i*2.4,r=tree?.15+rand()*.16:.1+rand()*.14;
      const base=tree?bole.getPointAt(.51+.49*i/9).toArray():world([0,.34,0]);
      const tip=world([r*cos(a),tree?1.08+i*.039+rand()*.19:.57+rand()*.36,r*sin(a)]);
      const mid=[x+.8*(tip[0]-x),(base[1]+tip[1])*.5,z+.69*(tip[2]-z)];
      const limb=branch([base,mid,tip],s*(tree?.012:.004),tree?'#756247':sage);
      for(let j=0;j<5;j++){
        const t=.32+.17*j,v=a+j*2.4;
        const p=limb.getPointAt(t).toArray();
        const q=[p[0]+s*.117*sin(v),p[1]+s*(.09+.13*rand()),p[2]+s*.117*cos(v)];
        const twig=green.tube('#756e49',[p,q],s*.002,1,4);
        for(let k=0;k<twig.attributes.position.count;k++){flex.push(k<5?0:s);blade.push(0,-1);}
        const pairs=tree?7:4;
        for(let k=0;k<pairs;k++)for(let side=0;side<2;side++){
          const f=(k+.65)/pairs,a=v+k*1.54+side*PI+.17*rand();
          const g=leaf.clone().scale(s*(tree?.0115:.019),s*(.068+.038*rand()),s*.015)
            .rotateY(.67*sin(5*a+i)).rotateX(.76+rand()*.99-.28*f).rotateY(a);
          green.put(g,colors[Math.floor(rand()*colors.length)],...p.map((m,d)=>m+(q[d]-m)*f));
          for(let l=0;l<7;l++){
            blade.push(l===6?0:shape[3*l],shape[3*l+1]);
            tone(g,l,[.53,.81,1.06,.78,.87,.94,1.14][l]*(.8+.26*f));
            flex.push(s*(f+(l===6?.48:l===0?0:.18)));
          }
        }
      }
    }
  }
  for(const [x,z,s] of pots)plant(x,-.01,z,s,true);
  plant(8.86,.75,-9.72,.4,false);
  plant(5.748,.75,-9.51,.33,false);
  // Retain the three armchairs in plan. Add curving upholstered backs,
  // loose contrast cushions and teak arm rests within the fixed envelope.
  for(const [i,[x,z]] of [[11.28,-9.59],[12.139,-9.59],[12.863,-10.303]].entries()){
    const bench=at(T,root,[x,0,z],i===2?-PI/2:PI);
    const f=batch(T,bench,'Terraza · respaldo de lino '+(i+1),soft);
    const pad=f.block('#d9cdb6',0,.485,0,.565,.13,.61,.05);
    const p=pad.attributes.position;
    for(let k=0;k<p.count;k++){
      const x=p.getX(k),z=p.getZ(k),y=p.getY(k);
      // Flat underside on the exported seat, crown only on the top.
      if(y>.485)p.setY(k,y+.016*cos(5.4*x)*cos(5.4*z));
      tone(pad,k,.76+.24*(y-.42)/.13);
    }
    pad.computeVertexNormals();
    // Two sewn panels, fuller in the middle and drawn in at the piping.
    // The lower edge follows the actual triangulated cushion underneath.
    const nx=14,ny=10,vertices=[],index=[],shades=[],seam=[];
    const down=new T.Vector3(0,-1,0),ray=new T.Raycaster(),seat=new T.Mesh(pad);
    for(const side of [1,-1]){
      const start=vertices.length/3;
      for(let j=0;j<=ny;j++)for(let k=0;k<=nx;k++){
        const u=-cos(k*PI/nx),v=-cos(j*PI/ny),full=((1-u*u)*(1-v*v))**.35;
        const fold=.007*sin(u*14+2.6*v+i)*v**4+.004*cos(13*v+3*u+i)*u**6;
        const x=.012*(i-1)+.262*u*(1-.055*(1-v*v)-.035*(u*v)**8);
        const z=Math.max(-.3223,-.210-.045*v+side*.108*full+fold);
        let y=.707+.15*v+.011*Math.max(0,v)*(u*u-.65)+.005*sin(u*5+i)*v*v;
        if(y<.583){
          ray.set(new T.Vector3(x,.65,z),down);
          const hit=ray.intersectObject(seat)[0];
          if(hit)y=Math.max(y,hit.point.y+.0024);
        }
        vertices.push(x,y,z);
        shades.push((.64+.36*Math.min(1,(v+1)*1.6))*(.82+.18*full));
        if(side===1){
          const point=[x,y,z];
          if(!j)seam[k]=point;
          else if(k===nx)seam[nx+j]=point;
          else if(j===ny)seam[2*nx+ny-k]=point;
          else if(!k)seam[2*nx+2*ny-j]=point;
        }
        if(!k||!j)continue;
        const d=start+j*(nx+1)+k,c=d-1,b=d-nx-1,a=b-1;
        if(side===1)index.push(a,b,d,a,d,c);else index.push(a,d,b,a,c,d);
      }
    }
    const back=new T.BufferGeometry();
    back.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    back.setIndex(index);back.computeVertexNormals();
    f.put(back,i===1?'#ac7556':'#919275');
    shades.forEach((v,k)=>tone(back,k,v));
    f.tube(i===1?'#906247':'#74775f',[...seam,seam[0]],.002,48,4);
    for(const s of [-1,1])f.block(oak,s*.326,.605,.006,.062,.015,.565,.007);
    const chair=f.finish(),coords=[],points=chair.geometry.attributes.position;
    for(let k=0;k<points.count;k++){
      const x=points.getX(k),y=points.getY(k),z=points.getZ(k);
      if(Math.abs(x)>.29)coords.push((x+y)*3.2,z*.22,.47);
      else coords.push((x+.38*z)*4.2,(y+.85*z)*4.2,.46);
    }
    grain(chair,coords);
  }
  // Rimmed stoneware, concentric foot and orange skins.
  const bowl=b.turn('#d1baa0',11.61,.38,-10.44,[[.064,0],[.064,.009],[.117,.028],[.156,.067],[.153,.071],[.143,.067],[.112,.037],[.035,.015],[0,.015]],44);
  const rim=bowl.attributes.position;
  for(let k=0;k<rim.count;k++){
    const row=k%9,angle=2*PI*Math.floor(k/9)/44;
    if(row>1&&row<6)rim.setY(k,rim.getY(k)+.00085*sin(5*angle+.67)*sin(2*angle));
    tone(bowl,k,[.46,.68,.85,.96,1.1,.83,.57,.45,.39][row]);
    detail.push(6*angle/(2*PI),row*.19,.22);
  }
  bowl.computeVertexNormals();
  for(let i=0;i<7;i++){
    const a=PI*i/3+.21+.028*sin(3*i),d=i===6?0:.083+.002*sin(1.7*i);
    const x=11.61+d*cos(a),z=-10.44+d*sin(a),r=.037+.003*rand();
    // At tangency with the conical inside the centre is one radius
    // perpendicular to the wall. The central fruit rests on the flat.
    const slope=.022/.077,y=.395+(d?(d-.035)*slope+r*Math.hypot(1,slope):r);
    // Preserve the spherical coordinates for the pores of the peel.
    const skin=new T.SphereGeometry(r,20,10),uv=skin.attributes.uv;
    const fruit=b.put(skin,['#e18a28','#df9733','#ed9c36','#d98422'][i%4],x,y,z);
    const p=fruit.attributes.position;
    for(let k=0;k<p.count;k++){
      // Concentrate the parallels at the visible crown. Preserve the pole,
      // equatorial radius and the contact with the inside of the bowl.
      const t=1-uv.getY(k),theta=PI*(t<=.7?t*5/7:.5+(t-.7)*5/3);
      const h=cos(theta),arc=r*sin(theta);
      const angle=2*PI*uv.getX(k),dimple=Math.pow(Math.max(0,h),14);
      p.setXYZ(k,x-arc*cos(angle),y+r*h,z+arc*sin(angle));
      tone(fruit,k,.71+.33*h+.055*sin(angle*5+i)*(1-h*h)-.28*dimple);
      p.setY(k,p.getY(k)-.003*dimple+.0011*sin(angle*3+i)*(1-h*h)*Math.max(h,0));
      detail.push(uv.getX(k)*4,uv.getY(k)*2,.235);
    }
    fruit.computeVertexNormals();
    // Five low sepals follow the dimple, with a stub where the stem was cut.
    const calyx=b.put(new T.CylinderGeometry(.002,.005,.0024,15,1,true),'#61703d',x,y+r-.0018,z);
    const cap=calyx.attributes.position;
    for(let j=0;j<cap.count;j++){
      const u=cap.getX(j)-x,v=cap.getZ(j)-z;
      const lobe=1+.38*cos(5*Math.atan2(v,u)+i)*(u*u+v*v)/.005**2;
      cap.setXYZ(j,x+lobe*u,cap.getY(j),z+lobe*v);
      detail.push(0,0,0);
    }
    calyx.computeVertexNormals();
    const stub=b.drum('#716134',x,y+r+.0003,z,.0015,.0036,.0023,6);
    for(let j=0;j<stub.attributes.position.count;j++)detail.push(0,0,0);
    if(i===2||i===5){
      const leaf=new T.SphereGeometry(1,10,5).scale(.026,.0011,.01);
      const p=leaf.attributes.position;
      for(let j=0;j<p.count;j++){
        const u=p.getX(j)/.026;
        p.setY(j,p.getY(j)+.005*(1-u*u)-.002*Math.abs(p.getZ(j))/.01);
        p.setZ(j,p.getZ(j)*(.87-.46*u*u));
        detail.push(u*.5,p.getZ(j)*18,.17);
      }
      leaf.computeVertexNormals();
      leaf.rotateX(.42).rotateZ(.32).rotateY(a);
      b.put(leaf,'#566d3a',x+.024*cos(a),y+r+.007,z-.024*sin(a));
    }
  }
  // Two 101 mm square covers over the original dark drains in house.bin.
  for(const x of [6.91709,12.29166]){
    const z=-8.922367,c='#aa9e8e';
    for(const s of [-1,1]){
      b.block(c,x,-.0076,z+s*.046,.099,.0012,.007);
      b.block(c,x+s*.046,-.0076,z,.007,.0012,.085);
      b.drum('#62594f',x+s*.046,-.00695,z,.0019,.00025,.0019,8);
    }
    for(let j=-4;j<=4;j++)b.block('#91897f',x+j*.009,-.0077,z,.0046,.001,.085);
  }
  grain(b.finish(),detail);
  const leaves=green.finish();
  leaves.geometry.setAttribute('flex',new T.Float32BufferAttribute(flex,1));
  leaves.geometry.setAttribute('blade',new T.Float32BufferAttribute(blade,2));
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const wind={value:0};
  leaves.onBeforeRender=()=>{wind.value=reduced?.matches?0:performance.now()*.001;};
  leaves.material.customProgramCacheKey=()=>'terraza-olivo';leaves.material.userData.shaped=true;
  leaves.material.onBeforeCompile=shader=>{
    shader.uniforms.wind=wind;
    shader.vertexShader='attribute float flex; attribute vec2 blade; varying vec2 bladeCoord; uniform float wind;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        bladeCoord=blade;
        float gust=sin(wind*1.46+position.x*2.7+position.z)+.37*sin(wind*3.1+position.y*6.);
        transformed.xz+=flex*gust*vec2(.0022,.0014);
      `);
    shader.fragmentShader='varying vec2 bladeCoord;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if(bladeCoord.y>=0.){
        float u=abs(bladeCoord.x),v=bladeCoord.y;
        float edge=4.*v*(1.-v)*(.87+.16*v);
        float aa=max(.012,fwidth(bladeCoord.x));
        if(u>edge)discard;
        float rib=1.-smoothstep(.012,.036+aa,u);
        float veins=sin(105.*(v-.098*u));
        diffuseColor.rgb*=vec3(.73,1.07,1.1)*(1.+.3*rib*min(1.,.092/aa)+.04*veins*(1.-smoothstep(.1,.45,aa)));
        if(!gl_FrontFacing)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.31,.43,.35),.29);
      }
    `);
  };
}

// One original print used as a desktop background and projected slide.
function landscape(T){
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=576;
  const g=canvas.getContext('2d',{willReadFrequently:true});
  const grad=g.createLinearGradient(0,0,0,576);
  for(const [h,c] of [[0,'#2d516c'],[.47,'#ec9c74'],[.595,'#fed89d'],[.6,'#89b2a7'],[1,'#0e455b']])grad.addColorStop(h,c);
  g.fillStyle=grad;g.fillRect(0,0,1024,576);
  g.fillStyle='#ffecb6';g.beginPath();g.arc(672,270,64,0,2*PI);g.fill();
  for(let k=0;k<3;k++){
    g.fillStyle=['#a67474','#7f6165','#574758'][k];g.beginPath();g.moveTo(0,345);
    for(let x=0;x<=1024;x+=2){
      const slope=Math.max(0,1-x/(610-118*k),1-(1024-x)/(305-57*k));
      g.lineTo(x,345-slope*(194-37*k+22*sin(.03*x+k)+31*sin(.012*x)+2*sin(x*.13)));
    }
    g.lineTo(1024,345);g.fill();
  }
  for(let i=0;i<520;i++){
    const x=512+508*sin(i*1.294),y=346+(i*29.31)%230;
    g.fillStyle=Math.abs(x-672)<70+20*sin(i)?'#ffcd8e9c':'#d9ece524';
    g.fillRect(x,y,5+22*(1+sin(i*4.44)),1+(y-346)/160);
  }
  for(const [x,h,y] of [[275,118,439],[821,46,386],[883,57,398]]){
    g.fillStyle='#faf1dc';g.beginPath();g.moveTo(x,y-h);g.lineTo(x,y-6);g.lineTo(x-h*.55,y-6);g.fill();
    g.beginPath();g.moveTo(x+4,y-.85*h);g.lineTo(x+4,y-8);g.lineTo(x+.34*h,y-8);g.fill();
    g.fillStyle='#493943';g.fillRect(x-.54*h,y,h*.93,5);
  }
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex;
}

// Ground the small, unbaked pieces with a single soft mask per group.
function contacts(T,parent,points,outdoor=false){
  const pos=[],rgb=[],idx=[];
  for(const [x,y,z,rx,rz] of points){
    const base=pos.length/3;
    for(const [r,a] of [[.001,.48],[.64,.33],[1,0]]){
      for(let j=0;j<20;j++){
        const f=j*PI*.1;
        pos.push(x+rx*cos(f)*r,y+.00045,z+rz*sin(f)*r);rgb.push(.024,.012,.008,a);
      }
    }
    for(let i=0;i<40;i++){
      const a=base+i,b=a+(i%20===19?-19:1);
      idx.push(a,b,a+20,a+20,b,b+20);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,4));geo.setIndex(idx);
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  mesh.name='Objetos · sombras de apoyo';mesh.userData.shadowOnly=true;mesh.userData.outdoor=outdoor;
  parent.add(mesh);
}

// Loft a stack of rounded profiles upward, closing the last one at the top.
// Half extents, height, corner radius and optional centre shift in metres.
function keyShell(T,levels,steps=2){
  const pts=[],idx=[],n=4*(steps+1);
  for(const [rx,rz,y,r,shift=0] of levels){
    const b=pts.length/3;
    for(let i=0;i<n;i++){
      const side=Math.floor(i/(steps+1)),angle=(side+i%(steps+1)/steps)*PI/2;
      const dx=r?(side===0||side===3?1:-1)*(rx-r)+r*cos(angle):rx*cos(i*2*PI/n);
      const dz=r?(side<=1?1:-1)*(rz-r)+r*sin(angle):rz*sin(i*2*PI/n);
      pts.push(shift+dx,y,dz);
      const j=b+i,k=b+(i+1)%n;
      if(b)idx.push(j-n,j,k-n,k-n,j,k);
    }
  }
  const end=pts.length/3;
  pts.push(levels.at(-1)[4]||0,levels.at(-1)[2],0);
  for(let i=0;i<n;i++)idx.push(end-n+i,end,end-n+(i+1)%n);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setIndex(idx);g.computeVertexNormals();
  return g;
}

function mouse(T,keys,metal,x,y,z){
  const add=(target,col,rows)=>target.put(keyShell(T,rows,7),col,x,y,z);
  add(keys,'#676259',[[.045,.021,0],[.048,.024,.002]]);
  add(metal,'#bab5ae',[[.048,.024,.002],[.052,.027,.005],[.053,.0275,.008]]);
  add(keys,'#615c58',[[.0525,.027,.008],[.0528,.027,.009]]);
  add(keys,'#f3efe9',[
    [.053,.0275,.009],[.054,.028,.011],[.053,.027,.015,0,-.001],
    [.045,.024,.021,0,-.004],[.034,.020,.026,0,-.007],
    [.020,.013,.030,0,-.009],[.008,.005,.0315,0,-.010]
  ]);
  keys.tube('#8b8580',[[x+.054,y+.011,z],[x+.052,y+.015,z],[x+.041,y+.021,z],
    [x+.027,y+.026,z],[x+.011,y+.030,z],[x+.002,y+.031,z]],.00055,18,5);
  keys.ball('#716a64',0,0,0,.013,.002,.005,16).rotateZ(-.284).translate(x+.020,y+.0275,z);
  keys.put(new T.CylinderGeometry(.008,.008,.006,24).rotateX(PI/2),'#bfbbb4',x+.020,y+.024,z);
  keys.put(new T.CylinderGeometry(.0082,.0082,.004,24).rotateX(PI/2),'#827e78',x+.020,y+.024,z);
}

function keyboard(T,c9,z,top,keys){
  // Caps and ink share the same staggered layout and variable widths.
  const canvas=document.createElement('canvas'),pitch=64;
  canvas.width=15*pitch;canvas.height=6*pitch;
  const g=canvas.getContext('2d',{willReadFrequently:true});
  g.textAlign='center';g.textBaseline='middle';g.fillStyle='#57534e';
  const lines=[
    'esc F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 ●',
    "º 1 2 3 4 5 6 7 8 9 0 ' ¡ ←",
    '⇥ Q W E R T Y U I O P \` + ↵',
    '⇪ A S D F G H J K L Ñ ´ Ç ↵',
    '⇧ < Z X C V B N M , . - ↑ ⇧',
    'fn ⌃ ⌥ ⌘ _ ⌘ ⌥ ← ↓ →'
  ];
  const step=.0177;
  lines.forEach((line,i)=>{
    const row=line.split(' '),first=[1.5,1,1.35,1.7,1.2,1.25][i];let cursor=0;
    row.forEach((key,j)=>{
      const width=j===0?first:j===row.length-1?15-cursor:key==='_'?5.75:1;
      const centre=cursor+width/2,d=width*step/2-.00072;
      cursor+=width;
      if(key==='↵'){
        // The Spanish ISO return key occupies the end of two rows.
        if(i===2)return;
        const path=new T.Shape(),left=.0012,right=width*step-.0012;
        path.moveTo(-.0074,-left);path.lineTo(.0095,-left);
        path.lineTo(.0095,-left+.35*step);path.lineTo(.0243,-left+.35*step);
        path.lineTo(.0243,-right);path.lineTo(-.0074,-right);path.closePath();
        const enter=new T.ExtrudeGeometry(path,{depth:.0041,bevelSegments:1,bevelSize:.00045,bevelThickness:.00045});
        keys.put(enter.rotateX(-PI/2),'#f7f5ef',4.675-i*.0169,top+.00845,z+(cursor-width-7.5)*step);
        g.font='24px sans-serif';g.fillText(key,centre*pitch,i*pitch);return;
      }
      const cap=keyShell(T,[[.0078,d,.008,.0018],[.0076,d-.0002,.0123,.0017],[.007,d-.0008,.013,.0013]]);
      keys.put(cap,'#f7f5ef',4.675-i*.0169,top,z+(centre-7.5)*step);
      if(key==='_')return;
      g.font=(key.length>1?'16px':'22px')+' sans-serif';
      g.fillText(key,centre*pitch,(i+.5)*pitch);
    });
  });
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const geo=new T.PlaneGeometry(step*15,.0169*6)
    .rotateY(-PI/2).rotateZ(-PI/2).translate(4.675-.0169*2.5,top+.01325,z);
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({map,alphaTest:.28,roughness:.8}));
  mesh.name='Despacho · serigrafía de teclas';c9.add(mesh);
}

function desk(T,root,print,controls){
  const c9=at(T,root,[0,0,0]),top=.76,z=-7.46;
  const b=batch(T,c9,'Despacho · ordenador y periféricos',metal);
  const keys=batch(T,c9,'Despacho · teclas y cableado');
  const x=4.865,y=top+.3016;
  b.block('#bcb7ad',x+.01,y-.027,z,.019,.376,.548,.009);
  b.block('#ede8df',x-.0002,y,z,.001,.318,.542);
  b.block('#a59e95',x+.038,top+.003,z,.156,.006,.138,.003);
  b.block('#bcb7ad',x+.058,top+.126,z,.013,.25,.124,.006);
  b.block('#bcb7ad',x+.033,top+.24,z,.061,.041,.093,.006);
  b.block('#bcb7ad',4.632,top+.004,z,.115,.008,.279,.004);
  keys.ball('#2f3133',x-.0013,y+.153,z,.0018,.003,.003,10);
  keyboard(T,c9,z,top,keys);
  mouse(T,keys,b,4.63,top,z+.235);
  // Lift the lead over the rolled rim, then turn it into the rubber insert.
  // The cut end is hidden in the insert, above the finished desktop.
  keys.tube('#716b65',[[4.918,top+.186,z],[4.961,top+.049,z+.024],
    [4.989,top+.010,z+.070],[4.995,top+.0047,z+.09],[4.998,top+.0037,z+.11],[5.003,top+.0036,z+.145],
    [5.009,top+.0046,z+.193],[5.011,top+.0082,z+.215],[5.012,top+.010,z+.23],
    [5.012,top+.009,z+.235],[5.012,top+.0055,z+.239],[5.012,top+.001,z+.24]],.0033,100,10);
  keys.drum(ink,5.012,top+.0012,z+.24,.016,.0024,.016,36);
  b.turn('#948374',5.012,top,z+.24,[[.019,0],[.019,.0018],[.0184,.0026],
    [.0177,.0029],[.016,.0029],[.0155,.0023],[.0155,.001]],40);
  const screen=new T.Mesh(new T.PlaneGeometry(.5224,.2938),new T.MeshBasicMaterial({map:print}));
  screen.rotation.y=-PI/2;screen.position.set(x-.0016,y,z);c9.add(screen);
  const state={name:'Ordenador',media:true,goal:1};
  screen.name='Escritorio · monitor '+z;screen.userData.media=state;
  controls.push(()=>{
    const level=state.goal?1.22:.013;
    if(screen.material.color.r===level)return;
    screen.material.color.setScalar(level);
    return true;
  });
  // Leave the C9 mushroom lamp clear of the stationery.
  const center=-7.948;
  const leather='#97573b';
  for(const height of [.0015,.0205])keys.block(leather,4.691,top+height,center,.224,.003,.159,.00145);
  keys.block(leather,4.691,top+.011,center-.077,.224,.021,.006,.003);
  keys.block('#e5d7c1',4.691,top+.011,center+.001,.218,.016,.152,.001);
  for(const dh of [.006,.0095,.014,.017])keys.block('#cdbda8',4.691,top+dh,center+.001,.2184,.0002,.1524);
  keys.block('#694532',4.691,top+.0225,center+.051,.224,.001,.006);
  for(const end of [-1,1])keys.block('#694532',4.691+.112*end,top+.0116,center+.051,.001,.022,.006);
  keys.block('#643d29',4.691,top+.0221,center-.069,.22,.0003,.0009);
  keys.block(sage,4.573,top+.0097,center-.035,.02,.00055,.007);
  // A capped pen resting on the book, with turned brass rings and clip.
  const placePen=g=>g.rotateY(-.164).translate(4.69,top+.027,center);
  function barrel(target,c,from,to,r1,r2=r1){
    placePen(target.put(new T.CylinderGeometry(r2,r1,to-from,16).rotateZ(-PI/2),c,(from+to)/2,0,0));
  }
  barrel(b,brass,-.071,-.056,.002,.0045);
  barrel(keys,'#344e4b',-.056,.031,.0045);
  barrel(b,brass,.031,.034,.005);
  barrel(keys,'#344e4b',.034,.071,.005);
  barrel(b,brass,.071,.073,.005,.004);
  placePen(b.tube(brass,[[.069,.004,0],[.066,.007,0],[.041,.006,0],[.039,.0046,0]],.001,10));
  keys.turn('#b8a58d',4.905,top,center,[[.036,0],[.039,.002],[.041,.012],[.041,.099],[.039,.102],[.035,.1],[.034,.009],[0,.009]],36);
  keys.turn('#907760',4.905,top,center,[[.0408,.015],[.0413,.0155],[.0413,.017],[.0408,.0175]],36);
  // Separate, rigid hexagonal pencils. All touch the floor of the cup
  // and stop just inside the rim before fanning out in the air.
  for(let i=0;i<5;i++){
    const a=i*2*PI/5+.32,h=[.149,.122,.138,.156,.129][i];
    const origin=new T.Vector3(4.905+.011*cos(a),top+.0098,center+.011*sin(a));
    const axis=new T.Vector3(.2*cos(a),1,.2*sin(a)).normalize();
    const rotation=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis);
    const col=[sage,cognac,ink,oak,'#53596a'][i];
    function segment(c,from,to,lo,hi){
      const location=origin.clone().addScaledVector(axis,(from+to)*.5);
      keys.put(new T.CylinderGeometry(hi,lo,to-from,6).applyQuaternion(rotation),c,...location.toArray());
    }
    segment(col,0,h,.004,.004);
    segment('#ead0aa',h,h+.011,.004,.0011);
    segment(i===3?ink:col,h+.011,h+.014,.0011,.0002);
  }
  contacts(T,c9,[[4.691,top,center,.165,.118],[4.905,top,center,.056,.056],
    [4.63,top,z+.235,.072,.042],[4.632,top,z,.079,.173],[4.903,top,z,.113,.095]]);
  b.finish();keys.finish();
}

// F06 locates the screens. Only the living room has a recessed lens.
// In the bedroom the beam origin is illustrative, with continuous plaster.
const ports=[
  {label:'salón',point:2,width:1.90,px:5.79166,py:2.428,r:.021,recessed:true},
  {label:'dormitorio',point:0,width:1.60,px:.19965,py:2.508,r:.016,recessed:false}
];
// Cut the plaster only for recessed optics. Keep the baked wall UVs intact.
export function portOpenings(data){
  return ports.filter(p=>p.recessed).map(({point,px,py,r})=>{
    const z=data.installations.ceilingPoints[point][1];
    return `if(abs(houseWorld.x-${px})<.009 && distance(houseWorld.yz,vec2(${py},${z}))<${r})discard;`;
  }).join('\n');
}

// Thin airborne haze. Render the back of the light frustum once and integrate
// inverse-square falloff along the part of the viewing ray inside its six planes.
function projectionLight(T,length,dy,width,r){
  const geom=new T.BoxGeometry(1,1,1),p=geom.attributes.position;
  const slopes=new T.Vector4(dy+width*.28125,-dy+width*.28125,width/2,width/2);
  slopes.addScalar(-r).divideScalar(length);
  for(let i=0;i<p.count;i++){
    const far=p.getX(i)>0;
    p.setXYZ(i,far?length:0,(far?dy:0)+p.getY(i)*(far?width*.5625:2*r),p.getZ(i)*(far?width:2*r));
  }
  const mat=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,side:T.BackSide,depthWrite:false,
    uniforms:{slopes:{value:slopes},reach:{value:length},radius:{value:r}},
    vertexShader:`
      varying vec3 exitAt,eye;
      void main(){
        exitAt=position;eye=cameraPosition-modelMatrix[3].xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform vec4 slopes;
      uniform float reach,radius;
      varying vec3 exitAt,eye;
      void main(){
        vec3 ray=eye-exitAt;
        float len=length(ray);
        ray/=max(len,.00001);
        vec4 gap=radius+exitAt.x*slopes-vec4(exitAt.y,-exitAt.y,exitAt.z,-exitAt.z);
        vec4 rate=vec4(ray.y,-ray.y,ray.z,-ray.z)-ray.x*slopes;
        vec4 t=mix(vec4(len),max(gap,vec4(0.))/max(rate,vec4(.00001)),step(vec4(.00001),rate));
        len=min(len,min(min(t.x,t.y),min(t.z,t.w)));
        if(abs(ray.x)>.00001)len=min(len,((ray.x>0.?reach:0.)-exitAt.x)/ray.x);
        float scatter=.025*max(len,0.)/((.13+exitAt.x)*(.13+exitAt.x+len*ray.x));
        gl_FragColor=vec4(.83,.91,1.,min(.3,scatter));
      }`
  });
  const beam=new T.Mesh(geom,mat);
  beam.userData.lightOnly=true;
  return beam;
}

// Both components retract together. Keep the 22 × 19 mm envelope of the
// original bar, including its end caps, sprung lower lip and fabric clamp.
function screenTrim(T,root,width,drop){
  const bar=batch(T,root,'lastre',{roughness:.43,metalness:.39});
  bar.block('#797066',0,-.0005,0,.020,.017,width+.035,.0035);
  bar.block('#443e38',0,.0078,0,.011,.0034,width+.034,.0014);
  bar.block('#393733',0,-.0085,0,.012,.002,width+.034,.0009);
  for(const s of [-1,1]){
    bar.block('#494742',0,0,s*(width/2+.0205),.022,.019,.006,.0025);
    bar.block('#b8aa97',s*.0098,.0032,0,.0007,.0008,width+.032,.0003);
  }
  // The narrow folded selvedges sit just proud of the matte blackout cloth.
  const cloth=batch(T,root,'lona',soft);
  cloth.block('#18191a',0,0,0,.0034,drop,width+.023);
  for(const s of [-1,1])
    cloth.block('#292a29',0,0,s*(width/2+.014),.004,drop,.005,.00055);
  return [bar.finish(),cloth.finish()];
}

function recessedOptics(T,r){
  // The reveal is entirely inside the plaster. A narrow edge catches the
  // grazing light, then falls away to the dark back of the bore.
  const profile=[[r*.79,-.004],[r*.79,-.003],[r*.93,.003],[r,.004]];
  const geo=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),64).rotateZ(-PI/2);
  const colors=['#262526','#383634','#625b50','#aa9984'].map(c=>new T.Color(c));
  const tint=new Float32Array(geo.attributes.position.count*3);
  for(let i=0;i<geo.attributes.position.count;i++)colors[i%profile.length].toArray(tint,i*3);
  geo.setAttribute('color',new T.BufferAttribute(tint,3));
  const bore=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.BackSide}));
  const glass=new T.MeshBasicMaterial({color:'#161b1f'});
  glass.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 pupil;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n pupil=(uv-.5)*2.;');
    shader.fragmentShader='varying vec2 pupil;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float d=length(pupil);
      float aa=max(fwidth(d),.012);
      float rim=1.-smoothstep(.012,.012+aa,abs(d-.86));
      float arc=max(0.,dot(pupil,vec2(-.52,.85)));
      vec2 glint=(pupil-vec2(-.27,.45))*vec2(4.,8.);
      outgoingLight=outgoingLight*(1.-smoothstep(.44,.84+aa,d))
        +vec3(.014,.019,.024)*(1.+rim*(1.+3.*arc))
        +vec3(.33,.41,.45)*exp(-dot(glint,glint));
      #include <opaque_fragment>`);
  };
  return [bore,new T.Mesh(new T.CircleGeometry(r*.81,64).rotateY(PI/2),glass)];
}

function projection(T,root,screenPoint,{width,label,px,py,r,recessed},print,controls,obstacles,getPlayer,staticMeshes){
  const [x,z,height]=screenPoint;
  const state={name:'Proyector · '+label,media:true,goal:0,t:0};
  const blocked=()=>{
    const v=getPlayer?.();
    return v&&Math.abs(v[0]-x)<.25&&Math.abs(v[1]-z)<width/2+.24;
  };
  state.blocked=blocked;
  // Selection helpers are outside the scene. The closed ceiling stays continuous
  // even in reflections, depth passes, solar occlusion and cast shadows.
  function hit(geo,cx,cy){
    const o=new T.Mesh(geo,new T.MeshBasicMaterial({visible:false,side:T.DoubleSide}));
    o.position.set(cx,cy,z);o.updateMatrixWorld();o.userData.media=state;staticMeshes.push(o);
  }
  hit(new T.PlaneGeometry(.19,width+.04).rotateX(PI/2),x,height-.002);
  let lens;
  if(recessed){
    hit(new T.PlaneGeometry(.17,.14).rotateY(PI/2),px+.002,py);
    const [bore,glass]=recessedOptics(T,r);
    lens=glass;
    bore.name=state.name+' · interior del foso';bore.position.set(px-.004,py,z);root.add(bore);
    lens.name=state.name+' · óptica empotrada';lens.position.set(px-.008,py,z);root.add(lens);
  }
  const fieldHeight=width*9/16,header=.245,hem=.032;
  const drop=fieldHeight+header+hem,top=height;
  const [roller,fabric]=screenTrim(T,root,width,drop);
  const surface=new T.PlaneGeometry(width,fieldHeight);
  const picture=new T.Mesh(surface,new T.MeshBasicMaterial({map:print}));
  const blank=new T.Mesh(surface,new T.MeshStandardMaterial({color:'#aaa8a3',roughness:.98}));
  // The downlights sit close to the descending face. Soften the hot cells
  // of the ceiling light probes on this diffuse surface during travel.
  blank.material.customProgramCacheKey=()=>'projection-matte';
  blank.material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float matteLuma=dot(outgoingLight,vec3(.2126,.7152,.0722));
      outgoingLight*=1.96/(1.+matteLuma*1.6);
      #include <opaque_fragment>`);
  };
  // The printed image shares the monitor texture. On a matte projection
  // surface ambient light lifts black and illuminance rolls off at the edges.
  const wash={value:.08};
  picture.material.onBeforeCompile=shader=>{
    shader.uniforms.screenWash=wash;
    shader.fragmentShader='uniform float screenWash;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 offset=(vMapUv-.5)*vec2(1.,.5625);
      diffuseColor.rgb=diffuseColor.rgb*(1.46-.56*dot(offset,offset))
        +screenWash*vec3(1.,.94,.83);`);
  };
  state.wash=wash;
  blank.rotation.y=picture.rotation.y=-PI/2;
  picture.position.set(x-.0025,top-header-fieldHeight*.5,z);
  const beam=projectionLight(T,x-.004-px,picture.position.y-py,width,r*.62);
  beam.name=state.name+' · haz';beam.position.set(px,py,z);root.add(beam);
  for(const [o,key] of [[roller,'lastre'],[fabric,'lona'],[blank,'superficie mate'],[picture,'imagen']]){
    o.name=state.name+' · '+key;o.userData.media=state;if(!o.parent)root.add(o);
  }
  const polygon=[[x-.015,z-width/2],[x+.015,z-width/2],[x+.015,z+width/2],[x-.015,z+width/2]];
  let previous=-1;
  controls.push(dt=>{
    if(state.goal&&state.t<.24&&blocked())state.goal=0;
    state.t=T.MathUtils.clamp(state.t+dt*(state.goal?1:-1)*.52,0,1);
    if(previous===state.t)return;
    previous=state.t;
    const k=state.t*state.t*(3-2*state.t),d=drop*k;
    roller.position.set(x,top-d+.0095,z);
    fabric.scale.y=Math.max(.00001,k);fabric.position.set(x,top-d/2,z);roller.visible=fabric.visible=d>.0001;
    beam.visible=picture.visible=state.t===1;
    // The matte face unrolls just above the lower hem. Its upper black
    // leader comes out last. Only the fully lowered screen receives light.
    const exposed=T.MathUtils.clamp(d-hem,0,fieldHeight);
    blank.visible=exposed>0&&!picture.visible;
    blank.scale.y=Math.max(.00001,exposed/fieldHeight);
    blank.position.set(picture.position.x,top-d+hem+exposed*.5,z);
    if(lens){
      if(picture.visible)lens.material.color.setRGB(7,6.6,5.8);
      else lens.material.color.set('#161b1f');
    }
    const i=obstacles.indexOf(polygon);
    if(state.t>.22&&i<0)obstacles.push(polygon);
    if(state.t<=.22&&i>=0)obstacles.splice(i,1);
    return true;
  });
  return state;
}

export function vida({THREE:T,scene,data,lighting,lightObject,staticMeshes,getPlayer}){
  const root=at(T,scene,[0,0,0]);root.name='Objetos personales';
  const controls=[],print=landscape(T);
  const obstacles=pots.map(([x,z,s])=>Array.from({length:12},(_,i)=>[x+.228*s*cos(i*PI/6),z+.228*s*sin(i*PI/6)]));
  closet(T,root,data);children(T,root);terrace(T,root);
  desk(T,root,print,controls);
  contacts(T,root,[[18.17,.45,-7.84,.127,.106],[18.14,.45,-6.32,.132,.157],
    [13.294,.74,-7.487,.132,.16],[15.4,.52,-7.065,.233,.084]]);
  contacts(T,root,[[11.61,.38,-10.44,.151,.151],[5.748,.75,-9.51,.086,.086],
    [8.86,.75,-9.72,.103,.103],...pots.map(([x,z,s])=>[x,-.01,z,.261*s,.261*s])],true);
  const points=data.installations.ceilingPoints;
  const screens=ports.map(port=>projection(T,root,points[port.point],port,print,controls,obstacles,getPlayer,staticMeshes));
  function screenHere([x,z]){
    if(x>5.18&&x<13.02&&z< -4.25&&z> -8.74)return screens[0];
    if(x>.19&&x<5.09&&z< -5.7&&z> -9.73)return screens[1];
  }
  lightObject(root,lighting);
  root.traverse(o=>{if(o.isMesh&&!o.userData.shadowOnly&&!o.userData.lightOnly)staticMeshes.push(o);});
  const step=dt=>{
    let changed=false;
    for(const update of controls)if(update(dt))changed=true;
    return changed;
  };
  step(0);
  return {root,step,obstacles,screens,screenHere};
}
