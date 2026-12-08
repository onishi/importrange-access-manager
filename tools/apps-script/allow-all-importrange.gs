/**
 * 開いているスプレッドシートの IMPORTRANGE をすべて探し、参照元ごとにアクセスを許可します。
 * 参照元 ID の入力は不要です。
 *
 * 注意: Google が公開していない内部エンドポイントを使う検証用スクリプトです。予告なく動かなくなる可能性があります。
 * 許可は参照している範囲に限られません。このスプレッドシートの編集者は、参照元の他の範囲も読み込めるようになります。
 */
function allowAllImportrange() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const destId = ss.getId();
  const ids = new Set();
  const unresolved = [];

  const cells = ss.createTextFinder('IMPORTRANGE').matchFormulaText(true).matchCase(false).findAll();
  for (const cell of cells) {
    const formula = cell.getFormula();
    const re = /IMPORTRANGE\s*\(\s*("(?:[^"]|"")*"|[^,;)]+)/gi;
    let m;
    while ((m = re.exec(formula))) {
      const arg = m[1].trim();
      const id = extractId_(resolveArg_(ss, cell, arg));
      if (id && id !== destId) ids.add(id);
      else if (!id) unresolved.push(`${cell.getSheet().getName()}!${cell.getA1Notation()}  ${arg}`);
    }
  }

  console.log(`IMPORTRANGE のセル: ${cells.length} / 参照元: ${ids.size}`);
  if (unresolved.length) console.log('参照元を特定できなかったもの（手動で許可してください）:\n' + unresolved.join('\n'));

  const token = ScriptApp.getOAuthToken();
  let ok = 0;
  for (const id of ids) {
    const url = `https://docs.google.com/spreadsheets/d/${destId}/externaldata/addimportrangepermissions?donorDocId=${id}`;
    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      headers: { Authorization: `Bearer ${token}` },
      muteHttpExceptions: true,
    });
    const code = res.getResponseCode();
    if (code >= 200 && code < 300) ok++;
    console.log(id, code, res.getContentText().slice(0, 300));
  }

  const summary = `完了: ${ids.size} 件中 ${ok} 件成功。スプレッドシートを再読み込みしてください。`;
  console.log(summary);
  ss.toast(summary, 'IMPORTRANGE', 10);
}

/** IMPORTRANGE の第 1 引数を文字列にする（文字列・セル参照・名前付き範囲）。 */
function resolveArg_(ss, cell, arg) {
  if (arg.startsWith('"')) return arg.slice(1, -1).replace(/""/g, '"');
  const ref = arg.replace(/\$/g, '');
  try {
    if (ref.includes('!')) return String(ss.getRange(ref).getValue());
    if (/^[A-Z]{1,3}\d+$/i.test(ref)) return String(cell.getSheet().getRange(ref).getValue());
    const named = ss.getRangeByName(ref);
    return named ? String(named.getValue()) : '';
  } catch (e) {
    return '';
  }
}

/** URL または ID からスプレッドシート ID を取り出す。 */
function extractId_(value) {
  const v = String(value).trim();
  const m = /\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/.exec(v);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{25,100}$/.test(v) ? v : null;
}
