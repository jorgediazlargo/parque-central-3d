import * as T from './assets/three.module.js';
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';

const PI=Math.PI,TAU=2*PI,V=(...a)=>new T.Vector3(...a);
const black=0x1d1b19,brass=0xb99c75,steel=0xc4c5c2,bronze=0xb07960,ivory=0xf5eddb,clay=0x9c7658;

// Rigid parts share one indexed draw per finish. A second batch parented to
// each opening door follows its existing hinge, collision and picking logic.
export function accessories(ctx,fronts){
  const {group,plan}=ctx;
  let transform=new T.Matrix4();
  const batches=new Map();
  function frame(x,y,z,angle=0){transform.makeRotationY(angle).setPosition(x,y,z);}
  function add(g,tone,finish='metal'){
    const c=new T.Color(tone),p=g.attributes.position;
    if(!g.attributes.color){
      const colors=new T.BufferAttribute(new Float32Array(p.count*3),3);
      for(let i=0;i<p.count;i++)colors.setXYZ(i,c.r,c.g,c.b);
      g.setAttribute('color',colors);
    }
    if(!batches.has(finish))batches.set(finish,[]);
    batches.get(finish).push(g.applyMatrix4(transform));
  }
  function box(x,y,z,w,h,d,c,mat){
    add(new T.BoxGeometry(w,h,d).translate(x,y,z),c,mat);
  }
  function rod(a,b,r,c,mat,seg=16){
    const from=V(...a),d=V(...b).sub(from),mid=from.clone().addScaledVector(d,.5);
    add(new T.CylinderGeometry(r,r,d.length(),seg)
      .applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),d.normalize())).translate(...mid),c,mat);
  }
  function ring(x,y,z,r,b,c,vertical=false){
    add(new T.TorusGeometry(r,b,6,36).rotateX(vertical?0:PI/2).translate(x,y,z),c);
  }
  function turn(x,y,z,points,c,mat){
    add(new T.LatheGeometry(points.map(a=>new T.Vector2(...a)),36).translate(x,y,z),c,mat);
  }
  const materials={
    metal:new T.MeshStandardMaterial({vertexColors:true,metalness:.65,roughness:.31,envMapIntensity:1.55}),
    clay:new T.MeshStandardMaterial({vertexColors:true,roughness:.46}),
    thread:new T.MeshStandardMaterial({vertexColors:true,roughness:.93,side:T.DoubleSide}),
    glow:new T.MeshBasicMaterial({vertexColors:true})
  };
  function flush(name,moving=null){
    for(const [kind,parts] of batches){
      const obj=new T.Mesh(mergeGeometries(parts),materials[kind]);
      obj.name=name+' · '+kind;obj.receiveShadow=true;obj.castShadow=kind!=='glow';
      group.add(obj);ctx.lightRuntimeObject(obj);
      if(moving)fronts.detail(obj,{moving});
    }
    batches.clear();
  }

  // The actual floor of each carved basin. Cover the original flat drains
  // with a shallow domed stopper or a basket with radial drain slots.
  function waste(px,py,y,c,basket=false){
    const [x,z]=plan(px,py);frame(x,y,z);
    if(basket){
      turn(0,0,0,[[.045,.0003],[.042,.001],[.039,.002],[.035,.006],[.032,.006],[.029,.0045],[0,.0045]],steel);
      rod([0,.004,0],[0,.0053,0],.029,black,'metal',36);
      for(let i=0;i<18;i++){
        const a=i*TAU/18;
        add(new T.BoxGeometry(.004,.0018,.019).translate(0,.0055,.019).rotateY(a),steel);
      }
      ring(0,.0054,0,.029,.001,steel);
      turn(0,0,0,[[.012,.003],[.012,.007],[.005,.009],[.005,.014],[.008,.015],[.008,.018],[0,.018]],steel);
    }else{
      rod([0,.001,0],[0,.0045,0],.027,black,'metal',40);
      ring(0,.0036,0,.027,.0015,c);
      turn(0,0,0,[[.008,.002],[.008,.005],[.023,.006],[.024,.007],[.023,.008],[.014,.009],[0,.0095]],c);
    }
  }
  waste(567.705,588.425,.72,steel,true);
  waste(927.63,592.01,.72,steel,true);
  waste(941.625,442.64,.78,0x988772);
  waste(1036.65,404.435,.78,steel);
  for(const x of [219.93,253.29])waste(x,504.62,.815,bronze);

  // Wall mounted towel bar with two escutcheons. The linen follows the top
  // semicircle, curling back down the rear. Creases flare toward the hems.
  function towelRack(x,y,z,yaw,finish,tint){
    frame(x,y,z,yaw);
    for(const u of [-.163,.163]){
      rod([u,0,0],[u,0,.008],.016,finish,'metal',28);
      rod([u,0,.008],[u,0,.066],.0065,finish);
    }
    rod([-.17,0,.066],[.17,0,.066],.007,finish,'metal',28);
    const rows=[];
    for(let i=12;i>0;i--)rows.push([-.252*i/12,-.012]);
    for(let i=0;i<=12;i++)rows.push([Math.sin(i*PI/12)*.012,-Math.cos(i*PI/12)*.012]);
    for(let i=1;i<=26;i++)rows.push([-.314*i/26,.012]);
    const g=new T.PlaneGeometry(1,1,36,rows.length-1),p=g.attributes.position;
    const colors=new T.BufferAttribute(new Float32Array(p.count*3),3),c=new T.Color(tint);
    for(let j=0;j<rows.length;j++){
      const [h,d]=rows[j],t=Math.max(0,-h/.314),hem=Math.min(j,rows.length-1-j);
      for(let i=0;i<=36;i++){
        const k=j*37+i,u=i/36,phase=TAU*(u*3.4+.077*Math.sin(u*11)+.04*t);
        const fold=Math.sin(phase)+.24*Math.cos(phase*2+1.4);
        const a=(hem===2||hem===4?.76:hem===0?.85:1)*(.975+fold*.047);
        p.setXYZ(k,(u-.5)*(.24+t*.009),h+.004*t*Math.sin(phase+.2),
          .066+d+(.001+.011*t)*fold+.002*t*t+(hem===0?.0015:0));
        colors.setXYZ(k,c.r*a,c.g*a,c.b*a);
      }
    }
    g.setAttribute('color',colors);g.computeVertexNormals();add(g,tint,'thread');
  }
  towelRack(16.697,1.296,-3.03,-PI/2,0xa48d76,0xe9ded2);
  towelRack(17.557,1.284,-4.721,0,steel,0xabb9b1);
  // Fine cotton loop relief. Repeat at a fixed scale independent of the room.
  const tile=new Uint8Array(128*128*4);
  for(let i=0;i<128*128;i++){
    const v=148+Math.sin(i*147.497)*74+Math.cos(i*21.863)*28;
    tile.set([v,v,v,255],i*4);
  }
  const bump=new T.DataTexture(tile,128,128);
  bump.wrapS=bump.wrapT=T.RepeatWrapping;bump.repeat.set(2,5);
  bump.generateMipmaps=true;bump.minFilter=T.LinearMipmapLinearFilter;bump.magFilter=T.LinearFilter;bump.needsUpdate=true;
  materials.thread.bumpMap=bump;materials.thread.bumpScale=.0006;

  // The small objects do not appear in the worktop bake. Keep all soft
  // footprints in one draw, including the utensils by the sink.
  const contacts=[];
  function footprint(x,z,w,d){
    const disc=new T.RingGeometry(0,1,24,4),p=disc.attributes.position;
    const rgba=new Float32Array(p.count*4);
    for(let i=0;i<p.count;i++){
      const t=Math.hypot(p.getX(i),p.getY(i));
      rgba[4*i+3]=.56*(1-T.MathUtils.smoothstep(t,.3,1));
    }
    disc.setAttribute('color',new T.BufferAttribute(rgba,4));
    contacts.push(disc.rotateX(-PI/2).scale(w,1,d).translate(x,.00022,z).applyMatrix4(transform));
  }
  function pump(x,z,c){
    turn(x,0,z,[[0,.002],[.024,.002],[.026,0],[.029,0],[.032,.002],[.033,.006],
      [.033,.115],[.032,.122],[.029,.126],[.017,.134],[.013,.138],[.012,.143],[0,.143]],c,'clay');
    turn(x,0,z,[[.012,.142],[.014,.143],[.014,.158],[.013,.16],[.006,.16],[.005,.161]],black);
    ring(x,.145,z,.014,.00055,0x423930);
    rod([x,.16,z],[x,.175,z],.005,steel);
    turn(x,0,z,[[0,.172],[.009,.172],[.011,.174],[.011,.178],[.009,.18],[0,.181]],black);
    const spout=new T.CatmullRomCurve3([V(x,.176,z),V(x+.017,.177,z),V(x+.032,.176,z),V(x+.036,.17,z)]);
    add(new T.TubeGeometry(spout,10,.0036,10),black);
    // Thin paper sleeve with curved strokes printed on the cylinder.
    turn(x,0,z,[[.033,.030],[.03335,.030],[.03335,.089],[.033,.089]],ivory,'clay');
    for(const [h,w,r] of [[.072,.021,.0011],[.064,.014,.00065],[.046,.009,.00055]]){
      add(new T.CylinderGeometry(.03344,.03344,r,8,1,true,-w/.067,w/.0335).translate(x,h,z),black,'clay');
    }
    footprint(x,z,.054,.054);
  }
  function soap(x,z){
    // An elliptical turned dish with a foot, rolled rim and a flat well.
    // Shade the inside directly below the soap in the same ceramic batch.
    const dish=new T.LatheGeometry([[0,.002],[.035,.002],[.036,0],[.042,0],[.044,.002],
      [.045,.005],[.062,.009],[.073,.017],[.074,.020],[.073,.022],[.070,.022],
      [.062,.017],[.053,.014],[.047,.013],[.039,.013],[0,.013]].map(q=>new T.Vector2(...q)),36);
    const p=dish.attributes.position,c=new T.Color(0x9a8068),rgb=new Float32Array(3*p.count);
    for(let i=0;i<p.count;i++){
      const a=.48+.52*T.MathUtils.smoothstep(Math.hypot(p.getX(i),p.getZ(i)),.034,.055);
      rgb.set([c.r*a,c.g*a,c.b*a],3*i);
    }
    dish.setAttribute('color',new T.BufferAttribute(rgb,3));
    add(dish.scale(1,1,.6).translate(x,0,z),0,'clay');
    const bar=new T.LatheGeometry([[0,.013],[.033,.013],[.040,.014],[.045,.017],
      [.047,.022],[.047,.031],[.045,.035],[.040,.038],[.031,.040],[0,.041]].map(q=>new T.Vector2(...q)),32);
    add(bar.scale(1,1,.59).rotateY(-.13).translate(x,0,z),ivory,'clay');
    footprint(x,z,.086,.055);
  }
  frame(15.71,.9,-3.526);pump(-.061,0,0x583625);soap(.065,.04);
  frame(18.14,.9,-3.833,-PI/2);pump(.035,0,0x586153);soap(-.04,.086);
  frame(2.524,.9,-2.163,PI);soap(0,0);

  // Kitchen back counter. Turned stoneware utensil crock, oak spoons, a
  // wire whisk and an olive-oil cruet. Keep the sink and pocket doors free.
  frame(9.46,.9,-.488,PI);
  const crockProfile=[[0,.002],[.042,.002],[.044,0],[.05,0],[.051,.004],[.056,.007],[.057,.014]];
  for(let i=1;i<=38;i++)crockProfile.push([.057+i*.000073+.00019*Math.sin(i*2.7),.014+i*.0033]);
  crockProfile.push([.06,.146],[.059,.149],[.057,.15],[.055,.15],[.053,.148],[.053,.143],
    [.05,.028],[.048,.016],[.045,.012],[0,.012]);
  const crock=new T.LatheGeometry(crockProfile.map(a=>new T.Vector2(...a)),36);
  const crockColor=new T.Color(0xd0bda6),shade=new Float32Array(crock.attributes.position.count*3);
  for(let i=0;i<shade.length/3;i++){
    const j=i%crockProfile.length;
    const light=j>49?.17+.69*T.MathUtils.smoothstep(crockProfile[j][1],.012,.15):
      j<6?.58+.063*j:1+.018*Math.sin(j*2.7);
    shade.set([light*crockColor.r,light*crockColor.g,light*crockColor.b],3*i);
  }
  crock.setAttribute('color',new T.BufferAttribute(shade,3));add(crock,0,'clay');
  ring(0,.141,0,.0597,.0012,0x9b805f);
  footprint(0,0,.081,.081);
  // Each handle rests on the 12 mm floor of the vessel, clear of the lip.
  // Revolve the carved well and its rounded edge before shaping the oval.
  for(const [x,z,bx,by,bz,twist,r,tint] of [
    [-.018,.009,-.071,.302,.026,.55,.023,0xbb8651],
    [.011,-.026,.049,.33,.001,-.32,.022,0xd3a16b],
    [.003,.009,.074,.275,.045,-.8,.019,0xb87e43]
  ]){
    const tip=V(bx,by,bz),base=V(x,.0135,z),axis=tip.clone().sub(base);
    const rotation=new T.Quaternion().setFromUnitVectors(V(0,1,0),axis.normalize())
      .multiply(new T.Quaternion().setFromAxisAngle(V(0,1,0),twist));
    const head=new T.LatheGeometry([[0,-.014],[.28,-.013],[.59,-.009],[.81,-.005],[.94,-.002],
      [1,.001],[.99,.0028],[.96,.0036],[.90,.003],[.79,0],[.63,-.0035],[.38,-.007],[0,-.009]]
      .map(q=>new T.Vector2(...q)),36).rotateX(PI/2).scale(r,r*1.65,1);
    const p=head.attributes.position,hue=new T.Color(tint),wood=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const grain=Math.sin(p.getX(i)*720+p.getY(i)*36+Math.sin(p.getY(i)*90));
      const light=(.93+.055*grain)*(1+.015*Math.sin(i%13))*(1+Math.min(0,p.getZ(i))*23);
      wood.set([hue.r*light,hue.g*light,hue.b*light],3*i);
    }
    head.setAttribute('color',new T.BufferAttribute(wood,3));
    add(head.applyQuaternion(rotation).translate(...tip),0,'clay');
    const end=V(0,-r*1.22,-.006).applyQuaternion(rotation).add(tip);
    rod(base.toArray(),end.toArray(),.0053,tint,'clay');
  }
  rod([-.006,.0135,-.014],[-.016,.226,-.053],.008,steel);
  ring(-.016,.224,-.053,.0077,.0012,0x928779);
  for(let i=0;i<5;i++){
    const pts=[];
    for(let j=0;j<=16;j++){
      const a=TAU*j/16;
      pts.push(V(.028*Math.sin(a)*(.8-.2*Math.cos(a)),.05*(1-Math.cos(a)),0)
        .applyAxisAngle(V(0,1,0),PI*i/5).add(V(-.016,.226,-.053)));
    }
    add(new T.TubeGeometry(new T.CatmullRomCurve3(pts),32,.00085,6),steel);
  }
  turn(-.139,0,.02,[[0,.003],[.03,.003],[.033,0],[.036,0],[.039,.003],[.04,.007],
    [.04,.14],[.039,.149],[.036,.156],[.029,.164],[.021,.17],[.016,.178],[.014,.186],
    [.014,.204],[.0144,.205],[.0144,.208],[0,.208]],0x586446,'clay');
  footprint(-.139,.02,.062,.062);
  ring(-.139,.204,.02,.014,.0011,0x38352a);
  turn(-.139,0,.02,[[0,.206],[.015,.206],[.015,.216],[.014,.218],[.008,.220],[.007,.224],[0,.224]],brass);
  ring(-.139,.215,.02,.015,.00055,0x947956);
  const pourer=new T.CatmullRomCurve3([V(-.139,.221,.02),V(-.139,.236,.02),V(-.146,.251,.02),V(-.161,.259,.02)]);
  add(new T.TubeGeometry(pourer,16,.004,12),steel);
  const outlet=V(-.161,.259,.02),tangent=pourer.getTangent(1);
  rod(outlet.toArray(),outlet.clone().addScaledVector(tangent,.0003).toArray(),.0031,black);
  frame(8.605,.9,-.452,PI);pump(0,0,0x705543);
  const shadow=new T.Mesh(mergeGeometries(contacts),new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  }));
  shadow.name='Apoyos de jaboneras y dosificadores';shadow.renderOrder=1;shadow.raycast=()=>{};group.add(shadow);
  // Replace the four identical spherical silhouettes on the island. Read
  // each centre from the original mesh to retain the B01 still life layout.
  const fruit=ctx.scene.getObjectByName('Cocina atrezo')?.children[4];
  if(fruit?.geometry.attributes.position.count===4*21*15){
    frame(0,0,0);
    const p=fruit.geometry.attributes.position,skin=new T.BufferAttribute(new Float32Array(p.count*3),3);
    const base=V(),bounds=new T.Box3();
    const colours=[0x963c2b,0x94a14c,0x8d3624,0xb66331];
    for(let i=0;i<4;i++){
      const start=i*315,end=start+315,shade=new T.Color(colours[i]);
      bounds.makeEmpty();
      for(let j=start;j<end;j++)bounds.expandByPoint(base.fromBufferAttribute(p,j));
      bounds.getCenter(base);
      const h=bounds.max.y-base.y;
      for(let j=start;j<end;j++){
        const x=p.getX(j)-base.x,z=p.getZ(j)-base.z,y=(p.getY(j)-base.y)/h;
        const a=Math.atan2(z,x),t=Math.hypot(x,z)/h;
        const d=1+.09*y+.026*Math.sin(5*a+i)*y*y;
        p.setXYZ(j,base.x+d*x,p.getY(j)-h*.27*Math.exp(-12*t*t)*Math.max(0,y),base.z+d*z);
        const hue=.88+.16*Math.cos(a+i)+.09*Math.sin(j*137);
        skin.setXYZ(j,shade.r*hue,shade.g*(hue+.21*y),shade.b*hue);
      }
      rod([base.x,base.y+.68*h,base.z],[base.x+.004,base.y+h+.008,base.z-.003],.00145,0x51341d,'clay',8);
      if(i%2===0)add(new T.SphereGeometry(1,14,8).scale(.016,.0014,.006).rotateZ(.33)
        .translate(base.x+.017,base.y+h+.009,base.z-.003),0x5d6e3b,'clay');
    }
    fruit.material.color.set(0xffffff);fruit.material.vertexColors=true;fruit.material.needsUpdate=true;
    p.needsUpdate=true;fruit.geometry.setAttribute('color',skin);fruit.geometry.computeVertexNormals();
    fruit.geometry.computeBoundingSphere();
  }
  flush('Accesorios de baño y cocina');
  if(fronts?.list[62]?.label!=='Microondas'||fronts?.list[63]?.label!=='Horno')return;
  // C1. The existing model already provides the dark fascia, digits, glass,
  // fan, turntable, light and hinges. Match their exact local coordinate frame.
  for(const id of [62,63]){
    const f=fronts.list[id],micro=id===62;
    const [x,z]=f.pivot,[ex,ez]=f.edge||f.pivot;
    frame((x+ex)/2,0,(z+ez)/2,Math.atan2(...f.out));
    const height=micro?.427:.367,y0=f.y[0],mid=y0+height/2,cy=y0+height+.036;
    // Knurled knob skirts, satin bezels, radial position marks.
    for(const dir of [-1,1]){
      const u=dir*.216;
      ring(u,cy,.037,.0218,.0012,steel,true);
      ring(u,cy,.019,.024,.00085,black,true);
      for(let j=0;j<48;j++){
        const a=j*TAU/48;
        add(new T.BoxGeometry(.0007,.00065,.014).translate(.024,0,0).rotateZ(a)
          .translate(u,cy,.027),j%2?0xa2a19d:0x72787c);
      }
      for(let i=0;i<13;i++){
        const a=(i-6)*PI*.137;
        add(new T.BoxGeometry(.0008,i%3===0?.004:.002,.0005).translate(0,.028,0)
          .rotateZ(a).translate(u,cy,.01782),ivory,'glow');
      }
    }
    // Printed power, timer, adjustment and start icons, no fake display text.
    ring(-.144,cy,.018,.006,.00065,ivory,true);
    box(-.144,cy+.005,.019,.0014,.008,.001,ivory,'glow');
    ring(-.095,cy,.018,.006,.0006,ivory,true);
    box(-.095,cy+.002,.019,.0009,.004,.001,ivory,'glow');
    box(-.093,cy,.019,.004,.0009,.001,ivory,'glow');
    for(const u of [.071,.108])box(u,cy,.018,.01,.001,.0006,ivory,'glow');
    box(.108,cy,.018,.001,.01,.0006,ivory,'glow');
    for(const s of [-1,1])rod([.141,cy+s*.006,.018],[.151,cy,.018],.00065,ivory,'glow',6);
    rod([.141,cy-.006,.018],[.141,cy+.006,.018],.00065,ivory,'glow',6);
    // Air return immediately below the control strip.
    box(0,cy-.033,.015,.54,.004,.003,black);
    for(let i=-21;i<=21;i++)box(.012*i,cy-.033,.017,.001,.0035,.004,0x646665);
    flush(f.name+' · mandos');
    if(micro){
      // Three rollers and a guide ring underneath the glass turntable.
      ring(0,y0+.046,-.257,.137,.003,0x514f4a);
      for(let i=0;i<3;i++){
        const a=i*TAU/3;
        add(new T.CylinderGeometry(.0065,.0065,.014,14).rotateZ(PI/2).translate(0,0,.137)
          .rotateY(a).translate(0,y0+.044,-.257),ivory,'clay');
      }
      for(let row=0;row<5;row++)for(let col=0;col<13;col++){
        box((col-6)*.014,mid+.078+row*.009,-.485,.009,.004,.005,black);
      }
    }else{
      // Returns joining the straight grill elements in the existing cavity.
      for(let j=0;j<4;j++){
        const s=j%2?1:-1;
        const arc=new T.QuadraticBezierCurve3(V(s*.205,y0+.318,-.11-j*.063),
          V(s*.251,y0+.318,-.1415-j*.063),V(s*.205,y0+.318,-.173-j*.063));
        add(new T.TubeGeometry(arc,9,.005,10),0x292621);
      }
      for(const s of [-1,1]){
        for(let j=0;j<5;j++)rod([s*.212,y0+.069+j*.054,-.070],[s*.212,y0+.069+j*.054,-.042],.0045,steel);
        box(s*.202,y0+.184,-.065,.014,.019,.011,steel);
      }
    }
    flush(f.name+' · cámara');
    if(micro){
      // Anti-aliased perforations on the inside of the opening glass. Blend
      // towards the average coverage when smaller than one screen pixel.
      const pane=new T.PlaneGeometry(.446,height-.156).translate(0,mid,.025).applyMatrix4(transform);
      const screen=new T.MeshBasicMaterial({color:0x1d1b19,side:T.DoubleSide,transparent:true,opacity:.46,depthWrite:false});
      screen.forceSinglePass=true;
      screen.onBeforeCompile=sh=>{
        sh.vertexShader='varying vec2 gridUV;\n'+sh.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n gridUV=uv*vec2(180.,109.);');
        sh.fragmentShader='varying vec2 gridUV;\n'+sh.fragmentShader.replace('#include <opaque_fragment>',`
          float cell=length(fract(gridUV)-.5);
          float fw=max(.02,max(fwidth(gridUV.x),fwidth(gridUV.y)));
          float alpha=smoothstep(.35-.5*fw,.35+.5*fw,cell);
          diffuseColor.a*=mix(alpha,.6,smoothstep(.34,.9,fw));
          #include <opaque_fragment>`);
      };
      const guard=new T.Mesh(pane,screen);guard.name='Microondas · rejilla';
      group.add(guard);fronts.detail(guard,{moving:f});
      // Flush grip along the right edge, clear of the cabinet beside it.
      box(.256,mid,.032,.031,.18,.002,black);
      box(.269,mid,.035,.005,.178,.006,steel);
    }else{
      for(const s of [-1,1]){
        for(let j=0;j<3;j++)add(new T.TorusGeometry(.011,.0006,6,28).rotateY(PI/2)
          .translate(s*(.226-j*.003),y0+height-.036,.064),0x806344);
        rod([s*.247,y0+.035,-.028],[s*.247,y0+.035,-.033],.009,black);
        rod([s*.247,y0+.035,-.033],[s*.247,y0+.035,-.035],.005,steel);
      }
    }
    flush(f.name+' · herrajes de puerta',f);
  }
}
