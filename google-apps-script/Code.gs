/**
 * Tareq AR → Google Sheets
 * Deploy as Web app: Execute as Me, access Anyone.
 * Supports saving and reading visitor messages using JSONP GET.
 */

const SPREADSHEET_ID = '1LeUjcF4rNjQD9cL-u-ZeGZa0wUTl3BwFieR1vzxb8i4';
const SHEET_NAME = 'Ideas';
const MAX_MESSAGE_LENGTH = 140;
const MAX_DISPLAY_MESSAGES = 100;


// ==========================================
// 1. HANDLE GET REQUESTS
// ==========================================

function doGet(e) {
  const params = (e && e.parameter) || {};
  const callback = String(params.callback || '');

  if (!/^tareqCallback_[A-Za-z0-9_]+$/.test(callback)) {
    return ContentService
      .createTextOutput('Invalid callback')
      .setMimeType(ContentService.MimeType.TEXT);
  }

  let result;

  try {
    if (params.action === 'list') {
      result = listIdeas_();
    } else {
      result = saveIdea_(params);
    }
  } catch (error) {
    console.error(error && error.stack ? error.stack : error);

    result = {
      ok: false,
      message: params.action === 'list'
        ? 'تعذّر تحميل الأفكار حالياً.'
        : 'تعذّر حفظ المشاركة حالياً. حاول مرة ثانية.'
    };
  }

  const json = JSON.stringify(result).replace(/</g, '\\u003c');

  return ContentService
    .createTextOutput(callback + '(' + json + ');')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}


// ==========================================
// 2. HANDLE POST REQUESTS
// ==========================================

function doPost() {
  return ContentService
    .createTextOutput('Use the supported JSONP GET endpoint.')
    .setMimeType(ContentService.MimeType.TEXT);
}


// ==========================================
// 3. SAVE VISITOR MESSAGE
// ==========================================

function saveIdea_(params) {

  if (
    !SPREADSHEET_ID ||
    SPREADSHEET_ID === '1LeUjcF4rNjQD9cL-u-ZeGZa0wUTl3BwFieR1vzxb8i4'
  ) {
    throw new Error('Configure SPREADSHEET_ID in Code.gs first.');
  }

  if (String(params.honeypot || '').trim()) {
    return {
      ok: false,
      message: 'تعذّر إرسال المشاركة.'
    };
  }

  const idea = String(params.idea || '').trim();
  const submissionId = String(params.submissionId || '').trim();
  const visitorToken = String(params.visitorToken || '').trim();

  if (!idea) {
    return {
      ok: false,
      message: 'اكتب فكرتك أولاً.'
    };
  }

  if (idea.length > MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      message: 'الحد الأقصى 140 حرفاً.'
    };
  }

  if (!/^[A-Za-z0-9_-]{12,100}$/.test(submissionId)) {
    return {
      ok: false,
      message: 'معرّف المشاركة غير صالح.'
    };
  }

  if (!/^[A-Za-z0-9_-]{16,100}$/.test(visitorToken)) {
    return {
      ok: false,
      message: 'تعذّر التحقق من الجلسة.'
    };
  }

  const lock = LockService.getScriptLock();

  lock.waitLock(10000);

  try {

    const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);

    let sheet = spreadsheet.getSheetByName(SHEET_NAME);

    if (!sheet) {

      sheet = spreadsheet.insertSheet(SHEET_NAME);

      sheet.appendRow([
        'Unique ID',
        'Visitor message',
        'Submission timestamp'
      ]);

      sheet.setFrozenRows(1);

    } else if (sheet.getLastRow() === 0) {

      sheet.appendRow([
        'Unique ID',
        'Visitor message',
        'Submission timestamp'
      ]);

      sheet.setFrozenRows(1);
    }


    // Prevent duplicate submissions.

    const lastRow = sheet.getLastRow();

    if (lastRow > 1) {

      const found = sheet
        .getRange(2, 1, lastRow - 1, 1)
        .createTextFinder(submissionId)
        .matchEntireCell(true)
        .findNext();

      if (found) {
        return {
          ok: true,
          duplicate: true,
          message: 'تم حفظ المشاركة سابقاً.'
        };
      }
    }


    // Prevent repeated submissions within 10 seconds.

    const cache = CacheService.getScriptCache();

    const throttleKey =
      'visitor_' +
      Utilities.base64EncodeWebSafe(visitorToken).slice(0, 48);

    if (cache.get(throttleKey)) {
      return {
        ok: false,
        message: 'انتظر قليلاً قبل إرسال فكرة أخرى.'
      };
    }


    // Protect Google Sheets from formula injection.

    const safeIdea = /^[=+\-@\t\r]/.test(idea)
      ? "'" + idea
      : idea;

    const timestamp = new Date();


    // Save the message.

    sheet.appendRow([
      submissionId,
      safeIdea,
      timestamp
    ]);

    cache.put(throttleKey, '1', 10);

    return {
      ok: true,
      id: submissionId,
      message: 'تم حفظ فكرتك بنجاح.'
    };

  } finally {

    lock.releaseLock();

  }
}


// ==========================================
// 4. GET VISITOR MESSAGES FOR AR BUBBLES
// ==========================================

function listIdeas_() {

  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);

  const sheet = spreadsheet.getSheetByName(SHEET_NAME);

  const lastRow = sheet ? sheet.getLastRow() : 0;

  if (lastRow < 2) {
    return {
      ok: true,
      messages: []
    };
  }


  // Read the latest 100 rows.

  const count = Math.min(
    MAX_DISPLAY_MESSAGES,
    lastRow - 1
  );


  // Read column B only: Visitor message.

  const messages = sheet
    .getRange(
      lastRow - count + 1,
      2,
      count,
      1
    )
    .getDisplayValues()
    .reverse()
    .map(function(row) {

      return String(row[0] || '')
        .trim()
        .slice(0, MAX_MESSAGE_LENGTH);

    })
    .filter(Boolean);


  // Return visitor messages to the AR website.

  return {
    ok: true,
    messages: messages
  };
}


// ==========================================
// 5. INITIAL GOOGLE SHEETS SETUP
// ==========================================

function setupSheet() {

  if (
    !SPREADSHEET_ID ||
    SPREADSHEET_ID === '1LeUjcF4rNjQD9cL-u-ZeGZa0wUTl3BwFieR1vzxb8i4'
  ) {
    throw new Error('Set SPREADSHEET_ID first.');
  }

  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);

  let sheet = spreadsheet.getSheetByName(SHEET_NAME);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(SHEET_NAME);
  }

  if (sheet.getLastRow() === 0) {

    sheet.appendRow([
      'Unique ID',
      'Visitor message',
      'Submission timestamp'
    ]);

  }

  sheet.setFrozenRows(1);

  sheet.getRange('A:A').setNumberFormat('@');

  sheet.getRange('C:C').setNumberFormat(
    'yyyy-mm-dd hh:mm:ss'
  );
}
