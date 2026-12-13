// G10 / G11. Metres in each module: x to the viewer's right, y above
// finished floor, z towards the viewer. Keep the original doors and pivots.
import * as T from '../assets/three.module.js';
import {mergeGeometries} from '../assets/jsm/utils/BufferGeometryUtils.js';

const PI=Math.PI, sides=[-1,1], V=(...a)=>new T.Vector3(...a);
const milk=0xf5f2e7, celadon=0x94afa4, stone=0xd4c4ae, slate=0x344246,
  coal=0x22272b, ink=0x101419, chrome=0xc8d1d6, steel=0x879098, ice=0xeaf3fa,
  honey=0xba8350, brass=0xbb9669, terracotta=0xb46343;

// The old props share buffers with the room. Remove only their index entries.
// In particular keep the stone counter, timber, dividers and atlas UVs intact.
function clearPlaceholders(ctx,replace){
  for(const mesh of ctx.staticMeshes){
    const ex=mesh.userData.exported;
    if(ex?.region!=='kitchen'||!['fronts','shared'].includes(ex.layer))continue;
    const g=mesh.geometry,p=g.attributes.position,id=g.attributes.frontId,m=ex.material;
    const index=g.index?.array,n=index?.length??p.count,keep=[];
    // C3, upper drawer. The top of its back rail was visible 45 mm above
    // the bottom of the Brooklyn bowl. Drop only the bevelled top of the
    // inner box. Preserve the 350 mm oak front, drawer depth and travel.
    if(m==='melamine'&&id){
      for(let i=0;i<p.count;i++){
        if(id.getX(i)===90&&p.getY(i)>.76)p.setY(i,p.getY(i)-.055);
      }
      p.needsUpdate=true;
    }
    for(let i=0;i<n;i+=3){
      const a=index?.[i]??i,b=index?.[i+1]??i+1,c=index?.[i+2]??i+2;
      if(id){
        const remove=replace.get(id.getX(a));
        if(remove==='all'||remove?.includes(m))continue;
      }else{
        const x=(p.getX(a)+p.getX(b)+p.getX(c))/3,y=(p.getY(a)+p.getY(b)+p.getY(c))/3,
              z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;
        const west=x>7.31&&x<7.94&&z>-3.64&&z<-.85;
        const bar=x>12.76&&x<13.37&&z>-3.64&&z<-.84;
        const low=x>7.91&&x<9.99&&z>-.86&&z<-.255&&y<.8;
        if(west||bar||low){
          if(['white','glass','clay','sinkSteel','ovenDisplay'].includes(m))continue;
          if(m==='ledStrip'&&west)continue;
          if(m==='kitchenDark'&&(west||low||(bar&&x>12.79)))continue;
          if(m==='kitchenStone'&&(
            (west&&x>7.49&&x<7.87&&y>.35&&y<2.01)||
            (bar&&x>12.8&&x<13.19&&y>.35&&y<2.13&&(y<.89||y>.93001))||
            (low&&x<8.53&&z>-.78&&y>.1)))continue;
        }
      }
      keep.push(a,b,c);
    }
    if(keep.length!==n)g.setIndex(keep);
  }
}

// Rounded solid: split only the two edge bands and project their vertices
// onto a rounded cuboid. The broad faces remain flat even at grazing angles.
function rounded(w,h,d,r){
  if(!r)return new T.BoxGeometry(w,h,d);
  r=Math.min(r,w*.49,h*.49,d*.49);
  const g=new T.BoxGeometry(w,h,d,3,3,3),p=g.attributes.position,n=g.attributes.normal;
  const half=V(w,h,d).multiplyScalar(.5),q=V(),dir=V();
  for(let i=0;i<p.count;i++){
    q.fromBufferAttribute(p,i);dir.set(0,0,0);
    for(const a of ['x','y','z']){
      const s=Math.sign(q[a]);
      if(Math.abs(q[a])>half[a]*.9)dir[a]=s;
      q[a]=s*(half[a]-r);
    }
    dir.normalize();q.addScaledVector(dir,r);
    n.setXYZ(i,...dir);p.setXYZ(i,...q);
  }
  return g;
}

// The room probes sample at 30 cm. Small fittings need the extra light
// inside the cavity (diffuse LED contribution, in local space). Keep the
// viewer's reflection atlas and direct sunlight on all finishes.
function finish(kind){
  if(kind==='contact')return new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const windowPane=kind==='smoke',glass=kind==='glass'||windowPane,metal=kind==='metal',lamp=kind==='lamp';
  const m=new T.MeshStandardMaterial({vertexColors:true,
    roughness:glass?.13:metal?.26:kind==='glaze'?.22:.49,metalness:metal?.55:.02,
    transparent:glass,opacity:windowPane?.62:glass?.29:1,depthWrite:!glass});
  m.onBeforeCompile=s=>{
    s.vertexShader='attribute vec3 localLight; varying vec3 vLocal;\n'+s.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n vLocal=localLight;');
    s.fragmentShader='varying vec3 vLocal;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=diffuseColor.rgb*${lamp?'vec3(3.0)':'vLocal'};
      ${kind==='glaze'||glass||metal?`
        // Broad reflections from the two vertical strip diffusers.
        vec3 refl=reflect(-normalize(vViewPosition),normal);
        float band=abs(refl.x+.18*refl.y);
        float strip=1.-smoothstep(.012,.094,abs(band-.51));
        float blur=1.-smoothstep(.0,.45,abs(band-.42));
        totalEmissiveRadiance+=(.016*blur+.069*strip)*vec3(.88,.96,1.)*smoothstep(-.7,.1,refl.y);
      `:''}
      ${windowPane?`
        float pane=dot(refl,vec3(.54,.845,0.));
        totalEmissiveRadiance+=vec3(.075,.089,.10)*(.31+smoothstep(-.44,.42,pane));
      `:''}
      ${glass?`float grazing=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        diffuseColor.a+=.53*grazing;`:''}
      ${metal?`vec3 rv=reflect(-normalize(vViewPosition),normal);
        float highlight=pow(max(0.,1.-abs(dot(rv,normalize(vec3(.64,.74,.15)))-.26)),12.);
        totalEmissiveRadiance+=diffuseColor.rgb*(.06+.75*highlight);`:''}`);
  };
  m.customProgramCacheKey=()=>'kitchen-interior-'+kind;
  return m;
}

// One indexed draw per finish and independently moving assembly.
function moduleAt(ctx,materials,door,light,width=.6){
  const [x,z]=door.pivot,[ex,ez]=door.edge||door.pivot,[nx,nz]=door.out;
  const transform=new T.Matrix4().makeRotationY(Math.atan2(nx,nz)).setPosition((x+ex)/2,0,(z+ez)/2);
  const batches=new Map();
  function add(g,color,kind='satin'){
    const p=g.attributes.position,n=g.attributes.normal,c=new T.Color(color);
    // Inside the dark enamel cavity, steel returns less diffuse light than
    // the liner. Keep specular from the room and the lamp on the rods.
    const ovenSteel=door.label==='Horno'&&kind==='metal';
    const colors=new Float32Array(p.count*3),local=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const depth=Math.max(0,-p.getZ(i)),edge=Math.max(0,width/2-Math.abs(p.getX(i)));
      const ao=(1-.42*Math.exp(-edge*34))*(1-.38*Math.exp(-Math.max(0,.55-depth)*21));
      const key=Math.max(0,.45*n.getX(i)+.69*n.getY(i)+.56*n.getZ(i));
      const gain=ao*(.29+1.02*key)*(1-.85*depth)*(ovenSteel&&depth>.03?.38:1);
      c.toArray(colors,3*i);
      for(let j=0;j<3;j++)local[3*i+j]=light[j]*gain;
    }
    g.deleteAttribute('uv');
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    g.setAttribute('localLight',new T.BufferAttribute(local,3));
    if(!batches.has(kind))batches.set(kind,[]);
    batches.get(kind).push(g);
  }
  function flush(moving=null,behind=[door],dimmer=false){
    for(const [kind,parts] of batches){
      const geo=mergeGeometries(parts).applyMatrix4(transform);
      const mesh=new T.Mesh(geo,materials[kind]??=finish(kind));
      mesh.name='Cocina · '+(moving||door).name+' · '+kind;
      mesh.receiveShadow=true;
      ctx.group.add(mesh);
      ctx.lightRuntimeObject(mesh,{strength:light[2]>.5?.24:.73});
      if(dimmer){
        const source=mesh.material,mat=mesh.material=ctx.cloneMaterial(source);
        const intensity={value:.055};
        (door.refresh??=[]).push(()=>{intensity.value=.055+.945*T.MathUtils.smoothstep(door.t,0,.32);});
        mat.customProgramCacheKey=()=>source.customProgramCacheKey()+'-dimmer';
        mat.onBeforeCompile=(shader,renderer)=>{
          source.onBeforeCompile.call(mat,shader,renderer);
          shader.uniforms.cavityPower=intensity;
          shader.fragmentShader='uniform float cavityPower;\n'+shader.fragmentShader.replace(
            '#include <opaque_fragment>','outgoingLight*=cavityPower;\n#include <opaque_fragment>');
        };
      }
      if(kind==='contact'){
        mesh.renderOrder=1;mesh.raycast=()=>{};
      }
      ctx.fronts.detail(mesh,{moving,behind});
    }
    batches.clear();
  }
  function box(x,y,z,w,h,d,c,k,r=0){add(rounded(w,h,d,r).translate(x,y,z),c,k);}
  function rod(a,b,r,c=chrome,k='metal',seg=10){
    const v=V(...b).sub(V(...a)),g=new T.CylinderGeometry(r,r,v.length(),seg);
    const mid=V(...a).addScaledVector(v,.5);
    add(g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),v.normalize())).translate(...mid),c,k);
  }
  function turn(x,y,z,profile,c,k='glaze',rx=0,seg=36){
    const g=new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),seg);
    add(g.rotateX(rx).translate(x,y,z),c,k);
    if(rx===0&&k==='glaze'&&profile[0][0]===0){
      const base=Math.max(...profile.map(p=>p[0]));
      contact(x,y,z,base);
    }
  }
  function contact(x,y,z,r){
    // Soft contact under a vessel. Vertex alpha falls to zero at the outer edge.
    const g=new T.RingGeometry(0,r*1.35,24,5),p=g.attributes.position;
    const rgba=new Float32Array(p.count*4);
    for(let i=0;i<p.count;i++){
      const radius=Math.hypot(p.getX(i),p.getY(i))/r;
      rgba[4*i+3]=.58*(1-T.MathUtils.smoothstep(radius,.18,1.35));
    }
    g.deleteAttribute('uv');
    g.setAttribute('color',new T.BufferAttribute(rgba,4));
    if(!batches.has('contact'))batches.set('contact',[]);
    batches.get('contact').push(g.rotateX(-PI/2).translate(x,y+.0006,z));
  }
  function ring(x,y,z,r,t,c,k='metal',rx=0){
    add(new T.TorusGeometry(r,t,7,40).rotateX(rx).translate(x,y,z),c,k);
  }
  function curve(points,r,c,k='metal'){
    add(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(a=>V(...a))),20,r,8),c,k);
  }
  return {add,box,rod,turn,ring,curve,flush,contact};
}

// Revolved stoneware with a foot, shallow well, rolled lip and glaze line.
function plate({turn,ring},x,y,z,r,c=milk,angle=0){
  const p=[[0,.025],[.5,.025],[.5,0],[.57,0],[.59,.05],[.79,.084],[.96,.156],[1,.18],[1,.2],[.97,.206],[.77,.13],[.58,.092],[0,.092]];
  turn(x,y,z,p.map(([a,b])=>[a*r,b*r]),c,'glaze',angle,44);
  ring(x,y+.201*r*Math.cos(angle),z+.201*r*Math.sin(angle),.978*r,.0011,brass,'satin',angle+PI/2);
}
function bowl({turn,ring},x,y,z,r,c){
  const p=[[0,.03],[.33,.03],[.34,0],[.44,0],[.46,.07],[.68,.16],[.83,.3],[.95,.49],[1,.72],[.99,.75],[.94,.76],[.90,.57],[.8,.38],[.65,.24],[.44,.15],[0,.12]];
  turn(x,y,z,p.map(([a,b])=>[a*r,b*r]),c);
  ring(x,y+r*.75,z,.965*r,.0016,stone,'satin',PI/2);
}
function cup({turn,curve},x,y,z,c,flip=1){
  const p=[[0,.003],[.026,.003],[.027,0],[.032,0],[.036,.01],[.041,.083],[.04,.086],[.037,.086],[.033,.013],[0,.01]];
  turn(x,y,z,p,c,'glaze',flip===1?0:PI);
  curve([[x+.037,y+flip*.067,z],[x+.059,y+flip*.067,z],[x+.062,y+flip*.046,z],[x+.053,y+flip*.029,z],[x+.036,y+flip*.024,z]],.0048,c,'glaze');
}
function tumbler({turn,ring},x,y,z,flip=1){
  turn(x,y,z,[[0,0],[.029,0],[.032,.003],[.039,.111],[.036,.111],[.029,.012],[0,.012]],0x99c3ca,'glass',flip===1?0:PI);
  for(const t of [0,.11])ring(x,y+flip*t,z,t?.0375:.03,.0017,0xb7d2d4,'glaze',PI/2);
}
function jar({turn,ring},x,y,z,r,h,c,lid=honey){
  turn(x,y,z,[[0,0],[r-.006,0],[r,.005],[r,h-.025],[r-.002,h-.018],[r-.006,h-.015],[r-.006,h-.009],[0,h-.009]],c);
  ring(x,y+h-.014,z,r-.005,.002,slate,'satin',PI/2);
  turn(x,y,z,[[0,h-.013],[r,h-.013],[r,h-.002],[r-.002,h],[0,h]],lid,'satin');
}
function bottle({turn,ring},x,y,z,h,c,cap){
  const r=h*.14;
  turn(x,y,z,[[0,0],[r*.89,0],[r,.007],[r,.66*h],[r*.94,.73*h],[r*.55,h*.8],[r*.41,.84*h],[r*.41,h*.94],[0,h*.94]],c);
  turn(x,y+.93*h,z,[[0,0],[r*.49,0],[r*.49,h*.07],[0,h*.07]],cap,'metal');
  turn(x,y,z,[[r+.0005,.23*h],[r+.0005,.54*h]],milk,'satin');
  ring(x,y+h*.32,z,r+.001,.002,c,'satin',PI/2);
}

function refrigerator(ctx,materials,door,drawers,freezer){
  const m=moduleAt(ctx,materials,door,[.74,.94,1.16]),{box,rod,flush}=m;
  ctx.fronts.contain([door],drawers);
  // Moulded liner with twin vertical diffusers, a recessed air column and fan slots.
  box(0,1.15,-.551,.55,2.034,.035,0xc0d0db,'satin',.016);
  box(0,1.49,-.526,.205,1.21,.022,0xdbe3e6,'satin',.01);
  for(const h of [1.13,1.43,1.73,2.025])for(let i=0;i<4;i++)
    box(0,h-i*.012,-.514,.127,.005,.003,0x596a76,'satin',.0014);
  for(const s of sides){
    box(s*.269,1.15,-.288,.035,2.03,.54,ice,'satin',.009);
    box(s*.251,1.15,-.111,.008,1.904,.042,chrome,'metal',.003);
    box(s*.246,1.15,-.111,.004,1.89,.023,ice,'lamp');
    box(s*.281,1.15,-.012,.013,2.048,.022,slate,'satin',.004);
  }
  for(const y of [.147,2.15])box(0,y,-.284,.548,.026,.53,ice,'satin',.008);
  box(0,2.122,-.094,.499,.055,.14,ice,'satin',.009);
  box(0,2.12,-.021,.18,.035,.01,slate,'glaze',.004);
  for(let i=0;i<5;i++)box(.009*i-.018,2.12,-.015,.004,.006,.003,i<3?ice:steel,i<3?'lamp':'satin');
  for(const y of freezer?[1.905]:[.695,.983,1.267,1.555,1.837]){
    box(0,y,-.329,.5,.009,.359,0xb7e1e9,'glass');
    box(0,y,-.148,.496,.019,.012,chrome,'metal',.003);
    box(0,y+.006,-.144,.494,.004,.006,ice);
    for(const s of sides)box(s*.241,y-.012,-.34,.024,.022,.37,ice,'satin',.006);
  }
  if(!freezer){
    for(let i=0;i<3;i++)bottle(m,-.17+i*.092,.7,-.245,.24,[0x658474,0xb95528,0xeea733][i],milk);
    for(let i=0;i<2;i++)jar(m,.118+i*.082,.7,-.21,.036,.115,ice,celadon);
    for(let i=0;i<2;i++){
      const y=.989+i*.076;
      box(-.104,y+.031,-.28,.222,.06,.19,0xa6c8c8,'glass',.013);
      box(-.104,y+.028,-.28,.205,.048,.173,i?0xd9a065:0x84914a,'satin',.015);
      box(-.104,y+.066,-.28,.226,.012,.193,ice,'satin',.005);
    }
    for(let i=0;i<3;i++)jar(m,.077+i*.061,.988,-.222,.029,.094,[terracotta,brass,0x6a4835][i],brass);
    bowl(m,.095,1.272,-.31,.123,celadon);
    for(const [x,y,z] of [[.055,1.35,-.28],[.142,1.35,-.31],[.09,1.365,-.36],[.105,1.409,-.295]])
      m.add(new T.SphereGeometry(.041,20,14).translate(x,y,z),x>.13?0xf9bd29:0xde7916);
    for(let i=0;i<2;i++)bottle(m,-.17+i*.08,1.272,-.24,.249,ice,steel);
    for(let i=0;i<3;i++)jar(m,-.157+i*.109,1.56,-.27,.047,.124+i*.024,[0x953c32,0xc19a4d,0x637b50][i],chrome);
  }
  flush();

  // The door bins project into the clear space in front of the glass shelves.
  box(0,1.15,-.009,.552,2.036,.018,ice,'satin',.008);
  for(const s of sides){
    box(s*.268,1.15,-.022,.012,2.014,.011,steel,'satin',.004);
    box(s*.229,1.15,-.03,.025,1.93,.032,ice,'satin',.011);
  }
  if(!freezer)for(const y of [.716,1.12,1.484,1.846]){
    box(0,y,-.078,.46,.021,.118,ice,'satin',.006);
    for(const s of sides)box(s*.221,y+.054,-.082,.015,.11,.105,ice,'satin',.006);
    box(0,y+.059,-.132,.438,.116,.008,0xb8dbe2,'glass',.003);
    rod([-.225,y+.112,-.137],[.225,y+.112,-.137],.005);
    if(y<1)for(let i=0;i<3;i++)bottle(m,-.137+i*.103,y+.011,-.078,.28-i*.018,[0x42665c,0x933f22,0xe3aa42][i],brass);
    if(y===1.484)for(let i=0;i<3;i++)jar(m,.14-i*.084,y+.011,-.072,.038,.135,stone,slate);
  }
  flush(door);
  for(const [i,d] of drawers.entries()){
    const bottom=d.y[0]+.009,top=d.y[1]-.008,h=top-bottom,mid=(top+bottom)/2;
    box(0,bottom+.007,-.295,.452,.014,.446,ice,'satin',.005);
    box(0,mid,-.508,.452,h,.014,ice,'satin',.005);
    for(const s of sides){
      box(s*.219,mid,-.29,.014,h,.434,ice,'satin',.006);
      box(s*.229,bottom+.037,-.29,.009,.025,.397,chrome,'metal');
    }
    box(0,mid,-.07,.455,h,.01,0x87b2c8,'glass',.004);
    box(0,bottom+.022,-.065,.455,.044,.022,0xc5d5dd,'satin',.005);
    box(0,top-.026,-.068,.457,.052,.025,ice,'satin',.007);
    box(0,top-.03,-.054,.253,.023,.009,slate,'satin',.004);
    box(0,top-.021,-.045,.267,.015,.017,chrome,'metal',.005);
    if(freezer){
      box(0,mid,-.087,.428,h-.022,.01,0xc1d4de,'satin',.004);
      for(let j=0;j<3;j++)box(.149+j*.012,top-.024,-.054,.006,.013,.004,j===i%3?slate:chrome);
    }else{
      for(let j=0;j<9;j++){
        const x=(j%3-1)*.119,y=bottom+.071,z=-.15-Math.floor(j/3)*.116;
        const fruit=new T.SphereGeometry(.054,24,18);
        const p=fruit.attributes.position;
        for(let v=0;v<p.count;v++){
          const a=Math.atan2(p.getX(v),p.getZ(v)),f=1+.025*Math.cos(5*a)+.14*p.getY(v)/.054;
          p.setXYZ(v,p.getX(v)*f,p.getY(v)*(1.07-.18*Math.exp(-Math.hypot(p.getX(v),p.getZ(v))*94)),p.getZ(v)*f);
        }
        fruit.computeVertexNormals();fruit.translate(x,y,z);
        m.contact(x,bottom+.014,z,.049);
        m.add(fruit,(i?[0x97af57,0x519251,0x6f9344]:[0xbe452c,0xe09235,0xd9502f])[(j+i)%3]);
        rod([x,y+.046,z],[x+.009,y+.063,z],.003,0x615135,'satin');
      }
    }
    flush(d);
  }
}

function dishwasher(ctx,materials,door){
  const m=moduleAt(ctx,materials,door,[.24,.28,.33]),{box,rod,ring,flush}=m;
  box(0,.454,-.538,.543,.648,.02,steel,'metal',.009);
  for(const s of sides){
    box(s*.268,.455,-.28,.018,.656,.523,chrome,'metal',.008);
    box(s*.281,.45,-.012,.013,.664,.02,ink,'satin',.005);
    box(s*.254,.45,-.038,.014,.621,.024,steel,'metal',.006);
  }
  for(const y of [.133,.768])box(0,y,-.284,.55,.019,.52,chrome,'metal',.006);
  for(const y of [.168,.466,.704])for(const s of sides)
    box(s*.243,y,-.307,.027,.02,.435,steel,'metal',.005);
  box(0,.151,-.294,.386,.017,.05,slate,'satin',.008);
  ring(0,.145,-.232,.057,.006,steel,'metal',PI/2);
  flush();

  // Pressed steel inner skin, detergent hatch, rinse aid cap and top controls.
  box(0,.452,-.013,.55,.658,.026,steel,'metal',.011);
  box(0,.457,-.028,.476,.548,.013,chrome,'metal',.006);
  for(const s of sides){
    box(s*.243,.443,-.033,.017,.556,.024,chrome,'metal',.007);
    box(s*.268,.45,-.026,.009,.618,.013,coal,'satin',.004);
    rod([s*.245,.13,-.032],[s*.245,.195,-.032],.01);
  }
  box(-.059,.589,-.044,.256,.104,.032,slate,'satin',.012);
  box(-.105,.59,-.061,.132,.08,.019,steel,'satin',.007);
  for(let i=-2;i<=2;i++)box(-.107+i*.011,.59,-.071,.004,.055,.004,chrome,'metal');
  rod([.015,.587,-.059],[.015,.587,-.073],.035,coal,'satin',28);
  ring(.015,.587,-.074,.027,.003,steel);
  box(0,.776,-.021,.548,.044,.041,coal,'glaze',.004);
  for(let i=-4;i<=4;i++)box(i*.051,.799,-.022,.025,.002,.006,i===2?terracotta:chrome);
  flush(door);

  const racks=['Cesta inferior','Cesta superior','Bandeja de cubiertos'].map((name,i)=>ctx.fronts.drawer(door,name,[.395,.35,.32][i]));
  ctx.fronts.contain([door],racks);
  for(const [i,rack] of racks.entries()){
    const y=[.193,.479,.695][i],h=[.134,.107,.041][i],wire=0x5b6468;
    const bar=(a,b,r=.0026)=>rod(a,b,r,wire,'metal',7);
    for(const s of sides){
      for(const z of [-.117,-.415])if(i<2){
        rod([s*.217,y-.013,z],[s*.242,y-.013,z],.017,coal,'satin',16);
        rod([s*.218,y-.013,z],[s*.214,y-.013,z],.008);
      }
      for(const v of [0,h*.46,h])bar([s*.22,y+v,-.499],[s*.22,y+v,-.077]);
    }
    for(const z of [-.499,-.077])for(const v of [0,h*.46,h])
      bar([-.22,y+v,z],[.22,y+v,z],.0034);
    for(let a=-9;a<=9;a++){
      const x=a*.024;
      bar([x,y,-.499],[x,y,-.077]);
      for(const z of [-.499,-.077])bar([x,y,z],[x,y+h,z]);
    }
    for(let j=0;j<12;j++){
      const z=-.081-j*.0375;
      bar([-.22,y+.004,z],[.22,y+.004,z]);
      for(const s of sides)bar([s*.22,y,z],[s*.22,y+h,z]);
    }
    box(0,y+h-.014,-.072,.181,.032,.019,coal,'satin',.006);
    box(0,y+h-.011,-.061,.144,.012,.006,chrome,'metal',.002);
    if(i===0){
      for(let j=0;j<7;j++){
        const z=-.141-j*.05;
        for(const x of [-.169,-.04,.061,.16])bar([x,y,z+.019],[x,y+.116,z+.008]);
        plate(m,-.097,y+.119,z,.112,milk,PI/2+.116);
        if(j<5)plate(m,.116,y+.09,z,.083,celadon,PI/2+.116);
      }
    }else if(i===1){
      for(let j=0;j<3;j++){
        cup(m,-.163,y+.094,-.15-j*.118,j===1?celadon:milk,-1);
        for(let a=0;a<3;a++)tumbler(m,-.03+a*.095,y+.119,-.15-j*.12,-1);
      }
    }else{
      for(let j=-5;j<=5;j++){
        const x=j*.035;
        rod([x,y+.011,-.119],[x,y+.013,-.273],.004);
        m.add(new T.SphereGeometry(.018,12,8).scale(.79,.24,1.52).translate(x,y+.014,-.29),chrome,'metal');
      }
    }
    flush(rack);
  }
}

// Form the enamel pan from one continuous pressing. Each section runs around
// the four corner radii, from the underside over the folded rim to the well.
function ovenPan(y0){
  const points=[],indices=[],n=24;
  const sections=[
    [.164,.145,.024,.048],[.173,.154,.032,.048],[.179,.16,.036,.049],
    [.183,.164,.038,.052],[.19,.171,.041,.070],[.194,.175,.038,.072],
    [.198,.179,.033,.073],[.216,.19,.021,.073],[.219,.193,.023,.075],
    [.219,.193,.023,.079],[.217,.191,.021,.081],[.214,.188,.021,.081],
    [.213,.187,.021,.076],[.198,.179,.033,.076],[.193,.174,.038,.075],
    [.188,.169,.041,.072],[.181,.162,.038,.054],[.177,.158,.036,.052],
    [.172,.153,.032,.051],[.164,.145,.024,.051]
  ];
  for(const [i,[w,d,r,h]] of sections.entries()){
    for(let j=0;j<n;j++){
      const side=Math.floor(j/6),a=(side+j%6/5)*PI/2;
      points.push((side===0||side===3?1:-1)*(w-r)+r*Math.cos(a),y0+h,
        -.25+(side<2?1:-1)*(d-r)+r*Math.sin(a));
      if(i){
        const u=(i-1)*n+j,v=(i-1)*n+(j+1)%n;
        indices.push(u,u+n,v,v,u+n,v+n);
      }
    }
  }
  const end=(sections.length-1)*n;
  for(let i=1;i<n-1;i++)indices.push(0,i,i+1,end,end+i+1,end+i);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

// Enamel cavity. The glass sits in a real opening through the moving frame.
function oven(ctx,materials,door,micro){
  const m=moduleAt(ctx,materials,door,micro?[.32,.35,.38]:[.91,.54,.24]);
  const {box,rod,ring,flush}=m;
  const y0=door.y[0],height=micro?.427:.367,mid=y0+height/2,inside=micro?steel:0x394147;
  const finish=micro?'metal':'glaze';
  // The microwave turns on its exterior edge (32 vs 19 mm). The drop-down
  // hinge sits within the 43 mm frame, clear of the lower oak door.
  door.axisOffset=micro?.013:.018;
  box(0,mid,-.496,.52,height-.044,.019,inside,finish,.009);
  for(const s of sides){
    box(s*.25,mid,-.259,.019,height-.04,.473,inside,finish,.009);
    box(0,mid+s*(height/2-.029),-.26,.51,.019,.479,inside,finish,.008);
    box(s*.265,mid,-.014,.055,height-.003,.026,coal,'glaze',.007);
    box(0,mid+s*(height/2-.015),-.013,.493,.027,.024,coal,'glaze',.006);
    box(s*.238,mid,-.024,.008,height-.056,.015,steel,'metal',.003);
    for(const sy of sides)rod([s*.269,mid+sy*.113,-.007],[s*.269,mid+sy*.113,-.001],.005);
  }
  if(micro){
    rod([0,y0+.038,-.257],[0,y0+.051,-.257],.07,coal);
    rod([0,y0+.051,-.257],[0,y0+.06,-.257],.188,0xc3d4d7,'glass',56);
    ring(0,y0+.061,-.257,.185,.003,chrome,'metal',PI/2);
    for(let i=0;i<11;i++)box(.221,mid+.014*i-.07,-.304,.008,.006,.173,coal);
  }else{
    // Convection fan and perforated guard at the rear.
    rod([0,mid,-.487],[0,mid,-.467],.119,ink,'satin',52);
    for(let i=0;i<8;i++){
      const blade=rounded(.036,.078,.008,.003).rotateZ(.37).translate(0,.055,0).rotateZ(i*PI/4);
      m.add(blade.translate(0,mid,-.461),steel,'metal');
    }
    for(let j=1;j<=7;j++)ring(0,mid,-.45,.016*j,.0026,j===7?chrome:steel);
    rod([0,mid,-.46],[0,mid,-.443],.02);
    for(const s of sides){
      for(const z of [-.114,-.411]){
        rod([s*.233,y0+.054,z],[s*.233,y0+.31,z],.004);
        for(const y of [.069,.285])rod([s*.211,y0+y,z],[s*.242,y0+y,z],.004);
      }
      for(let j=0;j<5;j++){
        const y=y0+.069+j*.054;
        rod([s*.211,y,-.436],[s*.211,y,-.068],.004);
        for(const z of [-.436,-.068])rod([s*.211,y,z],[s*.239,y,z],.004);
      }
      // Short return clips above the sliding edges keep the overhanging
      // tray and rack captive at their maximum extension.
      for(const h of [.086,.210]){
        rod([s*.214,y0+h,-.167],[s*.214,y0+h,-.114],.0035);
        rod([s*.214,y0+h,-.114],[s*.233,y0+h,-.114],.0035);
      }
    }
    for(let j=0;j<5;j++)rod([-.205,y0+.318,-.11-j*.063],[.205,y0+.318,-.11-j*.063],.005,ink,'satin');
  }
  box(.115,y0+height-.041,-.134,.136,.009,.061,micro?ice:0xffbb60,'lamp',.004);
  // The racks remain behind the glass when shut. Ramp the interior lamp
  // over the first part of the hinge travel, independently for each oven.
  flush(null,[],true);

  if(!micro){
    // Both runners clear the door at full travel. Keep the two assemblies
    // lit behind the smoked glass, with the lamp driven by the door sensor.
    const pan=ctx.fronts.drawer(door,'Bandeja de horno',.232);
    const shelf=ctx.fronts.drawer(door,'Parrilla de horno',.249);
    ctx.fronts.contain([door],[pan,shelf]);
    m.add(ovenPan(y0),0x303940,'glaze');
    flush(pan,[],true);
    const y=y0+.200;
    for(const s of sides){
      box(s*.216,y0+.188,-.251,.011,.014,.377,steel,'metal',.002);
      rod([s*.216,y,-.438],[s*.216,y,-.059],.005);
    }
    for(const z of [-.438,-.059])rod([-.216,y,z],[.216,y,z],.004);
    for(let j=-10;j<=10;j++)rod([j*.019,y+.005,-.438],[j*.019,y+.005,-.059],.0024);
    m.curve([[-.082,y,-.059],[-.074,y-.014,-.044],[0,y-.014,-.044],[.074,y-.014,-.044],[.082,y,-.059]],.004,chrome);
    flush(shelf,[],true);
  }

  const top=y0+height,winH=height-.133;
  for(const s of sides){
    box(s*.26,mid,.01,.071,height-.004,.043,ink,'glaze',.004);
    box(0,mid+s*(height/2-.034),.01,.45,.065,.043,ink,'glaze',.003);
    box(s*.223,mid,-.012,.011,winH+.015,.008,steel,'metal',.002);
    box(0,mid+s*(winH/2+.003),-.012,.448,.01,.008,steel,'metal',.002);
    if(!micro)box(s*.247,y0+.033,-.015,.031,.048,.027,steel,'metal',.005);
  }
  box(0,mid,.029,.451,winH,.005,0x18202b,'smoke');
  box(0,mid,-.008,.451,winH,.005,0x11151c,'smoke');
  for(let j=0;j<4;j++)for(const s of sides)
    box(0,mid+s*(winH/2-.003-j*.003),.032,.45,.0013,.0009,ink,'satin');
  if(!micro){
    rod([-.248,top-.036,.064],[.248,top-.036,.064],.011,brass,'metal',22);
    for(const s of sides)box(s*.237,top-.036,.044,.02,.02,.036,brass,'metal',.004);
  }
  flush(door,[]);

  // The recessed control strip stays on the chassis, above the moving glass.
  const cy=top+.036;
  box(0,cy,.014,.587,.065,.007,ink,'glaze',.003);
  for(const s of sides){
    rod([s*.216,cy,.017],[s*.216,cy,.036],.024,steel,'metal',32);
    rod([s*.216,cy,.036],[s*.216,cy,.038],.021,coal,'glaze',32);
    box(s*.216,cy+.014,.039,.0018,.011,.002,milk);
  }
  for(const [i,digit] of [...(micro?'1200':'180')].entries()){
    const x=(i-(micro?1.5:1))*.015;
    const pattern={0:'abcdef',1:'bc',2:'abged',8:'abcdefg'}[digit];
    for(const [j,l] of [...'abcdefg'].entries())if(pattern.includes(l)){
      const hor=j%3===0;
      box(x+[0,.004,.004,0,-.004,-.004,0][j],cy+[.01,.005,-.005,-.01,-.005,.005,0][j],.018,
        hor?.007:.0014,hor?.0014:.008,.001,0xffd69a,'lamp');
    }
  }
  if(micro)for(const y of [-.004,.004])box(0,cy+y,.018,.002,.002,.001,ice,'lamp');
  else ring(.028,cy+.008,.019,.0024,.0008,milk,'lamp');
  flush(null,[]);
}

function pantry(ctx,materials,door,levels,variant=0){
  const w=Math.hypot(door.edge[0]-door.pivot[0],door.edge[1]-door.pivot[1]);
  const m=moduleAt(ctx,materials,door,[.17,.132,.096],w);
  const {box,rod,flush}=m,side=Math.sign((door.pivot[0]-door.edge[0])*door.out[1]-(door.pivot[1]-door.edge[1])*door.out[0]);
  for(const [idx,y] of levels.entries()){
    if(idx)box(0,y-.009,-.018,w-.037,.012,.005,brass,'metal',.002);
    const set=(idx+variant)%5;
    if(w<.45){
      if(idx%2)for(let i=0;i<2;i++)jar(m,-.07+i*.14,y,-.177,.054,.21-i*.054,i?slate:stone);
      else for(let i=0;i<3;i++)bowl(m,0,y+.031*i,-.192,.108,idx?celadon:milk);
    }else if(set===0){
      for(const s of sides){
        const x=s*.127;
        box(x,y+.094,-.232,.233,.188,.316,s<0?0xad947b:0xc2ac8c,'satin',.012);
        box(x,y+.177,-.232,.24,.029,.326,stone,'satin',.005);
        box(x,y+.12,-.072,.09,.024,.009,slate,'satin',.004);
        for(let i=0;i<10;i++)box(x,y+.014+i*.009,-.073,.208,.002,.003,honey);
      }
    }else if(set===1){
      for(let j=0;j<6;j++)plate(m,-.114,y+j*.015,-.22,.13);
      for(let j=0;j<4;j++)bowl(m,.145,y+j*.028,-.187,.088,celadon);
    }else if(set===2){
      for(let j=0;j<4;j++)jar(m,-.177+.117*j,y,-.173-(j%2)*.054,.05,[.242,.189,.146,.204][j],[stone,milk,celadon,slate][j]);
      for(let j=0;j<3;j++)bottle(m,-.119+j*.112,y,-.373,.287,[0x485035,0x775332,0x424e42][j],brass);
    }else if(set===3){
      for(let j=0;j<4;j++)cup(m,-.193+j*.121,y,-.144,j%2?milk:celadon);
      for(let j=0;j<5;j++)tumbler(m,-.19+j*.095,y,-.294);
    }else{
      bowl(m,.103,y,-.235,.137,stone);
      for(let j=0;j<3;j++)plate(m,-.139,y+j*.017,-.169,.098,celadon);
    }
  }
  const [lo,hi]=door.y;
  for(const y of hi-lo>1?[.256,1.08,2.026]:[lo+.087,hi-.087]){
    box(side*(w/2-.022),y,-.063,.017,.056,.091,steel,'metal',.004);
    box(side*(w/2-.032),y,-.051,.012,.025,.076,chrome,'metal',.003);
  }
  flush();
  for(const y of hi-lo>1?[.256,1.08,2.026]:[lo+.087,hi-.087]){
    const x=side*(w/2-.03);
    box(x,y,-.003,.045,.072,.006,chrome,'metal',.002);
    rod([x,y,-.004],[x,y,-.012],.017,steel,'metal',24);
    box(x+side*.009,y,-.016,.031,.023,.013,chrome,'metal',.004);
    for(const sy of sides)rod([x,y+sy*.026,-.005],[x,y+sy*.026,-.009],.004);
  }
  flush(door);
}

function coffee(ctx,materials,doors){
  const center={...doors[0],edge:doors[1].pivot},m=moduleAt(ctx,materials,center,[.28,.224,.16],1.2);
  const {box,rod,ring,flush}=m;
  // Espresso machine: open brewing bay, drip grid, steam wand and manometer.
  box(-.32,1.11,-.356,.295,.36,.19,slate,'glaze',.02);
  box(-.32,1.239,-.268,.309,.124,.326,chrome,'metal',.015);
  box(-.32,.951,-.257,.308,.042,.343,coal,'glaze',.009);
  for(let i=0;i<21;i++)box(-.456+i*.0135,.975,-.174,.008,.006,.155,chrome,'metal');
  rod([-.32,1.235,-.106],[-.32,1.235,-.093],.04,coal,'metal',32);
  rod([-.32,1.235,-.093],[-.32,1.235,-.091],.033,milk,'satin',32);
  rod([-.32,1.235,-.09],[-.333,1.258,-.09],.0018,coal);
  for(const s of sides){
    rod([-.32+s*.098,1.235,-.105],[-.32+s*.098,1.235,-.081],.024,coal);
    ring(-.32+s*.098,1.235,-.081,.019,.002,chrome);
  }
  rod([-.32,1.18,-.171],[-.32,1.127,-.171],.045);
  rod([-.32,1.148,-.16],[-.226,1.148,-.058],.012,ink,'satin');
  m.curve([[-.423,1.18,-.155],[-.423,1.135,-.155],[-.462,1.07,-.15],[-.462,1.04,-.15]],.006,chrome);
  cup(m,-.32,.978,-.17,milk);
  for(let i=0;i<3;i++)jar(m,.092+.154*i,.93,-.218,.066,.247-i*.046,[stone,celadon,slate][i]);
  for(let i=0;i<6;i++)cup(m,-.474+i*.134,1.523,-.175,i<3?milk:celadon);
  for(let i=0;i<5;i++)plate(m,.355,1.523+i*.014,-.204,.105);
  for(let i=0;i<4;i++)bowl(m,-.398,1.868+i*.029,-.22,.118,stone);
  for(let i=0;i<6;i++)tumbler(m,-.14+.112*i,1.868,-.172);
  flush(null,doors);
}

// The exported drawer boxes stay in place. Fit their contents to the inside
// faces, including the shallow drawer that clears the bottom of the sink.
function drawerInsert(ctx,materials,d,width,depth,style){
  const m=moduleAt(ctx,materials,d,[.12,.095,.075],width),{box,rod,ring,turn,flush}=m;
  const inner=!!d.doors,base=d.y[0]+.027,z=inner?-.02:0,w=width-.048;
  const double=d.name==='Cajón doble',y=base+(double?.174:0);
  const h=d.y[1]-d.y[0]-.079-(d.id===90?.055:0);
  for(const s of sides){
    box(s*(width/2-(inner?.017:.01)),base+.015,z-depth/2,.01,.026,depth-.029,steel,'metal',.003);
    box(s*(w/2+.011),base+h,z-depth/2,.014,.008,depth-.02,chrome,'metal',.003);
  }
  if(double){
    box(0,y-.008,-.207,w,.016,.39,stone,'satin',.003);
    for(const s of sides)box(s*(w/2-.006),y+.034,-.207,.012,.07,.39,stone,'satin',.003);
    for(const end of [-.018,-.396])box(0,y+.034,end,w,.07,.012,stone,'satin',.003);
  }
  if(style==='spoons'){
    const n=Math.floor(w/.095),dx=w/n;
    box(0,y+.004,z-.159,w,.008,.297,honey,'satin',.003);
    for(let i=0;i<=n;i++)box(i*dx-w/2,y+.04,z-.159,.006,.071,.296,stone,'satin',.002);
    for(let i=0;i<n;i++)for(let j=0;j<2;j++){
      const x=(i+.5)*dx-w/2+.021*(j?1:-1);
      const end=z-.227+(i%3)*.03;
      rod([x,y+.016,z-.053],[x,y+.018,end],.005);
      if(i%2)m.add(new T.SphereGeometry(.017,16,8).scale(1,.23,1.52).translate(x,y+.019,end-.021),chrome,'metal');
      else{
        box(x,y+.016,end-.004,.026,.004,.015,chrome,'metal',.002);
        for(let k=0;k<4;k++)box(x+(k-1.5)*.007,y+.017,end-.03,.003,.004,.041,chrome,'metal');
      }
    }
  }else if(style==='pans'){
    for(const s of sides){
      const x=s*w*.246,r=Math.min(.143,w*.21);
      turn(x,y,z-.19,[[0,0],[r-.02,0],[r,.019],[r,.132],[r-.005,.132],[r-.005,.022],[r-.019,.007],[0,.007]],slate,'metal');
      ring(x,y+.132,z-.19,r-.003,.004,chrome,'metal',PI/2);
      for(const k of sides)box(x,y+.103,z-.19+k*(r+.013),.086,.024,.034,coal,'satin',.008);
      if(s>0){
        rod([x,y+.134,z-.19],[x,y+.14,z-.19],r,steel,'metal',32);
        box(x,y+.154,z-.19,.095,.022,.022,coal,'satin',.006);
      }
    }
  }else if(style==='jars'){
    const count=Math.floor(w/.104);
    for(let i=0;i<count;i++)for(let j=0;j<(depth>.25?2:1);j++){
      const short=d.id===90,k=(i+2*j)%5;
      const x=(i-(count-1)/2)*.103,dz=z-.085-j*.112;
      // The shallow C3 drawer has a single row of lidded stoneware.
      // Keep every vessel between the rails, including at full travel.
      const height=inner?.093:double?.09:short?[.126,.133,.105,.148,.142][k]:.143;
      const r=short?[.044,.045,.039,.043,.045][k]:.045;
      const lid=short?[0xa47850,0x956943,0xb38a5e,0x9d724d,0xaa845b][k]:honey;
      const center=short?dz+.016*Math.cos(i*13.9):dz;
      jar(m,x,y,center,r,height,[stone,celadon,milk][(i+j)%3],lid);
      if(short)ring(x,y+height-.002,center,r-.001,.0012,0x755339,'satin',PI/2);
    }
  }else{
    const r=Math.min(w*.2,.125);
    for(let i=0;i<(inner||double?4:7);i++)plate(m,-w*.238,y+.016*i,z-.169,r,stone);
    for(let i=0;i<(inner||double?2:5);i++)bowl(m,w*.24,y+.029*i,z-.157,.088,celadon);
  }
  flush(d,inner?d.doors:[d]);
}

export function kitchenInteriors(ctx){
  const {fronts}=ctx,materials={};
  // This layout matches proyecto.py (C1–C3). A different export keeps its
  // own interior until the layout and the replacement masks are updated.
  const f=fronts.list;
  if(f[63]?.label!=='Horno'||f[66]?.label!=='Frigorífico'||f[91]?.label!=='Lavavajillas')return;
  const replace=new Map([[62,'all'],[63,'all'],[65,['white','glass']],[66,['white','glass']]]);
  for(let id=67;id<=74;id++)replace.set(id,'all');
  clearPlaceholders(ctx,replace);
  refrigerator(ctx,materials,f[65],f.slice(67,73),true);
  refrigerator(ctx,materials,f[66],f.slice(73,75),false);
  dishwasher(ctx,materials,f[91]);
  oven(ctx,materials,f[62],true);
  oven(ctx,materials,f[63],false);
  const tall=[.118,.568,.968,1.368,1.768];
  pantry(ctx,materials,f[60],tall);
  pantry(ctx,materials,f[61],[1.598],4);
  pantry(ctx,materials,f[64],[.118],1);
  pantry(ctx,materials,f[75],[.118,.468,.868,1.268,1.668]);
  pantry(ctx,materials,f[76],tall,2);
  pantry(ctx,materials,f[77],tall,4);
  pantry(ctx,materials,f[88],[.118,.438],1);
  coffee(ctx,materials,[f[78],f[79]]);
  fronts.contain([f[78],f[79]],f.slice(80,88));
  for(let i=80;i<88;i++)drawerInsert(ctx,materials,f[i],.56,.54,['jars','plates','spoons'][i%3]);
  drawerInsert(ctx,materials,f[89],.87,.54,'pans');
  drawerInsert(ctx,materials,f[90],.87,.22,'jars');
  for(let i=92;i<98;i++)drawerInsert(ctx,materials,f[i],i===94||i===95?.64:.9,.42,
    ['pans','spoons','plates','jars','pans','plates'][i-92]);

  // C3 and C4 share a 96 cm aisle. The 70 cm leaf and a 31.5 cm
  // drawer cannot be fully extended together. Likewise at the C1 corner.
  fronts.interlock(f[91],f[92],f[93]);
  // The lower door sweeps through the oven handle. At the corner the
  // fridge also crosses the outer 15 mm of the long under-sink drawer.
  fronts.interlock(f[63],f[64]);
  fronts.interlock(f[66],f[75],f[88],f[89]);
  fronts.interlock(f[75],f[88]);
}
