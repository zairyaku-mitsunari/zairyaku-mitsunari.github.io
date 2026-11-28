// 記録のリセット。
// ・削除は「削除した」印ではなく、この端末の一覧から取り除く（ほかの端末や置き場に削除が伝わらない）。
// ・取り除いた番号をこの端末に覚え、「合わせる」や同期で戻らないようにする。
// ・リセットで直す値（初期残高など）は更新日時を変えず、ほかの端末の内容より優先されないようにする。
import { Store, LedgerError, parseLedger } from './store.js';
import { live, addUnknownCategories } from './ledger.js';
import { LISTS } from './merge.js';
import { mark, stable } from './sync/merge3.js';
import { GUARD, joinGuard } from './guard.js';
import { balance } from './finance.js';
import { CYCLE_MONTHS, loanBalance, liabilities } from './schedule.js';
import { addDays, addMonths, monthDay, monthOf, parts } from './date.js';

const HISTORY = ['transactions', 'receipts', 'statements', 'recurringPayments', 'incomeReceipts'];
export const SCOPES = {
  history: { title: '取引履歴のリセット', word: 'リセット', lists: HISTORY },
  records: { title: '設定を残して記録をリセット', word: 'リセット', lists: [...HISTORY, 'goalDeposits', 'improvements', 'councils', 'consultations'] },
  all: { title: '全データの初期化', word: '初期化', lists: LISTS },
};
export const OPENING = { current: '今の残高を引き継ぐ', clear: '未入力にする', keep: '今のままにする' };

export const LIST_NAMES = {
  transactions: '収入・支出・返金・振替などの記録', receipts: 'レシート（原本の画像も）', statements: 'カードの確定請求額', recurringPayments: '固定費などの支払いの印', incomeReceipts: '入金の印',
  goalDeposits: '目標の積み立て', improvements: '見直しの判断', councils: '保存した軍議', consultations: '相談の記録', accounts: '口座', cards: 'カード', categories: '項目',
  recurringCosts: '固定費・保険・サブスク・負債', incomeSources: '勤務先・収入源', itemRules: '分類の学習', budgets: '予算', goals: '貯蓄目標',
};

const clone = (value) => JSON.parse(JSON.stringify(value));

/** 支払いの予定を、今日以降から数え直す（過去の回が「期限切れ」で残らないように） */
export function restartSchedule(cost, today) {
  if (cost.firstDueDay >= today) return false;
  const step = CYCLE_MONTHS[cost.cycle];
  if (step == null) { // 一回だけの予定は、過ぎていれば止める
    if (!cost.isActive) return false;
    cost.isActive = false;
    return true;
  }
  const day = parts(cost.firstDueDay)[2];
  const due = (i) => monthDay(addMonths(monthOf(cost.firstDueDay), i * step), day);
  let i = 0;
  while (i < 1200 && due(i) < today) i += 1;
  // 月末に寄せた日（2月28日など）から始めると、以後の日付がずれる。その前の、ずれない回から始める
  while (i > 0 && parts(due(i))[2] !== day) i -= 1;
  if (due(i) === cost.firstDueDay) return false;
  cost.firstDueDay = due(i);
  return true;
}

/** リセット後の内容と、取り除くものを作る（保存はしない） */
export function applyReset(data, scope, { today, opening = 'current', defaults }) {
  if (!SCOPES[scope]) throw new LedgerError('リセットの種類を選んでください。');
  if (!OPENING[opening]) throw new LedgerError('初期残高の扱いを選んでください。');
  const held = {};
  const removed = {};
  const ids = [];
  const files = [];
  if (scope === 'all') {
    const next = clone(defaults);
    const old = new Map(LISTS.flatMap((key) => data[key].map((x) => [x.id, x])));
    for (const key of LISTS) {
      const standard = new Set(next[key].map((x) => x.id));
      const gone = data[key].filter((x) => !standard.has(x.id));
      ids.push(...gone.map((x) => x.id));
      removed[key] = live(gone).length;
      next[key] = next[key].map((item) => {
        const was = old.get(item.id);
        if (!was) return item;
        const value = { ...item, updatedAt: was.updatedAt };
        if (stable(was) !== stable(value)) held[value.id] = mark(value);
        return value;
      });
    }
    if (data.settings.updatedAt != null) next.settings = { ...next.settings, updatedAt: data.settings.updatedAt };
    files.push(...new Set(data.receipts.flatMap((r) => r.files)));
    return { data: next, removed, files, guard: { ids, held, settings: mark(next.settings) } };
  }

  const next = clone(data);
  for (const key of SCOPES[scope].lists) {
    ids.push(...next[key].map((x) => x.id));
    removed[key] = live(next[key]).length;
    if (key === 'receipts') files.push(...new Set(next[key].flatMap((r) => r.files)));
    next[key] = [];
  }
  const hold = (value) => { held[value.id] = mark(value); };
  for (const account of live(next.accounts)) {
    const before = stable(account);
    if (opening === 'current') {
      const value = balance(data, account, today);
      if (value != null) Object.assign(account, { openingBalance: value, openingDay: today });
    } else if (opening === 'clear') { delete account.openingBalance; delete account.openingDay; }
    if (stable(account) !== before) hold(account);
  }
  for (const cost of live(next.recurringCosts)) {
    const before = stable(cost);
    // ローンの残高は、返済の記録を消しても変わらないようにする
    const left = cost.kind === 'loan' ? loanBalance(data, data.recurringCosts.find((c) => c.id === cost.id)) : null;
    if (left && left.amount !== cost.loan.principalBalance) Object.assign(cost.loan, { principalBalance: left.amount, balanceDay: today });
    restartSchedule(cost, today);
    if (stable(cost) !== before) hold(cost);
  }
  for (const source of live(next.incomeSources)) {
    if (source.startDay < today) { source.startDay = today; hold(source); }
  }
  return { data: next, removed, files, guard: { ids, held, settings: null } };
}

/** 実行前に示す内容：消えるもの、残るもの、変わること */
export function preview(data, scope, { today, opening = 'current', defaults }) {
  const result = applyReset(data, scope, { today, opening, defaults });
  // 初期化では、はじめからある口座・カード・項目は残るので、追加した分として数える
  const added = { accounts: '追加した口座', cards: '追加したカード', categories: '追加した項目' };
  const removed = Object.entries(result.removed).filter(([, n]) => n > 0).map(([key, n]) => [(scope === 'all' && added[key]) || LIST_NAMES[key], n]);
  const kept = scope === 'all' ? [] : LISTS.filter((key) => !SCOPES[scope].lists.includes(key)).map((key) => [LIST_NAMES[key], live(data[key]).length]).filter(([, n]) => n > 0);
  const balances = scope === 'all' ? [] : live(data.accounts).filter((a) => !a.isArchived)
    .map((a) => ({ name: a.name, before: balance(data, a, today), after: balance(result.data, result.data.accounts.find((x) => x.id === a.id), today) }))
    .filter((b) => b.before != null || b.after != null);
  return { removed, kept, balances, files: result.files.length, cardUnpaid: liabilities(data).cards, loans: live(data.recurringCosts).some((c) => c.kind === 'loan'),
    schedules: live(data.recurringCosts).length + live(data.incomeSources).length };
}

Object.assign(Store.prototype, {
  /** 利用者が控えを書き出した内容（expected）のままなら、リセットする */
  reset(scope, { opening = 'current', today, expected }) {
    const run = async () => {
      if (!this.data) throw new LedgerError('データを読み込めなかったため、変更できません。');
      if (expected !== this.data) throw new LedgerError('控えを書き出した後に内容が変わりました。もう一度バックアップを書き出してください。');
      const result = applyReset(this.data, scope, { today, opening, defaults: this.defaults });
      parseLedger(JSON.stringify(result.data));
      // 先に覚え書きを残す（途中で止まっても、消した記録が戻らないように。残っている記録には影響しない）
      await this.persistence.setLocal(GUARD, joinGuard(await this.guard(), result.guard));
      await this.persistence.save(JSON.stringify(result.data), scope === 'all' ? {} : { keepAs: 'before-reset' });
      this.data = addUnknownCategories(result.data, this.defaults);
      if (scope === 'all') await this.persistence.wipe(['lock', GUARD]); // 端末の控え・原本・端末ごとの設定
      else if (result.files.length) await this.persistence.deleteFiles(result.files);
      return result;
    };
    const task = this.queue.then(run);
    this.queue = task.catch(() => {});
    return task;
  },
});
