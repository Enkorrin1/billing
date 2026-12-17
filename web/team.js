/* Shared team workspace. Functions and access are deliberately separate. */
const TeamUI = (() => {
  let dealQuery = '', meetingQuery = '', myDeals = false, myMeetings = false, compactDeals = null;
  let tab = 'people', search = '', onlyMine = false, peopleFilter = 'active', auditRows = null, meetingFilter = 'all';
  const availability = {available:'На работе',vacation:'В отпуске',sick:'Больничный',away:'Отсутствует'};
  const tabs = {people:'Сотрудники',clients:'Доступ к клиентам',functions:'Функции',audit:'История'};
  const data = () => state.teamWorkspace;
  const person = id => data()?.people.find(p => p.id === id);
  const name = id => person(id)?.name || 'Не назначен';
  const fnName = code => data()?.functions.find(f => f.code === code)?.name || code;
  const can = permission => data()?.my_permissions.includes(permission);
  const empty = (title, text) => `<div class="empty"><strong>${esc(title)}</strong><p>${esc(text)}</p></div>`;
  const chips = codes => codes.map(c => `<span class="team-chip">${esc(fnName(c))}</span>`).join('') || '<span class="muted">Функции не назначены</span>';
  const dateTime = value => value ? new Date(value).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : 'Без срока';
  const shortDate = value => value ? new Date(value).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : 'Без срока';
  const localDate = value => {if(!value)return '';const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
  const selectOptions = (values, selected) => Object.entries(values).map(([k,v])=>`<option value="${esc(k)}" ${String(k)===String(selected)?'selected':''}>${esc(v)}</option>`).join('');
  const personOptions = (selected, blank=true, exclude=null) => (blank?'<option value="">Не назначен</option>':'') + data().people.filter(p=>(p.active||p.id===selected)&&p.id!==exclude).map(p=>`<option value="${p.id}" ${p.id===selected?'selected':''}>${esc(p.name)}${!p.active?' · отключён':p.availability!=='available'?' · '+availability[p.availability]:''}</option>`).join('');
  const clientOptions = (selected,selectedName='Клиент встречи') => '<option value="">Выберите клиента</option>'+(selected&&!data().clients.some(c=>c.id===selected)?`<option value="${selected}" selected>${esc(selectedName)}</option>`:'')+data().clients.map(c=>`<option value="${c.id}" ${c.id===selected?'selected':''}>${esc(c.name)}</option>`).join('');
  const functionsField = selected => `<fieldset class="team-fieldset"><legend>Функции в команде</legend><div class="team-check-grid">${data().functions.filter(f=>f.active).map(f=>`<label class="team-check"><input type="checkbox" name="functions" value="${esc(f.code)}" ${selected.includes(f.code)?'checked':''}><span>${esc(f.name)}<small>${esc(f.category)}</small></span></label>`).join('')}</div><p class="muted">Можно совмещать несколько функций. Права доступа задаются отдельно.</p></fieldset>`;
  const participantsField = selected => `<fieldset class="team-fieldset"><legend>Участники команды</legend><div class="team-check-grid">${data().people.filter(p=>p.active||selected.includes(p.id)).map(p=>`<label class="team-check"><input type="checkbox" name="participants" value="${p.id}" ${selected.includes(p.id)?'checked':''}><span>${esc(p.name)}</span></label>`).join('')}</div></fieldset>`;

  let activeSection='';
  function enterSection(next){if(activeSection!==next){search='';onlyMine=false;activeSection=next}}
  function reset() {activeSection='';dealQuery=meetingQuery='';myDeals=myMeetings=false;compactDeals=null;tab='people';search='';onlyMine=false;peopleFilter='active';auditRows=null;meetingFilter='all';document.querySelector('#team-dialog')?.remove();}
  async function reload() {
    const uid=state.user?.id;
    const fresh=await api('/team');
    if(state.user?.id!==uid)return;
    state.teamWorkspace=fresh;
    state.staff=state.staff.filter(p=>fresh.people.some(x=>x.id===p.id&&x.active)).map(p=>({...p,...fresh.people.find(x=>x.id===p.id)}));
    // Keep current-user access badges in sync after an administrative edit.
    const me=fresh.people.find(p=>p.id===uid);
    if(me){state.user.is_manager=me.is_manager;if(state.profile)Object.assign(state.profile,{functions:me.functions,job_title:me.job_title});}
    if(state.view==='dashboard')scheduleDashboardRefresh();else if(['team','tasks','notifications','meetings','deals'].includes(state.view))window.render();if(state.view==='task')await TasksUI.softRefresh();
  }
  function render() {
    enterSection('render');
    const d=data();
    if(!d){shell('Настройки команды','',`<section class="panel">${empty('Данные команды недоступны','Повторите загрузку.')}<button class="button" id="team-retry">Повторить</button></section>`);document.querySelector('#team-retry').onclick=()=>reload().catch(e=>toast(e.message,'error'));return;}
    const visibleTabs=Object.entries(tabs).filter(([key])=>key!=='audit'||d.can_dispatch);
    if(tab==='audit'&&!d.can_dispatch)tab='people';
    const add = tab==='people'&&d.can_admin?'Добавить сотрудника':tab==='tasks'&&can('tasks')?'Новая задача':tab==='meetings'&&can('meetings')?'Запланировать встречу':tab==='deals'&&can('sales')?'Новая сделка':tab==='functions'&&d.can_admin?'Добавить функцию':null;
    const body=({overview:overview,people:people,clients:clients,tasks:()=>workList('tasks'),meetings:()=>workList('meetings'),deals:()=>workList('deals'),functions:functions,audit:history})[tab]();
    shell('Настройки команды',`<button class="button" id="team-refresh">Обновить</button>${add?`<button class="button primary" id="team-add">${icon('plus',15)}${add}</button>`:''}`,
      `<nav class="team-tabs" aria-label="Разделы команды">${visibleTabs.map(([key,label])=>`<button class="${key===tab?'active':''}" data-team-tab="${key}" ${key===tab?'aria-current="page"':''}>${label}</button>`).join('')}</nav>${body}`,
      {kicker:'Настройки',lead:'Сотрудники, обязанности и права доступа.'});
    document.querySelector('#team-refresh').onclick=async e=>{e.currentTarget.disabled=true;try{await reload();}catch(err){toast(err.message,'error');e.target.disabled=false;}};
    document.querySelectorAll('[data-team-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.teamTab;search='';render();if(tab==='audit')loadHistory();});
    document.querySelector('#team-add')?.addEventListener('click',()=>tab==='people'?staffDialog():tab==='functions'?functionDialog():workDialog(tab));
    const strip=document.querySelector('.team-tabs'),activeTab=strip?.querySelector('.active');
    if(strip&&activeTab&&strip.scrollWidth>strip.clientWidth)strip.scrollLeft+=activeTab.getBoundingClientRect().left-strip.getBoundingClientRect().left-(strip.clientWidth-activeTab.offsetWidth)/2;
    bind();
  }
  function stat(value,label){return `<div class="team-stat"><strong>${value}</strong><span>${label}</span></div>`;}
  function overview() {
    const d=data(), me=state.user.id, now=Date.now();
    const tasks=d.tasks.filter(t=>!['done','cancelled'].includes(t.status));
    const meetings=d.meetings.filter(m=>m.status==='planned');
    const deals=d.deals.filter(r=>!['won','lost'].includes(r.stage));
    const next=[...tasks.filter(t=>t.status==='review'?t.reviewer_id===me:t.owner_id===me||t.participants.includes(me)).map(t=>({kind:'tasks',id:t.id,title:t.title,client:t.customer_name,at:t.due_at,action:t.status==='review'?'Проверить результат':'Выполнить задачу'})),
      ...meetings.filter(m=>m.host_id===me||m.organizer_id===me||m.participants.includes(me)).map(m=>({kind:'meetings',id:m.id,title:m.title,client:m.customer_name,at:m.starts_at,action:m.host_id===me?'Провести встречу':'Участвовать во встрече'})),
      ...deals.filter(r=>r.owner_id===me).map(r=>({kind:'deals',id:r.id,title:r.title,client:r.customer_name,at:r.due_at,action:r.next_action}))].sort((a,b)=>(a.at?new Date(a.at).getTime():Infinity)-(b.at?new Date(b.at).getTime():Infinity));
    const newEvents=(d.events||[]).filter(e=>!e.read_at);
    const unassigned=[...tasks.filter(t=>!t.owner_id),...meetings.filter(m=>!m.host_id),...deals.filter(r=>!r.owner_id)];
    return `<div class="team-stats">${stat(d.people.filter(p=>p.active).length,'активных сотрудников')}${stat(tasks.length,'открытых задач')}${stat(meetings.length,'предстоящих встреч')}${stat(deals.length,'сделок в работе')}</div>
      ${unassigned.length?`<div class="notice" role="status">${unassigned.length} записей без ответственного после передачи работы. Назначьте сотрудника во вкладках задач, встреч и продаж.</div>`:''}
      ${newEvents.length?`<section class="panel team-new-assignments"><div class="team-panel-head"><h2>Новые назначения</h2><span class="badge">${newEvents.length}</span></div>${newEvents.map(e=>`<button class="team-action-row" data-edit-work="${e.entity}:${e.entity_id}"><span><strong>${esc(e.title)}</strong><small>${esc(e.customer_name)} · ${{tasks:'Задача',meetings:'Встреча',deals:'Сделка'}[e.entity]}</small></span><span class="muted">${dateTime(e.created_at)}</span></button>`).join('')}</section>`:''}
      <div class="team-overview"><section class="panel"><div class="team-panel-head"><h2>Мои следующие действия</h2><span class="muted">${next.length}</span></div>${next.length?next.map(r=>`<button class="team-action-row" data-edit-work="${r.kind}:${r.id}"><span><strong>${esc(r.title)}</strong><small>${esc(r.client)} · ${esc(r.action)}</small></span><span class="${r.at&&new Date(r.at).getTime()<now?'team-late':'muted'}">${dateTime(r.at)}</span></button>`).join(''):empty('Всё под контролем','Назначенные задачи, встречи и следующие шаги по продажам появятся здесь.')}</section>
      <section class="panel"><div class="team-panel-head"><h2>${d.can_dispatch?'Загрузка команды':'Загрузка по доступной работе'}</h2><span class="muted">Текущая неделя</span></div>${d.people.filter(p=>p.active).map(p=>{const w=p.workload,ratio=p.capacity_minutes?Math.round(w.week_minutes/p.capacity_minutes*100):null;return `<div class="team-load-row"><div><strong>${esc(p.name)}</strong><small>${esc(p.department||availability[p.availability])}</small></div><div><div class="team-load-meta"><span>${hours(w.week_minutes)} / ${hours(p.capacity_minutes)}</span><strong class="${ratio>100?'team-late':''}">${ratio===null?'—':ratio+'%'}</strong></div><progress max="100" value="${Math.min(100,ratio||0)}" aria-label="Загрузка ${esc(p.name)}"></progress><small>${w.tasks} задач · ${w.week_meetings} встреч${w.overdue?` · ${w.overdue} просрочено`:''}</small></div></div>`;}).join('')}<p class="team-footnote">План задач со сроком на эту неделю и длительность встреч. Задачи без срока отображаются в общем плане сотрудника.</p></section></div>`;
  }
  function toolbar(extra='') {return `<div class="team-toolbar"><label class="team-search">${icon('search',16)}<span class="visually-hidden">Поиск в разделе команды</span><input id="team-search" type="search" placeholder="Имя, функция, клиент или тема" value="${esc(search)}"></label>${extra}</div>`;}
  function people() {
    const d=data();
    const items=d.people.filter(p=>peopleFilter==='all'||Boolean(p.active)===(peopleFilter==='active'));
    return toolbar(`<label>Доступ<select class="field" id="team-people-filter">${selectOptions({active:'Активные',inactive:'Отключённые',all:'Все сотрудники'},peopleFilter)}</select></label>`)+`<section class="panel team-directory"><div class="team-table-head"><span>Сотрудник и функции</span><span>Ответственность</span><span>Загрузка</span><span>Доступ</span></div>${items.map(p=>`<article class="team-person-row" data-team-search="${esc([p.name,p.department,p.job_title,...p.functions.map(fnName)].join(' ').toLocaleLowerCase('ru-RU'))}"><div class="team-identity">${avatar(p)}<div><strong>${esc(p.name)}</strong><small>${esc(p.job_title||'Должность не указана')}</small><div class="team-chips">${chips(p.functions)}</div></div></div><div><strong>${esc(p.department||'Без подразделения')}</strong><small>${p.manager_id?'Руководитель: '+esc(name(p.manager_id)):availability[p.availability]}</small><small>${p.workload.clients} клиентов</small></div><div><strong>${p.workload.tasks} задач · ${hours(p.workload.planned_minutes)}</strong><small>${hours(p.capacity_minutes)} в неделю${p.workload.overdue?` · ${p.workload.overdue} просрочено`:''}</small></div><div><span class="badge">${!p.active?'Отключён':p.role==='admin'?'Администратор':p.is_manager?'Менеджер':'Сотрудник'}</span><button class="button small" data-edit-person="${p.id}">${d.can_admin?'Настроить':'Подробнее'}</button></div></article>`).join('')||empty('Сотрудников нет','Измените фильтр или добавьте сотрудника.') }<div id="team-search-empty" hidden>${empty('Ничего не найдено','Измените поисковый запрос.')}</div></section>`;
  }
  function clients() {
    return toolbar()+`<section class="panel">${data().clients.map(c=>`<article class="team-client-row" data-team-search="${esc((c.name+' '+c.email).toLocaleLowerCase('ru-RU'))}"><div class="team-panel-head"><div><h2>${esc(c.name)}</h2><small>${esc(c.email)}</small></div>${can('clients')?`<button class="button small" data-edit-client="${c.id}">Назначить команду</button>`:''}</div><div class="team-client-members">${Object.entries(data().client_roles).filter(([key])=>key!=='specialist').map(([key,label])=>{const m=c.members.find(m=>m.responsibility===key);return `<div><small>${label}</small><strong>${m?esc(name(m.user_id)):'Не назначен'}</strong></div>`;}).join('')}</div><p class="muted">Участники: ${c.members.filter(m=>m.responsibility==='specialist').map(m=>esc(name(m.user_id))).join(', ')||'не назначены'}</p></article>`).join('')||empty('Нет закреплённых клиентов','Координатор назначает команду клиента. Доступ к встрече не открывает остальные проекты клиента.')}<div id="team-search-empty" hidden>${empty('Клиенты не найдены','Измените поисковый запрос.')}</div></section>`;
  }
  function workList(kind) {
    const d=data(), states=kind==='tasks'?d.task_states:kind==='meetings'?d.meeting_states:d.deal_stages;
    let items=d[kind];
    if(onlyMine)items=items.filter(r=>kind==='meetings'?r.host_id===state.user.id||r.organizer_id===state.user.id||r.participants.includes(state.user.id):r.owner_id===state.user.id||(kind==='tasks'&&(r.reviewer_id===state.user.id||r.participants.includes(state.user.id))));
    const terminal=r=>kind==='deals'?['won','lost'].includes(r.stage):kind==='tasks'?['done','cancelled'].includes(r.status):r.status!=='planned';
    items=[...items].sort((a,b)=>Number(terminal(a))-Number(terminal(b))||(new Date(a.starts_at||a.due_at||'9999-01-01').getTime()-new Date(b.starts_at||b.due_at||'9999-01-01').getTime()));
    return toolbar(`<label class="team-check"><input type="checkbox" id="team-only-mine" ${onlyMine?'checked':''}>Только мои</label>`)+`<section class="panel">${items.map(r=>`<article class="team-work-row" data-team-search="${esc((r.title+' '+r.customer_name+' '+name(r.owner_id||r.host_id)).toLocaleLowerCase('ru-RU'))}"><div><span class="badge ${terminal(r)?'closed':'working'}">${esc(states[r.status||r.stage])}</span><h2>${esc(r.title)}</h2><p>${esc(r.customer_name)} · ${kind==='meetings'?'Ведущий':'Ответственный'}: ${esc(name(r.host_id||r.owner_id))}</p>${kind==='deals'?`<small>Дальше: ${esc(r.next_action)}</small>`:kind==='tasks'?`<small>${hours(r.planned_minutes)}${r.reviewer_id?' · Проверяет '+esc(name(r.reviewer_id)):''}${r.deal_id?' · Из сделки №'+r.deal_id:''}${r.meeting_id?' · Из встречи №'+r.meeting_id:''}</small>`:`<small>${r.duration_minutes} мин · ${esc(r.agenda)}</small>`}</div><div class="team-work-actions"><span class="${!terminal(r)&&r.due_at&&new Date(r.due_at)<new Date()?'team-late':'muted'}">${dateTime(r.starts_at||r.due_at)}</span><button class="button small" data-edit-work="${kind}:${r.id}">${r.can_edit?'Открыть и изменить':'Подробнее'}</button>${kind==='deals'&&r.stage==='won'&&r.can_edit?`<button class="button small" data-handoff="${r.id}" ${r.handoff_task_id?'disabled':''}>${r.handoff_task_id?'Передано · задача №'+r.handoff_task_id:'Передать в работу'}</button>`:''}${kind==='meetings'&&r.status==='held'&&r.can_edit?`<button class="button small" data-publish-meeting="${r.id}" ${r.shared_at?'disabled':''}>${r.shared_at?'Итоги опубликованы':'Опубликовать итоги'}</button>`:''}${kind==='meetings'&&can('tasks')?`<button class="button small" data-meeting-task="${r.id}">Задача по итогам</button>`:''}</div></article>`).join('')||empty(kind==='tasks'?'Задач пока нет':kind==='meetings'?'Встреч пока нет':'Сделок пока нет','Создайте запись или измените фильтр.')}<div id="team-search-empty" hidden>${empty('Записи не найдены','Измените поисковый запрос.')}</div></section>`;
  }
  function functions() {
    return `<section class="panel"><div class="team-panel-head"><h2>Функции команды</h2><span class="muted">${data().functions.length} функций</span></div><p class="team-footnote">Функция описывает работу человека. Сотрудник может совмещать функции из разных направлений; доступ настраивается в его карточке.</p>${[...new Set(data().functions.map(f=>f.category))].map(category=>`<section class="team-function-group"><h3>${esc(category)}</h3><div class="team-chips">${data().functions.filter(f=>f.category===category).map(f=>`<span class="team-chip">${esc(f.name)} · ${data().people.filter(p=>p.active&&p.functions.includes(f.code)).length}</span>`).join('')}</div></section>`).join('')}</section>`;
  }
  function history() {
    return `<section class="panel"><div class="team-panel-head"><h2>История изменений</h2><span class="muted">Последние 100 событий</span></div>${auditRows===null?'<p class="team-footnote" role="status">Загрузка истории…</p>':auditRows.map(r=>`<div class="team-history-row"><strong>${esc(r.actor_name||'Удалённый аккаунт')}</strong><span>${esc({staff:'Сотрудник',client:'Клиент',tasks:'Задача',meetings:'Встреча',deals:'Сделка',function:'Функция',ticket:'Заявка'}[r.entity]||r.entity)} №${r.entity_id} · ${esc({create:'создание',update:'изменение',assign:'назначение команды',handover:'передача обязанностей',handoff:'передача в работу',publish:'публикация итогов',participants:'участники'}[r.action]||r.action)}</span><small>${dateTime(r.created_at)}<button class="button small" data-audit-details="${r.id}">Подробности</button></small></div>`).join('')||empty('История пока пуста','Назначения и изменения сохраняются автоматически.')}</section>`;
  }
  function auditDialog(row){
    const details=JSON.parse(row.details),labels={title:'Тема',description:'Описание',customer_id:'Клиент',owner_id:'Ответственный',reviewer_id:'Проверяющий',host_id:'Ведущий',organizer_id:'Организатор',created_by:'Автор',due_at:'Срок',starts_at:'Начало',duration_minutes:'Длительность, минут',planned_minutes:'План, минут',status:'Статус',stage:'Этап продажи',next_action:'Следующий шаг',proposal:'Договорённости',loss_reason:'Причина отказа',agenda:'Повестка',summary:'Итоги',next_steps:'Следующие действия',internal_notes:'Внутренняя заметка',department:'Подразделение',manager_id:'Руководитель',responsibilities:'Обязанности',availability:'Доступность',scope:'Область доступа',functions:'Функции',permissions:'Права',job_title:'Должность',capacity_minutes:'Ёмкость, минут в неделю',replacement_id:'Замена',task_id:'Созданная задача',code:'Код функции',name:'Название',category:'Направление',access_level:'Основной доступ',url:'Ссылка',ticket_id:'Заявка',meeting_id:'Исходная встреча',deal_id:'Исходная сделка'};
    const describe=value=>{
      if(Array.isArray(value))return value.map(m=>typeof m==='object'?esc(name(m.user_id))+' · '+esc(data().client_roles[m.responsibility]||m.participation||'участник'):esc(fnName(m))).join('<br>');
      return Object.entries(value||{}).filter(([k,v])=>labels[k]&&v!==null&&v!=='').map(([k,v])=>{let text=v;if(['owner_id','reviewer_id','host_id','organizer_id','created_by','manager_id','replacement_id'].includes(k))text=name(v);else if(k==='customer_id')text=data().clients.find(c=>c.id===v)?.name||v;else if(k==='permissions')text=(Array.isArray(v)?v:JSON.parse(v)).map(c=>data().permissions[c]||c).join(', ');else if(k==='functions')text=v.map(fnName).join(', ');else if(k==='status')text=data().task_states[v]||data().meeting_states[v]||v;else if(k==='stage')text=data().deal_stages[v]||v;else if(k==='availability')text=availability[v]||v;return `<dt>${labels[k]}</dt><dd class="team-preserve-text">${esc(text)}</dd>`;}).join('');
    };
    dialog('История · '+dateTime(row.created_at),`<p>Изменил: <strong>${esc(row.actor_name||'Удалённый аккаунт')}</strong></p>${details.before?`<h3>До изменения</h3><dl class="meta">${describe(details.before)}</dl>`:''}<h3>После изменения</h3>${Array.isArray(details.after)?`<p>${describe(details.after)||'Назначения сняты'}</p>`:`<dl class="meta">${describe(details.after||details)}</dl>`}`,null);
  }
  async function loadHistory(){try{auditRows=await api('/team/audit');if(state.view==='team'&&tab==='audit')render();}catch(e){toast(e.message,'error');}}
  function filterRows(){const query=search.trim().toLocaleLowerCase('ru-RU');const rows=[...document.querySelectorAll('[data-team-search]')];rows.forEach(row=>row.hidden=Boolean(query)&&!row.dataset.teamSearch.includes(query));const e=document.querySelector('#team-search-empty');if(e)e.hidden=!rows.length||rows.some(r=>!r.hidden);}
  function bind() {
    document.querySelectorAll('[data-audit-details]').forEach(b=>b.onclick=()=>auditDialog(auditRows.find(r=>r.id===Number(b.dataset.auditDetails))));
    document.querySelector('#team-search')?.addEventListener('input',e=>{search=e.target.value;filterRows();});filterRows();
    document.querySelector('#team-people-filter')?.addEventListener('change',e=>{peopleFilter=e.target.value;render();});
    document.querySelector('#team-only-mine')?.addEventListener('change',e=>{onlyMine=e.target.checked;render();});
    document.querySelectorAll('[data-edit-person]').forEach(b=>b.onclick=()=>staffDialog(person(Number(b.dataset.editPerson))));
    document.querySelectorAll('[data-edit-client]').forEach(b=>b.onclick=()=>clientDialog(data().clients.find(c=>c.id===Number(b.dataset.editClient))));
    document.querySelectorAll('[data-edit-work]').forEach(b=>b.onclick=async()=>{const originView=state.view,uid=state.user.id;const[k,id]=b.dataset.editWork.split(':');const events=(data().events||[]).filter(e=>e.entity===k&&e.entity_id===Number(id)&&!e.read_at);await Promise.allSettled(events.map(e=>api(`/team/notifications/${e.id}/read`,{method:'POST'})));if(state.view!==originView||state.user?.id!==uid)return;events.forEach(e=>e.read_at=new Date().toISOString());const record=data()[k].find(r=>r.id===Number(id));window.render();workDialog(k,record);});
    document.querySelectorAll('[data-handoff]').forEach(b=>b.onclick=()=>handoffDialog(data().deals.find(r=>r.id===Number(b.dataset.handoff))));
    document.querySelectorAll('[data-publish-meeting]').forEach(b=>b.onclick=()=>publishDialog(data().meetings.find(r=>r.id===Number(b.dataset.publishMeeting))));
    document.querySelectorAll('[data-meeting-task]').forEach(b => {
      b.onclick = () => {
        const m = data().meetings.find(r => r.id === Number(b.dataset.meetingTask));
        if (!m) return;
        TasksUI.quickCreate({
          title: 'Итоги встречи: ' + m.title,
          description: [m.summary, m.next_steps ? 'Следующие шаги:\n' + m.next_steps : ''].filter(Boolean).join('\n\n'),
          customer_id: m.customer_id,
          meeting_id: m.id,
          ticket_id: m.ticket_id || null
        });
      };
    });
    document.querySelectorAll('[data-step-meeting]').forEach(b => {
      b.onclick = () => {
        const m = data().meetings.find(r => r.id === Number(b.dataset.stepMeeting));
        const stepText = b.dataset.stepText;
        if (!m) return;
        TasksUI.quickCreate({
          title: stepText.slice(0, 100).replace(/^[0-9\.\-\s\*]+/, '') || 'Шаг по встрече ' + m.title,
          description: `Договорённость на встрече «${m.title}»:\n${stepText}`,
          customer_id: m.customer_id,
          meeting_id: m.id,
          ticket_id: m.ticket_id || null
        });
      };
    });
    document.querySelectorAll('[data-copy-meeting-link]').forEach(b => b.onclick = async () => {
      const m = data().meetings.find(r => r.id === Number(b.dataset.copyMeetingLink));
      try { await navigator.clipboard.writeText(m.url); toast('Ссылка скопирована'); }
      catch (error) { toast('Не удалось скопировать ссылку. Откройте встречу и скопируйте адрес.', 'error'); }
    });
    document.querySelectorAll('[data-reschedule-meeting]').forEach(b => b.onclick = () => {
      const m = data().meetings.find(r => r.id === Number(b.dataset.rescheduleMeeting));
      const node = workDialog('meetings', m);
      if (node) { node.querySelector('[name="status"]').value = 'planned'; node.querySelector('[name="starts_at"]').focus(); }
    });
    document.querySelectorAll('[data-share-meeting-link]').forEach(b => {
      b.onclick = async () => {
        const m = data().meetings.find(r => r.id === Number(b.dataset.shareMeetingLink));
        if (!m?.url) return;
        b.disabled = true;
        const key = `meeting-share-${state.user.id}-${m.id}-${m.version}`;
        let requestId = sessionStorage.getItem(key);
        if (!requestId) { requestId = crypto.randomUUID(); sessionStorage.setItem(key, requestId); }
        try {
          await api(`/team/meetings/${m.id}/share-link`, { method: 'POST', body: JSON.stringify({request_id: requestId}) });
          sessionStorage.removeItem(key);
          toast('Ссылка отправлена в переписку клиента');
        } catch (error) { toast(error.message, 'error'); }
        finally { b.disabled = false; }
      };
    });
  }
  function dialog(title,body,onSave,label='Сохранить') {
    document.querySelector('#team-dialog')?.remove();
    const opener=document.activeElement;
    const node=document.createElement('dialog');node.id='team-dialog';node.className='team-dialog';node.setAttribute('aria-labelledby','team-dialog-title');
    node.innerHTML=`<form class="team-dialog-form"><div class="team-dialog-head"><h2 id="team-dialog-title">${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Закрыть">×</button></div><div class="team-dialog-body">${body}<p class="team-form-error" role="alert" hidden></p></div><footer><button type="button" class="button" data-close>Закрыть</button>${onSave?`<button class="button primary" type="submit">${label}</button>`:''}</footer></form>`;
    document.body.append(node);node.showModal();
    const close=()=>{node.close();node.remove();if(opener?.isConnected)opener.focus();};
    node.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);
    node.addEventListener('cancel',e=>{e.preventDefault();close();});
    node.querySelector('form').onsubmit=async e=>{e.preventDefault();if(!onSave)return;const b=node.querySelector('[type="submit"]'),error=node.querySelector('.team-form-error');b.disabled=true;error.hidden=true;try{await onSave(new FormData(e.target),e.target);close();await reload();toast('Изменения сохранены');}catch(err){error.textContent=err.message;error.hidden=false;b.disabled=false;}};
    return node;
  }
  function field(label,name,value='',type='text',extra='') {return `<label>${label}<input class="field" name="${name}" type="${type}" value="${esc(value??'')}" ${extra}></label>`;}
  function area(label,name,value='',max=5000) {return `<label>${label}<textarea name="${name}" maxlength="${max}">${esc(value||'')}</textarea></label>`;}
  function staffDialog(p) {
    if(p&&!data().can_admin){dialog(p.name,`<div class="team-chips">${chips(p.functions)}</div><p>${esc(p.job_title)}</p><p>${esc(p.responsibilities)}</p><p>Подразделение: ${esc(p.department||'не указано')}</p><p>${availability[p.availability]} · ${hours(p.capacity_minutes)} в неделю</p>`,null);return;}
    if(!p){dialog('Добавить сотрудника',`<div class="form">${field('Имя','name','','text','required minlength="2" maxlength="100"')}${field('Email','email','','email','required maxlength="254"')}${field('Временный пароль','password','','password','required minlength="8" maxlength="128" autocomplete="new-password"')}<label>Основной доступ<select class="field" name="staff_role">${selectOptions({employee:'Сотрудник · назначенная работа',manager:'Менеджер · вся очередь и назначения'},'employee')}</select></label>${functionsField([])}<p class="muted">После создания настройте подразделение, обязанности и дополнительные права в карточке сотрудника.</p></div>`,async fd=>api('/staff',{method:'POST',body:JSON.stringify({name:fd.get('name'),email:fd.get('email'),password:fd.get('password'),staff_role:fd.get('staff_role'),functions:fd.getAll('functions')})}),'Создать сотрудника');return;}
    const access=`<fieldset class="team-fieldset"><legend>Права и область работы</legend>${p.role==='admin'?'<p>Администратор управляет системой и всеми сотрудниками.</p>':`<label>Основной доступ<select class="field" name="access_level">${selectOptions({employee:'Сотрудник · назначенная работа',manager:'Менеджер · вся очередь и назначения'},p.is_manager?'manager':'employee')}</select></label>`}<label>Шаблон прав<select class="field" id="team-preset"><option value="">Настроить вручную</option>${Object.entries(data().presets).map(([key,v])=>`<option value="${key}">${v.name}</option>`).join('')}</select></label><div class="team-check-grid">${Object.entries(data().permissions).map(([k,v])=>`<label class="team-check"><input name="permissions" type="checkbox" value="${k}" ${p.permissions.includes(k)?'checked':''}><span>${v}</span></label>`).join('')}</div><label>Область задач, встреч и продаж<select class="field" name="scope">${selectOptions({assigned:'Закреплённые клиенты и назначенные записи',department:'Клиенты своего подразделения',all:'Все клиенты компании'},p.scope)}</select></label><p class="muted">Шаблон задаёт действия в рабочем пространстве команды. Менеджеру доступна вся очередь. Права на биллинг действуют для всей компании и назначаются отдельно. Управлять сотрудниками может администратор.</p></fieldset>`;
    const node=dialog(p.name,`<div class="form"><fieldset class="team-fieldset"><legend>Оплата подрядчику</legend>${field('Стоимость часа, USD','hourly_rate',p.cents_per_hour == null ? '' : (p.cents_per_hour/100).toFixed(2),'number',`min="0.01" max="1000000" step="0.01" placeholder="Например, 20.00" ${p.cents_per_hour == null ? '' : 'required'}`)}<p class="muted">Эта ставка используется для расчёта актов исполнителя и фиксируется при подтверждении часов. Изменение ставки не пересчитывает уже подтверждённые часы и акты.</p></fieldset><div class="team-form-grid">${field('Должность','job_title',p.job_title,'text','maxlength="100"')}${field('Подразделение','department',p.department,'text','maxlength="100"')}<label>Руководитель<select class="field" name="manager_id">${personOptions(p.manager_id,true,p.id)}</select></label><label>Доступность<select class="field" name="availability">${selectOptions(availability,p.availability)}</select></label>${field('Часов в неделю','capacity_hours',p.capacity_minutes/60,'number','min="0" max="168" step="0.5" required')}</div>${area('Зона ответственности','responsibilities',p.responsibilities,2000)}${functionsField(p.functions)}${access}${p.id!==state.user.id?`<div class="team-availability"><h3>${p.active?'Передача обязанностей':'Восстановление доступа'}</h3>${p.active?`<label>Кому передать работу<select class="field" id="team-replacement">${personOptions(null,true,p.id)}</select></label><p class="muted">Передаются открытые заявки, чаты, задачи, встречи, сделки и назначения клиентов. Без замены работа возвращается в очередь. Авторство сохраняется.</p><button type="button" class="button" id="team-transfer">Передать работу, сохранив доступ</button><button type="button" class="button" id="team-disable">Отключить и передать работу</button>`:'<button type="button" class="button" id="team-enable">Восстановить доступ</button>'}</div>`:''}</div>`,async fd=>api(`/team/staff/${p.id}`,{method:'PUT',body:JSON.stringify({...(fd.get('hourly_rate') && Math.round(Number(fd.get('hourly_rate'))*100)!==p.cents_per_hour ? {cents_per_hour:Math.round(Number(fd.get('hourly_rate'))*100)} : {}),functions:fd.getAll('functions'),job_title:fd.get('job_title'),department:fd.get('department'),manager_id:Number(fd.get('manager_id'))||null,capacity_minutes:Math.round(Number(fd.get('capacity_hours'))*60),availability:fd.get('availability'),permissions:fd.getAll('permissions'),scope:fd.get('scope'),responsibilities:fd.get('responsibilities'),version:p.updated_at,access_level:fd.get('access_level')||'employee'})}));
    node.querySelector('#team-preset').onchange=e=>{const preset=data().presets[e.target.value];if(preset)node.querySelectorAll('[name="permissions"]').forEach(c=>c.checked=preset.permissions.includes(c.value));};
    node.querySelector('#team-disable')?.addEventListener('click',async()=>{const replacement=Number(node.querySelector('#team-replacement').value)||null;if(!confirm(`Отключить доступ ${p.name} и передать обязанности ${replacement?name(replacement):'в очередь'}?`))return;await changeAvailability(p.id,false,replacement,node);});
    node.querySelector('#team-transfer')?.addEventListener('click',async()=>{const replacement=Number(node.querySelector('#team-replacement').value)||null;if(!confirm(`Передать обязанности ${p.name} ${replacement?name(replacement):'в очередь'}, сохранив доступ сотрудника?`))return;await changeAvailability(p.id,true,replacement,node,true);});
    node.querySelector('#team-enable')?.addEventListener('click',()=>changeAvailability(p.id,true,null,node));
  }
  async function changeAvailability(uid,active,replacement,node,transfer=false){try{await api(`/staff/${uid}/availability`,{method:'PATCH',body:JSON.stringify({active,replacement_id:replacement,transfer_work:transfer})});node.close();node.remove();await reload();await refresh();toast(transfer?'Обязанности переданы, доступ сохранён':active?'Доступ восстановлен':'Доступ отключён, обязанности переданы');}catch(e){toast(e.message,'error');}}
  function clientDialog(c) {
    const body=Object.entries(data().client_roles).filter(([k])=>k!=='specialist').map(([k,label])=>{
      const uid = c.members.find(m=>m.responsibility===k)?.user_id;
      if (k === 'project_manager' && !data().can_dispatch) {
        return `<label>${label}<span>${uid ? esc(name(uid)) : 'Не назначен'}</span>
          <input type="hidden" name="role_project_manager" value="${uid || ''}">
          <small>Назначает администратор или менеджер.</small></label>`;
      }
      return `<label>${label}<select class="field" name="role_${k}">${personOptions(uid)}</select>
        ${k === 'project_manager' ? '<small>PM видит заявки клиента с оценками и может вернуть оценку исполнителю или отправить клиенту.</small>' : ''}</label>`;
    }).join('');
    dialog('Команда клиента · '+c.name,`<div class="form">${body}<fieldset class="team-fieldset"><legend>Другие участники</legend><div class="team-check-grid">${data().people.filter(p=>p.active).map(p=>`<label class="team-check"><input type="checkbox" name="specialists" value="${p.id}" ${c.members.some(m=>m.user_id===p.id&&m.responsibility==='specialist')?'checked':''}>${esc(p.name)}</label>`).join('')}</div></fieldset><p class="muted">Один человек может совмещать обязанности. Назначения открывают рабочие записи клиента в пределах настроенных прав; доступ к личным заявкам и финансам проверяется отдельно.</p></div>`,async fd=>{const members=Object.keys(data().client_roles).filter(k=>k!=='specialist'&&fd.get('role_'+k)).map(k=>({user_id:Number(fd.get('role_'+k)),responsibility:k}));members.push(...fd.getAll('specialists').map(id=>({user_id:Number(id),responsibility:'specialist'})));return api(`/team/clients/${c.id}`,{method:'PUT',body:JSON.stringify({members})});});
  }
  function workDialog(kind,r=null,defaults={}) {
    const p=r||defaults, isMeeting=kind==='meetings', isTask=kind==='tasks', canEdit=r?r.can_edit:can(isMeeting?'meetings':isTask?'tasks':'sales');
    if(!canEdit){dialog(p.title,`<p>${esc(p.customer_name)}</p><p>${esc(p.description||p.agenda||p.proposal)}</p><p>${esc(p.summary||'')}</p><p>${esc(p.next_steps||'')}</p><p>${dateTime(p.starts_at||p.due_at)}</p>`,null);return;}
    const states=isTask?data().task_states:isMeeting?data().meeting_states:data().deal_stages;
    const title=r?({tasks:'Изменить задачу',meetings:'Изменить встречу',deals:'Изменить сделку'}[kind]):({tasks:'Новая задача',meetings:'Запланировать встречу',deals:'Новая сделка'}[kind]);
    const client=`<label>Клиент<select class="field" name="customer_id" required ${r?'disabled':''}>${clientOptions(p.customer_id,p.customer_name)}</select></label>`;
    const common=client+field('Тема','title',p.title,'text','required minlength="3" maxlength="200"')+`<label>Статус<select class="field" name="status">${selectOptions(states,p.status||p.stage||(isMeeting?'planned':'new'))}</select></label>`;
    const ticketField=(isTask||isMeeting)?`<label>Связанная заявка<select class="field" name="ticket_id"><option value="">Без заявки</option>${state.tickets.filter(t=>!p.customer_id||t.customer_id===p.customer_id).map(t=>`<option value="${t.id}" data-customer="${t.customer_id}" ${p.ticket_id===t.id?'selected':''}>№${t.id} · ${esc(t.title)}</option>`).join('')}</select></label>`:'';
    let fields;
    if(isMeeting){fields=`<div class="team-form-grid">${field('Дата и время','starts_at',localDate(p.starts_at),'datetime-local','required')}${field('Длительность, минут','duration_minutes',p.duration_minutes||30,'number','required min="5" max="480"')}<label>Ведущий<select class="field" name="host_id" required>${personOptions(p.host_id||state.user.id)}</select></label>${field('Ссылка на встречу','url',p.url,'url','maxlength="1000"')}</div>${area('Повестка','agenda',p.agenda,3000)}${participantsField(p.participants||[])}${area('Внутренние заметки · клиент их не увидит','internal_notes',p.internal_notes)}${area('Итоги для клиента','summary',p.summary,3000)}${area('Следующие действия','next_steps',p.next_steps,2000)}<p class="muted">Сохранение не отправляет итоги клиенту. Публикация доступна отдельно после проведения встречи. Оплата автоматически не начисляется.</p>${p.shared_at?'<p class="notice">Итоги уже опубликованы. Опубликованный текст сохраняется в истории.</p>':''}`;}
    else fields=`<div class="team-form-grid"><label>${isTask?'Ответственный':'Продавец'}<select class="field" name="owner_id" required>${personOptions(p.owner_id||state.user.id)}</select></label>${field('Следующий срок','due_at',localDate(p.due_at),'datetime-local')}</div>${isTask?`<div class="team-form-grid"><label>Проверяющий<select class="field" name="reviewer_id">${personOptions(p.reviewer_id)}</select></label>${field('План, часов','planned_hours',(p.planned_minutes||0)/60,'number','min="0" max="1000" step="0.25" required')}</div>${area('Описание и критерий результата','description',p.description)}${participantsField(p.participants||[])}`:`${area('Следующее действие','next_action',p.next_action,1000)}${area('Предложение и согласованные договорённости','proposal',p.proposal)}${area('Причина потери сделки','loss_reason',p.loss_reason,1000)}<p class="muted">У выигранной сделки должны быть сохранены договорённости. Передача в работу создаёт связанную задачу и сохраняет продавца в истории.</p>`}`;
    const node=dialog(title,`<div class="form">${common}${ticketField}${fields}</div>`,async fd=>{
      const payload={customer_id:r?r.customer_id:Number(fd.get('customer_id')),title:fd.get('title'),version:r?.version||null};
      if(isMeeting)Object.assign(payload,{ticket_id:Number(fd.get('ticket_id'))||null,agenda:fd.get('agenda'),starts_at:new Date(fd.get('starts_at')).toISOString(),duration_minutes:Number(fd.get('duration_minutes')),url:fd.get('url'),host_id:Number(fd.get('host_id')),participants:fd.getAll('participants').map(Number),status:fd.get('status'),internal_notes:fd.get('internal_notes'),summary:fd.get('summary'),next_steps:fd.get('next_steps')});
      else Object.assign(payload,{owner_id:Number(fd.get('owner_id'))||null,due_at:fd.get('due_at')?new Date(fd.get('due_at')).toISOString():null});
      if(isTask)Object.assign(payload,{ticket_id:Number(fd.get('ticket_id'))||null,meeting_id:p.meeting_id||null,reviewer_id:Number(fd.get('reviewer_id'))||null,participants:fd.getAll('participants').map(Number),description:fd.get('description'),planned_minutes:Math.round(Number(fd.get('planned_hours'))*60),status:fd.get('status')});
      if(!isTask&&!isMeeting)Object.assign(payload,{stage:fd.get('status'),next_action:fd.get('next_action'),proposal:fd.get('proposal'),loss_reason:fd.get('loss_reason')});
      if(!r)delete payload.version;
      return api(`/team/${kind}${r?'/'+r.id:''}`,{method:r?'PUT':'POST',body:JSON.stringify(payload)});
    });
    if(p.shared_at)node.querySelectorAll('[name="summary"],[name="next_steps"],[name="status"]').forEach(el=>el.disabled=true);
    // Disabled published fields remain in the request with their immutable values.
    if(p.shared_at){for(const key of ['summary','next_steps','status']){const input=document.createElement('input');input.type='hidden';input.name=key;input.value=key==='status'?p.status:p[key];node.querySelector('form').append(input);}}
    node.querySelector('[name="agenda"]')?.setAttribute('required','');node.querySelector('[name="agenda"]')?.setAttribute('minlength','3');
    node.querySelector('[name="next_action"]')?.setAttribute('required','');node.querySelector('[name="next_action"]')?.setAttribute('minlength','3');
    node.querySelector('[name="customer_id"]').addEventListener('change',e=>{node.querySelectorAll('[name="ticket_id"] option[data-customer]').forEach(o=>o.hidden=o.dataset.customer!==e.target.value);const sel=node.querySelector('[name="ticket_id"]');if(sel)sel.value='';});
    return node;
  }
  function handoffDialog(r){dialog('Передать сделку в работу',`<div class="form"><p><strong>${esc(r.title)}</strong> · ${esc(r.customer_name)}</p><p class="team-preserve-text">${esc(r.proposal)}</p>${field('Тема задачи','title',r.title,'text','required minlength="3" maxlength="200"')}<label>Ответственный за выполнение<select class="field" name="owner_id" required>${personOptions(null)}</select></label>${field('Срок','due_at','','datetime-local')}${field('План, часов','planned_hours',0,'number','min="0" max="1000" step="0.25"')}${area('Что передаём команде','description',r.proposal)}<p class="muted">Будет создана одна задача со ссылкой на сделку. Повторная передача не создаёт дубликат.</p></div>`,async fd=>api(`/team/deals/${r.id}/handoff`,{method:'POST',body:JSON.stringify({owner_id:Number(fd.get('owner_id')),title:fd.get('title'),description:fd.get('description'),due_at:fd.get('due_at')?new Date(fd.get('due_at')).toISOString():null,planned_minutes:Math.round(Number(fd.get('planned_hours'))*60)})}),'Передать в работу');}
  function publishDialog(r){dialog('Опубликовать итоги встречи',`<p>Клиент: <strong>${esc(r.customer_name)}</strong></p><h3>Итоги</h3><p class="team-preserve-text">${esc(r.summary||'Итоги не заполнены')}</p><h3>Следующие действия</h3><p class="team-preserve-text">${esc(r.next_steps||'Не указаны')}</p><p class="muted">Этот текст появится в переписке клиента. Внутренние заметки и длительность встречи останутся скрыты. После публикации текст сохраняется в истории.</p>`,()=>api(`/team/meetings/${r.id}/publish`,{method:'POST'}),'Опубликовать клиенту');}
  function functionDialog(){dialog('Новая функция команды',`<div class="form">${field('Название','name','','text','required minlength="2" maxlength="80"')}${field('Направление','category','','text','required minlength="2" maxlength="80" placeholder="Например, Клиенты"')}${field('Код функции','code','','text','required pattern="[a-z][a-z0-9_]{1,39}" placeholder="Например, presales"')}<p class="muted">Код связывает функцию с назначениями. Используйте латинские буквы, цифры и подчёркивание.</p></div>`,fd=>api('/team/functions',{method:'POST',body:JSON.stringify(Object.fromEntries(fd))}),'Добавить функцию');}
  async function ticketParticipants(tid){
    try{const members=await api(`/team/tickets/${tid}/participants`);const names={executor:'Соисполнитель',reviewer:'Проверяющий',observer:'Наблюдатель'};
      dialog('Участники заявки №'+tid,`<div class="form">${data().people.filter(p=>p.active).map(p=>`<label>${esc(p.name)}<select class="field" name="member_${p.id}"><option value="">Не участвует</option>${selectOptions(names,members.find(m=>m.user_id===p.id)?.participation)}</select></label>`).join('')}<p class="muted">Наблюдатель и проверяющий читают заявку. Соисполнитель может участвовать в работе при наличии права на задачи. Основной ответственный сохраняется.</p></div>`,isDispatcher()?fd=>api(`/team/tickets/${tid}/participants`,{method:'PUT',body:JSON.stringify({members:data().people.filter(p=>fd.get('member_'+p.id)).map(p=>({user_id:p.id,participation:fd.get('member_'+p.id)}))})}):null);
    }catch(e){toast(e.message,'error');}
  }
  

  function updateSearch(event, draw) {
    const {id, selectionStart, selectionEnd} = event.target;
    draw();
    const field = document.getElementById(id);
    field?.focus({preventScroll:true});
    field?.setSelectionRange(selectionStart, selectionEnd);
  }

  function renderDeals() {
    enterSection('renderDeals');
    const d = data();
    if (!d) {
      shell('CRM и сделки', '', `<section class="panel">${empty('Данные сделок недоступны', 'Повторите загрузку.')}<button class="button" id="crm-retry">Повторить</button></section>`);
      document.querySelector('#crm-retry').onclick = () => reload().catch(e => toast(e.message, 'error'));
      return;
    }
    const stages = {
      new: { label: 'Новая заявка', color: '#00b4e6' },
      qualified: { label: 'Квалификация', color: '#2fc6f6' },
      meeting: { label: 'Встреча', color: '#8c54ff' },
      proposal: { label: 'КП и Оценка', color: '#3b82f6' },
      decision: { label: 'Принятие решения', color: '#f59e0b' },
      won: { label: 'Сделка успешна', color: '#22c55e' },
      lost: { label: 'Сделка проиграна', color: '#94a3b8' }
    };
    let items = d.deals || [];
    if (myDeals) items = items.filter(r => r.owner_id === state.user.id);
    const query = dealQuery.trim().toLocaleLowerCase('ru-RU');
    if (query) items = items.filter(r => [r.id, r.title, r.customer_name, name(r.owner_id), r.next_action, r.proposal].join(' ').toLocaleLowerCase('ru-RU').includes(query));

    const compact = compactDeals ?? matchMedia('(max-width: 760px)').matches;
    const totalWon = items.filter(r => r.stage === 'won').length;
    const inWork = items.filter(r => !['won', 'lost'].includes(r.stage)).length;

    const body = `
      <div class="team-toolbar bitrix-crm-toolbar">
        <label class="team-search">
          ${icon('search', 16)}
          <span class="visually-hidden">Поиск сделок</span>
          <input id="crm-search" type="search" placeholder="Сделка, №, клиент или ответственный" value="${esc(dealQuery)}">
        </label>
        <div class="crm-toolbar-right">
          <label class="team-check"><input type="checkbox" id="crm-only-mine" ${myDeals ? 'checked' : ''}>Только мои сделки</label>
          ${query || myDeals ? '<button class="button small" id="crm-reset">Сбросить фильтры</button>' : ''}
          <button class="button small" id="crm-layout">${compact ? 'Показать воронку' : 'Показать списком'}</button>
          <div class="crm-funnel-stats">
            <span class="badge" title="Сделок в работе">В работе: <strong>${inWork}</strong></span>
            <span class="badge closed" title="Выиграно сделок">Выиграно: <strong>${totalWon}</strong></span>
          </div>
        </div>
      </div>
      ${!items.length && (query || myDeals || compact) ? empty('Сделок не найдено', query || myDeals ? 'Измените запрос или сбросьте фильтры.' : 'Здесь появятся доступные вам сделки.') : ''}
      <section class="task-board ${compact ? 'crm-list' : 'bitrix-board bitrix-crm-board'}" aria-label="Воронка сделок">
        ${Object.entries(stages).map(([stageKey, meta]) => {
          const rows = items.filter(r => r.stage === stageKey);
          if (!rows.length && (compact || !items.length && (query || myDeals))) return '';
          return `<section class="task-board-column ${compact ? '' : 'bitrix-column'}" data-drop-stage="${stageKey}" aria-label="${meta.label}">
            <header class="bitrix-col-header" style="background:${meta.color};color:#fff">
              <div class="bitrix-col-title-wrap">
                <span class="bitrix-col-name">${meta.label}</span>
                <span class="bitrix-col-count">${rows.length}</span>
              </div>
              ${can('sales') ? `<button type="button" class="bitrix-col-add-btn" data-stage-quick="${stageKey}" title="Новая сделка">+ Сделка</button>` : ''}
            </header>
            <div class="task-board-cards">
              ${rows.map(r => `
                <article class="task-board-card bitrix-deal-card ${r.stage === 'won' ? 'deal-won' : r.stage === 'lost' ? 'deal-lost' : ''}" ${r.can_edit ? 'draggable="true"' : ''} data-drag-deal="${r.id}">
                  <div class="task-card-header">
                    <span class="task-card-num">Сделка №${r.id}</span>
                    ${r.due_at ? `<span class="task-due ${new Date(r.due_at) < new Date() && !['won','lost'].includes(r.stage) ? 'late' : ''}">${shortDate(r.due_at)}</span>` : ''}
                  </div>
                  <button class="task-title-button bitrix-title-btn" data-edit-work="deals:${r.id}">
                    <strong>${esc(r.title)}</strong>
                  </button>
                  <button type="button" class="task-client-badge" data-deal-filter-client="${esc(r.customer_name)}" title="Фильтровать по клиенту ${esc(r.customer_name)}">${icon('building', 11)} ${esc(r.customer_name)}</button>
                  <div class="deal-next-action-box">
                    <small class="deal-action-label">Следующий шаг:</small>
                    <p class="deal-action-text">${esc(r.next_action)}</p>
                  </div>
                  ${r.proposal ? `<p class="deal-proposal-snippet">${esc(r.proposal)}</p>` : ''}
                  <div class="task-card-meta">
                    <div class="task-card-owner">
                      ${avatarOf(r.owner_id, name(r.owner_id))}
                      <span class="task-owner-label">${esc(name(r.owner_id))}</span>
                    </div>
                    ${r.can_edit ? `<button class="button small" data-edit-work="deals:${r.id}">Изменить</button>` : ''}
                  </div>
                  ${r.stage === 'won' && r.can_edit ? `
                    <div class="deal-handoff-banner">
                      <button class="button small primary deal-handoff-btn" data-handoff="${r.id}" ${r.handoff_task_id ? 'disabled' : ''}>
                        ${icon('check', 13)} ${r.handoff_task_id ? 'Передано · задача №' + r.handoff_task_id : 'Передать в работу'}
                      </button>
                    </div>
                  ` : ''}
                </article>
              `).join('') || '<div class="task-column-empty">Нет сделок</div>'}
            </div>
          </section>`;
        }).join('')}
      </section>
    `;

    shell('CRM и сделки', can('sales') ? `<button class="button primary bitrix-btn-top" id="crm-add-deal">${icon('plus', 15)}<span>Новая сделка</span></button>` : '', body, {
      kicker: 'CRM · Воронка продаж',
      lead: 'Ведение клиентов по стадиям сделок, фиксация договорённостей и передача выигранных заказов в работу.'
    });

    document.querySelector('#crm-layout').onclick = () => { compactDeals = !compact; renderDeals(); };
    document.querySelector('#crm-reset')?.addEventListener('click', () => { dealQuery = ''; myDeals = false; renderDeals(); });
    document.querySelector('#crm-add-deal')?.addEventListener('click', () => workDialog('deals'));
    document.querySelector('#crm-search')?.addEventListener('input', e => { dealQuery = e.target.value; updateSearch(e, renderDeals); });
    document.querySelector('#crm-only-mine')?.addEventListener('change', e => { myDeals = e.target.checked; renderDeals(); });
    document.querySelectorAll('[data-stage-quick]').forEach(b => b.onclick = () => workDialog('deals', null, { status: b.dataset.stageQuick }));
    document.querySelectorAll('[data-deal-filter-client]').forEach(el => {
      el.onclick = e => {
        e.stopPropagation();
        dealQuery = el.dataset.dealFilterClient;
        renderDeals();
        toast('Фильтр по клиенту: ' + dealQuery);
      };
    });
    bind();
  }

  function renderMeetings() {
    enterSection('renderMeetings');
    const d = data();
    if (!d) {
      shell('Календарь и встречи', '', `<section class="panel">${empty('Данные встреч недоступны', 'Повторите загрузку.')}<button class="button" id="meetings-retry">Повторить</button></section>`);
      document.querySelector('#meetings-retry').onclick = () => reload().catch(e => toast(e.message, 'error'));
      return;
    }
    let items = d.meetings || [];
    if (myMeetings) items = items.filter(r => r.host_id === state.user.id || r.organizer_id === state.user.id || (r.participants || []).includes(state.user.id));
    const query = meetingQuery.trim().toLocaleLowerCase('ru-RU');
    if (query) items = items.filter(r => [r.title, r.customer_name, name(r.host_id), r.agenda, r.summary, r.next_steps].join(' ').toLocaleLowerCase('ru-RU').includes(query));

    const now = Date.now();
    const ended = m => Date.parse(m.starts_at) + Number(m.duration_minutes || 0) * 60000 <= now;
    const byDate = (a,b) => Date.parse(a.starts_at) - Date.parse(b.starts_at);
    if (meetingFilter === 'review') items = items.filter(m => m.status === 'planned' && ended(m));
    else if (meetingFilter !== 'all') items = items.filter(m => m.status === meetingFilter);
    items = [...items].sort(byDate);
    const planned = items.filter(m => m.status === 'planned' && !ended(m));
    const review = items.filter(m => m.status === 'planned' && ended(m)).reverse();
    const held = items.filter(m => m.status === 'held').reverse();
    const cancelled = items.filter(m => m.status === 'cancelled').reverse();
    const missed = items.filter(m => m.status === 'missed').reverse();

    const cardHtml = r => {
      const isPast = ended(r);
      return `
        <article class="meeting-card panel bitrix-meeting-card ${r.status}">
          <div class="meeting-card-head">
            <div class="meeting-datetime">
              <span class="meeting-date-badge ${r.status === 'planned' && isPast ? 'late' : ''}">${dateTime(r.starts_at)}</span>
              <span class="meeting-duration">${r.duration_minutes} мин</span>
              <span class="badge ${r.status === 'held' ? 'closed' : r.status === 'planned' ? 'working' : ''}">${r.status === 'held' ? 'Проведена' : r.status === 'planned' ? (isPast ? 'Итог не указан' : 'Запланирована') : r.status === 'missed' ? 'Не состоялась' : 'Отменена'}</span>
            </div>
            <div class="meeting-actions-top">
              <button class="button small" data-edit-work="meetings:${r.id}">${r.can_edit ? 'Изменить' : 'Подробнее'}</button>
              ${r.can_edit && !r.shared_at && ['cancelled','missed'].includes(r.status) ? `<button class="button small" data-reschedule-meeting="${r.id}">Запланировать снова</button>` : ''}
            </div>
          </div>
          <h3 class="meeting-title">${esc(r.title)}</h3>
          <div class="meeting-client-row">
            <span class="task-client-badge">${icon('building', 12)} ${esc(r.customer_name)}</span>
            ${r.ticket_id ? `<span class="badge" title="Связанная заявка">Заявка №${r.ticket_id}</span>` : ''}
          </div>
          ${r.url ? `
            <div class="meeting-link-box">
              <a href="${esc(r.url)}" target="_blank" rel="noopener" class="button small primary meeting-join-btn">
                ${icon('send', 13)} Присоединиться к встрече
              </a>
              <button type="button" class="button small" data-copy-meeting-link="${r.id}" title="Скопировать ссылку">
                ${icon('reply', 13)} Скопировать ссылку
              </button>
              ${r.can_edit && !['cancelled','missed'].includes(r.status) ? `<button type="button" class="button small" data-share-meeting-link="${r.id}">${icon('send', 13)} Отправить клиенту</button>` : ''}
            </div>
          ` : ''}
          <div class="meeting-people">
            <div class="meeting-person-entry">
              <small class="muted">Ведущий:</small>
              <div class="meeting-person-val">${avatarOf(r.host_id, name(r.host_id))}<span>${esc(name(r.host_id))}</span></div>
            </div>
            ${r.participants && r.participants.length ? `
              <div class="meeting-person-entry">
                <small class="muted">Участники:</small>
                <div class="meeting-participants-avatars">
                  ${r.participants.map(uid => `<span title="${esc(name(uid))}">${avatarOf(uid, name(uid))}</span>`).join('')}
                </div>
              </div>
            ` : ''}
          </div>
          ${r.agenda ? `<div class="meeting-agenda-box"><strong>Повестка:</strong><p>${esc(r.agenda)}</p></div>` : ''}
          ${r.summary ? `
            <div class="meeting-summary-box">
              <strong>Итоги встречи:</strong>
              <p>${esc(r.summary)}</p>
              ${r.next_steps ? `
                <div class="meeting-steps-block" style="margin-top:8px;">
                  <strong style="font-size:12px;color:var(--ink-light);display:block;margin-bottom:4px;">Следующие шаги:</strong>
                  <div class="meeting-steps-list">
                    ${r.next_steps.split('\n').filter(s => s.trim()).map(step => `
                      <div class="meeting-step-row" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px dashed var(--line-light);">
                        <span style="font-size:13px;">${esc(step)}</span>
                        ${can('tasks') ? `<button type="button" class="button small" data-step-meeting="${r.id}" data-step-text="${esc(step)}" title="Создать задачу по этому шагу">+ Задача</button>` : ''}
                      </div>
                    `).join('')}
                  </div>
                </div>
              ` : ''}
            </div>
          ` : ''}
          <div class="meeting-card-footer">
            ${r.status === 'held' && r.can_edit ? `
              <button class="button small ${r.shared_at ? '' : 'primary'}" data-publish-meeting="${r.id}" ${r.shared_at ? 'disabled' : ''}>
                ${r.shared_at ? '✓ Итоги опубликованы клиенту' : icon('send', 13) + ' Опубликовать итоги клиенту'}
              </button>
            ` : ''}
            ${r.status === 'held' && can('tasks') ? `
              <button class="button small" data-meeting-task="${r.id}">${icon('check', 13)} Задача по итогам</button>
            ` : ''}
          </div>
        </article>
      `;
    };

    const body = `
      <div class="team-toolbar">
        <label class="team-search">
          ${icon('search', 16)}
          <span class="visually-hidden">Поиск встреч</span>
          <input id="meetings-search" type="search" placeholder="Поиск по теме, клиенту, повестке..." value="${esc(meetingQuery)}">
        </label>
        <label>Статус встречи<select class="field" id="meetings-status-filter">${selectOptions({all:'Все встречи',planned:'Запланированные',review:'Без итога',held:'Проведённые',cancelled:'Отменённые',missed:'Не состоявшиеся'},meetingFilter)}</select></label>
        <label class="team-check"><input type="checkbox" id="meetings-only-mine" ${myMeetings ? 'checked' : ''}>Только мои встречи</label>
        ${query || myMeetings || meetingFilter !== 'all' ? '<button class="button small" id="meetings-reset">Сбросить фильтры</button>' : ''}
      </div>
      <div class="meetings-layout">
        ${[[planned,'Ближайшие встречи'],[review,'Время встречи прошло · итог не указан']].map(([rows,label]) => rows.length ? `<section class="meetings-section"><h2 class="meetings-section-title">${label} (${rows.length})</h2><div class="meetings-grid">${rows.map(cardHtml).join('')}</div></section>` : '').join('')}
        ${held.length ? `
          <section class="meetings-section" style="margin-top:32px">
            <h2 class="meetings-section-title">Проведённые встречи (${held.length})</h2>
            <div class="meetings-grid">
              ${held.map(cardHtml).join('')}
            </div>
          </section>
        ` : ''}
        ${[[cancelled,'Отменённые встречи'],[missed,'Не состоявшиеся встречи']].map(([rows,label]) => rows.length ? `<section class="meetings-section"><h2 class="meetings-section-title">${label} (${rows.length})</h2><div class="meetings-grid">${rows.map(cardHtml).join('')}</div></section>` : '').join('')}
        ${!items.length ? empty('Встреч не найдено', query || myMeetings || meetingFilter !== 'all' ? 'Измените запрос или сбросьте фильтры.' : 'Здесь появятся доступные вам встречи.') : ''}
      </div>
    `;

    shell('Календарь и встречи', can('meetings') ? `<button class="button primary bitrix-btn-top" id="meetings-add-btn">${icon('plus', 15)}<span>Запланировать встречу</span></button>` : '', body, {
      kicker: 'Совместная работа · Календарь',
      lead: 'Планирование созвонов, повестка, протоколы встреч и формирование задач по итогам обсуждений.'
    });

    document.querySelector('#meetings-reset')?.addEventListener('click', () => { meetingQuery = ''; myMeetings = false; meetingFilter = 'all'; renderMeetings(); });
    document.querySelector('#meetings-status-filter')?.addEventListener('change', e => { meetingFilter = e.target.value; renderMeetings(); });
    document.querySelector('#meetings-add-btn')?.addEventListener('click', () => workDialog('meetings'));
    document.querySelector('#meetings-search')?.addEventListener('input', e => { meetingQuery = e.target.value; updateSearch(e, renderMeetings); });
    document.querySelector('#meetings-only-mine')?.addEventListener('change', e => { myMeetings = e.target.checked; renderMeetings(); });
    bind();
  }

  return {render,reset,reload,ticketParticipants,renderDeals,renderMeetings,workDialog,staffDialog,clientDialog};
})();
