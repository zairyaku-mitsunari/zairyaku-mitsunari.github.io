// MacBook の大きな画面の取引履歴：表の形（指令書 第31章）。見出しを押すと並べ替える。行を押すと編集する。
// 画面テストと見た目の決まり（.entry・.date・.what・.money）は、一覧の形と同じ。
import { h } from './dom.js';
import * as L from '../core/ledger.js';
import { yen } from '../core/money.js';
import { weekdayName, parts, jpShort } from '../core/date.js';

const SCOPE = { personal: '個人', business: '事業' };
// 見出し：[文字, 押したときの並べ方（交互）]
const HEAD = [['日付', ['new', 'old']], ['内容', ['category']], ['店舗名・入金元・メモ', null], ['支払い方法', null], ['区分', null], ['金額', ['high', 'low']]];
const MARK = { new: ' ▼', old: ' ▲', high: ' ▼', low: ' ▲', category: ' ▼' };

function line(app, t, year) {
  const { data } = app.store;
  const sign = t.kind === 'expense' ? '-' : t.kind === 'income' || t.kind === 'refund' ? '+' : '';
  const open = () => app.edit(t);
  return h('tr', { className: 'entry', tabIndex: 0, onclick: open, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); open(); } } },
    h('td', { className: 'date' }, jpShort(t.day), h('small', {}, year ? `${parts(t.day)[0]}年` : weekdayName(t.day))),
    h('td', { className: 'what' }, h('b', {}, L.entryTitle(data, t), t.kind === 'refund' ? '（返金）' : '', t.receiptID ? ' 📎' : '')),
    h('td', {}, [t.storeName, t.memo].filter(Boolean).join('・')),
    h('td', {}, t.accountID || t.cardID ? L.sourceName(data, t) : '未入力'),
    h('td', {}, SCOPE[t.scope] ?? ''),
    h('td', { className: 'amount' }, h('span', { className: `money ${t.kind}` }, sign + yen(t.amount))));
}

export function entryTable(app, list, { sort, year, onSort }) {
  const head = HEAD.map(([text, sorts]) => {
    if (!sorts) return h('th', { scope: 'col' }, text);
    const active = sorts.includes(sort);
    const next = active ? sorts[(sorts.indexOf(sort) + 1) % sorts.length] : sorts[0];
    return h('th', { scope: 'col', 'aria-sort': active ? (sort === 'old' || sort === 'low' ? 'ascending' : 'descending') : 'none' },
      h('button', { type: 'button', className: 'sorter', 'data-sort': next, onclick: () => onSort(next) }, text + (active ? MARK[sort] : '')));
  });
  return h('div', { className: 'table-wrap' }, h('table', { className: 'entry-table' }, h('thead', {}, h('tr', {}, head)), h('tbody', {}, list.map((t) => line(app, t, year)))));
}
