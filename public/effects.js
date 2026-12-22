(() => {
  'use strict';
  const {$,$$}=window.TL;
  const root=document.documentElement;
  const active=()=>root.dataset.fx==='on';
  // Short-lived particles are clipped by the current dialog. No trail is
  // recorded over text fields, and disabled motion also ends pending bursts.
  const trails=new Set();
  const clear=el=>{trails.delete(el);el.remove()};
  document.addEventListener('tl-motion',()=>{if(!active())trails.forEach(clear)});
  document.addEventListener('click',e=>{
    const target=e.target.closest('.hot,.choices button,.doc-links button,.decisions button,.answers summary');
    if(!target||!active()||!target.animate||!e.detail||target.disabled)return;
    const modal=target.closest('dialog');
    if(!target.isConnected||(modal&&!modal.open))return;
    if(trails.size>=3)clear(trails.values().next().value);
    const el=document.createElement('span');
    el.className='tap-trace';el.setAttribute('aria-hidden','true');
    el.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)';
    (modal||document.body).append(el);trails.add(el);
    for(let n=0;n<10;n++){
      const c=document.createElement('i'),a=n*.628+.24,r=28+(n*13)%33;
      const x=Math.cos(a)*r,y=Math.sin(a)*r;
      if(n%3===2)c.textContent=['<','/','>'][Math.floor(n/3)];
      el.append(c);
      c.animate([{transform:'translate(0,0) scale(.45)',opacity:.8},
        {transform:'translate('+x*.7+'px,'+y*.7+'px) scale(1.1)',opacity:.98,offset:.34},
        {transform:'translate('+x+'px,'+(y+9)+'px) scale(.4)',opacity:0}],
        {duration:560+15*n,fill:'forwards',easing:'ease-out'});
    }
    setTimeout(()=>clear(el),735);
  },{capture:true});
  if(root.dataset.service==='local'&&(/^\/(orders|admin|login)\/?$/.test(location.pathname)||['check','login','orders','admin'].includes(new URLSearchParams(location.search).get('view'))))return;

  // Each animation illustrates the selected example. All markup is local
  // and fixed. A new selection replaces the old scene and its animations.
  const plots={
    appearance:`
      <g class="demo-rise">
        <path d="M85 15h82q10 0 10 10v9q0 9-10 9h-67l-12 7v-8q-12 0-12-10v-7q0-10 9-10Z" class="demo-glass"/>
        <circle cx="92" cy="29" r="6" class="demo-paint"/>
        <path d="M106 26h52m-52 7h32" class="demo-ink"/>
      </g>
      <g class="demo-answer">
        <path d="M142 45h84q10 0 10 10v7q0 7-7 9v7l-12-7h-75q-10 0-10-10v-6q0-10 10-10Z" class="demo-paint"/>
        <path d="M149 55h60m-60 7h41m23-4 3 3 5-6" stroke="#fff1db"/>
      </g>
      <g class="demo-palette">
        <circle cx="249" cy="18" r="5" fill="#ff5c30"/><circle cx="249" cy="32" r="5" fill="#ffb363"/><circle cx="249" cy="46" r="5" fill="#b05dff"/>
      </g>`,
    tools:`
      <g class="demo-rise"><rect x="44" y="23" width="62" height="42" rx="10" class="demo-glass"/>
        <path d="m60 37 7 7-7 7m16 0h12" class="demo-ink"/></g>
      <path d="M106 44h110" class="demo-route"/>
      <path d="m166 13-31 36h21l-4 25 31-36h-20Z" class="demo-bolt"/>
      <circle cx="240" cy="44" r="23" class="demo-glass"/>
      <path d="m229 44 8 8 15-17" class="demo-check" pathLength="1"/>`,
    mods:`
      <g class="demo-rise"><path class="demo-glass" d="M74 12h169v64H74z"/>
        <path d="M95 12v64m21 0V12m21 0v64m21 0V12m21 0v64m21 0V12m21 0v64M74 33h169m0 21H74" stroke="#ff946833"/>
        <path d="M85 65h42l21-21h42l21-21h21" stroke="#ffa466" stroke-dasharray="2 4"/>
        <g stroke="#ffcf9f"><path d="m166 18 6 7m-6 0 6-7m-64 21 7 7m0-7-7 7"/></g>
        <circle cx="232" cy="23" r="7" stroke="#f7c082" class="demo-goal"/>
        <g class="demo-jump"><circle cx="85" cy="65" r="7" fill="#ff6127"/><circle cx="85" cy="65" r="3" fill="#ffe3b6"/></g>
      </g>`,
    server:`
      <path d="M65 44h30l13-14h25m53 28h29l14-14h20" class="demo-route"/>
      <g class="demo-rise"><rect x="32" y="18" width="32" height="54" rx="7" class="demo-glass"/>
        <path d="M44 65h8m-8-41h8" class="demo-ink"/>
        <rect x="247" y="24" width="55" height="36" rx="5" class="demo-glass"/>
        <path d="M274 61v6m-12 0h24" class="demo-ink"/></g>
      <g class="demo-stack">
        <rect x="130" y="12" width="60" height="18" rx="5" class="demo-glass"/>
        <rect x="130" y="35" width="60" height="18" rx="5" class="demo-glass"/>
        <rect x="130" y="58" width="60" height="18" rx="5" class="demo-glass"/>
        <path d="M150 21h29m-29 23h29m-29 23h29" stroke="#ffae6f"/>
        <circle cx="140" cy="21" r="2.8"/><circle cx="140" cy="44" r="2.8"/><circle cx="140" cy="67" r="2.8"/>
      </g>`,
    bots:`
      <g class="demo-robot">
        <path d="M115 27V15m-36 25v13m72-13v13" stroke="#ff7444" stroke-width="4"/>
        <circle cx="115" cy="12" r="4" fill="#ffbc83"/>
        <rect x="85" y="26" width="60" height="42" rx="13" class="demo-glass"/>
        <g class="demo-blink" stroke="#ffb677" stroke-width="5"><path d="M104 40v6m22-6v6"/></g>
        <path d="M110 55q5 5 11 0" stroke="#ffe7cf"/>
      </g>
      <g class="demo-answer"><path d="M179 17h51q12 0 12 12v9q0 12-12 12h-43l-15 10V49q-6-3-6-11v-9q0-12 13-12Z" class="demo-glass"/>
        <g class="demo-stack"><circle cx="189" cy="34" r="3.3"/><circle cx="204" cy="34" r="3.3"/><circle cx="219" cy="34" r="3.3"/></g>
      </g>`,
    custom:`
      <g transform="translate(160 46)">
        <g class="demo-layer bottom"><path d="M-38 8 0-11 38 8 0 27Z" class="demo-glass"/></g>
        <g class="demo-layer middle"><path d="M-38-1 0-20 38-1 0 18Z" class="demo-glass"/></g>
        <g class="demo-layer top"><path d="M-38-10 0-29 38-10 0 9Z" fill="#ff5d24" stroke="#ffa366"/>
          <path d="m-7-13-7 3 7 3m14-6 7 3-7 3m10 0m-11-8-5 10" stroke="#fff"/></g>
      </g>
      <path class="demo-flares" d="M97 21v16m-8-8h16m112 20v16m-8-8h16" stroke="#ffbf81"/>`
  };
  const preview=$('#showcase'),editor=$('.editor');
  const play=key=>{
    if(!Object.hasOwn(plots,key))return;
    preview.innerHTML='<svg viewBox="0 0 320 88" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+plots[key]+'</svg>';
    preview.dataset.example=key;
    if(active()&&preview.animate)preview.animate([{opacity:.12,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:345,easing:'ease-out'});
  };
  const selected=()=>$('#choices [aria-pressed=true]').dataset.key;
  play(selected());
  $('#choices').addEventListener('click',e=>{
    if(!e.target.closest('button[data-key]'))return;
    play(selected());
    const choices=$('#choices');
    if(matchMedia('(max-width:760px)').matches&&preview.getBoundingClientRect().bottom>innerHeight-10){
      choices.scrollIntoView({block:'start',behavior:active()?'smooth':'instant'});
    }
  });
  $('#replay').addEventListener('click',()=>play(selected()));

  // The price scale follows the native input, including keyboard changes.
  const bars=$('#price-bars'),range=$('#range'),calc=$('#calc'),scale=$('.price-scale');
  const count=44;
  const ticks=Array.from({length:count},(_,i)=>{
    const tick=document.createElement('i');
    tick.style.height=(9+Math.round(9*(.5+.5*Math.sin(i*.74))+6*(1+Math.sin(i*.22))+(i%5===0?6:0)))+'px';
    tick.style.setProperty('--delay',-(i%13)*.117+'s');
    bars.append(tick);return tick;
  });
  function level(){
    const ratio=(range.valueAsNumber-Number(range.min))/(Number(range.max)-Number(range.min));
    const pos=Math.round(ratio*(ticks.length-1));
    scale.style.setProperty('--progress',ratio*100+'%');
    ticks.forEach((el,i)=>{
      el.classList.toggle('earned',i<=pos&&calc.validity.valid);
      el.classList.toggle('peak',i===pos&&calc.validity.valid);
    });
  }
  range.addEventListener('input',level);calc.addEventListener('input',level);level();
  // Pause all decorative loops away from the viewport.
  const visible=new IntersectionObserver(entries=>{
    for(const e of entries)e.target.classList.toggle('in-frame',e.isIntersecting);
  });
  for(const el of [editor,scale,$('.outro'),$('#process')])visible.observe(el);

  // Let the assembly launch a light wave across the headline and controls.
  // Reuse the scene's activation state to ignore swipes and cancelled drags.
  const art=$('.art');
  const cue=new MutationObserver(()=>{
    if(!active()||!art.classList.contains('assembling'))return;
    const word=$('#headline span');
    if(!word.animate)return;
    word.animate([{backgroundPosition:'100% 0',textShadow:'0 0 0 #ff612e00'},
      {backgroundPosition:'48% 0',textShadow:'0 0 22px #ff612e6b',offset:.42},
      {backgroundPosition:'0% 0',textShadow:'0 0 0 #ff612e00'}],
      {duration:1320,easing:'ease-in-out'});
    $$('.stats>div').forEach((el,i)=>el.animate([{translate:'0 0'},{translate:'0 -5px',color:'#ffab72'},{translate:'0 0'}],
      {duration:480,delay:90*i+360,easing:'ease-in-out'}));
  });
  cue.observe(art,{attributes:true,attributeFilter:['data-mode']});
})();
