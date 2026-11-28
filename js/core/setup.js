// 初期設定ガイドの内容をまとめて反映する。口座・カード・勤務先の規則は、ふだんの画面と同じものを使う。
import { Store, LedgerError } from './store.js';
import { MemoryPersistence } from './storage.js';
import { find, live } from './ledger.js';
import { closingDate, nominalPaymentDate, isConfigured } from './finance.js';
import { addMonths, monthOf, isDay, jpDay } from './date.js';
import { BASES, SHIFTS } from './payroll.js';
import { yen } from './money.js';
import './finance-store.js';

/** まだ何も設定していない（記録も初期残高もない）か */
export const isFresh = (data) => !live(data.transactions).length && !live(data.accounts).some((a) => a.openingBalance != null)
  && !live(data.incomeSources).length && !live(data.recurringCosts).length;

/** 開始日の時点で、締め日を過ぎていて引き落とし前の締め月（未払いを入力する対象） */
export function pendingStatements(card, startDay) {
  if (!isConfigured(card) || !isDay(startDay ?? '')) return [];
  return [-3, -2, -1, 0].map((n) => addMonths(monthOf(startDay), n))
    .map((closingMonth) => ({ closingMonth, closingDay: closingDate(card, closingMonth), paymentDay: nominalPaymentDate(card, closingMonth) }))
    .filter((b) => b.closingDay < startDay && b.paymentDay >= startDay);
}

export const OFFSETS = { 0: '締め日と同じ月', 1: '翌月', 2: '翌々月' };
const amount = (v) => (v == null ? '未入力' : yen(v));
const cardDay = (v) => (v == null ? '未入力' : v >= 31 ? '月末' : `${v}日`);
const payDay = (v) => (v == null ? '未入力' : v === 32 ? '月末' : `${v}日`);
const same = (a, b) => (a ?? null) === (b ?? null);
const change = (label, before, after) => `${label}：${before} → ${after}`;

/**
 * 入力した内容のうち、今の設定と違うものだけを取り出す。
 * 戻り値の plan は applySetup にそのまま渡せる。lines は確認画面に出す文（空なら変更なし）。
 */
export function setupChanges(data, plan) {
  const accounts = [], cards = [];
  for (const item of plan.accounts ?? []) {
    const old = item.id ? find(data.accounts, item.id) : null;
    if (!old) { accounts.push({ id: null, name: item.name, lines: [`新しく追加（初期残高 ${amount(item.balance)}）`], item }); continue; }
    const lines = [];
    const hide = !!item.hidden && !old.isArchived;
    const balance = item.balance !== undefined && !same(item.balance, old.openingBalance);
    if (hide) lines.push('使わない（隠す）');
    if (balance) {
      lines.push(change('初期残高', amount(old.openingBalance), amount(item.balance)));
      if (item.balance != null) lines.push(change('開始日', old.openingDay ? jpDay(old.openingDay) : '未入力', jpDay(plan.startDay)));
    }
    if (lines.length) accounts.push({ id: old.id, name: old.name, lines, item: { ...item, hidden: !!item.hidden, balance: balance ? item.balance : undefined } });
  }
  for (const item of plan.cards ?? []) {
    const old = find(data.cards, item.id);
    if (item.hidden) {
      if (!old.isArchived) cards.push({ id: old.id, name: old.name, lines: ['使わない（隠す）'], item });
      continue;
    }
    const lines = [];
    const accountName = (id) => (id ? find(data.accounts, id)?.name ?? '未選択' : '未選択');
    if (item.name !== old.name) lines.push(change('名前', old.name, item.name));
    for (const [key, label, text] of [['closingDay', '締め日', cardDay], ['paymentMonthOffset', '引き落とし月', (v) => (v == null ? '未入力' : OFFSETS[v])], ['paymentDay', '引き落とし日', cardDay]]) {
      if (!same(item[key], old[key])) lines.push(change(label, text(old[key]), text(item[key])));
    }
    if (!same(item.withdrawalAccountID, old.withdrawalAccountID)) lines.push(change('引き落とし口座', accountName(old.withdrawalAccountID), accountName(item.withdrawalAccountID)));
    // 空欄にした金額は、登録済みの金額を消さない（変更に数えない）
    const unpaid = (item.unpaid ?? []).filter((bill) => {
      const saved = live(data.statements).find((s) => s.cardID === old.id && s.closingMonth === bill.closingMonth)?.confirmedAmount;
      if (bill.amount == null || same(bill.amount, saved)) return false;
      const due = nominalPaymentDate({ ...old, ...item }, bill.closingMonth);
      lines.push(change(`${jpDay(due)}引き落とし予定`, amount(saved), amount(bill.amount)));
      return true;
    });
    if (lines.length) cards.push({ id: old.id, name: old.name, lines, item: { ...item, unpaid } });
  }

  const income = [];
  if (plan.income) {
    const next = plan.income;
    const old = next.id ? find(data.incomeSources, next.id) : null;
    const accountName = (id) => (id ? find(data.accounts, id)?.name ?? '未選択' : '未選択');
    if (!old) {
      income.push(`新しく登録：${next.name}`, `給料日 ${payDay(next.payDay)}`, `毎月の手取りの予定額 ${amount(next.expectedAmount)}`);
      if (next.closingDay != null) income.push(`会社の締め日 ${payDay(next.closingDay)}`);
      if (next.accountID) income.push(`入金先 ${accountName(next.accountID)}`);
    } else {
      if (next.name !== old.name) income.push(change('名前', old.name, next.name));
      if (!same(next.payDay, old.payDay)) income.push(change('給料日', payDay(old.payDay), payDay(next.payDay)));
      if (!same(next.closingDay, old.closingDay)) income.push(change('会社の締め日', payDay(old.closingDay), payDay(next.closingDay)));
      if (next.shift !== old.shift) income.push(change('給料日が休日のとき', SHIFTS[old.shift], SHIFTS[next.shift]));
      if (!same(next.expectedAmount, old.expectedAmount)) income.push(change('毎月の手取りの予定額', amount(old.expectedAmount), amount(next.expectedAmount)));
      if (!same(next.accountID, old.accountID)) income.push(change('入金先', accountName(old.accountID), accountName(next.accountID)));
    }
  }

  const period = [];
  if (plan.period) {
    const basis = data.settings.periodBasis ?? 'calendar', day = data.settings.periodStartDay ?? 1;
    if (plan.period.periodBasis !== basis) period.push(change('区切り方', BASES[basis], BASES[plan.period.periodBasis]));
    if (plan.period.periodBasis === 'custom' && plan.period.periodStartDay !== day) period.push(change('毎月の開始日', payDay(day), payDay(plan.period.periodStartDay)));
  }

  const result = { startDay: plan.startDay, accounts: accounts.map((a) => a.item), cards: cards.map((c) => c.item) };
  if (income.length) result.income = plan.income;
  if (period.length) result.period = plan.period;
  return { plan: result, accounts, cards, income, period, count: accounts.length + cards.length + (income.length ? 1 : 0) + (period.length ? 1 : 0) };
}

/**
 * plan：{ startDay, accounts: [{ id, name, type, balance, hidden }], cards: [{ id, name, hidden, closingDay, paymentDay, paymentMonthOffset, withdrawalAccountID, unpaid: [{ closingMonth, amount }] }],
 *         income: { id, name, payDay, closingDay, shift, expectedAmount, accountID } | null, period: { periodBasis, periodStartDay } | null }
 * balance が undefined の口座は、初期残高を変えない。全部まとめて1回で保存し、どれか失敗したら何も変えない。
 */
Object.assign(Store.prototype, {
  async applySetup(plan) {
    if (!isDay(plan.startDay ?? '')) throw new LedgerError('家計管理の開始日を指定してください。');
    const base = this.data;
    const draft = new Store(new MemoryPersistence(), this.defaults, { now: this.now, uuid: this.uuid });
    draft.data = JSON.parse(JSON.stringify(base));
    for (const item of plan.accounts ?? []) {
      const old = item.id ? find(draft.data.accounts, item.id) : null;
      const changed = item.balance !== undefined;
      if (old && !changed && !!item.hidden === !!old.isArchived) continue;
      await draft.saveAccount({ name: item.name ?? old.name, type: item.type ?? old.type, openingBalance: changed ? item.balance : old?.openingBalance ?? null,
        openingDay: changed ? plan.startDay : old?.openingDay, isArchived: !!item.hidden }, old?.id);
    }
    for (const item of plan.cards ?? []) {
      const old = item.id ? find(draft.data.cards, item.id) : null;
      const value = { ...(old ?? {}), ...item };
      const card = await draft.saveCard({ name: value.name, closingDay: value.closingDay ?? null, paymentDay: value.paymentDay ?? null, paymentMonthOffset: value.paymentMonthOffset ?? null,
        withdrawalAccountID: value.withdrawalAccountID, creditLimit: old?.creditLimit, annualFee: old?.annualFee, isArchived: !!item.hidden }, old?.id);
      for (const bill of item.unpaid ?? []) {
        if (bill.amount == null) continue;
        const current = live(draft.data.statements).find((s) => s.cardID === card.id && s.closingMonth === bill.closingMonth);
        await draft.setStatement(card.id, bill.closingMonth, bill.amount, current?.paymentDayOverride ?? null);
      }
    }
    if (plan.income) {
      const old = plan.income.id ? find(draft.data.incomeSources, plan.income.id) : null;
      await draft.saveIncomeSource({ ...(old ?? { scope: 'personal', bonuses: [], startDay: plan.startDay, isActive: true }), ...plan.income }, old?.id);
    }
    if (plan.period) await draft.saveSettings(plan.period);
    await this.commit((data) => {
      if (this.data !== base) throw new LedgerError('設定中に内容が変わりました。もう一度開いてください。');
      Object.assign(data, draft.data);
    });
  },
});
