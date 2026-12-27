import {highDetail} from './materiales.mjs?v=71ad5edd43';
import * as T from './assets/three.module.js';

// Details of the existing still life. Keep every baked mesh, lightmap chart,
// probe hook and material instance. Only the colour UVs and finishes change.
function surface(w,h,paint) {
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  const g=c.getContext('2d',{willReadFrequently:true});
  paint(g);
  const t=new T.CanvasTexture(c);
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;
  return t;
}

const editions=[
  ['ESPACIOS','#28241e','#d1b68f'],
  ['Luz mediterránea','#e4decd','#47372e'],
  ['FORMA','#242422','#e6dec9'],
  ['La casa abierta','#554842','#e0ccac'],
  ['Tierra','#c4a386','#382416'],
  ['Arquitectura de la luz','#eee7d6','#51483a'],
  ['MATERIA','#383d35','#e0d9ba'],
  ['Objetos cotidianos','#d1c5aa','#463934']
];
function books(random) {
  // One sheet for all eight spines, fore-edges and an original print for
  // the top volume. Margins keep the mip levels clear of adjacent titles.
  return surface(1024,2048,g=>{
    g.fillStyle='#322f2c';g.fillRect(0,0,1024,2048);
    editions.forEach(([title,bg,ink],i)=>{
      const y=128*i;
      g.fillStyle=bg;g.fillRect(0,y,1024,128);
      g.fillStyle=ink;g.textAlign='left';
      g.font='bold 34px Georgia';g.fillText('0'+(i+1),42,y+77);
      g.fillRect(130,y+39,2,50);
      g.font=i%2?'italic 48px Georgia':'bold 42px Arial';
      g.fillText(title,167,y+79,570);
      g.textAlign='right';g.font='23px Georgia';g.fillText('ATELIER',976,y+73);
      g.fillRect(819,y+38,2,52);
      const grad=g.createLinearGradient(0,y,0,y+128);
      for(const [s,k] of [[0,.7],[.23,.2],[.54,0],[.8,.12],[1,.65]])grad.addColorStop(s,'rgba(24,16,10,'+k+')');
      g.fillStyle=grad;g.fillRect(0,y,1024,128);
    });
    // The top volume, printed charcoal, ochre and bone on uncoated stock.
    g.save();g.translate(0,1024);
    g.fillStyle='#212421';g.fillRect(0,0,768,1024);
    g.fillStyle='#ece3cf';g.textAlign='left';g.font='bold 153px Arial';
    g.fillText('FORMA',67,180,630);
    g.font='21px Georgia';g.fillText('Estudios de composición',79,229);
    g.fillText('Vol. 03',613,229);
    g.fillStyle='#c9bda4';g.fillRect(79,280,610,560);
    g.save();g.beginPath();g.rect(79,280,610,560);g.clip();
    g.fillStyle='#975337';g.beginPath();g.arc(533,424,131,0,Math.PI*2);g.fill();
    g.translate(405,790);g.rotate(-.43);
    for(let i=0;i<34;i++){
      g.lineWidth=7;g.strokeStyle='#2c2c26';g.beginPath();
      g.ellipse(0,0,47+i*9,88+i*12,0,0,Math.PI*2);g.stroke();
    }
    g.restore();
    g.fillStyle='#ece3cf';g.font='24px Georgia';g.fillText('València',78,922);
    g.font='bold 24px Arial';g.fillText('ATELIER',582,922);g.restore();
    // Deckled edges of the page blocks, in the free strip beside the print.
    g.fillStyle='#d2c8b3';g.fillRect(768,1024,256,1024);
    for(let y=1025;y<2048;y+=2){
      g.fillStyle='rgba(82,60,37,'+(random()*.42)+')';g.fillRect(768,y,256,1+random());
    }
    for(let i=0;i<24000;i++){
      g.fillStyle=i%2?'rgba(246,236,205,.12)':'rgba(24,19,15,.1)';
      g.fillRect(random()*1024,random()*2048,1+random()*3,1);
    }
  });
}

function bindBook(o,atlas,shelfIndex=null) {
  const {geometry:g,material:m}=o;
  const {position:p,normal:n,uv}=g.attributes;
  const shelf=shelfIndex!==null;
  const pages=shelf?o===o.parent.children[1]:o.userData.exported.material==='white';
  const dim=g.parameters;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    // Three 24 mm volumes from salon_geometry.py. Classify by triangle
    // centroid to distinguish the two covers touching at each interface.
    const a=i-i%3;
    const k=shelf?shelfIndex:Math.max(0,Math.min(2,Math.floor(((p.getY(a)+p.getY(a+1)+p.getY(a+2))/3-.37)/.024)));
    const u=shelf?.5-z/dim.depth:.5+(x-6.684255-k*.009702)/.311;
    const v=shelf?.5+y/dim.height:.5+(y-.382-k*.024)/.018;
    let s=36,t=k*128+60;
    if(shelf?n.getX(i)>.9:pages&&n.getZ(i)>.9){
      s=14+996*u;t=k*128+104-80*v;
    }else if(pages){
      s=795+204*(shelf?.5+x/dim.width:.5-z-7.176);
      t=1610-156*v;
    }else if(!shelf&&k===2&&y>.441&&n.getY(i)>.9){
      s=384-(z+7.176115)*3025;
      t=1536+(x-6.70366)*3060;
    }
    if(!shelf){
      // Independent, very small rotations around each volume's centre.
      const a=[-.052,.016,-.095][k],cx=6.684255+k*.009702,cz=-7.176115;
      p.setXYZ(i,cx+(x-cx)*Math.cos(a)-(z-cz)*Math.sin(a),y,cz+(z-cz)*Math.cos(a)+(x-cx)*Math.sin(a));
      const nx=n.getX(i),nz=n.getZ(i);
      n.setXYZ(i,nx*Math.cos(a)-nz*Math.sin(a),n.getY(i),nz*Math.cos(a)+nx*Math.sin(a));
    }
    uv.setXY(i,s/1024,1-t/2048);
  }
  p.needsUpdate=n.needsUpdate=uv.needsUpdate=true;
  m.map=atlas;m.color.set(0xffffff);m.roughness=pages?.86:.64;m.needsUpdate=true;
}

function glazes(random,vase) {
  const scale=highDetail?2:1;
  return surface(512*scale,512*scale,g=>{
    g.scale(scale,scale);
    g.fillStyle=vase?'#ad8467':'#dad1bc';g.fillRect(0,0,512,512);
    for(let i=0;i<512;i++){
      g.fillStyle='rgba(67,40,22,'+(.03+random()*.065)+')';
      g.fillRect(0,i,512,1+random());
    }
    for(let i=0;i<8500;i++){
      const r=random()**5;
      g.fillStyle=i%5?'rgba(57,36,23,'+(.1+random()*.48)+')':'rgba(248,222,193,.47)';
      g.beginPath();g.arc(random()*512,random()*512,.24+1.6*r,0,Math.PI*2);g.fill();
    }
    if(highDetail){
      // Resolve small pinholes and mineral flecks in the glaze. One texel
      // at a time at the native canvas resolution, under the painted lines.
      const pixels=g.getImageData(0,0,g.canvas.width,g.canvas.height),a=pixels.data;
      let seed=vase?189:113;
      for(let i=0;i<a.length;i+=4){
        seed=Math.imul(seed,1664525)+1013904223|0;
        const u=(seed>>>0)/4294967296;
        const grain=vase?(u-.5)*4.5:(u-.5)*18-(u<.003?38:0);
        a[i]+=grain;a[i+1]+=grain;a[i+2]+=grain;
      }
      g.putImageData(pixels,0,0);
    }
    if(vase){
      for(const y of [64,70,435]){g.fillStyle='#70442f';g.fillRect(0,y,512,3);}
    }
  });
}

function ceramic(o,random,vase=false) {
  const g=o.geometry,m=o.material;
  const tex=glazes(random,vase);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  m.map=m.bumpMap=tex;m.bumpScale=.00033;
  m.color.set(0xffffff);m.roughness=vase?.43:.31;
  if(!vase){
    // Retain the bowl's original light map. The kitchen stone shader uses
    // world metres for colour, so set the projection scale to the dish size.
    tex.repeat.setScalar(4.5);
    const {position:p,uv}=g.attributes;
    const tone=new T.BufferAttribute(new Float32Array(p.count*3),3);
    const rim=new T.Color('#673d2c');
    for(let i=0;i<p.count;i++){
      const y=p.getY(i),x=p.getX(i)-6.9753,z=p.getZ(i)+6.78806;
      uv.setXY(i,x,z);
      if(y>.411)tone.setXYZ(i,rim.r,rim.g,rim.b);
      else tone.setXYZ(i,.99,.96,.91);
    }
    g.setAttribute('color',tone);uv.needsUpdate=true;
    m.vertexColors=true;
    const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
    m.onBeforeCompile=(sh,r)=>{
      previous.call(m,sh,r);
      sh.fragmentShader=sh.fragmentShader.replace(/(texture2D\(map,houseWorld\.[xyz]{2}\*)1\.1/g,'$14.5');
    };
    m.customProgramCacheKey=()=>key+'-hand-glazed';
  }
  m.needsUpdate=true;
}

export function styling(scene){
  const room=scene.getObjectByName('room:salon');
  if(!room||room.userData.styled)return;
  room.userData.styled=true;
  let seed=68;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  const atlas=books(random);
  for(const o of room.children){
    const data=o.userData.exported;
    if(data?.split!=='salon'||data.region!=='salon')continue;
    if(['white','dark'].includes(data.material))bindBook(o,atlas);
    if(data.material==='stone')ceramic(o,random);
  }
  const shelves=room.getObjectByName('salon:baldas');
  let i=3;
  for(const o of shelves?.children||[]){
    if(o.isGroup&&o.children.length===2&&o.children.every(b=>b.geometry?.type==='BoxGeometry')){
      // Expose the binding toward the room rather than the recessed page block.
      o.children[1].position.x=-Math.abs(o.children[1].position.x);
      for(const mesh of o.children)bindBook(mesh,atlas,i);
      i++;
    }else if(o.geometry?.type==='LatheGeometry')ceramic(o,random,true);
  }
}
