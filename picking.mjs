import {Box3,Matrix4,Mesh,Ray,Vector3} from './assets/three.module.js';

// Large merged meshes can span the whole house. Keep triangle order (including
// front ids) and let Three handle sidedness, UVs and the exact hit as usual.
// Neighbouring indices mostly belong to the same part of a piece of furniture.
const block=48*3;
const version=a=>a.isInterleavedBufferAttribute?a.data.version:a.version;
function build(g){
  const pos=g.attributes.position,index=g.index;
  const inter=pos.isInterleavedBufferAttribute;
  const values=inter?pos.data.array:pos.array,stride=inter?pos.data.stride:pos.itemSize,offset=inter?pos.offset:0;
  const indices=index?.array,point=new Vector3();
  function range(start,end){
    const box=new Box3();
    if(end-start<=block){
      // Avoid millions of attribute lookups in the common float case.
      if(values instanceof Float32Array&&!pos.normalized&&!index?.normalized){
        let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
        for(let i=start;i<end;i++){
          const j=(indices?indices[i]:i)*stride+offset,x=values[j],y=values[j+1],z=values[j+2];
          if(x<x0)x0=x;if(x>x1)x1=x;
          if(y<y0)y0=y;if(y>y1)y1=y;
          if(z<z0)z0=z;if(z>z1)z1=z;
        }
        box.min.set(x0,y0,z0);box.max.set(x1,y1,z1);
      }else for(let i=start;i<end;i++)box.expandByPoint(point.fromBufferAttribute(pos,index?index.getX(i):i));
      return {box,start,end};
    }
    const mid=start+3*Math.floor((end-start)/6);
    const left=range(start,mid),right=range(mid,end);
    return {box:box.copy(left.box).union(right.box),left,right};
  }
  return {root:range(0,index?.count??pos.count),pos,index,pv:version(pos),iv:index?.version};
}

export function preparePicking(scene){
  const trees=new WeakMap(),inverse=new Matrix4(),ray=new Ray(),end=new Vector3(),segment=new Box3();
  const native=Mesh.prototype.raycast;
  function cast(caster,hits){
    const g=this.geometry,tree=trees.get(g);
    // Deforming curtains and fronts extracted on first opening change buffers.
    if(!tree||tree.pos!==g.attributes.position||tree.pv!==version(tree.pos)||
       tree.index!==g.index||tree.iv!==g.index?.version||!Number.isFinite(caster.far))
      return native.call(this,caster,hits);
    inverse.copy(this.matrixWorld).invert();
    ray.copy(caster.ray).applyMatrix4(inverse);
    caster.ray.at(caster.far,end).applyMatrix4(inverse);
    segment.makeEmpty().expandByPoint(ray.origin).expandByPoint(end);
    const {start,count}=g.drawRange;
    const visit=node=>{
      if(!segment.intersectsBox(node.box)||!ray.intersectsBox(node.box))return;
      if(node.left){visit(node.left);visit(node.right);return;}
      const lo=Math.max(start,node.start),hi=Math.min(start+count,node.end);
      if(hi<=lo)return;
      g.setDrawRange(lo,hi-lo);
      native.call(this,caster,hits);
    };
    // raycast is synchronous. Restore even shared geometry before the next draw.
    try{visit(tree.root);}finally{g.setDrawRange(start,count);}
  }
  // The solar study expands some indexed meshes for its per-face UVs.
  // Refresh only replacements, outside the interaction loop.
  const refresh=()=>scene.traverse(o=>{
    if((o.raycast!==native&&o.raycast!==cast)||o.morphTargetInfluences||Array.isArray(o.material))return;
    const g=o.geometry;
    if((g.index?.count??g.attributes.position.count)<1024)return;
    if(!trees.has(g))trees.set(g,build(g));
    o.raycast=cast;
  });
  refresh();
  return refresh;
}
