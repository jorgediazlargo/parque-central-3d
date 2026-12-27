import {noise2} from '../cloth-maps.mjs?v=13691be8ab';

// Draw the two seeded prints while the main thread builds the furniture.
// The same functions run synchronously if workers or OffscreenCanvas fail.
const background=typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope;
const canvas=()=>background?new OffscreenCanvas(1,1):document.createElement('canvas');
const painters={salon,ninas};
if(background)self.onmessage=async({data:[name,w,h]})=>{
  try{
    const c=painters[name](w,h);
    const image=await createImageBitmap(c,{imageOrientation:'flipY',premultiplyAlpha:'none'});
    self.postMessage(image,[image]);
  }catch{self.postMessage(null);}
};
export async function paint(name,w,h){
  if(typeof OffscreenCanvas!=='undefined'&&typeof Worker!=='undefined'){
    let worker;
    try{
      worker=new Worker(import.meta.url,{type:'module'});
      const image=await new Promise(resolve=>{
        worker.onmessage=e=>resolve(e.data);
        worker.onerror=e=>{e.preventDefault();resolve(null);};
        worker.postMessage([name,w,h]);
      });
      if(image)return image;
    }catch{}finally{worker?.terminate();}
  }
  return painters[name](w,h);
}
export async function artTexture(T,painting){
  const image=await painting;
  const t=new T.Texture(image);t.flipY=!!image.getContext;t.colorSpace=T.SRGBColorSpace;
  t.anisotropy=8;t.needsUpdate=true;
  return t;
}

// Original line composition (not a copy of the render's artwork): a fan of hand-drawn
// concentric arcs rising from the lower right, ink on raw cream canvas.
function salon(W,H){
  const c=canvas();c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true});
  const n=noise2(77);
  // Canvas grain and a faint wash, on the cream ground #ddd1bc (written as pixels: a
  // fillRect read back with getImageData waits for the GPU, ~0.5 s while shaders compile).
  const img=new ImageData(W,H);
  for(let i=0;i<img.data.length;i+=4){img.data[i]=0xdd;img.data[i+1]=0xd1;img.data[i+2]=0xbc;img.data[i+3]=255;}
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=(y*W+x)*4,v=10*n(x/61,y/70)+5*n(x/8,y/11)+12*n(x,y)+2*Math.sin(x*2.7)*Math.sin(y*2.8);img.data[i]+=v;img.data[i+1]+=v;img.data[i+2]+=v*.9;}
  g.putImageData(img,0,0);
  g.strokeStyle='#1d1915';g.lineCap='round';
  const cx=W*1.0,cy=H*1.0;g.translate(W,0);g.scale(-1,1);
  for(let r=W*.40,k=0;r<W*1.08;r+=W*.017,k++){
    g.beginPath();g.lineWidth=W*(.0062+.0018*Math.sin(k*1.7));g.globalAlpha=.9+.1*Math.sin(k*.9);
    for(let j=0;j<=240;j++){
      const a=Math.PI+j/240*Math.PI/2,rr=r*(1+.012*n(j/30,k*.7)+.006*Math.sin(a*23+k));
      const x=cx+rr*Math.cos(a),y=cy+rr*1.02*Math.sin(a);
      if(!j)g.moveTo(x,y);else g.lineTo(x,y);
    }
    g.stroke();
  }
  g.globalAlpha=1;
  return c;
}

function ninas(W,H){
  // Watercolour on cold-pressed paper: soft-edged washes with pigment pooled at
  // their rims, granulation, a blotchy background wash, then the paper's tooth and
  // fibres over everything (mount included) and the bevelled window of the mount.
  const CW=640,CH=Math.round(CW*(H-.04)/(W-.04)),c=canvas();c.width=CW;c.height=CH;const k=c.getContext('2d',{willReadFrequently:true});
  let ps=917;const rnd=()=>{ps=(Math.imul(ps,1664525)+1013904223)>>>0;return ps/4294967296;};
  k.fillStyle='#ebe2d5';k.fillRect(0,0,CW,CH);                        // mount
  const ix=88,iy=98,iw=CW-2*ix,ih=CH-2*iy,sx=iw/372,sy=ih/570,X0=ix,Y0=iy;
  const P=(x,y)=>[X0+(x-70)*sx,Y0+(y-78)*sy];                          // old 512 px layout
  k.save();k.beginPath();k.rect(ix,iy,iw,ih);k.clip();
  const bg=k.createLinearGradient(0,iy,0,iy+ih);bg.addColorStop(0,'#e6d6c3');bg.addColorStop(1,'#dcc7ae');
  k.fillStyle=bg;k.fillRect(ix,iy,iw,ih);
  for(let i=0;i<60;i++){                                                 // background wash blooms
    const x=ix+rnd()*iw,y=iy+rnd()*ih,r=20+rnd()*90,g=k.createRadialGradient(x,y,0,x,y,r);
    const tone=rnd()<.5?'176,140,104':'236,222,204';g.addColorStop(0,`rgba(${tone},${.05+rnd()*.07})`);g.addColorStop(1,`rgba(${tone},0)`);
    k.fillStyle=g;k.fillRect(x-r,y-r,2*r,2*r);
  }
  const wash=(path,fill,rim,grain,rule='nonzero')=>{
    k.save();k.filter='blur(1.6px)';k.fillStyle=fill;path();k.fill(rule);k.restore();
    k.save();path();k.clip(rule);
    if(rim){k.filter='blur(1.5px)';k.strokeStyle=rim;k.lineWidth=5;path();k.stroke();k.filter='none';}
    for(let i=0;i<1400;i++){const [x,y]=[ix+rnd()*iw,iy+rnd()*ih];k.fillStyle=`rgba(${grain},${.06+rnd()*.10})`;k.beginPath();k.arc(x,y,.6+rnd()*1.8,0,Math.PI*2);k.fill();}
    k.restore();
  };
  // Crescent moon, ochre with a darker inner rim, painted on its own sheet (the
  // inner circle is cut out, so nothing of it shows beyond the outer one).
  const [mx,my]=P(270,360),mr=150*sx,[ox,oy]=[mx+62*sx,my-58*sy];
  {
    const o=canvas();o.width=CW;o.height=CH;const q=o.getContext('2d',{willReadFrequently:true});
    const moon=q.createRadialGradient(mx-60*sx,my+40*sy,10,mx,my,mr);moon.addColorStop(0,'#e7c995');moon.addColorStop(.7,'#d5ad78');moon.addColorStop(1,'#c39563');
    q.filter='blur(1.6px)';q.fillStyle=moon;q.beginPath();q.arc(mx,my,mr,0,Math.PI*2);q.fill();
    q.globalCompositeOperation='destination-out';q.beginPath();q.arc(ox,oy,mr*.86,0,Math.PI*2);q.fill();
    q.globalCompositeOperation='source-atop';q.filter='blur(1.5px)';q.strokeStyle='rgba(160,112,66,.55)';q.lineWidth=6;
    q.beginPath();q.arc(mx,my,mr-1,0,Math.PI*2);q.stroke();q.beginPath();q.arc(ox,oy,mr*.86+1,0,Math.PI*2);q.stroke();
    q.filter='none';
    for(let i=0;i<1400;i++){q.fillStyle=`rgba(150,105,60,${.06+rnd()*.10})`;q.beginPath();q.arc(mx+(rnd()-.5)*2*mr,my+(rnd()-.5)*2*mr,.6+rnd()*1.8,0,Math.PI*2);q.fill();}
    k.drawImage(o,0,0);
  }
  // Clouds: white gouache, warm grey shade underneath.
  const cloud=(x0,y0,s0)=>{
    const [x,y]=P(x0,y0),q=s0*sx,lobes=[[-28,6,20],[0,-6,28],[28,4,22],[0,12,22]];
    const path=()=>{k.beginPath();for(const [dx,dy,r] of lobes){k.moveTo(x+dx*q+r*q,y+dy*q);k.arc(x+dx*q,y+dy*q,r*q,0,Math.PI*2);}};
    const g=k.createLinearGradient(0,y-30*q,0,y+34*q);g.addColorStop(0,'#fbf7f0');g.addColorStop(.6,'#f1e9de');g.addColorStop(1,'#d9cdbf');
    wash(path,g,null,'190,175,160');
  };
  cloud(190,170,1);cloud(330,535,1.25);cloud(150,560,.8);
  // Small grey elephant on the moon's lower horn: shaded body, pink-grey ear.
  const ell=(x0,y0,rx,ry,rot=0)=>()=>{const [x,y]=P(x0,y0);k.beginPath();k.ellipse(x,y,rx*sx,ry*sy,rot,0,Math.PI*2);};
  const grey=(x0,y0,r)=>{const [x,y]=P(x0,y0),g=k.createRadialGradient(x-r*.4*sx,y-r*.5*sy,2,x,y,r*1.2*sx);g.addColorStop(0,'#aaa59f');g.addColorStop(1,'#77726c');return g;};
  wash(ell(250,440,46,38),grey(250,440,46),'rgba(80,74,68,.5)','70,66,62');
  const [tx,ty]=P(272,398),[tcx,tcy]=P(300,420),[tex_,tey]=P(292,446);
  k.save();k.filter='blur(1.2px)';k.strokeStyle='#86817b';k.lineWidth=13*sx;k.lineCap='round';
  k.beginPath();k.moveTo(tx,ty);k.quadraticCurveTo(tcx,tcy,tex_,tey);k.stroke();
  k.lineWidth=16*sx;for(const lx of [232,268]){const [a1,b1]=P(lx,462),[a2,b2]=P(lx+4,486);k.beginPath();k.moveTo(a1,b1);k.lineTo(a2,b2);k.stroke();}
  k.restore();
  wash(ell(250,385,32,32),grey(250,385,32),'rgba(80,74,68,.5)','70,66,62');
  wash(ell(220,392,24,31,-.25),'#a3958f','rgba(110,86,80,.5)','110,90,86');
  {const [x,y]=P(262,380);k.fillStyle='#3d3a36';k.beginPath();k.arc(x,y,3.5*sx,0,Math.PI*2);k.fill();}
  k.restore();
  // Paper tooth and fibres over the whole sheet.
  const id=k.getImageData(0,0,CW,CH),dd=id.data,t1=noise2(41),t2=noise2(43);
  for(let y=0;y<CH;y++)for(let x=0;x<CW;x++){
    const f=1+.06*t1(x/4,y/4)+.04*t2(x/14,y/14),i=(y*CW+x)*4;
    dd[i]=Math.min(255,dd[i]*f);dd[i+1]=Math.min(255,dd[i+1]*f);dd[i+2]=Math.min(255,dd[i+2]*f);
  }
  k.putImageData(id,0,0);
  k.lineCap='round';
  for(let i=0;i<500;i++){
    const x=rnd()*CW,y=rnd()*CH,a=rnd()*Math.PI,l=3+rnd()*9;
    k.strokeStyle=rnd()<.5?'rgba(120,96,70,.07)':'rgba(255,252,246,.10)';k.lineWidth=.7;
    k.beginPath();k.moveTo(x,y);k.quadraticCurveTo(x+Math.cos(a)*l/2+rnd()*2,y+Math.sin(a)*l/2+rnd()*2,x+Math.cos(a)*l,y+Math.sin(a)*l);k.stroke();
  }
  // Bevelled mount window: a bright cut edge, shaded on its top and left sides.
  k.lineWidth=4;k.strokeStyle='#f7f2ea';k.strokeRect(ix-2,iy-2,iw+4,ih+4);
  k.strokeStyle='rgba(90,70,50,.18)';k.lineWidth=2;
  k.beginPath();k.moveTo(ix-4,iy+ih+4);k.lineTo(ix-4,iy-4);k.lineTo(ix+iw+4,iy-4);k.stroke();
  return c;
}
