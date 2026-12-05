// 複数項目の比較：選んだ項目（最大4つ。大項目を選ぶとその下の項目を含む）の支出を、月度ごとに並べる。
// 記録した実績だけの集計（返金は支出から引く）。選んだ項目に記録がない月度は 0 円（記録そのものがないときは、表で「記録なし」と示す）。
import { inPeriod, find, live } from './ledger.js';
import { periodRange } from './finance.js';
import { addMonths } from './date.js';
import { narrow } from './history.js';

export const MAX_COMPARE = 4;

/** 直近 count か月度（month を最後）の、項目ごとの支出。戻り値 { months: [月], rows: [{ id, name, values: [金額], total, average, recorded: [月ごとの記録の有無] }] } */
export function monthly(data, month, scope, ids, count = 12) {
  const months = Array.from({ length: count }, (_, i) => addMonths(month, i - (count - 1)));
  const picked = [...new Set(ids)].filter((id) => find(data.categories, id)).slice(0, MAX_COMPARE);
  const ranges = months.map((m) => periodRange(m, data));
  const rows = picked.map((id) => {
    const list = narrow(data, live(data.transactions), { kind: '', category: id, source: '' });
    const view = { ...data, transactions: list };
    const recorded = [];
    const values = ranges.map((range) => {
      let sum = 0, any = false;
      for (const t of inPeriod(view, range, scope)) {
        if (t.kind === 'expense') { sum += t.amount; any = true; } else if (t.kind === 'refund') { sum -= t.amount; any = true; }
      }
      recorded.push(any);
      return sum;
    });
    const total = values.reduce((a, b) => a + b, 0);
    const withRecords = recorded.filter(Boolean).length;
    return { id, name: find(data.categories, id).name, values, recorded, total, average: withRecords ? Math.round(total / withRecords) : null };
  });
  return { months, rows };
}
