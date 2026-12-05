// 分析・軍議の画面（収支分析／財務軍議／見直し／相談）
import { businessPanel } from './business.js';
import { reportsSheet } from './reports.js';
import { h, button, panel, row, note, screenHead, swatch, catMark } from './dom.js';
import { colorOf } from '../core/category-color.js';
import { dateField, selectField } from './form.js';
import * as H from '../core/history.js';
import { periodBar } from './screens.js';
import { meter } from './goals.js';
import { councilView, adviceView, consultView } from './insight.js';
import { diagnosisView } from './diagnosis.js';
import { lineChart, donutChart, COLORS, SERIES_COLORS } from './chart.js';
import { monthly as compareMonthly, MAX_COMPARE } from '../core/compare.js';
import { csvSheet } from './export.js';
import { unknownPanel } from './unknown.js';
import { trends } from '../core/diagnosis.js';
import { compare as changes, flow } from '../core/trends.js';
import { stop } from './voice.js';
import * as L from '../core/ledger.js';
import * as F from '../core/finance.js';
import { yen, signed } from '../core/money.js';
import { addDays, addMonths, daysBetween, isDay, today, monthTitle, jpRange, jpShort } from '../core/date.js';

export const TABS = [['report', '収支分析'], ['diagnosis', '診断'], ['council', '財務軍議'], ['advice', '見直し'], ['consult', '相談']];

export function analysisView(app) {
  const body = { report: reportView, diagnosis: diagnosisView, council: councilView, advice: adviceView, consult: consultView }[app.analysisTab] ?? reportView;
  const head = { report: 'analysis' }[app.analysisTab] ?? app.analysisTab;
  return h('div', { className: 'screen' },
    screenHead(head),
    h('div', { className: 'tabs five no-print' }, TABS.map(([id, text]) => button(text, () => { stop(); app.analysisTab = id; app.render(); }, id === app.analysisTab ? 'gold' : 'outline', { 'aria-pressed': String(id === app.analysisTab), 'data-analysis': id }))),
    body(app));
}

/** 表示する期間と、比べる前の期間 */
function selectedRange(app) {
  const { data } = app.store;
  const year = Number(app.month.slice(0, 4));
  if (app.span === 'year') {
    const range = (y) => ({ start: F.periodRange(`${y}-01`, data).start, end: F.periodRange(`${y}-12`, data).end });
    return { range: range(year), previous: range(year - 1), label: `${year}年` };
  }
  if (app.span === 'custom') {
    const { start, end } = app.custom;
    if (!isDay(start ?? '') || !isDay(end ?? '') || start > end) return null;
    const length = daysBetween(start, end);
    return { range: { start, end }, previous: { start: addDays(start, -length - 1), end: addDays(start, -1) }, label: jpRange(start, end) };
  }
  return { range: F.periodRange(app.month, data), previous: F.periodRange(addMonths(app.month, -1), data), label: `${monthTitle(app.month)}度` };
}

/** 支出の変化：月度の途中は、前の月度も同じ日数までで比べる */
function changePanel(app) {
  const r = changes(app.store.data, app.month, app.scope, today());
  if (!r.comparable || !r.rows.length) return null;
  const list = r.rows.slice(0, 6);
  return panel(app.scope === 'business' ? '経費の変化' : '支出の変化',
    row(r.now === r.past ? '前の月度と同じ' : r.now > r.past ? '前の月度より増加' : '前の月度より減少', signed(r.now - r.past), 'large'),
    list.map((x) => row(x.name, `${signed(x.diff)}（${yen(x.past)} → ${yen(x.now)}）`)),
    note(`${jpRange(r.current.start, r.current.end)} と ${jpRange(r.previous.start, r.previous.end)} を比べています。${r.partial ? '月度の途中のため、同じ日数までの比較です。' : ''}変化の大きい順に${list.length}項目。`));
}

function reportView(app) {
  const { data } = app.store;
  const span = h('select', { 'aria-label': '期間の種類', onchange: () => {
    app.span = span.value;
    if (span.value === 'custom' && !app.custom.start) app.custom = F.periodRange(app.month, data);
    app.render();
  } }, [['month', '月度ごと'], ['year', '1年ごと'], ['custom', '期間を指定']].map(([v, t]) => h('option', { value: v }, t)));
  span.value = app.span;
  const selected = selectedRange(app);
  const custom = () => {
    const start = dateField('開始日', app.custom.start), end = dateField('終了日', app.custom.end);
    for (const [key, f] of [['start', start], ['end', end]]) f.input.addEventListener('change', () => { app.custom = { ...app.custom, [key]: f.value() }; app.render(); });
    return panel(null, start.element, end.element, app.scopeSelect());
  };
  const head = [h('div', { className: 'controls' }, span), app.span === 'month' ? periodBar(app) : app.span === 'custom' ? custom()
    : h('div', { className: 'panel periodbar' }, button('‹', () => app.shiftMonth(-12), 'step', { 'aria-label': '前の年' }), h('strong', {}, selected.label), button('›', () => app.shiftMonth(12), 'step', { 'aria-label': '次の年' }), app.scopeSelect())];
  if (!selected) return h('div', { className: 'stack' }, head, note('開始日と終了日を正しく指定してください。', 'note warn'));
  const { range, previous } = selected;
  const flt = (app.analysisFilter ??= { category: '', source: '' });
  const sources = [['', 'すべての口座・カード'], ...L.live(data.accounts).map((a) => [`account:${a.id}`, a.name]), ...L.live(data.cards).map((c) => [`card:${c.id}`, c.name])];
  const choices = [['category', '項目で絞る', [['', 'すべての項目'], ...H.usedCategories(data)]], ['source', '口座・カードで絞る', sources]];
  const fields = choices.map(([key, label, options]) => {
    if (!options.some(([value]) => value === flt[key])) flt[key] = '';
    const field = selectField(label, options, flt[key]);
    field.input.value = flt[key];
    field.input.addEventListener('change', () => { flt[key] = field.input.value; app.render(); });
    return field.element;
  });
  const filtering = !!(flt.category || flt.source);
  const filterPanel = h('details', { className: 'filters no-print', id: 'analysis-filters', open: filtering || !!app.analysisFiltersOpen, ontoggle: (e) => { app.analysisFiltersOpen = e.target.open; } },
    h('summary', {}, filtering ? '絞り込み中（項目・口座・カード）' : '項目・口座・カードで絞り込む'),
    h('div', { className: 'stack' }, fields, h('div', { className: 'actions start' }, button('条件を元に戻す', () => { app.analysisFilter = { category: '', source: '' }; app.render(); }, 'outline', { id: 'clear-analysis-filters' }))));
  const view = H.viewData(data, flt); // 以降の集計は、絞った記録だけ（絞らなければ全記録）
  const sum = L.summary(view, range, app.scope);
  const before = L.summary(view, previous, app.scope);
  const totals = L.expenseByCategory(view, range, app.scope).filter((x) => x.amount > 0);
  const max = totals[0]?.amount ?? 1;
  const whole = totals.reduce((s, x) => s + x.amount, 0);
  const business = app.scope === 'business';
  const [inName, outName, netName] = business ? ['売上', '経費', '利益'] : ['収入', '支出', '収支'];
  // 固定費・変動費（記録の指定がなければ項目の初期値）
  const nature = { fixed: 0, variable: 0, unknown: 0 };
  for (const t of L.inPeriod(view, range, app.scope)) {
    if (t.kind !== 'expense' && t.kind !== 'refund') continue;
    nature[t.costNature ?? L.find(data.categories, t.categoryID)?.costNature ?? 'unknown'] += t.kind === 'refund' ? -t.amount : t.amount;
  }
  const series = trends(view, today(), app.scope);
  const cards = L.live(data.cards).map((c) => [c.name, L.cardUsage(view, range, app.scope, c.id)]).filter(([, v]) => v);
  // 前の期間に記録がないときは、差を出さない
  const hasBefore = L.inPeriod(view, previous, app.scope).some((t) => ['income', 'expense', 'refund'].includes(t.kind));
  const recorded = new Set(L.inPeriod(view, range, app.scope).map((t) => (t.kind === 'refund' ? 'expense' : t.kind)));
  const compare = (label, now, old, className, kind) => [row(label, recorded.has(kind) ? yen(now) : '記録なし', className), hasBefore && recorded.has(kind) ? h('p', { className: 'diff' }, `前の期間との差 ${signed(now - old)}`) : null];
  return h('div', { className: 'stack' }, head,
    filterPanel,
    filtering ? note('絞り込み中です。下の金額・割合・推移は、選んだ条件の記録だけの集計です（全体の収支ではありません）。支出の変化と不明金は、絞らないときだけ表示します。', 'note warn') : null,
    h('div', { className: 'actions start no-print' }, button('報告書を作る（印刷・PDF）', () => reportsSheet(app), 'outline', { id: 'open-reports' })),
    panel(netName, compare(inName, sum.income, before.income, 'income', 'income'), compare(outName, sum.expense, before.expense, 'expense', 'expense'), row(netName, recorded.has('income') || recorded.has('expense') ? yen(sum.net) : '記録なし', 'large net'),
      note(`${jpRange(range.start, range.end)}に記録した実績です。${hasBefore ? `前の期間は ${jpRange(previous.start, previous.end)}。` : '前の期間の記録はありません。'}`)),
    filtering || app.scope === 'personal' ? null : businessPanel(app, range),
    app.span === 'month' && !filtering ? changePanel(app) : null,
    filtering ? null : unknownPanel(app, range),
    panel(`項目別の${outName}`, totals.length ? totals.map((x) => {
      const share = `${(Math.round((x.amount * 1000) / whole) / 10).toFixed(1)}%`;
      return h('div', { className: 'bar' }, h('div', { className: 'row' }, h('span', {}, catMark(data, x.categoryID), L.categoryName(data, x.categoryID)), h('span', {}, `${yen(x.amount)}　${share}`)),
        meter((x.amount / max) * 100, false, `${L.categoryName(data, x.categoryID)} ${share}`));
    }) : note(`この期間の${outName}はまだありません。`)),
    whole ? panel('固定費と変動費', row('固定費', yen(nature.fixed)), row('変動費', yen(nature.variable)), nature.unknown ? row('区分が未設定', yen(nature.unknown)) : null) : null,
    cards.length ? panel('カード別の利用額', cards.map(([name, value]) => row(name, yen(value)))) : null,
    whole ? panel(`${outName}の割合`, donutChart({ title: `${outName}の割合`, items: totals.map((x) => ({ name: L.categoryName(data, x.categoryID), amount: x.amount })) })) : null,
    flowPanel(app, view, range, inName, outName),
    comparePanel(app),
    panel('直近12か月度の推移', lineChart({ title: `${inName}と${outName}の推移`, labels: series.map((s) => `${Number(s.month.slice(5))}月`), zero: true,
      series: [{ name: inName, color: COLORS.blue, values: series.map((s) => s.income) }, { name: outName, color: COLORS.gold, values: series.map((s) => s.expense) }] })),
    h('div', { className: 'actions start' }, button('CSV出力', () => csvSheet(app), 'outline', { id: 'open-csv' })));
}

/** 選んだ期間の、日別・週別の収入と支出、収支の累計（記録した実績。口座の残高ではない） */
function flowPanel(app, view, range, inName, outName) {
  const days = daysBetween(range.start, range.end) + 1;
  const unit = app.flowUnit ?? (days <= 62 ? 'day' : 'week');
  const select = h('select', { 'aria-label': '推移の区切り', id: 'flow-unit', onchange: () => { app.flowUnit = select.value; app.render(); } },
    [['day', '日ごと'], ['week', '週ごと（期間の初めから7日ずつ）']].map(([v, t]) => h('option', { value: v }, t)));
  select.value = unit;
  const result = flow(view, range, app.scope, unit);
  const title = `選んだ期間の${unit === 'day' ? '日別' : '週別'}の推移`;
  if (!result || !result.buckets.some((b) => b.recorded)) {
    return panel(title, h('div', { className: 'controls no-print' }, select), note(result ? 'この期間の記録がまだありません。' : '区切りが多すぎます。「週ごと」に切り替えてください。'));
  }
  const labels = result.buckets.map((b) => (unit === 'day' ? jpShort(b.start) : `${jpShort(b.start)}〜`));
  return panel(title, h('div', { className: 'controls no-print' }, select),
    lineChart({ title: `${inName}と${outName}（${unit === 'day' ? '日別' : '週別'}）`, labels, zero: true,
      series: [{ name: inName, color: COLORS.blue, values: result.buckets.map((b) => b.income) }, { name: outName, color: COLORS.gold, values: result.buckets.map((b) => b.expense) }] }),
    h('h3', {}, '収支の累計（期間の初めからの合計）'),
    lineChart({ title: '収支の累計', labels, zero: true, series: [{ name: '累計', color: COLORS.blue, values: result.buckets.map((b) => b.cumulative) }] }),
    note('記録した収入と支出の実績からの計算です。口座の残高ではありません（初期残高や、記録していない出入りは含みません）。'));
}

/** 複数項目の比較（最大4項目。直近12か月度の支出の推移と、合計・月平均の表） */
function comparePanel(app) {
  const { data } = app.store;
  const picked = (app.compareIDs ??= []);
  const options = [['', '（選ばない）'], ...H.usedCategories(data)];
  const fields = Array.from({ length: MAX_COMPARE }, (_, i) => {
    const field = selectField(`比べる項目${i + 1}`, options, picked[i] ?? '');
    field.input.value = options.some(([v]) => v === picked[i]) ? picked[i] ?? '' : '';
    field.input.addEventListener('change', () => { const next = [...picked]; next[i] = field.input.value; app.compareIDs = next.filter(Boolean).concat(); app.compareOpen = true; app.render(); });
    return field.element;
  });
  const result = compareMonthly(data, app.month, app.scope, app.compareIDs);
  const unit = app.scope === 'business' ? '経費' : '支出';
  const body = !result.rows.length ? note('比べたい項目を2つ以上選んでください（最大4つ。大項目を選ぶと、その下の項目をまとめて数えます）。') : [
    lineChart({ title: `項目別の${unit}の比較`, labels: result.months.map((m) => `${Number(m.slice(5))}月`), zero: true,
      series: result.rows.map((r, i) => ({ name: r.name, color: SERIES_COLORS[i], values: r.values })) }),
    h('div', { className: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['項目', '12か月度の合計', '月平均（記録のある月度）'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, result.rows.map((r) => h('tr', {}, h('td', {}, h('span', {}, swatch(SERIES_COLORS[result.rows.indexOf(r)]), r.name)), h('td', {}, r.recorded.some(Boolean) ? yen(r.total) : '記録なし'), h('td', {}, r.average == null ? '記録なし' : yen(r.average))))))),
    note(`${monthTitle(result.months[0])}度から${monthTitle(result.months.at(-1))}度までの${unit}です（月度は設定の給料日基準）。返金は引きます。絞り込みの条件には左右されません。`),
  ];
  return h('details', { className: 'filters no-print', id: 'compare-panel', open: !!app.compareOpen || app.compareIDs.length > 0, ontoggle: (e) => { app.compareOpen = e.target.open; } },
    h('summary', {}, app.compareIDs.length ? `複数項目の比較（${app.compareIDs.length}項目）` : '複数項目を比べる'),
    h('div', { className: 'stack' }, fields, body));
}
