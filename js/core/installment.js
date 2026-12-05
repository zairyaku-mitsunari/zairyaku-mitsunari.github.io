// カードの分割払い・手数料・残債（記録の欄 installment: { count, fee? }。版6のまま、あれば使う任意の欄）。
// 支出は利用日に全額を計上する（従来どおり）。分割は「カードの請求がいつ・いくらになるか」だけを変える。
// 分割の請求は、利用日の次の締め（ふつうの請求と同じ月）から count か月に分け、端数は最初の回に足す。手数料（総額）も同じ分け方で請求に足す。
import { addMonths, monthDay, monthOf } from './date.js';
import { live } from './ledger.js';

export const COUNTS = [2, 3, 5, 6, 10, 12, 15, 18, 20, 24, 30, 36, 48, 60];
const MAX_FEE = 100_000_000;

/** 保存してよい形か。なければ null。正しくなければ理由を返す */
export function check(installment, amount) {
  if (installment == null) return null;
  const { count, fee } = installment;
  if (!Number.isInteger(count) || count < 2 || count > 60) return '分割の回数は2〜60回で指定してください。';
  if (fee != null && (!Number.isInteger(fee) || fee < 0 || fee > MAX_FEE)) return '手数料は0円以上の整数で入力してください。';
  if (!Number.isInteger(amount) || amount < count) return '分割の回数が、金額より多くなっています。';
  return null;
}

export const isInstallment = (t) => t.kind === 'expense' && !!t.cardID && Number.isInteger(t.installment?.count) && t.installment.count >= 2;

const split = (total, count) => Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i === 0 ? total % count : 0));

/** この支出の請求の予定：締め月ごとの [{ month, principal, fee }]。card は締め日を持つカード */
export function schedule(t, card) {
  if (!isInstallment(t) || card?.closingDay == null) return [];
  const first = t.day <= monthDay(monthOf(t.day), card.closingDay) ? monthOf(t.day) : addMonths(monthOf(t.day), 1);
  const principal = split(t.amount, t.installment.count);
  const fee = split(t.installment.fee ?? 0, t.installment.count);
  return principal.map((p, i) => ({ month: addMonths(first, i), principal: p, fee: fee[i] }));
}

/**
 * カードごとの分割の状況（today の時点）：
 * 締め月が今より後（まだ請求されていない）の分を残債とする。当月の締めまでの分は、請求に入っているので含めない。
 */
export function standing(data, card, today) {
  const thisMonth = card.closingDay == null ? monthOf(today) : (today <= monthDay(monthOf(today), card.closingDay) ? monthOf(today) : addMonths(monthOf(today), 1));
  const items = [];
  for (const t of live(data.transactions)) {
    if (t.cardID !== card.id || !isInstallment(t)) continue;
    const rows = schedule(t, card);
    const left = rows.filter((r) => r.month > thisMonth);
    const billed = rows.filter((r) => r.month <= thisMonth);
    items.push({ id: t.id, day: t.day, name: t.storeName || '', count: t.installment.count, amount: t.amount, fee: t.installment.fee ?? 0,
      leftCount: left.length, leftPrincipal: left.reduce((s, r) => s + r.principal, 0), leftFee: left.reduce((s, r) => s + r.fee, 0),
      billedCount: billed.length, next: left[0]?.month ?? null, last: rows.at(-1)?.month ?? null, perMonth: rows[1]?.principal ?? rows[0]?.principal ?? 0 });
  }
  const active = items.filter((i) => i.leftCount > 0);
  return { items, active, leftPrincipal: active.reduce((s, i) => s + i.leftPrincipal, 0), leftFee: active.reduce((s, i) => s + i.leftFee, 0), feeTotal: items.reduce((s, i) => s + i.fee, 0) };
}
