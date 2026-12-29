// cambia: only the bricks that touch one of these are marked again; the others keep the marks of `antes`
globalThis.marcaSolido=(D,uno,cambia,antes)=>{const [X,Y,Z]=D,N=X*Y*Z,by=new Uint8Array(uno.buffer,uno.byteOffset),ix=new Uint32Array(N),cerca=new Uint8Array(N),P=new Uint16Array(256),M=0x1ff8;let con=0;
 for(let i=0;i<N;i++)ix[i]=uno[i]&0xffffff;for(let z=0,i=0;z<Z;z++)for(let y=0;y<Y;y++)for(let x=0;x<X;x++,i++)if(cambia?cambia[i]:ix[i])for(let c=Math.max(0,z-1);c<=Math.min(Z-1,z+1);c++)for(let b=Math.max(0,y-1);b<=Math.min(Y-1,y+1);b++)for(let a=Math.max(0,x-1);a<=Math.min(X-1,x+1);a++)cerca[(c*Y+b)*X+a]=1;
 for(let z=0,i=0;z<Z;z++)for(let y=0;y<Y;y++)for(let x=0;x<X;x++,i++){uno[i]=ix[i];if(!cerca[i]){if(cambia)uno[i]=(uno[i]|antes[i]<<24)>>>0;continue;}P.fill(0);
  for(let c=-1;c<=1;c++)for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const u=x+a,v=y+b,w=z+c;if(u<0||v<0||w<0||u>=X||v>=Y||w>=Z)continue;const e=ix[(w*Y+v)*X+u];if(!e)continue;const at=(N+(e-1)*16)*4,k1=c>0?4:8,j1=b>0?4:8;
   for(let k=c<0?4:0;k<k1;k++)for(let j=b<0?4:0;j<j1;j++){const r=by[at+k*8+j];if(r)P[(c*8+k+4)<<4|(b*8+j+4)]|=a<0?r>>>4:a>0?r<<12:r<<4;}}
  let f=0;for(let k=3;k<=12&&f<63;k++)for(let o=k<<4|3,t=o+10;o<t;o++){const r=P[o],l=~r&M;if(!l)continue;const p=P[o-1],q=P[o+1],g=P[o-16],h=P[o+16];
   const pp=p|p<<1|p>>>1,qq=q|q<<1|q>>>1,gg=g|g<<1|g>>>1,hh=h|h<<1|h>>>1,rr=r|r<<1|r>>>1,nx=P[o-17]|g|P[o-15]|p|q|P[o+15]|h|P[o+17];
   if((r<<1|r<<2|r<<3)&l&nx)f|=1;if((r>>>1|r>>>2|r>>>3)&l&nx)f|=2;if((p|P[o-2]|P[o-3])&l&(gg|rr|hh))f|=4;if((q|P[o+2]|P[o+3])&l&(gg|rr|hh))f|=8;if((g|P[o-32]|P[o-48])&l&(pp|rr|qq))f|=16;if((h|P[o+32]|P[o+48])&l&(pp|rr|qq))f|=32;}
  if(f){con++;uno[i]=(uno[i]|f<<24)>>>0;}}
 return con;};
