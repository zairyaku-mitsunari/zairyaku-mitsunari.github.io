// 保険料の集計（指令書 第16章）。種類別・被保険者別・対象（車・住宅）別の予定額と、実際に払った額（今年と前年）。
// 予定額は登録した金額からの換算で、実際の支払いとは別。金額が未入力の契約は合計に入れず、件数を示す。年払いは月額に換算し、一括払いは年額に含めない。
import { live } from './ledger.js';
import { CYCLE_MONTHS, INSURANCE } from './schedule.js';

const typeLabel = (c) => (c.insurance?.type === 'other' && c.insurance.customType ? c.insurance.customType : INSURANCE[c.insurance?.type] ?? 'その他');

/** 契約中の保険を、keyOf で分けて集計する。戻り値は金額の大きい順。 */
function group(costs, keyOf) {
  const map = new Map();
  for (const c of costs) {
    const key = keyOf(c) || '未入力';
    const row = map.get(key) ?? { label: key, count: 0, unknown: 0, yearly: 0, monthly: 0, once: 0 };
    row.count += 1;
    const months = CYCLE_MONTHS[c.cycle];
    if (c.plannedAmount == null) row.unknown += 1;
    else if (months == null) row.once += c.plannedAmount;
    else row.yearly += (c.plannedAmount * 12) / months;
    map.set(key, row);
  }
  return [...map.values()].map((r) => ({ ...r, yearly: Math.round(r.yearly), monthly: Math.round(r.yearly / 12) })).sort((a, b) => b.yearly - a.yearly || a.label.localeCompare(b.label, 'ja'));
}

export function summarize(data, today) {
  const costs = live(data.recurringCosts).filter((c) => c.kind === 'insurance' && c.isActive && !(c.endDay && c.endDay < today));
  const total = group(costs, () => 'すべて')[0] ?? { count: 0, unknown: 0, yearly: 0, monthly: 0, once: 0 };
  // 実際に払った額：保険の予定につないだ支出を、支出の日付の年ごとに数える
  const ids = new Set(live(data.recurringCosts).filter((c) => c.kind === 'insurance').map((c) => c.id));
  const year = Number(today.slice(0, 4));
  const paid = { thisYear: 0, lastYear: 0, count: 0 };
  for (const p of live(data.recurringPayments)) {
    if (!ids.has(p.recurringID) || !p.entryID) continue;
    const entry = live(data.transactions).find((t) => t.id === p.entryID);
    if (!entry) continue;
    const y = Number(entry.day.slice(0, 4));
    if (y === year) paid.thisYear += entry.amount;
    else if (y === year - 1) paid.lastYear += entry.amount;
    else continue;
    paid.count += 1;
  }
  return {
    count: costs.length, unknown: total.unknown, yearly: total.yearly, monthly: total.monthly, once: total.once, paid,
    byType: group(costs, typeLabel), byInsured: group(costs, (c) => c.insurance?.insured), byTarget: group(costs, (c) => c.insurance?.target),
  };
}

/**
 * 保険料の推移：保険の予定につないだ支出を、月ごと（直近12か月）・年ごと（記録のある年）に数える。
 * つないだ支払いが1件もなければ null（「0円」と「記録なし」を分ける）。予定額（月額換算）は別の値として添える。
 */
export function paidTrend(data, today) {
  const ids = new Set(live(data.recurringCosts).filter((c) => c.kind === 'insurance').map((c) => c.id));
  const entries = [];
  for (const p of live(data.recurringPayments)) {
    if (!ids.has(p.recurringID) || !p.entryID) continue;
    const entry = live(data.transactions).find((t) => t.id === p.entryID);
    if (entry) entries.push(entry);
  }
  if (!entries.length) return null;
  const sign = (t) => (t.kind === 'refund' ? -t.amount : t.amount);
  const [ty, tm] = today.split('-').map(Number);
  const months = Array.from({ length: 12 }, (_, i) => { const n = ty * 12 + (tm - 1) - (11 - i); return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`; });
  const byMonth = Object.fromEntries(months.map((m) => [m, 0]));
  const byYear = {};
  for (const t of entries) {
    const m = t.day.slice(0, 7);
    if (m in byMonth) byMonth[m] += sign(t);
    byYear[t.day.slice(0, 4)] = (byYear[t.day.slice(0, 4)] ?? 0) + sign(t);
  }
  const planned = summarize(data, today);
  return { months: months.map((m) => ({ month: m, paid: byMonth[m] })), years: Object.entries(byYear).sort().map(([year, paid]) => ({ year, paid })), plannedMonthly: planned.count === planned.unknown ? null : planned.monthly };
}
