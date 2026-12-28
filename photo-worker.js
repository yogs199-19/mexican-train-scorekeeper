function detectPips(data,w,h,sensitivity=50,scaleMode="auto"){
 const W=w+1,N=(w+1)*(h+1);
 const val=new Uint32Array(N), chrom=new Uint32Array(N);
 for(let y=1;y<=h;y++){let v=0,c=0;for(let x=1;x<=w;x++){
  let p=((y-1)*w+x-1)*4,r=data[p],g=data[p+1],b=data[p+2],m=Math.min(r,g,b),M=Math.max(r,g,b);
  v+=m;c+=M-m; const q=y*W+x;val[q]=val[q-W]+v;chrom[q]=chrom[q-W]+c;
 }}
 function avg(ii,x,y,r){x=Math.round(x);y=Math.round(y);r=Math.round(r);const x1=Math.max(0,x-r),y1=Math.max(0,y-r),x2=Math.min(w,x+r+1),y2=Math.min(h,y+r+1);return (ii[y2*W+x2]-ii[y1*W+x2]-ii[y2*W+x1]+ii[y1*W+x1])/((x2-x1)*(y2-y1))}
 let radii=[4,5.5,7,9,11.5,14,17,21,26,32];if(scaleMode==="small")radii=radii.filter(r=>r<=11.5);if(scaleMode==="large")radii=radii.filter(r=>r>=11.5);
 const candidates=[], adjust=(sensitivity-50)*0.28;
 for(const r of radii){
 const step=Math.max(2,Math.round(r/3)),rad=Math.ceil(r*1.65);
 let offsets=Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)]),patch=Math.max(1,Math.round(r*.16)),innerR=Math.max(1,Math.round(r*.46)),delta=19-adjust;
 const strength=new Float32Array(Math.ceil(w/step)*Math.ceil(h/step)),cols=Math.ceil(w/step),rows=Math.ceil(h/step);
 for(let gy=Math.ceil(rad/step);gy<rows-Math.ceil(rad/step);gy++){let y=gy*step;for(let gx=Math.ceil(rad/step);gx<cols-Math.ceil(rad/step);gx++){let x=gx*step;
 const core=avg(val,x,y,innerR);
 if(core>210+adjust)continue;
 // inexpensive first pass using square annulus
 const outer=avg(val,x,y,Math.round(r*1.35));
 if(outer-core<11-adjust*.24)continue;
 let dsum=0, good=0, white=0, brightSum=0, shape=0, cs=0;
 for(const [ox,oy] of offsets){
  const ix=x+ox*r*.54,iy=y+oy*r*.54,xx=x+ox*r*1.34,yy=y+oy*r*1.34;
  const a=avg(val,ix,iy,patch),b=avg(val,xx,yy,patch),c=avg(chrom,xx,yy,patch);
  const d=b-a;dsum+=Math.max(-30,Math.min(150,d));brightSum+=b;cs+=c;
  if(d>delta)good++;
  if(c<47+adjust&&b>65-adjust)white++;
  if(b>core+delta)shape++;
 }
 // regular blobs with a lighter, neutral surround, not long straight lines
 const vivid=avg(chrom,x,y,innerR)>100;
 if(good<(vivid?6:8) || shape<(vivid?6:8) || white<(vivid?4:7) || brightSum/12<75-adjust || cs/12>(vivid?100:53)+adjust)continue;
 let score=dsum/12 + good*2.2 + white*.9 + shape*1.2;
 if(score<43-adjust)continue;
 strength[gy*cols+gx]=score;
 }}
 for(let gy=1;gy<rows-1;gy++)for(let gx=1;gx<cols-1;gx++){
  let s=strength[gy*cols+gx];if(!s)continue;
  let best=true;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if((dx||dy)&&strength[(gy+dy)*cols+gx+dx]>s)best=false;
  if(best)candidates.push({x:gx*step,y:gy*step,r,s});
 }
 }
 candidates.sort((a,b)=>b.s-a.s);
 const chosen=[];
 function shapeCheck(p){
   let {x,y,r}=p,ring=[];
   for(let k=0;k<16;k++){let a=k*Math.PI/8;ring.push(avg(val,x+Math.cos(a)*r*1.35,y+Math.sin(a)*r*1.35,Math.max(1,r*.15)))}
   ring.sort((a,b)=>a-b);
   const center=avg(val,x,y,Math.max(1,r*.38)),outside=ring[10];
   if(outside-center<18-adjust)return null;
   const cut=center+.48*(outside-center),lim=Math.ceil(r*1.85),side=lim*2+1,x0=x-lim,y0=y-lim;
   if(x0<0||y0<0||x+lim>=w||y+lim>=h)return null;
   const visited=new Uint8Array(side*side),queue=[lim*side+lim];
   const pixel=(a,b)=>{let ix=((y0+b)*w+x0+a)*4;return Math.min(data[ix],data[ix+1],data[ix+2])};
   if(pixel(lim,lim)>cut){let best=Infinity,seed=-1;for(let a=lim-Math.floor(r*.4);a<=lim+Math.floor(r*.4);a++)for(let b=lim-Math.floor(r*.4);b<=lim+Math.floor(r*.4);b++){let v=pixel(a,b);if(v<best){best=v;seed=b*side+a}}if(best>cut)return null;queue[0]=seed;}
   visited[queue[0]]=1;let xmin=side,xmax=0,ymin=side,ymax=0,sx=0,sy=0,area=0;
   for(let n=0;n<queue.length;n++){
    let a=queue[n]%side,b=Math.floor(queue[n]/side);
    if(a===0||b===0||a===side-1||b===side-1)return null;
    area++;sx+=a;sy+=b;xmin=Math.min(xmin,a);xmax=Math.max(xmax,a);ymin=Math.min(ymin,b);ymax=Math.max(ymax,b);
    for(let [da,db] of [[1,0],[-1,0],[0,1],[0,-1]]){let aa=a+da,bb=b+db,z=bb*side+aa;if(!visited[z]&&pixel(aa,bb)<=cut){visited[z]=1;queue.push(z)}}
   }
   const bw=xmax-xmin+1,bh=ymax-ymin+1,ratio=bw/bh,fill=area/(bw*bh),eff=Math.sqrt(area/Math.PI),cx=x0+sx/area,cy=y0+sy/area;
   if(ratio<.65||ratio>1.55||fill<.53||eff<r*.56||eff>r*1.35||Math.hypot(cx-x,cy-y)>r*.5)return null;
   return {x:cx,y:cy,r:eff,s:p.s};
 }

 for(const p of candidates){if(chosen.some(q=>(p.x-q.x)**2+(p.y-q.y)**2<(Math.max(p.r,q.r)*.85)**2))continue;let q=shapeCheck(p);if(q&&!chosen.some(c=>Math.hypot(c.x-q.x,c.y-q.y)<Math.max(c.r,q.r)*1.15))chosen.push(q)}
 // Supplement very saturated colours (e.g. yellow next to other yellow dots).
 const mask=new Uint8Array(w*h);
 for(let j=0;j<mask.length;j++){let p=4*j;mask[j]=Math.max(data[p],data[p+1],data[p+2])-Math.min(data[p],data[p+1],data[p+2])>140-adjust*.4?1:0}
 for(let j=0;j<mask.length;j++)if(mask[j]){
  let queue=[j];mask[j]=0;let xmin=w,xmax=0,ymin=h,ymax=0,sx=0,sy=0;
  for(let k=0;k<queue.length;k++){let ix=queue[k],x=ix%w,y=Math.floor(ix/w);sx+=x;sy+=y;xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);
    if(x&&mask[ix-1]){mask[ix-1]=0;queue.push(ix-1)}
    if(x<w-1&&mask[ix+1]){mask[ix+1]=0;queue.push(ix+1)}
    if(y&&mask[ix-w]){mask[ix-w]=0;queue.push(ix-w)}
    if(y<h-1&&mask[ix+w]){mask[ix+w]=0;queue.push(ix+w)}
  }
  const n=queue.length,bw=xmax-xmin+1,bh=ymax-ymin+1,r=Math.sqrt(n/Math.PI),x=sx/n,y=sy/n;
  if(r<3||r>34||bw/bh<.65||bw/bh>1.55||n/(bw*bh)<.5||x-r*2<0||x+r*2>=w||y-r*2<0||y+r*2>=h)continue;
  if(chosen.some(p=>Math.hypot(x-p.x,y-p.y)<Math.max(r,p.r)*1.25))continue;
  let neutral=0;for(let i=0;i<12;i++){let a=i*Math.PI/6,xx=x+Math.cos(a)*r*1.5,yy=y+Math.sin(a)*r*1.5;if(avg(chrom,xx,yy,1)<47+adjust&&avg(val,xx,yy,1)>65-adjust)neutral++}
  if(neutral>=5)chosen.push({x,y,r,s:50});
 }
 const med=chosen.map(p=>p.r).sort((a,b)=>a-b)[Math.floor(chosen.length/2)];
 return chosen.filter(p=>{
 if(!(p.r>med*.54&&p.r<med*1.85))return false;
 // Brown wood visible in the small space between tiles can look circular.
 // At high sensitivity leave ambiguous marks in for manual review.
 const q=Math.max(1,Math.round(p.r*.45));let R=0,G=0,B=0,n=0;
 for(let yy=Math.max(0,Math.round(p.y)-q);yy<=Math.min(h-1,Math.round(p.y)+q);yy++)for(let xx=Math.max(0,Math.round(p.x)-q);xx<=Math.min(w-1,Math.round(p.x)+q);xx++){let j=(yy*w+xx)*4;R+=data[j];G+=data[j+1];B+=data[j+2];n++}
 R/=n;G/=n;B/=n;
 if(sensitivity<75&&R>G+4&&G>B+3&&R-B>12&&R-B<85)return false;
 return true;
 });
 

}


self.onmessage=e=>{try{const {data,width,height,sensitivity}=e.data;const points=detectPips(data,width,height,sensitivity);self.postMessage({points})}catch(error){self.postMessage({error:String(error)})}};
