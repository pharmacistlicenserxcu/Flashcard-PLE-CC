/**
 * =========================================================================
 * 🧬 PharmaCU Flashcard Private — Blazing Fast Live Web App API (Code.gs)
 * =========================================================================
 * ติดตั้งใน Google Sheet: Extensions (ส่วนขยาย) > Apps Script
 * =========================================================================
 */

function doGet(e) {
  try {
    const params = e ? e.parameter : {};
    const action = params.action || 'getCards';
    const sheetName = params.sheet || '16. Others & Toxic';

    // 1. Action: Ping ตรวจสอบสถานะการเชื่อมต่อ (เสี้ยววินาที)
    if (action === 'ping') {
      return jsonResponse_({ success: true, imageEditsVersion: 1, message: 'PharmaCU Flashcard API is Live 🚀', timestamp: new Date().toISOString() });
    }

    // 1.1 Action: แก้ไข/อัปเดต Flashcard (GET Fallback)
    if (action === 'updateCard' || action === 'updateQuestion') {
      return jsonResponse_(handleCardUpdate_(params));
    }

    // 1.2 Action: เพิ่ม Flashcard ใหม่ (GET Fallback)
    if (action === 'addCard' || action === 'createCard') {
      return jsonResponse_(handleAddCard_(params));
    }

    // 1.3 Action: ลบ Flashcard (GET Fallback)
    if (action === 'deleteCard' || action === 'removeCard') {
      return jsonResponse_(handleDeleteCard_(params));
    }

    // 2. Action: ดึงข้อมูลการ์ดทั้งหมดในแผ่นชีตที่ระบุ (เร็วมาก < 1 วินาที)
    if (action === 'getCards') {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const sheet = ss.getSheetByName(sheetName);
      if (!sheet) return jsonResponse_({ success: false, error: 'Sheet not found: ' + sheetName });

      const lastRow = sheet.getLastRow();
      if (lastRow < 3) return jsonResponse_({ success: true, count: 0, cards: [] });

      // ดึงข้อมูลทั้งตารางในครั้งเดียว (เร็วมาก)
      const range = sheet.getRange(3, 1, lastRow - 2, 9);
      const values = range.getValues();
      const formulas = range.getFormulas();
      const drawingCells = new Set(sheet.getImages().map(image => image.getAnchorCell().getA1Notation()));
      let inCellImages;
      const readImage = (value, formula, row, col, letter) => {
        const url = resolveImageUrl_(value, formula);
        if (url) return { url, resolved: true };
        if (!value && !formula && !drawingCells.has(letter + row)) return { url: '', resolved: true };

        if (!inCellImages) inCellImages = getCachedInCellImages_();
        const embedded = inCellImages[sheetName + '_r' + row + '_c' + col] || '';
        return { url: embedded, resolved: Boolean(embedded) };
      };

      const cards = [];
      for (let i = 0; i < values.length; i++) {
        const rowNum = i + 3;
        const row = values[i];

        const itemNo = String(row[0] || '').trim();
        const questionText = String(row[1] || '').trim();
        const answerText = String(row[3] || '').trim();
        const subtopic = String(row[5] || '').trim();
        const note = String(row[6] || '').trim();
        const track = String(row[7] || 'Clinic').trim();

        if (!itemNo && !questionText) continue;

        // ดึง Image URL สำหรับคำถาม (Column C)
        const questionImage = readImage(row[2], formulas[i][2], rowNum, 2, 'C');

        // ดึง Image URL สำหรับเฉลย (Column E)
        const answerImage = readImage(row[4], formulas[i][4], rowNum, 4, 'E');

        cards.push({
          id: sheetName + '::' + rowNum,
          itemNo: itemNo || String(cards.length + 1),
          group: sheetName,
          subTopic: subtopic || sheetName,
          track: track,
          question: questionText,
          questionImage: questionImage.url,
          questionImageResolved: questionImage.resolved,
          answer: answerText,
          answerImage: answerImage.url,
          answerImageResolved: answerImage.resolved,
          note: note,
          mainCategory: String(row[8] || '').trim()
        });
      }

      return jsonResponse_({ success: true, sheet: sheetName, count: cards.length, cards: cards });
    }

    // 3. Action: บังคับ Refresh รูปภาพในเซลล์ใหม่ทั้งหมด
    if (action === 'refreshImages') {
      CacheService.getScriptCache().remove('in_cell_images_map');
      const freshImages = getCachedInCellImages_();
      return jsonResponse_({ success: true, message: 'In-cell images refreshed', count: Object.keys(freshImages).length, images: freshImages });
    }

    // 4. Action: บันทึกผลการประเมิน Subtopic
    if (action === 'submitSubtopicEvaluation') {
      return jsonResponse_(handleSubtopicEvaluation_(params));
    }

    // 5. Action: บันทึกรายงานปัญหาข้อสอบรายข้อ
    if (action === 'reportCardIssue') {
      return jsonResponse_(handleCardIssueReport_(params));
    }

    // 6. Action: ดึงประวัติรายการแจ้งปัญหาข้อสอบและสถานะ
    if (action === 'getReportHistory') {
      return jsonResponse_(handleGetReportHistory_());
    }

    // 7. Action: โหลดเซฟเกม Fire Emblem GBA (Cloud Sync)
    if (action === 'feCloudRead') {
      return jsonResponse_(handleFeCloudRead_(params));
    }

    return jsonResponse_({ success: true, message: 'PharmaCU Flashcard API is Live 🚀', timestamp: new Date().toISOString() });
  } catch (err) {
    return jsonResponse_({ success: false, error: err.toString() });
  }
}

/**
 * รองรับการส่งข้อมูลผ่าน HTTP POST จาก Web App
 */
function doPost(e) {
  try {
    let data = {};
    if (e && e.postData && e.postData.contents) {
      try {
        data = JSON.parse(e.postData.contents);
      } catch (jsonErr) {
        data = e.parameter || {};
      }
    } else if (e && e.parameter) {
      data = e.parameter;
    }

    const action = data.action || '';
    if ((action === 'feCloudRead' || action === 'feCloudWrite') && data.username && !data.token) {
      if (action === 'feCloudRead') return jsonResponse_(handleFeCloudRead_(data));
      return jsonResponse_(handleFeCloudWrite_(data));
    }
    if (/^feCloud/.test(action)) {
      return jsonResponse_(handleFECloud_(data));
    }
    if (action === 'ping') {
      return jsonResponse_({ success: true, message: 'PharmaCU Flashcard API is Live 🚀 (POST)', timestamp: new Date().toISOString() });
    }
    if (action === 'updateCard' || action === 'updateQuestion') {
      return jsonResponse_(handleCardUpdate_(data));
    }
    if (action === 'addCard' || action === 'createCard') {
      return jsonResponse_(handleAddCard_(data));
    }
    if (action === 'insertCard') {
      return jsonResponse_(handleInsertCard_(data));
    }
    if (action === 'deleteCard' || action === 'removeCard') {
      return jsonResponse_(handleDeleteCard_(data));
    }
    if (action === 'submitSubtopicEvaluation') {
      return jsonResponse_(handleSubtopicEvaluation_(data));
    }
    if (action === 'reportCardIssue') {
      return jsonResponse_(handleCardIssueReport_(data));
    }
    if (action === 'getReportHistory') {
      return jsonResponse_(handleGetReportHistory_());
    }
    if (action === 'feCloudRead') {
      return jsonResponse_(handleFeCloudRead_(data));
    }
    if (action === 'feCloudWrite') {
      return jsonResponse_(handleFeCloudWrite_(data));
    }

    return jsonResponse_({ success: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse_({ success: false, error: err.toString() });
  }
}

/**
 * Public wrappers for google.script.run (cannot call functions with trailing underscore)
 */
function updateCard(data) {
  return handleCardUpdate_(data);
}

function updateQuestion(data) {
  return handleCardUpdate_(data);
}

function addCard(data) {
  return handleAddCard_(data);
}

function insertCard(data) {
  return handleInsertCard_(data);
}

function deleteCard(data) {
  return handleDeleteCard_(data);
}

function submitSubtopicEvaluation(data) {
  return handleSubtopicEvaluation_(data);
}

function reportCardIssue(data) {
  return handleCardIssueReport_(data);
}

function getReportHistory() {
  return handleGetReportHistory_();
}

/**
 * ดึงประวัติรายการแจ้งปัญหาข้อสอบและสถานะการแก้ไขจากชีต Report_Cards
 */
function handleGetReportHistory_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Report_Cards');
  if (!sheet) return { success: true, count: 0, reports: [] };

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { success: true, count: 0, reports: [] };

  const values = sheet.getRange(2, 1, lastRow - 1, 10).getValues();
  const reports = [];
  
  // เรียงลำดับจากล่าสุดไปเก่าสุด (Newest first)
  for (let i = values.length - 1; i >= 0; i--) {
    const r = values[i];
    if (!r[0] && !r[6] && !r[8]) continue;
    reports.push({
      timestamp: String(r[0] || ''),
      track: String(r[1] || ''),
      category: String(r[2] || ''),
      subtopic: String(r[3] || ''),
      itemNo: String(r[4] || ''),
      cardId: String(r[5] || ''),
      question: String(r[6] || ''),
      issueType: String(r[7] || ''),
      detail: String(r[8] || ''),
      status: String(r[9] || 'Pending (รอดำเนินการ)')
    });
  }

  return { success: true, count: reports.length, reports: reports };
}

/**
 * บันทึกผลการประเมิน Subtopic ลงในชีต Evaluation_Subtopics
 */
function handleSubtopicEvaluation_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName('Evaluation_Subtopics');
  if (!sheet) {
    sheet = ss.insertSheet('Evaluation_Subtopics');
    sheet.appendRow([
      "Timestamp (วัน-เวลา)",
      "Track (สายวิชา)",
      "Category (หมวดหมู่)",
      "Subtopic (หัวข้อย่อย)",
      "ความถูกต้องและตรงประเด็น (1-5)",
      "ความชัดเจนและเข้าใจง่าย (1-5)",
      "ประโยชน์และการช่วยกระตุ้นการจำ (1-5)",
      "คะแนนเฉลี่ย",
      "ข้อเสนอแนะเพิ่มเติม"
    ]);
    sheet.getRange(1, 1, 1, 9).setFontWeight("bold").setBackground("#1e3a8a").setFontColor("#ffffff");
    sheet.setFrozenRows(1);
  }

  const timestamp = data.timestamp || Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss");
  const track = String(data.track || '').trim();
  const category = String(data.category || '').trim();
  const subtopic = String(data.subtopic || '').trim();
  const accuracy = Number(data.accuracy || 0);
  const clarity = Number(data.clarity || 0);
  const utility = Number(data.utility || 0);
  const avg = Number(((accuracy + clarity + utility) / 3).toFixed(2));
  const comment = String(data.comment || '').trim();

  sheet.appendRow([
    timestamp,
    track,
    category,
    subtopic,
    accuracy,
    clarity,
    utility,
    avg,
    comment
  ]);

  return {
    success: true,
    message: "บันทึกผลการประเมินเรียบร้อยแล้ว ขอบคุณสำหรับความคิดเห็นครับ! ⭐"
  };
}

/**
 * ════════════════════════════════════════════════════════════════════════
 * ✏️ อัปเดตและแก้ไข Flashcard แบบ Real-time (Admin Only) พร้อม Audit Trail
 * ════════════════════════════════════════════════════════════════════════
 */
function handleCardUpdate_(data) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const cardId = String(data.cardId || data.id || data.questionId || '').trim();
    if (!cardId || !cardId.includes('::')) {
      return { success: false, error: 'Card ID รูปแบบไม่ถูกต้อง (ต้องเป็น SheetName::RowNumber): ' + cardId };
    }

    const parts = cardId.split('::');
    const sheetName = parts[0].trim();
    const rowNum = parseInt(parts[1], 10);

    if (isNaN(rowNum) || rowNum < 3) {
      return { success: false, error: 'เลขแถวไม่ถูกต้อง (ต้องเป็นแถวที่ 3 ขึ้นไป): ' + rowNum };
    }

    const targetSheet = ss.getSheetByName(sheetName);
    if (!targetSheet) {
      return { success: false, error: 'ไม่พบชีตเป้าหมาย: ' + sheetName };
    }

    // ดึงข้อมูลเดิมเพื่อทำ Audit Trail (คอลัมน์ A ถึง I)
    const oldValues = targetSheet.getRange(rowNum, 1, 1, 9).getValues()[0];

    // บันทึกลง Log_Card_Edits (Audit Trail)
    let logSheet = ss.getSheetByName('Log_Card_Edits');
    if (!logSheet) {
      logSheet = ss.insertSheet('Log_Card_Edits');
      logSheet.appendRow([
        "Timestamp (เวลาไทย)", "Editor", "Card ID", "Sheet Name", "Row Number",
        "Old Question", "New Question", "Old Answer", "New Answer",
        "Old Subtopic", "New Subtopic", "Status"
      ]);
      logSheet.getRange(1, 1, 1, 12).setFontWeight("bold").setBackground("#0284c7").setFontColor("#ffffff");
      logSheet.setFrozenRows(1);
    }

    const thaiTimestamp = Utilities.formatDate(new Date(), "Asia/Bangkok", "dd/MM/yyyy HH:mm:ss");
    const editor = String(data.editorName || data.editorUsername || 'Admin');
    const newQuestion = String(data.question || '').replace(/\*\*/g, '').trim();
    const newAnswer = String(data.answer || data.explanation || '').replace(/\*\*/g, '').replace(/<br\s*\/?>/gi, '\n').trim();
    const newQImg = prepareCardImageEdit_(data.questionImageAction, data.questionImage, sheetName, rowNum, 'Q');
    const newAImg = prepareCardImageEdit_(data.answerImageAction, data.answerImage, sheetName, rowNum, 'A');

    const newSubtopic = String(data.subtopic || data.subTopic || '').replace(/\*\*/g, '').trim();
    const newNote = String(data.note || '').replace(/\*\*/g, '').trim();
    const newTrack = String(data.track || 'Clinic').trim();
    const newItemNo = (data.itemNo != null && String(data.itemNo).trim() !== '') ? String(data.itemNo).trim() : String(oldValues[0] || (rowNum - 2));

    logSheet.appendRow([
      thaiTimestamp,
      editor,
      cardId,
      sheetName,
      rowNum,
      String(oldValues[1] || '').substring(0, 200),
      newQuestion.substring(0, 200),
      String(oldValues[3] || '').substring(0, 200),
      newAnswer.substring(0, 200),
      String(oldValues[5] || ''),
      newSubtopic,
      "Updated"
    ]);

    // Write only the image cells the editor explicitly changed. Rewriting a
    // CellImage value or a formula's displayed value can destroy the original.
    targetSheet.getRange(rowNum, 1, 1, 2).setValues([[newItemNo, newQuestion]]);
    targetSheet.getRange(rowNum, 4).setValue(newAnswer);
    targetSheet.getRange(rowNum, 6, 1, 3).setValues([[newSubtopic, newNote, newTrack]]);
    if (data.mainCategory != null || data.category != null) {
      targetSheet.getRange(rowNum, 9).setValue(String(data.mainCategory ?? data.category).trim());
    }
    if (newQImg !== undefined) writeCardImage_(targetSheet, rowNum, 3, newQImg);
    if (newAImg !== undefined) writeCardImage_(targetSheet, rowNum, 5, newAImg);
    if (newQImg !== undefined || newAImg !== undefined) {
      CacheService.getScriptCache().remove('in_cell_images_map');
    }

    const result = {
      success: true,
      message: `บันทึก Flashcard ลง Google Sheet แถวที่ ${rowNum} สำเร็จแล้ว`,
      cardId: cardId,
      sheet: sheetName,
      row: rowNum
    };
    if (newQImg !== undefined) result.questionImage = newQImg;
    if (newAImg !== undefined) result.answerImage = newAImg;
    return result;
  } catch (err) {
    return { success: false, error: 'บันทึกลง Google Sheet ล้มเหลว: ' + err.toString() };
  }
}

/**
 * ════════════════════════════════════════════════════════════════════════
 * ➕ สร้าง Flashcard ใหม่ลงในหมวดหมู่ที่เลือก (Admin Only)
 * ════════════════════════════════════════════════════════════════════════
 */
function handleAddCard_(data) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheetName = String(data.sheetName || data.group || data.category || '').trim();
    if (!sheetName) {
      return { success: false, error: 'กรุณาระบุชื่อชีตหมวดวิชาที่ต้องการเพิ่ม Flashcard' };
    }

    let targetSheet = ss.getSheetByName(sheetName);
    if (!targetSheet) {
      return { success: false, error: 'ไม่พบชีตเป้าหมาย: ' + sheetName };
    }

    const lastRow = targetSheet.getLastRow();
    const actualRow = Math.max(lastRow + 1, 3);

    // คำนวณ Item No ถัดไป
    let nextItemNo = 1;
    if (actualRow > 3) {
      const prevVal = targetSheet.getRange(actualRow - 1, 1).getValue();
      const parsed = parseInt(prevVal, 10);
      nextItemNo = isNaN(parsed) ? (actualRow - 2) : (parsed + 1);
    }
    if (data.itemNo != null && String(data.itemNo).trim() !== '') {
      nextItemNo = String(data.itemNo).trim();
    }

    const thaiTimestamp = Utilities.formatDate(new Date(), "Asia/Bangkok", "dd/MM/yyyy HH:mm:ss");
    const editor = String(data.editorName || data.editorUsername || 'Admin');
    const newQuestion = String(data.question || '').replace(/\*\*/g, '').trim();
    const newAnswer = String(data.answer || data.explanation || '').replace(/\*\*/g, '').replace(/<br\s*\/?>/gi, '\n').trim();
    let newQImg = String(data.questionImage || '').trim();
    let newAImg = String(data.answerImage || '').trim();

    // หากส่งรูปมาเป็น Base64 ให้เซฟลง Google Drive โฟลเดอร์ PLE_Flashcard_Images
    if (newQImg.startsWith('data:image/')) {
      newQImg = saveBase64ImageToDrive_(newQImg, sheetName, actualRow, 'Q');
    }
    if (newAImg.startsWith('data:image/')) {
      newAImg = saveBase64ImageToDrive_(newAImg, sheetName, actualRow, 'A');
    }

    const newSubtopic = String(data.subtopic || data.subTopic || sheetName).replace(/\*\*/g, '').trim();
    const newNote = String(data.note || '').replace(/\*\*/g, '').trim();
    const newTrack = String(data.track || 'Clinic').trim();
    const newCardId = `${sheetName}::${actualRow}`;

    // บันทึกลง Log_Card_Edits
    let logSheet = ss.getSheetByName('Log_Card_Edits');
    if (!logSheet) {
      logSheet = ss.insertSheet('Log_Card_Edits');
      logSheet.appendRow([
        "Timestamp (เวลาไทย)", "Editor", "Card ID", "Sheet Name", "Row Number",
        "Old Question", "New Question", "Old Answer", "New Answer",
        "Old Subtopic", "New Subtopic", "Status"
      ]);
      logSheet.getRange(1, 1, 1, 12).setFontWeight("bold").setBackground("#0284c7").setFontColor("#ffffff");
      logSheet.setFrozenRows(1);
    }

    logSheet.appendRow([
      thaiTimestamp,
      editor,
      newCardId,
      sheetName,
      actualRow,
      "-",
      newQuestion.substring(0, 200),
      "-",
      newAnswer.substring(0, 200),
      "-",
      newSubtopic,
      "Created"
    ]);

    const qImgCellValue = (newQImg && newQImg.startsWith('http')) ? `=IMAGE("${newQImg}")` : newQImg;
    const aImgCellValue = (newAImg && newAImg.startsWith('http')) ? `=IMAGE("${newAImg}")` : newAImg;

    const newMainCategory = String(data.mainCategory || data.category || sheetName).trim();

    const newRow = [
      nextItemNo,
      newQuestion,
      qImgCellValue,
      newAnswer,
      aImgCellValue,
      newSubtopic,
      newNote,
      newTrack,
      newMainCategory
    ];

    targetSheet.getRange(actualRow, 1, 1, 9).setValues([newRow]);

    return {
      success: true,
      message: `สร้าง Flashcard ใหม่ในชีต ${sheetName} แถวที่ ${actualRow} สำเร็จแล้ว 🎉`,
      cardId: newCardId,
      sheet: sheetName,
      row: actualRow,
      itemNo: nextItemNo,
      questionImage: newQImg,
      answerImage: newAImg
    };
  } catch (err) {
    return { success: false, error: 'สร้าง Flashcard ล้มเหลว: ' + err.toString() };
  }
}

/**
 * ════════════════════════════════════════════════════════════════════════
 * ➕ แทรก Flashcard ใหม่ถัดจากแถวที่ระบุ (Insert Row After — Admin Only)
 * ════════════════════════════════════════════════════════════════════════
 */
function handleInsertCard_(data) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheetName = String(data.sheetName || data.group || '').trim();
    const afterRow = parseInt(data.afterRow || 0, 10);
    if (!sheetName) {
      return { success: false, error: 'กรุณาระบุชื่อชีตเป้าหมาย' };
    }
    const targetSheet = ss.getSheetByName(sheetName);
    if (!targetSheet) {
      return { success: false, error: 'ไม่พบชีตเป้าหมาย: ' + sheetName };
    }
    const insertAtBase = (!isNaN(afterRow) && afterRow >= 2) ? afterRow : Math.max(targetSheet.getLastRow(), 2);
    targetSheet.insertRowAfter(insertAtBase);
    CacheService.getScriptCache().remove('in_cell_images_map');
    const actualRow = insertAtBase + 1;

    let nextItemNo = String(data.itemNo || '').trim();
    if (!nextItemNo) {
      const prevVal = targetSheet.getRange(insertAtBase, 1).getValue();
      const parsed = parseInt(prevVal, 10);
      nextItemNo = isNaN(parsed) ? String(actualRow - 2) : `${parsed}a`;
    }

    const thaiTimestamp = Utilities.formatDate(new Date(), "Asia/Bangkok", "dd/MM/yyyy HH:mm:ss");
    const editor = String(data.editorName || data.editorUsername || 'Admin');
    const newQuestion = String(data.question || '').replace(/\*\*/g, '').trim();
    const newAnswer = String(data.answer || data.explanation || '').replace(/\*\*/g, '').replace(/<br\s*\/?>/gi, '\n').trim();
    let newQImg = String(data.questionImage || '').trim();
    let newAImg = String(data.answerImage || '').trim();

    if (newQImg.startsWith('data:image/')) {
      newQImg = saveBase64ImageToDrive_(newQImg, sheetName, actualRow, 'Q');
    }
    if (newAImg.startsWith('data:image/')) {
      newAImg = saveBase64ImageToDrive_(newAImg, sheetName, actualRow, 'A');
    }

    const newSubtopic = String(data.subtopic || data.subTopic || sheetName).replace(/\*\*/g, '').trim();
    const newNote = String(data.note || '').replace(/\*\*/g, '').trim();
    const newTrack = String(data.track || 'Clinic').trim();
    const newMainCategory = String(data.mainCategory || data.category || sheetName).trim();
    const newCardId = `${sheetName}::${actualRow}`;

    const qImgCellValue = (newQImg && newQImg.startsWith('http')) ? `=IMAGE("${newQImg}")` : newQImg;
    const aImgCellValue = (newAImg && newAImg.startsWith('http')) ? `=IMAGE("${newAImg}")` : newAImg;

    targetSheet.getRange(actualRow, 1, 1, 9).setValues([[
      nextItemNo, newQuestion, qImgCellValue, newAnswer, aImgCellValue,
      newSubtopic, newNote, newTrack, newMainCategory
    ]]);

    let logSheet = ss.getSheetByName('Log_Card_Edits');
    if (logSheet) {
      logSheet.appendRow([
        thaiTimestamp, editor, newCardId, sheetName, actualRow,
        "-", newQuestion.substring(0, 200), "-", newAnswer.substring(0, 200),
        "-", newSubtopic, "Inserted"
      ]);
    }

    return {
      success: true,
      message: `แทรก Flashcard ในชีต ${sheetName} แถวที่ ${actualRow} สำเร็จแล้ว`,
      cardId: newCardId,
      sheet: sheetName,
      row: actualRow,
      itemNo: nextItemNo,
      questionImage: newQImg,
      answerImage: newAImg
    };
  } catch (err) {
    return { success: false, error: 'แทรก Flashcard ล้มเหลว: ' + err.toString() };
  }
}

/**
 * ════════════════════════════════════════════════════════════════════════
 * 🗑️ ลบ Flashcard ออกจาก Google Sheet (Admin Only) พร้อม Audit Log
 * ════════════════════════════════════════════════════════════════════════
 */
function handleDeleteCard_(data) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const cardId = String(data.cardId || data.id || '').trim();
    if (!cardId || !cardId.includes('::')) {
      return { success: false, error: 'Card ID รูปแบบไม่ถูกต้อง: ' + cardId };
    }

    const parts = cardId.split('::');
    const sheetName = parts[0].trim();
    const rowNum = parseInt(parts[1], 10);

    if (isNaN(rowNum) || rowNum < 3) {
      return { success: false, error: 'เลขแถวไม่ถูกต้อง (ต้อง >= 3): ' + rowNum };
    }

    const targetSheet = ss.getSheetByName(sheetName);
    if (!targetSheet) {
      return { success: false, error: 'ไม่พบชีตเป้าหมาย: ' + sheetName };
    }

    // ดึง Snapshot ข้อมูลเดิมก่อนลบ
    const oldValues = targetSheet.getRange(rowNum, 1, 1, 8).getValues()[0];

    let logSheet = ss.getSheetByName('Log_Card_Edits');
    if (logSheet) {
      const thaiTimestamp = Utilities.formatDate(new Date(), "Asia/Bangkok", "dd/MM/yyyy HH:mm:ss");
      const editor = String(data.editorName || data.editorUsername || 'Admin');
      logSheet.appendRow([
        thaiTimestamp,
        editor,
        cardId,
        sheetName,
        rowNum,
        String(oldValues[1] || '').substring(0, 200),
        "[DELETED]",
        String(oldValues[3] || '').substring(0, 200),
        "-",
        String(oldValues[5] || ''),
        "-",
        "Deleted"
      ]);
    }

    // ลบแถวออกจากชีต
    targetSheet.deleteRow(rowNum);
    CacheService.getScriptCache().remove('in_cell_images_map');

    return {
      success: true,
      message: `ลบ Flashcard รหัส ${cardId} ออกจาก Google Sheet เรียบร้อยแล้ว`,
      cardId: cardId,
      sheet: sheetName,
      row: rowNum
    };
  } catch (err) {
    return { success: false, error: 'ลบ Flashcard ล้มเหลว: ' + err.toString() };
  }
}

/**
 * บันทึกรายงานข้อผิดพลาดของข้อสอบลงในชีต Report_Cards
 */
function handleCardIssueReport_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName('Report_Cards');
  if (!sheet) {
    sheet = ss.insertSheet('Report_Cards');
    sheet.appendRow([
      "Timestamp (วัน-เวลา)",
      "Track (สายวิชา)",
      "Category (หมวดหมู่)",
      "Subtopic (หัวข้อย่อย)",
      "ข้อที่ (Item No)",
      "Card ID",
      "โจทย์คำถาม (ย่อ)",
      "ประเภทปัญหาที่พบ",
      "รายละเอียดข้อผิดพลาดที่แจ้ง",
      "สถานะการแก้ไข (Status)"
    ]);
    sheet.getRange(1, 1, 1, 10).setFontWeight("bold").setBackground("#991b1b").setFontColor("#ffffff");
    sheet.setFrozenRows(1);
  }

  const timestamp = data.timestamp || Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss");
  const track = String(data.track || '').trim();
  const category = String(data.category || '').trim();
  const subtopic = String(data.subtopic || '').trim();
  const itemNo = String(data.itemNo || '').trim();
  const cardId = String(data.cardId || '').trim();
  const question = String(data.question || '').replace(/<[^>]*>/g, '').trim().substring(0, 150);
  const issueType = String(data.issueType || 'ทั่วไป').trim();
  const detail = String(data.detail || '').trim();
  const status = "Pending (รอดำเนินการ)";

  sheet.appendRow([
    timestamp,
    track,
    category,
    subtopic,
    itemNo,
    cardId,
    question,
    issueType,
    detail,
    status
  ]);

  return {
    success: true,
    message: "ส่งรายงานข้อผิดพลาดเรียบร้อยแล้ว ทีมงานจะเร่งดำเนินการตรวจสอบครับ! 🚩"
  };
}

/**
 * ดึง Image URL อย่างฉลาด (รองรับทั้ง Object CellImage, URL ตรง, และ In-Cell Image Map)
 */
function resolveImageUrl_(value, formula) {
  const explicitUrl = normalizeCardImageUrl_(formula) || normalizeCardImageUrl_(value);
  if (explicitUrl) return explicitUrl;
  if (value && typeof value.getContentUrl === 'function') {
    try {
      return normalizeCardImageUrl_(value.getContentUrl());
    } catch(e) {}
  }
  return '';
}

function normalizeCardImageUrl_(value) {
  if (typeof value !== 'string') return '';
  let url = value.trim();
  if (url.startsWith('=')) {
    const formula = url.match(/^=\s*IMAGE\s*\(\s*"((?:""|[^"])*)"\s*(?=[,;)])/i);
    url = formula ? formula[1].replace(/""/g, '"').trim() : '';
  }
  const drive = url.match(/^https?:\/\/drive\.google\.com\/(?:file\/d\/([\w-]+)|(?:open|uc)\?[^#]*\bid=([\w-]+))/i);
  if (drive) return 'https://lh3.googleusercontent.com/d/' + (drive[1] || drive[2]);
  if (/^https?:\/\/[^\s<>"']+$/i.test(url) || /^(?:\.\/)?images\/[\w%./-]+$/.test(url)) return url;
  return '';
}

function prepareCardImageEdit_(action, value, sheetName, row, side) {
  if (action === 'remove') return '';
  if (action !== 'set') return undefined;
  const raw = typeof value === 'string' ? value.trim() : '';
  const url = /^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(raw)
    ? saveBase64ImageToDrive_(raw, sheetName, row, side)
    : normalizeCardImageUrl_(raw);
  if (!url) {
    throw new Error('บันทึกรูป' + (side === 'Q' ? 'คำถาม' : 'เฉลย') + 'ไม่สำเร็จ กรุณาตรวจลิงก์หรืออัปโหลดอีกครั้ง');
  }
  return url;
}

function writeCardImage_(sheet, row, col, url) {
  const cell = sheet.getRange(row, col);
  if (/^https?:\/\//i.test(url)) {
    cell.setFormula('=IMAGE("' + url.replace(/"/g, '""') + '")');
  } else if (url) {
    cell.setValue(url);
  } else {
    cell.clearContent();
  }
  for (const image of sheet.getImages()) {
    if (image.getAnchorCell().getA1Notation() === cell.getA1Notation()) image.remove();
  }
}

/**
 * บันทึกรูปภาพ Base64 ลงใน Google Drive โฟลเดอร์ PLE_Flashcard_Images พร้อมตั้งสิทธิ์ Public View
 * คืนค่าเป็น Direct Image URL: https://lh3.googleusercontent.com/d/{fileId}
 */
function saveBase64ImageToDrive_(base64Data, sheetName, rowNum, prefix) {
  if (!base64Data) return '';
  const s = String(base64Data).trim();
  if (!s.startsWith('data:image/')) {
    return s;
  }

  try {
    const parts = s.split(',');
    if (parts.length < 2) return '';
    const header = parts[0];
    const rawBase64 = parts[1];
    const mimeMatch = header.match(/:(.*?);/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const ext = (mimeType.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    const bytes = Utilities.base64Decode(rawBase64);
    const fileName = `PLE_FC_${prefix}_${sheetName.replace(/[^\w]/g, '_')}_R${rowNum}_${Date.now()}.${ext}`;
    const blob = Utilities.newBlob(bytes, mimeType, fileName);

    let folder = null;
    const folderName = 'PLE_Flashcard_Images';
    const iter = DriveApp.getFoldersByName(folderName);
    if (iter.hasNext()) {
      folder = iter.next();
    } else {
      folder = DriveApp.createFolder(folderName);
      try {
        folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch(e) {}
    }

    const file = folder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch(e) {}

    const fileId = file.getId();
    return `https://lh3.googleusercontent.com/d/${fileId}`;
  } catch(err) {
    console.error('Error saving image to Drive:', err);
    return '';
  }
}

/**
 * ดึง In-Cell Images Map พร้อมแคชใน CacheService (อายุ 6 ชั่วโมง)
 */
function getCachedInCellImages_() {
  const cache = CacheService.getScriptCache();
  const cachedJson = cache.get('in_cell_images_map');
  if (cachedJson) {
    try { return JSON.parse(cachedJson); } catch(e) {}
  }

  const freshMap = extractInCellImagesFromXlsx_();
  try {
    cache.put('in_cell_images_map', JSON.stringify(freshMap), 21600); // 6 hours
  } catch(e) {
    // ถ้าขนาดข้อมูลใหญ่เกินแคช ให้ข้าม
  }
  return freshMap;
}

/**
 * สกัดภาพที่แทรกในเซลล์ทั้งหมดผ่าน XLSX Stream
 */
function extractInCellImagesFromXlsx_() {
  const imagesMap = {};
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const url = 'https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx';
    const res = UrlFetchApp.fetch(url, {
      headers: { 'Authorization': 'Bearer ' + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200) return imagesMap;

    const zipBlobs = Utilities.unzip(res.getBlob().setContentType('application/zip'));
    const zipMap = {};
    for (let i = 0; i < zipBlobs.length; i++) zipMap[zipBlobs[i].getName()] = zipBlobs[i];

    const sheetFilesMap = {};
    if (zipMap['xl/workbook.xml'] && zipMap['xl/_rels/workbook.xml.rels']) {
      const wbDoc = XmlService.parse(zipMap['xl/workbook.xml'].getDataAsString());
      const wbRelsDoc = XmlService.parse(zipMap['xl/_rels/workbook.xml.rels'].getDataAsString());
      const sheets = wbDoc.getRootElement().getDescendants();
      const rIdToName = {};
      for (let i = 0; i < sheets.length; i++) {
        const el = sheets[i].asElement();
        if (el && el.getName() === 'sheet') {
          rIdToName[el.getAttribute('id', el.getNamespace('r')).getValue()] = el.getAttribute('name').getValue();
        }
      }
      const rels = wbRelsDoc.getRootElement().getDescendants();
      for (let i = 0; i < rels.length; i++) {
        const el = rels[i].asElement();
        if (el && el.getName() === 'Relationship') {
          const rId = el.getAttribute('Id').getValue();
          if (rIdToName[rId]) sheetFilesMap[el.getAttribute('Target').getValue()] = rIdToName[rId];
        }
      }
    }

    const drawingToSheet = {};
    for (const path in zipMap) {
      if (path.indexOf('xl/worksheets/_rels/') === 0 && path.indexOf('.rels') !== -1) {
        const sheetXmlPath = 'worksheets/' + path.replace('xl/worksheets/_rels/', '').replace('.rels', '');
        const sheetName = sheetFilesMap[sheetXmlPath];
        if (!sheetName) continue;
        const relsDoc = XmlService.parse(zipMap[path].getDataAsString());
        const rels = relsDoc.getRootElement().getDescendants();
        for (let i = 0; i < rels.length; i++) {
          const el = rels[i].asElement();
          if (el && el.getName() === 'Relationship') {
            const target = el.getAttribute('Target').getValue();
            if (target.indexOf('drawing') !== -1) drawingToSheet[target.split('/').pop()] = sheetName;
          }
        }
      }
    }

    for (const dName in drawingToSheet) {
      const sheetName = drawingToSheet[dName];
      const dPath = 'xl/drawings/' + dName;
      const dRelsPath = 'xl/drawings/_rels/' + dName + '.rels';
      if (!zipMap[dPath] || !zipMap[dRelsPath]) continue;

      const dRelsDoc = XmlService.parse(zipMap[dRelsPath].getDataAsString());
      const dRels = dRelsDoc.getRootElement().getDescendants();
      const mediaMap = {};
      for (let i = 0; i < dRels.length; i++) {
        const el = dRels[i].asElement();
        if (el && el.getName() === 'Relationship') {
          mediaMap[el.getAttribute('Id').getValue()] = 'xl/' + el.getAttribute('Target').getValue().replace('../', '');
        }
      }

      const dDoc = XmlService.parse(zipMap[dPath].getDataAsString());
      const anchors = dDoc.getRootElement().getChildren();
      for (let i = 0; i < anchors.length; i++) {
        let col = null, row = null, embedId = null;
        const descendants = anchors[i].getDescendants();
        for (let j = 0; j < descendants.length; j++) {
          const el = descendants[j].asElement();
          if (!el) continue;
          if (el.getName() === 'col' && col === null) col = parseInt(el.getText(), 10);
          else if (el.getName() === 'row' && row === null) row = parseInt(el.getText(), 10) + 1;
          else if (el.getName() === 'blip') {
            const attr = el.getAttribute('embed', el.getNamespace('r'));
            if (attr) embedId = attr.getValue();
          }
        }
        if (col !== null && row !== null && embedId && mediaMap[embedId]) {
          const blob = zipMap[mediaMap[embedId]];
          if (blob) {
            imagesMap[sheetName + '_r' + row + '_c' + col] = 'data:' + (blob.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(blob.getBytes());
          }
        }
      }
    }
  } catch (err) {
    Logger.log('In-cell error: ' + err);
  }
  return imagesMap;
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// =========================================================================
// FIRE EMBLEM GBA MODE — CLOUD SAVE SYNC (FE_Game_Saves)
// =========================================================================

function getOrCreateFeSaveSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName('FE_Game_Saves');
  if (!sheet) {
    sheet = ss.insertSheet('FE_Game_Saves');
    sheet.appendRow(['username', 'updatedAt', 'saveJson']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function handleFeCloudRead_(data) {
  const username = String(data.username || '').trim().toLowerCase();
  if (!username || username === 'anonymous') {
    return { ok: false, code: 'invalid_username' };
  }
  const sheet = getOrCreateFeSaveSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { ok: true, saveJson: '' };
  const rows = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toLowerCase() === username) {
      return {
        ok: true,
        updatedAt: Number(rows[i][1]) || 0,
        saveJson: String(rows[i][2] || ''),
      };
    }
  }
  return { ok: true, saveJson: '' };
}

function handleFeCloudWrite_(data) {
  const username = String(data.username || '').trim().toLowerCase();
  const saveJson = String(data.saveJson || '');
  const updatedAt = Number(data.updatedAt) || Date.now();
  if (!username || username === 'anonymous') {
    return { ok: false, code: 'invalid_username' };
  }
  if (!saveJson || saveJson.length > 48000) {
    return { ok: false, code: 'payload_too_large' };
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getOrCreateFeSaveSheet_();
    const lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      const names = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < names.length; i++) {
        if (String(names[i][0] || '').trim().toLowerCase() === username) {
          sheet.getRange(i + 2, 2, 1, 2).setValues([[updatedAt, saveJson]]);
          return { ok: true, updatedAt: updatedAt };
        }
      }
    }
    sheet.appendRow([username, updatedAt, saveJson]);
    return { ok: true, updatedAt: updatedAt };
  } finally {
    lock.releaseLock();
  }
}
