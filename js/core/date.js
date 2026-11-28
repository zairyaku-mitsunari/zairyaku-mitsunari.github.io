// 日付は "yyyy-MM-dd"、年月は "yyyy-MM" の文字列（Swift版の保存形式と同じ）。時刻やタイムゾーンを持たない。
const pad = (n, w = 2) => String(n).padStart(w, '0');
export const lastDay = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
export const makeDay = (y, m, d) => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
export const parts = (text) => text.split('-').map(Number);
export function isDay(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = parts(text);
  return m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m);
}
export function today(now = new Date()) { return makeDay(now.getFullYear(), now.getMonth() + 1, now.getDate()); }
const utc = (text) => { const [y, m, d] = parts(text); return Date.UTC(y, m - 1, d); };
export function addDays(text, n) {
  const t = new Date(utc(text) + n * 86400000);
  return makeDay(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
export const weekday = (text) => new Date(utc(text)).getUTCDay(); // 0 = 日曜
export const weekdayName = (text) => '日月火水木金土'[weekday(text)];

export const monthOf = (day) => day.slice(0, 7);
export const makeMonth = (y, m) => `${pad(y, 4)}-${pad(m)}`;
export function addMonths(month, n) {
  const [y, m] = parts(month);
  const index = y * 12 + (m - 1) + n;
  return makeMonth(Math.floor(index / 12), (((index % 12) + 12) % 12) + 1);
}
/** その月の指定日。月に無い日（31日や「月末」の32）は月末。 */
export function monthDay(month, day) {
  const [y, m] = parts(month);
  return makeDay(y, m, Math.min(Math.max(day, 1), lastDay(y, m)));
}
export const monthRange = (month) => ({ start: monthDay(month, 1), end: monthDay(month, 31) });
export const inRange = (day, range) => day >= range.start && day <= range.end;
export const monthTitle = (month) => { const [y, m] = parts(month); return `${y}年${m}月`; };
// 画面に出す日付は日本語で書く（保存の形式とファイル名・CSVは変えない）。日付でない値はそのまま返す。
export const jpDay = (day) => (isDay(day ?? '') ? `${parts(day)[0]}年${parts(day)[1]}月${parts(day)[2]}日` : (day ?? ''));
export const jpShort = (day) => (isDay(day ?? '') ? `${parts(day)[1]}月${parts(day)[2]}日` : (day ?? ''));
export const jpWeek = (day) => `${jpDay(day)}（${weekdayName(day)}）`;
/** 期間。同じ年なら、終わりの年は省く。 */
export const jpRange = (start, end) => (start === end ? jpDay(start) : `${jpDay(start)}〜${start.slice(0, 4) === end.slice(0, 4) ? jpShort(end) : jpDay(end)}`);
/** 以前に保存した文章（軍議・相談）の中の日付を、表示するときだけ直す */
export const jpText = (text) => String(text ?? '').replace(/\d{4}-\d{2}-\d{2}/g, (day) => jpDay(day));
export const shortRange = (r) => `${jpShort(r.start)}〜${jpShort(r.end)}`;
