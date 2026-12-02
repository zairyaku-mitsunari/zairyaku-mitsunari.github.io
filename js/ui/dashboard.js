// MacBook の大きな画面のホームに足す一覧（指令書 第6章・第31章）。iPhone の幅では作らない（ホームの正式な構成は変えない）。
// 数値は記録と予定からその場で計算する。「未入力」「登録なし」「記録なし」と 0円 を分ける。予定は実績と区別して示す。
import { h, button, row, note } from './dom.js';
import { entryRow } from './screens.js';
import * as L from '../core/ledger.js';
import * as F from '../core/finance.js';
import * as S from '../core/schedule.js';
import * as P from '../core/planning.js';
import { alerts } from '../core/notify.js';
import { yen, signed } from '../core/money.js';
import { today, addDays, jpShort, monthTitle } from '../core/date.js';

/** この幅以上を「大きな画面」とする（app.css・theme.css の横並びの配置と同じ） */
export const WIDE = '(min-width:960px)';
export const isWide = () => globalThis.matchMedia?.(WIDE).matches === true;

const card = (title, action, ...children) => h('section', { className: 'panel dash-card', 'data-dash': title },
  h('div', { className: 'panel-head' }, h('h2', {}, title), action), ...children);
const open = (app, text, route, tab) => button(text, () => app.go(route, tab), 'outline small', { 'aria-label': `${text}を開く` });

function wealth(app, now) {
  const { data } = app.store;
  const assets = F.totalAssets(data, now);
  const debt = S.liabilities(data);
  const known = S.debtKnown(data);
  const accounts = L.live(data.accounts).filter((a) => !a.isArchived).sort((a, b) => a.sortOrder - b.sortOrder);
  return card('資産と負債（今日）', open(app, '口座', 'assets', 'accounts'),
    row('総資産', assets.amount == null ? '未入力' : yen(assets.amount), 'large income'),
    row('負債', known ? yen(debt.total) : '未入力', 'expense'),
    row('純資産', assets.amount == null ? '未入力' : yen(assets.amount - debt.total), 'large net'),
    accounts.map((a) => { const value = F.balance(data, a, now); return row(a.name, value == null ? '未入力' : yen(value)); }),
    assets.unknown ? note(`残高が未入力の口座${assets.unknown}件は、総資産に含みません。`) : null);
}

function fixed(app, now) {
  const { data } = app.store;
  const lines = [['固定費', 'fixed'], ['保険料', 'insurance'], ['サブスク', 'subscription'], ['ローン返済', 'loan']].map(([label, kind]) => {
    const total = S.plannedTotal(data.recurringCosts.filter((c) => c.kind === kind), now);
    return row(label, !total.count ? '登録なし' : total.unknown === total.count ? '未入力' : `${yen(total.monthly)}${total.unknown ? `（未入力${total.unknown}件を除く）` : ''}`);
  });
  const next = F.nextWithdrawal(data, now);
  return card('毎月の支払い（予定額）', open(app, '固定費', 'assets', 'fixed'), lines,
    row('次のカード引き落とし', next ? `${jpShort(next.day)} ${yen(next.amount)}` : data.cards.some(F.isConfigured) ? '予定なし' : '締め日が未設定'),
    note('年払いなどは月あたりに換算しています。実際に払った金額ではありません。'));
}

function upcoming(app, now) {
  const { data } = app.store;
  const list = S.unpaid(data, addDays(now, 30), (c) => c.deletedAt == null).slice(0, 8);
  return card('これからの支払い（30日以内の予定）', open(app, '予定', 'assets', 'payments'),
    list.length ? list.map((o) => { const cost = data.recurringCosts.find((c) => c.id === o.recurringID);
      return row(`${jpShort(o.dueDay)}　${cost?.name ?? ''}${o.dueDay < now ? '（記録なし・期限切れ）' : ''}`, cost?.plannedAmount == null ? '金額未定' : yen(cost.plannedAmount)); })
      : note('予定はありません。'));
}

function plans(app, now) {
  const { data } = app.store;
  const budgets = P.budgetStatuses(data, app.month, app.scope, now).slice(0, 4);
  const goals = P.activeGoals(data).slice(0, 4).map((g) => P.goalStatus(data, g, now));
  return card('予算と貯蓄目標', button('開く', () => app.openMenu('goal'), 'outline small', { 'aria-label': '予算・貯蓄目標を開く' }),
    budgets.length ? budgets.map((s) => row(`${P.PERIODS[s.budget.period]}予算 ${s.budget.categoryID ? L.categoryName(data, s.budget.categoryID) : '支出全体'}`,
      s.over ? `超過 ${yen(s.over)}` : `残り ${yen(s.remaining)}（${s.percent}%使用）`, s.over ? 'expense' : '')) : note('予算は登録されていません。'),
    goals.length ? goals.map((s) => row(s.goal.name, s.saved == null ? '現在の金額は未入力' : `${s.percent}%（残り ${yen(s.remaining)}）`)) : note('貯蓄目標は登録されていません。'));
}

function categories(app) {
  const { data } = app.store;
  const range = F.periodRange(app.month, data);
  const sums = new Map();
  for (const t of L.inPeriod(data, range, app.scope)) {
    if (t.kind !== 'expense' && t.kind !== 'refund') continue;
    sums.set(t.categoryID, (sums.get(t.categoryID) ?? 0) + (t.kind === 'refund' ? -t.amount : t.amount));
  }
  const list = [...sums].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const most = list[0]?.[1] ?? 0;
  return card(`項目別の支出（${monthTitle(app.month)}）`, open(app, '分析', 'analysis', 'report'),
    list.length ? list.map(([id, value]) => h('div', { className: 'dash-bar' }, row(L.categoryName(data, id), yen(value)),
      h('span', { className: 'track', 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.max(1, Math.round((value / most) * 100))}%` } }))))
      : note('この期間の支出の記録はありません。'));
}

function recent(app) {
  const list = L.live(app.store.data.transactions).filter((t) => app.scope === 'all' || t.scope === app.scope).sort(L.newestFirst).slice(0, 6);
  return card('最近の記録', open(app, '履歴', 'history'), list.length ? h('div', { className: 'entries' }, list.map((t) => entryRow(app, t))) : note('記録はありません。'));
}

function notices(app, now) {
  const { data } = app.store;
  const list = alerts(data, now, app.notifyPrefs ?? undefined).slice(0, 6);
  const month = L.summary(data, F.periodRange(app.month, data), app.scope);
  const hasBoth = L.inPeriod(data, F.periodRange(app.month, data), app.scope).some((t) => t.kind === 'income');
  return card('三成からの確認', open(app, '軍議', 'analysis', 'council'),
    hasBoth ? row(`${monthTitle(app.month)}の収支（実績）`, month.net > 0 ? signed(month.net) : yen(month.net), month.net < 0 ? 'expense' : 'net') : note('この期間の収入の記録がないため、収支の良し悪しは判断しません。'),
    list.length ? list.map((a) => row(`${jpShort(a.day)}　${a.title}`, '', a.level === 1 ? 'expense' : '')) : note('急ぎの確認はありません。'));
}

export function dashboard(app) {
  const now = today();
  return h('div', { className: 'dashboard', 'aria-label': '一覧' }, wealth(app, now), fixed(app, now), upcoming(app, now), plans(app, now), categories(app), recent(app), notices(app, now));
}
