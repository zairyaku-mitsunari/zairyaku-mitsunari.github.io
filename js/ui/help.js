// ことばの説明（初めての人向け）。画面の「？」や設定から開く。
import { h, button, sheet, panel, note } from './dom.js';

export const TERMS = [
  ['empty', '未入力', 'まだ入れていない値です。0円とは違います。残高が未入力の口座は、総資産に含めません。分からないものは、未入力のままで使えます。'],
  ['opening', '初期残高（使い始めの残高）', '使い始める日（開始日）の朝に、実際にあった金額です。最初に1回だけ入れます。ここに記録を足し引きして、今の残高を計算します。'],
  ['reconcile', '残高を合わせる（日々の確認）', '財布や通帳の実際の残高を入れると、帳簿との差を「不明金」として記録します。初期残高は変えません。'],
  ['unknown', '不明金', '実際の残高との差のうち、何に使ったか（どこから入ったか）がまだ分からないお金です。分かったら、記録を開いて正しい項目に直せます。使わなくてもかまいません。'],
  ['transfer', '振替・チャージ', '自分の口座の間でお金を移すことです（銀行から現金を引き出す、電子マネーに入れるなど）。収入や支出には数えません。'],
  ['card', 'カードの支払い', 'カードで払った日に支出として数えます。後の引き落としは、口座の残高が減るだけで、支出には数えません。'],
  ['recurring', '固定費などの予定', '毎月の支払いの予定です。予定は支出に数えません。「支払いを記録」したときに支出になります。'],
  ['refund', '返金', '返金された日の支出を減らします。収入にはしません。'],
  ['scope', '区分（個人・事業）', '個人の支出か、事業の支出かの分け方です。画面の右上で、表示する区分を選べます。'],
  ['hide', '非表示', '入力の候補やタブから外すだけです。記録は消えず、集計にも含みます。'],
];

export function helpSheet(focus = null) {
  sheet('ことばの説明', (close) => {
    const items = TERMS.map(([id, title, text]) => panel(title, note(text, 'message')));
    const target = items[TERMS.findIndex(([id]) => id === focus)];
    if (target) setTimeout(() => target.scrollIntoView(), 60);
    return h('div', { className: 'stack' }, ...items, h('div', { className: 'actions' }, button('閉じる', close, 'gold', { id: 'help-close' })));
  }, { className: 'full', head: 'settings' });
}

/** 「〇〇とは？」の小さなボタン */
export const help = (text, term) => button(text, () => helpSheet(term), 'link help', { 'data-help': term });
