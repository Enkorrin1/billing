const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../web/support.js'), 'utf8');

function fixture() {
  const calls = [];
  const data = {
    plan: {name: 'Плюс', fee: 59900, quota: 480, response: [120,240,480,480], start: [240,480,1200,null]},
    annual_fee: 646920, tickets: [], month: '2026-11', current: '2026-11', next: '2026-12',
    used: 180, credit: 0, remaining: 300, committed: 0, proposed: 0, total: 0, revision: 42,
  };
  const ctx = vm.createContext({
    state: {}, esc: String, hours: m => String(m / 60), toast() {}, openBilling() {},
    confirm: () => true, showError: err => { throw err; },
    async api(url, opts) {
      if (!opts) return data;
      calls.push({url, method: opts.method, body: JSON.parse(opts.body)});
    },
  });
  const ui = vm.runInContext(source + '\nSupportUI', ctx);
  const elements = {};
  const root = {
    isConnected: true, querySelectorAll: () => [],
    querySelector(selector) {
      const id = selector.slice(1);
      return this.innerHTML.includes('id="' + id + '"') ? (elements[id] ??= {}) : null;
    },
  };
  const render = (staff = true) => ui.render(root, [{client_type: 'org', client_id: 7, name: 'Демо'}], staff, staff);
  return {ui, data, root, calls, render};
}

test('Both invoice actions send the visible contract version and chosen billing period', async () => {
  for (const annual of [false, true]) {
    const {root, render, calls} = fixture();
    await render();
    await root.querySelector(annual ? '#support-year' : '#support-bill').onclick();
    assert.deepEqual(calls, [{url: '/billing/invoices', method: 'POST', body: {
      client_type: 'org', client_id: 7, doc_type: 'invoice', support_month: '2026-11',
      support_annual: annual, support_revision: 42,
    }}]);
  }
});

test('Client sees pending approval without invoice actions or internal SLA metrics', async () => {
  const {root, render, data} = fixture();
  data.tickets.push({id: 5, title: 'Отчёт', level: 4, status: 'new', decision: 'pending', kind: 'Консультация'});
  await render(false);
  assert.match(root.innerHTML, /Согласование/);
  assert.doesNotMatch(root.innerHTML, /support-bill|support-year|support-quality|support-client/);
});

test('Remaining minutes honor the rounded package charge and the approved estimate', () => {
  const {ui} = fixture();
  const t = {approved_minutes: 75, actual_minutes: 35, support_kind: 'diagnosis', support: {remaining: 65, charged: 45}};
  assert.equal(ui.remaining(t), 30);
  t.support.emergency = true;
  assert.equal(ui.remaining(t), 60);
  t.support.remaining = 14;
  assert.equal(ui.remaining(t), 0);
  t.support_kind = null;
  assert.equal(ui.remaining(t), 40);
});
