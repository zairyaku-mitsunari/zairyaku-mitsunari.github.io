// ローンの繰り上げ返済の試算（指令書 第15章）。登録された金利・元本残高・毎月の返済額だけから計算する「目安」。
// 契約の細かい条件（ボーナス月の増額、手数料、日割りの利息、金利の見直し）は分からないので、実際の金額とは違う。
// 金額は円の整数。利息は1か月ごとに、元本残高 × 年利 ÷ 12 を四捨五入する。

const LIMIT = 1200; // 100年。これを超えるものは「終わらない」とみなす

/**
 * 返済の見通し。loan = { balance（円）, rateMilli（年利 % ×1000。1.475% は 1475）, payment（毎月の返済額・円）}
 * 条件 = { lump: 今すぐ繰り上げる額, extra: 毎月の上乗せ額 }
 * 戻り値：{ months, interest, paid } または { error }
 */
export function schedule(loan, { lump = 0, extra = 0 } = {}) {
  const { balance, rateMilli, payment } = loan;
  if (![balance, rateMilli, payment, lump, extra].every((v) => Number.isInteger(v) && v >= 0)) return { error: '金額は0円以上の整数で入れてください。' };
  if (!(balance > 0)) return { error: '元本残高が0円です。' };
  if (lump > balance) return { error: '繰り上げる額が元本残高を超えています。' };
  if (!(payment > 0)) return { error: '毎月の返済額が未入力です。' };
  let rest = balance - lump;
  let months = 0;
  let interest = 0;
  let paid = lump;
  while (rest > 0) {
    const monthly = Math.round((rest * rateMilli) / 1_200_000);
    const due = payment + extra;
    if (due <= monthly) return { error: '毎月の返済額が利息以下のため、元本が減りません。' };
    const pay = Math.min(due, rest + monthly);
    interest += monthly;
    paid += pay;
    rest = rest + monthly - pay;
    months += 1;
    if (months > LIMIT) return { error: '100年以内に終わらないため、試算できません。' };
  }
  return { months, interest, paid };
}

/** 返済予定表（1か月ごと）。schedule と同じ計算。{ rows: [{ n, payment, interest, principal, rest }] } または { error } */
export function table(loan, { lump = 0, extra = 0 } = {}) {
  const total = schedule(loan, { lump, extra });
  if (total.error) return total;
  let rest = loan.balance - lump;
  const rows = [];
  while (rest > 0) {
    const interest = Math.round((rest * loan.rateMilli) / 1_200_000);
    const pay = Math.min(loan.payment + extra, rest + interest);
    const principal = pay - interest;
    rest -= principal;
    rows.push({ n: rows.length + 1, payment: pay, interest, principal, rest });
  }
  return { rows };
}

/** 今のままの場合と、繰り上げた場合を比べる */
export function compare(loan, plan) {
  const base = schedule(loan);
  const next = schedule(loan, plan);
  if (base.error || next.error) return { error: base.error ?? next.error };
  return { base, next, savedInterest: base.interest - next.interest, shorterBy: base.months - next.months };
}

/** 終わる月（今月から数えて months か月後）。today は 'YYYY-MM-DD' */
export function endMonth(today, months) {
  const [y, m] = today.split('-').map(Number);
  const index = y * 12 + (m - 1) + months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}
