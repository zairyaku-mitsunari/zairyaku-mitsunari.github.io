// 保険管理の集計（種類別・被保険者別・対象別と、実際に払った額）。予定額は登録からの換算で、実際の支払いとは別に示す。
import { h, panel, row, note, button } from './dom.js';
import { summarize, paidTrend } from '../core/insurancesum.js';
import { lineChart, COLORS } from './chart.js';
import { yen } from '../core/money.js';
import { today } from '../core/date.js';

function table(title, rows) {
  if (!rows.length) return null;
  return h('div', { className: 'table-wrap' }, h('h3', {}, title), h('table', {}, h('thead', {}, h('tr', {}, ['区分', '件数', '月あたり', '年あたり'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, r.label), h('td', {}, `${r.count}件`), h('td', {}, r.count === r.unknown ? '未入力' : yen(r.monthly)), h('td', {}, r.count === r.unknown ? '未入力' : yen(r.yearly)))))));
}

export function insurancePanel(app, openReport) {
  const s = summarize(app.store.data, today());
  if (!s.count) return null;
  return panel('保険料の内訳', row('契約中', `${s.count}件`), row('月あたり（予定額を換算）', s.count === s.unknown ? '未入力' : yen(s.monthly), 'large'),
    row('年あたり（予定額）', s.count === s.unknown ? '未入力' : yen(s.yearly)),
    row('実際に払った額（今年）', s.paid.count ? yen(s.paid.thisYear) : '記録なし'), row('実際に払った額（前年）', s.paid.lastYear ? yen(s.paid.lastYear) : '記録なし'),
    s.unknown ? note(`金額が未入力の${s.unknown}件は合計に含めていません。`, 'note warn') : null,
    trendBlock(app),
    table('種類別', s.byType), table('被保険者別', s.byInsured), table('対象（車・住宅）別', s.byTarget),
    note('予定額は登録した金額からの換算で、実際の支払いとは別です。年払いは月額に換算し、一括払いは年額に含めません。保険の解約・変更は自動では行いません。'),
    h('div', { className: 'actions start no-print' }, button('保険管理報告書（印刷・PDF）', openReport, 'outline', { id: 'insurance-report' })));
}

/** 保険料の推移（実際に払った額を月ごと・年ごとに。予定額の月額換算は別の線） */
function trendBlock(app) {
  const t = paidTrend(app.store.data, today());
  if (!t) return note('保険の予定につないだ支払いの記録がないため、推移のグラフは出せません（支払いを記録すると表示されます）。');
  const series = [{ name: '実際に払った額', color: COLORS.blue, values: t.months.map((m) => m.paid) }];
  if (t.plannedMonthly != null) series.push({ name: '予定額（月額換算）', color: COLORS.gold, values: t.months.map(() => t.plannedMonthly) });
  return h('div', { className: 'stack', id: 'insurance-trend' }, h('h3', {}, '保険料の推移（直近12か月）'),
    lineChart({ title: '保険料の推移', labels: t.months.map((m) => `${Number(m.month.slice(5))}月`), series, zero: true }),
    h('div', { className: 'table-wrap' }, h('h3', {}, '年ごとに払った額'), h('table', {}, h('thead', {}, h('tr', {}, ['年', '払った額'].map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, t.years.map((y) => h('tr', {}, h('td', {}, `${y.year}年`), h('td', {}, yen(y.paid))))))),
    note('実際の支払い（保険の予定につないだ支出）の合計です。年払いの保険は、払った月だけ高くなります。予定額の月額換算とは別です。'));
}
