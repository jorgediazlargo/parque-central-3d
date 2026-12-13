import {solar} from './sol.mjs?v=1c0728f863';
import * as T from './assets/three.module.js';
import {wings,attic,balconies} from './soleamiento.mjs?v=1f02e64c4b';
import {mergeGeometries} from './assets/jsm/utils/BufferGeometryUtils.js';

// Urban massing from the inset at floor 13. Fenestration is illustrative.
// Keep these objects out of the flat's probes, reflection and collider registries.
export function entorno(scene){
  const blocks=new T.Group(),dusk={value:0};
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  blocks.name='Ala vecina · entorno';
  scene.add(blocks);
  const materials=new Map();
  function add(g,color,group){
    if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.72}));
    const m=new T.Mesh(g,materials.get(color));m.castShadow=true;group.add(m);return m;
  }
  const base=new T.Group(),upper=new T.Group(),edge=new T.Group();
  blocks.add(base,upper,edge);
  const pieces=new Map();
  function band(x,y,z,angle,w,h,d,color){
    const g=new T.BoxGeometry(w,h,d);g.rotateY(-angle);g.translate(x,y,z);
    if(color===0x516374||color===0xa59c8b){
      // A stable source per dwelling, not a random value on every frame.
      const k=Math.sin(x*12.98+y*78.23+z*13.21)*4375.13;
      g.setAttribute('unitSeed',new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k-Math.floor(k)),1));
    }
    collect(g,color);
  }
  function collect(g,color){
    if(!pieces.has(color))pieces.set(color,[]);pieces.get(color).push(g);
  }
  function extrusion(points,lo,hi){
    const shape=new T.Shape(points.map(([x,z])=>new T.Vector2(x,-z)));
    const g=new T.ExtrudeGeometry(shape,{depth:hi-lo,bevelEnabled:false});
    g.rotateX(-Math.PI/2);g.translate(0,lo,0);return g;
  }
  function solid(points,lo,hi,color){
    const g=extrusion(points,lo,hi);
    // Match the index layout of the boxes in the same material batch.
    g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
    collect(g,color);
  }
  function shell(points,lo,hi,group,color){
    add(extrusion(points,lo,hi),color,group);
  }
  const facadeWhite=0xf7f3ec,bronze=0x59483b,frame=0x383432,beige=0xe7dcd0,railGlass=0xa6c0c6;
  const storey=2.93,levels=13;
  // Follow an edge in plan. On the building outline positive
  // depth is always towards the air, including both sides of the recess.
  function face([x,z],[u,v]){
    const yaw=Math.atan2(v-z,u-x),length=Math.hypot(u-x,v-z);
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const strip=(a,y,b,w,h,d,m)=>band(x+c*a-s*b,y,z+s*a+c*b,yaw,w,h,d,m);
    return {length,strip,point:(a,b)=>[x+c*a-s*b,z+s*a+c*b]};
  }
  const recesses=[];
  function opening({strip,point},at,floor,width,low,top,seed){
    if(floor===0){
      const [x,z]=point(at,0),[a,b]=point(at+1,0);
      const fmt=n=>n.toFixed(5);
      recesses.push('shade*=reveal(p,vec2('+fmt(x)+','+fmt(z)+'),vec2('+fmt(a-x)+','+fmt(b-z)+'),vec2('+fmt(width*.5+.095)+','+fmt((top-low)*.5+.09)+'),'+fmt((top+low)*.5)+');');
    }
    const y=floor+(low+top)/2,h=top-low;
    const glass=seed%4?0x516374:0xa59c8b;
    strip(at,y,.012,width+.19,h+.14,.042,0x776b60);
    strip(at,y,.048,width+.085,h+.07,.056,frame);
    strip(at,y,.081,width,h,.025,glass);
    for(const k of [-.5,0,.5])strip(at+k*width,y,.116,.048,h+.04,.07,frame);
    strip(at,y-h*.5,.103,width+.2,.052,.23,beige);
    strip(at,y+h*.5,.087,width+.11,.06,.12,frame);
    for(const sign of [-1,1]){
      strip(at+sign*(width/2+.065),y,.096,.065,h+.21,.168,beige);
      strip(at+sign*(width/2-.056),y,.104,.015,h-.025,.022,bronze);
    }
    strip(at,y-h*.5-.041,.2,width+.2,.023,.024,bronze);
    if(seed%3===1){
      const offset=(seed%2?1:-1)*width*.25;
      strip(at+offset,y+h*.32,.126,width*.46,h*.36,.012,0xc0b8b2);
      strip(at+offset,y+h*.14,.131,width*.46,.018,.02,bronze);
    }else if(seed%4===0){
      for(let k=0;k<8;k++)strip(at,y+h*.5-.026-k*.041,.109,width-.02,.036,.023,0xb7aa9c);
    }
  }
  function railing({strip,length},floor){
    const count=Math.ceil(length/1.35);
    strip(length/2,floor+.29,0,length,.067,.072,bronze);
    strip(length/2,floor+.68,0,length,.74,.018,railGlass);
    strip(length/2,floor+1.06,0,length+.025,.039,.049,bronze);
    for(let k=0;k<=count;k++)strip(k*length/count,floor+.68,0,.024,.76,.035,bronze);
  }
  function planter({strip,point},at,floor,depth,seed){
    // A hollow lip and a bed of soil. The oval crowns used to protrude
    // through the planter. Root the leaves inside and curve the tips outwards.
    strip(at,floor+.304,depth,.72,.408,.32,0x776b60);
    strip(at,floor+.519,depth,.69,.026,.29,0x423629);
    for(const side of [-1,1]){
      strip(at,floor+.528,depth+side*.161,.75,.058,.032,beige);
      strip(at+side*.359,floor+.528,depth,.032,.058,.29,beige);
    }
    const palette=[0x495536,0x5d713e,0x778452,0x374829];
    for(let f=0;f<39;f++){
      const a=f*2.39996+seed,h=.19+.36*Math.sin(f*1.7+seed)**2;
      const span=.085+.15*Math.cos(a*1.8)**2,half=.022+.027*Math.sin(f*.64)**2;
      const base=at+.245*Math.cos(f*2.03+seed),offset=depth+.076*Math.sin(f*1.4);
      const blade=new T.PlaneGeometry(1,1,2,5),pos=blade.attributes.position;
      for(let j=0;j<=5;j++){
        const t=j/5,bend=t*t*span,w=half*(.05+.95*Math.pow(Math.sin(Math.PI*t),.8));
        const angle=a+.5*t;
        for(let i=-1;i<=1;i++){
          const [x,z]=point(base+bend*Math.cos(a)-i*w*Math.sin(angle),offset+bend*Math.sin(a)+i*w*Math.cos(angle));
          pos.setXYZ(3*j+i+1,x,floor+.524+h*Math.sin(t*1.86)-bend*.34-.24*w*i*i,z);
        }
      }
      blade.computeVertexNormals();
      collect(blade,palette[(seed+f)%palette.length]);
    }
  }
  function finish(group){
    for(const [color,list] of pieces){
      const m=add(mergeGeometries(list),color,group);m.castShadow=false;list.forEach(g=>g.dispose());
    }
    pieces.clear();
  }

  const outline=wings[0];
  shell(outline,-levels*storey,2.9,base,facadeWhite);
  shell(outline,2.9,3.9,edge,0xf9f7ee);
  const sides=outline.map((p,i)=>face(p,outline[(i+1)%outline.length]));
  const [front,diagonal,landing,core]=sides,west=sides.at(-1),loggia=sides.at(-2);
  const gallery=face(...balconies[1].points.slice(1,3));
  // Cap the existing B01 shell above its false ceilings and continue it
  // below the floor. Neither addition crosses a window or the walkable area.
  const flat=[[0,0],[0,-9.73],[5.514,-9.73],[5.514,-8.57],[13.017,-8.57],
    [13.017,-9.76],balconies[1].points[0],[18.632,0]];
  solid(flat,-levels*storey,-.2,facadeWhite);
  const roof=[flat[0],flat[1],[4.399,-9.73],[4.399,-10.879],
    [14.334,-10.879],[14.334,-9.76],flat[6],flat[7]];
  solid(roof,2.60,2.90,facadeWhite);
  const ownFront=face(flat[6],flat[5]);
  // Only dress the faces exposed to the apartment. The party walls and
  // lift core do not have rows of apartment windows.
  for(let l=0;l<levels;l++){
    const floor=-l*storey;
    for(const {strip,length} of [west,front,diagonal,landing,core,loggia]){
      strip(length/2,floor+.035,.008,length,.018,.018,0xbcafa0);
      const panels=Math.ceil(length/1.55);
      for(let k=1;k<panels;k++)strip(length*k/panels,floor+1.5,.005,.009,2.9,.012,0xc0b8b2);
    }
    opening(west,west.length-2.45,floor,2.64,.86,2.24,l+2);
    opening(front,.51,floor,.68,.91,2.36,l+3);
    opening(diagonal,1.55,floor,2.22,.21,2.41,l+5);
    opening(landing,landing.length/2,floor,2.34,.21,2.41,l+7);
    opening(loggia,loggia.length/2,floor,2.38,.21,2.41,l+1);
    // Metal screens at the gallery, set back from the rail. The continuous
    // stone pier between them is the closed part of the communal return.
    for(let k=0;k<8;k++)diagonal.strip(2.29+k*.088,floor+1.3,.28,.036,2.36,.16,bronze);
    for(let k=0;k<9;k++)landing.strip(.29+k*.095,floor+1.3,.32,.04,2.36,.19,bronze);
    if(l>0){
      opening(ownFront,1.59,floor,1.65,.90,2.4,l+8);
      opening(ownFront,3.575,floor,.94,.90,2.4,l+9);
    }
    for(let k=0;k<7;k++)gallery.strip(.17+k*.105,floor+1.31,.18,.044,2.4,.16,bronze);
    if(l%3!==2){
      planter(gallery,1.46,floor,.46,l);
      planter(diagonal,.59,floor,.62,l+2);
      planter(loggia,2.49,floor,1.53,l+1);
    }
    if(l>0){
      const column=new T.CylinderGeometry(.13,.13,storey-.44,18);
      const [x,z]=loggia.point(.38,1.74);
      column.translate(x,floor+storey/2-.12,z);collect(column,beige);
    }

    for(const {points,rail} of balconies){
      // Solid slab and a low upstand. The void above the slab
      // remains open and does not become a solar obstruction up to the roof.
      solid(points,floor-.34,floor+.10,0xeee7db);
      for(let i=0;i<rail;i++){
        const side=face(points[i],points[i+1]);
        side.strip(side.length/2,floor+.18,0,side.length,.18,.09,0xeee7db);
        railing(side,floor);
      }
    }
  }
  finish(base);
  const roofRail=new T.Group();
  blocks.add(roofRail);
  for(const side of [west,front,diagonal,landing,core,loggia,sides.at(-3)])railing(side,2.9);
  const roofFront=[outline[4],...roof.slice(1,7).reverse()];
  for(let i=1;i<roofFront.length;i++){
    const side=face(roofFront[i-1],roofFront[i]);
    side.strip(side.length/2,3.05,0,side.length,.30,.095,0xf9f7ee);
    railing(side,2.9);
  }
  finish(roofRail);
  shell(attic,2.9,5.8,upper,facadeWhite);
  for(const [i,count] of [[0,2],[4,2]]){
    const [x,z]=attic[i],[u,v]=attic[(i+1)%attic.length],a=Math.atan2(v-z,u-x),w=Math.hypot(u-x,v-z)/count;
    for(let k=0;k<count;k++){
      const X=x+(u-x)*(k+.5)/count,Z=z+(v-z)*(k+.5)/count;
      band(X,4.27,Z,a,w*.81,2.21,.055,0x383432);
      band(X,4.27,Z,a,w*.76,2.08,.085,0x516374);
      band(X,4.27,Z,a,.043,2.08,.115,0x383432);
      for(let j=0;j<4;j++)band(X+Math.cos(a)*(.32*w+j*.13),4.3,Z+Math.sin(a)*(.32*w+j*.13),a,.04,2.65,.3,0x59483b);
    }
  }
  finish(upper);
  const glassRail=materials.get(0xa6c0c6);
  Object.assign(glassRail,{transparent:true,opacity:.23,depthWrite:false});
  // Sky fill on the opposite facade, outside the indoor light grid.
  for(const [color,m] of materials){
    m.emissive.copy(m.color);
    if(color===facadeWhite||color===0xf9f7ee||color===0xeee7db||color===beige||color===bronze){
      // Approximate sky occlusion in the deep return outside the GI grid.
      // Keep the modulation in world space so it stays put as the viewer moves.
      m.onBeforeCompile=shader=>{
        const vary='varying vec3 stoneP; varying vec3 stoneN;\n';
        shader.vertexShader=vary+shader.vertexShader.replace('#include <project_vertex>',
          'stoneP=(modelMatrix*vec4(position,1.)).xyz; stoneN=normal;\n#include <project_vertex>');
        shader.fragmentShader=vary+`
          float reveal(vec3 p,vec2 c,vec2 t,vec2 halfSize,float mid){
            vec2 q=p.xz-c;
            float offset=abs(dot(q,vec2(-t.y,t.x)));
            vec2 d=max(abs(vec2(dot(q,t),p.y-mid))-halfSize,0.);
            float r=length(d);
            return 1.-(1.-smoothstep(.01,.19,offset))*(.31*exp(-r*22.)+.13*exp(-r*4.8));
          }
          float mineral(vec2 q){
            vec3 p=fract(q.xyx*vec3(.1031,.11369,.13787));
            p+=dot(p,p.yzx+19.19);
            return fract((p.x+p.y)*p.z);
          }
          float mortar(vec2 p){
            vec2 q=floor(p),u=fract(p);u=u*u*(3.-2.*u);
            return mix(mix(mineral(q),mineral(q+vec2(1.,0.)),u.x),
              mix(mineral(q+vec2(0.,1.)),mineral(q+1.),u.x),u.y)-.5;
          }
        `+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
          #include <emissivemap_fragment>
          float court=smoothstep(15.,23.5,stoneP.x)*smoothstep(-18.,-11.,stoneP.z);
          float depth=smoothstep(-22.,2.,stoneP.y);
          float under=smoothstep(-1.,0.,stoneN.y);
          float light=(.69+.31*depth)*(1.-.46*court)*(.58+.42*under);
          float height=mod(stoneP.y+.34,2.93);
          float ledge=(1.-smoothstep(.0,.85,2.93-height))*step(stoneP.y,-.34);
          light*=1.-.28*ledge*smoothstep(-17.,-14.,stoneP.z);
          light*=.89+.11*max(0.,-stoneN.x);
          // Ambient contact from the slab returns, vertical corners and
          // reveals. Wrap the storey coordinate only below the upper parapet.
          vec3 p=stoneP;
          p.y=stoneP.y>2.65?stoneP.y:mod(stoneP.y+.28,2.93)-.28;
          float shade=1.;
          if(abs(stoneN.y)<.2&&stoneP.y<2.9){
            ${recesses.join('\n')}
            float nearFloor=abs(p.y-.105);
            float corner=min(length(p.xz-vec2(17.58633,-15.97067)),length(p.xz-vec2(23.57518,-9.31638)));
            float returnAO=smoothstep(15.7,16.9,p.x);
            shade*=1.-.39*exp(-corner*3.1);
            shade*=1.-.31*exp(-nearFloor*5.)*returnAO;
            shade*=1.-.23*court*(1.-smoothstep(.1,2.7,p.y));
            shade=mix(shade,1.,max(1.-smoothstep(-.28,-.04,p.y),smoothstep(2.49,2.65,p.y)));
          }
          vec2 uv=vec2(stoneP.x+stoneP.z,stoneP.y);
          float surface=1.+.055*mortar(uv*2.7)+.043*mortar(uv*23.)+
            .12*mortar(uv*148.)*(1.-smoothstep(.002,.013,length(fwidth(uv))));
          totalEmissiveRadiance*=light*shade*surface;
          diffuseColor.rgb*=mix(1.,shade*surface,.63);
        `);
      };
    }
    if(color===0x516374||color===0xa59c8b){
      m.onBeforeCompile=shader=>{
        shader.uniforms.neighbourNight=dusk;
        const vary='varying vec3 facadeP; varying vec2 paneUV; varying float apartment;\n';
        shader.vertexShader='attribute float unitSeed; '+vary+shader.vertexShader.replace('#include <project_vertex>',
          'facadeP=position; paneUV=uv; apartment=unitSeed;\n#include <project_vertex>');
        shader.fragmentShader='uniform float neighbourNight; '+vary+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
          float u=paneUV.x+apartment;
          vec2 border=min(paneUV,1.-paneUV);
          float rimShade=.48+.52*smoothstep(.0,.075,min(border.x,border.y));
          float lateral=min(border.x,abs(.5-paneUV.x));
          float mullion=.68+.32*smoothstep(.008,.066,lateral);
          float curtainEdge=.13+.33*fract(apartment*19.);
          float drapes=1.-smoothstep(curtainEdge-.013,curtainEdge+.012,border.x);
          float blindHeight=.09+.51*fract(apartment*15.);
          float blindMask=step(.62,apartment)*smoothstep(1.-blindHeight-.004,1.-blindHeight+.004,paneUV.y);
          float y=fract((facadeP.y-.56)/2.93);
          float pleat=u*82.+sin(u*15.)+.55*sin(6.*u+paneUV.y*2.);
          float sheer=mix(.17,.72+.22*cos(pleat)+.10*sin(pleat*1.9),drapes);
          sheer=mix(sheer,.86+.05*cos(paneUV.y*261.),blindMask);
          totalEmissiveRadiance*=mix(.45,sheer,smoothstep(.03,.46,y));
          vec3 ray=normalize(facadeP-cameraPosition);
          float F=pow(1.-abs(dot(normalize(vViewPosition),normal)),4.);
          float angle=atan(ray.x,ray.z);
          float skyline=.09+.11*fract(sin(floor(angle*47.))*324.78);
          float sky=smoothstep(skyline-.055,skyline+.055,ray.y+.165);
          vec3 city=vec3(.13,.14,.15)*(.85+.15*sin(angle*84.));
          vec3 reflection=mix(city,vec3(.19,.27,.39),sky);
          totalEmissiveRadiance=mix(totalEmissiveRadiance,vec3(.79,.73,.60)*emissive.r,blindMask*.65);
          totalEmissiveRadiance+=reflection*(.35+.7*F+.34*sky)*min(1.,emissive.r*10.);
          totalEmissiveRadiance*=rimShade*mullion;
          diffuseColor.rgb*=rimShade*mullion*mix(.4,1.,drapes);
          if(neighbourNight>.5){
            vec2 st=paneUV;
            vec3 warmth=mix(vec3(1.,.51,.22),vec3(.78,.87,1.),smoothstep(.72,.93,apartment));
            float on=step(.49,apartment);
            // Window recess, pleated sheers, silhouette of a sill and a soft
            // pool on the back wall. Some neighbours draw one curtain panel.
            float rim=1.-pow(max(abs(st.x-.5),abs(st.y-.5))*2.,5.);
            float fold=.77+.14*cos(st.x*59.+apartment*6.)+.08*sin(st.x*37.);
            float drape=1.-smoothstep(.18,.21,st.x)+smoothstep(.77,.8,st.x);
            float light=mix(1.,fold*.66,drape)*mix(.48,1.,rim);
            float lampX=.2+.6*fract(apartment*41.);
            vec2 offset=(st-vec2(lampX,.72))*vec2(1.2,1.);
            float wall=.45+.21*st.y+1.25*exp(-dot(offset,offset)*14.);
            float glow=(.29+1.1*fract(17.*apartment))*light*wall;
            float sill=smoothstep(.04,.12,st.y);
            totalEmissiveRadiance+=on*warmth*glow*sill*rimShade*mullion*(1.-.8*blindMask);
          }`);
      };
    }
  }
  function setWing(mode,cast=true,night=false,sky=1){
    dusk.value=night?1:0;
    solar.cloudNight.value=dusk.value;
    for(const [color,m] of materials){
      const stone=[facadeWhite,0xf9f7ee,0xeee7db,beige].includes(color);
      m.emissiveIntensity=night?.035:(stone?1.54:1.88)*(.08+.92*sky);
    }
    for(const group of [base,upper,edge])for(const mesh of group.children)mesh.castShadow=cast&&mesh.geometry.type==='ExtrudeGeometry';
    blocks.visible=mode!=='off';upper.visible=mode==='attic'||mode==='high';
    roofRail.visible=mode==='attic';
    edge.visible=mode!=='base';edge.scale.y=mode==='high'?1:.3;
    edge.position.y=2.9*(1-edge.scale.y);
  }
  let previous;
  setWing.tick=seconds=>{
    if(previous!=null&&!reduced?.matches)solar.cloudTime.value+=Math.max(0,Math.min(.1,seconds-previous));
    previous=seconds;
  };
  return setWing;
}
