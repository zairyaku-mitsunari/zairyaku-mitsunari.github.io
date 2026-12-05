// 複数ページ（長いレシートを分けて撮った画像）を、1件の文字の並びにつなぐ。
// ページの境目で同じ行が重なって写っているときだけ、完全に一致する行（2行以上）を取り除く。推測では取り除かない。
const meaningful = (x) => (x.match(/[0-9A-Za-z぀-ヿ㐀-鿿]/g) ?? []).length >= 3;
const norm = (line) => String(line).replace(/[\s　]+/g, '').trim();

/** pages：[[行, …], …]（上のページから順）。戻り値 { lines, removed: 取り除いた行数, joins: 境目ごとの取り除いた行数 } */
export function joinPages(pages, { minOverlap = 2, maxOverlap = 12 } = {}) {
  const lines = [];
  const joins = [];
  for (const [index, page] of pages.entries()) {
    const own = page.filter((l) => norm(l));
    if (!index) { lines.push(...own); continue; }
    const tail = lines.map(norm);
    let overlap = 0;
    for (let k = Math.min(maxOverlap, own.length, tail.length); k >= minOverlap; k--) {
      const a = tail.slice(-k), b = own.slice(0, k).map(norm);
      // 短すぎる行（記号や1文字）だけの一致は、重なりとみなさない
      if (a.every((x, i) => x === b[i]) && b.filter(meaningful).length >= Math.ceil(k / 2)) { overlap = k; break; }
    }
    joins.push(overlap);
    lines.push(...own.slice(overlap));
  }
  return { lines, removed: joins.reduce((a, b) => a + b, 0), joins };
}
