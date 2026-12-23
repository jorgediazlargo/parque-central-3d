import * as T from './assets/three.module.js';

// Integrate the entrance pupil over frames. Sample opposing pairs so the
// centre of the image doesn't drift while the first few samples settle.
const radical=(i,b)=>{let r=0,k=1/b;while(i){r+=(i%b)*k;i=Math.floor(i/b);k/=b;}return r;};
export class Lens{
  constructor(camera,scene){
    this.cam=camera;this.scene=scene;this.pos=new T.Vector3();this.rot=new T.Quaternion();
    this.proj=new T.Matrix4();this.ray=new T.Raycaster();this.ray.far=7;
    this.count=0;this.focus=3;
  }
  measure(){
    const c=this.cam;c.updateMatrixWorld(true);
    this.ray.setFromCamera({x:0,y:0},c);
    const objects=[];
    this.scene.traverseVisible(o=>{
      if(!o.isMesh||o.material?.visible===false||o.material?.transparent||o.isReflector||o.isSkinnedMesh)return;
      objects.push(o);
    });
    const h=this.ray.intersectObjects(objects,false)[0];
    // Close inspection of fittings, books and cloth. The pupil radius
    // below scales down with subject distance to keep near shots stable.
    // With no close subject on the terrace, focus beyond the balustrade.
    if(!h&&c.position.z<-8.45&&this.ray.ray.direction.z<-.1){this.focus=32;return;}
    this.focus=T.MathUtils.clamp(h?-h.point.clone().applyMatrix4(c.matrixWorldInverse).z:4.2,.14,5.2);

  }
  begin(w,h,changed,enabled,shade,moveLens=true){
    const c=this.cam;
    if(changed||!enabled||this.shade!==shade||this.pos.distanceToSquared(c.position)>1e-8||
       this.rot.angleTo(c.quaternion)>.00004||!this.proj.equals(c.projectionMatrix))this.count=0;
    this.shade=shade;this.pos.copy(c.position);this.rot.copy(c.quaternion);this.proj.copy(c.projectionMatrix);
    // count weighs the mean and may be held back; the samples go on, never repeating a few.
    if(!this.count)this.index=0;
    this.count++;const n=this.index++;
    if(!n)return 0;
    // Touch mode accumulates lighting samples at a fixed pinhole.
    if(!moveLens)return radical(n,2);
    if(n===1)this.measure();
    const i=Math.ceil(n/2),sign=n%2?1:-1;
    const a=2*Math.PI*radical(i,3),r=sign*Math.sqrt(radical(i,2))*Math.min(.0016,this.focus*.00054);
    const dx=r*Math.cos(a),dy=r*Math.sin(a),p=c.projectionMatrix.elements;
    c.translateX(dx);c.translateY(dy);
    // Off-axis frustum. The principal plane at the focus distance stays
    // registered. The last term samples the footprint of a sensor pixel.
    p[8]+=-dx*p[0]/this.focus+sign*(radical(i,5)-.5)*1.4/w;
    p[9]+=-dy*p[5]/this.focus+sign*(radical(i,7)-.5)*1.4/h;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    return radical(n,2);
  }
  end(){
    const c=this.cam;c.position.copy(this.pos);
    c.projectionMatrix.copy(this.proj);c.projectionMatrixInverse.copy(this.proj).invert();
    c.updateMatrixWorld(true);
  }
}
