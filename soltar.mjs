// Suelta en la página lo que ya vive en la gráfica:
//  1. las imágenes descodificadas
//  2. los atributos que solo lee el sombreador (normal, color, luz por vértice…), nada más enviarlos
//  3. la copia de todos los demás vértices, que se recupera sola si alguien la pide (aparcaVertices)
//  4. el fichero de cada modelo, que su lector guarda entero
import {StaticDrawUsage} from './assets/three.module.js';
import {GLTFLoader} from './assets/jsm/loaders/GLTFLoader.js';
// (2) no toca: position, index, uv1/liveUv (mapChunks), frentes, puertas, cortinas, parque y dinámicos.
const SOLO_GPU=new Set(['normal','color','uv','localLight','surface','pigment','giSurface','vlDay','vlOff','vlNight','slabA','slabB','slabCentre','pieceSeed','grainUv','blade']);
// Un modelo sin su lector, que guarda el fichero entero.
export const cargaModelo=async url=>{const modelo=await new GLTFLoader().loadAsync(url);modelo.parser=null;return modelo;};
export const informe={atributos:0,bytes:0,bitmaps:0,bitmapBytes:0,retenidos:[],aparcados:0,recuperados:0};
const menudas=new Map();
function menuda(a,Int8){
  let b=menudas.get(a);if(b)return b;
  const from=a.array,to=new Int8Array(a.count*4);
  for(let i=0,j=0;i<from.length;i+=3,j+=4){
    const k=127/(Math.hypot(from[i],from[i+1],from[i+2])||1);
    to[j]=Math.round(from[i]*k);to[j+1]=Math.round(from[i+1]*k);to[j+2]=Math.round(from[i+2]*k);
  }
  menudas.set(a,b=new Int8(to,4,true));return b;
}
export function soltarAtributos({scene,doors,curtains,Int8}){
  const fuera=new Set();
  const exime=o=>o?.traverse?.(x=>{if(x.geometry)fuera.add(x.geometry);});
  for(const d of doors)for(const g of d.groups||[])exime(g);
  for(const c of curtains)for(const m of c.meshes||[])exime(m);
  const usos=new Map();
  scene.traverse(o=>{
    const g=o.geometry;if(!g?.attributes)return;
    let raiz=o;while(raiz.parent&&raiz.parent!==scene)raiz=raiz.parent;
    const vivo=o.isSkinnedMesh||o.morphTargetInfluences||g.attributes.frontId||/^(Parc|Ala vecina|Ventana|Agua)/.test(raiz.name)||!o.isMesh;
    if(vivo)fuera.add(g);
    // Lo transparente o recortado vuelve a rasterizarse con sus uv al mover una puerta de vidrio.
    const uv=[o.material].flat().some(m=>m&&(m.transparent||m.alphaTest>0||m.transmission>0));
    usos.set(g,(usos.get(g)||false)||uv);
  });
  const vetados=new Set();
  for(const g of fuera)for(const a of Object.values(g.attributes||{}))vetados.add(a);
  for(const [g,uv] of usos){
    if(fuera.has(g))continue;
    // Normals in 4 bytes instead of 12 (0.4° at most).
    const n=g.attributes.normal;
    if(n&&!vetados.has(n)&&!n.isInterleavedBufferAttribute&&n.usage===StaticDrawUsage&&n.array instanceof Float32Array)g.setAttribute('normal',menuda(n,Int8));
    for(const [n,a] of Object.entries(g.attributes)){
      if(!SOLO_GPU.has(n)||n==='uv'&&uv||vetados.has(a)||a.isInterleavedBufferAttribute||a.usage!==StaticDrawUsage)continue;
      a.onUpload(function(){informe.atributos++;informe.bytes+=this.array.byteLength;this.array=new this.array.constructor(0);});
    }
  }
  menudas.clear();
}
// La copia de los vértices que se queda en la página después de enviarlos a la gráfica. Se suelta, y
// quien la pida la vuelve a tener: si nadie más la ha tirado es la misma, y si no, se lee de vuelta.
function aparca(a,gl,buffer){
  const {array}=a,Tipo=array.constructor,n=array.length,viva=new WeakRef(array);
  const deja=value=>{Object.defineProperty(a,'array',{value,writable:true,enumerable:true,configurable:true});return value;};
  Object.defineProperty(a,'array',{enumerable:true,configurable:true,set:deja,get(){
    let b=viva.deref();
    if(!b){
      b=new Tipo(n);gl.bindBuffer(gl.COPY_READ_BUFFER,buffer);gl.getBufferSubData(gl.COPY_READ_BUFFER,0,b);gl.bindBuffer(gl.COPY_READ_BUFFER,null);
      informe.recuperados++;
    }
    return deja(b);
  }});
}
// Poco a poco (cede cada 4 ms). Lo que aún no se había dibujado se envía aquí, y así tampoco espera
// nadie a que llegue cuando se mire hacia allí.
export function*aparcaVertices({scene,renderer}){
  const gl=renderer.getContext(),{vertexBuffers}=renderer,vistos=new Set(),lista=[];
  scene.traverse(o=>{
    const g=o.geometry;if(!g?.attributes||!o.isMesh)return;
    for(const [a,tipo] of [...Object.values(g.attributes).map(a=>[a,gl.ARRAY_BUFFER]),[g.index,gl.ELEMENT_ARRAY_BUFFER]]){
      const base=a?.isInterleavedBufferAttribute?a.data:a;
      if(base&&!vistos.has(base)){vistos.add(base);lista.push([a,base,tipo]);}
    }
  });
  let t=performance.now(),libre=false;
  for(const [a,base,tipo] of lista){
    if(!base.array?.length||base.usage!==StaticDrawUsage)continue;
    if(!vertexBuffers.get(a)){
      if(!libre){renderer.resetState();libre=true;}   // un índice se quedaría en el último objeto dibujado
      vertexBuffers.update(a,tipo);
    }
    const enviado=vertexBuffers.get(a),bytes=base.array.byteLength;
    if(bytes&&enviado.version===base.version&&enviado.size===bytes){informe.aparcados+=bytes;aparca(base,gl,enviado.buffer);}
    if(performance.now()-t>4){yield;t=performance.now();libre=false;}
  }
}
export function soltarImagenes({scene,renderer,olvida}){
  const fuentes=new Map(),ver=t=>{if(t?.isTexture&&!t.isRenderTargetTexture&&t.source?.data instanceof ImageBitmap){let l=fuentes.get(t.source);if(!l)fuentes.set(t.source,l=new Set());l.add(t);}};
  scene.traverse(o=>{for(const m of [o.material].flat()){if(!m)continue;for(const v of Object.values(m))ver(v);
    for(const u of Object.values(renderer.properties.get(m).uniforms||m.uniforms||{}))ver(u?.value);}});
  const cerrados=new Set();
  for(const [s,ts] of fuentes){
    const b=s.data;if(!b.width)continue;
    if([...ts].every(t=>{const p=renderer.properties.get(t);return p.__webglTexture&&p.__version===t.version;})){
      informe.bitmaps++;informe.bitmapBytes+=b.width*b.height*4;cerrados.add(b);b.close();
    }else informe.retenidos.push([b.width,b.height,ts.size]);
  }
  olvida?.(cerrados);
}
