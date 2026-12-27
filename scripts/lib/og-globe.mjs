/**
 * Orthographic picture of Mars for the social preview (build-og-image.mjs): MOLA relief with 1 km and 5 km contours,
 * and the mean MARCI water-ice cloud optical depth within 15 days of DAY (Ls 83 deg, the aphelion cloud belt).
 * Small gaps in the cloud mean are filled from their neighbours; clouds fade out south of 48-34 deg S, where the
 * polar night begins. This is an illustration: the map itself shows each day as measured.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import sharp from 'sharp';

const DAY = '2021-08-08';

/** Returns { png, pins }: the W x H picture and the pixel positions of the visible landmarks. */
export async function renderGlobe({ mola, W, H, CX, CY, R, LAT0, LON0 }) {
const EW=5760,EH=2880; const raw=Buffer.from(fs.readFileSync(mola)); raw.swap16();
let el=Float32Array.from(new Int16Array(raw.buffer,raw.byteOffset,EW*EH)); // metres, lon 0..360E, north first
function blur(src,w,h,r,wrap=true){const o=new Float32Array(src.length),t=new Float32Array(src.length);const k=[];let s=0;for(let i=-r*2;i<=r*2;i++){const v=Math.exp(-i*i/(2*r*r));k.push(v);s+=v}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=0;for(let i=0;i<k.length;i++){let q=x+i-r*2;q=wrap?(q+w)%w:Math.min(w-1,Math.max(0,q));v+=k[i]*src[y*w+q]}t[y*w+x]=v/s}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=0;for(let i=0;i<k.length;i++)v+=k[i]*t[Math.min(h-1,Math.max(0,y+i-r*2))*w+x];o[y*w+x]=v/s}return o}
const elS=blur(el,EW,EH,3);
// clouds
const dir='src/assets/data/datasets/marci-my36/',m=JSON.parse(fs.readFileSync(dir+'meta.json')),np=m.encoding.planes.length,N=720*360;
const sum=new Float32Array(N),cnt=new Float32Array(N);
for(const f of m.frames){const d=(Date.parse(f.date.slice(0,10))-Date.parse(DAY))/864e5;if(Math.abs(d)>15)continue;const b=zlib.gunzipSync(fs.readFileSync(dir+m.chunks[f.chunk].file));const p=n=>{const o=(f.slot*np+m.encoding.planes.indexOf(n))*N;return b.subarray(o,o+N)};const v=p('value'),c=p('cap');for(let i=0;i<N;i++)if(v[i]!==m.encoding.noData&&!(c[i]>0)){sum[i]+=v[i]*m.encoding.scale;cnt[i]++}}
let num=new Float32Array(N),den=new Float32Array(N);for(let i=0;i<N;i++){num[i]=cnt[i]?sum[i]/cnt[i]:0;den[i]=cnt[i]>0?1:0}
num=blur(num,720,360,1);den=blur(den,720,360,1);const n2=blur(num,720,360,6),d2=blur(den,720,360,6);for(let i=0;i<N;i++)if(den[i]<.98){const f=1-den[i];num[i]+=f*(d2[i]>0.02?n2[i]/d2[i]:0);den[i]=d2[i]>.02?1:den[i]}
const lon0grid=-180;
const samp=(A,w,h,x,y)=>{x=((x%w)+w)%w;y=Math.min(h-1.001,Math.max(0,y));const x0=x|0,y0=y|0,x1=(x0+1)%w,fx=x-x0,fy=y-y0;return (A[y0*w+x0]*(1-fx)+A[y0*w+x1]*fx)*(1-fy)+(A[(y0+1)*w+x0]*(1-fx)+A[(y0+1)*w+x1]*fx)*fy};
const rad=Math.PI/180,sl=Math.sin(LAT0*rad),cl=Math.cos(LAT0*rad);
const E=new Float32Array(W*H).fill(NaN),Hs=new Float32Array(W*H),Cl=new Float32Array(W*H),Z=new Float32Array(W*H),La=new Float32Array(W*H),Lo=new Float32Array(W*H);
for(let j=0;j<H;j++)for(let i=0;i<W;i++){const x=(i+.5-CX)/R,y=(CY-j-.5)/R,r2=x*x+y*y;if(r2>=1)continue;const z=Math.sqrt(1-r2),k=j*W+i;
 const Y=y*cl+z*sl,Zz=z*cl-y*sl,lat=Math.asin(Y)/rad,lon=LON0+Math.atan2(x,Zz)/rad;Z[k]=z;La[k]=lat;Lo[k]=lon;
 const ex=(((lon%360)+360)%360)*16-.5,ey=(90-lat)*16-.5;E[k]=samp(elS,EW,EH,ex,ey);
 const s=1.6,c=Math.max(.15,Math.cos(lat*rad));const dx=(samp(el,EW,EH,ex+s/c,ey)-samp(el,EW,EH,ex-s/c,ey)),dy=(samp(el,EW,EH,ex,ey+s)-samp(el,EW,EH,ex,ey-s));
 const g=6/(2*s*3705);const nx=-dx*g,ny=dy*g,nl=Math.hypot(nx,ny,1);Hs[k]=(nx*-.62+ny*.5+.6)/nl; // light from the north-west
 const gx=(lon-lon0grid)*2-.5,gy=(90-lat)*2-.5,d=samp(den,720,360,gx,gy);let tau=d>.05?samp(num,720,360,gx,gy)/d:0;Cl[k]=tau*Math.min(1,Math.max(0,(lat+48)/14))*Math.min(1,d*1.2)}
const ss=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)};
const base=Buffer.alloc(W*H*3),glow=Buffer.alloc(W*H*3);const mix=(p,q,t)=>p.map((v,i)=>v+(q[i]-v)*t);
const line=(v,step,gx,gy,w)=>{const g=Math.hypot(gx,gy)/step;const f=Math.abs(v/step-Math.round(v/step));return (1-ss(w*.5,w*.5+1,f/Math.max(g,1e-9)))*(1-ss(.22,.5,g))};
for(let j=0;j<H;j++)for(let i=0;i<W;i++){const k=j*W+i;const dist=Math.hypot(i+.5-CX,j+.5-CY)/R;let c=[4,7,14],gl=[0,0,0];
 // stage: a slight blue depth behind the planet
 const amb=Math.exp(-Math.max(0,dist-1)*2.4);c=[4+7*amb,7+15*amb,14+34*amb];
 if(dist>=1){const h=Math.exp(-(dist-1)*26);c=[c[0]+60*h*.55,c[1]+125*h*.55,c[2]+215*h*.55]}
 else{const e=E[k],t=ss(-6000,14000,e);c=mix([5,13,31],[30,58,104],t);const sh=.38+Hs[k]*1.02;c=c.map(v=>v*sh);
  const kx=i>0&&i<W-1&&!isNaN(E[k-1])&&!isNaN(E[k+1])?(E[k+1]-E[k-1])/2:1e6,ky=j>0&&j<H-1&&!isNaN(E[k-W])&&!isNaN(E[k+W])?(E[k+W]-E[k-W])/2:1e6;
  const limb=ss(.08,.45,Z[k]);let L=Math.max(line(e,1000,kx,ky,.9)*.42,line(e,5000,kx,ky,1.7)*.85)*limb;
  const gla=line(La[k],30,(La[k]-(La[k-1]||La[k])),(La[k]-(La[k-W]||La[k])),1.1)*.16*limb;
  const lc=[126,180,255];c=mix(c,lc,Math.max(L*.95,gla));gl=lc.map(v=>v*L*.3);
  const x=Cl[k]/.62,al=Math.pow(ss(.06,.95,x),.8)*.93;const cc=mix([88,146,238],[248,252,255],ss(.2,1.05,x));const shade=.86+.2*Math.min(1,Math.max(0,Hs[k]));
  c=mix(c,cc.map(v=>Math.min(255,v*shade)),al);gl=gl.map((v,q)=>v*(1-al)+cc[q]*al*al*.42);
  const rim=Math.pow(1-Z[k],3.2);c=[c[0]+105*rim,c[1]+165*rim,c[2]+240*rim];gl=[gl[0]+50*rim,gl[1]+95*rim,gl[2]+160*rim];
  const nx=(i-CX)/R,ny=(j-CY)/R;const lit=.52+.55*ss(-.75,.7,-nx*.62-ny*.5+Z[k]*.55);c=c.map(v=>v*lit)}
 for(let q=0;q<3;q++){base[k*3+q]=Math.min(255,Math.max(0,c[q]+Math.random()*1.4-.7));glow[k*3+q]=Math.min(255,gl[q])}}
const R3={raw:{width:W,height:H,channels:3}};const g1=await sharp(glow,R3).blur(6).raw().toBuffer(),g2=await sharp(glow,R3).blur(34).raw().toBuffer();
for(let i=0;i<base.length;i++){const s=1-(1-base[i]/255)*(1-g1[i]/255*.34)*(1-g2[i]/255*.42);base[i]=Math.min(255,s*255+(Math.random()-.5))}
const png = await sharp(base, R3).png().toBuffer();
const P={olympus:[18.65,-133.8],ascraeus:[11.9,-104.5],pavonis:[1.5,-112.9],arsia:[-8.4,-120.1],alba:[40.5,-109.6],marineris:[-13.7,-59.2],curiosity:[-4.8,137.4],elysium:[25,147.2],hellas:[-42.4,70.5]};
const pos={};for(const[n,[la,lo]]of Object.entries(P)){const d=(lo-LON0)*rad,x=Math.cos(la*rad)*Math.sin(d),y=Math.sin(la*rad)*cl-Math.cos(la*rad)*Math.cos(d)*sl,z=Math.sin(la*rad)*sl+Math.cos(la*rad)*Math.cos(d)*cl;if(z>0)pos[n]=[Math.round(CX+x*R),Math.round(CY-y*R)]}
return { png, pins: pos };
}
