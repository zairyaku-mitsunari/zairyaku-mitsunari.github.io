// リセットで取り除いた記録を、この端末に「戻さない」ための規則（合わせる・同期で使う）。
import { LISTS } from './merge.js';
import { mark } from './sync/merge3.js';

/** この端末だけに置く覚え書き：{ ids: 取り除いた記録の番号, held: { 番号: リセットで直した内容の印 }, settings: 設定の印 } */
export const GUARD = 'reset-guard';

export function joinGuard(old, added) {
  return { ids: [...new Set([...(old?.ids ?? []), ...added.ids])], held: { ...(old?.held ?? {}), ...added.held }, settings: added.settings ?? old?.settings ?? null };
}

/**
 * 取り込む相手の内容から、この端末でリセットした分を除く。
 * restore(合わせた結果) は、置き場へ送る内容を作る：除いた分は置き場の内容のまま残し、リセットで直しただけの値は置き場の値を変えない。
 * holds が false（ファイルを合わせるとき）は、除くのは取り除いた記録だけ。
 */
export function protect(remote, local, guard, { holds = true } = {}) {
  if (!guard) return { incoming: remote, restore: (applied) => applied, blocked: [] };
  const removed = new Set(guard.ids);
  const held = holds ? guard.held ?? {} : {};
  const incoming = { ...remote };
  const blocked = [];
  const skipped = {};
  const present = new Set(local.transactions.map((t) => t.id));
  const gone = (id) => id && removed.has(id) && !present.has(id);
  for (const key of LISTS) {
    const mine = new Map(local[key].map((x) => [x.id, x]));
    skipped[key] = [];
    incoming[key] = remote[key].filter((x) => {
      const own = mine.get(x.id);
      if (!own && (removed.has(x.id) || gone(x.refundOfID) || ((key === 'recurringPayments' || key === 'incomeReceipts') && gone(x.entryID)))) {
        skipped[key].push(x);
        if (x.deletedAt == null) blocked.push({ list: key, id: x.id });
        return false;
      }
      return !(own && held[x.id] === mark(own));
    });
  }
  const holdsSettings = holds && guard.settings && guard.settings === mark(local.settings);
  if (holdsSettings) incoming.settings = local.settings;
  const restore = (applied) => {
    const upload = { ...applied };
    for (const key of LISTS) {
      const theirs = new Map(remote[key].map((x) => [x.id, x]));
      const have = new Set(applied[key].map((x) => x.id));
      upload[key] = [...applied[key].map((x) => (held[x.id] === mark(x) && theirs.has(x.id) ? theirs.get(x.id) : x)), ...skipped[key].filter((x) => !have.has(x.id))];
    }
    if (holds && guard.settings && guard.settings === mark(applied.settings)) upload.settings = remote.settings;
    return upload;
  };
  return { incoming, restore, blocked };
}
