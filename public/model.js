// TL Plugin Orders · native mesh renderer. Extrusion of the same contours
// supplies the WebGL depth buffer and the CPU fallback on older phones.
(() => {
  const shapes=window.TLGeometry;
  if(!shapes)return;
  const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),tau=2*Math.PI;
  const unit=(x,y)=>{const d=Math.hypot(x,y)||1;return [x/d,y/d]};
  const mesh=[],surfaces=[];
  function solid(shape,lo,hi,bevel,material,group,reverse=false){
    const {points,faces}=shape;
    const n=points.length;
    const normals=points.map(([x,y],i)=>{
      const a=points[(i+n-1)%n],b=points[(i+1)%n];
      const [u,v]=unit(y-a[1],a[0]-x),[w,z]=unit(b[1]-y,x-b[0]);
      const [nx,ny]=unit(u+w,v+z);
      return [nx,ny,1/Math.max(.42,nx*u+ny*v)];
    });
    const rings=[];
    function ring(h,r,angle){
      const side=Math.cos(angle),up=Math.sin(angle);
      const row=points.map(([x,y],i)=>{
        const [nx,ny,m]=normals[i];
        const X=x+nx*r*m-.238,Y=y+ny*r*m-.245;
        return [reverse?-X:X,Y,reverse?-h:h,(reverse?-1:1)*nx*side,ny*side,(reverse?-1:1)*up,material,group];
      });
      rings.push(row);
    }
    const count=material===0?5:2;
    for(let i=count;i>=0;i--){
      const a=i*Math.PI/(2*count);
      ring(lo+bevel*(1-Math.sin(a)),bevel*(Math.cos(a)-1),-a);
    }
    for(let i=0;i<=count;i++){
      const a=i*Math.PI/(2*count);
      ring(hi-bevel*(1-Math.sin(a)),bevel*(Math.cos(a)-1),a);
    }
    const first=rings[0],last=rings.at(-1);
    for(const [a,b,c] of faces)mesh.push(...last[a],...last[b],...last[c],...first[c],...first[b],...first[a]);
    surfaces.push({points:first.slice().reverse(),material,group,cap:true},{points:last,material,group,cap:true});
    for(let k=1;k<rings.length;k++){
      const lower=rings[k-1],upper=rings[k];
      for(let i=0;i<n;i++){
        const j=(i+1)%n,A=lower[i],B=lower[j],C=upper[j],D=upper[i];
        mesh.push(...A,...B,...C,...A,...C,...D);
        // A thinner set of bevel strips keeps the CPU fallback light.
        if(k===count||k===count+1||k===count+2){
          const low=k===count?rings[0]:lower,high=k===count+2?last:upper;
          surfaces.push({points:[low[i],low[j],high[j],high[i]],material,group,cap:false});
        }
      }
    }
  }
  // Four physical strata. The luminous gasket stays visible edge-on.
  solid(shapes[0],.051,.332,.062,0,1);
  solid(shapes[0],-.332,-.051,.062,0,-1);
  solid(shapes[0],-.051,.051,.012,1,0);
  for(let j=1;j<4;j++){
    solid(shapes[j],.321,.398,.021,2,1.52);
    solid(shapes[j],.321,.398,.021,2,-1.52,true);
  }
  const vertices=new Float32Array(mesh);mesh.length=0;
  // Camera faces -Z. Position, lighting normals and plate motion use the same
  // three-axis rotation. No CSS projection is applied to the canvas.
  function rotation(x,y,z){
    const a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);
    return [c*e,c*f,-d,b*d*e-a*f,b*d*f+a*e,b*c,a*d*e+b*f,a*d*f-b*e,a*c];
  }
  const vert=`
    attribute vec3 pos,normal;
    attribute vec2 kind;
    uniform mat3 rot;
    uniform float gap,zoom;
    varying vec3 N,P,L;
    varying float material;
    void main(){
      L=pos;
      vec3 q=pos;
      q.z+=kind.y*gap;
      P=rot*q;N=rot*normal;material=kind.x;
      float w=1.0-P.z/6.8;
      gl_Position=vec4(P.xy*zoom,-P.z*.31,w);
    }`;
  const frag=`
    precision highp float;
    varying vec3 N,P,L;
    varying float material;
    uniform float clock,heat;
    float band(float x,float width,float edge){return 1.-smoothstep(width,width+edge,abs(x));}
    float dist(vec2 p,vec2 a,vec2 b){
      vec2 u=p-a,v=b-a;
      return length(u-v*clamp(dot(u,v)/dot(v,v),0.,1.));
    }
    void main(){
      vec3 n=normalize(N),view=normalize(vec3(0.,0.,6.8)-P);
      vec3 r=reflect(-view,n);
      float fres=pow(1.-max(0.,dot(view,n)),3.);
      float pulse=.7+.3*sin(2.9*clock+2.*L.x);
      vec3 fire=vec3(1.,.145,.018),honey=vec3(1.,.59,.225);
      float az=atan(L.y,L.x);
      float track=pow(max(0.,cos(az*2.-clock*2.1)),14.);
      float sheen=sin(.83*clock)+.09*sin(clock*.53);
      vec3 col;
      if(material>1.5){
        float cap=abs(dot(n,normalize(view)));
        float stripe=band(L.x-L.y*.3-sheen,.015,.21);
        float lit=smoothstep(.37,.397,abs(L.z));
        col=mix(vec3(.7,.054,.009),honey,lit)+fire*(.10+.17*pulse);
        col+=vec3(.1,.34,.33)*(lit*(.28+.45*pulse)+stripe*.7+heat*.48);
        col+=vec3(.11,.14,.18)*pow(1.-min(1.,abs(L.y+.19)*1.9),2.);
        col+=vec3(.3,.115,.15)*fres+cap*.025;
      }else if(material>.5){
        float runner=pow(max(0.,cos(az*3.-clock*3.)),6.);
        col=mix(vec3(.64,.047,.003),vec3(1.,.47,.047),.25+runner*.66+heat*.32);
        col+=honey*band(L.z,.007,.009)*.73;
      }else{
        float u=r.x+r.y*.36+sheen*.20;
        float v=r.y-r.x*.15;
        float soft=band(v-.60,.13,.37)*band(u+.57,.12,.6);
        float glass=band(v-.5,.089,.012)*band(u+.51,.3,.024);
        float grid=band(u+.485,.009,.006)+band(v-.48,.006,.005);
        float paper=band(u-.81,.07,.06)*band(v-.27,.27,.19);
        float razor=band(u+.93,.02,.05)+band(v-.89,.026,.04);
        float streak=band(r.y+.61+.19*r.x,.04,.12);
        float fireRim=band(r.x-.83,.045,.17)+streak+band(v+.92,.027,.09);
        col=vec3(.031,.029,.038)+vec3(.042,.039,.042)*(.53+.47*n.y);
        col+=vec3(.42,.4,.4)*(.13*soft+.23*glass*(1.-min(1.,grid))+.45*paper);
        col+=vec3(.99,.9,.78)*(.72*razor+.1*soft*soft*soft)*(.2+.8*smoothstep(-.45,.9,n.y));
        col+=fire*(fireRim*.67+.09*fres+.048*(1.-n.y));
        col+=vec3(.26,.205,.17)*fres+vec3(.64,.62,.6)*pow(max(0.,dot(r,normalize(vec3(-.81,.48,.28)))),33.);
        col+=fire*exp(-abs(abs(L.z)-.051)*26.)*(.55+track*.6);
        float bevel=1.-smoothstep(.13,.32,abs(L.z));
        col+=fire*track*(.35+.48*heat)*bevel;
        float side=step(.328,abs(L.z));
        if(side>.5){
          // Diffuse black enamel under sharper soft-box reflections.
          vec2 q=P.xy;
          float j=q.x-.47*q.y+sheen*.36+N.x*.57;
          float h=q.y-.24*q.x-.1*sheen;
          float fine=band(j+.76,.015,.008)+band(h-.55,.014,.005);
          float pane=band(j+.79,.47,.047)*band(h-.56,.16,.01);
          float rim=band(j+1.08,.013,.042)+.27*band(j+.99,.09,.17);
          col*=vec3(.49,.48,.51);
          col+=vec3(.65,.635,.62)*pane*.31*(1.-min(fine,1.));
          col+=vec3(1.,.84,.7)*rim*.18*band(h-.58,.15,.34);
          col+=vec3(.48,.46,.45)*.16*band(j-.48,.5,.018)*band(h-.47,.065,.018);
          col+=fire*.12*pow(max(0.,-P.y*.78),4.);
        }
        vec2 p=vec2(L.z<0.?-(L.x+.238)+.238:L.x+.238,L.y+.245)-vec2(.274,.089);
        p.x=abs(p.x);
        float code=min(dist(p,vec2(.496,.0),vec2(.288,.148)),dist(p,vec2(.496,.0),vec2(.288,-.148)));
        code=min(code,dist(vec2(L.x+.238,L.y+.245)-vec2(.274,.089),vec2(-.10,-.334),vec2(.103,.334)));
        col+=vec3(1.,.085,.005)*side*exp(-code*11.)*(.6+.3*pulse+heat);
        col+=vec3(1.,.71,.46)*band(L.x-.45*L.y-1.8*sheen,.022,.18)*(.036+heat*.11);
      }
      // Object-space grid and moving specular line follow all three faces.
      float sweep=mod(clock*.71,4.0)-2.0;
      float distanceToLine=L.y+.28*L.x-.17*L.z-sweep;
      float energyBand=band(distanceToLine,.009,.023);
      float trail=band(distanceToLine+.09,.05,.29);
      vec3 grid=abs(fract(L*6.5+.5)-.5);
      float lattice=1.-smoothstep(.01,.042,min(grid.x,grid.y));
      col+=vec3(1.,.32,.066)*(.072+.9*heat)*(energyBand*.75+lattice*trail*.64);
      col+=honey*pow(max(0.,dot(n,normalize(vec3(cos(clock),.5,sin(clock))))),18.)*fres*.45;
      gl_FragColor=vec4(col,1.);
    }`;
  function gpu(canvas){
    const gl=canvas.getContext('webgl',{alpha:true,antialias:true,powerPreference:'low-power',preserveDrawingBuffer:true});
    if(!gl)return null;
    const program=gl.createProgram();
    function shader(type,source){
      const item=gl.createShader(type);gl.shaderSource(item,source);gl.compileShader(item);
      if(!gl.getShaderParameter(item,gl.COMPILE_STATUS))throw new Error('Shader unavailable');
      gl.attachShader(program,item);
    }
    shader(gl.VERTEX_SHADER,vert);shader(gl.FRAGMENT_SHADER,frag);gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Program unavailable');
    gl.useProgram(program);
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    for(const [name,n,offset] of [['pos',3,0],['normal',3,12],['kind',2,24]]){
      const location=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,n,gl.FLOAT,false,32,offset);
    }
    const u=Object.fromEntries(['rot','zoom','gap','clock','heat'].map(k=>[k,gl.getUniformLocation(program,k)]));
    gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.clearColor(0,0,0,0);
    return (rotation,zoom,gap,t,heat)=>{
      gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix3fv(u.rot,false,rotation);gl.uniform1f(u.zoom,zoom);gl.uniform1f(u.gap,gap);
      gl.uniform1f(u.clock,t);gl.uniform1f(u.heat,heat);
      gl.drawArrays(gl.TRIANGLES,0,vertices.length/8);
    };
  }
  // Same vertices, back-face visibility and perspective on devices without WebGL.
  function cpu(canvas){
    const ctx=canvas.getContext('2d');
    const rgb=(r,g,b)=>'rgb('+Math.min(255,r|0)+','+Math.min(255,g|0)+','+Math.min(255,b|0)+')';
    return (rot,zoom,gap,t,heat)=>{
      const s=canvas.width*.5;
      ctx.setTransform(1,0,0,1,s,s);ctx.clearRect(-s,-s,s*2,s*2);
      const point=v=>{
        const x=v[0],y=v[1],z=v[2]+v[7]*gap;
        const Z=rot[2]*x+rot[5]*y+rot[8]*z,f=s*zoom/(1-Z/6.8);
        return [(rot[0]*x+rot[3]*y+rot[6]*z)*f,-(rot[1]*x+rot[4]*y+rot[7]*z)*f,Z];
      };
      const draw=[];
      for(const surface of surfaces){
        const {points,material,group,cap}=surface;
        const a=point(points[0]),b=point(points[1]),c=point(points[2]);
        // Cap normals use the full winding even on concave parts of the logo.
        const visible=cap?points[0][5]*(rot[8]*6.8-points[0][2]-group*gap)>0:
          (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])<0;
        if(!visible)continue;
        const pts=cap?points.map(point):[a,b,c,point(points[3])];
        const depth=cap?(points[0][2]+group*gap)*rot[8]:(a[2]+c[2])*.5;
        draw.push({pts,material,cap,depth,group});
      }
      // Render layer by layer and cover the inner edges with the outer face.
      draw.sort((a,b)=>(a.group-b.group)*Math.sign(rot[8])||(a.cap-b.cap)||a.depth-b.depth);
      for(const {pts,material,cap} of draw){
        const [a,b]=pts;
        ctx.beginPath();ctx.moveTo(a[0],a[1]);
        for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i][0],pts[i][1]);
        ctx.closePath();
        const side=Math.atan2(b[1]-a[1],b[0]-a[0]);
        const light=Math.pow(.5+.5*Math.sin(side*3+t*.78),6);
        const gleam=Math.pow(.5+.5*Math.sin((a[1]*.86+a[0]*.5)/s*8.7+side+t*1.25),9);
        let color;
        if(material===1)color=cap?'#e1360a':rgb(210+light*53,46+light*132,8+light*56);
        else if(material===2){
          color=cap?'#ffbe58':rgb(255,55+light*95,5);
          if(cap){
            color=ctx.createLinearGradient(0,-.34*s,0,.38*s);
            for(const [at,tone] of [[0,'#ff8f2e'],[.34,'#ffc05d'],[.51,'#fff5be'],[.64,'#ffce60'],[1,'#ff8620']])color.addColorStop(at,tone);
          }
          if(cap){ctx.shadowColor='#ff4400';ctx.shadowBlur=s*.098}
        }else if(cap){
          color=ctx.createLinearGradient(-s,-s*.67,s,s*.68);
          const mid=.25+.18*Math.sin(t*.6+rot[6]*2);
          for(const [stop,shade] of [[0,'#301613'],[mid-.055,'#110d0f'],[mid,'#383333'],[mid+.05,'#211d1f'],[mid+.058,'#0c0a0c'],[.59,'#100c0e'],[.84,'#160b0b'],[1,'#742413']])color.addColorStop(stop,shade);
        }else{
          const rim=Math.cos(side-1.8)*.5+.5;
          color=rgb(28+light*96+rim*29+gleam*98,10+light*58+gleam*43,10+light*39+gleam*25);
        }
        ctx.fillStyle=color;ctx.fill();ctx.shadowBlur=0;ctx.lineWidth=cap?1.1:.95;
        ctx.strokeStyle=cap?(material===2?'#fff0ae':'#a34829'):color;ctx.stroke();
        if(cap&&material===0){
          ctx.save();ctx.clip();
          const glow=ctx.createRadialGradient(0,0,0,0,0,s*.68);
          glow.addColorStop(0,'rgba(246,53,8,'+(.15+heat*.15)+')');glow.addColorStop(1,'#ff420000');
          ctx.fillStyle=glow;ctx.fillRect(-s,-s,s*2,s*2);
          ctx.save();
          ctx.transform(1,-.22,-.52,1,(-.15+.17*Math.sin(t*.77)+rot[6]*.27)*s,.02*s);
          const box=ctx.createLinearGradient(-.6*s,0,.6*s,0);
          for(const [offset,shade] of [[0,'#faf0e408'],[.25,'#fff2df32'],[.47,'#fff5f50b'],[.76,'#ffffff22'],[1,'#ffffff00']])box.addColorStop(offset,shade);
          ctx.fillStyle=box;
          for(const dy of [-.47,-.305])for(const dx of [-.71,-.39,-.04,.33])ctx.fillRect(dx*s,dy*s,.29*s,.13*s);
          ctx.restore();
          ctx.restore();
          ctx.lineWidth=1.35;
          const rim=ctx.createLinearGradient(-s,-s*.66,s,s*.72);
          for(const [a,c] of [[0,'#f3c6b4'],[.22,'#ffe5d3'],[.45,'#44221a'],[.65,'#37120a'],[1,'#fa5417']])rim.addColorStop(a,c);
          ctx.strokeStyle=rim;ctx.stroke();
        }
      }
    };
  }
  // Trace points are in the puzzle's local coordinates. Project them with
  // the same lens, rotation and layer separation used for the solid mesh.
  const traces=[
    [[-.89,.52],[-.58,.52],[-.47,.41],[-.165,.41]],
    [[-.89,.63],[-.53,.63],[-.41,.51],[.01,.51],[.15,.65]],
    [[-.73,.87],[-.55,.69],[-.27,.69],[-.14,.82],[-.14,1.27]],
    [[.01,1.385],[.01,.91],[.135,.785],[.405,.785],[.55,.64],[.89,.64]],
    [[.16,1.265],[.16,1.06],[.35,.87],[.84,.87]],
    [[.91,.52],[.57,.52],[.455,.405]],
    [[1.365,.09],[1.13,.09],[.97,.25],[.855,.25]],
    [[1.365,-.035],[.935,-.035],[.76,-.21],[.63,-.21]],
    [[.89,-.66],[.89,-.43],[.72,-.26],[.48,-.26]],
    [[.71,-.87],[.71,-.44],[.58,-.31],[.365,-.31]],
    [[.57,-.87],[.57,-.54],[.435,-.405]],
    [[-.49,-.88],[-.49,-.625],[-.27,-.405],[-.225,-.405],[-.09,-.27]],
    [[-.665,-.87],[-.665,-.57],[-.37,-.275]],
    [[-.89,-.45],[-.66,-.45],[-.34,-.13]]
  ];
  const profile=shapes[0].points;
  function illuminate(ctx,size,rot,zoom,gap,time,energy,bloom,scan){
    const s=size*.5,face=Math.abs(rot[8]),side=rot[8]<0?-1:1;
    ctx.setTransform(1,0,0,1,s,s);ctx.clearRect(-s,-s,size,size);
    const project=([u,v],z)=>{
      const x=u-.238,y=v-.245;
      const depth=rot[2]*x+rot[5]*y+rot[8]*z;
      const factor=s*zoom/(1-depth/6.8);
      return [(rot[0]*x+rot[3]*y+rot[6]*z)*factor,-(rot[1]*x+rot[4]*y+rot[7]*z)*factor];
    };
    const line=(points,color,width,alpha,closed=false)=>{
      ctx.beginPath();
      for(const p of points)ctx.lineTo(...p);
      if(closed)ctx.closePath();
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.globalAlpha=clamp(alpha);ctx.stroke();
    };
    const dot=(p,r,color,alpha)=>{
      ctx.fillStyle=color;ctx.globalAlpha=clamp(alpha);
      ctx.beginPath();ctx.arc(...p,r,0,tau);ctx.fill();
    };
    ctx.lineJoin='round';ctx.lineCap='round';
    const px=Math.max(.82,size/570),z=side*(gap+.333);
    const strength=clamp((face-.34)*2.45)*(side>0?1:.63);
    if(strength>0){
      const light=.24+.28*energy+.36*bloom;
      for(let i=0;i<traces.length;i++){
        const pts=traces[i].map(p=>project(p,z));
        const level=strength*(light+.06*Math.sin(time*1.8+i));
        line(pts,'#ff743f',px,level);
        dot(pts.at(-1),px*1.7,'#ff9e60',level*1.82);
        const phase=(time*(.27+i%3*.057)+i*.383)%1;
        const d=phase*(pts.length-1),j=Math.floor(d);
        const a=pts[j],b=pts[j+1],f=d-j;
        const pos=[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
        const alpha=strength*Math.pow(Math.sin(phase*Math.PI),2)*(.68+energy*.4);
        dot(pos,5*px,'#ff4000',alpha*.17);
        dot(pos,2.6*px,'#ff6219',alpha*.45);
        dot(pos,1.23*px,'#ffdcaa',alpha);
      }
    }
    if(scan>.002){
      // Expanding cross-sections connected at the same outline vertices.
      let previous;
      for(const depth of [-1,-.5,0,.5,1]){
        const ring=profile.map(p=>project(p,depth*(gap+.34+scan*.59)));
        const edge=Math.abs(depth)===1;
        line(ring,'#ff470c',px*4,.18*scan,true);
        line(ring,edge?'#ffcea0':'#ff6e39',px*(edge?1.3:.85),(edge?.91:.63)*scan,true);
        for(let i=0;i<ring.length;i+=8){
          if(previous)line([previous[i],ring[i]],'#ff8840',px*.81,.54*scan);
          if(edge)dot(ring[i],px*1.4,'#fff2cc',scan);
        }
        previous=ring;
      }
    }
    ctx.globalAlpha=1;
  }
  window.createToolgoolModel=(host)=>{
    const canvas=document.createElement('canvas');
    canvas.className='mesh';canvas.setAttribute('aria-hidden','true');
    let render;
    try{render=gpu(canvas)}catch{}
    let main=canvas;
    if(!render){main=document.createElement('canvas');main.className='mesh';render=cpu(main);main.dataset.renderer='canvas3d'}
    else main.dataset.renderer='webgl';
    const light=document.createElement('canvas');
    light.className='mesh mesh-light';light.setAttribute('aria-hidden','true');
    const ctx=light.getContext('2d');
    host.append(main,light);host.classList.add('modeled');
    let yaw=0,pitch=0,velocity=0,dragging=false,turn=0,moveAt=0,lastTurn=0;
    const viewportScale=1.35;
    const setSize=(size,phone)=>{
      const resolution=Math.round(Math.min(phone?610:870,size*viewportScale*Math.min(phone?1.8:1.65,devicePixelRatio||1)));
      if(resolution>0&&resolution!==main.width)main.width=main.height=resolution;
      const pixels=Math.min(resolution,phone?480:720);
      if(pixels>0&&pixels!==light.width)light.width=light.height=pixels;
    };
    main.addEventListener('webglcontextlost',e=>{e.preventDefault()});
    main.addEventListener('webglcontextrestored',()=>{render=gpu(main)});
    let previousTime=0,spin=0;
    const draw=(t,px,py,energy,elapsed,mode,motion,charge=0)=>{
      const dt=Math.min(.08,Math.max(0,t-previousTime));previousTime=t;
      const phase=clamp(elapsed/1.52);
      const ease=phase*phase*(3-2*phase);
      const burst=phase<1?Math.pow(Math.sin(phase*Math.PI),2):0;
      if(!motion){yaw=pitch=turn=velocity=0;dragging=false}
      if(!dragging){
        yaw+=velocity*dt;velocity*=Math.exp(-dt*4.4);
        const home=Math.round(yaw/tau)*tau;
        if(Math.abs(velocity)<1.35)yaw+=(home-yaw)*(1-Math.exp(-dt*3.45));
      }
      pitch+=(py*.33-pitch)*(1-Math.exp(-dt*6));
      const vortex=mode===6?burst:0;
      const arc=mode===7?burst:0;
      const trace=mode===5?burst:0;
      const scan=mode===3?burst:trace*.66, power=mode===4?burst:0;
      spin+=(Math.min(1,Math.abs(velocity)*.18)-spin)*(1-Math.exp(-dt*9));
      const angle=yaw+px*.25+(motion?.14*Math.sin(t*.73):0)-.318+
        (mode===1?burst*.83:mode===0?ease*tau:0)-scan*.85;
      const x=pitch-.319+(motion?.056*Math.sin(t*.92):0)+(mode===2?ease*tau:0);
      const roll=mode===4?ease*tau:mode===6?-ease*tau:0;
      const rot=rotation(x+.5*power+trace*.91+vortex*.78-arc*.32,angle-.63*power+vortex*1.42+arc*.46*Math.sin(phase*tau*2)+(mode===5?ease*tau:0),.135+Math.sin(t*.91)*.044+(mode===0?-.49:.2)*burst+roll-.22*charge);
      const gap=(mode===1?.53:.26)*burst+.018*energy+.22*power+.15*spin+.36*trace+.23*vortex+arc*(.28+.11*Math.sin(phase*12));
      const zoom=.76/viewportScale*(1-.17*burst-.085*scan-.09*charge+.085*power-.22*vortex+.055*arc);
      render(rot,zoom,gap,t,clamp(energy*.52+burst+charge*.36+spin*.45));
      if(ctx)illuminate(ctx,light.width,rot,zoom,gap,t,energy,burst+charge,scan+spin*.35+arc*.8);
    };
    const grab=()=>{dragging=true;turn=yaw;velocity=0;moveAt=performance.now();lastTurn=turn};
    const drag=(x,size)=>{
      const now=performance.now();yaw=turn+x/Math.max(1,size)*tau*.87;
      velocity=clamp((yaw-lastTurn)*1000/Math.max(now-moveAt,12),-9,9);moveAt=now;lastTurn=yaw;
    };
    const release=()=>{dragging=false;if(performance.now()-moveAt>75)velocity=0};
    return {setSize,draw,grab,drag,release,canvas:main,vertices:vertices.length/8};
  };
})();
