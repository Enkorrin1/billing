/* Monthly service contract and the ticket's billing choice. Shares the Desk shell. */
const SupportUI = (() => {
  const keyOf = c => `${c.client_type}/${c.client_id}`;
  const money = n => `${n.toLocaleString('ru-RU')} ₽`;
  const duration = m => m == null ? 'По плану' : m < 60 ? `${m} мин` : hours(m);
  const option = (k, label, selected) => `<option value="${esc(k)}" ${k === selected ? 'selected' : ''}>${esc(label)}</option>`;
  const formatMonth = m => new Date(m + '-01T12:00:00').toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });

  function matrix(plan) {
    return `<div class="support-matrix"><div><strong>Сроки SLA</strong><span>Ответ</span><span>Начало работ</span></div>
      ${plan.response.map((value,i) => `<div><b>P${i+1}${!i && plan.continuous ? ' · 24/7' : ''}</b><span>${duration(value)}</span><span>${duration(plan.start[i])}</span></div>`).join('')}
      <p class="muted">Пн–пт, 09:00–19:00 МСК. Во время ожидания данных или согласования отсчёт приостановлен.</p></div>`;
  }

  function editor(data) {
    const plan = data.plan;
    const premium = plan?.code === 'premium' ? plan : null;
    const dates = (name, label) => `<label>${label}<textarea class="field" rows="2" name="${name}" placeholder="2027-01-01, 2027-01-04">${esc(plan?.[name].join(', ') || '')}</textarea></label>`;
    return `<details class="support-settings" ${!plan ? 'open' : ''}>
      <summary>${plan ? 'Изменить условия на выбранный месяц' : 'Подключить пакет сопровождения'}</summary>
      <form class="form" id="support-terms">
        <label>Тариф с ${esc(data.month)}<select class="field" name="code" required>
          <option value="">Выберите тариф</option>
          ${Object.entries(data.catalog).map(([code, p]) => option(code, `${p.name} · ${code === 'premium' ? 'от ' : ''}${hours(p.quota)} · ${money(p.fee)}/мес.`, plan?.code)).join('')}
          ${data.month === data.next ? option('off', 'Отключить сопровождение') : ''}
        </select></label>
        <div id="support-preview"></div>
        <fieldset class="support-premium" disabled hidden>
          <legend>Индивидуальная спецификация</legend>
          <div class="support-fields">
            <label>Цена в месяц, ₽<input class="field" type="number" min="219900" required name="fee" value="${premium?.fee || ''}"></label>
            <label>Часов в месяц<input class="field" type="number" min="32" max="1000" step="0.25" required name="quota" value="${premium ? premium.quota / 60 : ''}"></label>
            ${[0,1,2,3].map(i=>`<label>P${i+1} · ответ, мин<input class="field" type="number" name="r${i}" min="1" max="60000" required value="${premium?.response[i] || ''}"></label>
              <label>P${i+1} · начало, мин<input class="field" type="number" name="s${i}" min="1" max="60000" placeholder="По плану" value="${premium?.start[i] || ''}"></label>`).join('')}
          </div>
          <label><input type="checkbox" name="continuous" ${premium?.continuous ? 'checked' : ''}> В договоре согласован режим 24/7 для P1</label>
        </fieldset>
        <details><summary>Производственный календарь</summary>
          <p>Проверьте праздники и переносы по договору. Укажите даты в формате ГГГГ-ММ-ДД через запятую. По умолчанию учитываются только субботы и воскресенья.</p>
          <div class="support-fields">${dates('holidays','Нерабочие даты')}${dates('workdays','Рабочие выходные')}</div>
        </details>
        <small>Условия применятся к новым заявкам. Счёт выставляется отдельно.</small>
        <div><button class="button primary">Сохранить условия</button></div>
      </form></details>`;
  }

  function queue(data, staff) {
    const rows = data.tickets.map(t => {
      const stage = t.status === 'closed' ? 'Закрыта' : t.status === 'done' ? 'На приёмке'
        : t.inputs === 'waiting' || t.status === 'waiting' ? 'Ждём данные'
        : t.decision === 'pending_pm' ? 'Проверка PM' : t.decision === 'pending' ? 'Согласование'
        : t.status === 'working' ? 'В работе' : !staff ? 'Принята'
        : !t.assignee ? 'Назначить' : !t.kind ? 'Разобрать' : t.level < 3 ? 'Начать работу' : 'Оценить';
      const detail = [t.kind || 'Вне пакета', staff && t.assignee, t.plan === 'current' && 'В плане', t.plan === 'later' && 'Отложена',
        t.estimate && `Оценка ${duration(t.estimate)}`].filter(Boolean).map(esc).join(' · ');
      return `<button type="button" class="support-row" data-support-id="${t.id}">
        <span class="support-level">P${t.level}</span><span><strong>№${t.id} · ${esc(t.title)}</strong><small>${detail}</small></span>
        <span>${stage}${t.response === 'late' ? '<small class="team-late">Ответ просрочен</small>' : ''}</span>
        <strong>${t.spent ? duration(t.spent) : '—'}</strong></button>`;
    });
    return `<div class="support-head"><h2>Заявки за месяц</h2>${data.deal ? `<span>Сделка Bitrix24 №${esc(data.deal)}</span>` : ''}</div>
      ${rows.length ? `<div class="support-row support-label"><span></span><span>Заявка</span><span>Этап</span><span>Списано</span></div>${rows.join('')}` : '<p class="muted">Пока нет заявок за этот месяц.</p>'}`;
  }

  function forecast(d) {
    if (d.month !== d.current) return '';
    const free = d.remaining - d.committed;
    return `<p>Согласовано к выполнению <strong>${duration(d.committed)}</strong> · ждёт решения <strong>${duration(d.proposed)}</strong></p>
      ${free < d.proposed ? `<p class="team-late">Если выполнить весь план, не хватит ${duration(d.proposed - free)}. Согласуйте перенос или доплату.</p>` : ''}`;
  }

  function quality(d, manage) {
    const pct = d.total ? `${(100*d.met/d.total).toLocaleString('ru-RU',{maximumFractionDigits:1})}% · ${d.met} из ${d.total}` : 'Нет измерений';
    const note = d.granted ? `Начислено ${duration(d.granted)} на следующий месяц.`
      : d.pending ? `По ${d.pending} ещё идёт отсчёт.` : d.total < 5 ? 'Для компенсации нужно от 5 инцидентов.'
      : d.suggested ? `Возможный кредит ${d.percent}% · ${duration(d.suggested)}. Проверьте вину исполнителя и претензию.` : 'Цель 90% выполнена.';
    return `<div class="support-quality"><strong>Первый ответ по P1 и P2 · ${pct}</strong>
      <p>${note} В расчёте участвуют инциденты, отнесённые к пакету. Допуск по сроку меньше 15%.</p>
      ${manage && d.suggested && !d.granted && d.can_claim ? `<details><summary>Подтвердить сервисный кредит</summary>
        <form class="form" id="support-credit"><label>Дата получения претензии<input class="field" name="received" type="date" required></label>
        <label>Основание и номера заявок<textarea name="evidence" required minlength="3" maxlength="1000"></textarea></label>
        <button class="button">Начислить ${duration(d.suggested)}</button></form></details>` : ''}</div>`;
  }

  function summary(d, staff, manage) {
    const p = d.plan;
    if (!p) return `<h2>Пакет не подключён</h2><p class="muted">Заявки оплачиваются по согласованной стоимости. Сроки действуют по общему регламенту Desk.</p>`;
    const capacity = p.quota + d.credit;
    const invoice = d.invoice;
    return `<div class="support-overview">
        <div><div class="support-head"><h2>${esc(p.name)}</h2><strong>${money(p.fee)} / мес.</strong></div>
          <div class="support-balance"><span>Осталось</span><strong>${duration(d.remaining)}</strong><span>из ${duration(capacity)}</span></div>
          <progress aria-label="Использовано минут" value="${d.used}" max="${capacity}"></progress>
          <div class="support-head"><span>Списано ${duration(d.used)}</span><span>${d.credit ? `Кредит +${duration(d.credit)}` : 'Шаг 15 мин'}</span></div>
          ${staff ? forecast(d) : ''}
          <p class="muted">Каждую запись округляем вверх до 15 минут. Остаток действует до конца месяца.</p>
          ${d.remaining < 15 ? '<p class="team-late">Пакет исчерпан. SLA на паузе. Согласуйте перенос или отдельную оплату.</p>' : ''}
          ${invoice ? `<a class="button" href="/api/billing/invoices/${invoice.id}/print" target="_blank" rel="noopener">${esc(invoice.number)}${invoice.support_through && invoice.support_month !== invoice.support_through ? ' · по ' + esc(invoice.support_through) : ''} · ${invoice.status === 'paid' ? 'Оплачен' : 'К оплате'} ↗</a>` :
            manage ? `<div class="support-head"><button type="button" id="support-bill" class="button primary">Счёт за месяц · ${money(p.fee)}</button>
              ${d.month >= d.current ? `<button type="button" id="support-year" class="button">За год −10% · ${money(d.annual_fee)}</button>` : ''}</div>` : ''}
        </div>${matrix(p)}</div>
        ${staff ? quality(d,manage) : ''}${queue(d,staff)}`;
  }

  async function render(root, clients, staff, manage) {
    if (!clients.length) { root.innerHTML = '<p>Здесь появятся пакеты после добавления первого клиента.</p>'; return; }
    const key = clients.some(c=>keyOf(c) === state.supportKey) ? state.supportKey : keyOf(clients[0]);
    const endpoint = '/billing/support/' + key;
    const query = state.supportMonth ? '?month=' + encodeURIComponent(state.supportMonth) : '';
    root.textContent = 'Загружаем условия…';
    let d;
    try { d = await api(endpoint + query); }
    catch (e) { root.textContent = e.message; return; }
    if (!root.isConnected) return;
    root.innerHTML = `<div class="support-tools">
      ${staff ? `<label>Клиент<select id="support-client" class="field">${clients.map(c=>option(keyOf(c),c.name,key)).join('')}</select></label>` : ''}
      <label>Расчётный месяц<input class="field" id="support-month" type="month" value="${esc(d.month)}" min="2000-01" max="${esc(d.next)}"></label>
      ${manage && d.month === d.current && d.plan && !(d.invoice?.support_through > d.current) ? '<button type="button" class="button" id="support-next">Изменить со следующего месяца</button>' : ''}
      ${d.month !== d.current ? '<button type="button" class="button" id="support-today">Текущий месяц</button>' : ''}
    </div>${summary(d,staff,manage)}${manage && d.can_edit ? editor(d) : ''}`;
    const find = id => root.querySelector('#support-'+id);
    const go = month => { state.supportMonth = month; renderBilling(); };
    find('month').onchange = e=>go(e.target.value);
    if (staff) find('client').onchange = e=>{ state.supportKey = e.target.value; renderBilling(); };
    if (find('next')) find('next').onclick = ()=>go(d.next);
    if (find('today')) find('today').onclick = ()=>go('');
    root.querySelectorAll('[data-support-id]').forEach(btn => btn.onclick=()=>openTicket(Number(btn.dataset.supportId)));
    async function send(btn,path,body,message,method='POST') {
      btn.disabled=true;
      try {
        await api(path,{method,body:JSON.stringify(body)});
        if (!root.isConnected) return;
        toast(message);
        await openBilling();
      } catch(e) { showError(e); btn.disabled=false; }
    }
    for (const period of ['bill','year']) {
      const bill = find(period);
      if (!bill) continue;
      bill.onclick = () => {
        const [type,id] = key.split('/');
        const annual = period === 'year';
        const scope = annual ? `12 месяцев со скидкой 10%. Первый месяц — ${formatMonth(d.month)}` : formatMonth(d.month);
        if (!confirm(`${clients.find(c=>keyOf(c)===key).name} · ${scope}\nВыставить счёт на ${money(annual ? d.annual_fee : d.plan.fee)}? Оплата не пополняет депозит.`)) return;
        return send(bill,'/billing/invoices',{client_type:type,client_id:Number(id),doc_type:'invoice',
          support_month:d.month,support_annual:annual,support_revision:d.revision},'Счёт за сопровождение выставлен');
      };
    }
    if (find('credit')) find('credit').onsubmit = e=>{
      e.preventDefault();
      send(e.submitter,endpoint+'/credit',{month:d.month,...Object.fromEntries(new FormData(e.target))},'Сервисный кредит начислен');
    };
    const f = find('terms');
    if (!f) return;
    const code = f.elements.code;
    code.onchange = () => {
      const custom = f.querySelector('.support-premium');
      custom.hidden = custom.disabled = code.value !== 'premium';
      const p = d.catalog[code.value];
      find('preview').innerHTML = p?.response ? matrix(p) + `<small>Ориентир за 12 месяцев при единовременной оплате со скидкой 10% — ${money(p.fee * 108 / 10)}.</small>` : '';
    };
    code.onchange();
    f.onsubmit = e=>{
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f));
      const dates = text=>text.split(/[,\s]+/).filter(Boolean);
      const body = {month:d.month,revision:d.revision,code:v.code,holidays:dates(v.holidays),workdays:dates(v.workdays)};
      if (v.code==='premium') Object.assign(body,{quota:Number(v.quota)*60,fee:Number(v.fee),continuous:!!v.continuous,
        response:[0,1,2,3].map(i=>Number(v['r'+i])),start:[0,1,2,3].map(i=>Number(v['s'+i])||null)});
      if (!confirm(`${clients.find(c=>keyOf(c)===key).name} · ${formatMonth(d.month)} · ${d.catalog[v.code]?.name || 'Отключение пакета'}\nСохранить условия?`)) return;
      send(e.submitter,endpoint,body,'Условия сохранены','PUT');
    };
  }

  function ticket(t, staff) {
    const s = t.support;
    if (!s) return;
    const editable = isDispatcher() && billingOn() && t.status==='new' && !t.estimate_state && !t.actual_minutes;
    const message = s.hold ? 'Пакет исчерпан. SLA на паузе до следующего месяца.' : t.sla_wait_since ? 'SLA на паузе до ответа заказчика.' : '';
    const panel = document.querySelector('.detail-grid > div:last-child');
    panel.insertAdjacentHTML('afterbegin', `<section class="panel content support-ticket"><h2>${esc(s.name)} · P${s.level}</h2>
      ${message ? `<p class="team-late">${message}</p>` : ''}
      ${s.kind ? `<p><strong>${esc(s.kind)}</strong> · из пакета списано ${duration(s.charged)}</p>` : ''}
      ${staff ? `<p>В этом месяце доступно <strong>${duration(s.remaining)}</strong></p>` : ''}
      ${editable ? `<form id="support-kind" class="form"><label>Как учитывать работу<select name="kind" class="field">
        <option value="">Отдельная оценка в рублях</option>${Object.entries(s.options).map(([k,v])=>option(k,'Из пакета · '+v,t.support_kind)).join('')}
      </select></label><small>${s.integrator ? 'Выберите до отправки оценки.' : 'Для пакета назначьте Интегратора.'}</small><button class="button">Сохранить</button></form>` : ''}
      ${s.kind ? '<p class="muted">Списание за каждую запись с округлением вверх до 15 минут. Доплата требует отдельной заявки.</p>' : ''}
    </section>`);
    const f = panel.querySelector('#support-kind');
    const estimate = document.querySelector('.estimate-panel');
    if (editable && estimate) estimate.before(f.closest('.support-ticket'));
    if (f) f.onsubmit = async e=>{
      e.preventDefault();
      e.submitter.disabled=true;
      try {
        await api('/billing/support-ticket/'+t.id,{method:'PUT',body:JSON.stringify({kind:f.elements.kind.value || null})});
        await openTicket(t.id);
      } catch(error) { showError(error); e.submitter.disabled=false; }
    };
  }

  function remaining(t) {
    if (!t.support_kind) return Math.max(0,(t.approved_minutes||0)-(t.actual_minutes||0));
    const pool = Math.floor((t.support?.remaining || 0)/15)*15;
    if (t.support?.emergency) return pool;
    return Math.max(0, Math.min(pool, (t.approved_minutes||0)-(t.actual_minutes||0),
                            Math.ceil((t.approved_minutes||0)/15)*15-(t.support?.charged||0)));
  }
  return {render,ticket,remaining};
})();
