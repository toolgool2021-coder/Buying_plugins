(() => {
  const $ = s => document.querySelector(s);
  const root = document.documentElement, home = $('#home'), art = $('.art'), piece = $('#piece');
  const bg = $('.horizon'), tilt = $('.tilt'), canvas = $('#field'), ctx = canvas.getContext('2d');
  const fx = $('#fx'), motion = matchMedia('(prefers-reduced-motion:reduce)');
  const memory = {
    get(key){try{return localStorage.getItem('tl.'+key)}catch{return null}},
    set(key,v){try{localStorage.setItem('tl.'+key,v)}catch{}}
  };
  if(root.dataset.service==='local' && (/^\/(login|orders|admin)\/?$/.test(location.pathname)||['check','login','admin','orders'].includes(new URLSearchParams(location.search).get('view')))){
    root.dataset.fx=motion.matches?'off':memory.get('motion')||'on';
    return;
  }
  const color="255,82,36" ,tau=2*Math.PI;
  let active=true,visible=true, drag=null,frame,previous=0,t=0,started=-20;
  let width,height,cx,cy,size,points=[],stars=[],fragments=[],glyphs=[];
  let mx=0,my=0,px=0,py=0,turn=0,scroll=0;
  const model=window.createToolgoolModel(tilt);
  const run=$('.run-plugin');
  let mobile=false, mode=0, energy=0, hovering=false, boost=0, charge=0, tapMode=0;
  // Keep each new light on the same path as its fragment while it moves.
  function offset(f,k){
    const [dx,dy,r,p]=f, pulse=k*.18+energy*.06;
    return [size*(dx*(1+pulse)+px*r*1.5+Math.cos(t*.9+p)*.025),
            size*(dy*(1+pulse)+.052*Math.sin(t*.81+p)+py*r)];
  }
  const between=(a,b)=>a+Math.random()*(b-a);
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  const rgba=a=>'rgba('+color+','+clamp(a,0,1)+')';
  // Camera-space fragments. Each face has its own surface normal and edge lighting.
  const vertices=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
  const faces=[[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]];
  function shard(f,k){
    const [dx,dy,r,p]=f;
    const [ox,oy]=offset(f,k),x=cx+ox,y=cy+oy;
    const length=r*size*(1+k*.32), a=p+t*.26+k*2+boost,b=p*.4+t*.15,c=p*3+t*.12;
    const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),cc=Math.cos(c),sc=Math.sin(c);
    const projected=vertices.map(([x,y,z])=>{
      const u=x*ca-z*sa,h=x*sa+z*ca,v=y*cb-h*sb,w=h*cb+y*sb;
      const zoom=length/(1+w*.048);
      return [(u*cc-v*sc)*zoom,(u*sc+v*cc)*zoom,w];
    });
    const sorted=faces.map(ids=>ids.map(idx=>projected[idx])).sort((a,b)=>b.reduce((s,v)=>s+v[2],0)-a.reduce((s,v)=>s+v[2],0));
    ctx.save();ctx.translate(x,y);ctx.lineJoin='round';
    for(const face of sorted){
      const [A,B,C]=face,u=B[0]-A[0],v=B[1]-A[1];
      const lum=clamp(.03+Math.abs(u*.64-v*.55)/(length*2),.02,.87);
      const grad=ctx.createLinearGradient(A[0],A[1],C[0],C[1]);
      grad.addColorStop(0,'#080709');grad.addColorStop(.21,rgba(lum*.53));grad.addColorStop(.45,'#170f13');grad.addColorStop(1,'#050509');
      ctx.beginPath();face.forEach(([xx,yy])=>ctx.lineTo(xx,yy));ctx.closePath();
      ctx.fillStyle='#09090b';ctx.fill();ctx.fillStyle=grad;ctx.fill();
      ctx.lineWidth=clamp(size*r*.065,.55,1.15);ctx.strokeStyle=rgba(lum*.84);ctx.stroke();
    }
    ctx.restore();
  }
  // Tilted orbital paths projected on two layers, in front of and behind the puzzle.
  const front=document.createElement('canvas'),sky=front.getContext('2d');
  front.className='orbit-front';front.setAttribute('aria-hidden','true');art.append(front);
  const trail=[],shockwaves=[];
  function orbitPoint(angle,index){
    const radius=size*(index?.63:.727)*(1+.08*energy);
    const y=Math.sin(angle),x=Math.cos(angle),slope=(index?.46:-.32)+Math.sin(t*.65)*.084+py*.09;
    const k=1/(1-y*.12);
    const u=radius*x*k,v=(.265+.034*Math.sin(t*.62+index*3))*radius*y*k;
    return [Math.cos(slope)*u-Math.sin(slope)*v,Math.sin(slope)*u+Math.cos(slope)*v];
  }
  function drawPaths(pen,foreground,k){
    pen.save();
    pen.translate(foreground?size*.9:cx,foreground?size*.9:cy);
    const rings=2;
    for(let i=0;i<rings;i++){
      const origin=foreground?0:Math.PI;
      const strength=(i?.72:1)*(foreground?.42:.74)+energy*.3;
      const glow=pen.createLinearGradient(-size*.74,0,size*.74,0);
      glow.addColorStop(0,rgba(.1));glow.addColorStop(.18,rgba(strength));
      glow.addColorStop(.5,rgba(foreground?.015:.19));glow.addColorStop(.84,rgba(strength));glow.addColorStop(1,rgba(.05));
      pen.lineWidth=(mobile?.88:1.12)+energy*.5;pen.strokeStyle=glow;
      pen.beginPath();
      for(let a=0;a<=60;a++)pen.lineTo(...orbitPoint(origin+Math.PI*a/60,i));
      pen.stroke();
      if(!active)continue;
      for(let j=0;j<3;j++){
        const theta=((t+boost)*(i?-.84:1)+j*Math.PI*2/3+i+Math.PI*200)%(2*Math.PI);
        if((Math.sin(theta)>0)!==foreground)continue;
        const [x,y]=orbitPoint(theta,i),opacity=foreground&&Math.abs(x)<size*.39?.38:1;
        const r=Math.max(1.3,size*.006)*(i?.76:1)+k*3;
        pen.fillStyle=rgba(.8*opacity);pen.beginPath();pen.arc(x,y,r,0,Math.PI*2);pen.fill();
        const halo=pen.createRadialGradient(x,y,0,x,y,r*5);
        halo.addColorStop(0,rgba(.7*opacity));halo.addColorStop(1,rgba(0));
        pen.fillStyle=halo;pen.fillRect(x-r*5,y-r*5,r*10,r*10);
        for(let a=1;a<18;a++){
          const [tx,ty]=orbitPoint(theta-(i?-1:1)*a*.017,i);
          pen.fillStyle=rgba(.75*opacity*(1-a/18));pen.fillRect(tx,ty,1.4,1.4);
        }
      }
    }
    pen.restore();
  }
  // An illuminated cable follows each orbiting chip. Pulses traverse the cable
  // between its two actual endpoints, including during drag and assembly.
  function currents(k){
    const phase=t+boost;
    ctx.save();ctx.translate(cx,cy);
    ctx.globalCompositeOperation='lighter';
    for(let index=0;index<fragments.length;index++){
      const [x,y]=offset(fragments[index],k);
      const f=(phase*.79+index*.37)%1;
      const p=Math.sin(Math.PI*f);
      const amplitude=clamp(.64*p**4+energy*.77+k*.95,0,1);
      const path=[];
      for(let i=0;i<=18;i++){
        const q=i/18,wave=Math.sin(Math.PI*q);
        const tremor=Math.sin(q*42+Math.floor(t*12)+index*41)*.014*(amplitude+energy);
        const bend=wave*(Math.sin(phase*1.25+index)*.107+tremor);
        path.push([q*x-bend*y,q*y+bend*x]);
      }
      ctx.beginPath();
      path.forEach(([a,b])=>ctx.lineTo(a,b));
      ctx.lineWidth=.62+amplitude*.63;
      ctx.strokeStyle=rgba(.09+amplitude*.7);ctx.stroke();
      const [ax,ay]=path[Math.round(f*18)];
      const radius=(mobile?7:11)*(1+amplitude);
      const light=ctx.createRadialGradient(ax,ay,0,ax,ay,radius);
      light.addColorStop(0,'rgba(255,214,135,'+p+')');light.addColorStop(.21,rgba(p*.69));light.addColorStop(1,rgba(0));
      ctx.fillStyle=light;ctx.fillRect(ax-radius,ay-radius,radius*2,radius*2);
    }
    // Short code streams drift past the edges, leaving the text column clear.
    const font=clamp(size*.027,10,15);
    ctx.font='600 '+font+'px monospace';
    for(let j=0;j<(mobile?6:10);j++){
      const edge=(j%2===0?-1:1)*(.38+((j*17)%7)*.043);
      const x=size*(edge+.026*Math.cos(j+t*.45));
      const y=size*((phase*(.115+(j%3)*.05)+j*.432)%1.46-.73);
      for(let n=0;n<6;n++){
        const h=y-n*font*1.22;
        const alpha=(1-n/6)*clamp((.74-Math.abs(h/size))*3,0,1);
        const symbol='<>/01{};$'[Math.floor(t*3+n+j*4)%9];
        ctx.fillStyle=rgba(alpha*(.52+.35*energy));ctx.fillText(symbol,x,h);
      }
    }
    ctx.restore();
    sky.save();sky.translate(size*.9,size*.9);
    // Inertial sparks orbit the symbol in front, sliding off along tangents.
    const sparks=mobile?13:25;
    for(let i=0;i<sparks;i++){
      const life=(phase*.44+i*.618)%1;
      const a=i*2.4+life*.85;
      const radius=size*(.396+.26*life+.12*k);
      const intensity=Math.sin(life*Math.PI);
      sky.save();sky.rotate(a);sky.translate(radius,0);
      sky.fillStyle=i%4===0?'rgba(255,209,140,'+intensity+')':rgba(intensity*.82);
      sky.fillRect(0,0,1.1+energy,size*(.007+.02*energy+.034*k)*intensity);
      sky.restore();
    }
    if(k>0){
      sky.globalCompositeOperation='lighter';
      const wide=size*.705*k;
      const y=size*(.17-.35*(t-started)/1.45);
      const laser=sky.createLinearGradient(-wide,y,wide,y);
      laser.addColorStop(0,rgba(0));laser.addColorStop(.47,rgba(k*.76));
      laser.addColorStop(.5,'rgba(255,207,115,'+k+')');
      laser.addColorStop(.53,rgba(k*.76));laser.addColorStop(1,rgba(0));
      sky.fillStyle=laser;sky.fillRect(-wide,y,wide*2,1.5);
      sky.globalAlpha=.14;sky.fillRect(-wide,y-3,wide*2,7);sky.globalAlpha=1;
      for(let i=0;i<32;i++){
        const a=phase*.97+i*tau/32;
        const r=size*(.58+.095*Math.sin(2*a+t*3))*k;
        const x=Math.cos(a)*r,h=Math.sin(a)*r;
        sky.save();sky.translate(x,h);sky.rotate(a);
        sky.fillStyle=rgba(k*.82);sky.fillRect(0,0,size*(i%4?.013:.05),1.2);
        sky.restore();
      }
      for(let i=0;i<18;i++){
        const angle=i*2.399+phase*.6;
        const x=Math.cos(angle)*size*.57*k,y=Math.sin(angle)*size*.52*k;
        sky.font='bold '+Math.max(12,size*.039)+'px monospace';
        sky.fillStyle='rgba(255,194,139,'+k*k+')';
        sky.fillText(['{ }','/>','01','( )','=>','[ ]'][i%6],x,y);
      }
    }
    sky.restore();
  }
  function drift(){
    const entries=[trail,shockwaves];
    for(const collection of entries){
      const wave=collection===shockwaves;
      for(let i=collection.length-1;i>=0;i--){
        const p=collection[i],age=(t-p.start)/(wave?1.12:.66);
        if(age<0)continue;
        if(age>=1||!active){collection.splice(i,1);continue}
        const x=p.x+p.vx*age,y=p.y+p.vy*age+age*age*(wave?54:-19);
        ctx.save();ctx.translate(x,y);ctx.rotate(p.rot+age*3.4);
        ctx.fillStyle=rgba((1-age)*p.opacity);
        ctx.fillRect(-p.r,-p.r,p.r*(wave?3:1.6),p.r*1.4);ctx.restore();
      }
    }
  }
  function explode(){
    for(let i=0;i<(mobile?24:64);i++){
      const a=i*2.4,r=between(.51,.85)*size;
      shockwaves.push({x:cx+Math.cos(a)*size*.14,y:cy+Math.sin(a)*size*.18,
        vx:r*Math.cos(a),vy:r*Math.sin(a)-20,r:between(.6,2.2),rot:a,opacity:between(.54,1),start:t+.15});
    }
  }
  // The trails share the scene clock so hiding the tab or closing a modal
  // never queues a backlog of particles.
  function meteors(k){
    const count=mobile?5:9, speed=t+boost*.36;
    ctx.save();
    ctx.globalCompositeOperation='lighter';ctx.lineCap='round';
    for(let i=0;i<count;i++){
      const f=(speed*(.158+i%3*.018)+i*.618)%1;
      if(f>.36)continue;
      const q=f/.36, fade=Math.sin(Math.PI*q);
      const side=i%2===0?1:-1;
      const x=cx+size*(side*(.39+.19*Math.cos(i*4))+.47-q*.88);
      const y=cy+size*(-.65+.31*Math.sin(i*9)+q*.51);
      if(x<0||y<0||(!mobile&&x<width*.52))continue;
      const len=size*(.24+.21*energy+.11*k)*fade;
      const tail=ctx.createLinearGradient(x,y,x+len,y-len*.58);
      tail.addColorStop(0,'#ffdcad');tail.addColorStop(.14,'#ff7032');tail.addColorStop(1,'#ff481500');
      ctx.globalAlpha=fade*(.62+.22*energy);ctx.strokeStyle=tail;
      ctx.lineWidth=1.16+k;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+len,y-len*.58);ctx.stroke();
      ctx.fillStyle='#ff8a45';ctx.beginPath();ctx.arc(x,y,2.1,0,tau);ctx.fill();
      ctx.globalAlpha=fade*.19;ctx.beginPath();ctx.arc(x,y,5.2,0,tau);ctx.fill();
    }
    ctx.restore();
  }
  // A press pulls embers towards the rim. The release sends them back
  // through the same field, independent of the ordinary tap sequence.
  function reactor(elapsed){
    const release=mode===4&&elapsed<1.32?elapsed/1.32:1;
    const intensity=charge+(1-release)**2;
    if(intensity<.01)return;
    const flux=Math.min(1,intensity);
    const radius=size*(.515+.024*Math.sin(t*6)+.12*(release===1?0:release));
    sky.save();
    sky.translate(.9*size,.9*size);sky.globalCompositeOperation='lighter';
    sky.rotate(-Math.PI*.5);
    sky.lineCap='round';
    if(charge>0){
      sky.beginPath();sky.arc(0,0,radius,0,tau*charge);
      sky.strokeStyle=rgba(.42);sky.lineWidth=5;sky.stroke();
      sky.strokeStyle='#ffde9e';sky.lineWidth=1.6;sky.stroke();
    }
    const n=mobile?44:84;
    for(let i=0;i<n;i++){
      const life=(i*.618+t*(.83+.18*Math.cos(i)))%1;
      const angle=tau*i/n+boost*.24+life*.21;
      const r=release===1?radius+size*(.36-.49*life):size*(.25+release*(.68+life*.58));
      const tail=size*(.014+.057*life+.12*(release!==1?release:0));
      sky.globalAlpha=flux*Math.sin(life*Math.PI);
      sky.strokeStyle=i%4===0?'#ffca85':'#ff501a';
      sky.lineWidth=i%6===0?2:1;
      sky.beginPath();sky.moveTo(r*Math.cos(angle),r*Math.sin(angle));
      sky.lineTo((r+tail)*Math.cos(angle-.026),(r+tail)*Math.sin(angle-.026));sky.stroke();
    }
    sky.restore();
  }
  let lastTrail=-1;
  home.addEventListener('pointermove',e=>{
    if(!active||mobile||e.pointerType==='touch'||t-lastTrail<.026||trail.length>38)return;
    lastTrail=t;
    const x=e.clientX,y=e.clientY+scrollY;
    for(let i=0;i<2;i++)trail.push({x,y,vx:between(-16,16),vy:between(-25,-8),r:between(.95,2.8),opacity:between(.5,1),start:t,rot:between(0,3)});
  },{passive:true});

  function resize(){
    const box=home.getBoundingClientRect(),obj=art.getBoundingClientRect();
    width=box.width;height=box.height;mobile=width<=760;
    cx=art.parentElement.offsetLeft+art.offsetLeft+(mobile?art.offsetWidth/2:0);
    cy=art.parentElement.offsetTop+art.offsetTop+(mobile?art.offsetHeight/2:0);
    size=art.offsetWidth||obj.width;model.setSize(size,mobile);
    const pixelRatio=Math.min(devicePixelRatio||1,mobile?1.35:1.65);
    front.width=front.height=size*1.8*pixelRatio;sky.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    canvas.width=width*pixelRatio;canvas.height=height*pixelRatio;
    ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    stars=Array.from({length:mobile?74:Math.min(245,Math.round(width/6))},()=>({
      x:Math.random()*width,y:Math.random()*height,v:between(3,23),s:between(.4,1.85),phase:between(0,6.28),streak:Math.random()<.13
    }));
    fragments=[[-.588,-.303,.032,1.6],[.535,-.365,.043,2.4],[-.59,.302,.05,3.9],[.555,.334,.025,6],[-.339,-.508,.014,7],[.315,.54,.016,9]];
    if(mobile) fragments=fragments.filter((_,i)=>i!==5);
    glyphs=[[-.42,-.415,'{ }',-.2],[.56,.19,'/>',.2],[-.666,.057,'01',-.09],[.22,-.55,'[]',.17]];
    paint();
  }
  const image=model.canvas;
  function sample(){
    const buffer=document.createElement('canvas'),g=buffer.getContext('2d',{willReadFrequently:true});
    const n=mobile?31:45;buffer.width=buffer.height=n;g.drawImage(image,0,0,n,n);
    const data=g.getImageData(0,0,n,n).data;
    points=[];
    for(let i=0;i<n*n;i++)if(data[i*4+3]>95 && Math.random()<.65)points.push({
      x:(i%n)/n-.5,y:Math.floor(i/n)/n-.5,dx:between(-1,1),dy:between(-1,1),
      bright:data[i*4]/255,letter:'01<>/{}'[Math.floor(Math.random()*7)]
    });
  }
  // Moving sparks on a tilted double helix. Split by depth so the web
  // passes through the gap between the puzzle and its front light layer.
  function pulseStream(pen,front,k){
    const power=Math.max(k,charge,energy*.82);
    if(power<.035)return;
    const dots=mobile?36:62, a=t*1.65+boost*1.15;
    pen.save();
    pen.translate(front?size*.9:cx,front?size*.9:cy);
    pen.globalCompositeOperation='lighter';
    const tilt=.28+.35*px+.12*Math.sin(t);
    pen.rotate(tilt);
    for(let n=0;n<dots;n++){
      const u=(n/dots+t*.23+boost*.024)%1;
      const theta=u*tau*1.08+a+(n%2?Math.PI:0);
      const z=Math.sin(theta);
      if((z>0)!==front)continue;
      const scale=1/(1-z*.19),y=(.5-u)*size*1.1;
      const radius=size*(.495-.14*charge+.09*k);
      const x=Math.cos(theta)*radius*scale;
      const v=y+z*size*(py*.06+.052);
      const intensity=Math.sin(Math.PI*u)*power*(front&&Math.abs(x)<size*.32?.26:1);
      pen.globalAlpha=intensity;
      pen.fillStyle=n%7?'#ff6328':'#ffddaa';
      const r=scale*(n%7?.95:1.7)*(1+.46*k);
      if(n%9===0){
        pen.font='bold '+Math.round(10*scale+2*k)+'px monospace';
        pen.fillText(['0','1','{','}','/',';','>'][n/9%7],x,v);
      }else{
        pen.fillRect(x-r,v-r,r*2,r*2);
        pen.globalAlpha=intensity*.12;
        pen.beginPath();pen.arc(x,v,r*3.3,0,tau);pen.fill();
      }
    }
    pen.restore();
  }
  // Tilt the particle tunnel towards the pointer. Project each curved trail
  // on the appropriate canvas, leaving the face of the puzzle unobstructed.
  function portal(pen,front,phase,strength){
    if(strength<.01)return;
    const lanes=mobile?38:72;
    pen.save();
    pen.translate(front?size*.9:cx,front?size*.9:cy);
    pen.rotate(-.39+px*.18+phase*.31);
    pen.globalCompositeOperation='lighter';
    pen.lineCap='round';
    const tilt=.75+py*.09;
    for(let i=0;i<lanes;i++){
      const life=(i*.618034+phase*1.8)%1;
      const angle=i*2.4+phase*6-life*1.15;
      if((Math.sin(angle)>0)!==front)continue;
      const r=size*(.31+.54*life**2);
      const trail=.07+.33*life;
      const a=Math.sin(Math.PI*life)*strength;
      pen.beginPath();
      for(let j=0;j<6;j++){
        const q=j/5,theta=angle-q*trail;
        const dist=r-size*.12*life*q;
        const x=Math.cos(theta)*dist, y=Math.sin(theta)*dist*tilt;
        if(!j)pen.moveTo(x,y);else pen.lineTo(x,y);
      }
      pen.strokeStyle=i%5===0?'#ffe4aa':'#ff501a';
      pen.lineWidth=4+2*life;pen.globalAlpha=a*.13;pen.stroke();
      pen.lineWidth=.65+1.4*life;pen.globalAlpha=a;pen.stroke();
    }
    const theta=front?0:Math.PI;
    for(let i=0;i<3;i++){
      const u=(phase*2+i/3)%1,r=size*(.29+.38*u);
      pen.beginPath();pen.ellipse(0,0,r,r*tilt,0,theta,theta+Math.PI);
      pen.globalAlpha=strength*Math.sin(Math.PI*u)*.52;
      pen.strokeStyle=i===1?'#ffc187':'#ff521c';pen.lineWidth=1.3;pen.stroke();
    }
    pen.restore();
  }
  // Bolts meet the moving chips at their actual coordinates. Smooth waves
  // keep the branches alive without full-screen flashes or random jitter.
  function lightning(k,strength){
    if(strength<.015)return;
    ctx.save();ctx.translate(cx,cy);ctx.lineJoin='round';ctx.lineCap='round';
    ctx.globalCompositeOperation='lighter';
    for(const [i,f] of fragments.entries()){
      const [x,y]=offset(f,k);
      const power=strength*(.64+.34*Math.cos(i*2.4+t*6.2));
      ctx.beginPath();ctx.moveTo(0,0);
      for(let j=1;j<=24;j++){
        const u=j/24;
        const wave=Math.sin(u*Math.PI)*(.097*Math.sin(j*2.24+i*9+t*12)+.054*Math.sin(j*5.3-t*19));
        const a=x*u-y*wave,b=y*u+x*wave;
        ctx.lineTo(a,b);
        if(j===14||j===19){
          const side=j===14?.14:-.09;
          ctx.lineTo(a+x*.04-y*side,b+y*.04+x*side);
          ctx.lineTo(a+x*.14-y*side*.8,b+y*.14+x*side*.8);
          ctx.moveTo(a,b);
        }
      }
      ctx.globalAlpha=power*.18;ctx.lineWidth=9;ctx.strokeStyle='#ff4316';ctx.stroke();
      ctx.globalAlpha=power*.54;ctx.lineWidth=3.8;ctx.strokeStyle='#ff7327';ctx.stroke();
      ctx.globalAlpha=power;ctx.lineWidth=1.36;ctx.strokeStyle='#fff6cd';ctx.stroke();
      const r=size*.11;
      const glow=ctx.createRadialGradient(x,y,0,x,y,r);
      glow.addColorStop(0,'#fff8ca');glow.addColorStop(.29,'#ff6721a8');glow.addColorStop(1,'#ff370000');
      ctx.fillStyle=glow;ctx.fillRect(x-r,y-r,r*2,r*2);
    }
    ctx.restore();
  }
  function paint(){
    if(!width||!size||!ctx)return;
    ctx.clearRect(0,0,width,height);
    const elapsed=t-started;
    model.draw(t,px,py,energy,elapsed,mode,active,charge);
    const k=elapsed>=0&&elapsed<1.45?Math.sin(elapsed/1.45*Math.PI):0;
    if(active){
      meteors(k);
      for(const star of stars){
        const y=((star.y-t*star.v)%height+height)%height;
        const x=star.x+Math.sin(star.phase+t*.26)*19+px*star.v;
        const intensity=.5+.47*Math.sin(t*1.8+star.phase*3.1);
        ctx.fillStyle=rgba(intensity*(star.streak?1:.85));
        ctx.beginPath();
        ctx.ellipse(x,y,star.s*.6,star.s*(star.streak?3.3:1),.58,0,Math.PI*2);ctx.fill();
        if(star.s>1.46){
          ctx.fillStyle=rgba(intensity*.1);ctx.beginPath();ctx.arc(x,y,star.s*3,0,Math.PI*2);ctx.fill();
        }
      }
    }
    sky.clearRect(0,0,size*1.8,size*1.8);if(active)currents(k);drawPaths(ctx,false,k);drawPaths(sky,true,k);drift();
    if(active){
      pulseStream(ctx,false,k);pulseStream(sky,true,k);reactor(elapsed);
      const intro=elapsed>2.4 && t<2.15 ? Math.sin(Math.PI*t/2.15)*.48 : 0;
      const strength=Math.max(mode===6?k:0,intro);
      if(strength>.01){
        const phase=intro>0?t/2.15:elapsed/1.45;
        portal(ctx,false,phase,strength);portal(sky,true,phase,strength);
      }
      lightning(k,Math.max(charge,mode===7?k:0));
    }
    for(const f of fragments)shard(f,k);
    for(const [x,y,s,r] of glyphs){
      if(mobile&&x>0&&s!=='/>')continue;
      ctx.save();ctx.translate(cx+size*x+px*14,cy+size*y+Math.sin(t*.65+x*4)*8);
      ctx.rotate(r);ctx.fillStyle=rgba(.65+.22*Math.sin(y*8+t));ctx.font='600 '+Math.max(12,size*.037)+'px monospace';ctx.fillText(s,0,0);ctx.restore();
    }
    if(k>0&&mode!==6&&mode!==7){
      ctx.font='bold '+Math.max(9,size/43)+'px monospace';
      for(const pt of points){
        const d=Math.max(0,1-k)*.66;
        const shift=mode===2?Math.sin(pt.y*30+elapsed*18)*k*.07:0;
        ctx.fillStyle=pt.bright>.68?'rgba(255,238,218,'+k+')':rgba(k*(.6+pt.bright));
        ctx.fillText(pt.letter,cx+size*(pt.x+pt.dx*d+shift),cy+size*(pt.y+pt.dy*d));
      }
    }
  }
  function animate(now){
    const delta=now-previous;
    if(delta>=(mobile?32:20)){
      previous=now;t+=Math.min(52,delta)/1000;
      px+=(mx-px)*.085;py+=(my-py)*.085;
      energy+=((drag?1:hovering?.67:0)-energy)*.13;
      charge=drag&&!blockClick?clamp((now-drag.at-180)/780,0,1):0;
      boost+=Math.min(52,delta)/1000*(energy*.9+charge*3.4+(t-started<1.1?2.4:0));
      paint();
    }
    frame=requestAnimationFrame(animate);
  }
  function start(){
    cancelAnimationFrame(frame);
    if(active&&visible&&!document.hidden&&!document.querySelector('dialog[open]'))frame=requestAnimationFrame(animate);
    else if(visible)paint();
  }
  function transform(){
    bg.style.transform=active?'translate3d('+(-mx*10)+'px,'+(-my*7+scroll)+'px,0)':'none';
  }
  function setMotion(on){
    active=on;root.dataset.fx=on?'on':'off';
    piece.disabled=!on;fx.setAttribute('aria-pressed',on);fx.title=on?'Отключить эффекты':'Включить эффекты';
    if(!on){energy=boost=mx=my=px=py=turn=charge=0;drag=null;hovering=false;started=-20;art.classList.remove('assembling')}
    transform();start();document.dispatchEvent(new Event('tl-motion'));
  }
  fx.onclick=()=>{memory.set('motion',active?'off':'on');setMotion(!active)};
  motion.onchange=()=>setMotion(!motion.matches);
  let blockClick=false;
  home.addEventListener('pointermove',e=>{
    if(!active||(!drag&&e.pointerType!=='mouse'))return;
    if(drag){
      if(e.pointerId!==drag.id)return;
      const diff=e.clientX-drag.x;
      if(Math.abs(diff)>8||Math.abs(e.clientY-drag.y)>12)blockClick=true;
      model.drag(diff,size);my=clamp((e.clientY-drag.y)/90,-1.4,1.4);
    }else{
      mx=clamp((e.clientX-cx)/size,-1,1);my=clamp((e.clientY-cy)/size,-1,1);
    }
    transform();
  },{passive:true});
  piece.onpointerenter=e=>{hovering=e.pointerType==='mouse'};
  piece.onpointerleave=()=>{hovering=false};
  run.onclick=()=>piece.click();
  piece.onpointerdown=e=>{
    if(!active||drag||e.button!==0)return;
    blockClick=false;
    model.grab();drag={x:e.clientX,y:e.clientY,id:e.pointerId,at:performance.now()};piece.setPointerCapture(e.pointerId);
  };
  piece.oncontextmenu=e=>{if(drag)e.preventDefault()};
  piece.onpointerup=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const charged=!blockClick&&performance.now()-drag.at>=650;
    reset();
    if(charged){blockClick=true;launch(4)}
  };
  function reset(){if(drag)model.release();drag=null;turn=mx=my=charge=0;transform()}
  piece.addEventListener('keydown',e=>{
    if(active&&e.key.toLowerCase()==='r'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat){launch(4);return}
    if(!active||!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();model.grab();model.drag((e.key==='ArrowLeft'?-1:1)*size*.235,size);model.release();
  });
  piece.onlostpointercapture=piece.onpointercancel=e=>{if(drag?.id===e.pointerId)reset()};
  home.onpointerleave=()=>{if(!drag)reset()};
  let jobs=[];
  piece.onclick=e=>{
    if(!active||(blockClick&&e.detail))return;
    tapMode=({0:6,6:7,7:1,1:2,2:3,3:5,5:0})[tapMode];
    launch(tapMode);
  };
  function launch(next){
    jobs.forEach(clearTimeout);
    if(!image.width)return;
    if(!points.length)sample();
    shockwaves.length=0;
    mode=next;art.dataset.mode=String(mode);
    if(mode===5)art.classList.add('tracing');else art.classList.remove('tracing');
    explode();started=t;art.classList.remove('assembling');void art.offsetWidth;art.classList.add('assembling');
    const output=$('.compile output');
    const scripts=[['run plugin.py','on_load()','running ✓'],['build plugin.py','import exteragram','plugin ready ✓'],['test plugin.py','check hooks()','tests passed ✓'],['inspect mesh','trace layers()','mesh ready ✓'],['release()','launch plugin.py','online ✓'],['debug plugin.py','render layers()','trace complete ✓'],
      ['init portal()','warp(mesh)','orbit locked ✓'],['connect nodes','signal.emit()','nodes synced ✓']];
    const script=scripts[mode];
    output.textContent=script[0];
    jobs=[setTimeout(()=>output.textContent=script[1],480),setTimeout(()=>output.textContent=script[2],1130),
      setTimeout(()=>art.classList.remove('assembling'),2250)];
  }
  addEventListener('scroll',()=>{if(visible&&active){scroll=Math.min(14,scrollY*.06);transform()}},{passive:true});
  new ResizeObserver(resize).observe(home);new ResizeObserver(resize).observe(art);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;start()}).observe(home);
  document.addEventListener('visibilitychange',start);
  document.querySelectorAll('dialog').forEach(d=>new MutationObserver(start).observe(d,{attributes:true,attributeFilter:['open']}));
  resize();setMotion((memory.get('motion')||(motion.matches?'off':'on'))==='on');
})();
