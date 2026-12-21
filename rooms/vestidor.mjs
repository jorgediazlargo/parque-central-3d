// Room module: vestidor. Owned by this room's builder; see rooms.mjs for ctx.
// Use ctx.THREE (never a second copy of three), ctx.group for new objects, and keep
// edits inside this room's zone (scripts/rooms/vestidor.json).
//
// Render 6: glazed oak wardrobes lit from above by the LED strip under each shelf.
// - Shoes: real pairs (zapatos.glb) instead of the exported blocks; see addShoes().
// - Hanging and folded clothes: pattern pieces from prendas.mjs, batched by fabric.
//   Vertex colour combines local occlusion, neighbours and LED light.
// - Wardrobe interiors: warm gradient down from each strip, darker shelf undersides,
//   contact lines, and the clothes' shadow on the back panel and the drawer tops.
// - Glass doors: bronze tint; the sharp reflection of the other glazed fronts (warm
//   interiors, LED lines, frames) is traced in the shader with Fresnel per face.
// - Frames, rails and handles in satin champagne bronze.
// - Contact shadow on the floor along the wardrobe bases.

// Proyecto de ejecución (scripts/proyecto.py): every wardrobe's rails and clothes
// shelves come from house.json (wardrobes.rails, wardrobes.stacks); garments hang in all
// of them, also behind the oak doors of the other rooms (seen when a front opens).
// Glazed modules (A1-A3, proyecto.py glass_module, G07): top shelf at 1,84, accessory
// tray to 0,90; their light is the vertical sensor strips up both module sides, so the
// light falloff from the shelf (STRIP_Y, TOP_STRIP_Y) is only a soft shading.
// Measures, colours and sets: datos/suite-vestidor.json (parametros; the glb URLs are its objetos),
// imported as a JSON module (fetched with this module while the house loads).
import VESTIDOR from '../datos/suite-vestidor.json?v=380c0f3a80' with {type:'json'};
import {material} from '../motor/construir.mjs?v=0d6cf5af10';
import {railGarments,folded,hangerY,HANG} from './prendas.mjs?v=7356a1d181';
import {finishShoes} from './calzado.mjs?v=4dfa64c0f2';
const DATOS=VESTIDOR.parametros['rooms/vestidor.mjs'];
const {STRIP_Y,TOP_STRIP_Y,SHELF_Y,HANG_Y}=DATOS;
// Render 6 palette (sRGB).
const COLORS=DATOS.COLORS;
const STACK_COLORS=DATOS.STACK_COLORS;
const ZONE=DATOS.ZONE;
// Floor contact strips: centre line on the wardrobe base, [from, to], outward normal.
const BASES=DATOS.BASES;

// Keep contiguous rails and their folded stacks together, but never span
// the whole house. A1 and A2 meet at right angles, A3 has two separate
// runs and A4 includes a double rail. Work in metres on the G07–09 axes.
export function wardrobeRuns({rails,stacks}){
  const indices=new Map(),runs=[];
  const parts=[...rails,...stacks].map(bay=>({
    bay,axis:bay.axis,out:bay.out.join(','),
    depth:bay.at??(bay.depth[0]+bay.depth[1])/2,
    span:bay.span??bay.along
  })).sort((a,b)=>a.span[0]-b.span[0]);
  for(const p of parts){
    let run=runs.find(r=>r.axis===p.axis&&r.out===p.out&&Math.abs(r.depth-p.depth)<.20&&p.span[0]-r.end<.15);
    if(!run){
      run={id:runs.length,axis:p.axis,out:p.out,depth:p.depth,end:p.span[1]};
      runs.push(run);
    }
    run.end=Math.max(run.end,p.span[1]);
    indices.set(p.bay,run.id);
  }
  return indices;
}

export async function apply(ctx){
  const {THREE,group}=ctx;
  const W=ctx.data.wardrobes||{rails:[],stacks:[],glass:[]};
  // Rails: fixed coordinate, [from, to] along the rail, outward normal, height, garments.
  const SHELVES=W.stacks;
  const INTERIORS=W.glass.map(g=>g.box);
  // Match the emitter assignment on either side of the vanity boundary.
  const stripPower={value:new THREE.Vector2(1,1)};
  group.userData.setWardrobePower=(wardrobe,vanity)=>stripPower.value.set(wardrobe,vanity);

  let seed=20261015;
  const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
  const V=(x,y,z)=>new THREE.Vector3(x,y,z);
  const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};

  const HANGER_H=.012,HANGER_D=.008;
  const hanger=W=>{
    const P=[-1,-.66,-.33,0,.33,.66,1].map(u=>V(u*(W-.012),hangerY(u*(W-.012),W),0));
    const curve=new THREE.CatmullRomCurve3(P),S=curve.getSpacedPoints(10);
    const pos=[],idx=[],cols=6;
    S.forEach((p,j)=>{
      const t=j/10,e=Math.abs(t*2-1),k=Math.min(1,(1-e)*12+.4),Tn=(j<10?S[j+1].clone().sub(p):p.clone().sub(S[j-1])).normalize();
      const a1=new THREE.Vector3().crossVectors(Tn,V(0,0,1)).normalize();
      for(let i=0;i<cols;i++){const f=i/cols*Math.PI*2;const q=p.clone().addScaledVector(a1,HANGER_H*(1-.2*e)*k*Math.cos(f)).add(V(0,0,HANGER_D*k*Math.sin(f)));pos.push(q.x,q.y,q.z);}
    });
    for(let j=0;j<10;j++)for(let i=0;i<cols;i++){const a=j*cols+i,b=j*cols+(i+1)%cols,c=(j+1)*cols+(i+1)%cols,d=(j+1)*cols+i;idx.push(a,b,d,b,c,d);}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;
  };
  // Hook over the rail, drawn in the plane across the rail (s = outward, y up): a neck
  // from the hanger to the rail, then the loop round the 14 mm rail.
  const hookCurve=new THREE.CatmullRomCurve3([[0,-HANG+HANGER_H*.5],[0,-.050],[0,-.026],[.006,-.015],[.0108,-.004],[.0092,.0065],[.003,.011],[-.004,.0106],[-.0096,.005],[-.0108,-.003],[-.0085,-.0095]].map(([s,y])=>V(0,y,s)));
  const hookGeo=new THREE.TubeGeometry(hookCurve,11,.0022,4,false);

  // --- Materials --------------------------------------------------------------------
  // One material per fabric: colour, overlap shade and LED light live in vertex colours.
  const clothMat=kind=>{
    const m=ctx.cloneMaterial(ctx.mats[kind]);
    m.color.set('#ffffff');m.vertexColors=true;
    // Reuse the already loaded 27 cm linen and 33 cm loop textures. Their
    // normal strength is lower here than on heavy upholstered furniture.
    m.normalScale.multiplyScalar(.52);
    m.sheen=.16;m.roughness=kind==='fabric'?.94:.85;
    // Keep the house shader's filtered weave. Add a finer rib to knitwear.
    if(kind==='fabric'){
      const prior=m.onBeforeCompile,key=m.customProgramCacheKey();
      m.onBeforeCompile=(shader,r)=>{
        prior.call(m,shader,r);
        shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          float rib=vUv.x*1160.0;
          diffuseColor.rgb*=.965+.075*cos(rib)*(1.0-smoothstep(.8,3.0,fwidth(rib)));
        `);
      };
      m.customProgramCacheKey=()=>key+'|vestidor-knit';
    }
    return m;
  };
  const cloth={linen:clothMat('linen'),fabric:clothMat('fabric')};
  const runs=wardrobeRuns(W),batches=new Map();
  function batch(bay,kind,g){
    const key=kind+' '+runs.get(bay);
    if(!batches.has(key))batches.set(key,{m:cloth[kind],geos:[]});
    batches.get(key).geos.push(g);
  }
  const woodMat=material(DATOS.PERCHAS.madera,{THREE});
  const brass=material(DATOS.PERCHAS.gancho,{THREE});
  const woodGeos=[],brassGeos=[];
  const up=V(0,1,0);

  // Vertex colours: linear colour x local shade x neighbours x LED light from the strip
  // at the wardrobe front (bright shoulders turned to it, darker hems and backs).
  const paint=(g,color,{front=null,first=true,last=true,centre,out,stripY=STRIP_Y})=>{
    const lin=new THREE.Color(COLORS[color]),p=g.getAttribute('position'),n=g.getAttribute('normal'),a=g.getAttribute('ao');
    const col=new Float32Array(p.count*3),ledDir=out.clone().multiplyScalar(.6).add(V(0,.8,0)).normalize();
    for(let i=0;i<p.count;i++){
      let s=a?a.getX(i):1;
      if(front){
        const nf=n.getX(i)*front.x+n.getZ(i)*front.z;
        if(nf>0&&!last)s*=1-.52*nf;
        if(nf<0&&!first)s*=1+.48*nf;
      }
      const depth=((p.getX(i)-centre.x)*out.x+(p.getZ(i)-centre.z)*out.z)/.22;
      s*=.80+.20*Math.min(1,Math.max(0,depth*.5+.5));
      const lf=Math.exp(-Math.max(0,stripY-p.getY(i))/.42);
      const fac=Math.min(1,Math.max(0,.5+.5*(n.getX(i)*ledDir.x+n.getY(i)*ledDir.y+n.getZ(i)*ledDir.z)));
      s*=.62+.62*lf*(.45+.55*fac);
      col[i*3]=lin.r*s;col[i*3+1]=lin.g*s;col[i*3+2]=lin.b*s;
    }
    g.setAttribute('color',new THREE.BufferAttribute(col,3));
  };

  // --- Hang them -------------------------------------------------------------------
  for(const {bay,k,color,g,spec,scale,basis,front,c,out} of railGarments(THREE,W.rails,DATOS,rnd)){
    paint(g,color,{front,first:k===0,last:k===bay.n-1,centre:c,out,stripY:bay.y+.07});
    batch(bay,spec.fabric,g);
    const h=hanger(spec.W);h.scale(scale,1,1).applyMatrix4(basis);woodGeos.push(h);
    const hb=new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up,out),up,out).setPosition(c);
    const hk=hookGeo.clone();hk.applyMatrix4(hb);brassGeos.push(hk);
  }

  // --- Folded stacks on the upper shelves ------------------------------------------
  const shadowQuads={shelf:[],floor:[]};
  const quad=(list,centre,a,b)=>list.push([centre,a,b]);   // a, b: half extents (vectors)
  let ci=0;
  for(const s of SHELVES){
    const out=V(s.out[0],0,s.out[1]);
    const aw=s.along[1]-s.along[0],dw=Math.abs(s.depth[1]-s.depth[0]);
    const nStacks=aw>.54?2:1,gap=.03,sw=(aw-.02-gap*(nStacks-1))/nStacks;
    const dc=(s.depth[0]+s.depth[1])/2,sd=Math.min(.30,dw-.01);
    for(let k=0;k<nStacks;k++){
      const ac=s.along[0]+.01+sw/2+k*(sw+gap)+(rnd()-.5)*.01;
      const centre=s.axis==='z'?V(dc,s.y,ac):V(ac,s.y,dc);
      centre.addScaledVector(out,(dw-sd)/2-.004);
      const Z=out.clone(),X=new THREE.Vector3().crossVectors(up,Z);
      let y=s.y;const items=3+(rnd()<.5?1:0);
      for(let it=0;it<items;it++){
        const h=.030+rnd()*.010,w=sw*(.94+rnd()*.05),d=sd*(.93+rnd()*.06);
        const g=folded(THREE,w,d,h,rnd()*Math.PI*2);
        const yaw=(rnd()-.5)*.05,off=(rnd()-.5)*.012;
        const m=new THREE.Matrix4().makeBasis(X,up,Z).multiply(new THREE.Matrix4().makeRotationY(yaw));
        m.setPosition(centre.clone().addScaledVector(X,off).addScaledVector(Z,(rnd()-.5)*.01).setY(y));
        g.applyMatrix4(m);
        paint(g,STACK_COLORS[ci++%STACK_COLORS.length],{centre,out,stripY:Math.min(TOP_STRIP_Y,s.y+.32)});
        batch(s,'fabric',g);y+=h;
      }
      quad(shadowQuads.shelf,centre.clone().setY(s.y+.0012),X.clone().multiplyScalar(sw/2+.03),Z.clone().multiplyScalar(sd/2+.03));
    }
  }
  for(const b of BASES){
    const out=V(b.out[0],0,b.out[1]),mid=(b.span[0]+b.span[1])/2,half=(b.span[1]-b.span[0])/2+.05;
    const centre=b.axis==='z'?V(b.at,.0015,mid):V(mid,.0015,b.at);
    const along=b.axis==='z'?V(0,0,1):V(1,0,0);
    quad(shadowQuads.floor,centre,along.multiplyScalar(half),out.multiplyScalar(.13));
  }

  // Merge per material and run. Short indices are sufficient in most runs.
  const merge=(geos,names)=>{
    let nv=0,ni=0;for(const g of geos){nv+=g.getAttribute('position').count;ni+=g.index.count;}
    const arrays={},sizes={};
    for(const n of names){sizes[n]=geos[0].getAttribute(n).itemSize;arrays[n]=new Float32Array(nv*sizes[n]);}
    const idx=nv<65536?new Uint16Array(ni):new Uint32Array(ni);let ov=0,oi=0;
    for(const g of geos){
      for(const n of names)arrays[n].set(g.getAttribute(n).array,ov*sizes[n]);
      const ix=g.index;for(let i=0;i<ix.count;i++)idx[oi+i]=ix.getX(i)+ov;
      ov+=g.getAttribute('position').count;oi+=ix.count;g.dispose();
    }
    const m=new THREE.BufferGeometry();
    for(const n of names)m.setAttribute(n,new THREE.BufferAttribute(arrays[n],sizes[n]));
    m.setIndex(new THREE.BufferAttribute(idx,1));m.computeBoundingSphere();return m;
  };
  const add=(name,geo,mat,lit=true)=>{
    const o=new THREE.Mesh(geo,mat);o.name=name;o.castShadow=false;o.receiveShadow=lit;
    group.add(o);if(lit)ctx.lightRuntimeObject(o);return o;
  };
  for(const [key,{m,geos}] of batches)add('Vestidor ropa '+key,merge(geos,['position','normal','uv','color']),m);
  add('Vestidor perchas roble',merge(woodGeos,['position','normal']),woodMat);
  add('Vestidor ganchos laton',merge(brassGeos,['position','normal']),brass);
  hookGeo.dispose();

  // --- Contact shadows (multiplied over what is already drawn) ----------------------
  const falloff=(strength,plateau)=>{
    const N=64,data=new Uint8Array(N*N*4);
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const ex=Math.min(i+.5,N-i-.5)/(N/2),ey=Math.min(j+.5,N-j-.5)/(N/2);
      const v=1-strength*smooth(0,plateau,ex)*smooth(0,plateau,ey);
      data.set([v*255,v*255,v*255,255],(j*N+i)*4);
    }
    const t=new THREE.DataTexture(data,N,N);t.magFilter=t.minFilter=THREE.LinearFilter;t.needsUpdate=true;return t;
  };
  const multiply=map=>new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false,
    blending:THREE.CustomBlending,blendEquation:THREE.AddEquation,blendSrc:THREE.ZeroFactor,blendDst:THREE.SrcColorFactor,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  const quadsGeo=list=>{
    const pos=[],uv=[],idx=[];
    list.forEach(([c,a,b],k)=>{
      for(const [s,t] of [[-1,-1],[1,-1],[1,1],[-1,1]]){const p=c.clone().addScaledVector(a,s).addScaledVector(b,t);pos.push(p.x,p.y,p.z);uv.push((s+1)/2,(t+1)/2);}
      idx.push(k*4,k*4+1,k*4+2,k*4,k*4+2,k*4+3);
    });
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(idx);g.computeBoundingSphere();return g;
  };
  // No slope factor: seen edge-on it pushed the stack shade in front of the closed doors.
  const shelfShadow=multiply(falloff(.55,.55));shelfShadow.side=THREE.DoubleSide;shelfShadow.polygonOffsetFactor=0;
  const floorShadow=multiply(falloff(.55,.9));floorShadow.side=THREE.DoubleSide;
  add('Vestidor sombra zocalo',quadsGeo(shadowQuads.floor),floorShadow,false).userData.shadowOnly=true;

  // --- Wardrobe interiors: the strips light them from above -------------------------
  for(const piece of INTERIORS.length?ctx.splitExported({material:'wood',region:'shared',box:INTERIORS}):[]){
    const m=piece.material,prior=m.onBeforeCompile,key=m.customProgramCacheKey.call(m);
    m.onBeforeCompile=(shader,r)=>{
      prior.call(m,shader,r);
      shader.uniforms.stripPower=stripPower;
      shader.fragmentShader='uniform vec2 stripPower;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        {vec3 vp=houseWorld,vn=normalize(houseNormal);
        float upper=step(${(SHELF_Y-.01).toFixed(3)},vp.y),hang=smoothstep(${(HANG_Y-.02).toFixed(3)},${HANG_Y.toFixed(3)},vp.y)*(1.0-upper),inside=max(hang,upper);
        float L=upper>.5?exp(-max(0.0,${TOP_STRIP_Y.toFixed(3)}-vp.y)/.20):exp(-max(0.0,${STRIP_Y.toFixed(3)}-vp.y)/.40);
        L*=mix(stripPower.x,stripPower.y,smoothstep(-2.61,-2.53,vp.z));
        float f=mix(.94,mix(.70,1.55,L),inside);
        f*=vn.y<-.5?.70:1.0;
        float vert=1.0-abs(vn.y);
        f*=1.0-vert*(.34*exp(-max(0.0,vp.y-${HANG_Y.toFixed(3)})/.035)*hang+.28*exp(-max(0.0,vp.y-${SHELF_Y.toFixed(3)})/.03)*upper);
        // The hanging clothes shade the back panel below their shoulders.
        vec3 vo=vp.x<1.0?vec3(1.0,0.0,0.0):(vp.x>4.0?vec3(-1.0,0.0,0.0):vec3(0.0,0.0,1.0));
        float backP=step(.8,dot(vn,vo))*hang*step(vp.y,1.80);
        f*=1.0-backP*.45*smoothstep(.80,.98,vp.y)*(1.0-smoothstep(1.58,1.71,vp.y));
        // ... and the top of the drawer unit below their hems.
        f*=1.0-.28*step(.5,vn.y)*hang*(1.0-smoothstep(${(HANG_Y+.03).toFixed(3)},${(HANG_Y+.13).toFixed(3)},vp.y));
        outgoingLight*=f*mix(vec3(1.0),vec3(1.06,.95,.80),L*inside);}
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey=()=>key+'|vestidor-interior7';
  }

  // --- Glass doors: bronze tint and the room reflected in them ----------------------
  // The room probe (128 px) only gives a soft wash, so the sharp part of the reflection
  // is traced here: the reflected ray is intersected with the three glazed fronts, which
  // show their warm interiors, the bright LED lines under the shelves and the door
  // frames. Physical Fresnel per face (4 % head on, more at grazing), so the far
  // wardrobe and its strips appear in the central one seen at an angle, and what is
  // behind each pane stays sharp, only tinted.
  const tint=new THREE.MeshBasicMaterial({color:new THREE.Color(.93,.875,.79),transparent:true,depthWrite:false,toneMapped:false,side:THREE.DoubleSide,
    blending:THREE.CustomBlending,blendEquation:THREE.AddEquation,blendSrc:THREE.ZeroFactor,blendDst:THREE.SrcColorFactor});
  const f3=v=>v.toFixed(3);
  const glassFns=`uniform vec2 stripPower;varying vec3 vestGlassW;varying vec3 vestGlassN;
    // A glazed front seen in reflection: along = coordinate along the front.
    float vestFront(float y,float along,float a0,float a1,float dw,float z){
      if(along<a0||along>a1||y<.103||y>2.194)return 0.0;
      float L=y>${f3(SHELF_Y)}?exp(-max(0.0,${f3(TOP_STRIP_Y)}-y)/.20):(y>${f3(HANG_Y)}?exp(-max(0.0,${f3(STRIP_Y)}-y)/.40):0.0);
      float power=mix(stripPower.x,stripPower.y,smoothstep(-2.61,-2.53,z));
      float g=.16+1.5*L*power;
      // Hanging clothes: darker, uneven vertical stripes.
      float cl=smoothstep(${f3(HANG_Y+.02)},${f3(HANG_Y+.08)},y)*(1.0-smoothstep(1.76,1.82,y));
      g*=1.0-cl*(.35+.25*sin(along*61.0)*sin(along*23.0+1.3));
      // Vertical LED strips up both sides of each two-leaf module.
      float um=mod(along-a0,2.0*dw);
      float led=(smoothstep(.02,.006,abs(um-.025))+smoothstep(.02,.006,abs(2.0*dw-um-.025)))*step(.15,y)*step(y,2.15);
      // Door frames (dark bronze) at every door edge, top and bottom.
      float u=mod(along-a0,dw),fr=min(min(u,dw-u),min(y-.103,2.194-y));
      float frame=smoothstep(.014,.024,fr);
      return (g*frame+.22*(1.0-frame))+9.0*led*frame*power;
    }
    vec3 vestReflect(vec3 P,vec3 R){
      float best=1e3,val=0.0,t;vec3 H;
      t=(${f3(.723)}-P.x)/R.x;if(R.x<-.01&&t>.05&&t<best){H=P+R*t;float v=vestFront(H.y,H.z,-5.433,-1.993,.43,H.z);if(v>0.0){best=t;val=v;}}
      t=(${f3(-5.060)}-P.z)/R.z;if(R.z<-.01&&t>.05&&t<best){H=P+R*t;float v=vestFront(H.y,H.x,1.623,3.584,.4902,H.z);if(v>0.0){best=t;val=v;}}
      t=(${f3(4.334)}-P.x)/R.x;if(R.x>.01&&t>.05&&t<best){H=P+R*t;float v=vestFront(H.y,H.z,-2.730,-1.990,.37,H.z);if(v>0.0){best=t;val=v;}}
      // Nothing glazed in that direction: the room's plaster, lit like the glass itself.
      return best<1e3?vec3(1.0,.80,.58)*val:vec3(.50,.46,.41);
    }
`;
  for(const piece of ctx.splitExported({material:'glass',region:'shared',box:ZONE})){
    const m=piece.material,prior=m.onBeforeCompile,key=m.customProgramCacheKey.call(m);
    m.opacity=.04;m.color.set('#5c4733');
    m.onBeforeCompile=(shader,r)=>{
      prior.call(m,shader,r);
      shader.vertexShader='varying vec3 vestGlassW;varying vec3 vestGlassN;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvestGlassW=(modelMatrix*vec4(transformed,1.0)).xyz;vestGlassN=normalize(mat3(modelMatrix)*objectNormal);');
      const before=shader.fragmentShader;
      shader.uniforms.stripPower=stripPower;
      shader.fragmentShader=glassFns+shader.fragmentShader.replace('totalSpecular*.6',
        `totalSpecular*.40+vestRefl`).replace('{float glassNV=',`
        vec3 vestV=normalize(vestGlassW-cameraPosition),vestN=normalize(vestGlassN);
        if(dot(vestN,vestV)>0.0)vestN=-vestN;
        float vestF=.04+.96*pow(1.0-saturate(-dot(vestN,vestV)),5.0);
        // Radiance unit: a lit surface at this spot (the baked irradiance).
        float vestE=max(dot(iblIrradiance,vec3(.2126,.7152,.0722))*RECIPROCAL_PI,.02);
        vec3 vestRefl=vestReflect(vestGlassW,reflect(vestV,vestN))*vestF*vestE;
        {float glassNV=`);
      if(before.indexOf('totalSpecular*.6')<0||before.indexOf('{float glassNV=')<0)console.warn('[rooms/vestidor] glass shader hook not found');
    };
    m.customProgramCacheKey=()=>key+'|vestidor-glass7';
    const t=new THREE.Mesh(piece.geometry,tint);t.name='Vestidor vidrio bronce';t.castShadow=false;group.add(t);
    if(piece.geometry.hasAttribute('frontId'))piece.userData.frontTint=tint;
  }

  // --- Door frames, rails and handles: satin champagne bronze -----------------------
  // The render's frames catch the light along their edges; the dark brown flat finish
  // read as painted wood. A satin metal takes the room probe's reflections.
  for(const piece of ctx.splitExported({material:'bronze',region:'shared',box:ZONE})){
    const m=piece.material;m.color.set('#a3815a');m.metalness=.75;m.roughness=.28;m.needsUpdate=true;
  }
  // --- Shoes (19/11/2026) -------------------------------------------------------------
  await addShoes(ctx,THREE,group,rnd,shadowQuads.shelf);
  add('Vestidor sombra baldas',quadsGeo(shadowQuads.shelf),shelfShadow,false).userData.shadowOnly=true;
}

// Real shoes in the shoe rows: loafers, sneakers with laces, Chelsea boots and pumps
// (assets/rooms/vestidor/zapatos.glb, from scripts/garments_blender.py through
// scripts/zapatos_glb.py; ambient occlusion in COLOR_0). scripts/proyecto.py shoes()
// exports each shoe as a 4 cm wide beveled block (in the bake): they are found by size
// (findShoeRows), removed by index (the lightmap UVs stay aligned) and replaced, row by
// row, by pairs toes out toward the nearest front. One InstancedMesh per part and area
// (vestidor / other wardrobes), coloured per instance.
const ZAPATOS_URL=VESTIDOR.objetos.find(o=>o.id==='glb-zapatos').url;
export const modelURLs=[ZAPATOS_URL];
const SHOE_ZONE=ZONE;   // 'v' (the vestidor's own batches) inside it, 'x' (other wardrobes) outside
export async function addShoes(ctx,THREE,group,rnd,contacts){
  const gltf=await ctx.loadModel(ZAPATOS_URL),lib={};
  gltf.scene.traverse(o=>{
    if(!o.isMesh)return;
    const root=o.parent,part=o.name.startsWith(root.name+'_')?o.name.slice(root.name.length+1):o.name;
    // The lace mesh has its own rotation and offset in the glTF. Bake
    // these before mirroring or instancing, or it ends up under the heel.
    const piece=o.clone(false);
    piece.updateMatrix();
    piece.geometry=o.geometry.clone().applyMatrix4(piece.matrix);
    (lib[root.name]??={})[part]=piece;
  });
  // Ambient occlusion softened (the probes already darken the wardrobe), as rgb.
  for(const piece of Object.values(lib))for(const m of Object.values(piece)){
    const c=m.geometry.getAttribute('color');if(!c)continue;
    const a=new Float32Array(c.count*3);
    for(let i=0;i<c.count;i++){const v=1-.68*(1-Math.min(1,c.getX(i)));a[i*3]=a[i*3+1]=a[i*3+2]=v;}
    m.geometry.setAttribute('color',new THREE.BufferAttribute(a,3));
  }
  finishShoes(THREE,lib);
  // Right shoes: the left ones mirrored in their own geometry (a negative instance scale
  // would flip the winding).
  for(const n of ['loafer','sneaker','boot','pump']){
    const R={};
    for(const [part,m] of Object.entries(lib[n])){
      const g=m.geometry.clone();g.scale(-1,1,1);
      const a=g.index.array;for(let i=0;i<a.length;i+=3){const t=a[i+1];a[i+1]=a[i+2];a[i+2]=t;}
      const c=m.clone();c.geometry=g;c.name=m.name+'_R';R[part]=c;
    }
    lib[n+'_R']=R;
  }
  const P=o=>new THREE.MeshPhysicalMaterial({color:'#ffffff',...o});
  const fixed={lining:P({color:'#2a211b',roughness:.6,sheen:.4}),sole_leather:P({color:'#3b2516',roughness:.55,vertexColors:true}),
    sole_white:P({color:'#e9e5dc',roughness:.7,vertexColors:true}),sole_black:P({color:'#141111',roughness:.4}),
    laces:P({color:'#e9e5dc',roughness:.82})};
  const upper={loafer:P({vertexColors:true,roughness:.42,clearcoat:.35,clearcoatRoughness:.35,specularIntensity:.6}),
    pump:P({vertexColors:true,roughness:.32,clearcoat:.5,clearcoatRoughness:.2,specularIntensity:.7}),
    boot:P({vertexColors:true,roughness:.9,sheen:.6,sheenRoughness:.6,sheenColor:new THREE.Color('#ffffff')}),
    sneaker:P({vertexColors:true,roughness:.7,specularIntensity:.4})};
  for(const m of Object.values(upper)){
    m.side=THREE.DoubleSide;
    m.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\nif(!gl_FrontFacing)diffuseColor.rgb=vec3(.029,.019,.012);');
    };
    m.customProgramCacheKey=()=>'calzado-forro';
  }
  const inZone=p=>SHOE_ZONE.some(([a,b])=>p.x>=a[0]&&p.x<=b[0]&&p.z>=a[2]&&p.z<=b[2]);
  const batches=new Map();
  const put=(mesh,material,matrix,color,area)=>{
    const k=mesh.uuid+'|'+material.uuid+'|'+area;let b=batches.get(k);
    if(!b)batches.set(k,b={mesh,material,items:[]});b.items.push({matrix:matrix.clone(),color});
  };
  const up=new THREE.Vector3(0,1,0);
  const shoeBay=ctx.data.colliders.find(c=>c.name==='A6 Vestidor interior zapatero cuerpo')?.poly;
  const depth=shoeBay&&Math.max(...shoeBay.map(p=>p[1]))-Math.min(...shoeBay.map(p=>p[1]));
  const shoeRows=findShoeRows(ctx,THREE);
  let removed=0,pairs=0;
  if(shoeRows.boxes.length)removed=ctx.removeExported({material:['dark','clay','fabric','stone'],box:shoeRows.boxes});
  const TYPES=DATOS.ZAPATOS.tipos,COLORS=DATOS.ZAPATOS.colores;
  for(const row of shoeRows.rows){
    const n=Math.max(1,Math.floor((row.length+.02)/.215)),pitch=row.length/n;
    const shallow=shoeBay&&row.out.z===-1&&Math.abs(row.start.z-shoeBay[0][1]-.05)<.001;
    // G07 and G08: the actual bottom panel sits on a 100 mm plinth
    // and is 18 mm thick. Proxy blocks floated 5–18 mm above this face.
    const y=row.y<.15?.118:row.y;
    for(let i=0;i<n;i++){
      const type=TYPES[(pairs+i)%TYPES.length],col=new THREE.Color(COLORS[type][Math.floor((pairs+i)/TYPES.length)%3]);
      const centre=row.start.clone().addScaledVector(row.along,(i+.5)*pitch),area=inZone(centre)?'v':'x';
      const angle=THREE.MathUtils.degToRad(2+rnd()*3);
      // Measure the yawed sole before placing the pair. A6 is shallow:
      // leave room for the 12 mm back, and start behind the shelf lip.
      const p=lib[type].sole.geometry.attributes.position,cs=Math.cos(angle),sn=Math.sin(angle);
      let left=Infinity,right=-Infinity,front=-Infinity,rear=Infinity;
      for(let k=0;k<p.count;k++){
        const x=cs*p.getX(k)-sn*p.getZ(k),z=sn*p.getX(k)+cs*p.getZ(k);
        left=Math.min(left,x);right=Math.max(right,x);front=Math.max(front,z);rear=Math.min(rear,z);
      }
      const scale=Math.min(1,(pitch/2-.006)/(right-left),shallow?(depth-.045)/(front-rear):1);
      const lateral=new THREE.Vector3().crossVectors(up,row.out);
      for(const side of [-1,1]){
        const fwd=row.out.clone().applyAxisAngle(up,side*angle);
        const inset=shallow?.024+rnd()*.005:.043+rnd()*.018;
        const halfPitch=Math.min(pitch/4,(right-left)*scale/2+.006);
        const heel=centre.clone().setY(y).addScaledVector(lateral,side*(halfPitch+(left+right)*scale/2))
          .addScaledVector(row.out,.05-inset-front*scale);
        const X=new THREE.Vector3().crossVectors(up,fwd).normalize();
        const m=new THREE.Matrix4().makeBasis(X,up,fwd).scale(new THREE.Vector3(scale,scale,scale)).setPosition(heel);
        const shadow=heel.clone().addScaledVector(fwd,(front+rear)*scale/2).setY(y+.0006);
        contacts.push([shadow,X.clone().multiplyScalar((right-left)*scale*.71),fwd.clone().multiplyScalar((front-rear)*scale*.54)]);
        for(const [part,mesh] of Object.entries(lib[side>0?type+'_R':type])){
          if(part==='cloth')put(mesh,upper[type],m,col,area);
          else if(part==='laces')put(mesh,fixed.laces,m,null,area);
          else put(mesh,fixed[mesh.material?.name]||fixed.lining,m,null,area);
        }
      }
    }
    pairs+=n;
  }
  for(const {mesh,material,items} of batches.values()){
    const im=new THREE.InstancedMesh(mesh.geometry,material,items.length);
    im.name='Vestidor zapato '+mesh.name;im.castShadow=false;im.receiveShadow=true;
    items.forEach((it,i)=>{im.setMatrixAt(i,it.matrix);if(it.color)im.setColorAt(i,it.color);});
    im.instanceMatrix.needsUpdate=true;if(im.instanceColor)im.instanceColor.needsUpdate=true;
    im.computeBoundingSphere();group.add(im);ctx.lightRuntimeObject(im);
  }
  console.info(`[rooms/vestidor] ${pairs} pairs of shoes (${removed} exported shoe triangles out)`);
}

// Rows of the exported shoe blocks (proyecto.py shoes()): connected pieces of the dark,
// clay, fabric and stone meshes with a shoe block's size, grouped per shelf line and split
// where a module side breaks the row. A row's outward side is the nearest wardrobe front
// parallel to it (fronts in house.json), else the nearest rail's; rows with neither stay.
function findShoeRows(ctx,THREE){
  const comps=[];
  for(const mesh of ctx.staticMeshes){
    const ex=mesh.userData.exported;if(!ex||!['dark','clay','fabric','stone'].includes(ex.material))continue;
    const g=mesh.geometry,pos=g.getAttribute('position'),index=g.index;if(!pos)continue;
    const n=index?index.count:pos.count,ids=new Map(),parent=[],tri=new Int32Array(n);
    const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
    for(let i=0;i<n;i++){
      const v=index?index.getX(i):i;
      const k=Math.round(pos.getX(v)*2000)*1e10+Math.round(pos.getY(v)*2000)*1e5+Math.round(pos.getZ(v)*2000);
      let id=ids.get(k);if(id===undefined){id=parent.length;parent.push(id);ids.set(k,id);}tri[i]=id;
    }
    for(let i=0;i<n;i+=3){const a=find(tri[i]);for(const j of [1,2]){const b=find(tri[i+j]);if(b!==a)parent[b]=a;}}
    const boxes=new Map();
    for(let i=0;i<n;i++){
      const r=find(tri[i]),v=index?index.getX(i):i,x=pos.getX(v),y=pos.getY(v),z=pos.getZ(v);
      let b=boxes.get(r);if(!b)boxes.set(r,b=[x,y,z,x,y,z]);
      if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(z<b[2])b[2]=z;if(x>b[3])b[3]=x;if(y>b[4])b[4]=y;if(z>b[5])b[5]=z;
    }
    for(const b of boxes.values()){
      const sx=b[3]-b[0],sy=b[4]-b[1],sz=b[5]-b[2],a=Math.min(sx,sz),c=Math.max(sx,sz);
      if(a>.03&&a<.07&&c>.22&&c<.28&&sy>.06&&sy<.12)comps.push({b,longX:sx>sz});
    }
  }
  const groups=new Map();
  for(const c of comps){
    const lc=c.longX?(c.b[0]+c.b[3])/2:(c.b[2]+c.b[5])/2;
    const k=`${c.longX}|${Math.round(c.b[1]*100)}|${Math.round(lc*20)}`;
    (groups.get(k)||groups.set(k,[]).get(k)).push(c);
  }
  const fronts=ctx.data.fronts||[],rails=ctx.data.wardrobes?.rails||[];
  const rows=[],boxes=[];
  for(const list of groups.values()){
    const lx=list[0].longX,s0=lx?2:0,s1=lx?5:3,l0=lx?0:2,l1=lx?3:5;
    list.sort((p,q)=>p.b[s0]-q.b[s0]);
    const runs=[[list[0]]];
    for(let i=1;i<list.length;i++){if(list[i].b[s0]-list[i-1].b[s1]>.05)runs.push([]);runs[runs.length-1].push(list[i]);}
    for(const run of runs){
      const smin=Math.min(...run.map(c=>c.b[s0])),smax=Math.max(...run.map(c=>c.b[s1]));
      const lmin=Math.min(...run.map(c=>c.b[l0])),lmax=Math.max(...run.map(c=>c.b[l1])),y=Math.min(...run.map(c=>c.b[1]));
      const lc=(lmin+lmax)/2,sc=(smin+smax)/2;
      // Fronts parallel to the row (their out along the row's long axis), covering it.
      let best=null,bd=1.2;
      for(const f of fronts){
        const o=lx?f.out?.[0]:f.out?.[1];if(!f.edge||!f.pivot||!(Math.abs(o)>=.5))continue;
        const plane=lx?f.pivot[0]:f.pivot[1],s=lx?[f.pivot[1],f.edge[1]]:[f.pivot[0],f.edge[0]];
        if(sc<Math.min(...s)-.3||sc>Math.max(...s)+.3||f.y[0]>y+.05||f.y[1]<y)continue;
        const d=Math.abs(plane-lc);if(d<bd){bd=d;best=Math.sign(o);}
      }
      if(best===null)for(const r of rails){
        const o=lx?r.out[0]:r.out[1];if(!o)continue;
        const d=Math.hypot((lx?r.at:(r.span[0]+r.span[1])/2)-(lx?lc:sc),(lx?(r.span[0]+r.span[1])/2:r.at)-(lx?sc:lc));
        if(d<bd+.6){bd=d-.6;best=Math.sign(o);}
      }
      if(best===null)continue;
      const toe=best>0?lmax:lmin;
      rows.push({start:lx?new THREE.Vector3(toe,y,smin):new THREE.Vector3(smin,y,toe),along:lx?new THREE.Vector3(0,0,1):new THREE.Vector3(1,0,0),
        out:lx?new THREE.Vector3(best,0,0):new THREE.Vector3(0,0,best),length:smax-smin,y});
      for(const c of run)boxes.push([[c.b[0]-.002,c.b[1]-.002,c.b[2]-.002],[c.b[3]+.002,c.b[4]+.002,c.b[5]+.002]]);
    }
  }
  return {rows,boxes};
}
