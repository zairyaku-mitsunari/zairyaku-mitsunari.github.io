// 項目の記号（保存の欄 iconName は版6にある。Apple の SF Symbols の名前）。Web版は、名前ごとに自作の線画を持つ。
// 項目に記号がなければ大項目の記号を使う。記号は目印で、名前が正。ここにない名前は表示しない（保存はそのまま残す）。
import { find } from './ledger.js';

/** [SF Symbols の名前, 選ぶときの呼び名, 24×24 の線画] */
export const ICONS = [
  ['cart.fill', '買い物かご', 'M3 4h2.5l2 10h10l2-7.5H6.5M9.5 19.5h.01M16.5 19.5h.01'],
  ['house.fill', '家', 'M3 11 12 3.5 21 11M5.5 9.5V20.5H9.7V14.5H14.3V20.5H18.5V9.5'],
  ['bolt.fill', '電気', 'M13 3 5 13.5h6L10 21l9-11.5h-6z'],
  ['shield.fill', '盾（保険）', 'M12 3 4.5 6v5.5c0 4.5 3 8 7.5 9.5 4.5-1.5 7.5-5 7.5-9.5V6z'],
  ['car.fill', '車', 'M4 15v-3.5L6 7h12l2 4.5V15M4 15h16v3H4zM7.5 16.5h.01M16.5 16.5h.01'],
  ['tram.fill', '電車', 'M7 4h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM5 10h14M8 20.5l1.5-3.5M16 20.5 14.5 17'],
  ['figure.2.and.child.holdinghands', '家族', 'M8 5a2 2 0 1 0 .01 0M16 5a2 2 0 1 0 .01 0M5 20v-6a3 3 0 0 1 6 0v6M13 20v-6a3 3 0 0 1 6 0v6'],
  ['cross.case.fill', '医療', 'M4 8h16v11H4zM9 8V5.5h6V8M12 11v5M9.5 13.5h5'],
  ['gamecontroller.fill', '娯楽', 'M7 8h10a4 4 0 0 1 4 4l-1 5a2.5 2.5 0 0 1-4.5 1L14 16h-4l-1.5 2a2.5 2.5 0 0 1-4.5-1l-1-5a4 4 0 0 1 4-4zM8 11v3M6.5 12.5h3M16 12h.01M18 13.5h.01'],
  ['cpu.fill', 'AI・機械', 'M7 7h10v10H7zM10 10h4v4h-4zM9.5 3v4M14.5 3v4M9.5 17v4M14.5 17v4M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4'],
  ['yensign.circle.fill', '円（税金・手数料）', 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM8.5 8l3.5 5 3.5-5M12 13v4.5M9.5 13.5h5M9.5 15.5h5'],
  ['ellipsis.circle.fill', 'その他', 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM8 12h.01M12 12h.01M16 12h.01'],
  ['fork.knife', '食事', 'M7 3v7a2 2 0 0 0 2 2v9M7 3v4M11 3v4M9 3v9M17 3c-2 1.5-3 4-3 7h3v11'],
  ['cup.and.saucer.fill', '飲み物', 'M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 9.5h1.5a2 2 0 0 1 0 4H16M8 4v2M12 4v2'],
  ['bag.fill', '買い物袋', 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2'],
  ['tshirt.fill', '衣服', 'M8 4 4 7l2 3 2-1.5V20h8V8.5L18 10l2-3-4-3c-.5 1.5-2 2.5-4 2.5S8.5 5.5 8 4z'],
  ['heart.fill', 'ハート（美容・健康）', 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z'],
  ['drop.fill', '水道', 'M12 3.5s6 6.2 6 10.5a6 6 0 0 1-12 0c0-4.3 6-10.5 6-10.5z'],
  ['flame.fill', 'ガス', 'M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2.5-4.5C9.5 10 11 8 12 3z'],
  ['wifi', '通信', 'M3 9.5a13 13 0 0 1 18 0M6 13a8.5 8.5 0 0 1 12 0M9 16.5a4 4 0 0 1 6 0M12 19.5h.01'],
  ['iphone', 'スマホ', 'M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zM11 18h2'],
  ['graduationcap.fill', '教育', 'M2.5 9 12 4.5 21.5 9 12 13.5zM6.5 11.5V16c0 1.5 2.5 3 5.5 3s5.5-1.5 5.5-3v-4.5M21.5 9v5'],
  ['book.fill', '本', 'M5 4.5h6.5V20H5zM12.5 4.5H19V20h-6.5z'],
  ['airplane', '飛行機', 'M21 15.5 13.5 12V6.5a1.5 1.5 0 0 0-3 0V12L3 15.5V17l7.5-1.5V19L8.5 20.5V21.5L12 20.5l3.5 1V20.5L13.5 19v-3.5L21 17z'],
  ['briefcase.fill', '仕事・事業', 'M4 8h16v11H4zM9 8V5.5h6V8M4 13h16'],
  ['gift.fill', '贈り物', 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2 0-4-.5-4-2s2-2 4 2c2-4 4-2 4-.5S14 7 12 7z'],
  ['banknote.fill', 'お金（収入）', 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'],
  ['tag.fill', 'タグ', 'M3.5 12 12 3.5h8.5V12L12 20.5zM16.5 7.5h.01'],
];
const BY_NAME = new Map(ICONS.map(([name, label, path]) => [name, { label, path }]));
export const iconLabel = (name) => BY_NAME.get(name)?.label ?? null;
export const iconPath = (name) => BY_NAME.get(name)?.path ?? null;
export const isKnownIcon = (name) => BY_NAME.has(name);

/** 項目の記号の名前（なければ大項目の記号）。表示できる名前だけ。なければ null */
export function iconNameOf(data, id) {
  const own = find(data.categories, id);
  if (!own) return null;
  const parent = own.parentID ? find(data.categories, own.parentID) : null;
  return [own.iconName, parent?.iconName].find((n) => n && BY_NAME.has(n)) ?? null;
}
