// Real mirror reflections, cropped to the mirror's screen box.
//
// cropReflection(THREE, reflector) turns a stock Reflector into one that draws only the
// pixels the mirror covers (rooms/bano.mjs, vanity mirror: the stock one rendered the
// whole view into its target, 29 → 20 FPS). The reflected view is cropped to the
// mirror's own screen box, so the target holds only mirror pixels, and the cropped
// frustum culls everything the mirror cannot show. The reflection is drawn 1:1 with
// the screen (up to 2048 a side) and multisampled ×4 like the main pass. The target is
// allocated once at the drawing-buffer size and the crop drawn into its corner, so
// walking past a mirror does not reallocate multisampled buffers.
//
// createMirrors(...) adds the K01-K02 mirrors C01 (aseo), C02 (baño secundario) and C03
// (vestidor interior), until now pale probe-lit glass, as such reflectors. Each one only
// draws while the camera is in front of it, a plan line of sight reaches it and the
// adaptive quality is at one of its two best levels on a computer; otherwise it hides
// and the exported silvered pane (mats.mirror) shows, as before.

// scripts/light_layout.py MIRRORS (world metres): ends of the wall line, its normal into
// the room, bottom and top. The pane (proyecto.py mirrors) is 6 mm thick, 9 mm off the
// wall: its face is 15 mm in front of the line.
export const MIRRORS=[
  {name:'C01 aseo',a:[15.118,-3.6382],b:[16.700,-3.6382],n:[0,1],bottom:1.10,top:1.96},
  {name:'C02 bano secundario',a:[18.2499,-4.7366],b:[18.2499,-3.6365],n:[-1,0],bottom:1.10,top:1.96},
  {name:'C03 vestidor interior',a:[5.58,-3.6299],b:[6.51,-3.6299],n:[0,1],bottom:.15,top:2.00}
];
const FACE=.0155;

let drawing=false;   // a mirror inside a mirror's reflection keeps its last image
export function cropReflection(THREE,o,{budget=1e6,gap=.001}={}){
  const target=o.getRenderTarget(),virtualCamera=o.camera,textureMatrix=o.material.uniforms.textureMatrix.value;
  target.samples=4;target.dispose();target.scissorTest=true;
  const size=new THREE.Vector2(),crop=new THREE.Matrix4(),pv=new THREE.Matrix4(),edge=new THREE.Vector4();
  const lastEye=new THREE.Vector3(),lastPlane=new THREE.Matrix4();
  let reuseUntil=0,held=null;   // texels of the whole pane, for as long as the eye stays where it is
  const corners=Array.from({length:4},()=>new THREE.Vector4());
  const plane=new THREE.Plane(),normal=new THREE.Vector3(),mirrorPos=new THREE.Vector3(),camPos=new THREE.Vector3(),rot=new THREE.Matrix4();
  const look=new THREE.Vector3(),view=new THREE.Vector3(),aim=new THREE.Vector3(),clip=new THREE.Vector4(),q=new THREE.Vector4();
  o.geometry.computeBoundingBox();const bb=o.geometry.boundingBox;
  virtualCamera.layers.enable(1);   // the visitor's body (avatar.mjs AVATAR_LAYER) shows only in mirrors
  o.onBeforeRender=function(renderer,scene,camera){
    if(drawing)return;
    if(o.userData.inSight&&!o.userData.inSight(camera))return;   // behind walls: keep the last reflection
    mirrorPos.setFromMatrixPosition(o.matrixWorld);camPos.setFromMatrixPosition(camera.matrixWorld);
    rot.extractRotation(o.matrixWorld);normal.set(0,0,1).applyMatrix4(rot);
    view.subVectors(mirrorPos,camPos);
    if(view.dot(normal)>0)return;
    // Rotating at a fixed eye point does not change the rays reflected by
    // the glass. Reuse a complete pane briefly, never a partial screen crop.
    const now=performance.now(),turning=camera.userData.turning;
    if(turning&&now<reuseUntil&&lastEye.distanceToSquared(camPos)<1e-8&&lastPlane.equals(o.matrixWorld))return;
    reuseUntil=0;
    const stayed=lastEye.distanceToSquared(camPos)<1e-8&&lastPlane.equals(o.matrixWorld);
    // Clip the rectangle at the near plane before dividing by w. A corner
    // passing behind the camera used to trigger a full-screen reflection.
    pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(o.matrixWorld);
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    const include=p=>{
      const x=p.x/p.w,y=p.y/p.w;
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    };
    for(let i=0;i<4;i++)corners[i].set(i===1||i===2?bb.max.x:bb.min.x,i<2?bb.min.y:bb.max.y,0,1).applyMatrix4(pv);
    for(let i=0;i<4;i++){
      const a=corners[i],b=corners[(i+1)%4];
      if(a.w>=camera.near)include(a);
      if((a.w>=camera.near)!==(b.w>=camera.near))
        include(edge.lerpVectors(a,b,(camera.near-a.w)/(b.w-a.w)));
    }
    renderer.getDrawingBufferSize(size);
    const mx=4/size.x,my=4/size.y;   // 2 px margin for the bilinear taps
    if(x1<=-1-mx||x0>=1+mx||y1<=-1-my||y0>=1+my||x1<=x0||y1<=y0)return;
    const whole=turning&&corners.every(p=>p.w>camera.near)&&x0> -1.6&&x1<1.6&&y0> -1.6&&y1<1.6;
    if(whole){
      x0-=mx;x1+=mx;y0-=my;y1+=my;
      lastEye.copy(camPos);lastPlane.copy(o.matrixWorld);reuseUntil=now+100;
    }else{
      x0=Math.max(-1,x0-mx);x1=Math.min(1,x1+mx);y0=Math.max(-1,y0-my);y1=Math.min(1,y1+my);
    }
    // The mirrored camera's image is flipped left to right (its right axis is the
    // reflection of the camera's, negated), so the box is cropped at -ox. Cropping at
    // ox only held with the mirror centred on screen: seen from the side, the part of
    // the mirror outside the overlap sampled past the reflection (streaks).
    const sx=2/(x1-x0),sy=2/(y1-y0),ox=(x0+x1)/2,oy=(y0+y1)/2;
    crop.set(sx,0,0,sx*ox, 0,sy,0,-sy*oy, 0,0,1,0, 0,0,0,1);
    // The crop, at screen resolution or at most `budget` pixels when the mirror fills the view (a
    // second full-screen pass: 50 → 39 FPS at 1535 × 1024), fills the lower-left w × h of a target
    // that only grows, in steps of 256 (with its 4x MSAA, a screen-sized one took 86 MB).
    // Match the resolution of the current scene pass without resizing the mirror.
    const pass=renderer.getRenderTarget();
    const bw=(x1-x0)/2*(pass?.width??size.x),bh=(y1-y0)/2*(pass?.height??size.y),k=Math.min(turning?.78:1,Math.sqrt(budget/(bw*bh)));
    let w=Math.min(2048,size.x,Math.ceil(bw*k)),h=Math.min(2048,size.y,Math.ceil(bh*k));
    if(whole){if(stayed&&held)[w,h]=held;else held=[w,h];}else held=null;
    const W=Math.max(target.width,Math.ceil(w/256)*256),H=Math.max(target.height,Math.ceil(h/256)*256);
    if(target.width!==W||target.height!==H)target.setSize(W,H);
    target.viewport.set(0,0,w,h);target.scissor.set(0,0,w,h);
    // Stock Reflector placement of the mirrored camera.
    view.reflect(normal).negate().add(mirrorPos);
    rot.extractRotation(camera.matrixWorld);
    look.set(0,0,-1).applyMatrix4(rot).add(camPos);
    aim.subVectors(mirrorPos,look).reflect(normal).negate().add(mirrorPos);
    virtualCamera.position.copy(view);virtualCamera.up.set(0,1,0).applyMatrix4(rot).reflect(normal);
    virtualCamera.lookAt(aim);virtualCamera.far=camera.far;virtualCamera.updateMatrixWorld();
    virtualCamera.projectionMatrix.multiplyMatrices(crop,camera.projectionMatrix);
    if(whole){
      // What the glass shows depends on where the eye is, not on where it looks. Drawn square on
      // to the pane, each texel is a fixed point of it: a turn never moves the samples, and
      // drawing it again (something may move in the reflection) gives the same picture.
      look.copy(virtualCamera.position).add(normal);virtualCamera.up.set(0,1,0);virtualCamera.lookAt(look);virtualCamera.updateMatrixWorld();
      let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity,d=1;
      for(let i=0;i<4;i++){
        const p=corners[i].set(i===1||i===2?bb.max.x:bb.min.x,i<2?bb.min.y:bb.max.y,0,1).applyMatrix4(o.matrixWorld).applyMatrix4(virtualCamera.matrixWorldInverse);
        l=Math.min(l,p.x);r=Math.max(r,p.x);b=Math.min(b,p.y);t=Math.max(t,p.y);d=-p.z;
      }
      const px=2*(r-l)/w,py=2*(t-b)/h,f=camera.near/d;
      virtualCamera.projectionMatrix.makePerspective((l-px)*f,(r+px)*f,(t+py)*f,(b-py)*f,camera.near,camera.far);
    }
    const u=w/W,v=h/H;
    textureMatrix.set(.5*u,0,0,.5*u, 0,.5*v,0,.5*v, 0,0,.5,.5, 0,0,0,1);
    textureMatrix.multiply(virtualCamera.projectionMatrix).multiply(virtualCamera.matrixWorldInverse).multiply(o.matrixWorld);
    // Oblique near plane on the mirror (Lengyel), as the stock Reflector, but `gap`
    // metres behind the glass instead of the stock clip-space bias (.003). That bias grows
    // with distance: seen along the vanity mirror it let through the wall face 7 mm
    // behind the glass, a flat white slab over half the reflection.
    mirrorPos.addScaledVector(normal,-gap);
    plane.setFromNormalAndCoplanarPoint(normal,mirrorPos).applyMatrix4(virtualCamera.matrixWorldInverse);
    // A mirror sees through the wall behind its virtual eye. Only use
    // partitions on the room side of the reflecting plane as occluders.
    virtualCamera.userData.glass={x:mirrorPos.x,z:mirrorPos.z,nx:normal.x,nz:normal.z};
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    const e=virtualCamera.projectionMatrix.elements;
    q.set((Math.sign(clip.x)+e[8])/e[0],(Math.sign(clip.y)+e[9])/e[5],-1,(1+e[10])/e[14]);
    clip.multiplyScalar(2/clip.dot(q));
    e[2]=clip.x;e[6]=clip.y;e[10]=clip.z+1;e[14]=clip.w;
    virtualCamera.projectionMatrixInverse.copy(virtualCamera.projectionMatrix).invert();
    o.visible=false;drawing=true;
    const current=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel(),xr=renderer.xr.enabled,shadowAuto=renderer.shadowMap.autoUpdate;
    renderer.xr.enabled=false;renderer.shadowMap.autoUpdate=false;
    renderer.setRenderTarget(target);renderer.state.buffers.depth.setMask(true);
    if(renderer.autoClear===false)renderer.clear();
    renderer.render(scene,virtualCamera);
    renderer.xr.enabled=xr;renderer.shadowMap.autoUpdate=shadowAuto;renderer.setRenderTarget(current,face,mip);   // a cube capture's face, not face 0
    if(camera.viewport!==undefined)renderer.state.viewport(camera.viewport);
    o.visible=true;drawing=false;
  };
  return o;
}

// Clear silvered glass: silver behind a near-colourless pane, a plain multiply (the stock
// overlay blend bends HDR values) with the pane's Fresnel at grazing angles.
function silver(o){
  o.material.uniforms.color.value.setRGB(.86,.86,.84);
  o.material.vertexShader=o.material.vertexShader.replace('varying vec4 vUv;','varying vec4 vUv;varying vec3 vMirrorView,vMirrorNormal;')
    .replace('vUv = textureMatrix','vMirrorView=(modelViewMatrix*vec4(position,1.0)).xyz;vMirrorNormal=normalMatrix*vec3(0.0,0.0,1.0);\n\t\t\tvUv = textureMatrix');
  o.material.fragmentShader=o.material.fragmentShader.replace('varying vec4 vUv;',`varying vec4 vUv;varying vec3 vMirrorView,vMirrorNormal;
    vec3 mirrorTint(){
      float c=clamp(abs(dot(normalize(vMirrorView),normalize(vMirrorNormal))),0.0,1.0);
      float F=.04+.96*pow(1.0-c,5.0);
      return F+(1.0-F)*color;
    }`).replace('blendOverlay( base.rgb, color )','base.rgb*mirrorTint()');
  o.material.needsUpdate=true;
}

// enabled(): whether the quality level allows extra mirror passes now.
export function createMirrors(THREE,Reflector,{scene,walls,doors,mirrorSight,enabled}){
  const list=MIRRORS.map(m=>{
    const width=Math.hypot(m.b[0]-m.a[0],m.b[1]-m.a[1]),height=m.top-m.bottom;
    const o=new Reflector(new THREE.PlaneGeometry(width,height),{textureWidth:16,textureHeight:16,clipBias:.003,multisample:0});
    o.name='Espejo '+m.name+' reflejo';o.userData.mirror=m.name;
    o.position.set((m.a[0]+m.b[0])/2+m.n[0]*FACE,(m.bottom+m.top)/2,(m.a[1]+m.b[1])/2+m.n[1]*FACE);
    o.rotation.y=Math.atan2(m.n[0],m.n[1]);
    silver(o);cropReflection(THREE,o,{budget:5e5});
    const sight=mirrorSight({a:m.a,b:m.b},walls);
    o.visible=false;scene.add(o);
    return {o,m,sight};
  });
  return {
    list,
    // Per frame, before rendering: show a mirror only where its reflection is drawn.
    update(camera){
      const on=enabled(),x=camera.position.x,z=camera.position.z;
      for(const {o,m,sight} of list){
        const front=(x-(m.a[0]+m.b[0])/2)*m.n[0]+(z-(m.a[1]+m.b[1])/2)*m.n[1]>FACE;
        o.visible=on&&front&&sight.visible([x,z],doors());
      }
    }
  };
}
