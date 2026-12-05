// 複数事業の管理。事業の一覧は設定の中（settings.businesses：版6のまま追加した任意の欄）に持ち、
// 事業用の記録に任意の businessID でつなぐ。事業は消さず、使わなくなったら「終了」にする（記録は残る）。
import { Store, LedgerError } from './store.js';
import { isDay } from './date.js';
import { MAXIMUM } from './money.js';

export const businessesOf = (data, { archived = false } = {}) => (data.settings.businesses ?? []).filter((b) => archived || !b.isArchived);
export const businessName = (data, id) => (data.settings.businesses ?? []).find((b) => b.id === id)?.name ?? null;

Object.assign(Store.prototype, {
  /** 事業を追加・変更する（id があれば変更）。investment＝最初にかけた金額（任意）、startDay＝事業を始めた日（任意） */
  saveBusiness({ id = null, name, investment = null, startDay = null }) {
    return this.commit((data) => {
      const list = [...(data.settings.businesses ?? [])];
      const text = String(name ?? '').trim();
      if (!text) throw new LedgerError('事業の名前を入力してください。');
      if (text.length > 40) throw new LedgerError('事業の名前は40文字までです。');
      if (list.some((b) => b.id !== id && b.name === text)) throw new LedgerError('同じ名前の事業がすでにあります。');
      if (investment != null && !(Number.isInteger(investment) && investment >= 0 && investment <= MAXIMUM)) throw new LedgerError('最初にかけた金額は0円以上の整数で入力してください。');
      if (startDay != null && !isDay(startDay)) throw new LedgerError('事業を始めた日の指定が正しくありません。');
      const time = this.now();
      const old = id ? list.find((b) => b.id === id) : null;
      if (id && !old) throw new LedgerError('対象の事業が見つかりません。');
      const value = Object.fromEntries(Object.entries({ ...(old ?? { id: this.uuid(), createdAt: time }), name: text, investment, startDay, updatedAt: time }).filter(([, v]) => v !== null && v !== undefined));
      if (old) list[list.indexOf(old)] = value; else list.push(value);
      data.settings = { ...data.settings, businesses: list, updatedAt: time };
    });
  },

  /** 事業を終了にする／戻す。記録は残る（入力の候補から外れるだけ） */
  archiveBusiness(id, archived) {
    return this.commit((data) => {
      const list = [...(data.settings.businesses ?? [])];
      const old = list.find((b) => b.id === id);
      if (!old) throw new LedgerError('対象の事業が見つかりません。');
      const time = this.now();
      const value = { ...old, updatedAt: time };
      if (archived) value.isArchived = true; else delete value.isArchived;
      list[list.indexOf(old)] = value;
      data.settings = { ...data.settings, businesses: list, updatedAt: time };
    });
  },
});
