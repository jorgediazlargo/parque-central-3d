// Centrelines traced in the same grid as the buildings. Variable heights,
// broken silhouettes and elliptical clusters avoid camera-facing tree cards.
export function arbolado({point,frame,shift,spot,vertex,tri,rand,pick,box,rect,lamp}){
  const greens=[0x4d592f,0x43532a,0x79773e,0x586332,0x495638,0x38472c,0x6b703a];
  function trunk(p,h,r){
    const f=frame(p,shift(p,1,0));
    box(rect(f,-r,-r,2*r,2*r),.02,h,0x61503a);
    spot(p,r*10,.83);
  }
  function spray(p,y,r,color,t){
    const a=rand()*Math.PI,c=Math.cos(a),s=Math.sin(a);
    // Near-vertical quads were edge-on from the 13th floor, leaving dark
    // spikes around the skyline of the hedge. Preserve a little projected
    // area from above without changing batch sizes or the planting plan.
    const lean=rand()*2-1,k=Math.sign(lean)*(.24+.54*Math.abs(lean));
    const h=(.41+rand()*.41)*r,tilt=.32*Math.sin(a*7);
    const leaf=(x,z,v,u)=>vertex(shift(p,r*(x*c-z*s*k),r*(x*s+z*c*k)),y+(z+x*tilt)*h,color,t*v,8,0,u,(1+z)*.5);
    const start=leaf(-1,-1,.54,0);
    leaf(1,-1,.63,1);leaf(1,1,1.43,1);leaf(-1,1,1.31,0);
    tri(start,start+1,start+2);tri(start,start+2,start+3);
  }
  function crown(p,height,r,far=false){
    trunk(p,height*.89,.14);
    const color=pick(greens);
    spot(p,1.49*r,.75);
    const count=far?18:42;
    for(let i=0;i<count;i++){
      const a=i*2.39996,spread=r*Math.sqrt(i/count)*.92;
      const centre=shift(p,Math.cos(a)*spread,Math.sin(a)*spread);
      const y=height+.54*r-.84*spread*spread/r+r*(rand()-.5)*.69;
      const scale=r*(.31+rand()*.34)*(far?1.26:.95);
      const light=(.93+rand()*.57)*(1.36-.61*spread/r+.27*Math.cos(a));
      if(i%3===0){
        const n=vertex(shift(p,-.096,0),height*.52,0x453222);
        vertex(shift(p,.096,.06),height*.52,0x564738);
        vertex(centre,y,0x573f2e);tri(n,n+1,n+2);
      }
      spray(centre,y,scale,color,light);
      spray(centre,y-.39*r,scale,color,light*.55);
    }
  }
  // The broad palms on the avenue read cooler than the garden row in the
  // terrace panorama. Reuse the same 27 rachises and the same random draws.
  const garden=[0x5c6b36,0x4c5f32,0x747b45,0x606d30];
  const avenue=[0x657051,0x535f40,0x798260,0x647046];
  function palm(p,h,r){
    trunk(p,h,.205);
    spot(shift(p,-h*.34,h*.16),r*1.65,.78);
    for(let i=0;i<27;i++){
      const a=2.39996*i+rand()*.29,dx=Math.cos(a),dz=Math.sin(a);
      const age=i/26,reach=r*(.41+.38*rand()+.31*Math.sin(age*2.7));
      const rise=r*(1.93-age),fall=r*(1.05+.71*age);
      const shade=(1.48-.93*age)*(.76+rand()*.5);
      const color=pick(r>4?avenue:garden);
      const twist=.083*r*Math.sin(a*5+h);
      function leaf(t,lateral,drop,tone){
        const d=reach*t;
        lateral+=twist*t*t;
        return vertex(shift(p,d*dx-lateral*dz,d*dz+lateral*dx),h+t*(rise-t*fall)-drop,color,shade*tone,6);
      }
      let prev=leaf(0,0,0,.62);
      for(let j=1;j<=8;j++){
        const t=j/8,k=Math.sin(Math.PI*(t-.04))*r,w=k*.133;
        const tip=leaf(t,0,0,1.16);
        for(const s of [-1,1]){
          const roll=s*Math.sin(a+2.6*t),length=1+.14*Math.sin(i+3*j+s);
          const side=leaf(t+.042,s*w*length,k*(.097+.032*roll),.77+.09*roll);
          const edge=leaf(t+.114,s*w*.78*length,k*(.143+.032*roll),.83+.11*roll);
          tri(prev,tip,side);tri(tip,side,edge);
        }
        prev=tip;
      }
    }
  }
  // Arc on the southern edge of the gardens, two levels of planting.
  for(let i=0;i<=36;i++){
    const t=i/36,u=303+555*t,v=770+274*t-313*t*t;
    palm(point(u,v),9.1+rand()*2.95,2.52+rand()*.64);
    if(!(i%3))lamp(point(u,v-14),3.7);
    if(i>19)crown(point(u,v+19),3.7+rand(),2.29+rand());
  }
  const lines=[
    // Endpoints, pitch in metres, typical crown height and radius.
    [602,903,838,774,6.6,4.7,2.74],[611,942,827,823,8.35,4.55,2.6],
    [292,794,558,862,7.5,6.7,4.3],[292,854,548,916,8.6,6.2,4.33],
    [60,917,135,366,7,9,4.7],[137,355,248,112,7,8,4.6],
    [269,111,496,50,6,6.7,4.2],[179,667,505,508,6.7,7.63,4.7],
    [851,698,743,492,6.33,6.1,2.52],[733,472,644,299,7,7.11,4.25],
    [599,270,483,15,7,9,5.6],[682,247,574,4,8,9,5.5],
    [608,437,741,682,8,4.35,2.46],[345,531,287,727,6.79,4.61,2.88],
    [363,534,429,272,7.6,4.2,2.61],[232,485,306,211,7.2,5.4,2.95],
    [926,459,1225,304,8.7,7.6,4.66],[967,548,1220,394,7.6,9,5.54],
    [918,496,1012,656,8,7.33,3.8],[242,686,181,913,7,6,3.2],
    [88,937,246,1263,6,6.2,3.46],[218,935,468,988,8,7,4.64],
    [455,984,623,1111,10,5.7,3.48],[222,929,317,1229,9,6.7,4.1]
  ];
  for(const [u,v,x,y,step,h,r] of lines){
    const f=frame(point(u,v),point(x,y));
    for(let k=0;k<f.length;k+=step){
      const p=f.at(k,rand()*2.6-1.3);
      crown(p,h*(.78+.38*rand()),r*(.76+.49*rand()),Math.hypot(...p)>125);
    }
  }
  for(const [x,y] of [[425,723],[478,747],[616,712],[674,755],[498,621],[533,639],[556,589],
    [518,789],[711,723],[355,728],[328,706],[279,842],[505,863],[599,847],[447,859],
    [581,675],[399,574],[668,440],[645,395],[934,886],[950,914]])
    crown(point(x,y),4.5+rand()*3,2.41+rand()*2.2);
  // Scattered stone pines in the larger beds.
  for(const [x,y,r] of [[455,698,5],[496,595,6],[434,640,4.6],[584,660,4.7],
    [622,715,3.2],[674,754,4.1],[381,736,3.7],[336,687,4],[547,760,4.1],[387,587,5],
    [467,630,3.8],[358,612,3.3],[565,632,4.1],[637,654,3.5],[627,687,3.9],
    [281,709,3.9],[202,786,4.8],[196,824,5],[457,980,5],[517,985,4],[644,783,3.3],
    [179,887,4.5],[107,770,4],[210,589,3.5],[191,616,4],[645,527,5]]){
    crown(point(x,y),r*.86+rand()*2.15,r);
  }
  // Clipped hedges, perennial beds, the dense shade below the palms.
  for(const [u,v,x,y,r] of [
    [318,776,475,819,3],[480,819,665,807,2],[663,813,854,740,2],
    [285,821,560,899,4.6],[600,895,827,770,3.8],[588,883,630,809,3],
    [633,808,786,759,2.1],[654,850,777,785,3.5],[345,754,440,789,2.5],
    [353,744,394,671,2.55],[392,711,460,747,2],[397,690,468,720,1.6],
    [490,730,554,758,2.1],[489,701,553,733,1.9],[475,767,530,795,3],
    [558,803,584,704,1.5],[600,702,706,760,2],[612,688,647,605,2],
    [621,586,698,655,2.5],[718,682,768,746,2],[469,657,549,641,2.1],
    [505,596,589,564,2],[606,563,727,690,1.4],[538,649,678,730,1.6],
    [420,569,514,520,3.2],[261,510,359,544,2.3],[222,591,312,604,3],
    [225,553,343,579,3],[185,652,155,888,3],[192,748,270,793,3.5],
    [946,702,811,423,1.4],[914,620,876,547,1.42],[246,913,459,975,2.6]
  ]){
    const f=frame(point(u,v),point(x,y));
    const tint=pick(greens);
    for(let k=0;k<f.length;k+=.85){
      const p=f.at(k,rand()*r-r*.5);
      const h=(.32+rand()*.36)*r;
      spot(p,r*1.38,.83);
      for(let j=0;j<5;j++)spray(shift(p,rand()-.5,rand()-.5),h*.6,(.47+rand()*.25)*r,tint,.86+rand()*.62);
    }
  }
  for(const [u,v] of [[509,765],[484,759],[542,766],[957,721],[982,707],[1005,688],[941,700],
    [911,670],[866,571],[837,532],[807,501],[781,439],[750,362],[604,61],[579,45]])
    palm(point(u,v),8.6+rand()*2.6,4.09+rand());
}

// A small, mipmapped cluster shared by the outer shoots. Light comes
// through the gaps between leaves even in the orthographic shadow pass.
export function foliage(T){
  const n=128,bytes=new Uint8Array(n*n*4);
  let seed=873;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<94;i++){
    const a=2.4*i,r=51*Math.sqrt(rand());
    const x=64+Math.cos(a)*r,y=64+Math.sin(a)*r;
    const light=55+rand()*105+y*.39;
    for(let j=0;j<38;j++){
      const b=2.4*j,d=12*Math.sqrt(rand());
      const u=Math.round(x+Math.cos(b)*d),v=Math.round(y+Math.sin(b)*d);
      const c=Math.min(255,light*(.36+rand()*1.08));
      for(let k=-1;k<=1;k++)for(let l=-1;l<=1;l++){
        if(k*k+l*l>1&&rand()>.42)continue;
        const t=((v+l)*n+u+k)*4;
        bytes[t]=bytes[t+1]=bytes[t+2]=c;bytes[t+3]=255;
      }
    }
  }
  const tex=new T.DataTexture(bytes,n,n);
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;
  return tex;
}
