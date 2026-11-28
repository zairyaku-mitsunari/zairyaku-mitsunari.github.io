// 初期設定ガイドと、使う機能の選び方。必要な所だけ設定し、ほかは飛ばせる。
import { h, button, sheet, panel, row, note } from './dom.js';
import { textField, moneyField, dateField, selectField, checkField, accountField } from './form.js';
import { help } from './help.js';
import * as L from '../core/ledger.js';
import * as F from '../core/finance.js';
import { SHIFTS, BASES } from '../core/payroll.js';
import { ACCOUNT_TYPES } from '../core/schedule.js';
import { pendingStatements, isFresh, setupChanges, OFFSETS } from '../core/setup.js';
import { today, isDay, jpDay } from '../core/date.js';

/** 使わないときに隠せるタブ（資産管理）。ホームのメニューは変えない。 */
export const FEATURES = [['cards', 'カード'], ['fixed', '固定費'], ['insurance', '保険'], ['subscription', 'サブスク'], ['loan', '負債・ローン'], ['payments', '支払い予定'], ['calendar', 'カレンダー']];
const days = Array.from({ length: 31 }, (_, i) => [String(i + 1), i === 30 ? '月末' : `${i + 1}日`]);
const payDays = Array.from({ length: 31 }, (_, i) => [String(i + 1), `${i + 1}日`]).concat([['32', '月末']]);
/** 必要なものだけ選んで進める手順 */
const CHOICES = [['money', '現金・銀行・電子マネーの残高'], ['cards', 'クレジットカード（締め日・未払い）'], ['income', '給料日・締め日'], ['features', '使う機能（タブの表示）']];
const int = (v) => (v == null || v === '' ? null : Number(v));

export async function saveFeatures(app, hidden) {
  await app.store.persistence.setLocal('features', hidden.length ? { hidden } : null);
  app.hidden = hidden;
}

function featureChecks(initial) {
  const checks = FEATURES.map(([id, text]) => {
    const check = checkField(`${text}を使う`, !initial.includes(id));
    check.input.dataset.feature = id;
    return [id, check];
  });
  return { elements: checks.map(([, c]) => c.element), hidden: () => checks.filter(([, c]) => !c.value()).map(([id]) => id) };
}

export function featureSheet(app) {
  sheet('使う機能を選ぶ', (close) => {
    const checks = featureChecks(app.hidden ?? []);
    return h('div', { className: 'stack' },
      note('使わないものは、資産管理のタブから隠せます。隠しても記録は消えず、集計にも含みます。項目は「項目の管理」、口座やカードは編集画面の「非表示」で隠せます。', 'message'),
      panel(null, ...checks.elements),
      h('div', { className: 'actions' }, button('やめる', close), button('保存', async () => {
        if (await app.perform(async () => { await saveFeatures(app, checks.hidden()); return true; })) { close(); app.render(); }
      }, 'gold', { id: 'features-save' })));
  }, { className: 'full', head: 'settings' });
}

/** はじめて開いたとき（記録も設定もないとき）に、一度だけ案内する */
export async function offerSetup(app) {
  // ロックを設定している場合は、ロック画面の上に重ねないように案内しない
  if (!isFresh(app.store.data) || (await app.store.persistence.local('setup')) || (await app.store.persistence.local('lock'))) return false;
  sheet('はじめての設定', (close) => h('div', { className: 'stack' },
    note('使い始める日と、今あるお金などを順番に入れます。必要な所だけで大丈夫です。後で設定の「初期設定ガイド」からも始められます。', 'message'),
    h('div', { className: 'actions' }, button('あとで', async () => { await app.store.persistence.setLocal('setup', { done: false }); close(); }, 'outline', { id: 'setup-later' }),
      button('はじめる', () => { close(); setupGuide(app); }, 'gold', { id: 'setup-start' }))), { head: 'settings' });
  return true;
}

export function setupGuide(app) {
  const data = app.store.data;
  const hasRecords = L.live(data.transactions).length > 0;
  const state = { start: today(), skipped: new Set() };

  // 入力欄は最初に作り、手順を行き来しても内容を保つ
  const start = dateField('家計管理を始める日', state.start);
  const accounts = L.live(data.accounts).filter((a) => !a.isArchived).sort((a, b) => a.sortOrder - b.sortOrder).map((a) => {
    const balance = moneyField(`${a.name}の初期残高（円）`, a.openingBalance, { negative: true, shown: '初期残高（円）' });
    const unused = checkField(`${a.name}は使わない（隠す）`, false);
    return { account: a, balance, unused, element: panel(a.name, h('small', {}, ACCOUNT_TYPES[a.type] ?? 'その他'), balance.element, unused.element) };
  });
  const newName = textField('追加する口座の名前', '', { placeholder: '例：〇〇銀行', shown: '名前' });
  const newType = selectField('追加する口座の種類', Object.entries(ACCOUNT_TYPES), 'bank', { shown: '種類' });
  const newBalance = moneyField('追加する口座の初期残高（円）', null, { negative: true, shown: '初期残高（円）' });

  const noCard = checkField('クレジットカードは使わない（すべて隠す）', false);
  const cards = L.live(data.cards).filter((c) => !c.isArchived).sort((a, b) => a.sortOrder - b.sortOrder).map((card) => {
    const used = L.live(data.transactions).some((t) => t.cardID === card.id) || F.isConfigured(card);
    const use = selectField(`${card.name}の扱い`, [['keep', '変更しない'], ['set', '設定する'], ['hide', '使わない（隠す）']], used ? 'set' : 'keep', { shown: 'このカード' });
    const name = textField(`${card.name}の名前`, card.name, { shown: '名前' });
    const closing = selectField(`${card.name}の締め日`, [['', '未入力'], ...days], card.closingDay != null ? String(card.closingDay) : '', { shown: '締め日' });
    const offset = selectField(`${card.name}の引き落とし月`, [['', '未入力'], ...Object.entries(OFFSETS)], card.paymentMonthOffset != null ? String(card.paymentMonthOffset) : '', { shown: '引き落とし月' });
    const payment = selectField(`${card.name}の引き落とし日`, [['', '未入力'], ...days], card.paymentDay != null ? String(card.paymentDay) : '', { shown: '引き落とし日' });
    const account = accountField(app, `${card.name}の引き落とし口座`, card.withdrawalAccountID, { shown: '引き落とし口座' });
    const unpaid = h('div', {});
    const entry = { card, use, name, closing, offset, payment, account, bills: [] };
    const detail = h('div', {}, name.element, closing.element, offset.element, payment.element, account.element, unpaid);
    const draw = () => {
      detail.hidden = use.value() !== 'set';
      const draftCard = { ...card, closingDay: int(closing.value()), paymentDay: int(payment.value()), paymentMonthOffset: int(offset.value()) };
      const pending = pendingStatements(draftCard, start.value());
      const old = entry.bills;
      entry.bills = pending.map((b) => {
        const kept = old.find((x) => x.closingMonth === b.closingMonth);
        const saved = L.live(data.statements).find((s) => s.cardID === card.id && s.closingMonth === b.closingMonth);
        const amount = moneyField(`${card.name}の${jpDay(b.paymentDay)}引き落とし予定の金額（円）`, kept ? kept.amount.value() : saved?.confirmedAmount, { shown: `${jpDay(b.paymentDay)}の引き落とし予定額（円）` });
        return { closingMonth: b.closingMonth, amount };
      });
      unpaid.replaceChildren(...(entry.bills.length
        ? [note('まだ引き落とされていない請求の金額を入れます（締め日を過ぎた分）。分からなければ空欄（未入力）にします。空欄にしても、登録済みの金額は消えません。', 'note'), ...entry.bills.map((b) => b.amount.element)]
        : [note(draftCard.closingDay && draftCard.paymentDay && draftCard.paymentMonthOffset != null ? '開始日の時点で、引き落とし前の請求はありません。' : '締め日と引き落とし日を入れると、未払いの金額を入力できます。', 'note')]));
    };
    for (const input of [use.input, closing.input, offset.input, payment.input]) input.addEventListener('change', draw);
    entry.draw = draw;
    entry.element = panel(card.name, use.element, detail);
    return entry;
  });

  const source = L.live(data.incomeSources)[0] ?? null;
  const useIncome = checkField('給料の予定を使う', !!source);
  const incomeName = textField('勤務先・収入源の名前', source?.name ?? '勤務先', { shown: '名前' });
  // 新しく登録するときは、給料日を推測で選ばない
  const payDay = selectField('給料日', [['', '選んでください'], ...payDays], source ? String(source.payDay) : '');
  const closingDay = selectField('会社の締め日', [['', '未入力'], ...payDays], source?.closingDay != null ? String(source.closingDay) : '');
  const shift = selectField('給料日が休日のとき', Object.entries(SHIFTS), source?.shift ?? 'previous');
  const expected = moneyField('毎月の手取りの予定額（円）', source?.expectedAmount, { shown: '手取りの予定額（円）' });
  const incomeAccount = accountField(app, '給料の入金先', source?.accountID, { shown: '入金先' });
  const keepIncome = note('チェックを外しても、登録済みの給料の予定は消えません（変更なし）。やめる場合は、設定の「給料日・締め日と集計期間」で変えます。', 'note warn');
  const incomeDetail = h('div', {}, incomeName.element, payDay.element, closingDay.element, shift.element, expected.element, incomeAccount.element);
  const showIncome = () => { incomeDetail.hidden = !useIncome.value(); keepIncome.hidden = !source || useIncome.value(); };
  useIncome.input.addEventListener('change', showIncome);
  const basis = selectField('収支を区切る期間', Object.entries(BASES), data.settings.periodBasis ?? 'calendar');
  const startDay = selectField('毎月の開始日（「指定した日から」の場合）', payDays, String(data.settings.periodStartDay ?? 1));

  const features = featureChecks(app.hidden ?? []);
  const choices = CHOICES.map(([id, label]) => {
    const check = checkField(label, true);
    check.input.dataset.use = id;
    return [id, check];
  });
  const chosen = (id) => choices.find(([key]) => key === id)?.[1].value() ?? true;

  const startField = () => start.value();
  const allSteps = [
    { id: 'start', title: '開始日と設定する項目', required: true, valid: () => (isDay(startField() ?? '') ? null : '開始日を指定してください。'),
      body: () => [note('この日の朝の残高から、家計の記録を始めます。今日からでも、月の1日からでも大丈夫です。', 'message'), start.element,
        panel('設定する項目', note('必要なものだけ選びます。外した項目は、何も変えません。'), ...choices.map(([, c]) => c.element))] },
    { id: 'money', title: '現金・銀行・電子マネー', body: () => [note(`${jpDay(startField())}の朝の残高を入れます。分からない口座は空欄（未入力）、残高がない口座は 0 と入れます。金額を変えた口座だけ、開始日をこの日にします。`, 'message'), help('初期残高とは？', 'opening'),
      ...accounts.map((a) => a.element), panel('口座を追加（必要な場合だけ）', newName.element, newType.element, newBalance.element)] },
    { id: 'cards', title: 'クレジットカード', body: () => { cards.forEach((c) => c.draw()); return [note('使うカードだけ「設定する」を選びます。「変更しない」は何も変えません。カード番号は入力しません。', 'message'), noCard.element, h('div', { className: 'stack', id: 'setup-cards', hidden: noCard.value() }, ...cards.map((c) => c.element))]; } },
    { id: 'income', title: '給料日・締め日', valid: () => (useIncome.value() && !payDay.value() ? '給料日を選んでください（分からない場合は、この手順を飛ばせます）。' : null),
      body: () => { showIncome(); return [note('給料の予定や、給料日で区切る集計を使う場合に設定します。', 'message'), useIncome.element, keepIncome, incomeDetail, basis.element, startDay.element]; } },
    { id: 'features', title: '使う機能', body: () => {
      if (noCard.value() && chosen('cards')) for (const element of features.elements) if (element.querySelector('input').dataset.feature === 'cards') element.querySelector('input').checked = false;
      return [note('使わない機能は、資産管理のタブから隠せます。後で変えられます。', 'message'), ...features.elements];
    } },
    { id: 'confirm', title: '確認', body: () => summary() },
  ];
  let steps = allSteps;
  noCard.input.addEventListener('change', () => { const area = document.getElementById('setup-cards'); if (area) area.hidden = noCard.value(); });

  const done = (id) => chosen(id) && !state.skipped.has(id);
  function plan() {
    const result = { startDay: startField() };
    if (done('money')) {
      result.accounts = accounts.map((a) => ({ id: a.account.id, balance: a.unused.value() ? undefined : a.balance.value(), hidden: a.unused.value() }));
      if (newName.value()) result.accounts.push({ name: newName.value(), type: newType.value(), balance: newBalance.value() });
    }
    if (done('cards')) {
      result.cards = cards.filter((c) => noCard.value() || c.use.value() !== 'keep').map((c) => (noCard.value() || c.use.value() === 'hide' ? { id: c.card.id, hidden: true } : {
        id: c.card.id, name: c.name.value() || c.card.name, hidden: false, closingDay: int(c.closing.value()), paymentDay: int(c.payment.value()), paymentMonthOffset: int(c.offset.value()),
        withdrawalAccountID: c.account.value(), unpaid: c.bills.map((b) => ({ closingMonth: b.closingMonth, amount: b.amount.value() })),
      }));
    }
    if (done('income')) {
      if (useIncome.value() && payDay.value()) result.income = { id: source?.id, name: incomeName.value(), payDay: Number(payDay.value()), closingDay: int(closingDay.value()), shift: shift.value(), expectedAmount: expected.value(), accountID: incomeAccount.value() };
      result.period = { periodBasis: basis.value(), periodStartDay: Number(startDay.value()) };
    }
    return result;
  }
  /** 隠すタブの変化 */
  function featureLines() {
    if (!done('features')) return [];
    const before = app.hidden ?? [], after = features.hidden();
    const names = (ids) => FEATURES.filter(([id]) => ids.includes(id)).map(([, t]) => t).join('、');
    const hide = after.filter((id) => !before.includes(id)), show = before.filter((id) => !after.includes(id));
    return [hide.length ? `隠す：${names(hide)}` : null, show.length ? `表示に戻す：${names(show)}` : null].filter(Boolean);
  }
  const changeRow = (name, lines) => (lines?.length ? h('div', { className: 'change' }, h('b', {}, name), lines.map((t) => h('p', {}, t))) : row(name, '変更なし'));
  const changes = () => setupChanges(app.store.data, plan());
  const changeCount = () => changes().count + (featureLines().length ? 1 : 0);
  function summary() {
    const c = changes();
    const byID = (list, id) => list.find((x) => x.id === id)?.lines;
    return [note(changeCount() ? '次の内容で設定します。「変更なし」の項目は、何も変えません。' : '変更する内容はありません。このまま終えられます。', 'message'),
      panel('開始日', row('家計管理の開始日', jpDay(startField())), note('初期残高を変えた口座に、この日を使います。')),
      panel('口座', ...accounts.map((a) => changeRow(a.account.name, byID(c.accounts, a.account.id))), ...c.accounts.filter((a) => !a.id).map((a) => changeRow(a.name, a.lines))),
      cards.length ? panel('クレジットカード', ...cards.map((card) => changeRow(card.card.name, byID(c.cards, card.card.id)))) : null,
      panel('給料と集計', changeRow('給料の予定', c.income), changeRow('集計期間', c.period)),
      panel('表示', changeRow('使う機能', featureLines())),
      hasRecords && c.accounts.some((a) => a.id) ? note('すでに記録があります。初期残高を変えると、残高の計算が変わります。毎日のずれは「残高を合わせる」で直してください。', 'note warn') : null];
  }

  sheet('初期設定ガイド', (close) => {
    let index = 0;
    const body = h('div', { className: 'stack' });
    const failure = h('p', { className: 'error', role: 'alert' });
    const draw = () => {
      const step = steps[index];
      failure.textContent = '';
      const last = index === steps.length - 1;
      const finish = last && changeCount() ? 'この内容で設定する' : '変更せずに終える';
      const next = button(last ? finish : '次へ', () => forward(false), 'gold', { id: last ? 'setup-finish' : 'setup-next' });
      // 手順1では、選んだ項目で全体の数が変わるので、番号を出さない
      body.replaceChildren(h('p', { className: 'note', id: 'setup-step' }, index ? `手順 ${index + 1}／${steps.length}　${step.title}` : step.title), ...step.body().filter(Boolean), failure,
        h('div', { className: 'actions' }, index ? button('戻る', () => { index -= 1; draw(); }, 'outline', { id: 'setup-back' }) : button('やめる', close, 'outline', { id: 'setup-cancel' }),
          !step.required && !last ? button('この手順を飛ばす', () => forward(true), 'outline', { id: 'setup-skip' }) : null, next));
      body.closest('dialog')?.scrollTo(0, 0);
    };
    const forward = async (skip) => {
      const step = steps[index];
      if (skip) state.skipped.add(step.id); else state.skipped.delete(step.id);
      const problem = !skip && step.valid?.();
      const fields = [...(step.id === 'money' ? [...accounts.map((a) => a.balance), newBalance] : step.id === 'cards' ? cards.flatMap((c) => c.bills.map((b) => b.amount)) : step.id === 'income' ? [expected] : [])];
      if (problem || (!skip && fields.some((f) => !f.valid()))) { failure.textContent = problem || '金額は整数の数字で入力してください。'; return; }
      if (step.id === 'start') steps = allSteps.filter((x) => x.id === 'start' || x.id === 'confirm' || chosen(x.id));
      if (index < steps.length - 1) { index += 1; draw(); return; }
      try {
        const result = changes();
        const hidden = featureLines().length ? features.hidden() : null;
        if (result.count) await app.store.applySetup(result.plan);
        if (hidden) await saveFeatures(app, hidden);
        await app.store.persistence.setLocal('setup', { done: true, startDay: startField() });
        app.month = F.monthContaining(today(), app.store.data);
        close();
        app.go('home');
        app.toast(result.count || hidden ? '初期設定を保存しました。' : '何も変えずに終えました。');
      } catch (error) { failure.textContent = error.message; }
    };
    queueMicrotask(draw);
    return h('div', {}, body);
  }, { className: 'full', head: 'settings' });
}
