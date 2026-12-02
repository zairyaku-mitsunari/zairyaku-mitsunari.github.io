// 項目の色（保存の欄 colorValue は版6にある。0xRRGGBB の整数）。色は目印で、名前が正。項目に色がなければ大項目の色を使う。
import { find } from './ledger.js';

/** 選べる色（暗い地でも見分けやすい中間の明るさ） */
export const PALETTE = [
  ['赤', 0xE0524B], ['橙', 0xE8893A], ['黄', 0xE0BC66], ['黄緑', 0x9CCB4A], ['緑', 0x4CB87A], ['青緑', 0x3FB5B0],
  ['水色', 0x5BB6E8], ['青', 0x5A82E0], ['紫', 0x9C7BE0], ['桃', 0xE07BB0], ['茶', 0xB48862], ['灰', 0xA0AAAE],
];

export const css = (value) => (Number.isInteger(value) && value >= 0 && value <= 0xFFFFFF ? `#${value.toString(16).padStart(6, '0')}` : null);

/** 項目の色（なければ大項目の色）。なければ null */
export function colorOf(data, id) {
  const own = find(data.categories, id);
  if (!own) return null;
  const parent = own.parentID ? find(data.categories, own.parentID) : null;
  return css(own.colorValue) ?? css(parent?.colorValue) ?? null;
}
