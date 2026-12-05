// 複数事業の管理（事業の追加・変更・終了）と、事業ごとの収支・投資の回収（目安）。
import { h, sheet, button, note, row, panel, confirmSheet } from './dom.js';
import { moneyField, textField, dateField } from './form.js';
import { businessesOf } from '../core/business-store.js';
import { byBusiness, recovery } from '../core/business.js';
import { yen, signed } from '../core/money.js';
import { today, jpDay, jpRange } from '../core/date.js';

export function businessSheet(app) {
  sheet('事業の管理', (close) => {
    const body = h('div', { className: 'stack' });
    const failure = h('p', { className: 'error', role: 'alert' });
    function draw() {
      const all = businessesOf(app.store.data, { archived: true });
      body.replaceChildren(
        note('事業を登録すると、事業用の記録に「どの事業か」を付けて、事業ごとの収支と、最初にかけた金額の回収の状況を見られます。事業は消さず、やめた事業は「終了」にします（記録は残ります）。', 'message'),
        h('div', { className: 'actions start' }, button('事業を追加', () => editor(null), 'gold', { id: 'add-business' })),
        ...(all.length ? all.map((b) => panel(null, h('div', { className: 'category-line' }, h('span', {}, b.name, h('small', {}, [b.isArchived ? '終了' : null, b.investment != null ? `最初にかけた金額 ${yen(b.investment)}` : null, b.startDay ? `${jpDay(b.startDay)}から` : null].filter(Boolean).join('・'))),
          button('編集', () => editor(b), 'outline small', { 'aria-label': `事業${b.name}を編集` })))) : [note('まだ事業がありません。')]),
        failure);
    }
    function editor(b) {
      sheet(b ? '事業の編集' : '事業の追加', (done) => {
        const name = textField('事業の名前', b?.name ?? '');
        const invest = moneyField('最初にかけた金額（円。任意）', b?.investment ?? null);
        const start = dateField('事業を始めた日（任意）', b?.startDay ?? '');
        const msg = h('p', { className: 'error', role: 'alert' });
        return h('form', { onsubmit: (e) => e.preventDefault() }, name.element, invest.element, start.element,
          note('「最初にかけた金額」は、設備・開業費など、記録のほかにかけた金額です。入力すると、これまでの利益で回収できたかの目安を出します（入れなければ出しません）。'), msg,
          h('div', { className: 'actions' },
            b ? button(b.isArchived ? '事業を再開する' : '事業を終了にする', async () => {
              if (!b.isArchived && !(await confirmSheet(`「${b.name}」を終了にしますか？`, '記録は残ります。新しい記録には選べなくなります。あとで再開できます。', '終了にする'))) return;
              try { await app.store.archiveBusiness(b.id, !b.isArchived); done(); draw(); } catch (error) { msg.textContent = error.message; }
            }, 'outline', { id: 'archive-business' }) : null,
            button('キャンセル', done),
            button('保存', async () => {
              try { await app.store.saveBusiness({ id: b?.id ?? null, name: name.value(), investment: invest.value(), startDay: start.value() || null }); done(); draw(); } catch (error) { msg.textContent = error.message; }
            }, 'gold', { id: 'save-business' })));
      }, { head: 'settings' });
    }
    draw();
    return h('div', {}, body, h('div', { className: 'actions' }, button('閉じる', () => { close(); app.render(); }, 'gold', { id: 'close-business' })));
  }, { className: 'full', head: 'settings' });
}

/** 収支分析：事業ごとの売上・経費・利益と、投資の回収の状況（事業を登録していて、事業用の記録があるときだけ） */
export function businessPanel(app, range) {
  const { data } = app.store;
  const registered = businessesOf(data, { archived: true });
  if (!registered.length) return null;
  const rows = byBusiness(data, range);
  const recoveries = businessesOf(data).map((b) => [b, recovery(data, b, today())]).filter(([, r]) => r.known);
  return panel('事業ごとの収支',
    rows.length ? rows.map((r) => h('div', { className: 'bar' }, h('div', { className: 'row' }, h('span', {}, r.name, r.archived ? h('small', {}, '終了') : null), h('span', {}, `利益 ${signed(r.net)}`)),
      h('p', { className: 'note' }, `売上 ${yen(r.income)}・経費 ${yen(r.expense)}`))) : note('この期間の事業用の記録はありません。'),
    recoveries.length ? h('div', { className: 'stack', id: 'business-recovery' }, h('h3', {}, '最初にかけた金額の回収（目安）'),
      recoveries.map(([b, r]) => h('div', { className: 'bar' }, h('div', { className: 'row' }, h('span', {}, b.name), h('span', {}, r.done ? '回収済み' : r.rate == null ? '—' : `${r.rate.toFixed(1)}%`)),
        h('p', { className: 'note' }, `最初にかけた金額 ${yen(r.investment)}・これまでの利益 ${yen(r.net)}${r.done ? '' : `・残り ${yen(r.remaining)}`}。${!r.done && r.monthsLeft ? `直近の月平均の利益 ${yen(r.average)} のまま続くと、あと約${r.monthsLeft}か月で回収できる目安です。` : !r.done ? '月平均の利益が出せない（記録のある月がない・利益がない）ため、見込みは出していません。' : ''}`)))) : null,
    note(`${jpRange(range.start, range.end)}の、事業用の記録からの計算です。事業の指定がない記録は「事業の指定なし」にまとめます。正式な会計・税務の書類ではありません。`));
}
