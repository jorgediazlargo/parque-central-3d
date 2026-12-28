// Measure nine regions around the centre of the original layout photo
// once at load time. Skip the grout and the cuts at the edges. This leaves
// a WebGL sampler free on 16-unit devices.
const band=.196;
// The floors of the menu (group «suelo»). `origin` is the setting-out point of
// each H01 in viewer metres; `grid` is [pitch in metres, band / pitch, phase at the
// origin]. Joints fall at 0 and at the band edge of each axis. `axes` lays them at 45°
// (diagonal) or square to the walls (square).
//  actual  1.20 m module, as published since 24/9/2026.
//  modulo90  the same floor with a 0.90 m module (28/12/2026), only to compare the band:
//          band and pale piece shrink with it (17.6 and 72.4 cm instead of 23.5 and 96.5).
//  bilbao  H01 rev05 (22/12/2026): 60 × 60 pieces, 60 × 15 strips and 15 × 15 squares,
//          pitch 0.75. The joints drawn on the plan put the centre of a 60 × 60 piece
//          on the origin (centre of the hallway, on the line of the front door).
//  mandola  wood-look porcelain of wutuobangart (28/12/2026), a 16-ray star with its own
//          border drawn on each piece. 80 × 80 cm is an estimate from the person in the
//          video. A piece is centred on the origin of rev05; there is no separate band.
const diagonal=[Math.SQRT1_2,Math.SQRT1_2,Math.SQRT1_2,-Math.SQRT1_2],square=[1,0,0,1];
export const FLOORS={
  actual:{tipo:0,axes:diagonal,origin:[14.086,-.218],grid:[1.20,band,.098]},
  modulo90:{tipo:0,axes:diagonal,origin:[14.086,-.218],grid:[.90,band,.098]},
  bilbao:{tipo:1,axes:diagonal,origin:[14.2346,-.2209],grid:[.75,.2,.6],map:'./assets/textures/bilbao.webp?v=fa6288e27a'},
  mandola:{tipo:2,axes:square,origin:[14.2346,-.2209],grid:[.80,0,.5],map:'./assets/textures/mandola.webp?v=0780866d3d',colour:true}
};
// Mean sRGB of Iris Ceramica's own photographs of both tones (22/12/2026).
const sRGB=c=>c.map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);
const glsl3=c=>`vec3(${sRGB(c).map(v=>v.toFixed(4))})`;
const ICE=glsl3([224.2,220.1,209.9]),SAND=glsl3([205.3,192.4,175.1]);
export function measureFloorPalette(image){
  const size=image.width;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0);
  const px=ctx.getImageData(0,0,size,size).data;
  const linear=Float32Array.from({length:256},(_,i)=>
    i<=10?i/(255*12.92):((i/255+.055)/1.055)**2.4);
  const sum=new Float64Array(27),count=new Uint32Array(9);
  // The spacing on the axes of the 1254 px source image is 629 pixels.
  const pitch=size*629/1254;
  for(let y=1;y<size;y+=3)for(let x=1;x<size;x+=3){
    const u=(x+y+1-size)/pitch,v=(x-y)/pitch;
    if(Math.max(Math.abs(u),Math.abs(v))>.88)continue;
    if(Math.min(Math.abs(Math.abs(u)-band/2),Math.abs(Math.abs(v)-band/2))<.021)continue;
    const row=Math.abs(u)<band/2?1:u<0?0:2;
    const col=Math.abs(v)<band/2?1:v<0?0:2;
    const region=3*row+col;
    count[region]++;
    for(let c=0;c<3;c++)sum[3*region+c]+=linear[px[4*(y*size+x)+c]];
  }
  canvas.width=canvas.height=0;
  return Float32Array.from(sum,(v,i)=>v/count[Math.floor(i/3)]);
}

const layout=`const float porcelainBand=${band};\n`;
export const porcelainGLSL=layout+`
uniform sampler2D porcelainMap;
const mat2 photoAxes=mat2(1.,1.,1.,-1.)*(314.5/1254.);
vec3 wallPorcelain(vec2 uv) {
  vec2 face=.5-mod(floor(uv),2.);
  vec2 at=vec2(.5)+photoAxes*(face+(fract(uv)-.5)*.79);
  return textureGrad(porcelainMap,at,photoAxes*dFdx(uv)*.79,photoAxes*dFdy(uv)*.79).rgb;
}
`;

export const floorGLSL=layout+`
uniform sampler2D poreMap,stoneGrainMap;
uniform vec3 floorPalette[9];
uniform vec2 floorOrigin;
uniform vec3 floorGrid;
uniform mat2 floorAxes;
uniform float floorKind;   // the "tipo" of FLOORS
// Three areas inside the pale pieces in the owner's 3016 x 194 strip.
// The samples are measured in pixels from the top left. The different
// x/z scales undo the foreshortening. Keep the centre of each cut clear
// of grout. Fade the edges, including any unreliable low-resolution LOD.
float poreCut(vec2 q,vec2 cut,vec2 origin,vec2 size){
  vec2 grid=q+cut;
  // Stagger the windows along the rows. The mask is zero at each
  // boundary so no hard join is visible between adjacent source cuts.
  grid.y+=fract(.381966*floor(grid.x));
  vec2 id=floor(grid);
  vec2 f=fract(grid);
  // Change the orientation of successive cuts along the bedding plane.
  // No synthetic noise or veins. Every mark is in one of the source images.
  vec2 pick=fract(mat2(.425,.651,.781,.325)*id+cut);
  vec2 flip=step(vec2(.5),pick);
  f=mix(f,1.-f,flip);
  vec2 extent=vec2(textureSize(poreMap,0));
  vec2 windowSize=vec2(.86,.8)+pick*vec2(.14,.20);
  vec2 coord=(origin+(f*windowSize+(1.-windowSize)*pick.yx)*size)/extent;
  vec2 signedSize=size*windowSize*(1.-2.*flip);
  vec2 dx=dFdx(q)*signedSize,dy=dFdy(q)*signedSize;
  vec2 margin=min(f,1.-f);
  float mask=smoothstep(.01,.13,min(margin.x,margin.y));
  mask*=1.-smoothstep(3.,10.,max(length(dx),length(dy)));
  // Subtract the neighbourhood average so the light and shadows in the
  // photograph cannot become paint on the floor.
  float local=textureGrad(poreMap,coord,dx/extent,dy/extent).g;
  return (local-textureLod(poreMap,coord,3.55).g)*mask;
}

// Pietra di Bilbao. poreMap holds the vein map (scripts/bilbao_texture.py) while this
// floor is chosen. Ice and Sand share the drawing; Sand has the stronger contrast.
vec3 bilbaoFloor(vec2 p,vec2 uv,out float pore,out vec2 grainSlope){
  vec2 cell=floor(uv),broad=step(vec2(floorGrid.y),fract(uv));
  float ice=broad.x*broad.y;
  vec2 piece=cell*2.+broad;
  vec2 cut=fract(mat2(.617,.457,.313,.743)*piece+.137*piece.yx*piece.x);
  // Every piece is its own cut of the sheet, laid either way round. The strips
  // run along their length.
  vec2 q=uv*floorGrid.x;
  bool turn=ice>.5?cut.x>.5:broad.y>broad.x;
  if(turn)q=q.yx;
  q*=1.-2.*step(.5,fract(cut.yx*7.31));
  vec2 dx=dFdx(uv)*floorGrid.x,dy=dFdy(uv)*floorGrid.x;
  if(turn){dx=dx.yx;dy=dy.yx;}
  float vein=(textureGrad(poreMap,q/1.2+cut,dx/1.2,dy/1.2).g-.5)*3.984;
  vec2 px=dFdx(p),py=dFdy(p);
  vec3 layer=textureGrad(stoneGrainMap,p/1.12+cut,px/1.12,py/1.12).rgb;
  float lightness=dot(layer,vec3(.299,.587,.114)),fine=lightness-128.22/255.;
  vec3 body=mix(${SAND},${ICE},ice)*(1.+.022*(cut.y-.5));
  // About half the colour correction of the current floor's pale pieces: the warm lamps
  // turn Sand pink without it and all of it turns Ice green. The contrast makes up for
  // the film curve.
  body*=vec3(1.028,1.036,.972);
  body*=1.+1.4*mix(.088,.054,ice)*vein*vec3(1.,1.02,1.14)+.30*fine;
  pore=smoothstep(.6,2.6,-vein);
  grainSlope=-clamp(layer.rb-lightness+vec2(1.15,1.92)/255.,-.15,.15)*.30;
  return body;
}

// Mandola. poreMap holds the whole piece in colour (scripts/mandola_texture.py) while this
// floor is chosen. The drawing has the symmetry of the square, so each piece is laid in one of
// its eight positions to break up the repetition of the grain.
vec3 mandolaFloor(vec2 uv,out float pore,out vec2 grainSlope){
  vec2 cell=floor(uv),q=fract(uv)-.5,dx=dFdx(uv),dy=dFdy(uv);
  vec2 cut=fract(mat2(.617,.457,.313,.743)*cell+.137*cell.yx*cell.x);
  vec2 flip=1.-2.*step(.5,fract(cut.yx*7.31));
  bool turn=cut.x>.5;
  if(turn){q=q.yx;dx=dx.yx;dy=dy.yx;}
  q=q*flip+.5;dx*=flip;dy*=flip;
  const vec3 luma=vec3(.2126,.7152,.0722);
  const float texel=1./2048.,mean=.17;
  vec3 body=textureGrad(poreMap,q,dx,dy).rgb;
  float height=dot(body,luma);
  // The dark grain and the joints between the strips are pressed into the tile.
  vec2 slope=vec2(dot(textureGrad(poreMap,q+vec2(texel,0.),dx,dy).rgb,luma),
    dot(textureGrad(poreMap,q+vec2(0.,texel),dx,dy).rgb,luma))-height;
  slope*=flip;
  if(turn)slope=slope.yx;
  grainSlope=floorAxes*clamp(slope/mean,-.5,.5)*.12;
  // Satin glaze: below zero, since the stone floors start from a matte .845.
  pore=mix(-2.6,-.4,smoothstep(.25,.95,1.-height/mean));
  // The warm lamps and the film curve redden and saturate the brown: take back about half.
  return body*vec3(1.04,1.12,1.18)*(1.+.07*(cut.y-.5));
}

vec3 stoneFloor(vec2 p,vec2 uv,out float pore,out vec2 grainSlope){
  if(floorKind>1.5)return mandolaFloor(uv,pore,grainSlope);
  if(floorKind>.5)return bilbaoFloor(p,uv,pore,grainSlope);
  vec2 cell=floor(uv),f=fract(uv);
  vec2 broad=step(vec2(porcelainBand),f);
  float face=broad.x*broad.y;
  ivec2 field=ivec2(1.+(1.-2.*mod(cell,2.))*broad);
  vec3 body=floorPalette[field.x*3+field.y];
  vec2 piece=cell*2.+broad;
  vec2 cut=fract(mat2(.617,.457,.313,.743)*piece);
  float rows=poreCut(p*vec2(3.64,5.25),cut,vec2(1396.,33.),vec2(272.,121.));
  vec2 origin=mix(vec2(663.,52.),vec2(2210.,52.),step(.5,cut.y));
  rows+=.82*poreCut(p*vec2(6.43,8.35),cut.yx+.37,origin,vec2(218.,99.));
  // Mineral detail in luma, measured OpenGL normal in chroma. Read with
  // explicit gradients so the mip level never jumps at a tile boundary.
  vec2 dx=dFdx(p),dy=dFdy(p);
  vec3 layer=textureGrad(stoneGrainMap,p/1.12+cut,dx/1.12,dy/1.12).rgb;
  const vec3 luma=vec3(.299,.587,.114);
  float lightness=dot(layer,luma);
  float fine=lightness-128.22/255.;
  // In a 4K macro view one source pixel can cover several screen pixels.
  // Reuse a smaller cut of the same scan only at sub-millimetre footprints.
  float close=1.-smoothstep(.00017,.00067,min(length(dx),length(dy)));
  if(close>0.){
    vec3 sub=textureGrad(stoneGrainMap,p.yx/.33+cut.yx+.38,dx.yx/.33,dy.yx/.33).rgb;
    fine+=close*(.58*(dot(sub,luma)-128.22/255.)-.14*fine);
  }
  float variation=4.15*rows+fine*(.60+.63*smoothstep(.002,.036,-rows));
  float strength=mix(1.,.68,face);
  pore=smoothstep(.036,.235,-variation);
  body*=mix(vec3(.964,.986,.885),vec3(1.025,1.05,.961),face);
  body+=strength*clamp(variation,-.32,.16);
  vec2 slope=layer.rb-lightness+vec2(1.15,1.92)/255.;
  grainSlope=-clamp(slope,-.15,.15)*strength*(.44+.24*pore);
  return body;
}
`;
