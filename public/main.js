(() => {
  const $=(s,el=document)=>el.querySelector(s), $$=(s,el=document)=>[...el.querySelectorAll(s)];
  const icon=name=>'<svg class="icon" aria-hidden="true"><use href="#i-'+name+'"/></svg>';
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2})+' сом';
  const on=()=>document.documentElement.dataset.fx!=='off';
  const mast=$('.mast'), menu=$('#menu'), nav=$$('#nav a'), progress=$('#scroll-progress');
  function toggle(force){
    const state=mast.classList.toggle('open',force);
    menu.setAttribute('aria-expanded',state);
    menu.setAttribute('aria-label',state?'Закрыть меню':'Меню');
  }
  menu.onclick=()=>toggle(!mast.classList.contains('open'));
  document.addEventListener('click',e=>{if(!menu.contains(e.target))toggle(false)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mast.classList.contains('open')){toggle(false);menu.focus()}});
  let queued=false;
  const sections=nav.map(a=>$(a.hash));
  function scroll(){
    queued=false;
    mast.classList.toggle('scrolled',scrollY>20);
    progress.style.transform='scaleX('+Math.max(0,scrollY/(document.documentElement.scrollHeight-innerHeight||1))+')';
    const idx=sections.reduce((acc,el,i)=>el.getBoundingClientRect().top<innerHeight*.36?i:acc,0);
    nav.forEach((link,i)=>i===idx?link.setAttribute('aria-current','location'):link.removeAttribute('aria-current'));
  }
  addEventListener('scroll',()=>{if(!queued){queued=true;requestAnimationFrame(scroll)}},{passive:true});scroll();
  const reveal=new IntersectionObserver(entries=>entries.forEach(entry=>{
    if(entry.isIntersecting){entry.target.classList.remove('pending');reveal.unobserve(entry.target)}
  }),{rootMargin:'0px 0px 5% 0px'});
  $$('.reveal').forEach(el=>{if(on()&&el.getBoundingClientRect().top>=innerHeight)el.classList.add('pending');reveal.observe(el)});
  const dialogs=$$('dialog');
  function docs(){
    const dialog=$('#docs');
    if(dialog.open)return;
    $('#doc-close').textContent=$('#workspace').open?'Вернуться к заявке':'Понятно';
    dialog.showModal();
    $('.panel-content',dialog).scrollTop=0;
  }
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-docs]'))docs();
    if(e.target.closest('[data-close]'))e.target.closest('dialog').close();
    const part=e.target.closest('[data-part]');
    if(part)$('#'+part.dataset.part).scrollIntoView({behavior:on()?'smooth':'instant',block:'start'});
  });
  for(const dialog of dialogs){
    let outside=false;
    dialog.addEventListener('pointerdown',e=>outside=e.target===dialog);
    dialog.addEventListener('click',e=>{if(outside&&e.target===dialog)dialog.close()});
  }
  const calc=$('#calc'), range=$('#range');
  function calculate(){
    const value=calc.valueAsNumber, valid=calc.validity.valid;
    $('#half1').textContent=$('#half2').textContent=valid?money(value/2):'…';
    $('#calc-info').textContent=valid?'Это пример расчёта. Точную стоимость согласуем до начала работы.':'Укажите целую сумму от 500 до 999 999 999 сом.';
    $('#use-budget').disabled=!valid;
    if(valid)range.value=value;
  }
  calc.oninput=calculate;range.oninput=()=>{calc.value=range.value;calculate()};calculate();
  // Illustrative editor snippets only. No source is executed.
  const services={
    appearance:['Кастомизация','Palette','theme','Оформление чата','Изменю вид сообщений, добавлю анимации и вынесу частые действия на удобные кнопки.',
      'class ChatStyle(Plugin):\n    def on_open(self, chat):\n        chat.theme = "midnight"\n        chat.accent = "ember"\n        chat.animate(180)\n        chat.refresh()'],
    tools:['Автоматизация','Zap','replies','Быстрые действия','Сделаю шаблоны ответов, сортировку чатов и команды, чтобы выполнять привычные действия одним нажатием.',
      'class QuickReply(Plugin):\n    def on_command(self, chat):\n        keys = self.templates\n        text = select(keys)\n        chat.draft = text\n        chat.focus()'],
    mods:['Читы и модификации','Swords','puzzle','Игровые инструменты','Добавлю разбор ходов, подсказки для головоломок или тренировочный режим там, где это допускают правила игры.',
      'class Trainer(Plugin):\n    def on_puzzle(self, game):\n        board = game.position\n        moves = board.legal()\n        hint = suggest(moves)\n        board.mark(hint)'],
    server:['Серверные решения','Server','sync','Синхронизация устройств','Подключу хранение данных и синхронизацию настроек. Использую ваш сервер или настрою бесплатный хостинг.',
      'class Sync(Plugin):\n    async def sync(self):\n        api = self.server\n        prefs = self.settings\n        await api.save(prefs)\n        self.show("Готово")'],
    bots:['Боты и юзерботы','Bot','bot','Команды в Telegram','Свяжу плагин с вашим ботом, добавлю команды и уведомления. Заранее обсудим нужные разрешения.',
      'class BotMenu(Plugin):\n    def on_open(self, menu):\n        bot = self.bot\n        menu.add("Статус")\n        menu.bind(bot.status)\n        menu.show()'],
    custom:['Своя идея','Puzzle','idea','Индивидуальный проект','Опишите задачу своими словами. Проверю, что возможно в exteraGram, и предложу подходящий способ реализации.',
      'class YourIdea(Plugin):\n    def on_load(self):\n        panel = self.panel\n        panel.title = "Идея"\n        panel.add(self.run)\n        panel.show()']
  };
  const code=$('#code'), choices=$('#choices');
  let selected='appearance', timer;
  for(const [id,[label,symbol]] of Object.entries(services)){
    const b=document.createElement('button');b.type='button';b.dataset.key=id;b.innerHTML=icon(symbol)+label;
    b.onclick=()=>select(id);choices.append(b);
  }
  function highlight(text){
    return text.split('\n').map(line=>'<span>'+escape(line).replace(/(&quot;.*?&quot;)|\b(class|def|async|await|self)\b|\b([A-Z]\w+|\d+)\b/g,
      (match,s,k)=>s?'<b>'+s+'</b>':k?'<em>'+k+'</em>':'<i>'+match+'</i>')+'</span>').join('');
  }
  function type(animate){
    clearInterval(timer);const source=services[selected][5];
    let index=0;
    if(!animate||!on()){code.innerHTML=highlight(source);return}
    code.textContent='';
    timer=setInterval(()=>{
      index+=3;code.innerHTML=highlight(source.slice(0,index));
      if(index>=source.length)clearInterval(timer);
    },29);
  }
  function select(key,animate=true){
    selected=key;const item=services[key];
    $$('#choices button').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.key===key));
    $('#file').textContent=item[2]+'.plugin';$('#example-title').textContent=item[3];$('#example-copy').textContent=item[4];
    type(animate);
  }
  select(selected,false);
  const editorVisible=new IntersectionObserver(([entry],observer)=>{
    if(entry.isIntersecting){type(true);observer.disconnect()}
  },{threshold:.35});editorVisible.observe($('.editor'));
  $('#replay').onclick=()=>{if(!on())$('#fx').click();type(true)};
  document.addEventListener('tl-motion',()=>{if(!on())type(false)});
  $('#choose').onclick=()=>window.TL.newOrder({category:selected});
  window.TL={$, $$, escape, icon, money, services, docs};
})();

// Interaction accents also run on the order pages.
(() => {
  const enabled=()=>document.documentElement.dataset.fx!=='off';
  const editor=document.querySelector('.editor');
  const tilt=matchMedia('(pointer:fine) and (min-width:900px)');
  editor.addEventListener('pointermove',e=>{
    if(!enabled()||!tilt.matches)return;
    const b=editor.getBoundingClientRect(),x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height;
    editor.style.setProperty('--rx',((.5-y)*8)+'deg');
    editor.style.setProperty('--ry',((x-.5)*9)+'deg');
    editor.style.setProperty('--gx',(x*100)+'%');editor.style.setProperty('--gy',(y*100)+'%');
  },{passive:true});
  const reset=()=>{editor.style.setProperty('--rx','0deg');editor.style.setProperty('--ry','0deg')};
  editor.onpointerleave=reset;document.addEventListener('tl-motion',reset);
  document.addEventListener('pointerdown',e=>{
    const element=e.target.closest('.pill,.circle,.decisions button,.choices button,.mail-row');
    if(!enabled()||!element||element.disabled)return;
    const b=element.getBoundingClientRect(),wave=document.createElement('span');
    wave.className='ripple';wave.setAttribute('aria-hidden','true');
    wave.style.setProperty('--x',e.clientX-b.left+'px');wave.style.setProperty('--y',e.clientY-b.top+'px');
    wave.style.setProperty('--r',Math.max(b.width,b.height)*1.55+'px');
    element.append(wave);wave.addEventListener('animationend',()=>wave.remove(),{once:true});setTimeout(()=>wave.remove(),850);
  },{passive:true});
  const progress=new IntersectionObserver(entries=>{
    for(const item of entries)if(item.isIntersecting){item.target.classList.add('lit');progress.unobserve(item.target)}
  },{threshold:.3});
  document.querySelectorAll('.timeline li').forEach(el=>progress.observe(el));
})();

// Effects are tied to actual input and kept outside the order data.
(() => {
  const {$,$$}=window.TL;
  const allowed=()=>document.documentElement.dataset.fx!=='off';
  const animate=(el,frames,ms,delay=0)=>{
    if(!el||!allowed()||!el.animate)return;
    return el.animate(frames,{duration:ms,delay,easing:'cubic-bezier(.2,.7,.2,1)'});
  };
  const pulse=[{transform:'translateY(5px)',opacity:.5},{transform:'translateY(-2px)',color:'#ff8955'},{transform:'none',opacity:1}];
  const intro=[{opacity:0,translate:'0 14px'},{opacity:1,translate:'0 0'}];
  const reveal=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      reveal.unobserve(entry.target);
      $$(':scope>button,:scope>details,:scope>div,:scope>li>article',entry.target).forEach((el,i)=>animate(el,intro,490,65*i));
    }
  },{threshold:.12});
  $$('.choices,.answers,.timeline,.stats').forEach(el=>reveal.observe(el));
  let lastUpdate=-500;
  $('.calculator').addEventListener('input',()=>{
    const time=performance.now();if(time-lastUpdate<124)return;lastUpdate=time;
    $$('.split strong').forEach((el,i)=>animate(el,pulse,290,i*50));
  });
  $('#choices').addEventListener('click',e=>{
    if(!e.target.closest('button'))return;
    animate($('#file'),pulse,350);animate($('.explain'),intro,450,60);
    animate($('.editor-top'),[{borderColor:'#ff7132'},{borderColor:'#ffffff20'}],750);
  });
  $('#panel').addEventListener('invalid',e=>animate(e.target,[{translate:'0'},{translate:'-4px'},{translate:'4px'},{translate:'0'}],270),true);
  $('.doc-links').addEventListener('click',e=>{
    const part=e.target.closest('[data-part]');if(!part)return;
    const section=$('#'+part.dataset.part);section.classList.remove('here');void section.offsetHeight;section.classList.add('here');
  });
  const tails=$('.tails');
  const tokens=['{ }','0','</>','[]','01','()','=>',';'];
  for(let i=0;i<36;i++){
    const el=document.createElement('i');
    if(i%3===0)el.textContent=tokens[i%tokens.length];
    el.style.left=(i%2===0?1+Math.random()*27:70+Math.random()*29)+'%';
    el.style.animationDelay=(-Math.random()*11)+'s';el.style.animationDuration=(5+Math.random()*6)+'s';
    tails.append(el);
  }
  for(const details of $$('.answers details')){
    const summary=$('summary',details);
    let anim=null,target=false;
    summary.addEventListener('click',event=>{
      if(!allowed()||!details.animate)return;
      event.preventDefault();
      const start=details.offsetHeight;
      target=anim?!target:!details.open;
      if(anim)anim.cancel();
      details.open=target;
      const end=details.offsetHeight;
      details.open=true;
      anim=animate(details,[{height:start+'px'},{height:end+'px'}],345);
      anim.onfinish=()=>{details.open=target;anim=null};
      if(target)animate($('p',details),intro,345);
    });
  }
  document.addEventListener('tl-motion',()=>{
    if(!allowed())document.getAnimations().filter(a=>!a.animationName&&!a.transitionProperty).forEach(a=>{try{a.finish()}catch{}});
  });
})();
