/* A little side-scrolling railway. All layers are drawn on a low-res pixel grid. */
(()=>{
const canvas=document.querySelector('#world'),ctx=canvas.getContext('2d',{alpha:false});
const h=324, track=270, pi=Math.PI, train=new Image();train.src='/art/train.svg';
let w=576, art='river',time=0,stopped=matchMedia('(prefers-reduced-motion: reduce)').matches,mode='home',seed=31;
let brush=ctx,back,clouds,near,ground,water=[],stars=[],sunX,sunY,night,field,stamp=0,depart=0;
function random(){seed=seed*16807%2147483647;return seed/2147483647}
const rnd=(a,b)=>Math.floor(a+(b-a)*random()), pick=a=>a[rnd(0,a.length)];
function box(x,y,width,height,color){
 brush.fillStyle=color;brush.fillRect(Math.floor(x),Math.floor(y),Math.ceil(width),Math.ceil(height));
}
function line(x,y,X,Y,c,thick=1){
 let d=Math.ceil(Math.max(Math.abs(X-x),Math.abs(Y-y)))||1;
 for(let i=0;i<=d;i++)box(x+(X-x)*i/d,y+(Y-y)*i/d,thick,thick,c)
}
function disk(cx,cy,rx,ry,c){
 for(let j=-Math.floor(ry);j<=ry;j++){let r=Math.round(rx*Math.sqrt(1-j*j/(ry*ry)));box(cx-r,cy+j,2*r+1,1,c)}
}
function layer(draw,width=w){
 const c=document.createElement('canvas');c.width=width;c.height=h;
 brush=c.getContext('2d');brush.imageSmoothingEnabled=false;draw();brush=ctx;return c;
}
function grad(y,y2,colors){
 const g=brush.createLinearGradient(0,y,0,y2);
 colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));box(0,y,w,y2-y,g);
}
function hill(base,scale,tint,offset){
 let noise=0;
 for(let i=0;i<w;i++){
  noise=.87*noise+random()*1.5-.75;
  const t=i/w;
  const y=base-scale*(.35*Math.cos(3*pi*t+offset)+.33*Math.sin(13*t+offset)+.23*Math.sin(i/21)+.08*Math.sin(i/6))+noise;
  box(i,y,1,210-y,tint)
 }
}
function cloud(cx,y,r,palette){
 let puffs=[];
 for(let i=0;i<26;i++){
  let a=random()*2-1,k=r*(.08+(.1+random()*.23)*(1-.2*Math.abs(a)));
  puffs.push([cx+a*r,y-r*(.27*(1-Math.abs(a))+.14*random()),k*(.7+random()*.6),k*.76]);
 }
 puffs.forEach(([x,b,u,v])=>disk(x,b,u+1,v+1,palette[0]));
 puffs.forEach(([x,b,u,v])=>disk(x-1,b+2,u,v,palette[1]));
 puffs.forEach(([x,b,u,v])=>disk(x-2,b+3,u*.96,v*.75,palette[2]));
 puffs.slice(0,15).forEach(([x,b,u,v])=>disk(x-2,b+5,u*.91,v*.51,palette[3]));
 for(let j=0;j<49;j++){
  let a=random()*2-1;
  box(cx+a*r-r*.2,y+r*(random()*.25-.06),rnd(3,r*.58),rnd(1,4),pick(palette.slice(2)))
 }
}
function horizon(){
 hill(182,21,night?'#54507e':field?'#86b7ac':'#e6957c',3);
 hill(190,18,night?'#494878':field?'#629894':'#cb7370',2);
 for(let i=0;i<w;){
   const t=i/w, height=rnd(3,12)+Math.pow(Math.cos(2.25*t*pi-.6),8)*rnd(3,22);
   const wd=rnd(4,13),y=197-height;
   let c=night?'#383c65':field?'#659187':pick(['#935773','#a96174','#b86674']);
   if(!field){
    box(i,y,wd,height,c);box(i,y,2,height,night?'#4a4872':'#d88276');
    box(i+2,y-2,wd-3,3,c);if(random()<.16)box(i+3,y-7,1,7,c);
    for(let a=i+2;a<i+wd-1;a+=3)for(let b=y+2;b<195;b+=4)if(random()<.35)box(a,b,1,2,night?'#ffbf74':'#ed9571')
   }i+=wd;
 }
 const hillColor=night?'#313152':field?'#477967':'#714968';
 const x=w*.87;
 for(let i=-51;i<51;i++)box(x+i,184+Math.abs(i)*.37+random()*3,1,23,hillColor);
 if(!field){
  for(let j=0;j<5;j++){
    const roof=180-j*6,half=14-j*1.35;
    box(x-half*.48,roof-6,half,7,hillColor);
    box(x-half*.4,roof-3,half*.7,2,night?'#ffa673':'#db7c65');
    for(let i=-Math.floor(half);i<=half;i++){
      const side=Math.abs(i)/half;
      box(x+i,roof-9+Math.round(side*4)-Math.round(side**6*2),1,2+Math.floor((1-side)*4),hillColor)
    }
  }
  box(x,138,1,15,hillColor);box(x-1,144,3,3,hillColor)
 }
 if(field){
  grad(193,255,['#e6d688','#c9c867','#90ae56','#617946']);
  for(let i=0;i<900;i++)box(rnd(0,w),rnd(196,257),rnd(1,8),1,pick(['#55854c','#ffdb73','#f2a94a','#e6ed99']));
  for(let j=0;j<3;j++){
   const a=w*(.1+j*.12),b=190+j*4;
   box(a,b-9,16,10,'#fff6d4');for(let i=0;i<7;i++)box(a+i-2,b-9-i,20-i*2,1,'#ab5035');
   box(a+6,b-5,4,6,'#814642');box(a+1,b-6,3,3,'#6795a0')
  }
 }else{
  grad(196,265,night?['#827099','#474c83','#313968']:['#ed9b79','#b8767d','#655e87','#4f5682']);
  for(let j=0;j<800;j++){
    const a=rnd(0,w),b=rnd(198,264),g=Math.abs(a-sunX)<rnd(6,60);
    box(a,b,rnd(1,11),1,g?(night?'#dabbdc':'#ffda8b'):pick(night?['#715e8b','#494977']:['#e1927e','#9a6681','#efaa80']));
  }
  const ink=night?'#302b50':'#734360',span=50;
  const end=Math.min(w*.57,w-100);
  for(let x=-5;x<end;x+=span){
   box(x,183,7,21,ink);box(x-2,201,11,3,ink);box(x-1,177,9,8,ink);
   box(x+1,174,5,3,ink);box(x,175,7,2,ink);box(x+1,179,2,4,'#ffcb86');
   box(x,184,span,2,ink);box(x,193,span,2,ink);
   for(let n=0;n<5;n++){line(x+n*10,192,x+n*10+5,186,ink);line(x+n*10+5,186,x+n*10+10,192,ink)}
  }
 }
}
function painter(){
 night=art==='night';field=art==='field';seed=1049;sunX=w*(w<290?.81:.782);sunY=night?81:137;
 const cloudsPal=night?['#bb83a8','#866999','#665889','#514c82']:field?['#fff9df','#ffefcf','#ffe2b7','#ffd9aa']:['#fff3c6','#ffd598','#ffa076','#ed776d'];
 back=layer(()=>{
   grad(0,196,night?['#181936','#292956','#504681','#9a628c','#e28b87']:field?['#3894be','#6dc4d4','#a2d7d8','#ffe7b7','#fee69a']:['#5056a2','#a676a4','#ee8782','#ffae6a','#ffdf82','#ffe799']);
   for(let j=0;j<55;j++){
    box(rnd(0,w),rnd(15,170),rnd(2,38),1,pick(['#fff9de14','#ffc38519','#ffc2a81f']))
   }
   const r=w<300?19:26;
   for(let j=7;j>=1;j--)disk(sunX,sunY,r+5*j,r+5*j,night?'#f7dff509':'#fff8b214');
   disk(sunX,sunY,r,r,night?'#fff9df':'#fffbb2');
   if(night)disk(sunX-8,sunY-6,r*.89,r*.89,'#434077');
   for(let i=0;i<37;i++){
    const x=rnd(-30,w+35),y=rnd(138,175);
    if(Math.abs(x-sunX)>20 || y>sunY+10)box(x,y,rnd(2,39),rnd(1,3),night?'#bd84a148':'#ffdf9bb0')
   }
   cloud(-6,91,Math.min(w*.31,109),cloudsPal);
   cloud(w*.11,128,Math.min(w*.24,80),cloudsPal);
   cloud(w*.99,100,Math.min(w*.25,92),cloudsPal);
   cloud(w*.98,149,Math.min(w*.18,76),cloudsPal);
   cloud(w*.26,163,Math.min(w*.22,57),cloudsPal);
   cloud(w*.09,174,Math.min(w*.17,65),cloudsPal);
   horizon();
 });
 clouds=layer(()=>{
  for(let j=0;j<11;j++){
    let x=rnd(-12,w),y=rnd(6,81);
    if(j%4===0)cloud(x,y,random()*20+10,cloudsPal);
    else for(let k=0;k<6;k++)box(x+rnd(-17,20),y+rnd(-2,3),rnd(2,27),1,pick(cloudsPal.slice(0,2)));
  }
 });
 stars=Array.from({length:night?165:26},()=>[rnd(0,w),rnd(5,126),random()*9]);
 water=Array.from({length:110},()=>[rnd(0,w),rnd(199,241),rnd(1,10),random()*13]);
 near=layer(()=>{
  for(let i=0;i<w+40;i+=3){
    let y=Math.ceil(242+6*Math.cos(2*pi*i/w)+random()*6);
    const c=pick(night?['#2e2b4c','#403258']:field?['#416355','#59754a']:['#624565','#4d3b58','#593e62']);
    disk(i,y,7,6,c);box(i-5,y,10,30,c)
  }
  for(let i=0;i<100;i++)box(rnd(0,w),rnd(242,267),rnd(1,5),1,night?'#745378':field?'#d6c067':'#b15f64')
 });
 ground=layer(()=>{
  box(0,track,w,54,'#282238');box(0,track,w,2,'#ffb370');box(0,track+4,w,2,'#a36560');
  for(let x=0;x<w;x+=13){box(x,track+6,8,4,'#774957');box(x,track+6,8,1,'#d07c60')}
  box(0,track+10,w,2,'#543c59');
  for(let j=0;j<w/3;j++){
    const x=rnd(0,w), y=289+rnd(0,30)+Math.sin(x*2*pi/w)*7;
    const ht=rnd(6,22), c=pick(night?['#2f2945','#332b49','#503858']:['#563653','#432e48','#284352','#834459']);
    line(x,y,x-4,y-ht,c);
    for(let k=0;k<6;k++)box(x+rnd(-7,4),y-rnd(0,ht),rnd(1,5),rnd(2,5),c);
    if(random()<.37){box(x-5,y-ht,4,2,night?'#c987ac':'#ff9552');box(x-4,y-ht-1,2,3,night?'#e2a1c4':'#ffd478')}
  }
  for(let i=0;i<w;i++){
    const y=302+Math.sin(i*4*pi/w)*4+random()*6;
    box(i,y,1,40,'#171e34');line(i,y+5,i+rnd(-6,7),y-rnd(0,14),'#171e34')
  }
 });
}
function pole(x,short=false){
 const c='#302944',d='#5d4058',k=short?153:96;
 box(x,k,4,206,c);box(x+3,k,1,206,d);box(x-12,k+7,29,2,c);box(x-6,k+18,15,1,c);
 for(let j=-10;j<=13;j+=11){box(x+j,k+2,2,6,c);box(x+j-1,k+3,4,2,d)}
 line(x-9,k+9,x,k+17,c);line(x+12,k+9,x+2,k+16,c);
 for(let j=0;j<5;j++){box(x-1,226+j*6,6,3,night?'#bfa780':'#ffc171')}
 for(let n=0;n<3;n++){
  const length=Math.max(w*.93,250);
  for(let i=-length;i<length;i++){
    const y=k+4+4*n+Math.sin(Math.abs(i/length)*pi)*(30+6*n);
    if(i+x>0&&i+x<w)box(x+i,y,1,1,c)
  }
 }
}
function sign(x){
 const c='#27223e', post='#4e364b';
 box(x-1,214,5,71,c);box(x,214,1,60,'#ae6c5f');box(x-6,198,15,30,c);
 box(x-5,197,13,32,c);box(x-4,199,11,27,post);
 for(let i=0;i<2;i++){
  disk(x+1,206+i*13,5,5,c);disk(x+1,206+i*13,3,3,(mode==='home')===Boolean(i)?'#1c3e50':(i?'#86ffb2':'#ff6041'));
  box(x-1,204+i*13,2,2,'#f1b484')
 }
 for(let i=0;i<6;i++)box(x-2,239+6*i,6,3,'#fdd58f')
}
const mod=(x,n)=>((x%n)+n)%n;
function scroll(img,n){
 let x=-Math.floor(mod(n,w));ctx.drawImage(img,x,0);if(x)ctx.drawImage(img,x+w,0)
}
function paint(){
 const run=mode!=='home'&&mode!=='done';
 const v=time, dist=v*(run?38:4);
 ctx.drawImage(back,0,0);
 ctx.globalAlpha=night?.35:.56;scroll(clouds,v*1.25);ctx.globalAlpha=1;
 for(const [x,y,phase] of stars){
  let a=Math.sin(v*2+phase);if(a>.12){ctx.globalAlpha=a;box(x,y,1,1,'#fffcd6');if(a>.98){box(x-1,y,3,1,'#fffbd1');box(x,y-1,1,3,'#fffbd1')}ctx.globalAlpha=1}
 }
 if(!field)for(const [x,y,len,k] of water)if(Math.sin(k+v*2)>0)box(x+Math.sin(v+k)*4,y,len,1,night?'#ddbbd7':'#ffda96');
 if(night){
  let a=mod(v,8);if(a<1){let x=w*.94-a*130,y=a*70;line(x,y,x+28,y-15,'#ffe894');box(x,y,2,2,'#fff')}
 }else{
  for(let j=0;j<6;j++){
   let x=mod(w*.1+j*10+v*4,w+70)-30,y=105+Math.sin(j)*6+Math.sin(v*.6)*5;
   let d=Math.round(Math.cos(v*3+j)*2);line(x-2,y+d,x,y,'#392947');line(x,y,x+2,y+d,'#392947')
  }
 }
 scroll(near,dist*.45);
 const p=w*.072-mod(dist*.48,w+115);
 pole(p<-59?p+w+115:p);
 const trainWidth=Math.max(w*1.005,365),nx=w*.894-trainWidth+Math.sin(v*.3)*3;
 let advance=mode==='depart'?Math.pow(Math.min(1,(v-depart)/2.6),2)*(trainWidth+.18*w):0;
 const cx=nx+advance,cy=track-trainWidth/8+Math.round(Math.sin(v*8)*.54);
 if(train.complete&&train.naturalWidth){
   ctx.drawImage(train,Math.floor(cx),Math.floor(cy),Math.floor(trainWidth),Math.ceil(trainWidth/8));
   const front=cx+trainWidth-6;
   if(night){for(let i=0;i<34;i++)box(front+i,track-trainWidth*.044-i*.25,1,2+i*.58,'#fff4954d')}
 }
 scroll(ground,dist*1.35);
 let a=mod(w*.97-dist*1.2,w*1.8); if(a<w+8)sign(a);
 for(let j=0;j<15;j++){
   const x=mod(j*137-v*(7+j%6),w),y=track+13+Math.sin(v*1.6+j)*16;
   box(x,y,1+(j%3===1),1,night?'#ffe488':'#ffc784')
 }
}
function resize(){
 w=Math.max(140,Math.min(990,Math.round(innerWidth/innerHeight*h)));
 canvas.width=w;canvas.height=h;ctx.imageSmoothingEnabled=false;painter();paint()
}
function step(t){
 if(!stopped&&!document.hidden&&t-stamp>38){time+=Math.min(.12,(t-stamp)/1000);stamp=t;paint()}
 requestAnimationFrame(step)
}
window.Rail={
 set(next,theme='river'){if(art!==theme){art=theme;painter()}mode=next;if(mode==='depart')depart=time;paint()},
 toggle(){stopped=!stopped;return stopped}, get paused(){return stopped}
};
addEventListener('resize',resize);resize();train.onload=paint;requestAnimationFrame(step);
})();
/* Hand-placed glyphs, stepped outline and flying letter. */
window.railLogo=()=>{
 const c=document.getElementById('logo'),g=c.getContext('2d');
 c.width=102;c.height=34;
 const bits=[
 [9,3,4,22],[0,11,22,4],
 [31,2,4,5],[30,5,4,4],[28,7,4,4],[27,9,3,2],[33,4,16,3],[40,6,4,19],[31,10,17,3],[31,12,4,6],[27,16,23,3],
 [57,3,18,3],[57,6,4,12],[71,6,4,12],[64,8,4,7],[63,14,4,4],[62,17,4,2],[60,19,5,2],[58,21,5,2],[55,22,6,3],[67,15,3,8],[68,22,9,3],[74,19,3,4],
 ];
 function fill(x,y,w,h,col){g.fillStyle=col;g.fillRect(x,y,w,h)}
 for(const [r,d,col] of [[1,3,'#311f35'],[1,2,'#412339'],[1,1,'#412339'],[1,0,'#412339'],[0,2,'#d06c42'],[0,1,'#ffb646'],[0,0,'#fff8d7']]){
  for(const [x,y,w,h] of bits)fill(4+x-r,y+d+1-r,w+r*2,h+r*2,col)
 }
 for(let i=0;i<14;i++){
  let offset=7-Math.round(i*.24);
  fill(i+84,offset,1,11,'#452438');if(i&&i<13)fill(i+84,offset+1,1,9,'#ffebb0');
  if(i&&i<13)fill(i+84,offset+Math.floor(6-Math.abs(6.5-i)*.78),1,1,'#a24436');
 }
 fill(89,10,4,3,'#ec5936');fill(90,10,2,1,'#fd9560');
 for(let i=0;i<3;i++)fill(81+i,11+i*3,6-i,1,'#fff4ba');
 for(let [x,y] of [[90,22],[98,18],[86,27],[1,5],[26,21]]){
  fill(x-1,y,3,1,'#fff3b0');fill(x,y-2,1,5,'#fff3b0')
 }
};
window.Sound=(()=>{
 let ac,on=false,beat=0;
 function note(freq,delay=0,len=.38,vol=.055,type='sine'){
  if(!on||document.hidden)return;
  const osc=ac.createOscillator(),gain=ac.createGain(),s=ac.currentTime+delay;
  osc.type=type;osc.frequency.value=freq;
  gain.gain.setValueAtTime(.0001,s);gain.gain.exponentialRampToValueAtTime(vol,s+.035);gain.gain.exponentialRampToValueAtTime(.0001,s+len);
  osc.connect(gain).connect(ac.destination);osc.start(s);osc.stop(s+len+.01)
 }
 function toggle(){
  ac=ac||new AudioContext();on=!on;
  if(on){ac.resume();note(660);note(880,.14)}else ac.suspend();return on;
 }
 setInterval(()=>{
  if(!on||document.hidden)return;
  const tune=[659,0,587,493,440,493,523,0,440,0,392,329,294,0,0,0,392,440,493,587,659,0,784,0,659,587,493,0,440,0,392,0];
  if(!(beat%4))note([131,110,87,98,131,110,87,98][beat/4],0,2,.035);
  if(tune[beat])note(tune[beat],0,1.25,.026,'triangle');
  beat=(beat+1)%32
 },438);
 return {toggle, tick:()=>{note(694,0,.19,.038);note(927,.1,.24,.025)}, station:()=>[440,554,659,880].forEach((n,i)=>note(n,i*.13,.76,.04)), horn:()=>[294,370,440].forEach(n=>{note(n,0,1.2,.033,'triangle');note(n,.9,.82,.025,'triangle')})}
})();
