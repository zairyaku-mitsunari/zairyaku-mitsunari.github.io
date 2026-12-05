// 連続会話の規則（聞き取り→回答→読み上げ→また聞き取り）。画面と音声の部品から切り離した、確かめやすい部分。
/** 声で会話を終える言葉（短い言葉だけ。質問の途中の「終わり」では終えない） */
export const isStop = (text) => /^(?:もう)?(?:おわり|終わり|おしまい|終了|やめて|やめる|やめ|止めて|ストップ|会話を?(?:終わり|終了|やめ|終え)(?:して|て|る|ます|します|ましょう)?)(?:ください|です|だよ|ね|で|よ)?[。.!！\s]*$/.test(String(text).trim());

/** 続けて無音だったときの扱い。1〜2回までは聞き直し、3回続いたら終える（長く待たない） */
export const SILENCE_LIMIT = 3;
export const afterSilence = (count) => (count >= SILENCE_LIMIT ? 'stop' : 'retry');

/** 会話の状態の表示 */
export const STATES = { listening: '聞いています…', thinking: '考えています…', speaking: '答えています…', idle: '' };
