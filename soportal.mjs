// Finishes over the exported shell. Original axes and floor datum stay put.
import {parapet,glassStart} from './celosias.mjs?v=675b08e880';
import * as T from './assets/three.module.js';
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';

const axes=[5.74196,10.64194], zAxis=-10.497, radius=.2, ceiling=2.47;
const floorY=-.01;
const columnDistance=p=>`min(length(${p}-vec2(${axes[0]},${zAxis})),length(${p}-vec2(${axes[1]},${zAxis})))`;
export const footShadow=`
  float footDist=max(0.,${columnDistance('houseWorld.xz')}-.21);
  float treeDist=max(0.,min(length(houseWorld.xz-vec2(4.85,-10.36))-.135,
    length(houseWorld.xz-vec2(13.84,-10.34))-.11));
  diffuseColor.rgb*=1.-.48*exp(-treeDist*24.);
  float edgeDist=max(0.,min(houseWorld.z+10.773,min(houseWorld.x-4.505,14.228-houseWorld.x)));
  diffuseColor.rgb*=(1.-.44*exp(-footDist*85.)-.24*exp(-footDist*13.))*(1.-.34*exp(-edgeDist*12.));`;

// Cut back the provisional full-width guard and its cap, keeping the
// existing collision perimeter and the rest of the shared glass batch.
function removeRail(mesh,floor){
  const [[left,edge],[right],,[,back],,,[,west]]=floor;
  const g=mesh.geometry,p=g.attributes.position,index=g.index?.array,keep=[];
  const total=index?.length??p.count;
  const cap=mesh.userData.exported.material==='dark';
  function railVertex(j){
    const x=p.getX(j),y=p.getY(j),z=p.getZ(j);
    return (cap?Math.abs(y-1.1175)<.018:Math.abs(y-.59)<.511)
      && x>=left-.021 && x<=right+.021 && z>=edge-.021
      && (z<edge+.021 || (x<left+.021&&z<west+.001) || (x>right-.021&&z<back+.001));
  }
  for(let i=0;i<total;i+=3){
    const ids=[i,i+1,i+2].map(j=>index?index[j]:j);
    if(!ids.every(railVertex))keep.push(...ids);
  }
  if(keep.length!==total)g.setIndex(keep);
}

function guard(floor){
  const [[,edge],[right],[,back]]=floor;
  const h=1.1-parapet-.04,y=1.1-h/2;
  return [
    new T.BoxGeometry(right-glassStart,h,.018).translate((right+glassStart)/2,y,edge),
    new T.BoxGeometry(.018,h,back-edge).translate(right,y,(back+edge)/2)
  ];
}

// Plaster, coping and porcelain share one draw. Dimensions follow the
// existing terrace footprint, including the two recesses and middle pier.
function surround(floor,doors){
  const [[left,edge],[right],,[east,eastZ],,,[west,westZ]]=floor;
  const parts=[],tile='#cfcdc8',grout='#e0ded8',render='#89745f',white='#ebeae6';
  function box(tint,w,h,d,x,y,z,angle=0){
    const g=new T.BoxGeometry(w,h,d).rotateY(angle).translate(x,y,z);
    const c=new T.Color(tint),n=g.attributes.position.count,rgb=new Float32Array(3*n);
    for(let i=0;i<n;i++)c.toArray(rgb,3*i);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    parts.push(g);
  }
  const skirt=.105;
  function wall(x0,z0,x1,z1,isGuard=false){
    // Endpoints are ordered with the terrace to the left in plan.
    const dx=x1-x0,dz=z1-z0,L=Math.hypot(dx,dz),angle=-Math.atan2(dz,dx);
    function strip(color,lo,hi,h,d,offset,y=floorY){
      const u=(lo+hi)/2;
      box(color,hi-lo,h,d,x0+(u*dx-offset*dz)/L,y+h/2,z0+(u*dz+offset*dx)/L,angle);
    }
    const face=isGuard?.094:.004;
    if(isGuard){
      strip(white,0,L,parapet-floorY-.014,.124,.032);
      strip('#e2e0db',0,L,.014,.128,.032,parapet-.014);
    }else strip(render,0,L,ceiling-floorY,.006,.001);
    strip(grout,0,L,skirt-.001,.01,face+.005);
    for(let u=0;u<L;u+=.889){
      strip(tile,u+.001,Math.min(u+.889,L)-.001,skirt,.012,face+.006);
    }
  }
  wall(left-.03,edge,right+.03,edge,true);
  wall(left,westZ,left,edge+.094,true);
  wall(right,edge+.094,right,eastZ,true);
  wall(right,eastZ,east-.004,eastZ);
  wall(east,eastZ,east,-8.77);
  wall(west,-8.74,west,westZ);
  wall(west+.004,westZ,left,westZ);
  wall(6.109,-8.74,west,-8.74);
  wall(7.797,-8.74,7.077,-8.74);
  wall(10.777,-8.77,10.642,-8.77);
  wall(10.642,-8.77,10.642,-8.95);
  wall(10.646,-8.95,10.158,-8.95);
  wall(10.162,-8.95,10.162,-8.74);
  wall(10.162,-8.74,10.047,-8.74);
  wall(east,-8.77,12.967,-8.77);

  // Continue the render above the three inset sliding door frames.
  for(const {frame:f} of doors){
    if(!f)continue;
    const front=f.a[0]>10?-8.774:-8.744,back=f.a[1]-.035;
    box(render,f.b[0]-f.a[0],ceiling-f.top,back-front,(f.a[0]+f.b[0])/2,
      (f.top+ceiling)/2,(back+front)/2);
  }

  for(const x of axes){
    // Short, flat cuts of the same tile, bedded on a polygonal mortar core.
    const n=16,step=2*Math.PI/n;
    for(let i=0;i<n;i++){
      const a=i*step;
      function piece(tint,r,d,gap,h){
        box(tint,2*r*Math.tan(step/2)-gap,h,d,x+(r-d/2)*Math.sin(a),
          floorY+h/2,zAxis+(r-d/2)*Math.cos(a),a);
      }
      piece(grout,.21,.019,0,skirt-.0008);
      piece(tile,.212,.009,.0023,skirt);
    }
    const start=edge+.094,len=zAxis-start-.17;
    box(white,.16,parapet-floorY,len,x,(floorY+parapet)/2,start+len/2);
    box(tile,.184,skirt,len,x,floorY+skirt/2,start+len/2);
  }
  return parts;
}

function matte(plaster){
  const mat=new T.MeshStandardMaterial({roughness:.9,vertexColors:true});
  mat.customProgramCacheKey=()=>'terraceRender';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.finishGrain={value:plaster};
    shader.fragmentShader='uniform sampler2D finishGrain; uniform float skyScale;\n'+shader.fragmentShader
      .replace('#include <lights_fragment_maps>','')
      .replace('#include <opaque_fragment>',`
        vec3 n=lpNormalW;
        vec2 st=abs(n.x)>.5?lpWorld.zy:lpWorld.xy;
        float grain=texture2D(finishGrain,st*1.72).g*1.9922-1.;
        float base=1.-.24*exp(-abs(lpWorld.y+.01)*28.);
        float cove=1.-.27*exp(-abs(lpWorld.y-2.47)*11.);
        float fill=1.05-.32*n.z+.19*n.x+.34*n.y;
        vec3 sky=vec3(1.,.98,.96)*skyScale*fill+vec3(1.,.76,.53)*fieldLight.r*.32;
        outgoingLight=(reflectedLight.directDiffuse+diffuseColor.rgb*sky)*base*cove*(1.+grain*.52);
        #include <opaque_fragment>`);
  };
  return mat;
}

function removeOriginal(staticMeshes,floor){
  for(const mesh of staticMeshes){
    const ex=mesh.userData.exported;
    if(ex?.region==='shared'&&ex.layer==='shared'&&['dark','glass'].includes(ex.material))removeRail(mesh,floor);
    if(ex?.material!=='wall'||ex.region!=='shared')continue;
    const g=mesh.geometry,p=g.attributes.position,index=g.index?.array,keep=[];
    const total=index?.length??p.count;
    for(let i=0;i<total;i+=3){
      const ids=[i,i+1,i+2].map(j=>index?index[j]:j);
      if(ids.every(j=>Math.abs(p.getY(j)-ceiling)<.0001 && p.getZ(j)<-8.66 &&
          p.getX(j)>4.39 && p.getX(j)<14.34))continue;
      if(axes.some(x=>ids.every(j=>(p.getX(j)-x)**2+(p.getZ(j)-zAxis)**2<.201**2)))continue;
      keep.push(...ids);
    }
    if(keep.length!==total)g.setIndex(keep);
  }
}

// One smooth cylinder from the terrace floor to the soffit.
// One wrap per circumference gives a seamless, metre-scaled colour map.
function shaft(x){
  const height=ceiling-floorY;
  const g=new T.CylinderGeometry(radius,radius,height,192,1,true);
  g.translate(x,floorY+height/2,zAxis);
  const {uv,position:p}=g.attributes;
  for(let i=0;i<p.count;i++)uv.setXY(i,uv.getX(i)+x,p.getY(i)/(2*Math.PI*radius));
  return g;
}

function geometry(pos,norm,uv,color,idx){
  const g=new T.BufferGeometry();
  for(const [key,a,n] of [['position',pos,3],['normal',norm,3],['uv',uv,2],['color',color,3]])
    g.setAttribute(key,new T.Float32BufferAttribute(a,n));
  g.setIndex(idx);
  return g;
}

function bezel([x,z,y]){
  const profile=[[.043,y-.005],[.046,y-.006],[.05,y-.004],[.051,y-.002],[.051,y+.001]];
  return new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),64).translate(x,0,z);
}

// Each cassette has a 2 mm chamfer and a return into the shadow joint.
// The dark backing is continuous even at the two steps in the facade.
function panel(x0,x1,z0,z1,tone,back=false){
  const pos=[],norm=[],uv=[],color=[],idx=[];
  function ring(inset,y,shade,tilt){
    for(const [sx,sz] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      const x=sx<0?x0+inset:x1-inset,z=sz<0?z0+inset:z1-inset;
      pos.push(x,y,z);
      const ny=-Math.sqrt(1-2*tilt*tilt);
      norm.push(tilt*sx,ny,tilt*sz);
      uv.push(x/.75,z/.75);
      color.push(shade,shade,shade);
    }
  }
  ring(back ? 0 : .002,ceiling+(back ? .009 : 0),tone,0);
  idx.push(0,1,2,0,2,3);
  if(!back){
    ring(.00045,ceiling+.0008,tone*.7,.48);
    ring(0,ceiling+.002,tone*.42,.7);
    ring(0,ceiling+.009,tone*.22,.7);
    for(let k=0;k<12;k++){
      const next=k%4===3?k-3:k+1;
      idx.push(k,k+4,next,next,k+4,next+4);
    }
  }
  return geometry(pos,norm,uv,color,idx);
}

function soffit(floor){
  const [[left,edge],[right],,[east,eastZ],,,[west,westZ]]=floor;
  const start=edge+.117,end=-8.66237,parts=[];
  const bays=[left,west,6.759,8.159,9.559,10.959,12.359,east,right];
  for(let i=1;i<bays.length;i++){
    const a=bays[i-1],b=bays[i],stop=a===left?westZ:b===right?eastZ:end;
    parts.push(panel(a,b,edge,stop,.24,true));
    const gap=.0006;
    parts.push(panel(a+gap,b-gap,start,stop-.009,1+.009*Math.sin(i*17)));
  }
  // Two lips either side of the drip groove, then the recessed perimeter joint.
  parts.push(panel(left,right,edge,edge+.038,.96),
    panel(left,right,edge+.046,start-.014,1));
  return parts;
}

// Exterior diffuse bounce from the open side and the pale floor follows
// the seasonal sky. Reuse the house's colour, normal and roughness maps.
function mineral({plaster,normal,stone,roughness},isRoof){
  const mat=new T.MeshStandardMaterial(isRoof ? {
    color:'#f4f1e9',map:plaster,normalMap:normal,normalScale:new T.Vector2(.55,.55),
    roughnessMap:roughness,roughness:.92,vertexColors:true
  } : {
    color:'#bfc0be',map:plaster,roughness:.91
  });
  mat.customProgramCacheKey=()=>isRoof?'soffit':'smoothCement';
  mat.onBeforeCompile=shader=>{
    if(isRoof)shader.uniforms.mineralStone={value:stone};
    shader.fragmentShader='uniform sampler2D mineralStone; uniform float skyScale;\n'+shader.fragmentShader
      // The room atlas jumps between the study, lounge and playroom outside.
      // Let the sky supply this matte finish's indirect light along the full span.
      .replace('#include <lights_fragment_maps>','')
      .replace('#include <map_fragment>',isRoof ? `
        vec2 st=vMapUv;
        vec3 pores=texture2D(map,st).rgb*1.9922-1.;
        vec3 cloud=texture2D(mineralStone,mat2(.51,.32,-.32,.51)*st).rgb;
        diffuseColor.rgb*=max(vec3(.25),1.+max(pores*.68,vec3(-.34))+(cloud-vec3(.69,.58,.47))*.16);` : `
        // Cement mottling affects colour only. Keep the radial normals intact.
        float tone=texture2D(map,vMapUv).g*1.9922-1.;
        float grain=texture2D(map,vMapUv*vec2(3.,2.8)+vec2(.31,.17)).g*1.9922-1.;
        // Tiny casting pinholes and one hairline shutter joint, colour only.
        vec2 cell=vMapUv*48.,id=floor(cell);
        vec3 rnd=fract(vec3(id.xyx)*vec3(.1031,.1030,.0973));
        rnd+=dot(rnd,rnd.yzx+33.33);
        rnd=fract((rnd.xxy+rnd.yxx)*rnd.zyx);
        vec2 offset=fract(cell)-.25-.5*rnd.xy;
        float d=length(offset*vec2(.8+.55*rnd.x,1.))*(1.+clamp(grain*3.,-.3,.3));
        float rad=.035+.098*pow(rnd.y,4.);
        float aa=max(.012,length(fwidth(cell))*.43);
        float pit=step(.876,rnd.z)*(1.-smoothstep(rad-aa,rad+aa,d))*min(1.,.092/aa);
        float seam=abs(fract(vMapUv.x+.72)-.5);
        float line=1.-smoothstep(.00024,.00038+fwidth(vMapUv.x),seam);
        diffuseColor.rgb*=(1.+clamp(.65*tone+.48*grain,-.18,.13))*(1.-pit*(.49+.32*rnd.x)-line*.12);`)
      .replace('#include <roughnessmap_fragment>',isRoof ? `#include <roughnessmap_fragment>
        roughnessFactor=clamp(.65+.32*roughnessFactor-.22*pores.r,.55,.98);` : '#include <roughnessmap_fragment>')
      .replace('#include <opaque_fragment>',`
        vec3 n=inverseTransformDirection(normal,viewMatrix);
        ${isRoof?`
        float colDist=${columnDistance('lpWorld.xz')}-.2;
        float contact=1.-.53*exp(-max(0.,colDist)*12.);
        float openSide=1.-smoothstep(-10.88,-8.70,lpWorld.z);
        float fill=1.14+.72*openSide+.32*n.x-.35*n.z;
        `:`
        float endDist=min(lpWorld.y+.01,2.47-lpWorld.y);
        float contact=1.-.49*exp(-max(0.,endDist)*10.);
        float fill=1.12-.72*n.z+.78*n.x+.18*n.y;
        fill*=.72+.28*smoothstep(-.55,.55,n.x);
        contact*=1.-.33*exp(-abs(lpWorld.y-.095)*35.);
        `}
        // The local lighting field carries both circuit level and spot falloff.
        float lampFill=fieldLight.r*(.28+.17*max(0.,n.z))+.38*fieldLight.g;
        vec3 ambient=vec3(.98,.995,1.)*skyScale*max(.04,fill)
          +vec3(1.,.74,.51)*lampFill;
        outgoingLight=(reflectedLight.directDiffuse+reflectedLight.directSpecular+diffuseColor.rgb*ambient)*contact;
        #include <opaque_fragment>`);
  };
  return mat;
}

export function soportal({scene,data,staticMeshes,maps,glass,lightRuntimeObject}){
  const roof=soffit(data.floors[3]),columns=axes.map(shaft);
  const trim=data.terraceLights.points.map(bezel);
  const metal=new T.MeshStandardMaterial({color:'#8d7458',roughness:.39,metalness:.56});
  const meshes=[
    ['Paños de techo',roof,mineral(maps,true)],
    ['Columnas',columns,mineral(maps,false)],
    ['Marcos de focos',trim,metal],
    ['Peto, revoco y rodapiés',surround(data.floors[3],data.doors),matte(maps.plaster)],
    ['Vidrio',guard(data.floors[3]),glass]
  ].map(([label,parts,finish])=>{
    const mesh=new T.Mesh(mergeGeometries(parts),finish);
    mesh.name='Soportal · '+label;
    mesh.castShadow=finish!==glass;mesh.receiveShadow=true;
    lightRuntimeObject(mesh);
    return mesh;
  });
  removeOriginal(staticMeshes,data.floors[3]);
  scene.add(...meshes);
  staticMeshes.push(...meshes);
}
