// 報告書（指令書 第32章）：月間・年間・項目別・カード・保険・事業。記録と登録内容からその場で計算する。保存しない。
// 実績と予定は分け、分からない値は「未入力」「記録なし」と書く。会計・税務の書類ではない。
import { byBusiness } from './business.js';
import { live, summary, inPeriod, categoryPath, categoryName, find } from './ledger.js';
import { periodRange, bills, isConfigured, balance, totalAssets } from './finance.js';
import { yearRange } from './planning.js';
import { INSURANCE, CYCLES, nextUnpaid, liabilities, debtKnown } from './schedule.js';
import { summarize } from './insurancesum.js';
import { yen, signed } from './money.js';
import { monthTitle } from './date.js';

export const REPORTS = { monthly: '月間収支報告書', yearly: '年間収支報告書', category: '項目別支出報告書', card: 'カード利用報告書', insurance: '保険管理報告書', business: '事業収支報告書' };
const percent = (part, whole) => (whole > 0 ? `${((part / whole) * 1000 / 10).toFixed(1)}%` : '—');
const months = (year) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);

/** 期間の支出を項目ごとに（返金は引く）。金額の大きい順。 */
function byCategory(data, range, scope) {
  const sums = new Map();
  for (const t of inPeriod(data, range, scope)) {
    if (t.kind !== 'expense' && t.kind !== 'refund') continue;
    sums.set(t.categoryID, (sums.get(t.categoryID) ?? 0) + (t.kind === 'refund' ? -t.amount : t.amount));
  }
  return [...sums].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([id, amount]) => ({ id, name: categoryPath(data, id), amount }));
}

const kinds = (data, range, scope) => new Set(inPeriod(data, range, scope).map((t) => t.kind));
const shown = (has, value) => (has ? yen(value) : '記録なし');

function totalsSection(data, range, scope, title, names = ['収入', '支出', '収支']) {
  const sum = summary(data, range, scope);
  const k = kinds(data, range, scope);
  const hasIncome = k.has('income'), hasExpense = k.has('expense') || k.has('refund');
  return { title, rows: [[names[0], shown(hasIncome, sum.income)], [names[1], shown(hasExpense, sum.expense)], [names[2], hasIncome || hasExpense ? (sum.net > 0 ? signed(sum.net) : yen(sum.net)) : '記録なし']], sum };
}

function monthlyTable(data, year, scope, names) {
  const rows = months(year).map((m) => {
    const range = periodRange(m, data);
    const sum = summary(data, range, scope);
    const k = kinds(data, range, scope);
    return [monthTitle(m), k.has('income') ? yen(sum.income) : '—', k.has('expense') || k.has('refund') ? yen(sum.expense) : '—', k.size ? (sum.net > 0 ? signed(sum.net) : yen(sum.net)) : '—'];
  });
  return { title: `月別の${names[2]}（${year}年）`, table: { head: ['月', ...names], rows } };
}

function categorySection(data, range, scope, title, limit = 100) {
  const list = byCategory(data, range, scope);
  const total = list.reduce((s, x) => s + x.amount, 0);
  return { title, table: { head: ['項目', '金額', '割合'], rows: [...list.slice(0, limit).map((x) => [x.name, yen(x.amount), percent(x.amount, total)]), ...(list.length ? [['合計', yen(total), '']] : [])] },
    notes: list.length ? [] : ['この期間の支出の記録はありません。'] };
}

function cardSection(data, range) {
  const rows = [];
  const notes = [];
  for (const card of live(data.cards).filter((c) => !c.isArchived)) {
    const used = inPeriod(data, range).filter((t) => t.cardID === card.id && (t.kind === 'expense' || t.kind === 'refund')).reduce((s, t) => s + (t.kind === 'refund' ? -t.amount : t.amount), 0);
    const count = inPeriod(data, range).filter((t) => t.cardID === card.id).length;
    if (!isConfigured(card)) { rows.push([card.name, count ? yen(used) : '記録なし', '締め日が未設定', '—', '—']); continue; }
    const open = bills(data, card).filter((b) => !b.settled);
    const next = open[0];
    rows.push([card.name, count ? yen(used) : '記録なし', next ? yen(next.remaining) : '未払いなし', next ? next.paymentDay : '—', card.creditLimit != null ? yen(card.creditLimit) : '未入力']);
  }
  if (!rows.length) notes.push('カードが登録されていません。');
  return { title: 'カードごとの利用（期間の利用額・次の請求）', table: { head: ['カード', '期間の利用額', '次の請求の残り', '引き落とし日', '限度額'], rows }, notes };
}

function insuranceSections(data, today) {
  const s = summarize(data, today);
  const line = (r) => [r.label, `${r.count}件`, r.count === r.unknown ? '未入力' : yen(r.monthly), r.count === r.unknown ? '未入力' : yen(r.yearly)];
  const contracts = live(data.recurringCosts).filter((c) => c.kind === 'insurance').sort((a, b) => a.createdAt - b.createdAt).map((c) => {
    const d = c.insurance ?? {};
    const next = nextUnpaid(data, c, today);
    return [c.name, d.type === 'other' && d.customType ? d.customType : INSURANCE[d.type] ?? 'その他', d.insured || '未入力', CYCLES[c.cycle], c.plannedAmount == null ? '未入力' : yen(c.plannedAmount),
      next ? next.dueDay : c.isActive ? '予定なし' : '解約・停止'];
  });
  const head = ['区分', '件数', '月あたり', '年あたり'];
  return [
    { title: '保険料の合計（予定額からの換算）', rows: [['契約中', `${s.count}件`], ['月あたり', s.count === s.unknown ? '未入力' : yen(s.monthly)], ['年あたり', s.count === s.unknown ? '未入力' : yen(s.yearly)],
      ...(s.unknown ? [['金額が未入力の契約', `${s.unknown}件（合計に含めない）`]] : []), ...(s.once ? [['一括払い（年額に含めない）', yen(s.once)]] : []),
      ['実際に払った額（今年）', s.paid.count ? yen(s.paid.thisYear) : '記録なし'], ['実際に払った額（前年）', s.paid.lastYear ? yen(s.paid.lastYear) : '記録なし']],
    notes: ['予定額は登録した金額からの換算で、実際の支払いとは別です。保険の解約・変更は自動では行いません。'] },
    { title: '種類別', table: { head, rows: s.byType.map(line) } }, { title: '被保険者別', table: { head, rows: s.byInsured.map(line) } }, { title: '対象（車・住宅）別', table: { head, rows: s.byTarget.map(line) } },
    { title: '契約の一覧', table: { head: ['名前', '種類', '被保険者', '払い方', '1回の金額', '次の予定'], rows: contracts }, notes: contracts.length ? [] : ['保険は登録されていません。'] },
  ];
}

/** 報告書を作る。options = { month: 'YYYY-MM', scope, today } */
export function build(data, kind, { month, scope = 'all', today }) {
  const year = Number(month.slice(0, 4));
  const monthRange = periodRange(month, data);
  const common = { kind, created: today };
  if (kind === 'monthly') {
    const t = totalsSection(data, monthRange, scope, '収支（実績）');
    return { ...common, title: REPORTS.monthly, period: `${monthTitle(month)}度（${monthRange.start}〜${monthRange.end}）`, sections: [t, categorySection(data, monthRange, scope, '項目別の支出', 15)] };
  }
  if (kind === 'yearly') {
    const range = yearRange(data, year);
    const t = totalsSection(data, range, scope, '年間の収支（実績）');
    return { ...common, title: REPORTS.yearly, period: `${year}年（${range.start}〜${range.end}）`, sections: [t, monthlyTable(data, year, scope, ['収入', '支出', '収支']), categorySection(data, range, scope, '項目別の支出', 15)] };
  }
  if (kind === 'category') {
    const range = yearRange(data, year);
    return { ...common, title: REPORTS.category, period: `${year}年（${range.start}〜${range.end}）`, sections: [categorySection(data, range, scope, '年間の項目別の支出'), categorySection(data, monthRange, scope, `${monthTitle(month)}度の項目別の支出`)] };
  }
  if (kind === 'card') {
    return { ...common, title: REPORTS.card, period: `${monthTitle(month)}度（${monthRange.start}〜${monthRange.end}）`, sections: [cardSection(data, monthRange)] };
  }
  if (kind === 'insurance') {
    return { ...common, title: REPORTS.insurance, period: `${today} 時点`, sections: insuranceSections(data, today) };
  }
  // 事業：区分「事業」の記録だけ
  const range = yearRange(data, year);
  const sum = summary(data, range, 'business');
  const k = kinds(data, range, 'business');
  const t = { title: '事業の年間の収支（実績）', rows: [['売上', k.has('income') ? yen(sum.income) : '記録なし'], ['経費', k.has('expense') || k.has('refund') ? yen(sum.expense) : '記録なし'],
    ['利益', k.size ? (sum.net > 0 ? signed(sum.net) : yen(sum.net)) : '記録なし'], ['利益率', k.has('income') && sum.income > 0 ? percent(sum.net, sum.income) : '売上がないため計算しません']] };
  const perBusiness = byBusiness(data, range);
  const split = perBusiness.length > 1 || (perBusiness.length === 1 && perBusiness[0].id) ? { title: '事業ごとの年間の収支（実績）', rows: perBusiness.map((r) => [r.name, `売上 ${yen(r.income)}・経費 ${yen(r.expense)}・利益 ${r.net > 0 ? signed(r.net) : yen(r.net)}`]) } : null;
  return { ...common, title: REPORTS.business, period: `${year}年（区分「事業」の記録のみ）`, sections: [t, split, monthlyTable(data, year, 'business', ['売上', '経費', '利益']), categorySection(data, range, 'business', '経費の項目別', 15)].filter(Boolean),
    notes: ['事業の記録は、区分を「事業用」にした収入と支出だけです。個人と事業の間の資金の移動は数えていません。正式な会計・税務の書類ではありません。'] };
}

/** 資産と負債の欄（報告書の末尾に付ける：全体の状況） */
export function position(data, today) {
  const assets = totalAssets(data, today);
  const debt = liabilities(data);
  const known = debtKnown(data);
  return { title: '資産と負債（今日時点）', rows: [['総資産', assets.amount == null ? '未入力' : yen(assets.amount)], ['負債', known ? yen(debt.total) : '未入力'], ['純資産', assets.amount == null ? '未入力' : yen(assets.amount - debt.total)]],
    notes: assets.unknown ? [`残高が未入力の口座${assets.unknown}件は、総資産に含めていません。`] : [] };
}
