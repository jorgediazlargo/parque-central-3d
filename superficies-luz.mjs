// Geometry visible to the light solver. Keep the same draw ranges and material
// groups as WebGLRenderer. Attribute access works for indexed, non-indexed,
// normalized and interleaved buffers. The caller supplies the scene policy
// (e.g. which meshes are light sources).
import * as T from './assets/three.module.js';

export function surfaceDraws(object){
  const g=object.geometry,pos=g?.attributes.position;
  if(!pos)return [];
  const draws=[],mats=object.material,range=g.drawRange;
  const last=Math.min(g.index?.count??pos.count,range.start+range.count);
  function add(m,lo,hi){
    if(!m?.visible)return;
    const start=Math.max(0,range.start,lo),end=Math.min(last,hi);
    if(start+2<end)draws.push({o:object,m,start,end});
  }
  if(Array.isArray(mats)){
    for(const group of g.groups)add(mats[group.materialIndex],group.start,group.start+group.count);
  }else add(mats,0,last);
  return draws;
}

// One snapshot per image, shared by every draw that uses it. The original
// colour and normal maps are always sampled at full resolution by the GPU.
// The light field integrates diffuse return over 7 cm, but cut-outs
// need higher resolution to preserve the shape of the silhouette.
const colours=new WeakMap(),masks=new WeakMap();
function texels(tex,mask=false){
  const img=tex?.image;
  const guardado=(mask?masks:colours).get(img);if(guardado&&img&&!img.width)return guardado.data;   // bitmap ya cerrado
  if(!img?.width||!img.height)return null;
  if(img.data&&ArrayBuffer.isView(img.data))return img;
  if(typeof document==='undefined'||tex.isCompressedTexture||tex.isVideoTexture)return null;
  const pixels=mask?masks:colours;
  const old=pixels.get(img);
  const version=tex.source?.version??tex.version;
  if(old&&old.version===version)return old.data;
  const c=document.createElement('canvas'),s=Math.min(1,(mask?1024:256)/Math.max(img.width,img.height));
  c.width=Math.max(1,Math.round(img.width*s));c.height=Math.max(1,Math.round(img.height*s));
  let data=null;
  try{
    const g=c.getContext('2d',{willReadFrequently:true});
    g.drawImage(img,0,0,c.width,c.height);data=g.getImageData(0,0,c.width,c.height);
  }catch{ /* Depth is still available in the screen pass. */ }
  pixels.set(img,{version,data});return data;
}

// Three uses normalized integer textures or floating-point linear data.
// Decode before averaging, so a black and white checker returns 50 % light.
function raster(tex,mask){
  const img=texels(tex,mask);
  if(!img)return null;
  const {data,width:w,height:h}=img,channels=data.length/(w*h);
  if(!Number.isInteger(channels)||channels<1||channels>4)return null;
  const decode=tex.type===T.HalfFloatType?T.DataUtils.fromHalfFloat:
    data instanceof Float32Array||data instanceof Float64Array?v=>v:v=>v/(2**(8*data.BYTES_PER_ELEMENT)-1);
  const linear=tex.colorSpace===T.SRGBColorSpace?v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4:v=>v;
  const ocho=(data instanceof Uint8Array||data instanceof Uint8ClampedArray)&&tex.type!==T.HalfFloatType;
  if(ocho){
    const crudo=new Float64Array(256),lineal=new Float64Array(256);for(let i=0;i<256;i++){crudo[i]=decode(i);lineal[i]=linear(crudo[i]);}
    const l0=linear(0),l1=linear(1);
    return {data,w,h,channels,channel:(p,c)=>c<channels?crudo[data[p+c]]:c===3?1:0,colour:(p,c)=>c<channels?lineal[data[p+c]]:c===3?l1:l0};
  }
  const channel=(p,c)=>c<channels?decode(data[p+c]):c===3?1:0;
  return {data,w,h,channels,channel,colour:(p,c)=>linear(channel(p,c))};
}

export function averageColor(tex){
  const img=raster(tex,false);
  if(!img)return null;
  const {w,h,colour,channels}=img,sx=Math.min(w,32),sy=Math.min(h,32);
  const sum=[0,0,0];
  for(let y=0;y<sy;y++)for(let x=0;x<sx;x++){
    const p=(Math.floor((y+.5)*h/sy)*w+Math.floor((x+.5)*w/sx))*channels;
    for(let i=0;i<3;i++)sum[i]+=colour(p,i);
  }
  return sum.every(Number.isFinite)?sum.map(v=>v/(sx*sy)):null;
}

// Canvas text and antialiasing can differ slightly across renderers.
// Fingerprint the spatial distribution of diffuse return at the scale of
// the cache. Alpha masks and typed data always use an exact byte hash.
export function canvasSignature(s){
  const {w,h,colour,channels}=s,energy=new Float64Array(48);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const tile=4*Math.floor(y*4/h)+Math.floor(x*4/w),p=(y*w+x)*channels;
    for(let i=0;i<3;i++)energy[3*tile+i]+=colour(p,i);
  }
  return Uint16Array.from(energy,v=>Math.round(v*16*31/(w*h)));
}

function sampler(tex,geometry,mask){
  const img=raster(tex,mask);
  if(!img)return null;
  const {w,h,channels}=img;
  const uv=geometry.attributes[tex.channel?'uv'+tex.channel:'uv'];
  if(tex.matrixAutoUpdate)tex.updateMatrix();
  const e=tex.matrix.elements;
  function wrap(x,mode){
    if(mode===T.RepeatWrapping)return x-Math.floor(x);
    if(mode===T.MirroredRepeatWrapping)return 1-Math.abs(x-2*Math.floor(x/2)-1);
    return Math.max(0,Math.min(1,x));
  }
  let u0=0,u1=0,u2=0,v0=0,v1=0,v2=0;
  return {
    ...img,uv,
    bind(a,b,c){
      if(!uv)return;
      u0=uv.getX(a);v0=uv.getY(a);
      u1=uv.getX(b)-u0;v1=uv.getY(b)-v0;
      u2=uv.getX(c)-u0;v2=uv.getY(c)-v0;
    },
    index(b,c){
      const u=u0+u1*b+u2*c,v=v0+v1*b+v2*c;
      const x=wrap(e[0]*u+e[3]*v+e[6],tex.wrapS),y=wrap(e[1]*u+e[4]*v+e[7],tex.wrapT);
      const i=Math.min(w-1,Math.floor(x*w)),j=Math.min(h-1,Math.floor((tex.flipY?1-y:y)*h));
      return (j*w+i)*channels;
    }
  };
}

// For short bounce rays, evaluate the local reflectance at a grid sample.
// Computing it at the vertices would lose the texture on large faces and
// change the result when the same plane is tessellated more densely.
export function diffuseSurface(geometry,m){
  const map=sampler(m.map,geometry,false);
  const color=m.vertexColors&&geometry.attributes.color;
  if(!map&&!color)return null;
  const base=(m.color?.toArray()||[1,1,1]).map((v,i)=>v*[.2126,.7152,.0722][i]*(1-(m.metalness??0)));
  const weight=[...base],rgb=[1,1,1],du=[0,0,0],dv=[0,0,0];
  return {
    map,color,
    instance(attribute,index){
      for(let i=0;i<3;i++)weight[i]=base[i]*attribute.getComponent(index,i);
    },
    bind(a,b,c){
      if(map)map.bind(a,b,c);
      if(color)for(let i=0;i<3;i++){
        rgb[i]=color.getComponent(a,i);
        du[i]=color.getComponent(b,i)-rgb[i];
        dv[i]=color.getComponent(c,i)-rgb[i];
      }
    },
    sample(u,v){
      const p=map?map.index(u,v):0;
      let sum=0;
      for(let i=0;i<3;i++)sum+=weight[i]*(rgb[i]+du[i]*u+dv[i]*v)*(map?map.colour(p,i):1);
      return sum;
    }
  };
}

// Multiply material opacity, base map alpha, alphaMap green and optional
// vertex alpha. Return a test on barycentric coordinates, independent of
// the triangle's orientation, dominant projection or mesh density.
export function cutout(geometry,m){
  if(!(m.alphaTest>0))return null;
  const maps=[];
  for(const [tex,index] of [[m.map,3],[m.alphaMap,1]]){
    if(!tex)continue;
    const s=sampler(tex,geometry,true);
    // A non-readable cut-out still contributes through hardware depth.
    // Filling the entire support rectangle would cast a false shadow.
    if(!s)return {unreadable:true,maps:[]};
    s.read=(u,v)=>s.channel(s.index(u,v),index);
    maps.push(s);
  }
  const color=m.vertexColors&&geometry.attributes.color?.itemSize===4?geometry.attributes.color:null;
  let a0=1,a1=0,a2=0;
  return {
    maps,color,
    bind(a,b,c){
      for(const map of maps)map.bind(a,b,c);
      if(color){a0=color.getW(a);a1=color.getW(b)-a0;a2=color.getW(c)-a0;}
    },
    visible(b,c){
      let alpha=m.opacity*(a0+a1*b+a2*c);
      for(const map of maps)alpha*=map.read(b,c);
      return alpha>=m.alphaTest;
    }
  };
}
