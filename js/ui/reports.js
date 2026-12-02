// 報告書の画面（指令書 第32章）。種類と期間を選び、画面で見て、印刷・PDFにできる。記録は変えない。
import { h, sheet, button, panel, row, note } from './dom.js';
import { selectField } from './form.js';
import * as R from '../core/reports.js';
import { today, addMonths, monthTitle, jpDay } from '../core/date.js';

const SCOPES = { all: '全体', personal: '個人', business: '事業' };

function section(s) {
  return panel(s.title,
    s.rows ? s.rows.map(([label, value]) => row(label, value)) : null,
    s.table ? h('div', { className: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, s.table.head.map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, s.table.rows.map((r) => h('tr', {}, r.map((cell) => h('td', {}, String(cell)))))))) : null,
    (s.notes ?? []).map((n) => note(n)));
}

export function reportsSheet(app, initial = 'monthly') {
  const state = { kind: initial, month: app.month, scope: app.scope };
  sheet('報告書', (close) => {
    const body = h('div', { className: 'report stack', id: 'report-body' });
    const kind = selectField('報告書の種類', Object.entries(R.REPORTS), state.kind);
    const scope = selectField('区分', Object.entries(SCOPES), state.scope);
    const label = h('strong', { id: 'report-month' });
    const yearly = () => ['yearly', 'category', 'business'].includes(state.kind);
    const draw = () => {
      const data = app.store.data;
      const report = R.build(data, state.kind, { month: state.month, scope: state.kind === 'business' ? 'business' : state.scope, today: today() });
      label.textContent = state.kind === 'insurance' ? `${jpDay(today())}時点` : yearly() ? `${state.month.slice(0, 4)}年` : `${monthTitle(state.month)}度`;
      scope.input.disabled = ['business', 'insurance', 'card'].includes(state.kind);
      body.replaceChildren(h('h2', {}, report.title), h('p', { className: 'note' }, `${report.period}　作成日 ${jpDay(report.created)}`), ...report.sections.map(section),
        panel(R.position(data, today()).title, R.position(data, today()).rows.map(([l, v]) => row(l, v)), R.position(data, today()).notes.map((n) => note(n))),
        ...(report.notes ?? []).map((n) => note(n)),
        note('この報告書は、登録された記録と予定から計算した実績・予定です。正式な会計・税務の書類ではありません。'));
    };
    kind.input.addEventListener('change', () => { state.kind = kind.input.value; draw(); });
    scope.input.addEventListener('change', () => { state.scope = scope.input.value; draw(); });
    const step = (n) => () => { state.month = addMonths(state.month, yearly() ? n * 12 : n); draw(); };
    draw();
    return h('div', {}, h('div', { className: 'no-print' }, kind.element, scope.element,
      h('div', { className: 'panel periodbar' }, button('‹', step(-1), 'step', { 'aria-label': '前の期間' }), label, button('›', step(1), 'step', { 'aria-label': '次の期間' }))),
      body,
      h('div', { className: 'actions no-print' }, button('閉じる', close), button('印刷・PDFにする', () => window.print(), 'gold', { id: 'print-report' })));
  }, { className: 'full report-sheet' });
}
