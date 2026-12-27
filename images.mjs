import * as THREE from './assets/three.module.js';

// Image textures decoded off the main thread (createImageBitmap). TextureLoader's <img>
// is decoded synchronously when it is uploaded, ~45 ms per 1k map on the M1; a bitmap
// uploads in a tenth of that, with the same texels (checked one by one for every map).
// A bitmap ignores flipY at upload, so the orientation is set when it is decoded:
// flipY false gives what TextureLoader uploads with texture.flipY = false. Code that
// draws the flipped bitmap onto a canvas preserves that orientation on upload.
import {surfaceURL} from './materiales.mjs?v=71ad5edd43';
const bitmaps=new Map();
// One immutable source per decoded bitmap. Three shares the GPU allocation
// when sampling parameters match, while each material keeps its own UVs.
const sources=new WeakMap(),pending=new Set();
export function imagesReady(){return Promise.all(pending);}
function decode(url,flipY){
  url=surfaceURL(url);
  const key=(flipY?'flip:':'none:')+url;
  if(!bitmaps.has(key)){
    const manager=THREE.DefaultLoadingManager;manager.itemStart(url);
    bitmaps.set(key,fetch(url).then(r=>{if(!r.ok)throw Error(`HTTP ${r.status}: ${url}`);return r.blob();})
      .then(blob=>createImageBitmap(blob,{imageOrientation:flipY?'flipY':'none',premultiplyAlpha:'none',colorSpaceConversion:'none'}))
      .then(b=>{manager.itemEnd(url);return b;},e=>{manager.itemError(url);manager.itemEnd(url);bitmaps.delete(key);throw e;}));
  }
  return bitmaps.get(key);
}
// Link synchronous placeholders and asynchronous users of the same request
// before any clone can capture the wrong Source.
function makeTexture(request){
  let source=sources.get(request);
  if(!source){
    source=new THREE.Source();
    sources.set(request,source);
    request.then(bitmap=>{source.data=bitmap;source.needsUpdate=true;},()=>{});
  }
  const t=new THREE.Texture();t.flipY=false;t.source=source;
  return t;
}
// Resolves to a new texture (its own wrap, repeat, colour space) once decoded.
export async function loadImageTexture(url,{flipY=true}={}){
  const request=decode(url,flipY),t=makeTexture(request);
  await request;t.needsUpdate=true;
  return t;
}
// TextureLoader.load equivalent: the texture now, its image when decoded.
export function imageTexture(url,{flipY=true}={}){
  const request=decode(url,flipY),t=makeTexture(request);
  const ready=request.then(()=>{t.needsUpdate=true;},e=>console.error(e));
  pending.add(ready);ready.then(()=>pending.delete(ready));
  return t;
}
// Starts the download and decode now; a later load of the same URL reuses it.
export function prefetchImage(url,{flipY=true}={}){decode(url,flipY).catch(()=>{});}

// Los bitmaps ya subidos y cerrados salen de la caché: otra petición vuelve a la caché HTTP.
export async function olvidaImagenes(cerrados){for(const [k,p] of [...bitmaps]){const b=await p.catch(()=>null);if(cerrados.has(b))bitmaps.delete(k);}}
