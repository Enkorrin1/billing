const app = document.querySelector('#app');
const state = { user: null, profile: null, tickets: [], chats: [], queue: [], staff: [], customers: [], organizations: [], notifications: [], current: null, currentChat: null, view: 'dashboard', filter: 'all', priorityFilter: 'all', search: '', authMode: 'login', error: '', internalNotes: [], cannedResponses: [], analytics: null, kbCategories: [], kbArticles: [], kbActiveCategory: null, kbSearch: '', kbReadingArticle: null, kbEditingArticle: null, gitLinks: [], webhooks: [], billing: null, billingTab: 'docs', billingFilter: 'all', billingModal: null, owner: 'all', queueScope: 'all', queueSource: 'all', queueGroup: null, detailTab: 'messages', chatSearch: '', inboxSection: 'all', spacesCollapsed:true, ticketChatSearch: '', waiting: [], replyTo: null, specialists: [], selectedTickets: new Set() };

async function claimTicket(id) {
  try {
    await api(`/tickets/${id}/assignee`, { method: 'PATCH', body: JSON.stringify({ assignee_id: state.user.id }) });
    toast(`Заявка №${id} назначена вам`);
    await refresh();
    if (state.view === 'detail' && state.current?.ticket?.id === id) openTicket(id);
    else if (state.view === 'tickets') renderTickets();
  } catch (err) {
    toast(err.message, 'error');
  }
}
const statusNames = { new: 'Новая', working: 'В работе', waiting: 'Ожидает заказчика', done: 'На проверке', closed: 'Закрыта' };
const priorityNames = { low: 'Низкий', normal: 'Обычный', high: 'Высокий', urgent: 'Критический' };
const teamRoleNames = {programmer:'Программист',integrator:'Интегратор',devops:'Девопс',analyst:'Аналитик',designer:'Дизайнер',qa:'Тестировщик',sales:'Продажи',account:'Ведение клиентов',call_host:'Проведение созвонов',support:'Поддержка',project_manager:'Управление проектами',team_lead:'Руководство командой',finance:'Финансовый учёт'};
const staffLabel = person => `${person.name}${(person.functions||[person.team_role]).filter(Boolean).length?' · '+(person.functions||[person.team_role]).filter(Boolean).map(c=>state.teamWorkspace?.functions.find(f=>f.code===c)?.name||teamRoleNames[c]||c).join(', '):''}`;
const teamRoleOptions = selected => `<option value="">Не назначена</option>${Object.entries(teamRoleNames).map(([value,label])=>`<option value="${value}" ${selected===value?'selected':''}>${label}</option>`).join('')}`;
const estimateNames = {
  pending_pm: 'Ожидает согласования PM',
  pending: 'Ожидает решения заказчика',
  approved: 'Одобрена',
  rejected: 'Отклонена',
  rejected_by_pm: 'Отклонена PM',
  pm_revision_requested: 'Возвращена PM на доработку',
  revision_requested: 'Запрошена корректировка'
};
const serviceNames = {development:'Доработка',new_development:'Разработка',integration:'Интеграция',support:'Поддержка',maintenance:'Сопровождение',consultation:'Консультация',other:'Другое'};
const serviceLabel = value => value?.startsWith('custom:') ? value.slice(7) : serviceNames[value] || 'Другое';
const ticketServiceType = form => form.elements.service_type.value === 'other' ? `custom:${form.elements.service_topic.value.trim()}` : form.elements.service_type.value;
const serviceHints = {development:'Что нужно изменить? Как должен выглядеть готовый результат? Где это работает сейчас?',new_development:'Что нужно разработать? Какие функции нужны и каким должен быть готовый результат?',integration:'Какие системы нужно связать? Какие данные передавать и в каком направлении? Есть ли документация API?',support:'Что не работает? Когда возникла проблема? Какие действия её повторяют?',maintenance:'Что нужно сопровождать? Какие регулярные работы и уровень обслуживания нужны?',consultation:'По какому вопросу нужна помощь? Какое решение вы хотите принять?',other:'Что нужно сделать? Какой результат вы ожидаете?'};
const serviceKindNames = {chat:'Переписка',call:'Созвон',meeting:'Встреча',other:'Прочее'};
const hours = minutes =>`${(minutes/60).toLocaleString('ru-RU',{maximumFractionDigits:2})} ч`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const avatar = (person, extra='') => `<span class="person-avatar ${extra}">${person?.avatar_url?`<img src="${esc(person.avatar_url)}" alt="">`:esc((person?.name||'?').trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase())}</span>`;
const date = value => new Date(value).toLocaleString('ru-RU', {day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
const statusChipNames = { new: 'Новые', working: 'В работе', waiting: 'Ожидают', done: 'На проверке', closed: 'Закрыты' };
const ICONS = {
  star: '<path d="m12 2.7 2.9 6 6.7 1-4.8 4.7 1.1 6.6-5.9-3.1L6.1 21l1.1-6.6-4.8-4.7 6.7-1z"/>',
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  queue: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  ticket: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5z"/><path d="M20 17v5H6.5A2.5 2.5 0 0 1 4 19.5"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  wallet: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a7 7 0 0 1 16 0v1"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 4.9.8c0 1.7-2.4 2.2-2.4 3.7M12 17h.01"/>',
  reply: '<path d="M9 17 4 12l5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  checks: '<path d="M17 7 6.5 17.5 2 13"/><path d="m22 8-9.5 9.5-1.5-1.5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
};
const icon = (name, size = 18) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const initials = name => esc((name || '?').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase());
const plural = (n, [one, few, many]) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many; };
const canManageFinance = () => isDispatcher() || Boolean(state.teamWorkspace?.my_permissions.includes('billing_manage'));
const billingOn = () => Boolean(state.settings?.billing_enabled) && (state.user?.role==='customer' || isDispatcher() || Boolean(state.teamWorkspace?.my_permissions.some(p=>['billing_read','billing_manage'].includes(p))));
const isDispatcher = () => state.user.role === 'admin' || Boolean(state.user.is_manager);
const personById = id => state.staff.find(person => person.id === id);
const avatarOf = (id, name) => state.user?.role === 'customer' && name === 'Служба поддержки' ? avatar({name}, 'small') : id ? avatar(personById(id) || { name }, 'small') : '<span class="person-avatar small vacant" title="Не назначен" aria-label="Не назначен">+</span>';
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let lastViewKey = '';
function toast(text, tone = 'success') {
  let host = document.querySelector('#toasts');
  if (!host) { host = document.createElement('div'); host.id = 'toasts'; host.className = 'toasts'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); document.body.append(host); }
  const el = document.createElement('div');
  el.className = `toast ${tone}`;
  el.innerHTML = `${icon(tone === 'error' ? 'alert' : tone === 'info' ? 'bell' : 'check', 16)}<span>${esc(text)}</span><button type="button" class="toast-close" aria-label="Закрыть уведомление">${icon('close', 16)}</button>`;
  host.append(el);
  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    el.classList.add('leaving');
    setTimeout(() => el.remove(), reduceMotion() ? 0 : 180);
  };
  const schedule = () => {
    clearTimeout(timer);
    if (!el.matches(':hover, :focus-within') && tone !== 'error') timer = setTimeout(dismiss, 5000);
  };
  el.querySelector('.toast-close').onclick = dismiss;
  el.addEventListener('pointerenter', () => clearTimeout(timer));
  el.addEventListener('pointerleave', schedule);
  el.addEventListener('focusin', () => clearTimeout(timer));
  el.addEventListener('focusout', () => queueMicrotask(schedule));
  schedule();
}
function countUp(el) {
  const text = el.textContent;
  const m = text.match(/^(\D*?)(\d[\d\s ]*(?:[.,]\d+)?)(.*)$/s);
  if (!m) return;
  const raw = m[2].replace(/[\s ]/g, '').replace(',', '.');
  const target = Number(raw);
  if (!target || !isFinite(target)) return;
  const decimals = (raw.split('.')[1] || '').length;
  const started = performance.now();
  const frame = now => {
    const p = Math.min(1, (now - started) / 700);
    const value = target * (1 - Math.pow(1 - p, 3));
    el.textContent = p < 1 ? m[1] + value.toLocaleString('ru-RU', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + m[3] : text;
    if (p < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
function animateEntrance() {
  const main = document.querySelector('#main.is-entering');
  if (!main) return;
  main.querySelectorAll('.top, .panel, .stat, .billing-kpi, .focus-panel, .activity-panel, .ticket-progress, .next-step, .profile-note, .form-help, .kb-card, .webhook-card, .csat-box').forEach((el, i) => el.style.setProperty('--i', Math.min(i, 12)));
  main.querySelectorAll('.qrow, .trow, .chat-item, .ticket-row').forEach((el, i) => el.style.setProperty('--i', Math.min(i, 14) + 2));
  if (!reduceMotion()) main.querySelectorAll('.stat strong, .billing-kpi-value, .overview-card strong.big').forEach(countUp);
  setTimeout(() => main.classList.remove('is-entering'), 1500);
}
function popLastMessage(box) {
  if (!state.justSent || !box) return;
  state.justSent = false;
  const mine = box.querySelectorAll('.message.mine');
  mine[mine.length - 1]?.classList.add('pop');
}
function openPalette() {
  if (!state.user || document.querySelector('.palette-backdrop')) return;
  const staff = state.user.role !== 'customer';
  const returnFocus = document.activeElement;
  const pages = [
    ...[...document.querySelectorAll('aside [data-nav]')].map(b => ({ group: 'Разделы', svg: b.querySelector('svg')?.outerHTML || '', label: b.querySelector('span')?.textContent || '', run: () => b.click() })),
    { group: 'Разделы', svg: icon('bell'), label: 'Уведомления', run: () => setView('notifications') },
    ...(staff ? [{ group: 'Действия', svg: icon('ticket'), label: 'Создать заявку', run: () => setView('new') }] : []),
    { group: 'Действия', svg: icon('plus'), label: staff?'Создать задачу':'Создать заявку', run: () => staff?TasksUI.quickCreate():setView('new') },
    ...(staff ? [] : [{ group: 'Действия', svg: icon('help'), label: 'Открыть гайд по кабинету', run: () => { state.guideQuery='';state.guideTopic='start';setView('guide'); } }]),
    { group: 'Действия', svg: icon(effectiveTheme() === 'dark' ? 'sun' : 'moon'), label: effectiveTheme() === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему', run: () => toggleTheme() },
  ].map(item => ({ ...item, hay: item.label.toLocaleLowerCase('ru-RU') }));
  const shortcuts = ticketShortcuts();
  const quick = [...new Set([...shortcuts.pinned, ...shortcuts.recent])].slice(0, 5).map(t => ({
    group: 'Быстрый доступ', svg: icon(shortcuts.pinned.includes(t) ? 'star' : 'clock'),
    label: `№${t.id} · ${t.title}`, hint: statusNames[t.status], run: () => openTicket(t.id)
  }));
  const tickets = state.tickets.slice().sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(t => ({ id: t.id, group: 'Заявки', svg: icon('ticket'), label: `№${t.id} · ${t.title}`, hint: statusNames[t.status], run: () => openTicket(t.id), hay: [t.id, t.title, t.customer_name, t.customer_company, t.assignee_name, t.description].join(' ').toLocaleLowerCase('ru-RU') }));
  const tasks = staff ? (state.teamWorkspace?.tasks||[]).map(t=>({group:'Задачи',svg:icon('check'),label:`№${t.id} · ${t.title}`,hint:({new:'Новая',working:'В работе',review:'На проверке',done:'Выполнена',cancelled:'В архиве'})[t.status],run:()=>TasksUI.open(t.id),hay:[t.id,t.title,t.description].join(' ').toLocaleLowerCase('ru-RU')})):[];
  const chats = staff ? state.chats.map(c => ({ group: 'Чаты', svg: icon('chat'), label: c.customer_name, hint: c.last_message || '', run: () => openChat(c.id), hay: [c.customer_name, c.last_message].join(' ').toLocaleLowerCase('ru-RU') })) : [];
  document.body.insertAdjacentHTML('beforeend', `<div class="palette-backdrop"><div class="palette" role="dialog" aria-modal="true" aria-label="Быстрый переход"><div class="palette-search">${icon('search', 18)}<input id="palette-input" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list" autocomplete="off" aria-label="Поиск по кабинету" placeholder="${staff ? 'Найти задачу, заявку, чат или раздел…' : 'Найти заявку или раздел…'}"><kbd>Esc</kbd></div><div class="palette-list" id="palette-list" role="listbox" aria-label="Результаты"></div><div class="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> выбрать</span><span><kbd>Enter</kbd> открыть</span><span><kbd>Esc</kbd> закрыть</span></div></div></div>`);
  const backdrop = document.querySelector('.palette-backdrop');
  const input = backdrop.querySelector('#palette-input');
  const list = backdrop.querySelector('#palette-list');
  let results = [];
  let active = 0;
  const close = () => { backdrop.classList.add('closing'); setTimeout(() => backdrop.remove(), 160); returnFocus?.focus?.(); };
  const runItem = item => { close(); item?.run(); };
  const paint = () => {
    let group = '';
    list.innerHTML = results.map((item, i) => { const head = item.group !== group ? `<div class="palette-group">${item.group}</div>` : ''; group = item.group; return `${head}<div class="palette-item ${i === active ? 'active' : ''}" role="option" id="pal-opt-${i}" aria-selected="${i === active}" data-index="${i}">${item.svg}<span class="palette-label">${esc(item.label)}</span>${item.hint ? `<span class="palette-hint">${esc(item.hint)}</span>` : ''}</div>`; }).join('') || '<div class="palette-empty">Ничего не найдено</div>';
    input.setAttribute('aria-activedescendant', results.length ? `pal-opt-${active}` : '');
    list.querySelector('.palette-item.active')?.scrollIntoView({ block: 'nearest' });
  };
  const search = () => {
    const q = input.value.trim().toLocaleLowerCase('ru-RU').replace(/^[#№]\s*(?=\d)/, '');
    const words = q.split(/\s+/);
    const match = item => words.every(word => item.hay.includes(word));
    const exact = /^\d+$/.test(q) && tickets.find(t => t.id === Number(q));
    results = q ? [
      ...(exact ? [exact] : []), ...pages.filter(match).slice(0, 6),
      ...tickets.filter(t => t !== exact && match(t)).slice(0, 6),
      ...tasks.filter(match).slice(0, 8), ...chats.filter(match).slice(0, 4)
    ] : [...quick, ...pages.slice(0, 8), ...tasks.slice(0, 4), ...(quick.length ? [] : tickets.slice(0, 5))];
    active = 0;
    paint();
  };
  input.addEventListener('input', search);
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!results.length) return; active = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length; paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); runItem(results[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') e.preventDefault();
  });
  list.addEventListener('mousemove', e => { const el = e.target.closest('.palette-item'); if (el && Number(el.dataset.index) !== active) { active = Number(el.dataset.index); paint(); } });
  list.addEventListener('click', e => { const el = e.target.closest('.palette-item'); if (el) runItem(results[Number(el.dataset.index)]); });
  backdrop.addEventListener('mousedown', e => { if (e.target === backdrop) close(); });
  search();
  input.focus();
}
const tour = { steps: [], index: 0, layer: null, onKey: null, onMove: null };
const tourKey = () => `linia-tour-done-${state.user?.id}`;
function tourDone() { try { return localStorage.getItem(tourKey()) === '1'; } catch { return true; } }
function markTourDone() { try { localStorage.setItem(tourKey(), '1'); } catch {} }
function maybeStartTour() {
  if (state.user?.role !== 'customer' || state.view === 'guide' || inboxViews.includes(state.view) || tourDone() || document.querySelector('#tour-invitation')) return;
  document.querySelector('#main')?.insertAdjacentHTML('afterbegin', '<section class="notice" id="tour-invitation"><p>Впервые в кабинете?</p><div class="row"><button class="button" id="tour-start">Открыть гайд</button><button class="button" id="tour-later">Позже</button></div></section>');
  document.querySelector('#tour-start')?.addEventListener('click', () => { markTourDone();state.guideTopic='start';state.guideQuery='';setView('guide'); });
  document.querySelector('#tour-later')?.addEventListener('click', () => { markTourDone(); document.querySelector('#tour-invitation').remove(); });
}
function visibleTarget(selectors) {
  for (const selector of [].concat(selectors || [])) {
    for (const el of document.querySelectorAll(selector)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden') return el;
    }
  }
  return null;
}
function customerTourSteps() {
  const pick = () => state.tickets.find(t => t.estimate_state === 'pending') || state.tickets.find(t => !['done', 'closed'].includes(t.status)) || state.tickets[0];
  const toTickets = async () => { if (state.view !== 'tickets') { history.replaceState(null, '', location.pathname); state.filter = 'all'; state.owner = 'all'; setView('tickets'); } };
  const toDetail = async () => { const t = pick(); if (t && !(state.view === 'detail' && state.current?.ticket?.id === t.id)) await openTicket(t.id); };
  const noTickets = () => !state.tickets.length;
  return [
    { hero: true, title: 'Добро пожаловать в кабинет', text: 'За пару минут покажем, как создать заявку, согласовать оценку и следить за работой. Пройти обучение снова можно в любой момент — кнопкой «?» в верхней панели.', next: 'Начать', before: toTickets },
    { target: ['aside .nav', '.tabbar'], title: 'Разделы кабинета', text: 'Здесь все разделы: ваши заявки, общий чат с командой, компания, база знаний и счета.', before: toTickets },
    { target: '#top-new-ticket', title: 'Новая заявка', text: 'Нажмите, чтобы описать задачу. Выберите тип работы, расскажите, какой результат нужен, и при необходимости приложите файлы.', before: toTickets },
    { target: '.waiting-panel', title: 'Ждём от вас', text: 'Здесь собрано всё, что ждёт вашего решения: предложения, доплаты, приёмка работы и вопросы команды. Пока список не пуст, работа по этим заявкам стоит.', before: toTickets, skip: () => !(state.waiting?.length || state.tickets.some(t => t.status !== 'closed')) },
    { target: '.overview-card', title: 'Сводка по заявкам', text: 'Сколько задач на каждом этапе, какие работы уже согласованы и сколько оценок ждут вашего решения.', before: toTickets },
    { target: ['#ticket-list .trow', '#ticket-list'], title: 'Список заявок', text: 'Фильтруйте по статусу и ищите по номеру или теме. Нажмите на заявку, чтобы открыть её. Сейчас откроем одну для примера.', before: toTickets },
    { target: '.ticket-progress', title: 'Этапы заявки', text: 'Каждая заявка проходит пять шагов: создание, оценка, согласование, работа и приёмка. Когда работа готова, вы проверяете результат и принимаете его или возвращаете на доработку.', before: toDetail, skip: noTickets },
    { target: '.estimate-panel', title: 'Согласуйте стоимость', text: 'Проверьте сумму и состав работ. Нажмите «Согласовать стоимость», запросите корректировку или отклоните предложение.', before: toDetail, skip: noTickets },
    { target: '.conversation', title: 'Переписка по заявке', text: 'Задавайте вопросы и уточняйте детали прямо в заявке. Чтобы ответить на конкретное сообщение, нажмите «Ответить» под ним. Отметка «Прочитано командой» показывает, что сообщение увидели.', before: toDetail, skip: noTickets },
    { target: '.detail-grid > div:last-child > .operations-panel', title: 'Сроки работы', text: 'Сроки ответа, оценки и сдачи. Если срок подходит, полоска становится жёлтой, если прошёл — красной.', before: toDetail, skip: noTickets },
    { target: ['aside [data-nav="chats"]', '.tabbar [data-nav="chats"]'], title: 'Центр коммуникаций', text: 'В «Общих» можно задать вопрос без привязки к заявке. Если из разговора вырастет задача, команда оформит её как заявку.', before: toTickets },
    { skip: () => !billingOn(), target: '.billing-kpi-grid', title: 'Биллинг и счета', text: 'Здесь видны депозит, резерв и доступная сумма. Чтобы пополнить депозит, сформируйте счёт в рублях. Деньги зачислят после подтверждения оплаты.', before: async () => { if (state.view !== 'billing') await openBilling(); } },
    { target: ['aside [data-nav="messengers"]'], title: 'Telegram и MAX', text: 'Подключите бота в разделе «Мессенджеры», чтобы создавать заявки и отвечать прямо из мессенджера.' },
    { target: '#open-palette', title: 'Быстрый поиск', text: 'Нажмите Ctrl + K, чтобы найти заявку или раздел за секунду.' },
    { target: '#help-tour', title: 'Всё готово!', text: 'Нажмите «?», чтобы открыть гайд с инструкциями по всем основным функциям. В нём можно повторно запустить подсказки.', next: 'Завершить' },
  ];
}
function startTour() {
  if (!state.user || tour.layer) return;
  document.querySelector('.palette-backdrop')?.remove();
  document.body.classList.remove('nav-open');
  tour.steps = customerTourSteps().filter(step => !step.skip?.());
  tour.index = 0;
  document.body.insertAdjacentHTML('beforeend', `<div class="tour-layer"><div class="tour-spot" aria-hidden="true"></div><div class="tour-pop" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" tabindex="-1"><button type="button" class="tour-close" aria-label="Закрыть обучение">×</button><div class="tour-hero" aria-hidden="true"><span class="brand-mark"></span></div><div class="tour-count" id="tour-count"></div><h2 id="tour-title"></h2><p id="tour-text"></p><div class="tour-foot"><div class="tour-dots" aria-hidden="true">${tour.steps.map(() => '<i></i>').join('')}</div><button type="button" class="button small tour-prev">Назад</button><button type="button" class="button small primary tour-next">Далее</button></div></div></div>`);
  tour.layer = document.querySelector('.tour-layer');
  tour.layer.querySelector('.tour-next').onclick = () => tour.index === tour.steps.length - 1 ? endTour(true) : showTourStep(tour.index + 1);
  tour.layer.querySelector('.tour-prev').onclick = () => showTourStep(tour.index - 1);
  tour.layer.querySelector('.tour-close').onclick = () => endTour(false);
  tour.onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); endTour(false); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); tour.layer.querySelector('.tour-next').click(); }
    else if (e.key === 'ArrowLeft' && tour.index > 0) { e.preventDefault(); showTourStep(tour.index - 1); }
    else if (e.key === 'Tab') {
      const items = [...tour.layer.querySelectorAll('.tour-pop button:not([hidden])')];
      const i = items.indexOf(document.activeElement);
      e.preventDefault();
      items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
    }
  };
  tour.onMove = () => { cancelAnimationFrame(tour.raf); tour.raf = requestAnimationFrame(positionTour); };
  document.addEventListener('keydown', tour.onKey, true);
  addEventListener('resize', tour.onMove);
  addEventListener('scroll', tour.onMove, true);
  showTourStep(0);
}
async function showTourStep(index) {
  const step = tour.steps[index];
  if (!step || !tour.layer) return;
  tour.index = index;
  const pop = tour.layer.querySelector('.tour-pop');
  pop.classList.add('switching');
  try { await step.before?.(); } catch (error) {}
  if (!tour.layer) return;
  const el = step.target ? visibleTarget(step.target) : null;
  if (el) { const r = el.getBoundingClientRect(); const header = document.querySelector('.topbar')?.offsetHeight || 0; const offset = r.height > (innerHeight - header) * .6 ? header + 16 : header + (innerHeight - header - r.height) / 2; if (getComputedStyle(el).position !== 'fixed' && !el.closest('aside, .tabbar, .topbar')) window.scrollTo({ top: Math.max(0, r.top + scrollY - offset), behavior: reduceMotion() ? 'auto' : 'smooth' }); }
  tour.layer.querySelector('#tour-count').textContent = `Шаг ${index + 1} из ${tour.steps.length}`;
  tour.layer.querySelector('#tour-title').textContent = step.title;
  tour.layer.querySelector('#tour-text').textContent = step.text;
  tour.layer.querySelector('.tour-prev').hidden = index === 0;
  tour.layer.querySelector('.tour-next').textContent = step.next || 'Далее';
  tour.layer.querySelectorAll('.tour-dots i').forEach((dot, i) => dot.className = i === index ? 'active' : i < index ? 'passed' : '');
  tour.layer.classList.toggle('is-hero', Boolean(step.hero));
  positionTour();
  setTimeout(positionTour, reduceMotion() ? 0 : 480);
  setTimeout(() => { pop.classList.remove('switching'); pop.querySelector('.tour-next').focus({ preventScroll: true }); }, reduceMotion() ? 0 : 200);
}
function positionTour() {
  if (!tour.layer) return;
  const step = tour.steps[tour.index];
  const spot = tour.layer.querySelector('.tour-spot');
  const pop = tour.layer.querySelector('.tour-pop');
  const el = step?.target ? visibleTarget(step.target) : null;
  const gap = 14, margin = 16;
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  if (!el) {
    tour.layer.classList.add('no-target');
    Object.assign(spot.style, { top: `${innerHeight / 2}px`, left: `${innerWidth / 2}px`, width: '0px', height: '0px' });
    Object.assign(pop.style, { top: `${Math.max(margin, (innerHeight - ph) / 2)}px`, left: `${Math.max(margin, (innerWidth - pw) / 2)}px` });
    return;
  }
  tour.layer.classList.remove('no-target');
  const r = el.getBoundingClientRect();
  const pad = 8;
  const box = { top: Math.max(6, r.top - pad), left: Math.max(6, r.left - pad) };
  box.bottom = Math.min(innerHeight - 6, r.bottom + pad);
  box.right = Math.min(innerWidth - 6, r.right + pad);
  Object.assign(spot.style, { top: `${box.top}px`, left: `${box.left}px`, width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px` });
  const clampX = x => Math.min(Math.max(margin, x), innerWidth - pw - margin);
  const clampY = y => Math.min(Math.max(margin, y), innerHeight - ph - margin);
  let top, left;
  if (box.bottom + gap + ph <= innerHeight - margin) { top = box.bottom + gap; left = clampX(box.left); }
  else if (box.top - gap - ph >= margin) { top = box.top - gap - ph; left = clampX(box.left); }
  else if (box.right + gap + pw <= innerWidth - margin) { left = box.right + gap; top = clampY(box.top); }
  else if (box.left - gap - pw >= margin) { left = box.left - gap - pw; top = clampY(box.top); }
  else { top = innerHeight - ph - margin; left = clampX((innerWidth - pw) / 2); }
  Object.assign(pop.style, { top: `${top}px`, left: `${left}px` });
}
function endTour(completed) {
  if (!tour.layer) return;
  const layer = tour.layer;
  tour.layer = null;
  document.removeEventListener('keydown', tour.onKey, true);
  removeEventListener('resize', tour.onMove);
  removeEventListener('scroll', tour.onMove, true);
  layer.classList.add('closing');
  setTimeout(() => layer.remove(), 220);
  markTourDone();
  if (state.view !== 'tickets') { history.replaceState(null, '', location.pathname); setView('tickets'); }
  toast(completed ? 'Обучение пройдено. Инструкции и подсказки доступны в гайде — кнопка «?» вверху' : 'Инструкции и подсказки доступны в гайде — кнопка «?» вверху', 'info');
}
const SCROLL_AREAS = '.messages, .inbox-items, .internal-notes-list';
function captureUi() {
  const active = document.activeElement;
  return {
    scrollY: window.scrollY,
    scrolls: [...document.querySelectorAll(SCROLL_AREAS)].map(el => el.scrollHeight - el.scrollTop - el.clientHeight < 40 ? 'bottom' : el.scrollTop),
    focus: active?.id && active !== document.body ? { id: active.id, start: active.selectionStart, end: active.selectionEnd } : null,
  };
}
function restoreUi(ui) {
  window.scrollTo(0, ui.scrollY);
  document.querySelectorAll(SCROLL_AREAS).forEach((el, i) => { const value = ui.scrolls[i]; if (value !== undefined) el.scrollTop = value === 'bottom' ? el.scrollHeight : value; });
  const el = ui.focus && document.getElementById(ui.focus.id);
  if (!el) return;
  el.focus({ preventScroll: true });
  if (ui.focus.start != null) try { el.setSelectionRange(ui.focus.start, ui.focus.end); } catch {}
}
const draftKey = name => `linia-draft-${state.user?.id}-${name}`;
function bindDrafts(root = document) {
  root.querySelectorAll('textarea[data-draft]').forEach(el => {
    if (el.dataset.draftBound) return;
    el.dataset.draftBound = '1';
    try { const saved = localStorage.getItem(draftKey(el.dataset.draft)); if (saved && !el.value) el.value = saved; } catch {}
    el.addEventListener('input', () => { try { el.value.trim() ? localStorage.setItem(draftKey(el.dataset.draft), el.value) : localStorage.removeItem(draftKey(el.dataset.draft)); } catch {} });
  });
}
function bindTicketDraft(form) {
  const key = draftKey('ticket-form');
  const notice = document.createElement('div');
  notice.className = 'ticket-draft-notice';
  notice.hidden = true;
  notice.innerHTML = '<span role="status"></span><button type="button" class="button small">Начать заново</button>';
  form.querySelector('button.primary').before(notice);
  const label = notice.querySelector('span');
  let missingFiles = false;
  function show(message) {
    const hint = missingFiles ? ' Прикрепите файлы заново.' :
      form.elements.files.files.length ? ' Файлы в черновике не сохраняются.' : '';
    notice.hidden = false;
    label.textContent = message + hint;
  }
  notice.querySelector('button').onclick = () => {
    if (!confirm('Удалить черновик заявки и очистить форму?')) return;
    clearDraft('ticket-form');
    clearDraft('new-ticket');
    renderNew();
    document.querySelector('#ticket-form [name=title]')?.focus();
  };
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (saved) {
      for (const [name,value] of Object.entries(saved)) {
        const field = form.elements.namedItem(name);
        if (field && field.type !== 'file') field.value = value;
      }
      form.elements.service_type.dispatchEvent(new Event('change'));
      form.elements.customer_id?.dispatchEvent(new Event('change'));
      // Changing the client sets a default visibility. Keep an explicitly private draft private.
      if (saved.visibility === 'private') form.elements.visibility.value = 'private';
      if (saved.effort_hours) form.querySelector('.estimate-inline')?.setAttribute('open','');
      missingFiles = Boolean(saved.hadFiles);
      form.prepend(notice);
      show('Черновик восстановлен.');
    }
  } catch {}
  const save = event => {
    if (event.target === form.elements.files && form.elements.files.files.length) missingFiles = false;
    const data = {hadFiles: missingFiles || Boolean(form.elements.files.files.length)};
    for (const field of form.elements) {
      if (field.name && !['file','password'].includes(field.type)) data[field.name] = field.value;
    }
    try {
      localStorage.setItem(key, JSON.stringify(data));
      show('Черновик сохранён в этом браузере.');
    } catch { show('Не удалось сохранить черновик в браузере.'); }
  };
  form.addEventListener('input', save);
  form.addEventListener('change', save);
}
function clearDraft(name) { try { localStorage.removeItem(draftKey(name)); } catch {} }
function bindProfileDraft(form) {
  const key = draftKey('profile');
  const fields = [...form.elements].filter(el => el.name && !['hidden', 'file', 'password', 'submit'].includes(el.type));
  const original = Object.fromEntries(fields.map(el => [el.name, el.value]));
  const status = form.querySelector('#profile-saved');
  const discard = document.createElement('button');
  discard.type = 'button'; discard.className = 'button small'; discard.textContent = 'Отменить изменения';
  status.after(discard);
  const save = () => {
    const changed = Object.fromEntries(fields.filter(el => el.value !== original[el.name]).map(el => [el.name, el.value]));
    const dirty = Object.keys(changed).length > 0;
    try { dirty ? sessionStorage.setItem(key, JSON.stringify(changed)) : sessionStorage.removeItem(key); } catch {}
    status.textContent = dirty ? 'Не сохранено · черновик сохранён в этой вкладке' : '';
    discard.hidden = !dirty;
  };
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) || '{}');
    for (const el of fields) if (Object.hasOwn(draft, el.name)) el.value = draft[el.name];
  } catch {}
  discard.onclick = () => { for (const el of fields) el.value = original[el.name]; save(); };
  form.addEventListener('input', save); form.addEventListener('change', save); save();
}
function clearProfileDraft() { try { sessionStorage.removeItem(draftKey('profile')); } catch {} }
/* ---------- Тема ---------- */
const themeMedia = window.matchMedia('(prefers-color-scheme: dark)');
const effectiveTheme = () => document.documentElement.dataset.theme || (themeMedia.matches ? 'dark' : 'light');
function syncThemeUi() {
  const dark = effectiveTheme() === 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0a1314' : '#122527');
  const button = document.querySelector('#theme-toggle');
  if (button) { button.innerHTML = icon(dark ? 'sun' : 'moon'); button.setAttribute('aria-label', dark ? 'Включить светлую тему' : 'Включить тёмную тему'); button.title = button.getAttribute('aria-label'); }
}
function toggleTheme() {
  const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
  const root = document.documentElement;
  if (!reduceMotion()) { root.classList.add('theme-switching'); setTimeout(() => root.classList.remove('theme-switching'), 350); }
  root.dataset.theme = next;
  try { localStorage.setItem('linia-theme', next); } catch {}
  syncThemeUi();
  toast(next === 'dark' ? 'Тёмная тема включена' : 'Светлая тема включена');
}

/* ---------- Скелетоны ---------- */
let loadingTimer = null;
function skeletonLines(count = 3) { return `<div class="skeleton-wrap" aria-busy="true"><span class="visually-hidden" role="status">Загрузка…</span>${Array.from({ length: count }, (_, i) => `<span class="skeleton" style="width:${[92, 76, 84, 64][i % 4]}%;height:12px"></span>`).join('')}</div>`; }
function skeleton(kind) {
  const line = (w, h = 12, extra = '') => `<span class="skeleton" style="width:${w};height:${h}px;${extra}"></span>`;
  const stat = () => `<div class="stat skeleton-card">${line('55%')}${line('38%', 26)}${line('72%')}</div>`;
  const rows = n => Array.from({ length: n }, () => `<div class="skeleton-row">${line('36px', 36, 'border-radius:10px')}<div class="skeleton-stack">${line('62%', 13)}${line('40%', 11)}</div>${line('96px', 24, 'border-radius:7px')}</div>`).join('');
  const panel = n => `<section class="panel"><div class="toolbar">${line('30%', 16)}</div>${rows(n)}</section>`;
  const card = () => `<section class="panel content skeleton-stack">${line('40%', 16)}${line('100%')}${line('86%')}${line('64%')}</section>`;
  const stats = n => `<div class="stats ${n === 5 ? 'five' : ''}">${Array.from({ length: n }, stat).join('')}</div>`;
  const inner = {
    dashboard: `${stats(4)}<div class="workspace-grid">${panel(6)}<div class="context-stack">${card()}${card()}</div></div>`,
    analytics: `${stats(5)}<div class="split"><div class="context-stack">${card()}${panel(4)}</div><div class="context-stack">${card()}${card()}</div></div>`,
    billing: `<div class="billing-kpi-grid">${Array.from({ length: 4 }, stat).join('')}</div>${panel(5)}`,
    cards: `<div class="kb-grid">${Array.from({ length: 6 }, card).join('')}</div>`,
    detail: `<section class="ticket-progress">${line('100%', 28, 'border-radius:14px')}</section><div class="detail-grid"><div>${card()}${panel(3)}</div><div>${card()}${card()}</div></div>`,
    list: panel(6),
  }[kind] || panel(6);
  return `<div class="skeleton-wrap" aria-busy="true"><span class="visually-hidden" role="status">Загрузка…</span>${inner}</div>`;
}
function delayedLoading(title, kind) {
  clearTimeout(loadingTimer);
  const navigation = navigationSnapshot();
  loadingTimer = setTimeout(() => { if (isNavigationCurrent(navigation)) shell(title, '', skeleton(kind)); }, 180);
}

/* ---------- Перетаскивание файлов ---------- */
const ALLOWED_FILES = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.txt', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.zip'];
function attachmentLink(file) {
  const image = /\.(png|jpe?g|webp|gif)$/i.test(file.filename);
  if (image) return `<a class="attachment-link attachment-preview" href="/api/attachments/${file.id}" target="_blank" rel="noopener" aria-label="Открыть изображение ${esc(file.filename)}" title="Открыть в полном размере"><img src="/api/attachments/${file.id}" alt="${esc(file.filename)}" loading="lazy"></a>`;
  return `<a class="attachment-link" href="/api/attachments/${file.id}">${icon('paperclip', 14)}<span>${esc(file.filename)}</span></a>`;
}
function checkFiles(files) {
  const ok = [], rejected = [];
  files.forEach(file => { const ext = '.' + (file.name.split('.').pop() || '').toLowerCase(); (file.size > 10 * 1024 * 1024 || !ALLOWED_FILES.includes(ext) ? rejected : ok).push(file); });
  if (rejected.length) toast(`Не подходят по формату или размеру (до 10 МБ): ${rejected.map(f => f.name).join(', ')}`, 'error');
  return ok;
}
function bindDropzone(area, label, onFiles) {
  if (!area) return;
  area.classList.add('dropzone');
  area.insertAdjacentHTML('beforeend', `<div class="drop-overlay" aria-hidden="true"><div>${icon('paperclip', 28)}<strong>${label}</strong><span>PNG, JPG, PDF, документы и архивы до 10 МБ</span></div></div>`);
  let depth = 0;
  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  area.addEventListener('dragenter', e => { if (!hasFiles(e)) return; e.preventDefault(); depth += 1; area.classList.add('dragging'); });
  area.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  area.addEventListener('dragleave', e => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) area.classList.remove('dragging'); });
  area.addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); depth = 0; area.classList.remove('dragging'); const files = checkFiles([...e.dataTransfer.files]); if (files.length) onFiles(files); });
}
function bindFilePicker(form, textarea, input, list, dropArea = form) {
  if (!form) return;
  let selected = [];
  const sync = () => { const dt = new DataTransfer(); selected.forEach(file => dt.items.add(file)); input.files = dt.files; if (form.id === 'ticket-form') input.dispatchEvent(new Event('input',{bubbles:true})); };
  const paint = () => {
    list.innerHTML = selected.map((file, i) => `<span class="file-chip">${icon('paperclip', 13)}<span>${esc(file.name)}</span><button type="button" data-remove-file="${i}" aria-label="Убрать ${esc(file.name)}">×</button></span>`).join('');
    list.querySelectorAll('.file-chip').forEach((chip, i) => {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(selected[i].type)) return;
      const img = document.createElement('img'); img.alt = selected[i].name; img.width = 64; img.height = 48; img.style.objectFit = 'contain';
      const url = URL.createObjectURL(selected[i]); img.onload = img.onerror = () => URL.revokeObjectURL(url); img.src = url; chip.prepend(img);
    });
    list.querySelectorAll('[data-remove-file]').forEach(button => button.onclick = () => { selected.splice(Number(button.dataset.removeFile), 1); sync(); paint(); });
    if (textarea.name === 'body') textarea.required = !selected.length;
  };
  const add = files => { selected.push(...files); sync(); paint(); };
  input.addEventListener('change', () => add(checkFiles([...input.files])));
  textarea.addEventListener('paste', e => {
    const clipboard = e.clipboardData;
    const raw = [...(clipboard?.files || [])];
    if (!raw.length) for (const item of clipboard?.items || []) { if (item.kind === 'file') { const file = item.getAsFile(); if (file) raw.push(file); } }
    if (!raw.length) return;
    e.preventDefault();
    const files = checkFiles(raw);
    if (files.length) { add(files); toast(`Прикреплено файлов: ${files.length}`); }
  });
  bindDropzone(dropArea, 'Отпустите, чтобы прикрепить файлы', add);
  paint();
}
function bindChatFiles() {
  const form = document.querySelector('#chat-message-form');
  if (form) bindFilePicker(form, form.elements.body, form.elements.files, form.querySelector('#chat-files'), document.querySelector('.inbox-thread'));
}

/* ---------- Push-уведомления ---------- */
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const base64ToBytes = value => { const raw = atob((value + '='.repeat((4 - value.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
async function currentPushSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
async function savePushSubscription(subscription) {
  const json = subscription.toJSON();
  await api('/push/subscribe', { method: 'POST', body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }) });
  state.pushEnabled = true;
}
async function enablePush() {
  if (!pushSupported()) throw new Error(isIos() && !isStandalone() ? 'На iPhone сначала добавьте кабинет на экран «Домой» и откройте его оттуда' : 'Этот браузер не поддерживает push-уведомления');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Уведомления не разрешены в браузере');
  const { public_key } = await api('/push/key');
  const key = base64ToBytes(public_key);
  const reg = await navigator.serviceWorker.ready;
  let subscription = await reg.pushManager.getSubscription();
  const sameKey = subscription?.options?.applicationServerKey && new Uint8Array(subscription.options.applicationServerKey).every((byte, i) => byte === key[i]);
  if (subscription && !sameKey) { await subscription.unsubscribe(); subscription = null; }
  if (!subscription) subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await savePushSubscription(subscription);
}
async function disablePush() {
  const subscription = await currentPushSubscription().catch(() => null);
  if (subscription) {
    await api('/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: subscription.endpoint }) }).catch(() => {});
    await subscription.unsubscribe().catch(() => {});
  }
  state.pushEnabled = false;
}
async function syncPush() {
  try {
    if (!pushSupported() || Notification.permission !== 'granted') return;
    const subscription = await currentPushSubscription();
    if (subscription) await savePushSubscription(subscription);
  } catch {}
}
async function mountPushCard() {
  const note = document.querySelector('.profile-layout > .profile-note');
  if (!note) return;
  const stack = document.createElement('div');
  stack.className = 'context-stack';
  note.replaceWith(stack);
  stack.append(note);
  stack.insertAdjacentHTML('beforeend', '<section class="panel content push-card" id="push-card" aria-live="polite"><div class="eyebrow">Уведомления на этом устройстве</div><h2>Push-уведомления</h2><div id="push-body">' + skeletonLines(2) + '</div></section>');
  const channels=document.createElement('button');
  channels.className='button';channels.textContent='Настроить уведомления по событиям';
  channels.onclick=openMessengers;
  stack.prepend(channels);
  mountEmailCard(stack);
  const body = stack.querySelector('#push-body');
  const paint = async () => {
    const subscription = await currentPushSubscription().catch(() => null);
    state.pushEnabled = Boolean(subscription);
    if (!pushSupported()) {
      body.innerHTML = isIos() && !isStandalone()
        ? '<p>На iPhone уведомления работают из приложения на экране «Домой».</p><ol class="push-steps"><li>Нажмите «Поделиться» в Safari.</li><li>Выберите «На экран „Домой“».</li><li>Откройте кабинет с экрана «Домой» и вернитесь сюда.</li></ol>'
        : '<p>Этот браузер не поддерживает push-уведомления. Попробуйте Chrome, Edge, Firefox или Safari.</p>';
    } else if (Notification.permission === 'denied') {
      body.innerHTML = '<p>Уведомления запрещены в настройках браузера. Разрешите их для этого сайта и обновите страницу.</p>';
    } else if (subscription) {
      body.innerHTML = `<p class="push-on">${icon('check', 16)}Включены — новые события придут, даже если кабинет закрыт.</p><div class="row"><button class="button small" id="push-test">Проверить</button><button class="button small" id="push-off">Отключить</button></div>`;
    } else {
      body.innerHTML = '<p>Получайте новые сообщения, оценки и смены статуса на телефон или компьютер, даже когда кабинет закрыт.</p><button class="button primary" id="push-on">Включить уведомления</button>';
    }
    body.querySelector('#push-on')?.addEventListener('click', async e => { e.target.disabled = true; try { await enablePush(); toast('Уведомления включены'); } catch (error) { toast(error.message, 'error'); } paint(); });
    body.querySelector('#push-off')?.addEventListener('click', async e => { e.target.disabled = true; await disablePush(); toast('Уведомления на этом устройстве отключены', 'info'); paint(); });
    body.querySelector('#push-test')?.addEventListener('click', async e => { e.target.disabled = true; try { const { devices } = await api('/push/test', { method: 'POST' }); toast(devices ? 'Тестовое уведомление отправлено' : 'Устройство не подписано', devices ? 'success' : 'error'); } catch (error) { toast(error.message, 'error'); } e.target.disabled = false; });
  };
  paint();
}
function mountEmailCard(stack) {
  stack.insertAdjacentHTML('beforeend', '<section class="panel content push-card email-card" id="email-card" aria-live="polite"><div class="eyebrow">Почта</div><h2>Письма о заявках</h2><div id="email-body">' + skeletonLines(2) + '</div></section>');
  const body = stack.querySelector('#email-body');
  const customer = state.user.role === 'customer';
  const paint = async () => {
    let p;
    try { p = await api('/email/preferences'); } catch (error) { body.innerHTML = `<p>${esc(error.message)}</p>`; return; }
    if (!p.available) {
      body.innerHTML = `<p>${customer ? 'Отправка писем пока не настроена командой. Уведомления приходят в кабинет, push и мессенджеры.' : 'Почта не настроена: задайте SMTP_HOST и EMAIL_FROM на сервере (см. .env.example).'}</p>`;
      return;
    }
    body.innerHTML = `<form class="form" id="email-form"><p>Письма приходят на <strong>${esc(p.email)}</strong>, только если вы не увидели событие в кабинете в течение пары минут.${p.replies ? ' На письмо можно просто ответить — ответ попадёт в переписку.' : ''}</p><label class="check-row"><input type="checkbox" name="notify" ${p.notify ? 'checked' : ''}>Получать письма по выбранным событиям</label>${customer ? `<label class="check-row"><input type="checkbox" name="digest" ${p.digest ? 'checked' : ''}>Ежемесячная сводка: что сделано, что в работе и что ждёт вас</label><label>Копия сводки руководителю<input class="field" name="digest_emails" type="text" inputmode="email" autocomplete="off" value="${esc(p.digest_emails.join(', '))}" placeholder="director@company.ru"><small>До трёх адресов через запятую. Удобно для тех, кто не заходит в кабинет.</small></label><a class="text-link" href="/api/digest/preview" target="_blank" rel="noopener">Посмотреть сводку за этот месяц ↗</a>` : ''}<div class="row"><button class="button primary small">Сохранить</button><button class="button small" type="button" id="email-test">${icon('mail', 14)}Тестовое письмо</button></div></form>`;
    const form = body.querySelector('#email-form');
    form.onsubmit = async e => {
      e.preventDefault();
      const button = form.querySelector('button.primary');
      button.disabled = true;
      const emails = (form.elements.digest_emails?.value || '').split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
      try { await api('/email/preferences', { method: 'PUT', body: JSON.stringify({ notify: form.elements.notify.checked, digest: Boolean(form.elements.digest?.checked), digest_emails: emails }) }); toast('Настройки писем сохранены'); paint(); }
      catch (error) { toast(error.message, 'error'); button.disabled = false; }
    };
    form.querySelector('#email-test').onclick = async e => {
      e.currentTarget.disabled = true;
      try { const r = await api('/email/test', { method: 'POST' }); toast(`Письмо отправлено на ${r.email}`); } catch (error) { toast(error.message, 'error'); }
      e.target.closest('button').disabled = false;
    };
  };
  paint();
}
function bindCtrlEnter(formSelector) {
  document.querySelector(`${formSelector} textarea`)?.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.target.form.requestSubmit(); } });
}

let audioCtx = null;
function playNotificationSound() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    const osc1 = audioCtx.createOscillator();
    const gain1 = audioCtx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(659.25, now);
    gain1.gain.setValueAtTime(0.08, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(audioCtx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    const osc2 = audioCtx.createOscillator();
    const gain2 = audioCtx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.12);
    gain2.gain.setValueAtTime(0.08, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc2.connect(gain2);
    gain2.connect(audioCtx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.5);
  } catch (e) {}
}

function showBrowserNotification(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: '/icon.svg' });
    } catch (e) {}
  }
}

function requestNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}

function formatDuration(ms) {
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins} мин`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return m ? `${h} ч ${m} м` : `${h} ч`;
  const d = Math.floor(h / 24);
  return `${d} д ${h % 24} ч`;
}

function ticketSla(t) {
  const now = Date.now();
  const items = [];
  const add = (label, due, warnMs) => {
    const diff = new Date(due).getTime() - now;
    items.push({ label, due, diff, tone: diff < 0 ? 'late' : diff < warnMs ? 'soon' : 'ok', text: diff < 0 ? `${label} −${formatDuration(-diff)}` : `${label} ${formatDuration(diff)}` });
  };
  if (!t.first_staff_response_at && t.response_due_at) add('Ответ', t.response_due_at, 2 * 3600 * 1000);
  if (t.start_due_at && !t.work_started_at && !['done','closed'].includes(t.status)) add('Начало', t.start_due_at, 2 * 3600 * 1000);
  if (!t.effort_minutes && t.estimate_due_at) add('Оценка', t.estimate_due_at, 4 * 3600 * 1000);
  if (t.delivery_due_at && t.status !== 'done' && t.status !== 'closed') add('Сдача', t.delivery_due_at, 24 * 3600 * 1000);
  return items;
}
function nearestSla(t) { return ticketSla(t).sort((a, b) => a.diff - b.diff)[0] || null; }
function slaTag(s) { return s ? `<span class="sla ${s.tone}" title="Срок: ${date(s.due)}">${icon('clock', 13)}${esc(s.text)}</span>` : ''; }
function ticketSlaBadges(t) { return ticketSla(t).map(slaTag).join(' '); }
function clientEta(t) {
  if (['closed', 'done'].includes(t.status) || t.declined) return '';
  const next = nearestSla(t);
  if (!next) return '';
  const when = new Date(next.due).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const labels = { 'Начало': 'Приступим до', 'Ответ': 'Ответим до', 'Оценка': 'Оценку стоимости подготовим до', 'Сдача': 'Плановый срок сдачи —' };
  const text = next.tone === 'late' ? `${next.label === 'Ответ' ? 'Срок ответа' : next.label === 'Оценка' ? 'Срок оценки' : next.label === 'Начало' ? 'Срок начала работ' : 'Срок сдачи'} истёк ${when}. Уточнить новый срок можно в переписке.` : `${labels[next.label] || 'Срок —'} ${when}`;
  return `<div class="next-step client-eta ${next.tone === 'late' ? 'late' : ''}"><span>${icon('clock', 14)} Срок</span><strong>${esc(text)}</strong></div>`;
}
function slaCard(t) {
  if (t.declined) return '<p class="muted">Заказчик отказался от заявки — сроки больше не отслеживаются.</p>';
  const now = Date.now();
  const created = new Date(t.created_at).getTime();
  const track = due => {
    const end = new Date(due).getTime();
    const diff = end - now;
    const pct = Math.min(100, Math.max(4, (now - created) / Math.max(1, end - created) * 100));
    return { text: diff < 0 ? `−${formatDuration(-diff)}` : `осталось ${formatDuration(diff)}`, tone: diff < 0 ? 'late' : pct > 75 ? 'soon' : 'ok', pct: diff < 0 ? 100 : pct, hint: `${diff < 0 ? 'Срок истёк' : 'Срок'}: ${date(due)}` };
  };
  const rows = [
    ['Первый ответ', t.first_staff_response_at ? { text: '✓ ответили', tone: 'met', pct: 100, hint: date(t.first_staff_response_at) } : t.response_due_at ? track(t.response_due_at) : null],
    t.support_plan_id ? ['Начало работ', t.work_started_at ? {text:'✓ начали',tone:'met',pct:100,hint:date(t.work_started_at)} : t.start_due_at ? track(t.start_due_at) : null] :
    ['Оценка', t.effort_minutes ? { text: '✓ подготовлена', tone: 'met', pct: 100 } : t.estimate_due_at ? track(t.estimate_due_at) : null],
    ['Сдача', ['done', 'closed'].includes(t.status) ? { text: '✓ выполнена', tone: 'met', pct: 100 } : t.delivery_due_at ? track(t.delivery_due_at) : null],
  ];
  return rows.map(([label, s]) => `<div class="sla-row"><div class="sla-row-head"><strong>${label}</strong><span class="${s ? s.tone : 'none'}">${s ? esc(s.text) : 'не задан'}</span></div><div class="meter"><span class="${s && ['late', 'soon'].includes(s.tone) ? s.tone : ''}" style="width:${s ? s.pct : 0}%"></span></div>${s?.hint ? `<small>${esc(s.hint)}</small>` : ''}</div>`).join('');
}
function paintConnection(){
  const el=document.querySelector('#connection-state');if(el)el.textContent=state.connection==='reconnecting'?'Связь потеряна · восстанавливаем':state.connection==='connecting'?'Подключаем обновления…':'Обновления включены';
}
// Updating messages must not replace the form that owns the draft and files.
const conversationLoads = new Map();
async function refreshConversation(kind, id) {
  if (state.view === 'ticket-chat' && state.inboxPane !== 'messages') return;
  const view = state.view;
  const navigation = navigationSnapshot();
  const key = `${kind}:${id}`;
  const load = (conversationLoads.get(key) || 0) + 1;
  conversationLoads.set(key, load);
  const fresh = await api(`/${kind === 'chat' ? 'chats' : 'tickets'}/${id}`);
  if (state.view === 'ticket-chat' && state.inboxPane !== 'messages') return;
  const currentId = kind === 'chat' ? state.currentChat?.chat.id : state.current?.ticket.id;
  if (!isNavigationCurrent(navigation) || conversationLoads.get(key) !== load || currentId !== id) return;
  const previous = kind === 'chat' ? state.currentChat : state.current;
  if (['messages', 'attachments', 'meeting_summaries', 'read_state'].every(field => JSON.stringify(previous[field]) === JSON.stringify(fresh[field]))) return;
  const box = document.querySelector(kind === 'chat' ? '#chat-messages' : view === 'ticket-chat' ? '#ticket-chat-messages' : '.conversation [data-pane="messages"] .messages');
  if (!box) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 50;
  const scrollTop = box.scrollTop;
  if (kind === 'chat') {
    state.currentChat = fresh;
    box.innerHTML = chatTimelineHtml(fresh);
    const counter = document.querySelector('.inbox-thread-head > div > small');
    if (counter) counter.textContent = `${fresh.chat.organization_id ? `Чат всей компании · ${(fresh.participants || []).length} участников · ` : ''}${fresh.messages.length} ${plural(fresh.messages.length, ['сообщение', 'сообщения', 'сообщений'])}`;
    bindChatMessageActions(fresh);
  } else {
    state.current = { ...state.current, ...fresh };
    const canReply = fresh.ticket.can_write !== false && fresh.ticket.status !== 'closed';
    box.innerHTML = timeline(fresh.messages, fresh.meeting_summaries, m => messageHtml(m, { header: `${esc(m.author_name)} · ${date(m.created_at)}`, canReply }), fresh.attachments || []).map(entry => entry.html).join('') || '<div class="empty">Сообщений пока нет.</div>';
    const count = document.querySelector('[data-detail-tab="messages"] i');
    if (count) count.textContent = fresh.messages.length;
  }
  box.scrollTop = atBottom ? box.scrollHeight : scrollTop;
  bindConversation(kind, id, fresh.messages, fresh.read_state);
}
let eventSource = null;
function initRealtime() {
  if (eventSource) {
    try { eventSource.close(); } catch(e) {}
    eventSource = null;
  }
  if (!state.user) return;
  try {
    eventSource = new EventSource('/api/events');
    state.connection='connecting';
    eventSource.onopen=()=>{state.connection='connected';paintConnection();};
    eventSource.onerror=()=>{state.connection='reconnecting';paintConnection();};
    eventSource.addEventListener('update', async (e) => {
      try {
        const data = JSON.parse(e.data);
        if (inboxViews.includes(state.view) && data.type !== 'read') updateInboxSoon();
        if (state.view === 'dashboard' && data.type !== 'read') scheduleDashboardRefresh();
        if(data.type==='team_updated'){
          if(!document.querySelector('#team-dialog')) await TeamUI.reload();
          if (state.view === 'task-chat') await refreshTaskDiscussion();
          if (inboxViews.includes(state.view)) paintInboxUnread();
          return;
        }
        if (data.type === 'read') {
          const current = data.target === 'ticket' ? (['detail', 'ticket-chat'].includes(state.view) && state.current?.ticket.id === data.record_id ? state.current : null) : (state.view === 'chat' && state.currentChat?.chat.id === data.record_id ? state.currentChat : null);
          if (current) { current.read_state = { customer_read_id: data.customer_read_id, team_read_id: data.team_read_id }; paintReadTicks(current.read_state); }
          return;
        }
        if (data.type === 'meeting_summary') {
          if (data.ticket_id && ['detail', 'ticket-chat'].includes(state.view) && state.current?.ticket.id === data.ticket_id) await refreshConversation('ticket', data.ticket_id);
          if (data.chat_id && state.view === 'chat' && state.currentChat?.chat.id === data.chat_id) await refreshConversation('chat', data.chat_id);
          return;
        }
        if (['ticket_message','chat_message'].includes(data.type) && inboxViews.includes(state.view)) updateInboxSoon();
        if (data.type === 'notification') {
          if (data.kind==='notice_summary') loadNoticeSummary();
          if (data.banner!==false) playNotificationSound();
          if (data.push!==false && !state.pushEnabled) showBrowserNotification('EdVion Desk · Новое уведомление', data.text);
          if (data.banner!==false) toast(data.text, 'info');
          await loadNotifications();
        } else if (data.type === 'ticket_message') {
          if (['detail', 'ticket-chat'].includes(state.view) && state.current && state.current.ticket.id === data.ticket_id) {
            await refreshConversation('ticket', data.ticket_id);
          }
          await loadNotifications();
        } else if (data.type === 'chat_message') {
          if (state.view === 'chat' && state.currentChat && state.currentChat.chat.id === data.chat_id) {
            await refreshConversation('chat', data.chat_id);
          }
          await loadNotifications();
        } else if (data.type === 'internal_note') {
          if ((state.view === 'detail' || state.view === 'ticket-chat' && state.inboxPane === 'notes') && state.current?.ticket.id === data.ticket_id) {
            await loadInternalNotes(data.ticket_id);
          }
        } else if (data.type === 'ticket_rated') {
          if (state.view === 'detail' && state.current && state.current.ticket.id === data.ticket_id) {
            await openTicket(data.ticket_id);
          }
        } else if (data.type === 'balance_low') {
          state.balance = await api('/balance-status').catch(() => state.balance);
          if (state.view === 'tickets') renderTickets();
        } else if (data.type === 'timesheet_reminder') {
          toast('За эту неделю время не внесено — откройте «Журнал времени»');
        } else if (data.type === 'git_link_added') {
          if (state.view === 'detail' && state.current && state.current.ticket.id === data.ticket_id) {
            await loadGitLinks(data.ticket_id);
          }
        }
      } catch (err) {}
    });
  } catch (e) {}
}
async function api(path, options={}) {
  let response;
  try{response=await fetch('/api' + path, {headers:options.body instanceof FormData?{}:{'Content-Type':'application/json'}, ...options});}
  catch{throw new Error('Нет связи с сервером. Введённые данные сохранены; попробуйте ещё раз');}
  if (!response.ok) { const data = await response.json().catch(()=>({})); const error=new Error(typeof data.detail === 'string' ? data.detail : Array.isArray(data.detail)?data.detail.map(x=>`${x.loc?.at(-1)||'Поле'}: ${x.msg}`).join('; '):`Ошибка ${response.status}`);error.status=response.status;throw error; }
  return response.json();
}
function notice() { return state.error ? `<div class="notice" role="alert">${esc(state.error)}</div>` : ''; }
async function upload(path, file, extra={}) {
  const body=new FormData();body.append('file',file);Object.entries(extra).forEach(([key,value])=>body.append(key,value));
  let response;
  try { response = await fetch('/api'+path,{method:'POST',body}); }
  catch { throw new Error('Нет связи с сервером. Попробуйте загрузить файл ещё раз'); }
  if(!response.ok){
    const data=await response.json().catch(()=>({}));
    const msg = typeof data.detail==='string' ? data.detail : Array.isArray(data.detail) ? data.detail.map(x=>`${x.loc?.at(-1)||'Поле'}: ${x.msg}`).join('; ') : `Ошибка ${response.status}`;
    throw new Error(msg);
  }
  return response.json();
}
window.addEventListener('unhandledrejection', event => {
  const reason = event.reason;
  if (!reason || reason.name === 'AbortError') return;
  event.preventDefault();
  showError(reason instanceof Error ? reason : new Error(String(reason)));
});
function showError(error) {
  state.error = error.message || String(error);
  let host=document.querySelector('#billing-modal[open] .form')||document.querySelector('form[aria-busy="true"]')||document.querySelector('main')||document.querySelector('.auth-card')||app;
  let alert=host.querySelector('.notice[role="alert"]');
  if(!alert){alert=document.createElement('div');alert.className='notice';alert.setAttribute('role','alert');host.prepend(alert);}
  alert.textContent=state.error;
  host.querySelectorAll('button[data-submit-busy]').forEach(button=>{button.disabled=false;if(button.dataset.idleLabel){button.textContent=button.dataset.idleLabel;delete button.dataset.idleLabel;}button.removeAttribute('aria-busy');delete button.dataset.submitBusy;});
  if(host.matches('form'))host.removeAttribute('aria-busy');
  alert.scrollIntoView({block:'nearest'});
}
function syncRoute(){
  if(!state.user||state.user.must_change_credentials||state.restoringRoute)return;
  const route=state.view==='billing' && state.billingTab==='support'?'billing/support':state.view==='guide'?`guide/${state.guideTopic||'start'}`:state.view==='task-chat'?`task-chat/${state.inboxTask?.id}`:state.view==='ticket-chat'?`ticket-chat/${state.current?.ticket.id}`:state.view==='detail'?`ticket/${state.current?.ticket.id}`:state.view==='chat'?`chat/${state.currentChat?.chat.id}`:state.view==='task'?`task/${state.currentTaskId}`:state.view;
  if(route&&!route.includes('undefined')&&location.hash!==`#${route}`)history.pushState(null,'',`#${route}`);
}
document.addEventListener('submit', event => {
  const form = event.target;
  const enhanced = form.matches('#ticket-form, #profile-form, #customer-profile-form, #message-form, #chat-message-form, #billing-modal form');
  if (enhanced && form.getAttribute('aria-busy') === 'true') { event.preventDefault(); event.stopImmediatePropagation(); return; }
  form.querySelectorAll('button:not(:disabled)').forEach(button => { button.dataset.submitBusy = 'true'; });
  if (!enhanced) return;
  form.querySelector('.notice[role="alert"]')?.remove();
  form.setAttribute('aria-busy', 'true');
  const button = form.querySelector('button.primary');
  if (button) { button.dataset.idleLabel = button.textContent; button.textContent = form.classList.contains('composer') ? 'Отправляем…' : 'Сохраняем…'; button.disabled = true; button.setAttribute('aria-busy', 'true'); }
}, true);
document.addEventListener('click',event=>{const button=event.target.closest('button');if(button&&!button.disabled)button.dataset.submitBusy='true';},true);
let navigationSerial = 0;
function navigationSnapshot() { return { serial: navigationSerial, userId: state.user?.id, view: state.view, hash: location.hash }; }
function beginNavigation() { ++navigationSerial; clearTimeout(loadingTimer); return navigationSnapshot(); }
function isNavigationCurrent(token) { return Boolean(state.user) && token.serial === navigationSerial && token.userId === state.user.id && token.view === state.view && token.hash === location.hash; }
function setView(view) { beginNavigation(); state.view=view; state.error=''; syncRoute(); render(); }
async function fetchNotifications() {
  const [tickets, chats] = await Promise.all([api('/notifications'), api('/chat-notifications')]);
  return [...tickets.map(n=>({...n,target:'ticket'})), ...chats.map(n=>({...n,target:'chat'}))].sort((a,b)=>b.created_at.localeCompare(a.created_at));
}
async function loadNotifications() {
  if (!state.user) return;
  const account = state.user.id;
  const incoming = await fetchNotifications();
  if (state.user?.id !== account) return;
  if (state.user.role !== 'customer') api('/decisions').then(list => { if (state.user?.id !== account) return; state.decisions = list; const badge = document.querySelector('[data-nav="decisions"] .nav-count'); if (badge) badge.textContent = list.length || ''; }).catch(() => {});
  const changed = JSON.stringify(incoming) !== JSON.stringify(state.notifications);
  state.notifications = incoming;
  const unread = state.notifications.filter(n=>!n.read_at).length+(state.user.role!=='customer'?(state.teamWorkspace?.events||[]).filter(e=>e.entity==='tasks'&&!e.read_at).length:0);
  const count = document.querySelector('#notification-count');
  const previous = Number(count?.textContent || 0);
  if (count) count.textContent = unread ? String(unread) : '';
  count?.closest('button')?.setAttribute('aria-label', `Уведомления${unread ? `: ${unread} новых` : ''}`);
  if (count && unread > previous) { count.classList.remove('bump'); void count.offsetWidth; count.classList.add('bump'); }
  if (changed && state.view === 'dashboard') scheduleDashboardRefresh();
  if (changed && state.view === 'notifications') renderNotifications();
  if (changed && inboxViews.includes(state.view)) { paintInboxUnread(); updateInboxSoon(); }
}
function resetAccountState() {
  Object.assign(state, {
    owner: 'all', filter: 'all', priorityFilter: 'all', search: '', selectedTickets: new Set(),
    queueScope: 'all', queueSource: 'all', queueGroup: null, detailTab: 'messages',
    ticketTrail: null, dashboardFinance: null, billingClients: [], billingTab: 'docs', billingFilter: 'all', billingSearch: '',
    billingClientFilter: '', billingClientSubfilter: 'all', billingTxType: 'all', supportKey: '', supportMonth: ''
  });
  TasksUI.reset();state.currentTaskId=null;TeamUI.reset();state.teamWorkspace=null;
  for (const key of ['tickets','chats','queue','staff','customers','organizations','notifications','internalNotes','cannedResponses','kbCategories','kbArticles','gitLinks','webhooks','waiting','decisions','savedViews']) state[key]=[];
  for (const key of ['profile','current','currentChat','analytics','billing','bots','settings','kbReadingArticle','kbEditingArticle','replyTo','balance','timesheetWeek']) state[key]=null;
  state.pairings={};state.pendingOps={};state.loadFailures=[];state.readSent={};
  state.bots=null;state.pairings=null;state.spaceHistory=false;state.spacesCollapsed=true;state.spaceKey=null;state.openArchive=null;state.inboxSection='all';state.chatSearch='';state.inboxTask=null;state.inboxPane='messages';state.onlyUnread=false;
  state.guideTopic='start';state.guideQuery='';state.guideFocus=false;
  state.notificationFilter='all';state.notificationExpanded=new Set();
}
async function refresh() {
  const fromDashboard = state.view === 'dashboard';
  const skipDashboard = fromDashboard && state.restoringRoute && location.hash && !/^#\/?dashboard$/.test(location.hash);
  const accountId=state.user?.id;
  if(state.user?.must_change_credentials)return renderCredentials();
  const staff=state.user.role!=='customer';
  const requests={tickets:()=>api('/tickets'),chats:()=>api('/chats'),organizations:()=>api('/organizations'),profile:()=>api(staff?'/profile/me':'/customer-profile/me'),notifications:fetchNotifications,settings:()=>api('/public/settings')};
  requests.savedViews=()=>api('/saved-views');
  if(staff)Object.assign(requests,{reminderPolicy:()=>api('/communication-reminders'),staff:()=>api('/staff'),customers:()=>api('/customers'),queue:()=>api('/work-queue'),teamWorkspace:()=>api('/team'),decisions:()=>api('/decisions')});
  else Object.assign(requests,{waiting:()=>api('/waiting-on-me'),balance:()=>api('/balance-status')});
  const keys=Object.keys(requests);const results=await Promise.allSettled(keys.map(key=>requests[key]()));
  if(!state.user||state.user.id!==accountId || (fromDashboard && state.view !== 'dashboard'))return;
  if(results.some(result=>result.status==='rejected'&&result.reason?.status===401)){state.user=null;resetAccountState();initRealtime();state.error='Сессия закончилась. Войдите снова.';renderAuth();return;}
  state.loadFailures=[];
  results.forEach((result,i)=>{const key=keys[i];if(result.status==='fulfilled')state[key]=result.value;else state.loadFailures.push(key);});
  state.profile ||= {name:state.user.name,email:state.user.email,job_title:'',bio:''};
  state.user.name=state.profile.name;
  if (skipDashboard) return;
  if (state.view === 'dashboard') {
    state.dashboardFinance = null;
    if (billingOn() && !state.loadFailures.includes('settings') && !state.loadFailures.includes('teamWorkspace')) {
      try {
        const finance = await api('/billing/attention');
        if (state.user?.id !== accountId || state.view !== 'dashboard') return;
        state.dashboardFinance = finance;
      } catch {
        if (state.user?.id !== accountId || state.view !== 'dashboard') return;
        state.loadFailures.push('dashboardFinance');
      }
    }
  }
  render();
}

function renderAuth() {
  const params = new URLSearchParams(location.search);
  const tokenKind = params.has('invite') ? 'invite' : params.has('reset') ? 'reset' : null;
  if (tokenKind || state.authMode === 'reset') { renderAccountAccess(tokenKind, params.get(tokenKind)); return; }
  const registration = state.authMode === 'register';
  const feature = (ic, title, text) => `<div class="auth-feature"><i>${icon(ic)}</i><div><strong>${title}</strong><span>${text}</span></div></div>`;
  app.innerHTML = `<div class="auth"><section class="auth-brand"><div class="brand"><span class="brand-mark" aria-hidden="true"></span><span><span class="brand-name">EdVion <span class="brand-suite">Desk</span></span><small>Кабинет заявок</small></span></div><div><h2>Заявки, переписка и стоимость — в одном кабинете</h2><div class="auth-features">${feature('ticket', 'Статус каждой задачи', 'От оценки до сдачи видно, на каком этапе работа и что будет дальше.')}${feature('clock', 'Стоимость согласуете вы', 'Работа начинается после согласования состава работ и стоимости.')}${feature('send', 'Уведомления в мессенджерах', 'Заявки и переписка доступны в Telegram и MAX.')}</div></div><a class="auth-foot" href="/landing">О сервисе →</a></section><main class="auth-main"><div class="auth-card"><div class="auth-mobile-brand"><span class="brand-mark" aria-hidden="true"></span>EdVion Desk</div><div class="top-text"><h1>${registration ? 'Создать кабинет' : 'Вход в кабинет'}</h1><p class="lead">${registration ? 'Уже есть кабинет?' : 'Нет кабинета?'} <button class="auth-switch" id="auth-switch" type="button">${registration ? 'Войти' : 'Зарегистрироваться'}</button></p></div>${notice()}<form class="form" id="auth-form">${registration ? '<label>Ваше имя<input class="field" name="name" required minlength="2" maxlength="100" autocomplete="name"></label>' : ''}<label>Email<input class="field" name="email" type="email" required autocomplete="email" placeholder="name@company.ru"></label><label>Пароль<input class="field" name="password" type="password" required minlength="8" autocomplete="${registration ? 'new-password' : 'current-password'}"></label><label class="row" style="display:flex;font-weight:600"><input type="checkbox" id="show-password" style="width:18px;height:18px;accent-color:var(--accent)">Показать пароль</label><button class="button primary">${registration ? 'Зарегистрироваться' : 'Войти'}</button></form></div></main></div>`;
  document.querySelector('#auth-switch').onclick = () => { state.authMode = registration ? 'login' : 'register'; state.error = ''; renderAuth(); };
  document.querySelector('#show-password').onchange = e => { document.querySelector('#auth-form [name="password"]').type = e.target.checked ? 'text' : 'password'; };
  document.querySelector('#auth-form').insertAdjacentHTML('beforeend', '<button type="button" class="auth-switch" id="forgot-password">Забыли пароль?</button>');
  document.querySelector('#forgot-password').onclick = () => { state.authMode='reset';state.error='';renderAuth(); };
  document.querySelector('#auth-form').onsubmit = async e => { e.preventDefault(); const button = e.target.querySelector('button.primary'); button.disabled = true; const data = Object.fromEntries(new FormData(e.target)); try { resetAccountState(); state.user = await api(registration ? '/register' : '/login', { method: 'POST', body: JSON.stringify(data) }); state.view = 'dashboard'; state.error = ''; if(state.user.must_change_credentials){renderCredentials();return;} initRealtime();syncPush();state.restoringRoute=true;await refresh(); await openHash(); maybeStartTour(); } catch (error) { showError(error); } };
}
function renderAccountAccess(kind, token) {
  const title = kind === 'invite' ? 'Добро пожаловать в кабинет' : kind === 'reset' ? 'Новый пароль' : 'Восстановить доступ';
  app.innerHTML = `<main class="auth-main"><section class="auth-card"><h1>${title}</h1><p>${kind ? 'Задайте пароль от 8 символов. Ваши заявки и переписка сохранятся.' : 'Введите email для входа. Мы отправим ссылку для смены пароля.'}</p><div id="access-message" role="status" aria-live="polite"></div><form class="form" id="access-form">${kind ? '<label>Новый пароль<input class="field" name="password" type="password" required minlength="8" maxlength="128" autocomplete="new-password"></label><label>Повторите пароль<input class="field" name="repeat" type="password" required minlength="8" autocomplete="new-password"></label>' : '<label>Email<input class="field" name="email" type="email" required autocomplete="email"></label>'}<button class="button primary">${kind ? 'Сохранить пароль и войти' : 'Получить ссылку'}</button><button class="button" type="button" id="access-back">Ко входу</button></form></section></main>`;
  document.querySelector('#access-back').onclick=()=>{history.replaceState(null,'',location.pathname);state.authMode='login';state.error='';renderAuth();};
  document.querySelector('#access-form').onsubmit=async e=>{
    e.preventDefault();const form=e.target;const button=form.querySelector('button.primary');button.disabled=true;
    try{
      if(kind){
        if(form.elements.password.value!==form.elements.repeat.value)throw new Error('Пароли должны совпадать');
        state.user=await api(`/account/activate/${kind}`,{method:'POST',body:JSON.stringify({token,password:form.elements.password.value})});
        history.replaceState(null,'',location.pathname);state.view='dashboard';state.error='';initRealtime();syncPush();await refresh();maybeStartTour();
      }else{
        const result=await api('/account/reset-request',{method:'POST',body:JSON.stringify({email:form.elements.email.value})});
        document.querySelector('#access-message').textContent=result.message;
      }
    }catch(error){document.querySelector('#access-message').textContent=error.message;}finally{button.disabled=false;}
  };
}

function mountCustomerInvitation(host, organizationId = null, after = null) {
  host.innerHTML=`<form class="form customer-invite-form"><p class="muted">Укажите имя и email. Если кабинет уже есть, подключим его; для нового клиента отправим приглашение. История сохраняется.</p><label>Имя<input class="field" name="name" required minlength="2" maxlength="100"></label><label>Email<input class="field" name="email" type="email" required></label>${organizationId?'<label>Роль в компании<select class="field" name="role"><option value="member">Участник</option><option value="viewer">Наблюдатель</option><option value="owner">Владелец</option></select></label>':'<label>Название компании (необязательно)<input class="field" name="company_name" maxlength="150" minlength="2"><small>Если указать компанию, клиент станет её владельцем. Без компании будет личный кабинет.</small></label>'}<button class="button primary">Добавить клиента</button></form><div class="invite-result" role="status" aria-live="polite"></div>`;
  const form=host.querySelector('form');const result=host.querySelector('.invite-result');
  form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button');button.disabled=true;try{
    const data=Object.fromEntries(new FormData(form));data.organization_id=organizationId;data.company_name=data.company_name||null;
    const access=await api('/customer-invitations',{method:'POST',body:JSON.stringify(data)});
    paintInvitationResult(result,access);
    if(state.user.role!=='customer')state.customers=await api('/customers');state.organizations=await api('/organizations');if(after)after(access);
    if(state.view==='organizations'){const saved=result.innerHTML;renderOrganizations();const target=document.querySelector(`[data-invite-host="${organizationId||'new'}"] .invite-result`);if(target){paintInvitationResult(target,access);const disclosure=target.closest('details');if(disclosure)disclosure.open=true;target.scrollIntoView({block:'nearest'});}}
  }catch(error){result.textContent=error.message;}finally{button.disabled=false;}};
}
function paintInvitationResult(result,access){
  result.innerHTML=access.registered?'<p>Кабинет уже существует. Клиент подключён; пароль и история сохранены.</p>':`<p>Кабинет создан. Приглашение поставлено в очередь почты.</p><label>Ссылка приглашения<input class="field" readonly value="${esc(access.url)}"></label><button type="button" class="button small" data-copy-invite>Скопировать ссылку</button><p class="muted">До ${date(access.expires_at)}. Для активации клиент задаст пароль.</p>`;
  result.querySelector('[data-copy-invite]')?.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(access.url);toast('Ссылка скопирована');}catch{result.querySelector('input').select();toast('Выделили ссылку — скопируйте её');}});
}
async function mountInvitationList(){
  const host=document.querySelector('#invitation-list');if(!host)return;
  try{const list=await api('/customer-invitations');if(!host.isConnected)return;
    const statuses={pending:'Ожидает первого входа',expired:'Приглашение истекло',activated:'Кабинет активирован'};
    const deliveries={pending:'В очереди отправки',sending:'Отправляется',sent:'Письмо отправлено',failed:'Ошибка доставки',dead:'Ошибка доставки'};
    host.innerHTML=list.length?list.map(item=>`<section class="content"><strong>${esc(item.name)}</strong><p>${esc(item.email)} · ${statuses[item.status]}</p><p class="muted">${deliveries[item.delivery_state]||'Статус доставки уточняется'}${item.expires_at?' · до '+date(item.expires_at):''}</p>${item.status!=='activated'?`<button class="button small" data-resend-invite="${item.customer_id}">Отправить новое приглашение</button><div data-invite-result="${item.customer_id}" role="status"></div>`:''}</section>`).join(''):'<p class="muted">Приглашений пока нет.</p>';
    host.querySelectorAll('[data-resend-invite]').forEach(button=>button.onclick=async()=>{const item=list.find(x=>x.customer_id===Number(button.dataset.resendInvite));button.disabled=true;try{const access=await api('/customer-invitations',{method:'POST',body:JSON.stringify({name:item.name,email:item.email,organization_id:item.organization_id,role:item.role||'member'})});paintInvitationResult(host.querySelector(`[data-invite-result="${item.customer_id}"]`),access);button.textContent='Новое приглашение подготовлено';}catch(error){showError(error);}finally{button.disabled=false;}});
  }catch(error){host.textContent=error.message;}
}

function shell(title, action, body, opts = {}) {
  const staff = state.user.role !== 'customer';
  const admin = state.user.role === 'admin';
  const dispatcher = isDispatcher();
  const v = state.view;
  document.body.classList.toggle('chat-thread-open', ['chat', 'ticket-chat', 'task-chat'].includes(v));
  if (!['chat', 'ticket-chat', 'task-chat'].includes(v)) document.body.classList.remove('chat-keyboard-open');
  const unread = state.notifications.filter(n => !n.read_at).length+(staff?(state.teamWorkspace?.events||[]).filter(e=>e.entity==='tasks'&&!e.read_at).length:0);
  const chatUnread = unread;
  const activeTasks=(state.teamWorkspace?.tasks||[]).filter(t=>t.status!=='done'&&t.status!=='cancelled'&&(t.owner_id===state.user.id||(t.participants||[]).includes(state.user.id)||(t.reviewer_id===state.user.id&&t.status==='review'))).length;
  const activeDeals = (state.teamWorkspace?.deals || []).filter(d => !['won', 'lost'].includes(d.stage)).length;
  const activeMeetings = (state.teamWorkspace?.meetings || []).filter(m => m.status === 'planned').length;
  const activeTickets = state.tickets.filter(t => !['done', 'closed'].includes(t.status)).length;
  const ticketsActive = ['tickets', 'detail', 'new'].includes(v);
  const chatsActive = inboxViews.includes(v);
  const item = (id, label, ic, active, count, tone = '') => `<button class="nav-item ${active ? 'active' : ''}" data-nav="${id}" ${active ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span>${count ? `<span class="nav-count ${tone}">${count}</span>` : ''}</button>`;

  const groups = staff ? [
    ['Совместная работа', [
      item('decisions', 'Мои решения', 'alert', v === 'decisions', (state.decisions || []).length, 'accent'),
      item('tasks', 'Задачи и Проекты', 'check', ['tasks','task'].includes(v), activeTasks, 'accent'),
      item('deals', 'CRM и Сделки', 'briefcase', v === 'deals', activeDeals),
      item('meetings', 'Календарь и Встречи', 'calendar', v === 'meetings', activeMeetings),
      item('chats', 'Центр коммуникаций', 'chat', chatsActive, chatUnread, 'accent'),
    ]],
    ['Service Desk', [
      item('tickets', 'Заявки клиентов', 'ticket', ticketsActive || v === 'queue', activeTickets),
      billingOn() && item('billing', 'Биллинг и счета', 'wallet', v === 'billing'),
      item('organizations', 'Клиенты и Компании', 'building', v === 'organizations'),
      item('recurring', 'Регулярные заявки', 'calendar', v === 'recurring'),
      item('kb', 'База знаний', 'book', v === 'kb'),
    ]],
    ['Компания и Учет', [
      item('timesheet', 'Журнал времени', 'clock', v === 'timesheet'),
      item('team', 'Сотрудники и Структура', 'users', v === 'team'),
      item('payroll', admin ? 'Выплаты исполнителям' : 'Мои начисления', 'wallet', v === 'payroll'),
      dispatcher && item('analytics', 'Аналитика и SLA', 'chart', v === 'analytics'),
    ]],
    ['Настройки', [
      item('profile', 'Мой профиль', 'user', v === 'profile'),
      item('messengers', 'Каналы уведомлений', 'send', v === 'messengers'),
      admin && item('admin', 'Администрирование', 'users', v === 'admin'),
      admin && item('webhooks', 'Вебхуки', 'link', v === 'webhooks'),
    ]],
  ].map(([label, items]) => { const list = items.filter(Boolean); return list.length ? `<div class="nav-group-label">${label}</div>${list.join('')}` : ''; }).join('')
  : [
    ['Service Desk', [
      item('tickets', 'Мои заявки', 'ticket', ticketsActive, activeTickets),
      item('specialists', 'Служба поддержки', 'users', v === 'specialists'),
      item('chats', 'Центр коммуникаций', 'chat', chatsActive, chatUnread, 'accent'),
      item('recurring', 'Регулярные заявки', 'calendar', v === 'recurring'),
      state.organizations.length && item('organizations', 'Моя компания', 'building', v === 'organizations'),
      item('kb', 'База знаний', 'book', v === 'kb'),
      item('guide', 'Гайд по кабинету', 'help', v === 'guide'),
    ]],
    ['Мой кабинет', [
      billingOn() && item('billing', 'Биллинг и счета', 'wallet', v === 'billing'),
      item('profile', 'Мой профиль', 'user', v === 'profile'),
      item('messengers', 'Каналы уведомлений', 'send', v === 'messengers'),
    ]]
  ].map(([label, items]) => { const list = items.filter(Boolean); return list.length ? `<div class="nav-group-label">${label}</div>${list.join('')}` : ''; }).join('');

  const tab = (id, label, ic, active, count) => `<button class="${active ? 'active' : ''}" data-nav="${id}" ${active ? 'aria-current="page"' : ''}>${icon(ic, 22)}${label}${count ? `<span class="dot-count">${count}</span>` : ''}</button>`;
  const access = state.teamWorkspace?.my_permissions || [];
  const shortcut = !staff ? tab('tickets', 'Заявки', 'ticket', ticketsActive)
    : !dispatcher && access.includes('sales') ? tab('deals', 'Сделки', 'briefcase', v === 'deals', activeDeals)
    : dispatcher || access.includes('tasks') ? tab('tasks', 'Задачи', 'check', ['tasks','task'].includes(v))
    : billingOn() ? tab('billing', 'Счета', 'wallet', v === 'billing')
    : tab('notifications', 'События', 'bell', v === 'notifications', unread);
  const tabs = [
    tab('dashboard', 'Главная', 'dashboard', v === 'dashboard'),
    shortcut,
    tab('chats', 'Связь', 'chat', chatsActive, chatUnread),
    staff ? tab('tickets', 'Заявки', 'ticket', ticketsActive) : (billingOn() ? tab('billing', 'Счета', 'wallet', v === 'billing') : tab('profile', 'Профиль', 'user', v === 'profile')),
    `<button data-nav-toggle aria-controls="sidebar" aria-expanded="false">${icon('more', 22)}Ещё</button>`,
  ].join('');

  const role = admin ? 'Администратор' : state.user.is_manager ? 'Менеджер' : 'Сотрудник';
  const subtitle = staff ? (state.profile?.job_title || role) : (state.organizations[0]?.name || state.profile?.company_name || 'Заказчик');
  const kicker = opts.kicker ?? (staff ? 'Рабочее место' : 'Личный кабинет');
  const viewKey = `${v}:${['detail', 'ticket-chat'].includes(v) ? state.current?.ticket?.id : v === 'task-chat' ? state.inboxTask?.id : v === 'chat' ? state.currentChat?.chat?.id : v==='task'?state.currentTaskId:v==='guide'?state.guideTopic:''}`;
  clearTimeout(loadingTimer);
  const preserved = viewKey === lastViewKey ? captureUi() : null;
  const entering = viewKey !== lastViewKey && !reduceMotion();
  lastViewKey = viewKey;
  document.body.classList.remove('nav-open');

  const mePerson = staff ? (state.teamWorkspace?.people || []).find(p => p.id === state.user.id) : null;
  const myAvailability = mePerson?.availability || 'available';
  const availabilityLabels = { available: 'На работе', vacation: 'В отпуске', sick: 'Больничный', away: 'Отсутствует' };
  const workdayWidget = staff ? `
    <div class="workday-widget" id="workday-widget">
      <button type="button" class="workday-btn" id="workday-btn" title="Статус рабочего дня">
        <span class="workday-dot ${myAvailability}"></span>
        <span class="workday-label">${availabilityLabels[myAvailability] || 'На работе'}</span>
      </button>
      <div class="workday-menu bitrix-quick-menu" id="workday-menu" hidden>
        <button type="button" data-set-status="available"><span class="workday-dot available"></span>На работе</button>
        <button type="button" data-set-status="vacation"><span class="workday-dot vacation"></span>В отпуске</button>
        <button type="button" data-set-status="sick"><span class="workday-dot sick"></span>Больничный</button>
        <button type="button" data-set-status="away"><span class="workday-dot away"></span>Отсутствует</button>
      </div>
    </div>
  ` : '';

  const createButton = staff ? `
    <div class="bitrix-create-wrap">
      <button class="button primary bitrix-top-create" id="bitrix-create-btn" aria-label="Быстрое создание" aria-haspopup="menu" aria-expanded="false" title="Быстрое создание">
        ${icon('plus', 16)}<span>Создать</span>${icon('chevron', 12)}
      </button>
      <div class="bitrix-quick-menu" id="bitrix-create-menu" hidden>
        <button type="button" data-bitrix-create="task">${icon('check', 16)}<span>Новая задача</span></button>
        <button type="button" data-bitrix-create="deal">${icon('briefcase', 16)}<span>Новая сделка</span></button>
        <button type="button" data-bitrix-create="meeting">${icon('calendar', 16)}<span>Запланировать встречу</span></button>
        <button type="button" data-bitrix-create="ticket">${icon('ticket', 16)}<span>Новая заявка</span></button>
      </div>
    </div>
  ` : `<button class="button primary" id="top-new-ticket" aria-label="Новая заявка">${icon('plus', 16)}<span>Новая заявка</span></button>`;

  app.innerHTML = `<a class="skip-link" href="#main">Перейти к содержимому</a>
  <div class="shell">
    <aside id="sidebar" aria-label="Основное меню">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true"></span>
        <span><span class="brand-name">EdVion <span class="brand-suite">Desk</span></span><small>${staff ? 'Рабочее пространство' : 'Кабинет заявок'}</small></span>
      </div>
      <nav class="nav">${item('dashboard','Рабочий стол','dashboard',v === 'dashboard')}${groups}</nav>
      <div class="aside-bottom aside-user">
        <button type="button" class="aside-profile ${v === 'profile' ? 'active' : ''}" data-nav="profile" aria-label="Открыть мой профиль" title="Мой профиль" ${v === 'profile' ? 'aria-current="page"' : ''}>
          ${avatar(state.profile, 'small')}
          <span class="aside-user-meta"><strong>${esc(state.user.name)}</strong><small>${esc(subtitle)}</small></span>
        </button>
        <button id="theme-toggle" class="aside-logout" aria-label="Сменить тему">${icon(effectiveTheme() === 'dark' ? 'sun' : 'moon')}</button>
        <button id="logout" class="aside-logout" aria-label="Выйти" title="Выйти">${icon('logout')}</button>
      </div>
    </aside>
    <div class="nav-backdrop" data-nav-close></div>
    <div class="workspace">
      <header class="topbar">
        <button class="icon-btn menu-btn" data-nav-toggle aria-controls="sidebar" aria-expanded="false" aria-label="Открыть меню">${icon('menu')}</button>
        <button type="button" class="global-search" id="open-palette" aria-haspopup="dialog">${icon('search', 17)}<span class="global-search-text">${staff ? 'Поиск задач, заявок и чатов' : 'Поиск заявок и разделов'}</span><kbd>Ctrl K</kbd></button>
        <span class="topbar-spacer"></span>
        ${workdayWidget}
        <span id="connection-state" class="muted connection-state" role="status"></span>
        ${createButton}
        ${staff ? '' : `<button class="icon-btn" id="help-tour" aria-label="Открыть гайд по кабинету" title="Гайд по кабинету">${icon('help')}</button>`}
        <button class="icon-btn ${v === 'notifications' ? 'active' : ''}" data-nav="notifications" aria-label="Уведомления${unread ? `: ${unread} новых` : ''}">${icon('bell')}<span class="dot-count" id="notification-count">${unread || ''}</span></button>
        <button class="top-profile ${v === 'profile' ? 'active' : ''}" data-nav="profile" aria-label="Мой профиль">${avatar(state.profile, 'small')}${icon('chevron', 14)}</button>
      </header>
      <main id="main" tabindex="-1" class="${entering ? 'is-entering' : ''}">
        ${opts.crumbs ? `<nav class="crumbs" aria-label="Навигационная цепочка">${opts.crumbs}</nav>` : ''}
        <div class="top">
          <div class="top-text">
            ${opts.badges ? `<div class="top-badges">${opts.badges}</div>` : kicker ? `<div class="eyebrow">${kicker}</div>` : ''}
            <h1>${esc(title)}</h1>
            ${opts.lead ? `<p class="lead">${opts.lead}</p>` : ''}
          </div>
          ${action ? `<div class="top-actions">${action}</div>` : ''}
        </div>
        ${notice()}
        ${state.loadFailures?.length ? '<div class="notice" role="status">Часть данных не обновилась. Доступные данные сохранены. <button class="button small" id="retry-load">Повторить загрузку</button></div>' : ''}
        ${body}
      </main>
    </div>
    <nav class="tabbar" aria-label="Быстрая навигация">${tabs}</nav>
  </div>`;

  document.querySelector('.skip-link').onclick = event => {
    event.preventDefault();
    document.querySelector('#main').focus();
    document.querySelector('#main').scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  document.querySelector('#retry-load')?.addEventListener('click', () => refresh());

  const navActions = {
    dashboard: openDashboard,
    tasks: () => setView('tasks'),
    deals: () => setView('deals'),
    meetings: () => setView('meetings'),
    queue: () => setView('queue'),
    tickets: () => setView('tickets'),
    notifications: () => setView('notifications'),
    profile: () => setView('profile'),
    organizations: () => setView('organizations'),
    team: () => setView('team'),
    kb: () => openKb(),
    guide: () => { state.guideQuery='';state.guideTopic='start';setView('guide'); },
    billing: () => billingOn() ? openBilling() : setView('tickets'),
    admin: () => setView('admin'),
    payroll: () => setView('payroll'),
    decisions: () => setView('decisions'),
    timesheet: () => setView('timesheet'),
    recurring: () => setView('recurring'),
    analytics: () => openAnalytics(),
    webhooks: () => openWebhooks(),
    messengers: () => openMessengers(),
    specialists: () => openSpecialists(),
    chats: () => { state.spaceHistory=false; state.spacesCollapsed=true; state.inboxSection='all'; state.chatSearch=''; state.onlyUnread=false; setView('chats'); updateInboxSoon(); },
  };

  document.querySelectorAll('[data-nav]').forEach(button => button.onclick = () => {
    beginNavigation();
    if (document.body.classList.contains('nav-open')) document.querySelector('[data-nav-close]')?.click();
    navActions[button.dataset.nav]?.();
  });

  document.querySelectorAll('[data-nav-toggle]').forEach(button => button.onclick = () => {
    const open = document.body.classList.toggle('nav-open');
    document.querySelectorAll('[data-nav-toggle]').forEach(toggle => toggle.setAttribute('aria-expanded', String(open)));
    document.querySelector('.workspace').inert = open;
    document.querySelector('.tabbar').inert = open;
    if (open) requestAnimationFrame(() => (document.querySelector('#sidebar .nav-item.active') || document.querySelector('#sidebar .nav-item'))?.focus());
  });

  document.querySelector('[data-nav-close]').onclick = () => {
    document.body.classList.remove('nav-open');
    document.querySelector('.workspace').inert = false;
    document.querySelector('.tabbar').inert = false;
    document.querySelectorAll('[data-nav-toggle]').forEach(toggle => toggle.setAttribute('aria-expanded', 'false'));
    document.querySelector('.menu-btn')?.focus();
  };

  document.querySelector('#sidebar').onkeydown = event => {
    if (event.key !== 'Tab' || !document.body.classList.contains('nav-open')) return;
    const buttons = [...document.querySelectorAll('#sidebar button:not(:disabled)')];
    if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); }
  };

  const createBtnEl = document.querySelector('#bitrix-create-btn');
  const createMenuEl = document.querySelector('#bitrix-create-menu');
  if (createBtnEl && createMenuEl) {
    createBtnEl.onclick = e => {
      e.stopPropagation();
      const open = createMenuEl.hidden;
      createMenuEl.hidden = !open;
      createBtnEl.setAttribute('aria-expanded', String(open));
    };
    document.querySelectorAll('[data-bitrix-create]').forEach(b => b.onclick = e => {
      createMenuEl.hidden = true;
      createBtnEl.setAttribute('aria-expanded', 'false');
      const action = b.dataset.bitrixCreate;
      if (action === 'task') TasksUI.quickCreate();
      else if (action === 'deal') TeamUI.workDialog('deals');
      else if (action === 'meeting') TeamUI.workDialog('meetings');
      else if (action === 'ticket') setView('new');
    });
  }
  const topNewTicket = document.querySelector('#top-new-ticket');
  if (topNewTicket) {
    topNewTicket.onclick = () => state.view === 'new' ? document.querySelector('#ticket-form [name=title]')?.focus() : setView('new');
  }

  const workdayBtnEl = document.querySelector('#workday-btn');
  const workdayMenuEl = document.querySelector('#workday-menu');
  if (workdayBtnEl && workdayMenuEl) {
    workdayBtnEl.onclick = e => {
      e.stopPropagation();
      workdayMenuEl.hidden = !workdayMenuEl.hidden;
    };
    document.querySelectorAll('[data-set-status]').forEach(b => b.onclick = async e => {
      workdayMenuEl.hidden = true;
      const status = b.dataset.setStatus;
      try {
        await api('/team/me/availability', { method: 'PATCH', body: JSON.stringify({ availability: status }) });
        await TeamUI.reload();
        toast('Статус обновлён: ' + (availabilityLabels[status] || status));
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  document.addEventListener('click', () => {
    if (createMenuEl) createMenuEl.hidden = true;
    if (workdayMenuEl) workdayMenuEl.hidden = true;
  });

  document.querySelector('#open-palette').onclick = () => openPalette();
  document.querySelector('#help-tour')?.addEventListener('click', navActions.guide);
  document.querySelector('#theme-toggle').onclick = toggleTheme;
  syncThemeUi();paintConnection();
  if (entering) queueMicrotask(animateEntrance);
  const returning = state.ticketTrail?.view === v ? state.ticketTrail : null;
  if (!returning && !preserved && v === 'dashboard') window.scrollTo({top:0, behavior:'instant'});
  if (v !== 'detail') state.ticketTrail = null;
  queueMicrotask(() => {
    bindDrafts();
    if (preserved) restoreUi(preserved);
    if (returning) restoreTicketSource(returning);
    fitConversationViewport();
  });
  document.querySelector('#logout').onclick = async () => {
    try { await disablePush(); } catch {}
    try { await api('/logout', { method: 'POST' }); } catch (err) { toast(err.message || 'Выход выполнен локально', 'error'); }
    if (state.es) { try { state.es.close(); } catch {} state.es = null; }
    clearProfileDraft(); state.user = null; resetAccountState(); initRealtime();
    state.current = null; state.bots = null; state.pairings = {}; state.pendingOps = {}; state.error = '';
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    renderAuth();
  };
}
function fitConversationViewport() {
  const inbox = document.querySelector('.inbox.has-thread');
  if (!inbox) return;
  if (!matchMedia('(max-width: 900px)').matches) { inbox.style.height = ''; return; }
  const viewport = window.visualViewport;
  const keyboard = Boolean(viewport && innerHeight - viewport.height > 100 && document.activeElement?.closest('.composer'));
  document.body.classList.toggle('chat-keyboard-open', keyboard);
  const nav = document.querySelector('.tabbar');
  const bottom = nav?.getBoundingClientRect().height || 0;
  const available = (viewport?.height || innerHeight) + (viewport?.offsetTop || 0) - inbox.getBoundingClientRect().top - bottom - 12;
  inbox.style.height = `${Math.max(180, available)}px`;
}
window.addEventListener('resize', fitConversationViewport);
window.visualViewport?.addEventListener('resize', fitConversationViewport);
window.visualViewport?.addEventListener('scroll', fitConversationViewport);
document.addEventListener('focusin', () => requestAnimationFrame(fitConversationViewport));
document.addEventListener('focusout', () => requestAnimationFrame(fitConversationViewport));
matchMedia('(max-width: 600px)').addEventListener('change', event => {
  const overview = document.querySelector('.ticket-overview');
  if (overview) overview.open = !event.matches;
});
function recentActivity() {
  const items = state.notifications.slice(0, 3).map(n => `<div class="activity-item"><span class="activity-dot ${n.read_at ? '' : 'fresh'}"></span><div><strong>${esc(n.text)}</strong><small>${date(n.created_at)}</small></div></div>`).join('');
  return `<section class="activity-panel"><div class="activity-heading"><h2>Последние события</h2><span>${state.notifications.length ? `всего ${state.notifications.length}` : ''}</span></div>${items || '<p class="muted">Новых событий пока нет.</p>'}</section>`;
}
function portfolioOverview(all) {
  const staff = state.user.role !== 'customer';
  const total = all.length;
  const done = all.filter(t => t.status === 'closed').length;
  const approvedTickets = all.filter(t => t.estimate_state === 'approved');
  const approved = approvedTickets.reduce((sum, t) => sum + (t.effort_minutes || 0), 0);
  const pending = all.filter(t => t.estimate_state === 'pending' && (staff || t.can_decide));
  const pendingMinutes = pending.reduce((sum, t) => sum + (t.effort_minutes || 0), 0);
  const approvedSum = approvedTickets.reduce((sum, t) => sum + (t.cost_rub || t.estimate_amount_rub || 0), 0);
  const pendingSum = pending.reduce((sum, t) => sum + (t.estimate_amount_rub || 0), 0);
  const parts = Object.keys(statusChipNames).map(key => ({ key, label: statusChipNames[key], count: all.filter(t => t.status === key).length }));
  const chart = parts.filter(p => p.count).map(p => `<button class="portfolio-segment ${p.key}" data-overview-filter="${p.key}" style="width:${p.count / total * 100}%" aria-label="${p.label}: ${p.count}" title="${p.label}: ${p.count}"></button>`).join('');
  const col2 = staff
    ? `<div><span class="eyebrow">Согласовано часов</span><strong class="big">${hours(approved)}</strong><span class="muted">${approvedTickets.length ? `по ${approvedTickets.length} ${plural(approvedTickets.length, ['заявке', 'заявкам', 'заявкам'])}` : 'Пока нет согласованных оценок'}</span></div>`
    : `<div><span class="eyebrow">Согласовано</span><strong class="big">${approvedSum.toLocaleString('ru-RU')} ₽</strong><span class="muted">${approvedTickets.length ? `по ${approvedTickets.length} ${plural(approvedTickets.length, ['заявке', 'заявкам', 'заявкам'])}` : 'Пока нет согласованных оценок'}</span></div>`;
  const col3 = staff
    ? `<div><span class="eyebrow">Ждут решения заказчика</span><strong class="big">${pending.length} ${plural(pending.length, ['оценка', 'оценки', 'оценок'])}</strong><span class="muted">${pending.length ? `на ${hours(pendingMinutes)}` : 'Нет оценок на согласовании'}</span></div>`
    : `<div><span class="eyebrow">Оценки на согласовании</span><strong class="big">${pending.length} ${plural(pending.length, ['оценка', 'оценки', 'оценок'])}</strong><span class="muted">${pending.length ? `на ${pendingSum.toLocaleString('ru-RU')} ₽` : 'Нет оценок на согласовании'}</span></div>`;
  return `<section class="panel overview-card" aria-label="Сводка по заявкам"><div><div class="overview-head"><span class="eyebrow">По статусам</span><strong>${total} ${plural(total, ['заявка', 'заявки', 'заявок'])} · ${done} завершено</strong></div><div class="portfolio-track" role="group" aria-label="Фильтр по статусам заявок">${chart}</div><div class="portfolio-legends">${parts.map(p => `<span>${p.label} <strong>${p.count}</strong></span>`).join('')}</div></div>${col2}${col3}</section>`;
}
function queueItemSla(item) {
  if (item.source === 'ticket') { const t = state.tickets.find(x => x.id === item.id); const s = t && nearestSla(t); if (s) return s; }
  if (item.deadline) { const diff = new Date(item.deadline).getTime() - Date.now(); return { due: item.deadline, diff, tone: diff < 0 ? 'late' : diff < 24 * 3600 * 1000 ? 'soon' : 'ok', text: diff < 0 ? `Срок −${formatDuration(-diff)}` : `Срок ${formatDuration(diff)}` }; }
  return null;
}
function workloadPanel() {
  const people = state.staff.filter(person => person.role !== 'admin' || state.queue.some(item => item.assignee_id === person.id));
  const load = people.map(person => { const assigned = state.queue.filter(item => item.source === 'ticket' && item.assignee_id === person.id); return { person, count: assigned.length, urgent: assigned.filter(item => item.priority <= 1).length }; });
  const unassigned = state.queue.filter(item => item.source === 'ticket' && !item.assignee_id).length;
  const max = Math.max(1, unassigned, ...load.map(x => x.count));
  const rows = load.map(({ person, count, urgent }) => `${avatar(person, 'small')}<div class="workload-name">${esc(person.name)}<div class="meter"><span style="width:${count / max * 100}%"></span></div></div><span class="workload-count"><strong>${count}</strong>${urgent ? ` · <span class="workload-urgent">${urgent} срочно</span>` : ''}</span>`).join('');
  const none = unassigned ? `<span class="person-avatar small vacant" aria-hidden="true">+</span><div class="workload-name unassigned">Не назначены<div class="meter"><span class="soon" style="width:${unassigned / max * 100}%"></span></div></div><span class="workload-count"><strong>${unassigned}</strong></span>` : '';
  return `<section class="activity-panel"><div class="activity-heading"><h2>Нагрузка команды</h2><span>заявки в очереди</span></div>${rows || none ? `<div class="workload">${rows}${none}</div>` : '<p class="muted">Нет назначенных заявок.</p>'}</section>`;
}
const waitingIcons = { estimate: 'clock', hours: 'clock', acceptance: 'check', answer: 'chat' };
function waitingAge(iso) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return { days, text: days < 1 ? 'с сегодняшнего дня' : `ждёт ${days} ${plural(days, ['день', 'дня', 'дней'])}` };
}
function waitingPanel() {
  const items = state.waiting || [];
  if (!items.length) return state.tickets.some(t => t.status !== 'closed') ? `<section class="waiting-panel clear" aria-label="Ждём от вас">${icon('check', 18)}<div><strong>От вас сейчас ничего не нужно</strong><span>Команда работает. Если понадобится ваше решение, заявка появится здесь.</span></div></section>` : '';
  const rows = items.map((w, index) => {
    const age = waitingAge(w.since);
    return `<button type="button" class="waiting-row" data-waiting-ticket="${w.ticket_id}" data-waiting-index="${index}"><span class="waiting-ico ${w.kind}">${icon(waitingIcons[w.kind] || 'alert', 17)}</span><span class="waiting-text"><strong>${esc(w.action)}</strong><small>№${w.ticket_id} · ${esc(w.title)}</small><small class="waiting-detail">${esc(w.detail)}</small></span><span class="waiting-age ${age.days >= 2 ? 'late' : ''}">${age.text}</span><span class="waiting-go">${icon('arrow', 16)}</span></button>`;
  }).join('');
  const estimates = items.filter(w => w.kind === 'estimate');
  const total = estimates.reduce((sum, w) => sum + (w.amount_rub || (w.effort_minutes ? Math.round(w.effort_minutes / 60 * 3000) : 0)), 0);
  const bulk = estimates.length > 1 ? `<div class="waiting-bulk"><span><strong>${estimates.length} ${plural(estimates.length, ['оценка', 'оценки', 'оценок'])}</strong> на ${total.toLocaleString('ru-RU')} ₽ ждут одобрения</span><button type="button" class="button primary" id="approve-all">${icon('check', 16)}Одобрить все</button><button type="button" class="button primary" id="approve-all-confirm" hidden>Подтвердить: ${total.toLocaleString('ru-RU')} ₽</button><button type="button" class="button" id="approve-all-cancel" hidden>Отмена</button></div>` : '';
  return `<section class="panel waiting-panel" aria-labelledby="waiting-title"><div class="waiting-head"><div><span class="eyebrow">Ваше действие</span><h2 id="waiting-title">Ждём от вас</h2></div><span class="waiting-count" aria-label="${items.length} ${plural(items.length, ['шаг', 'шага', 'шагов'])}">${items.length}</span></div><div class="waiting-list">${rows}</div>${bulk}</section>`;
}
function bindWaitingBulk() {
  const start = document.querySelector('#approve-all');
  if (!start) return;
  const confirm = document.querySelector('#approve-all-confirm');
  const cancel = document.querySelector('#approve-all-cancel');
  const toggle = asking => { start.hidden = asking; confirm.hidden = !asking; cancel.hidden = !asking; };
  start.onclick = () => { toggle(true); confirm.focus(); };
  cancel.onclick = () => toggle(false);
  confirm.onclick = async () => {
    confirm.disabled = true;
    const ids = (state.waiting || []).filter(w => w.kind === 'estimate').map(w => w.ref_id);
    try { const result = await api('/estimates/approve', { method: 'POST', body: JSON.stringify({ estimate_ids: ids }) }); toast(`Одобрено оценок: ${result.approved} — команда приступит к работе`); await refresh(); }
    catch (error) { showError(error); await refresh(); }
  };
}
let ticketFiltersOpen = false;
function hasTicketFilters() {
  return (state.priorityFilter || 'all') !== 'all' || state.owner === 'unassigned';
}
function renderTickets() {
  const staff = state.user.role !== 'customer';
  const dispatcher = isDispatcher();
  const owned = state.tickets.filter(t => state.owner === 'mine' ? t.assignee_id === state.user.id : state.owner === 'unassigned' ? !t.assignee_id : true);
  if (!statusChipNames[state.filter]) state.filter = 'all';
  const visible = owned.filter(t => state.filter === 'all' || t.status === state.filter);
  const chip = (key, label, count, dot = '') => `<button type="button" class="chip ${state.filter === key ? 'active' : ''}" data-status-filter="${key}" aria-pressed="${state.filter === key}">${dot ? `<span class="dot ${dot}"></span>` : ''}${label} <i>${count}</i></button>`;
  const chips = chip('all', 'Все', owned.length) + Object.entries(statusChipNames).map(([key, label]) => chip(key, label, owned.filter(t => t.status === key).length, key)).join('');
  const ownerSelect = staff ? `<label class="select-inline"><span>Ответственный</span><select id="owner-filter"><option value="all">Все</option><option value="mine">Мои</option>${dispatcher ? '<option value="unassigned">Без ответственного</option>' : ''}</select></label>` : '';
  const prioritySelect = `<label class="select-inline"><span>Приоритет</span><select id="priority-filter"><option value="all">Все</option><option value="urgent">Критический</option><option value="high">Высокий</option><option value="normal">Обычный</option><option value="low">Низкий</option></select></label>`;
  state.selectedTickets = state.selectedTickets || new Set();
  const pinnedIds = new Set(ticketIds('pinned'));
  const ticketRow = t => {
    const customer = staff ? [t.customer_name, t.customer_company].filter((value, i, all) =>
      value && !(i && all[0]?.includes(value))) : [];
    const sla = nearestSla(t);
    const deadline = t.status === 'done' ? `<span class="sla soon">${icon('clock', 13)}${staff ? 'Ждёт приёмки' : t.can_decide ? 'Ждёт вашей приёмки' : 'Ждёт приёмки владельцем'}</span>` : t.status === 'closed' ? `<span class="sla met">${icon('check', 13)}Завершена</span>` : sla ? slaTag(sla) : `<span class="tdate">${esc(t.next_step || '—')}</span>`;
    const prioBadge = t.priority && t.priority !== 'normal' ? `<span class="badge priority-${esc(t.priority)}">${esc(priorityNames[t.priority] || t.priority)}</span>` : '<span class="muted" style="font-size:11px">Обычный</span>';
    const estimateCol = staff
      ? (t.effort_minutes ? hours(t.effort_minutes) : '—')
      : (t.estimate_amount_rub ? `${t.estimate_amount_rub.toLocaleString('ru-RU')} ₽` : (t.cost_rub ? `${t.cost_rub.toLocaleString('ru-RU')} ₽` : '—'));
    const canClaim = isDispatcher() && t.assignee_id !== state.user.id && !['done', 'closed'].includes(t.status);
    const claimBtn = canClaim ? `<button type="button" class="button small btn-claim-ticket" data-claim-ticket="${t.id}" title="Взять заявку себе">${icon('user', 12)} Взять себе</button>` : '';
    const selectBox = staff ? `<span class="t-select-cell" onclick="event.stopPropagation()"><input type="checkbox" class="ticket-select-cb" data-ticket-select="${t.id}" ${state.selectedTickets.has(t.id) ? 'checked' : ''} aria-label="Выбрать заявку №${t.id}"></span>` : '';
    return `<div class="trow" role="button" tabindex="0" data-ticket="${t.id}">${selectBox}<span class="tnum">${t.id}</span><span class="ttitle"><strong>${pinnedIds.has(t.id) ? `<span class="ticket-star" aria-label="Закреплено">${icon('star',14)}</span>` : ''}${esc(t.title)}</strong><small>${esc([...customer, serviceLabel(t.service_type)].filter(Boolean).join(' · '))}</small></span><span class="badge ${esc(t.status)}">${statusNames[t.status]}</span><span class="ticket-deadline">${deadline}</span><span class="tnum-strong">${estimateCol}</span><span class="twho">${avatarOf(t.assignee_id, t.assignee_name)}<span>${esc(t.assignee_name || 'Не назначен')}</span></span><span class="ticket-priority">${prioBadge}</span><span class="tdate">${date(t.updated_at)}</span>${staff ? `<span class="t-actions-cell" onclick="event.stopPropagation()">${claimBtn}</span>` : ''}</div>`;
  };
  const head = `<div class="table-head">${staff ? `<label class="t-select-cell"><input type="checkbox" id="tickets-select-all" aria-label="Выбрать все показанные заявки" ${visible.length && visible.every(t => state.selectedTickets.has(t.id)) ? 'checked' : ''}></label>` : ''}<span>№</span><span>Заявка</span><span>Статус</span><span>Ближайший срок</span><span>${staff ? 'Оценка' : 'Стоимость'}</span><span>Ответственный</span><span>Приоритет</span><span>Обновлена</span>${staff ? '<span class="t-actions-cell" style="text-align:right">Действия</span>' : ''}</div>`;
  const ticketTabs = staff ? `<div class="task-scope-tabs bitrix-role-tabs ticket-nav-tabs" role="group" aria-label="Разделы заявок">
    <button class="${state.owner !== 'mine' ? 'active' : ''}" id="tab-t-all">${icon('ticket', 14)}Все заявки <span>${state.tickets.length}</span></button>
    <button class="" id="tab-t-queue">${icon('queue', 14)}Очередь обработки (SLA) <span class="accent">${state.queue.length}</span></button>
    <button class="${state.owner === 'mine' ? 'active' : ''}" id="tab-t-mine">${icon('check', 14)}Мои заявки <span>${state.tickets.filter(t => t.assignee_id === state.user.id).length}</span></button>
  </div>` : '';
    const bulkBarHtml = staff && state.selectedTickets.size > 0 ? `
    <div class="bulk-action-bar" id="bulk-action-bar">
      <div class="bulk-info">
        <span>Выбрано заявок: <strong>${state.selectedTickets.size}</strong></span>
      </div>
      <div class="bulk-actions">
          ${dispatcher ? `<label class="bulk-assignee-label">
            <span class="visually-hidden">Назначить исполнителя</span>
            <select id="bulk-assignee-select" class="field small">
              <option value="">Назначить исполнителя...</option>
              ${state.staff.filter(s => s.role !== 'customer').map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}
            </select>
          </label>
          <button type="button" class="button small primary" id="bulk-assignee-apply">Назначить</button>
          <div class="bulk-divider"></div>` : ''}
        <button type="button" class="button small" data-bulk-status="working">В работу</button>
        <button type="button" class="button small" data-bulk-status="waiting">Ожидает заказчика</button>
        <button type="button" class="button small" data-bulk-status="closed">Закрыть</button>
        <div class="bulk-divider"></div>
        <button type="button" class="button small" id="bulk-cancel">Отменить выбор</button>
      </div>
    </div>
  ` : '';
  shell(staff ? 'Заявки клиентов' : 'Мои заявки', staff ? `<button class="button primary bitrix-btn-top" id="tickets-new-btn">${icon('plus', 15)}<span>Новая заявка</span></button>` : '', `${ticketTabs}${staff ? savedViewsBar() : balanceBanner() + waitingPanel()}<details class="ticket-overview" ${matchMedia('(max-width: 600px)').matches ? '' : 'open'}><summary>Сводка по заявкам · ${owned.length}</summary>${portfolioOverview(owned)}</details><section class="panel ${staff ? 'staff-ticket-list' : 'customer-ticket-list'}"><div class="toolbar"><div class="chips" role="group" aria-label="Фильтр по статусу">${chips}</div><div class="ticket-tools"><input class="field ticket-search" id="ticket-search" type="search" maxlength="100" aria-label="Поиск по заявкам" placeholder="${staff ? 'Номер, тема, клиент' : 'Номер или тема заявки'}" value="${esc(state.search)}">${prioritySelect}${ownerSelect}<button class="button small" type="button" id="reset-ticket-filters" hidden>Сбросить фильтры</button></div></div><div class="ticket-table-container">${head}<div id="ticket-list"></div></div><div class="toolbar" style="border-top:1px solid var(--line-light);border-bottom:0;min-height:52px"><span class="muted" id="ticket-count" role="status"></span><span class="kbd-hint"><kbd>J</kbd><kbd>K</kbd> по строкам · <kbd>Enter</kbd> открыть</span></div></section>${bulkBarHtml}`, { kicker: staff ? (dispatcher ? 'Все клиенты' : 'Назначенные мне и команде') : 'Личный кабинет' });
  let matchingTickets = visible;
  const updateList = () => {
    const query = state.search.trim().toLocaleLowerCase('ru-RU');
    const ticketNumber = query.match(/^[№#]\s*(\d+)$/);
    const prio = state.priorityFilter || 'all';
    const prioFiltered = visible.filter(t => prio === 'all' || (t.priority || 'normal') === prio);
    const matches = ticketNumber ? prioFiltered.filter(t => t.id === Number(ticketNumber[1]))
      : query ? prioFiltered.filter(t => [t.id, t.title, t.description, t.customer_name, t.customer_company, t.assignee_name, statusNames[t.status], priorityNames[t.priority || 'normal']].some(value => String(value || '').toLocaleLowerCase('ru-RU').includes(query))) : prioFiltered;
    matchingTickets = matches;
    const filtered = Boolean(query) || prio !== 'all' || state.owner !== 'all' || state.filter !== 'all';
    document.querySelector('#reset-ticket-filters').hidden = !filtered;
    const visibleIds = new Set(matches.map(t => t.id));
    for (const id of state.selectedTickets) {
      if (!visibleIds.has(id)) state.selectedTickets.delete(id);
    }
    const bulkBar = document.querySelector('#bulk-action-bar');
    if (bulkBar) {
      bulkBar.hidden = !state.selectedTickets.size;
      bulkBar.querySelector('.bulk-info strong').textContent = state.selectedTickets.size;
    }
    const selectAll = document.querySelector('#tickets-select-all');
    if (selectAll) { selectAll.checked = matches.length > 0 && matches.every(t=>state.selectedTickets.has(t.id)); selectAll.indeterminate = !selectAll.checked && matches.some(t=>state.selectedTickets.has(t.id)); }
    document.querySelector('#ticket-count').textContent = `Показано ${matches.length} из ${owned.length}`;
    document.querySelector('#ticket-list').innerHTML = matches.map(ticketRow).join('') || (filtered ? '<div class="empty"><strong>Нет заявок по этим условиям</strong>Измените запрос или сбросьте фильтры.</div>' : '<div class="empty"><strong>Заявок пока нет</strong><button type="button" class="button primary" id="empty-new-ticket">Создать заявку</button></div>');
    document.querySelector('#empty-new-ticket')?.addEventListener('click', () => setView('new'));
    document.querySelectorAll('#ticket-list [data-ticket]').forEach(el => {
      el.onclick = e => {
        if (e.target.closest('button, input, select, label, .t-actions-cell, .t-select-cell')) return;
        openTicket(Number(el.dataset.ticket));
      };
      el.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') {
          if (e.target.closest('button, input, select, label')) return;
          e.preventDefault();
          openTicket(Number(el.dataset.ticket));
        }
      };
    });
    document.querySelectorAll('#ticket-list [data-ticket-select]').forEach(cb => {
      cb.onchange = e => {
        e.stopPropagation();
        const tid = Number(cb.dataset.ticketSelect);
        if (cb.checked) state.selectedTickets.add(tid);
        else state.selectedTickets.delete(tid);
        renderTickets();
      };
    });
    document.querySelectorAll('#ticket-list [data-claim-ticket]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        claimTicket(Number(btn.dataset.claimTicket));
      };
    });
  };
  document.querySelector('#reset-ticket-filters').onclick = () => {
    Object.assign(state, { search: '', priorityFilter: 'all', owner: 'all', filter: 'all' });
    renderTickets();
    document.querySelector('#ticket-search').focus();
  };
  const ownerFilter = document.querySelector('#owner-filter');
  if (ownerFilter) { ownerFilter.value = state.owner; ownerFilter.onchange = e => { state.owner = e.target.value; renderTickets(); }; }
  const prioFilterEl = document.querySelector('#priority-filter');
  if (prioFilterEl) { prioFilterEl.value = state.priorityFilter || 'all'; prioFilterEl.onchange = e => { state.priorityFilter = e.target.value; updateList(); }; }
  document.querySelector('#ticket-search').oninput = e => { state.search = e.target.value; updateList(); };
  updateList();
  bindSavedViews();
  document.querySelector('#balance-top-up')?.addEventListener('click', () => openBilling({ topUp: true }));
  document.querySelector('#tickets-new-btn')?.addEventListener('click', () => setView('new'));
  document.querySelector('#tab-t-all')?.addEventListener('click', () => { state.owner = 'all'; renderTickets(); });
  document.querySelector('#tab-t-queue')?.addEventListener('click', () => setView('queue'));
  document.querySelector('#tab-t-mine')?.addEventListener('click', () => { state.owner = 'mine'; renderTickets(); });
  document.querySelectorAll('[data-waiting-ticket]').forEach(el => el.onclick = () => openTicket(Number(el.dataset.waitingTicket), state.waiting[Number(el.dataset.waitingIndex)]));
  bindWaitingBulk();
  document.querySelectorAll('[data-status-filter],[data-overview-filter]').forEach(button => button.onclick = () => { const key = button.dataset.statusFilter || button.dataset.overviewFilter; state.filter = state.filter === key && button.dataset.overviewFilter ? 'all' : key; renderTickets(); });
  document.querySelectorAll('[data-ticket-select]').forEach(cb => {
    cb.onchange = e => {
      e.stopPropagation();
      const tid = Number(cb.dataset.ticketSelect);
      if (cb.checked) state.selectedTickets.add(tid);
      else state.selectedTickets.delete(tid);
      renderTickets();
    };
  });
  document.querySelector('#tickets-select-all')?.addEventListener('change', e => {
    e.stopPropagation();
    const checked = e.target.checked;
    matchingTickets.forEach(t => {
      if (checked) state.selectedTickets.add(t.id);
      else state.selectedTickets.delete(t.id);
    });
    renderTickets();
  });
  document.querySelector('#bulk-cancel')?.addEventListener('click', () => {
    state.selectedTickets.clear();
    renderTickets();
  });
    const applyBulkResult = (res, requestedIds, actionLabel) => {
      const updated = new Set(res.updated || []);
      const requested = [...new Set(requestedIds)];
      for (const id of updated) state.selectedTickets.delete(id);
      const updatedCount = updated.size;
      const skippedCount = Math.max(Number(res.skipped_count ?? requested.length - updatedCount), requested.length - updatedCount);
      const message = skippedCount
        ? `${actionLabel}: обновлено ${updatedCount} из ${requested.length}. Пропущено ${skippedCount}; они оставлены выбранными для проверки.`
        : `${actionLabel}: обновлено ${updatedCount} из ${requested.length}.`;
      toast(message, skippedCount ? 'info' : 'success');
    };
    document.querySelector('#bulk-assignee-apply')?.addEventListener('click', async () => {
    const uid = Number(document.querySelector('#bulk-assignee-select').value);
    if (!uid) return toast('Выберите исполнителя', 'error');
      const requestedIds = [...state.selectedTickets];
    try {
      const res = await api('/tickets/bulk', {
        method: 'POST',
        body: JSON.stringify({
            ticket_ids: requestedIds,
          action: 'assignee',
          assignee_id: uid
        })
      });
        applyBulkResult(res, requestedIds, 'Назначение исполнителя');
      await refresh();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  document.querySelectorAll('[data-bulk-status]').forEach(btn => {
    btn.onclick = async () => {
      const status = btn.dataset.bulkStatus;
        const requestedIds = [...state.selectedTickets];
      try {
        const res = await api('/tickets/bulk', {
          method: 'POST',
          body: JSON.stringify({
              ticket_ids: requestedIds,
            action: 'status',
            status
          })
        });
          applyBulkResult(res, requestedIds, 'Смена статуса');
        await refresh();
      } catch (err) {
        toast(err.message, 'error');
      }
    };
  });
  document.querySelectorAll('[data-claim-ticket]').forEach(btn => {
    btn.onclick = e => {
      e.stopPropagation();
      claimTicket(Number(btn.dataset.claimTicket));
    };
  });
}
const SAVED_VIEW_FIELDS = ['filter', 'owner', 'priorityFilter', 'search'];
function currentViewFilters() { return Object.fromEntries(SAVED_VIEW_FIELDS.map(key => [key, state[key] || (key === 'search' ? '' : 'all')])); }
function savedViewsBar() {
  const views = state.savedViews || [];
  const current = JSON.stringify(currentViewFilters());
  const chips = views.map(view => {
    const active = JSON.stringify({ ...currentViewFilters(), ...view.filters }) === current;
    return `<span class="saved-view ${active ? 'active' : ''}"><button type="button" class="chip ${active ? 'active' : ''}" data-saved-view="${view.id}" aria-pressed="${active}">${esc(view.name)}</button><button type="button" class="saved-view-remove" data-remove-view="${view.id}" aria-label="Удалить вид «${esc(view.name)}»">×</button></span>`;
  }).join('');
  return `<div class="saved-views" role="group" aria-label="Сохранённые виды">${chips}<form class="saved-view-form" id="saved-view-form" hidden><input class="field compact" name="name" required maxlength="60" placeholder="Название вида" aria-label="Название вида"><button class="button small primary">Сохранить</button><button type="button" class="button small" id="saved-view-cancel">Отмена</button></form><button type="button" class="button small" id="saved-view-add">${icon('plus', 13)}Сохранить текущий вид</button></div>`;
}
function bindSavedViews() {
  const form = document.querySelector('#saved-view-form');
  if (!form) return;
  const add = document.querySelector('#saved-view-add');
  add.onclick = () => { form.hidden = false; add.hidden = true; form.elements.name.focus(); };
  document.querySelector('#saved-view-cancel').onclick = () => { form.hidden = true; add.hidden = false; };
  form.onsubmit = async e => {
    e.preventDefault();
    try { const view = await api('/saved-views', { method: 'POST', body: JSON.stringify({ name: form.elements.name.value, filters: currentViewFilters() }) }); state.savedViews = [...(state.savedViews || []), view]; toast('Вид сохранён'); renderTickets(); }
    catch (error) { showError(error); }
  };
  document.querySelectorAll('[data-saved-view]').forEach(button => button.onclick = () => {
    const view = state.savedViews.find(v => v.id === Number(button.dataset.savedView));
    Object.assign(state, { filter: 'all', owner: 'all', priorityFilter: 'all', search: '' }, view.filters);
    renderTickets();
    const search = document.querySelector('#ticket-search'); if (search) search.value = state.search;
  });
  document.querySelectorAll('[data-remove-view]').forEach(button => button.onclick = async () => {
    try { await api(`/saved-views/${button.dataset.removeView}`, { method: 'DELETE' }); state.savedViews = state.savedViews.filter(v => v.id !== Number(button.dataset.removeView)); renderTickets(); }
    catch (error) { showError(error); }
  });
}
function balanceBanner() {
  const b = state.balance;
  if (!b?.visible || !b.low || !billingOn()) return '';
  const money = n => `${n.toLocaleString('ru-RU')} ₽`;
  const label = b.available_rub < 0 ? `Не хватает ${money(-b.available_rub)}` : `Осталось ${money(b.available_rub)}`;
  return `<section class="notice balance-low" role="status">${icon('wallet', 18)}<div><strong>${label}</strong><span>Депозит ${money(b.deposit_rub)} · резерв ${money(b.held_rub)}</span></div><button type="button" class="button primary" id="balance-top-up">Пополнить</button></section>`;
}
function renderQueue() {
  const dispatcher = isDispatcher();
  const scoped = state.queue.filter(item => !dispatcher || state.queueScope !== 'mine' || item.assignee_id === state.user.id);
  const items = scoped.map(item => { const sla = queueItemSla(item); return { ...item, sla, group: item.overdue || sla?.tone === 'late' ? 'late' : item.priority <= 1 ? 'urgent' : item.priority === 2 ? 'active' : 'waiting' }; });
  const groupNames = [['late', 'Просрочено'], ['urgent', 'Срочно'], ['active', 'В работе'], ['waiting', 'Ждём заказчика']];
  const count = key => items.filter(i => i.group === key).length;
  const unassigned = items.filter(i => !i.assignee_id).length;
  const late = count('late');
  const stat = (key, label, value, hint, cls = '') => `<button type="button" class="stat ${cls} ${state.queueGroup === key ? 'active' : ''}" data-queue-group="${key}" aria-pressed="${state.queueGroup === key}"><span class="stat-label">${label}</span><strong>${value}</strong><small>${hint}</small></button>`;
  const stats = `<div class="stats">${stat('late', 'Просрочено по SLA', late, late ? 'Ответить или оценить в первую очередь' : 'Все сроки соблюдены', late ? 'alert' : '')}${stat('urgent', 'Срочно', count('urgent'), 'Назначить или ответить')}${stat('unassigned', 'Без ответственного', unassigned, 'Нужно назначить исполнителя')}${stat('waiting', 'Ждём заказчика', count('waiting'), 'Решения по оценке и ответы')}</div>`;
  const source = state.queueSource || 'all';
  const byGroup = items.filter(i => !state.queueGroup || (state.queueGroup === 'unassigned' ? !i.assignee_id : i.group === state.queueGroup));
  const visible = byGroup.filter(i => source === 'all' || i.source === source);
  const ordered = groupNames.flatMap(([key]) => visible.filter(i => i.group === key));
  const focus = ordered[0];
  const row = item => {
    const chat = item.source === 'chat';
    const ticket = !chat && state.tickets.find(t => t.id === item.id);
    const chatInfo = chat && state.chats.find(c => c.id === item.id);
    const sub = chat ? (chatInfo?.last_message ? `«${chatInfo.last_message}»` : item.customer_name) : [item.customer_name, ticket?.customer_company].filter(Boolean).join(' · ');
    return `<button class="qrow ${item === focus ? 'focused' : ''}" data-source="${item.source}" data-record="${item.id}"><span class="qico ${chat ? 'chat' : ''}">${icon(chat ? 'chat' : 'ticket')}</span><span class="qtext"><strong>${chat ? 'Чат · ' + esc(item.customer_name) : '№' + item.id + ' · ' + esc(item.title)}</strong><small>${esc(sub)} · ${date(item.updated_at)}</small></span><span class="qsla">${slaTag(item.sla)}</span><span class="qact ${item.priority < 3 ? 'actionable' : ''}">${esc(item.next_action)} →</span>${avatarOf(item.assignee_id, item.assignee_name)}</button>`;
  };
  const list = groupNames.map(([key, label]) => { const rows = visible.filter(i => i.group === key); return rows.length ? `<div class="queue-group ${key === 'late' ? 'late' : ''}">${label} · ${rows.length}</div>${rows.map(row).join('')}` : ''; }).join('');
  const sourceChip = (key, label) => `<button type="button" class="chip ${source === key ? 'active' : ''}" data-queue-source="${key}" aria-pressed="${source === key}">${label} <i>${key === 'all' ? byGroup.length : byGroup.filter(i => i.source === key).length}</i></button>`;
  const focusCard = focus ? `<section class="focus-panel"><span class="focus-overline">Следующее действие · ${focus.source === 'chat' ? 'общий чат' : 'заявка №' + focus.id}</span><h2>${esc(focus.source === 'chat' ? focus.customer_name : focus.title)}</h2><p>${esc(focus.next_action)}${focus.sla ? ` · ${esc(focus.sla.text)}` : ''}</p><div class="focus-facts"><div><span>Заказчик</span><strong>${esc(focus.customer_name)}</strong></div><div><span>Ответственный</span><strong>${esc(focus.assignee_name || 'Не назначен')}</strong></div></div><div class="focus-actions"><button class="button on-dark" id="focus-queue">Открыть ${focus.source === 'chat' ? 'чат' : 'заявку'}</button></div></section>` : '';
  const scope = dispatcher ? `<div class="seg" role="group" aria-label="Чья очередь"><button type="button" data-scope="all" class="${state.queueScope !== 'mine' ? 'active' : ''}" aria-pressed="${state.queueScope !== 'mine'}">Вся команда</button><button type="button" data-scope="mine" class="${state.queueScope === 'mine' ? 'active' : ''}" aria-pressed="${state.queueScope === 'mine'}">Мои задачи</button></div>` : '';
  const needs = items.filter(i => i.priority < 3).length;
  const today = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  const lead = items.length ? `${needs} ${plural(needs, ['задача ждёт', 'задачи ждут', 'задач ждут'])} действия${late ? `, ${late} ${plural(late, ['просрочена', 'просрочены', 'просрочено'])} по SLA` : ''}` : 'Новых обращений пока нет';
  const empty = state.queueGroup || source !== 'all' ? '<div class="empty"><strong>Здесь пусто</strong>Сбросьте фильтр, чтобы увидеть всю очередь.</div>' : '<div class="empty"><strong>Очередь пуста</strong>Новых обращений пока нет.</div>';
  shell('Рабочая очередь', scope, `${stats}<div class="workspace-grid"><section class="panel"><div class="toolbar"><div class="toolbar-title"><strong>Очередь действий</strong><span class="kbd-hint"><kbd>J</kbd><kbd>K</kbd> по строкам · <kbd>Enter</kbd> открыть</span></div><div class="chips" role="group" aria-label="Тип обращений">${sourceChip('all', 'Все')}${sourceChip('ticket', 'Заявки')}${sourceChip('chat', 'Чаты')}</div></div>${list || empty}</section><div class="context-stack">${focusCard}${workloadPanel()}${recentActivity()}</div></div>`, { kicker: today.charAt(0).toUpperCase() + today.slice(1), lead });
  document.querySelector('#focus-queue')?.addEventListener('click', () => focus.source === 'chat' ? openChat(focus.id) : openTicket(focus.id));
  document.querySelectorAll('.qrow').forEach(el => el.onclick = () => el.dataset.source === 'chat' ? openChat(Number(el.dataset.record)) : openTicket(Number(el.dataset.record)));
  document.querySelectorAll('[data-queue-group]').forEach(el => el.onclick = () => { state.queueGroup = state.queueGroup === el.dataset.queueGroup ? null : el.dataset.queueGroup; renderQueue(); });
  document.querySelectorAll('[data-queue-source]').forEach(el => el.onclick = () => { state.queueSource = el.dataset.queueSource; renderQueue(); });
  document.querySelectorAll('[data-scope]').forEach(el => el.onclick = () => { state.queueScope = el.dataset.scope; renderQueue(); });
}
function notificationGroups(notifications, taskEvents, tickets, chats) {
  const labels = {assignment:'Назначение',mention:'Вас упомянули',review:'Результат на проверке',change:'Изменения в задаче',new_ticket:'Создана заявка',new_chat:'Создан чат',message:'Новое сообщение',estimate:'Оценка трудозатрат',estimate_decision:'Решение по оценке',extra_hours:'Дополнительные часы',extra_hours_decision:'Решение по часам',status:'Изменение статуса',acceptance:'Приёмка работы',decline:'Отказ от работы',attachment:'Добавлен файл',meeting_summary:'Итоги встречи',budget:'Лимит сопровождения',owner_help:'Нужна помощь с согласованием',reminder:'Напоминание',staff_silent:'Требуется помощь диспетчера',customer_silent:'Ожидание ответа',rating:'Оценка качества'};
  const events = [...notifications, ...taskEvents.filter(e=>e.entity==='tasks').map(e=>({...e,target:'task',kind:e.event_kind,text:labels[e.event_kind]||'Обновление задачи'}))];
  const groups = new Map();
  events.forEach(event => {
    const target = event.target || 'ticket';
    const id = target === 'task' ? event.entity_id : target === 'chat' ? event.chat_id : event.ticket_id;
    const key = `${target}-${id}`;
    if (!groups.has(key)) {
      const record = (target === 'chat' ? chats : tickets).find(r=>Number(r.id)===Number(id));
      groups.set(key, {key, id, target, title:target==='task' ? event.title || `Задача №${id}` : target==='chat' ? record?.customer_name || `Общий чат №${id}` : record?.title || `Заявка №${id}`, context:target==='ticket' ? record?.customer_company || record?.customer_name || '' : '', status:target==='ticket' ? record?.status : '', events:[], unread:0});
    }
    const group = groups.get(key);
    group.events.push({...event, label:labels[event.kind] || 'Обновление'});
    if (!event.read_at) group.unread++;
  });
  return [...groups.values()].map(group=>{
    group.events.sort((a,b)=>b.created_at.localeCompare(a.created_at)||Number(b.id)-Number(a.id));
    group.latest = group.events[0].created_at;
    return group;
  }).sort((a,b)=>b.latest.localeCompare(a.latest)||a.key.localeCompare(b.key));
}
async function openNotificationGroup(group) {
  if(group.target==='task'){await TasksUI.open(Number(group.id));return;}
  await Promise.all(group.events.filter(e=>!e.read_at).map(e=>api(`/${group.target==='chat'?'chat-notifications':'notifications'}/${e.id}/read`,{method:'POST'})));
  await refresh();
  if(group.target==='chat')await openChat(Number(group.id));else await openTicket(Number(group.id));
}
function renderNotifications() {
  const staff = state.user.role !== 'customer';
  const groups = notificationGroups(state.notifications, staff ? state.teamWorkspace?.events || [] : [], state.tickets, state.chats);
  const filter = state.notificationFilter || 'all';
  const expanded = state.notificationExpanded || (state.notificationExpanded = new Set());
  const unread = groups.reduce((sum,g)=>sum+g.unread,0);
  const visible = groups.filter(g=>filter==='all'||filter==='unread'&&g.unread||g.target===filter);
  const types = {ticket:['Заявка','ticket','Открыть заявку'],task:['Задача','check','Открыть задачу'],chat:['Общий чат','chat','Открыть чат']};
  const eventRow = event => `<li class="notice-event ${event.read_at?'':'is-new'}"><span class="notice-event-dot" aria-hidden="true"></span><div><div class="notice-event-top"><strong>${esc(event.label)}</strong>${!event.read_at?'<span class="notice-new-label">Новое</span>':''}</div>${event.text !== event.label ? `<p>${esc(event.text)}</p>` : ''}<time datetime="${esc(event.created_at)}">${date(event.created_at)}</time></div></li>`;
  const card = group => {
    const [label, glyph, action] = types[group.target];
    const preview = group.events.find(e=>!e.read_at)||group.events[0];
    const rest = group.events.filter(e=>e!==preview);
    return `<article class="panel notice-group ${group.unread?'has-unread':''}" aria-labelledby="notice-title-${group.key}"><header class="notice-group-head"><span class="notice-object-icon">${icon(glyph,20)}</span><div class="notice-object"><div class="notice-object-meta"><span>${label}${group.target==='chat'?'':` №${group.id}`}</span>${group.status?`<span class="badge ${esc(group.status)}">${statusNames[group.status]||esc(group.status)}</span>`:''}</div><h3 id="notice-title-${group.key}">${esc(group.title)}</h3>${group.context?`<p>${esc(group.context)}</p>`:''}</div>${group.unread?`<span class="notice-unread-count">${group.unread} ${plural(group.unread,['новое','новых','новых'])}</span>`:`<span class="notice-read-label">${icon('check',14)}Просмотрено</span>`}</header><div class="notice-group-body"><ol class="notice-timeline">${eventRow(preview)}</ol>${rest.length?`<details class="notice-history" data-notice-history="${group.key}" ${expanded.has(group.key)?'open':''}><summary>Ещё ${rest.length} ${plural(rest.length,['событие','события','событий'])}<span>История ${group.target==='chat'?'диалога':group.target==='task'?'задачи':'заявки'}</span></summary><ol class="notice-timeline">${rest.map(eventRow).join('')}</ol></details>`:''}</div><footer class="notice-group-footer"><span>${group.events.length} ${plural(group.events.length,['событие','события','событий'])} в группе</span><button class="button small" data-notice-open="${group.key}" aria-label="${action}: ${esc(group.title)}">${action}${icon('chevron',14)}</button></footer></article>`;
  };
  const section = (title, hint, items, id) => items.length ? `<section class="notice-section" aria-labelledby="${id}"><header class="notice-section-head"><div><h2 id="${id}">${title}<span>${items.length} ${plural(items.length,['группа','группы','групп'])}</span></h2><p>${hint}</p></div></header><div class="notice-groups">${items.map(card).join('')}</div></section>` : '';
  const filters = [['all','Все'],['unread','Непрочитанные'],['ticket','Заявки'],...(staff?[['task','Задачи']]:[]),['chat','Чаты']].map(([key,label])=>{const count=groups.filter(g=>key==='all'||key==='unread'&&g.unread||g.target===key).length;return `<button type="button" class="chip ${filter===key?'active':''}" data-notice-filter="${key}" aria-pressed="${filter===key}">${label}<span>${count}</span></button>`;}).join('');
  const content = section('Непрочитанное','События одной заявки, задачи или чата собраны вместе.',visible.filter(g=>g.unread),'notice-new') + section('Ранее просмотрено','История обновлений, к которой можно вернуться.',visible.filter(g=>!g.unread),'notice-read');
  const pushAction=pushSupported()&&!state.pushEnabled&&Notification.permission!=='denied'?`<button class="button" id="enable-push">${icon('bell',16)}Уведомления на телефон</button>`:'';
  shell('Уведомления',pushAction,`<div class="notification-center"><div class="notice-overview"><span class="notice-overview-icon">${icon(unread?'bell':'check',22)}</span><div><strong>${unread?`${unread} ${plural(unread,['новое событие','новых события','новых событий'])}`:'Всё просмотрено'}</strong><p>${unread?`В ${groups.filter(g=>g.unread).length} ${plural(groups.filter(g=>g.unread).length,['группе','группах','группах'])}. Откройте объект, чтобы разобраться в контексте.`:'Новые события появятся здесь. История остаётся ниже.'}</p></div></div><div class="notice-filters" role="group" aria-label="Фильтр уведомлений">${filters}</div>${content||`<div class="panel empty notice-empty">${icon('bell',28)}<strong>${groups.length?'Здесь пока нет событий':'Уведомлений пока нет'}</strong><p>${filter==='unread'?'Все уведомления просмотрены.':'Выберите другой раздел или дождитесь новых обновлений.'}</p>${filter!=='all'?'<button class="button" data-notice-filter="all">Показать все</button>':''}</div>`}</div>`,{kicker:'Центр событий',lead:'Заявки, задачи и диалоги — каждое обновление на своём месте.'});
  document.querySelectorAll('[data-notice-filter]').forEach(button=>button.onclick=()=>{state.notificationFilter=button.dataset.noticeFilter;renderNotifications();document.querySelector(`[data-notice-filter="${state.notificationFilter}"]`)?.focus({preventScroll:true});});
  document.querySelectorAll('[data-notice-history]').forEach(details=>details.ontoggle=()=>{if(details.open)expanded.add(details.dataset.noticeHistory);else expanded.delete(details.dataset.noticeHistory);});
  document.querySelectorAll('[data-notice-open]').forEach(button=>button.onclick=async()=>{
    const group=groups.find(g=>g.key===button.dataset.noticeOpen);
    button.disabled=true;
    try {
      await openNotificationGroup(group);
    } catch(error){showError(error);button.disabled=false;}
  });
  document.querySelector('#enable-push')?.addEventListener('click',async e=>{e.target.disabled=true;try{await enablePush();toast('Уведомления включены');renderNotifications();}catch(error){toast(error.message,'error');e.target.disabled=false;}});
}
function mountAssigneeFilter(select,serviceType){
  if(!select||document.querySelector('#assignee-specialty'))return;
  const suggested={development:'programmer',new_development:'programmer',integration:'integrator',support:'devops',maintenance:'support'}[serviceType];
  const control=document.createElement('label');control.textContent='Специализация исполнителя';
  control.innerHTML+=`<select class="field" id="assignee-specialty"><option value="">Вся команда</option>${Object.entries(teamRoleNames).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select>`;
  const label=select.closest("label");if(label)label.before(control);else select.before(control);
  const filter=control.querySelector('select');
  const paint=()=>{const current=select.value;const people=state.staff.filter(p=>!filter.value||p.team_role===filter.value).sort((a,b)=>state.tickets.filter(t=>t.assignee_id===a.id&&!['closed','done'].includes(t.status)).length-state.tickets.filter(t=>t.assignee_id===b.id&&!['closed','done'].includes(t.status)).length);select.innerHTML='<option value="">Назначить позже</option>'+people.map(p=>{const load=state.tickets.filter(t=>t.assignee_id===p.id&&!['closed','done'].includes(t.status)).length;return `<option value="${p.id}">${esc(staffLabel(p))} · ${load} в работе</option>`;}).join('');if(people.some(p=>String(p.id)===current))select.value=current;};
  filter.onchange=paint;
  if(!select.value&&suggested&&state.staff.some(p=>p.team_role===suggested))filter.value=suggested;
  paint();
  document.querySelector('#ticket-form [name="service_type"]')?.addEventListener('change',e=>{const role={development:'programmer',new_development:'programmer',integration:'integrator',support:'devops',maintenance:'support'}[e.target.value];filter.value=state.staff.some(p=>p.team_role===role)?role||'':'';paint();});
}
function renderNew() {
  const staff=state.user.role!=='customer';
  const dispatcher=state.user.role==='admin'||state.user.is_manager;
  const customerField=staff?`<label>Заказчик<select class="field" name="customer_id" required><option value="">Выберите заказчика</option>${state.customers.map(c=>`<option value="${c.id}">${esc(c.name)} · ${esc(c.email)}</option>`).join('')}</select></label>`:'';
  const assigneeField=dispatcher?`<label>Ответственный<select class="field" name="assignee_id"><option value="">Назначить позже</option>${state.staff.map(s=>`<option value="${s.id}">${esc(staffLabel(s))}</option>`).join('')}</select></label>`:staff?'<p class="muted">Вы будете назначены ответственным за эту заявку.</p>':'';
  const estimateField=staff?`<details class="estimate-inline"><summary>Сразу приложить оценку</summary><p class="muted">Заказчику останется только согласовать часы — или отказаться, если заявка не нужна.${dispatcher?' Для оценки нужен ответственный.':''}</p><label>Плановые трудозатраты, часов<input class="field" name="effort_hours" type="number" min="0.25" max="1666" step="0.25"></label><label>Потрачено на оценку, минут<input class="field" name="assessment_minutes" type="number" min="1" max="100000" step="1"></label><label>Пояснение к оценке<textarea name="estimate_note" maxlength="3000" placeholder="Что входит в работу"></textarea></label></details>`:'';
  const help=staff?['Выберите заказчика, которому нужна помощь.','Опишите задачу его словами — он увидит текст в своём кабинете.','Приложите оценку — заказчик согласует её в один клик или откажется от заявки.']:['Коротко назовите задачу, чтобы её было легко найти.','Напишите, какой результат нужен и какие детали важны.','Команда оценит трудозатраты в часах; решение останется за вами.'];
  shell('Новая заявка','',`<button class="back" id="back">← К заявкам</button><div class="form-layout"><div class="panel content"><h2>${staff?'Создать заявку для заказчика':'Опишите задачу'}</h2>${staff&&!state.customers.length?'<div class="notice">Нет доступных заказчиков. Менеджер или администратор может создать заявку для любого зарегистрированного заказчика.</div>':''}<form class="form" id="ticket-form">${staff?`<div class="template-bar"><label>Шаблон<select class="field" id="template-select"><option value="">Без шаблона</option></select></label><div class="row"><button type="button" class="button" id="template-save">Сохранить как шаблон</button><button type="button" class="button" id="template-delete" hidden>Удалить шаблон</button></div></div>`:''}${customerField}<label>Тема<input class="field" name="title" required minlength="3" maxlength="140" placeholder="Коротко о задаче"></label><div id="kb-suggest-box" class="kb-suggest-box" style="display:none"></div><label>Описание<textarea name="description" data-draft="new-ticket" required minlength="5" maxlength="10000" placeholder="Что нужно сделать? Укажите важные детали."></textarea></label>${assigneeField}${estimateField}<button class="button primary" ${staff&&!state.customers.length?'disabled':''}>Создать заявку</button></form></div><div class="form-help"><span>ПОДСКАЗКА</span><h2>Чтобы быстрее начать</h2>${help.map((item,index)=>`<div class="help-step"><b>${String(index+1).padStart(2,'0')}</b><p>${item}</p></div>`).join('')}</div></div>`);
  document.querySelector('#ticket-form [name="title"]').parentElement.insertAdjacentHTML('beforebegin',`<label>Тип задачи<select class="field" name="service_type">${Object.entries(serviceNames).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label><label id="service-topic-field" hidden>Другая тема<input class="field" name="service_topic" maxlength="80" placeholder="Укажите свою тему" disabled></label><label>Приоритет<select class="field" name="priority"><option value="low">Низкий · плановая задача</option><option value="normal" selected>Обычный</option><option value="high">Высокий · серьёзный сбой</option><option value="urgent">Критический · работа остановлена</option></select></label>`);
  if(dispatcher){
    const details=document.createElement('details');details.className='estimate-inline';details.innerHTML='<summary>Добавить или подключить клиента</summary><div class="new-customer-invitation"></div>';
    document.querySelector('#ticket-form').before(details);
    const host=details.querySelector('.new-customer-invitation');
    mountCustomerInvitation(host,null,access=>{
      const select=document.querySelector('#ticket-form [name="customer_id"]');
      select.innerHTML='<option value="">Выберите заказчика</option>'+state.customers.map(c=>`<option value="${c.id}">${esc(c.name)} · ${esc(c.email)}</option>`).join('');select.value=access.customer_id;
      select.dispatchEvent(new Event('change'));
      document.querySelector('#ticket-form button.primary').disabled=false;
    });
  }
  document.querySelector('#ticket-form [name="service_type"]').onchange=e=>{
    const other=e.target.value==='other';
    const topic=document.querySelector('#ticket-form [name="service_topic"]');
    document.querySelector('#service-topic-field').hidden=!other;
    topic.disabled=!other;topic.required=other;
    topic.setCustomValidity('');
    document.querySelector('#ticket-form [name="description"]').placeholder=serviceHints[e.target.value];
    document.querySelector('.form-help > h2').textContent=serviceNames[e.target.value];
  };
  document.querySelector('#ticket-form [name="service_topic"]').oninput=e=>e.target.setCustomValidity(e.target.value.trim()?'':'Укажите свою тему');
  document.querySelector('#ticket-form [name="service_type"]').dispatchEvent(new Event('change'));
  const titleInput = document.querySelector('#ticket-form [name="title"]');
  const suggestBox = document.querySelector('#kb-suggest-box');
  let suggestTimer = null;
  titleInput?.addEventListener('input', () => {
    clearTimeout(suggestTimer);
    const q = titleInput.value.trim();
    if (q.length < 3) {
      if (suggestBox) { suggestBox.style.display = 'none'; suggestBox.innerHTML = ''; }
      return;
    }
    suggestTimer = setTimeout(async () => {
      try {
        const list = await api(`/kb/suggest?q=${encodeURIComponent(q)}`);
        if (!list || !list.length) {
          if (suggestBox) { suggestBox.style.display = 'none'; suggestBox.innerHTML = ''; }
          return;
        }
        if (suggestBox) {
          suggestBox.innerHTML = `
            <div class="kb-suggest-header">
              <span>Возможно, ответ уже есть в базе знаний:</span>
            </div>
            <div class="kb-suggest-list">
              ${list.map(s => `
                <button type="button" class="kb-suggest-item" data-suggest-id="${s.id}">
                  <strong>${esc(s.title)}</strong>
                  <small>${esc(s.category_name)} · ${esc(s.snippet)}</small>
                </button>
              `).join('')}
            </div>
          `;
          suggestBox.style.display = 'block';
          suggestBox.querySelectorAll('[data-suggest-id]').forEach(btn => {
            btn.onclick = async () => {
              try { await readKbArticle(Number(btn.dataset.suggestId)); }
              catch (err) { showError(err); }
            };
          });
        }
      } catch (e) {
        if (suggestBox) suggestBox.style.display = 'none';
      }
    }, 250);
  });
  document.querySelector('#ticket-form > button.primary').insertAdjacentHTML('beforebegin',`<label id="visibility-field" ${!staff&&!state.organizations.length?'hidden':''}>Кому видна заявка<select class="field" name="visibility"><option value="organization">Всей компании</option><option value="private">Только автору</option></select></label><label>Файлы к заявке<input class="field" name="files" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.doc,.docx,.xls,.xlsx,.csv,.zip"><small>До 10 МБ на файл.<span class="paste-tip"> Скриншот можно вставить в описание через Ctrl + V.</span></small></label><div class="composer-files" id="ticket-draft-files" aria-live="polite"></div>`);
  if(!staff&&state.organizations[0]?.members.some(m=>m.user_id===state.user.id&&m.role==='viewer')){document.querySelector('#visibility-field').hidden=true;document.querySelector('#visibility-field select').value='private';}
  if(staff)document.querySelector('#ticket-form [name="customer_id"]').onchange=e=>{const member=state.organizations.some(o=>o.members.some(m=>m.user_id===Number(e.target.value)));document.querySelector('#visibility-field').hidden=!member;document.querySelector('#visibility-field select').value=member?'organization':'private';};
  document.querySelector('#back').onclick=()=>setView('tickets');
  if(staff)bindTicketTemplates(document.querySelector('#ticket-form'));
  bindTicketDraft(document.querySelector('#ticket-form'));
  { const form = document.querySelector('#ticket-form'); bindFilePicker(form, form.elements.description, form.elements.files, form.querySelector('#ticket-draft-files')); }
  mountAssigneeFilter(document.querySelector('#ticket-form [name="assignee_id"]'),document.querySelector('#ticket-form [name="service_type"]')?.value);
  document.querySelector('#ticket-form').onsubmit=async e=>{e.preventDefault();const files=[...e.target.elements.files.files];const data=Object.fromEntries(new FormData(e.target));data.service_type=ticketServiceType(e.target);delete data.service_topic;delete data.files;if(document.querySelector('#visibility-field').hidden)data.visibility='private';if(staff){data.customer_id=Number(data.customer_id);if(dispatcher)data.assignee_id=data.assignee_id?Number(data.assignee_id):null;const effort=data.effort_hours;delete data.effort_hours;if(effort){if(dispatcher&&!data.assignee_id){showError(new Error('Чтобы сразу отправить оценку, выберите ответственного'));return;}data.effort_minutes=Math.round(Number(effort)*60);data.assessment_minutes=data.assessment_minutes?Number(data.assessment_minutes):null;}else{delete data.assessment_minutes;delete data.estimate_note;}}e.target.querySelector('button.primary').disabled=true;try{const ticket=await api('/tickets',{method:'POST',body:JSON.stringify(data)});clearDraft('new-ticket');clearDraft('ticket-form');const failed=[];for(const file of files){try{await upload(`/tickets/${ticket.id}/attachments`,file);}catch(error){failed.push(file.name);}}await refresh();await openTicket(ticket.id);if(failed.length){state.error=`Заявка создана, но файлы не загрузились: ${failed.join(', ')}. Прикрепите их в карточке.`;render();}}catch(error){showError(error);}};
}
function bindTicketTemplates(form) {
  const select = form.querySelector('#template-select');
  const save = form.querySelector('#template-save');
  const remove = form.querySelector('#template-delete');
  const current = () => (state.templates || []).find(t => t.id === Number(select.value));
  const fill = (selected = '') => {
    select.innerHTML = `<option value="">Без шаблона</option>${(state.templates || []).map(t => `<option value="${t.id}">${esc(t.name)}${t.effort_minutes ? ` · ${hours(t.effort_minutes)}` : ''}</option>`).join('')}`;
    select.value = selected;
    remove.hidden = !select.value;
  };
  const load = async selected => { try { state.templates = await api('/ticket-templates'); fill(selected); } catch (error) { showError(error); } };
  select.onchange = () => {
    remove.hidden = !select.value; remove.textContent = 'Удалить шаблон';
    const t = current();
    if (!t) return;
    form.elements.service_type.value = t.service_type.startsWith('custom:') ? 'other' : t.service_type;
    form.elements.service_topic.value = t.service_type.startsWith('custom:') ? t.service_type.slice(7) : '';
    form.elements.service_type.dispatchEvent(new Event('change'));
    if (t.priority && form.elements.priority) form.elements.priority.value = t.priority;
    form.elements.title.value = t.title;
    form.elements.description.value = t.description;
    form.elements.effort_hours.value = t.effort_minutes ? t.effort_minutes / 60 : '';
    form.elements.estimate_note.value = t.estimate_note || '';
    form.querySelector('.estimate-inline').open = Boolean(t.effort_minutes);
  };
  save.onclick = async () => {
    const title = form.elements.title.value.trim(), description = form.elements.description.value.trim();
      if (form.elements.service_type.value === 'other' && !form.elements.service_topic.value.trim()) { showError(new Error('Укажите свою тему')); form.elements.service_topic.focus(); return; }
    if (title.length < 3 || description.length < 5) { showError(new Error('Заполните тему и описание — из них получится шаблон')); return; }
    const effort = form.elements.effort_hours.value;
    save.disabled = true;
    try {
        const created = await api('/ticket-templates', { method: 'POST', body: JSON.stringify({ name: title.slice(0, 80), title, description, service_type: ticketServiceType(form), effort_minutes: effort ? Math.round(Number(effort) * 60) : null, estimate_note: form.elements.estimate_note.value }) });
      await load(String(created.id));
      toast('Шаблон сохранён — он появится в списке у всей команды');
    } catch (error) { showError(error); } finally { save.disabled = false; }
  };
  remove.onclick = async () => {
    if (remove.textContent !== 'Точно удалить?') { remove.textContent = 'Точно удалить?'; return; }
    try { await api(`/ticket-templates/${select.value}`, { method: 'DELETE' }); remove.textContent = 'Удалить шаблон'; await load(''); toast('Шаблон удалён'); } catch (error) { showError(error); }
  };
  load('');
}

// Store ticket IDs only. Resolve titles against the current account's accessible list.
function ticketIds(key) {
  try {
    const ids = JSON.parse(localStorage.getItem(draftKey(key)) || '[]');
    return Array.isArray(ids) ? ids.filter(Number.isSafeInteger) : [];
  } catch { return []; }
}
function saveTicketIds(key, ids) {
  try { localStorage.setItem(draftKey(key), JSON.stringify(ids)); return true; }
  catch { return false; }
}
function ticketShortcuts() {
  const available = new Map(state.tickets.map(ticket => [ticket.id, ticket]));
  const resolve = key => ticketIds(key).map(id => available.get(id)).filter(Boolean);
  const pinned = resolve('pinned');
  const recent = resolve('recent');
  const drafts = [];
  let newTicket = false;
  try {
    const form = JSON.parse(localStorage.getItem(draftKey('ticket-form')) || '{}');
    newTicket = Boolean(form?.title?.trim() || form?.description?.trim());
    for (const t of state.tickets) {
      if (t.status !== 'closed' && t.can_write !== false && localStorage.getItem(draftKey(`ticket-${t.id}`))?.trim()) drafts.push(t);
    }
  } catch {}
  return {pinned, recent, drafts, newTicket};
}
const ticketSources = {tickets: 'Заявки', dashboard: 'Рабочий стол', queue: 'Очередь SLA',
  decisions: 'Мои решения', notifications: 'Уведомления'};
function ticketSource(id) {
  if (state.view === 'detail') return state.ticketTrail;
  if (state.restoringRoute || !ticketSources[state.view]) return null;
  const selector = state.view === 'tickets' ? '#ticket-list [data-ticket]'
    : state.view === 'queue' ? '.qrow[data-source="ticket"]' : null;
  const ids = selector ? [...document.querySelectorAll(selector)].map(el => Number(el.dataset.ticket || el.dataset.record)) : [];
  return {view: state.view, ids, scroll: window.scrollY, id,
    expanded: [...document.querySelectorAll('.desk-more')].map(el => el.open),
    overview: document.querySelector('.ticket-overview')?.open};
}
function restoreTicketSource(trail) {
  if (!trail || state.view !== trail.view) return;
  document.querySelectorAll('.desk-more').forEach((el, i) => { el.open = !!trail.expanded[i]; });
  const overview = document.querySelector('.ticket-overview');
  if (overview && trail.overview != null) overview.open = trail.overview;
  window.scrollTo({top: trail.scroll, behavior: 'instant'});
  const row = document.querySelector(`#ticket-list [data-ticket="${trail.id}"],.qrow[data-source="ticket"][data-record="${trail.id}"]`);
  if (row) {
    row.focus({preventScroll:true});
    const rect = row.getBoundingClientRect();
    if (rect.top < 65 || rect.bottom > innerHeight - 70) row.scrollIntoView({block:'center',behavior:'instant'});
  }
}
function jumpToReply() {
  document.querySelector('[data-detail-tab="messages"]')?.click();
  const field = document.querySelector('#message-body');
  const messages = document.querySelector('[data-pane="messages"] .messages');
  if (messages) messages.scrollTop = messages.scrollHeight;
  field?.focus({preventScroll:true});
  (field || messages)?.scrollIntoView({block:'center',behavior:'instant'});
}
function jumpToTicketAction(options) {
  if (options.reply || ['answer','reply'].includes(options.kind)) return jumpToReply();
  const selectors = {
    acceptance: '.acceptance-panel', estimate: '.estimate-panel', pm_estimate: '.estimate-panel',
    revision: '.estimate-panel', assign: '#assignee', pm_hours: '.pm-hour-decision-form',
    hours: `[data-hours-approve="${Number(options.ref_id)}"]`
  };
  if (!Object.hasOwn(selectors, options.kind)) return;
  const target = document.querySelector(selectors[options.kind]);
  if (!target) return;
  const panel = target.closest('.hours-request, .assignee-wrap') || target;
  const details = panel.closest('details');
  if (details) details.open = true;
  panel.tabIndex = -1;
  panel.focus({preventScroll:true});
  panel.scrollIntoView({block:panel.offsetHeight > innerHeight - 160 ? 'start' : 'center', behavior:'instant'});
}
const settlementSum = (rows, key) => rows.reduce((a,row) => a+(row[key] || 0),0);
const settlementMoney = (value, currency='₽') => value == null ? '—' : value.toLocaleString('ru-RU')+' '+currency;
function settlementFlag(value, payout=false) {
  return value == null ? 'Не проверено' : value ? (payout?'Выплачено':'Оплачено') : (payout?'Не выплачено':'Не оплачено');
}
function settlementPanel(s) {
  if (!s) return '';
  const lines = s.work;
  const summary = (flag,amount,payout) => {
    const done = lines.filter(w=>w[flag]===1);
    const value = settlementSum(lines,amount);
    const label = lines.length && lines.every(w=>w[flag]===lines[0][flag]) ? settlementFlag(lines[0][flag],payout) : lines.length?'Частично':'—';
    return label+(value?' · '+(payout?settlementMoney(value/100,'$'):settlementMoney(value)):done.length?' · '+hours(settlementSum(done,'minutes')):'');
  };
  return `<section class="panel content settlement-panel">
    <div class="settle-head"><h2>Учёт по заявке</h2><a href="#reconciliation">Сверка</a>
      <button class="button small primary" id="edit-settlement">Изменить статус и расчёты</button></div>
    <dl>${[['Статус',statusNames[s.status]],['Согласовано',s.plan_minutes==null?'—':hours(s.plan_minutes)],['Фактически',lines.length?hours(settlementSum(lines,'minutes')):'—'],
      ['Стоимость',settlementMoney(s.agreed_rub)],['Клиент',summary('client_paid','receipt_rub',false)],['Исполнитель',summary('contractor_paid','payout_cents',true)]]
      .map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${s.preliminary_rub!=null?`<small>Предварительная оценка · ${settlementMoney(s.preliminary_rub)}</small>`:''}
  </section>`;
}
function editSettlement(s, fromRegistry=false, selectedKey=null) {
  const box = document.createElement('dialog');
  box.className='team-dialog settlement-editor';
  box.setAttribute('aria-labelledby','settle-title');
  const hourField = m => m==null?'':Number((m/60).toFixed(4));
  const options = (values, selected) => Object.entries(values).map(([v,label])=>`<option value="${v}" ${v===String(selected??'')?'selected':''}>${esc(label)}</option>`).join('');
  const flags = payout => ({'':settlementFlag(null),0:settlementFlag(0,payout),1:settlementFlag(1,payout)});
  const line = w => `<fieldset class="settle-line" data-key="${esc(w.key)}">
    <legend>${w.source_row ? esc('Строка · '+w.source_row) : 'Новая строка'}</legend>
    <div class="settle-grid">
      <label>Месяц<input type="month" class="field" name="period" required value="${esc(w.period)}"></label>
      <label>Исполнитель<input class="field" name="contractor" required maxlength="180" value="${esc(w.contractor)}"></label>
      <label>Факт, ч<input class="field" name="fact" type="number" step="any" min="0" max="10000" required value="${hourField(w.minutes)}" ${w.allocation?'readonly':''}></label>
    </div>
    <div class="settle-grid pair">
      <label>Оплата клиентом<select class="field" name="client_paid">${options(flags(false),w.client_paid)}</select></label>
      <label>Получено, ₽<input class="field" type="number" min="0" max="100000000" name="receipt" placeholder="Сумма неизвестна" value="${w.receipt_rub??''}"></label>
      <label>Выплата исполнителю<select class="field" name="contractor_paid">${options(flags(true),w.contractor_paid)}</select></label>
      <label>Выплачено, USD<input class="field" type="number" min="0" max="1000000" step="0.01" name="payout" placeholder="Сумма неизвестна" value="${w.payout_cents==null?'':w.payout_cents/100}"></label>
    </div>
    ${w.allocation?'<small class="muted">Минуты закреплены за строкой реестра. Для изменения распределения откройте «Привязка» в сверке.</small>':''}
    ${w.note?`<small class="muted">${esc(w.note)}</small>`:''}
    ${w.key.startsWith('manual-')?'<button class="button small" type="button" data-remove-line>Убрать строку</button>':''}
  </fieldset>`;
  const blank = () => ({key:'manual-'+crypto.randomUUID(),contractor:s.assignee||'Не назначен',period:new Date(Date.now()+10800000).toISOString().slice(0,7),minutes:0});
  const locked = s.act_invoice_id?'disabled':'';
  box.innerHTML=`<form class="team-dialog-form" id="settlement-form">
    <header class="team-dialog-head"><h2 id="settle-title">Статус и расчёты · №${s.ticket_id}</h2></header>
    <div class="team-dialog-body">
      <strong>${esc(s.title)}</strong>
      <div class="settle-grid">
        <label>Статус<select class="field" name="status" ${locked}>${options(statusNames,s.status)}</select></label>
        <label>Согласовано, ч<input type="number" class="field" name="plan" min="0" max="10000" step="any" value="${hourField(s.plan_minutes)}" ${locked}></label>
        <label>Стоимость, ₽<input type="number" class="field" name="price" min="0" max="100000000" value="${s.agreed_rub??''}" ${locked}></label>
      </div>
      <label hidden id="settle-reopen">Причина открытия · видна клиенту<input class="field" name="reason" minlength="3" maxlength="1000"></label>
      <p class="muted">${locked?'Статус, план и цена закреплены актом. ':''}Статус изменится в заявке. Финансовые правки попадут в сверку. Они не проводят платежи, не меняют депозит, утверждённые сметы и журнал времени.</p>
      <div id="settle-lines">${(s.work.length?s.work:[blank()]).map(line).join('')}</div>
      <button type="button" class="button small" id="settle-add">+ Добавить строку работ</button>
    </div>
    <footer><strong id="settle-total" aria-live="polite"></strong><button class="button" type="button" data-cancel>Отмена</button><button class="button primary">Сохранить</button></footer>
    <div hidden role="alert" class="notice"></div>
  </form>`;
  document.body.append(box);
  const form=box.querySelector('form'), f=form.elements, save=form.querySelector('button.primary');
  const lines=box.querySelector('#settle-lines');
  const amount = (el,k=1) => el.value===''?null:Math.round(el.valueAsNumber*k);
  function paint() {
    const reopen=s.status==='closed' && f.status.value!=='closed';
    box.querySelector('#settle-reopen').hidden=!reopen;
    f.reason.required=reopen;
    const total=[...lines.querySelectorAll('[name=fact]')].reduce((n,el)=>n+(amount(el,60)||0),0);
    box.querySelector('#settle-total').textContent='Факт · '+hours(total);
  }
  form.oninput=paint;
  form.onchange=paint;
  box.querySelector('#settle-add').onclick=()=>{
    lines.insertAdjacentHTML('beforeend',line(blank()));
    lines.lastElementChild.querySelector('[name=contractor]').focus();
    paint();
  };
  lines.onclick=e=>{if(e.target.closest('[data-remove-line]')){e.target.closest('fieldset').remove();paint();}};
  const close=()=>box.close();
  box.querySelector('[data-cancel]').onclick=close;
  window.addEventListener('hashchange',close,{once:true});
  box.onclose=()=>{window.removeEventListener('hashchange',close);box.remove();};
  form.onsubmit=async e=>{
    e.preventDefault();
    if(save.disabled)return;
    const rows=[...lines.querySelectorAll('fieldset')].map(el=>{
      const r=el.elements;
      return {key:el.dataset.key,period:r.period.value,contractor:r.contractor.value.trim(),minutes:amount(r.fact,60),
        client_paid:r.client_paid.value===''?null:Number(r.client_paid.value),contractor_paid:r.contractor_paid.value===''?null:Number(r.contractor_paid.value),
        receipt_rub:amount(r.receipt),payout_cents:amount(r.payout,100)};
    }).filter(w=>s.work.some(x=>x.key===w.key)||w.minutes||w.receipt_rub!=null||w.payout_cents!=null||w.client_paid!=null||w.contractor_paid!=null);
    const payload={version:s.version,status:f.status.value,reason:f.reason.value,plan_minutes:amount(f.plan,60),agreed_rub:amount(f.price),work:rows};
    const nav=navigationSnapshot();
    save.disabled=true;
    try {
      await api('/billing/reconciliation/'+s.ticket_id,{method:'PATCH',body:JSON.stringify(payload)});
    } catch(err) {
      const error=box.querySelector('[role=alert]');
      error.hidden=false;error.textContent=err.message;
      save.disabled=false;
      return;
    }
    close();
    try { localStorage.setItem('billing-reconciliation-refresh',String(Date.now())); } catch {}
    if(!isNavigationCurrent(nav))return;
    toast('Заявка и сверка обновлены');
    if(fromRegistry)await renderReconciliation();
    else await reloadAfterDecision(s.ticket_id);
  };
  paint();
  box.showModal();
  if(selectedKey){
    const target=[...lines.children].find(el=>el.dataset.key===selectedKey);
    target?.classList.add('settle-selected');
    target?.scrollIntoView({block:'center'});
  }
}
window.addEventListener('storage',e=>{
  if(e.key==='billing-reconciliation-refresh' && state.view==='reconciliation')renderReconciliation();
});

function editTicket(t) {
  const dialog = document.createElement('dialog');
  dialog.className = 'team-dialog ticket-edit';
  dialog.setAttribute('aria-labelledby','ticket-edit-title');
  const choices = (values,current) => Object.entries(values).map(([v,label]) =>
    `<option value="${v}" ${current===v?'selected':''}>${esc(label)}</option>`).join('');
  const custom = t.service_type?.startsWith('custom:');
  dialog.innerHTML = `<form class="team-dialog-form" id="ticket-edit-form">
    <header class="team-dialog-head"><h2 id="ticket-edit-title">Редактирование заявки №${t.id}</h2></header>
    <div class="team-dialog-body form">
      <label>Название<input class="field" name="title" maxlength="140" minlength="3" required value="${esc(t.title)}"></label>
      <label>Описание<textarea class="field" name="description" rows="7" required minlength="5" maxlength="10000">${esc(t.description)}</textarea></label>
      <label>Тип задачи<select class="field" name="service_type">${choices({...serviceNames,custom:'Свой вариант'},custom?'custom':t.service_type)}</select></label>
      <label id="edit-topic">Свой тип задачи<input class="field" name="topic" maxlength="80" value="${custom?esc(t.service_type.slice(7)):''}"></label>
      <label>Приоритет<select class="field" name="priority" ${t.status==='closed'?'disabled':''}>${choices(priorityNames,t.priority)}</select></label>
      <small class="muted">Название и описание видны клиенту. Изменения не затронут статус, учёт времени и расчёты.</small>
      <div role="alert" class="notice" hidden></div>
    </div>
    <footer><button type="button" class="button" data-cancel>Отмена</button><button class="button primary">Сохранить</button></footer>
  </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form'), fields = form.elements;
  const error = form.querySelector('[role=alert]');
  const save = form.querySelector('.primary');
  const cancel = form.querySelector('[data-cancel]');
  const toggle = () => {
    const visible = fields.service_type.value==='custom';
    form.querySelector('#edit-topic').hidden = !visible;
    fields.topic.required = visible;
  };
  fields.service_type.onchange = toggle;
  toggle();
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (save.disabled) event.preventDefault(); };
  const closeEditor = () => dialog.close();
  window.addEventListener('hashchange', closeEditor, {once:true});
  dialog.onclose = () => {
    window.removeEventListener('hashchange', closeEditor);
    dialog.remove();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (save.disabled) return;
    const payload = {
      title: fields.title.value.trim(), description: fields.description.value.trim(),
      service_type: fields.service_type.value==='custom' ? 'custom:'+fields.topic.value.trim() : fields.service_type.value,
      priority:fields.priority.value, updated_at:t.updated_at
    };
    error.hidden = true;
    save.disabled = cancel.disabled = true;
    const nav = navigationSnapshot();
    try {
      await api('/tickets/'+t.id,{method:'PATCH',body:JSON.stringify(payload)});
    } catch (err) {
      save.disabled = cancel.disabled = false;
      error.hidden = false;
      error.textContent = err.message;
      error.scrollIntoView({block:'nearest'});
      return;
    }
    dialog.close();
    if (!isNavigationCurrent(nav)) return;
    toast('Заявка №'+t.id+' сохранена');
    await reloadAfterDecision(t.id);
  };
  dialog.showModal();
  fields.title.focus();
}

function ticketTools(t, canReply) {
  const ids = state.ticketTrail?.ids || [];
  const index = ids.indexOf(t.id);
  const pinned = ticketIds('pinned').includes(t.id);
  const step = (n, label) => `<button class="button small" aria-label="${label}" title="${label}" data-step-ticket="${ids[index+n] || ''}" ${ids[index+n] ? '' : 'disabled'}>${icon('arrow',16)}</button>`;
  return `<div class="ticket-tools-strip" role="group" aria-label="Действия с заявкой">
    <button class="button small" id="jump-reply">${icon('chat',16)}${canReply ? 'Ответить' : 'Переписка'}</button>
    ${isDispatcher()?'<button type="button" class="button small" id="edit-ticket">Редактировать</button>':''}
    <button class="button small" id="pin-ticket" aria-pressed="${pinned}">${icon('star',16)}<span>${pinned ? 'Закреплено' : 'Закрепить'}</span></button>
    <button class="button small" id="copy-ticket" aria-label="Скопировать ссылку на заявку" title="Скопировать ссылку на заявку">${icon('link',16)}<span>Ссылка</span></button>
    ${index >= 0 && ids.length > 1 ? `<div class="ticket-stepper">${step(-1,'Предыдущая заявка')}<span>${index + 1} из ${ids.length}</span>${step(1,'Следующая заявка')}</div>` : ''}
  </div>`;
}
function bindTicketTools(t) {
  document.querySelector('#edit-settlement')?.addEventListener('click',()=>editSettlement(t.settlement));
  document.querySelector('#edit-ticket')?.addEventListener('click', () => editTicket(t));
  document.querySelector('#jump-reply').onclick = jumpToReply;
  document.querySelector('#pin-ticket').onclick = e => {
    const ids = ticketIds('pinned');
    const pin = !ids.includes(t.id);
    if (!saveTicketIds('pinned', pin ? [t.id, ...ids] : ids.filter(id => id !== t.id)))
      return toast('Браузер не разрешил сохранить закрепление', 'error');
    e.currentTarget.setAttribute('aria-pressed', String(pin));
    e.currentTarget.querySelector('span').textContent = pin ? 'Закреплено' : 'Закрепить';
    toast(pin ? 'Заявка закреплена на рабочем столе' : 'Заявка откреплена');
  };
  document.querySelector('#copy-ticket').onclick = async () => {
    const url = new URL(`/?login=1#ticket/${t.id}`, location.origin).href;
    try { await navigator.clipboard.writeText(url); toast('Ссылка скопирована'); }
    catch { window.prompt('Скопируйте ссылку на заявку', url); }
  };
  document.querySelectorAll('[data-step-ticket]').forEach(button => button.onclick = () => {
    const id = Number(button.dataset.stepTicket);
    if (document.querySelector('#message-form [name=files]')?.files.length &&
        !confirm('При переходе прикреплённые файлы придётся выбрать заново. Перейти к другой заявке?')) return;
    if (id) openTicket(id);
  });
}
async function openTicket(id, options = {}) {
  const trail = ticketSource(id);
  const enteringTicket = state.view !== 'detail' || state.current?.ticket?.id !== id;
  const navigation = beginNavigation();
  if(state.view!=='detail'||state.current?.ticket?.id!==id)delayedLoading(`Заявка №${id}`,'detail');
  try {
    const sameTicket = state.current?.ticket?.id === id;
    const detail = await api(`/tickets/${id}`);
    if (!isNavigationCurrent(navigation)) return;
    const [profile, gitLinks] = await Promise.all([
      state.user.role !== 'customer' && detail.ticket.assignee_id ? api(`/staff/${detail.ticket.assignee_id}/profile`).catch(()=>null) : null,
      api(`/tickets/${id}/git-links`).catch(()=>[])
    ]);
    if (!isNavigationCurrent(navigation)) return;
    state.ticketTrail = trail ? {...trail, id} : null;
    if (enteringTicket) saveTicketIds('recent', [id, ...ticketIds('recent').filter(value => value !== id)].slice(0, 10));
    state.current = { ...detail, assignee_profile: profile };
    if (!sameTicket) state.detailTab = 'messages';
    state.gitLinks = gitLinks;
    state.view = 'detail'; state.error = ''; render();
    if (enteringTicket) window.scrollTo({top:0,behavior:'instant'});
    if (options?.reply || options?.kind) queueMicrotask(() => {
      if (state.view === 'detail' && state.current.ticket.id === id) jumpToTicketAction(options);
    });
  } catch(error) {
    if (!isNavigationCurrent(navigation)) return;
    if (!enteringTicket) return showError(error);
    clearTimeout(loadingTimer);
    state.current = null;
    state.view = 'tickets';
    shell(`Заявка №${Number(id)}`, '', `<section class="panel content"><p role="alert">${esc(error.message)}</p>
      <button class="button" id="ticket-list-return">К заявкам</button>
      <button class="button" id="ticket-retry">Повторить</button></section>`);
    document.querySelector('#ticket-list-return').onclick = () => setView('tickets');
    document.querySelector('#ticket-retry').onclick = () => openTicket(id, options);
  }
}
/* ---------- Переписка: ответы, прочтение, итоги встреч ---------- */
const viewerSide = () => state.user.role === 'customer' ? 'customer' : 'team';
const messageSide = m => m.author_role === 'customer' ? 'customer' : 'team';
const meetingKindNames = { call: 'созвона', meeting: 'встречи', chat: 'переписки', other: 'обсуждения' };
function messageLinks(body) {
  return [...String(body).matchAll(/https?:\/\/[^\s<>"']+/giu)].map(match => {
    let url = match[0].replace(/[.,!?;:]+$/u, '');
    while (/[)\]}]$/u.test(url) && [...url].filter(c => c === url.at(-1)).length > [...url].filter(c => c === ({')':'(',']':'[','}':'{'})[url.at(-1)]).length) url = url.slice(0, -1);
    try { const parsed = new URL(url); return ['http:', 'https:'].includes(parsed.protocol) ? {url, index: match.index} : null; } catch { return null; }
  }).filter(Boolean);
}
function messageBodyHtml(body) {
  // Format legacy invitations too; all other message text remains literal.
  const text = String(body).replace(/(^|\n)Время: (\d{4}-\d\d-\d\dT[^\s]+)/gu, (whole, newline, iso) => {
    const stamp = new Date(iso);
    return Number.isNaN(stamp.getTime()) ? whole : `${newline}Время: ${stamp.toLocaleString('ru-RU', {timeZoneName:'short'})}`;
  });
  let html = '', cursor = 0;
  const links = messageLinks(text);
  for (const {url, index} of links) {
    html += esc(text.slice(cursor, index)) + `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`;
    cursor = index + url.length;
  }
  html += esc(text.slice(cursor));
  if (text.startsWith('Ссылка на встречу «') && links.length) html += `<a class="button small meeting-connect" href="${esc(links[0].url)}" target="_blank" rel="noopener noreferrer">Подключиться к встрече</a>`;
  return html;
}
function messageHtml(m, { header, extra = '', canReply = false }) {
  const side = messageSide(m);
  const quote = m.reply_to_id ? `<button type="button" class="reply-quote" data-jump="${m.reply_to_id}" aria-label="Перейти к исходному сообщению"><strong>${esc(m.reply_author_name || 'Сообщение')}</strong><span>${esc(m.reply_body || 'Сообщение удалено')}</span></button>` : '';
  const reply = canReply ? `<button type="button" class="msg-reply" data-reply="${m.id}" aria-label="Ответить на сообщение ${esc(m.author_name)}">${icon('reply', 14)}<span>Ответить</span></button>` : '';
  const toTask = state.user?.role !== 'customer' ? `<button type="button" class="msg-to-task" data-chat-to-task="${m.id}" title="Создать задачу из этого сообщения">${icon('check', 13)}<span>В задачу</span></button>` : '';
  const status = side === viewerSide() ? '<span class="msg-status" aria-live="off"></span>' : '';
  return `<div class="message ${m.author_id === state.user.id ? 'mine' : ''}" id="msg-${m.id}" data-msg="${m.id}" data-side="${side}"><div class="msg-head"><small>${header}</small><div class="msg-actions-wrap">${toTask}${reply}</div></div>${quote}<div class="msg-body">${messageBodyHtml(m.body)}</div>${extra}<div class="msg-foot">${status}</div></div>`;
}
function summaryCard(s) {
  return `<article class="meeting-card" aria-label="Итоги ${meetingKindNames[s.kind] || 'встречи'}"><div class="meeting-head"><span class="meeting-ico">${icon('users', 16)}</span><div><strong>Итоги ${meetingKindNames[s.kind] || 'встречи'} · ${new Date(s.occurred_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</strong><small>${esc(s.author_name)}</small></div></div><span class="eyebrow">О чём договорились</span><p>${esc(s.client_summary)}</p>${s.client_next_steps ? `<span class="eyebrow">Что дальше</span><p>${esc(s.client_next_steps)}</p>` : ''}</article>`;
}
function timeline(messages, summaries, renderMessage, attachments = []) {
  return [...messages.map(m => ({ at: m.created_at, kind: 'message', item: m })), ...(summaries || []).map(s => ({ at: s.shared_at, kind: 'summary', item: s })), ...attachments.map(file => ({ at: file.created_at, kind: 'attachment', item: file }))]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map(entry => {
      if (entry.kind === 'summary') return { at: entry.at, html: summaryCard(entry.item) };
      if (entry.kind === 'attachment') {
        const file = entry.item;
        const name = file.author_name || (file.author_id === state.user.id ? state.user.name : 'Вложение');
        return { at: entry.at, html: `<div class="message ${file.author_id === state.user.id ? 'mine' : ''}"><div class="msg-head"><small>${esc(name)} · ${date(file.created_at)}</small></div>${attachmentLink(file)}</div>` };
      }
      return { at: entry.at, html: renderMessage(entry.item) };
    });
}
function paintReadTicks(readState) {
  if (!readState) return;
  const side = viewerSide();
  const otherRead = side === 'customer' ? readState.team_read_id : readState.customer_read_id;
  const who = side === 'customer' ? 'командой' : state.view === 'chat' && state.currentChat?.chat.organization_id ? 'участником компании' : 'заказчиком';
  document.querySelectorAll(`.message[data-side="${side}"] .msg-status`).forEach(el => {
    const read = Number(el.closest('.message').dataset.msg) <= (otherRead || 0);
    el.className = `msg-status ${read ? 'read' : ''}`;
    el.innerHTML = `${icon(read ? 'checks' : 'check', 14)}<span>${read ? `Прочитано ${who}` : 'Отправлено'}</span>`;
  });
}
function replyBar(kind, record) {
  const r = state.replyTo;
  if (!r || r.kind !== kind || r.record !== record) return '<div class="reply-bar" id="reply-bar" hidden></div>';
  return `<div class="reply-bar" id="reply-bar">${icon('reply', 15)}<div><strong>Ответ ${esc(r.author)}</strong><span>${esc(r.body.slice(0, 160))}</span></div><button type="button" class="icon-btn" id="cancel-reply" aria-label="Отменить ответ">×</button></div>`;
}
function bindConversation(kind, record, messages, readState) {
  paintReadTicks(readState);
  document.querySelectorAll('[data-jump]').forEach(el => el.onclick = () => {
    const target = document.querySelector(`#msg-${el.dataset.jump}`);
    if (!target) return toast('Исходное сообщение не найдено', 'error');
    target.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
    target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash');
  });
  document.querySelectorAll('[data-reply]').forEach(el => el.onclick = () => {
    const m = messages.find(x => x.id === Number(el.dataset.reply));
    if (!m) return;
    state.replyTo = { kind, record, id: m.id, author: m.author_name, body: m.body };
    const bar = document.querySelector('#reply-bar');
    if (bar) { bar.outerHTML = replyBar(kind, record); bindReplyCancel(kind, record); }
    document.querySelector(kind === 'ticket' ? '#message-body' : '#chat-body')?.focus();
  });
  document.querySelectorAll('[data-chat-to-task]').forEach(el => el.onclick = () => {
    const m = messages.find(x => x.id === Number(el.dataset.chatToTask));
    if (!m) return;
    const ticketId = kind === 'ticket' ? record : (state.current?.ticket?.id || null);
    const customerId = state.currentChat?.chat?.customer_id || state.current?.ticket?.customer_id || null;
    const title = m.body.slice(0, 80).replace(/\n.*/s, '');
    TasksUI.quickCreate({
      title: title || 'Задача из переписки',
      description: m.body,
      ticket_id: ticketId,
      customer_id: customerId
    });
  });
  bindReplyCancel(kind, record);
  markRead(kind, record, messages);
}
function bindReplyCancel(kind, record) {
  document.querySelector('#cancel-reply')?.addEventListener('click', () => { state.replyTo = null; document.querySelector('#reply-bar').outerHTML = replyBar(kind, record); });
}
const replyToId = (kind, record) => state.replyTo?.kind === kind && state.replyTo.record === record ? state.replyTo.id : null;
state.readSent = {};
async function markRead(kind, record, messages) {
  const top = messages.reduce((max, m) => Math.max(max, m.id), 0);
  const key = `${kind}-${record}`;
  if (document.visibilityState !== 'visible' || (state.readSent[key] || 0) >= top && state.readSent[key] !== undefined) return;
  state.readSent[key] = top;
  try {
    const reads = await api(`/${kind === 'ticket' ? 'tickets' : 'chats'}/${record}/read`, { method: 'POST', body: JSON.stringify({}) });
    const current = kind === 'ticket' ? state.current : state.currentChat;
    if ((kind === 'ticket' ? current?.ticket.id : current?.chat.id) === record) current.read_state = reads;
    loadNotifications().catch(() => {});
  } catch {}
}
function intakeNext(t){
  const i=t.intake, pm=i.managers.join(', ')||'Руководитель проекта', worker=t.assignee_name||'Исполнитель';
  if(t.declined)return ['Отказ от заявки','Работа отменена'];
  if(t.status==='closed')return ['Заявка закрыта','Работа завершена'];
  if(t.support?.hold && t.status!=='done')return ['Согласовать перенос или доплату',pm];
  if(t.support?.emergency && t.status==='new')return ['Начать диагностику по пакету',worker];
  if(t.status==='done')return ['Приёмка','Ожидаем решение клиента','acceptance'];
  if(t.estimate_state==='pending_pm')return ['Проверить оценку и подготовить предложение',pm,'pm_estimate'];
  if(t.estimate_state==='pending')return ['Предложение на согласовании','Ожидаем решение клиента','estimate'];
  if(['revision_requested','pm_revision_requested'].includes(t.estimate_state))return ['Доработать оценку',worker,'estimate'];
  if(t.estimate_state==='rejected')return ['Уточнить причину отказа и дальнейшие действия',pm,'estimate'];
  if(t.status==='waiting')return ['Ждём ответа заказчика',pm];
  if(t.status==='working'||t.estimate_state==='approved'||t.approved_minutes){
    if(!t.assignee_id)return ['Назначить исполнителя',pm,'assign'];
    return [t.status==='working'?'Выполнить работу и учесть время':'Передать согласованную заявку в работу',worker];
  }
  if(i.plan==='later')return ['Отложено · вернуться к планированию',pm];
  if(!i.outcome.trim())return ['Уточнить ожидаемый результат',pm];
  if(i.plan==='unknown')return ['Согласовать приоритет и план месяца',pm];
  if(i.inputs==='waiting')return ['Запросить недостающие данные или доступы',pm];
  if(i.inputs!=='ready')return ['Проверить постановку и доступы',t.assignee_name||pm];
  if(!t.assignee_id)return ['Назначить исполнителя для оценки',pm,'assign'];
  return ['Оценить трудозатраты и сроки',worker,'estimate'];
}

function intakePanel(t){
  const i=t.intake, [step,owner,jump]=intakeNext(t);
  const readonly=!i.lead&&!t.can_write;
  const select=(name,label,options,locked)=>`<label>${label}<select name="${name}" class="field" ${locked?'disabled':''}>
    ${Object.entries(options).map(([v,text])=>`<option value="${v}" ${i[name]===v?'selected':''}>${text}</option>`).join('')}</select></label>`;
  return `<section class="panel content intake" id="ticket-intake">
    <div class="intake-head"><div><small class="muted">Маршрут заявки · ${esc(owner)}</small><strong>${esc(step)}</strong></div>
    ${jump&&(jump!=='assign'||isDispatcher())?`<button class="button small" data-jump="${jump}">${jump==='assign'?'К назначению':jump==='acceptance'?'К приёмке':'К оценке'}</button>`:''}</div>
    <details><summary>Регистрация и технический разбор · ${esc(i.month)}</summary>
    <form class="form"><small class="muted">Видно только команде. Здесь можно зафиксировать итоги встречи. Статус и согласования заявки сохраняются отдельно.</small>
      <div class="intake-grid">
      ${select('source','Источник',{unknown:'Не указан',desk:'Биллинг',telegram:'Telegram',max:'MAX',bitrix:'Bitrix24',meeting:'Установочная встреча',other:'Другой канал'},!i.lead)}
      ${select('plan','Решение по плану',{unknown:'На согласовании',current:'В плане на '+i.month,later:'Перенесено'},!i.lead)}
      ${select('inputs','Данные и доступы',{unknown:'Нужно проверить',ready:'Всё необходимое есть',waiting:'Нужно запросить'},readonly)}
      </div>
      <label>Ожидаемый результат<textarea class="field" rows="2" name="outcome" maxlength="1500" ${i.lead?'':'readonly'}>${esc(i.outcome)}</textarea></label>
      <label>Технический разбор и недостающие данные<textarea class="field" rows="2" name="note" maxlength="1500" placeholder="Укажите, какие права нужны. Пароли здесь не храните." ${readonly?'readonly':''}>${esc(i.note)}</textarea></label>
      ${i.lead?`<label>Номер сделки Bitrix24 за ${esc(i.month)}<input class="field" name="deal" inputmode="numeric" pattern="[1-9][0-9]{0,17}" value="${esc(i.deal)}" placeholder="Не указан"></label><small class="muted">Общий для заявок этого клиента за месяц регистрации. Сделку в Bitrix24 создайте отдельно.</small>`:''}
      <div class="delivery-tools">${readonly?'':'<button class="button primary small">Сохранить разбор</button>'}<span role="status">${i.updated_by?esc(i.updated_by)+' · '+date(i.updated_at):''}</span></div>
    </form></details></section>`;
}
function bindIntake(t){
  const panel=document.querySelector('#ticket-intake');
  if(!panel)return;
  const form=panel.querySelector('form'), button=form.querySelector('button'), f=form.elements;
  panel.querySelector('[data-jump]')?.addEventListener('click',e=>jumpToTicketAction({kind:e.currentTarget.dataset.jump}));
  form.onsubmit=async e=>{
    e.preventDefault();
    if(!button||button.disabled)return;
    const data={version:t.intake.version};
    for(const k of ['source','plan','inputs','note','outcome','deal'])if(f.namedItem(k))data[k]=f.namedItem(k).value;
    if(t.intake.deal&&data.deal!==t.intake.deal&&!confirm('Изменить номер сделки у всех заявок этого клиента за '+t.intake.month+'?'))return;
    const controls=form.querySelectorAll('input:not(:disabled),textarea:not(:disabled),select:not(:disabled),button');
    controls.forEach(el=>el.disabled=true);
    try{
      const updated=await api('/tickets/'+t.id+'/intake',{method:'PUT',body:JSON.stringify(data)});
      if(!panel.isConnected)return;
      t.intake=updated;
      panel.outerHTML=intakePanel(t);
      bindIntake(t);
      document.querySelector('#ticket-intake details').open=true;
      toast('Разбор сохранён');
    }catch(error){form.querySelector('[role=status]').textContent=error.message;}
    finally{controls.forEach(el=>el.disabled=false);}
  };
}

function ticketProgress(ticket, estimates) {
  if (ticket.declined) return `<div class="notice">Заказчик отказался от заявки — работа не выполнялась.</div>`;
  const estimate = estimates[0];
  const step = ticket.status === 'closed' ? 4 : ticket.status === 'done' ? 4 : ['working', 'waiting'].includes(ticket.status) ? 3 : ['approved','pending'].includes(estimate?.state) ? 2 : estimate ? 1 : 0;
  const steps = ['Создана', 'Оценка', 'Согласование', 'В работе', 'Приёмка'];
  return `<section class="ticket-progress" aria-label="Этапы заявки"><p class="current-stage">Этап ${step+1} из ${steps.length}: <strong>${ticket.status==='closed'?'Работа завершена':steps[step]}</strong></p><ol>${steps.map((label, index) => `<li class="${index < step ? 'passed' : index === step ? 'current' : ''}" ${index === step ? 'aria-current="step"' : ''}><span class="step-dot">${index < step ? '✓' : index + 1}</span><span class="step-label">${label}</span></li>`).join('')}</ol></section>`;
}
function renderCsat(t, staff) {
  if (!['done', 'closed'].includes(t.status) || t.declined) return '';
  if (!staff && !t.rating && t.status !== 'closed') return '';
  if (!staff && !t.rating && !(t.can_rate ?? (t.customer_id === state.user.id))) return '';
  if (!staff) {
    if (t.rating) {
      return `<div class="csat-box"><div class="csat-title">Ваша оценка работы</div><div class="csat-stars">${[1,2,3,4,5].map(s=>`<span class="csat-star active">${s<=t.rating?'★':'☆'}</span>`).join('')}</div>${t.rating_comment?`<p style="margin:6px 0;font-size:13px">«${esc(t.rating_comment)}»</p>`:''}<div class="csat-result">✓ Спасибо за вашу оценку!</div></div>`;
    }
    return `<div class="csat-box" id="csat-form-wrap"><div class="csat-title">Оцените качество решения задачи</div><div class="csat-subtitle">Поставьте оценку от 1 до 5 звёзд</div><div class="csat-stars" id="csat-star-picker">${[1,2,3,4,5].map(s=>`<button type="button" class="csat-star" data-val="${s}" aria-label="${s} из 5" aria-pressed="false">★</button>`).join('')}</div><textarea class="csat-comment" id="csat-comment" placeholder="Что вам понравилось или что улучшить? (необязательно)" maxlength="2000"></textarea><div><button class="button primary" id="csat-submit" disabled>Отправить оценку</button></div></div>`;
  }
  if (t.rating) {
    return `<section class="panel content" style="margin-top:18px"><div class="row"><h2>Оценка заказчика</h2><span class="csat-result">★ ${t.rating} из 5</span></div>${t.rating_comment?`<p style="margin:8px 0 4px;font-size:13.5px">«${esc(t.rating_comment)}»</p>`:''}<small class="muted">Оценено ${date(t.rated_at)}</small></section>`;
  }
  return '';
}

function attachCsatHandlers(t) {
  let selectedStar = 0;
  const picker = document.querySelector('#csat-star-picker');
  if (!picker) return;
  const stars = picker.querySelectorAll('.csat-star');
  stars.forEach(star => {
    star.onmouseenter = () => {
      const val = Number(star.dataset.val);
      stars.forEach(s => s.classList.toggle('active', Number(s.dataset.val) <= val));
    };
    star.onclick = () => {
      selectedStar = Number(star.dataset.val);
      document.querySelector('#csat-submit').disabled = false;
      stars.forEach(s => s.setAttribute('aria-pressed', String(s === star)));
      stars.forEach(s => s.classList.toggle('active', Number(s.dataset.val) <= selectedStar));
    };
  });
  picker.onmouseleave = () => {
    stars.forEach(s => s.classList.toggle('active', Number(s.dataset.val) <= selectedStar));
  };
  document.querySelector('#csat-submit')?.addEventListener('click', async () => {
    if (!selectedStar) return;
    const comment = document.querySelector('#csat-comment')?.value || '';
    document.querySelector('#csat-submit').disabled = true;
    try {
      await api(`/tickets/${t.id}/rate`, {
        method: 'POST',
        body: JSON.stringify({ rating: selectedStar, comment })
      });
      await refresh();
      await openTicket(t.id);
    } catch(err) {
      showError(err);
      const submit = document.querySelector('#csat-submit');
      if (submit) submit.disabled = false;
    }
  });
}

async function loadInternalNotes(ticketId) {
  if (state.user.role === 'customer') return;
  try {
    const account = state.user.id;
    const notes = await api(`/tickets/${ticketId}/internal-notes`);
    if (state.user?.id !== account || state.current?.ticket.id !== ticketId || !document.querySelector('#internal-notes-container')) return;
    const old = document.querySelector('#internal-note-body');
    const focused = old && old === document.activeElement;
    const pos = old?.selectionStart;
    state.internalNotes = notes;
    renderInternalNotes(ticketId);
    const list = document.querySelector('.internal-notes-list');
    if (list) list.scrollTop = list.scrollHeight;
    if (focused) {
      const field = document.querySelector('#internal-note-body');
      field?.focus({preventScroll:true});
      field?.setSelectionRange(pos,pos);
    }
  } catch(e) {
    if (state.current?.ticket.id === ticketId && state.view==='ticket-chat') showError(e);
  }
}

function renderInternalNotes(ticketId) {
  const container = document.querySelector('#internal-notes-container');
  if (!container) return;
  const notes = state.internalNotes || [];
  container.innerHTML = `
    <section class="internal-notes-panel">
      <div class="internal-notes-header">
        <div class="internal-notes-title">
          <span>Заметки команды</span>
          <span class="internal-notes-badge">${notes.length}</span>
        </div>
        <small class="muted">Видны только сотрудникам</small>
      </div>
      <div class="internal-notes-notice">
        <span>Закрытый служебный блок: заказчик не видит эту переписку.</span>
      </div>
      <div class="internal-notes-list">
        ${notes.map(n => `
          <div class="internal-note-item">
            <div class="internal-note-meta">
              <strong>${esc(n.author_name)} (${n.author_role === 'admin' ? 'Администратор' : 'Сотрудник'})</strong>
              <span>${date(n.created_at)}</span>
            </div>
            <div>${esc(n.body)}</div>
          </div>
        `).join('') || '<div class="muted" style="font-size:12.5px;padding:4px 0">Здесь можно обсудить ход работ с коллегами.</div>'}
      </div>
      ${state.current.ticket.can_write === false ? '<p class="muted">Только чтение</p>' : `<form class="internal-note-form"  id="internal-note-form">
        <textarea id="internal-note-body" data-draft="note-${ticketId}" name="body" required placeholder="Добавить внутреннюю заметку… @Имя — уведомить коллегу" maxlength="5000"></textarea>
        <button class="button">Добавить заметку</button>
      </form>`}
    </section>
  `;
  bindDrafts(container);
  container.querySelector('#internal-note-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = new FormData(e.target).get('body');
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      await api(`/tickets/${ticketId}/internal-notes`, {
        method: 'POST',
        body: JSON.stringify({ body })
      });
      clearDraft(`note-${ticketId}`);
      await loadInternalNotes(ticketId);
      if (state.view === 'ticket-chat') updateInboxSoon();
    } catch(err) {
      btn.disabled = false;
      showError(err);
    }
  });
}

async function renderCannedTrigger() {
  const composer = document.querySelector('#message-form');
  if (!composer) return;
  if (!state.cannedResponses.length) {
    try {
      state.cannedResponses = await api('/canned-responses');
    } catch(e) {}
  }
  const buttonWrap = document.createElement('div');
  buttonWrap.className = 'canned-wrap';
  buttonWrap.innerHTML = `
    <button type="button" class="button small canned-btn" id="canned-toggle">Быстрые ответы</button>
    <div class="canned-menu" id="canned-menu" hidden>
      ${renderCannedMenuItems()}
    </div>
  `;
  (composer.querySelector('.composer-bar')||composer).prepend(buttonWrap);
  const toggle = buttonWrap.querySelector('#canned-toggle');
  const menu = buttonWrap.querySelector('#canned-menu');
  toggle.onclick = (e) => {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
  };
  document.addEventListener('click', () => { if (menu) menu.hidden = true; });
  menu.onclick = (e) => e.stopPropagation();
  menu.querySelectorAll('[data-canned-body]').forEach(item => {
    item.onclick = () => {
      const textarea = composer.querySelector('textarea');
      if (textarea) {
        textarea.value = (textarea.value ? textarea.value + '\n\n' : '') + item.dataset.cannedBody;
        textarea.focus();
      }
      menu.hidden = true;
    };
  });
}

function renderCannedMenuItems() {
  const groups = {};
  for (const c of state.cannedResponses) {
    groups[c.category] = groups[c.category] || [];
    groups[c.category].push(c);
  }
  return Object.entries(groups).map(([cat, list]) => `
    <div class="canned-category">${esc(cat)}</div>
    ${list.map(item => `
      <button type="button" class="canned-item" data-canned-body="${esc(item.body)}">
        <strong>${esc(item.title)}</strong>
        <small>${esc(item.body)}</small>
      </button>
    `).join('')}
  `).join('');
}

function ticketChatComposer(t, viewer, staff) {
  return viewer ? '<div class="content muted">Переписка доступна только для чтения.</div>' : t.status !== 'closed' ? `<form class="composer" id="message-form">${replyBar('ticket', t.id)}<label class="visually-hidden" for="message-body">Сообщение</label><textarea id="message-body" data-draft="ticket-${t.id}" name="body" required maxlength="10000" placeholder="${staff ? 'Напишите сообщение заказчику…' : 'Напишите сообщение команде…'}"></textarea><div class="composer-files" id="message-files" aria-live="polite"></div><div class="composer-bar"><label class="upload-label">${icon('paperclip', 15)}Файлы<input name="files" type="file" multiple accept="${ALLOWED_FILES.join(',')}"></label><span class="composer-hint">Ctrl + Enter — отправить</span><button class="button primary">Отправить</button></div></form>` : '<div class="content muted">Заявка закрыта. Переписка доступна для чтения.</div>';
}
async function finishInboxSend(form, kind, id) {
  if (!form.isConnected) return;
  form.elements.body.value = '';
  delete form.dataset.requestId;
  state.replyTo = null;
  const bar = form.querySelector('#reply-bar');
  if (bar) bar.outerHTML = replyBar(kind, id);
  const button = form.querySelector('button.primary');
  if (button.dataset.idleLabel) button.textContent = button.dataset.idleLabel;
  delete button.dataset.idleLabel;
  delete button.dataset.submitBusy;
  button.disabled = false;
  button.removeAttribute('aria-busy');
  form.removeAttribute('aria-busy');
  updateInboxSoon();
  await refreshConversation(kind, id);
  if (!form.isConnected) return;
  const box = document.querySelector(kind === 'chat' ? '#chat-messages' : '#ticket-chat-messages');
  if (box) box.scrollTop = box.scrollHeight;
}
function bindTicketChatComposer(t, reload) {
  bindCtrlEnter('#message-form');
  const messageForm = document.querySelector('#message-form');
  if (messageForm) bindFilePicker(messageForm, messageForm.elements.body, messageForm.elements.files, messageForm.querySelector('#message-files'), document.querySelector('.conversation'));
  messageForm?.addEventListener('submit', async e => {
    e.preventDefault(); const form = e.target;
    const account = state.user.id;
    if (!form.elements.body.value.trim() && !form.elements.files.files.length) return showError(new Error('Введите сообщение или прикрепите файл'));
    const button = form.querySelector('button.primary'); button.disabled = true;
    try {
      // Remove each successful upload from the queue so a retry cannot duplicate it.
      for (const file of [...form.elements.files.files]) {
        await upload(`/tickets/${t.id}/attachments`, file);
        form.querySelector('[data-remove-file="0"]').click();
      }
      const body = form.elements.body.value.trim();
      if (body) await api(`/tickets/${t.id}/messages`, { method: 'POST', body: JSON.stringify({ body, request_id: form.dataset.requestId ||= crypto.randomUUID(), reply_to_id: replyToId('ticket', t.id) }) });
      if (state.user?.id !== account) return;
      clearDraft(`ticket-${t.id}`);
      if (!form.isConnected) return;
      if (state.view === 'ticket-chat') return await finishInboxSend(form, 'ticket', t.id);
      state.replyTo = null; state.justSent = true; await refresh(); await reload();
    } catch (error) { showError(error); } finally { button.disabled = false; }
  });
}

function renderDetail() {
  const { ticket: t, messages, events, estimates = [] } = state.current;
  const staff = state.user.role !== 'customer';
  const dispatcher = isDispatcher();
  const viewer = (staff && t.can_write === false) || !staff && t.visibility === 'organization' && state.organizations.some(o => o.id === t.organization_id && o.members.some(m => m.user_id === state.user.id && m.role === 'viewer'));
  const canStatus = staff && t.status !== 'closed' && (state.user.role === 'admin' || t.assignee_id === state.user.id);
  const hasApprovedEstimate = estimates.some(e => e.state === 'approved');
  const late = ticketSla(t).filter(s => s.tone === 'late' && !(s.label === 'Оценка' && (hasApprovedEstimate || ['working', 'done', 'closed'].includes(t.status))) && t.status !== 'closed');
  const prioBadge = `<span class="badge priority-${esc(t.priority || 'normal')}">${esc(priorityNames[t.priority] || 'Обычный')}</span>`;
  const badges = `<span class="badge ${esc(t.status)}">${statusNames[t.status]}</span>${prioBadge}${late.map(s => `<span class="sla late">${icon('clock', 13)}${s.label} ${s.label === 'Ответ' ? 'просрочен' : 'просрочена'} на ${formatDuration(-s.diff)}</span>`).join('')}<span class="badge">${esc(serviceLabel(t.service_type))}</span>`;
  const lead = [`№${t.id}`, staff ? (t.customer_company || t.customer_name) : '', `создана ${date(t.created_at)}`, t.organization_id ? (t.visibility === 'organization' ? 'видна всей компании' : 'личная заявка') : ''].filter(Boolean).map(esc).join(' · ');
  const canClaim = isDispatcher() && t.assignee_id !== state.user.id && !['done', 'closed'].includes(t.status);
  const claimBtn = canClaim ? `<button type="button" class="button small btn-claim-ticket" data-claim-ticket="${t.id}" title="Взять заявку себе">${icon('user', 13)} Взять себе</button>` : '';
  const assignee = dispatcher ? `<div class="assignee-wrap"><select id="assignee" aria-label="Ответственный"><option value="">Без ответственного</option>${state.staff.map(x => `<option value="${x.id}">${esc(staffLabel(x))}</option>`).join('')}</select>${claimBtn}</div>` : `<div class="assignee-wrap"><span class="meta-person">${t.assignee_id ? avatarOf(t.assignee_id, t.assignee_name) : ''}${esc(t.assignee_name || 'Не назначен')}</span>${claimBtn}</div>`;
  const canReply = !viewer && t.status !== 'closed';
  const chatEntries = timeline(messages, state.current.meeting_summaries, m => messageHtml(m, { header: `${esc(m.author_name)} · ${date(m.created_at)}`, canReply }), state.current.attachments || []);
  const chat = chatEntries.map(x => x.html).join('') || `<div class="empty">${canReply ? 'Сообщений пока нет. Напишите первое сообщение.' : 'Сообщений пока нет. Здесь появится история переписки.'}</div>`;
    const eventText = e => e.kind==='support' ? (e.new_value==='separate'?'выбрана отдельная оплата':'работа включена в пакет Интегратора') : e.kind==='edited' ? 'изменены поля «'+e.new_value.split(',').map(key=>({title:'Название',description:'Описание',service_type:'Тип задачи'})[key]).join('», «')+'»' : e.kind==='priority'?'приоритет изменён на «'+(priorityNames[e.new_value]||e.new_value)+'»':e.kind==='service_budget'?(state.user.role==='customer'?'условия сопровождения обновлены':'лимит сопровождения изменён: '+(e.new_value==='unlimited'?'без ограничения':hours(Number(e.new_value)))):e.kind==='owner_help'?'отправлен запрос менеджеру на восстановление владельца':e.kind === 'reopen' ? 'заявка возвращена в работу: ' + esc(e.new_value) : e.kind === 'admin_status_correction' ? 'статус исправлен администратором на «' + esc(statusNames[e.new_value] || e.new_value) + '»' : e.kind === 'participants' ? 'состав участников заявки изменён' : e.kind === 'status' ? 'статус изменён на «' + esc(statusNames[e.new_value] || e.new_value) + '»' : e.kind === 'acceptance' ? (e.new_value === 'accepted' ? 'работа принята' : 'работа возвращена на доработку') : e.kind === 'decline' ? 'заказчик отказался от заявки' : e.kind === 'merged' ? `заявка объединена с №${esc(e.new_value)}` : e.kind === 'merged_from' ? `присоединена заявка №${esc(e.new_value)}` : 'ответственный изменён';
  const history = events.map(e => `<li><div>${esc(e.actor_name)}: ${eventText(e)}<small>${date(e.created_at)}</small></div></li>`).join('');
  const person = state.current.assignee_profile;
  if (!staff && state.detailTab === 'notes') state.detailTab = 'messages';
  const tab = state.detailTab || 'messages';
  const tabButton = (id, label, count, ic = '') => `<button type="button" role="tab" class="tab ${tab === id ? 'active' : ''}" aria-selected="${tab === id}" data-detail-tab="${id}">${ic}${label}${count !== undefined ? ` <i>${count}</i>` : ''}</button>`;
  const composer = ticketChatComposer(t, viewer, staff);
  const priorityControl = staff ? `<select id="ticket-priority" class="field compact" aria-label="Приоритет">${Object.entries(priorityNames).map(([k,v])=>`<option value="${k}" ${(t.priority||'normal')===k?'selected':''}>${v}</option>`).join('')}</select>` : `<span class="badge priority-${esc(t.priority || 'normal')}">${esc(priorityNames[t.priority] || 'Обычный')}</span>`;
  const participants = state.current.participants || [];
  const participantRoles = {executor:'Исполнитель', reviewer:'Проверяющий', observer:'Наблюдатель'};
  const participantsList = participants.length ? `<div class="ticket-participants">
    <span class="eyebrow">Участники команды (${participants.length})</span>
    ${participants.map(p=>`<div class="ticket-member">${avatar(p,'small')}
      <div><strong>${esc(p.name)}</strong><small>${esc(participantRoles[p.participation] || p.job_title || 'Специалист')}</small></div>
    </div>`).join('')}</div>` : '';
  const meta = `<dl class="meta"><dt>Заказчик</dt><dd>${esc(t.customer_name)}${staff && t.customer_company ? `<small>${esc(t.customer_company)}</small>` : ''}</dd><dt>Ответственный</dt><dd>${staff ? assignee : (t.assignee_name ? `<span class="meta-person">${avatarOf(t.assignee_id, t.assignee_name)}${esc(t.assignee_name)}</span>` : '<span class="muted">Назначается поддержкой</span>')}</dd><dt>Приоритет</dt><dd>${priorityControl}</dd><dt>Тип задачи</dt><dd>${esc(serviceLabel(t.service_type))}</dd>${t.organization_id ? `<dt>Видимость</dt><dd>${t.visibility === 'organization' ? 'Вся компания' : 'Личная заявка'}</dd>` : ''}<dt>Создана</dt><dd>${date(t.created_at)}</dd>${t.created_by_name ? `<dt>Создал</dt><dd>${esc(t.created_by_name)}</dd>` : ''}</dl>`;
  const personCard = person ? `<section class="panel content assigned-person"><div class="person-heading">${avatar(person)}<div><span class="eyebrow">${staff ? 'Ответственный' : 'Ваш специалист по заявке'}</span><h2>${esc(person.name)}</h2><p>${esc([(person.function_names||[teamRoleNames[person.team_role]]).filter(Boolean).join(", "),person.job_title].filter(Boolean).join(' · ') || 'Специалист команды')}</p></div></div>${person.bio ? `<p class="person-bio">${esc(person.bio)}</p>` : ''}${participantsList}</section>` : (participants.length ? `<section class="panel content assigned-person">${participantsList}</section>` : '');
  const body = `${ticketProgress(t, estimates)}<div class="detail-grid"><div>${staff&&t.intake?intakePanel(t):''}${staff ? '' : clientEta(t)}${t.next_step ? `<div class="next-step"><span>Следующий шаг</span><strong>${esc(t.next_step)}</strong></div>` : ''}<section class="panel content"><h2>Описание задачи</h2><p class="description">${esc(t.description)}</p>${state.current.linked_chat ? `<button class="button linked-chat" id="linked-chat">${icon('chat', 16)}Обсуждение в общем чате</button>` : ''}</section><section class="panel conversation"><div class="tabs" role="tablist" aria-label="Обсуждение заявки">${tabButton('messages', 'Переписка', chatEntries.length)}${staff ? tabButton('notes', 'Заметки команды', undefined, icon('lock', 14)) : ''}${tabButton('history', 'История', events.length)}</div><div class="tab-pane" data-pane="messages" ${tab !== 'messages' ? 'hidden' : ''}><div class="messages">${chat}</div>${composer}</div>${staff ? `<div class="tab-pane" data-pane="notes" ${tab !== 'notes' ? 'hidden' : ''}><div id="internal-notes-container"></div></div>` : ''}<div class="tab-pane" data-pane="history" ${tab !== 'history' ? 'hidden' : ''}>${history ? `<ol class="events">${history}</ol>` : '<div class="empty">В истории пока нет событий.</div>'}</div></section>${renderCsat(t, staff)}</div><div><section class="panel content"><h2>Детали</h2>${meta}</section>${personCard}</div></div>`;
  const topClaimAction = canClaim ? `<button type="button" class="button primary btn-claim-ticket" data-claim-ticket="${t.id}">${icon('user', 14)}<span>Взять себе</span></button>` : '';
  shell(t.title, topClaimAction, ticketTools(t, canReply) + settlementPanel(t.settlement) + body, { crumbs: `<button class="crumb-link" id="back">← ${ticketSources[state.ticketTrail?.view] || 'Заявки'}</button><span aria-hidden="true">/</span><span class="ticket-crumb-title">№${t.id} · ${esc(t.title)}</span>`, badges, lead });
  document.querySelectorAll('[data-claim-ticket]').forEach(btn => {
    btn.onclick = () => claimTicket(Number(btn.dataset.claimTicket));
  });
  bindIntake(t);
  renderEstimate(t, estimates, staff);
  renderAcceptance(t, staff);
  renderOperations();
  if (t.support) SupportUI.ticket(t, staff);
  renderTicketActions(t, estimates, canStatus);
  const descriptionPanel = document.querySelector('.description').parentElement;
  const ticketFiles = state.current.attachments || [];
  descriptionPanel.insertAdjacentHTML('beforeend', `<div class="description-files">${ticketFiles.map(attachmentLink).join('')}</div>${canReply ? `<label class="upload-label">${icon('paperclip', 15)}Прикрепить файлы к описанию<input id="description-files" type="file" multiple accept="${ALLOWED_FILES.join(',')}"></label><small class="muted description-file-hint">Выберите файл на устройстве.<span class="paste-tip"> Можно перетащить файл или вставить скриншот через Ctrl + V.</span></small>` : ''}`);
  if (canReply) {
    const addDescriptionFiles = async files => {
      const input = document.querySelector('#description-files'); input.disabled = true;
      let uploaded = false;
      try { for (const file of files) { await upload(`/tickets/${t.id}/attachments`, file); uploaded = true; } await openTicket(t.id); }
      catch (error) { if (uploaded) await openTicket(t.id); showError(error); }
      finally { input.disabled = false; }
    };
    descriptionPanel.tabIndex = 0;
    descriptionPanel.addEventListener('paste', e => { const files = [...(e.clipboardData?.files || [])]; if (files.length) { e.preventDefault(); const ok = checkFiles(files); if (ok.length) addDescriptionFiles(ok); } });
    document.querySelector('#description-files').addEventListener('change', e => { const files = checkFiles([...e.target.files]); if (files.length) addDescriptionFiles(files); });
    bindDropzone(descriptionPanel, 'Отпустите, чтобы прикрепить к описанию', addDescriptionFiles);
  }
  foldTicketContext();
  if(t.visibility==='organization'&&t.has_available_owner===false){
    document.querySelector('.detail-grid>div:first-child').insertAdjacentHTML('afterbegin',`<section class="notice" role="status"><p>У компании нет владельца с действующим доступом. Согласование общих работ недоступно.</p>${dispatcher?'<button class="button" id="resolve-owner">Назначить владельца или восстановить доступ</button>':'<p>Менеджер поможет назначить владельца или восстановить его доступ.</p><button class="button" id="request-owner-help">Попросить менеджера восстановить согласование</button>'}</section>`);
    document.querySelector('#request-owner-help')?.addEventListener('click',async e=>{e.target.disabled=true;try{const result=await api(`/tickets/${t.id}/owner-help`,{method:'POST'});toast(result.message);e.target.textContent='Запрос передан менеджеру';}catch(error){showError(error);}});
    document.querySelector('#resolve-owner')?.addEventListener('click',()=>{setView('organizations');document.querySelector(`[data-org-card="${t.organization_id}"]`)?.scrollIntoView({block:'start'});});
  }
  if (dispatcher && t.status === 'closed') {
    document.querySelector('.detail-grid>div:last-child').insertAdjacentHTML('beforeend', `<section class="panel content"><h2>Вернуть заявку в работу</h2><p class="muted">Предыдущая приёмка останется в истории. Результат понадобится принять повторно.</p><form class="form" id="reopen-form"><label>Причина<textarea name="reason" required minlength="3" maxlength="2000"></textarea></label><button class="button">Вернуть в работу</button></form></section>`);
    document.querySelector('#reopen-form').onsubmit = async e => { e.preventDefault(); const button=e.target.querySelector('button');button.disabled=true;try{await api(`/tickets/${t.id}/reopen`,{method:'POST',body:JSON.stringify({reason:e.target.elements.reason.value})});toast('Заявка возвращена в работу');await refresh();await openTicket(t.id);}catch(error){toast(error.message,'error');button.disabled=false;} };
  }
  const duplicates = dispatcher && t.status !== 'closed' ? state.tickets.filter(x => x.id !== t.id && x.status !== 'closed' && (x.customer_id === t.customer_id || (t.organization_id && x.organization_id === t.organization_id))) : [];
  if (duplicates.length) {
    document.querySelector('.detail-grid>div:last-child').insertAdjacentHTML('beforeend', `<section class="panel content"><h2>Это дубль?</h2><p class="muted">Переписка, файлы и заметки перейдут в выбранную заявку, эта закроется. Клиент получит уведомление.</p><form class="form" id="merge-form"><label>Объединить с заявкой<select class="field" name="target" required><option value="">Выберите заявку</option>${duplicates.map(x => `<option value="${x.id}">№${x.id} · ${esc(x.title)}</option>`).join('')}</select></label><small class="muted" id="merge-preview" hidden></small><button class="button" disabled>Объединить</button></form></section>`);
    const merge = document.querySelector('#merge-form');
    merge.elements.target.onchange = () => {
      const field = merge.elements.target;
      const button = merge.querySelector('button');
      const preview = merge.querySelector('#merge-preview');
      preview.hidden = !field.value;
      preview.textContent = field.selectedOptions[0].textContent;
      button.disabled = !field.value;
      delete button.dataset.confirm;
      button.classList.remove('primary');
      button.textContent = 'Объединить';
    };
    merge.onsubmit = async e => {
      e.preventDefault(); const button = e.target.querySelector('button'); const target = Number(e.target.elements.target.value);
      if (button.dataset.confirm !== '1') { button.dataset.confirm = '1'; button.textContent = `Подтвердить: перенести в №${target}`; button.classList.add('primary'); return; }
      button.disabled = true;
      try { await api(`/tickets/${t.id}/merge`, { method: 'POST', body: JSON.stringify({ target_id: target }) }); toast(`Заявка №${t.id} объединена с №${target}`); await refresh(); await openTicket(target); }
      catch (error) { showError(error); button.disabled = false; }
    };
  }
  if(staff&&t.can_write!==false&&state.teamWorkspace?.my_permissions.includes('tasks')){document.querySelector('.detail-grid>div:last-child').insertAdjacentHTML('beforeend',`<section class="panel content"><h2>Работа по заявке</h2><button class="button" id="ticket-create-task">Создать связанную задачу</button></section>`);document.querySelector('#ticket-create-task').onclick=()=>TasksUI.quickCreate({title:t.title,description:t.description.slice(0,5000),customer_id:t.customer_id,customer_name:t.customer_name,ticket_id:t.id,owner_id:state.user.id});}
  document.querySelector('#linked-chat')?.addEventListener('click', () => openChat(state.current.linked_chat.chat_id));
  bindTicketTools(t);
  document.querySelector('#back').onclick = () => {
    const source = state.ticketTrail?.view || 'tickets';
    if (source === 'dashboard') openDashboard();
    else setView(source);
  };
  if (dispatcher) {document.querySelector('#assignee').value = t.assignee_id || '';mountAssigneeFilter(document.querySelector('#assignee'),t.service_type);}
  document.querySelectorAll('[data-detail-tab]').forEach(button => button.onclick = () => { state.detailTab = button.dataset.detailTab; document.querySelectorAll('[data-detail-tab]').forEach(x => { const on = x === button; x.classList.toggle('active', on); x.setAttribute('aria-selected', String(on)); }); document.querySelectorAll('.tab-pane').forEach(pane => pane.hidden = pane.dataset.pane !== state.detailTab); });
  const box = document.querySelector('.tab-pane[data-pane="messages"] .messages');
  if (box) box.scrollTop = box.scrollHeight;
  popLastMessage(box);
  document.querySelector('#assignee')?.addEventListener('change', async e => { try { await api(`/tickets/${t.id}/assignee`, { method: 'PATCH', body: JSON.stringify({ assignee_id: e.target.value ? Number(e.target.value) : null }) }); toast('Ответственный обновлён'); await refresh(); await openTicket(t.id); } catch (error) { showError(error); } });
  document.querySelector('#ticket-priority')?.addEventListener('change', async e => { try { await api(`/tickets/${t.id}/priority`, { method: 'PATCH', body: JSON.stringify({ priority: e.target.value }) }); toast('Приоритет обновлён'); await refresh(); await openTicket(t.id); } catch (error) { showError(error); } });
  bindTicketChatComposer(t, () => openTicket(t.id));
  if (staff) {
    loadInternalNotes(t.id);
    if (t.status !== 'closed') renderCannedTrigger();
  }

  attachCsatHandlers(t);
  bindConversation('ticket', t.id, messages, state.current.read_state);
  bindWorkspaceTabs();
}
function renderTicketActions(t, estimates, canStatus) {
  if (state.user.role === 'customer' || t.status === 'closed') return;
  const approved = estimates[0]?.state === 'approved' || t.support?.emergency;
  const assigned = t.assignee_id === state.user.id;
  const active = ['working', 'waiting'].includes(t.status);
  const button = (status, label, primary = false) => `<button type="button" class="button ${primary ? 'primary' : ''}" data-ticket-status="${status}">${label}</button>`;
  let hint = 'Сначала подготовьте оценку и получите одобрение заказчика. Затем можно начать работу.';
  let actions = '';
  if (t.status === 'new' && approved) {
    hint = 'Оценка согласована. Начните работу, затем внесите фактическое время и передайте результат на проверку.';
    if (t.support?.emergency) hint = 'Начните диагностику в пределах остатка пакета. Подтвердите приём заявки в переписке.';
    if (canStatus) actions = button('working', 'Начать работу', true);
  } else if (active) {
    hint = t.pending_hour_request ? 'Дождитесь согласования дополнительных часов. После этого можно передать результат на проверку.' : 'Работа выполнена? Внесите фактическое время, затем отправьте результат на проверку. Заказчик примет работу и закроет заявку.';
    if (t.support && t.status==='working' && !t.work_started_at && canStatus)
      actions += button('working','Зафиксировать начало работ', true);
    if (assigned && approved) actions += '<button type="button" class="button" id="go-to-time">Внести фактическое время</button>';
    if (canStatus) {
      if (approved && !t.pending_hour_request) actions += button('done', 'Отправить на проверку', true);
      actions += t.status === 'waiting' ? button('working', 'Продолжить работу') : button('waiting', 'Ждать ответа заказчика');
    }
  } else if (t.status === 'done') {
    hint = 'Результат отправлен на проверку. Заказчик примет работу и закроет заявку или вернёт её на доработку.';
    if (canStatus) actions = button('working', 'Продолжить доработку');
  }
  if (t.support && canStatus && t.status==='new' && !t.sla_wait_since) actions += button('waiting','Ждать данных заказчика');
  if (t.support && t.status==='waiting' && !approved) {
    hint = 'Ждём ответа заказчика. После его сообщения отсчёт продолжится.';
    actions = canStatus ? button('new','Возобновить разбор') : '';
  }
  if (!canStatus && !assigned) hint += ' Статусом и фактическим временем управляет ответственный сотрудник.';
  document.querySelector('.ticket-progress')?.insertAdjacentHTML('beforeend', `<div class="form"><p>${hint}</p>${actions ? `<div class="row" style="flex-wrap:wrap;gap:8px">${actions}</div>` : ''}</div>`);
  const focusTime = () => {
    if (state.view==='ticket-chat') {
      const entry=document.querySelector('#space-work');
      if (!entry) return showInboxPane('approvals');
      entry.open=true;
    }
    document.querySelector('#actual-work')?.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
    document.querySelector('#time-entry-form [name="hours"]')?.focus({ preventScroll: true });
  };
  document.querySelector('#go-to-time')?.addEventListener('click', focusTime);
  document.querySelectorAll('[data-ticket-status]').forEach(button => button.onclick = async () => {
    const status = button.dataset.ticketStatus;
    if (status === 'done' && !t.actual_minutes) {
      toast('Перед отправкой на проверку внесите фактически потраченное время.', 'error');
      focusTime();
      return;
    }
    button.disabled = true;
    try {
      await api(`/tickets/${t.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      toast(status === 'done' ? 'Результат отправлен заказчику на проверку' : `Статус изменён: ${statusNames[status]}`);
      document.querySelector('.chat-context-dialog')?.close();
      await reloadAfterDecision(t.id);
    } catch (error) { showError(error); button.disabled = false; }
  });
}
function foldTicketContext(){
  document.querySelectorAll('.detail-grid section.panel').forEach(panel=>{
    const title=panel.querySelector('h2');if(!title||!['Сроки SLA','Файлы','Детали'].includes(title.textContent))return;
    const details=document.createElement('details');details.className='ticket-context';
    const summary=document.createElement('summary');summary.textContent=title.textContent;
    const body=document.createElement('div');body.className='ticket-context-body';title.remove();
    while(panel.firstChild)body.append(panel.firstChild);
    details.append(summary,body);panel.append(details);
    if (details.querySelector('#assignee') && !state.current.ticket.assignee_id && state.current.ticket.status !== 'closed') details.open = true;
  });
}
function renderAcceptance(t, staff) {
  if (staff || t.status !== 'done') return;
  const host = document.querySelector('.detail-grid>div:first-child');
  if (!t.can_decide) {
    host.insertAdjacentHTML('afterbegin', `<section class="panel content acceptance-panel"><h2>Работа на проверке</h2><p class="muted">Принять общую работу или вернуть её на доработку может владелец компании.</p></section>`);
    return;
  }
  host.querySelector('.next-step')?.remove();
  host.insertAdjacentHTML('afterbegin', `<section class="panel content acceptance-panel needs-action"><div class="eyebrow">Ваше действие</div><h2>Работа готова — проверьте результат</h2><p>Если всё в порядке, примите работу, и заявка закроется. Если что-то нужно поправить, верните её с комментарием: команда продолжит работу.</p><div class="row acceptance-actions"><button class="button primary" id="accept-work">${icon('check', 16)}Принять работу</button><button class="button" id="return-work">Вернуть на доработку</button></div><form class="form" id="return-form" hidden><label>Что нужно доработать<textarea name="comment" data-draft="return-${t.id}" required minlength="3" maxlength="3000" placeholder="Например: заказы с сайта не попадают в CRM"></textarea></label><div class="row"><button class="button primary">Вернуть на доработку</button><button type="button" class="button" id="cancel-return">Отмена</button></div></form></section>`);
  bindDrafts(host);
  const send = async (data, message) => {
    try { await api(`/tickets/${t.id}/acceptance`, { method: 'POST', body: JSON.stringify(data) }); clearDraft(`return-${t.id}`); toast(message); await reloadAfterDecision(t.id); }
    catch (error) { showError(error); }
  };
  document.querySelector('#accept-work').onclick = e => { e.currentTarget.disabled = true; send({ action: 'accept' }, 'Работа принята, заявка закрыта'); };
  document.querySelector('#return-work').onclick = () => { const form = document.querySelector('#return-form'); form.hidden = false; form.elements.comment.focus(); };
  document.querySelector('#cancel-return').onclick = () => { document.querySelector('#return-form').hidden = true; };
  document.querySelector('#return-form').onsubmit = e => { e.preventDefault(); e.target.querySelector('button.primary').disabled = true; send({ action: 'return', comment: e.target.elements.comment.value }, 'Заявка возвращена на доработку'); };
}
function pmOfferAmounts(performerHours, pmHours, rate, custom) {
  const calculated = Math.round((performerHours + pmHours) * rate);
  const manual = custom !== '' && custom !== null && custom !== undefined;
  const final = manual ? Number(custom) : calculated;
  return {calculated, final, difference: final - calculated, manual};
}
function renderEstimate(ticket, estimates, staff) {
  const latest = estimates[0];
  const isPm = isDispatcher();
  const legacy = latest && latest.effort_minutes === null && !latest.amount_rub;
  const canCreate = !ticket.support?.emergency && staff && (ticket.assignee_id === state.user.id || isPm) && ticket.status !== 'closed' && (!latest || legacy || ['rejected', 'revision_requested', 'pm_revision_requested'].includes(latest.state));
  const canDecide = !staff && ticket.can_decide && latest?.state === 'pending' && ticket.status !== 'closed';
  const isPmReview = (isPm || ticket.can_review_estimate) && latest?.state === 'pending_pm' && ticket.status !== 'closed';

  const history = staff ? estimates.map(e => {
    const perfH = hours(e.performer_effort_minutes || e.effort_minutes || 0);
    const pmH = e.pm_effort_minutes ? ` + PM: ${hours(e.pm_effort_minutes)}` : '';
    const sumRub = e.amount_rub ? ` · ${e.amount_rub.toLocaleString('ru-RU')} ₽` : '';
    return `<div class="estimate-version">
      <div class="row">
        <strong>Версия ${e.version} · Исполнитель: ${perfH}${pmH}${sumRub}</strong>
        <span class="badge">${estimateNames[e.state] || 'Требуется новая оценка'}</span>
      </div>
      <div class="muted">Оценил ${esc(e.author_name)} · ${date(e.created_at)} · на оценку: ${e.assessment_minutes || 0} мин.</div>
      ${e.note ? `<p><strong>Внутренняя заметка:</strong> ${esc(e.note)}</p>` : ''}
      ${e.client_note ? `<p><strong>Пояснение клиенту:</strong> ${esc(e.client_note)}</p>` : ''}
      ${e.customer_comment ? `<p><strong>${e.state === 'pm_revision_requested' ? 'Комментарий PM' : 'Комментарий заказчика'}:</strong> ${esc(e.customer_comment)}</p>` : ''}
      ${e.proposed_amount_rub ? `<p><strong>Предложение заказчика:</strong> ${e.proposed_amount_rub.toLocaleString('ru-RU')} ₽</p>` : ''}
    </div>`;
  }).join('') : estimates.map(e => `
    <div class="estimate-version">
      <div class="row">
        <strong>Версия ${e.version} · ${ticket.support_kind ? 'Из пакета' : `${(e.amount_rub || 0).toLocaleString('ru-RU')} ₽`}</strong>
        <span class="badge">${estimateNames[e.state] || e.state}</span>
      </div>
      <div class="muted">Оценка подготовлена · ${date(e.created_at)}</div>
      ${e.note ? `<p>${esc(e.note)}</p>` : ''}
      ${e.customer_comment ? `<p>Ваш комментарий: ${esc(e.customer_comment)}</p>` : ''}
      ${e.proposed_amount_rub ? `<p>Желаемый бюджет: ${e.proposed_amount_rub.toLocaleString('ru-RU')} ₽</p>` : ''}
    </div>
  `).join('');

  const rateRub = ticket.hourly_rate_rub || 3000;
  const perfHours = ((latest?.performer_effort_minutes || latest?.effort_minutes || 0) / 60);
  const pmReviewCard = isPmReview ? `
    <div class="pm-review-card" style="border: 2px solid var(--accent); border-radius: var(--radius); padding: 16px; margin: 16px 0; background: var(--surface-secondary);">
      <div class="eyebrow" style="color:var(--accent-ink);margin-bottom:6px">Проверка руководителем проектов (PM)</div>
      <h3 style="margin-top:0">Выставление оценки клиенту</h3>
      <p>Оценка исполнителя: <strong>${perfHours} ч</strong> ${ticket.support_kind ? 'из пакета Интегратора' : `(${Math.round(perfHours * rateRub).toLocaleString('ru-RU')} ₽ по ставке ${rateRub.toLocaleString('ru-RU')} ₽/ч)`}</p>
      <form class="form" id="pm-review-form">
        <div class="duration-inputs" ${ticket.support_kind?'hidden':''}>
          <label>Часы PM / QA / риски
            <input class="field" type="number" id="pm-hours-input" name="pm_hours" min="0" max="500" step="0.25" value="0">
          </label>
          <label>Сумма клиенту, ₽ (ручная корректировка)
            <input class="field" type="number" id="pm-custom-amount" name="custom_amount_rub" min="0" max="100000000" step="1" placeholder="Автоматический расчёт">
          </label>
        </div>
        <p class="muted" id="pm-calc-preview" ${ticket.support_kind?'hidden':''}>Итого клиенту: <strong>${Math.round(perfHours * rateRub).toLocaleString('ru-RU')} ₽</strong> (${perfHours} ч × ${rateRub.toLocaleString('ru-RU')} ₽/ч)</p>
        <label>Пояснение для клиента ${ticket.support_kind?'(добавим объём из пакета)':'(клиент не видит часы и ставку)'}
            <textarea class="field" name="client_note" maxlength="3000" placeholder="Что входит в стоимость работы">${esc(latest?.client_note || '')}</textarea>
        </label>
          ${latest?.note ? '<button type="button" class="button small" id="pm-copy-note">Скопировать внутреннюю заметку для редактирования</button><p class="muted">Проверьте текст перед отправкой: внутренняя заметка не публикуется автоматически.</p>' : ''}
          <section class="notice" aria-label="Предпросмотр предложения клиенту"><strong>Клиент увидит</strong><p id="pm-client-price"></p><p id="pm-client-note" style="white-space:pre-wrap;overflow-wrap:anywhere"></p></section>
        <div class="row">
          <button class="button primary" id="pm-send-estimate">Отправить клиенту на согласование</button>
          <button type="button" class="button" id="pm-reject-estimate">Вернуть исполнителю</button>
        </div>
      </form>
      <form class="form" id="pm-reject-form" hidden style="margin-top:12px; border-top: 1px solid var(--line); padding-top: 12px;">
        <label>Причина возврата на доработку
          <textarea class="field" name="reject_comment" required maxlength="3000" placeholder="Укажите, что нужно пересмотреть в оценке"></textarea>
        </label>
        <div class="row">
          <button class="button primary">Вернуть на доработку</button>
          <button type="button" class="button" id="pm-cancel-reject">Отмена</button>
        </div>
      </form>
    </div>
  ` : '';

  const pendingPmNotice = (staff && !isPmReview && latest?.state === 'pending_pm') ? `
    <div class="notice">Оценка (${hours(latest.performer_effort_minutes || latest.effort_minutes)}) передана на проверку руководителю проектов (PM). Клиент пока её не видит.</div>
  ` : '';
  const pmRevisionNotice = (staff && latest?.state === 'pm_revision_requested') ? `
    <div class="notice warning">PM запросил пересмотр оценки: ${esc(latest.customer_comment || '')}. ${canCreate ? 'Внесите скорректированную оценку.' : 'Ожидаем новую оценку исполнителя.'}</div>
  ` : '';

  const create = canCreate ? `
    <form class="form" id="estimate-form">
      <label>Плановые трудозатраты исполнителя, часов
        <input class="field" name="effort_hours" type="number" min="0.25" max="1666" step="0.25" required>
      </label>
      <label>Потрачено на оценку, минут
        <input class="field" name="minutes" type="number" min="1" max="100000" step="1" required>
      </label>
      <label>Пояснение к оценке
        <textarea name="note" maxlength="3000" placeholder="Что входит в работу"></textarea>
      </label>
      <button class="button primary">${isPm ? 'Создать оценку' : 'Отправить на проверку PM'}</button>
    </form>
  ` : '';

  const decide = canDecide ? `
    <div class="estimate-customer-offer" style="margin: 16px 0; padding: 16px; background: var(--surface-secondary); border-radius: var(--radius); border-left: 4px solid var(--accent);">
      <div style="font-size: 24px; font-weight: 700; color: var(--accent-ink);">${ticket.support_kind ? 'Из пакета без доплаты' : `${(latest.amount_rub || 0).toLocaleString('ru-RU')} ₽`}</div>
      ${latest.note ? `<p style="margin: 8px 0 0; color: var(--ink);">${esc(latest.note)}</p>` : ''}
    </div>
    <div class="row estimate-actions">
      <button class="button primary" id="approve-estimate">${ticket.support_kind ? 'Согласовать часы' : 'Согласовать стоимость'}</button>
      <button class="button" id="revise-estimate">Запросить корректировку</button>
      <button class="button" id="reject-estimate">Отклонить оценку</button>
    </div>
    <form class="form" id="revision-form" hidden>
      <label ${ticket.support_kind?'hidden':''}>Желаемый бюджет, ₽ (необязательно)
        <input class="field" name="proposed_amount" type="number" min="0" step="500" placeholder="Например: 15000">
      </label>
      <label>Что скорректировать
        <textarea name="comment" required maxlength="3000" placeholder="Напишите ваши пожелания"></textarea>
      </label>
      <div class="row">
        <button class="button primary">Запросить корректировку</button>
        <button type="button" class="button" id="cancel-revision">Отмена</button>
      </div>
    </form>
  ` : '';

  const estimateMoney = !ticket.support_kind && staff && latest && billingOn() ? `
    <p class="notice">Тариф клиента: <strong>${rateRub.toLocaleString('ru-RU')} ₽/ч</strong>. Согласованная сумма: <strong>${(latest.amount_rub || 0).toLocaleString('ru-RU')} ₽</strong>.</p>
  ` : '';

  const decline = !staff && ticket.can_decline ? `<div class="decline-box"><p class="muted">Эту заявку создала команда. Если задача не нужна, откажитесь — заявка закроется без работы и оплаты.</p><button type="button" class="button" id="decline-ticket">Отменить задачу</button><form class="form" id="decline-form" hidden><label>Почему не нужна (необязательно)<textarea name="comment" maxlength="3000" placeholder="Например: уже решили своими силами"></textarea></label><div class="row"><button class="button primary">Отказаться от заявки</button><button type="button" class="button" id="cancel-decline">Отмена</button></div></form></div>` : '';

  const title = ticket.support_kind ? 'Работа по пакету' : staff ? 'Оценка трудозатрат и стоимости' : 'Стоимость работ';
  const needsAction = canCreate || canDecide || isPmReview;
  const noEstimateText = ticket.support?.emergency ? 'Аварийные работы в пределах пакета можно начать сразу.' : ticket.support_kind ? 'Объём работ нужно согласовать до начала.' : staff ? 'Оценка ещё не подготовлена.' : 'Команда готовит расчёт стоимости.';

  document.querySelector('.detail-grid>div:first-child>.panel.content').insertAdjacentHTML('afterend', `
    <section class="panel content estimate-panel ${needsAction ? 'needs-action' : ''}">
      ${needsAction ? '<div class="eyebrow" style="color:var(--accent-ink);margin-bottom:6px">Ваше действие</div>' : ''}
      <h2>${title}</h2>
      ${legacy ? '<div class="notice">Старая оценка была указана в деньгах. Нужна новая оценка в часах.</div>' : ''}
      ${pendingPmNotice}
      ${pmRevisionNotice}
      ${pmReviewCard}
      ${latest ? (ticket.support_kind && canDecide && estimates.length === 1 ? '' : history) : `<p class="muted">${noEstimateText}</p>`}
      ${estimateMoney}
      ${create}
      ${decide}
      ${decline}
    </section>
  `);

  document.querySelector('#decline-ticket')?.addEventListener('click', () => {
    const form = document.querySelector('#decline-form');
    form.hidden = false;
    document.querySelector('#decline-ticket').hidden = true;
    form.elements.comment.focus();
  });
  document.querySelector('#cancel-decline')?.addEventListener('click', () => {
    document.querySelector('#decline-form').hidden = true;
    document.querySelector('#decline-ticket').hidden = false;
  });
  document.querySelector('#decline-form')?.addEventListener('submit', e => {
    e.preventDefault();
    e.target.querySelector('button.primary').disabled = true;
    update(`/tickets/${ticket.id}/decline`, { comment: e.target.elements.comment.value }, 'Заявка закрыта — команда получила уведомление');
  });

  const update = async (path, data, message) => {
    try {
      await api(path, { method: 'POST', body: JSON.stringify(data) });
      if (message) toast(message);
      await reloadAfterDecision(ticket.id);
    } catch (error) {
      showError(error);
    }
  };

  const updatePmPreview = () => {
    const pmH = Number(document.querySelector('#pm-hours-input')?.value || 0);
    const customAmt = document.querySelector('#pm-custom-amount')?.value;
    const totalH = perfHours + pmH;
    const offer = pmOfferAmounts(perfHours, pmH, rateRub, customAmt);
    const prev = document.querySelector('#pm-calc-preview');
    const rub = n => n.toLocaleString('ru-RU') + ' ₽';
    if (prev) prev.innerHTML = `Расчётная стоимость: ${rub(offer.calculated)} (${totalH} ч × ${rateRub.toLocaleString('ru-RU')} ₽/ч).<br>${offer.manual ? `Ручная цена: <strong>${rub(offer.final)}</strong>. Отклонение: ${offer.difference > 0 ? '+' : ''}${rub(offer.difference)}.` : `Итого клиенту: <strong>${rub(offer.final)}</strong>.`}`;
    const price = document.querySelector('#pm-client-price');
    const note = document.querySelector('#pm-client-note');
    if (price) price.textContent = ticket.support_kind ? `До ${Math.ceil(perfHours*4)*15} мин из пакета, без доплаты` : rub(offer.final);
    if (note) note.textContent = document.querySelector('#pm-review-form [name="client_note"]')?.value || 'Пояснение пока не заполнено';
  };
  document.querySelector('#pm-hours-input')?.addEventListener('input', updatePmPreview);
  document.querySelector('#pm-custom-amount')?.addEventListener('input', updatePmPreview);
  document.querySelector('#pm-review-form [name="client_note"]')?.addEventListener('input', updatePmPreview);
  document.querySelector('#pm-copy-note')?.addEventListener('click', () => {
    const field = document.querySelector('#pm-review-form [name="client_note"]');
    if (field.value && !confirm('Заменить подготовленное пояснение внутренней заметкой?')) return;
    field.value = latest.note; field.focus(); updatePmPreview();
  });
  updatePmPreview();

  document.querySelector('#pm-review-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const data = new FormData(e.target);
    const pmHours = Number(data.get('pm_hours') || 0);
    const custom = data.get('custom_amount_rub');
    update(`/tickets/${ticket.id}/estimates/${latest.id}/pm-review`, {
      action: 'send_to_customer',
      pm_effort_minutes: Math.round(pmHours * 60),
      custom_amount_rub: custom ? Number(custom) : null,
      client_note: data.get('client_note') || ''
    }, 'Оценка выставлена заказчику');
  });

  document.querySelector('#pm-reject-estimate')?.addEventListener('click', () => {
    const form = document.querySelector('#pm-reject-form');
    form.hidden = false;
    document.querySelector('#pm-review-form').hidden = true;
    form.elements.reject_comment.focus();
  });
  document.querySelector('#pm-cancel-reject')?.addEventListener('click', () => {
    document.querySelector('#pm-reject-form').hidden = true;
    document.querySelector('#pm-review-form').hidden = false;
    document.querySelector('#pm-reject-estimate').focus();
  });
  document.querySelector('#pm-reject-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const data = new FormData(e.target);
    update(`/tickets/${ticket.id}/estimates/${latest.id}/pm-review`, {
      action: 'reject_to_performer',
      comment: data.get('reject_comment') || ''
    }, 'Оценка возвращена исполнителю');
  });

  document.querySelector('#estimate-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const data = new FormData(e.target);
    update(`/tickets/${ticket.id}/estimates`, {
      effort_minutes: Math.round(Number(data.get('effort_hours')) * 60),
      assessment_minutes: Number(data.get('minutes')),
      note: data.get('note')
    }, isPm ? 'Оценка создана' : 'Оценка отправлена на проверку PM');
  });

  document.querySelector('#approve-estimate')?.addEventListener('click', () => {
    update(`/tickets/${ticket.id}/estimates/decision`, {
      estimate_id: latest.id,
      action: 'approve'
    }, ticket.support_kind ? 'Часы согласованы — команда приступает к работе' : 'Стоимость согласована — команда приступает к работе');
  });

  document.querySelector('#reject-estimate')?.addEventListener('click', () => {
    update(`/tickets/${ticket.id}/estimates/decision`, {
      estimate_id: latest.id,
      action: 'reject'
    }, 'Оценка отклонена');
  });

  document.querySelector('#revise-estimate')?.addEventListener('click', () => {
    const form = document.querySelector('#revision-form');
    form.hidden = false;
    form.elements.comment.focus();
  });
  document.querySelector('#cancel-revision')?.addEventListener('click', () => {
    document.querySelector('#revision-form').hidden = true;
  });
  document.querySelector('#revision-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const data = new FormData(e.target);
    const propAmt = data.get('proposed_amount');
    update(`/tickets/${ticket.id}/estimates/decision`, {
      estimate_id: latest.id,
      action: 'request_revision',
      comment: data.get('comment'),
      proposed_amount_rub: propAmt ? Number(propAmt) : null
    }, 'Запрос на корректировку отправлен');
  });
}

function bindHourDecisions(t, submit) {
  document.querySelectorAll('.pm-hour-decision-form').forEach(form => {
    const reqId = form.dataset.requestId;
    const billCheck = form.querySelector('.bill-customer-check');
    const billFields = form.querySelector('.bill-customer-fields');
    billCheck?.addEventListener('change', () => {
      if (billFields) billFields.hidden = !billCheck.checked;
    });
    form.onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(form);
      const appH = Number(fd.get('approved_hours') || 0);
      const isBilled = billCheck?.checked || false;
      const customAmt = fd.get('custom_amount_rub');
      submit(`/tickets/${t.id}/hour-requests/${reqId}/pm-decision`, {
        action: 'approve',
        approved_performer_minutes: Math.round(appH * 60),
        bill_customer: isBilled,
        customer_minutes: isBilled ? Math.round(appH * 60) : 0,
        custom_amount_rub: (isBilled && customAmt) ? Number(customAmt) : null,
        client_explanation: isBilled ? (fd.get('client_explanation') || '') : ''
      });
    };
  });

  document.querySelectorAll('[data-pm-hour-reject]').forEach(btn => {
    btn.onclick = () => submit(`/tickets/${t.id}/hour-requests/${btn.dataset.pmHourReject}/pm-decision`, { action: 'reject' });
  });

  document.querySelectorAll('[data-hours-approve],[data-hours-reject]').forEach(button => button.onclick = () => submit(`/tickets/${t.id}/hour-requests/${button.dataset.hoursApprove || button.dataset.hoursReject}/decision`, { action: button.dataset.hoursApprove ? 'approve' : 'reject' }));
}
function workEntryForms(t,assigned,remaining) {
  const logForm = assigned && ['working', 'waiting', 'done'].includes(t.status) && (t.approved_minutes || t.support?.emergency) && !(t.support_kind && t.status === 'waiting') ? `<form class="form" id="time-entry-form"><label>Дата работы<input class="field" type="date" name="work_date" value="${new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10)}" max="${new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10)}" required></label><small>Часы поступят администратору на подтверждение для выплаты.</small><div><span>Фактически потрачено</span><div class="duration-inputs"><label>Часы<input class="field" type="number" name="hours" min="0" step="1" max="${Math.floor(remaining / 60)}" placeholder="0" inputmode="numeric"></label><label>Минуты · необязательно<input class="field" type="number" name="minutes" min="0" max="60" step="1" placeholder="0" inputmode="numeric"></label></div>${t.support_kind ? '<small data-support-charge aria-live="polite">Каждая запись округляется вверх до 15 минут только для пакета клиента.</small>' : '<small>Например: 1 час и 30 минут. Пустое поле — 0. 60 минут = 1 час.</small>'}</div><label>Что сделано<textarea name="note" data-draft="work-note-${t.id}" required minlength="3" maxlength="2000" placeholder="Кратко опишите результат работы"></textarea></label><button class="button primary" ${remaining < 1 ? 'disabled data-permanently-disabled="true"' : ''}>Внести время</button>${remaining > 0 ? `<button type="button" class="button" id="fill-remaining">Внести остаток ${hours(remaining)}</button>` : ''}</form>` : '';

  const requestForm = !t.support_kind && assigned && ['working', 'waiting'].includes(t.status) && t.approved_minutes && !t.pending_hour_request ? `<form class="form" id="hour-request-form"><p class="muted">Запросите часы сверх согласованной оценки и укажите причину. Запрос поступит руководителю проектов (PM) на проверку.</p><label>Дополнительные часы<input class="field" type="number" name="hours" min="0.25" step="0.25" required></label><label>Почему нужны дополнительные часы<textarea name="reason" required minlength="3" maxlength="2000"></textarea></label><button class="button">Запросить согласование</button></form>` : '';

  return {logForm,requestForm};
}
function bindWorkEntries(t,remaining) {
  state.pendingOps ||= {};
  const submit = async (path, data, key) => {
    try {
      await api(path, { method: 'POST', body: JSON.stringify(data) });
      if (key) delete state.pendingOps[key];
      if (key === `time-${t.id}`) clearDraft(`work-note-${t.id}`);
      if (state.view==='ticket-chat') document.querySelector('.chat-context-dialog')?.close();
      await reloadAfterDecision(t.id);
    } catch (error) {
      showError(error);
      document.querySelector('#time-entry-form button.primary:not([data-permanently-disabled])')?.removeAttribute('disabled');
      document.querySelector('#hour-request-form button')?.removeAttribute('disabled');
    }
  };

  const timeForm = document.querySelector('#time-entry-form');
  const timeMinutes = () => Number(timeForm.elements.hours.value) * 60 + Number(timeForm.elements.minutes.value);
  const validateTime = () => {
    const minutes = timeMinutes();
    const charge = timeForm.querySelector('[data-support-charge]');
    if (charge) charge.textContent = minutes ? `Из пакета спишется ${Math.ceil(minutes/15)*15} мин. В выплату попадёт ${minutes} мин.` : 'Каждая запись округляется вверх до 15 минут только для пакета клиента.';
    timeForm.elements.hours.setCustomValidity(minutes < 1 ? 'Укажите время: хотя бы 1 минуту.' : minutes > remaining ? `Осталось ${hours(remaining)}. Для превышения лимита согласуйте дополнительные часы.` : '');
  };
  timeForm?.addEventListener('input', validateTime);
  document.querySelector('#fill-remaining')?.addEventListener('click', () => {
    timeForm.elements.hours.value = String(Math.floor(remaining / 60));
    timeForm.elements.minutes.value = String(remaining % 60);
    validateTime();
    timeForm.elements.note.focus();
  });
  document.querySelector('#time-entry-form')?.addEventListener('submit', e => {
    e.preventDefault();
    validateTime();
    if (!e.target.reportValidity()) return;
    e.target.querySelector('button.primary').disabled = true;
    const form = new FormData(e.target);
    const key = `time-${t.id}`;
    const request_id = state.pendingOps[key] ||= crypto.randomUUID();
    submit(`/tickets/${t.id}/time-entries`, { minutes: timeMinutes(), note: form.get('note'), work_date: form.get('work_date'), request_id }, key);
  });

  document.querySelector('#hour-request-form')?.addEventListener('submit', e => {
    e.preventDefault();
    e.target.querySelector('button').disabled = true;
    const form = new FormData(e.target);
    const key = `hours-${t.id}`;
    const request_id = state.pendingOps[key] ||= crypto.randomUUID();
    submit(`/tickets/${t.id}/hour-requests`, { minutes: Math.round(Number(form.get('hours')) * 60), reason: form.get('reason'), request_id }, key);
  });

  bindHourDecisions(t, submit);
}
function renderOperations(approvalsOnly = false) {
  const { ticket: t, time_entries = [], hour_requests = [], attachments = [] } = state.current;
  const staff = state.user.role !== 'customer';
  const assigned = staff && t.assignee_id === state.user.id;
  const viewer = (staff && t.can_write === false) || !staff && t.visibility === 'organization' && state.organizations.some(o => o.id === t.organization_id && o.members.some(m => m.user_id === state.user.id && m.role === 'viewer'));
  const canDecide = !staff && t.can_decide;
  const remaining = SupportUI.remaining(t);
  const progress = t.approved_minutes ? Math.min(100, Math.round(t.actual_minutes / t.approved_minutes * 100)) : 0;
  const rateRub = t.hourly_rate_rub || 3000;
  const costRub = t.support_kind ? 0 : t.cost_rub || Math.round((t.approved_minutes || 0) / 60 * rateRub);
  const actBadge = t.act_invoice ? `<span style="margin: 0 10px; color: var(--line)">|</span><a href="/api/billing/invoices/${t.act_invoice.id}/print" target="_blank" rel="noopener noreferrer" class="billing-doc-pill act" title="Открыть печатную форму акта">Акт №${esc(t.act_invoice.number)} ✓</a>` : '';

  const requests = staff ? hour_requests.map(r => {
    if (r.state === 'pending_pm') {
      if (isDispatcher()) {
        const perfH = (r.minutes / 60);
        return `<div class="hours-request needs-action" style="border: 2px solid var(--accent); border-radius: var(--radius); padding: 12px; margin: 10px 0;">
          <div class="row"><strong>Запрос доп. часов: +${hours(r.minutes)}</strong><span class="badge">Ждёт решения PM</span></div>
          <p><strong>Причина исполнителя:</strong> ${esc(r.reason)}</p>
          <small>${esc(r.author_name)} · ${date(r.created_at)}</small>
          <form class="form pm-hour-decision-form" data-request-id="${r.id}" style="margin-top: 10px;">
            <div class="duration-inputs">
              <label>Часов исполнителю
                <input class="field" type="number" name="approved_hours" min="0" max="500" step="0.25" value="${perfH}" required>
              </label>
              <label class="check-row" style="margin-top:24px">
                <input type="checkbox" name="bill_customer" class="bill-customer-check">Выставить заказчику
              </label>
            </div>
            <div class="bill-customer-fields" hidden style="margin-top:8px">
              <label>Сумма заказчику, ₽ (по умолчанию по тарифу)
                <input class="field" type="number" name="custom_amount_rub" min="0" max="100000000" step="1" placeholder="Автоматический расчёт">
              </label>
              <label>Пояснение для заказчика
                <textarea name="client_explanation" maxlength="3000" placeholder="Пояснение к дополнительной стоимости">${esc(r.reason)}</textarea>
              </label>
            </div>
            <div class="row" style="margin-top:8px">
              <button class="button primary small" type="submit">Принять решение PM</button>
              <button class="button small" type="button" data-pm-hour-reject="${r.id}">Отклонить</button>
            </div>
          </form>
        </div>`;
      } else {
        return `<div class="hours-request"><div class="row"><strong>+${hours(r.minutes)}</strong><span class="badge">Ожидает решения PM</span></div><p>${esc(r.reason)}</p><small>${esc(r.author_name)} · ${date(r.created_at)}</small></div>`;
      }
    }
    const billNote = r.bill_customer ? ` · клиенту: ${(r.amount_rub || 0).toLocaleString('ru-RU')} ₽` : ' · за счёт компании';
    const stBadge = r.state === 'approved' ? 'Одобрено' : r.state === 'rejected' ? 'Отклонено' : 'На согласовании у заказчика';
    return `<div class="hours-request"><div class="row"><strong>+${hours(r.pm_approved_minutes || r.minutes)}${billNote}</strong><span class="badge">${stBadge}</span></div><p>${esc(r.reason)}</p>${r.client_explanation ? `<p class="muted">Пояснение клиенту: ${esc(r.client_explanation)}</p>` : ''}<small>${esc(r.author_name)} · ${date(r.created_at)}</small></div>`;
  }).join('') : '';

  const customerRequests = !staff ? hour_requests.map(r => `
    <div class="hours-request ${r.state === 'pending' && canDecide ? 'needs-action' : ''}">
      <div class="row"><strong>Дополнительные работы: +${(r.amount_rub || 0).toLocaleString('ru-RU')} ₽</strong><span class="badge">${r.state === 'approved' ? 'Одобрено' : r.state === 'rejected' ? 'Отклонено' : 'Ожидает согласования'}</span></div>
      <p>${esc(r.reason || r.client_explanation || '')}</p>
      <small>${date(r.created_at)}</small>
      ${r.state === 'pending' && canDecide ? `<div class="row" style="margin-top:8px"><button class="button primary" data-hours-approve="${r.id}">Согласовать доплату</button><button class="button" data-hours-reject="${r.id}">Отклонить</button></div>` : ''}
    </div>
  `).join('') : '';

  if (approvalsOnly) {
    const html = staff ? requests : customerRequests;
    if (html) document.querySelector('.hub-approval > div').insertAdjacentHTML('beforeend',
      `<section class="panel content"><h2>Дополнительные работы</h2>${html}</section>`);
    bindHourDecisions(t, async (path, data) => {
      try {
        await api(path,{method:'POST',body:JSON.stringify(data)});
        await reloadAfterDecision(t.id);
      } catch (error) { showError(error); }
    });
    return;
  }
  const entries = staff ? time_entries.map(w => `<div class="time-entry"><div class="row"><strong>${hours(w.minutes)}</strong><small>${esc(w.work_date || w.created_at.slice(0, 10))}</small></div><p>${esc(w.note)}</p><small>${esc(w.author_name)}</small></div>`).join('') : '';

  const {logForm,requestForm}=workEntryForms(t,assigned,remaining);
  const deadlineForm = staff && (state.user.role === 'admin' || state.user.is_manager) ? `<form class="deadline-form" id="deadline-form"><label>Установить срок выполнения<input class="field" type="datetime-local" name="due_at" value="${t.delivery_due_at ? new Date(t.delivery_due_at).toLocaleString('sv-SE').replace(' ', 'T').slice(0, 16) : ''}"></label><button class="button">Сохранить срок</button></form>` : '';

  document.querySelector('.detail-grid>div:last-child').insertAdjacentHTML('afterbegin', `<section class="panel content operations-panel"><h2>Сроки SLA</h2>${slaCard(t)}${deadlineForm}</section>`);
  if (staff) document.querySelector('.detail-grid>div:last-child').insertAdjacentHTML('beforeend', `<div id="git-links-container">${renderGitLinksPanel(t.id, staff && t.can_write !== false)}</div>`);

  const serviceEntries = state.current.service_entries || [];
  const serviceMins = t.service_minutes || 0;
  const serviceTarget = { customer_id: t.customer_id, customer_name: t.customer_company || t.customer_name, ticket_id: t.id, reload: () => openTicket(t.id) };
  const serviceList = serviceEntries.length ? serviceEntries.map(e => serviceEntryItem(e, { canDelete: e.author_id === state.user.id || isDispatcher() })).join('') : '<p class="muted">Созвонов и переписки по заявке пока не учтено.</p>';
  const serviceTotal = billingOn() ? `<div class="hours-finance"><span>Стоимость для заказчика: <strong>${(t.total_cost_rub ?? costRub).toLocaleString('ru-RU')} ₽</strong></span><span style="margin: 0 10px; color: var(--line)">|</span><span>оценка ${costRub.toLocaleString('ru-RU')} ₽ + сопровождение ${(t.service_cost_rub || 0).toLocaleString('ru-RU')} ₽</span></div>` : '';

  const clientService = !t.support_kind && !staff && billingOn() ? `
    <section class="panel content">
      <h2>Сопровождение и общая стоимость</h2>
      <p>Консультации, созвоны и координация учитываются отдельно. В закрывающих документах они указываются строкой «Консультационное сопровождение и координация работ».</p>
      <p>Согласованная стоимость работ: <strong>${costRub.toLocaleString('ru-RU')} ₽</strong>.</p>
      <p>Учтено сопровождение: <strong>${(t.service_cost_rub || 0).toLocaleString('ru-RU')} ₽</strong>.</p>
      <p>Общая стоимость: <strong>${(t.total_cost_rub ?? costRub).toLocaleString('ru-RU')} ₽</strong>.</p>
      ${t.estimate_state === 'pending' ? '<p class="muted">Текущая оценка ещё не согласована и не входит в эту сумму.</p>' : ''}
    </section>
  ` : '';

  const serviceSection = staff && !t.support_kind ? `<section class="panel content operations-panel"><div class="row contractor-time-header"><h2>Трудозатраты подрядчика</h2>${t.can_write !== false ? `<button class="button small" type="button" id="open-service-form">${icon('clock', 14)}Учесть созвон или переписку</button>` : ''}</div><div class="hours-summary contractor-time-summary"><div><small>Фактическая работа</small><strong>${hours(t.actual_minutes || 0)}</strong></div><div><small>Оценки и переоценки</small><strong>${hours(t.assessment_minutes || 0)}</strong></div><div><small>Сопровождение</small><strong>${hours(serviceMins)}</strong></div><div><small>Всего к учёту подрядчику</small><strong>${hours(t.contractor_total_minutes || 0)}</strong></div></div><p class="muted">Всего — фактически внесённая работа, время всех версий оценки (включая отклонённые и пересмотренные), учтённые созвоны и переписка. Время уточнений нужно внести вручную и привязать к этой заявке.</p>${serviceTotal}<p class="muted">Подробности записей видны только команде. Заказчик видит стоимость работ и сопровождения.</p>${t.can_write !== false ? serviceForm(serviceTarget, serviceEntries) : ''}${serviceList}</section>` : '';

  const canIssueAct = !t.support_kind && billingOn() && staff && canManageFinance() && !t.act_invoice && !t.act_invoice_id
    && ['done', 'closed'].includes(t.status) && t.approved_minutes > 0;
  const issueAct = canIssueAct ? '<button type="button" class="button small" id="ticket-create-act">Сформировать акт</button>' : '';
  const financeHtml = t.support_kind ? `<p class="muted">Из пакета списано ${hours(t.support.charged)}. Для выплаты учитываем фактическое время.</p>` : `<div class="hours-finance"><span>Ставка: <strong>${rateRub.toLocaleString('ru-RU')} ₽/ч</strong></span><span style="margin: 0 10px; color: var(--line)">|</span><span>Стоимость: <strong>${costRub.toLocaleString('ru-RU')} ₽</strong></span>${actBadge}${issueAct}</div>`;

  const staffWorkSection = staff ? `<section class="panel content operations-panel" id="actual-work"><h2>${t.settlement?'Журнал времени по заявке':'Фактические трудозатраты'}</h2><p class="muted">Вносите время, которое действительно потратили на выполнение. После записи передайте готовый результат заказчику на проверку.</p><div class="hours-summary"><div><small>${t.support?.emergency ? 'Порядок' : 'Согласовано'}</small><strong>${t.support?.emergency ? 'Аварийный' : hours(t.approved_minutes || 0)}</strong></div><div><small>Выполнено</small><strong>${hours(t.actual_minutes || 0)}</strong></div><div><small>Осталось</small><strong>${hours(remaining)}</strong></div></div><div class="work-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}" aria-label="Использовано согласованных часов"><span style="width:${progress}%"></span></div>${billingOn() ? financeHtml : ''}${logForm}${entries ? `<h3>Записи времени</h3>${entries}` : '<p class="muted">Фактическое время пока не внесено.</p>'}${requests ? `<h3>Дополнительные часы</h3>${requests}` : ''}${requestForm}</section>` : '';

  const customerRequestsSection = (!staff && customerRequests) ? `
    <section class="panel content operations-panel">
      <h2>Дополнительные работы</h2>
      <p class="muted">Согласование дополнительных работ и стоимости.</p>
      ${customerRequests}
    </section>
  ` : '';

  const filesSection = `<section class="panel content operations-panel"><h2>Файлы</h2>${attachments.map(a => `<a class="attachment-link" href="/api/attachments/${a.id}"><span>${icon('paperclip', 14)} ${esc(a.filename)}</span><small>${Math.ceil(a.size / 1024)} КБ</small></a>`).join('') || '<p class="muted">Файлов пока нет.</p>'}${t.status !== 'closed' && !viewer ? '<label class="upload-label">Прикрепить файл<input id="ticket-file" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.doc,.docx,.xls,.xlsx,.csv,.zip"></label>' : ''}</section>`;

  document.querySelector('.detail-grid>div:first-child').insertAdjacentHTML('beforeend', `${staffWorkSection}${customerRequestsSection}${serviceSection}${clientService}${filesSection}`);
  document.querySelector('#ticket-create-act')?.addEventListener('click', () => {
    const key = t.organization_id ? `org:${t.organization_id}` : `user:${t.customer_id}`;
    state.billingTab = 'docs';
    state.billingSearch = state.billingClientFilter = '';
    state.billingFilter = 'act';
    openBilling({ key, ticketId: t.id });
  });

  const actualWork = document.querySelector('#actual-work');
  const conversation = document.querySelector('.detail-grid .conversation');
  if (actualWork && conversation) conversation.before(actualWork);
  if (actualWork) bindDrafts(actualWork);

  bindWorkEntries(t,remaining);
  document.querySelector('#ticket-file')?.addEventListener('change', async e => {
    try {
      for (const file of e.target.files) await upload(`/tickets/${t.id}/attachments`, file);
      await refresh();
      await openTicket(t.id);
    } catch (error) {
      showError(error);
    }
  });
  if (staff) bindServiceForm(serviceTarget);
  document.querySelector('#deadline-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const raw = e.target.elements.due_at.value;
    try {
      await api(`/tickets/${t.id}/deadline`, { method: 'PATCH', body: JSON.stringify({ due_at: raw ? new Date(raw).toISOString() : null }) });
      await refresh();
      await openTicket(t.id);
    } catch (error) {
      showError(error);
    }
  });
}
function serviceEntryItem(e, { showClient = false, canDelete = false } = {}) {
  const billed = e.act_invoice_id ? `<a class="billing-doc-pill act" href="/api/billing/invoices/${e.act_invoice_id}/print" target="_blank" rel="noopener">Акт ${esc(e.act_number || '')}</a>` : '<span class="badge">Ждёт акта</span>';
  const remove = canDelete && !e.act_invoice_id ? `<button class="button small" type="button" data-service-delete="${e.id}" aria-label="Удалить запись">Удалить</button>` : '';
  const summary = e.client_summary ? `<div class="entry-summary"><span class="eyebrow">Итоги для клиента · ${e.shared_at ? `отправлены ${date(e.shared_at)}` : 'не отправлены'}</span><p>${esc(e.client_summary)}</p>${e.client_next_steps ? `<p><strong>Дальше:</strong> ${esc(e.client_next_steps)}</p>` : ''}</div>` : '';
  const summaryAction = canDelete && !e.shared_at ? `<button class="button small" type="button" data-summary-edit="${e.id}">${icon('send', 13)}${e.client_summary ? 'Отправить итоги клиенту' : 'Итоги для клиента'}</button>` : '';
  const summaryForm = canDelete && !e.shared_at ? `<form class="form summary-form" data-summary-form="${e.id}" hidden><label>О чём договорились<textarea name="summary" required minlength="3" maxlength="3000">${esc(e.client_summary || '')}</textarea></label><label>Что дальше<textarea name="next_steps" maxlength="2000">${esc(e.client_next_steps || '')}</textarea></label><small class="muted">Клиент увидит только итоги — без длительности и внутренней заметки.</small><div class="row"><button class="button primary small">Отправить клиенту</button><button class="button small" type="button" data-summary-cancel="${e.id}">Отмена</button></div></form>` : '';
  return `<div class="time-entry"><div class="row"><strong>${hours(e.minutes)} · ${esc(serviceKindNames[e.kind] || e.kind)}</strong><small>${date(e.occurred_at)}</small></div><p>${esc(e.note)}</p>${summary}<div class="row"><small>${showClient ? `${esc(e.client_name)} · ` : ''}${esc(e.author_name)}${e.ticket_id ? ` · заявка №${e.ticket_id}` : ''}</small><span class="row">${summaryAction}${billed}${remove}</span></div>${summaryForm}</div>`;
}
function bindServiceDelete(after) {
  document.querySelectorAll('[data-service-delete]').forEach(btn => btn.onclick = async () => {
    if (!confirm('Удалить запись о времени?')) return;
    try { await api(`/service-entries/${btn.dataset.serviceDelete}`, { method: 'DELETE' }); toast('Запись удалена'); await after(); } catch (error) { showError(error); }
  });
  document.querySelectorAll('[data-summary-edit]').forEach(btn => btn.onclick = () => { const form = document.querySelector(`[data-summary-form="${btn.dataset.summaryEdit}"]`); form.hidden = false; form.elements.summary.focus(); });
  document.querySelectorAll('[data-summary-cancel]').forEach(btn => btn.onclick = () => { document.querySelector(`[data-summary-form="${btn.dataset.summaryCancel}"]`).hidden = true; });
  document.querySelectorAll('[data-summary-form]').forEach(form => form.onsubmit = async e => {
    e.preventDefault();
    form.querySelector('button.primary').disabled = true;
    try { await api(`/service-entries/${form.dataset.summaryForm}/summary`, { method: 'PATCH', body: JSON.stringify({ summary: form.elements.summary.value, next_steps: form.elements.next_steps.value, share: true }) }); toast('Итоги отправлены клиенту'); await after(); }
    catch (error) { form.querySelector('button.primary').disabled = false; showError(error); }
  });
}
function chatServiceTarget(chat) { return { customer_id: state.currentChat?.participants?.[0]?.id || chat.customer_id, customer_name: chat.customer_name, reload: () => openChat(chat.id) }; }
function servicePendingMinutes(entries) { return entries.filter(e => !e.act_invoice_id).reduce((acc, e) => acc + e.minutes, 0); }
function serviceBlock(entries) {
  const pending = servicePendingMinutes(entries);
  const list = entries.length ? entries.slice(0, 10).map(e => serviceEntryItem(e, { canDelete: e.author_id === state.user.id || isDispatcher() })).join('') : '<p class="muted">Записей пока нет.</p>';
  return `<div class="info-block"><span class="eyebrow">Сопровождение${pending ? ` <span>${hours(pending)} к акту</span>` : ''}</span>${list}</div>`;
}
function serviceForm(target, entries) {
  const pending = servicePendingMinutes(entries);
  const customerTickets = target.ticket_id ? [] : state.tickets.filter(t => t.customer_id === target.customer_id && t.status !== 'closed');
  const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  return `<form class="form chat-ticket-form service-form" id="service-form" hidden>
    <strong>Учёт времени: ${esc(target.customer_name)}${target.ticket_id ? `, заявка №${target.ticket_id}` : ''}</strong>
    <small class="muted">Клиент не видит длительность и заметку: в акте записи идут общей строкой по его ставке. Итоги встречи можно отправить ему отдельно.${pending ? ` Сейчас к акту: ${hours(pending)}.` : ''}</small>
    <label>Вид<select class="field" name="kind">${Object.entries(serviceKindNames).map(([k, v]) => `<option value="${k}" ${k === 'call' ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>Длительность, минут<input class="field" type="number" name="minutes" min="5" max="1440" step="5" required></label>
    <label>Когда<input class="field" type="datetime-local" name="occurred_at" value="${nowLocal}" max="${nowLocal}"></label>
    ${customerTickets.length ? `<label>Заявка (необязательно)<select class="field" name="ticket_id"><option value="">Без заявки</option>${customerTickets.map(t => `<option value="${t.id}">№${t.id} · ${esc(t.title)}</option>`).join('')}</select></label>` : ''}
    <label>Что обсуждали (видно только команде)<textarea name="note" required minlength="3" maxlength="2000" placeholder="Например: созвон по срокам релиза"></textarea></label>
    <fieldset class="summary-fields"><legend>Итоги для клиента <small>необязательно</small></legend>
      <label>О чём договорились<textarea name="summary" maxlength="3000" placeholder="Например: обмен заказами запускаем 15 октября, формат — JSON"></textarea></label>
      <label>Что дальше<textarea name="next_steps" maxlength="2000" placeholder="Например: до пятницы пришлём схему, от вас — доступ к API"></textarea></label>
      <label class="check-row"><input type="checkbox" name="share">Отправить итоги клиенту</label>
      <small class="muted">Клиент увидит только итоги — без длительности и внутренней заметки.</small>
    </fieldset>
    <div class="row"><button class="button primary">Внести время</button><button class="button" type="button" id="cancel-service">Отмена</button></div></form>`;
}
function bindServiceForm(target) {
  const form = document.querySelector('#service-form');
  if (!form) return;
  document.querySelector('#open-service-form').onclick = () => { const ticketForm = document.querySelector('#chat-ticket-form'); if (ticketForm) ticketForm.hidden = true; form.hidden = false; form.elements.minutes.focus(); };
  document.querySelector('#cancel-service').onclick = () => { form.hidden = true; };
  form.elements.summary.addEventListener('input', () => { if (form.elements.summary.value.trim().length >= 3 && !form.dataset.shareTouched) form.elements.share.checked = true; });
  form.elements.share.addEventListener('change', () => { form.dataset.shareTouched = '1'; });
  form.onsubmit = async e => {
    e.preventDefault();
    const button = form.querySelector('button.primary');
    button.disabled = true;
    const data = new FormData(form);
    const requestId = form.dataset.requestId || (form.dataset.requestId = crypto.randomUUID());
    try {
      await api('/service-entries', { method: 'POST', body: JSON.stringify({
        customer_id: target.customer_id, kind: data.get('kind'), minutes: Number(data.get('minutes')), note: data.get('note'),
        occurred_at: data.get('occurred_at') ? new Date(data.get('occurred_at')).toISOString() : null,
        ticket_id: target.ticket_id || (data.get('ticket_id') ? Number(data.get('ticket_id')) : null), request_id: requestId,
        summary: data.get('summary') || '', next_steps: data.get('next_steps') || '', share: data.get('share') === 'on'
      }) });
      toast(data.get('share') === 'on' ? 'Время внесено, итоги отправлены клиенту' : 'Время внесено');
      await target.reload();
    } catch (error) { button.disabled = false; showError(error); }
  };
  bindServiceDelete(target.reload);
}
const inboxViews = ['chats', 'chat', 'ticket-chat', 'task-chat'];
const approvalDelay = 48 * 3600000;
const attentionTabs = ['respond','awaiting','stalled'];
const attentionAge = iso => {
  const min = Math.max(0, Math.floor((Date.now()-Date.parse(iso))/60000));
  return min>=1440 ? Math.floor(min/1440)+' д '+Math.floor(min%1440/60)+' ч' : min>=60 ? Math.floor(min/60)+' ч '+min%60+' мин' : min+' мин';
};
function attentionSections(rows,staff) {
  const respond=[], awaiting=[], approvals=[];
  const labels={pm_estimate:'Проверка оценки',estimate:'Оценка',pm_hours:'Проверка доп. часов',hours:'Дополнительные работы',acceptance:'Приёмка',revision:'Доработка оценки',task_review:'Проверка задачи'};
  for (const r of rows) {
    const {reply, approvals:pending=[]}=r.item.attention||{};
    const owner=staff ? r.item.assignee_name||'Не назначен' : 'Поддержка';
    if (reply) {
      const ours=(reply.owner==='team')===staff;
      const label=ours ? staff ? owner : r.item.can_write===false?'Представитель компании':'Ваш ответ' : staff?'Клиент':'Поддержка';
      (ours?respond:awaiting).push({...r,since:reply.since,reminders:reply.reminders,reason:label+(reply.from_creation?' · С создания заявки':''),queue:ours?'respond':'awaiting'});
    }
    const checks=r.type==='task' && r.action?[r.action]:pending;
    for (const a of checks) {
      const who=a.owner==='customer'?(staff?'Клиент':r.item.can_decide?'Вы':'Представитель компании'):a.owner==='pm'?'PM':a.owner==='executor'?owner:'Вы';
      approvals.push({...r,since:a.since,reminders:a.reminders,reason:labels[a.kind]+' · '+who,queue:'approvals',late:Date.now()-Date.parse(a.since)>=approvalDelay});
    }
  }
  for (const list of [respond,awaiting,approvals]) list.sort((a,b)=>Date.parse(a.since)-Date.parse(b.since));
  return {
    respond:[staff?'Нам ответить':'Нужен ответ',respond],
    awaiting:[staff?'Ждём клиента':'Ждём команду',awaiting],
    stalled:['Зависли',approvals.filter(r=>r.late)],
    approvals:['Согласования',approvals]
  };
}
function reminderInfo(step) {
  const log=step?.reminders;
  return log?`<small class="reminder-log">${icon('bell',12)} Напоминаний · ${log.count} · Последнее ${date(log.last_sent_at)}</small>`:'';
}
function reminderSchedule() {
  const policy=state.reminderPolicy;
  if (!policy || state.user.role==='customer') return '';
  const describe=p=>p.max<=0 || p.first_hours<0?'отключены':`через ${p.first_hours} ч, затем каждые ${Math.max(1,p.repeat_hours)} ч, максимум ${p.max}`;
  return `<details class="reminder-policy"><summary>Автонапоминания · ${!policy.enabled?'отключены':policy.inbox_only?'в кабинете':'включены'}</summary>
    <p>Команде — ${describe(policy.staff)}. Клиенту — ${describe(policy.customer)}.</p>
    <p>Проверка каждые 10 минут. Без личного расписания отправляем с ${policy.hours[0]}:00 до ${policy.hours[1]}:00 (UTC${policy.utc>=0?'+':''}${policy.utc}). Время ожидания считается круглосуточно.</p>
    <p>Если ответ не нужен, снимите ожидание в ветке. Это остановит напоминания об ответе. Согласования отслеживаются отдельно.</p></details>`;
}
function attentionBar(sections) {
  return `<div class="attention-bar" role="group" aria-label="Контроль ответов и согласований">${attentionTabs.map(id=>{
    const [label,rows]=sections[id];
    return `<button data-inbox-section="${id}" aria-pressed="${state.inboxSection===id}" class="attention-${id}">
      <strong>${rows.length}</strong><span>${label}</span><small>${id==='stalled'?'Согласования от 48 ч':rows.length?'До '+attentionAge(rows[0].since):'Нет ожиданий'}</small></button>`;
  }).join('')}</div>`;
}
function showAttentionOverview() {
  const host=document.querySelector('.attention-overview');
  if (!host) return;
  const {sections}=inboxData();
  const current=state.inboxSection;
  const ids=[...attentionTabs,'approvals'].includes(current)?[current]:['respond','awaiting','approvals'];
  const top=host.scrollTop;
  const entries=[];
  host.innerHTML=ids.map(id=>{
    const [name,list]=sections[id];
    return `<section class="attention-block attention-${id}"><h2>${name} · ${list.length}</h2>
      ${list.length?list.map(r=>{
        const i=entries.push(r)-1;
        const client=r.item.customer_company||r.item.customer_name||'Команда';
        return `<button class="attention-row" data-attention-index="${i}">
          <span><small>${esc(client)} · ${esc(r.reason)}</small>
          <strong>${r.type==='chat'?'Общий чат':esc(r.title)}</strong>${reminderInfo(r)}
          ${r.item.last_message && r.queue!=='approvals'?`<span>${esc(r.preview)}</span>`:''}</span>
          <time title="${esc(date(r.since))}" class="${r.late?'attention-late':''}">${r.late?'Зависло · ':''}${attentionAge(r.since)}</time></button>`;
      }).join(''):'<p class="muted">Нет ожидающих</p>'}</section>`;
  }).join('');
  host.scrollTop=top;
  host.querySelectorAll('[data-attention-index]').forEach(btn=>btn.onclick=()=>{
    const r=entries[btn.dataset.attentionIndex];
    if (r.type==='chat') return openChat(r.id);
    if (r.type==='task') return openTaskChat(r.id);
    openTicketChat(r.id,r.queue==='approvals'?'approvals':'messages');
  });
}
function paintReplyControl() {
  const head=document.querySelector('.inbox-thread-head');
  if (!head || !['chat','ticket-chat'].includes(state.view)) return;
  const ticket=state.view==='ticket-chat';
  const record=ticket?state.current.ticket:state.currentChat.chat;
  const item=(ticket?state.tickets:state.chats).find(x=>x.id===record.id);
  const a=item?.attention;
  const staff=state.user.role!=='customer';
  const canEdit=staff && record.can_write!==false && a?.token;
  let strip=document.querySelector('.reply-control');
  if (!a?.reply && !canEdit) {strip?.remove();return;}
  if (!strip) {
    strip=document.createElement('div');
    strip.className='reply-control';
    head.after(strip);
  }
  const ours=a.reply && (a.reply.owner==='team')===staff;
  const label=ours?(staff?'Нам ответить':'Нужен ответ'):staff?'Ждём клиента':'Ждём команду';
  strip.innerHTML=`<span>${a.reply?label+' · '+attentionAge(a.reply.since)+(a.reply.from_creation?' с создания заявки':''):'Ответ не требуется'}</span>
     ${reminderInfo(a.reply)}${canEdit?`<button type="button">${a.reply?'Ответ не нужен':'Вернуть в очередь'}</button>`:''}`;
  if (canEdit) strip.querySelector('button').onclick=async e=>{
    e.currentTarget.disabled=true;
    try {
      await api(`/communication-replies/${ticket?'ticket':'chat'}/${item.id}`,{method:'PATCH',body:JSON.stringify({token:a.token,resolved:!!a.reply})});
    } catch (error) {showError(error);}
    finally {if (state.user) updateInboxSoon();}
  };
}
function inboxData() {
  const staff = state.user.role !== 'customer';
  const events = notificationGroups(state.notifications, staff ? state.teamWorkspace?.events || [] : [], state.tickets, state.chats);
  const groups = new Map(events.map(g => [g.key, g]));
  const actions = new Map();
  for (const action of staff ? state.decisions || [] : state.waiting || []) {
    if (['estimate','hours','acceptance','pm_estimate','pm_hours','revision','task_review'].includes(action.kind))
      actions.set(action.task_id ? 'task-' + action.task_id : 'ticket-' + action.ticket_id, action);
  }
  const rows = [];
  function add(type, item, title, preview, info) {
    const key = type + '-' + item.id;
    const group = groups.get(key);
    const action = actions.get(key);
    const stamp = [group?.latest, item.updated_at, item.last_note_at, action?.since].filter(Boolean).sort().pop();
    rows.push({key, item, type, id:item.id, title, preview, info, group, action, stamp, unread:group?.unread || 0,
      note:item.last_note_at, mention:group?.events.some(e => !e.read_at && e.kind === 'mention')});
  }
  state.chats.forEach(c => add('chat', c, c.customer_name, c.last_message || 'Диалог пока пуст', 'Общий чат'));
  state.tickets.forEach(t => add('ticket', t, `№${t.id} · ${t.title}`, t.last_message || statusNames[t.status],
    staff ? t.customer_company || t.customer_name : statusNames[t.status]));
  if (staff) (state.teamWorkspace?.tasks || []).forEach(t => add('task', t, `Задача №${t.id} · ${t.title}`, t.customer_name || 'Команда', 'Обсуждение задачи'));
  const sections = {
    all: ['Клиенты', rows], general: ['Общие', rows.filter(r => r.type === 'chat')],
    tickets: ['Заявки', rows.filter(r => r.type === 'ticket')],
    ...(staff ? {team:['Команда', rows.filter(r => r.type !== 'chat')],mentions:['Упоминания',rows.filter(r=>r.mention)]} : {}),
    ...attentionSections(rows,staff), events:['Уведомления', rows.filter(r => r.group)]
  };
  return {sections,groups};
}
function inboxEvents(group) {
  if (!group) return '';
  return `<details class="hub-events" ${state.inboxSection === 'events' ? 'open' : ''}>
    <summary>Уведомления · ${group.events.length}</summary><div>${group.events.map(e =>
      `<article><small>${date(e.created_at)} · ${esc(e.label)}</small><p>${esc(e.text)}</p></article>`).join('')}</div></details>`;
}
function clientSpaces(rows) {
  const groups = new Map();
  const orgByUser = new Map();
  for (const {item} of rows) if (item.customer_id && item.organization_id) orgByUser.set(item.customer_id,item.organization_id);
  for (const r of rows) {
    const t = r.item;
    const org = t.organization_id || (r.type === 'task' && orgByUser.get(t.customer_id));
    const key = org ? 'org-'+org : t.customer_id ? 'user-'+t.customer_id : 'team';
    if (!groups.has(key)) groups.set(key,{key,org,rows:[],name:'Команда'});
    const g = groups.get(key);
    if (!g.rows.length || r.type !== 'task') g.name = t.customer_company || t.customer_name || g.name;
    g.rows.push(r);
  }
  return [...groups.values()];
}
function spaceList(groups, active, renderRow) {
  const selected = groups.find(g=>g.rows.some(r=>r.key===active)) || groups.find(g=>g.key===state.spaceKey) || groups[0];
  if (active) state.spacesCollapsed=false;
  state.spaceKey = selected?.key;
  return groups.map(g=>{
    const current = selected === g;
    const unread = g.rows.reduce((n,r)=>n+r.unread,0);
    const decisions = g.rows.filter(r=>r.action).length;
    const chats = g.rows.filter(r=>r.type==='chat');
    const tasks = g.rows.filter(r=>r.type==='task');
    const tickets = g.rows.filter(r=>r.type==='ticket');
    const open = tickets.filter(r=>r.item.status!=='closed');
    const archive = tickets.filter(r=>r.item.status==='closed');
    const start = !chats.length && ((g.org && isDispatcher()) || state.user.role==='customer');
    return `<section class="space-group" data-space="${g.key}">
      <button class="space-name" data-space-key="${g.key}" aria-expanded="${current}">
        <span class="chat-logo">${esc(initials(g.name))}</span><span><strong>${esc(g.name)}</strong>
        <small>${g.key==='team'?'Задачи команды · '+tasks.length:'Открыто · '+open.length}${decisions?'  /  Согласования · '+decisions:''}</small></span>
        ${unread?`<span class="unread-count">${unread}</span>`:''}<span aria-hidden="true">›</span></button>
      <div class="space-topics" ${current?'':'hidden'}>
        ${tickets.length||chats.length?'<button class="space-history button small">Все сообщения и файлы</button>':''}
        ${chats.map(renderRow).join('')}${start?`<button class="chat-item space-start" data-start-space="${g.org||''}">${icon('chat',16)} Общий чат</button>`:''}
        ${open.map(renderRow).join('')}${tasks.map(renderRow).join('')}
        ${archive.length?`<details class="space-archive" ${archive.some(r=>r.key===active)||state.openArchive===g.key?'open':''}><summary>Закрытые заявки · ${archive.length}</summary>${archive.map(renderRow).join('')}</details>`:''}
      </div></section>`;
  }).join('');
}
function showSpaceFeed(key, mobile=false) {
  const group = clientSpaces(inboxData().sections.all[1]).find(g=>g.key===key);
  let host = document.querySelector('.inbox-empty.space-feed');
  if (!group) return;
  if (mobile) {
    host = document.createElement('dialog');
    host.className = 'team-dialog space-feed';
    document.body.append(host);
    const dismiss=()=>host.close();
    window.addEventListener('hashchange',dismiss,{once:true});
    host.onclose = ()=>{window.removeEventListener('hashchange',dismiss);host.remove();};
    host.showModal();
  }
  if (!host) return;
  host.innerHTML = `<header><div><span class="eyebrow">История общения</span><h2>${esc(group.name)}</h2></div>
    ${mobile?'<button class="button small" data-dismiss>Закрыть</button>':''}</header>
    <input class="field" type="search" placeholder="Поиск по сообщениям и названиям файлов" aria-label="Поиск в истории клиента">
    <div class="space-stream"></div>`;
  host.querySelector('[data-dismiss]')?.addEventListener('click',()=>host.close());
  const stream = host.querySelector('.space-stream');
  const input = host.querySelector('input');
  let timer, revision=0;
  async function load(offset=0) {
    const request = ++revision;
    if (!offset) stream.innerHTML = '<div class="empty">Загрузка…</div>';
    const more = stream.querySelector('[data-more]');
    if (more) more.disabled = true;
    try {
      const items = await api('/communication-feed?'+new URLSearchParams({space:key,q:input.value,offset}));
      if (!stream.isConnected || request!==revision) return;
      more?.remove();
      if (!offset) stream.innerHTML = '';
      for (const m of items.slice(0,50)) {
        const row = group.rows.find(r=>r.key===m.source+'-'+m.ref);
        if (!row) continue;
        const btn = document.createElement('button');
        btn.className = 'space-entry';
        btn.innerHTML = `<small>${esc(row.type==='chat'?'Общий чат':row.title)} · ${date(m.created_at)}</small>
          <strong>${esc(m.author)}</strong><span>${m.category==='file'?'Файл · ':''}${esc(m.body)}</span>`;
        btn.onclick = async ()=>{
          if (mobile) host.close();
          state.inboxSection='all'; state.chatSearch=''; state.onlyUnread=false;
          if (row.type==='chat') await openChat(row.id); else await openTicketChat(row.id);
          const target = document.querySelector(m.category==='file'?`a[href="/api/attachments/${m.id}"]`:`#msg-${m.id}`);
          if (target) {
            target.closest('details')?.setAttribute('open','');
            target.scrollIntoView({block:'center'});
            target.classList.add('space-match');
          }
        };
        stream.append(btn);
      }
      if (items.length>50) {
        stream.insertAdjacentHTML('beforeend','<button class="button" data-more>Показать ещё</button>');
        stream.querySelector('[data-more]').onclick=()=>load(offset+50);
      }
      if (!stream.childElementCount) {
        stream.innerHTML=`<p class="muted">${input.value?'Ничего не найдено':'Сообщений пока нет. Откройте ветку, чтобы начать обсуждение.'}</p>`;
        if (!input.value) for (const r of group.rows.filter(r=>r.type==='ticket' && r.item.status!=='closed')) {
          const btn=document.createElement('button');
          btn.className='space-entry';
          btn.innerHTML=`<small>${esc(statusNames[r.item.status])}</small><strong>${esc(r.title)}</strong>`;
          btn.onclick=()=>{if (mobile) host.close();state.inboxSection='all';openTicketChat(r.id);};
          stream.append(btn);
        }
      }
    } catch (e) {
      if (request===revision) stream.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    }
  }
  input.oninput=()=>{clearTimeout(timer);revision++;timer=setTimeout(()=>load(),250);};
  load();
}
function chatListPanel() {
  const {sections} = inboxData();
  const staff = state.user.role !== 'customer';
  const current = sections[state.inboxSection] ? state.inboxSection : 'all';
  const active = state.view === 'chat' ? 'chat-' + state.currentChat.chat.id : state.view === 'ticket-chat'
    ? 'ticket-' + state.current.ticket.id : state.view === 'task-chat' ? 'task-' + state.inboxTask.id : '';
  const spaces = clientSpaces(sections.all[1]);
  const filters = Object.entries(sections).filter(([id])=>!attentionTabs.includes(id)).map(([id,[label,items]]) =>
    `<button type="button" class="${current === id ? 'active' : ''}" data-inbox-section="${id}" aria-pressed="${current === id}">${label}<span>${id==='all'?spaces.length:items.length}</span></button>`).join('');
  const stamp = row => current === 'events' ? row.group.latest : current === 'team' && row.note ? row.note : row.stamp;
  const records = [...attentionTabs,'approvals'].includes(current)?sections[current][1]:[...sections[current][1]].sort((a,b) => Number(!!b.unread)-Number(!!a.unread) || String(stamp(b)||'').localeCompare(String(stamp(a)||'')));
  const renderRow = r => {
    const selected = r.key === active;
    const internal = !r.queue && staff && r.type!=='chat' && (current === 'team' || (r.mention && current !== 'approvals'));
    const approval = r.queue==='approvals' || (r.action && current === 'all' && !internal && !r.unread);
    const mode = internal ? 'notes' : approval ? 'approvals' : 'messages';
    const preview = r.queue?r.reason:current === 'events' ? r.group.events[0].text : approval ? r.action.action || r.action.title
      : internal && r.type === 'ticket' ? (r.note ? 'Заметки команды' : 'Добавить заметку') : r.preview;
    const glyph = r.type === 'task' ? 'check' : internal ? 'lock' : approval ? 'alert' : r.type;
    const attr = {ticket:'ticket-chat',chat:'chat',task:'task-chat'}[r.type];
    return `<button class="chat-item ${selected ? 'active' : ''}" data-${attr}="${r.id}" data-mode="${mode}" data-unread="${r.unread}" ${selected ? 'aria-current="true"' : ''}>
      <span class="chat-logo">${icon(glyph,17)}</span><span class="chat-item-text"><strong>${esc(current==='all' && r.type==='chat'?'Общий чат':r.title)}</strong>
      ${current==='all' && r.type==='chat'?'':`<small>${esc(current==='all' && r.type==='ticket'?statusNames[r.item.status]+(r.item.visibility==='organization'?'':' · Личная'):r.info)}</small>`}${current==='all' && preview===statusNames[r.item.status]?'':`<small>${esc(preview || '')}</small>`}</span><span class="chat-item-meta">${r.since ? attentionAge(r.since) : stamp(r) ? date(stamp(r)) : ''}
      ${r.unread ? `<span class="unread-count">${r.unread}</span>` : ''}</span></button>`;
  };
  const items = current==='all'?spaceList(clientSpaces(records),active,renderRow):records.map(renderRow).join('');
  const start = current === 'general' || (current === 'all' && !spaces.length);
  const startChat = !start ? '' : !staff ? '<button class="button small" id="start-support">Написать в поддержку</button>' : isDispatcher() ? `<details class="start-company-chat"><summary class="button small">Начать общий чат</summary><form id="start-company-chat" class="form"><label>Компания<select class="field" name="organization_id" required><option value="">Выберите компанию</option>${state.organizations.map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></label><p role="alert" id="start-chat-error" hidden></p><button class="button primary">Открыть чат</button></form></details>` : '';
  return `<div class="inbox-list"><div class="inbox-list-head">
    ${attentionBar(sections)}${reminderSchedule()}
    <div class="inbox-sections" role="group" aria-label="Разделы переписки">${filters}</div>
    <label class="inbox-search">${icon('search',15)}<input type="search" aria-label="Поиск по диалогам" id="chat-search" placeholder="Поиск по диалогам" value="${esc(state.chatSearch || '')}"></label>
    <div class="hub-options"><button class="delivery-link" data-notice-settings>Каналы уведомлений</button><label><input id="hub-unread" type="checkbox" ${state.onlyUnread ? 'checked' : ''}> Непрочитанные</label>${current==='all' && spaces.length>1?'<button type="button" class="button small" id="space-switch">Все клиенты</button>':''}${startChat}</div>
    </div><div class="inbox-items">${items}<div class="empty" id="chat-no-results" hidden role="status">Нет подходящих диалогов</div></div></div>`;
}
function paintInboxUnread() {
  const panel = document.querySelector('.inbox-list');
  if (!panel || !inboxViews.includes(state.view)) return;
  const unread = state.notifications.filter(n => !n.read_at).length + (state.teamWorkspace?.events || []).filter(e => e.entity === 'tasks' && !e.read_at).length;
  document.querySelectorAll('[data-nav="chats"]').forEach(button => {
    const mobile = button.closest('.tabbar');
    button.querySelector('.nav-count,.dot-count')?.remove();
    if (unread) button.insertAdjacentHTML('beforeend', `<span class="${mobile ? 'dot-count' : 'nav-count accent'}">${unread}</span>`);
  });
  const bell = document.querySelector('#notification-count');
  if (bell) bell.textContent = unread || '';
  if (panel.querySelector('.start-company-chat[open]')) return;
  const input = panel.querySelector('#chat-search');
  const focus = input === document.activeElement;
  const position = input.selectionStart;
  const policyOpen=panel.querySelector('.reminder-policy')?.open;
  const headTop = panel.querySelector('.inbox-list-head').scrollTop;
  const top = panel.querySelector('.inbox-items').scrollTop;
  panel.outerHTML = chatListPanel();
  if (policyOpen) document.querySelector('.reminder-policy')?.setAttribute('open','');
  showAttentionOverview();
  bindChatList();
  document.querySelector('.inbox-list-head').scrollTop = headTop;
  document.querySelector('.inbox-items').scrollTop = top;
  if (focus) {
    const next = document.querySelector('#chat-search');
    next.focus({preventScroll:true});
    next.setSelectionRange(position,position);
  }
}
let inboxTimer;
function updateInboxSoon() {
  clearTimeout(inboxTimer);
  const account = state.user.id;
  inboxTimer = setTimeout(async () => {
    if (!inboxViews.includes(state.view) || state.user?.id !== account) return;
    const staff = state.user.role !== 'customer';
    const keys = ['tickets','chats',staff ? 'decisions' : 'waiting'];
    const results = await Promise.allSettled([api('/tickets'),api('/chats'),api(staff ? '/decisions' : '/waiting-on-me')]);
    if (state.user?.id !== account || !inboxViews.includes(state.view)) return;
    results.forEach((result,i) => { if(result.status === 'fulfilled') state[keys[i]] = result.value; });
    paintInboxUnread();
    loadNoticeSummary();
    const host=document.querySelector('.inbox-empty.space-feed');
    if (host && state.spaceKey && state.spaceKey!=='team' && !host.querySelector('input')?.value && !host.contains(document.activeElement) && !host.querySelector('.space-stream')?.scrollTop) showSpaceFeed(state.spaceKey);
  },350);
}
function bindChatList() {
  document.querySelector('[data-notice-settings]')?.addEventListener('click',openMessengers);
  paintReplyControl();
  document.querySelector('#space-switch')?.addEventListener('click',()=>{
    state.spaceHistory=false;
    state.spacesCollapsed=true;
    state.onlyUnread=false;
    state.chatSearch='';
    setView('chats');
    document.querySelector('.inbox-items').scrollTop=0;
  });
  document.querySelectorAll('.space-group').forEach(section=>{
    const key = section.dataset.space;
    const select = (mobile=false)=>{
      state.spaceKey=key;
      if (mobile) return showSpaceFeed(key,true);
      state.spaceHistory=!state.spacesCollapsed && key!=='team';
      if (state.view!=='chats' || !document.querySelector('.space-feed') || !state.spaceHistory) return setView('chats');
      paintInboxUnread();
      showSpaceFeed(key);
      document.querySelector(`[data-space-key="${key}"]`)?.scrollIntoView({block:'nearest'});
    };
    section.querySelector('.space-name').onclick=()=>{
      state.spacesCollapsed=state.view==='chats' && state.spaceHistory && state.spaceKey===key && !state.spacesCollapsed;
      state.chatSearch=''; state.onlyUnread=false;
      select();
    };
    section.querySelector('.space-history')?.addEventListener('click',()=>{state.spacesCollapsed=false;select(matchMedia('(max-width:900px)').matches);});
    const archive=section.querySelector('details');
    if (archive) archive.ontoggle=()=>{
      if (archive.isConnected && !state.chatSearch && !state.onlyUnread) state.openArchive=archive.open?key:null;
    };
    section.querySelector('[data-start-space]')?.addEventListener('click',async e=>{
      const button=e.currentTarget, nav=beginNavigation();
      button.disabled=true;
      try {
        const chat=await api('/chats',{method:'POST',body:JSON.stringify(button.dataset.startSpace?{organization_id:Number(button.dataset.startSpace)}:{})});
        if (!isNavigationCurrent(nav)) return;
        await refresh();
        if (isNavigationCurrent(nav)) await openChat(chat.id);
      } catch(error) {showError(error);} finally {button.disabled=false;}
    });
  });

  const startForm = document.querySelector('#start-company-chat');
  if (startForm) startForm.onsubmit = async event => {
    event.preventDefault();
    const button = startForm.querySelector('button');
    const errorBox = startForm.querySelector('#start-chat-error');
    const navigation = beginNavigation();
    button.disabled = true;
    errorBox.hidden = true;
    try {
      const chat = await api('/chats', {method: 'POST', body: JSON.stringify({organization_id: Number(startForm.elements.organization_id.value)})});
      if (!isNavigationCurrent(navigation)) return;
      state.chatSearch = '';
      await refresh();
      if (isNavigationCurrent(navigation)) await openChat(chat.id);
    } catch (error) {
      if (isNavigationCurrent(navigation)) { errorBox.textContent = error.message; errorBox.hidden = false; }
    } finally { button.disabled = false; }
  };


  document.querySelector('#start-support')?.addEventListener('click', async () => {
    const nav = beginNavigation();
    try {
      const chat = await api('/chats', {method:'POST'});
      if (!isNavigationCurrent(nav)) return;
      state.chatSearch = ''; state.onlyUnread = false;
      await openChat(chat.id);
      updateInboxSoon();
    } catch (error) { showError(error); }
  });
  document.querySelectorAll('.inbox-list [data-chat]').forEach(el => el.onclick = () => openChat(Number(el.dataset.chat)));
  document.querySelectorAll('.inbox-list [data-ticket-chat]').forEach(el => el.onclick = () => openTicketChat(Number(el.dataset.ticketChat), el.dataset.mode));
  document.querySelectorAll('.inbox-list [data-task-chat]').forEach(el => el.onclick = () => openTaskChat(Number(el.dataset.taskChat)));
  document.querySelectorAll('[data-inbox-section]').forEach(el => el.onclick = () => {
    state.inboxSection = el.dataset.inboxSection;
    state.onlyUnread=false;
    state.spaceHistory=false;
    if (state.inboxSection==='all') state.spacesCollapsed=true;
    state.chatSearch = '';
    if (state.view==='chats') return renderChats();
    document.querySelector('.start-company-chat')?.removeAttribute('open');
    paintInboxUnread();
    const list = document.querySelector('.inbox-items');
    if (list) list.scrollTop = 0;
  });
  const search = document.querySelector('#chat-search');
  const unread = document.querySelector('#hub-unread');
  const filter = () => {
    state.chatSearch = search.value;
    state.onlyUnread = unread.checked;
    const words = search.value.trim().toLowerCase().replace(/^[№#]\s*(?=\d)/,'').split(/\s+/);
    let count = 0;
    document.querySelectorAll('.inbox-list .chat-item').forEach(el => {
      el.hidden = (unread.checked && !Number(el.dataset.unread)) || !words.every(w => (el.textContent+' '+(el.closest('.space-group')?.querySelector('strong')?.textContent||'')).toLowerCase().includes(w));
      if (!el.hidden) count++;
    });
    document.querySelectorAll('.space-group').forEach(section=>{
      const filtering=!!search.value.trim()||unread.checked;
      const expanded=filtering || (!state.spacesCollapsed && section.dataset.space===state.spaceKey);
      section.hidden=!section.querySelector('.chat-item:not([hidden])');
      section.querySelector('.space-topics').hidden=!expanded;
      section.querySelector('.space-name').setAttribute('aria-expanded',String(expanded));
      const archive=section.querySelector('details');
      if (archive) {
        archive.hidden=!archive.querySelector('.chat-item:not([hidden])');
        archive.open=filtering||!!archive.querySelector('.active')||state.openArchive===section.dataset.space;
      }
    });
    document.querySelector('#chat-no-results').hidden = count > 0;
  };
  search.oninput = unread.onchange = filter;
  filter();
  const selected=document.querySelector('.inbox-list .chat-item.active');
  if (selected && !selected.hidden && matchMedia('(min-width:901px)').matches) selected.scrollIntoView({block:'nearest'});
}
function renderChats() {
  const overview=!state.spaceHistory || state.inboxSection!=='all';
  shell('Центр коммуникаций', '', `<div data-notice-summary></div><section class="panel inbox no-thread">${chatListPanel()}
    ${overview?'<div class="inbox-empty attention-overview"></div>':'<div class="inbox-empty space-feed"></div>'}</section>`,{kicker:'Входящие'});
  bindChatList();
  loadNoticeSummary();
  if (overview) showAttentionOverview();
  else if (state.spaceKey) showSpaceFeed(state.spaceKey);
}
async function openTaskChat(id) {
  if (state.user.role === 'customer') return setView('chats');
  const nav = beginNavigation();
  try {
    const task = await api('/tasks/' + id);
    if (!isNavigationCurrent(nav)) return;
    state.inboxTask = task;
    setView('task-chat');
    const events = (state.teamWorkspace?.events || []).filter(e => e.entity === 'tasks' && e.entity_id === id && !e.read_at);
    await Promise.allSettled(events.map(async e => {
      await api('/team/notifications/' + e.id + '/read', {method:'POST'});
      e.read_at = new Date().toISOString();
    }));
    paintInboxUnread();
  } catch (error) { if (isNavigationCurrent(nav)) showError(error); }
}
function taskDiscussionHtml(task) {
  return task.comments.map(c => `<article><strong>${esc(c.author_name)}</strong> <small>${date(c.created_at)}</small><p>${esc(c.body)}</p></article>`).join('') || '<p class="empty">Здесь можно обсудить задачу с коллегами.</p>';
}
async function refreshTaskDiscussion() {
  const task = state.inboxTask;
  const nav = navigationSnapshot();
  const fresh = await api('/tasks/' + task.id);
  if (!isNavigationCurrent(nav) || state.inboxTask !== task) return;
  const list = document.querySelector('.hub-comments');
  if (!list || JSON.stringify(task.comments) === JSON.stringify(fresh.comments)) return;
  const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  list.innerHTML = taskDiscussionHtml(fresh);
  if (atBottom) list.scrollTop = list.scrollHeight;
  task.comments = fresh.comments;
}
function renderTaskChat() {
  const task = state.inboxTask;
  const review = task.can_edit && task.status === 'review' && task.reviewer_id === state.user.id;
  const actions = review ? `<div class="hub-review"><strong>Результат на проверке</strong><p>${esc(task.description || '')}</p>
    <button class="button small primary" data-review-status="done">Принять результат</button>
    <button class="button small" data-review-status="working">Вернуть в работу</button></div>` : '';
  const comments = taskDiscussionHtml(task);
  const thread = `<section class="inbox-thread"><div class="inbox-thread-head">
    <button class="icon-btn thread-back" id="back-chats" aria-label="К списку">←</button><span class="chat-logo">${icon('lock')}</span>
    <div><strong>Задача №${task.id} · ${esc(task.title)}</strong><small>Внутреннее обсуждение</small></div>
    <button class="button small" id="hub-open-task">Открыть задачу</button></div>
    ${inboxEvents(inboxData().groups.get('task-' + task.id))}${actions}
    <div class="messages hub-comments">${comments || '<p class="empty">Здесь можно обсудить задачу с коллегами.</p>'}</div>
    ${task.can_comment ? `<form class="composer" id="hub-comment"><textarea data-draft="task-chat-${task.id}" name="body" required maxlength="10000" placeholder="Написать команде" aria-label="Комментарий к задаче"></textarea><div class="composer-bar"><small>Только для команды</small><button class="button primary">Отправить</button></div></form>` : '<p class="desk-empty">Только чтение</p>'}</section>`;
  shell('Центр коммуникаций', '', `<section class="panel inbox has-thread ticket-inbox">${chatListPanel()}${thread}</section>`, {kicker:'Команда'});
  bindChatList();
  document.querySelector('#back-chats').onclick = () => setView('chats');
  document.querySelector('#hub-open-task').onclick = () => TasksUI.open(task.id);
  document.querySelectorAll('[data-review-status]').forEach(button => button.onclick = async () => {
    button.disabled = true;
    const nav = navigationSnapshot();
    try {
      await api('/tasks/' + task.id, {method:'PATCH', body:JSON.stringify({version:task.version,status:button.dataset.reviewStatus})});
      if (isNavigationCurrent(nav)) { await openTaskChat(task.id); updateInboxSoon(); }
    } catch (error) { button.disabled = false; showError(error); }
  });
  const form = document.querySelector('#hub-comment');
  const list = document.querySelector('.hub-comments');
  list.scrollTop = list.scrollHeight;
  if (!form) return;
  bindCtrlEnter('#hub-comment');
  form.onsubmit = async e => {
    e.preventDefault();
    const text = form.elements.body.value.trim();
    if (!text || form.querySelector('button').disabled) return;
    const nav = navigationSnapshot();
    form.querySelector('button').disabled = true;
    try {
      await api(`/tasks/${task.id}/comments`,{method:'POST',body:JSON.stringify({body:text,request_id:form.dataset.requestId ||= crypto.randomUUID()})});
      if (!isNavigationCurrent(nav)) return;
      clearDraft('task-chat-' + task.id);
      await openTaskChat(task.id);
    } catch (error) { if (isNavigationCurrent(nav)) showError(error); }
    finally { form.querySelector('button').disabled = false; }
  };
}
async function reloadAfterDecision(id) {
  const nav = navigationSnapshot();
  if (state.current?.ticket.id !== id || !['detail','ticket-chat'].includes(state.view)) return;
  if (state.view === 'ticket-chat') {
    await openTicketChat(id, state.inboxPane || 'messages');
    updateInboxSoon();
    return;
  }
  await refresh();
  if (isNavigationCurrent(nav)) await openTicket(id);
}
function showInboxPane(mode) {
  const {ticket, estimates = [], messages, read_state} = state.current;
  const staff = state.user.role !== 'customer';
  if (!staff && mode === 'notes') mode = 'messages';
  const previous = state.inboxPane;
  state.inboxPane = mode;
  document.querySelectorAll('[data-hub-pane]').forEach(el => { el.hidden = el.dataset.hubPane !== mode; });
  document.querySelectorAll('[data-hub-tab]').forEach(el => el.setAttribute('aria-pressed',String(el.dataset.hubTab === mode)));
  if (mode === 'notes') {
    loadInternalNotes(ticket.id);
    const mentions = state.notifications.filter(n => n.kind === 'mention' && n.ticket_id === ticket.id && !n.read_at);
    if (mentions.length) Promise.all(mentions.map(n => api('/notifications/' + n.id + '/read',{method:'POST'}))).then(loadNotifications).catch(showError);
  } else if (mode === 'approvals') {
    const host = document.querySelector('.hub-approval');
    if (!host.dataset.ready) {
      host.dataset.ready = '1';
      renderEstimate(ticket, estimates, staff);
      renderAcceptance(ticket, staff);
      renderOperations(true);
      bindDrafts(host);
    }
    const action = host.querySelector('.needs-action');
    if (action) host.scrollTop = Math.max(0, action.offsetTop - 12);
  } else {
    bindConversation('ticket', ticket.id, messages, read_state);
    if (previous !== 'messages') refreshConversation('ticket', ticket.id).catch(showError);
    const box = document.querySelector('#ticket-chat-messages');
    box.scrollTop = box.scrollHeight;
    popLastMessage(box);
  }
  fitConversationViewport();
}
async function openChat(id) {
  const navigation = beginNavigation();
  if(state.view!=='chat'||state.currentChat?.chat?.id!==id)delayedLoading('Общий чат','list');
  try{const detail=await api(`/chats/${id}`);if(!isNavigationCurrent(navigation))return;state.currentChat=detail;state.view='chat';state.error='';render();}
  catch(error){if(isNavigationCurrent(navigation))showError(error);}
}
let ticketChatLoad = 0;
async function openTicketChat(id, mode = 'messages') {
  const navigation = beginNavigation();
  const load = ++ticketChatLoad;
  const accountId = state.user.id;
  const origin = `${state.view}:${state.inboxSection}`;
  try {
    const detail = await api(`/tickets/${id}`);
    if (!isNavigationCurrent(navigation) || load !== ticketChatLoad || state.user?.id !== accountId || `${state.view}:${state.inboxSection}` !== origin) return;
    state.current = detail;
    state.inboxPane = mode;
    state.view = 'ticket-chat';
    state.error = '';
    render();
  } catch (error) { if (isNavigationCurrent(navigation) && load === ticketChatLoad) showError(error); }
}
function threadControls(t) {
  const dispatch = isDispatcher();
  const editable = dispatch && t.status!=='closed';
  const remaining=SupportUI.remaining(t);
  const {logForm,requestForm}=workEntryForms(t,t.assignee_id===state.user.id && t.can_write!==false,remaining);
  return `<aside class="inbox-info space-controls" aria-label="Управление заявкой">
    <div class="info-block"><span class="eyebrow">Заявка №${t.id}</span><strong>${esc(statusNames[t.status])}</strong>
    <small>${t.visibility==='organization'?'Доступна компании':'Личная заявка'}</small>
    <details><summary>Описание</summary><p>${esc(t.description)}</p></details></div>
    ${editable?`<label>Ответственный<select class="field" id="space-owner"><option value="">Не назначен</option>${state.staff.map(x=>`<option value="${x.id}" ${x.id===t.assignee_id?'selected':''}>${esc(staffLabel(x))}</option>`).join('')}</select></label>
    <label>Приоритет<select class="field" id="space-priority">${Object.entries(priorityNames).map(([v,label])=>`<option value="${v}" ${v===(t.priority||'normal')?'selected':''}>${esc(label)}</option>`).join('')}</select></label>`:
    `<div class="info-block"><small>Приоритет · ${esc(priorityNames[t.priority]||'Обычный')}</small>${state.user.role!=='customer'?`<strong>${esc(t.assignee_name||'Не назначен')}</strong>`:''}</div>`}
    ${dispatch?'<button class="button small" id="edit-ticket">Изменить заявку</button>':''}
    ${t.settlement?settlementPanel(t.settlement):`<div class="info-block"><small>Согласовано · ${hours(t.approved_minutes||0)}</small><small>Фактически · ${hours(t.actual_minutes||0)}</small></div>`}
    <div class="ticket-progress"></div>
    ${logForm?`<details id="space-work"><summary>Учёт времени · осталось ${hours(remaining)}</summary>${logForm}${requestForm}</details>`:''}</aside>`;
}
function bindThreadControls(t) {
  const close=()=>document.querySelector('.chat-context-dialog')?.close();
  document.querySelector('#chat-info-toggle').onclick=openChatContext;
  document.querySelector('#edit-ticket')?.addEventListener('click',()=>{close();editTicket(t);});
  document.querySelector('#edit-settlement')?.addEventListener('click',()=>{close();editSettlement(t.settlement);});
  for (const [selector,path,field,original] of [['#space-owner','assignee','assignee_id',t.assignee_id],['#space-priority','priority','priority',t.priority]]) {
    const input=document.querySelector(selector);
    if (!input) continue;
    input.onchange=async ()=>{
      input.disabled=true;
      try {
        await api(`/tickets/${t.id}/${path}`,{method:'PATCH',body:JSON.stringify({[field]:path==='assignee'? Number(input.value)||null:input.value})});
        if (!input.isConnected) return;
        close();
        toast('Заявка обновлена');
        await reloadAfterDecision(t.id);
      } catch(error) { input.value=original||''; showError(error); }
      finally {input.disabled=false;}
    };
  }
  const work=document.querySelector('#space-work');
  if (work) {
    bindDrafts(work);
    bindWorkEntries(t,SupportUI.remaining(t));
  }
  if (t.can_write!==false) renderTicketActions(t,state.current.estimates||[],state.user.role==='admin'||t.assignee_id===state.user.id);
}
function renderTicketChat() {
  const { ticket: t, messages, attachments = [], meeting_summaries = [] } = state.current;
  const staff = state.user.role !== 'customer';
  const viewer = t.can_write === false;
  const canReply = !viewer && t.status !== 'closed';
  const items = timeline(messages, meeting_summaries, m => messageHtml(m, {
    header: `${esc(m.author_name)} · ${date(m.created_at)}`, canReply
  }), attachments).map(entry => entry.html).join('') || '<div class="empty">Сообщений пока нет. Здесь появится переписка по заявке.</div>';
  const files = attachments.length ? `<div class="ticket-chat-files"><details><summary>Файлы заявки · ${attachments.length}</summary>${attachments.map(attachmentLink).join('')}</details></div>` : '';
  const tabs = [['messages',staff ? 'С клиентом' : 'Переписка'], ...(staff ? [['notes','Команда']] : []), ['approvals','Согласование']];
  const thread = `<section class="inbox-thread conversation"><div class="inbox-thread-head"><button type="button" class="icon-btn thread-back" id="back-chats" aria-label="К списку диалогов">←</button><span class="chat-logo" aria-hidden="true">${icon('ticket', 20)}</span><div><strong>№${t.id} · ${esc(t.title)}</strong><small>${esc(t.customer_company || t.customer_name)} · ${esc(statusNames[t.status])}</small></div><button type="button" class="button small" id="open-ticket-card">Карточка</button><button type="button" class="button small chat-info-toggle" id="chat-info-toggle">Детали</button></div>
    <div class="hub-tabs">${tabs.map(([id,label]) => `<button data-hub-tab="${id}" type="button">${id==='notes'?icon('lock',13):''}${label}</button>`).join('')}</div>
    ${inboxEvents(inboxData().groups.get('ticket-'+t.id))}
    <div data-hub-pane="messages" class="hub-public">${files}<div class="messages" id="ticket-chat-messages">${items}</div>${ticketChatComposer(t, viewer, staff)}</div>
    ${staff ? '<div data-hub-pane="notes" id="internal-notes-container" hidden></div>' : ''}
    <div class="hub-approval detail-grid" data-hub-pane="approvals" hidden><div><section class="panel content"><h2>Описание заявки</h2><p>${esc(t.description)}</p></section></div></div></section>`;
  shell('Центр коммуникаций', '', `<section class="panel inbox has-thread ticket-inbox">${chatListPanel(t.id)}${thread}${threadControls(t)}</section>`, { kicker: 'Общение по заявкам' });
  bindChatList();
  document.querySelector('#back-chats').onclick = () => setView('chats');
  bindThreadControls(t);
  document.querySelector('#open-ticket-card').onclick = () => openTicket(t.id);
  bindTicketChatComposer(t, () => openTicketChat(t.id));
  document.querySelectorAll('[data-hub-tab]').forEach(button => button.onclick = () => showInboxPane(button.dataset.hubTab));
  showInboxPane(state.inboxPane || 'messages');
}

function openChatContext() {
  const info = document.querySelector('.inbox-info');
  if (!info) return;
  const trigger = document.activeElement;
  const marker = document.createComment('chat-context');
  info.before(marker);
  const dialog = document.createElement('dialog');
  dialog.className = 'team-dialog chat-context-dialog';
  dialog.setAttribute('aria-labelledby', 'chat-context-title');
  dialog.innerHTML = `<div class="team-dialog-head"><h2 id="chat-context-title">О диалоге</h2><button type="button" class="icon-btn" aria-label="Закрыть окно">${icon('close')}</button></div><div class="team-dialog-body"></div>`;
  dialog.querySelector('.team-dialog-body').append(info);
  document.body.append(dialog);
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-linked-ticket]')) dialog.close();
  }, true);
  const closeOnNavigation = () => dialog.close();
  window.addEventListener('hashchange', closeOnNavigation, { once: true });
  dialog.addEventListener('close', () => {
    window.removeEventListener('hashchange', closeOnNavigation);
    if (marker.isConnected) marker.replaceWith(info);
    dialog.remove();
    if (trigger?.isConnected) trigger.focus();
  });
  dialog.showModal();
}

function chatTimelineHtml({ messages, attachments = [], meeting_summaries = [] }) {
  let lastDay = '';
  return timeline(messages, meeting_summaries, m => {
    const files = attachments.filter(a => a.chat_message_id === m.id);
    const fileNotice = `Прикреплены файлы: ${files.slice().sort((a, b) => a.id - b.id).map(file => file.filename).join(', ')}`.slice(0, 10000);
    const imageOnly = files.length && files.every(file => /\.(png|jpe?g|webp|gif)$/i.test(file.filename));
    return messageHtml(imageOnly && m.body === fileNotice ? { ...m, body: '' } : m, { canReply: true,
      header: `${esc(m.author_name)} · ${new Date(m.created_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`,
      extra: files.map(attachmentLink).join('') });
  }, attachments.filter(file => !file.chat_message_id)).map(entry => {
    const day = new Date(entry.at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    const separator = day !== lastDay ? `<div class="day-separator">${day}</div>` : '';
    lastDay = day;
    return separator + entry.html;
  }).join('') || `<div class="empty">${state.user.role === 'customer' ? 'Начните разговор. Сообщение увидит наша команда.' : 'Начните разговор. Сообщение увидит заказчик.'}</div>`;
}
function bindChatMessageActions({ messages, linked_tickets = [] }) {
  if (state.user.role === 'customer') return;
  document.querySelectorAll('#chat-messages .message').forEach(el => {
    const msg = messages.find(m => m.id === Number(el.dataset.msg));
    if (msg && msg.author_role === 'customer' && !linked_tickets.some(t => t.source_message_id === msg.id) && !el.querySelector('[data-message]')) {
      el.querySelector('.msg-foot').insertAdjacentHTML('beforeend', `<button class="chat-to-ticket" data-message="${msg.id}">${icon('plus', 13)}Создать заявку из сообщения</button>`);
    }
  });
  document.querySelectorAll('[data-message]').forEach(el => el.onclick = () => {
    const msg = messages.find(m => m.id === Number(el.dataset.message));
    const form = document.querySelector('#chat-ticket-form');
    if (!msg || !form) return;
    form.hidden = false; form.elements.message_id.value = msg.id; form.elements.title.value = msg.body.slice(0, 100); form.elements.title.focus();
  });
}
function renderChatDetail() {
  const { chat, messages, participants = [], linked_tickets = [], service_entries = [] } = state.currentChat;
  const staff = state.user.role !== 'customer';
  const dispatcher = isDispatcher();
  const items = chatTimelineHtml(state.currentChat);
  const otherTickets = state.tickets.filter(t => (chat.organization_id ? t.organization_id === chat.organization_id && t.visibility === 'organization' : t.customer_id === chat.customer_id) && !['done', 'closed'].includes(t.status) && !linked_tickets.some(l => l.id === t.id));
  const ticketButton = t => `<button class="linked-ticket" data-linked-ticket="${t.id}"><span>№${t.id} · ${esc(t.title)}</span>${t.status ? `<span class="badge ${esc(t.status)}">${statusNames[t.status]}</span>` : ''}</button>`;
  const assigneeSelect = dispatcher ? `<label class="select-inline"><span>Ведёт</span><select id="chat-assignee" aria-label="Ответственный за чат"><option value="">Без ответственного</option>${state.staff.map(x => `<option value="${x.id}">${esc(staffLabel(x))}</option>`).join('')}</select></label>` : '';
  const info = `<div class="inbox-info" role="complementary" aria-label="О диалоге"><div class="info-block"><span class="eyebrow">${chat.organization_id ? 'Компания' : 'Заказчик'}</span><strong>${esc(chat.customer_name)}</strong></div>${chat.organization_id ? `<div class="info-block"><span class="eyebrow">Участники компании · ${participants.length}</span>${participants.map(p => `<div>${esc(p.name)}</div>`).join('')}<small class="muted">Все участники компании видят эту переписку.</small></div>` : ''}${staff ? `<div class="info-block"><span class="eyebrow">Ответственный</span><strong>${esc(chat.assignee_name || 'Не назначен')}</strong></div>` : ''}${linked_tickets.length ? `<div class="info-block"><span class="eyebrow">Заявки из этого чата <span>${linked_tickets.length}</span></span>${linked_tickets.map(ticketButton).join('')}</div>` : ''}${otherTickets.length ? `<div class="info-block"><span class="eyebrow">Открытые заявки <span>${otherTickets.length}</span></span>${otherTickets.slice(0, 5).map(ticketButton).join('')}</div>` : ''}${staff ? serviceBlock(service_entries) : ''}</div>`;
  const thread = `<section class="inbox-thread"><div class="inbox-thread-head"><button class="icon-btn thread-back" id="back-chats" aria-label="К списку диалогов">←</button><span class="chat-logo" aria-hidden="true">${initials(staff ? chat.customer_name : 'EdVion Desk')}</span><div><strong>${esc(chat.organization_id ? chat.customer_name : staff ? chat.customer_name : 'Служба поддержки')}</strong><small>${chat.organization_id ? `Чат всей компании · ${participants.length} ${plural(participants.length, ['участник', 'участника', 'участников'])} · ` : ''}${messages.length} ${plural(messages.length, ['сообщение', 'сообщения', 'сообщений'])}</small></div>${staff ? `<button class="button small" type="button" id="open-service-form">${icon('clock', 14)}Учесть время</button>` : ''}${assigneeSelect}<button type="button" class="icon-btn chat-info-toggle" id="chat-info-toggle" aria-label="О диалоге и связанных заявках">${icon('alert', 18)}</button></div>${inboxEvents(inboxData().groups.get('chat-'+chat.id))}<div class="messages" id="chat-messages">${items}</div><form class="composer" id="chat-message-form">${replyBar('chat', chat.id)}<label class="visually-hidden" for="chat-body">Сообщение</label><textarea id="chat-body" data-draft="chat-${chat.id}" name="body" required maxlength="10000" placeholder="${staff ? `Ответить: ${esc(chat.customer_name)}` : 'Напишите сообщение команде…'}"></textarea><div class="composer-files" id="chat-files"></div><div class="composer-bar"><label class="upload-label">${icon('paperclip', 15)}Файлы<input name="files" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.doc,.docx,.xls,.xlsx,.csv,.zip"></label><span class="composer-hint">Ctrl + Enter — отправить</span><button class="button primary">Отправить</button></div></form></section>`;
  shell('Центр коммуникаций', '', `<section class="panel inbox has-thread">${chatListPanel(chat.id)}${thread}${info}</section>`, { kicker: chat.organization_id ? 'Общий чат компании с командой поддержки' : staff ? 'Переписка без привязки к заявке' : 'Личный кабинет' });
  bindChatList();
  document.querySelector('#chat-info-toggle').onclick = openChatContext;
  document.querySelectorAll('[data-linked-ticket]').forEach(el => el.onclick = () => openTicketChat(Number(el.dataset.linkedTicket)));
  if (staff) {
    document.querySelector('#chat-message-form').insertAdjacentHTML('afterend', '<form class="form chat-ticket-form" id="chat-ticket-form" hidden><strong>Новая заявка из чата</strong><label>Тема<input class="field" name="title" required minlength="3" maxlength="140"></label><input type="hidden" name="message_id"><div class="row"><button class="button primary">Создать заявку</button><button class="button" type="button" id="cancel-chat-ticket">Отмена</button></div></form>' + serviceForm(chatServiceTarget(chat), service_entries));
    bindChatMessageActions(state.currentChat);
    document.querySelector('#cancel-chat-ticket').onclick = () => document.querySelector('#chat-ticket-form').hidden = true;
    document.querySelector('#chat-ticket-form').onsubmit = async e => { e.preventDefault(); const button = e.target.querySelector('button.primary'); button.disabled = true; try { const data = Object.fromEntries(new FormData(e.target)); const ticket = await api(`/chats/${chat.id}/tickets`, { method: 'POST', body: JSON.stringify({ title: data.title, message_id: Number(data.message_id) }) }); await refresh(); state.inboxSection='all'; await openTicketChat(ticket.id); } catch (error) { showError(error); } };
  }
  if (staff) bindServiceForm(chatServiceTarget(chat));
  document.querySelector('#back-chats')?.addEventListener('click', () => setView('chats'));
  if (dispatcher) { document.querySelector('#chat-assignee').value = chat.assignee_id || ''; document.querySelector('#chat-assignee').onchange = async e => { try { await api(`/chats/${chat.id}/assignee`, { method: 'PATCH', body: JSON.stringify({ assignee_id: e.target.value ? Number(e.target.value) : null }) }); await refresh(); await openChat(chat.id); } catch (error) { showError(error); } }; }
  bindCtrlEnter('#chat-message-form');
  document.querySelector('#chat-message-form').onsubmit = async e => { e.preventDefault(); if (!e.target.elements.body.value.trim() && !e.target.elements.files.files.length) return showError(new Error('Введите сообщение или прикрепите файл')); const button = e.target.querySelector('button.primary'); button.disabled = true; const requestId = e.target.dataset.requestId || (e.target.dataset.requestId = crypto.randomUUID()); try { const files = [...e.target.elements.files.files]; const message = await api(`/chats/${chat.id}/messages`, { method: 'POST', body: JSON.stringify({ body: e.target.elements.body.value.trim() || `Прикреплены файлы: ${files.map(file => file.name).join(', ')}`.slice(0, 10000), request_id: requestId, reply_to_id: replyToId('chat', chat.id) }) }); clearDraft(`chat-${chat.id}`); state.replyTo = null; for (const file of files) { await upload(`/chats/${chat.id}/attachments`, file, { message_id: message.id }); e.target.querySelector('[data-remove-file="0"]').click(); } await finishInboxSend(e.target, 'chat', chat.id); } catch (error) { showError(error); } finally { button.disabled = false; } };
  document.querySelector('#chat-messages').scrollTop = document.querySelector('#chat-messages').scrollHeight;
  popLastMessage(document.querySelector('#chat-messages'));
  bindChatFiles();
  bindConversation('chat', chat.id, messages, state.currentChat.read_state);
}
function renderTeam() { TeamUI.render(); }
function renderProfile(){
  const p=state.profile;
  if(!p)return;
  if(state.user.role==='customer'){
    shell('Мой профиль','',`<div class="profile-layout"><section class="panel content profile-main"><div class="profile-heading customer-profile-heading">${avatar(p,'large')}<div><span class="eyebrow">КАБИНЕТ ЗАКАЗЧИКА</span><h2>${esc(p.name)}</h2><p>${esc(p.company_name||'Добавьте название компании')}</p><small>${esc(p.email)}</small></div></div><form class="form" id="customer-profile-form"><label>Ваше имя<input class="field" name="name" required minlength="2" maxlength="100" autocomplete="name" value="${esc(p.name)}"></label><label>Компания или команда<input class="field" name="company_name" maxlength="150" autocomplete="organization" placeholder="Например, Студия Север" value="${esc(p.company_name)}"></label><label>Контактный телефон<input class="field" name="phone" type="tel" maxlength="40" autocomplete="tel" placeholder="+7 999 123-45-67" value="${esc(p.phone)}"></label><label>Одобрять стоимость автоматически — до, ₽<input class="field" name="auto_approve_rub" type="number" min="0" max="10000000" step="1" placeholder="0" value="${p.auto_approve_rub || ''}"><small>Небольшие задачи в пределах лимита уйдут в работу сразу, без вашего подтверждения. Пусто или 0 — всегда спрашивать.</small></label><p class="profile-hint">Email для входа: <strong>${esc(p.email)}</strong></p><div class="profile-actions"><button class="button primary">Сохранить изменения</button><span id="profile-saved" role="status"></span></div></form></section><div class="profile-note"><span class="eyebrow">НА СВЯЗИ С КОМАНДОЙ</span><h2>Ваши обращения в одном месте</h2><p>Имя и название компании помогут команде узнавать ваши задачи в заявках и общем чате. Контактный телефон доступен только вам в этом кабинете.</p><div class="profile-facts"><div><strong>${state.tickets.length}</strong><span>заявок</span></div><div><strong>${state.chats.length}</strong><span>общих чатов</span></div></div></div></div>`);
    if(state.organizations[0]){document.querySelector('.customer-profile-heading p').textContent=state.organizations[0].name;document.querySelector('#customer-profile-form [name="company_name"]').parentElement.innerHTML=`Компания <strong>${esc(state.organizations[0].name)}</strong><input type="hidden" name="company_name" value="${esc(p.company_name)}"><small>Состав компании управляется в разделе «Моя компания».</small>`;}
    bindProfileDraft(document.querySelector('#customer-profile-form'));
    mountPushCard();
    document.querySelector('#customer-profile-form').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;try{const data=Object.fromEntries(new FormData(e.target));data.auto_approve_rub=Number(data.auto_approve_rub||0);state.profile=await api('/customer-profile/me',{method:'PATCH',body:JSON.stringify(data)});state.user.name=state.profile.name;state.error='';clearProfileDraft();renderProfile();document.querySelector('#profile-saved').textContent='✓ Изменения сохранены';}catch(error){showError(error);}};
    return;
  }
  shell('Мой профиль','',`<div class="profile-layout"><section class="panel content profile-main"><div class="profile-heading"><div>${avatar(p,'large')}<label class="avatar-upload" for="avatar-file">Загрузить фото</label><input id="avatar-file" class="visually-hidden" type="file" aria-label="Загрузить фото профиля" accept="image/png,image/jpeg,image/webp">${p.avatar_url?'<button class="avatar-remove" id="avatar-remove">Удалить фото</button>':''}</div><div><span class="eyebrow">ПРОФИЛЬ СОТРУДНИКА</span><h2>${esc(p.name)}</h2><p>${esc([(p.functions||[p.team_role]).filter(Boolean).map(c=>state.teamWorkspace?.functions.find(f=>f.code===c)?.name||teamRoleNames[c]||c).join(', '),p.job_title].filter(Boolean).join(' · ')||'Укажите должность')}</p><small>${esc(p.email)}</small></div></div><form class="form" id="profile-form"><label>ФИО<input class="field" name="name" required minlength="2" maxlength="100" autocomplete="name" value="${esc(p.name)}"></label><label>Должность<input class="field" name="job_title" maxlength="100" placeholder="Например, ведущий разработчик" value="${esc(p.job_title)}"></label><label>О себе<textarea name="bio" maxlength="1000" placeholder="Чем вы помогаете заказчикам, ваш опыт и специализация">${esc(p.bio)}</textarea></label><div class="profile-actions"><button class="button primary">Сохранить изменения</button><span id="profile-saved" role="status"></span></div></form></section><aside class="profile-note"><span class="eyebrow">КАК ЭТО РАБОТАЕТ</span><h2>Ваш профиль для команды</h2><p>Имя, должность, описание и фотография доступны вашим коллегам. Заказчики общаются с единым контактом «Служба поддержки».</p><p>Подойдёт PNG, JPEG или WebP до 2 МБ. Изображение автоматически подстроится под кабинет.</p></aside></div>`);
  bindProfileDraft(document.querySelector('#profile-form'));
  mountPushCard();
  document.querySelector('#profile-form').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;try{state.profile=await api('/profile/me',{method:'PATCH',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});state.user.name=state.profile.name;state.error='';clearProfileDraft();renderProfile();document.querySelector('#profile-saved').textContent='✓ Изменения сохранены';}catch(error){showError(error);}};
  document.querySelector('#avatar-file').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>2_000_000){showError(new Error('Фото должно быть меньше 2 МБ'));return;}try{const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Не удалось прочитать файл'));reader.readAsDataURL(file);});state.profile=await api('/profile/me/avatar',{method:'POST',body:JSON.stringify({data_url:dataUrl})});await refresh();setView('profile');}catch(error){showError(error);}};
  document.querySelector('#avatar-remove')?.addEventListener('click',async()=>{try{state.profile=await api('/profile/me/avatar',{method:'DELETE'});await refresh();setView('profile');}catch(error){showError(error);}});
}
const deliveryColumns = {banner:'В кабинете',push:'Push',email:'Почта',telegram:'Telegram',max:'MAX'};
function scheduleEditor(info) {
  const values=info.draft?.schedule||info.notices.schedule;
  const labels=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  const zones=info.notices.zones;
  const names={'Europe/Minsk':'Минск','Europe/Moscow':'Москва','Asia/Almaty':'Алматы','Asia/Yekaterinburg':'Екатеринбург','Asia/Vladivostok':'Владивосток','Asia/Novosibirsk':'Новосибирск','Europe/Kaliningrad':'Калининград'};
  const list=[...new Set([...Object.keys(names),...zones])].filter(zone=>zones.includes(zone));
  return `<section class="schedule-box">
    <div class="schedule-heading"><label><input type="checkbox" name="scheduled" ${values.enabled?'checked':''}> Получать уведомления по расписанию</label>
    <button class="button small primary" type="submit">Сохранить</button></div>
    <p class="muted" data-schedule-note></p>
    <div data-schedule-fields ${values.enabled?'':'hidden'}>
      <div class="schedule-days" role="group" aria-label="Дни доставки">
        ${labels.map((label,i)=>`<label><input name="weekdays" type="checkbox" value="${i}" ${values.days.includes(i)?'checked':''}><span>${label}</span></label>`).join('')}
        <button type="button" class="delivery-link" data-days="5">Будни</button>
        <button type="button" class="delivery-link" data-days="7">Все дни</button>
      </div>
      <div class="schedule-times"><label>С<input type="time" class="field" name="starts" required value="${values.start}"></label>
      <label>До<input type="time" class="field" name="ends" required value="${values.end}"></label>
      <label>Часовой пояс<select name="zone" class="field">${list.map(zone=>`<option value="${esc(zone)}" ${zone===values.zone?'selected':''}>${esc(names[zone]||zone.replaceAll('_',' '))}</option>`).join('')}</select></label></div>
      <p class="schedule-hint" data-local-time></p>
      <details class="schedule-exceptions">
        <summary>Сразу вне рабочего времени <span data-rule-count></span></summary>
        <p class="muted">Достаточно одного совпадения. Остальные события подождут до начала смены. Уведомления придут только по включённым ниже каналам.</p>
        <div>${Object.entries(info.notices.exceptions).map(([id,title])=>`<label><input type="checkbox" name="immediate" value="${esc(id)}" ${values.immediate.includes(id)?'checked':''}>${esc(title)}</label>`).join('')}</div>
        <button type="button" class="delivery-link" data-clear-rules>Отложить всё до начала смены</button>
      </details>
    </div><span class="schedule-status" role="status"></span>
  </section>`;
}
function deliverySchedule(form) {
  const f=form.elements;
  return {enabled:f.scheduled.checked,immediate:[...form.querySelectorAll('[name=immediate]:checked')].map(el=>el.value),zone:f.zone.value,days:[...form.querySelectorAll('[name=weekdays]:checked')].map(el=>Number(el.value)),start:f.starts.value,end:f.ends.value};
}
function paintSchedule(form) {
  const schedule=deliverySchedule(form);
  const fields=form.querySelector('[data-schedule-fields]');
  fields.hidden=!schedule.enabled;
  form.querySelector('[data-rule-count]').textContent=schedule.immediate.length?`Выбрано · ${schedule.immediate.length}`:'Без исключений';
  for (const child of fields.querySelectorAll('input,select')) child.disabled=!schedule.enabled;
  const overnight=schedule.start>schedule.end;
  const problem=!schedule.enabled?'':!schedule.days.length?'Выберите хотя бы один рабочий день.':schedule.start===schedule.end?'Начало и конец смены должны различаться.':'';
  form.querySelector('[data-schedule-note]').textContent=schedule.enabled?
    'В начале смены придёт одна сводка непрочитанного за ночь и выходные в каждом выбранном канале. История доступна всегда.':
    'Без ограничений по дням и времени. Включите расписание, чтобы получать сводку в начале смены.';
  const local=form.querySelector('[data-local-time]');
  local.classList.toggle('schedule-error',!!problem);
  let clock='';
  try {clock=new Intl.DateTimeFormat('ru-RU',{timeZone:schedule.zone,weekday:'short',hour:'2-digit',minute:'2-digit'}).format(new Date());} catch {}
  local.textContent=problem||[clock?'Сейчас в выбранном часовом поясе '+clock:'',overnight?'Смена завершится на следующий день. Выберите дни начала смены.':''].filter(Boolean).join(' · ');
  return !problem;
}
async function loadNoticeSummary() {
  const slot=document.querySelector('[data-notice-summary]');
  if (!slot) return;
  try {
    const data=await api('/notice-summary');
    if (!slot.isConnected) return;
    if (!data.groups?.length) {slot.replaceChildren();return;}
    const opened=slot.querySelector('details')?.open;
    slot.innerHTML=`<details class="notice-brief" ${opened?'open':''}><summary>${esc(data.title)} · ${date(data.created_at)}</summary>
      <div>${data.groups.map((g,i)=>`<button class="attention-row" data-brief-item="${i}"><span><strong>${esc(g.title)} · ${g.count}</strong><span>${esc(g.text)}</span></span>${icon('arrow',14)}</button>`).join('')}</div>
      <button type="button" class="button small" data-dismiss-brief>Скрыть сводку</button></details>`;
    slot.querySelectorAll('[data-brief-item]').forEach(button=>button.onclick=()=>{
      const g=data.groups[Number(button.dataset.briefItem)];
      if (g.target==='ticket') return openTicketChat(g.id);
      if (g.target==='chat') return openChat(g.id);
      document.querySelector(g.id==='balance_low'?'[data-nav="billing"]':'[data-nav="timesheet"]')?.click();
    });
    slot.querySelector('[data-dismiss-brief]').onclick=async()=>{
      try {await api('/notice-summary?created_at='+encodeURIComponent(data.created_at),{method:'DELETE'});slot.replaceChildren();}
      catch(error){showError(error);}
    };
  } catch(error) {if (slot.isConnected) slot.textContent=error.message;}
}
function deliveryMatrix(prefs) {
  const items=Object.entries(prefs.groups).map(([id,title])=>`<div class="delivery-row">
    <strong>${esc(title)}</strong>${Object.entries(deliveryColumns).map(([key,label])=>`
      <label data-channel="${key}"><input type="checkbox" aria-label="${esc(title)} · ${label}" data-route="${id}" value="${key}" ${prefs.routes[id].includes(key)?'checked':''}><span>${label}</span></label>`).join('')}</div>`).join('');
  return `    <div class="delivery-row delivery-header"><strong>Событие</strong>${Object.values(deliveryColumns).map(label=>`<span>${label}</span>`).join('')}</div>
    ${items}
`;
}

function renderStandardImpact(panel, result, profile){
  const sections={changed:'Изменятся каналы',personal:'Сохранятся личные настройки',
    suggested:'Изменятся только рекомендации',unchanged:'Без изменений по роли'};
  const delta=(change,labels)=>[['added','+'],['removed','−']].map(([key,sign])=>
    change[key]?.length?`${sign} ${change[key].map(id=>labels[id]).join(', ')}`:'').filter(Boolean).join(' · ');
  const total=Object.values(result.people).reduce((n,list)=>n+list.length,0);
  panel.innerHTML=`<strong>Кого затронет изменение</strong>
    <p class="muted">${total?'Учитываются активные пользователи и все их роли. Отправка зависит от подключённых каналов.':'Сейчас у этой роли нет активных пользователей.'}</p>
    ${total>5?'<input type="search" class="field" placeholder="Найти по имени или почте" aria-label="Поиск пользователей">':''}
    ${Object.entries(sections).map(([key,title])=>{
      const list=result.people[key];
      if(!list.length&&key!=='changed'&&key!=='personal')return '';
      if(!list.length)return `<div class="impact-empty">${title} · 0</div>`;
      return `<details data-impact="${key}" ${key==='changed'||total<=5?'open':''}>
        <summary>${title} · <span>${list.length}</span></summary>
        <div class="impact-list">${list.map(person=>`<div data-person>
          <strong>${esc(person.name)}</strong> <small>${esc(person.email)} · ${esc(person.profile)}</small>
          ${Object.entries(person.routes).map(([id,change])=>`<div>${esc(profile.groups[id])} · ${esc(delta(change,deliveryColumns))}</div>`).join('')}
          ${person.immediate.added?`<div>При включении расписания · ${esc(delta(person.immediate,profile.exceptions))}</div>`:''}
        </div>`).join('')}</div>
      </details>`;
    }).join('')}`;
  const search=panel.querySelector('input');
  if(search){
    search.onchange=e=>e.stopPropagation();
    search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
    search.oninput=()=>{
      const q=search.value.trim().toLowerCase();
      for(const section of panel.querySelectorAll('details')){
        let matches=0;
        for(const row of section.querySelectorAll('[data-person]')){
          row.hidden=!row.textContent.toLowerCase().includes(q);
          if(!row.hidden)matches++;
        }
        section.querySelector('summary span').textContent=matches;
        section.open=!!matches;
      }
    };
  }
}

function bindStandardEditor(info){
  const box=document.querySelector('#standard-editor');
  if(!box)return;
  const slot=box.querySelector('[data-standards]');
  let profiles, role, dirty=false, busy=false;
  async function load(){
    if(!box.open||profiles||busy)return;
    busy=true;
    slot.textContent='Загружаем настройки ролей…';
    try {
      profiles=await api('/notification-profiles');
      role=Object.keys(profiles)[0];
      draw();
    } catch(error){slot.textContent=error.message;}
    finally {busy=false;}
  }
  box.ontoggle=load;
  function draw(){
    const profile=profiles[role];
    slot.innerHTML=`<p class="muted">Стандарт действует для пользователей без сохранённых настроек. При совмещении ролей каналы и исключения объединяются. Личные настройки, время работы и подключения сохраняются.</p>
      <label class="standard-role">Роль<select class="field" name="standardRole">${Object.entries(profiles).map(([id,p])=>`<option value="${esc(id)}" ${id===role?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
      <form class="delivery-form">
        ${deliveryMatrix(profile)}
        <details class="schedule-exceptions">
          <summary>Сразу вне рабочего времени <span></span></summary>
          <p class="muted">Эти исключения предлагаются при включении расписания. Действуют только отмеченные выше каналы.</p>
          <div>${Object.entries(profile.exceptions).map(([key,title])=>`<label><input type="checkbox" name="standardImmediate" value="${esc(key)}" ${profile.immediate.includes(key)?'checked':''}>${esc(title)}</label>`).join('')}</div>
        </details>
        <section class="standard-impact" hidden></section>
        <div class="delivery-tools"><button class="button primary small" type="submit" disabled>Сохранить стандарт</button>
          <button type="button" class="button small" data-reset>Исходные настройки</button>
          <button type="button" class="delivery-link" data-cancel>Отменить правки</button>
          <span role="status"></span></div>
      </form>`;
    const select=slot.querySelector('select'), form=slot.querySelector('form');
    const status=form.querySelector('[role=status]'), submit=form.querySelector('[type=submit]');
    const routes=[...form.querySelectorAll('[data-route]')], exceptions=[...form.querySelectorAll('[name=standardImmediate]')];
    const count=()=>form.querySelector('summary span').textContent='Выбрано · '+exceptions.filter(el=>el.checked).length;
    count();
    select.onchange=()=>{
      if(dirty&&!confirm('Отменить несохранённые изменения и открыть другую роль?')){select.value=role;return;}
      dirty=false;role=select.value;draw();
    };
    const panel=form.querySelector('.standard-impact');
    const draftStandard=()=>{
      const data={revision:profile.revision,immediate:exceptions.filter(el=>el.checked).map(el=>el.value),
        routes:Object.fromEntries(Object.keys(profile.groups).map(k=>[k,routes.filter(el=>el.dataset.route===k&&el.checked).map(el=>el.value)]))};
      return data;
    };
    let preview, timer, version=0;
    function refreshImpact(){
      preview=null;
      submit.disabled=true;
      const current=++version;
      clearTimeout(timer);
      panel.hidden=false;
      panel.textContent='Проверяем, у кого изменятся настройки…';
      status.textContent='';
      timer=setTimeout(async()=>{
        if(!panel.isConnected)return;
        try{
          const result=await api('/notification-profiles/'+role+'/preview',{method:'POST',body:JSON.stringify(draftStandard())});
          if(current!==version||!panel.isConnected)return;
          if(!result.modified){
            dirty=false;
            panel.textContent='Настройки совпадают с действующим стандартом.';
            return;
          }
          renderStandardImpact(panel,result,profile);
          preview=result.preview;
          submit.disabled=false;
          if(!status.textContent)status.textContent='Проверьте изменения перед сохранением';
        }catch(error){
          if(current!==version)return;
          panel.innerHTML=`<p>${esc(error.message)}</p><button type="button" class="delivery-link">Повторить проверку</button>`;
          panel.querySelector('button').onclick=refreshImpact;
        }
      },250);
    }
    form.onchange=()=>{dirty=true;count();refreshImpact();};
    form.querySelector('[data-cancel]').onclick=()=>{dirty=false;draw();};
    form.querySelector('[data-reset]').onclick=()=>{
      routes.forEach(el=>el.checked=profile.original.routes[el.dataset.route].includes(el.value));
      exceptions.forEach(el=>el.checked=profile.original.immediate.includes(el.value));
      form.onchange();
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      if(busy||!dirty)return;
      if(!preview)return;
      const data={...draftStandard(),preview};
      busy=true;
      const controls=slot.querySelectorAll('input,button,select');
      controls.forEach(el=>el.disabled=true);
      try{
        const result=await api('/notification-profiles/'+role,{method:'PUT',body:JSON.stringify(data)});
        profiles[role]=result.standard;
        preview=null;
        panel.hidden=true;
        panel.replaceChildren();
        dirty=false;
        if(!box.isConnected)return;
        if(role==='admin'){
          info.notices=result.personal;
          document.querySelector('#delivery-form').outerHTML=deliveryOptions(info);
          bindDeliveryOptions(info);
        }
        status.textContent='Стандарт сохранён · '+profile.name;
      }catch(error){
        refreshImpact();
        status.textContent=error.message;
      }finally{busy=false;controls.forEach(el=>el.disabled=false);submit.disabled=!dirty||!preview;}
    };
  }
}

function deliveryOptions(info) {
  const prefs=info.notices;
  const connected=new Set(info.links.filter(l=>l.enabled).map(l=>l.provider));
  const mail=prefs.email_mode==='smtp'?'SMTP настроен':prefs.email_mode==='file'?'Тестовая почта · только файлы':'Сервер не настроен';
  const switches = ['email','telegram','max'].map(key=>{
    const checked=key==='email'?prefs.email_enabled:[key,'both'].includes(prefs.bot_channel);
    const blocked=key!=='email' && !connected.has(key);
    return `<label class="delivery-master"><input type="checkbox" data-master="${key}" ${checked?'checked':''} ${blocked?'disabled':''}>
      <span>${deliveryColumns[key]}<small>${key==='email'?esc(prefs.email)+' · '+mail:blocked?'Подключите ниже':'Аккаунт привязан'}</small></span></label>`;
  }).join('');
  return `<form class="panel content delivery-form" id="delivery-form">
    <h2>Уведомления по заявкам и чатам</h2>
    <p class="muted">Отметьте события для каждого канала. Серые столбцы пока не активны. Вся история сохраняется в центре коммуникаций.</p>
    <section class="notice-profile">
      <div class="notice-profile-head"><strong>Ваш профиль · ${esc(prefs.profile.name)}</strong><span data-profile-state></span></div>
      <p>Все события видны в кабинете. Можно изменить любую отметку ниже. Расписание и подключения сохранятся.</p>
      <details><summary>Что входит в профиль</summary>
        ${Object.entries(deliveryColumns).map(([key,title])=>`<p><b>${title}</b> · ${esc(Object.keys(prefs.groups).filter(k=>prefs.profile.routes[k].includes(key)).map(k=>prefs.groups[k]).join(', ')||'Нет событий')}</p>`).join('')}
        <p><b>Вне рабочего времени</b> · ${esc(prefs.profile.immediate.map(k=>prefs.exceptions[k]).join(', ')||'Всё до начала смены')}</p>
      </details>
      <div class="delivery-tools">
        <button type="button" class="button small" data-role-apply>Применить профиль</button>
        <button type="button" class="delivery-link" data-role-undo hidden>Отменить применение</button>
      </div>
      <small class="muted">Профиль заменит отметки событий и исключения из расписания. Изменения вступят в силу после сохранения.</small>
    </section>
    ${scheduleEditor(info)}
    <div class="delivery-masters">${switches}</div>
    ${prefs.local_only?'<p class="delivery-warning">Локальный режим. Напоминания приходят только в кабинет. Выбор каналов сохранится для подключения.</p>':''}
    <div class="delivery-tools"><button type="button" class="button small" data-preset="reminders">Только напоминания</button>
    <button type="button" class="button small" data-preset="all">Все события</button>
    <button type="button" class="button small" data-preset="none">Снять все отметки</button></div>
    ${deliveryMatrix(prefs)}
    <p class="muted">«В кабинете» управляет всплывающими уведомлениями и звуком. Push требует подписки на устройстве. Письма отправляются, если событие ещё не прочитано. <button class="delivery-link" type="button" data-open-profile>Push и ежемесячная сводка</button></p>
    <div class="delivery-tools"><button type="submit" class="button primary">Сохранить настройки</button><span data-delivery-status role="status"></span></div>
  </form>`;
}
function bindDeliveryOptions(info) {
  const form=document.querySelector('#delivery-form');
  const status=form.querySelector('[data-delivery-status]');
  const note=text=>{status.textContent=text;form.querySelector('.schedule-status').textContent=text;};
  const fields=[...form.querySelectorAll('[data-route]')];
  const profile=info.notices.profile;
  const exceptions=[...form.querySelectorAll('[name=immediate]')];
  const undo=form.querySelector('[data-role-undo]');
  const master=key=>form.querySelector(`[data-master="${key}"]`);
  const update=()=>{
    const same=fields.every(el=>el.checked===profile.routes[el.dataset.route].includes(el.value));
    const exact=exceptions.every(el=>el.checked===profile.immediate.includes(el.value));
    form.querySelector('[data-profile-state]').textContent=!same?'Личные настройки':
      exact?'По профилю':form.elements.scheduled.checked?'Свои исключения':'Каналы по профилю';
    for (const input of fields) {
      const control=master(input.value);
      input.parentElement.classList.toggle('channel-inactive',Boolean(control && (!control.checked || control.disabled)));
    }
  };
  const draft=()=>{
    const routes=Object.fromEntries(Object.keys(info.notices.groups).map(k=>[k,fields.filter(el=>el.dataset.route===k&&el.checked).map(el=>el.value)]));
    const selected=['telegram','max'].filter(key=>master(key).checked);
    const schedule=deliverySchedule(form);
    if(!schedule.enabled && (!schedule.days.length || !schedule.start || !schedule.end || schedule.start===schedule.end)){
      Object.assign(schedule,info.notices.schedule,{enabled:false});
    }
    return {routes,schedule,email_enabled:master('email').checked,bot_channel:selected.length===2?'both':selected[0]||'off'};
  };
  if (info.draft) {
    for (const input of fields) input.checked=info.draft.routes[input.dataset.route].includes(input.value);
    for (const key of ['email','telegram','max']) master(key).checked=key==='email'?info.draft.email_enabled:[key,'both'].includes(info.draft.bot_channel);
    status.textContent='Есть несохранённые изменения';
  }
  update();
  paintSchedule(form);
  form.onchange=()=>{update();paintSchedule(form);info.draft=draft();note('Есть несохранённые изменения');};
  const applyProfile=({routes,immediate})=>{
    fields.forEach(el=>el.checked=routes[el.dataset.route].includes(el.value));
    exceptions.forEach(el=>el.checked=immediate.includes(el.value));
    form.onchange();
  };
  let previous;
  form.querySelector('[data-role-apply]').onclick=()=>{
    const data=draft();
    previous={routes:data.routes,immediate:data.schedule.immediate};
    applyProfile(profile);
    undo.hidden=false;
    note('Профиль применён. Проверьте настройки и сохраните.');
  };
  undo.onclick=()=>{
    applyProfile(previous);
    undo.hidden=true;
    note('Применение профиля отменено');
  };
  form.querySelector('[data-clear-rules]').onclick=()=>{
    form.querySelectorAll('[name=immediate]').forEach(input=>input.checked=false);
    form.onchange();
  };
  form.querySelectorAll('[data-days]').forEach(button=>button.onclick=()=>{
    form.querySelectorAll('[name=weekdays]').forEach(input=>input.checked=Number(input.value)<Number(button.dataset.days));
    form.onchange();
  });
  form.querySelectorAll('[data-preset]').forEach(button=>button.onclick=()=>{
    const preset=button.dataset.preset;
    fields.forEach(input=>input.checked=preset==='all'||(preset==='reminders'&&['replies','approvals','escalations'].includes(input.dataset.route)));
    form.onchange();
  });
  form.querySelector('[data-open-profile]').onclick=()=>setView('profile');
  form.onsubmit=async e=>{
    e.preventDefault();
    if (!paintSchedule(form)) {form.querySelector('.schedule-box').scrollIntoView({block:'center'});return;}
    const buttons=form.querySelectorAll('[type=submit]');
    const data=draft();
    buttons.forEach(b=>b.disabled=true);
    try {
      const saved=await api('/notification-preferences',{method:'PUT',body:JSON.stringify(data)});
      info.notices=saved;info.channel=saved.bot_channel;
      if(JSON.stringify(data)===JSON.stringify(draft())) {
        delete info.draft;
        undo.hidden=true;
        note('Настройки сохранены');
      }
    } catch (error) {note(error.message);}
    finally {buttons.forEach(b=>b.disabled=false);}
  };
}
async function openMessengers(){
  const nav=beginNavigation();
  delayedLoading('Уведомления','list');
  try {
    const [bots,notices]=await Promise.all([api('/bots'),api('/notification-preferences')]);
    if(!isNavigationCurrent(nav)) return;
    state.bots={...bots,notices};state.view='messengers';state.error='';render();
  } catch(error){if(isNavigationCurrent(nav))showError(error);}
}
function renderMessengers(){
  const info=state.bots;
  if(!info)return;
  const labels={telegram:'Telegram',max:'MAX',both:'Оба мессенджера',off:'Выключены'};
  const cards=info.providers.map(p=>{
    const link=info.links.find(l=>l.provider===p.provider);
    const pairing=state.pairings?.[p.provider];
    return `<section class="panel content messenger-card"><div class="messenger-header"><h2>${labels[p.provider]}</h2><span class="badge ${link?'working':'waiting'}">${link?'Подключён':p.configured?'Доступен':'Не настроен'}</span></div><p>${link?`Подключён: <strong>${esc(link.display_name)}</strong>. ${link.enabled?'Аккаунт связан с кабинетом.':'Доставка остановлена. Откройте бота и отправьте /start.'}`:p.configured?'Заявки и переписка в вашем мессенджере.':'Бот пока не настроен. Выбор событий можно сохранить заранее.'}</p>${link?`<button class="button" data-unlink="${p.provider}">Отключить ${labels[p.provider]}</button>`:p.configured?`<button class="button primary" data-pair="${p.provider}">${pairing?'Получить новый код':'Подключить '+labels[p.provider]}</button>`:''}${pairing?`<div class="form"><p>1. <a href="${esc(pairing.url)}" target="_blank" rel="noopener noreferrer">Откройте бота</a> и отправьте ему команду ниже. Она действует 10 минут.</p><label>Команда подключения<input class="field" readonly value="${esc(pairing.command)}" aria-label="Команда подключения ${labels[p.provider]}"></label><p>2. Бот пришлёт код подтверждения. Введите его здесь, чтобы завершить подключение.</p></div>`:''}${!link&&p.configured&&(pairing||info.pending.some(x=>x.provider===p.provider))?`<form class="form" style="margin-top:18px" data-confirm="${p.provider}"><label>Код подтверждения из бота<input class="field" name="code" required minlength="6" maxlength="6" pattern="[a-fA-F0-9]{6}" autocomplete="off" placeholder="6 символов"></label><button class="button">Подтвердить подключение</button></form>`:''}</section>`;
  }).join('');
  shell('Уведомления и мессенджеры','',`${state.user.role==='admin'?'<details class="panel content" id="standard-editor"><summary>Стандарты уведомлений по ролям</summary><div data-standards></div></details>':''}${deliveryOptions(info)}<h2>Подключение мессенджеров</h2><div class="detail-grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))">${cards}</div>`);
  bindDeliveryOptions(info);
  bindStandardEditor(info);
  document.querySelectorAll('[data-pair]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{const p=button.dataset.pair;const pairing=await api(`/bots/${p}/pairing`,{method:'POST'});state.pairings={...state.pairings,[p]:pairing};state.error='';renderMessengers();}catch(error){showError(error);}});
  document.querySelectorAll('[data-confirm]').forEach(form=>form.onsubmit=async event=>{event.preventDefault();form.querySelector('button').disabled=true;try{const p=form.dataset.confirm;await api(`/bots/${p}/confirm`,{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(form)))});if(state.pairings)delete state.pairings[p];await openMessengers();}catch(error){showError(error);}});
  document.querySelectorAll('[data-unlink]').forEach(button=>button.onclick=async()=>{const p=button.dataset.unlink;if(!confirm(`Отключить ${labels[p]} от кабинета? Доступ бота и доставка уведомлений прекратятся.`))return;button.disabled=true;try{await api(`/bots/${p}`,{method:'DELETE'});if(state.pairings)delete state.pairings[p];await openMessengers();}catch(error){showError(error);}});

}
function renderCredentials(){
  app.innerHTML = `<main class="auth-main"><section class="auth-card"><h1>Замените временные данные</h1><p class="lead">Укажите свой email и новый пароль. После сохранения откроется кабинет вашей компании.</p>${notice()}<form class="form" id="credentials-form"><label>Ваш email<input class="field" name="email" type="email" autocomplete="email" required maxlength="254"></label><label>Временный пароль<input class="field" name="current_password" type="password" autocomplete="current-password" required minlength="8" maxlength="128"></label><label>Новый пароль<input class="field" name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label><label>Повторите новый пароль<input class="field" name="confirm_password" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label><button class="button primary">Сохранить и открыть кабинет</button></form><button class="button" id="credentials-logout" type="button">Выйти</button></section></main>`;
  document.querySelector('#credentials-logout').onclick=async()=>{await api('/logout',{method:'POST'});state.user=null;resetAccountState();initRealtime();state.error='';render();};
  document.querySelector('#credentials-form').onsubmit=async e=>{
    e.preventDefault();const form=e.target;const button=form.querySelector('button');const data=Object.fromEntries(new FormData(form));
    if(data.password!==data.confirm_password){state.error='Новые пароли не совпадают';const noticeBox=document.createElement('div');noticeBox.className='notice';noticeBox.setAttribute('role','alert');noticeBox.textContent=state.error;form.querySelector('.notice')?.remove();form.prepend(noticeBox);return;}
    delete data.confirm_password;button.disabled=true;
    try{state.user=await api('/account/credentials',{method:'POST',body:JSON.stringify(data)});state.error='';await refresh();await openHash();initRealtime();}
    catch(error){form.querySelector('.notice')?.remove();const box=document.createElement('div');box.className='notice';box.setAttribute('role','alert');box.textContent=error.message;form.prepend(box);button.disabled=false;}
  };
}

function renderOrganizations(){
  const dispatcher=isDispatcher();
  const owns=org=>dispatcher||org.members.some(m=>m.user_id===state.user.id&&m.role==='owner');
  const cards=state.organizations.map(org=>{const manage=owns(org);return `<section class="panel content organization-card" data-org-card="${org.id}"><div class="row org-card-heading"><div class="org-company-name"><span class="org-company-icon" aria-hidden="true">${icon('building',20)}</span><h2>${esc(org.name)}</h2></div><span class="badge">${org.members.length} ${plural(org.members.length,['участник','участника','участников'])}</span></div>${!org.has_available_owner?`<div class="notice">Нет владельца с действующим доступом. ${manage?'Назначьте активного участника владельцем или пригласите нового.':'Откройте общую заявку и отправьте запрос менеджеру на восстановление согласования.'}</div>`:''}<div class="org-members">${org.members.map(m=>`<div class="team-person org-person"><span class="org-member-identity">${avatar(m,'small')}<span><strong>${esc(m.name)}</strong><small>${esc(m.email)}${m.must_change_credentials?' · ждём активацию':''}${!m.active?' · доступ отключён':''}</small></span></span>${manage?`<span class="org-person-actions"><select class="field" data-member-role="${m.user_id}" data-org="${org.id}" aria-label="Роль ${esc(m.name)}">${['owner','member','viewer'].map(role=>`<option value="${role}" ${m.role===role?'selected':''}>${{owner:'Владелец',member:'Участник',viewer:'Наблюдатель'}[role]}</option>`).join('')}</select><button class="button" data-remove-member="${m.user_id}" data-org="${org.id}" aria-label="Удалить ${esc(m.name)} из компании">${icon('close',16)}</button></span>`:`<span class="badge">${{owner:'Владелец',member:'Участник',viewer:'Наблюдатель'}[m.role]}</span>`}</div>`).join('')}</div>${manage?`<details class="estimate-inline"><summary>Добавить участника</summary><div data-invite-host="${org.id}"></div></details>`:''}${dispatcher?org.members.filter(m=>m.must_change_credentials&&m.email.endsWith('@access.local')).map(m=>`<section class="content"><p>Временный доступ: ${esc(m.name)} · до ${date(m.temporary_credentials_expires_at)}</p><button class="button" data-renew-owner="${m.user_id}" ${m.active?'':'disabled data-permanently-disabled="true"'}>Выдать новые временные данные</button><div data-owner-access="${m.user_id}" role="status"></div></section>`).join(''):''}</section>`;}).join('');
  const managed=state.organizations.some(owns);
  const memberCount=state.organizations.reduce((total,org)=>total+org.members.length,0);
  const roles=`<details class="org-role-guide"><summary>Как устроены роли и доступ</summary><dl><div><dt>Владелец</dt><dd>Согласует оценки и общие работы компании.</dd></div><div><dt>Участник</dt><dd>Создаёт заявки и ведёт переписку.</dd></div><div><dt>Наблюдатель</dt><dd>Читает общие заявки без внесения изменений.</dd></div></dl></details>`;
  shell(dispatcher?'Компании и клиенты':'Моя компания',dispatcher?`<button class="button primary" id="org-add-client">${icon('plus',16)}Добавить клиента</button>`:'',`<div class="organizations-workspace"><div class="org-summary"><span><strong>${state.organizations.length}</strong> ${plural(state.organizations.length,['компания','компании','компаний'])}</span><span><strong>${memberCount}</strong> ${plural(memberCount,['участник','участника','участников'])}</span><span class="muted">Общие заявки и доступ клиентов</span></div><div class="org-layout"><div class="org-directory"><div class="org-directory-toolbar"><h2>Компании <span class="muted" id="org-search-count">${state.organizations.length}</span></h2><label class="org-search">${icon('search',16)}<input type="search" id="org-search" aria-label="Поиск компании или участника" placeholder="Компания, имя или email" value="${esc(state.organizationSearch||'')}"></label></div><div class="org-grid">${cards||'<section class="panel content empty"><h2>Компаний пока нет</h2><p>Добавьте клиента и укажите компанию, чтобы объединить заявки и участников.</p></section>'}</div><section class="panel content empty" id="org-no-results" hidden><h2>Ничего не найдено</h2><p>Попробуйте другое название, имя или email.</p></section>${dispatcher||managed?'<section class="panel content org-invitations"><h2>Приглашения и доступ</h2><p class="muted">Активация кабинетов и доставка приглашений.</p><div id="invitation-list">Загружаем статусы…</div></section>':''}</div><aside class="org-sidebar">${dispatcher?'<section class="panel content org-create"><span class="eyebrow">Новый контакт</span><h2>Добавить клиента</h2><div data-invite-host="new"></div></section>':''}${roles}</aside></div></div>`,{kicker:'Клиенты и доступ',lead:'Управляйте компаниями, участниками и приглашениями в кабинет.'});
  const search=document.querySelector('#org-search');
  const filterCompanies=()=>{state.organizationSearch=search.value;const query=search.value.trim().toLocaleLowerCase('ru');let count=0;document.querySelectorAll('[data-org-card]').forEach(card=>{const org=state.organizations.find(o=>String(o.id)===card.dataset.orgCard);const text=[org.name,...org.members.flatMap(m=>[m.name,m.email])].join(' ').toLocaleLowerCase('ru');card.hidden=!text.includes(query);if(!card.hidden)count++;});document.querySelector('#org-no-results').hidden=!query||count>0;document.querySelector('#org-search-count').textContent=count;};
  search.addEventListener('input',filterCompanies);filterCompanies();
  document.querySelector('#org-add-client')?.addEventListener('click',()=>{const input=document.querySelector('[data-invite-host="new"] input');input?.scrollIntoView({block:'center',behavior:'smooth'});input?.focus({preventScroll:true});});
  state.organizations.filter(owns).forEach(org=>mountCustomerInvitation(document.querySelector(`[data-invite-host="${org.id}"]`),org.id));
  if(dispatcher)mountCustomerInvitation(document.querySelector('[data-invite-host="new"]'));
  mountInvitationList();
  document.querySelectorAll('[data-member-role]').forEach(select=>{const original=select.value;select.onchange=async()=>{try{await api(`/organizations/${select.dataset.org}/members/${select.dataset.memberRole}`,{method:'PATCH',body:JSON.stringify({role:select.value})});await refresh();}catch(error){select.value=original;showError(error);}};});
  document.querySelectorAll('[data-remove-member]').forEach(button=>button.onclick=async()=>{if(!confirm('Убрать участника из компании? Доступ к общим заявкам прекратится.'))return;try{await api(`/organizations/${button.dataset.org}/members/${button.dataset.removeMember}`,{method:'DELETE'});await refresh();}catch(error){showError(error);}});
  document.querySelectorAll('[data-renew-owner]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{const access=await api(`/company-owners/${button.dataset.renewOwner}/temporary-access`,{method:'POST'});const host=document.querySelector(`[data-owner-access="${button.dataset.renewOwner}"]`);host.innerHTML=`<label>Временный логин<input class="field" readonly value="${esc(access.login)}"></label><label>Временный пароль<input class="field" readonly value="${esc(access.temporary_password)}"></label><p>До ${date(access.expires_at)}. Сохраните данные и передайте владельцу.</p>`;state.organizations=await api('/organizations');}catch(error){showError(error);}finally{button.disabled=false;}});
}


async function openSpecialists() {
  setView('specialists');
  try {
    state.specialists = await api('/customer/specialists');
    render();
  } catch (error) {
    showError(error);
  }
}

function renderSpecialists() {
  shell('Служба поддержки', '', `<section class="panel content"><h2>Команда поддержки</h2><p>Помогаем с заявками, согласованием и выполнением работ. В общем чате можно задать вопрос без создания заявки.</p><button type="button" class="button primary" id="contact-support">Написать в поддержку</button></section>`, {kicker:'На связи с вами'});
  document.querySelector('#contact-support').onclick = () => setView('chats');
}

let analyticsGeneration = 0;
async function openAnalytics(filters = state.analyticsFilters || {}) {
  const token = ++analyticsGeneration;
  state.analytics = null;
  setView('analytics');
  try {
    const query = new URLSearchParams(Object.entries(filters).filter(([,v])=>v));
    const data = await api('/analytics/summary?' + query);
    if (token !== analyticsGeneration || state.view !== 'analytics') return;
    state.analytics = data;
    state.analyticsFilters = {date_from:data.filters.date_from,date_to:data.filters.date_to,customer_id:data.filters.customer_id || ''};
    renderAnalytics();
  } catch(err) {if(token===analyticsGeneration && state.view==='analytics') {
    shell('Аналитика и SLA','',`<section class="panel content"><p role="alert">${esc(err.message)}</p><button class="button" id="analytics-retry">Повторить</button></section>`);
    document.querySelector('#analytics-retry').onclick=()=>openAnalytics(filters);
  }}
}
function renderAnalytics() {
  if (!state.analytics) {shell('Аналитика и SLA','',skeleton('analytics'));return;}
  const a=state.analytics, f=state.analyticsFilters || {}, previous=a.previous_period || {};
  const fmt = value => value == null ? 'Нет данных' : Number(value).toLocaleString('ru-RU',{maximumFractionDigits:1});
  const delta = (current, prior) => current == null || prior == null ? 'Нет данных для сравнения' : `${current-prior>0?'+':''}${fmt(current-prior)} п.п. к предыдущему периоду`;
  const labels={response:'Первый ответ',start:'Начало работ',estimate:'Подготовка оценки',delivery:'Сдача работы'};
  const metricKeys={response:'sla_response_met_pct',start:'sla_start_met_pct',estimate:'sla_estimate_met_pct',delivery:'sla_delivery_met_pct'};
  const slaCards=Object.entries(labels).map(([key,label])=>{
    const d=a.sla_details[key], value=a[metricKeys[key]], prior=previous[metricKeys[key]];
    const goal=a.sla_target_pct==null?'Цель SLA не настроена':`Цель ${fmt(a.sla_target_pct)}%${value==null?'':value>=a.sla_target_pct?' · достигнута':' · ниже цели'}`;
    return `<section class="panel content"><h2>${label}</h2><strong class="big">${value==null?'Нет данных':fmt(value)+'%'}</strong><p>${d.met} из ${d.total} в срок · ${d.pending} ещё ожидают срока</p><p>${esc(goal)}</p><p class="muted">${delta(value,prior)}</p><button class="button" data-sla-detail="${key}" ${d.violations.length?'':'disabled'}>Нарушения: ${d.violations.length}</button></section>`;
  }).join('');
  const selected=state.analyticsDetail || 'response', violations=a.sla_details[selected]?.violations || [];
  const details=`<section class="panel content" id="analytics-details"><h2>${labels[selected]}: нарушения</h2>${violations.length?violations.map(t=>`<article class="row" style="flex-wrap:wrap;padding:10px 0;border-bottom:1px solid var(--line)"><a href="#ticket/${t.id}">№${t.id} · ${esc(t.title)}</a><span>${esc(t.customer_name)}</span><span>${esc(statusNames[t.status]||t.status)}</span><span>Срок: ${date(t.due_at)}</span></article>`).join(''):'<p>В выбранном периоде и клиентском срезе нарушений нет.</p>'}</section>`;
  const query=new URLSearchParams(Object.entries(f).filter(([,v])=>v));
  const staffRows=(a.staff_stats||[]).map(s=>`<tr><td>${esc(s.name)}</td><td>${s.active_tickets}</td><td>${s.closed_tickets}</td><td>${hours(s.logged_minutes)}</td><td>${s.avg_rating?fmt(s.avg_rating):'Нет данных'}</td></tr>`).join('');
  const breakdown=`<section class="panel content"><h2>Заявки по типам</h2>${Object.entries(a.service_breakdown||{}).map(([kind,count])=>`<p>${esc(serviceLabel(kind))}: <strong>${count}</strong></p>`).join('')||'<p>Нет данных</p>'}</section><section class="panel content"><h2>Распределение оценок клиентов</h2>${[5,4,3,2,1].map(stars=>`<p>${stars} ★: ${a.csat_distribution?.[stars]||0}</p>`).join('')}</section>`;
  const feedback=(a.recent_feedback||[]).map(r=>`<p><a href="#ticket/${r.ticket_id}">№${r.ticket_id}</a> · ${r.rating}/5 · ${esc(r.comment||'Без комментария')}</p>`).join('');
  shell('Аналитика и SLA',`<a class="button" href="/api/analytics/export.csv?${esc(query.toString())}" download>Отчёт CSV</a>`, `
    <section class="panel content"><form id="analytics-filter" class="row" style="flex-wrap:wrap;align-items:end"><label>С даты<input class="field" type="date" name="date_from" value="${esc(f.date_from)}" required></label><label>По дату включительно<input class="field" type="date" name="date_to" value="${esc(f.date_to)}" required></label><label>Заказчик<select class="field" name="customer_id"><option value="">Все заказчики</option>${(a.customers||[]).map(c=>`<option value="${c.id}" ${String(f.customer_id)===String(c.id)?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><button class="button primary">Применить</button></form><p class="muted">Выборка по дате создания заявки, UTC+3. Сравнение с ${esc(previous.date_from||'—')} по ${esc(previous.date_to||'—')}. Будущие обязательства без результата не считаются нарушениями.</p><p id="analytics-filter-error" role="alert"></p></section>
    <div class="stats"><div class="stat"><span>Заявки, созданные за период</span><strong>${a.total_tickets}</strong><small>Предыдущий период: ${previous.total_tickets??'—'}</small></div><div class="stat"><span>Первый ответ в среднем</span><strong>${a.avg_response_minutes==null?'Нет данных':fmt(a.avg_response_minutes)+' мин'}</strong></div><div class="stat"><span>Оценка клиентов</span><strong>${a.total_ratings?fmt(a.avg_csat)+' / 5':'Нет данных'}</strong><small>${a.total_ratings} отзывов</small></div></div>
    <div class="stats">${slaCards}</div>${details}<section class="panel content"><h2>Нагрузка и результаты команды</h2><div class="table-scroll"><table class="data-table"><thead><tr><th>Сотрудник</th><th>В работе</th><th>Закрыто</th><th>Учтено времени</th><th>Отзывы</th></tr></thead><tbody>${staffRows||'<tr><td colspan="5">Нет данных</td></tr>'}</tbody></table></div></section><section class="panel content"><h2>Отзывы</h2>${feedback||'<p>За период отзывов нет.</p>'}</section>${breakdown}`,{lead:'Сроки, причины нарушений и сравнение периодов'});
  document.querySelector('#analytics-filter').onsubmit=e=>{e.preventDefault();const values=Object.fromEntries(new FormData(e.target));if(values.date_from>values.date_to){document.querySelector('#analytics-filter-error').textContent='Начало периода должно быть не позже окончания';return;}openAnalytics(values);};
  document.querySelectorAll('[data-sla-detail]').forEach(button=>button.onclick=()=>{state.analyticsDetail=button.dataset.slaDetail;renderAnalytics();document.querySelector('#analytics-details').scrollIntoView({block:'start'});});
}

function renderGitLinksPanel(ticketId, staff) {
  const links = state.gitLinks || [];
  return `
    <section class="panel content git-panel">
      <div class="row" style="align-items:center;margin-bottom:10px">
        <h2>Git & Релизы</h2>
        <span class="badge">${links.length}</span>
      </div>
      <div class="git-links-list">
        ${links.map(g => `
          <div class="git-link-item">
            <div class="git-link-main">
              <span class="git-pill ${esc(g.ref_type)}">${g.ref_type === 'pr' ? 'PR' : g.ref_type === 'commit' ? 'Commit' : 'Branch'}</span>
              <div class="git-link-text">
                <a href="${esc(g.url)}" target="_blank" rel="noopener noreferrer">
                  ${esc(g.repo)} · <strong>${esc(g.ref_id)}</strong> ↗
                </a>
                ${g.title ? `<div style="font-size:12px;color:var(--muted)">${esc(g.title)}</div>` : ''}
                <small class="muted">${esc(g.author_name)} · ${date(g.created_at)}</small>
              </div>
            </div>
            ${staff ? `<button type="button" class="git-delete-btn" data-delete-git="${g.id}" title="Удалить">×</button>` : ''}
          </div>
        `).join('') || '<p class="muted" style="font-size:13px">К этой заявке пока не привязаны ветки или пулл-реквесты.</p>'}
      </div>
      ${staff ? `
        <details style="margin-top:12px;font-size:13px">
          <summary style="cursor:pointer;font-weight:700;color:var(--accent)">+ Привязать ветку / PR / коммит</summary>
          <form class="form" id="git-link-form" style="margin-top:10px">
            <label>Репозиторий<input class="field" name="repo" required placeholder="например: backend / frontend"></label>
            <label>Тип ссылки
              <select class="field" name="ref_type">
                <option value="branch">Ветка (branch)</option>
                <option value="pr">Пулл-реквест (PR)</option>
                <option value="commit">Коммит (commit)</option>
              </select>
            </label>
            <label>Идентификатор<input class="field" name="ref_id" required placeholder="например: feat/billing-v2 или PR #14"></label>
            <label>URL ссылки<input class="field" name="url" required type="url" placeholder="https://github.com/..."></label>
            <label>Комментарий / Описание (необязательно)<input class="field" name="title" placeholder="Краткая суть изменений"></label>
            <button class="button primary" style="margin-top:6px">Привязать к заявке</button>
          </form>
        </details>
      ` : ''}
    </section>
  `;
}

async function loadGitLinks(ticketId) {
  try {
    state.gitLinks = await api(`/tickets/${ticketId}/git-links`);
    const container = document.querySelector('#git-links-container');
    if (container) {
      container.innerHTML = renderGitLinksPanel(ticketId, state.user.role !== 'customer');
      attachGitLinkHandlers(ticketId);
    }
  } catch(e) {}
}

function attachGitLinkHandlers(ticketId) {
  const form = document.querySelector('#git-link-form');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const data = {
      repo: fd.get('repo'),
      ref_type: fd.get('ref_type'),
      ref_id: fd.get('ref_id'),
      url: fd.get('url'),
      title: fd.get('title') || ''
    };
    e.target.querySelector('button').disabled = true;
    try {
      await api(`/tickets/${ticketId}/git-links`, {
        method: 'POST',
        body: JSON.stringify(data)
      });
      await loadGitLinks(ticketId);
    } catch(err) {
      showError(err);
      e.target.querySelector('button').disabled = false;
    }
  });

  document.querySelectorAll('[data-delete-git]').forEach(btn => {
    btn.onclick = async () => {
      const linkId = Number(btn.dataset.deleteGit);
      if (!confirm('Удалить привязку к Git?')) return;
      try {
        await api(`/tickets/${ticketId}/git-links/${linkId}`, { method: 'DELETE' });
        await loadGitLinks(ticketId);
      } catch(err) {
        showError(err);
      }
    };
  });
}

async function openKb() {
  state.kbLoading = true;
  state.kbReadingArticle = null;
  state.kbEditingArticle = null;
  setView('kb');
  try {
    state.kbCategories = await api('/kb/categories');
    state.kbArticles = await api('/kb/articles' + (state.kbActiveCategory ? `?category_id=${state.kbActiveCategory}` : ''));
    state.kbReadingArticle = null;
    state.kbEditingArticle = null;
    state.kbLoading = false;
    renderKb();
  } catch(e) {
    state.kbLoading = false;
    showError(e);
  }
}

async function readKbArticle(articleId) {
  try {
    const article = await api(`/kb/articles/${articleId}`);
    state.kbReadingArticle = article;
    state.kbEditingArticle = null;
    setView('kb');
    renderKb();
  } catch(e) {
    showError(e);
  }
}

function renderKb() {
  const staff = state.user.role !== 'customer';
  if (state.kbEditingArticle) {
    return renderKbEditor();
  }
  if (state.kbReadingArticle) {
    return renderKbReader();
  }
  if (state.kbLoading && !(state.kbArticles || []).length) {
    shell('База знаний и регламенты', '', skeleton('cards'));
    return;
  }

  const allCount = (state.kbCategories || []).reduce((sum, c) => sum + (c.article_count || 0), 0);
  const chips = [
    `<button class="kb-chip ${state.kbActiveCategory === null ? 'active' : ''}" data-kb-cat="all">Все статьи <span class="kb-chip-count">${allCount}</span></button>`,
    ...(state.kbCategories || []).map(c => `
      <button class="kb-chip ${state.kbActiveCategory === c.id ? 'active' : ''}" data-kb-cat="${c.id}">
        ${esc(c.name)} <span class="kb-chip-count">${c.article_count}</span>
      </button>
    `)
  ].join('');

  const articles = state.kbArticles || [];
  const q = (state.kbSearch || '').trim().toLowerCase();
  const filtered = q ? articles.filter(a => a.title.toLowerCase().includes(q) || a.content.toLowerCase().includes(q)) : articles;

  const cards = filtered.map(a => `
    <article class="kb-card" tabindex="0" role="button" data-read-article="${a.id}">
      <div class="kb-card-head">
        <span class="kb-cat-badge">${esc(a.category_name)}</span>
        ${a.is_internal ? '<span class="kb-internal-badge">Только для команды</span>' : ''}
      </div>
      <h3 class="kb-card-title">${esc(a.title)}</h3>
      <p class="kb-card-snippet">${esc(a.snippet)}</p>
      <div class="kb-card-foot">
        <span>${a.views_count} ${plural(a.views_count,['просмотр','просмотра','просмотров'])}</span>
        <span>Полезно: ${a.helpful_yes} · Нет: ${a.helpful_no}</span>
      </div>
    </article>
  `).join('');

  const topAction = staff ? `<button class="button primary" id="kb-create-btn">+ Создать статью</button>` : '';

  const body = `
    <div class="kb-topbar">
      <div class="kb-search-wrap">
        <input class="field" id="kb-search-input" aria-label="Поиск по статьям и инструкциям" type="search" placeholder="Поиск по базе знаний" value="${esc(state.kbSearch || '')}">
      </div>
    </div>
    <div class="kb-cat-chips">${chips}</div>
    <div class="kb-grid">
      ${cards || '<div class="empty"><strong>Статей не найдено</strong>Попробуйте изменить категорию или поисковый запрос.</div>'}
    </div>
  `;

  shell('База знаний и регламенты', topAction, body);

  document.querySelector('#kb-create-btn')?.addEventListener('click', () => {
    state.kbEditingArticle = { id: null, category_id: state.kbCategories[0]?.id || 1, title: '', content: '', is_internal: false };
    renderKb();
  });

  document.querySelectorAll('[data-kb-cat]').forEach(btn => {
    btn.onclick = async () => {
      const cat = btn.dataset.kbCat === 'all' ? null : Number(btn.dataset.kbCat);
      state.kbActiveCategory = cat;
      try {
        const articles = await api('/kb/articles' + (cat ? `?category_id=${cat}` : ''));
        if (state.kbActiveCategory !== cat) return;
        state.kbArticles = articles;
        renderKb();
      } catch (err) { showError(err); }
    };
  });

  document.querySelector('.kb-grid').addEventListener('keydown', event => {
    const card = event.target.closest('[data-read-article]');
    if (card && ['Enter',' '].includes(event.key)) {
      event.preventDefault();
      card.click();
    }
  });
  const searchInput = document.querySelector('#kb-search-input');
  if (searchInput) {
    searchInput.oninput = (e) => {
      state.kbSearch = e.target.value;
      const qVal = state.kbSearch.trim().toLowerCase();
      const list = qVal ? state.kbArticles.filter(a => a.title.toLowerCase().includes(qVal) || a.content.toLowerCase().includes(qVal)) : state.kbArticles;
      const container = document.querySelector('.kb-grid');
      if (container) {
        container.innerHTML = list.map(a => `
          <article class="kb-card" tabindex="0" role="button" data-read-article="${a.id}">
            <div class="kb-card-head">
              <span class="kb-cat-badge">${esc(a.category_name)}</span>
              ${a.is_internal ? '<span class="kb-internal-badge">Только для команды</span>' : ''}
            </div>
            <h3 class="kb-card-title">${esc(a.title)}</h3>
            <p class="kb-card-snippet">${esc(a.snippet)}</p>
            <div class="kb-card-foot">
              <span>${a.views_count} ${plural(a.views_count,['просмотр','просмотра','просмотров'])}</span>
              <span>Полезно: ${a.helpful_yes} · Нет: ${a.helpful_no}</span>
            </div>
          </article>
        `).join('') || '<div class="empty"><strong>Статей не найдено</strong>Попробуйте изменить поисковый запрос.</div>';
        container.querySelectorAll('[data-read-article]').forEach(c => {
          c.onclick = () => readKbArticle(Number(c.dataset.readArticle));
        });
      }
    };
  }

  document.querySelectorAll('[data-read-article]').forEach(c => {
    c.onclick = () => readKbArticle(Number(c.dataset.readArticle));
  });
}

function renderKbReader() {
  const a = state.kbReadingArticle;
  const staff = state.user.role !== 'customer';
  const actions = `
    <div class="kb-actions">
      <button class="button" id="kb-back-btn">← Все статьи</button>
      ${staff ? `<button class="button" id="kb-edit-btn">Редактировать</button><button class="button" id="kb-delete-btn" style="color:var(--late)">Удалить</button>` : ''}
    </div>
  `;
  const body = `
    <div class="kb-reader">
      <div style="margin-bottom:14px;display:flex;gap:8px;align-items:center">
        <span class="kb-cat-badge">${esc(a.category_name)}</span>
        ${a.is_internal ? '<span class="kb-internal-badge">Внутренний регламент команды</span>' : ''}
        <small class="muted" style="margin-left:auto">${date(a.updated_at)} · ${a.views_count} ${plural(a.views_count,['просмотр','просмотра','просмотров'])}</small>
      </div>
      <section class="panel content">
        <div class="kb-reader-body">${esc(a.content)}</div>
        <div class="kb-feedback-box" id="kb-feedback-box">
          <div>
            <strong>Была ли эта статья полезна?</strong>
            <div class="muted" style="font-size:12px;margin-top:2px">Ваша оценка помогает улучшать базу знаний</div>
          </div>
          <div class="kb-feedback-actions">
            <button class="kb-feedback-btn" id="kb-vote-yes">Да (${a.helpful_yes})</button>
            <button class="kb-feedback-btn" id="kb-vote-no">Нет (${a.helpful_no})</button>
          </div>
        </div>
      </section>
    </div>
  `;
  shell(a.title, actions, body);
  window.scrollTo({top:0, behavior:'instant'});
  document.querySelector('#kb-back-btn')?.addEventListener('click', () => {
    state.kbReadingArticle = null;
    openKb();
  });
  document.querySelector('#kb-edit-btn')?.addEventListener('click', () => {
    state.kbEditingArticle = { ...a };
    renderKb();
  });
  document.querySelector('#kb-delete-btn')?.addEventListener('click', async () => {
    if (!confirm('Удалить эту статью из базы знаний?')) return;
    try {
      await api(`/kb/articles/${a.id}`, { method: 'DELETE' });
      state.kbReadingArticle = null;
      await openKb();
    } catch(err) {
      showError(err);
    }
  });
  const vote = async (helpful) => {
    try {
      const res = await api(`/kb/articles/${a.id}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ helpful })
      });
      document.querySelector('#kb-feedback-box').innerHTML = `<span style="color:var(--accent-ink);font-weight:700">✓ Спасибо за обратную связь!</span><div class="muted" style="font-size:12px">Полезно: ${res.helpful_yes} · Нет: ${res.helpful_no}</div>`;
    } catch(err) {
      showError(err);
    }
  };
  document.querySelector('#kb-vote-yes')?.addEventListener('click', () => vote(true));
  document.querySelector('#kb-vote-no')?.addEventListener('click', () => vote(false));
}

function renderKbEditor() {
  const a = state.kbEditingArticle;
  const isNew = !a.id;
  const body = `
    <div class="kb-reader">
      <button class="button" id="kb-cancel-edit" style="margin-bottom:16px">← Отмена</button>
      <section class="panel content">
        <h2>${isNew ? 'Новая статья базы знаний' : 'Редактирование статьи'}</h2>
        <form class="form" id="kb-editor-form">
          <label>Категория
            <select class="field" name="category_id" required>
              ${state.kbCategories.map(c => `<option value="${c.id}" ${c.id === a.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </label>
          <label>Заголовок статьи
            <input class="field" name="title" required minlength="3" maxlength="200" value="${esc(a.title)}" placeholder="Например: Как передать доступы к API">
          </label>
          <label>Текст статьи / инструкции
            <textarea name="content" required minlength="5" style="min-height:240px" placeholder="Опишите шаги, регламент или решение проблемы...">${esc(a.content)}</textarea>
          </label>
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600">
            <input type="checkbox" name="is_internal" ${a.is_internal ? 'checked' : ''}>
            <span>Только для команды (скрыть от заказчиков)</span>
          </label>
          <div style="display:flex;gap:10px;margin-top:14px">
            <button class="button primary">Сохранить статью</button>
            <button type="button" class="button" id="kb-cancel-form">Отмена</button>
          </div>
        </form>
      </section>
    </div>
  `;
  shell(isNew ? 'Новая статья' : 'Редактирование', '', body);
  const cancel = () => {
    state.kbEditingArticle = null;
    renderKb();
  };
  document.querySelector('#kb-cancel-edit')?.addEventListener('click', cancel);
  document.querySelector('#kb-cancel-form')?.addEventListener('click', cancel);
  document.querySelector('#kb-editor-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const data = {
      category_id: Number(fd.get('category_id')),
      title: fd.get('title'),
      content: fd.get('content'),
      is_internal: fd.get('is_internal') === 'on'
    };
    e.target.querySelector('button.primary').disabled = true;
    try {
      if (isNew) {
        const created = await api('/kb/articles', { method: 'POST', body: JSON.stringify(data) });
        state.kbEditingArticle = null;
        await readKbArticle(created.id);
      } else {
        const updated = await api(`/kb/articles/${a.id}`, { method: 'PATCH', body: JSON.stringify(data) });
        state.kbEditingArticle = null;
        await readKbArticle(updated.id);
      }
    } catch(err) {
      showError(err);
      e.target.querySelector('button.primary').disabled = false;
    }
  });
}

async function openWebhooks() {
  state.webhooksLoading = true;
  setView('webhooks');
  try {
    state.webhooks = await api('/webhooks');
    state.webhooksLoading = false;
    renderWebhooks();
  } catch(err) {
    showError(err);
  }
}

function renderWebhooks() {
  const list = state.webhooks || [];
  if (state.webhooksLoading && !list.length) { shell('Вебхуки и интеграции', '', skeleton('list')); return; }
  const allEvents = [
    ['ticket.created', 'Создание заявки'],
    ['ticket.status_changed', 'Смена статуса заявки'],
    ['estimate.decided', 'Решение по оценке'],
    ['internal_note.created', 'Внутренняя заметка'],
    ['ticket.rated', 'Оценка CSAT'],
  ];

  const cards = list.map(w => `
    <div class="webhook-card" id="webhook-${w.id}">
      <div class="webhook-card-head">
        <div>
          <div class="webhook-url">${esc(w.url)}</div>
          ${w.description ? `<div style="font-size:13px;color:var(--muted);margin-top:2px">${esc(w.description)}</div>` : ''}
        </div>
        <span class="badge ${w.is_active ? 'working' : 'closed'}">${w.is_active ? 'Активен' : 'Отключен'}</span>
      </div>
      <div class="webhook-events-list">
        ${(w.events || []).map(ev => `<span class="webhook-ev-badge">${esc(ev)}</span>`).join('')}
      </div>
      <div style="font-size:12px;color:var(--muted);margin-top:6px">
        <span>Секретный ключ (HMAC): <code>${esc(w.secret.slice(0, 6))}••••••••</code></span> ·
        <span>Доставок: <strong>${w.total_deliveries}</strong></span>
        ${w.last_status_code ? ` · Код: <strong>${w.last_status_code}</strong>` : ''}
      </div>
      <div class="webhook-actions">
        <button class="button small-btn" data-wh-test="${w.id}">Тестовый запрос</button>
        <button class="button small-btn" data-wh-toggle="${w.id}">${w.is_active ? 'Приостановить' : 'Активировать'}</button>
        <button class="button small-btn" data-wh-logs="${w.id}">Журнал доставок</button>
        <button class="button small-btn" data-wh-delete="${w.id}" style="color:var(--late);margin-left:auto">Удалить</button>
      </div>
      <div class="webhook-logs-drawer" id="wh-logs-${w.id}" style="display:none"></div>
    </div>
  `).join('');

  const body = `
    <div class="workspace-grid">
      <div class="panel content">
        <div class="row" style="margin-bottom:12px">
          <h2>Настроенные вебхуки</h2>
          <span class="badge">${list.length}</span>
        </div>
        <p class="muted" style="font-size:13.5px;margin-bottom:16px">
          Поддержка HMAC-SHA256 подписи в заголовке <code>X-Signature-SHA256</code> для безопасной интеграции с CI/CD, CRM и мессенджерами.
        </p>
        <div class="webhooks-list">
          ${cards || '<div class="empty"><strong>Вебхуков пока нет</strong>Добавьте первый URL для отправки системных событий.</div>'}
        </div>
      </div>
      <div class="context-stack">
        <section class="panel content">
          <h2>+ Добавить вебхук</h2>
          <form class="form" id="create-webhook-form" style="margin-top:12px">
            <label>URL обработчика (Endpoint)
              <input class="field" name="url" required type="url" placeholder="https://api.yourdomain.com/webhook">
            </label>
            <label>Описание (необязательно)
              <input class="field" name="description" placeholder="например: Telegram бот оповещений или Jira Sync">
            </label>
            <label>Секретный ключ (опционально)
              <input class="field" name="secret" placeholder="Оставьте пустым для автогенерации">
            </label>
            <label>События для подписки:
              <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;font-size:13px">
                ${allEvents.map(([ev, label]) => `
                  <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
                    <input type="checkbox" name="events" value="${ev}" ${['ticket.created','ticket.status_changed'].includes(ev)?'checked':''}>
                    <span><code>${ev}</code> — ${label}</span>
                  </label>
                `).join('')}
              </div>
            </label>
            <button class="button primary" style="margin-top:10px">Подключить вебхук</button>
          </form>
        </section>
      </div>
    </div>
  `;

  shell('Вебхуки и интеграции (DevOps Gateway)', '', body);

  document.querySelector('#create-webhook-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const checkedEvents = fd.getAll('events');
    if (!checkedEvents.length) {
      toast('Выберите хотя бы одно событие для подписки', 'error');
      return;
    }
    const data = {
      url: fd.get('url'),
      description: fd.get('description'),
      secret: fd.get('secret') || null,
      events: checkedEvents
    };
    e.target.querySelector('button').disabled = true;
    try {
      await api('/webhooks', { method: 'POST', body: JSON.stringify(data) });
      await openWebhooks();
    } catch(err) {
      showError(err);
      e.target.querySelector('button').disabled = false;
    }
  });

  document.querySelectorAll('[data-wh-test]').forEach(btn => {
    btn.onclick = async () => {
      const id = Number(btn.dataset.whTest);
      btn.disabled = true;
      btn.textContent = 'Отправка...';
      try {
        const res = await api(`/webhooks/${id}/test`, { method: 'POST' });
        btn.textContent = res.log?.status_code ? `✓ Код ${res.log.status_code} (${res.log.duration_ms} мс)` : '✓ Отправлено';
        setTimeout(() => { btn.disabled = false; btn.textContent = 'Тестовый запрос'; }, 3000);
      } catch(err) {
        showError(err);
        btn.disabled = false;
        btn.textContent = 'Тестовый запрос';
      }
    };
  });

  document.querySelectorAll('[data-wh-toggle]').forEach(btn => {
    btn.onclick = async () => {
      const id = Number(btn.dataset.whToggle);
      const wh = state.webhooks.find(x => x.id === id);
      if (!wh) return;
      try {
        await api(`/webhooks/${id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !wh.is_active }) });
        await openWebhooks();
      } catch(err) {
        showError(err);
      }
    };
  });

  document.querySelectorAll('[data-wh-delete]').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Удалить этот вебхук?')) return;
      const id = Number(btn.dataset.whDelete);
      try {
        await api(`/webhooks/${id}`, { method: 'DELETE' });
        await openWebhooks();
      } catch(err) {
        showError(err);
      }
    };
  });

  document.querySelectorAll('[data-wh-logs]').forEach(btn => {
    btn.onclick = async () => {
      const id = Number(btn.dataset.whLogs);
      const drawer = document.querySelector(`#wh-logs-${id}`);
      if (!drawer) return;
      if (drawer.style.display !== 'none') {
        drawer.style.display = 'none';
        return;
      }
      drawer.style.display = 'block';
      drawer.innerHTML = skeletonLines(3);
      try {
        const logs = await api(`/webhooks/${id}/logs`);
        if (!logs.length) {
          drawer.innerHTML = '<div class="muted">Запросов по этому вебхуку ещё не было.</div>';
          return;
        }
        drawer.innerHTML = `
          <strong>Последние доставки (${logs.length}):</strong>
          <div style="margin-top:6px">
            ${logs.map(l => `
              <div class="webhook-log-row">
                <span><code>${esc(l.event)}</code></span>
                <span class="webhook-log-status ${l.status_code && l.status_code < 400 ? 'ok' : 'err'}">
                  ${l.status_code || 'Err'} (${l.duration_ms} мс)
                </span>
                <small class="muted">${date(l.created_at)}</small>
              </div>
            `).join('')}
          </div>
        `;
      } catch(err) {
        drawer.innerHTML = `<div class="muted" style="color:var(--late)">Ошибка загрузки: ${esc(err.message)}</div>`;
      }
    };
  });
}

function formatRuDate(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  return d.toLocaleDateString('ru-RU');
}

async function openBilling(options = {}) {
  if (!billingOn()) { setView(state.user.role === 'customer' ? 'tickets' : 'tasks'); return; }
  setView('billing');
  syncRoute();
  try {
    const navigation = navigationSnapshot();
    const [overview, clients] = await Promise.all([
      api('/billing/overview'),
      state.user.role === 'customer' ? [] : api('/billing/clients')
    ]);
    if (!isNavigationCurrent(navigation)) return;
    if (overview.invoices_total > overview.invoices.length) {
      const pending = await api('/billing/invoices?status=issued');
      if (!isNavigationCurrent(navigation)) return;
      const seen = new Set(overview.invoices.map(doc => doc.id));
      overview.invoices.push(...pending.filter(doc => !seen.has(doc.id)));
    }
    state.billing = overview;
    state.billingClients = clients;
    renderBilling();
    if (options.ticketId) await openActModal(options.key, options.ticketId);
    if (options.topUp && state.user.role === 'customer') {
      openCustomerInvoiceModal(-state.billing.available_rub);
    }
  } catch(err) {
    showError(err);
  }
}

function renderBilling() {
  const staff = state.user.role!=='customer';
  const canManage=canManageFinance();
  const employee = state.user.role==='employee'&&!state.user.is_manager;
  if (!state.billing) { shell('Биллинг и счета', '', skeleton('billing')); return; }
  const b = state.billing || {};
  const clients = staff ? (b.clients || state.billingClients || []) : [];
  const rub = value => `${(value || 0).toLocaleString('ru-RU')} ₽`;
  const kpi = (label, value, hint, cls = '', target = '') => {
    const tag = target ? 'button' : 'div';
    return `<${tag} class="billing-kpi ${cls}" ${target ? `type="button" data-billing-jump="${target}"` : ''}><span class="billing-kpi-label">${label}${target ? ' ↘' : ''}</span><strong class="billing-kpi-value">${value}</strong><span class="billing-kpi-hint">${hint}</span></${tag}>`;
  };
  const allDocs = b.invoices || b.recent_documents || [];
  const issuedDocs = allDocs.filter(d => d.status === 'issued' && d.doc_type === 'invoice');
  let totalUnbilled = 0;

  let kpis = '';
  if (staff) {
    const totalPaid = b.total_paid_rub ?? b.total_paid_rub_month ?? 0;
    totalUnbilled = b.total_unbilled_minutes ?? clients.reduce((acc, c) => acc + (c.unbilled_minutes || c.unbilled_done_minutes || 0), 0);
    const totalClients = clients.length || b.total_clients || 0;
    const deposit = c => c.deposit_balance_rub ?? c.balance_rub ?? 0;
    const withDebt = clients.filter(c => deposit(c) < 0).length;
    const withDeposit = clients.filter(c => deposit(c) > 0).length;
    const debtRub = clients.reduce((acc,c)=>acc+Math.min(0,deposit(c)),0);
    kpis = `<div class="billing-kpi-grid">${kpi('Оплаченные счета', rub(totalPaid), 'Оплаченные счета клиентов', 'positive')}${kpi('Готово к актированию', hours(totalUnbilled), 'Задачи и сопровождение без акта', '', 'unbilled')}${kpi('Ожидают оплаты', rub(issuedDocs.reduce((acc, d) => acc + (d.total_rub || 0), 0)), `${issuedDocs.length} ${plural(issuedDocs.length, ['счёт', 'счёта', 'счетов'])} · ${totalClients} ${plural(totalClients, ['клиент', 'клиента', 'клиентов'])}, ${withDeposit} с депозитом`, '', 'issued')}${kpi('Баланс в минусе', `${withDebt} ${plural(withDebt, ['клиент', 'клиента', 'клиентов'])}`, withDebt ? `Суммарно −${rub(Math.abs(debtRub))}` : 'Все балансы в норме', withDebt ? 'danger' : '', 'debt')}</div>`;
  } else {
    const balance = b.balance_rub ?? b.deposit_balance_rub ?? 0;
    const held = b.held_rub ?? 0;
    const avail = b.available_rub ?? (balance - held);
    const unbilledRub = b.unbilled_rub ?? 0;
    const debtBanner = balance < 0
      ? `<div class="billing-formula danger"><span><strong>Баланс в минусе:</strong> ${rub(balance)} − резерв ${rub(held)} = доступно ${rub(avail)}${unbilledRub > 0 ? ` · без акта: ${rub(unbilledRub)}` : ''}</span><button type="button" class="button small primary" id="btn-pay-debt">Пополнить на ${rub(Math.abs(balance))}</button></div>`
      : `<div class="billing-formula"><span><strong>Как считается баланс:</strong> депозит ${rub(balance)} − резерв ${rub(held)} = доступно ${rub(avail)}${unbilledRub > 0 ? ` · выполнено без акта: ${rub(unbilledRub)} (спишется при закрытии периода)` : ''}</span></div>`;
    kpis = `<div class="billing-kpi-grid">${kpi('Баланс депозита', rub(balance), 'Деньги на вашем счёте', balance < 0 ? 'danger' : 'positive', 'tx')}${kpi('Доступно', rub(avail), 'Баланс за вычетом резерва', avail < 0 ? 'danger' : '')}${kpi('Зарезервировано', rub(held), 'Под согласованную стоимость работ')}${kpi('Ожидают оплаты', rub(issuedDocs.reduce((sum,d)=>sum+d.total_rub,0)), 'Выставленные счета', '', 'issued')}</div>${debtBanner}`;
  }

  const actions = !canManage && staff ? '' : staff
    ? `<button class="button" id="btn-company-profile">Реквизиты исполнителя</button><button class="button" id="btn-create-deposit">Пополнить баланс</button><button class="button" id="btn-create-invoice">Выставить счёт</button><button class="button primary" id="btn-create-act">${icon('plus', 16)}Сформировать акт</button>`
    : `<button class="button primary" id="btn-customer-deposit">${icon('plus', 16)}Пополнить депозит</button>`;

  const availableTabs = staff ? ['docs', 'support', 'clients', 'service', 'tx'] : ['docs', 'support', 'tx'];
  const activeTab = availableTabs.includes(state.billingTab) ? state.billingTab : 'docs';
  const tabButton = (key, label, count) => `<button class="billing-tab ${activeTab === key ? 'active' : ''}" data-tab="${key}" role="tab" aria-selected="${activeTab === key}">${label}${count !== undefined ? ` <i>${count}</i>` : ''}</button>`;
  const tabs = `<div class="billing-tabs" role="tablist" aria-label="Разделы биллинга">${tabButton('docs', 'Счета и акты', allDocs.length)}${tabButton('support', 'Пакеты и SLA')}${staff ? tabButton('clients', 'Клиенты и тарифы', clients.length) : ''}${staff ? tabButton('service', 'Сопровождение', (b.service_entries || []).length) : ''}${tabButton('tx', 'История операций')}</div>`;

  const q = (state.billingSearch || '').trim().toLocaleLowerCase('ru-RU');
  const clientFilter = state.billingClientFilter || '';
  const searchInput = (placeholder) => `<input type="search" class="field compact billing-search-input" id="billing-search" value="${esc(state.billingSearch || '')}" placeholder="${placeholder}" aria-label="${placeholder}">`;
  const clientChip = clientFilter ? `<button type="button" class="billing-filter-pill active" id="billing-clear-client" title="Сбросить фильтр по клиенту">Клиент: ${esc(clientFilter)} ×</button>` : '';

  let content = '';
  if (activeTab === 'support') {
    content = '<div id="support-report" class="support-report" aria-live="polite"></div>';
  } else if (activeTab === 'docs') {
    let docs = allDocs;
    const filter = state.billingFilter || 'all';
    if (filter === 'invoice') docs = docs.filter(d => d.doc_type === 'invoice');
    else if (filter === 'act') docs = docs.filter(d => d.doc_type === 'act');
    else if (filter === 'issued') docs = docs.filter(d => d.status === 'issued'&&d.doc_type==='invoice');
    else if (filter === 'unsigned') docs = docs.filter(d => d.doc_type === 'act' && d.status === 'issued' && !d.signed_at);
    else if (filter === 'paid') docs = docs.filter(d => d.status === 'paid'||(d.signed_at&&d.status!=='cancelled'));
    if (clientFilter) docs = docs.filter(d => (d.organization_name || d.customer_name || d.client_name || '') === clientFilter);
    if (q) docs = docs.filter(d => `${d.number || ''} ${d.organization_name || ''} ${d.customer_name || ''} ${d.client_name || ''} ${d.total_rub || ''}`.toLocaleLowerCase('ru-RU').includes(q));
    const pill = (key, label) => `<button class="billing-filter-pill ${filter === key ? 'active' : ''}" data-filter="${key}" aria-pressed="${filter === key}">${label}</button>`;
    const filterBar = `<div class="billing-filter-bar">${pill('all', 'Все документы')}${pill('invoice', 'Счета')}${pill('act', 'Акты')}${pill('issued', 'Ожидают оплаты')}${pill('unsigned', 'На подписании')}${pill('paid', 'Оплаченные / подписанные')}${clientChip}<div class="billing-filter-tools">${searchInput(staff ? 'Поиск: номер, клиент, сумма' : 'Поиск: номер или сумма')}<button type="button" class="button small" id="billing-export-csv" ${docs.length ? '' : 'disabled'}>Экспорт CSV</button></div></div>`;
    const statusPill = (doc) => {
      if (doc.doc_type==='act'&&doc.signed_at&&doc.status!=='cancelled')return '<span class="billing-status paid">Подписан</span>';
      if (doc.status === 'paid') return `<span class="billing-status paid">${doc.doc_type === 'act' ? 'Подписан' : 'Оплачен'}</span>`;
      if (doc.status === 'issued') return `<span class="billing-status issued">${doc.doc_type === 'act' ? 'На подписании' : 'Ожидает оплаты'}</span>`;
      return '<span class="billing-status cancelled">Аннулирован</span>';
    };
    const docRows = docs.map(d => {
      const typeBadge = d.doc_type === 'act' ? '<span class="billing-doc-pill act">Акт</span>' : '<span class="billing-doc-pill invoice">Счёт</span>';
      const clientName = d.organization_name || d.customer_name || d.client_name || 'Клиент';
      const period = d.support_month ? `сопровождение · ${esc(d.support_month)}${d.support_through && d.support_through !== d.support_month ? ' — '+esc(d.support_through) : ''}` : d.period_start && d.period_end ? `${formatRuDate(d.period_start)} – ${formatRuDate(d.period_end)}` : '';
      let actionButtons = `<a href="/api/billing/invoices/${d.id}/print" target="_blank" rel="noopener" class="button small" aria-label="Печатная форма ${esc(d.number)}" title="Печатная форма / PDF">${icon('print', 15)}${staff ? '' : 'Открыть / PDF'}</a>`;
      if (canManage && d.status === 'issued') actionButtons = `${d.doc_type==='act'?(d.signed_at?'':`<button class="button small" data-mark-signed="${d.id}">Подтвердить подписание</button>`):`<button class="button small" data-mark-paid="${d.id}" data-receipt="${esc(d.number)} · ${rub(d.total_rub)}">Подтвердить оплату</button>`}${actionButtons}<button class="button small danger" data-mark-cancel="${d.id}" aria-label="Аннулировать ${esc(d.number)}" title="Аннулировать документ">✕</button>`;
      if (!staff && d.status === 'issued' && d.doc_type === 'invoice') actionButtons = `<span class="muted">Оплатите по реквизитам счёта. Менеджер подтвердит поступление.</span>${actionButtons}`;
      return `<tr><td><div class="doc-cell">${typeBadge}<div><strong>№ ${esc(d.number)}</strong><small>${period ? 'за ' + period : 'от ' + formatRuDate(d.created_at)}</small></div></div></td>${staff ? `<td><strong>${esc(clientName)}</strong></td>` : ''}${staff ? `<td class="num">${d.support_month ? 'Пакет' : hours(d.total_minutes)}</td>` : ''}<td class="num"><strong>${rub(d.total_rub)}</strong></td><td>${statusPill(d)}</td><td><div class="billing-actions">${actionButtons}</div></td></tr>`;
    }).join('');
    content = `${filterBar}${docs.length ? `<div class="table-scroll"><table class="billing-table"><thead><tr><th>Документ</th>${staff ? '<th>Клиент</th>' : ''}${staff ? '<th class="num">Объём</th>' : ''}<th class="num">Сумма</th><th>Статус</th><th><span class="visually-hidden">Действия</span></th></tr></thead><tbody>${docRows}</tbody></table></div>` : '<div class="empty"><strong>Документов нет</strong>По выбранному фильтру ничего не найдено.</div>'}`;
  } else if (activeTab === 'clients' && staff) {
    const cFilter = state.billingClientSubfilter || 'all';
    let filteredClients = clients;
    if (cFilter === 'debt') filteredClients = filteredClients.filter(c => (c.deposit_balance_rub ?? c.balance_rub ?? 0) < 0);
    else if (cFilter === 'unbilled') filteredClients = filteredClients.filter(c => (c.unbilled_minutes ?? c.unbilled_done_minutes ?? 0) > 0);
    if (q) filteredClients = filteredClients.filter(c => `${c.name || ''} ${c.inn || ''} ${c.legal_address || ''}`.toLocaleLowerCase('ru-RU').includes(q));
    const cPill = (key, label) => `<button class="billing-filter-pill ${cFilter === key ? 'active' : ''}" data-client-subfilter="${key}">${label}</button>`;
    const clientBar = `<div class="billing-filter-bar">${cPill('all', 'Все клиенты')}${cPill('debt', 'С долгом')}${cPill('unbilled', 'Готово к акту')}<div class="billing-filter-tools">${searchInput('Поиск по клиенту или ИНН')}</div></div>`;
    const clientRows = filteredClients.map(c => {
      const balance = c.balance_minutes || 0;
      return `<tr><td><strong>${esc(c.name)}</strong><div class="billing-client-meta">${c.client_type === 'org' || ['org','organization'].includes(c.client_type) ? 'Организация' : 'Физлицо / прямой клиент'}</div></td><td><div>${c.inn ? `ИНН: ${esc(c.inn)}` : '<span class="muted">ИНН не указан</span>'}</div>${c.legal_address ? `<div class="billing-client-meta">${esc(c.legal_address)}</div>` : ''}</td><td class="num"><strong>${(c.hourly_rate_rub || 3000).toLocaleString('ru-RU')} ₽/ч</strong></td><td class="num"><strong style="color:${balance < 0 ? 'var(--late)' : 'var(--ink)'}">${rub(c.deposit_balance_rub ?? c.balance_rub)}</strong><div class="billing-client-meta">Резерв: ${rub(c.held_rub)} · доступно: ${rub(c.available_rub)}</div></td><td class="num"><strong>${hours(c.unbilled_minutes ?? c.unbilled_done_minutes ?? 0)}</strong></td><td><div class="billing-actions"><button class="button small" data-support-client="${c.client_type}/${c.client_id}">Пакет</button>${canManage?`<button class="button small" data-edit-client="${c.client_type}:${c.client_id}">Реквизиты</button><button class="button small" data-deposit-client="${c.client_type}:${c.client_id}">Пополнить</button><button class="button small primary" data-act-client="${c.client_type}:${c.client_id}">+ Акт</button>`:'Только просмотр'}</div></td></tr>`;
    }).join('');
    content = `${clientBar}<div class="table-scroll"><table class="billing-table"><thead><tr><th>Клиент</th><th>Реквизиты</th><th class="num">Ставка</th><th class="num">Депозит</th><th class="num">К актированию</th><th><span class="visually-hidden">Управление</span></th></tr></thead><tbody>${clientRows || '<tr><td colspan="6"><div class="empty"><strong>Клиентов не найдено</strong></div></td></tr>'}</tbody></table></div>`;
  } else if (activeTab === 'service' && staff) {
    const entries = b.service_entries || [];
    const intro = 'Переписка, созвоны и встречи с клиентами. Клиент их не видит: в акте записи без акта сворачиваются в строку «Консультационное сопровождение и координация работ» по ставке клиента. Вносить время можно в общем чате клиента или в карточке заявки.';
    content = `<div class="content"><p class="muted" style="margin-top:0">${intro}</p>${entries.length ? entries.map(e => serviceEntryItem(e, { showClient: true, canDelete: e.author_id === state.user.id || isDispatcher() })).join('') : '<div class="empty"><strong>Записей пока нет</strong>Время на коммуникацию появится здесь.</div>'}</div>`;
  } else {
    let txs = b.transactions || b.recent_transactions || [];
    const txType = state.billingTxType || 'all';
    if (txType !== 'all') txs = txs.filter(t => (t.tx_type || 'deposit') === txType);
    if (clientFilter) txs = txs.filter(t => (t.organization_name || t.customer_name || t.client_name || '') === clientFilter);
    if (q) txs = txs.filter(t => `${t.organization_name || ''} ${t.customer_name || ''} ${t.client_name || ''} ${t.description || ''} ${t.amount_rub || ''}`.toLocaleLowerCase('ru-RU').includes(q));
    const txPill = (key, label) => `<button class="billing-filter-pill ${txType === key ? 'active' : ''}" data-tx-type="${key}">${label}</button>`;
    const txBar = `<div class="billing-filter-bar">${txPill('all', 'Все операции')}${txPill('deposit', 'Пополнения')}${txPill('charge', 'Списания')}${txPill('refund', 'Возвраты')}${clientChip}<div class="billing-filter-tools">${searchInput('Поиск по основанию или клиенту')}<button type="button" class="button small" id="billing-export-csv" ${txs.length ? '' : 'disabled'}>Экспорт CSV</button></div></div>`;
    const txRows = txs.map(t => {
      const kind = t.tx_type === 'charge' ? ['charge', 'Списание'] : t.tx_type === 'refund' ? ['refund', 'Возврат'] : ['deposit', 'Пополнение'];
      const clientName = t.organization_name || t.customer_name || t.client_name || 'Клиент';
      return `<tr><td>${date(t.created_at)}</td>${staff ? `<td><strong>${esc(clientName)}</strong></td>` : ''}<td><span class="billing-tx-badge ${kind[0]}">${kind[1]}</span></td>${staff ? `<td class="num"><strong style="color:${t.minutes > 0 ? 'var(--accent-ink)' : t.minutes < 0 ? 'var(--late)' : 'inherit'}">${t.minutes > 0 ? '+' : ''}${hours(t.minutes)}</strong></td>` : ''}<td class="num"><strong>${rub(t.amount_rub)}</strong></td><td>${esc(t.description || '—')}</td><td><small class="muted">${esc(t.created_by_name || 'Система')}</small></td></tr>`;
    }).join('');
    content = `${txBar}${txs.length ? `<div class="table-scroll"><table class="billing-table"><thead><tr><th>Дата</th>${staff ? '<th>Клиент</th>' : ''}<th>Операция</th>${staff ? '<th class="num">Объём</th>' : ''}<th class="num">Сумма</th><th>Основание</th><th>Автор</th></tr></thead><tbody>${txRows}</tbody></table></div>` : '<div class="empty"><strong>Операций не найдено</strong>Попробуйте сбросить фильтры или изменить запрос.</div>'}`;
  }

  let side = '';
  if (staff) {
    const maxBalance = Math.max(1, ...clients.map(c => Math.abs(c.deposit_balance_rub || 0)));
    const balanceRows = clients.slice().sort((x, y) => (y.deposit_balance_rub || 0) - (x.deposit_balance_rub || 0)).map(c => {
      const m = c.deposit_balance_rub || 0;
      const width = Math.abs(m) / maxBalance * 100;
      const active = clientFilter === c.name ? ' is-selected' : '';
      return `<button type="button" class="balance-row balance-row-btn${active}" data-filter-client="${esc(c.name)}" title="Фильтровать документы и операции по клиенту ${esc(c.name)}"><span>${esc(c.name)}</span><strong class="${m < 0 ? 'neg' : m > 0 ? 'pos' : ''}">${m > 0 ? '+' : m < 0 ? '−' : ''}${rub(Math.abs(m))}</strong><div class="balance-track" aria-hidden="true"><div>${m < 0 ? `<i class="neg" style="width:${width}%"></i>` : ''}</div><div>${m > 0 ? `<i class="pos" style="width:${width}%"></i>` : ''}</div></div></button>`;
    }).join('');
    side = `<div class="context-stack"><section class="panel content"><div class="card-head"><h2>Балансы клиентов</h2><span class="muted">клик — фильтр</span></div>${balanceRows || '<p class="muted">Клиентов пока нет.</p>'}</section>${canManage&&totalUnbilled > 0 ? `<section class="focus-panel"><span class="focus-overline">Пора закрыть период</span><h2>${hours(totalUnbilled)} выполнено без акта</h2><p>Сформируйте акт, чтобы списать согласованную стоимость с депозита клиента.</p><div class="focus-actions"><button class="button on-dark" id="btn-close-period">Сформировать акт</button></div></section>` : ''}</div>`;
  }

  const history = b.has_historical_work ? '<a class="button primary" href="#reconciliation">Сверка по реестрам</a>' : '';
  const month = new Date().toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  const supportView = activeTab === 'support';
  if (state.view === 'billing') syncRoute();
  shell('Биллинг и счета', supportView ? '' : history + actions, `${supportView ? '' : kpis}<div class="${staff && activeTab !== 'support' ? 'split billing-split' : ''}"><section class="panel">${tabs}${content}</section>${activeTab==='support' ? '' : side}</div><div id="billing-modal-slot"></div>`, { kicker: supportView ? 'Пакеты сопровождения' : month.charAt(0).toUpperCase() + month.slice(1) });

  if (supportView) SupportUI.render(document.querySelector('#support-report'), staff ? clients : [b], staff, canManage && staff);
  document.querySelectorAll('[data-support-client]').forEach(btn=>btn.onclick=()=>{
    state.supportKey = btn.dataset.supportClient;
    state.supportMonth = '';
    state.billingTab = 'support';
    renderBilling();
  });
  attachBillingHandlers();
  bindWorkspaceTabs();
}

function bindWorkspaceTabs() {
  document.querySelectorAll('.conversation [role="tablist"], .billing-tabs').forEach(list => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    tabs.forEach(tab => {
      tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1;
      tab.addEventListener('click', () => {
        const key = tab.dataset.detailTab || tab.dataset.tab;
        const current = document.querySelector(`[data-detail-tab="${key}"], .billing-tab[data-tab="${key}"]`);
        current?.closest('[role="tablist"]')?.querySelectorAll('[role="tab"]').forEach(item => { item.tabIndex = item === current ? 0 : -1; });
        current?.focus({ preventScroll: true });
      });
    });
    list.onkeydown = event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const index = tabs.indexOf(document.activeElement);
      if (index < 0) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[next].click();
      const selected = document.querySelector('.conversation [role="tab"][aria-selected="true"], .billing-tabs [aria-selected="true"]');
      selected?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    };
  });
}

function bindBillingDialog(slot) {
  const trigger = document.activeElement;
  const wrapper = slot.querySelector('#billing-modal');
  const dialog = document.createElement('dialog');
  dialog.id = wrapper.id;
  dialog.className = wrapper.className;
  dialog.append(...wrapper.childNodes);
  wrapper.replaceWith(dialog);
  const heading = dialog.querySelector('h2');
  heading.id = 'billing-dialog-title';
  dialog.setAttribute('aria-labelledby', heading.id);
  const closeButton = dialog.querySelector('#modal-close');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Закрыть окно');
  const close = () => {
    if (dialog.classList.contains('closing')) return;
    dialog.classList.add('closing');
    setTimeout(() => { dialog.close(); dialog.remove(); if (trigger?.isConnected) trigger.focus(); }, reduceMotion() ? 0 : 150);
  };
  closeButton.onclick = close;
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  dialog.showModal();
  dialog.querySelector('input:not([type="hidden"]), select, textarea')?.focus();
}

function prepareBillingTables() {
  document.querySelectorAll('.billing-table').forEach(table => {
    const labels = [...table.querySelectorAll('thead th')].map(th => th.textContent.trim());
    table.querySelectorAll('tbody tr').forEach(row => [...row.cells].forEach((cell, i) => { if (cell.colSpan === 1) cell.dataset.label = labels[i] || ''; }));
  });
}

function attachBillingHandlers() {
  document.querySelector('#btn-company-profile')?.addEventListener('click', openCompanyProfile);
  prepareBillingTables();
  document.querySelectorAll('[data-billing-jump]').forEach(btn => {
    btn.onclick = () => {
      const key = btn.dataset.billingJump;
      state.billingSearch = state.billingClientFilter = '';
      state.billingTab = key === 'issued' ? 'docs' : key === 'tx' ? 'tx' : 'clients';
      if (state.billingTab === 'docs') state.billingFilter = key;
      if (state.billingTab === 'clients') state.billingClientSubfilter = key;
      if (state.billingTab === 'tx') state.billingTxType = 'all';
      renderBilling();
      const tab = document.querySelector('.billing-tab.active');
      queueMicrotask(() => {
        if (!tab?.isConnected) return;
        tab.focus({preventScroll:true});
        tab.scrollIntoView({block:'start', inline:'nearest', behavior:'instant'});
      });
    };
  });
  document.querySelectorAll('.billing-tab').forEach(btn => {
    btn.onclick = () => {
      if (state.billingTab !== btn.dataset.tab) state.billingSearch = '';
      state.billingTab = btn.dataset.tab;
      renderBilling();
    };
  });

  document.querySelectorAll('.billing-filter-pill[data-filter]').forEach(btn => {
    btn.onclick = () => {
      state.billingFilter = btn.dataset.filter;
      renderBilling();
    };
  });
  document.querySelectorAll('[data-client-subfilter]').forEach(btn => {
    btn.onclick = () => {
      state.billingClientSubfilter = btn.dataset.clientSubfilter;
      renderBilling();
    };
  });
  document.querySelectorAll('[data-tx-type]').forEach(btn => {
    btn.onclick = () => {
      state.billingTxType = btn.dataset.txType;
      renderBilling();
    };
  });
  document.querySelectorAll('[data-filter-client]').forEach(btn => {
    btn.onclick = () => {
      const name = btn.dataset.filterClient;
      state.billingSearch = '';
      state.billingClientFilter = state.billingClientFilter === name ? '' : name;
      if (state.billingTab === 'clients' || state.billingTab === 'service') state.billingTab = 'docs';
      renderBilling();
    };
  });
  document.querySelector('#billing-clear-client')?.addEventListener('click', () => {
    state.billingClientFilter = '';
    renderBilling();
  });
  document.querySelector('#billing-search')?.addEventListener('input', e => {
    const pos = e.target.selectionStart;
    state.billingSearch = e.target.value;
    renderBilling();
    const next = document.querySelector('#billing-search');
    if (next) { next.focus(); if (pos != null) next.setSelectionRange(pos, pos); }
  });
  document.querySelector('#btn-pay-debt')?.addEventListener('click', () => {
    openCustomerInvoiceModal(-(state.billing.balance_rub ?? state.billing.deposit_balance_rub));
  });
  document.querySelector('#billing-export-csv')?.addEventListener('click', () => {
    const table = document.querySelector('.billing-table');
    if (!table) return;
    const rows = [...table.querySelectorAll('tr')].map(tr =>
      [...tr.children].slice(0, -1).map(cell => `"${cell.innerText.replace(/\s+/g, ' ').trim().replace(/"/g, '""')}"`).join(';')
    );
    const blob = new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `billing-${state.billingTab || 'docs'}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  document.querySelectorAll('[data-mark-signed]').forEach(button => button.onclick = async () => {
    if (button.dataset.confirm !== '1') { button.dataset.confirm = '1'; button.textContent = 'Точно подписан?'; return; }
    button.disabled = true;
    try { await api(`/billing/invoices/${button.dataset.markSigned}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'signed' }) }); toast('Акт отмечен как подписанный'); await openBilling(); }
    catch (error) { showError(error); button.disabled = false; }
  });
  document.querySelectorAll('[data-mark-paid]').forEach(btn => {
    btn.onclick = async () => {
      if (btn.dataset.confirm !== '1') { btn.dataset.confirm = '1'; btn.textContent = `Подтверждаю поступление · ${btn.dataset.receipt}`; return; }
      btn.disabled = true;
      const id = Number(btn.dataset.markPaid);
      try {
        await api(`/billing/invoices/${id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'paid' })
        });
        toast(`Оплата подтверждена · ${btn.dataset.receipt}`);
        await openBilling();
      } catch(err) {
        showError(err);
        btn.disabled = false;
      }
    };
  });

  document.querySelectorAll('[data-mark-cancel]').forEach(btn => {
    btn.onclick = async () => {
      if (btn.dataset.confirm !== '1') { btn.dataset.confirm = '1'; btn.textContent = 'Аннулировать?'; return; }
      btn.disabled = true;
      const id = Number(btn.dataset.markCancel);
      try {
        await api(`/billing/invoices/${id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'cancelled' })
        });
        toast('Документ аннулирован');
        await openBilling();
      } catch(err) {
        showError(err);
      }
    };
  });



  bindServiceDelete(openBilling);
  document.querySelector('#btn-create-act')?.addEventListener('click', () => openActModal());
  document.querySelector('#btn-close-period')?.addEventListener('click', () => openActModal());
  document.querySelector('#btn-create-invoice')?.addEventListener('click', () => openInvoiceModal());
  document.querySelector('#btn-create-deposit')?.addEventListener('click', () => openDepositModal());
  document.querySelector('#btn-customer-deposit')?.addEventListener('click', () => openCustomerInvoiceModal());

  document.querySelectorAll('[data-edit-client]').forEach(btn => {
    btn.onclick = () => {
      const [type, id] = btn.dataset.editClient.split(':');
      const c = state.billingClients.find(x => x.client_type === type && x.client_id === Number(id));
      if (c) openClientRateModal(c);
    };
  });

  document.querySelectorAll('[data-act-client]').forEach(btn => {
    btn.onclick = () => openActModal(btn.dataset.actClient);
  });

  document.querySelectorAll('[data-deposit-client]').forEach(btn => {
    btn.onclick = () => openDepositModal(btn.dataset.depositClient);
  });
}

async function openActModal(preselectedKey = '', ticketId = null) {
  const slot = document.querySelector('#billing-modal-slot');
  if (!slot) return;
  const clients = (state.billingClients || []).filter(c => !ticketId || `${c.client_type}:${c.client_id}` === preselectedKey);
  if (ticketId && !clients.length) return showError(new Error('Клиент заявки недоступен для выставления акта.'));

  slot.innerHTML = `
    <div class="billing-modal-backdrop" id="billing-modal">
      <div class="billing-modal-card">
        <div class="billing-modal-head">
          <h2>Сформировать акт выполненных работ</h2>
          <button class="billing-modal-close" id="modal-close">&times;</button>
        </div>
        <form id="act-form" class="form">
          <label>Клиент
            <select class="field" name="client_key" id="act-client-select" required>
              ${ticketId ? '' : '<option value="">-- Выберите организацию или клиента --</option>'}
              ${clients.map(c => `
                <option value="${c.client_type}:${c.client_id}" ${preselectedKey === `${c.client_type}:${c.client_id}` ? 'selected' : ''}>
                  ${esc(c.name)} (${['org','organization'].includes(c.client_type) ? 'Организация' : 'Физлицо'}, ставка ${c.hourly_rate_rub} ₽/ч)
                </option>
              `).join('')}
            </select>
          </label>
          <div style="font-weight:700; margin-top:8px; font-size:13px">Заявки и сопровождение для включения в акт:</div>
          <div id="act-tickets-box" class="billing-ticket-list">
            <div class="muted">Выберите клиента для отображения заявок и сопровождения без акта</div>
          </div>
          <div class="row">
            <label style="flex:1">Период с
              <input class="field" type="date" name="period_start">
            </label>
            <label style="flex:1">по
              <input class="field" type="date" name="period_end">
            </label>
          </div>
          <label>Предмет акта / Примечание
            <textarea class="field" name="notes" placeholder="Оказание услуг по технической поддержке и сопровождению..."></textarea>
          </label>
          <div id="act-totals-bar" style="padding:10px 14px; background:var(--accent-soft); border-radius:var(--radius-sm); font-size:13.5px; margin: 10px 0">
            Выбрано заявок: <strong>0</strong> | Трудозатраты: <strong>0 ч</strong> | Сумма к списанию: <strong>0 ₽</strong>
          </div>
          <button class="button primary" id="act-submit-btn" disabled>Сформировать акт и списать сумму</button>
        </form>
      </div>
    </div>
  `;

  bindBillingDialog(slot);

  const select = slot.querySelector('#act-client-select');
  const ticketsBox = slot.querySelector('#act-tickets-box');
  const totalsBar = slot.querySelector('#act-totals-bar');
  const submitBtn = slot.querySelector('#act-submit-btn');

  let loadVersion = 0;

  async function loadTickets(key) {
    const version = ++loadVersion;
    submitBtn.disabled = true;
    totalsBar.textContent = '';
    if (!key) {
      ticketsBox.innerHTML = '<div class="muted">Выберите клиента</div>';
      submitBtn.disabled = true;
      return;
    }
    const [cType, cId] = key.split(':');
    ticketsBox.innerHTML = skeletonLines(3);
    try {
      let [currentTickets, currentServices] = await Promise.all([
        api(`/billing/unbilled-tickets?client_type=${cType}&client_id=${cId}`),
        ticketId ? [] : api(`/service-entries?client_type=${cType}&client_id=${cId}&unbilled=true`)
      ]);
      if (version !== loadVersion || !select.isConnected) return;
      if (ticketId) {
        currentTickets = currentTickets.filter(ticket => ticket.id === ticketId);
        if (!currentTickets.length) {
          ticketsBox.textContent = `Заявка №${ticketId} больше недоступна для актирования. Обновите заявку и проверьте её статус.`;
          submitBtn.disabled = true;
          return;
        }
      }
      if (!currentTickets.length && !currentServices.length) {
        ticketsBox.innerHTML = '<div class="muted">У этого клиента нет завершённых заявок и часов сопровождения без акта.</div>';
        submitBtn.disabled = true;
        recalc();
        return;
      }
      ticketsBox.innerHTML = `
        <div style="padding-bottom:6px; margin-bottom:6px; border-bottom:1px solid var(--line); display:flex; justify-content:space-between">
          <label style="font-weight:700; cursor:pointer"><input type="checkbox" id="act-select-all" checked> Выбрать все</label>
          <small class="muted">${currentTickets.length} ${plural(currentTickets.length, ['заявка', 'заявки', 'заявок'])}${currentServices.length ? ` · ${currentServices.length} ${plural(currentServices.length, ['запись', 'записи', 'записей'])} сопровождения` : ''}</small>
        </div>
        ${currentServices.map(s => `
            <div class="billing-ticket-item">
              <input type="checkbox" class="act-service-cb" value="${s.id}" data-mins="${s.minutes}" checked id="act-sv-${s.id}">
              <label for="act-sv-${s.id}">
                <span><strong>${esc(serviceKindNames[s.kind] || s.kind)}</strong> ${date(s.occurred_at)}: ${esc(s.note)}</span>
                <strong>${hours(s.minutes)}</strong>
              </label>
            </div>`).join('')}
        ${currentTickets.map(t => {
          const mins = t.approved_minutes || 0;
          return `
            <div class="billing-ticket-item">
              <input type="checkbox" class="act-ticket-cb" value="${t.id}" data-mins="${mins}" data-rub="${t.cost_rub}" ${t.status === 'closed' || ticketId ? 'checked' : ''} id="act-cb-${t.id}">
              <label for="act-cb-${t.id}">
                <span><strong>№${t.id}</strong> · ${esc(t.title)}
                  <small style="display:block">${t.status === 'done' ? 'На проверке у клиента' : 'Закрыта'} · ${hours(mins)}</small>
                </span>
                <strong>${t.cost_rub.toLocaleString('ru-RU')} ₽</strong>
              </label>
            </div>
          `;
        }).join('')}
      `;
      slot.querySelector('#act-select-all').onchange = (e) => {
        slot.querySelectorAll('.act-ticket-cb,.act-service-cb').forEach(cb => { cb.checked = e.target.checked; });
        recalc();
      };
      slot.querySelectorAll('.act-ticket-cb,.act-service-cb').forEach(cb => {
        cb.onchange = () => recalc();
      });
      recalc();
    } catch(err) {
      if (version !== loadVersion || !select.isConnected) return;
      ticketsBox.innerHTML = `<div class="muted" style="color:var(--late)">Ошибка: ${esc(err.message)}</div>`;
    }
  }

  function recalc() {
    const key = select.value;
    if (!key) return;
    const [cType, cId] = key.split(':');
    const client = clients.find(x => x.client_type === cType && x.client_id === Number(cId));
    const rate = client ? client.hourly_rate_rub : 3000;
    const checked = Array.from(slot.querySelectorAll('.act-ticket-cb:checked,.act-service-cb:checked'));
    const all = slot.querySelector('#act-select-all');
    if (all) {
      const count = slot.querySelectorAll('.act-ticket-cb,.act-service-cb').length;
      all.checked = checked.length === count;
      all.indeterminate = checked.length > 0 && checked.length < count;
    }
    const checkedTickets = slot.querySelectorAll('.act-ticket-cb:checked').length;
    let totalMins = 0;
    checked.forEach(cb => { totalMins += Number(cb.dataset.mins || 0); });
    const ticketRub = checked.filter(cb=>cb.classList.contains('act-ticket-cb')).reduce((sum,cb)=>sum+Number(cb.dataset.rub||0),0);
    const serviceMins = checked.filter(cb=>cb.classList.contains('act-service-cb')).reduce((sum,cb)=>sum+Number(cb.dataset.mins||0),0);
    const rub = ticketRub + Math.round(serviceMins / 60 * rate);
    totalsBar.innerHTML = `Выбрано заявок: <strong>${checkedTickets}</strong>, сопровождение: <strong>${checked.length - checkedTickets}</strong> | Трудозатраты: <strong>${hours(totalMins)}</strong> | Сумма к списанию: <strong>${rub.toLocaleString('ru-RU')} ₽</strong>`;
    submitBtn.disabled = checked.length === 0;
  }

  select.onchange = () => loadTickets(select.value);
  if (select.value) loadTickets(select.value);

  slot.querySelector('#act-form').onsubmit = async (e) => {
    e.preventDefault();
    submitBtn.disabled = true;
    const form = new FormData(e.target);
    const [client_type, client_id_str] = form.get('client_key').split(':');
    const ticket_ids = Array.from(slot.querySelectorAll('.act-ticket-cb:checked')).map(cb => Number(cb.value));
    const service_entry_ids = Array.from(slot.querySelectorAll('.act-service-cb:checked')).map(cb => Number(cb.value));
    try {
      const doc = await api('/billing/invoices', {
        method: 'POST',
        body: JSON.stringify({
          doc_type: 'act',
          client_type,
          client_id: Number(client_id_str),
          period_start: form.get('period_start') || null,
          period_end: form.get('period_end') || null,
          notes: form.get('notes') || '',
          ticket_ids,
          service_entry_ids
        })
      });
      await showCreatedDocument(slot, doc, form.get('client_key'));
    } catch(err) {
      showError(err);
      submitBtn.disabled = false;
    }
  };
}

async function showCreatedDocument(slot, doc, key) {
  if (!slot.isConnected) return;
  slot.replaceChildren();
  Object.assign(state, {billingTab:'docs', billingFilter:'all', billingSearch:'', billingClientFilter:''});
  await openBilling();
  const tabs = document.querySelector('.billing-tabs');
  if (!tabs || !state.billing?.invoices?.some(row => row.id === doc.id)) return;
  const act = doc.doc_type === 'act';
  const client = key && state.billingClients.find(c => `${c.client_type}:${c.client_id}` === key);
  const amount = doc.total_rub.toLocaleString('ru-RU') + ' ₽';
  const banner = document.createElement('section');
  banner.className = 'billing-formula';
  banner.tabIndex = -1;
  banner.setAttribute('role','status');
  banner.innerHTML = `<div><strong>${act ? 'Акт' : 'Счёт'} № ${esc(doc.number)} · ${amount}</strong>
    <div>${client ? esc(client.name) + ' · ' : ''}${act ? 'Сумма списана с депозита.' : 'Счёт выставлен. Баланс изменится после подтверждения оплаты.'}</div></div>
    <a class="button small" target="_blank" rel="noopener" href="/api/billing/invoices/${doc.id}/print">Открыть / PDF</a>
    ${act && client && doc.total_rub > 0 ? '<button class="button small primary" id="invoice-from-act">Выставить счёт на сумму акта</button>' : ''}`;
  tabs.before(banner);
  banner.querySelector('#invoice-from-act')?.addEventListener('click', () => openInvoiceModal(key, doc));
  banner.focus({preventScroll:true});
  banner.scrollIntoView({block:'start'});
}

async function openInvoiceModal(preselectedKey = '', act = null) {
  const slot = document.querySelector('#billing-modal-slot');
  if (!slot) return;
  const clients = state.billingClients.filter(c => !act || `${c.client_type}:${c.client_id}` === preselectedKey);

  slot.innerHTML = `
    <div class="billing-modal-backdrop" id="billing-modal">
      <div class="billing-modal-card">
        <div class="billing-modal-head">
          <h2>Выставить счёт на оплату</h2>
          <button class="billing-modal-close" id="modal-close">&times;</button>
        </div>
        <form id="invoice-form" class="form">
          <label>Клиент
            <select class="field" name="client_key" id="inv-client-select" required>
              <option value="">-- Выберите организацию или клиента --</option>
              ${clients.map(c => `
                <option value="${c.client_type}:${c.client_id}" ${preselectedKey === `${c.client_type}:${c.client_id}` ? 'selected' : ''}>
                  ${esc(c.name)} (ставка ${c.hourly_rate_rub} ₽/ч, баланс ${(c.deposit_balance_rub ?? c.balance_rub ?? 0).toLocaleString('ru-RU')} ₽)
                </option>
              `).join('')}
            </select>
          </label>
          <label>Сумма счёта, ₽
            <input class="field" type="number" name="amount_rub" id="inv-hours" min="1" max="100000000" step="1" value="30000" required>
          </label>
          <div id="inv-preview-bar" style="padding:10px 14px; background:var(--accent-soft); border-radius:var(--radius-sm); font-size:14px; margin: 8px 0">
            Итого к оплате: <strong>30 000 ₽</strong>
          </div>
          <label>Назначение платежа / Примечание
            <textarea class="field" name="notes" placeholder="Пополнение депозита по договору"></textarea>
          </label>
          <button class="button primary" id="inv-submit-btn">Выставить счёт</button>
        </form>
      </div>
    </div>
  `;

  bindBillingDialog(slot);

  const select = slot.querySelector('#inv-client-select');
  const hoursInput = slot.querySelector('#inv-hours');
  const previewBar = slot.querySelector('#inv-preview-bar');
  if (act) {
    hoursInput.value = String(act.total_rub);
    slot.querySelector('[name=notes]').value = `Пополнение депозита на сумму акта № ${act.number}`;
  }

  function updateSum() {
    const key = select.value;
    const hoursVal = Number(hoursInput.value || 0);
    let rate = 3000;
    if (key) {
      const [cType, cId] = key.split(':');
      const c = clients.find(x => x.client_type === cType && x.client_id === Number(cId));
      if (c) rate = c.hourly_rate_rub;
    }
    const sum = Math.round(hoursVal);
    previewBar.innerHTML = `Ставка: <strong>${rate.toLocaleString('ru-RU')} ₽/ч</strong> | Итого к оплате: <strong>${sum.toLocaleString('ru-RU')} ₽</strong>`;
  }

  select.onchange = updateSum;
  hoursInput.oninput = updateSum;
  updateSum();

  slot.querySelector('#invoice-form').onsubmit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const [client_type, client_id_str] = form.get('client_key').split(':');
    const amount_rub = Number(form.get('amount_rub'));
    try {
      const doc = await api('/billing/invoices', {
        method: 'POST',
        body: JSON.stringify({
          doc_type: 'invoice',
          client_type,
          client_id: Number(client_id_str),
          amount_rub,
          notes: form.get('notes') || ''
        })
      });
      await showCreatedDocument(slot, doc, form.get('client_key'));
    } catch(err) {
      showError(err);
    }
  };
}

async function openDepositModal(preselectedKey = '') {
  const slot = document.querySelector('#billing-modal-slot');
  if (!slot) return;
  const clients = state.billingClients || [];

  slot.innerHTML = `
    <div class="billing-modal-backdrop" id="billing-modal">
      <div class="billing-modal-card">
        <div class="billing-modal-head">
          <h2>Пополнение денежного депозита</h2>
          <button class="billing-modal-close" id="modal-close">&times;</button>
        </div>
        <form id="deposit-form" class="form">
          <label>Клиент
            <select class="field" name="client_key" id="dep-client-select" required>
              <option value="">-- Выберите организацию или клиента --</option>
              ${clients.map(c => `
                <option value="${c.client_type}:${c.client_id}" ${preselectedKey === `${c.client_type}:${c.client_id}` ? 'selected' : ''}>
                  ${esc(c.name)} (текущий баланс: ${(c.balance_hours ?? ((c.balance_minutes || 0) / 60)).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} ч)
                </option>
              `).join('')}
            </select>
          </label>
          <div class="row">
            <label style="flex:1">Количество часов
              <input class="field" type="number" name="hours" id="dep-hours" min="0.25" max="1000" step="0.25" value="10" required>
            </label>
            <label style="flex:1">Сумма (₽)
              <input class="field" type="number" name="amount_rub" id="dep-amount" min="1" max="10000000" step="1" value="30000" required>
            </label>
          </div>
          <label>Основание пополнения
            <input class="field" type="text" name="description" placeholder="Банковский платёж по договору №... / Бонусные часы" required>
          </label>
          <button class="button primary">Зачислить на баланс</button>
        </form>
      </div>
    </div>
  `;

  bindBillingDialog(slot);

  const select = slot.querySelector('#dep-client-select');
  const hoursInput = slot.querySelector('#dep-hours');
  const amountInput = slot.querySelector('#dep-amount');

  function updateDepositPreview() {
    const key = select.value;
    const hoursVal = Number(hoursInput.value || 0);
    if (key) {
      const [cType, cId] = key.split(':');
      const c = clients.find(x => x.client_type === cType && x.client_id === Number(cId));
      if (c) {
        amountInput.value = Math.round(hoursVal * c.hourly_rate_rub);
      }
    }
  }

  select.onchange = updateDepositPreview;
  hoursInput.oninput = updateDepositPreview;

  slot.querySelector('#deposit-form').onsubmit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const [client_type, client_id_str] = form.get('client_key').split(':');
    const hoursVal = Number(form.get('hours'));
    const amount_rub = Number(form.get('amount_rub'));
    const description = form.get('description');
    try {
      await api('/billing/deposit', {
        method: 'POST',
        body: JSON.stringify({
          client_type,
          client_id: Number(client_id_str),
          minutes: 0,
          amount_rub,
          description
        })
      });
      slot.innerHTML = '';
      await openBilling();
    } catch(err) {
      showError(err);
    }
  };
}

function openClientRateModal(c) {
  const slot = document.querySelector('#billing-modal-slot');
  if (!slot) return;

  slot.innerHTML = `
    <div class="billing-modal-backdrop" id="billing-modal">
      <div class="billing-modal-card">
        <div class="billing-modal-head">
          <h2>Тариф и реквизиты: ${esc(c.name)}</h2>
          <button class="billing-modal-close" id="modal-close">&times;</button>
        </div>
        <form id="rate-form" class="form">
          <label>Почасовая ставка (₽/час)
            <input class="field" type="number" name="hourly_rate_rub" min="500" max="100000" step="100" value="${c.hourly_rate_rub || 3000}" required>
          </label>
          <div class="row">
            <label style="flex:1">ИНН
              <input class="field" type="text" name="inn" maxlength="20" value="${esc(c.inn || '')}" placeholder="7701234567">
            </label>
            <label style="flex:1">КПП
              <input class="field" type="text" name="kpp" maxlength="20" value="${esc(c.kpp || '')}" placeholder="770101001">
            </label>
          </div>
          <label>Юридический адрес
            <textarea class="field" name="legal_address" placeholder="125009, г. Москва, ул. Тверская, д. 1...">${esc(c.legal_address || '')}</textarea>
          </label>
          ${[['ogrn','ОГРН'],['bank_name','Банк'],['bik','БИК'],['bank_account','Расчётный счёт'],['corr_account','Корреспондентский счёт']].map(([key,label])=>`<label>${label}<input class="field" name="${key}" maxlength="150" value="${esc(c[key]||'')}"></label>`).join('')}
          <button class="button primary">Сохранить изменения</button>
        </form>
      </div>
    </div>
  `;

  bindBillingDialog(slot);

  slot.querySelector('#rate-form').onsubmit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    try {
      await api(`/billing/clients/${c.client_type}/${c.client_id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...Object.fromEntries(form),
          hourly_rate_rub: Number(form.get('hourly_rate_rub')),
          inn: form.get('inn') || '',
          kpp: form.get('kpp') || '',
          legal_address: form.get('legal_address') || ''
        })
      });
      slot.innerHTML = '';
      await openBilling();
    } catch(err) {
      showError(err);
    }
  };
}

function openCustomerInvoiceModal(amount = 0) {
  const slot = document.querySelector('#billing-modal-slot');
  if (!slot) return;
  const b = state.billing || {};
  slot.innerHTML = `<div class="billing-modal-backdrop" id="billing-modal"><div class="billing-modal-card"><div class="billing-modal-head"><h2>Пополнение денежного депозита</h2><button class="billing-modal-close" id="modal-close" aria-label="Закрыть">&times;</button></div><form id="cust-invoice-form" class="form"><p>После подтверждения оплаты на депозит поступит указанная сумма в рублях. Создание счёта само по себе не пополняет баланс.</p><label>Сумма пополнения, ₽<input class="field" name="amount_rub" id="cust-amount" type="number" min="1" max="10000000" step="1" placeholder="Введите сумму" required></label><p id="cust-inv-preview" role="status"></p><button class="button primary">Сформировать счёт</button></form></div></div>`;
  bindBillingDialog(slot);
  const input = slot.querySelector('#cust-amount');
  if (Number.isSafeInteger(amount) && amount > 0) input.value = String(amount);
  const preview = slot.querySelector('#cust-inv-preview');
  const update = () => {
    const amount = input.valueAsNumber;
    preview.textContent = !input.value ? '' : input.validity.valid ? `После оплаты на депозит поступит ${amount.toLocaleString('ru-RU')} ₽.` : 'Укажите целую сумму от 1 до 10 000 000 ₽';
    const pending = b.invoices?.find(d => d.doc_type === 'invoice' && d.status === 'issued' && d.total_rub === amount);
    if (pending) {
      const link = document.createElement('a');
      link.href = `/api/billing/invoices/${pending.id}/print`;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = `Открыть счёт № ${pending.number}`;
      preview.append(' На эту сумму уже есть неоплаченный счёт. ', link);
    }
    slot.querySelector('#cust-invoice-form button.primary').textContent = pending ? 'Создать ещё один счёт' : 'Сформировать счёт';
  };
  input.addEventListener('input', update); update();
  slot.querySelector('#cust-invoice-form').onsubmit = async e => {
    e.preventDefault(); const button = e.target.querySelector('button'); button.disabled = true;
    try {
      const doc = await api('/billing/invoices', {method:'POST', body:JSON.stringify({doc_type:'invoice',client_type:b.client_type,client_id:b.client_id,amount_rub:Number(input.value),notes:'Пополнение денежного депозита'})});
      await showCreatedDocument(slot, doc, null);
    } catch(error) {showError(error); button.disabled=false;}
  };
}

async function openHash(){
  if(!state.user||state.user.must_change_credentials)return;
  beginNavigation();
  state.restoringRoute=true;
  try{
    const route=location.hash.slice(1).replace(/^\//, '');
    const guideMatch=route.match(/^guide(?:\/([a-z-]+))?$/);
    if(guideMatch){if(state.user.role!=='customer')return setView('tickets');state.guideTopic=guideMatch[1]||'start';state.view='guide';state.error='';render();return;}
    const thread = route.match(/^task-chat\/(\d+)$/);
    if (thread) return await openTaskChat(Number(thread[1]));
    const taskMatch=route.match(/^task\/(\d+)$/);if(taskMatch){if(state.user.role==='customer')return setView('tickets');return await TasksUI.open(Number(taskMatch[1]));}const match=route.match(/^(ticket|chat|ticket-chat)\/(\d+)$/);
    if(match?.[1]==='ticket-chat')return await openTicketChat(Number(match[2]));
    if(match)return await (match[1]==='ticket'?openTicket(Number(match[2])):openChat(Number(match[2])));
    if(route==='billing/support'){state.billingTab='support';return await openBilling();}
    if(route==='billing' && state.billingTab==='support')state.billingTab='docs';
    if(route==='admin')return setView(state.user.role==='admin'?'admin':'tickets');
    if(route==='reconciliation') return setView(state.user.role==='admin'?'reconciliation':'tickets');
    if(route==='payroll')return setView(state.user.role==='customer'?'tickets':'payroll');
    const loaders={messengers:openMessengers,analytics:openAnalytics,kb:openKb,webhooks:openWebhooks,billing:openBilling,specialists:openSpecialists};
    if(route==='webhooks'&&state.user.role!=='admin')return setView('tickets');
    if(route==='analytics'&&!isDispatcher())return setView('tickets');
    if(loaders[route])return await loaders[route]();
    const views=['tasks','deals','meetings','tickets','queue','organizations','team','profile','new','notifications','chats','specialists','decisions','timesheet','recurring'];
    if(views.includes(route)&&!(['team','tasks','decisions','timesheet'].includes(route)&&state.user.role==='customer')&&!(route==='queue'&&state.user.role==='customer'))setView(route);
    else if (state.view === 'dashboard' && (!route || route === 'dashboard')) renderDashboard();
    else await openDashboard();
  }catch(error){showError(error);}finally{state.restoringRoute=false;}
}

function allocateRegistryWork(w,scope){
  const dialog=document.createElement('dialog');
  dialog.className='team-dialog settlement-editor';
  dialog.setAttribute('aria-labelledby','allocation-title');
  const candidates=scope.filter(t=>t.organization_id===w.organization_id);
  const a=w.allocation;
  const split=w.receipt_rub==null&&w.payout_cents==null;
  const row=part=>`<div class="allocation-row">
    <label>Заявка<select class="field" required><option value="">Выберите заявку</option>
      ${candidates.map(t=>`<option value="${t.ticket_id}" ${part.ticket_id===t.ticket_id?'selected':''}>№${t.ticket_id} · ${esc(t.title)}</option>`).join('')}</select></label>
    <label>Минуты<input class="field" type="number" required min="1" max="${a.minutes}" value="${part.minutes||''}"></label>
    <button class="button small" type="button" data-remove>Убрать</button></div>`;
  dialog.innerHTML=`<form class="team-dialog-form"><header class="team-dialog-head"><h2 id="allocation-title">Распределение работ · строка ${esc(w.source_row)}</h2></header>
    <div class="team-dialog-body"><strong>${esc(w.client)} · ${esc(w.period)} · ${hours(a.minutes)}</strong>
    <p>${esc(w.contractor)} · ${esc(w.note)}</p>
    <p class="muted">Укажите минуты по заявкам этого клиента. Привязка влияет только на сверку. Исходная строка, счета и платежи сохранятся.</p>
    <div data-parts>${(a.parts.length?a.parts:[{minutes:a.minutes}]).map(row).join('')}</div>
    ${split&&candidates.length>1?'<button type="button" class="button small" data-add>+ Ещё заявка</button>':''}
    ${a.parts.length?'<button type="button" class="delivery-link" data-unlink>Снять всю привязку</button>':''}
    <p role="alert"></p></div>
    <footer><strong aria-live="polite"></strong><button class="button" type="button" data-cancel>Отмена</button>
    <button class="button primary">Сохранить</button></footer></form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'), rows=form.querySelector('[data-parts]'), save=form.querySelector('.primary');
  const error=form.querySelector('[role=alert]'), add=form.querySelector('[data-add]');
  const parts=()=>[...rows.children].map(r=>({ticket_id:Number(r.querySelector('select').value),minutes:Number(r.querySelector('input').value)}));
  const paint=()=>{
    const list=parts(), rest=a.minutes-list.reduce((n,p)=>n+p.minutes,0);
    const duplicate=new Set(list.map(p=>p.ticket_id)).size!==list.length;
    form.querySelector('footer strong').textContent=duplicate?'Выберите разные заявки':rest>0?`Осталось ${rest} мин`:rest<0?`Лишних минут · ${-rest}`:`Распределено ${a.minutes} мин`;
    save.disabled=duplicate||rest!==0||!form.checkValidity();
    rows.querySelectorAll('button').forEach(b=>b.disabled=list.length===1);
    if(add)add.disabled=list.length>=candidates.length;
    return rest;
  };
  form.oninput=paint;
  form.onchange=paint;
  if(add)add.onclick=()=>{rows.insertAdjacentHTML('beforeend',row({minutes:Math.max(0,paint())}));paint();rows.lastElementChild.querySelector('select').focus();};
  rows.onclick=e=>{if(e.target.closest('[data-remove]')){e.target.closest('.allocation-row').remove();paint();}};
  const close=()=>dialog.close();
  form.querySelector('[data-cancel]').onclick=close;
  window.addEventListener('hashchange',close,{once:true});
  dialog.onclose=()=>{window.removeEventListener('hashchange',close);dialog.remove();};
  async function submit(list){
    const nav=navigationSnapshot();
    const controls=form.querySelectorAll('input,select,button');
    controls.forEach(el=>el.disabled=true);
    try{
      await api('/billing/reconciliation/allocate',{method:'POST',body:JSON.stringify({source:w.source,source_row:w.source_row,revision:a.revision,parts:list})});
    }catch(err){controls.forEach(el=>el.disabled=false);paint();error.textContent=err.message;return;}
    close();
    try{localStorage.setItem('billing-reconciliation-refresh',String(Date.now()));}catch{}
    if(isNavigationCurrent(nav)){toast(list.length?'Работы распределены':'Привязка снята');await renderReconciliation();}
  }
  form.onsubmit=e=>{e.preventDefault();if(!save.disabled)submit(parts());};
  form.querySelector('[data-unlink]')?.addEventListener('click',()=>{if(confirm('Вернуть всю строку в работы без привязки?'))submit([]);});
  dialog.showModal();paint();
}

async function renderReconciliation() {
  const prior = ['client','period','status'].map(key=>document.querySelector('#recon-'+key)?.value || '');
  const title = 'Сверка по реестрам';
  const actions = '<a class="button" href="#billing">Биллинг</a><a class="button" href="#payroll">Выплаты</a>';
  shell(title, actions, skeleton('billing'));
  const nav = navigationSnapshot();
  let data;
  try { data = await api('/billing/reconciliation'); }
  catch (error) { if (isNavigationCurrent(nav)) showError(error); return; }
  if (!isNavigationCurrent(nav)) return;
  if (!data.scope.length && !data.work.length) return shell(title, actions, empty('Пока нет заявок', 'Создайте заявку, чтобы начать сверку.'));
  const clients = [...new Set([...data.scope,...data.work].map(w => w.client))];
  const byId = new Map(data.scope.map(t => [t.ticket_id, t]));
  const money = n => n == null ? '—' : n.toLocaleString('ru-RU') + ' ₽';
  const total = (a, key='minutes') => a.reduce((s,r) => s + (r[key] || 0), 0);
  const sum = (a,key) => total(a.filter(r => r[key] === 1));
  const link = t => t ? `<a href="#ticket/${t.ticket_id}">${esc(t.title)}</a>` : 'Без однозначной привязки';
  const table = (labels,rows) => `<div class="table-scroll"><table class="billing-table"><thead><tr>${labels.map(l=>`<th>${l}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const line = cells => '<tr>'+cells.map(c=>`<td>${c}</td>`).join('')+'</tr>';
  const periods = [...new Set(data.work.map(w=>w.period))];
  const choices = values => values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
  shell(title, actions, `<section class="panel content">
    <div class="row" style="flex-wrap:wrap;gap:12px">
      <select class="field" aria-label="Клиент" id="recon-client" style="width:auto"><option value="">Все клиенты</option>${choices(clients)}</select>
      <select class="field" aria-label="Период" id="recon-period" style="width:auto"><option value="">Все месяцы</option>${choices(periods)}</select>
      <select class="field" aria-label="Подтверждение" id="recon-status" style="width:auto"><option value="">Все строки</option><option value="yes">Оплачено и выплачено</option><option value="check">Нужна сверка</option><option value="unlinked">Без заявки</option><option value="allocated">Распределено вручную</option><option value="unknown">Оплата или выплата не проверена</option><option value="debt">Клиент не оплатил</option><option value="payout">Не выплачено исполнителю</option></select>
    </div><div class="delivery-tools" id="recon-queue"></div><p class="muted">Одна строка может попасть в несколько фильтров. «Не проверено» означает, что подтверждения нет. Нажмите «Расчёты», чтобы изменить статус, часы или суммы без перехода в заявку. Указанные суммы учитываются отдельно от счетов и платежей по депозиту.</p></section>
    <div id="recon-results"></div>`, {kicker:'Биллинг · история работ'});
  const client = document.querySelector('#recon-client');
  const period = document.querySelector('#recon-period');
  const status = document.querySelector('#recon-status');
  const paint = () => {
    const base=data.work.filter(w=>(!client.value||w.client===client.value)&&(!period.value||w.period===period.value));
    const filters={yes:w=>w.client_paid&&w.contractor_paid,check:w=>!w.client_paid||!w.contractor_paid,
      unlinked:w=>!w.ticket_id,allocated:w=>w.allocation?.parts.length,unknown:w=>w.client_paid==null||w.contractor_paid==null,
      debt:w=>w.client_paid===0,payout:w=>w.contractor_paid===0};
    const work=status.value?base.filter(filters[status.value]):base;
    const queue=document.querySelector('#recon-queue');
    queue.innerHTML=Object.entries({'':'Все строки',unlinked:'Без заявки',unknown:'Не проверено',debt:'Не оплачено',payout:'Не выплачено',allocated:'Распределено вручную'}).map(([id,label])=>{
      const list=id?base.filter(filters[id]):base;
      return `<button class="button small ${status.value===id?'primary':''}" aria-pressed="${status.value===id}" data-filter="${id}">${label} · ${list.length} · ${hours(total(list))}</button>`;
    }).join('');
    queue.onclick=e=>{const b=e.target.closest('[data-filter]');if(b){status.value=b.dataset.filter;paint();}};
    const scope = data.scope.filter(t => !client.value || t.client===client.value);
    const paid = sum(work,'client_paid'), out = sum(work,'contractor_paid');
    const kpi = (label,value) => `<div class="billing-kpi"><span class="billing-kpi-label">${label}</span><strong class="billing-kpi-value">${hours(value)}</strong></div>`;
    function breakdown(field,label) {
      return table([label,'В таблице','Оплачено','Выплачено','Сверить','Получено, ₽','Выплата, USD'],[...new Set(work.map(w=>w[field]))].map(name=>{
        const set = work.filter(w=>w[field]===name);
        return line([esc(name), hours(total(set)),hours(sum(set,'client_paid')),hours(sum(set,'contractor_paid')),hours(total(set.filter(w=>!w.client_paid || !w.contractor_paid))),cash(set,'receipt_rub'),cash(set,'payout_cents')]);
      }));
    }
    const cash = (rows,key) => rows.some(r=>r[key]!=null) ? (key==='receipt_rub'?money(total(rows,key)):settlementMoney(total(rows,key)/100,'$')) : '—';
    const priced = scope.filter(t=>t.agreed_rub != null);
    const proposed = scope.filter(t=>t.preliminary_rub != null);
    const priceSummary = list => list.length ? money(total(list,list===priced?'agreed_rub':'preliminary_rub')) : 'нет суммы';
    const tickets = scope.map(t=>{
      const list = data.work.filter(w=>w.ticket_id===t.ticket_id);
      const price = t.agreed_rub ?? t.preliminary_rub;
      const delta = t.plan_minutes != null && list.length ? t.plan_minutes-total(list) : null;
      const variance = delta == null ? '' : delta < 0 ? 'Сверх плана '+hours(-delta) : delta > 0 ? 'До плана '+hours(delta) : 'По плану';
      return line([`${link(t)}<br><small>${esc(t.client)} · ${esc(statusNames[t.status])}${t.source_status ? '<br>В реестре · '+esc(t.source_status) : ''}</small>`,
        t.plan_minutes!=null ? hours(t.plan_minutes)+(variance ? '<br><small>'+variance+'</small>' : '') : '—',
        price == null ? '—' : money(price)+'<br><small>'+(t.agreed_rub!=null?'Согласовано':'Предварительно')+'</small>',
        list.length ? hours(total(list)) : '—', list.length ? hours(sum(list,'client_paid')) : '—',
        list.length ? hours(sum(list,'contractor_paid')) : '—',
        cash(list,'receipt_rub'),cash(list,'payout_cents'),esc(t.note || '')]);
    });
    const details = work.map((w,index)=>line([esc(w.period)+' · '+esc(w.source_row), esc(w.client)+'<br>'+link(byId.get(w.ticket_id)),esc(w.contractor),hours(w.minutes),
      settlementFlag(w.client_paid)+'<br>'+cash([w],'receipt_rub'),settlementFlag(w.contractor_paid,true)+'<br>'+cash([w],'payout_cents'),esc(w.note),
      `<div class="recon-actions">${w.ticket_id?`<button class="button small" data-calc="${index}">Расчёты</button>`:''}
      ${w.allocation?`<button class="button small" data-allocate="${index}">${w.ticket_id?'Привязка':'Распределить'}</button>`:''}</div>` ]));
    document.querySelector('#recon-results').innerHTML = `
      <div class="billing-kpi-grid">${kpi('Часы в таблице',total(work))}${kpi('Оплачено клиентами',paid)}${kpi('Выплачено подрядчикам',out)}${kpi('Нужна сверка',total(work.filter(w=>!w.client_paid || !w.contractor_paid)))}</div>
      ${work.length ? `<section class="panel content"><h2>По клиентам</h2>${breakdown('client','Клиент')}
      <p class="muted">За весь период по выбранным клиентам · закрыто ${scope.filter(t=>t.status==='closed').length} из ${scope.length} · согласовано ${priceSummary(priced)}. По выбранным строкам получено ${cash(work,'receipt_rub')}, выплачено ${cash(work,'payout_cents')}.</p>
      <details><summary>По исполнителям</summary>${breakdown('contractor','Исполнитель')}</details></section>
      <section class="panel content"><details open><summary>Фактические затраты · ${work.length} строк</summary>${table(['Месяц · строка','Заявка','Исполнитель','Часы','Клиент','Выплата','Примечание','Действия'],details)}</details></section>` : empty('Нет строк по фильтрам','Измените период или статус.')}
      <section class="panel content" style="grid-row:3"><details open><summary>Согласования и выполнение за весь период · ${scope.length} заявок</summary>
      <p>Согласовано <strong>${priceSummary(priced)}</strong> · предварительные оценки <strong>${priceSummary(proposed)}</strong></p>
      <p class="muted">План и цена показаны за весь период. Прочерк означает отсутствие данных. Для редактирования нажмите на название заявки.</p>
      ${table(['Заявка','План','Цена','Факт','Оплачено','Выплачено','Получено, ₽','Выплата, USD','Проверить'],tickets)}</details></section>`;
    prepareBillingTables();
    document.querySelector('#recon-results').onclick=e=>{
      const assign=e.target.closest('[data-allocate]'), calc=e.target.closest('[data-calc]');
      if(assign)allocateRegistryWork(work[assign.dataset.allocate],data.scope);
      if(calc){
        const w=work[calc.dataset.calc];
        editSettlement({...byId.get(w.ticket_id),work:data.work.filter(item=>item.ticket_id===w.ticket_id)},true,w.key);
      }
    };
  };
  [client,period,status].forEach((input,i)=>{
    if ([...input.options].some(o=>o.value===prior[i])) input.value=prior[i];
    input.onchange=paint;
  });
  paint();
}

async function renderPayroll(){
  try{const module=await import('/payroll.js');if(state.view==='payroll')module.render({state,api,shell,esc,hours,toast,showError});}catch(error){showError(error);}
}
async function renderProductivity(){
  const view=state.view;
  if(view!=='recurring'&&state.user.role==='customer')return setView('tickets');
  try{const module=await import('/productivity.js');if(state.view!==view)return;const ctx={state,api,shell,esc,icon,hours,date,plural,toast,showError,openTicket,setView,refresh};
    await (view==='decisions'?module.renderDecisions(ctx):view==='timesheet'?module.renderTimesheet(ctx):module.renderRecurring(ctx));}catch(error){showError(error);}
}
async function renderGuide(){
  if(state.user.role!=='customer')return setView('tickets');
  const accountId=state.user.id;
  try{const module=await import('/guide.js');if(state.view==='guide'&&state.user?.id===accountId)module.render({state,shell,esc,icon,startTour,billingOn,openSupport:async()=>{try{const chat=await api('/chats',{method:'POST'});await refresh();await openChat(chat.id);}catch(error){showError(error);}}});}catch(error){showError(error);}
}
async function renderAdmin(){if(state.user.role!=='admin')return;try{const module=await import('/admin-ui.js');if(state.view==='admin')await module.render({state,api,shell,esc,toast,showError,openTicket,refresh});}catch(error){showError(error);}}
function render() {syncRoute();if(!state.user)return renderAuth();if(state.user.must_change_credentials)return renderCredentials();if(state.view==='dashboard')return renderDashboard();if(state.view==='guide')return renderGuide();if(state.view==='organizations')return renderOrganizations();if(state.view==='profile')return renderProfile();if(state.view==='messengers')return renderMessengers();if(state.view==='queue')return renderQueue();if(state.view==='new')return renderNew();if(state.view==='detail'&&state.current)return renderDetail();if(state.view==='task-chat'&&state.inboxTask)return renderTaskChat();if(state.view==='ticket-chat'&&state.current)return renderTicketChat();if(state.view==='tasks')return TasksUI.render();if(state.view==='task')return TasksUI.renderDetail();if(state.view==='team')return renderTeam();if(state.view==='deals')return TeamUI.renderDeals();if(state.view==='meetings')return TeamUI.renderMeetings();if(state.view==='notifications')return renderNotifications();if(state.view==='chats')return renderChats();if(state.view==='chat'&&state.currentChat)return renderChatDetail();if(state.view==='analytics')return renderAnalytics();if(state.view==='kb')return renderKb();if(state.view==='webhooks')return renderWebhooks();if(state.view==='admin')return renderAdmin();if(state.view==='reconciliation')return renderReconciliation();if(state.view==='payroll')return renderPayroll();if(['decisions','timesheet','recurring'].includes(state.view))return renderProductivity();if(state.view==='billing')return renderBilling();if(state.view==='specialists')return renderSpecialists();renderTickets();}
async function start(){
  const params=new URLSearchParams(location.search);
  if(params.has('invite')||params.has('reset')){renderAuth();return;}
  if(params.has('register'))state.authMode='register';
  if(params.has('register')||params.has('login'))history.replaceState(null,'',location.pathname+location.hash);
  if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});
  try{
    state.user=await api('/me');
    state.view='dashboard';
    if(state.user.must_change_credentials){renderCredentials();return;}
    initRealtime();
    state.restoringRoute=true;
    await refresh();
    await openHash();
    maybeStartTour();
    syncPush();
  }catch(error){
    if(error.status===401){state.user=null;renderAuth();}
    else if(state.user){render();showError(error);}
    else {app.innerHTML='<main class="auth-main"><section class="auth-card"><h1>Не удалось загрузить кабинет</h1><p>Проверьте соединение и повторите попытку.</p><button class="button primary" id="retry-start">Повторить</button></section></main>';document.querySelector('#retry-start').onclick=start;}
  }
}
let routeTimer;const restoreRoute=()=>{clearTimeout(routeTimer);routeTimer=setTimeout(()=>openHash(),0);};
window.addEventListener('hashchange',restoreRoute);
window.addEventListener('popstate',restoreRoute);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState!=='visible'||!state.user)return;
  if((state.view==='detail'||state.view==='ticket-chat'&&state.inboxPane==='messages')&&state.current)markRead('ticket',state.current.ticket.id,state.current.messages);
  if(state.view==='chat'&&state.currentChat)markRead('chat',state.currentChat.chat.id,state.currentChat.messages);
  if(state.user.role==='customer')api('/waiting-on-me').then(w=>{state.waiting=w;}).catch(()=>{});
});
themeMedia.addEventListener?.('change',syncThemeUi);
window.matchMedia('(max-width: 900px)').addEventListener('change', event => {
  if (!event.matches && document.body.classList.contains('nav-open')) document.querySelector('[data-nav-close]')?.click();
});
window.addEventListener('dragover',e=>{if([...(e.dataTransfer?.types||[])].includes('Files'))e.preventDefault();});
window.addEventListener('drop',e=>{if([...(e.dataTransfer?.types||[])].includes('Files'))e.preventDefault();});
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type!=='open-url')return;const target=new URL(e.data.url,location.origin);if(location.hash===target.hash)openHash();else location.hash=target.hash;});
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||!['KeyJ','KeyK'].includes(e.code)||!state.user)return;
  if(e.target.closest?.('input, textarea, select, [contenteditable="true"]')||document.querySelector('.palette-backdrop, .tour-layer, .billing-modal-backdrop'))return;
  const rows=[...document.querySelectorAll('#main .qrow, #main .trow, #main .chat-item:not([hidden]), #main .notification-row')];
  if(!rows.length)return;
  e.preventDefault();
  const current=rows.indexOf(document.activeElement);
  const next=current<0?0:Math.min(rows.length-1,Math.max(0,current+(e.code==='KeyJ'?1:-1)));
  rows[next].focus({preventScroll:true});
  rows[next].scrollIntoView({block:'nearest',behavior:reduceMotion()?'auto':'smooth'});
});
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'&&state.user){e.preventDefault();openPalette();return;}
  if(e.key==='Escape'){if(document.body.classList.contains('nav-open'))document.querySelector('[data-nav-close]')?.click();}
});
start();
setInterval(()=>{
  if (state.user && inboxViews.includes(state.view) && !document.hidden) updateInboxSoon();
},60000);
setInterval(()=>loadNotifications().catch(()=>{}),15000);
setInterval(async()=>{
  try {
    if (['detail','ticket-chat'].includes(state.view) && state.current) await refreshConversation('ticket', state.current.ticket.id);
    else if (state.view === 'chat' && state.currentChat) await refreshConversation('chat', state.currentChat.chat.id);
    else if (state.view === 'task-chat' && state.inboxTask) await refreshTaskDiscussion();
  } catch {}
},15000);


async function openCompanyProfile() {
  try {
    const profile = await api('/billing/company-profile');
    const slot = document.querySelector('#billing-modal-slot');
    const labels = {name:'Название исполнителя',inn:'ИНН',kpp:'КПП',ogrn:'ОГРН',legal_address:'Юридический адрес',bank_name:'Банк',bik:'БИК',bank_account:'Расчётный счёт',corr_account:'Корреспондентский счёт',ceo_name:'Руководитель',ceo_title:'Должность руководителя',accountant_name:'Бухгалтер',vat_rate:'НДС'};
    slot.innerHTML = `<div class="billing-modal-backdrop" id="billing-modal"><div class="billing-modal-card"><div class="billing-modal-head"><h2>Реквизиты исполнителя</h2><button id="modal-close" class="billing-modal-close">×</button></div><form class="form" id="company-profile-form">${Object.entries(labels).map(([key,label])=>`<label>${label}<input class="field" name="${key}" value="${esc(profile[key]||'')}" ${['name','inn','legal_address','bank_name','bik','bank_account','ceo_name'].includes(key)?'required':''}></label>`).join('')}<p class="muted">Изменения применяются к новым документам. Выставленные счета сохраняют свои реквизиты.</p><button class="button primary">Сохранить</button></form></div></div>`;
    bindBillingDialog(slot);
    slot.querySelector('form').onsubmit = async event => {
      event.preventDefault(); const button=event.target.querySelector('button');button.disabled=true;
      try {await api('/billing/company-profile',{method:'PATCH',body:JSON.stringify(Object.fromEntries(new FormData(event.target)))});slot.innerHTML='';toast('Реквизиты сохранены');}catch(error){showError(error);button.disabled=false;}
    };
  }catch(error){showError(error);}
}
