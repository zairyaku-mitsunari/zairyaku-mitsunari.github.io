// ローンの繰り上げ返済の試算（目安）。保存しない。登録した金利・元本残高・毎月の返済額だけを使い、分からない条件は推測しない。
import { h, sheet, button, note, row, panel } from './dom.js';
import { moneyField } from './form.js';
import * as S from '../core/schedule.js';
import * as sim from '../core/loansim.js';
import { yen } from '../core/money.js';
import { today } from '../core/date.js';

const monthText = (key) => `${key.slice(0, 4)}年${Number(key.slice(5))}月`;
const span = (n) => (n >= 12 ? `${Math.floor(n / 12)}年${n % 12 ? `${n % 12}か月` : ''}` : `${n}か月`);

/** 試算に必要な登録が揃っているか。足りないときは、足りないものを返す */
export function missingForPrepay(data, cost) {
  const balance = S.loanBalance(data, cost);
  const missing = [];
  if (!balance) missing.push('元本残高');
  if (cost.loan?.annualRateMilli == null) missing.push('年利');
  if (cost.plannedAmount == null) missing.push('毎月の返済額');
  if (cost.cycle !== 'monthly') missing.push('支払い周期が「毎月」');
  return { missing, balance: balance?.amount ?? null };
}

export function prepaySheet(app, cost) {
  const { data } = app.store;
  const { missing, balance } = missingForPrepay(data, cost);
  sheet(`${cost.name}の繰り上げ返済の試算`, (close) => {
    if (missing.length) return h('div', {}, note(`試算には、${missing.join('・')}の登録が必要です。登録のない条件は推測しません。`, 'message'), h('div', { className: 'actions' }, button('閉じる', close, 'gold')));
    const lump = moneyField('今すぐ繰り上げる額（円）', null);
    const extra = moneyField('毎月の上乗せ額（円）', null);
    const result = h('div', { className: 'stack', id: 'prepay-result' });
    const loan = { balance, rateMilli: cost.loan.annualRateMilli, payment: cost.plannedAmount };
    const schedule = (loanNow, plan, changed) => {
      const t = sim.table(loanNow, plan);
      if (t.error) return null;
      const at = (n) => monthText(sim.endMonth(today(), n));
      return h('details', { className: 'panel', id: 'prepay-table' }, h('summary', {}, `返済予定表（目安。${changed ? '繰り上げた場合' : '今のまま'}・${t.rows.length}回）`),
        h('div', { className: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['回', '月', '返済額', '利息', '元本', '残高'].map((x) => h('th', { scope: 'col' }, x)))),
          h('tbody', {}, t.rows.map((x) => h('tr', {}, h('td', {}, String(x.n)), h('td', {}, at(x.n)), h('td', {}, yen(x.payment)), h('td', {}, yen(x.interest)), h('td', {}, yen(x.principal)), h('td', {}, yen(x.rest))))))));
    };
    const draw = () => {
      const plan = { lump: lump.value() ?? 0, extra: extra.value() ?? 0 };
      const r = sim.compare(loan, plan);
      if (r.error) { result.replaceChildren(note(r.error, 'note warn')); return; }
      const line = (x) => `${span(x.months)}（${monthText(sim.endMonth(today(), x.months))}ごろ）`;
      const changed = plan.lump > 0 || plan.extra > 0;
      result.replaceChildren(
        panel('今のまま', row('完済まで', line(r.base)), row('これからの利息の合計', yen(r.base.interest)), row('支払いの合計', yen(r.base.paid))),
        changed ? panel('繰り上げた場合', row('完済まで', line(r.next)), row('これからの利息の合計', yen(r.next.interest)), row('支払いの合計', yen(r.next.paid)),
          row('利息が減る額', yen(r.savedInterest), 'large income'), row('短くなる期間', r.shorterBy > 0 ? span(r.shorterBy) : '変わりません')) : note('繰り上げる額か、毎月の上乗せ額を入れてください。'),
        schedule(loan, plan, changed));
    };
    lump.input.addEventListener('input', draw);
    extra.input.addEventListener('input', draw);
    draw();
    return h('div', {}, note(`元本残高 ${yen(balance)}、年利 ${(cost.loan.annualRateMilli / 1000).toFixed(3)}%、毎月の返済額 ${yen(cost.plannedAmount)} で計算します。`, 'message'),
      lump.element, extra.element, result,
      note('目安です。ボーナス月の増額、手数料、日割りの利息、金利の見直しは考えていません。実際の金額は、借入先の返済予定表で確かめてください。'),
      h('div', { className: 'actions' }, button('閉じる', close, 'gold')));
  }, { className: 'full' });
}
