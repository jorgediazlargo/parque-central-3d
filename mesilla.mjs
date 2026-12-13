// Refinish the existing props in place, retaining their lights, positions,
// world transforms and separate baked/contact shadows.
import suite from './datos/suite.json?v=2bb47f579f' with {type:'json'};
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';

function canvas(T,w,h,draw){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  draw(c.getContext('2d'));
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;
  return t;
}
function replace(o,g){
  o.geometry.dispose();o.geometry=g;
  o.receiveShadow=o.castShadow=true;o.material.needsUpdate=true;
}
function ceramic(T,o,texture){
  // Pass through the original radial section, easing the heel and turned lip.
  const path=o.geometry.parameters.points;
  const profile=[path[0],path[1]];
  const spline=new T.CatmullRomCurve3(path.slice(1).map(p=>new T.Vector3(p.x,p.y,0)));
  for(const p of spline.getPoints(56).slice(1))profile.push(new T.Vector2(p.x,Math.max(0,p.y)));
  const g=new T.LatheGeometry(profile,72),p=g.attributes.position;
  const tone=new T.BufferAttribute(new Float32Array(p.count*3),3);
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),f=1+.003*Math.sin(y*330)+.0012*Math.cos(y*915);
    p.setXYZ(i,p.getX(i)*f,y,p.getZ(i)*f);
    const k=1-.5*Math.exp(-y*390);
    tone.setXYZ(i,k,k,k);
  }
  g.setAttribute('color',tone);g.computeVertexNormals();
  const m=o.material;m.map=m.bumpMap=texture;m.bumpScale=.00023;
  m.vertexColors=true;m.roughness=.38;
  replace(o,g);
}

function book(T,o,i,rnd){
  const {width:w,depth:d,height:h}=o.geometry.parameters;
  const cover=i?'#9e9384':'#c6b8a4',ink=i?'#f8edd8':'#45392b';
  const atlas=canvas(T,512,1024,g=>{
    g.fillStyle=cover;g.fillRect(0,0,512,1024);
    g.strokeStyle=ink;g.fillStyle=ink;g.lineWidth=1.5;
    g.font='42px Georgia';g.fillText(i?'La luz':'Paisajes',44,97);
    g.font='italic 22px Georgia';g.fillText(i?'en la casa':'de Levante',47,132);
    g.save();g.beginPath();g.arc(258,350,137,0,Math.PI*2);g.clip();
    for(let j=0;j<68;j++){
      g.beginPath();g.ellipse(315,472,50+5*j,65+4*j,.86,0,Math.PI*2);g.stroke();
    }
    g.restore();
    const c=g;
    c.fillStyle=ink;c.font='24px Georgia';
    c.fillText(i?'La luz en la casa':'Paisajes de Levante',50,739);
    c.font='18px Georgia';c.fillText(i?'II':'I',456,737);
    c.fillRect(419,714,1,29);
    c.fillStyle='#ded1b8';c.fillRect(0,820,512,186);
    for(let j=822;j<1004;j+=2){
      c.fillStyle='rgba(77,57,38,'+rnd()*.45+')';c.fillRect(0,j,512,1);
    }
    for(let j=0;j<9000;j++){
      c.fillStyle='rgba(40,25,11,.12)';c.fillRect(512*rnd(),1024*rnd(),1.6,1);
    }
  });
  const parts=[];
  function box(width,height,depth,x,y,kind){
    const geom=new T.BoxGeometry(width,height,depth),{uv,normal:n}=geom.attributes;
    for(let j=0;j<uv.count;j++){
      let u=uv.getX(j),v=uv.getY(j);
      if(kind==='front'&&n.getY(j)>.9)uv.setXY(j,.04+.92*v,1-(24+622*u)/1024);
      else if(kind==='spine'&&n.getX(j)>.9)uv.setXY(j,.02+.96*u,1-(760-64*v)/1024);
      else if(kind==='pages')uv.setXY(j,.03+.94*u,1-(997-164*v)/1024);
      else uv.setXY(j,.03+.91*u,.22+.02*v);
    }
    parts.push(geom.translate(x,y,0));
  }
  const b=.0019;
  box(w,b,d,0,(h-b)/2,'front');
  box(w,b,d,0,(b-h)/2,'back');
  box(w-.006,h-2*b,d-.005,0,0,'pages');
  box(.003,h-2*b,d,w/2-.0015,0,'spine');
  o.material.map=atlas;o.material.color.set(0xffffff);o.material.roughness=.73;
  replace(o,mergeGeometries(parts));
}

function sprig(T,stems,leaves,rnd){
  const spec=suite.parametros['rooms/dormitorio.mjs'];
  const V=T.Vector3,wood=[],coords=[],colors=[],indices=[],uv=[];
  const twig=(a,b,c,r)=>{
    const curve=new T.QuadraticBezierCurve3(a,b,c);
    const tube=new T.TubeGeometry(curve,10,r,6,false),p=tube.attributes.position;
    for(let i=0;i<p.count;i++){
      const t=Math.floor(i/7)/10,v=new V().fromBufferAttribute(p,i).lerp(curve.getPointAt(t),.67*t);
      p.setXYZ(i,v.x,v.y,v.z);
    }
    wood.push(tube);return curve;
  };
  function blade(start,angle,lift){
    // A curled lanceolate blade with a pale raised midrib, folded edges
    // and slight twist along its length. Local z follows its petiole.
    const axis=new V(Math.cos(angle),lift,Math.sin(angle)).normalize();
    const side=new V(-Math.sin(angle),0,Math.cos(angle));
    const len=.047+.027*rnd(),width=.007+.007*rnd(),roll=(rnd()-.5)*1.8;
    const curl=.011+.012*rnd(),hue=.58+.74*rnd(),base=coords.length/3;
    for(let i=0;i<=10;i++){
      const t=i/10,s=Math.sin(Math.PI*t),w=width*Math.pow(s,.76)*(1.12-.25*t);
      const across=side.clone().applyAxisAngle(axis,roll+.54*t),normal=across.clone().cross(axis);
      for(const [j,l] of [-1,-.07,0,.07,1].entries()){
        const p=start.clone().addScaledVector(axis,t*len).addScaledVector(across,l*w+.002*s);
        p.y-=curl*t*t;
        // A blade brushing the oak panel curves back into the room.
        if(p.x<.245)p.x=.245-.018*Math.tanh((.245-p.x)/.018);
        p.addScaledVector(normal,w*(.23*Math.abs(l)+(j===2?.07:0)));
        const k=hue*(.55+.53*t)*(j===2?1.65:1)*(l>0?.94:1);
        coords.push(...p.toArray());colors.push(k,k,k*(.96+t*.22));uv.push((l+1)/2,t);
        const a=base+i*5+j;
        if(i&&j)indices.push(a-6,a-5,a,a-6,a,a-1);
      }
    }
  }
  for(const [index,[x,z,,h,dx,dz]] of spec.RAMA.tallos.entries()){
    const root=new V(x,spec.TOP+.22,z),end=root.clone().add(new V(dx,h,dz));
    const mid=root.clone().lerp(end,.5).add(new V(-.026+index*.024,.02,.018-index*.023));
    const main=twig(root,mid,end,.0023);
    for(let i=0;i<8;i++){
      const t=.23+i*.103,a=main.getPoint(t),az=i*2.4+index*1.83;
      const reach=(.026+.024*rnd())*(1.3-.9*t);
      const b=a.clone().add(new V(Math.cos(az)*reach,.018+rnd()*.021,Math.sin(az)*reach));
      const elbow=a.clone().lerp(b,.62);elbow.y-=.008;
      const branch=twig(a,elbow,b,.00105);
      blade(b,az,.32+rnd()*.89);
      if(i<7)blade(branch.getPoint(.51),az+(i%2?1.26:-1.26),.45+rnd());
    }
    blade(end,index*1.45,1.7);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  leaves.material.vertexColors=true;leaves.material.roughness=.57;
  replace(stems,mergeGeometries(wood));replace(leaves,g);
}
export async function mesilla(ctx){
  const T=ctx.THREE,group=ctx.group.getObjectByName('Objetos mesillas');
  if(!group||group.userData.refined)return;
  const [vase,stems,leaves,lower,upper,bowl]=group.children;
  if(!vase?.geometry?.parameters?.points||!bowl?.geometry?.parameters?.points)return;
  let seed=123;
  const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
  const glaze=canvas(T,512,512,c=>{
    c.fillStyle='#f9f8f5';c.fillRect(0,0,512,512);
    for(let j=0;j<512;j++){
      c.fillStyle='rgba(104,83,60,'+rnd()*.07+')';c.fillRect(0,j,512,1);
    }
    for(let i=0;i<4900;i++){
      c.fillStyle='rgba(78,52,32,'+rnd()*.7+')';
      c.beginPath();c.arc(512*rnd(),512*rnd(),.19+1.36*rnd()**6,0,Math.PI*2);c.fill();
    }
  });
  ceramic(T,vase,glaze);ceramic(T,bowl,glaze);
  sprig(T,stems,leaves,rnd);
  book(T,lower,0,rnd);book(T,upper,1,rnd);
  group.userData.refined=true;
}
