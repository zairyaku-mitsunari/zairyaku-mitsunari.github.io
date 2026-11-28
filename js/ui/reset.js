// リセット：消えるものと残るものを示し、バックアップの書き出しと最終確認をしてから行う。
import { h, button, sheet, panel, row, note } from './dom.js';
import { field, moneyField, dateField, selectField, checkField } from './form.js';
import { openExport } from './backup.js';
import { disconnectSync } from './sync.js';
import { SCOPES, OPENING, preview } from '../core/reset.js';
import * as L from '../core/ledger.js';
import * as F from '../core/finance.js';
import { yen } from '../core/money.js';
import { today, isDay, jpDay } from '../core/date.js';
import { monthContaining } from '../core/finance.js';
import '../core/finance-store.js';

const money = (v) => (v == null ? '未入力' : yen(v));
const list = (rows) => (rows.length ? rows.map(([name, n]) => row(name, `${n}件`)) : [note('該当する記録はありません。')]);

/** 説明を添えたボタン */
export const choice = (text, description, onClick, props = {}, className = 'outline') => h('div', { className: 'choice' },
  button(text, onClick, className, props), h('p', { className: 'note' }, description));

/** 選ぶ画面の説明：消えるものと残るもの */
const effects = (gone, stays, extra = null) => [h('span', { className: 'goes' }, `消える：${gone}`), h('span', { className: 'stays' }, `残る：${stays}`), extra ? h('span', {}, extra) : null];

export function resetPanel(app) {
  return panel('リセット（やり直し）',
    note('下のボタンを押しても、すぐには消えません。次の画面で件数を確かめ、バックアップの書き出しと最後の確認が済むまで、何も消えません。', 'message'),
    choice('口座の残高をやり直す', effects('なし', 'すべての記録と設定', '1つの口座の初期残高と開始日を入れ直します。'), () => balanceSheet(app), { id: 'reset-balance' }),
    choice('取引履歴をリセット', effects('収入・支出・振替などの記録、レシート、カードの確定請求額、支払い済みの印', '口座・カード・項目・固定費などの設定、予算、貯蓄目標と積み立て、軍議や相談の記録'), () => resetSheet(app, 'history'), { id: 'reset-history' }),
    choice('設定を残して記録をリセット', effects('上の「取引履歴」に加えて、積み立て・見直し・軍議・相談の記録', '口座・カード・項目・固定費・勤務先・予算・貯蓄目標の設定'), () => resetSheet(app, 'records'), { id: 'reset-records' }),
    choice('全データを初期化', effects('この端末の記録と設定のすべて（レシートの原本と端末の控えも）', 'アプリロック、文字認識の部品、書き出したバックアップのファイル'), () => resetSheet(app, 'all'), { id: 'reset-all' }, 'danger'));
}

/** バックアップと最終確認の2段階。ready() が true になるまで実行できない。 */
function confirmation(app, word, runText, run, danger = true) {
  let exported = null;
  const status = h('p', { className: 'note', role: 'status', id: 'reset-backup-status' }, 'まだ書き出していません。');
  const saved = checkField('書き出したファイルが保存できたことを確かめた', false);
  saved.input.id = 'reset-saved';
  saved.input.disabled = true;
  const typed = h('input', { type: 'text', 'aria-label': '確認の言葉', placeholder: word, autocomplete: 'off' });
  const failure = h('p', { className: 'error', role: 'alert' });
  const go = button(runText, async () => {
    if (go.disabled) return;
    go.disabled = true;
    try { await run(exported); } catch (error) { failure.textContent = error.message; update(); }
  }, danger ? 'danger wide' : 'gold wide', { id: 'reset-run' });
  const update = () => { go.disabled = !(exported && exported === app.store.data && saved.value() && typed.value.trim() === word); };
  for (const input of [saved.input, typed]) input.addEventListener('input', update);
  saved.input.addEventListener('change', update);
  update();
  return [
    panel('1. バックアップを書き出す（必須）', note('レシートの原本も入ります。書き出したファイルを「置き換える」で取り込むと、元に戻せます。'),
      h('div', { className: 'actions start' }, button('バックアップを書き出す', () => openExport(app, { onDone: () => {
        exported = app.store.data;
        status.textContent = '書き出しました。ファイルがあることを確かめてください。';
        saved.input.disabled = false;
        update();
      } }), 'gold', { id: 'reset-export' })), status, saved.element),
    panel('2. 最後の確認', field(`実行するには「${word}」と入力してください`, typed), failure, go),
  ];
}

export function resetSheet(app, scope) {
  sheet(SCOPES[scope].title, (close) => {
    const body = h('div', { className: 'stack' });
    const effects = h('div', { className: 'stack' });
    const opening = selectField('口座の初期残高', Object.entries(OPENING), 'current');
    const about = note('「今の残高を引き継ぐ」（おすすめ）は、今の残高を今日の初期残高にします。下の「変わること」で、前後の残高を確かめられます。');
    const draw = () => {
      const p = preview(app.store.data, scope, { today: today(), opening: opening.value() ?? 'current', defaults: app.store.defaults });
      const all = scope === 'all';
      effects.replaceChildren(
        panel('消えるもの', ...list(p.removed), all ? note('レシートの原本、端末の控え、直した商品名の覚え書き、お知らせや表示の設定も消えます。口座・カード・項目は、はじめの状態に戻ります。') : null),
        panel('残るもの', ...(all ? [note('アプリロックの設定、文字認識の部品（オフライン用の保存）、書き出したバックアップのファイル。', 'message')] : list(p.kept))),
        panel('変わること',
          !all && p.balances.length ? [h('p', { className: 'note' }, '口座の残高（今 → リセット後）'), p.balances.map((b) => row(b.name, `${money(b.before)} → ${money(b.after)}`))] : null,
          !all && p.cardUnpaid > 0 ? note(`カードの未払い ${yen(p.cardUnpaid)} は0になります。引き落とし前の分は、後で初期設定ガイドから入れ直せます。`, 'note warn') : null,
          !all && p.loans ? note('ローンの元本残高は、今の値のまま残します。') : null,
          !all && p.schedules ? note('固定費や給料の予定は、今日以降から数え直します。月末の予定は、直近の1回が残ることがあります（「今回は払わない」で消せます）。') : null,
          note('この端末だけを変えます。ほかの端末や同期の置き場の内容は消えません。同期している場合は、この端末の同期を解除します。'),
          note('消した記録は、バックアップを「合わせる」ときや、同期し直したときにも戻しません（戻したい場合は選べます）。')));
    };
    opening.input.addEventListener('change', draw);
    draw();
    body.append(scope === 'all' ? '' : panel('口座の初期残高の扱い', opening.element, about), effects,
      ...confirmation(app, SCOPES[scope].word, scope === 'all' ? '全データを初期化する' : 'この内容でリセットする', async (expected) => {
        if (expected !== app.store.data) throw new Error('控えを書き出した後に内容が変わりました。もう一度バックアップを書き出してください。');
        await disconnectSync(app); // 先に同期を解除して、消した内容が広がらないようにする
        await app.store.reset(scope, { opening: opening.value() ?? 'current', today: today(), expected });
        if (scope === 'all') clearDeviceChoices(app);
        app.month = monthContaining(today(), app.store.data);
        app.keyword = '';
        app.deleted = null;
        close();
        app.go('home');
        app.toast(scope === 'all' ? '全データを初期化しました。' : 'リセットしました。書き出したファイルは大切に保管してください。');
      }));
    return h('div', {}, body, h('div', { className: 'actions' }, button('やめる', close, 'outline', { id: 'reset-cancel' })));
  }, { className: 'full', head: 'settings' });
}

/** 全データの初期化では、この端末の表示の選び方なども戻す（アプリロックは残す） */
function clearDeviceChoices(app) {
  for (const key of Object.keys(localStorage)) if (key.startsWith('zairyaku-') && key !== 'zairyaku-install-note') localStorage.removeItem(key);
  Object.assign(app, { notifyPrefs: null, hidden: [], scope: 'all' });
}

/** 口座1つの初期残高と開始日を入れ直す（記録は消さない） */
export function balanceSheet(app, accountID = null) {
  sheet('口座の残高をやり直す', (close) => {
    const accounts = L.live(app.store.data.accounts).filter((a) => !a.isArchived);
    const account = selectField('口座', accounts.map((a) => [a.id, a.name]), accountID ?? accounts[0]?.id);
    const balance = moneyField('新しい初期残高（円）', null, { negative: true, shown: '新しい初期残高（円）' });
    const day = dateField('新しい開始日', today());
    const result = h('div', { id: 'balance-preview' });
    const current = () => L.find(app.store.data.accounts, account.value());
    const draw = () => {
      const a = current();
      if (!a) { result.replaceChildren(note('口座がありません。')); return; }
      const next = balance.value() == null ? null
        : F.balance(app.store.data, { ...a, openingBalance: balance.value(), openingDay: day.value() }, today());
      const opening_ = (value, since) => (value == null ? '未入力' : `${yen(value)}（${since ? jpDay(since) : '開始日なし'}）`);
      result.replaceChildren(row('初期残高（今）', opening_(a.openingBalance, a.openingDay)), row('初期残高（やり直し後）', opening_(balance.value(), day.value())),
        row('今の残高', money(F.balance(app.store.data, a, today()))), row('やり直した後の残高', money(next), 'large'));
    };
    for (const input of [account.input, balance.input, day.input]) input.addEventListener('input', draw);
    account.input.addEventListener('change', draw);
    draw();
    return h('div', { className: 'stack' },
      note('開始日の朝の残高を入れます。金額を空欄にすると「未入力」に戻ります。記録は消しません（開始日より前の記録は、残高の計算に使いません）。毎日のずれを直すときは「残高を合わせる」を使ってください。', 'message'),
      panel(null, account.element, balance.element, day.element),
      panel('消えるもの', note('ありません。記録は消しません。', 'message')),
      panel('残るもの', note('すべての記録、ほかの口座、カード・固定費などの設定。', 'message')),
      panel('変わること', result, note('同期している場合、この変更はほかの端末にも伝わります。', 'note')),
      ...confirmation(app, 'リセット', 'この残高でやり直す', async (expected) => {
        if (expected !== app.store.data) throw new Error('控えを書き出した後に内容が変わりました。もう一度書き出してください。');
        if (!balance.valid()) throw new Error('金額は整数の数字で入力してください。');
        if (balance.value() != null && !isDay(day.value() ?? '')) throw new Error('開始日を指定してください。');
        const a = current();
        await app.store.saveAccount({ name: a.name, type: a.type, openingBalance: balance.value(), openingDay: day.value(), isArchived: a.isArchived }, a.id);
        close();
        app.render();
        app.toast(`${a.name}の初期残高をやり直しました。`);
      }, false),
      h('div', { className: 'actions' }, button('やめる', close)));
  }, { className: 'full', head: 'accounts' });
}
