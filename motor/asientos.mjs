// Apartment Creator · shared seats, in metres. Geometry and textile finishes.
function merge(THREE,parts,names=['position','normal','uv']){
  const out={},idx=[];let base=0;for(const n of names)out[n]=[];
  for(const [g0,mat] of parts){
    const g=mat?g0.clone().applyMatrix4(mat):g0,count=g.getAttribute('position').count;
    for(const n of names)out[n].push(...g.getAttribute(n).array);
    if(g.index)for(const i of g.index.array)idx.push(i+base);else for(let i=0;i<count;i++)idx.push(i+base);
    base+=count;
  }
  const r=new THREE.BufferGeometry();
  for(const n of names)r.setAttribute(n,new THREE.Float32BufferAttribute(out[n],n==='uv'?2:3));
  r.setIndex(idx);r.computeBoundingSphere();return r;
}

// Matrix taking the unit-height cylinder onto the segment a-b.
function rod(THREE,a,b){
  const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),d=B.clone().sub(A),len=d.length();
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());
  return new THREE.Matrix4().compose(A,q,new THREE.Vector3(1,len,1));
}

// Grid surface P(u,v) with normals from the parametric derivatives (exact and smooth,
// no faceting) and caller UVs.
function parametric(THREE,P,nu,nv,uvOf,fallback){
  const pos=[],nor=[],uv=[],idx=[],e=1e-4,a=new THREE.Vector3(),b=new THREE.Vector3(),n=new THREE.Vector3();
  const at=(u,v)=>new THREE.Vector3(...P(u,v));
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
    const u=i/nu,v=j/nv,p=at(u,v);
    a.copy(at(Math.min(1,u+e),v)).sub(at(Math.max(0,u-e),v));
    b.copy(at(u,Math.min(1,v+e))).sub(at(u,Math.max(0,v-e)));
    n.crossVectors(a,b);
    if(!(n.lengthSq()>1e-8*a.lengthSq()*b.lengthSq()))n.set(...fallback(u,v));
    n.normalize();pos.push(p.x,p.y,p.z);nor.push(n.x,n.y,n.z);uv.push(...uvOf(u,v,p));
  }
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
    const k=j*(nu+1)+i;idx.push(k,k+1,k+nu+1,k+1,k+nu+2,k+nu+1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeBoundingSphere();return g;
}

// Seat profile (radius, height): domed top, round edge, flat foot. Few rings on the
// flat parts, more on the rounds (silhouette).
function seatProfile(SEAT){
  const {r,top,bottom,edge,foot}=SEAT,pts=[];
  const domeAt=x=>top-.006*(x/r)**2;
  for(let i=0;i<=4;i++){const x=(r-edge)*i/4;pts.push([x,domeAt(x)]);}
  const yc=domeAt(r-edge)-edge*.85,xc=r-edge;
  for(let i=1;i<=6;i++){const a=Math.PI/2*(1-i/6);pts.push([xc+edge*Math.cos(a),yc+edge*.85*Math.sin(a)]);}
  const ybot=bottom+foot;
  pts.push([r,ybot]);
  for(let i=1;i<=3;i++){const a=-Math.PI/2*i/3;pts.push([r-foot+foot*Math.cos(a),ybot+foot*Math.sin(a)]);}
  for(let i=1;i<=2;i++){const x=(r-foot)*(1-i/2);pts.push([x,bottom]);}
  return profile(pts);
}
// [radius, height] points, traversed with the outside on the left (top first, then
// down the side): arc length and normals from the profile tangent.
function profile(pts){
  let s=0;return pts.map((p,i)=>{
    if(i)s+=Math.hypot(p[0]-pts[i-1][0],p[1]-pts[i-1][1]);
    const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)];
    let tr=b[0]-a[0],ty=b[1]-a[1];const l=Math.hypot(tr,ty)||1;tr/=l;ty/=l;
    return {r:p[0],y:p[1],s,nr:-ty,ny:tr};
  });
}
// Surface of revolution of a profile, squashed in z; UVs default to a polar unroll
// (planar on the top, continuing down the rim in metres, no seam).
function lathe(THREE,prof,seg,sq=1,uvOf=(p,a)=>[p.s*Math.cos(a),p.s*Math.sin(a)]){
  const pos=[],nor=[],uv=[],idx=[];
  for(const p of prof)for(let i=0;i<=seg;i++){
    const a=i/seg*Math.PI*2,c=Math.cos(a),s=Math.sin(a);
    pos.push(p.r*c,p.y,p.r*sq*s);
    const nx=p.nr*c,nz=p.nr*s/sq,l=Math.hypot(nx,p.ny,nz)||1;nor.push(nx/l,p.ny/l,nz/l);
    uv.push(...uvOf(p,a));
  }
  for(let j=0;j<prof.length-1;j++)for(let i=0;i<seg;i++){
    const k=j*(seg+1)+i;idx.push(k,k+1,k+seg+1,k+1,k+seg+2,k+seg+1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeBoundingSphere();return g;
}
function seat(THREE,SEAT){return lathe(THREE,seatProfile(SEAT),36,SEAT.squash);}
// Curved band back: rounded-rectangle section swept along an arc behind the seat,
// leaning back, closed by rounded ends.
function back(THREE,BACK,compact){
  const {r,half,cap,thick,height,y,lean,n}=BACK;
  const capA=cap/r,span=half+capA;
  const se=(c,p)=>Math.sign(c)*Math.abs(c)**(2/p);
  const P=(u,v)=>{
    const phi=span-2*span*u,over=Math.max(0,Math.abs(phi)-half)/capA;
    const kh=Math.max(0,1-over**2.4)**(1/2.4),kt=over<.55?1:Math.sqrt(Math.max(0,1-((over-.55)/.45)**2));
    const psi=v*Math.PI*2-Math.PI/2;
    const t=thick*kt*se(Math.cos(psi),n),h=height*kh*se(Math.sin(psi),n);
    const rr=r+t+h*lean+(compact?0:.0018*Math.sin(13*phi+h*47)*over**2),a=Math.PI+phi;
    return [rr*Math.cos(a),y+h,rr*Math.sin(a)];
  };
  // More columns on the rounded ends than along the plain band.
  const nu=compact?30:36,nv=compact?18:24,warp=u=>{const k=u*2-1;return .5+.5*Math.sign(k)*(1.38*Math.abs(k)-.38*Math.abs(k)**3);};

  // Unroll the central section by measured length. Equal angles stretch superellipses.
  const arc=[0];
  for(let i=1;i<=nv;i++){
   const a=P(.5,(i-1)/nv),b=P(.5,i/nv);
   arc.push(arc.at(-1)+Math.hypot(...a.map((x,j)=>x-b[j])));
  }
  const uvOf=(u,v)=>[2*span*r*warp(u),arc[Math.round(nv*v)]];
  return parametric(THREE,(u,v)=>P(warp(u),v),nu,nv,uvOf,(u)=>{const a=Math.PI+(span-2*span*warp(u));const s=u<.5?1:-1;return [-Math.sin(a)*s,0,Math.cos(a)*s];});
}

const SEAT={"r": 0.215, "squash": 0.95, "top": 0.474, "bottom": 0.392, "edge": 0.042, "foot": 0.012},BACK={"r": 0.218, "half": 1.0821041362364843, "cap": 0.075, "thick": 0.025, "height": 0.088, "y": 0.716, "lean": 0.14, "n": 3.2}
export function diningParts(THREE,CHAIRS,seatSpec=SEAT,backSpec=BACK,compact=false){
  const SEAT=seatSpec,BACK=backSpec;
  const seatGeo=seat(THREE,SEAT),backGeo=back(THREE,BACK,compact),legGeo=new THREE.CylinderGeometry(.0105,.0075,1,compact?7:16,1,true);
  legGeo.translate(0,.5,0);
  const cloth=[],metal=[],q=new THREE.Quaternion(),one=new THREE.Vector3(1,1,1);
  for(const [x,z,side] of CHAIRS){
    const chair=new THREE.Matrix4().compose(new THREE.Vector3(x,0,z),q.setFromAxisAngle(new THREE.Vector3(0,1,0),side<0?0:Math.PI),one);
    cloth.push([seatGeo,chair],[backGeo,chair]);
    // Front legs splay slightly; rear legs run up behind the seat into the back band.
    const post=a=>[BACK.r*Math.cos(Math.PI+a),BACK.r*Math.sin(Math.PI+a)];
    for(const sz of [-1,1]){
      metal.push([legGeo,chair.clone().multiply(rod(THREE,[.165,0,sz*.165],[.135,SEAT.bottom+.004,sz*.14]))]);
      const [px,pz]=post(sz*48*Math.PI/180);
      metal.push([legGeo,chair.clone().multiply(rod(THREE,[px-.035,0,pz*1.06],[px+.006,BACK.y,pz]))]);
    }
  }

  const clothGeo=merge(THREE,cloth);
  const {position:p}=clothGeo.attributes,colors=[];
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),seat=y<=SEAT.top+.001;
    const f=seat ? .75+.25*Math.min(1,(y-SEAT.bottom)/.05):.91+.09*Math.sin(Math.PI*(y-BACK.y+BACK.height)/(2*BACK.height));
    colors.push(f,f,f);
  }
  clothGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return [clothGeo,merge(THREE,metal)];
}

// Preserve the pilot's orientation, footprint and quarter-metre texture repeat.
export function chairParts(THREE,{compact=false}={}){
 const [fabric,frame]=diningParts(THREE,[[0,0,-1]],SEAT,BACK,compact)
 for(const g of [fabric,frame]){
  g.rotateY(-Math.PI/2)
  g.scale(1.05,1,.97)
  g.translate(0,0,.015)
  for(let i=0;i<g.attributes.uv.count;i++){
   const uv=g.attributes.uv
   uv.setXY(i,uv.getX(i)*4,uv.getY(i)*4)
  }
 }
 return [fabric,frame]
}
function noise2(seed){
  const h=(x,y)=>{let n=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(seed,2147483647)|0;n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
  return (x,y)=>{
    const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
    const a=h(xi,yi),b=h(xi+1,yi),c=h(xi,yi+1),d=h(xi+1,yi+1);
    return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v-.5;
  };
}

// Geometry builder that collects parts into one indexed mesh (position, normal, uv, color).
export class Builder{
  constructor(THREE){this.THREE=THREE;this.pos=[];this.nor=[];this.uv=[];this.col=[];this.idx=[];this.cuts=[];}
  add(geo,shade=1){
    const p=geo.getAttribute('position'),n=geo.getAttribute('normal'),u=geo.getAttribute('uv'),c=geo.getAttribute('color'),base=this.pos.length/3;
    for(let i=0;i<p.count;i++){
      this.pos.push(p.getX(i),p.getY(i),p.getZ(i));this.nor.push(n.getX(i),n.getY(i),n.getZ(i));
      this.uv.push(u?u.getX(i):0,u?u.getY(i):0);
      if(c)this.col.push(c.getX(i)*shade,c.getY(i)*shade,c.getZ(i)*shade);else this.col.push(shade,shade,shade);
    }
    for(const [k,length] of geo.userData.cuts||[])this.cuts.push([base+k,length]);
    const index=geo.index;
    if(index)for(let i=0;i<index.count;i++)this.idx.push(base+index.getX(i));
    else for(let i=0;i<p.count;i++)this.idx.push(base+i);
  }
  build(){
    const T=this.THREE,g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.nor,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));g.setAttribute('color',new T.Float32BufferAttribute(this.col,3));
    g.setIndex(this.pos.length/3>65535?new T.Uint32BufferAttribute(this.idx,1):new T.Uint16BufferAttribute(this.idx,1));
    if(this.cuts.length)g.userData.cuts=this.cuts;
    g.computeBoundingSphere();return g;
  }
}

// Upholstered slab on a plan outline, as ONE connected mesh with welded smooth normals
// (ronda 6: moderate tessellation, the softness comes from the normals, not polygons).
// Rounded edges of radius r, crowned top, sides bellied between the seams and pinched
// at the corners, a sewn groove at the top seam (and optionally the bottom one) with
// small pulls along it, and creases where the top panel is drawn into the seam.
function slab(T,{outline,corners=[],y0,y1,r=.03,rb=null,crown=0,bulge=0,lean=null,wrinkle=.0025,seed=1,
  bottom=false,flatCap=false,seam=true,bottomSeam=false,sag=0}){
  // rb: radius of the bottom edge (defaults to r); a tighter one sits the block on its base.
  const R2=Math.min(r,rb??r);
  let pts=outline.map(p=>[...p]);
  let area=0;for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];area+=a[0]*b[1]-b[0]*a[1];}
  if(area<0)pts.reverse();
  const n=pts.length,nor=[],L=[0],w=[];
  for(let i=0;i<n;i++){
    const a=pts[(i-1+n)%n],b=pts[i],c=pts[(i+1)%n];
    const e1=[b[0]-a[0],b[1]-a[1]],e2=[c[0]-b[0],c[1]-b[1]],l1=Math.hypot(...e1)||1,l2=Math.hypot(...e2)||1;
    let nx=e1[1]/l1+e2[1]/l2,nz=-e1[0]/l1-e2[0]/l2;const l=Math.hypot(nx,nz)||1;nor.push([nx/l,nz/l]);
    if(i)L.push(L[i-1]+Math.hypot(b[0]-a[0],b[1]-a[1]));
    const dc=corners.length?Math.min(...corners.map(q=>Math.hypot(b[0]-q[0],b[1]-q[1]))):1;
    const t=Math.min(1,Math.max(0,(dc-.04)/.22));w.push(t*t*(3-2*t));
  }
  const per=L[n-1]+Math.hypot(pts[0][0]-pts[n-1][0],pts[0][1]-pts[n-1][1]);
  const C=pts.reduce((s,p)=>[s[0]+p[0]/n,s[1]+p[1]/n],[0,0]);
  const nz=noise2(seed),ym=(y0+y1)/2,hs=Math.max(1e-3,(y1-y0)/2-r);
  const shear=y=>lean?[(y-y0)*lean[0],(y-y0)*lean[1]]:[0,0];
  // Pull pattern along the perimeter (0..1): broad puckers, ~18 cm apart.
  const pull=i=>.5+.5*Math.sin(L[i]*34+nz(L[i]*3,seed*.7)*7);
  const pos=[],uv=[],weld=[],idx=[];
  const vert=(p,u,wid=-1)=>{pos.push(...p);uv.push(...u);weld.push(wid<0?pos.length/3-1:wid);return pos.length/3-1;};
  // Point of outline vertex i at profile angle phi (0 top, pi/2..pi/2+1 side, pi/2+1+pi/2 bottom).
  const ring=(i,phi,inset=0)=>{
    const [px,pz]=pts[i],[nx,nzz]=nor[i],q=[px-nx*r,pz-nzz*r];let off,y;
    if(phi<=Math.PI/2){off=r*Math.sin(phi);y=y1-r+r*Math.cos(phi);}
    else if(phi>=Math.PI/2+1){const a=phi-1;off=r-R2+R2*Math.sin(a);y=y0+R2+R2*Math.cos(a);}
    else{const t=phi-Math.PI/2;off=r;y=y1-r-t*(y1-y0-r-R2);}
    off+=bulge*w[i]*Math.max(0,1-((y-ym)/hs)**2)*(1+.25*nz(L[i]*6,seed))-inset;
    const s=shear(y);return [q[0]+nx*off+s[0],y,q[1]+nzz*off+s[1]];
  };
  const rows=[];// each row: n vertex ids
  const pushRow=row=>{
    const prev=rows[rows.length-1];rows.push(row);if(!prev)return;
    for(let i=0;i<n;i++){const a=prev[i],b=prev[(i+1)%n],c=row[i],d=row[(i+1)%n];idx.push(a,c,b,b,c,d);}
  };
  const capUV=p=>[p[0],p[2]],sideUV=(i,p)=>[L[i],p[1]];
  // Top cap.
  const yTop=y1,sh=shear(yTop);
  if(flatCap){
    const row=[];for(let i=0;i<n;i++){const p=ring(i,0);row.push(vert(p,capUV(p)));}
    const tri=T.ShapeUtils.triangulateShape(row.map(k=>new T.Vector2(pos[k*3],pos[k*3+2])),[]);
    // Same winding as the outline (positive plan area), like the rings below.
    for(const t of tri){
      const [a,b,c]=t.map(k=>row[k]),A=(pos[b*3]-pos[a*3])*(pos[c*3+2]-pos[a*3+2])-(pos[c*3]-pos[a*3])*(pos[b*3+2]-pos[a*3+2]);
      idx.push(...(A>=0?[a,b,c]:[a,c,b]));
    }
    rows.push(row);
  }else{
    const c=vert([C[0]+sh[0],yTop+crown-sag,C[1]+sh[1]],[C[0],C[1]]);
    const caps=[.38,.66,.84,.94,1];let first=true;
    for(const s of caps){
      const row=[];
      for(let i=0;i<n;i++){
        const q=[pts[i][0]-nor[i][0]*r,pts[i][1]-nor[i][1]*r];
        let yy=yTop+crown*(1-s**4)*(.6+.4*Math.sqrt(w[i]))-sag*Math.exp(-(((s-.15)/.45)**2));
        // Creases drawn into the seam: deepest just inside the edge, between the pulls.
        const e=Math.max(0,(s-.55)/.45),cr=wrinkle*3.6*e*(1-e)*(.25+.75*pull(i))*w[i];
        yy-=cr;yy+=.002*nz(q[0]*6+s,q[1]*6)*s*(1-s**6);
        const x=C[0]+(q[0]-C[0])*s+sh[0],z=C[1]+(q[1]-C[1])*s+sh[1];
        row.push(vert([x,yy,z],[x,z]));
      }
      if(first){for(let i=0;i<n;i++)idx.push(c,row[i],row[(i+1)%n]);rows.push(row);first=false;}
      else pushRow(row);
    }
  }
  // Rounded top edge with the sewn groove at 45°, then the side, then the bottom edge.
  const d=Math.min(.35,.007/Math.max(r,.01)),Q=Math.PI/4;
  const profile=[[Q*.5,0]];
  if(seam)profile.push([Q-d,0],[Q,.0028,'groove'],[Q+d,0,'pull']);else profile.push([Q,0]);
  profile.push([Q*1.5,0,'pull'],[Math.PI/2,0]);
  for(const t of [.3,.62])profile.push([Math.PI/2+t,0]);
  profile.push([Math.PI/2+1,0]);
  if(bottomSeam)profile.push([Math.PI/2+1+Q-d,0],[Math.PI/2+1+Q,.0024,'groove'],[Math.PI/2+1+Q+d,0]);
  else profile.push([Math.PI/2+1+Q,0]);
  profile.push([Math.PI/2+1+Math.PI/2,0]);
  let sideUv=false;const cuts=[];
  for(const [phi,inset,tag] of profile){
    const row=[];
    for(let i=0;i<n;i++){
      const p=ring(i,phi,inset+(tag==='pull'?wrinkle*.9*pull(i)*w[i]:0));
      if(tag==='groove'&&!sideUv){
        // Panel change: cap UVs end here, side UVs start (same point, welded normals).
        const a=vert(p,capUV(p));row.push(a);
      }else row.push(vert(p,(sideUv||!seam)?sideUV(i,p):capUV(p)));
    }
    if(sideUv||!seam)cuts.push([row[0],per]);
    pushRow(row);
    if(tag==='groove'&&!sideUv){
      sideUv=true;const dup=row.map((k,i)=>vert([pos[k*3],pos[k*3+1],pos[k*3+2]],sideUV(i,[0,pos[k*3+1]]),k));
      rows[rows.length-1]=dup;cuts.push([dup[0],per]);
    }
  }

  if(bottom){
    const yb=y0,sb=shear(yb);
    for(const s of [.7,.35]){
      const row=[];
      for(let i=0;i<n;i++){const q=[pts[i][0]-nor[i][0]*r,pts[i][1]-nor[i][1]*r],x=C[0]+(q[0]-C[0])*s+sb[0],z=C[1]+(q[1]-C[1])*s+sb[1];row.push(vert([x,yb,z],[x,z]));}
      pushRow(row);
    }
    const c=vert([C[0]+sb[0],yb,C[1]+sb[1]],[C[0],C[1]]),last=rows[rows.length-1];
    for(let i=0;i<n;i++)idx.push(last[i],c,last[(i+1)%n]);
  }
  // Orientation: the triangle fan around the top must face up.
  {
    const t=idx.slice(0,3).map(k=>[pos[k*3],pos[k*3+1],pos[k*3+2]]);
    const ux=t[1][0]-t[0][0],uz=t[1][2]-t[0][2],vx=t[2][0]-t[0][0],vz=t[2][2]-t[0][2];
    const up=uz*vx-ux*vz;
    if(up<0)for(let i=0;i<idx.length;i+=3){const k=idx[i+1];idx[i+1]=idx[i+2];idx[i+2]=k;}
  }
  // Welded, area-weighted smooth normals.
  const N=new Float32Array(pos.length);
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;
    const ux=pos[b]-pos[a],uy=pos[b+1]-pos[a+1],uz=pos[b+2]-pos[a+2],vx=pos[c]-pos[a],vy=pos[c+1]-pos[a+1],vz=pos[c+2]-pos[a+2];
    const fx=uy*vz-uz*vy,fy=uz*vx-ux*vz,fz=ux*vy-uy*vx;
    for(const k of [idx[i],idx[i+1],idx[i+2]]){const o=weld[k]*3;N[o]+=fx;N[o+1]+=fy;N[o+2]+=fz;}
  }
  for(let k=0;k<weld.length;k++){const o=weld[k]*3,l=Math.hypot(N[o],N[o+1],N[o+2])||1;N[k*3]=N[o]/l;N[k*3+1]=N[o+1]/l;N[k*3+2]=N[o+2]/l;}
  for(let k=0;k<weld.length;k++)if(weld[k]!==k){const o=weld[k]*3;N[k*3]=N[o];N[k*3+1]=N[o+1];N[k*3+2]=N[o+2];}
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.userData.cuts=cuts;g.setIndex(idx);return g;
}


// Duplicate only the closing edge of the unrolled band. When a project has
// per-vertex lighting, call this after that data is attached to the welded mesh.
export function finishBands(T,g){
  if(!g.userData.cuts)return g;
  const {uv,position}=g.attributes,idx=g.index.array;
  const map=new Map(g.userData.cuts),extra=[],copies=new Map();
  for(let f=0;f<idx.length;f+=3){
    const high=Math.max(uv.getX(idx[f]),uv.getX(idx[f+1]),uv.getX(idx[f+2]));
    for(let k=f;k<f+3;k++){
      const i=idx[k],len=map.get(i);
      if(!len||high<len*.8)continue;
      if(!copies.has(i)){copies.set(i,position.count+extra.length);extra.push([i,len]);}
      idx[k]=copies.get(i);
    }
  }
  for(const [key,attr] of Object.entries(g.attributes)){
    const n=attr.itemSize,bytes=new attr.array.constructor((position.count+extra.length)*n);
    bytes.set(attr.array);
    extra.forEach(([i,len],j)=>{
      const offset=(position.count+j)*n;
      bytes.set(attr.array.subarray(i*n,i*n+n),offset);
      if(key==='uv')bytes[offset]=len;
    });
    g.setAttribute(key,new T.BufferAttribute(bytes,n,attr.normalized));
  }
  g.userData.weldedCount=position.count;
  delete g.userData.cuts;
  return g;
}

function standardArmchair(){
  const oval=(a,b)=>Array.from({length:32},(_,i)=>[a*Math.cos(i*Math.PI/16),b*Math.sin(i*Math.PI/16)]);
  const arc=Array.from({length:49},(_,i)=>[.45*Math.cos((i-24)*.049),.45*Math.sin((i-24)*.049)]);
  return {seat:oval(.38,.36),base:oval(.36,.34),arc};
}

// Place a double cushion and rolled back on each measured seat outline.
// The outer arc runs from one end of the back to the other, excluding end caps.
export function armchairParts(T,entries=[standardArmchair()],{deferBands=false}={}){
  const chairs=new Builder(T),frame=new Builder(T);
  const smooth=(p,count)=>new T.CatmullRomCurve3(p.map(([x,z])=>new T.Vector3(x,0,z)),true,'centripetal').getSpacedPoints(count).slice(0,count).map(v=>[v.x,v.z]);

  for(const {seat,base,arc,frameBack:entriesBack} of entries){
    const poly=seat,back=entriesBack??arc;
    const cx=poly.reduce((s,p)=>s+p[0],0)/poly.length,cz=poly.reduce((s,p)=>s+p[1],0)/poly.length;
    const yaw=Math.atan2(back.reduce((s,p)=>s+p[1]-cz,0),back.reduce((s,p)=>s+p[0]-cx,0));
    const local=(u,y,v)=>new T.Vector3(cx+u*Math.cos(yaw)-v*Math.sin(yaw),y,cz+v*Math.cos(yaw)+u*Math.sin(yaw));
    const tube=points=>frame.add(new T.TubeGeometry(new T.CatmullRomCurve3(points),18,.015,12,false));
    for(const hand of [-1,1]){
      const foot=(x,y,z)=>local(x,y,z*hand);
      tube([foot(-.292,.012,.29),foot(-.24,.238,.243),foot(-.21,.268,.209)]);
      tube([foot(.34,.012,.29),foot(.298,.196,.253),foot(.305,.264,.239),
        foot(.33,.365,.238),foot(.33,.482,.238),foot(.316,.65,.225),foot(.307,.723,.214)]);
      tube([foot(-.24,.226,.237),foot(.035,.222,.237),foot(.276,.227,.237),foot(.305,.242,.241)]);
      for(const x of [-.292,.34]){
        const p=foot(x,.009,.29);
        frame.add(new T.CylinderGeometry(.016,.016,.018,16).translate(p.x,p.y,p.z));
      }
    }

    // Two round cushions stacked, nearly the same thickness, the lower one
    // a little smaller, with a deep shadowed joint between them.
    chairs.add(slab(T,{outline:smooth(base,40),y0:.235,y1:.345,r:.034,bulge:.006,seed:50,bottom:true,seam:false,bottomSeam:false}));
    chairs.add(slab(T,{outline:smooth(seat,48),y0:.345,y1:.48,r:.048,crown:.02,sag:.008,bulge:.009,wrinkle:.004,seed:51}));
    // Back roll: circle fitted to the outer arc of the exported back, band 9 cm thick.
    if(arc.length<3)throw Error("Incomplete back arc");
    let sx=0,sz=0;for(const [x,z] of arc){sx+=x;sz+=z;}sx/=arc.length;sz/=arc.length;
    // Algebraic circle fit (Kasa).
    let Suu=0,Svv=0,Suv=0,Suuu=0,Svvv=0,Suvv=0,Svuu=0;
    for(const [x,z] of arc){const u=x-sx,v=z-sz;Suu+=u*u;Svv+=v*v;Suv+=u*v;Suuu+=u*u*u;Svvv+=v*v*v;Suvv+=u*v*v;Svuu+=v*u*u;}
    const det=Suu*Svv-Suv*Suv,uc=((Suuu+Suvv)/2*Svv-(Svvv+Svuu)/2*Suv)/det,vc=((Svvv+Svuu)/2*Suu-(Suuu+Suvv)/2*Suv)/det;
    if(Math.abs(det)<1e-12)throw Error("Degenerate back arc");
    const cxx=sx+uc,czz=sz+vc,R=Math.sqrt(uc*uc+vc*vc+(Suu+Svv)/arc.length),t=.105;
    // Unwrapped sweep of the arc, made increasing.
    const angles=arc.map(([x,z])=>Math.atan2(z-czz,x-cxx));
    let a0=angles[0],a1=a0;
    for(let k=1;k<angles.length;k++){let d=angles[k]-angles[k-1];while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;a1+=d;}
    if(a1<a0)[a0,a1]=[a1,a0];
    const outline=[],N=22,Rm=R-t/2;
    for(let k=0;k<=N;k++){const a=a0+(a1-a0)*k/N;outline.push([cxx+R*Math.cos(a),czz+R*Math.sin(a)]);}
    for(let k=1;k<6;k++){const e=[cxx+Rm*Math.cos(a1),czz+Rm*Math.sin(a1)];outline.push([e[0]+t/2*Math.cos(a1+Math.PI*k/6),e[1]+t/2*Math.sin(a1+Math.PI*k/6)]);}
    for(let k=N;k>=0;k--){const a=a0+(a1-a0)*k/N;outline.push([cxx+(R-t)*Math.cos(a),czz+(R-t)*Math.sin(a)]);}
    for(let k=1;k<6;k++){const e=[cxx+Rm*Math.cos(a0),czz+Rm*Math.sin(a0)];outline.push([e[0]+t/2*Math.cos(a0+Math.PI+Math.PI*k/6),e[1]+t/2*Math.sin(a0+Math.PI+Math.PI*k/6)]);}
    chairs.add(slab(T,{outline,y0:.63,y1:.895,r:.048,bulge:.012,wrinkle:.003,seed:52,flatCap:true,bottom:false,bottomSeam:true}));
  }
  const cloth=chairs.build();
  return [deferBands?cloth:finishBands(T,cloth),frame.build()];
}
export function leafJacquard(T,{size=1024,leaves=64,seed=7}={}){
  const c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d');
  g.fillStyle='rgb(118,118,118)';g.fillRect(0,0,size,size);
  let r=seed;const rnd=()=>{r=(r*16807)%2147483647;return r/2147483647;};
  const lw=size/115;g.lineCap=g.lineJoin='round';
  const tiled=(x,y,draw)=>{for(const dx of [-size,0,size])for(const dy of [-size,0,size]){g.save();g.translate(x+dx,y+dy);draw();g.restore();}};
  const leaf=(x,y,a,l,w,tone)=>tiled(x,y,()=>{
    g.rotate(a);
    g.beginPath();g.moveTo(-l/2,0);g.bezierCurveTo(-l/4,-w,l/4,-w*.9,l/2,0);g.bezierCurveTo(l/4,w*.9,-l/4,w,-l/2,0);
    g.fillStyle='rgb(126,126,126)';g.fill();
    g.strokeStyle=`rgb(${tone},${tone},${tone})`;g.lineWidth=lw;g.stroke();
    g.lineWidth=lw*.7;g.beginPath();g.moveTo(-l/2-l*.12,w*.15);g.quadraticCurveTo(0,-w*.12,l/2*.8,0);g.stroke();
    for(const t of [-.2,.1]){g.beginPath();g.moveTo(l*t,0);g.lineTo(l*t+l*.16,-w*.62);g.stroke();g.beginPath();g.moveTo(l*t,0);g.lineTo(l*t+l*.16,w*.62);g.stroke();}
  });
  // Fine scrolling tendrils between the leaves, like the render's dense ground.
  const tendril=(x,y,a,l,tone)=>tiled(x,y,()=>{
    g.rotate(a);g.strokeStyle=`rgb(${tone},${tone},${tone})`;g.lineWidth=lw*.6;
    g.beginPath();g.moveTo(0,0);g.bezierCurveTo(l*.4,-l*.35,l*.8,l*.3,l*.55,l*.05);g.stroke();
  });
  // Leaves on a jittered grid (an even, all-over repeat like a woven jacquard, no clumps
  // that read as stains from a few metres), tendrils in the gaps.
  const n=Math.round(Math.sqrt(leaves)),cell=size/n;
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)tendril((i+.5+.6*(rnd()-.5))*cell,(j+.5+.6*(rnd()-.5))*cell,rnd()*Math.PI*2,cell*(.45+.25*rnd()),150+Math.round(rnd()*20));
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const l=cell*(.95+.3*rnd()),w=l*(.24+.08*rnd());
    leaf((i+(j%2)*.5+.3*(rnd()-.5))*cell,(j+.3*(rnd()-.5))*cell,rnd()*Math.PI*2,l,w,182+Math.round(rnd()*28));
  }
  const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;t.colorSpace=T.NoColorSpace;
  return t;
}

// Height in local metres before placement. Use derivatives so the seam fades at distance.
export function upholsterySeams(type){
  if(type!=='chairs'&&type!=='dining')throw Error('Unknown upholstery profile');
  const arm=type==='chairs';
  const [a,b,c]=arm?[.466,.881,.644]:[.458,.791,.641];
  return `{
    float yC=vClothHeight;
    float distC=min(abs(yC-${a}),min(abs(yC-${b}),abs(yC-${c})));
    float px=max(.0004,fwidth(yC));
    float stitch=(1.-smoothstep(.00052,.00099+px,distC))*.0014/(.0014+px);
    float rim=(1.-smoothstep(.00058,.0012+px,abs(distC-.0021)))*.0018/(.0018+px);
    diffuseColor.rgb*=1.-stitch*.46+rim*.18;
    ${arm?'diffuseColor.rgb*=1.-.52*exp(-abs(yC-.345)/.015);':''}
  }`;
}
export function sew(shader,type){
  shader.vertexShader='varying float vClothHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvClothHeight=position.y;');
  shader.fragmentShader='varying float vClothHeight;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+upholsterySeams(type));
}

// Browser-ready catalogue item. Supply your own tileable fabric or use the
// tonal woven motif. The project owns its colours, placement and lights.
export function upholsteredSeat(T,{kind='chair',color='#918477',metal='#50473f',
    weave=null,relief=null,pattern=leafJacquard(T),repeat=.185}={}){
  if(!['chair','armchair'].includes(kind))throw Error('Unknown seat type');
  const arm=kind==='armchair';
  const [shell,frame]=arm?armchairParts(T):diningParts(T,[[0,0,-1]]);
  const cloth=new T.MeshPhysicalMaterial({color,map:weave,normalMap:relief,
    normalScale:new T.Vector2(.24,.24),vertexColors:true,roughness:.96,
    sheen:.13,sheenColor:'#e8dfd0',sheenRoughness:.9,side:T.DoubleSide});
  cloth.customProgramCacheKey=()=>kind+'-woven-'+Boolean(pattern);
  cloth.onBeforeCompile=shader=>{
    sew(shader,arm?'chairs':'dining');
    if(!pattern)return;
    shader.uniforms.seatMotif={value:pattern};
    shader.uniforms.seatRepeat={value:repeat};
    shader.vertexShader='varying vec2 seatUv;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nseatUv=uv;');
    shader.fragmentShader='varying vec2 seatUv;uniform sampler2D seatMotif;uniform float seatRepeat;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
      diffuseColor.rgb*=1.+${arm?'.49':'.41'}*(texture2D(seatMotif,seatUv/seatRepeat).r-.5);`);
  };
  const group=new T.Group();
  group.add(new T.Mesh(shell,cloth),new T.Mesh(frame,new T.MeshStandardMaterial({color:metal,metalness:.39,roughness:.32})));
  for(const part of group.children)part.castShadow=part.receiveShadow=true;
  return group;
}
