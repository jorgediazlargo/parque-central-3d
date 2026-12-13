// The tap itself is picked, never a water particle. Local -Y is the fall.
// A parcel exits at 1.15 m/s. The column accelerates downwards, thinning
// as its speed increases. Both edges of an on/off pulse travel to the bowl.
import * as T from './assets/three.module.js';
const g=9.81,initial=1.15,tau=Math.PI*2;
const travel=d=>(Math.sqrt(initial*initial+2*g*d)-initial)/g;
const easing=t=>t*t*(3-2*t);
const V=(x,y,z)=>new T.Vector3(x,y,z);

// Pressure at the nozzle, sampled independently of the display rate. A parcel
// keeps its pressure even when a second click reverses the valve mid-fall.
function pressure(tap){
  const values=new Float32Array(64),rate=90;
  let sample=0,last=0;
  return {
    tick(dt){
      last+=dt;
      while(last>=1/rate){
        last-=1/rate;values[(++sample)&63]=tap.open;
      }
      return sample/rate+last;
    },
    delayed(age){
      const t=age*rate,i=Math.floor(t);
      return T.MathUtils.lerp(values[(sample-i)&63],values[(sample-i-1)&63],t-i);
    }
  };
}

// A thin wet film local to the impact, tangent to the receiving surface.
// The core darkens the finish, crests catch the light of that room. For
// showers several off-centre ripples break up the much wider footprint.
function impactFilm(root,tap,h){
  const rain=!!tap.shower,normal=tap.slope||V(0,1,0);
  const orient=new T.Quaternion().setFromUnitVectors(V(0,1,0),normal);
  const pulse={value:0},wet={value:0};
  const mat=new T.MeshStandardMaterial({color:0xe9f1f3,roughness:.08,
    transparent:true,depthWrite:false,envMapIntensity:1.55});
  mat.customProgramCacheKey=()=>rain?'ducha-impacto':'grifo-impacto';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.splashPulse=pulse;shader.uniforms.splashWet=wet;
    shader.vertexShader='varying vec2 wetPos;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n wetPos=position.xz;');
    shader.fragmentShader='varying vec2 wetPos; uniform float splashPulse,splashWet;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 wetXY=wetPos+.021*vec2(sin(14.*wetPos.y+splashPulse*.31),sin(16.*wetPos.x-splashPulse*.42));
        float distanceWet=length(wetXY);
        float waves=sin(distanceWet*22.-splashPulse);
        ${rain?`
          waves=waves*.41+.35*sin(length(wetXY-vec2(.31,-.23))*44.-splashPulse*1.3)
            +.45*sin(length(wetXY+vec2(.27,.21))*53.-splashPulse*1.1)
            +.29*cos(length(wetXY-vec2(.42,.37))*37.-splashPulse*1.6);`:`
          waves+=.29*sin(34.*distanceWet-splashPulse*1.54)
            +.17*sin(37.*wetXY.x+23.*wetXY.y-splashPulse*.8);
        `}
        float glint=smoothstep(.30,1.28,waves);
        vec2 wetEye=normalize((cameraPosition-lpWorld).xz+vec2(.0001));
        float alignment=abs(dot(wetEye,normalize(wetXY+vec2(.0001))));
        float arc=.12+.88*alignment*alignment*alignment;
        float froth=1.-smoothstep(.056,.2,distanceWet);
        float gloss=${rain?'glint*.39':'glint*arc*.43+froth*.42'};
        outgoingLight*=.22+gloss*2.7;
        diffuseColor.a=splashWet*(1.-smoothstep(.48,.98,distanceWet))*(.23+.19*gloss);
        #include <opaque_fragment>`);
  };
  const film=new T.InstancedMesh(new T.CircleGeometry(1,40).rotateX(-Math.PI/2),mat,1);
  const radius=rain?.239:normal.y<.85?.035:.057;
  const center=V(0,-h,0).addScaledVector(normal,.00052);
  film.setMatrixAt(0,new T.Matrix4().compose(center,orient,V(radius,1,radius*.94)));
  film.renderOrder=2;root.add(film);
  return (dt,time,flow)=>{
    wet.value+=(flow-wet.value)*(1-Math.exp(-dt*(flow>wet.value?28:17)));
    pulse.value=time*29;
    film.visible=wet.value>.016;
    return film.visible;
  };
}

// All streams share a single tapering profile. Its width at each height
// carries the valve history. Small breaks run down individual jets at the
// local velocity, keeping the rain curtain transparent in oblique views.
function rain(ctx,tap){
  const {nozzles,knob}=tap.shower,h=tap.tip[1]-tap.floor,fall=travel(h);
  const root=new T.Group();root.name='Agua · '+tap.name;root.position.set(...tap.tip);
  ctx.group.add(root);
  const rows=20,n=5,geo=new T.CylinderGeometry(1,1,h,n,rows,true).translate(0,-h/2,0);
  const p=geo.attributes.position,rest=p.array.slice(),age=[];
  p.setUsage(T.DynamicDrawUsage);
  for(let i=0;i<=rows;i++)age.push(travel(i*h/rows));
  geo.boundingSphere=new T.Sphere(V(0,-h/2,0),h*.51);
  // A fixed small off-axis speed at each silicone outlet. Horizontal travel
  // is proportional to flight time. The same vector places the splash.
  const spray=new T.InstancedBufferAttribute(new Float32Array(nozzles.length*3),3);
  nozzles.forEach(([x,z],i)=>{
    const a=2.399963*i,drift=.012+.018*(.5+.5*Math.sin(i*9.39));
    spray.setXYZ(i,1.30*x+drift*Math.cos(a),1.30*z+drift*Math.sin(a),Math.sin(i*37.69));
  });
  geo.setAttribute('spray',spray);
  const clock={value:0},mat=new T.MeshStandardMaterial({color:0xe3edef,transparent:true,
    roughness:.095,envMapIntensity:1.75,opacity:.30,depthWrite:false});
  mat.customProgramCacheKey=()=>'ducha-lluvia';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.rainTime=clock;
    shader.vertexShader='attribute vec3 spray; uniform float rainTime; varying vec3 parcel;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float distanceDown=max(0.,-position.y);
        float age=(sqrt(1.3225+19.62*distanceDown)-1.15)/9.81;
        float seed=dot(instanceMatrix[3].xz,vec2(57.1,83.5));
        parcel=vec3((17.+4.*spray.z)*(rainTime-age)+seed,distanceDown,spray.z);
        float spread=age*(1.-smoothstep(1.75,2.,distanceDown));
        transformed.xz+=age*spray.xy+.006*spread*vec2(sin(parcel.x*1.6),cos(parcel.x*1.3));
      `);
    shader.fragmentShader='varying vec3 parcel;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        float wave=sin(parcel.x*6.283)+.48*sin(parcel.x*14.1);
        float glint=smoothstep(.55,1.34,wave);
        float broken=smoothstep(.12+.08*parcel.z,.78+.26*parcel.z,parcel.y);
        diffuseColor.a*=mix(.76,mix(.035,1.15,smoothstep(-.29,.34,wave)),broken)+.38*glint;
        outgoingLight*=.92+1.12*glint;
        #include <opaque_fragment>
      `);
  };
  const jets=new T.InstancedMesh(geo,mat,nozzles.length);
  const matrix=new T.Matrix4();
  nozzles.forEach(([x,z],i)=>jets.setMatrixAt(i,matrix.makeTranslation(x,0,z)));
  jets.renderOrder=3;root.add(jets);
  const drops=new T.InstancedMesh(new T.SphereGeometry(1,5,3),
    new T.MeshStandardMaterial({color:0xe5f2f1,transparent:true,opacity:.53,
      roughness:.11,depthWrite:false}),nozzles.length);
  drops.renderOrder=4;drops.instanceMatrix.setUsage(T.DynamicDrawUsage);
  drops.boundingSphere=new T.Sphere(V(0,-h,0),.28);
  root.add(drops);
  const film=impactFilm(root,tap,h);
  ctx.lightRuntimeObject(root);
  const {tick,delayed}=pressure(tap);
  return function update(dt){
    const now=tick(dt);
    clock.value=now;
    knob.rotation.z=-.49*easing(tap.open);
    for(let i=0;i<=rows;i++){
      const t=age[i],width=.0012*Math.sqrt(easing(delayed(t))*initial/(initial+g*t));
      for(let j=0;j<=n;j++){
        const k=i*(n+1)+j;
        p.setXYZ(k,rest[k*3]*width,rest[k*3+1],rest[k*3+2]*width);
      }
    }
    p.needsUpdate=true;
    const flow=delayed(fall);
    drops.visible=flow>.015;
    if(drops.visible){
      for(let i=0;i<nozzles.length;i++){
        const [x,z]=nozzles[i],duration=.083+.021*(i%5);
        const phase=now/duration+i*.371,t=phase%1,a=i*2.399+Math.floor(phase)*.91;
        const reach=(.026+.009*(i%4))*t,s=(.00065+.00021*(i%4))*flow;
        matrix.makeScale(s,s*(1+1.8*Math.abs(2*t-1)),s).setPosition(
          x+fall*spray.getX(i)+reach*Math.sin(a),-h+.5*g*duration*duration*t*(1-t),z+fall*spray.getY(i)+reach*Math.cos(a));
        drops.setMatrixAt(i,matrix);
      }
      drops.instanceMatrix.needsUpdate=true;
    }
    root.visible=film(dt,now,flow)||tap.open>0||tap.idle<fall+.04;
    return root.visible;
  };
}

function jet(ctx,tap){
  const [x,y,z]=tap.tip,h=y-tap.floor,r=tap.radius;
  const root=new T.Group();root.name='Agua · '+tap.name;root.position.set(x,y,z);
  tap.anchor.add(root);
  const water=new T.MeshStandardMaterial({color:0xe2f3f5,transparent:true,opacity:.24,
    roughness:.084,envMapIntensity:2,depthWrite:false,side:T.DoubleSide});
  const clock={value:0};
  water.forceSinglePass=true;
  water.customProgramCacheKey=()=>'agua-grifo';
  water.onBeforeCompile=shader=>{
    shader.uniforms.streamTime=clock;
    shader.vertexShader='varying vec2 streamUV;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n streamUV=vec2(uv.x*6.283185,-position.y);');
    shader.fragmentShader='varying vec2 streamUV; uniform float streamTime;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float age=(sqrt(1.3225+19.62*max(streamUV.y,0.))-1.15)/9.81;
      float phase=(streamTime-age)*89.;
      float wave=sin(5.*streamUV.x+phase)+.56*sin(7.*streamUV.x-phase*1.47);
      float glint=smoothstep(.79,1.5,wave);
      float edge=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),2.);
      outgoingLight*=.68+.98*edge+1.9*glint;
      diffuseColor.a+=.32*edge+.27*glint;
      #include <opaque_fragment>`);
  };
  const n=14,rows=30;
  const column=new T.CylinderGeometry(1,1,1,n,rows,true);
  column.boundingSphere=new T.Sphere(V(0,-h/2,0),h*.6);
  const mesh=new T.Mesh(column,water);mesh.renderOrder=3;root.add(mesh);
  const p=column.attributes.position;
  p.setUsage(T.DynamicDrawUsage);
  const film=impactFilm(root,tap,h);
  const normal=tap.slope||V(0,1,0);
  const orient=new T.Quaternion().setFromUnitVectors(V(0,1,0),normal);
  const impact=V(0,-h,0),offset=V(),scale=V();
  const mist=water.clone();mist.opacity=.62;mist.side=T.FrontSide;
  const drops=new T.InstancedMesh(new T.SphereGeometry(1,5,4),mist,18);
  drops.frustumCulled=false;drops.renderOrder=4;root.add(drops);
  drops.instanceMatrix.setUsage(T.DynamicDrawUsage);
  ctx.lightRuntimeObject(root);
  const matrix=new T.Matrix4(),fall=travel(h);
  const {tick,delayed}=pressure(tap);
  const sin=Math.sin,cos=Math.cos;
  return function update(dt){
    const now=tick(dt);
    clock.value=now;
    for(let i=0;i<=rows;i++){
      const d=h*i/rows,t=travel(d),f=easing(delayed(t));
      const size=r*Math.sqrt(f*initial/(initial+g*t));
      const wave=(now-t)*97,drift=size*d*sin(wave*.27)*.26;
      for(let j=0;j<=n;j++){
        const a=tau*j/n;
        const rad=size*(1+.055*sin(wave+3*a)+.027*sin(wave*1.72+5*a));
        p.setXYZ(i*(n+1)+j,rad*sin(a)+drift,-d,rad*cos(a));
      }
    }
    p.needsUpdate=true;column.computeVertexNormals();
    const flow=delayed(fall);
    drops.visible=flow>.02;
    if(drops.visible){
      for(let j=0;j<drops.count;j++){
        const duration=.072+.012*(j%4),phase=now/duration+j*.372,t=phase%1;
        const a=j*2.399+Math.floor(phase)*.91;
        const reach=(.017+.011*(j%3))*t,up=.5*g*duration*duration*t*(1-t);
        const s=(.00065+.00027*(j%3))*flow;
        offset.set(reach*sin(a),up,reach*cos(a)).applyQuaternion(orient).add(impact);
        matrix.compose(offset,orient,scale.set(s,s*1.65,s));
        drops.setMatrixAt(j,matrix);
      }
      drops.instanceMatrix.needsUpdate=true;
    }
    root.visible=film(dt,now,flow)||tap.open>0||tap.idle<fall+.04;
    return root.visible;
  };
}

export function runningWater(ctx){
  const hits=[],taps=[],hidden=new T.MeshBasicMaterial({visible:false});
  function add(name,tip,floor,radius,boxes,anchor=ctx.group){
    const tap={name,tip,floor,radius,goal:0,open:0,idle:0,update:null,anchor};
    taps.push(tap);
    for(const [x,y,z,w,h,d] of boxes){
      const o=new T.Mesh(new T.BoxGeometry(w,h,d),hidden);
      o.name=name;o.position.set(x,y,z);o.userData.grifo=tap;
      hits.push(o);anchor.add(o);
    }
    return tap;
  }
  for(const shower of ctx.scene?.getObjectByName('room:bano')?.showers||[]){
    const tap=add(shower.name,shower.tip,shower.floor,.0012,shower.boxes);
    tap.shower=shower;tap.slope=V(0,1,0);
  }
  function step(dt){
    for(const tap of taps){
      if(!tap.goal&&!tap.active)continue;
      if(!tap.update)tap.update=tap.shower?rain(ctx,tap):jet(ctx,tap);
      const delta=tap.goal-tap.open;
      tap.open+=Math.sign(delta)*Math.min(Math.abs(delta),dt*6.2);
      tap.idle=tap.open===0?tap.idle+dt:0;
      if(tap.lever)tap.lever.rotation.x=-.52*easing(tap.open);
      tap.moveLever?.(easing(tap.open));
      tap.active=tap.update(dt);
    }
  }
  // The tub outlet follows the floor mixer in both open layouts.
  const outlet=V();
  function near(eye){
    for(let i=0;i<taps.length;i++){
      const tap=taps[i];
      if(!tap.active)continue;
      outlet.fromArray(tap.tip).applyMatrix4(tap.anchor.matrixWorld);
      if(outlet.distanceToSquared(eye)<2.7*2.7)return true;
    }
    return false;
  }
  return {hits,taps,add,step,near};
}
