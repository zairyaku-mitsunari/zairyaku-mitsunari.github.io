// 事業ごとの集計と、最初にかけた金額（投資額）の回収の状況。記録した実績からの計算だけで、会計・税務の書類ではない。
// 回収の見込みは目安：最初にかけた金額が入力されていて、記録のある月が1か月以上あるときだけ出す。
import { inPeriod } from './ledger.js';
import { addMonths, monthOf, monthRange } from './date.js';
import { businessesOf } from './business-store.js';

const net = (list) => {
  let income = 0, expense = 0;
  for (const t of list) {
    if (t.kind === 'income') income += t.amount;
    else if (t.kind === 'expense') expense += t.amount;
    else if (t.kind === 'refund') expense -= t.amount;
  }
  return { income, expense, net: income - expense };
};

/** 期間内の事業用の記録を、事業ごとに集計する。事業の指定がない記録は「指定なし」。記録のない終了済みの事業は出さない */
export function byBusiness(data, range) {
  const records = inPeriod(data, range, 'business').filter((t) => ['income', 'expense', 'refund'].includes(t.kind));
  const known = new Map((data.settings.businesses ?? []).map((b) => [b.id, b]));
  const groups = new Map();
  for (const t of records) {
    const key = t.businessID && known.has(t.businessID) ? t.businessID : '';
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const rows = [];
  for (const b of businessesOf(data, { archived: true })) {
    const list = groups.get(b.id) ?? [];
    if (b.isArchived && !list.length) continue;
    rows.push({ id: b.id, name: b.name, archived: !!b.isArchived, recorded: list.length > 0, ...net(list) });
  }
  if (groups.has('')) rows.push({ id: '', name: '事業の指定なし', archived: false, recorded: true, ...net(groups.get('')) });
  return rows;
}

/** 最初にかけた金額（investment）の回収の状況（today まで）。開始日があればそれ以降の記録だけを数える */
export function recovery(data, business, today) {
  const all = data.transactions.filter((t) => t.deletedAt == null && t.scope === 'business' && t.businessID === business.id && ['income', 'expense', 'refund'].includes(t.kind)
    && t.day <= today && (!business.startDay || t.day >= business.startDay));
  const total = net(all);
  if (business.investment == null) return { known: false, ...total, records: all.length };
  const remaining = Math.max(0, business.investment - total.net);
  const months = new Set(all.map((t) => monthOf(t.day)));
  // 直近6か月（記録のある月）の月平均の利益
  const recent = [];
  for (let i = 0; i < 6; i += 1) recent.push(addMonths(monthOf(today), -i));
  const recentMonths = recent.filter((m) => months.has(m));
  const recentNet = net(all.filter((t) => recent.includes(monthOf(t.day)))).net;
  const average = recentMonths.length ? Math.round(recentNet / recentMonths.length) : null;
  return {
    known: true, ...total, records: all.length, investment: business.investment, recovered: Math.max(0, total.net), remaining,
    rate: business.investment > 0 ? Math.max(0, Math.round((total.net * 1000) / business.investment) / 10) : null,
    done: business.investment > 0 && total.net >= business.investment, average,
    monthsLeft: remaining > 0 && average != null && average > 0 ? Math.ceil(remaining / average) : null,
  };
}
