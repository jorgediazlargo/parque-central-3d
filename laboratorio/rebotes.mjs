// Three.js WebGL2. Call once after loading the scene in world coordinates.
export async function cargarLuz(T, url){
  const base=new URL(url,document.baseURI);
  const read=async file=>{
    const r=await fetch(new URL(file,base),{cache:'no-cache'});
    if(!r.ok)throw Error('HTTP '+r.status+' '+file);
    return r;
  };
  const meta=await (await read(base)).json();
  const [x,y,z]=meta.celdas;
  const data=new Uint16Array(await (await read(meta.volumen)).arrayBuffer());
  if(meta.formato!=='RGBA16F-LE'||data.length!==8*x*y*z)throw Error('Volumen incompatible');
  const tex=new T.Data3DTexture(data,x,y,z*2);
  tex.format=T.RGBAFormat;tex.type=T.HalfFloatType;tex.unpackAlignment=1;
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
  const uniforms={
    giGrid:{value:tex},giOrigin:{value:new T.Vector3(...meta.origen)},
    giSize:{value:new T.Vector3(x,y,z)},giStep:{value:meta.paso}
  };
  return {meta,uniforms,dispose:()=>tex.dispose()};
}
// Returns indirect irradiance divided by pi. Multiply by diffuse albedo once.
export const rebotesGLSL=`
uniform highp sampler3D giGrid;
uniform vec3 giSize,giOrigin;
uniform float giStep;
vec3 luzSolarIndirecta(vec3 worldPosition,vec3 worldNormal){
  vec3 b=vec3(.5)/giSize;
  vec3 uv=clamp(((worldPosition-giOrigin)/giStep+.575*worldNormal)/giSize,b,1.-b);
  uv.z*=.5;
  vec3 energy=texture(giGrid,uv).rgb;
  vec3 dir=texture(giGrid,uv+vec3(0,0,.5)).rgb;
  return energy*max(.08,1.+dot(dir,worldNormal));
}`;
