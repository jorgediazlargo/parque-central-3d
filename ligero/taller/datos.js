// The workshop's data: squeezed files next to this one.
const D=new URL('d/',import.meta.url).href,ya={};
const trae=n=>ya[n]??=fetch(D+n+'.gz').then(r=>{if(!r.ok)throw Error('falta '+n);return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();});
export const json=async n=>JSON.parse(new TextDecoder().decode(await trae(n)));
// whole numbers kept as steps from the one before, byte by byte
const pasos=async n=>{const b=new Uint8Array(await trae(n)),m=b.length/4,o=new Uint32Array(m);for(let i=0,s=0;i<m;i++)o[i]=s=(s+(b[i]|b[m+i]<<8|b[2*m+i]<<16|b[3*m+i]<<24))>>>0;return o;};
let sitios;const lugares=async()=>{const [b,t]=await Promise.all([trae('texPN.u8').then(x=>new Uint8Array(x)),json('tex.json')]),m=t.m,n=b.length/11,q=t.q,P=new Float32Array(n*4),N=new Float32Array(n*4);
 for(let a=0;a<3;a++){for(let i=0,s=0,h=2*a*n,l=h+n;i<n;i++){s=s+(b[h+i]<<8|b[l+i])&65535;P[4*i+a]=s*q[3+a]+q[a];}for(let i=0,s=0,h=(7+a)*n;i<n;i++){s=s+b[h+i]&255;N[4*i+a]=(s<<24>>24)/127;}}
 for(let i=0;i<n;i++){P[4*i+3]=b[6*n+i];N[4*i+3]=t.alb[b[10*n+i]];}return {P,N};};
export const bin=async(n,T)=>{if(n==='texI.u32'||n==='orla.u32')return pasos(n.replace('u32','d32'));if(n==='texP.f32'||n==='texN.f32')return (await(sitios??=lugares()))[n[3]];return new T(await trae(n));};
export const suelta=()=>{for(const k in ya)delete ya[k];sitios=null;};
