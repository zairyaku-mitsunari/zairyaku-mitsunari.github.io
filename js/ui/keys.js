// キーボードの操作（MacBook）。文字を入れている間と、入力の画面を開いている間は働かない。
// Command などを押した組み合わせは、ブラウザとアプリの操作に残す。
export const SHORTCUTS = [['N', '収支を登録する'], ['/', '取引履歴で検索する'], ['1〜5', 'ホーム・資産管理・取引履歴・分析・設定を開く'], ['←  →', '前の月・次の月（ホーム・履歴・分析）']];
const ROUTES = ['home', 'assets', 'history', 'analysis', 'settings'];

export function startKeys(app, openEditor) {
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
    if (document.querySelector('dialog[open]')) return;
    if (event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
    const key = event.key;
    if (key === 'n' || key === 'N') openEditor(app);
    else if (key === '/') { app.go('history'); document.querySelector('main input[type=search]')?.focus(); }
    else if (/^[1-5]$/.test(key)) app.go(ROUTES[Number(key) - 1]);
    else if ((key === 'ArrowLeft' || key === 'ArrowRight') && ['home', 'history', 'analysis'].includes(app.route)) app.shiftMonth(key === 'ArrowLeft' ? -1 : 1);
    else return;
    event.preventDefault();
  });
}
