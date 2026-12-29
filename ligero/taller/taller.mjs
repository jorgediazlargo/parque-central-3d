// The workshop: when a piece moves, works the light out again around it with the solver of the full viewer, over the light house's own skin.
// No scene, no materials, no pictures: the house here is a grid of cells and a list of places on the skin.
import * as THREE from '../../assets/three.module.js';
import * as M from './tr.mjs';
import {bin,json} from './datos.js';
import {ContactCache,contactGLSL} from '../../contacto.mjs?v=404816351c';
const {DIMS,ADIMS,MIN,VOX,N,AN,PROBE,SKY}=M,VW=ADIMS[0]*6,VH=ADIMS[2]*ADIMS[1],[pnx,pny,pnz]=PROBE.dims,PW=pnx*6,PH=pny*pnz,PI='#define PI 3.141592653589793\n',QUAD='void main(){gl_Position=vec4(position.xy,0.0,1.0);}';
export async function taller(){
 const t0=performance.now(),[meta,tex]=await Promise.all([json('meta.json'),json('tex.json')]),L={};
 const F={cov:Float32Array,docc:Uint8Array,rooms:Uint16Array},carga=async(n,T)=>L[n.split('.')[0]]=await bin(n,T);
 await Promise.all([carga('cov.f32',Float32Array),carga('alb.f32',Float32Array),carga('emit.u16',Uint16Array),carga('near.u32',Uint32Array),carga('docc.u8',Uint8Array),carga('dalb.f32',Float32Array),carga('dnearI.u32',Uint32Array),carga('dnearW.u32',Uint32Array),carga('glassI.u32',Uint32Array),carga('glassW.u32',Uint32Array),carga('rooms.u16',Uint16Array),carga('pieza.f32',Float32Array),carga('texP.f32',Float32Array),carga('texN.f32',Float32Array)]);
 const casa=await bin('circuitos-limpio.u8',Uint8Array),catlas=await fetch(new URL('../../assets/casa-circuitos.json',import.meta.url)).then(r=>r.json());
 const canvas=document.createElement('canvas');canvas.width=canvas.height=4;const R=new THREE.WebGLRenderer({canvas,powerPreference:'high-performance'}),gl=R.getContext();gl.getExtension('EXT_color_buffer_float');R.autoClear=false;R.debug.checkShaderErrors=true;
 const near=(t,f=THREE.NearestFilter)=>{t.minFilter=t.magFilter=f;t.generateMipmaps=false;t.unpackAlignment=1;t.needsUpdate=true;return t;};
 const t3=(d,dim,fmt,type=THREE.UnsignedByteType)=>near(Object.assign(new THREE.Data3DTexture(d,...dim),{format:fmt,type,wrapS:1001,wrapT:1001,wrapR:1001}),THREE.LinearFilter);
 const rt=(w,h,type=THREE.HalfFloatType,int=null)=>{const r=new THREE.WebGLRenderTarget(w,h,{type,format:THREE.RGBAFormat,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false,generateMipmaps:false});if(int){r.texture.internalFormat=int;if(int==='RGB10_A2')r.texture.type='UNSIGNED_INT_2_10_10_10_REV';}return r;};
 // -------- the house in cells: what is fixed, the doors, and the pieces apart
 const fixed={occ:new Uint8Array(N),alb:new Float32Array(AN*4)},doors={occ:L.docc,alb:L.dalb},occ=new Uint8Array(N),sdf=new Uint8Array(2*N),albedo=new Uint8Array(AN*4);
 const cell={sdf:t3(sdf,DIMS,THREE.RGFormat),alb:t3(albedo,ADIMS,THREE.RGBAFormat),emit:t3(L.emit,ADIMS,THREE.RGBAFormat,THREE.HalfFloatType)};
 const roomTex=near(Object.assign(new THREE.DataTexture(L.rooms,DIMS[0],DIMS[2],THREE.RedIntegerFormat,THREE.UnsignedShortType),{internalFormat:'R16UI'}));roomTex.unpackAlignment=2;
 const casaTex=near(new THREE.DataTexture(casa,catlas.width,catlas.height,THREE.RedFormat),THREE.LinearFilter);
 const donde=near(new THREE.DataTexture(L.texP,tex.w,tex.h,THREE.RGBAFormat,THREE.FloatType)),cara=near(new THREE.DataTexture(L.texN,tex.w,tex.h,THREE.RGBAFormat,THREE.FloatType));
 // -------- the solver's own numbers, as the full viewer had them
 const v=x=>Array.isArray(x)?(Array.isArray(x[0])?x.map(v):x.length===2?new THREE.Vector2(...x):x.length===3?new THREE.Vector3(...x):x.length===4?new THREE.Vector4(...x):x):x,U={};
 const crudos=new Set(['liveSlotOf','liveRoomZ','liveRoomW','liveBakeG','liveProbeDims','housePower']);for(const k in {...meta.u,...meta.house})U[k]={value:crudos.has(k)?({...meta.u,...meta.house})[k]:v(({...meta.u,...meta.house})[k])};
 const rts=[rt(PW,PH),rt(PW,PH)],vol=rt(VW,2*VH,THREE.UnsignedByteType,'RGB10_A2'),lit=rt(2*VW,VH);let cur=0;
 Object.assign(U,{liveSdf:{value:cell.sdf},liveAlb:{value:cell.alb},liveEmit:{value:cell.emit},liveRooms:{value:roomTex},liveProbe:{value:null},liveVol:{value:vol.texture},litVol:{value:lit.texture},houseMapsTex:{value:casaTex},houseAvailable:{value:true},
  liveSky:{value:new THREE.Vector3(SKY,SKY,SKY)},liveLamps:{value:0},liveVolY0:{value:0},liveGatherX0:{value:0},liveProbeY:{value:0},liveOld:{value:0},liveMapT:{value:0},liveSkyPages:{value:new Int32Array(2)}});
 const mat=(f,u={},defines={},v_=QUAD)=>new THREE.ShaderMaterial({uniforms:{...U,...u},defines,vertexShader:v_,fragmentShader:PI+f,depthTest:false,depthWrite:false,toneMapped:false,blending:THREE.NoBlending});
 const pass=mat(M.PROBE_FS,{prevProbe:{value:null},frameSeed:{value:0},rays:{value:16},blend:{value:1}}),volMat=mat(M.VOL_FS,{liveVolX0:{value:0}});
 const LEE='uniform highp sampler2D donde,cara;uniform vec4 pisa[3];',B={donde:{value:donde},cara:{value:cara},mueve:{value:Array.from({length:5},()=>new THREE.Vector3())},pisa:{value:Array.from({length:3},()=>new THREE.Vector4(1e3,1e3,1e3,1e3))}},SITIO=`ivec2 a=ivec2(gl_FragCoord.xy);vec4 P=texelFetch(donde,a,0),C=texelFetch(cara,a,0);if(dot(C.xyz,C.xyz)<.1){gl_FragColor=vec4(0.);return;}int z=int(P.w+.5);P.xyz+=mueve[z];vec3 p=P.xyz,n=normalize(C.xyz);if(n.y>.9&&p.y<.03)for(int v=0;v<2;v++)for(int i=0;i<3;i++){vec4 q=pisa[i],b=vec4(p.x-q.x,q.y-p.x,p.z-q.z,q.w-p.z);float m=min(min(b.x,b.y),min(b.z,b.w));if(m<=0.)continue;if(m==b.x)p.x=q.x-.02;else if(m==b.y)p.x=q.y+.02;else if(m==b.z)p.z=q.z-.02;else p.z=q.w+.02;}`;
 // the same light as the map of the full viewer, asked for at the places of the skin: rgb, and the one the volume gives to what has no place in that map
 const luzMat=mat(M.MAP_FS.replace(/uniform int liveBakeSlot;[\s\S]*$/,'')+LEE+`uniform vec3 mueve[5];void main(){${SITIO}if(liveSlot(p)<0){gl_FragColor=vec4(0.);return;}gl_FragColor=vec4(houseLight(p,n,liveIrradianceHQ(p,n)),1.);}`,B);
 const litMat=mat(M.GLSL+`void main(){ivec2 at=ivec2(gl_FragCoord.xy);if(at.x>=${VW}){gl_FragColor=vec4(0.);return;}vec4 s=texelFetch(liveVol,at,0);gl_FragColor=vec4(liveVolLight(at,s),s.a);}`,{},{LIVE_LIGHT:'',LIVE_CACHE:''});
 const objMat=mat(M.GLSL+LEE+`uniform vec3 mueve[5];void main(){${SITIO}gl_FragColor=liveVolE(p,n);}`,B,{LIVE_LIGHT:'',LIVE_CACHE:''});
 const escena=new THREE.Scene(),quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),pass),cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);quad.frustumCulled=false;escena.add(quad);
 const draw=(to,m,rect=null)=>{quad.material=m;to.scissorTest=!!rect;if(rect)to.scissor.set(...rect);to.viewport.set(0,0,to.width,to.height);R.setRenderTarget(to);R.render(escena,cam);to.scissorTest=false;R.setRenderTarget(null);};
 const limpia=t=>{R.setRenderTarget(t);R.setClearColor(0,0);R.clear();R.setRenderTarget(null);};
 // -------- contact shadows: the full viewer's own store, over the same cells
 const contacto=new ContactCache(R,{dims:DIMS,origin:MIN,scale:8/VOX});contacto.eye=[7.2,1.6,-5.4];{const u=contacto.material.uniforms;for(const k of ['windowCount','lampCount','lineCount'])u[k].value=meta.contacto[k];for(const k of ['windows','windowY','lampAt','lampInfo','lampTint','lineAt','lineInfo','lineTo','lineTint'])u[k].value=v(meta.contacto[k]);}
 if(meta.vista!==false)contacto.layout.inView=await bin('vista.u8',Uint8Array).catch(()=>null);
 // under a piece that can move nobody ever saw the floor: from its place to 60 cm round it everything counts as seen
 if(contacto.layout.inView){const [nx,ny,nz]=DIMS,[x0,x1,z0,z1]=tex.zona,g=.4;for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){const X=(x+.5)*VOX+MIN[0],Y=y*VOX+MIN[1],Z=(z+.5)*VOX+MIN[2];if(X>x0-g&&X<x1+g&&Z>z0-g&&Z<z1+g&&Y<1)contacto.layout.inView[(z*ny+y)*nx+x]=63;}}
 const todo={value:null},kMat=mat(`precision highp usampler2D;\n`+contactGLSL.replace(/uniform vec3 liveSky;uniform float liveLamps;uniform int liveMask;/,'uniform vec3 cieloK;uniform float lampK;').replace(/contactCrease\(p,n\)/g,'0.').replace(/\bliveSky\b/g,'cieloK').replace(/\bliveLamps\b/g,'lampK').replace(/\(liveMask&[12]\)!=0/g,'true').replace('q+=e*.8;','q+=lado(q,n);').replace('bool contactAt(',`uniform highp usampler2D contactSolid;bool solidoK(ivec3 c){ivec3 b=c>>3;if(any(lessThan(b,ivec3(0)))||any(greaterThanEqual(b,contactDims)))return false;int k=(b.z*contactDims.y+b.y)*contactDims.x+b.x;uint e=texelFetch(contactSolid,ivec2(k%2048,k/2048),0).r&0xffffffu;if(e==0u)return false;int bit=((c.z&7)*8+(c.y&7))*8+(c.x&7),j=contactDims.x*contactDims.y*contactDims.z+(int(e)-1)*16+(bit>>5);return ((texelFetch(contactSolid,ivec2(j%2048,j/2048),0).r>>uint(bit&31))&1u)!=0u;}
 vec3 lado(vec3 q,vec3 n){vec3 U=normalize(cross(n,abs(n.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),V=cross(n,U),s=vec3(0.);for(int i=0;i<8;i++){float t=float(i)*.785398;vec3 d=U*cos(t)+V*sin(t);if(solidoK(ivec3(floor(q+n*1.04+d*1.1))))s-=d;}return dot(s,s)>1e-4?normalize(s)*.8:vec3(0.);}
 bool contactAt(`).replace('uniform highp usampler2D contactSolid;\n// The last','// The last')+LEE+`uniform vec3 mueve[5];uniform highp sampler2D todo,todoE;uniform vec3 escT;void main(){${SITIO}bool casa_=C.w>=1.5;float T=dot((casa_?texelFetch(todoE,a,0):texelFetch(todo,a,0)).rgb*escT,vec3(.2126,.7152,.0722));gl_FragColor=vec4(contactLight(p,n,clamp(casa_?C.w-2.:C.w,0.,1.),T),0.,0.,1.);}`,{...B,...contacto.uniforms,cieloK:{value:new THREE.Vector3(SKY*1.42,SKY*1.385,SKY*1.337)},lampK:{value:0},todo,todoE:{value:null},escT:{value:new THREE.Vector3(1.42,1.385,1.337)}});
 // -------- the piece: its triangles, put in cells wherever it is
 const NM=tex.muebles.length,grupos=tex.muebles.map(()=>new THREE.Scene()),cajas=tex.muebles.map(()=>new THREE.Box3());{let at=0;for(const q of meta.piezas){const a=L.pieza.subarray(at*3,(at+q.n)*3),h=new THREE.BufferGeometry();at+=q.n;h.setAttribute('position',new THREE.BufferAttribute(a,3));cajas[q.mueble-1].union(new THREE.Box3().setFromBufferAttribute(h.attributes.position));const c=q.alb||[.6,.55,.45],m=new THREE.Mesh(h,new THREE.MeshStandardMaterial({color:new THREE.Color().setRGB(...c),side:q.double?THREE.DoubleSide:THREE.FrontSide}));if(q.ex)m.userData.exported={material:q.ex};m.castShadow=true;m.matrixAutoUpdate=false;grupos[q.mueble-1].add(m);}}
 const ms={},toma=(n,t)=>{ms[n]=(ms[n]||0)+performance.now()-t;},espera=()=>{const p=new Uint8Array(4);R.setRenderTarget(rts[0]);const q=new Float32Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,q);R.setRenderTarget(null);};
 let lleno=false,ultimo=null;const rango=(a,b,m)=>[[0,1,2].map(i=>Math.max(0,Math.floor((a[i]-m-MIN[i])/VOX))),[0,1,2].map(i=>Math.min(DIMS[i],Math.ceil((b[i]+m-MIN[i])/VOX)))];
 const sitio=tex.muebles.map(()=>[0,0,0]),en=[];const celda=(k,d)=>{for(const m of grupos[k].children){m.matrix.makeTranslation(...d);m.matrixWorld.copy(m.matrix);}return M.runSync(M.voxelize(grupos[k],()=>true,M.createGrid(MIN,DIMS,VOX,8,true)));};
 // box of piece k, where it was and where it is
 const abarca=(k,d,g=0)=>{const a=cajas[k].min,b=cajas[k].max,o=sitio[k];return [Math.min(d[0],o[0])+a.x-g,Math.max(d[0],o[0])+b.x+g,Math.min(d[2],o[2])+a.z-g,Math.max(d[2],o[2])+b.z+g];};
 // k<0: everything in its first place
 function celdas(k,d){let t=performance.now(),a,b;const todo_=k<0;if(todo_)for(let i=0;i<NM;i++){sitio[i]=[0,0,0];en[i]=celda(i,sitio[i]);}else{const q=abarca(k,d);a=[q[0],cajas[k].min.y+Math.min(d[1],0),q[2]];b=[q[1],cajas[k].max.y+Math.max(d[1],0),q[3]];en[k]=celda(k,d);sitio[k]=[...d];}toma('pieza en celdas',t);t=performance.now();
  const co=L.cov.slice();fixed.alb.set(L.alb);for(const q of en){const c=q.coverage,l=q.alb;for(let i=0;i<N;i++)co[i]+=c[i];for(let i=0;i<AN*4;i++)fixed.alb[i]+=l[i];}for(let i=0;i<N;i++)fixed.occ[i]=M.opacity(co[i]);
  if(todo_)M.runSync(M.distances(fixed,doors,occ,sdf));else M.runSync(M.distances(fixed,doors,occ,sdf,...rango(a,b,2.4),...rango(a,b,1.2)));
  M.albedoGrid(fixed,doors,albedo);cell.sdf.needsUpdate=cell.alb.needsUpdate=true;toma('distancias',t);t=performance.now();
  let w=L.near;for(const q of en)w=M.withMovers(w,q.near,N,8);w=M.withMovers(w,{indices:L.dnearI,words:L.dnearW},N,8);const cerca=ContactCache.integer(w,2048,w.length/2048,THREE.RedIntegerFormat,'R32UI');
  contacto.setHouse(M.withMovers(w,{indices:L.glassI,words:L.glassW},N,8),cerca,roomTex,L.rooms,[L.dnearI,...en.map(q=>q.near.indices),L.glassI],todo_?null:rango(a,b,.1));contacto.cerca?.dispose();contacto.cerca=cerca;toma('celdas de 9 mm',t);
  const Z=todo_?[tex.zona[0]-tex.R,tex.zona[1]+tex.R,tex.zona[2]-tex.R,tex.zona[3]+tex.R]:[a[0]-tex.R,b[0]+tex.R,a[2]-tex.R,b[2]+tex.R];ms.piezasContacto=cerca_(Z);
  sitio.forEach((q,i)=>B.mueve.value[i+1].set(...q));let n=0;tex.muebles.forEach((m,i)=>m.hu.forEach(q=>B.pisa.value[n++].set(q[0]+sitio[i][0],q[1]+sitio[i][0],q[2]+sitio[i][2],q[3]+sitio[i][2])));
  bandas=todo_?[[0,tex.h]]:filasDe(Z);ms.filas=bandas.reduce((s,q)=>s+q[1],0);}
 // only what lies round the piece: the rest of the house has its shadow already
 const cerca_=q=>{const [nx,ny]=DIMS;let n=0;for(let i=0;i<N;i++)if(contacto.pending[i]){const x=(i%nx+.5)*VOX+MIN[0],z=(Math.floor(i/(nx*ny))+.5)*VOX+MIN[2];if(x<q[0]||x>q[1]||z<q[2]||z>q[3])contacto.pending[i]=0;else n++;}contacto.sort();return n;};
 // rows of the list of places that reach into a box
 let bandas=[[0,tex.h]];const FB=new Float32Array(tex.h*4);for(let y=0;y<tex.h;y++){let a=1e9,b=-1e9,c=1e9,e=-1e9;for(let i=y*tex.w,f=Math.min(tex.m,i+tex.w);i<f;i++){const x=L.texP[4*i],z=L.texP[4*i+2];if(x<a)a=x;if(x>b)b=x;if(z<c)c=z;if(z>e)e=z;}FB.set([a,b,c,e],y*4);}
 const filasDe=q=>{const o=[];for(let y=0;y<tex.h;y++){if(FB[4*y]>q[1]||FB[4*y+1]<q[0]||FB[4*y+2]>q[3]||FB[4*y+3]<q[2])continue;const u=o.at(-1);if(u&&u[0]+u[1]>=y-1)u[1]=y-u[0]+1;else o.push([y,1]);}return o;};
 const porFilas=async(to,m,n)=>{for(const [a,k] of bandas)for(let y=a;y<a+k;y+=n){draw(to,m,[0,y,tex.w,Math.min(n,a+k-y)]);gl.flush();if(globalThis.__lento){espera();await paso();}}};
 const salidas={};const sale=(n,to)=>{const a=salidas[n]??=new Float32Array(tex.w*tex.h*4);R.setRenderTarget(to);for(const [y,k] of bandas)gl.readPixels(0,y,tex.w,k,gl.RGBA,gl.FLOAT,a.subarray(y*tex.w*4,(y+k)*tex.w*4));R.setRenderTarget(null);return a;};
 const E=rt(tex.w,tex.h,THREE.FloatType),O=rt(tex.w,tex.h,THREE.FloatType),K=rt(tex.w,tex.h,THREE.FloatType);
 const paso=()=>new Promise(r=>setTimeout(r,0));
 const esc={value:new THREE.Vector3(1,1,1)};
 // the whole of the light with the piece moved by d
 async function pinta(k,d,{sondas=20,filas=32,contacto:conK=true}={}){for(const k in ms)delete ms[k];const T0=performance.now();celdas(k,d);let t=performance.now();
  for(const r of rts)limpia(r);for(let i=0;i<sondas;i++){const n=1-cur;pass.uniforms.prevProbe.value=rts[cur].texture;pass.uniforms.frameSeed.value=i;pass.uniforms.blend.value=i===0?1:i<12?.5:1/(i-10);draw(rts[n],pass);cur=n;U.liveProbe.value=rts[cur].texture;}espera();toma('sondas',t);await paso();t=performance.now();
  limpia(vol);for(let k=0;k<ADIMS[2];k+=24)draw(vol,volMat,[0,k*ADIMS[1],VW,24*ADIMS[1]]);draw(lit,litMat);espera();toma('volumen',t);await paso();t=performance.now();
  await porFilas(E,luzMat,filas);await porFilas(O,objMat,512);espera();toma('piel',t);await paso();t=performance.now();
  if(conK){let n=0;while(!contacto.idle&&n++<1e5){contacto.step(40,true);if(n%8===0){espera();await paso();}}todo.value=O.texture;kMat.uniforms.todoE.value=E.texture;await porFilas(K,kMat,512);espera();toma('contacto',t);}
  return {total:performance.now()-T0,...ms,err:gl.getError()};}
 // -------- the lamps: four sets of circuits, each one alone, as the light house keeps them
 const CANALES=[[0,4,10,14,18,21],[1,7,11,15,26,24,31],[2,5,8,12,16,20,23,27,29],[3,6,9,13,17,19,22,25,28,30]],pt0=U.livePt.value.map(q=>q.clone()),ln0=U.liveLnB.value.map(q=>q.clone()),emi=[];
 const LE=rt(tex.w,tex.h,THREE.FloatType),LO=rt(tex.w,tex.h,THREE.FloatType);
 async function lamparas(c,{sondas=20,filas=32}={}){const m={},toma2=(n,t)=>{m[n]=performance.now()-t;};emi[c]??=t3(await bin('emit'+c+'.u16',Uint16Array),ADIMS,THREE.RGBAFormat,THREE.HalfFloatType);const on=new Set(CANALES[c]),antes={cielo:U.liveSky.value.clone(),emit:U.liveEmit.value};let t=performance.now();
  U.liveSky.value.set(0,0,0);U.liveLamps.value=1;U.liveVolY0.value=VH;U.liveEmit.value=emi[c];U.housePower.value=Array.from({length:32},(_,i)=>on.has(i)?1:0);
  pt0.forEach((q,i)=>{U.livePt.value[i].copy(q);if(!on.has(U.livePtInfo.value[i].w))U.livePt.value[i].w=0;});ln0.forEach((q,i)=>{U.liveLnB.value[i].copy(q);if(!on.has(q.w))U.liveLnB.value[i].y=0;});
  for(const r of rts)limpia(r);for(let i=0;i<sondas;i++){const n=1-cur;pass.uniforms.prevProbe.value=rts[cur].texture;pass.uniforms.frameSeed.value=i;pass.uniforms.blend.value=i===0?1:i<12?.5:1/(i-10);draw(rts[n],pass);cur=n;U.liveProbe.value=rts[cur].texture;if(globalThis.__lento){espera();await paso();}}espera();toma2('sondas',t);await paso();t=performance.now();
  for(let k=0;k<ADIMS[2];k+=24){draw(vol,volMat,[0,VH+k*ADIMS[1],VW,24*ADIMS[1]]);if(globalThis.__lento){espera();await paso();}}draw(lit,litMat);espera();toma2('volumen',t);await paso();t=performance.now();
  await porFilas(LE,luzMat,globalThis.__lento?16:filas);await porFilas(LO,objMat,512);espera();toma2('piel',t);
  U.liveSky.value.copy(antes.cielo);U.liveLamps.value=0;U.liveVolY0.value=0;U.liveEmit.value=antes.emit;return m;}
 // -------- all of it in two pictures: sky (rgb) with contact (alpha, -1 where there is no light to give), and the brightness of the four sets of lamps
 const SK=rt(tex.w,tex.h,THREE.FloatType),LM=rt(tex.w,tex.h,THREE.HalfFloatType),junta=mat(LEE+`uniform highp sampler2D e,o,k;void main(){ivec2 a=ivec2(gl_FragCoord.xy);vec4 q=texelFetch(cara,a,0).w>=1.5?texelFetch(e,a,0):texelFetch(o,a,0);gl_FragColor=vec4(q.rgb*vec3(1.42,1.385,1.337),q.a>0.?texelFetch(k,a,0).r:-1.);}`,{...B,e:{value:E.texture},o:{value:O.texture},k:{value:K.texture}}),
  suma=mat(LEE+`uniform highp sampler2D e,o;uniform vec4 cual;void main(){ivec2 a=ivec2(gl_FragCoord.xy);vec4 q=texelFetch(cara,a,0).w>=1.5?texelFetch(e,a,0):texelFetch(o,a,0);gl_FragColor=cual*dot(q.rgb,vec3(.2126,.7152,.0722));}`,{...B,e:{value:LE.texture},o:{value:LO.texture},cual:{value:new THREE.Vector4()}});
 suma.blending=THREE.CustomBlending;suma.blendEquation=THREE.AddEquation;suma.blendSrc=suma.blendDst=suma.blendSrcAlpha=suma.blendDstAlpha=THREE.OneFactor;suma.transparent=true;
 const FL=[1.27,1.295,1.35,1.33];
 async function cambio(k,d,alCielo){const t0=performance.now(),m=await pinta(k,d);await porFilas(SK,junta,512);const sk=sale('SK',SK);m.cieloListo=performance.now()-t0;await alCielo?.(sk,bandas);limpia(LM);for(let c=0;c<4;c++){await lamparas(c);suma.uniforms.cual.value.set(...[0,1,2,3].map(i=>i===c?FL[c]:0));await porFilas(LM,suma,512);}const lm=sale('LM',LM);m.todo=performance.now()-t0;return {sk,lm,bandas,ms:{...m}};}
 // the cells of 9 mm for the light house (its last centimetre before each corner), each different brick once
 const vistos=new Map(),quien=new Uint32Array(N),marcas=new Uint8Array(N);let hecho=false;
 function solido(){const cambia=new Uint8Array(N);const w=contacto.cerca.image.data,ya=new Map(),q=[],uno0=new Uint32Array(N),k16=new Uint16Array(32),kw=new Uint32Array(k16.buffer);let n=0;for(let i=0;i<N;i++){const e=w[i]&0xffffff;if(!e){if(quien[i]){quien[i]=0;cambia[i]=1;}continue;}const at=N+(e-1)*16;kw.set(w.subarray(at,at+16));const k=String.fromCharCode(...k16);let id=vistos.get(k);if(!id)vistos.set(k,id=vistos.size+1);if(quien[i]!==id){quien[i]=id;cambia[i]=1;}let j=ya.get(k);if(!j){ya.set(k,j=++n);q.push(at);}uno0[i]=j;}
  const alto=Math.ceil((N+n*16)/2048),uno=new Uint32Array(alto*2048);uno.set(uno0);q.forEach((at,j)=>uno.set(w.subarray(at,at+16),N+j*16));globalThis.marcaSolido(DIMS,uno,hecho?cambia:null,marcas);hecho=true;for(let i=0;i<N;i++)marcas[i]=uno[i]>>>24;return {uno,alto};}
 // which piece a line of sight meets first, triangle by triangle, and how far
 const rayo=new THREE.Raycaster(),toca=(o,d,pos=sitio)=>{const v=new THREE.Vector3(...d).normalize();let m=1e9,i=-1;grupos.forEach((g,k)=>{rayo.set(new THREE.Vector3(...o.map((x,r)=>x+sitio[k][r]-pos[k][r])),v);const x=rayo.intersectObjects(g.children,false)[0];if(x&&x.distance<m){m=x.distance;i=k;}});return [i,m/Math.hypot(...d)];};
 return {toca,cambio,L,sitio,cajas,abarca,pinta,lamparas,LE,LO,solido,saleDe:t=>sale('x',t),celdas,sale:()=>({E:sale('E',E),O:sale('O',O),K:sale('K',K)}),sdf,albedo,occ,meta,tex,R,gl,contacto,kMat,todo,E,O,K,U,rts,vol,draw,ms,carga:performance.now()-t0,THREE};}
