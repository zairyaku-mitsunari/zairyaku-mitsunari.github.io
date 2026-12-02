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
