import * as T from './assets/three.module.js';
import {arbolado} from './arbolado.mjs?v=104520407f';
import {streetMaterial,streetMap} from './parc-material.mjs?v=17501581fa';
import {bearing} from './soleamiento.mjs?v=9f0661e338';

// Survey grid in pixels of the PNOA crop, measured from (300,450).
// X east, Z south, elevation above the avenue. Rotate once at the root
// into the apartment's axes. The terrace edge is the registration point.
export const point=(u,v)=>[(u-898)*.307,(v-922)*.307];
const shift=([x,z],a,b)=>[x+a,z+b];
function frame(a,b){
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const c=(b[0]-a[0])/length,s=(b[1]-a[1])/length;
  return {length,at:(u,v=0)=>shift(a,u*c-v*s,u*s+v*c)};
}
const palette=new Map();
function paint(value){
  if(!palette.has(value))palette.set(value,new T.Color(value));
  return palette.get(value);
}
export function parc(scene,ortho,sky,solar,city){
  const root=new T.Group();
  scene.add(root);root.name='Parc Central · València';
  root.position.set(9.4,-38.6,-10.7);root.rotation.y=bearing*Math.PI/180;
  const {map,spot}=streetMap(),material=streetMaterial(ortho,map,sky,solar,city);
  let seed=34157;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=a=>a[Math.floor(rand()*a.length)];
  let positions=[],colors=[],surface=[],indices=[];
  function flush(name){
    const g=new T.BufferGeometry();
    for(const [key,arr,n] of [['position',positions,3],['pigment',colors,3],['surface',surface,4]])
      g.setAttribute(key,new T.Float32BufferAttribute(arr,n));
    g.setIndex(indices);
    const mesh=new T.Mesh(g,material);mesh.name=name;root.add(mesh);
    positions=[];colors=[];surface=[];indices=[];
    return mesh;
  }
  // surface.xy = metric tile coordinates or a count of window bays.
  // surface.z selects plain, orthophoto, tile, window, water, lamp,
  // vegetation, paving, leaf, asphalt or headlight in parc-material.
  // surface.w holds a per-block seed or an emission multiplier.
  function vertex([x,z],h,color,t=1,id=0,key=0,u=0,v=0){
    const c=paint(color);
    positions.push(x,h,z);colors.push(c.r*t,c.g*t,c.b*t);surface.push(u,v,id,key);
    return positions.length/3-1;
  }
  function tri(a,b,c){indices.push(a,b,c);}
  function quad(a,b,c,d,heights,color,t=1,id=0,w=1,h=1,key=0){
    const n=vertex(a,heights[0],color,t,id,key);
    vertex(b,heights[1],color,t,id,key,w);
    vertex(c,heights[2],color,t,id,key,w,h);
    vertex(d,heights[3],color,t,id,key,0,h);
    tri(n,n+1,n+2);tri(n,n+2,n+3);
  }
  function wall(a,b,lo,hi,color,t=1,id=0,w=1,h=1,key=0){
    quad(a,b,b,a,[lo,lo,hi,hi],color,t,id,w,h,key);
  }
  function lid(r,y,color,t=1,id=0,key=0){
    quad(...r,[y,y,y,y],color,t,id,1,1,key);
  }
  function rect({at},x,z,w,d){
    return [at(x,z),at(x+w,z),at(x+w,z+d),at(x,z+d)];
  }
  function box(r,lo,hi,color,t=1,id=0,key=0){
    for(let i=0;i<4;i++)wall(r[i],r[(i+1)%4],lo,hi,color,t*[.58,.81,.94,.68][i],id,1,1,key);
    lid(r,hi,color,t,id,key);
  }
  function beam(a,b,w,y,top,color,t=1){
    const f=frame(a,b);
    box(rect(f,0,-w/2,f.length,w),y,top,color,t);
  }
  function patch(points,y,color,id=0){
    const start=positions.length/3;
    for(const p of points)vertex(p,y,color,1,id);
    for(const face of T.ShapeUtils.triangulateShape(points.map(([x,z])=>new T.Vector2(x,z)),[]))
      tri(...face.map(i=>start+i));
  }
  const plan=coords=>coords.map(([u,v])=>point(u,v));
  const stone=0xefe0c8,steel=0x444648,iron=0x2a3033,glazing=0x273440,white=0xf4eee2;
  lid(plan([[-300,-450],[1748,-450],[1748,1598],[-300,1598]]),0,white,1,1);
  // Replace the construction footprint in the aerial survey. The low
  // podium is a separate volume. The outline follows the cadastral plot.
  patch(plan([[628,923],[877,784],[900,786],[965,987],[788,952]]),.12,0xa88965,6);
  const podium=plan([[881,794],[905,790],[939,851],[914,953],[852,939]]);
  patch(podium,4.35,0xe5dacd,7);
  for(let i=0;i<podium.length;i++){
    const a=podium[i],b=podium[(i+1)%podium.length];
    wall(a,b,.05,4.5,0xc0ad96,.71);beam(a,b,.23,4.49,4.61,white);
    wall(a,b,4.61,5.34,0x93afba,.69);beam(a,b,.054,5.34,5.41,steel);
    const f=frame(a,b);
    for(let k=0;k<f.length;k+=1.55)wall(f.at(k),f.at(k+.045),4.59,5.37,steel);
  }
  const basin=plan([[894,811],[903,808],[925,850],[920,867],[882,859]]);
  patch(basin,4.44,0x0086a4,4);
  for(let i=0;i<basin.length;i++)beam(basin[i],basin[(i+1)%basin.length],.37,4.36,4.55,white);
  const steps=frame(basin[0],basin[1]);
  for(let i=0;i<5;i++)lid(rect(steps,.22,.21+i*.33,steps.length-.4,.31),4.49-i*.009,0x64cbd5,1.3-.17*i,4);
  const deck=frame(podium[0],podium[4]);
  for(let i=0;i<9;i++){
    const x=4+i*1.48;
    if(i%3===0){
      box(rect(deck,x,-1.16,.71,.71),4.36,4.92,0xb29072);
      box(rect(deck,x-.1,-1.25,.87,.86),4.92,5.52,0x53652d);
    }else{
      box(rect(deck,x,-2.36,.74,1.96),4.38,4.59,0x614135);
      box(rect(deck,x+.04,-2.33,.66,1.86),4.59,4.66,0xe1cfb8);
      quad(...rect(deck,x+.04,-1.05,.66,.58),[4.66,4.66,5.04,5.04],0xb39b85);
    }
  }
  box(rect(deck,.65,-2.92,2.88,2.64),4.36,7.01,0xd1c4b5);
  wall(deck.at(.88,-.25),deck.at(2.07,-.25),4.37,6.53,steel);
  // Corner shower, stainless ladder rails and planters along the glass.
  for(const t of [3.8,4.46]){
    const f=frame(basin[2],basin[3]);
    beam(f.at(t,-.6),f.at(t,.37),.076,5.03,5.11,white);
    for(const z of [-.6,.37])box(rect(f,t-.04,z-.04,.08,.08),4.46,5.09,0xb6b8bf);
  }
  for(const t of [5.1,8.35,11.6,14.85,18.1]){
    const f=frame(podium[1],podium[2]);
    box(rect(f,t,.52,.86,.88),4.35,4.92,0xb68266);
    box(rect(f,t+.12,.63,.63,.64),4.92,5.46,0x596331);
  }
  for(let i=0;i<5;i++){
    const [x,z]=deck.at(1.63+i*3.71,-.68);
    spot([x,z],4,.9,true);
    box(rect(deck,1.56+i*3.71,-.73,.14,.14),4.36,4.9,steel);
    box(rect(deck,1.56+i*3.71,-.73,.14,.14),4.9,5.02,0xffcb77,1,5,4);
  }
  flush('Terreno · piscina y solárium');

  // Railway sheds. Cross section along the short end, depth towards
  // the opposite gable. Recessed gates have a semicircular fanlight.
  function hall(a,b,depth,eave,rise,tiles){
    const f=frame(a,b),{at,length:w}=f;
    const sign=Math.sign(depth),top=eave+rise;
    const brick=0xd4955b,trim=0xf2be79;
    for(const z of [0,depth]){
      const out=z?sign:-sign;
      wall(at(0,z),at(w,z),0,eave,brick,.91);
      const n=vertex(at(0,z),eave,brick);
      vertex(at(w,z),eave,brick);vertex(at(w*.5,z),top,brick);tri(n,n+1,n+2);
      wall(at(.1,z+.1*out),at(w-.1,z+.1*out),.1,.75,0x966d50);
      for(const x of [.21,w*.5-2.91,w*.5+2.91,w-.21])
        box(rect(f,x-.22,z-.24,.44,.48),0,eave+.18,trim);
      const radius=Math.min(2.44,w*.231),cz=z+.21*out;
      wall(at(w/2-radius,cz),at(w/2+radius,cz),0,eave-1,glazing);
      for(let i=0;i<16;i++){
        const arc=(j,r)=>[at(w/2+r*Math.cos(j*Math.PI/16),cz),eave-1+r*Math.sin(j*Math.PI/16)];
        const [p,y]=arc(i,radius),[q,h]=arc(i+1,radius);
        const [u,Y]=arc(i,radius+.32),[v,H]=arc(i+1,radius+.32);
        quad(p,q,v,u,[y,h,H,Y],trim);
        const k=vertex(at(w/2,cz),eave-1,iron);
        vertex(p,y,iron);vertex(q,h,iron);tri(k,k+1,k+2);
      }
      for(let j=-2;j<=2;j++)
        wall(at(w/2+j*.83,cz+.06*out),at(w/2+j*.83+.085,cz+.06*out),.1,eave-1,0x906441);
      for(const x of [w*.2,w*.8]){
        wall(at(x-.85,cz),at(x+.85,cz),1.2,eave-.86,iron);
        beam(at(x-.97,cz),at(x+.97,cz),.23,1.02,1.2,trim);
      }
    }
    const bays=Math.round(Math.abs(depth)/5);
    for(const side of [0,1]){
      const x=w*side,out=side?1:-1;
      wall(at(x),at(x,depth),0,eave,brick,side?.87:.65);
      for(let i=0;i<bays;i++){
        const z=depth*i/bays;
        box(rect(f,x-.18,z-.17,.36,.34),0,eave,trim,.85);
        wall(at(x+.11*out,z+sign*.9),at(x+.11*out,z+depth/bays-sign*.9),1.5,eave-.82,steel);
        spot(at(x+out*.6,z),5,.8);
      }
      const edge=x+.48*out;
      quad(at(edge,-.43*sign),at(edge,depth+.43*sign),at(w/2,depth+.43*sign),at(w/2,-.43*sign),
        [eave,eave,top,top],tiles,side?.74:1.12,2,Math.abs(depth),w*.5);
      beam(at(edge,-.43*sign),at(edge,depth+.43*sign),.16,eave-.16,eave+.04,0x663f2c);
    }
    beam(at(w/2,-.54*sign),at(w/2,depth+.54*sign),.28,top-.05,top+.13,0xe19361);
  }
  hall(point(801,741),point(854,713),-82.8,5.85,2.68,0xb55737);
  hall(point(268,504),point(349,530),-96,7.6,3.54,0xaa6245);
  for(const z of [434,374])hall(point(416+(434-z)*.28,z),point(464+(434-z)*.28,z+13),-16,5.28,1.76,0xc97b51);
  for(const z of [447,387])hall(point(464+(447-z)*.28,z),point(513+(447-z)*.28,z+13),-16,5.28,1.76,0xc97b51);
  for(let i=0;i<4;i++)hall(point(520-i*17,253-i*31),point(590-i*17,216-i*31),-10.65,5.6,1.2,0xb07654);
  hall(point(283,1415),point(250,1355),-138,6.35,2.55,0xb96e4b);
  flush('Naves del parque · cerchas y teja');

  // Street fronts traced along the avenue. Each segment has its own
  // roofline, stairwell, projecting floor slabs and roller blinds.
  const fronts=[0xb76140,0xc57850,0xe6bc8b,0xb37456,0xd78c59,0xd4c5af,0xe8c99e,0x964e39];
  function block(f,x,w,depth,floors,detail=false,color=pick(fronts)){
    const h=floors*3.04+1,foot=rect(f,x,0,w,depth),key=rand();
    for(let i=0;i<4;i++){
      const a=foot[i],b=foot[(i+1)%4];
      const width=i%2?Math.abs(depth):w;
      wall(a,b,0,h,color,[1,.68,.59,.78][i],3,Math.max(1,Math.round(width/2.98)),floors,key);
    }
    const roof=pick([0xd4cabc,0xc5ac94,0xede4d9,0xc29678]);
    lid(foot,h,roof);
    box(rect(f,x+w*.22,depth*.28,w*.36,depth*.34),h,h+2.55,0xe8dfce);
    if(!detail)return;
    // Street corners also have shallow balconies on the return facade.
    const end=frame(foot[0],foot[3]);
    const sign=Math.sign(depth);
    const count=Math.floor(end.length/3);
    for(let i=1;i<floors;i++){
      const y=1+i*3.04;
      for(let j=0;j<count-1;j+=3){
        const u=.47+j*3,span=Math.min(5.5,end.length-u-.35);
        if(key<.26&&j>0)continue;
        box(rect(end,u,0,span,.78*sign),y-.21,y,key<.45?stone:color);
        wall(end.at(u,.75*sign),end.at(u+span,.75*sign),y,y+.6,0x423e39,.8);
        beam(end.at(u,.75*sign),end.at(u+span,.75*sign),.072,y+.82,y+.91,iron);
        if((i+j)%3===0)box(rect(end,u+.36,.21*sign,1.13,.37*sign),y+.54,y+.91,0x46562f);
      }
    }
    for(let i=0;i<4;i++)beam(foot[i],foot[(i+1)%4],.24,h,h+.68,white);
    for(const u of [w*.23,w*.51]){
      box(rect(f,x+u,depth*.34,.075,.075),h+2.55,h+5.73,steel);
      beam(f.at(x+u-.79,depth*.34),f.at(x+u+.79,depth*.34),.043,h+5.39,h+5.44,steel);
    }
    for(let i=0;i<w/3;i++){
      box(rect(f,x+1+i*2.7,depth*.79,.94,.86),h,h+.58+rand()*.63,0xa69e90);
    }
    const out=-Math.sign(depth);
    wall(f.at(x,.13*out),f.at(x+w,.13*out),0,3.8,glazing);
    wall(f.at(x,.15*out),f.at(x+w,.15*out),2.74,3.76,pick([0x4b6593,0x963c21,0x715548]),1,5,1,1,.62);
    for(let i=0;i<w;i+=3.1)box(rect(f,x+i,0,.39,.5*out),0,3.95,stone,.83);
    for(let i=1;i<floors;i++){
      const y=1+i*3.04;
      for(let j=0;j<w-2;j+=8.7){
        const span=Math.min(w-j-1,5.75);
        box(rect(f,x+j+.5,0,span,out*1.03),y-.2,y,key>.5?stone:color);
        wall(f.at(x+j+.5,out),f.at(x+j+.5+span,out),y,y+.72,glazing,.64);
        beam(f.at(x+j+.5,out),f.at(x+j+.5+span,out),.065,y+.77,y+.86,iron);
        if(rand()<.24)quad(...rect(f,x+j+.5,0,span,out*1.33),[y+2.71,y+2.71,y+1.93,y+1.93],pick([0x948361,0x95614a,0xddd2b0]));
      }
    }
    for(let i=0;i<w;i+=3)spot(f.at(x+i,out),8,.85);
  }
  function row(u,v,x,y,depth,levels,detail=false){
    const f=frame(point(u,v),point(x,y)),w=f.length/levels.length;
    levels.forEach((n,i)=>block(f,i*w,w,depth,n,detail));
  }
  row(1109,748,1389,598,17,[8,7,8,7,6],true);
  row(1050,689,1393,507,-16,[8,8,7,8,7,6],true);
  row(1065,668,1014,576,16,[8,8],true);
  row(900,490,823,336,16,[8,7,7],true);
  row(825,324,1130,162,-14,[8,8,8,7,7,8],true);
  row(797,272,731,146,17,[7,7,8],true);
  row(736,141,1083,-45,15,[7,7,7,7,8,8]);
  row(715,93,1059,-95,-16,[7,8,7,8,6,6]);
  row(703,69,481,-376,16,[7,8,8,6,7,6,8,6,8,7]);
  row(459,-374,762,-522,18,[7,7,7,6,6]);
  row(622,-102,992,-297,-17,[7,7,6,5,7,7,8]);
  row(655,-58,1015,-246,16,[7,7,7,7,8,6,7]);
  row(920,475,1158,342,-13,[3,3,4,4,4]);
  row(1108,-90,1417,466,16,[8,6,6,6,5,6,5,7,7,6,8,7]);
  row(1151,-111,1463,462,-17,[7,7,6,6,7,5,7,7,6,7,8,7]);
  row(1449,544,1774,369,18,[7,7,7,5,6,8]);
  row(1471,616,1692,1013,-17,[8,7,6,5,8,8,8,8]);
  row(1377,967,1705,792,-16,[7,8,7,6,6,8]);
  row(810,1049,962,1079,19,[13,13,13],true);
  // Rounded corner overlooking the crossing.
  const centre=point(1253,749);
  const arc=a=>shift(centre,30*Math.cos(a),30*Math.sin(a));
  for(let i=0;i<10;i++){
    const a=arc(.65+i*.239),b=arc(.65+(i+1)*.239);
    wall(a,b,0,25.9,0xc47a53,1,3,3,8,.72);
    patch([a,b,centre],25.9,0xe9dcc9);
    for(let j=1;j<=8;j++)beam(a,b,.86,3.07*j,3.07*j+.38,0xc68a62);
  }
  box(rect(frame(centre,shift(centre,1,0)),-13,-10,29,25),0,28.6,white);
  // Rails and canopies on the west side. Keep the alignment in the
  // orthophoto, including the staggered ends of the platforms.
  for(let i=0;i<12;i++){
    const f=frame(point(129-i*17,-276),point(-139-i*17,1225));
    for(const side of [-.72,.72])beam(f.at(0,side),f.at(f.length,side),.12,.01,.16,0x827d72);
    if(i>2&&i%2){
      const offset=34+(i%3)*16;
      box(rect(f,offset,-3.3,214,6.6),5,5.62,0xa6a7a4);
      box(rect(f,offset,1.2,214,.55),5.62,5.91,0xdddeda);
      for(let x=offset;x<offset+214;x+=11)box(rect(f,x,0,.31,.31),0,5,0x777977);
    }
  }
  flush('Russafa · manzanas y estación');

  function lamp(p,h=5){
    const f=frame(p,shift(p,1,0));
    box(rect(f,-.052,-.052,.104,.104),0,h,iron);
    box(rect(f,-.26,-.21,.52,.42),h-.18,h,0xffcf82,1,5,6);
    lid(rect(f,-.32,-.26,.64,.52),h+.04,steel);
    spot(p,h*1.54,1,true);
  }
  const carColors=[white,0xa2a3a1,0xc7c8c8,0x293445,0x434342,0x1e3857,0xb02c20,0x303134,white];
  function vehicle(f,x,z,dir=1,bus=false,moving=false){
    const w=bus?2.54:1.75+rand()*.15,l=bus?12:3.88+rand()*.63;
    const h=bus?3.14:1.38+rand()*.22,color=bus?0xc22125:pick(carColors);
    const panel=(a,b,c,d)=>rect(f,x+a*l*dir,z+b*w,c*l*dir,d*w);
    if(moving){
      lid(panel(-.52,-.55,1.04,1.1),.152,0x353330);
      lid(panel(.51,-.47,.74,.94),.137,0x524e4b,1,10);
    }
    box(panel(-.49,-.5,.98,1),.21,h*.58,color);
    const roof=panel(bus?-.49:-.295,-.43,bus?.98:.509,.86);
    const base=panel(bus?-.49:-.371,-.49,bus?.98:.74,.98);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      quad(base[i],base[j],roof[j],roof[i],[h*.58,h*.58,h,h],i%2?0x354459:0x1c242c);
    }
    lid(roof,h,bus?white:color,1.13);
    if(bus){
      for(const end of [-1,1]){
        const v=x+l*end*.496;
        wall(f.at(v,z-.94),f.at(v,z+.94),2.22,2.73,iron);
        wall(f.at(v+.022*end,z-.45),f.at(v+.022*end,z+.44),2.36,2.54,0xffbb60,.72,5,1,1,.59);
        wall(f.at(v,z-.86),f.at(v,z+.86),.32,.42,steel);
        wall(f.at(v,z-.23),f.at(v,z+.23),.63,.8,white);
      }
      box(panel(-.4,-.31,.53,.62),h,h+.23,0xa7a29d);
      for(let j=0;j<9;j++)for(const side of [-1,1])
        wall(f.at(x-l*.49+j*1.35,z+side*w*.5),f.at(x-l*.49+j*1.35+.1,z+side*w*.5),h*.58,h,iron);
    }
    for(const end of [-1,1])for(const side of [-1,1]){
      const x0=x+end*dir*l*.495,z0=z+side*w*.35;
      wall(f.at(x0,z0-.16),f.at(x0,z0+.16),.49,.72,end>0?0xffebcc:0xff2e0a,1,5,1,1,2.1);
      box(rect(f,x+end*l*.32-.32,z+side*w*.46-.1,.64,.2),.13,.54,iron);
      if(!moving)spot(f.at(x+end*.28*l,z),w*1.38,.97);
    }
  }
  const street=frame(point(604,923),point(878,772));
  lid(rect(street,0,-4,street.length+3,11.8),.065,0xb0a79d,1,7);
  for(const z of [-4,2.1])beam(street.at(0,z),street.at(street.length,z),.25,.04,.22,0xe2d5c6);
  for(let x=3;x<street.length-4;x+=5.32){
    if(rand()>.067)vehicle(street,x,-2.62);
    lid(rect(street,x+2.58,-3.86,.102,2.49),.088,white);
  }
  for(let x=4;x<street.length;x+=14.3)lamp(street.at(x,2.48),4.3);
  const road=frame(point(922,786),point(512,-12));
  // Cover ghost vehicles in the survey with the two carriageways.
  const asphalt=0x5e5b57;
  lid(rect(road,-36,-5.7,road.length+35,11.4),.056,asphalt,1,9);
  lid(rect(road,-36,29,road.length+35,10.4),.055,asphalt,1,9);
  lid(rect(road,-18,5.7,road.length+17,23.3),.07,0xc0ad95,1,7);
  for(const z of [-5.68,5.68,29,39.4])beam(road.at(-28,z),road.at(road.length,z),.25,.04,.22,0xcabda6);
  for(const z of [6.4,28.1]){
    for(let i=24;i<road.length-18;i+=35){
      lid(rect(road,i,z-.86,28,1.72),.185,0x51672a,1,6);
      for(const side of [-.88,.88])
        beam(road.at(i,z+side),road.at(i+28,z+side),.135,.08,.28,stone);
    }
  }
  for(const z of [12,22])lid(rect(road,18,z,road.length-20,2.4),.125,0x64752d,1,6);
  const crossing=frame(point(949,753),point(1077,687));
  lid(rect(crossing,-1,-4,crossing.length+1,8),.13,asphalt,1,9);
  for(let j=0;j<9;j++)lid(rect(crossing,2,-3.62+j*.86,3,.43),.16,white);
  for(let x=14;x<road.length-7;x+=6.3){
    lid(rect(road,x,32.4,3,.135),.105,white);
    lid(rect(road,x,35.8,3,.135),.105,white);
  }
  // The footway follows the corner of the podium. The cross street
  // runs right across the median, interrupted by a small traffic island.
  lid(rect(road,-24,-8.05,road.length+18,2.29),.105,0xcac1b2,1,7);
  lid(rect(road,-35,-5.7,39,45.1),.116,asphalt,1,9);
  lid(rect(road,-31,5.86,34,22.94),.174,0xb6b0a7,1,7);
  lid(rect(road,-30,6.7,31,21.3),.19,0x697344,1,6);
  for(let j=0;j<3;j++){
    const z=(j-1)*3.35;
    for(let x=27;x<road.length;x+=6)lid(rect(road,x,z+1.6,3,.14),.095,white);
  }

  for(let x=10;x<road.length;x+=17.3){
    lamp(road.at(x,6.8),8);lamp(road.at(x,29),8);

  }
  for(let j=0;j<11;j++)lid(rect(road,17,-5.7+j*1.1,4.2,.6),.11,white);
  vehicle(crossing,17,1.86,1,true);
  for(const [a,b] of [[point(820,731),point(692,492)],[point(763,735),point(652,586)],
    [point(301,765),point(533,826)],[point(537,833),point(809,764)],
    [point(541,469),point(591,264)],[point(139,764),point(217,538)]]){
    const f=frame(a,b);
    for(let i=0;i<f.length;i+=13.5)lamp(f.at(i),4.1);
  }
  const walk=frame(point(300,769),point(536,827));
  for(let j=0;j<2;j++){
    const f=j?frame(point(536,827),point(817,761)):walk;
    for(let i=4;i<f.length;i+=13)lamp(f.at(i),3.7);
  }
  for(const [a,b] of [[point(392,670),point(683,761)],[point(650,583),point(773,740)],
    [point(301,772),point(430,550)],[point(535,800),point(606,548)],
    [point(334,539),point(570,508)],[point(660,526),point(802,738)],
    [point(231,524),point(292,251)],[point(162,779),point(510,889)]]){
    const f=frame(a,b);
    for(let i=0;i<f.length;i+=12.8)lamp(f.at(i),4.66);
  }
  // Benches, bus stop glazing and traffic signals at the island.
  for(let i=23;i<176;i+=14.1){
    for(const z of [10.8,24.8]){
      box(rect(road,i,z,2.27,.55),.47,.56,0x87644b);
      box(rect(road,i,z,2.27,.085),.58,1.04,0x8e6d55);
      for(const dx of [.22,1.98])box(rect(road,i+dx,z,.08,.51),.07,.47,steel);
    }
  }
  for(const x of [25,131]){
    box(rect(road,x,-7.91,4.6,.12),.55,2.37,0x788480);
    box(rect(road,x,-7.92,.1,1.64),.25,2.37,steel);
    box(rect(road,x+4.51,-7.92,.1,1.64),.25,2.37,0x556978);
    box(rect(road,x-.13,-8.04,4.9,1.91),2.36,2.57,0xd4c3b9);
  }
  for(const [x,z] of [[16,-5.95],[16,5.99],[6,29],[6,39.6],[-.65,7],[-.65,26]]){
    box(rect(road,x,z,.14,.14),.12,3,steel);
    box(rect(road,x-.14,z-.12,.36,.33),2.5,3.39,iron);
    wall(road.at(x-.16,z-.054),road.at(x-.16,z+.14),2.62,2.8,0x5bdd92,1,5,1,1,2.55);
  }
  flush('Calles · farolas, coches y autobuses');
  arbolado({point,frame,shift,spot,vertex,tri,rand,pick,box,rect,lamp});
  const trees=flush('Jardines · palmeral y arbolado');
  // Only vegetation uses alpha as coverage. Preserve traffic history tags
  // on the other batches and share the same light and shadow uniforms.
  trees.material=new T.ShaderMaterial({
    vertexShader:material.vertexShader,fragmentShader:material.fragmentShader,
    side:T.DoubleSide,toneMapped:false,alphaToCoverage:true,
    uniforms:{...material.uniforms,multisample:{value:false}}
  });
  trees.onBeforeRender=renderer=>{
    trees.material.uniforms.multisample.value=renderer.getRenderTarget()?.samples>0;
  };
  // Through traffic. The loop ends beyond the buildings on the near
  // side and within the distant photographic transition at the other.
  // Only this small buffer changes. No animated silhouettes are baked
  // into the static shadow map. Parked cars stay in the street batch.
  const traffic=[];
  for(const [lane,speed,start,gap,bus] of [
    [-3.35,6.1,10,39,-1],[0,6.7,30,51,0],[3.35,7.85,43,47,-1],
    [31,-8.4,6,40,-1],[34.43,-7.2,22,44,2]
  ]){
    for(let i=0;i<Math.floor(296/gap);i++){
      const x=start+i*gap,first=positions.length;
      vehicle(road,x,lane,Math.sign(speed),i===bus,true);
      traffic.push({x,speed,first,end:positions.length});
    }
  }
  const moving=flush('Tráfico de la avenida');
  moving.userData.traffic=true;
  const coords=moving.geometry.attributes.position;
  coords.setUsage(T.DynamicDrawUsage);
  const initial=coords.array.slice();
  const axis=road.at(1),origin=road.at(0),ux=axis[0]-origin[0],uz=axis[1]-origin[1];
  let last=-1;
  root.userData.update=seconds=>{
    if(seconds===last)return;
    last=seconds;
    for(const {first,end,x,speed} of traffic){
      const offset=T.MathUtils.euclideanModulo(x+39+speed*seconds,296)-39-x;
      for(let j=first;j<end;j+=3){
        coords.array[j]=initial[j]+ux*offset;
        coords.array[j+2]=initial[j+2]+uz*offset;
      }
    }
    coords.needsUpdate=true;
  };
  root.userData.update(0);
  moving.frustumCulled=false;
  return root;
}
