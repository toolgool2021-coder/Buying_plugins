(() => {
  const { $, $$, icon, money, escape:esc, services }=window.TL;
  const workspace=$('#workspace'), panel=$('#panel'), title=$('#panel-title');
  const hosted=document.documentElement.dataset.service==='local';
  if(hosted)$('footer .account-entry').href='/login';
  const telegram='https://t.me/Toolgool';
  const storage='tl.order.v1';
  const hosting={unsure:'Нужна консультация',none:'Без сервера',mine:'Есть свой сервер',free:'Нужен бесплатный хостинг'};
  const stages={review:'В очереди',processing:'На проверке',accepted:'Одобрена',discussion:'Обсуждение',deposit:'Ожидает предоплаты',development:'В разработке',testing:'Проверка и показ',ready:'Плагин готов',balance:'Ожидает доплаты',delivered:'Передан клиенту',declined:'Отклонена'};
  const hints={processing:'Изучаю требования и технические ограничения.',accepted:'Заявка принята. Согласуем цену и срок.',review:'Разработчик проверит возможность реализации и предложит условия.',discussion:'Уточните функции, цену и срок с разработчиком.',deposit:'Переведите предоплату только после согласования условий с @Toolgool.',development:'Предоплата подтверждена. Разработка началась.',testing:'Посмотрите демонстрацию и сообщите, всё ли работает по заданию.',ready:'Плагин готов. Обсудите демонстрацию и передачу файла с @Toolgool.',balance:'После демонстрации согласуйте с @Toolgool оплату второй половины.',delivered:'Плагин передан. Для поддержки или правок получите ID и предъявите чек.',declined:'Причина указана ниже. Если остались вопросы, напишите разработчику.'};
  let draft=null, page=0, session=null, busy=false, epoch=0;
  const active=()=>workspace.open;
  const today=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,10);
  const day=v=>v?v.split('-').reverse().join('.'):'По договорённости';
  const stamp=v=>new Date(v).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Bishkek'});
  const number=id=>'TL-'+id.slice(0,8).toUpperCase();
  const option=(items,selected)=>Object.entries(items).map(([key,label])=>'<option value="'+key+'" '+(selected===key?'selected':'')+'>'+esc(label)+'</option>').join('');
  const selectBox=(name,items,value)=>'<span class="select-box"><select name="'+name+'">'+option(items,value)+'</select>'+icon('ChevronDown')+'</span>';
  const errorBox='<p class="form-error" role="alert" hidden></p>';
  const docLink='<button type="button" class="link doc" data-docs>'+icon('BookOpen')+' Как это будет делаться?</button>';
  const resetDraft=()=>{draft=null;try{sessionStorage.removeItem(storage)}catch{}};
  function readDraft(){
    if(draft)return draft;
    try{
      const saved=JSON.parse(sessionStorage.getItem(storage));
      if(saved?.id&&Object.hasOwn(services,saved.category)&&Object.hasOwn(hosting,saved.hosting))return saved;
    }catch{}
    return null;
  }
  function keep(){try{sessionStorage.setItem(storage,JSON.stringify(draft));return true}catch{return false}}
  function show(heading,content){
    ++epoch;
    title.textContent=heading;panel.innerHTML=content;
    if(!active())workspace.showModal();
    title.focus({preventScroll:true});panel.scrollTop=0;
  }
  function error(message){
    const line=$('.form-error',panel);
    if(line){line.textContent=message;line.hidden=false;line.scrollIntoView({block:'nearest'})}
  }
  workspace.addEventListener('close',()=>{epoch++});
  let connection;
  function account(){
    return connection??=import('/public/account.js?v=16').catch(()=>{
      connection=null;
      throw new Error('Не удалось подключиться. Проверьте интернет и обновите страницу.');
    });
  }
  async function request(...args){return (await account()).request(...args)}
  async function identify(){
    return session=await (await account()).identify();
  }
  function newOrder(options={}){
    const old=readDraft();
    draft=old||{id:crypto.randomUUID(),category:'custom',title:'',features:'',count:1,links:'',hosting:'unsure',
      budget:'',estimate:false,negotiable:false,deadline:'',contact:'',extra:'',step:0};
    if(options.category&&Object.hasOwn(services,options.category))draft.category=options.category;
    if(options.budget){draft.budget=options.budget;draft.estimate=false}
    page=options.category||options.budget?0:Math.min(2,Number(draft.step)||0);
    renderForm();
  }
  window.TL.newOrder=newOrder;
  $$('[data-new]').forEach(button=>button.onclick=()=>newOrder(button.id==='use-budget'?{budget:$('#calc').value}:{}));
  $$('[data-orders]').forEach(button=>button.onclick=()=>location.assign('/orders'));
  const pages=['Идея','Условия','Проверка'];
  function idea(){
    return `<label>Название или короткая суть<input required name="title" maxlength="90" minlength="2" value="${esc(draft.title)}" placeholder="Например, быстрые ответы в чате"></label>
    <div class="form-grid category-row"><label>Категория${selectBox('category',Object.fromEntries(Object.entries(services).map(([id,v])=>[id,v[0]])),draft.category)}</label>
      <label>Плагинов<input required name="count" type="number" inputmode="numeric" min="1" max="99" value="${esc(draft.count)}"></label></div>
    <label>Что должен делать плагин?<textarea name="features" minlength="10" maxlength="3500" required rows="4" placeholder="Где будет кнопка, что произойдёт после нажатия? Если плагинов несколько, опишите каждый.">${esc(draft.features)}</textarea></label>
    <label>Ссылки на примеры <small>Необязательно</small><textarea name="links" maxlength="2004" rows="2" placeholder="До 4 ссылок, каждая с новой строки">${esc(draft.links)}</textarea></label>`;
  }
  function terms(){
    return `<label>Серверная часть${selectBox('hosting',hosting,draft.hosting)}</label>
    <p class="hint" id="host-note"></p>
    <div class="form-grid"><label>Бюджет, сом<input type="number" name="budget" inputmode="numeric" required min="500" max="999999999" placeholder="От 500" value="${esc(draft.budget)}"></label>
      <label>Желаемая дата <small>Необязательно</small><input type="date" name="deadline" min="${today()}" value="${esc(draft.deadline)}"></label></div>
    <label class="tick"><input type="checkbox" name="negotiable" ${draft.negotiable?"checked":""}>Готов обсудить цену</label>
    <label class="tick"><input type="checkbox" name="estimate" ${draft.estimate?'checked':''}>Нужна оценка, бюджет пока не определён</label>
    <p class="hint" id="estimate-note"></p>
    <label>Ваш Telegram · обязательно<input required name="contact" maxlength="33" autocapitalize="off" spellcheck="false" value="${esc(draft.contact)}" placeholder="@username"></label>
    <label>Другие пожелания <small>Необязательно</small><textarea name="extra" rows="3" maxlength="1200" placeholder="Версия exteraGram, особенности дизайна или сроки">${esc(draft.extra)}</textarea></label>`;
  }
  const parseLinks=s=>String(s).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  function payload(){
    const {id,category,title,features,count,links,hosting,budget,estimate,negotiable,deadline,contact,extra}=draft;
    return {id,category,title:title.trim(),features:features.trim(),count:Number(count),links:parseLinks(links),hosting,
      budget:estimate?null:Number(budget),negotiable:Boolean(negotiable),deadline,contact:contact.trim(),extra:extra.trim(),accepted:true};
  }
  function fields(d){
    return [['Проект',d.title],['Категория',services[d.category][0]],['Плагинов',d.count],['Функции',d.features],
      ['Сервер',hosting[d.hosting]],['Бюджет',d.budget?money(d.budget):'Нужна оценка'],['Обсудить цену',d.negotiable?'Да':'Нет'],['Срок',day(d.deadline)],['Контакт',d.contact],
      ['Пожелания',d.extra]].filter(([,v])=>v);
  }
  function summary(d){
    return '<dl class="summary">'+fields(d).map(([name,value])=>'<div><dt>'+name+'</dt><dd>'+esc(value)+'</dd></div>').join('')+
    (d.links.length?'<div><dt>Примеры</dt><dd>'+d.links.filter(link=>/^https?:\/\/[^\s]+$/i.test(link)).map(link=>'<a rel="noopener noreferrer nofollow" target="_blank" href="'+esc(link)+'">'+esc(link)+'</a>').join('<br>')+'</dd></div>':'')+'</dl>';
  }
  function review(){
    return summary(payload())+`<p class="hint">Заявка бесплатна. Цену согласуем до начала работы. Гарантия действует 6 месяцев с отметки «Плагин готов». Для поддержки и правок нужны чек и действующий ID из «Моих заказов». Новые функции могут оплачиваться отдельно. Не указывайте пароли, токены и данные для оплаты.</p>
      <div id="session-check" aria-live="polite">Проверяю соединение…</div>`;
  }
  function remember(form){
    if(page===2)return;
    for(const el of form.elements)if(el.name){draft[el.name]=el.type==='checkbox'?el.checked:el.value}
    draft.step=page;keep();
  }
  function check(form){
    const f=form.elements;
    if(page===0){
      f.title.setCustomValidity(f.title.value.trim().length<2?'Добавьте короткое название.':'');
      f.features.setCustomValidity(f.features.value.trim().length<10?'Опишите идею подробнее, хотя бы 10 символов.':'');
      const links=parseLinks(f.links.value);
      const valid=links.length<=4&&links.every(s=>{try{
        const url=new URL(s);return /^https?:\/\//i.test(s)&&!url.username&&!url.password&&s.length<=500;
      }catch{return false}});
      f.links.setCustomValidity(valid?'':'До 4 ссылок с https:// или http://, по одной на строку, до 500 символов каждая.');
    }
    if(page===1){
      const raw=f.contact.value.trim();
      f.contact.value=raw&&!raw.startsWith('@')?'@'+raw:raw;
      f.contact.setCustomValidity(/^@[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(f.contact.value)?'':'Укажите ник Telegram в формате @username.');
    }
    return form.reportValidity();
  }
  function explain(form){
    const f=form.elements;
    $('#host-note').textContent=({free:'Развёртывание стоит дороже. На бесплатном хостинге возможны задержки и ограничения ресурсов.',mine:'Условия подключения обсудим отдельно. Пароли и ключи здесь не нужны.',none:'Если всё работает на устройстве, платить за хостинг не придётся.',unsure:'Я проверю, нужен ли сервер для ваших функций.'})[f.hosting.value];
    f.budget.disabled=f.estimate.checked;
    const half=money(Number(f.budget.value)/2);
    $('#estimate-note').textContent=f.estimate.checked?'Минимальный заказ от 500 сом. Предложу цену после оценки.':f.budget.value&&f.budget.checkValidity()?'Для такого бюджета предоплата и остаток составят по '+half+'. Это пример, цену согласуем отдельно.':'Укажите общий бюджет от 500 сом.';
  }
  function renderForm(){
    const symbols=['Pencil','SlidersHorizontal','ClipboardList'];
    const steps=pages.map((name,i)=>'<span '+(i===page?'aria-current="step" ':'')+'class="'+(i===page?'current':i<page?'done':'')+'">'+icon(i<page?'Check':symbols[i])+name+'</span>').join('');
    show('Заказать плагин',`<div class="steps">${steps}</div><div class="quick">${docLink}<span>от 500 сом</span></div>
      <form id="order-form" novalidate>
        ${[idea,terms,review][page]()}
        ${errorBox}
        <div class="form-actions">
          ${page?'<button type="button" class="pill glass" id="back">Назад</button>':'<button class="link" type="button" id="clear">'+icon('Trash2')+' Сбросить</button>'}
          ${page===2?'<div id="send-slot"></div>':'<button type="submit" class="pill hot">'+(page===0?'Далее':'Проверить заявку')+'</button>'}
        </div>
      </form>`);
    const form=$('#order-form');[...form.children].forEach((el,i)=>el.style.setProperty('--i',i));
    form.dataset.step=String(page);
    if(page===1)explain(form);
    if(page===2)confirmStep();
    form.oninput=e=>{
      if(e.target.setCustomValidity)e.target.setCustomValidity('');
      if(page===1)explain(form);
      remember(form);
    };
    form.onchange=()=>remember(form);
    if(page>0)$('#back').onclick=()=>{remember(form);draft.step=--page;keep();renderForm()};
    else $('#clear').onclick=()=>{
      const b=$('#clear');
      if(b.dataset.confirm){resetDraft();newOrder();return}
      b.dataset.confirm='yes';b.textContent='Очистить черновик?';
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(busy||!check(form))return;
      if(page<2){remember(form);draft.step=++page;keep();renderForm();return}
      if(!session||session.verify||!form.elements.agree?.checked)return;
      const current=epoch;
      busy=true;const lock=$$('button,input',form);lock.forEach(el=>el.disabled=true);
      try{
        const result=await request('','POST',payload());resetDraft();
        location.assign('/orders?id='+encodeURIComponent(result.id)+'&sent=1');
      }catch(e){if(epoch===current){error(e.message);if(!session)confirmStep()}}
      finally{busy=false;lock.forEach(el=>el.disabled=false)}
    };
  }
  async function confirmStep(){
    const op=epoch, box=$('#session-check'), slot=$('#send-slot');
    try{
      await identify();if(op!==epoch)return;
      if(!session||session.verify){
        if(!keep()){error('Разрешите хранение черновика в браузере и попробуйте снова.');return}
        box.innerHTML='<p class="hint">Войдите, чтобы отправить заявку и следить за ней с любого устройства. Черновик сохранён в этой вкладке.</p>';
        slot.innerHTML='<a class="pill hot" href="/login?resume=1">'+icon('LogIn')+'Войти</a>';
        return;
      }
      box.innerHTML='<p class="hint">Заказ и ответ разработчика будут в разделе «Мои заказы».</p>'+
        '<label class="tick"><input name="agree" required type="checkbox"><span>Я прочитал условия заказа и согласен передать заявку и контакт разработчику.</span></label>';
      slot.innerHTML='<button type="submit" class="pill hot">'+icon('Send')+'Отправить заявку</button>';
    }catch(e){
      if(op===epoch){box.innerHTML='<button type="button" class="link" id="recheck">'+icon('RefreshCw')+' Повторить подключение</button>';$('#recheck').onclick=confirmStep;error(e.message)}
    }
  }
  window.TL.orders={account,request,identify,stages,hints,summary,selectBox,stamp,day,number,readDraft,hosted,docLink,telegram};
  const qp=new URLSearchParams(location.search);
  if(qp.has('view')||qp.has('admin')){
    const action=qp.has('admin')?'admin':qp.get('view');
    if(['orders','admin','login'].includes(action)){
      qp.delete('view');qp.delete('admin');
      window.history.replaceState({},'','/'+action+(qp.size?'?'+qp:''));
    }
    if(action==='new'||action==='resume'){
      if(hosted)window.history.replaceState({},'',location.pathname+location.hash);
      if(action==='resume')newOrder();
      if(action==='new')newOrder({category:qp.get('category')||undefined,budget:qp.get('budget')||undefined});
    }
  }
})();
