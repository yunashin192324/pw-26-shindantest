/**
 * Internal Portal & CMS - Ultra Optimized Core
 */

const CONFIG = {
  SHEET_MAIN: 'シート1',
  SHEET_ADMIN: '管理マスタ',
  SHEET_NEWS: 'ニュース',
  SHEET_BACKUP: 'バックアップ', 
  SHEET_AGT: 'AGTマスタ', 
  SHEET_IMAGES: '画像DB', 
  SHEET_ORDER: '表示順',
  SHEET_ALIAS: 'エリア読み替え',
  CACHE_TIME: 3600 
};

// ★スキーマの末尾に point と promo を追加
const SCHEMA_MAP = [
  "area", "country", "city", "cat", "title", "notice", "co", "area_f", "deliv", "loc", "child", "comp",
  "c_sum", "c_fit", "c_ben", "c_fee", "c_pay", "c_chg", "alb", "opt", "docs", "attn", "bouquet",
  "p_av", "p_bk", "p_op", "p_fn", "p_ch", "p_cx", "p_rem",
  "m_sum", "m_pln", "m_dst", "m_opt",
  "w_det", "w_imp", "w_ins", "w_fit", "w_abd", "w_ret", "w_ga", "w_flw",
  "sch", "url", "qa", "raw_backup", "rowId", "agt_code", "sheet_embed",
  "md_feature", "md_img_url", "md_plan_resort", "md_plan_party", "md_hp", "md_salon", "md_c_name", "md_c_agt", "md_c_city", "md_c_ivr",
  "md_pay_dest", "md_pay_his", "md_pay_agt", "md_gallery", "season_year", "season_type", "is_draft", "updated_at", "tags", "product_url", "point", "promo"
];

// ==========================================
// ★ JSONの読み込み(制御文字が混入した行でも読めるようにする)
//   旧xlsxのセル内改行(_x000b_)がスプレッドシート取り込み時に制御文字へ戻るケースへの対策
// ==========================================
function sanitizeJsonString_(str) {
  return String(str)
    .replace(/\r\n/g, '\\n')
    .replace(/[\r\n\u000b]/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/[\u0000-\u001F\u007F]/g, '');
}

function parseJsonSafe_(jsonStr) {
  try { return JSON.parse(jsonStr); } catch (e) {
    try { return JSON.parse(sanitizeJsonString_(jsonStr)); } catch (e2) { return null; }
  }
}

// ==========================================
// ★ 超速キャッシュ管理
// ==========================================
// キャッシュの世代番号。プラン(初期データ・検索)とニュースで分けて、片方の保存でもう片方のキャッシュが消えないようにする
const CACHE_VER_KEYS = { PLAN: 'DATA_CACHE_VER', NEWS: 'NEWS_CACHE_VER' };
function getCacheVer_(kind) {
  const key = CACHE_VER_KEYS[kind || 'PLAN'];
  const cache = CacheService.getScriptCache();
  let ver = cache.get(key);
  if (!ver) {
    ver = new Date().getTime().toString();
    cache.put(key, ver, 21600); 
  }
  return ver;
}

function bumpCache_(kind) {
  CacheService.getScriptCache().put(CACHE_VER_KEYS[kind || 'PLAN'], new Date().getTime().toString(), 21600);
}

// ★高速化: 分割キャッシュは putAll / getAll で1回の呼び出しにまとめて読み書きする。
//   1エントリ上限(100KB)に対し、日本語(UTF-8で最大3バイト)でも収まるよう30,000文字ずつ分割。
const LARGE_CACHE_CHUNK = 30000;
const LARGE_CACHE_MAX_CHARS = 8000000;

function putLargeCache_(key, dataObj) {
  try {
    const cache = CacheService.getScriptCache();
    const jsonStr = JSON.stringify(dataObj);
    if (jsonStr.length > LARGE_CACHE_MAX_CHARS) return;
    const chunksCount = Math.ceil(jsonStr.length / LARGE_CACHE_CHUNK);
    const entries = {};
    for (let i = 0; i < chunksCount; i++) {
      entries[`${key}_${i}`] = jsonStr.substring(i * LARGE_CACHE_CHUNK, (i + 1) * LARGE_CACHE_CHUNK);
    }
    cache.putAll(entries, 21600);
    // 本体が全部書けてから目印を置く(途中失敗時に壊れたキャッシュを読まないため)
    cache.put(key, JSON.stringify({ count: chunksCount }), 21600);
  } catch(e) {}
}

function getLargeCache_(key) {
  try {
    const cache = CacheService.getScriptCache();
    const metaStr = cache.get(key);
    if (!metaStr) return null;
    const meta = JSON.parse(metaStr);
    const keys = [];
    for (let i = 0; i < meta.count; i++) keys.push(`${key}_${i}`);
    const got = cache.getAll(keys);
    let jsonStr = "";
    for (let i = 0; i < keys.length; i++) {
      const chunk = got[keys[i]];
      if (chunk == null) return null;
      jsonStr += chunk;
    }
    return JSON.parse(jsonStr);
  } catch (e) { return null; }
}
// ==========================================

function doGet(e) {
  const template = HtmlService.createTemplateFromFile('Index');
  template.initialPlanId = (e && e.parameter && e.parameter.id) ? e.parameter.id : '';
  template.initialNewsId = (e && e.parameter && e.parameter.news) ? e.parameter.news : '';
  template.scriptUrl = ScriptApp.getService().getUrl(); 
  return template.evaluate().setTitle('ニュース＆商説').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function checkAdmin_(email) {
  const cache = CacheService.getScriptCache();
  const cacheKey = `ADMIN_${email}`;
  const cached = cache.get(cacheKey);
  if (cached !== null) return cached === 'true';

  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_ADMIN);
    if (!sheet || sheet.getLastRow() < 2) return false;
    const admins = new Set( sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues().flat().filter(Boolean).map(e => String(e).trim().toLowerCase()) );
    const isAdmin = admins.has(email);
    cache.put(cacheKey, String(isAdmin), 300);   // 管理者から外した時に早く反映されるよう5分
    return isAdmin;
  } catch (e) { return false; }
}

// 一括処理の間はバックアップをためておき、最後に1回で書き込む(1行ずつ書くとAPI呼び出しが数百回になり遅い・時間切れになる)
let BACKUP_BUF_ = null;
function beginBackupBatch_() { if (!BACKUP_BUF_) BACKUP_BUF_ = []; }
function flushBackups_() {
  const buf = BACKUP_BUF_; BACKUP_BUF_ = null;
  if (!buf || !buf.length) return;
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(CONFIG.SHEET_BACKUP);
    if (!sheet) { sheet = ss.insertSheet(CONFIG.SHEET_BACKUP); sheet.appendRow(["タイムスタンプ", "ユーザー", "アクション", "対象行", "データ..."]); }
    const width = Math.max.apply(null, buf.map(r => r.length));
    const rows = buf.map(r => r.concat(new Array(width - r.length).fill('')));
    if (sheet.getMaxColumns() < width) sheet.insertColumnsAfter(sheet.getMaxColumns(), width - sheet.getMaxColumns());
    const next = sheet.getLastRow() + 1;
    if (next + rows.length - 1 > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), next + rows.length - 1 - sheet.getMaxRows());
    const range = sheet.getRange(next, 1, rows.length, width);
    range.setNumberFormat('@');
    range.setValues(rows);
  } catch (e) { noteBackupFailure_(e); }
}

// バックアップが書けなかった時(シートの容量オーバーなど)。保存自体は止めずに、管理者の画面に警告を出す
function noteBackupFailure_(e) {
  try {
    console.log('backup failed: ' + (e && e.message));
    CacheService.getScriptCache().put('BACKUP_FAIL', JSON.stringify({ at: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy/MM/dd HH:mm"), msg: String(e && e.message || e).slice(0, 200) }), 21600);
  } catch (x) {}
}

function backupData_(action, targetRow, dataArray) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(CONFIG.SHEET_BACKUP);
    if (!sheet) {
      sheet = ss.insertSheet(CONFIG.SHEET_BACKUP);
      sheet.appendRow(["タイムスタンプ", "ユーザー", "アクション", "対象行", "データ..."]);
    }
    const user = Session.getActiveUser().getEmail();
    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy/MM/dd HH:mm:ss");
    // appendRow だと「=」で始まる値が数式として入るので、文字列書式で書き込む
    const row = [timestamp, user, action, String(targetRow)].concat((dataArray || []).map(v => (v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy/MM/dd HH:mm:ss") : (v == null ? '' : String(v)))));
    if (BACKUP_BUF_) { BACKUP_BUF_.push(row); return; }
    if (sheet.getMaxColumns() < row.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), row.length - sheet.getMaxColumns());
    const next = sheet.getLastRow() + 1;
    if (next > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), next - sheet.getMaxRows());
    const range = sheet.getRange(next, 1, 1, row.length);
    range.setNumberFormat('@');
    range.setValues([row]);
  } catch(e) { noteBackupFailure_(e); } 
}

function updatePresence() {
  const userEmail = Session.getActiveUser().getEmail().toLowerCase();
  if (!checkAdmin_(userEmail)) return []; 

  const cache = CacheService.getScriptCache();
  const CACHE_KEY = 'ACTIVE_ADMINS';
  let activeAdmins = {};
  
  {
    try {
      const cachedData = cache.get(CACHE_KEY);
      if (cachedData) {
        activeAdmins = JSON.parse(cachedData);
      }
      
      const now = new Date().getTime();
      activeAdmins[userEmail] = now;
      
      for (let email in activeAdmins) {
        if (now - activeAdmins[email] > 30000) {
          delete activeAdmins[email];
        }
      }
      
      cache.put(CACHE_KEY, JSON.stringify(activeAdmins), 60); 
    } catch(e) {
    }
  }
  return Object.keys(activeAdmins);
}

function getInitialDataLight() {
  try {
    const userEmail = Session.getActiveUser().getEmail().toLowerCase() || "unknown";
    const isAdmin = checkAdmin_(userEmail);
    // 一度だけの自動修正(フォルダ移動・統合など)は、管理者がポータルを開いた時だけ行う(閲覧者のアクセスでは書き換えない)
    if (isAdmin) runOneTimeFixes_();
    
    const cacheVer = getCacheVer_();
    const cacheKey = isAdmin ? `INIT_LIGHT_ADMIN_${cacheVer}` : `INIT_LIGHT_USER_${cacheVer}`;
    const cachedData = getLargeCache_(cacheKey);
    const backupFail = isAdmin ? CacheService.getScriptCache().get('BACKUP_FAIL') : null;
    if (cachedData) {
      cachedData.userEmail = userEmail;
      cachedData.treeOrder = getTreeOrder_();
      cachedData.backupFail = backupFail;
      return cachedData;
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(CONFIG.SHEET_MAIN);
    
    let areaMaster = [];
    let contactInfo = "";
    try {
      let adminSheet = ss.getSheetByName(CONFIG.SHEET_ADMIN);
      if (!adminSheet) {
        adminSheet = ss.insertSheet(CONFIG.SHEET_ADMIN);
        adminSheet.appendRow(['管理者メールアドレス', '', 'エリアマスタ（ここから下に記載）', '', '問い合わせ先（E2セルに記載）']);
        adminSheet.setColumnWidth(1, 200); adminSheet.setColumnWidth(3, 200); adminSheet.setColumnWidth(5, 400);
      }
      const lastRow = adminSheet.getLastRow();
      if (lastRow >= 2) {
        const cValues = adminSheet.getRange(2, 3, lastRow - 1, 1).getValues();
        areaMaster = [...new Set(cValues.flat().filter(String))];
      }
      contactInfo = String(adminSheet.getRange(2, 5).getValue() || "");
    } catch(e) {}

    if (!contactInfo) {
      contactInfo = `▽お問い合わせ先はコチラ▽
関東業務チーム（企画・手配・WEB）　TEL：050-1748-5146
・企画関連　メール：t-avantikikaku@his-world.com
・手配関連　メール：tw-avanti@his-world.com
・沖縄旅行企画関連　メール：tk-avanti@his-world.com　
・WEB関連　メール：t-avantiweb@his-world.com

関西企画 o-avanti@his-world.com
中部企画 n-avanti@his-world.com`;
    }

    let agtMaster = {};
    try {
      let agtSheet = ss.getSheetByName(CONFIG.SHEET_AGT);
      if (!agtSheet) {
        agtSheet = ss.insertSheet(CONFIG.SHEET_AGT);
        agtSheet.appendRow(['AGTコード', '正式会社名', '電話番号', 'メールアドレス', 'WEBサイトURL', '営業時間/定休日', '空き状況確認', '予約方法', 'OP追加時', 'ファイナル', '変更', 'CXL', '備考', '衣裳概要', '衣裳合わせ', '早期特典', '衣裳持込', '差額収受先', 'お着換え', 'アルバム概要', 'オプション概要', '予約後お渡しする書類', '注意事項', 'ブーケについて']);
        agtSheet.setColumnWidth(1, 100); agtSheet.setColumnWidth(2, 200); agtSheet.setColumnWidth(5, 250);
      } else if (agtSheet.getLastRow() > 1) {
        const agtData = agtSheet.getDataRange().getValues().slice(1);
        agtData.forEach(row => {
          const code = String(row[0] || "").trim();
          if (code) {
            agtMaster[code] = {
              name: String(row[1] || ""),
              phone: String(row[2] || ""),
              email: String(row[3] || ""),
              web: String(row[4] || ""),
              hours: String(row[5] || ""),
              p_av: String(row[6] || ""),
              p_bk: String(row[7] || ""),
              p_op: String(row[8] || ""),
              p_fn: String(row[9] || ""),
              p_ch: String(row[10] || ""),
              p_cx: String(row[11] || ""),
              p_rem: String(row[12] || ""),
              c_sum: String(row[13] || ""),
              c_fit: String(row[14] || ""),
              c_ben: String(row[15] || ""),
              c_fee: String(row[16] || ""),
              c_pay: String(row[17] || ""),
              c_chg: String(row[18] || ""),
              alb: String(row[19] || ""),
              opt: String(row[20] || ""),
              docs: String(row[21] || ""),
              attn: String(row[22] || ""),
              bouquet: String(row[23] || "")
            };
          }
        });
      }
    } catch(e) { console.log("AGT Master Load Error"); }

    const baseStructure = {
      "キャンペーン": {}, "フォト": {}, "ウェディング": {}, 
      "お役立ち情報": { "手配関連": [], "書類関連": [], "教育・研修": [], "その他": [] },
      "その他": { "お披露目パーティー": [], "前撮り": [], "リング": [], "アルバム": [], "画像加工": [], "ブーケ": [], "ペーパーアイテム": [], "MY DRESS STYLE": [] }
    };

    if (!sheet || sheet.getLastRow() < 2) return { status: "success", structure: baseStructure, isAdmin, userEmail, agtMaster, areaMaster, contactInfo, treeOrder: getTreeOrder_() };

    const data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 11).getValues();
    
    const structure = data.reduce((acc, row, idx) => {
      let [a, ctry, cty, c, t, sy, st, isDraft, updatedAt, tags, productUrl] = row.map(v => String(v || "").trim());
      if (!a && !ctry && !cty && !c && !t) return acc;
      // 昔の形式(本文がK列以前から始まる行)は、本文の切れ端を一覧の項目として送らない
      const jsonAt = [8, 10].find(i => String(row[i] || '').trim().startsWith('{'));
      if (jsonAt === 8) { updatedAt = ''; tags = ''; productUrl = ''; }
      if (jsonAt === 10) productUrl = '';
      // 昔の形式で本文がF列/H列から始まる行は、H列が本文の一部なので公開設定は本文側から読む
      if (sy.startsWith("{") || isDraft.startsWith("{")) {
        try {
          const rec = readPlanRow_(sheet, sheet.getLastColumn(), idx + 2);
          isDraft = String(rec.is_draft || '') === 'true' ? 'true' : 'false';
          updatedAt = ''; tags = String(rec.tags || ''); productUrl = String(rec.product_url || '');
        } catch (e) { isDraft = 'true'; }   // 読めない行は閲覧者には出さない
      }

      if (isDraft === "true" && !isAdmin) return acc;
      if (sy.startsWith("{") || sy.length > 10) { sy = ""; st = ""; }

      let cat = c || "未分類";
      if (cat === "フォトウェディング") cat = "フォト"; 

      const area = a;
      const country = ctry;
      const city = cty;
      let title = t || "名称未設定";
      
      if (isDraft === "true" && isAdmin) title = "🔒[非公開] " + title;

      acc[cat] = acc[cat] ?? {};
      
      const itemObj = { id: idx + 2, title, cat, sy, st, updatedAt, tags, productUrl, fullText: "", p_av: "", p_bk: "", agt_code: "", is_draft: isDraft };

      if (cat === "その他" || cat === "キャンペーン" || cat === "お役立ち情報") {
        const sub = area || "未分類";
        if (!Array.isArray(acc[cat][sub])) acc[cat][sub] = [];
        acc[cat][sub].push(itemObj);
      } else {
        const path = [area || '（エリア未設定）'];
        if (country) path.push(country);
        if (city) path.push(city);

        let current = acc[cat];
        for (let i = 0; i < path.length; i++) {
          const node = path[i];
          if (i === path.length - 1) {
            if (current[node] && !Array.isArray(current[node])) {
              current[node][" 共通プラン"] = current[node][" 共通プラン"] || [];
              current[node][" 共通プラン"].push(itemObj);
            } else {
              current[node] = current[node] || [];
              current[node].push(itemObj);
            }
          } else {
            if (current[node] && Array.isArray(current[node])) {
              const existingItems = current[node];
              current[node] = { " 共通プラン": existingItems };
            }
            current[node] = current[node] || {};
            current = current[node];
          }
        }
      }
      return acc;
    }, baseStructure);

    const result = { status: "success", structure, isAdmin, userEmail, agtMaster, areaMaster, contactInfo };
    putLargeCache_(cacheKey, result);
    result.treeOrder = getTreeOrder_();
    result.backupFail = backupFail;
    return result;
  } catch (e) {
    return { status: "error", message: `Init Error: ${e.message}` };
  }
}

// ★高速化: 検索用テキストからHTMLタグ・URL・連続空白・検索に不要な項目を除いて軽量化する
//   (全プラン分をキャッシュし、閲覧者のブラウザへ毎回送るデータのため)
const SEARCH_SKIP_KEYS = { rowId: 1, status: 1, is_draft: 1, updated_at: 1, co: 1, md_gallery: 1, md_img_url: 1,
  sheet_embed: 1, promo: 1, season_type: 1, season_year: 1, raw_backup: 1 };

function buildSearchText_(record) {
  return Object.keys(record)
    .filter(k => !SEARCH_SKIP_KEYS[k] && record[k] !== '' && record[k] != null)
    .map(k => String(record[k]))
    .join(' ')
    .replace(/<[^>]*>?/gm, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

// 検索用インデックス(全プランの本文を軽量化したテキスト)。サーバー側のキャッシュにだけ置き、ブラウザへは送らない。
// 保存直後など複数人が同時に作り直さないよう、ロックを取ってから作る。
function getSearchIndex_(isAdmin) {
  const cacheKey = (isAdmin ? 'HEAVY2_ADMIN_' : 'HEAVY2_USER_') + getCacheVer_();
  const cached = getLargeCache_(cacheKey);
  if (cached) return cached;
  // 保存処理(ScriptLock)を待たせないよう、別のロックを使う
  const lock = LockService.getDocumentLock() || LockService.getScriptLock();
  const locked = lock.tryLock(25000);
  try {
    const again = getLargeCache_(cacheKey);
    if (again) return again;

    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
    if (!sheet || sheet.getLastRow() < 2) return { status: "success", heavyData: {} };
    const data = sheet.getDataRange().getValues().slice(1);
    const heavyData = {};
    const now = new Date();
    const filled = v => { const t = String(v || "").trim(); return (t && t !== '<p><br></p>') ? '1' : ''; };

    data.forEach((row, idx) => {
      if (String(row[7] || "").trim() === "true" && !isAdmin) return;
      const checkChunk = (chunkIdx) => {
        const col = String(row[chunkIdx] || "").trim();
        return col.startsWith("{") ? parseJsonSafe_(row.slice(chunkIdx).join("")) : null;
      };
      let record = null;
      for (const start of JSON_STARTS) { record = checkChunk(start); if (record) { overlayMeta_(record, row, start); break; } }
      if (!record) {
        record = SCHEMA_MAP.reduce((acc, key, i) => {
          if (key && row[i] !== undefined) acc[key] = row[i];
          return acc;
        }, {});
      }
      if (!isAdmin && String(record.is_draft || '') === 'true') return;
      heavyData[idx + 2] = {
        fullText: buildSearchText_(record),
        p_av: filled(record.p_av),
        p_bk: filled(record.p_bk),
        agt_code: String(record.agt_code || "").trim()
      };
      if (isAdmin) {
        const st = staleInfo_(record, row, now);
        if (st) heavyData[idx + 2].stale = st;
      }
    });

    const result = { status: "success", heavyData: heavyData };
    putLargeCache_(cacheKey, result);
    return result;
  } finally {
    if (locked) lock.releaseLock();
  }
}

// 旧方式(全文をブラウザへ送る)。互換のため残すが、画面からは使わない
function getHeavyDataForSearch() {
  try {
    if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase() || "unknown")) throw new Error("Unauthorized.");
    return getSearchIndex_(checkAdmin_(Session.getActiveUser().getEmail().toLowerCase() || "unknown"));
  } catch (e) {
    return { status: "error", message: `Heavy Data Error: ${e.message}` };
  }
}

// ★サーバー側検索: 本文まで含めて一致したプランの行番号だけを返す(スペース区切りはAND)
function searchPlans(keyword) {
  try {
    const kw = String(keyword || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 100);
    if (!kw) return { status: "success", ids: [] };
    const isAdmin = checkAdmin_(Session.getActiveUser().getEmail().toLowerCase() || "unknown");
    const cache = CacheService.getScriptCache();
    const digest = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, kw, Utilities.Charset.UTF_8));
    const resultKey = `SRCH_${isAdmin ? 'A' : 'U'}_${getCacheVer_()}_${digest}`;
    const hit = cache.get(resultKey);
    if (hit) return { status: "success", ids: JSON.parse(hit) };

    const terms = kw.split(' ');
    const heavy = getSearchIndex_(isAdmin).heavyData || {};
    const ids = Object.keys(heavy)
      .filter(id => { const t = heavy[id].fullText || ''; return terms.every(w => t.indexOf(w) !== -1); })
      .map(Number);
    const json = JSON.stringify(ids);
    if (json.length < 90000) cache.put(resultKey, json, 21600);
    return { status: "success", ids: ids };
  } catch (e) {
    return { status: "error", message: e.message };
  }
}

// ★裏で検索の準備だけしておく(ブラウザへは何も送らない)
function warmSearchIndex() {
  try {
    const isAdmin = checkAdmin_(Session.getActiveUser().getEmail().toLowerCase() || "unknown");
    try { pruneBackups_(); } catch (e) { console.log('pruneBackups_: ' + e.message); }
    const cache = CacheService.getScriptCache();
    const targets = isAdmin ? [true, false] : [false];
    let warm = true;
    targets.forEach(adm => {
      const key = (adm ? 'HEAVY2_ADMIN_' : 'HEAVY2_USER_') + getCacheVer_();
      if (cache.get(key)) return;
      warm = false;
      getSearchIndex_(adm);
    });
    return { status: "success", warm: warm };
  } catch (e) {
    return { status: "error", message: e.message };
  }
}

// ★データ不備チェック用: 入力の有無とAGTコードだけ(本文は送らない)
function getLinterFlags() {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const heavy = getSearchIndex_(true).heavyData || {};
  const out = {};
  Object.keys(heavy).forEach(id => { out[id] = { p_av: heavy[id].p_av, p_bk: heavy[id].p_bk, agt_code: heavy[id].agt_code }; });
  return { status: "success", flags: out };
}

function readPlanRow_(sheet, maxCols, rowNum, preRead) {
  const rowData = preRead || sheet.getRange(rowNum, 1, 1, maxCols).getValues()[0];
  const checkChunk = (idx) => {
    const col = String(rowData[idx] || "").trim();
    if (col.startsWith("{")) {
      const record = parseJsonSafe_(rowData.slice(idx).join(""));
      if (record) {
        record.status = "success";
        record.rowId = rowNum;
        return record;
      }
    }
    return null;
  };
  let record = null;
  for (const start of JSON_STARTS) { record = checkChunk(start); if (record) { overlayMeta_(record, rowData, start); break; } }
  if (!record) {
    record = SCHEMA_MAP.reduce((acc, key, i) => {
      if (key && key !== 'rowId' && rowData[i] !== undefined) acc[key] = rowData[i];
      return acc;
    }, { status: "success", rowId: rowNum });
  }
  return record;
}

// 本文(JSON)が始まる列。今の形式はL列(11)、昔の形式はK/I/H/F列から始まる
const JSON_STARTS = [11, 10, 8, 7, 5];

// 一括変更(年度・期・公開設定・タグ)は左側の列だけを書き換えるので、本文(JSON)より左側の列を正とする
//   これをしないと、一括で非公開にしても本文側が「公開」のままで、リンクから閲覧できてしまう
//   昔の形式の行(本文がK列やI列から始まる行)も、本文より左にある列は同じように正とする
//   (一覧の表示/非表示はH列で決めているので、詳細もH列に合わせる)
function overlayMeta_(record, row, start) {
  if (!String(row[4] || '').trim()) return record;
  const end = start == null ? 11 : start;
  const str = (v) => (v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy') : String(v == null ? '' : v)).trim();
  if (end > 5) record.season_year = str(row[5]);
  if (end > 6) record.season_type = str(row[6]);
  if (end > 7) record.is_draft = str(row[7]) === 'true' ? 'true' : 'false';
  if (end > 9) record.tags = str(row[9]);
  return record;
}

const HIDDEN_MSG = "このページは見つからないか、非公開に設定されています（削除・統合された可能性もあります）。";
function getPlanDetail(rowIndex) {
  try {
    const rowNum = parseInt(rowIndex, 10);
    if (isNaN(rowNum) || rowNum < 2) throw new Error("Invalid ID.");
    const isAdmin = checkAdmin_(Session.getActiveUser().getEmail().toLowerCase());
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
    if (rowNum > sheet.getLastRow()) throw new Error(isAdmin ? "このページは見つかりませんでした（削除された可能性があります）。" : HIDDEN_MSG);
    const record = readPlanRow_(sheet, sheet.getLastColumn(), rowNum);
    if (!String(record.title || '').trim()) throw new Error(isAdmin ? "このページは見つかりませんでした（削除・統合された可能性があります）。" : HIDDEN_MSG);
    if (record.is_draft === "true" && !isAdmin) throw new Error(HIDDEN_MSG);
    return record;
  } catch (e) { return { status: "error", message: e.message }; }
}

// ★先読み用: 複数プランの詳細をまとめて返す(最大20件)。非公開は管理者以外には返さない
function getPlanDetails(ids) {
  try {
    const list = (Array.isArray(ids) ? ids : []).map(x => parseInt(x, 10)).filter(n => !isNaN(n) && n >= 2).slice(0, 20);
    if (!list.length) return { status: "success", plans: {} };
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
    const lastRow = sheet.getLastRow();
    const maxCols = sheet.getLastColumn();
    const isAdmin = checkAdmin_(Session.getActiveUser().getEmail().toLowerCase());
    const plans = {};
    const valid = list.filter(r => r <= lastRow);
    if (!valid.length) return { status: "success", plans: plans };
    // 同じフォルダのプランは近い行に並ぶことが多いので、範囲が狭ければ1回でまとめて読む
    const minR = Math.min.apply(null, valid), maxR = Math.max.apply(null, valid);
    const block = (maxR - minR < 60) ? sheet.getRange(minR, 1, maxR - minR + 1, maxCols).getValues() : null;
    valid.forEach(rowNum => {
      const rec = readPlanRow_(sheet, maxCols, rowNum, block ? block[rowNum - minR] : null);
      if (!String(rec.title || '').trim()) return;
      if (rec.is_draft === "true" && !isAdmin) return;
      plans[rowNum] = rec;
    });
    return { status: "success", plans: plans };
  } catch (e) { return { status: "error", message: e.message }; }
}

function saveData(payload) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("System is busy.");

  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
    // 統合で付けた旧シートとの紐付け(src)は編集画面に無いので、既存行から引き継ぐ
    const keepRow = parseInt(payload.rowId, 10);
    if (!payload.src && !isNaN(keepRow) && keepRow >= 2 && keepRow <= sheet.getLastRow()) {
      try { const old = readPlanRow_(sheet, sheet.getLastColumn(), keepRow); if (old && old.src) payload.src = old.src; } catch (e) {}
    }
    const fullJson = JSON.stringify(payload);
    const CHUNK_SIZE = 45000;
    const chunks = [];
    for (let i = 0; i < fullJson.length; i += CHUNK_SIZE) {
      chunks.push(fullJson.substring(i, i + CHUNK_SIZE));
    }

    const rowToSave = [
      payload.area || "",
      payload.country || "",
      payload.city || "",
      payload.cat || "",
      payload.title || "",
      payload.season_year || "",
      payload.season_type || "",
      payload.is_draft || "false",
      Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy/MM/dd HH:mm:ss"), // updated_at
      payload.tags || "", // tags
      payload.product_url || "" // product_url
    ].concat(chunks);

    const maxCols = sheet.getMaxColumns();
    if (maxCols < rowToSave.length) sheet.insertColumnsAfter(maxCols, rowToSave.length - maxCols);

    let savedId;
    const targetRow = parseInt(payload.rowId, 10);
    // 行番号つき(上書き保存)なのに、その行が無い・行番号がおかしい時は書かない(飛び飛びの行に書き込まないように)
    if (String(payload.rowId || '').trim() !== '' && (isNaN(targetRow) || targetRow < 2 || targetRow > sheet.getLastRow())) {
      throw new Error("保存先のページが見つかりません。画面を更新してからやり直してください。");
    }
    
    // バックアップには「上書き前」の行を残す(新規作成は元が無いので、作成した内容を残す)
    if (!isNaN(targetRow) && targetRow >= 2 && targetRow <= sheet.getLastRow()) {
      backupData_('SAVE', targetRow, sheet.getRange(targetRow, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0]);
    } else {
      backupData_('SAVE_NEW', 'NEW', rowToSave);
    }
    
    if (!isNaN(targetRow) && targetRow >= 2) {
      sheet.getRange(targetRow, 1, 1, sheet.getLastColumn() || 1).clearContent();
      const range = sheet.getRange(targetRow, 1, 1, rowToSave.length);
      range.setNumberFormat('@');  // 本文(JSON)が数式・日付として解釈されないよう書式なしテキストで保存
      range.setValues([rowToSave]);
      savedId = targetRow;
    } else {
      const nextRow = Math.max(sheet.getLastRow(), 1) + 1;
      const range = sheet.getRange(nextRow, 1, 1, rowToSave.length);
      range.setNumberFormat('@');
      range.setValues([rowToSave]);
      savedId = nextRow;
    }
    SpreadsheetApp.flush(); 
    bumpCache_(); 
    return { status: "success", id: savedId };
  } finally { lock.releaseLock(); }
}

function deleteData(rowIndex) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("System is busy.");

  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
    const rowNum = parseInt(rowIndex, 10);
    if (isNaN(rowNum) || rowNum < 2) throw new Error("Invalid ID.");
    
    const oldData = sheet.getRange(rowNum, 1, 1, sheet.getLastColumn()).getValues()[0];
    backupData_('DELETE', rowNum, oldData);

    sheet.getRange(rowNum, 1, 1, sheet.getMaxColumns()).clearContent();
    SpreadsheetApp.flush(); 
    bumpCache_(); 
    return { status: "success" };
  } finally { lock.releaseLock(); }
}

function uploadImage(base64Data) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  // 画像(png/jpeg/gif/webp)のデータURLだけ・約3MBまで(画面側で800pxに縮小してから送るので通常は数百KB)
  base64Data = String(base64Data || '');
  if (base64Data.length > 4000000) throw new Error("画像が大きすぎます");
  if (!/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+\/=]+$/.test(base64Data)) throw new Error("画像の形式が正しくありません（png・jpeg・gif・webp のみ）");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("System is busy.");
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(CONFIG.SHEET_IMAGES);
    if (!sheet) {
      sheet = ss.insertSheet(CONFIG.SHEET_IMAGES);
      sheet.appendRow(["ImageID", "Timestamp", "Data1", "Data2", "Data3", "Data4", "Data5"]);
    }
    const imgId = "IMG_" + Utilities.getUuid().replace(/-/g, '');   // 推測できないID
    const ts = new Date();

    const CHUNK_SIZE = 45000;
    const chunks = [];
    for (let i = 0; i < base64Data.length; i += CHUNK_SIZE) {
      chunks.push(base64Data.substring(i, i + CHUNK_SIZE));
    }
    sheet.appendRow([imgId, ts].concat(chunks));
    SpreadsheetApp.flush();
    return { status: "success", id: imgId };
  } finally { lock.releaseLock(); }
}

// ★高速化: 全行・全列(=全画像のBase64本体)を毎回読み込んでいたのをやめ、
//         まずID列(A列)だけを読んで該当行を特定し、必要な行のBase64だけを読み込む
function getImagesByIds(ids, ctx) {
  try {
    if (!Array.isArray(ids) || ids.length === 0) return {};
    ids = ids.map(String).slice(0, 200);
    // 管理者以外は「今見ているページ(公開中)の本文に入っている画像」だけ返す(IDの総当たりで非公開ページの画像を取れないように)
    if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) {
      let text = '';
      ctx = ctx || {};
      if (ctx.news != null) {
        const list = getNewsData();
        const item = Array.isArray(list) ? list.find(n => String(n.rowId) === String(ctx.news)) : null;
        text = item ? String(item.content || '') : '';
      } else if (ctx.plan != null) {
        const rec = getPlanDetail(ctx.plan);
        text = rec && rec.status !== 'error' ? JSON.stringify(rec) : '';
      }
      ids = ids.filter(id => id && text.indexOf(id) !== -1);
      if (!ids.length) return {};
    }
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(CONFIG.SHEET_IMAGES);
    if (!sheet || sheet.getLastRow() < 2) return {};

    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    const wanted = new Set(ids);
    const idColumn = sheet.getRange(2, 1, lastRow - 1, 1).getValues();

    const result = {};
    idColumn.forEach((row, i) => {
      const imgId = row[0];
      if (wanted.has(imgId)) {
        const rowNum = i + 2;
        const rowData = sheet.getRange(rowNum, 3, 1, lastCol - 2).getValues()[0];
        result[imgId] = rowData.join("");
      }
    });
    return result;
  } catch(e) { return {}; }
}

// ★高速化: 本文(巨大なJSON分割列)を含むシート全体を毎回読み書きしていたのをやめ、
//         更新対象行の season_year〜tags(F:J列, 5列)だけを個別に読み書きする
function bulkUpdatePlans(updates) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("System is busy.");
  try {
    beginBackupBatch_();
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
    const lastRow = sheet.getLastRow();
    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy/MM/dd HH:mm:ss");

    const lastCol = Math.max(sheet.getLastColumn(), 11);
    updates.forEach(u => {
      const rowNum = parseInt(u.rowId, 10);
      if (isNaN(rowNum) || rowNum < 2 || rowNum > lastRow) return;
      const before = sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0];
      if (!String(before[4] || '').trim()) return;
      backupData_('BULK_UPDATE', rowNum, before);   // 変更前の行を残す
      // 本文(JSON)ごと読み、年度・期・公開設定・タグを変えて、標準の形(A〜K列＋L列以降にJSON)で書き直す
      //   左の列だけ書き換えると本文側と食い違う / 古い形式の行では本文の列を上書きしてしまうため
      const rec = readPlanRow_(sheet, lastCol, rowNum, before);
      delete rec.status; delete rec.rowId;
      if (u.season_year !== undefined) rec.season_year = String(u.season_year);
      if (u.season_type !== undefined) rec.season_type = String(u.season_type);
      if (u.is_draft !== undefined) rec.is_draft = String(u.is_draft) === 'true' ? 'true' : 'false';
      let currentTags = rec.tags ? String(rec.tags).split(',').map(t => t.trim()) : [];
      if (u.add_tags) {
        u.add_tags.split(',').forEach(t => { if (t.trim() && !currentTags.includes(t.trim())) currentTags.push(t.trim()); });
      }
      if (u.remove_tags) {
        const toRemove = u.remove_tags.split(',').map(t => t.trim());
        currentTags = currentTags.filter(t => !toRemove.includes(t));
      }
      rec.tags = currentTags.filter(Boolean).join(', ');
      writeStandardRow_(sheet, rowNum, rec, timestamp);
    });

    SpreadsheetApp.flush();
    bumpCache_();
    return { status: "success" };
  } finally { flushBackups_(); lock.releaseLock(); }
}

function getNewsData() {
  const userEmail = Session.getActiveUser().getEmail().toLowerCase() || "unknown";
  const isAdmin = checkAdmin_(userEmail);
  
  const cacheVer = getCacheVer_('NEWS');
  const cacheKey = isAdmin ? `NEWS_ADMIN_${cacheVer}` : `NEWS_USER_${cacheVer}`;
  const cachedData = getLargeCache_(cacheKey);
  if (cachedData) return cachedData;

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_NEWS);
  if (!sheet || sheet.getLastRow() < 2) return []; 
  
  const data = sheet.getDataRange().getValues().slice(1);
  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

  const newsList = data.map((row, idx) => {
    if (!row[1] && !row[2] && !row[3] && !row[4]) return null;
    const newsDateStr = row[1];
    if (!newsDateStr) return null;
    
    const newsDate = newsDateStr instanceof Date ? newsDateStr : new Date(String(newsDateStr).replace(/\./g, '/'));
    const validDate = !isNaN(newsDate.getTime());
    if (validDate && newsDate < oneYearAgo) return null;

    let is_important = "false";
    let is_draft = "false";
    let contentChunks = [];
    
    const colE = String(row[4] || "").trim(); // is_important
    const colF = String(row[5] || "").trim(); // is_draft

    if (colE === "true" || colE === "false") {
      is_important = colE;
      if (colF === "true" || colF === "false") {
         is_draft = colF;
         contentChunks = row.slice(6);
      } else {
         is_draft = "false";
         contentChunks = row.slice(5);
      }
    } else {
      is_important = "false";
      is_draft = "false";
      contentChunks = row.slice(4);
    }

    if (is_draft === "true" && !isAdmin) return null;

    let title = String(row[3] || "");
    if (is_draft === "true" && isAdmin) title = "🔒[非公開] " + title;

    const fullContent = contentChunks.join("");
    return {
      rowId: idx + 2, 
      date: validDate ? Utilities.formatDate(newsDate, Session.getScriptTimeZone(), "yyyy/MM/dd") : String(newsDateStr),
      area: String(row[2] || ""), 
      title: title, 
      is_important: is_important,
      is_draft: is_draft,
      content: fullContent
    };
  }).filter(Boolean);

  putLargeCache_(cacheKey, newsList); 
  return newsList;
}

// ★起動を速くするため、一覧には本文(HTML)を送らず、検索用のただの文字だけを送る。本文は開いた時に getNewsContent で取る
function getNewsList() {
  const isAdmin = checkAdmin_(Session.getActiveUser().getEmail().toLowerCase() || "unknown");
  const key = (isAdmin ? 'NEWSL_ADMIN_' : 'NEWSL_USER_') + getCacheVer_('NEWS');
  const hit = getLargeCache_(key);
  if (hit) return hit;
  const full = getNewsData();
  const list = (Array.isArray(full) ? full : []).map(n => ({
    rowId: n.rowId, date: n.date, area: n.area, title: n.title, is_important: n.is_important, is_draft: n.is_draft,
    text: String(n.content || '').replace(/data:[^"'\s)]+/g, ' ').replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ').trim().slice(0, 3000)
  }));
  putLargeCache_(key, list);
  return list;
}

function getNewsContent(rowId) {
  const full = getNewsData();
  const item = (Array.isArray(full) ? full : []).find(n => String(n.rowId) === String(rowId));
  if (!item) return { status: "error", message: "このお知らせは見つからないか、非公開に設定されています。" };
  return { status: "success", rowId: item.rowId, content: item.content };
}

function saveNewsData(payload) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("System is busy.");

  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_NEWS);
    const content = payload.content || "";
    const CHUNK_SIZE = 45000;
    const chunks = [];
    for (let i = 0; i < content.length; i += CHUNK_SIZE) chunks.push(content.substring(i, i + CHUNK_SIZE));

    const rowToSave = [
      payload.rowId || "", 
      payload.date,        
      payload.area,        
      payload.title,
      payload.is_important || "false",
      payload.is_draft || "false"
    ].concat(chunks);
    
    const maxCols = sheet.getMaxColumns();
    if (maxCols < rowToSave.length) sheet.insertColumnsAfter(maxCols, rowToSave.length - maxCols);
    
    let savedId;
    const targetRow = parseInt(payload.rowId, 10);
    if (!isNaN(targetRow) && targetRow >= 2) {
      rowToSave[0] = targetRow;
      if (targetRow <= sheet.getLastRow()) backupData_('NEWS_SAVE', targetRow, sheet.getRange(targetRow, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0]);
      sheet.getRange(targetRow, 1, 1, sheet.getLastColumn() || 1).clearContent();
      // エリア・タイトル・本文を文字列として保存(「=」で始まる文字や数字っぽい文字が数式・数値に化けないように)
      sheet.getRange(targetRow, 3, 1, rowToSave.length - 2).setNumberFormat('@');
      sheet.getRange(targetRow, 1, 1, rowToSave.length).setValues([rowToSave]);
      savedId = targetRow;
    } else {
      const nextRow = sheet.getLastRow() + 1;
      rowToSave[0] = nextRow;
      if (nextRow > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), nextRow - sheet.getMaxRows());
      sheet.getRange(nextRow, 3, 1, rowToSave.length - 2).setNumberFormat('@');
      sheet.getRange(nextRow, 1, 1, rowToSave.length).setValues([rowToSave]);
      savedId = nextRow;
    }
    SpreadsheetApp.flush(); 
    bumpCache_('NEWS'); 
    return { status: "success", id: savedId };
  } finally { lock.releaseLock(); }
}

function deleteNewsData(rowIndex) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("System is busy.");

  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_NEWS);
    const rowNum = parseInt(rowIndex, 10);
    if (isNaN(rowNum) || rowNum < 2) throw new Error("Invalid ID.");
    backupData_('NEWS_DELETE', rowNum, sheet.getRange(rowNum, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0]);
    sheet.getRange(rowNum, 1, 1, sheet.getLastColumn()).clearContent(); // 修正: 7列固定を建て末列までクリア
    SpreadsheetApp.flush(); 
    bumpCache_('NEWS'); 
    return { status: "success" };
  } finally { lock.releaseLock(); }
}
function checkCacheSize() {
  // google.script.run から誰でも呼べてしまうので管理者だけ(エディタから実行する場合はオーナー=管理者)
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('シート1');
  const data = sheet.getDataRange().getValues();
  Logger.log('行数: ' + data.length);
  Logger.log('シートデータサイズ: ' + JSON.stringify(data).length + ' bytes');
  Logger.log('キャッシュ上限に対して: ' + Math.round(JSON.stringify(data).length / LARGE_CACHE_MAX_CHARS * 100) + '%');
}

/**
 * 旧商説スプレッドシートからの一括移行(1回だけ実行)
 * 1. 変換済みの「移行データ.xlsx」を、このスプレッドシートに「新しいシートを挿入」で読み込む
 *    (シート「移行データ」「移行AGTマスタ」「移行エリア」が追加される)
 * 2. Apps Scriptエディタでこの関数を選んで実行する
 * 3. 完了したら上記3シートは削除してよい
 */
const LEGACY_SHEET_NAME = '移行データ';

function importLegacyData() {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('LEGACY_IMPORTED') === 'true') {
    throw new Error('移行データは既に取り込み済みです(二重登録防止)。やり直す場合はスクリプトプロパティ LEGACY_IMPORTED を削除してから実行してください。');
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = ss.getSheetByName(LEGACY_SHEET_NAME);
  if (!src) throw new Error(`「${LEGACY_SHEET_NAME}」シートが見つかりません。移行データ.xlsx を「新しいシートを挿入」で読み込んでください。`);

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("System is busy.");
  try {
    const raw = src.getDataRange().getValues();
    const rows = [];
    for (let i = 1; i < raw.length; i++) {
      const r = raw[i];
      if (String(r[4] || '').trim() && String(r[11] || '').trim().startsWith('{')) rows.push({ rowNum: i + 1, data: r });
    }
    if (rows.length === 0) throw new Error('取り込む行がありません。');

    // 末尾の空セルを除いた最大列数
    let width = 11;
    rows.forEach(({ data: r }) => { for (let c = r.length - 1; c >= width; c--) { if (r[c] !== '' && r[c] != null) { width = c + 1; break; } } });
    const values = rows.map(({ rowNum, data: r }) => {
      const out = [];
      for (let c = 0; c < width; c++) {
        const v = r[c] == null ? '' : String(r[c]);
        out.push(c >= 11 ? sanitizeJsonString_(v) : v);
      }
      try {
        JSON.parse(out.slice(11).join(''));  // 壊れた行があれば書き込む前に止める
      } catch (e) {
        throw new Error(`移行データ ${rowNum}行目（${out[4]}）のJSONエラー: ${e.message}`);
      }
      return out;
    });

    let dest = ss.getSheetByName(CONFIG.SHEET_MAIN);
    if (!dest) dest = ss.insertSheet(CONFIG.SHEET_MAIN);
    const startRow = Math.max(dest.getLastRow(), 1) + 1;
    if (dest.getMaxColumns() < width) dest.insertColumnsAfter(dest.getMaxColumns(), width - dest.getMaxColumns());
    if (dest.getMaxRows() < startRow + values.length - 1) dest.insertRowsAfter(dest.getMaxRows(), startRow + values.length - 1 - dest.getMaxRows());

    const range = dest.getRange(startRow, 1, values.length, width);
    range.setNumberFormat('@');  // 本文(JSON)が数式・日付・数値として解釈されないよう書式なしテキストにする
    range.setValues(values);
    const agtAdded = importLegacyAgtMaster_(ss);
    const areaAdded = importLegacyAreaMaster_(ss);
    SpreadsheetApp.flush();
    bumpCache_();
    props.setProperty('LEGACY_IMPORTED', 'true');
    Logger.log(`AGTマスタに${agtAdded}社、エリアマスタに${areaAdded}件を追加しました。`);
    backupData_('LEGACY_IMPORT', `${startRow}-${startRow + values.length - 1}`, [`${values.length}件`]);
    Logger.log(`${values.length}件を「${CONFIG.SHEET_MAIN}」の${startRow}行目から取り込みました。`);
  } finally { lock.releaseLock(); }
}

// 「移行AGTマスタ」シートの行のうち、AGTマスタに未登録のコードだけを追加する
function importLegacyAgtMaster_(ss) {
  const src = ss.getSheetByName('移行AGTマスタ');
  if (!src || src.getLastRow() < 2) return 0;
  const rows = src.getDataRange().getValues();
  const header = rows[0].map(String);
  let dest = ss.getSheetByName(CONFIG.SHEET_AGT);
  if (!dest) { dest = ss.insertSheet(CONFIG.SHEET_AGT); dest.appendRow(header); }
  const existing = new Set(dest.getLastRow() > 1
    ? dest.getRange(2, 1, dest.getLastRow() - 1, 1).getValues().flat().map(v => String(v).trim()) : []);
  const add = rows.slice(1)
    .filter(r => String(r[0]).trim() && !existing.has(String(r[0]).trim()))
    .map(r => header.map((_, i) => r[i] == null ? '' : String(r[i])));
  if (add.length) dest.getRange(dest.getLastRow() + 1, 1, add.length, header.length).setNumberFormat('@').setValues(add);
  return add.length;
}

// 「移行エリア」シートのエリアのうち、管理マスタC列に未登録のものだけを追加する
function importLegacyAreaMaster_(ss) {
  const src = ss.getSheetByName('移行エリア');
  if (!src || src.getLastRow() < 2) return 0;
  const areas = src.getRange(2, 1, src.getLastRow() - 1, 1).getValues().flat().map(v => String(v).trim()).filter(Boolean);
  const admin = ss.getSheetByName(CONFIG.SHEET_ADMIN);
  if (!admin) return 0;
  const colC = admin.getLastRow() > 1 ? admin.getRange(2, 3, admin.getLastRow() - 1, 1).getValues().flat().map(v => String(v).trim()) : [];
  const existing = new Set(colC.filter(Boolean));
  const add = areas.filter(a => !existing.has(a));
  if (!add.length) return 0;
  let lastC = colC.length;
  while (lastC > 0 && !colC[lastC - 1]) lastC--;
  admin.getRange(2 + lastC, 3, add.length, 1).setNumberFormat('@').setValues(add.map(a => [a]));
  return add.length;
}

// ==========================================
// ★ サイドバーの並び順(管理者がドラッグで変更)
//   「表示順」シート: A列=親のパス(JSON配列) / B列=子の並び(JSON配列) / C列=更新者 / D列=更新日時
//   本体データのキャッシュは消さず、並び順だけ別キャッシュで管理する
// ==========================================
const TREE_ORDER_CACHE_KEY = 'TREE_ORDER_V1';

function getTreeOrder_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(TREE_ORDER_CACHE_KEY);
  if (cached) { try { return JSON.parse(cached); } catch (e) {} }
  const order = {};
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_ORDER);
    if (sheet && sheet.getLastRow() >= 2) {
      sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues().forEach(r => {
        const key = String(r[0] || '');
        if (!key) return;
        const list = parseJsonSafe_(String(r[1] || '[]'));
        if (Array.isArray(list)) order[key] = list.map(String);
      });
    }
    const json = JSON.stringify(order);
    if (json.length < 90000) cache.put(TREE_ORDER_CACHE_KEY, json, 21600);
  } catch (e) {}
  return order;
}

function saveTreeOrder(parentKey, names) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  if (typeof parentKey !== 'string' || !Array.isArray(names)) throw new Error("Invalid request.");
  const list = names.map(n => String(n)).slice(0, 2000);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("System is busy.");
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(CONFIG.SHEET_ORDER);
    if (!sheet) {
      sheet = ss.insertSheet(CONFIG.SHEET_ORDER);
      sheet.appendRow(['親のパス', '並び順', '更新者', '更新日時']);
    }
    const user = Session.getActiveUser().getEmail();
    const ts = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy/MM/dd HH:mm:ss");
    const row = [parentKey, JSON.stringify(list), user, ts];
    const last = sheet.getLastRow();
    let target = -1;
    if (last >= 2) {
      const keys = sheet.getRange(2, 1, last - 1, 1).getValues().flat().map(String);
      const i = keys.indexOf(parentKey);
      if (i >= 0) target = i + 2;
    }
    const range = sheet.getRange(target > 0 ? target : last + 1, 1, 1, 4);
    range.setNumberFormat('@');
    range.setValues([row]);
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove(TREE_ORDER_CACHE_KEY);
    return { status: "success" };
  } finally { lock.releaseLock(); }
}

// ==========================================
// ★ 旧商説スプレッドシートからの再取り込み(差分同期)
//   ブラウザ側(Index.html の LegacyConverter)で xlsx を変換し、ここで既存行と照合・反映する。
//   照合キー: 元ブック名(タグの先頭) + タイトル。同名が複数ある場合は出現順で対応付ける。
// ==========================================
const LEGACY_FP_SKIP = { rowId: 1, status: 1, is_draft: 1, updated_at: 1, src: 1 };

// legacy_converter.js の fnv / fieldFingerprints と同じ計算
function legacyFnv_(str) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

function legacyFingerprints_(rec) {
  const out = {};
  Object.keys(rec).sort().forEach(k => {
    if (!LEGACY_FP_SKIP[k] && rec[k] !== '' && rec[k] != null) out[k] = legacyFnv_(String(rec[k]));
  });
  return out;
}

function getLegacySyncIndex() {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
  if (!sheet || sheet.getLastRow() < 2) return { status: "success", rows: [] };
  const data = sheet.getDataRange().getValues();
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    const r = data[i];
    const title = String(r[4] || '').trim();
    if (!title) continue;
    const tags = String(r[9] || '').split(',').map(t => t.trim()).filter(Boolean);
    let rec = null;
    for (const idx of [11, 10, 8, 7, 5]) {
      if (String(r[idx] || '').trim().startsWith('{')) { rec = parseJsonSafe_(r.slice(idx).join('')); if (rec) break; }
    }
    rows.push({
      rowId: i + 1,
      title: title,
      cat: String(r[3] || ''),
      book: tags[0] || '',
      edited: String(r[8] || '').trim() !== '',   // ポータルで保存されると更新日時が入る
      fp: rec ? legacyFingerprints_(rec) : {},
      links: rec && Array.isArray(rec.src) ? rec.src : []   // 統合で引き継いだ旧シートのタブ
    });
  }
  return { status: "success", rows: rows, aliases: getAreaAliases_() };
}

function legacyRowValues_(payload, keepDraft) {
  const json = JSON.stringify(payload);
  const chunks = [];
  for (let i = 0; i < json.length; i += 30000) chunks.push(json.substring(i, i + 30000));
  return [
    payload.area || '', payload.country || '', payload.city || '', payload.cat || '', payload.title || '',
    payload.season_year || '', payload.season_type || '', keepDraft || payload.is_draft || 'false',
    '',  // 更新日時は空(旧シート由来の行の目印。ポータルで保存すると日時が入る)
    payload.tags || '', payload.product_url || ''
  ].concat(chunks);
}

/** items: [{ rowId: 既存行(更新時) or null(新規), expectTitle: 更新対象のタイトル, payload }] */
function applyLegacySync(items) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  if (!Array.isArray(items) || !items.length) return { status: "success", updated: 0, added: 0, skipped: [] };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("System is busy.");
  try {
    beginBackupBatch_();
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
    let updated = 0, added = 0;
    const skipped = [];
    const linkMap = getLinkMap_();
    const linkBase = Object.keys(linkMap).length ? ScriptApp.getService().getUrl() : '';
    items.forEach(it => {
      let p = it.payload || {};
      if (linkBase) { const res = replaceOldLinks_(JSON.stringify(p), linkMap, linkBase); if (res.n) p = JSON.parse(res.text); }
      if (!p.title || !p.cat) return;
      const rowId = parseInt(it.rowId, 10);
      if (!isNaN(rowId) && rowId >= 2) {
        // プレビュー後に行がずれていないか確認
        const cur = sheet.getRange(rowId, 1, 1, 11).getValues()[0];
        if (String(cur[4] || '').trim() !== String(it.expectTitle || '').trim()) { skipped.push(p.title); return; }
        const lastCol = Math.max(sheet.getLastColumn(), 11);
        const old = sheet.getRange(rowId, 1, 1, lastCol).getValues()[0];
        backupData_('LEGACY_SYNC', rowId, old);
        try { const oldRec = readPlanRow_(sheet, lastCol, rowId); if (oldRec && oldRec.src && !p.src) p.src = oldRec.src; } catch (e) {}
        const values = legacyRowValues_(p, String(cur[7] || '').trim());
        if (sheet.getMaxColumns() < values.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), values.length - sheet.getMaxColumns());
        sheet.getRange(rowId, 1, 1, lastCol).clearContent();
        const range = sheet.getRange(rowId, 1, 1, values.length);
        range.setNumberFormat('@');
        range.setValues([values]);
        updated++;
      } else {
        const values = legacyRowValues_(p, '');
        if (sheet.getMaxColumns() < values.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), values.length - sheet.getMaxColumns());
        const nextRow = Math.max(sheet.getLastRow(), 1) + 1;
        const range = sheet.getRange(nextRow, 1, 1, values.length);
        range.setNumberFormat('@');
        range.setValues([values]);
        backupData_('LEGACY_SYNC_NEW', nextRow, [p.title]);
        added++;
      }
    });
    SpreadsheetApp.flush();
    bumpCache_();
    return { status: "success", updated: updated, added: added, skipped: skipped };
  } finally { flushBackups_(); lock.releaseLock(); }
}

/** 新しく出てきたAGTコード・エリアだけをマスタに追加(既存の行は変更しない) */
function applyLegacyMasters(agtRows, areas) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("System is busy.");
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let agtAdded = 0, areaAdded = 0;
    const agt = ss.getSheetByName(CONFIG.SHEET_AGT);
    if (agt && Array.isArray(agtRows) && agtRows.length) {
      const width = Math.max(agt.getLastColumn(), 5);
      const existing = new Set(agt.getLastRow() > 1 ? agt.getRange(2, 1, agt.getLastRow() - 1, 1).getValues().flat().map(v => String(v).trim()) : []);
      const add = agtRows.filter(a => a && a.code && !existing.has(String(a.code).trim())).map(a => {
        const row = new Array(width).fill('');
        row[0] = a.code; row[1] = a.name || ''; row[2] = a.phone || ''; row[3] = a.email || ''; row[4] = a.web || '';
        return row;
      });
      if (add.length) { agt.getRange(agt.getLastRow() + 1, 1, add.length, width).setNumberFormat('@').setValues(add.map(r => r.map(v => String(v == null ? '' : v)))); agtAdded = add.length; }
    }
    const admin = ss.getSheetByName(CONFIG.SHEET_ADMIN);
    if (admin && Array.isArray(areas) && areas.length) {
      const colC = admin.getLastRow() > 1 ? admin.getRange(2, 3, admin.getLastRow() - 1, 1).getValues().flat().map(v => String(v).trim()) : [];
      const existing = new Set(colC.filter(Boolean));
      const add = areas.map(a => String(a).trim()).filter(a => a && !existing.has(a));
      if (add.length) {
        let lastC = colC.length;
        while (lastC > 0 && !colC[lastC - 1]) lastC--;
        admin.getRange(2 + lastC, 3, add.length, 1).setNumberFormat('@').setValues(add.map(a => [a]));
        areaAdded = add.length;
      }
    }
    SpreadsheetApp.flush();
    if (agtAdded || areaAdded) bumpCache_();
    return { status: "success", agtAdded: agtAdded, areaAdded: areaAdded };
  } finally { lock.releaseLock(); }
}



// ==========================================
// ★フォルダ統合・プラン統合
//   手入力の「バリ」と旧商説から取り込んだ「バリ島」のように重なったものを1つにまとめる
// ==========================================
function getAreaAliases_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_ALIAS);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues()
    .map(r => ({ cat: String(r[0] || '').trim(), from: String(r[1] || '').trim(), to: String(r[2] || '').trim() }))
    .filter(a => a.from && a.to && a.from !== a.to);
}

function saveAreaAlias_(cat, from, to) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(CONFIG.SHEET_ALIAS);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.SHEET_ALIAS);
    sh.appendRow(['カテゴリ(*=全部)', '統合元のフォルダ名', '統合先のフォルダ名']);
  }
  const list = getAreaAliases_().filter(a => !(a.cat === cat && a.from === from) && !(a.cat === cat && a.from === to));
  list.forEach(a => { if (a.cat === cat && a.to === from) a.to = to; });   // A→B のあと B→C なら A→C に付け替え
  list.push({ cat: cat, from: from, to: to });
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).clearContent();
  if (list.length) sh.getRange(2, 1, list.length, 3).setNumberFormat('@').setValues(list.map(a => [a.cat, a.from, a.to]));
}

// 行の JSON を書き換える(更新日時の列はそのまま = 旧シート由来かどうかの目印を変えない)
function rewriteRowRecord_(sheet, rowNum, rec, metaOverride) {
  const lastCol = Math.max(sheet.getLastColumn(), 11);
  const cur = sheet.getRange(rowNum, 1, 1, 11).getValues()[0];
  const json = JSON.stringify(rec);
  const chunks = [];
  for (let i = 0; i < json.length; i += 45000) chunks.push(json.substring(i, i + 45000));
  const meta = cur.slice();
  // 昔の形式(本文がK列以前から始まる行)は、本文の切れ端が左の列に残らないよう、その列を本文の値で埋め直す
  const start = JSON_STARTS.find(i => i < 11 && String(cur[i] || '').trim().startsWith('{'));
  if (start !== undefined && !String(cur[11] || '').trim().startsWith('{')) {
    const META_KEYS = ['area', 'country', 'city', 'cat', 'title', 'season_year', 'season_type', 'is_draft', 'updated_at', 'tags', 'product_url'];
    for (let i = start; i < 11; i++) meta[i] = rec[META_KEYS[i]] == null ? '' : rec[META_KEYS[i]];
    if (start <= 7) meta[7] = rec.is_draft === 'true' ? 'true' : 'false';
  }
  Object.keys(metaOverride || {}).forEach(k => { meta[k] = metaOverride[k]; });
  const values = meta.concat(chunks);
  if (sheet.getMaxColumns() < values.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), values.length - sheet.getMaxColumns());
  sheet.getRange(rowNum, 1, 1, lastCol).clearContent();
  const range = sheet.getRange(rowNum, 1, 1, values.length);
  range.setNumberFormat('@');
  range.setValues([values]);
}

/** フォルダ(エリア/サブカテゴリ)の統合: cat のうち area=from の行を area=to に移す。cat='*' なら全カテゴリ */
function mergeFolders(cat, from, to) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  return moveFolder_(cat, from, to);
}

// 一度だけ行う自動修正(スクリプトプロパティで実行済みを記録)
//   FIX_FEEL_OKINAWA: 「ウェディング ＞ 沖縄（Feel）」を「沖縄」へ
//   FIX_MERGE_CHURA : 「美らの教会」と「美らの教会_」を統合
//   FIX_FEEL_HAWAII : 「ウェディング ＞ ハワイ（Feel）」を「ハワイ」へ(同名のプランがあれば「（Feel）」を付ける)
//   FIX_FEEL_SUFFIX : 沖縄・ハワイに入れた Feel のプラン名に「（Feel）」を付ける(通常の挙式プランと同名になるため)
const ONE_TIME_FIXES = ['FIX_FEEL_OKINAWA', 'FIX_MERGE_CHURA', 'FIX_FEEL_HAWAII', 'FIX_FEEL_SUFFIX'];
function runOneTimeFixes_() {
  let props, done;
  try {
    props = PropertiesService.getScriptProperties();
    done = props.getProperties();   // 1回の読み込みで全部確認(読み込み速度への影響を最小に)
  } catch (e) { return; }
  if (ONE_TIME_FIXES.every(k => done[k] === 'done')) return;
  const run = (key, fn) => {
    if (done[key] === 'done') return;
    try { fn(); props.setProperty(key, 'done'); } catch (e) { console.log(key + ': ' + e.message); }
  };
  run('FIX_FEEL_OKINAWA', () => moveFolder_('ウェディング', '沖縄（Feel）', '沖縄'));
  run('FIX_MERGE_CHURA', () => fixMergeChura_());
  run('FIX_FEEL_HAWAII', () => fixFeelHawaii_());
  run('FIX_FEEL_SUFFIX', () => fixFeelSuffix_());
}

function fixFeelSuffix_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
  if (!sheet || sheet.getLastRow() < 2) return;
  const meta = sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).getValues();
  const lastCol = sheet.getLastColumn();
  let n = 0;
  meta.forEach((r, i) => {
    const area = String(r[0]).trim(), title = String(r[4]).trim(), book = String(r[9] || '').split(',')[0].trim();
    if (String(r[3]).trim() !== 'ウェディング' || ['沖縄', 'ハワイ'].indexOf(area) === -1 || book.indexOf('Feel') === -1) return;
    const row = i + 2;
    const rec = readPlanRow_(sheet, lastCol, row);
    delete rec.status; delete rec.rowId;
    // 旧シートのタブとの紐付け: 元の名前と「（Feel）」付きの名前の両方で対応できるようにする
    const links = Array.isArray(rec.src) ? rec.src.slice() : [];
    const add = (b, t) => { if (b && t && !links.some(l => l.b === b && l.t === t)) links.push({ b: b, t: t }); };
    add(book, title.replace(/（Feel）$/, ''));
    links.slice().forEach(l => { if (String(l.b).indexOf('Feel') !== -1 && !/（Feel）$/.test(l.t)) add(l.b, l.t + '（Feel）'); });
    rec.src = links;
    const newTitle = /（Feel）$/.test(title) ? title : title + '（Feel）';
    rec.title = newTitle;
    rewriteRowRecord_(sheet, row, rec, { 4: newTitle });
    n++;
  });
  if (n) { SpreadsheetApp.flush(); bumpCache_(); }
}

function fixFeelHawaii_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
  if (!sheet || sheet.getLastRow() < 2) return;
  const before = sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).getValues();
  const feelRows = [], hawaiiTitles = new Set();
  before.forEach((r, i) => {
    if (String(r[3]).trim() !== 'ウェディング') return;
    const a = String(r[0]).trim(), t = String(r[4]).trim();
    if (a === 'ハワイ（Feel）') feelRows.push({ row: i + 2, title: t, book: String(r[9] || '').split(',')[0].trim() });
    else if (a === 'ハワイ') hawaiiTitles.add(t);
  });
  moveFolder_('ウェディング', 'ハワイ（Feel）', 'ハワイ');
  // 移した先に同じ名前のプランがあると見分けられないので「（Feel）」を付ける(旧シートとの紐付けは残す)
  const lastCol = sheet.getLastColumn();
  feelRows.filter(x => hawaiiTitles.has(x.title)).forEach(x => {
    const rec = readPlanRow_(sheet, lastCol, x.row);
    delete rec.status; delete rec.rowId;
    const links = Array.isArray(rec.src) ? rec.src : [];
    if (x.book && !links.some(l => l.b === x.book && l.t === x.title)) links.push({ b: x.book, t: x.title });
    rec.src = links;
    rec.title = x.title + '（Feel）';
    rewriteRowRecord_(sheet, x.row, rec, { 4: rec.title });
  });
  SpreadsheetApp.flush();
  bumpCache_();
}

// FIX_MERGE_CHURA: 「美らの教会」(2023年版)と「美らの教会_」(2025年版)を1件に統合する
//   新しい版(美らの教会_)の内容を優先し、空欄だけ古い版で埋める。保存先は「美らの教会」の行、タイトルも「美らの教会」
function fixMergeChura_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
  if (!sheet || sheet.getLastRow() < 2) return;
  const meta = sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues();
  const find = (t) => meta.map((r, i) => ({ r, row: i + 2 })).filter(x => String(x.r[3]).trim() === 'ウェディング' && String(x.r[4]).trim() === t);
  const olds = find('美らの教会'), news = find('美らの教会_');
  if (olds.length !== 1 || news.length !== 1) return;   // 既に統合済み・見つからない場合は何もしない
  const lastCol = sheet.getLastColumn();
  const A = readPlanRow_(sheet, lastCol, olds[0].row), B = readPlanRow_(sheet, lastCol, news[0].row);
  const empty = (v) => v === undefined || v === null || String(v).trim() === '' || v === '[]' || v === '<p><br></p>';
  const merged = Object.assign({}, A);
  Object.keys(B).forEach(k => { if (!empty(B[k])) merged[k] = B[k]; });
  merged.title = '美らの教会';
  merged.area = A.area || B.area;
  const tags = String(A.tags || '').split(',').concat(String(B.tags || '').split(',')).map(t => t.trim()).filter(Boolean);
  merged.tags = tags.filter((t, i) => tags.indexOf(t) === i).join(', ');
  return mergePlans_(olds[0].row, news[0].row, merged, { keepTitle: '美らの教会', dropTitle: '美らの教会_' });
}

function moveFolder_(cat, from, to) {
  cat = String(cat || '').trim(); from = String(from || '').trim(); to = String(to || '').trim();
  if (!cat || !from || !to || from === to) return { status: "error", message: "統合元と統合先を指定してください" };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("System is busy.");
  try {
    beginBackupBatch_();
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
    const last = sheet.getLastRow();
    if (last < 2) return { status: "success", moved: 0 };
    const meta = sheet.getRange(2, 1, last - 1, 5).getValues();
    const lastCol = sheet.getLastColumn();
    let moved = 0;
    meta.forEach((r, i) => {
      if (String(r[0] || '').trim() !== from) return;
      if (cat !== '*' && String(r[3] || '').trim() !== cat) return;
      const rowNum = i + 2;
      backupData_('MERGE_FOLDER', rowNum, sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0]);
      const rec = readPlanRow_(sheet, lastCol, rowNum);
      delete rec.status; delete rec.rowId;
      rec.area = to;
      rewriteRowRecord_(sheet, rowNum, rec, { 0: to });
      moved++;
    });
    saveAreaAlias_(cat, from, to);   // 次回以降の「旧商説から更新」も統合先に入るようにする
    SpreadsheetApp.flush();
    bumpCache_();
    return { status: "success", moved: moved };
  } finally { flushBackups_(); lock.releaseLock(); }
}

/**
 * サイドバーのフォルダ名の変更(管理者)。path = ['ウェディング', 'バリ島'] / ['フォト', 'ヨーロッパ', 'フランス'] など、ツリーで見えている並び。
 *   1段目(エリア・サブカテゴリ)=A列、2段目(国)=B列、3段目(都市)=C列 を書き換える。行の本文(JSON)側も合わせて直す
 *   変更先が既にあるフォルダ名なら、そのフォルダにまとまる(統合と同じ)
 *   エリア名の変更は「エリア読み替え」にも記録し、次回以降の「旧商説から更新」でも新しい名前に入るようにする
 *   並び替えで保存した順番も、新しい名前に付け替える
 */
const FOLDER_COLS = [['area', 0], ['country', 1], ['city', 2]];
function renameFolder(path, newName) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  if (!Array.isArray(path) || path.length < 2 || path.length > 4) return { status: "error", message: "このフォルダは名前を変更できません" };
  path = path.map(v => String(v == null ? '' : v).trim());
  const to = String(newName == null ? '' : newName).replace(/\s+/g, ' ').trim();
  const cat = path[0], levels = path.slice(1), from = levels[levels.length - 1];
  if (!to) return { status: "error", message: "新しい名前を入力してください" };
  if (to.length > 60) return { status: "error", message: "名前は60文字以内にしてください" };
  if (to === from) return { status: "success", moved: 0 };
  if (from === '共通プラン' || to === '共通プラン' || to === '（エリア未設定）' || to === '未分類') return { status: "error", message: "この名前は使えません" };
  const simpleCat = (cat === 'その他' || cat === 'キャンペーン' || cat === 'お役立ち情報');
  if (simpleCat && levels.length > 1) return { status: "error", message: "このフォルダは名前を変更できません" };
  if (levels.length > 3) return { status: "error", message: "このフォルダは名前を変更できません" };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("System is busy.");
  try {
    beginBackupBatch_();
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
    const last = sheet.getLastRow();
    if (last < 2) return { status: "success", moved: 0 };
    const meta = sheet.getRange(2, 1, last - 1, 5).getValues();
    const lastCol = Math.max(sheet.getLastColumn(), 11);
    // ツリーの表示名 → シートの値(空欄は「（エリア未設定）」「未分類」として表示している)
    const cellOf = (lvlIdx, shown) => {
      if (lvlIdx === 0 && (shown === '（エリア未設定）' || (simpleCat && shown === '未分類'))) return '';
      return shown;
    };
    const catOf = (v) => { const c = String(v || '').trim() || '未分類'; return c === 'フォトウェディング' ? 'フォト' : c; };
    const target = levels.length - 1;
    const [field, col] = FOLDER_COLS[target];
    let moved = 0;
    meta.forEach((r, i) => {
      if (catOf(r[3]) !== cat) return;
      for (let j = 0; j <= target; j++) {
        if (String(r[FOLDER_COLS[j][1]] || '').trim() !== cellOf(j, levels[j])) return;
      }
      const rowNum = i + 2;
      backupData_('RENAME_FOLDER', rowNum, sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0]);
      const rec = readPlanRow_(sheet, lastCol, rowNum);
      delete rec.status; delete rec.rowId;
      rec[field] = to;
      const over = {}; over[col] = to;
      rewriteRowRecord_(sheet, rowNum, rec, over);
      moved++;
    });
    if (!moved) return { status: "error", message: "このフォルダのプランが見つかりませんでした。画面を更新してやり直してください。" };
    if (target === 0 && cellOf(0, from)) saveAreaAlias_(cat, from, to);
    renameTreeOrder_(path, to);
    SpreadsheetApp.flush();
    bumpCache_();
    return { status: "success", moved: moved };
  } finally { flushBackups_(); lock.releaseLock(); }
}

// 並び順シートの名前を付け替える(親の並びの中の名前と、配下のフォルダの「親のパス」)
function renameTreeOrder_(path, to) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_ORDER);
  if (!sheet || sheet.getLastRow() < 2) return;
  const parentKey = JSON.stringify(path.slice(0, -1));
  const from = path[path.length - 1];
  const oldPrefix = JSON.stringify(path).slice(0, -1);              // ["ウェディング","バリ島"
  const newPrefix = JSON.stringify(path.slice(0, -1).concat(to)).slice(0, -1);
  const range = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2);
  const rows = range.getValues();
  let changed = false;
  rows.forEach(r => {
    const key = String(r[0] || '');
    if (key === parentKey) {
      const list = parseJsonSafe_(String(r[1] || '[]'));
      if (Array.isArray(list) && list.indexOf(from) !== -1) {
        const next = list.map(n => (n === from ? to : n)).filter((n, i, a) => a.indexOf(n) === i);
        r[1] = JSON.stringify(next); changed = true;
      }
    } else if (key === oldPrefix + ']' || key.indexOf(oldPrefix + ',') === 0) {
      r[0] = newPrefix + key.slice(oldPrefix.length); changed = true;
    }
  });
  if (!changed) return;
  range.setNumberFormat('@');
  range.setValues(rows);
  CacheService.getScriptCache().remove(TREE_ORDER_CACHE_KEY);
}

// ==========================================
// ★バックアップの閲覧・復元(管理者)
//   バックアップシート: A=日時 B=ユーザー C=操作 D=対象行 E〜=その時の行(プランならシート1のA列〜、ニュースならニュースのA列〜)
// ==========================================
const BACKUP_PLAN_ACTIONS = { SAVE: 1, DELETE: 1, BULK_UPDATE: 1, LEGACY_SYNC: 1, MERGE_FOLDER: 1, RENAME_FOLDER: 1, MERGE_KEEP: 1, MERGE_DROP: 1, LINK_REPLACE: 1, RESTORE_BEFORE: 1 };
const BACKUP_NEWS_ACTIONS = { NEWS_SAVE: 1, NEWS_DELETE: 1, NEWS_RESTORE_BEFORE: 1 };
function backupKind_(action) {
  if (BACKUP_PLAN_ACTIONS[action]) return 'plan';
  if (BACKUP_NEWS_ACTIONS[action]) return 'news';
  return '';
}
function cellStr_(v) {
  return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy/MM/dd HH:mm:ss") : (v == null ? '' : String(v));
}

/** 一覧(新しい順)。opts: { q: 文字(タイトル・操作・ユーザー), row: 対象行, before: このバックアップ行より古いもの, limit } */
function getBackups(opts) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  opts = opts || {};
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_BACKUP);
  if (!sheet || sheet.getLastRow() < 2) return { status: "success", items: [], more: false };
  const last = sheet.getLastRow();
  const limit = Math.min(Math.max(parseInt(opts.limit, 10) || 50, 1), 200);
  const q = String(opts.q || '').trim().toLowerCase();
  const rowF = String(opts.row || '').trim();
  const before = Math.min(parseInt(opts.before, 10) || (last + 1), last + 1);
  const items = [];
  let end = before - 1, more = false;
  const BLOCK = 2000;
  while (end >= 2 && items.length < limit) {
    const start = Math.max(2, end - BLOCK + 1);
    // 先頭9列だけ読む(日時・ユーザー・操作・行・その時の行の A〜E列)。本文は読まない
    const vals = sheet.getRange(start, 1, end - start + 1, 9).getValues();
    for (let i = vals.length - 1; i >= 0; i--) {
      const r = vals[i], bRow = start + i;
      const action = cellStr_(r[2]).trim();
      const kind = backupKind_(action);
      const title = kind === 'news' ? cellStr_(r[7]) : cellStr_(r[8]);
      const item = { bRow: bRow, ts: cellStr_(r[0]), user: cellStr_(r[1]), action: action, target: cellStr_(r[3]), kind: kind,
        title: title, path: kind === 'plan' ? [r[7], r[4]].map(cellStr_).filter(Boolean).join(' ＞ ') : (kind === 'news' ? cellStr_(r[6]) : '') };
      if (rowF && item.target !== rowF) continue;
      if (q && (item.title + ' ' + item.action + ' ' + item.user + ' ' + item.path).toLowerCase().indexOf(q) === -1) continue;
      if (items.length >= limit) { more = true; break; }
      items.push(item);
    }
    end = start - 1;
  }
  if (!more && end >= 2) more = true;
  return { status: "success", items: items, more: more, next: items.length ? items[items.length - 1].bRow : 0 };
}

function readBackupRow_(bRow) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_BACKUP);
  const n = parseInt(bRow, 10);
  if (!sheet || isNaN(n) || n < 2 || n > sheet.getLastRow()) throw new Error("バックアップが見つかりません");
  const r = sheet.getRange(n, 1, 1, Math.max(sheet.getLastColumn(), 5)).getValues()[0].map(cellStr_);
  let data = r.slice(4);
  while (data.length && data[data.length - 1] === '') data.pop();
  return { ts: r[0], user: r[1], action: r[2].trim(), target: r[3].trim(), kind: backupKind_(r[2].trim()), data: data };
}

function recordFromRow_(row) {
  for (const start of JSON_STARTS) {
    if (String(row[start] || '').trim().startsWith('{')) {
      const rec = parseJsonSafe_(row.slice(start).join(''));
      if (rec) { overlayMeta_(rec, row, start); delete rec.status; delete rec.rowId; return rec; }
    }
  }
  return null;
}

/** 1件の中身と、今の行との比較用データ */
function getBackupDetail(bRow) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  try {
    const b = readBackupRow_(bRow);
    const out = { status: "success", bRow: parseInt(bRow, 10), ts: b.ts, user: b.user, action: b.action, target: b.target, kind: b.kind };
    const tRow = parseInt(b.target, 10);
    if (b.kind === 'plan') {
      out.record = recordFromRow_(b.data);
      if (!out.record) return { status: "error", message: "このバックアップは中身を読めませんでした" };
      const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
      if (!isNaN(tRow) && tRow >= 2 && tRow <= sheet.getLastRow()) {
        const cur = sheet.getRange(tRow, 1, 1, Math.max(sheet.getLastColumn(), 11)).getValues()[0];
        out.current = recordFromRow_(cur);
        out.currentTitle = String(cur[4] || '').trim();
      }
    } else if (b.kind === 'news') {
      const flag = (v) => v === 'true' || v === 'false';
      const from = flag(b.data[4]) ? (flag(b.data[5]) ? 6 : 5) : 4;   // getNewsData と同じ列の見方(古い形式にも対応)
      out.news = { date: b.data[1] || '', area: b.data[2] || '', title: b.data[3] || '', content: b.data.slice(from).join('') };
      const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_NEWS);
      if (sheet && !isNaN(tRow) && tRow >= 2 && tRow <= sheet.getLastRow()) out.currentTitle = String(sheet.getRange(tRow, 4).getValue() || '').trim();
    } else {
      return { status: "error", message: "この操作の記録は復元の対象外です（" + b.action + "）" };
    }
    return out;
  } catch (e) { return { status: "error", message: e.message }; }
}

/**
 * 復元。mode='same': 元の行に戻す(今そのタイトルが違えば止めて確認を求める) / 'overwrite': タイトルが違っても元の行に戻す
 *       (タイトルを変えた編集を戻す時など) / 'new': 新しい行として追加
 * 戻す前の今の行もバックアップに残す(RESTORE_BEFORE / NEWS_RESTORE_BEFORE)ので、復元もやり直せる
 */
function restoreBackup(bRow, mode) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("System is busy.");
  try {
    const b = readBackupRow_(bRow);
    if (b.kind !== 'plan' && b.kind !== 'news') return { status: "error", message: "この操作の記録は復元できません（" + b.action + "）" };
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(b.kind === 'plan' ? CONFIG.SHEET_MAIN : CONFIG.SHEET_NEWS);
    const titleIdx = b.kind === 'plan' ? 4 : 3;
    const bTitle = String(b.data[titleIdx] || '').trim();
    if (b.kind === 'plan' && !recordFromRow_(b.data)) return { status: "error", message: "このバックアップは中身を読めませんでした" };
    let row = parseInt(b.target, 10);
    const values = b.data.slice();
    if (b.kind === 'plan') values[8] = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy/MM/dd HH:mm:ss");   // 復元も「更新」として記録
    if (mode !== 'new') {
      if (isNaN(row) || row < 2) return { status: "error", message: "元の行が分からないため、新しい行として復元してください" };
      if (row <= sheet.getLastRow()) {
        const lastCol = Math.max(sheet.getLastColumn(), 1);
        const cur = sheet.getRange(row, 1, 1, lastCol).getValues()[0];
        const curTitle = String(cur[titleIdx] || '').trim();
        if (curTitle && curTitle !== bTitle && mode !== 'overwrite') {
          return { status: "conflict", message: `${row}行目には今「${curTitle}」が入っています。上書きせず、新しい行として復元してください。`, currentTitle: curTitle };
        }
        backupData_(b.kind === 'plan' ? 'RESTORE_BEFORE' : 'NEWS_RESTORE_BEFORE', row, cur);
        sheet.getRange(row, 1, 1, lastCol).clearContent();
      }
    } else {
      row = sheet.getLastRow() + 1;
    }
    if (b.kind === 'news') values[0] = String(row);
    if (sheet.getMaxColumns() < values.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), values.length - sheet.getMaxColumns());
    if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), row - sheet.getMaxRows());
    const range = sheet.getRange(row, 1, 1, values.length);
    range.setNumberFormat('@');
    range.setValues([values]);
    SpreadsheetApp.flush();
    bumpCache_(b.kind === 'news' ? 'NEWS' : 'PLAN');
    return { status: "success", kind: b.kind, row: row, title: bTitle };
  } finally { lock.releaseLock(); }
}

/** プランの統合: merged の内容を keepId の行に保存し、dropId の行を削除する(両方バックアップ) */
function mergePlans(keepId, dropId, merged, expect) {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  return mergePlans_(keepId, dropId, merged, expect);
}

function mergePlans_(keepId, dropId, merged, expect) {
  const keep = parseInt(keepId, 10), drop = parseInt(dropId, 10);
  if (isNaN(keep) || isNaN(drop) || keep < 2 || drop < 2 || keep === drop) return { status: "error", message: "統合するプランが正しくありません" };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("System is busy.");
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
    const lastCol = Math.max(sheet.getLastColumn(), 11);
    const kRow = sheet.getRange(keep, 1, 1, lastCol).getValues()[0];
    const dRow = sheet.getRange(drop, 1, 1, lastCol).getValues()[0];
    expect = expect || {};
    if (String(kRow[4] || '').trim() !== String(expect.keepTitle || '').trim() || String(dRow[4] || '').trim() !== String(expect.dropTitle || '').trim()) {
      return { status: "error", message: "他の人が先に変更したため統合できませんでした。画面を更新してやり直してください。" };
    }
    const kRec = readPlanRow_(sheet, lastCol, keep), dRec = readPlanRow_(sheet, lastCol, drop);
    // 旧シートとの紐付けを両方ぶん引き継ぐ(次の「旧商説から更新」で同じプランが新規として出てこないように)
    const links = [];
    const addLink = (b, t) => { b = String(b || '').trim(); t = String(t || '').trim(); if (b && t && !links.some(l => l.b === b && l.t === t)) links.push({ b: b, t: t }); };
    [kRec, dRec].forEach(r => (Array.isArray(r.src) ? r.src : []).forEach(l => addLink(l.b, l.t)));
    [kRow, dRow].forEach(r => addLink(String(r[9] || '').split(',')[0], r[4]));
    const payload = Object.assign({}, merged || {});
    delete payload.status; delete payload.rowId; delete payload.updated_at;
    payload.src = links;
    backupData_('MERGE_KEEP', keep, kRow);
    backupData_('MERGE_DROP', drop, dRow);
    const ts = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy/MM/dd HH:mm:ss");
    rewriteRowRecord_(sheet, keep, payload, {
      0: payload.area || '', 1: payload.country || '', 2: payload.city || '', 3: payload.cat || '', 4: payload.title || '',
      5: payload.season_year || '', 6: payload.season_type || '', 7: payload.is_draft || 'false', 8: ts,
      9: payload.tags || '', 10: payload.product_url || ''
    });
    sheet.getRange(drop, 1, 1, sheet.getMaxColumns()).clearContent();
    try { redirectPortalLinks_(sheet, drop, keep); } catch (e) { console.log('redirectPortalLinks_: ' + e.message); }
    SpreadsheetApp.flush();
    bumpCache_();
    return { status: "success", id: keep };
  } finally { lock.releaseLock(); }
}


// ==========================================
// ★古いページの検出(管理者のみ)
//   l: 3=終了・期限切れ / 2=1年以上更新なし・適用年度が過去 / 1=古い年度の記載  r: 理由  d: 最終更新日
// ==========================================
function excelSerialToDate_(n) { return new Date(Date.UTC(1899, 11, 30) + Number(n) * 86400000); }
function fmtYmd_(d) { return d.getFullYear() + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + ('0' + d.getDate()).slice(-2); }

function staleInfo_(rec, row, now) {
  const reasons = [];
  let level = 0;
  const bump = (l, msg) => { if (reasons.indexOf(msg) === -1) reasons.push(msg); if (l > level) level = l; };
  const title = String(rec.title || row[4] || '');
  const tags = String(rec.tags || row[9] || '');
  const plain = Object.keys(rec).filter(k => !SEARCH_SKIP_KEYS[k] && typeof rec[k] === 'string')
    .map(k => rec[k]).join(' \n ').replace(/<[^>]*>?/gm, ' ').replace(/&nbsp;/g, ' ').replace(/https?:\/\/\S+/g, ' ');
  const thisYear = now.getFullYear();

  // 1) タイトル・タグの終了表記
  const wip = /作成中|（未）|\(未\)|手配方法調整中/.exec(title);
  if (wip) bump(2, 'タイトルに「' + wip[0] + '」');
  const endWord = /受付終了|取り扱い終了|取扱終了|取扱い終了|販売終了|販売停止|取扱停止|取り扱いなし|取扱なし|取り扱い無し|新規ご案内中止|工事中|※\s*OLD|【OLD/i.exec(title + ' ' + tags);
  if (endWord) bump(3, 'タイトルに「' + endWord[0].replace(/\s/g, '') + '」');

  // 2) 「〇年〇月まで」などの期限が過ぎている
  const toYear = (y) => { y = parseInt(y, 10); return y < 100 ? 2000 + y : y; };
  const pats = [
    /(20\d{2}|\d{2})\s*年\s*(\d{1,2})\s*[月\/]\s*(\d{1,2})?\s*日?[^。\n]{0,8}?(まで|迄|終了|末|締切)/g,
    /(20\d{2})[\/.](\d{1,2})[\/.](\d{1,2})[^。\n]{0,8}?(まで|迄|終了|締切)/g,
    /(\d{2})\.(\d{1,2})月?(末)?(まで|迄|終了)/g,
  ];
  const expired = [];
  const scan = (txt, inTitle) => pats.forEach(re => {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(txt)) && expired.length < 3) {
      const y = toYear(m[1]), mo = parseInt(m[2], 10);
      if (!(mo >= 1 && mo <= 12) || y < 2015 || y > thisYear + 5) continue;
      const day = m[3] && /^\d+$/.test(m[3]) ? parseInt(m[3], 10) : 0;
      const end = day ? new Date(y, mo - 1, day, 23, 59) : new Date(y, mo, 0, 23, 59);   // 日がなければ月末
      if (end < now) expired.push({ t: m[0].replace(/\s+/g, ''), inTitle: inTitle });
    }
  });
  scan(title, true);
  scan(plain, false);
  expired.forEach(e => bump(e.inTitle ? 3 : 2, '期限切れの記載「' + e.t.slice(0, 24) + '」'));

  // 3) 適用年度が過去
  const sy = parseInt(rec.season_year || row[5], 10);
  if (sy && sy < thisYear) bump(2, '適用年度が' + sy + '年');

  // 4) 最終更新日(ポータルで保存した日 / 本文の「更新日」)
  let last = null;
  const ua = String(row[8] || '').trim();
  if (ua) { const d = new Date(ua.replace(/\//g, '-').replace(' ', 'T')); if (!isNaN(d)) last = d; }
  const upd = /更新日\s*[：:]?\s*(\d{5}(?:\.\d+)?|20\d{2}[\/.年-]\d{1,2}[\/.月-]\d{1,2})/.exec(plain);
  if (upd) {
    const v = upd[1];
    const d = /^\d{5}/.test(v) ? excelSerialToDate_(parseFloat(v)) : new Date(v.replace(/[年月.]/g, '/').replace(/-/g, '/'));
    if (!isNaN(d) && (!last || d > last)) last = d;
  }
  if (last && (now - last) > 365 * 86400000) bump(2, '最終更新から1年以上（' + fmtYmd_(last) + '）');

  // 5) 2年以上前の年度・シーズンの記載(例: 2023下期)
  const old = /(20\d{2})\s*年?\s*(上期|下期|年度|度)/g;
  let m2;
  while ((m2 = old.exec(title + ' ' + plain))) {
    if (parseInt(m2[1], 10) <= thisYear - 2) { bump(1, '古い年度の記載「' + m2[0].replace(/\s+/g, '') + '」'); break; }
  }

  if (!level) return null;
  return { l: level, r: reasons.slice(0, 4), d: last ? fmtYmd_(last) : '' };
}

function getStaleReport() {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const heavy = getSearchIndex_(true).heavyData || {};
  const out = {};
  Object.keys(heavy).forEach(id => { if (heavy[id].stale) out[id] = heavy[id].stale; });
  return { status: "success", stale: out, today: fmtYmd_(new Date()) };
}

// ==========================================
// ★旧スプレッドシートへのリンクを、ポータルのページへのリンクに置き換える(管理者)
//   旧商説のセルにある「商説はこちら」などのリンク(docs.google.com/spreadsheets/d/…#gid=…)は、
//   旧シートを片付けると切れてしまうため、対応するポータルのページ(?id=行番号)に差し替える。
//   対応は「リンク置き換え表」シートに書き出すので、自動で分からなかったものは手で行番号を入れられる。
// ==========================================
const LINK_MAP_SHEET = 'リンク置き換え表';
// (JSON文字列の中でも使うので、「\"」の \ をリンクに含めない)
const OLD_SHEET_LINK_RE = /https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)\/[^"'<>\s\\]*?[#&?]gid=(\d+)[^"'<>\s\\]*/g;

function normTitle_(s) {
  return String(s || '').normalize('NFKC').replace(/^【[^】]*】/, '').replace(/[（(][^）)]*[）)]$/, '')
    .replace(/\s+\(\d+\)$/, '').replace(/[\s　・_\-－]/g, '').toLowerCase();
}

// シート1を読み、各行の JSON と旧シートとの紐付け(ブック名/タブ名)を集める
function readAllRecords_(sheet) {
  const values = sheet.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    const title = String(r[4] || '').trim();
    if (!title) continue;
    let rec = null, start = -1;
    for (const idx of [11, 10, 8, 7, 5]) {
      if (String(r[idx] || '').trim().startsWith('{')) { rec = parseJsonSafe_(r.slice(idx).join('')); if (rec) { start = idx; break; } }
    }
    out.push({ row: i + 1, title: title, cat: String(r[3] || ''), book: String(r[9] || '').split(',')[0].trim(), rec: rec, start: start, raw: r });
  }
  return out;
}

function getLinkMap_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LINK_MAP_SHEET);
  const map = {};
  if (!sh || sh.getLastRow() < 2) return map;
  sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues().forEach(r => {
    const id = String(r[0] || '').trim(), gid = String(r[1] || '').trim(), to = parseInt(r[6], 10);
    if (id && gid) map[id + '#' + gid] = { to: isNaN(to) ? null : to, book: String(r[2] || ''), tab: String(r[3] || ''), how: String(r[8] || '') };
  });
  return map;
}

/** 旧シートへのリンクを調べて「リンク置き換え表」を作る(手で入れた行番号は残す) */
function scanOldSheetLinks() {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.SHEET_MAIN);
  const recs = readAllRecords_(sheet);
  // リンクを集める: id#gid -> { count, pages:Set, texts:Set }
  const links = {};
  recs.forEach(x => {
    if (!x.rec) return;
    const json = JSON.stringify(x.rec);
    const anchor = /<a [^>]*href=\\?"(https:\/\/docs\.google\.com\/spreadsheets\/[^"\\]+)\\?"[^>]*>([^<]{0,60})<\/a>/g;
    const textOf = {};
    let m;
    while ((m = anchor.exec(json))) textOf[m[1]] = m[2];
    OLD_SHEET_LINK_RE.lastIndex = 0;
    while ((m = OLD_SHEET_LINK_RE.exec(json))) {
      const k = m[1] + '#' + m[2];
      const L = links[k] || (links[k] = { id: m[1], gid: m[2], count: 0, pages: {}, texts: {} });
      L.count++;
      L.pages[x.title] = 1;
      const t = textOf[m[0]];
      if (t) L.texts[t.trim()] = 1;
    }
  });
  // ポータルの行を「ブック名＋タブ名」「タイトル」で引けるようにする
  const byBookTab = {}, byTitle = {};
  recs.forEach(x => {
    const add = (b, t) => { if (b && t) byBookTab[normTitle_(b) + '|' + normTitle_(t)] = x.row; };
    add(x.book, x.title);
    if (x.rec && Array.isArray(x.rec.src)) x.rec.src.forEach(l => add(l.b, l.t));
    const n = normTitle_(x.title);
    (byTitle[n] = byTitle[n] || []).push(x.row);
  });
  // 旧スプレッドシートを開けるなら、gid→タブ名を正確に調べる(開けない場合は推測)
  const sheetsOf = {};
  Object.keys(links).map(k => links[k].id).filter((v, i, a) => a.indexOf(v) === i).forEach(id => {
    try {
      const book = SpreadsheetApp.openById(id);
      const tabs = {};
      book.getSheets().forEach(s => { tabs[String(s.getSheetId())] = s.getName(); });
      sheetsOf[id] = { name: book.getName(), tabs: tabs };
    } catch (e) { sheetsOf[id] = null; }
  });
  const old = getLinkMap_();
  const rowsOut = [];
  let auto = 0, manual = 0, unknown = 0, unopened = 0;
  Object.keys(links).sort((a, b) => links[b].count - links[a].count).forEach(k => {
    const L = links[k];
    const info = sheetsOf[L.id];
    const book = info ? info.name : (old[k] ? old[k].book : '');
    const tab = info ? (info.tabs[L.gid] || '') : (old[k] ? old[k].tab : '');
    // 前回自動で決めたものは調べ直す。人が入れた(または直した)行番号はそのまま使う
    const prev = old[k] && old[k].to ? old[k] : null;
    let to = prev && !/^自動/.test(prev.how) ? prev.to : null, how = to ? '手入力' : '';
    if (!to && book && tab) { to = byBookTab[normTitle_(book) + '|' + normTitle_(tab)] || null; if (to) how = '自動（タブ名）'; }
    if (!to && tab) { const c = byTitle[normTitle_(tab)]; if (c && c.length === 1) { to = c[0]; how = '自動（タブ名）'; } }
    if (!to) {
      // リンクの文字(「商説はこちら」など以外)がプラン名と一致すれば、それを使う
      const cands = Object.keys(L.texts).filter(t => !/こちら|コチラ|クリック|リンク|^商説|^詳細/.test(t))
        .map(t => byTitle[normTitle_(t)]).filter(c => c && c.length === 1).map(c => c[0]);
      if (cands.length && cands.every(c => c === cands[0])) { to = cands[0]; how = '自動（リンクの文字）'; }
    }
    if (!to && prev) { to = prev.to; how = prev.how || '手入力'; }
    if (how === '手入力') manual++; else if (to) auto++; else unknown++;
    if (!info) unopened++;
    const target = to ? recs.filter(x => x.row === to)[0] : null;
    rowsOut.push([L.id, L.gid, book, tab, L.count, Object.keys(L.texts).slice(0, 3).join(' / '), to || '',
      target ? target.title : '', to ? how : (info ? '対応するページなし' : '旧シートを開けないため不明（G列に行番号を入れると置き換わります）'),
      Object.keys(L.pages).slice(0, 3).join(' / ')]);
  });
  let sh = ss.getSheetByName(LINK_MAP_SHEET);
  if (!sh) sh = ss.insertSheet(LINK_MAP_SHEET);
  sh.clearContents();
  sh.getRange(1, 1, 1, 10).setValues([['旧スプレッドシートID', 'gid', '旧ブック名', '旧タブ名', '使われている数', 'リンクの文字(例)',
    '置き換え先の行番号(シート1)', '置き換え先のタイトル', '状態', '使われているページ(例)']]);
  if (rowsOut.length) {
    const rg = sh.getRange(2, 1, rowsOut.length, 10);
    rg.setNumberFormat('@');
    rg.setValues(rowsOut.map(r => r.map(v => String(v))));
  }
  const total = rowsOut.reduce((a, r) => a + Number(r[4]), 0);
  const ready = rowsOut.filter(r => r[6]).reduce((a, r) => a + Number(r[4]), 0);
  return { status: "success", distinct: rowsOut.length, total: total, replaceable: ready, auto: auto, manual: manual, unknown: unknown,
    unopened: unopened, books: Object.keys(sheetsOf).length };
}

function portalUrl_(row) { return ScriptApp.getService().getUrl() + '?id=' + row; }

// 文字列の中の旧シートリンクを、表にある置き換え先へ差し替える
function replaceOldLinks_(text, map, baseUrl) {
  OLD_SHEET_LINK_RE.lastIndex = 0;
  let n = 0;
  const out = String(text).replace(OLD_SHEET_LINK_RE, (all, id, gid) => {
    const e = map[id + '#' + gid];
    if (!e || !e.to) return all;
    n++;
    return baseUrl + '?id=' + e.to;
  });
  return { text: out, n: n };
}

/** 「リンク置き換え表」に従って、シート1の本文のリンクを差し替える */
function applyOldSheetLinks() {
  if (!checkAdmin_(Session.getActiveUser().getEmail().toLowerCase())) throw new Error("Unauthorized.");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("System is busy.");
  try {
    beginBackupBatch_();
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_MAIN);
    const map = getLinkMap_();
    const base = ScriptApp.getService().getUrl();
    let replaced = 0, pages = 0;
    readAllRecords_(sheet).forEach(x => {
      if (!x.rec) return;
      const res = replaceOldLinks_(JSON.stringify(x.rec), map, base);
      if (!res.n) return;
      const rec = JSON.parse(res.text);
      delete rec.status; delete rec.rowId;
      backupData_('LINK_REPLACE', x.row, x.raw);
      rewriteRowRecord_(sheet, x.row, rec, {});
      replaced += res.n; pages++;
    });
    SpreadsheetApp.flush();
    bumpCache_();
    return { status: "success", replaced: replaced, pages: pages };
  } finally { flushBackups_(); lock.releaseLock(); }
}

// ==========================================
// ★バックアップシートの整理: 1年以上前の記録を1日1回だけ消す(裏の処理で実行)
// ==========================================
function pruneBackups_() {
  const props = PropertiesService.getScriptProperties();
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy/MM/dd');
  if (props.getProperty('BACKUP_PRUNED_ON') === today) return 0;
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_BACKUP);
  if (!sh || sh.getLastRow() < 3) { props.setProperty('BACKUP_PRUNED_ON', today); return 0; }
  const cutoff = new Date(); cutoff.setFullYear(cutoff.getFullYear() - 1);
  const stamps = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  // 追記順(古い順)に並んでいるので、先頭から1年以上前のものを数える
  let n = 0;
  for (; n < stamps.length; n++) {
    const v = stamps[n][0];
    const d = v instanceof Date ? v : new Date(String(v).replace(/\//g, '-').replace(' ', 'T'));
    if (isNaN(d) || d >= cutoff) break;
  }
  if (n > 0) sh.deleteRows(2, n);
  props.setProperty('BACKUP_PRUNED_ON', today);   // 削除が終わってから記録する(失敗したら次に開いた時にやり直す)
  return n;
}


// 統合で消した行(from)を指すポータル内リンクを、残した行(to)へ付け替える
function redirectPortalLinks_(sheet, from, to) {
  const re = new RegExp('(\\?id=)' + from + '(?![0-9])', 'g');
  const lastCol = sheet.getLastColumn();
  readAllRecords_(sheet).forEach(x => {
    if (!x.rec) return;
    const json = JSON.stringify(x.rec);
    if (!re.test(json)) return;
    re.lastIndex = 0;
    const rec = JSON.parse(json.replace(re, '$1' + to));
    delete rec.status; delete rec.rowId;
    rewriteRowRecord_(sheet, x.row, rec, {});
  });
  // 置き換え表の行番号も付け替える
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LINK_MAP_SHEET);
  if (sh && sh.getLastRow() > 1) {
    const g = sh.getRange(2, 7, sh.getLastRow() - 1, 1).getValues();
    let changed = false;
    g.forEach(r => { if (parseInt(r[0], 10) === from) { r[0] = String(to); changed = true; } });
    if (changed) sh.getRange(2, 7, g.length, 1).setValues(g);
  }
}


// プランの行を標準の形(A〜K列のメタ情報＋L列以降に本文JSON)で書き直す
function writeStandardRow_(sheet, rowNum, rec, updatedAt) {
  const json = JSON.stringify(rec);
  const chunks = [];
  for (let i = 0; i < json.length; i += 45000) chunks.push(json.substring(i, i + 45000));
  const values = [rec.area || '', rec.country || '', rec.city || '', rec.cat || '', rec.title || '', rec.season_year || '',
    rec.season_type || '', rec.is_draft === 'true' ? 'true' : 'false', updatedAt || '', rec.tags || '', rec.product_url || ''].concat(chunks);
  if (sheet.getMaxColumns() < values.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), values.length - sheet.getMaxColumns());
  sheet.getRange(rowNum, 1, 1, Math.max(sheet.getLastColumn(), values.length)).clearContent();
  const range = sheet.getRange(rowNum, 1, 1, values.length);
  range.setNumberFormat('@');
  range.setValues([values]);
}
