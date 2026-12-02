// 取引履歴の絞り込みと並べ替え（指令書 第11章）。記録は変えず、表示する一覧を作るだけ。
import { live, find, categoryPath, newestFirst } from './ledger.js';

export const SORTS = { new: '日付の新しい順', old: '日付の古い順', high: '金額の大きい順', low: '金額の小さい順', category: '項目順' };
export const RANGES = { period: '表示中の月度', year: '表示中の年（1月〜12月）', all: 'すべての期間' };
export const KINDS = { '': 'すべての種類', income: '収入', expense: '支出（返金を含む）', move: '振替・カード引き落とし' };
export const DEFAULTS = { sort: 'new', range: 'period', kind: '', category: '', source: '' };

const KIND_SETS = { income: ['income'], expense: ['expense', 'refund'], move: ['transfer', 'cardPayment'] };

/** 変えている条件の数（並べ替えも1つと数える） */
export const changed = (filters) => Object.keys(DEFAULTS).filter((k) => filters[k] !== DEFAULTS[k]).length;

/** 期間。monthRange は表示中の月度の期間、month は 'YYYY-MM' */
export function rangeOf(filters, month, monthRange) {
  if (filters.range === 'all') return { start: '0000-01-01', end: '9999-12-31' };
  if (filters.range === 'year') return { start: `${month.slice(0, 4)}-01-01`, end: `${month.slice(0, 4)}-12-31` };
  return monthRange;
}

/** 項目（大項目を選んだ場合は、その下の項目も含む）・種類・口座やカードで絞る。振替は、出どころと行き先の両方で探せる */
export function narrow(data, list, filters) {
  const [type, id] = filters.source ? filters.source.split(':') : [];
  return list.filter((t) => {
    if (filters.kind && !KIND_SETS[filters.kind].includes(t.kind)) return false;
    if (filters.category && t.categoryID !== filters.category && find(data.categories, t.categoryID)?.parentID !== filters.category) return false;
    if (type === 'account' && t.accountID !== id && t.toAccountID !== id) return false;
    if (type === 'card' && t.cardID !== id) return false;
    return true;
  });
}

/** 並べ替え。同じ値のときは新しい順 */
export function order(data, list, sort) {
  const sorted = [...list];
  if (sort === 'old') return sorted.sort((a, b) => newestFirst(b, a));
  if (sort === 'high' || sort === 'low') return sorted.sort((a, b) => (sort === 'high' ? b.amount - a.amount : a.amount - b.amount) || newestFirst(a, b));
  if (sort === 'category') {
    // 項目のない記録（振替など）は最後にまとめる
    const name = (t) => (t.categoryID && find(data.categories, t.categoryID) ? categoryPath(data, t.categoryID) : '');
    return sorted.sort((a, b) => Number(!name(a)) - Number(!name(b)) || name(a).localeCompare(name(b), 'ja') || newestFirst(a, b));
  }
  return sorted.sort(newestFirst);
}

/** 絞り込みに出す項目：記録で使っている項目と、その大項目 */
export function usedCategories(data) {
  const used = new Set(live(data.transactions).map((t) => t.categoryID).filter(Boolean));
  for (const id of [...used]) { const parent = find(data.categories, id)?.parentID; if (parent) used.add(parent); }
  return live(data.categories).filter((c) => used.has(c.id)).map((c) => [c.id, c.isGroup ? `${c.name}（大項目すべて）` : categoryPath(data, c.id)])
    .sort((a, b) => a[1].localeCompare(b[1], 'ja'));
}

/** 収支分析用：項目・口座・カードで絞った記録だけを持つ写し（元の記録は変えない）。条件がなければそのまま返す */
export function viewData(data, filters) {
  if (!filters?.category && !filters?.source) return data;
  return { ...data, transactions: narrow(data, data.transactions, { kind: '', category: filters.category ?? '', source: filters.source ?? '' }) };
}
