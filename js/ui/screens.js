// 取引履歴・資産管理・分析・設定
import { businessSheet } from './business.js';
import { h, button, panel, row, note, confirmSheet, screenHead } from './dom.js';
import { openImport } from './import.js';
import { openExport, importBackup, keptCopies } from './backup.js';
import { categoryManager } from './categories.js';
import { paydaySheet } from './payday.js';
import { lockPanel } from './lock.js';
import { syncPanel } from './sync.js';
import { notifyPanel } from './notify.js';
import { devicePanel } from './device.js';
import { csvSheet } from './export.js';
import { resetPanel, choice } from './reset.js';
import { setupGuide, featureSheet } from './setup.js';
import { helpSheet } from './help.js';
import { BASES } from '../core/payroll.js';
import * as L from '../core/ledger.js';
import * as H from '../core/history.js';
import { selectField } from './form.js';
import { entryTable } from './table.js';
import { isWide } from './dashboard.js';
import { SHORTCUTS } from './keys.js';
import * as F from '../core/finance.js';
import { yen } from '../core/money.js';
import { today, monthTitle, shortRange, weekdayName, parts, jpDay, jpShort } from '../core/date.js';

export function periodBar(app) {
  const { data } = app.store;
  const calendar = F.effectiveBasis(data) === 'calendar';
  return h('div', { className: 'panel periodbar' },
    button('‹', () => app.shiftMonth(-1), 'step', { 'aria-label': '前の月' }),
    // 月度の期間は、2行目に分けて出す（途中で折り返さない）
    h('strong', {}, calendar ? monthTitle(app.month) : [`${monthTitle(app.month)}度`, h('small', {}, shortRange(F.periodRange(app.month, data)))]),
    button('›', () => app.shiftMonth(1), 'step', { 'aria-label': '次の月' }), app.scopeSelect());
}

export function entryRow(app, t, onClick = () => app.edit(t), { year = false } = {}) {
  const { data } = app.store;
  const sign = t.kind === 'expense' ? '-' : t.kind === 'income' || t.kind === 'refund' ? '+' : '';
  const detail = [t.storeName, t.accountID || t.cardID ? L.sourceName(data, t) : '', t.memo].filter(Boolean).join('・');
  return h('button', { type: 'button', className: 'entry', onclick: onClick },
    h('span', { className: 'date' }, jpShort(t.day), h('small', {}, year ? `${parts(t.day)[0]}年` : weekdayName(t.day))),
    h('span', { className: 'what' }, h('b', {}, L.entryTitle(data, t), t.kind === 'refund' ? '（返金）' : '', t.receiptID ? ' 📎' : ''), h('small', {}, detail)),
    h('span', { className: `money ${t.kind}` }, sign + yen(t.amount)));
}

// 一度に描く件数の上限（多いときは、条件を絞るよう案内する。合計は全件で計算する）
const SHOWN = 300;

export function historyView(app) {
  const filters = (app.filters ??= { ...H.DEFAULTS });
  const list = h('div', { className: 'entries' });
  const totals = h('p', { className: 'totals' });
  const title = h('summary', {});
  const search = h('input', { type: 'search', placeholder: '検索（店舗名・項目・メモ・金額）', 'aria-label': '検索', value: app.keyword, oninput: () => { app.keyword = search.value; draw(); } });
  function draw() {
    const { data } = app.store;
    const range = H.rangeOf(filters, app.month, F.periodRange(app.month, data));
    const narrowed = H.narrow(data, L.inPeriod(data, range, app.scope), filters);
    const found = H.order(data, L.search(data, narrowed, app.keyword), filters.sort);
    const sum = (kinds) => found.filter((t) => kinds.includes(t.kind)).reduce((s, t) => s + (t.kind === 'refund' ? -t.amount : t.amount), 0);
    // 記録がないことと、合計が0円であることを分ける
    const shown = (kinds) => (found.some((t) => kinds.includes(t.kind)) ? yen(sum(kinds)) : '記録なし');
    totals.textContent = `${found.length}件　収入 ${shown(['income'])}　支出 ${shown(['expense', 'refund'])}`;
    const count = H.changed(filters);
    title.textContent = count ? `絞り込み・並べ替え（${count}件の条件を使用中）` : '絞り込み・並べ替え';
    const year = filters.range !== 'period';
    const shownList = found.slice(0, SHOWN);
    const onSort = (next) => { filters.sort = next; app.render(); };
    list.replaceChildren(...(!found.length ? [note('この条件の記録はありません。')]
      : isWide() ? [entryTable(app, shownList, { sort: filters.sort, year, onSort })] : shownList.map((t) => entryRow(app, t, undefined, { year }))),
      ...(found.length > SHOWN ? [note(`ほか${found.length - SHOWN}件あります。条件を絞ると表示できます（上の合計はすべての件数です）。`)] : []));
  }
  const { data } = app.store;
  const sources = [['', 'すべての口座・カード'], ...L.live(data.accounts).map((a) => [`account:${a.id}`, a.name]), ...L.live(data.cards).map((c) => [`card:${c.id}`, c.name])];
  const choices = [['sort', '並べ替え', Object.entries(H.SORTS)], ['range', '期間', Object.entries(H.RANGES)], ['kind', '種類', Object.entries(H.KINDS)],
    ['category', '項目で絞る', [['', 'すべての項目'], ...H.usedCategories(data)]], ['source', '口座・カードで絞る', sources]];
  const fields = choices.map(([key, label, options]) => {
    if (!options.some(([value]) => value === filters[key])) filters[key] = H.DEFAULTS[key];
    const field = selectField(label, options, filters[key]);
    field.input.value = filters[key];
    field.input.addEventListener('change', () => { filters[key] = field.input.value; app.render(); });
    return field.element;
  });
  const panelOpen = h('details', { className: 'filters', open: !!app.filtersOpen, ontoggle: (e) => { app.filtersOpen = e.target.open; } }, title,
    h('div', { className: 'panel' }, fields,
      h('div', { className: 'actions start' }, button('条件を元に戻す', () => { app.filters = { ...H.DEFAULTS }; app.keyword = ''; app.render(); }, 'outline', { id: 'clear-filters' }))));
  draw();
  const wide = filters.range === 'all' ? h('p', { className: 'note' }, 'すべての期間の記録を表示しています。') : null;
  return h('div', { className: 'screen' }, screenHead('history'), wide ?? periodBar(app), search, panelOpen, totals, h('div', { className: 'panel' }, list));
}

export function settingsView(app) {
  const status = h('p', { className: 'note' }, '保存の状態を確認しています…');
  navigator.storage?.persisted?.().then((kept) => {
    status.textContent = kept ? 'この端末は、データを自動で消さない設定になっています。'
      : '端末の空き容量が不足すると、データが消される可能性があります。こまめにバックアップしてください。';
  });
  const picker = h('input', { type: 'file', accept: '.json,application/json', id: 'import-file', hidden: true,
    onchange: async () => { const file = picker.files[0]; picker.value = ''; if (file) await importBackup(app, await file.text()); } });
  const { data } = app.store;
  const last = localStorage.getItem('zairyaku-last-backup');
  const originals = data.receipts.reduce((n, r) => n + r.files.length, 0);
  const size = h('span', {}, '');
  app.store.persistence.fileSizes().then((list) => { size.textContent = `約${(list.reduce((s, f) => s + f.size, 0) / 1_000_000).toFixed(1)}MB`; }).catch(() => {});
  const unlinked = app.store.unlinkedReceipts();
  return h('div', { className: 'screen' },
    screenHead('settings'),
    panel('はじめての方へ',
      choice('初期設定ガイド', '開始日、現金・銀行・電子マネーの残高、カードの未払い、給料日を順番に設定します。必要な所だけで大丈夫です。', () => setupGuide(app), { id: 'open-setup' }, 'gold'),
      choice('ことばの説明', '未入力・不明金・初期残高・残高を合わせる などの意味です。', () => helpSheet(), { id: 'open-help' }),
      choice('使う機能を選ぶ', '使わないタブ（カード・保険・負債など）を隠します。記録は消えません。', () => featureSheet(app), { id: 'open-features' })),
    panel('家計の設定',
      row('集計期間', BASES[F.effectiveBasis(data)]),
      choice('給料日・締め日と集計期間', '給料の予定と、ひと月の区切り方を決めます。', () => paydaySheet(app), { id: 'open-payday' }),
      choice('項目の管理', '支出・収入の項目を追加・変更します。使わない項目は非表示にできます。', () => categoryManager(app), { id: 'open-categories' }),
      choice('事業の管理', '複数の事業を登録し、事業用の記録に事業を付けて、事業ごとの収支と投資の回収を見ます。', () => businessSheet(app), { id: 'open-businesses' })),
    notifyPanel(app),
    lockPanel(app),
    isWide() ? panel('キーボードの操作', SHORTCUTS.map(([key, text]) => row(key, text)), note('文字を入れている間と、入力の画面を開いている間は働きません。')) : null,
    devicePanel(app),
    screenHead('sync'),
    syncPanel(app),
    panel('バックアップと復元',
      note(app.syncSend ? '自動同期とは別に、バックアップもこまめに書き出してください。同期の置き場と端末の両方に何かあった場合に備えられます。'
        : '記録はこの端末のブラウザの中だけに保存し、外部には送りません。iPhoneとMacの自動同期はまだ接続していません。別の端末へ移すときは、書き出して、相手の端末で「合わせる」を選びます。', 'message'),
      row('最後に書き出した日', last ? jpDay(last) : 'まだありません'), status,
      choice('バックアップを書き出す', '記録とレシートを1つのファイルにします。こまめに行ってください。', () => openExport(app), { id: 'export' }, 'gold'),
      choice('ファイルから取り込む', '書き出したファイルを、今の記録に「合わせる」か「置き換える」かを選んで取り込みます。', () => picker.click()),
      choice('取り込み前の状態に戻す', '最後に取り込む前の内容に戻します。', async () => {
        const old = await app.store.persistence.backup('before-import');
        if (!old) { app.fail('取り込み前の控えはありません。'); return; }
        await importBackup(app, old);
      }),
      choice('端末の控えから戻す', 'この端末に自動で残した控えの一覧から戻します。', () => keptCopies(app), { id: 'kept-copies' }),
      choice('CSV出力', '表計算ソフトで開ける一覧を書き出します（取り込み直しはできません）。', () => csvSheet(app), { id: 'settings-csv' }), picker,
      note('Mac版（Swift）のデータは「~/Library/Application Support/Mitsunari/ledger.json」です。このファイルも取り込めます（レシート画像は含まれません）。')),
    panel('レシート・明細',
      button('レシート・明細を読み取る', () => openImport(app), 'outline', { id: 'settings-import' }),
      h('label', { className: 'check' }, h('input', { type: 'checkbox', id: 'keep-originals', checked: data.settings.keepsReceiptImages,
        onchange: async (e) => { await app.perform(() => app.store.setSetting('keepsReceiptImages', e.target.checked)); app.render(); } }), '原本の画像をアプリ内に保存する'),
      h('p', { className: 'note' }, `保存中の原本 ${originals}件（`, size, '）。個別の削除は、記録の「レシートを表示」から行います。'),
      unlinked.length ? [note(`記録を削除したレシートの原本が${unlinked.length}件残っています。`, 'note warn'),
        button('残っている原本を削除', async () => {
          if (!(await confirmSheet(`原本${unlinked.length}件を削除しますか？`, '削除すると、記録を元に戻しても画像は戻りません。', '原本を削除する'))) return;
          await app.perform(async () => { for (const r of unlinked) await app.store.deleteReceiptFiles(r.id); });
          app.render();
        }, 'danger')] : null,
      note('撮影・取り込んだ画像は写真アプリに保存せず、写真アプリの画像を削除することもありません。')),
    resetPanel(app),
    panel('まだ使えない機能', note('自動同期の接続（置き場の準備は承認後）、生成AIとの会話、アプリを閉じている間の通知（カレンダーへの書き出しで代用）、暗号化されたPDF。', 'message')),
    panel('このアプリについて', note(`財略三成　財務軍略　Web版 ${app.version}`, 'message'), note('財を治め、未来を築く。'),
      note('文字認識：PaddleOCR（Apache-2.0）と ONNX Runtime Web（MIT）を端末内で使用。予備に Tesseract.js（Apache-2.0）。')));
}
