let dashboardTimer;
function scheduleDashboardRefresh() {
  clearTimeout(dashboardTimer);
  dashboardTimer = setTimeout(() => {
    if (state.user && state.view === 'dashboard' && !document.querySelector('dialog[open]')) refresh();
  }, 450);
}

async function openDashboard() {
  setView('dashboard');
  await refresh();
}

function renderDashboard() {
  const me = state.user.id;
  const client = state.user.role === 'customer';
  const manager = !client && isDispatcher();
  const team = client ? {} : state.teamWorkspace || {};
  const permissions = team.my_permissions || [];
  const finance = billingOn() && state.dashboardFinance?.visible ? state.dashboardFinance : null;
  const balance = finance && client && state.balance?.visible ? state.balance : null;
  const role = client ? state.organizations[0]?.name || 'Личный кабинет'
    : state.user.role === 'admin' ? 'Администратор' : manager ? 'Менеджер'
    : state.profile?.job_title || (permissions.includes('billing_read') ? 'Финансовый специалист'
    : permissions.includes('sales') ? 'Продажи' : permissions.includes('tasks') ? 'Исполнитель' : 'Сотрудник');
  const money = n => Number(n).toLocaleString('ru-RU') + ' ₽';
  const now = Date.now();
  const actions = [];
  const bind = fn => {
    actions.push(fn);
    return `data-desk-action="${actions.length - 1}"`;
  };
  const button = (label, fn) => `<button class="button small" ${bind(fn)}>${esc(label)}</button>`;
  const panel = (title, body, link = '') => `<section class="panel desk-panel"><header><h2>${esc(title)}</h2>${link}</header>${body}</section>`;
  const row = ({title, note, symbol, tone = '', tag, run}) => `<button class="desk-row ${tone}" ${bind(run)}>
    <span class="desk-symbol">${icon(symbol, 17)}</span><span class="desk-copy"><strong>${esc(title)}</strong>
    ${note ? `<small>${esc(note)}</small>` : ''}</span>${tag ? `<span class="desk-tag">${esc(tag)}</span>` : ''}${icon('arrow', 15)}</button>`;
  const list = rows => rows.slice(0, 5).map(row).join('') + (rows.length > 5
    ? `<details class="desk-more"><summary>Показать ещё · ${rows.length - 5}</summary>${rows.slice(5).map(row).join('')}</details>` : '');
  const openDocs = (filter = 'all') => {
    Object.assign(state, {billingTab: 'docs', billingFilter: filter, billingSearch: '', billingClientFilter: ''});
    return openBilling();
  };

  const tickets = state.tickets.filter(t => t.status !== 'closed' && (client || manager || t.assignee_id === me))
    .sort((a,b) => b.updated_at.localeCompare(a.updated_at));
  const unread = notificationGroups(state.notifications, team.events || [], state.tickets, state.chats)
    .filter(group => group.unread);
  const unreadCount = unread.reduce((sum, group) => sum + group.unread, 0);
  const deadlines = new Map();
  const decisions = [];
  for (const decision of state.decisions || []) {
    if (decision.kind !== 'overdue') {
      decisions.push(decision);
      continue;
    }
    const previous = deadlines.get(decision.ticket_id);
    if (previous) previous.title += ', ' + decision.title.replace(/^Просрочено: /, '');
    else {
      const first = {...decision};
      deadlines.set(decision.ticket_id, first);
      decisions.push(first);
    }
  }
  const attention = client ? state.waiting.map(w => ({
    title: w.action, note: `№${w.ticket_id} · ${w.title}`, tag: w.amount_rub ? money(w.amount_rub) : waitingAge(w.since).text,
    symbol: waitingIcons[w.kind] || 'ticket', tone: 'high', run: () => openTicket(w.ticket_id, w)
  })) : decisions.map(d => ({
    title: d.title, note: d.detail, symbol: d.task_id ? 'check' : d.ticket_id ? 'ticket' : 'clock',
    tag: d.tone === 'late' ? date(d.since) : d.tone === 'high' ? 'Важно' : '', tone: d.tone,
    run: () => d.ticket_id ? openTicket(d.ticket_id, d) : d.task_id ? TasksUI.open(d.task_id) : setView(d.view || 'notifications')
  }));

  const agenda = [];
  function plan(item, kind, action, when) {
    const due = when ? Date.parse(when) : Infinity;
    const late = due < now;
    const entry = {
      title: item.title, note: [action, item.customer_name].filter(Boolean).join(' · '),
      symbol: {tasks: 'check', deals: 'briefcase', meetings: 'calendar'}[kind],
      tag: when ? date(when) : 'Без срока', due, tone: late ? 'late' : '',
      run: () => kind === 'tasks' ? TasksUI.open(item.id) : TeamUI.workDialog(kind, item)
    };
    if (late) {
      entry.note = kind === 'meetings' ? ['Уточните статус встречи', item.customer_name].filter(Boolean).join(' · ')
        : 'Срок прошёл · ' + entry.note;
      attention.push(entry);
    } else agenda.push(entry);
  }
  for (const t of team.tasks || []) {
    if (['done','cancelled','review'].includes(t.status)) continue;
    if (t.owner_id === me || t.participants?.includes(me)) plan(t, 'tasks', 'Задача', t.due_at);
  }
  for (const m of team.meetings || []) {
    if (m.status !== 'planned') continue;
    const host = m.host_id === me || m.organizer_id === me;
    if (host || (m.participants?.includes(me) && Date.parse(m.starts_at) >= now))
      plan(m, 'meetings', host ? 'Провести встречу' : 'Участвовать во встрече', m.starts_at);
  }
  for (const d of team.deals || []) {
    if (d.owner_id === me && !['won','lost'].includes(d.stage))
      plan(d, 'deals', d.next_action || 'Следующий шаг по сделке', d.due_at);
  }
  if (!client) {
    for (const ticket of tickets) {
      if (ticket.status === 'done') continue;
      const deadline = nearestSla(ticket);
      if (!deadline || deadline.diff < 0) continue;
      const item = {
        title: `№${ticket.id} · ${ticket.title}`, note: `${deadline.label} · ${ticket.customer_company || ticket.customer_name}`,
        due: Date.parse(deadline.due), tag: date(deadline.due), symbol: 'clock',
        tone: deadline.tone === 'soon' ? 'high' : '', run: () => openTicket(ticket.id)
      };
      if (item.tone) attention.push(item);
      else agenda.push(item);
    }
  }
  agenda.sort((a,b) => a.due - b.due);
  if (finance?.invoice) attention.push({
    title: client ? 'Оплатите выставленные счета' : 'Проверьте поступление оплаты',
    note: `Счетов в ожидании оплаты · ${finance.invoice.count}`, tag: money(finance.invoice.total),
    symbol: 'wallet', tone: 'high', run: () => openDocs('issued')
  });
  if (finance?.act) attention.push({
    title: client ? 'Проверьте акты на подпись' : 'Проверьте подписание актов',
    note: `Актов на подписании · ${finance.act.count}`, tag: money(finance.act.total),
    symbol: 'ticket', run: () => openDocs('unsigned')
  });
  if (balance?.low && !finance.invoice) attention.push({
    title: balance.available_rub < 0 ? 'Недостаточно средств на депозите' : 'Депозит заканчивается',
    note: 'Проверить сумму пополнения', tag: money(balance.available_rub), symbol: 'wallet',
    tone: 'high', run: () => openBilling({topUp: true})
  });
  const rank = item => item.tone === 'late' ? 0 : item.tone === 'high' ? 1 : 2;
  attention.sort((a,b) => rank(a) - rank(b));
  const empty = state.loadFailures?.length
    ? 'Часть данных недоступна. Повторите загрузку, чтобы проверить все действия.'
    : client && !state.tickets.length ? 'Создайте первую заявку, чтобы начать работу с поддержкой.'
    : 'Сейчас от вас не требуется действий.';
  const attentionPanel = panel(`Требует внимания · ${attention.length}`,
    attention.length ? list(attention) : `<p class="desk-empty">${icon('check')}${empty}</p>`,
    manager ? button('Очередь SLA', () => setView('queue')) : '');
  const work = agenda.length ? panel('Ближайшие дела', list(agenda)) : '';
  const ticketPanel = panel(`${manager ? 'Заявки клиентов' : 'Мои заявки'} · ${tickets.length}`,
    tickets.slice(0, 4).map(t => row({
      title: `№${t.id} · ${t.title}`, note: client ? t.next_step || t.assignee_name : t.customer_company || t.customer_name,
      tag: statusNames[t.status], symbol: 'ticket', run: () => openTicket(t.id)
    })).join('') || '<p class="desk-empty">Нет открытых заявок</p>',
    button('Все заявки', () => {
      Object.assign(state, {filter: 'all', owner: 'all', search: '', priorityFilter: 'all'});
      setView('tickets');
    }));
  const news = panel(`Непрочитанные · ${unreadCount}`, unread.slice(0,3).map(group => row({
    title: group.title, note: group.events.find(e => !e.read_at)?.text || date(group.latest),
    symbol: group.target === 'chat' ? 'chat' : 'bell', tag: group.unread > 1 ? String(group.unread) : '',
    run: () => openNotificationGroup(group)
  })).join('') || '<p class="desk-empty">Новых уведомлений нет</p>', button('Все события', () => {
    state.notificationFilter = 'all';
    setView('notifications');
  }));
  const documents = finance ? ['invoice','act'].flatMap(kind => (finance[kind]?.documents || []).map(doc =>
    `<a class="desk-doc" href="/api/billing/invoices/${doc.id}/print" target="_blank" rel="noopener">
      <span class="desk-copy"><strong>${kind === 'act' ? 'Акт' : 'Счёт'} № ${esc(doc.number)}</strong>
      <small>${esc(doc.client_name || date(doc.created_at))}</small></span><strong>${money(doc.total_rub)}</strong>${icon('print',16)}</a>`)).join('') : '';
  const finances = finance ? panel('Биллинг', (balance ? `<div class="desk-balance">
    <span>Доступно</span><strong>${money(balance.available_rub)}</strong>
    <small>Депозит ${money(balance.deposit_rub)} · резерв ${money(balance.held_rub)}</small>
    ${button('Пополнить депозит', () => openBilling({topUp: true}))}</div>` : '') +
    (documents || '<p class="desk-empty">Нет счетов к оплате и актов на подпись</p>'), button('Документы', () => openDocs())) : '';
  const shortcuts = ticketShortcuts();
  const resume = [];
  if (shortcuts.newTicket) resume.push({
    title: 'Продолжить создание заявки', symbol: 'ticket', note: 'Черновик', run: () => setView('new')
  });
  const marked = new Set([...shortcuts.drafts, ...shortcuts.pinned]);
  const recent = shortcuts.recent.filter(t => !marked.has(t)).slice(0, 3);
  for (const t of [...marked, ...recent]) {
    const draft = shortcuts.drafts.includes(t);
    const pinned = shortcuts.pinned.includes(t);
    resume.push({
      title: `№${t.id} · ${t.title}`, symbol: draft ? 'chat' : pinned ? 'star' : 'clock',
      note: draft ? 'Продолжить ответ' : pinned ? 'Закреплено' : 'Недавно открывали',
      run: () => openTicket(t.id, {reply: draft})
    });
  }
  const shortcutsPanel = resume.length ? panel('Быстрый доступ', list(resume)) : '';
  const primary = client ? ticketPanel : work + (manager || tickets.length ? ticketPanel : '');
  const tools = button('Обновить', refresh) + (client ? button('Мои заявки', () => setView('tickets'))
    : permissions.includes('sales') && !manager ? button('Сделки', () => setView('deals'))
    : permissions.includes('tasks') ? button('Задачи', () => setView('tasks')) : '');
  const expanded = [...document.querySelectorAll('.desk-more')].map(el => el.open);
  shell('Рабочий стол', tools, `<div class="desk-grid">
    <div class="desk-stack">${attentionPanel}${primary}</div>
    <div class="desk-stack">${shortcutsPanel}${finances}${news}</div></div>`,
    {kicker: state.user.name.includes(role) ? state.user.name : `${role} · ${state.user.name}`});
  document.querySelectorAll('.desk-more').forEach((el, i) => { el.open = Boolean(expanded[i]); });
  document.querySelectorAll('[data-desk-action]').forEach(el => {
    el.onclick = async () => {
      el.disabled = true;
      try { await actions[el.dataset.deskAction](); }
      catch (error) { showError(error); }
      finally { el.disabled = false; }
    };
  });
}
