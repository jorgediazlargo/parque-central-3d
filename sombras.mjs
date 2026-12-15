// Diffuse shadow field. One byte per cell on the CPU. Reserve 255 for
// opaque barriers. Smaller values represent projected area, not vertex count.
export const SOLID=255;
// Intersect each triangle with the cells it actually crosses. A triangle
// clipped by a box has at most nine vertices. Reuse scratch space at each
// axis, so cost follows crossed cells even for long, needle-shaped faces.
// 'visit' receives surface area in cell². Adjacent polygons contribute
// complementary areas, including when a vertex is exactly on a boundary.
export function cellRaster(origin,dims,cell,visit){
  const tri=new Float64Array(9),index=new Int32Array(3);
  const stack=Array.from({length:6},()=>new Float64Array(36));
  let scale=1,mask=null,dx=0,dy=0,ux=0,uy=0,vx=0,vy=0,inverse=0;
  function clip(p,n,axis,k,lower,out){
    let m=0,last=n-3,inside=(p[last+axis]>=k)===lower;
    for(let i=0;i<n;i+=3){
      const next=(p[i+axis]>=k)===lower;
      if(next!==inside){
        const t=(k-p[last+axis])/(p[i+axis]-p[last+axis]);
        for(let j=0;j<3;j++)out[m++]=j===axis?k:p[last+j]+t*(p[i+j]-p[last+j]);
      }
      if(next){out[m++]=p[i];out[m++]=p[i+1];out[m++]=p[i+2];}
      last=i;inside=next;
    }
    return m;
  }
  function deposit(p,n){
    // Vector area of a triangle fan. A shared origin avoids cancellation.
    let x=0,y=0,z=0;
    for(let i=3;i<n-3;i+=3){
      const ax=p[i]-p[0],ay=p[i+1]-p[1],az=p[i+2]-p[2];
      const bx=p[i+3]-p[0],by=p[i+4]-p[1],bz=p[i+5]-p[2];
      x+=ay*bz-az*by;y+=az*bx-ax*bz;z+=ax*by-ay*bx;
    }
    const a2=x*x+y*y+z*z;
    if(!(a2>1e-24))return;
    if(mask){
      // Alpha-tested faces are sampled at the finer grid spacing.
      let b=0,c=0;
      for(let i=0;i<n;i+=3){b+=p[i+dx];c+=p[i+dy];}
      b=b*3/n-tri[dx];c=c*3/n-tri[dy];
      if(!mask.visible((b*vy-c*vx)*inverse,(ux*c-uy*b)*inverse))return;
    }
    visit(Math.floor(index[0]/scale),Math.floor(index[1]/scale),Math.floor(index[2]/scale),Math.sqrt(a2)*.5/(scale*scale));
  }
  function walk(p,n,axis){
    let lo=p[axis],hi=lo;
    for(let j=axis+3;j<n;j+=3){lo=Math.min(lo,p[j]);hi=Math.max(hi,p[j]);}
    const stop=Math.min(Math.floor(hi),dims[axis]*scale-1);
    for(let k=Math.max(0,Math.floor(lo));k<=stop;k++){
      let q=p,len=n;
      if(k>lo){const r=stack[axis*2];len=clip(q,len,axis,k,true,r);q=r;}
      if(len<9)continue;
      if(k+1<=hi){const r=stack[axis*2+1];len=clip(q,len,axis,k+1,false,r);q=r;}
      if(len<9)continue;
      index[axis]=k;
      if(axis===2)deposit(q,len);
      else walk(q,len,axis+1);
    }
  }
  return (a,b,c,cut=null)=>{
    mask=cut;scale=cut?8:1;
    const s=scale/cell;
    for(let i=0;i<3;i++){
      const v=i===0?a:i===1?b:c;
      tri[i*3]=(v.x-origin[0])*s;
      tri[i*3+1]=(v.y-origin[1])*s;
      tri[i*3+2]=(v.z-origin[2])*s;
    }
    if(mask){
      inverse=0;
      for(let i=0;i<3;i++){
        const j=(i+1)%3,u=tri[i+3]-tri[i],v=tri[j+3]-tri[j],r=tri[i+6]-tri[i],t=tri[j+6]-tri[j];
        const det=u*t-v*r;
        if(Math.abs(det)>Math.abs(inverse)){dx=i;dy=j;ux=u;uy=v;vx=r;vy=t;inverse=det;}
      }
      if(!inverse)return;
      inverse=1/inverse;
    }
    walk(tri,9,0);
  };
}
export function opacity(area){
  if(area>=.55)return SOLID;
  return Math.round(254*area);
}
// A weighted Euclidean distance transform keeps a ray marching near a
// permeable cell without reporting a surface hit. Distances are in cell units.
// The lower bound must clear the 0.55-cell surface offset and hit epsilon.
export function distanceSeed(alpha){
  if(!alpha)return 1e10;
  if(alpha===SOLID)return 0;
  return (1.55-alpha/255)**2;
}

// RG8, trilinear. R is the step bound, G is the local projected coverage of
// thin geometry. Integrate optical depth along the actual length of each step.
export function shadowFieldGLSL(cell){
  return `
vec2 liveField(vec3 p){
  vec3 u=(p-liveMin)/liveSize;
  if(any(lessThan(u,vec3(0.0)))||any(greaterThan(u,vec3(1.0))))return vec2(.5,0.);
  vec2 field=texture(liveSdf,u).rg;
  return vec2(field.r*2.55-${(cell*.55).toFixed(4)},field.g);
}
float liveDist(vec3 p){return liveField(p).x;}
float liveExtinction(vec2 field,float stepLength){
  return field.y*min(stepLength/${cell.toFixed(4)},1.);
}
`;
}
