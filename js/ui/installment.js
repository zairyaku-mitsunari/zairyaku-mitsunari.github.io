// カードの分割払いの状況（残債・手数料・毎月の請求）と、リボ払いの試算（目安。保存しない）。
import { h, sheet, button, note, row, panel } from './dom.js';
import { moneyField, textField } from './form.js';
import { standing } from '../core/installment.js';
import * as sim from '../core/loansim.js';
import { yen } from '../core/money.js';
import { today, monthTitle, jpDay } from '../core/date.js';

const span = (n) => (n >= 12 ? `${Math.floor(n / 12)}年${n % 12 ? `${n % 12}か月` : ''}` : `${n}か月`);

/** カードごとの分割払いの状況。分割の記録がなければ何も出さない */
export function installmentPanel(app, card) {
  const s = standing(app.store.data, card, today());
  if (!s.items.length) return null;
  const list = s.active;
  return panel('分割払いの状況',
    row('残りの分割（元の金額）', list.length ? yen(s.leftPrincipal) : 'なし', 'large'),
    s.leftFee ? row('残りの手数料', yen(s.leftFee)) : null,
    row('分割で払っている件数', `${list.length}件`),
    list.map((i) => h('div', { className: 'bar' }, h('div', { className: 'row' }, h('span', {}, `${jpDay(i.day)} ${i.name || '分割払い'}`), h('span', {}, `残り${i.leftCount}回（${yen(i.leftPrincipal + i.leftFee)}）`)),
      h('p', { className: 'note' }, `全${i.count}回・元の金額 ${yen(i.amount)}${i.fee ? `・手数料 ${yen(i.fee)}` : ''}。毎月およそ ${yen(i.perMonth + (i.fee ? Math.floor(i.fee / i.count) : 0))}。次の請求は${i.next ? monthTitle(i.next) : '—'}締め、最後は${i.last ? monthTitle(i.last) : '—'}締め。`))),
    note('分割の請求は、利用日の次の締め（ふつうの請求と同じ月）から月ごとに分けた目安です。支出の集計には利用日に全額を計上しています。実際の請求・手数料は、カード会社の明細で確かめてください（確定請求額を入れると、そちらを使います）。'));
}

/** リボ払いの試算：残高・年率・毎月の支払額から、完済までの期間と利息の合計（目安） */
export function revolvingSheet(app) {
  sheet('リボ払いの試算（目安）', (close) => {
    const balance = moneyField('リボの残高（円）', null);
    const rate = textField('年率（%）。例：15', '', { inputMode: 'decimal', placeholder: '例：15' });
    const payment = moneyField('毎月の支払額（円）', null);
    const extra = moneyField('毎月の上乗せ額（円。試算用）', null);
    const result = h('div', { className: 'stack', id: 'revolving-result' });
    const draw = () => {
      const percent = Number(rate.value());
      if (balance.value() == null || payment.value() == null || !rate.value()) { result.replaceChildren(note('残高・年率・毎月の支払額を入れてください。')); return; }
      if (!Number.isFinite(percent) || percent < 0 || percent > 30) { result.replaceChildren(note('年率は0〜30%の数字で入れてください。', 'note warn')); return; }
      const loan = { balance: balance.value(), rateMilli: Math.round(percent * 1000), payment: payment.value() };
      const r = sim.compare(loan, { extra: extra.value() ?? 0 });
      if (r.error) { result.replaceChildren(note(r.error, 'note warn')); return; }
      const t = sim.table(loan, { extra: extra.value() ?? 0 });
      result.replaceChildren(
        panel('このまま払うと', row('完済まで', span(r.base.months)), row('これからの利息（手数料）の合計', yen(r.base.interest)), row('支払いの合計', yen(r.base.paid), 'large')),
        extra.value() ? panel('上乗せすると', row('完済まで', span(r.next.months)), row('利息（手数料）の合計', yen(r.next.interest)), row('利息が減る額', yen(r.savedInterest), 'large income')) : null,
        t.rows ? h('details', { className: 'panel', id: 'revolving-table' }, h('summary', {}, `返済予定表（目安・${t.rows.length}回）`),
          h('div', { className: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['回', '返済額', '利息', '元本', '残高'].map((x) => h('th', { scope: 'col' }, x)))),
            h('tbody', {}, t.rows.map((x) => h('tr', {}, h('td', {}, String(x.n)), h('td', {}, yen(x.payment)), h('td', {}, yen(x.interest)), h('td', {}, yen(x.principal)), h('td', {}, yen(x.rest)))))))) : null);
    };
    for (const f of [balance, payment, extra]) f.input.addEventListener('input', draw);
    rate.input.addEventListener('input', draw);
    draw();
    return h('div', {}, note('リボ払いは、毎月の支払額を一定にして、残高に手数料（年率）がかかる払い方です。支払額が小さいと、完済まで長くなり、手数料が増えます。入力した値は保存せず、記録も変えません。', 'message'),
      balance.element, rate.element, payment.element, extra.element, result,
      note('目安です。カード会社ごとの手数料の計算方法（締め日・日割り・最低支払額）は考えていません。実際の金額は、カード会社の明細で確かめてください。', 'note warn'),
      h('div', { className: 'actions' }, button('閉じる', close, 'gold')));
  }, { className: 'full', head: 'cards' });
}
