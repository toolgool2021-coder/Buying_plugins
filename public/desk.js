(() => {
  const { $, $$, icon, escape:esc, money, services, newOrder }=window.TL;
  const { account, request, identify, stages, hints, summary, selectBox, stamp, number, readDraft, hosted, docLink, telegram }=window.TL.orders;
  const path=location.pathname.replace(/\/$/,'');
  const checking=new URLSearchParams(location.search).get('view')==='check';
  if(!hosted || (!checking&&!['/orders','/admin','/login'].includes(path)))return;
  const staff=path==='/admin',desk=$('#desk'),query=new URLSearchParams(location.search);
  const scope=staff?'all':'mine';
  const small=matchMedia('(max-width: 820px)');
  const sessionPath=staff?'/admin':'/orders';
  const state={session:null,filter:'all',find:'',items:[],more:null,focus:null,listRequest:0,detailRequest:0,pending:false,settingsDirty:false};
  let unsubscribe, api, limit=20, ready=false;
  document.title='Личный кабинет · Toolgool';
  document.body.classList.add('with-desk');
  document.documentElement.dataset.hub='account';
  desk.hidden=false;
  const status=o=>'<span class="badge '+esc(o.stage)+'">'+esc(stages[o.stage])+'</span>';
  const url=(options={})=>'?'+new URLSearchParams({scope,...options});
  const gate=(heading,copy,action)=>`<div class="gate">${icon(staff?'LockKeyhole':'Inbox')}<h2>${heading}<span>.</span></h2><p>${esc(copy)}</p>${action}</div>`;
  const reloadButton='<button type="button" class="pill glass small" data-retry>'+icon('RefreshCw')+'Повторить</button>';
  const goHome='<a class="pill glass small home-short" href="/">'+icon('Crown')+'На главную</a>';
  function header(links=''){
    desk.innerHTML=`<div class="desk-halo"></div><div class="wrap hub">
      <div class="hub-top"><a class="brand" href="/" aria-label="Главная Toolgool">${icon('Crown')}<span>Toolgool<span class="accent">.</span></span></a>
      <div class="hub-links"><a class="link" href="/">Главная</a>${links}</div></div>
      <div id="hub-body"></div></div>`;
  }
  function seconds(ms){
    const n=Math.floor(Math.max(0,ms)/1000),d=Math.floor(n/86400),h=Math.floor(n%86400/3600),m=Math.floor(n%3600/60),s=n%60;
    return [d&&d+' д',h&&h+' ч',m&&m+' мин',(!d&&!h)&&s+' с'].filter(Boolean).slice(0,3).join(' ')||'0 с';
  }
  function track(o){
    const phase=['review','processing','discussion'];
    let start=o.created,checking=0,end=0;
    for(const e of o.history){
      if(end&&phase.includes(e.stage)){start=e.at;checking=end=0}
      if(!checking&&['processing','discussion'].includes(e.stage))checking=e.at;
      if(!phase.includes(e.stage)&&!end)end=e.at;
    }
    const clock=(from,to)=>'<b data-from="'+from+'" data-to="'+to+'">'+seconds((to||Date.now())-from)+'</b>';
    const declined=o.stage==='declined';
    const why=declined?o.history.find(e=>e.stage==='declined'&&e.at===end)?.note:'';
    const w=api.warranty(o),finished=w.state!=='waiting';
    const phases=[['Заявка',start],['Проверка',checking],[declined?'Отклонена':end?'Одобрена':'Решение',end]];
    if(!declined)phases.push(['Готово',w.start]);
    const stateIndex=finished?3:end?2:checking?1:0;
    const steps=phases.map(([title,at],i)=>{
      const current=i===stateIndex,done=i<stateIndex;
      const action=i===3&&staff&&w.canStart;
      const glyph=i===2&&declined?'X':i===3?'ShieldCheck':done||current&&end?'Check':'CircleDot';
      const caption=i===1&&end?'Без проверки':i===3&&end?(action?'Отметить':'В работе'):'Ожидается';
      const details=at?('<time datetime="'+new Date(at).toISOString()+'">'+stamp(at).replace(', ','<br>')+'</time>'):caption;
      const content='<i>'+icon(glyph)+'</i><span>'+title+'</span><small>'+details+'</small>';
      return `<div class="${current?'now':done?'past':''}" ${current?'aria-current="step"':''} style="--step:${i}">
        ${action?'<button type="button" data-finish-step aria-label="Отметить плагин готовым">'+content+'</button>':content}
      </div>`;
    }).join('');
    return `<div class="phase-track ${declined?'rejected':'four'} ${finished?w.state:''}" role="group" aria-label="Этапы заявки">${steps}</div>
      ${finished?'<div class="phase-warranty '+w.state+'">'+icon('ShieldCheck')+coverageLabel(w.state)+'</div>':''}
      <div class="duration">${icon('Clock3')}<span>${end?'До решения':checking?'Проверка идёт':'В очереди'}</span>${clock(end?start:checking||start,end)}
      ${checking&&end?'<span>Проверка</span>'+clock(checking,end):''}</div>
      ${why?'<div class="reason"><strong>Причина отклонения</strong><p>'+esc(why)+'</p></div>':''}`;
  }
  const localTime=new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'medium',timeZone:'Asia/Bishkek'});
  const coverageLabel=state=>state==='covered'?'Гарантия действует':'Гарантия истекла';
  function coverageCard(o){
    const w=api.warranty(o);
    if(w.state==='waiting'){
      if(o.stage==='declined')return '';
      return `<section class="coverage waiting">
        <div class="cover-title">${icon('ShieldCheck')}<strong>Гарантия · 6 месяцев</strong></div>
        <p>Отсчёт начнётся после отметки «Плагин готов».</p>
        ${staff&&w.canStart?'<button type="button" class="pill glass small" data-ready>'+icon('CheckCheck')+'Плагин готов</button>':''}
      </section>`;
    }
    const active=w.state==='covered';
    const date=ms=>'<time datetime="'+new Date(ms).toISOString()+'">'+localTime.format(ms)+'</time>';
    return `<section class="coverage ${w.state}" data-coverage="${w.state}">
      <div class="cover-title">${icon('ShieldCheck')}<strong role="status">${coverageLabel(w.state)}</strong><small>6 месяцев</small></div>
      ${active?`<div class="cover-remains"><span>Осталось</span><b role="timer">${api.timeLeft(w.left)}</b></div>
        <div class="cover-bar" aria-hidden="true"><i style="transform:scaleX(${w.ratio})"></i></div>`:''}
      <div class="cover-dates"><span>Начало${date(w.start)}</span><span>Окончание${date(w.end)}</span></div>
      <p>Время по Бишкеку${active?'':' · Дальнейшая поддержка по договорённости'}</p>
    </section>`;
  }
  const publicURL=o=>location.origin+'/?view=check#'+o.viewKey;
  async function publicCheck(){
    document.title='Проверка гарантии · Toolgool';
    const host=$('#hub-body');
    const fail=()=>{
      state.focus=null;
      host.innerHTML=gate('Ссылка недоступна','Проверьте адрес или запросите новую ссылку у разработчика.',goHome);
    };
    const key=location.hash.slice(1);
    addEventListener('hashchange',()=>location.reload());
    try{
      api=await account();
      unsubscribe=await api.subscribeCheck(key,data=>{
        const ready=data.state==='ready',no=data.state==='declined';
        const title=no?'Заявка отклонена':ready?'Плагин готов':data.state==='approved'?'Заявка одобрена':'Заявка на рассмотрении';
        state.focus={readyAt:data.readyAt,stage:data.state};
        host.innerHTML=`<article class="ticket-view ${no?'declined':''}">
          <div class="check-mark">${icon(no?'X':ready?'ShieldCheck':'Clock3')}</div>
          <p class="ticket-number">ЗАЯВКА · ${esc(number(data.number))}</p>
          <h1>${title}</h1>
          ${no?'<p>Гарантия по этой заявке не начиналась.</p>':coverageCard(state.focus)}
          <div class="ticket-note">${icon('LockKeyhole')}<p>Здесь виден только статус. Для поддержки и правок нужны чек и ID из раздела «Мои заказы». Ссылка и номер заявки их не заменяют.</p></div>
          <a class="pill glass small" href="/orders">${icon('Package')}Мои заказы</a>
        </article>`;
      },fail);
    }catch{fail()}
  }
  function sharePanel(o){
    if(o.trashed)return '';
    if(!o.viewKey)return staff&&api.ticketStage(o)!=='pending'?
      '<button class="link" type="button" data-service-action="share">'+icon('ExternalLink')+'Создать ссылку на статус</button>':'';
    const url=publicURL(o);
    return `<div class="share-panel">
      <div><a class="link" target="_blank" rel="noreferrer noopener" href="${esc(url)}">${icon('ExternalLink')}Статус по ссылке</a>
        <button class="link" data-copy="link" type="button">${icon('Copy')}Копировать ссылку</button></div>
      <small>Видны только номер, решение и срок гарантии.</small>
      <input class="copy-fallback" hidden readonly aria-label="Ссылка на статус" value="${esc(url)}">
    </div>`;
  }
  function supportPanel(o){
    if(!api.eligible(o))return '';
    const code=api.activeCode(o);
    const value=code?api.formatCode(code.key):'';
    const msg='Здравствуйте! Обращаюсь по заказу '+number(o.id)+'. ID поддержки '+value+'. ';
    const verified=o.receiptAt?'Чек проверен · '+stamp(o.receiptAt):'Чек не подтверждён';
    return `<section class="service-panel" data-support="${code?'live':'idle'}">
      <div class="service-title">${icon('KeyRound')}<strong>ID поддержки</strong>
        ${code?'<b role="timer">'+api.timeLeft(code.left)+'</b>':''}</div>
      ${code?`<div class="code-slot"><code>${value}</code><button type="button" class="mini" data-copy="key" aria-label="Скопировать ID">${icon('Copy')}</button></div>
        <p>Действует до ${localTime.format(code.end)} по Бишкеку.</p>`:
        `<p>${o.supportKey?'Предыдущий ID истёк. ':''}${staff?'Заказчик может получить ID в своей карточке заказа.':'Нажмите кнопку, чтобы получить ID на 24 часа. После окончания срока можно запросить новый.'}</p>
          ${staff?'':'<button type="button" class="pill glass small" data-service-action="support">'+icon('KeyRound')+(o.supportKey?'Получить новый ID':'Показать ID')+'</button>'}`}
      <div class="receipt-status ${o.receiptAt?'checked':''}">${icon(o.receiptAt?'BadgeCheck':'ReceiptText')}${esc(verified)}</div>
      ${staff?(code&&!o.receiptAt?'<button class="link" type="button" data-service-action="receipt">'+icon('Check')+'Подтвердить чек</button>':''):`
        <p>${o.receiptAt?'Для сообщений о поддержке и правках нужен действующий ID.':'Отправьте ID и чек разработчику в Telegram. Скройте данные карты. После проверки чека здесь можно будет написать о поддержке и правках.'} Новые функции могут оплачиваться отдельно.</p>
        ${code?'<a class="link" target="_blank" rel="noreferrer noopener" href="'+telegram+'?text='+encodeURIComponent(msg)+'">'+icon('Telegram')+(o.receiptAt?'Написать с ID':'Отправить ID и приложить чек')+'</a>':''}`}
    </section>`;
  }
  function syncSupport(o){
    const panel=$('[data-support]',desk);
    if(!panel||!o)return;
    const code=api.activeCode(o);
    if(code&&panel.dataset.support==='live')$('[role=timer]',panel).textContent=api.timeLeft(code.left);
    else if(Boolean(code)!==(panel.dataset.support==='live')){
      panel.outerHTML=supportPanel(o);
      supportControls(o);
      if(!staff){
        const send=$('#message-form button[type=submit]');
        if(send)send.disabled=!code||!o.receiptAt;
      }
    }
  }
  function supportControls(o){
    const host=$('#letter'),report=(text,good=false)=>{
      const note=$('#letter-note');
      if(!note||state.focus?.id!==o.id)return;
      note.classList.toggle('saved',good);note.textContent=text;
    };
    $$('[data-copy]',host).forEach(btn=>btn.onclick=async()=>{
      const key=btn.dataset.copy==='key',active=api.activeCode(o);
      if(key&&!active){syncSupport(o);return}
      const value=key?api.formatCode(active.key):publicURL(o);
      try{
        await navigator.clipboard.writeText(value);
        const previous=btn.innerHTML;
        btn.innerHTML=icon('Check')+(key?'':'Скопировано');
        setTimeout(()=>{if(btn.isConnected)btn.innerHTML=previous},1700);
      }catch{
        if(key){
          const range=document.createRange();range.selectNodeContents($('.code-slot code',host));
          const selected=window.getSelection();selected.removeAllRanges();selected.addRange(range);
        }else{
          const input=$('.copy-fallback',host);input.hidden=false;input.select();
        }
        report('Скопируйте выделенный текст.');
      }
    });
    $$('[data-service-action]',host).forEach(btn=>btn.onclick=async()=>{
      const action=btn.dataset.serviceAction;
      if(action==='receipt'&&!confirm('Вы сверили чек с оплатой по этой заявке? После подтверждения клиент сможет писать в поддержку с действующим ID.'))return;
      const draft=$('#message-form')?.elements.note.value;
      const fields=$('#message-form')?.elements;
      const dirty=state.settingsDirty;
      const open=$('.order-spec',host).open;
      await mutate({action,id:o.id,key:o.supportKey},async result=>{
        state.focus=result;renderLetter();
        $('.order-spec',host).open=open;
        const updated=$('#message-form')?.elements;
        if(dirty&&updated&&fields){
          updated.note.value=draft;
          if(staff){updated.price.value=fields.price.value;updated.stage.value=fields.stage.value;updated.stage.onchange()}
        }
        report(({receipt:'Чек подтверждён',share:'Ссылка создана',support:'ID доступен в течение 24 часов'})[action],true);
      });
    });
  }
  function setupSearch(){
    const form=$('#id-lookup'),feedback=$('#id-result');
    if(!form)return;
    form.onsubmit=async e=>{
      e.preventDefault();
      const input=form.elements.code,button=$('button',form);
      if(!api.normalizeCode(input.value)){feedback.textContent='Введите ID поддержки целиком, включая все пять групп символов.';return}
      feedback.textContent='Проверяю ID…';button.disabled=true;
      try{
        const result=await api.findBySupportCode(input.value);
        input.value='';feedback.textContent='Найдена заявка '+number(result.id);
        openLetter(result.id);
      }catch(err){feedback.textContent=err.message}
      finally{button.disabled=false}
    };
    form.elements.code.oninput=()=>{feedback.textContent=''};
  }
  function updateClocks(){
    if(document.hidden||!api)return;
    const card=$('[data-coverage]',desk);
    if(card&&state.focus){
      const w=api.warranty(state.focus);
      if(card.dataset.coverage!==w.state){
        card.outerHTML=coverageCard(state.focus);
        const trackEl=$('.phase-track',desk),label=$('.phase-warranty',desk);
        if(label&&trackEl){
          trackEl.classList.replace('covered','expired');
          label.classList.replace('covered','expired');
          label.innerHTML=icon('ShieldCheck')+coverageLabel(w.state);
        }
      }else if(w.state==='covered'){
        $('[role=timer]',card).textContent=api.timeLeft(w.left);
        $('.cover-bar i',card).style.transform='scaleX('+w.ratio+')';
      }
    }
    if(!checking)syncSupport(state.focus);
    if(state.soonest && Date.now()>=state.soonest){
      state.soonest=0;
      loadList(false,false,true);
    }
    for(const el of $$('[data-from][data-to="0"]',desk))el.textContent=seconds(Date.now()-Number(el.dataset.from));
  }
  setInterval(updateClocks,1000);
  document.addEventListener('visibilitychange',updateClocks);
  const phaseSets={all:'Все заявки',pending:'Ожидают решения',active:'В работе',covered:'Гарантия действует',expired:'Гарантия истекла',...stages};
  if(staff){phaseSets.unread='Непрочитанные';phaseSets.trash='Корзина'}
  function display(){
    document.title=(staff?'Управление заявками':'Мои заказы')+' · Toolgool';
    document.documentElement.dataset.hub=staff?'admin':'orders';
    header('<button data-exit class="pill glass small exit-account" type="button" aria-label="Выйти">'+icon('LogOut')+'Выйти</button>');
    $('[data-exit]',desk).onclick=async()=>{
      if(state.settingsDirty&&!confirm('Выйти без сохранения изменений?'))return;
      try{await api.access('exit');unsubscribe?.();desk.replaceChildren();location.replace('/login')}
      catch(e){$('#list-note').textContent=e.message}
    };
    $('#hub-body').innerHTML=`<div class="hub-title"><div><div class="eyebrow">${icon(staff?'Inbox':'Package')}${staff?'Управление заказами':'Личный кабинет'}</div>
      <h1>${staff?'Заявки':'Мои заказы'}<span>.</span></h1></div>
      ${staff?'<button type="button" class="pill glass small" data-filter="trash">'+icon('Trash2')+'Корзина</button>':'<button class="pill hot small" data-compose>'+icon('Plus')+(readDraft()?'Продолжить заявку':'Новый заказ')+'</button>'}</div>
      <div class="hub-cols">
        <aside class="mailbox">
          ${staff?`<form id="id-lookup" class="id-lookup">
            <label for="support-query">${icon('KeyRound')}Проверить ID поддержки</label>
            <div><input id="support-query" name="code" maxlength="65" placeholder="SUP-XXXX-XXXX-…" required autocapitalize="characters" autocomplete="off" spellcheck="false">
              <button class="pill glass small" type="submit">Найти</button></div>
            <p id="id-result" role="status"></p>
          </form>`:''}
          <div class="mail-tools">
            <div class="find-order">${icon('Search')}<input type="search" id="find-order" aria-label="Поиск по заявкам" maxlength="95" placeholder="${staff?'Название, номер или @ник':'Название или номер'}"></div>
            <button type="button" class="mini" id="sync" aria-label="Обновить заявки" title="Обновить заявки">${icon('RefreshCw')}</button>
          </div>
          <div class="desk-filter">${selectBox('filter',phaseSets,'all')}<button class="link" data-filter="${staff?'unread':'pending'}" id="focus-filter"></button></div>
          <div class="mail-list" id="mail-list" aria-label="Список заказов"></div>
          <div id="list-note" role="status"></div>
          <button class="link more" id="more-orders" hidden>Показать ещё</button>
        </aside>
        <div class="letter" id="letter"></div>
      </div>
      <div class="hub-foot"><span>${staff?'Входящие заявки':'Ваши заказы доступны на всех устройствах.'}</span>
        <span>Время по Бишкеку</span></div>`;
    $('[name=filter]',desk).setAttribute('aria-label','Фильтр заявок');
    $('#sync').onclick=()=>connect(true);
    $('#more-orders').onclick=()=>loadList(true);
    $('[name=filter]',desk).onchange=e=>filter(e.target.value);
    let delay;
    $('#find-order').oninput=e=>{
      const value=e.target.value.trim();clearTimeout(delay);delay=setTimeout(()=>{state.find=value;limit=20;loadList()},240);
    };
    $$('[data-filter]',desk).forEach(b=>b.onclick=()=>filter(state.filter===b.dataset.filter?'all':b.dataset.filter));
    if($('[data-compose]',desk))$('[data-compose]',desk).onclick=()=>newOrder();
    setupSearch();placeholder();
  }
  function filter(f){
    limit=20;state.filter=f;$('[name=filter]',desk).value=f;
    $$('[data-filter]',desk).forEach(b=>b.classList.toggle('chosen',b.dataset.filter===f));
    if(f==='trash'||state.focus?.trashed)closeLetter();
    loadList();
  }
  function placeholder(){
    $('#letter').innerHTML=`<div class="no-letters"><div class="empty-art"><img src="/public/assets/puzzle.webp" alt=""></div>
      <h2>${staff?'Входящие заявки':'История заказов'}<span>.</span></h2>
      <p>${staff?'Выберите заявку, чтобы прочитать описание, ответить клиенту и принять решение.':'В карточке заказа появятся время проверки, решение разработчика и все сообщения.'}</p>
      ${staff?'':'<button class="pill glass small" data-docs>'+icon('BookOpen')+'Как это будет делаться?</button>'}</div>`;
  }
  function updateURL(id){
    const u=new URL(sessionPath,location.origin);if(id)u.searchParams.set('id',id);
    if(location.href!==u.href)window.history.replaceState({},'',u.pathname+u.search);
  }
  function closeLetter(){
    state.focus=null;state.detailRequest++;desk.classList.remove('reading');updateURL('');
    placeholder();paintRows();if(small.matches)window.scrollTo({top:0,behavior:'instant'});
  }
  function paintRows(){
    const host=$('#mail-list'),list=state.items;
    const blank=state.filter==='trash'?'Корзина пуста':state.find||state.filter!=='all'?'Нет совпадений':staff?'Новых заявок пока нет':'Заказов пока нет';
    const html=list.map(o=>`<button class="mail-row ${state.focus?.id===o.id?'selected':''}" data-letter="${o.id}">
      <span class="envelope">${icon(services[o.request.category]?.[1]||'Puzzle')}${coverBadge(o)}</span>
      <span class="mail-info"><span class="meta-line">${staff&&!o.seen&&!o.trashed?'<i title="Не прочитано" aria-label="Не прочитано"></i>':''}${number(o.id)} · ${stamp(o.updated)}</span>
      <strong>${esc(o.request.title)}</strong>
      <span class="mail-caption">${o.trashed?'В корзине':badgeText(o)}${staff?' · '+esc(o.request.contact):o.price?' · '+money(o.price):''}</span></span></button>`).join('');
    const output=html||'<div class="desk-empty">'+icon('Inbox')+'<strong>'+blank+'</strong></div>';
    if(state.lastRows!==output){host.innerHTML=output;state.lastRows=output}
    $('#more-orders').hidden=!state.more;
    host.onclick=e=>{
      const item=e.target.closest('[data-letter]');
      if(item)openLetter(item.dataset.letter);
    };
  }
  function coverBadge(o){
    const w=api.warranty(o);
    if(w.state==='waiting'||o.trashed)return '';
    return '<span class="shield-dot '+w.state+'" title="'+coverageLabel(w.state)+'" aria-label="'+coverageLabel(w.state)+'">'+icon('ShieldCheck')+'</span>';
  }
  function badgeText(o){return '<span class="stage-text '+o.stage+'">'+esc(stages[o.stage])+'</span>'}
  async function loadList(append=false,refresh=false,quiet=false){
    const seq=++state.listRequest,btn=$('#sync');
    if(!quiet)btn.classList.add('syncing');
    if(append&&state.more)limit+=20;
    try{
      const result=await request(url({filter:state.filter,search:state.find,limit}));
      if(seq!==state.listRequest)return;
      state.items=result.items;
      state.soonest=result.soonest;
      state.more=result.next;
      $('#focus-filter').textContent=staff?'Новые · '+result.counts.unread:'В очереди · '+result.counts.pending;
      $('#list-note').textContent='';paintRows();
      if(refresh&&state.focus)await loadDetail(state.focus.id,true);
      if(!state.focus&&result.items.length&&!desk.classList.contains("reading")&&!small.matches&&!staff&&!query.get('id'))openLetter(state.items[0].id);
    }catch(e){if(e.status===401){location.replace('/login');return}if(seq===state.listRequest)$('#list-note').textContent=e.message}
    finally{if(seq===state.listRequest)btn.classList.remove('syncing')}
  }
  function openLetter(id,created=false){
    if(state.pending)return;
    if(state.settingsDirty&&!confirm('Выйти из карточки без сохранения изменений?'))return;
    state.settingsDirty=false;state.focus=null;
    desk.classList.add('reading');updateURL(id);
    $('#letter').innerHTML='<div class="desk-empty">'+icon('LoaderCircle')+'Загрузка заявки…</div>';
    if(small.matches)window.scrollTo({top:0,behavior:'instant'});
    loadDetail(id,false,created);
  }
  const backButton='<button type="button" class="link" data-inbox>'+icon('FolderOpen')+'Все заявки</button>';
  async function loadDetail(id,quiet=false,created=false){
    const seq=++state.detailRequest;
    try{
      const result=await request(url(quiet||created?{id}:{id,refresh:1}));if(seq!==state.detailRequest||state.pending)return;
      const old=state.focus;
      if(quiet&&old?.version===result.version&&old?.supportKey===result.supportKey&&old?.receiptAt===result.receiptAt&&old?.viewKey===result.viewKey)return;
      if(quiet&&state.settingsDirty){
        $('#letter-note').textContent='В заявке есть изменения. Скопируйте черновик и обновите карточку перед отправкой.';return;
      }
      state.focus=result;renderLetter(created);paintRows();
      if(staff&&!result.seen&&!result.trashed){
        await request(url(),'PATCH',{action:'seen',id,version:result.version});
        if(seq===state.detailRequest)loadList(false,false,true);
      }
    }catch(e){
      if(seq!==state.detailRequest)return;
      if(quiet&&$('#letter-note')&&e.status!==404){$('#letter-note').textContent=e.message;return}
      if(e.status===404){state.focus=null;state.settingsDirty=false;updateURL("")}
      $('#letter').innerHTML=backButton+'<p class="form-error">'+esc(e.message)+'</p>'; $('[data-inbox]',desk).onclick=closeLetter;
    }
  }
  function events(o){
    let last='';
    const rows=o.history.map(e=>{
      const flag=e.stage+'|'+e.price,change=flag!==last;last=flag;
      return `<div class="thread-event ${e.author==='owner'?'owner':''}">
        <div><strong>${e.author==='owner'?'Toolgool':'Заказчик'}</strong><time>${stamp(e.at)}</time></div>
        ${change?'<span>'+esc(stages[e.stage])+(e.price?' · '+money(e.price):'')+'</span>':''}
        ${e.note?'<p>'+esc(e.note)+'</p>':''}</div>`;
    });
    return rows.reverse().join('');
  }
  function editor(o){
    if(o.trashed)return '<div class="bin-actions"><button class="pill glass small" data-action="restore">'+icon('Undo2')+'Восстановить</button><button class="danger link" data-action="purge">'+icon('Trash2')+'Удалить навсегда</button></div>';
    const options=Object.fromEntries(Object.entries(stages).filter(([key])=>api.canMove(o,key)));
    const approved=api.ticketStage(o)==='approved'||api.eligible(o);
    if(!staff&&api.eligible(o)&&(!api.activeCode(o)||!o.receiptAt))return docLink;
    const choices=staff&&!approved&&options.accepted?`<div class="decisions">
        <button type="button" data-choice="processing">${icon('Clock3')}На проверку</button>
        <button type="button" data-choice="accepted">${icon('Check')}Одобрить</button>
        <button type="button" data-choice="declined">${icon('X')}Отклонить</button></div>`:'';
    const actions=staff?`${choices}${approved?'<details class="extra-actions"><summary>Цена и этап работы '+icon('ChevronDown')+'</summary>':''}<div class="form-grid"><label>Статус${selectBox('stage',options,o.stage)}</label>
      <label>Цена, сом<input type="number" name="price" value="${o.price??''}" min="500" max="999999999" inputmode="numeric" placeholder="От 500"></label></div>${approved?'<button type="button" class="link danger" data-action="trash">'+icon('Trash2')+'В корзину</button></details>':''}`:'';
    return `<form class="letter-form" id="message-form">${actions}
      <label><span id="message-label">${staff?'Комментарий клиенту':api.eligible(o)?'Обращение в поддержку · ID прикрепится автоматически':'Сообщение разработчику'}</span>
        <textarea name="note" rows="2" ${staff?'':'required'} maxlength="1200" placeholder="Напишите сообщение"></textarea></label>
      <p class="hint" id="decision-help" hidden></p>
      <div class="send-row"><button type="submit" class="pill hot small">${icon(staff?'Check':'Send')}<span>${staff?'Сохранить':'Отправить'}</span></button>
        ${staff?(approved?'':'<button type="button" class="link danger" data-action="trash">'+icon('Trash2')+'Удалить</button>'):docLink}</div>
      </form>`;
  }
  function renderLetter(created=false){
    const o=state.focus,d=o.request;
    const contact=staff?'https://t.me/'+encodeURIComponent(d.contact.slice(1)):telegram+'?text='+encodeURIComponent('Здравствуйте! Пишу по заказу '+number(o.id)+'.');
    const cost=o.price?'<strong>'+money(o.price)+'</strong><span>Два платежа по '+money(o.price/2)+'</span>':
      '<strong>'+(d.budget?'Бюджет '+money(d.budget):'Нужна оценка')+'</strong><span>'+(d.negotiable?'Можно обсудить цену':'Цена пока не согласована')+'</span>';
    const host=$('#letter');
    host.innerHTML=`<div class="letter-line">${backButton}<span>${number(o.id)}</span>
      <button class="mini" data-fresh title="Обновить статус" aria-label="Обновить статус">${icon('RefreshCw')}</button></div>
      ${created?'<div class="success">'+icon('CheckCheck')+'Заявка отправлена. Здесь появится ответ разработчика.</div>':''}
      <div class="subject">${o.trashed?'<span class="badge">В корзине</span>':status(o)}
      <h2>${esc(d.title)}</h2>
      <a class="link" target="_blank" rel="noopener noreferrer" href="${contact}">${icon('Telegram')} ${staff?esc(d.contact):'@Toolgool'}</a></div>
      ${track(o)}
      ${!staff&&!o.trashed?'<p class="case-hint">'+esc(hints[o.stage])+'</p>':''}
      <div class="quote">${cost}</div>${coverageCard(o)}
      ${sharePanel(o)}${supportPanel(o)}
      <details class="order-spec" ${staff&&api.ticketStage(o)==='pending'?'open':''}><summary>Детали заявки ${icon('Plus')}</summary>${summary(d)}</details>
      <div id="letter-note" role="status"></div>${editor(o)}
      <h3 class="history-title">${icon('History')}История заявки</h3><div class="thread">${events(o)}</div>`;
    if(document.documentElement.dataset.fx!=='off'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const target=$('.phase-track .now',host);
      target?.animate([{opacity:.35,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:450,easing:'ease-out'});
      $('.thread-event',host)?.animate([{transform:'translateX(-8px)',opacity:0},{transform:'translateX(0)',opacity:1}],{duration:380,easing:'ease-out'});
    }
    $('[data-inbox]',host).onclick=()=>{
      if(!state.settingsDirty||confirm('Закрыть карточку без сохранения?')){state.settingsDirty=false;closeLetter()}
    };
    $('[data-fresh]',host).onclick=()=>{
      if(!state.settingsDirty||confirm('Обновить заявку и сбросить несохранённые изменения?')){state.settingsDirty=false;loadDetail(o.id)}
    };
    $$('[data-action]',host).forEach(b=>b.onclick=()=>manage(b.dataset.action,o));
    supportControls(o);
    const form=$('#message-form');if(!form)return;
    const f=form.elements;
    form.oninput=()=>state.settingsDirty=true;
    if(staff){
      const decision=()=>{
        const choice=f.stage.value,reject=choice==='declined'&&o.stage!=='declined';
        const start=choice==='development'&&o.stage!==choice;
        const completion=choice==='ready'&&api.warranty(o).canStart;
        const delivered=choice==='delivered'&&o.stage!==choice;
        f.note.required=reject;
        f.price.required=['deposit','development','testing','balance','delivered'].includes(choice);
        $('#message-label').textContent=reject?'Причина отклонения · увидит клиент':'Комментарий клиенту';
        const help=$('#decision-help');
        help.hidden=!start&&!delivered&&!reject&&!completion;
        help.textContent=reject?'Клиент увидит это сообщение в карточке заказа.':start?'Переход в разработку подтверждает получение предоплаты.':completion?'Подтверждение запустит гарантию на 6 месяцев.':'Передача файла подтверждает полную оплату. Срок гарантии не изменится.';
        $$('[data-choice]',host).forEach(b=>b.setAttribute('aria-pressed',choice===b.dataset.choice));
        $('button[type=submit] span',form).textContent=choice===o.stage?'Сохранить':({processing:'Начать проверку',accepted:'Одобрить заявку',ready:completion?'Начать гарантию':'Сохранить статус',declined:'Отклонить заявку'})[choice]||'Сохранить статус';
      };
      if(api.warranty(o).canStart){
        for(const option of f.stage.options){
          if(['ready','review','processing','discussion','declined'].includes(option.value))option.hidden=true;
        }
      }
      f.stage.onchange=decision;
      const markReady=$('[data-ready]',host);
      const finishStep=$('[data-finish-step]',host);
      if(finishStep&&markReady)finishStep.onclick=()=>markReady.click();
      if(markReady)markReady.onclick=()=>{
        f.stage.value='ready';
        decision();
        form.requestSubmit();
      };
      $$('[data-choice]',host).forEach(b=>b.onclick=()=>{
        f.stage.value=b.dataset.choice;state.settingsDirty=true;decision();
        if(f.note.required)f.note.focus();
        else if(f.stage.value!==o.stage)form.requestSubmit();
      });
      decision();
    }
    form.onsubmit=async e=>{
      e.preventDefault();if(state.pending)return;
      const data={id:o.id,version:o.version,note:f.note.value.trim()};
      if(!staff&&api.eligible(o)){
        const code=api.activeCode(o);
        if(!code||!o.receiptAt){syncSupport(o);$('#letter-note').textContent='Для поддержки получите новый ID и подтвердите чек.';return}
        data.key=code.key;
      }
      if(staff){
        data.stage=f.stage.value;data.price=f.price.value?Number(f.price.value):null;
        if(data.stage==='ready'&&api.warranty(o).canStart &&
           !confirm('Завершить работу над плагином? Начнётся гарантия на 6 месяцев. Перезапустить её нельзя. Оплата и передача отмечаются отдельно.')){
          f.stage.value=o.stage;decision();return;
        }
        if(data.stage!==o.stage&&['development','delivered'].includes(data.stage)){
          const question=data.stage==='development'?'Подтверждаете получение предоплаты и начало разработки?':'Подтверждаете полную оплату и передачу файла клиенту?';
          if(!confirm(question))return;
        }
      }
      await mutate(data,async result=>{
        const collapsed=!$('.order-spec',host).open;
        state.focus=result;state.settingsDirty=false;renderLetter();
        if(collapsed)$('.order-spec',host).open=false;
        $('#letter-note').classList.add('saved');
        const started=data.stage==='ready'&&api.warranty(o).canStart;
        if(data.stage==='accepted'&&data.stage!==o.stage)$('[data-ready]',host)?.scrollIntoView({block:'nearest'});
        $('#letter-note').textContent=started?'Плагин готов. Гарантия действует.':staff?'Изменения сохранены':'Сообщение отправлено';
        if(started)$('.coverage',host).scrollIntoView({block:'nearest'});
      });
    };
  }
  async function manage(action,o){
    const question={trash:'Переместить заявку '+number(o.id)+' в корзину? Она исчезнет у клиента. Вы сможете её восстановить.',
      purge:'Удалить '+number(o.id)+' и всю переписку навсегда? Восстановить их будет нельзя.'};
    if(question[action]&&!confirm(question[action]))return;
    await mutate({action,id:o.id,version:o.version},()=>{state.settingsDirty=false;closeLetter()});
  }
  async function mutate(body,done){
    if(state.pending)return;
    const current=state.focus?.id;state.pending=true;state.detailRequest++;
    const controls=$$('button,textarea,input,select',$('#letter'));
    controls.forEach(c=>c.disabled=true);
    try{
      const result=await request(url(),'PATCH',body);
      if(current===state.focus?.id)await done(result);
      await loadList(false,false,true);
    }catch(e){
      const note=$('#letter-note');if(note){note.classList.remove('saved');note.textContent=e.message;note.scrollIntoView({block:'nearest'})}
    }finally{state.pending=false;controls.forEach(c=>c.disabled=false)}
  }
  const resume=query.get('resume')==='1' && Boolean(readDraft());
  function connect(manual=false){
    if(manual)$('#sync').classList.add('syncing');
    $('#list-note').textContent='Подключаюсь…';
    unsubscribe=api.listen(async()=>{
      if(!ready){
        ready=true;
        const id=query.get('id');
        if(id&&/^[a-f\d-]{36}$/i.test(id))openLetter(id,query.get('sent')==='1');
      }
      if(!state.pending)await loadList(false,true,!manual);
      $('#sync').classList.remove('syncing');
    },e=>{
      $('#sync').classList.remove('syncing');
      $('#list-note').textContent=e.message;
    });
  }
  let loginArt, modelHost, frame=0, tilt=0, target=0;
  function mountEmblem(){
    const space=$('.auth-emblem');
    if(!modelHost){
      modelHost=document.createElement('span');
      modelHost.className='auth-mesh';
      loginArt=window.createToolgoolModel(modelHost);
      loginArt.setSize(91,true);
      const paint=time=>{
        frame=0;
        if(document.hidden||!modelHost.isConnected)return;
        const motion=document.documentElement.dataset.fx!=='off';
        const t=motion?time/1000:0;
        tilt+=(target-tilt)*.12;
        loginArt.draw(t,motion?Math.sin(t*.94)*.85+tilt:0,-.27,Math.abs(tilt)*.66,5,0,motion);
        if(motion)frame=requestAnimationFrame(paint);
      };
      const run=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(paint)};
      document.addEventListener('visibilitychange',run);
      desk.addEventListener('pointermove',ev=>{
        if(ev.pointerType==='mouse')target=Math.max(-1,Math.min(1,(ev.clientX-innerWidth/2)/230));
      });
      desk.addEventListener('pointerleave',()=>target=0);
      run();
    }
    space.append(modelHost);
  }
  const emblem='<div class="auth-emblem" aria-hidden="true"><i></i><i></i></div>';
  function screen(mode='login',email=''){
    const register=mode==='register',reset=mode==='reset',verify=mode==='verify';
    const headings={login:'Вход',register:'Регистрация',reset:'Сброс пароля',verify:'Проверьте почту'};
    const labels={login:'Войти',register:'Зарегистрироваться',reset:'Получить ссылку',verify:'Я подтвердил почту'};
    const subtitle=verify?'Подтвердите адрес по ссылке из письма, чтобы войти.':
      reset?'Отправим ссылку для смены пароля на вашу почту.':
      resume?'Черновик сохранён. После входа вы вернётесь к заявке.':
      register?'Следите за заказами с любого устройства.':'Ваши заявки, статусы и переписка';
    document.title=headings[mode]+' · Toolgool';
    desk.classList.add('auth-screen');
    $('#hub-body').innerHTML=`<section class="auth-panel" aria-labelledby="sign-title">
      ${emblem}<h1 id="sign-title">${headings[mode]}<span>.</span></h1><p>${subtitle}</p>
      <form class="account-form" method="post">
        ${verify?'':`<label>Электронная почта<input type="email" autocomplete="username" name="email" placeholder="name@example.com" inputmode="email" spellcheck="false" autocapitalize="off" maxlength="254" value="${esc(email)}" required></label>`}
        ${reset||verify?'':`<div class="password-control">
          <label for="account-password">Пароль</label>
          <input type="password" id="account-password" name="password" autocomplete="${register?'new-password':'current-password'}" placeholder="${register?'От 8 символов':'Введите пароль'}" minlength="${register?8:1}" maxlength="320" required>
          <button type="button" class="mini" data-reveal aria-label="Показать пароль" aria-pressed="false">${icon('Eye')}</button>
        </div>
        <div class="auth-options"><label><input type="checkbox" name="remember" checked>Запомнить меня</label>
        ${register?'':'<button type="button" data-mode="reset" class="link">Забыли пароль?</button>'}</div>`}
        <p role="alert"></p>
        <button type="submit" class="pill hot">${icon(verify?'Check':'LogIn')}<span>${labels[mode]}</span></button>
        ${verify?'<button type="button" class="link" data-send>Отправить письмо</button>':''}
        <div class="auth-bottom">${mode==='login'?'Впервые здесь? <button type="button" class="link" data-mode="register">Регистрация</button>':
        '<button type="button" class="link" data-mode="login">Вернуться ко входу</button>'}</div>
      </form></section>`;
    mountEmblem();
    const form=$('.account-form'), f=form.elements,button=$('[type=submit]',form),message=$('[role=alert]',form);
    const reveal=$('[data-reveal]',form);
    if(reveal)reveal.onclick=()=>{
      const show=f.password.type==='password';f.password.type=show?'text':'password';
      reveal.setAttribute('aria-pressed',String(show));
      reveal.setAttribute('aria-label',show?'Скрыть пароль':'Показать пароль');
    };
    $$('[data-mode]',form).forEach(el=>el.onclick=async()=>{
      if(button.disabled)return;
      if(verify){
        try{await api.access('exit')}catch(e){message.textContent=e.message;return}
      }
      screen(el.dataset.mode,f.email?.value.trim());
    });
    if(verify)$('[data-send]',form).onclick=async e=>{
      const b=e.currentTarget;b.disabled=true;
      try{
        await api.access('verify');
        message.textContent='Письмо отправлено. Проверьте и папку «Спам».';
      }catch(err){message.textContent=err.message}
      finally{setTimeout(()=>b.disabled=false,30000)}
    };
    form.onsubmit=async event=>{
      event.preventDefault();if(button.disabled)return;
      button.disabled=true;message.textContent='';
      form.setAttribute('aria-busy','true');
      try{
        const result=await api.access(verify?'check':mode,f.email?.value.trim(),f.password?.value,f.remember?.checked);
        if(reset){
          message.textContent='Если аккаунт существует, на почту придёт ссылка. Проверьте и папку «Спам».';
          return;
        }
        if(result.verify){
          if(!verify)screen('verify');
          else message.textContent='Почта ещё не подтверждена. Перейдите по ссылке в письме.';
          return;
        }
        form.reset();location.replace(api.destination(result,resume));
      }catch(e){message.textContent=e.message}
      finally{button.disabled=false;form.removeAttribute('aria-busy')}
    };
  }
  async function start(){
    header();
    $('#hub-body').innerHTML='<div class="desk-empty">'+icon('LoaderCircle')+'Открываю кабинет…</div>';
    try{
      if(checking){await publicCheck();return}
      api=await account();
      const actor=state.session=await identify();
      const next=api.destination(actor,resume);
      if(!actor||actor.verify){
        const keep=new URLSearchParams();
        if(resume)keep.set('resume','1');
        if(/^[a-f0-9-]{36}$/i.test(query.get('id')||''))keep.set('id',query.get('id'));
        history.replaceState({},'','/login'+(keep.size?'?'+keep:''));
        screen(actor?.verify?'verify':'login');return;
      }
      if(next!==path){
        const id=query.get('id');
        location.replace(next+(id&&/^[a-f0-9-]{36}$/i.test(id)&&!next.includes('?')?'?id='+id:''));
        return;
      }
      display();connect();
    }catch(e){
      $('#hub-body').innerHTML=gate('Нет связи',e.message,reloadButton);
      $('[data-retry]',desk).onclick=start;
    }
  }
  window.addEventListener('pagehide',()=>{unsubscribe?.();desk.replaceChildren()});
  addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  start();
})();
