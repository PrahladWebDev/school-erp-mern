'use strict';

const { readMedia } = require('../utils/media');
const path = require('path');
const PDFKit = require('pdfkit');
const QRCode = require('qrcode');
const { fmtDay, fmtMoment } = require('../utils/dates');
const { fullName } = require('../utils/helpers');

// The built-in PDF fonts have no rupee sign, so amounts are printed as "Rs."
const rs = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const upper = (v) => String(v || '-').replace(/_/g, ' ').toUpperCase();

// Helvetica has no Hindi letters. Any text containing Devanagari is drawn with
// the bundled Noto Sans instead, in the same weight, so every PDF prints Hindi
// names correctly without each function having to think about it.
const HINDI = /[\u0900-\u097F]/;
const FONT_DIR = path.join(__dirname, '../assets/fonts');
class PDFDocument extends PDFKit {
  font(src, ...rest) {
    if (typeof src === 'string' && src.startsWith('Helvetica')) this.latinFont = src;
    return super.font(src, ...rest);
  }
  text(value, ...rest) {
    if (typeof value !== 'string' || !HINDI.test(value)) return super.text(value, ...rest);
    const latin = this.latinFont || 'Helvetica';
    super.font(path.join(FONT_DIR, latin.includes('Bold') ? 'NotoSansDevanagari-Bold.ttf' : 'NotoSansDevanagari-Regular.ttf'));
    super.text(value, ...rest);
    super.font(latin);
    return this;
  }
}

// Load an image so pdfkit can place it. Resolves to null on any problem.
const fetchImage = (url) => new Promise((resolve) => {
  if (/^\/media\//.test(url || '')) return readMedia(url).then(resolve);
  if (!url || !/^https?:/.test(url)) return resolve(null);
  try {
    const req = require(url.startsWith('https') ? 'https' : 'http').get(url, { timeout: 5000 }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return resolve(null); }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  } catch { resolve(null); }
});

// ─── Helper: Create base PDF document ─────────────────────────────────────────
const createDoc = (options = {}) => {
  return new PDFDocument({
    size: 'A4',
    margin: 40,
    ...options,
    info: { Title: 'School ERP Document', Author: 'Rural School ERP' }
  });
};

const bufferFromDoc = (doc) => {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
};

// ─── School Header ─────────────────────────────────────────────────────────────
const drawSchoolHeader = (doc, school, title) => {
  const pageWidth = doc.page.width - 80;

  // Border box
  doc.rect(30, 30, doc.page.width - 60, 90).stroke('#1a56db');

  if (school.logoBuffer) try { doc.image(school.logoBuffer, 40, 44, { fit: [62, 62] }); } catch { /* unsupported image */ }

  // School name
  doc.fontSize(18).fillColor('#1a56db').font('Helvetica-Bold')
    .text(school.name || 'School Name', 40, 45, { width: pageWidth, align: 'center' });

  // Address
  const addr = school.address;
  if (addr) {
    const addrStr = [addr.line1, addr.village, addr.district, addr.state, addr.pincode]
      .filter(Boolean).join(', ');
    doc.fontSize(9).fillColor('#555').font('Helvetica')
      .text(addrStr, 40, 68, { width: pageWidth, align: 'center' });
  }

  if (school.phone || school.email) {
    doc.fontSize(8).fillColor('#555')
      .text([school.phone && `Ph: ${school.phone}`, school.email && `Email: ${school.email}`].filter(Boolean).join(' | '), 40, 82, { width: pageWidth, align: 'center' });
  }

  // Document title bar
  doc.rect(30, 122, doc.page.width - 60, 22).fill('#1a56db');
  doc.fontSize(11).fillColor('#ffffff').font('Helvetica-Bold')
    .text(title, 40, 128, { width: pageWidth, align: 'center' });

  doc.fillColor('#000').font('Helvetica');
  return 155; // return Y position after header
};

// ─── Two label/value pairs per row ─────────────────────────────────────────────
const infoRows = (doc, y, rows) => {
  rows.forEach(row => {
    doc.lineWidth(0.5).rect(30, y, 267, 22).stroke('#ddd');
    doc.rect(297, y, 268, 22).stroke('#ddd');
    doc.fontSize(8).fillColor('#666').font('Helvetica').text(`${row[0]}:`, 36, y + 7, { width: 90 });
    doc.fillColor('#000').font('Helvetica-Bold').text(String(row[1] || '-'), 126, y + 7, { width: 166, height: 11, ellipsis: true });
    doc.fillColor('#666').font('Helvetica').text(`${row[2]}:`, 303, y + 7, { width: 90 });
    doc.fillColor('#000').font('Helvetica-Bold').text(String(row[3] || '-'), 393, y + 7, { width: 166, height: 11, ellipsis: true });
    y += 22;
  });
  return y;
};

// ─── Fee Receipt ───────────────────────────────────────────────────────────────
const generateFeeReceipt = async ({ school, receipt }) => {
  const doc = createDoc();
  const bufferPromise = bufferFromDoc(doc);
  const W = doc.page.width - 60;
  let y = drawSchoolHeader(doc, school, 'FEE RECEIPT');

  doc.fontSize(9).fillColor('#333').font('Helvetica-Bold').text(`Receipt No: ${receipt.receiptNumber}`, 40, y + 8);
  doc.text(`Date: ${fmtMoment(receipt.paymentDate)}`, 380, y + 8, { width: 175, align: 'right' });
  y += 30;

  y = infoRows(doc, y, [
    ['Student Name', receipt.studentName, 'Admission No.', receipt.admissionNumber],
    ['Class', [receipt.className, receipt.section].filter(Boolean).join(' - '), 'Academic Year', receipt.academicYear],
    ['Payment Mode', upper(receipt.paymentMode), 'Reference', receipt.transactionId || receipt.chequeNumber || '-']
  ]) + 15;

  const cols = [[40, 'Particulars', 270, 'left'], [315, 'Late Fee', 70, 'right'], [390, 'Paid', 80, 'right'], [475, 'Balance', 80, 'right']];
  doc.rect(30, y, W, 20).fill('#1a56db');
  cols.forEach(([x, t, w, align]) => doc.fontSize(9).fillColor('#fff').font('Helvetica-Bold').text(t, x, y + 6, { width: w, align }));
  y += 20;
  receipt.items.forEach((item, i) => {
    if (y > doc.page.height - 190) { doc.addPage(); y = 40; }
    doc.rect(30, y, W, 20).fill(i % 2 ? '#ffffff' : '#f9fafb');
    const vals = [item.label || 'Fee', item.lateFee ? rs(item.lateFee) : '-', rs(item.amount), rs(item.balance)];
    cols.forEach(([x, , w, align], c) => doc.fontSize(9).fillColor('#000').font('Helvetica').text(vals[c], x, y + 6, { width: w, align, lineBreak: false, ellipsis: true, height: 12 }));
    y += 20;
  });
  doc.rect(30, y, W, 24).fillAndStroke('#e8f0fe', '#1a56db');
  doc.fontSize(10).fillColor('#1a56db').font('Helvetica-Bold').text('Total Paid', 40, y + 7);
  doc.text(rs(receipt.totalAmount), 390, y + 7, { width: 80, align: 'right' });
  y += 38;

  doc.fontSize(9).fillColor('#333').font('Helvetica').text(`Amount in words: ${numberToWords(receipt.totalAmount)} Only`, 40, y, { width: W - 20 });
  if (receipt.remarks) doc.text(`Remarks: ${receipt.remarks}`, 40, y + 16, { width: W - 20 });
  if (receipt.collectedByName) doc.text(`Received by: ${receipt.collectedByName}`, 40, y + 32);

  y += 75;
  doc.moveTo(400, y).lineTo(555, y).stroke('#999');
  doc.fontSize(8).fillColor('#555').text('Authorised Signatory', 400, y + 5, { width: 155, align: 'center' });
  doc.fontSize(7).fillColor('#999').text('This is a computer-generated receipt.', 40, y + 30, { align: 'center', width: W - 20 });

  if (receipt.status === 'cancelled') {
    doc.save().rotate(-30, { origin: [300, 400] }).fontSize(80).fillColor('#dc2626').opacity(0.25).font('Helvetica-Bold')
      .text('CANCELLED', 40, 360, { width: 520, align: 'center' }).restore();
  }
  doc.end();
  return bufferPromise;
};

// ─── Report Card ───────────────────────────────────────────────────────────────
const generateReportCard = async ({ school, result, exam, gradingSystem, attendance }) => {
  const doc = createDoc();
  const bufferPromise = bufferFromDoc(doc);

  let y = drawSchoolHeader(doc, school, `REPORT CARD - ${exam.name?.toUpperCase()}`);
  y += 10;

  y = infoRows(doc, y, [
    ['Student Name', result.studentName, 'Admission No', result.admissionNumber],
    ['Class', [result.className, result.section].filter(Boolean).join(' - '), 'Roll No', result.rollNumber],
    ['Academic Year', result.academicYear, 'Attendance', attendance ? `${attendance.present} of ${attendance.total} days` : '-'],
    ['Exam Type', upper(exam.examType), 'Result', upper(result.result)]
  ]);

  y += 15;

  // Marks table header
  const colWidths = [160, 75, 75, 75, 75, 75];
  const headers = ['Subject', 'Max Marks', 'Obtained', 'Pass Marks', 'Grade', 'Status'];
  const headerColors = ['#1a56db', '#1a56db', '#1a56db', '#1a56db', '#1a56db', '#1a56db'];
  let x = 30;

  headers.forEach((h, i) => {
    doc.rect(x, y, colWidths[i], 22).fillAndStroke(headerColors[i], '#1a56db');
    doc.fontSize(8).fillColor('#fff').font('Helvetica-Bold')
      .text(h, x + 4, y + 6, { width: colWidths[i] - 8, align: 'center' });
    x += colWidths[i];
  });
  y += 22;

  // Marks rows
  result.marks.forEach((m, idx) => {
    if (y > doc.page.height - 200) { doc.addPage(); y = 40; }
    x = 30;
    const rowBg = idx % 2 === 0 ? '#f9fafb' : '#ffffff';
    const values = [
      m.subjectName,
      m.maxMarks.toString(),
      m.isAbsent ? 'AB' : (m.marksObtained?.toString() || '-'),
      m.passMarks.toString(),
      m.grade || '-',
      m.isAbsent ? 'Absent' : m.marksObtained === null || m.marksObtained === undefined ? '-' : (m.marksObtained >= m.passMarks ? 'PASS' : 'FAIL')
    ];

    const statusColor = values[5] === 'PASS' ? '#16a34a' : (values[5] === 'FAIL' ? '#dc2626' : '#555');

    values.forEach((v, i) => {
      doc.rect(x, y, colWidths[i], 20).fillAndStroke(rowBg, '#ddd');
      const isStatus = i === 5;
      doc.fontSize(8)
        .fillColor(isStatus ? statusColor : '#000')
        .font(isStatus ? 'Helvetica-Bold' : 'Helvetica')
        .text(v, x + 4, y + 5, { width: colWidths[i] - 8, align: i === 0 ? 'left' : 'center' });
      x += colWidths[i];
    });
    y += 20;
  });

  y += 15;

  // Summary row
  doc.rect(30, y, 535, 28).fillAndStroke('#e8f0fe', '#1a56db');
  doc.fontSize(9).font('Helvetica-Bold').fillColor('#1a56db');
  doc.text(`Total: ${result.totalMarks} / ${result.totalMaxMarks}`, 36, y + 8);
  doc.text(`Percentage: ${result.obtainedPercentage}%`, 200, y + 8);
  doc.text(`Grade: ${result.grade || '-'}`, 350, y + 8);
  doc.text(`Rank: ${result.rank || '-'}`, 460, y + 8);
  y += 40;

  // Grading scale
  if (y < doc.page.height - 180) {
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#333').text('Grading Scale:', 30, y);
    y += 15;
    const gradeX = 30;
    let gX = gradeX;
    gradingSystem?.forEach(g => {
      doc.rect(gX, y, 85, 18).fillAndStroke('#f3f4f6', '#ddd');
      doc.fontSize(7).font('Helvetica').fillColor('#555')
        .text(`${g.grade}: ${g.minPercentage}-${g.maxPercentage}%`, gX + 3, y + 4, { width: 79, align: 'center' });
      gX += 85;
      if (gX > 480) { gX = gradeX; y += 18; }
    });
    y += 30;
  }

  // Signatures
  y = Math.max(y, doc.page.height - 130);
  doc.moveTo(40, y + 30).lineTo(160, y + 30).stroke('#999');
  doc.moveTo(220, y + 30).lineTo(360, y + 30).stroke('#999');
  doc.moveTo(420, y + 30).lineTo(560, y + 30).stroke('#999');
  doc.fontSize(8).fillColor('#555')
    .text('Class Teacher', 40, y + 35, { width: 120, align: 'center' })
    .text('Principal', 220, y + 35, { width: 140, align: 'center' })
    .text('Parent / Guardian', 420, y + 35, { width: 140, align: 'center' });

  doc.end();
  return bufferPromise;
};

// ─── Attendance Sheet PDF ──────────────────────────────────────────────────────
const generateAttendanceSheet = async ({ school, className, section, month, report, dates }) => {
  const doc = createDoc({ layout: 'landscape', margin: 24 });
  const bufferPromise = bufferFromDoc(doc);
  const [year, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const title = new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const LETTER = { present: 'P', absent: 'A', late: 'L', leave: 'LE', holiday: 'H' };
  const COLOR = { present: '#16a34a', absent: '#dc2626', late: '#d97706', leave: '#0284c7' };
  const X = 24, NAME = 130, ROLL = 26, SUM = 24, H = 14;
  const DAY = (doc.page.width - 48 - NAME - ROLL - SUM * 5) / days;
  const cell = (text, x, y, w, opt = {}) => doc.fontSize(opt.size || 7).fillColor(opt.color || '#111').font(opt.bold ? 'Helvetica-Bold' : 'Helvetica')
    .text(String(text), x, y + 4, { width: w, align: opt.align || 'center', height: 9, ellipsis: true });

  const head = () => {
    doc.fontSize(13).font('Helvetica-Bold').fillColor('#1a56db').text(school.name, X, 22, { width: doc.page.width - 48, align: 'center' });
    doc.fontSize(9).font('Helvetica').fillColor('#333')
      .text(`Attendance Register | ${className}${section ? ` - ${section}` : ''} | ${title} | Days marked: ${dates.length}`, X, 39, { width: doc.page.width - 48, align: 'center' });
    const y = 56;
    doc.rect(X, y, doc.page.width - 48, H).fill('#1a56db');
    const o = { color: '#fff', bold: true };
    cell('Roll', X, y, ROLL, o);
    cell('Name', X + ROLL + 3, y, NAME, { ...o, align: 'left' });
    for (let d = 1; d <= days; d++) cell(d, X + ROLL + NAME + (d - 1) * DAY, y, DAY, o);
    ['P', 'A', 'L', 'LE', '%'].forEach((t, i) => cell(t, X + ROLL + NAME + days * DAY + i * SUM, y, SUM, o));
    return y + H;
  };

  let y = head();
  report.forEach((r, idx) => {
    if (y > doc.page.height - 40) { doc.addPage(); y = head(); }
    if (idx % 2) doc.rect(X, y, doc.page.width - 48, H).fill('#f3f4f6');
    cell(r.student.rollNumber || '-', X, y, ROLL);
    cell(fullName(r.student), X + ROLL + 3, y, NAME - 4, { align: 'left' });
    for (let d = 1; d <= days; d++) {
      const st = r.records[`${month}-${String(d).padStart(2, '0')}`];
      if (st) cell(LETTER[st] || '', X + ROLL + NAME + (d - 1) * DAY, y, DAY, { color: COLOR[st] });
    }
    [r.present, r.absent, r.late, r.leave, r.total ? Math.round(r.percentage) : '-'].forEach((v, i) =>
      cell(v, X + ROLL + NAME + days * DAY + i * SUM, y, SUM, { bold: true }));
    y += H;
  });
  if (!report.length) doc.fontSize(10).fillColor('#666').text('No students found.', X, y + 10);

  doc.end();
  return bufferPromise;
};

// ─── Number to words (simple) ──────────────────────────────────────────────────
const numberToWords = (num) => {
  if (num === 0) return 'Rupees Zero';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const convert = (n) => {
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
    if (n < 1000) return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + convert(n % 100) : '');
    if (n < 100000) return convert(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 ? ' ' + convert(n % 1000) : '');
    if (n < 10000000) return convert(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 ? ' ' + convert(n % 100000) : '');
    return convert(Math.floor(n / 10000000)) + ' Crore' + (n % 10000000 ? ' ' + convert(n % 10000000) : '');
  };

  const paise = Math.round((num - Math.floor(num)) * 100);
  return 'Rupees ' + convert(Math.floor(num)) + (paise ? ' and ' + convert(paise) + ' Paise' : '');
};

// ─── Student ID Card ───────────────────────────────────────────────────────────
// Each card: 85.6mm × 54mm (CR80 standard) — we fit 4 cards per A4 landscape page
// Layout: left photo + QR, right name/details
const generateStudentIDCards = async ({ school, students }) => {
  // Card dimensions in points (72 pt = 1 inch; 85.6mm ≈ 242pt, 54mm ≈ 153pt)
  const CARD_W = 242;
  const CARD_H = 153;
  const MARGIN = 20;   // page margin
  const GAP    = 12;   // gap between cards
  const COLS   = 2;
  const ROWS   = 3;

  const doc = new PDFDocument({ size: 'A4', margin: MARGIN, layout: 'portrait',
    info: { Title: 'Student ID Cards', Author: 'Rural School ERP' } });
  const bufferPromise = bufferFromDoc(doc);

  // Fetch school logo once
  const logoBuffer = await fetchImage(school?.logo?.url);

  let cardIndex = 0;

  for (const student of students) {
    const col = cardIndex % COLS;
    const row = Math.floor(cardIndex / COLS) % ROWS;

    if (cardIndex > 0 && cardIndex % (COLS * ROWS) === 0) {
      doc.addPage();
    }

    const cx = MARGIN + col * (CARD_W + GAP);
    const cy = MARGIN + row * (CARD_H + GAP);

    // ── Card background ──
    doc.roundedRect(cx, cy, CARD_W, CARD_H, 6)
      .fillAndStroke('#ffffff', '#1a56db');

    // ── Header bar ──
    doc.save();
    doc.roundedRect(cx, cy, CARD_W, 28, 6).clip();
    doc.rect(cx, cy, CARD_W, 28).fill('#1a56db');
    doc.restore();

    // School logo in header
    if (logoBuffer) {
      try {
        doc.image(logoBuffer, cx + 5, cy + 4, { height: 20, width: 20 });
      } catch (_) { /* skip */ }
    }

    // School name in header
    const schoolName = school?.name || 'School Name';
    doc.fontSize(7).fillColor('#ffffff').font('Helvetica-Bold')
      .text(schoolName, cx + 28, cy + 6, { width: CARD_W - 36, align: 'center' });
    doc.fontSize(5).font('Helvetica').fillColor('#d0e8ff')
      .text('STUDENT IDENTITY CARD', cx + 28, cy + 17, { width: CARD_W - 36, align: 'center' });

    // ── Photo area ──
    const photoX = cx + 8;
    const photoY = cy + 34;
    const photoW = 50;
    const photoH = 62;

    doc.rect(photoX, photoY, photoW, photoH).lineWidth(1).stroke('#1a56db');

    const photoBuffer = await fetchImage(student.photo?.url);
    if (photoBuffer) {
      try {
        // Any shape of photo fills the frame and is cut at its edge
        doc.save().rect(photoX + 1, photoY + 1, photoW - 2, photoH - 2).clip()
          .image(photoBuffer, photoX + 1, photoY + 1, { cover: [photoW - 2, photoH - 2], align: 'center', valign: 'center' }).restore();
      } catch (_) {
        doc.fontSize(8).fillColor('#a0aec0').text('PHOTO', photoX, photoY + 26, { width: photoW, align: 'center' });
      }
    } else {
      doc.rect(photoX + 1, photoY + 1, photoW - 2, photoH - 2).fill('#f0f4ff');
      doc.fontSize(8).fillColor('#a0aec0').font('Helvetica').text('PHOTO', photoX, photoY + 26, { width: photoW, align: 'center' });
    }

    // Blood group badge on photo
    if (student.bloodGroup && student.bloodGroup !== 'Unknown') {
      doc.rect(photoX, photoY + photoH - 14, photoW, 14).fill('#dc2626');
      doc.fontSize(6.5).fillColor('#fff').font('Helvetica-Bold')
        .text(`Blood: ${student.bloodGroup}`, photoX, photoY + photoH - 10, { width: photoW, align: 'center' });
    }

    // ── Details area ──
    const detX = cx + 64;
    const detW = CARD_W - 70;
    let detY = cy + 34;

    const fullName = `${student.firstName} ${student.lastName || ''}`.trim();
    doc.fontSize(8.5).fillColor('#1a56db').font('Helvetica-Bold')
      .text(fullName, detX, detY, { width: detW });
    detY += 13;

    const detailRows = [
      ['ID',    student.admissionNumber || '-'],
      ['Class', `${student.className || '-'}${student.section ? ' ' + student.section : ''}`],
      ['Roll',  student.rollNumber || '-'],
      ['Year',  student.academicYear || '-'],
      ['DOB',   fmtDay(student.dateOfBirth)],
      ['Phone', student.guardians?.find(g => g.mobile)?.mobile || '-'],
    ];

    detailRows.forEach(([label, value]) => {
      doc.fontSize(5.5).fillColor('#666').font('Helvetica')
        .text(label + ':', detX, detY, { width: 24, continued: false });
      doc.fontSize(5.5).fillColor('#111').font('Helvetica-Bold')
        .text(value, detX + 26, detY, { width: detW - 26 });
      detY += 9;
    });

    // QR code area
    const qrSize = 34;
    const qrX = cx + CARD_W - qrSize - 6;
    const qrY = cy + 62;
    // Scans as the admission number
    doc.image(await QRCode.toBuffer(String(student.admissionNumber), { margin: 0, width: 200 }), qrX, qrY, { width: qrSize });

    // ── Footer bar ──
    const footY = cy + CARD_H - 18;
    doc.rect(cx, footY, CARD_W, 18).fillAndStroke('#f0f4ff', '#1a56db');
    const contactLine = [school?.phone, school?.email].filter(Boolean).join(' | ');
    doc.fontSize(5).fillColor('#1a56db').font('Helvetica')
      .text(contactLine || 'School Contact', cx + 4, footY + 6, { width: CARD_W - 8, align: 'center' });

    cardIndex++;
  }

  doc.end();
  return bufferPromise;
};

// ─── Certificates: bonafide, character, transfer ──────────────────────────────
const generateCertificate = async ({ school, student, type, purpose }) => {
  const doc = createDoc();
  const bufferPromise = bufferFromDoc(doc);
  const titles = { bonafide: 'BONAFIDE CERTIFICATE', character: 'CHARACTER CERTIFICATE', tc: 'TRANSFER CERTIFICATE' };
  let y = drawSchoolHeader(doc, school, titles[type]);
  const codes = [school.affiliationNumber && `Affiliation No: ${school.affiliationNumber}`, school.udiseCode && `UDISE: ${school.udiseCode}`].filter(Boolean).join('   ');
  if (codes) doc.fontSize(8).fillColor('#555').text(codes, 40, y, { width: 515, align: 'center' });
  y += 18;

  const name = fullName(student);
  const by = (rel) => student.guardians?.find(g => g.relation === rel)?.name;
  const className = [student.class?.name, student.section].filter(Boolean).join(' - ');
  const t = student.transferDetails || {};
  doc.fontSize(10).fillColor('#333').font('Helvetica');
  if (type === 'tc') doc.text(`TC No: ${t.tcNumber}`, 40, y);
  doc.text(`Date: ${type === 'tc' ? fmtDay(t.date) : fmtMoment(new Date())}`, 380, y, { width: 175, align: 'right' });
  y += 30;

  if (type === 'tc') {
    const rows = [
      ['Name of the student', name], ["Father's name", by('father')], ["Mother's name", by('mother')],
      ...(by('guardian') ? [["Guardian's name", by('guardian')]] : []),
      ['Admission number', student.admissionNumber], ['Date of birth', fmtDay(student.dateOfBirth)],
      ['Gender', upper(student.gender)], ['Nationality', student.nationality], ['Category', student.category],
      ['Date of admission', fmtDay(student.admissionDate)], ['Class last studied', className],
      ['Academic session', student.academicYear], ['Date of leaving', fmtDay(t.date)],
      ['Reason for leaving', t.reason], ['School joining next', t.toSchool], ['General conduct', t.conduct]
    ];
    rows.forEach(([label, value], i) => {
      if (i % 2 === 0) doc.rect(40, y, 515, 24).fill('#f9fafb');
      doc.fontSize(10).fillColor('#555').font('Helvetica').text(`${i + 1}. ${label}`, 48, y + 7, { width: 200 });
      doc.fillColor('#000').font('Helvetica-Bold').text(String(value || '-'), 255, y + 7, { width: 290, height: 13, ellipsis: true });
      y += 24;
    });
    doc.fontSize(9).fillColor('#333').font('Helvetica').text('Certified that the above information is as per the school records.', 48, y + 14);
  } else {
    // Wording follows the student's gender; neutral when it is "other"
    const [child, he, his] = { male: ['son', 'He', 'His'], female: ['daughter', 'She', 'Her'] }[student.gender] || ['child', 'The student', 'Their'];
    const parents = [by('father') || by('guardian'), by('mother')].filter(Boolean).join(' and ');
    const left = student.status !== 'active';
    const body = type === 'bonafide'
      ? `This is to certify that ${name}, ${child} of ${parents || '-'}, ${left ? 'was' : 'is'} a bonafide student of this school. ${he} ${left ? 'studied' : 'is studying'} in ${className} during the academic session ${student.academicYear}. As per the school records, ${his.toLowerCase()} admission number is ${student.admissionNumber} and date of birth is ${fmtDay(student.dateOfBirth)}.`
      : `This is to certify that ${name}, ${child} of ${parents || '-'}, admission number ${student.admissionNumber}, ${left ? 'was' : 'has been'} a student of this school${left ? '' : ` since ${fmtDay(student.admissionDate)}`}, in ${className}, session ${student.academicYear}. To the best of our knowledge, ${he === 'The student' ? 'the student' : he.toLowerCase()} bears a good moral character.`;
    doc.fontSize(12).fillColor('#111').text(body, 50, y + 20, { width: 495, align: 'justify', lineGap: 8 });
    if (purpose) doc.moveDown().text(`This certificate is issued for ${String(purpose).slice(0, 150)}.`, { width: 495, lineGap: 8 });
  }

  const sy = doc.page.height - 130;
  doc.moveTo(50, sy).lineTo(190, sy).moveTo(400, sy).lineTo(545, sy).stroke('#999');
  doc.fontSize(9).fillColor('#555').text('Prepared by', 50, sy + 6, { width: 140, align: 'center' });
  doc.text(school.principalName ? `${school.principalName}, Principal` : 'Principal', 390, sy + 6, { width: 165, align: 'center' });
  doc.fontSize(8).text('(School Seal)', 220, sy + 6, { width: 150, align: 'center' });
  doc.end();
  return bufferPromise;
};

// ─── Payslip ───────────────────────────────────────────────────────────────────
const generatePayslip = async ({ school, teacher, record }) => {
  const doc = createDoc();
  const bufferPromise = bufferFromDoc(doc);
  const [y0, m] = record.month.split('-').map(Number);
  const title = new Date(Date.UTC(y0, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  let y = drawSchoolHeader(doc, school, `PAYSLIP - ${title.toUpperCase()}`) + 10;
  const acc = teacher.bankDetails?.accountNumber;
  y = infoRows(doc, y, [
    ['Employee', fullName(teacher), 'Employee ID', teacher.employeeId],
    ['Designation', upper(teacher.designation), 'Bank A/C', acc ? `XXXX${acc.slice(-4)}` : '-'],
    ['Status', upper(record.status), 'Paid On', record.paidDate ? fmtDay(record.paidDate) : '-']
  ]) + 18;

  const a = record.allowances || {}, d = record.deductions || {};
  const left = [['Basic Salary', record.basicSalary], ['HRA', a.hra], ['DA', a.da], ['TA', a.ta], ['Other Allowance', a.other]].filter((r, i) => i === 0 || r[1]);
  const right = [['Provident Fund', d.pf], ['Tax', d.tax], [record.absentDays ? `Absence / Other (${record.absentDays} days)` : 'Other', d.other]].filter(r => r[1]);
  doc.rect(30, y, 267, 22).fill('#1a56db'); doc.rect(298, y, 267, 22).fill('#1a56db');
  doc.fontSize(9).fillColor('#fff').font('Helvetica-Bold').text('Earnings', 38, y + 7).text('Deductions', 306, y + 7);
  y += 22;
  for (let i = 0; i < Math.max(left.length, right.length, 1); i++) {
    [[left[i], 38], [right[i], 306]].forEach(([r, x]) => {
      if (!r) return;
      doc.fontSize(9).fillColor('#333').font('Helvetica').text(r[0], x, y + 7, { width: 165 });
      doc.text(rs(r[1]), x + 165, y + 7, { width: 86, align: 'right' });
    });
    y += 22;
  }
  doc.rect(30, y, 267, 22).fill('#f3f4f6'); doc.rect(298, y, 267, 22).fill('#f3f4f6');
  doc.fontSize(9).fillColor('#000').font('Helvetica-Bold').text('Gross', 38, y + 7).text(rs(record.totalSalary), 203, y + 7, { width: 86, align: 'right' });
  doc.text('Total Deductions', 306, y + 7).text(rs((record.totalSalary || 0) - (record.netSalary || 0)), 471, y + 7, { width: 86, align: 'right' });
  y += 34;
  doc.rect(30, y, 535, 30).fillAndStroke('#e8f0fe', '#1a56db');
  doc.fontSize(12).fillColor('#1a56db').text(`Net Pay: ${rs(record.netSalary)}`, 40, y + 9);
  doc.fontSize(9).fillColor('#333').font('Helvetica').text(`${numberToWords(record.netSalary)} Only`, 40, y + 42, { width: 515 });
  doc.fontSize(7).fillColor('#999').text('This is a computer-generated payslip and does not need a signature.', 40, y + 80, { width: 515, align: 'center' });
  doc.end();
  return bufferPromise;
};

// ─── Admit cards: two on a page ───────────────────────────────────────────────
const generateAdmitCards = async ({ school, exam, students }) => {
  const doc = createDoc({ margin: 24 });
  const bufferPromise = bufferFromDoc(doc);
  const X = 28, W = doc.page.width - 56;
  const subjects = [...exam.subjects].sort((a, b) => (a.examDate || 0) - (b.examDate || 0) || String(a.startTime || '').localeCompare(b.startTime || ''));
  // Long timetables get a page each
  const perPage = subjects.length > 9 ? 1 : 2;
  const H = perPage === 2 ? 384 : 770;

  for (const [i, s] of students.entries()) {
    if (i && i % perPage === 0) doc.addPage();
    const top = 26 + (i % perPage) * (H + 12);
    doc.lineWidth(1).rect(X, top, W, H).stroke('#1a56db');
    doc.fontSize(14).fillColor('#1a56db').font('Helvetica-Bold').text(school.name, X + 10, top + 10, { width: W - 20, align: 'center', height: 18, ellipsis: true });
    const addr = school.address || {};
    doc.fontSize(8).fillColor('#555').font('Helvetica').text([addr.line1, addr.village, addr.district, addr.state, addr.pincode].filter(Boolean).join(', '), X + 10, top + 28, { width: W - 20, align: 'center', height: 11, ellipsis: true });
    doc.rect(X, top + 42, W, 20).fill('#1a56db');
    doc.fontSize(10).fillColor('#fff').font('Helvetica-Bold').text(`ADMIT CARD - ${exam.name} (${exam.academicYear})`, X + 10, top + 47, { width: W - 20, align: 'center', height: 13, ellipsis: true });

    const g = (rel) => s.guardians?.find(x => x.relation === rel)?.name;
    const info = [
      ['Name', fullName(s)], ['Class', [exam.className, s.section].filter(Boolean).join(' - ')], ['Roll No', s.rollNumber],
      ['Admission No', s.admissionNumber], ['Date of Birth', fmtDay(s.dateOfBirth)], ["Parent's Name", g('father') || g('mother') || g('guardian')]
    ];
    info.forEach(([k, v], n) => {
      const x = X + 12 + (n % 2) * 205, y = top + 72 + Math.floor(n / 2) * 24;
      doc.fontSize(7).fillColor('#666').font('Helvetica').text(k, x, y);
      doc.fontSize(9).fillColor('#000').font('Helvetica-Bold').text(String(v || '-'), x, y + 9, { width: 198, height: 13, ellipsis: true });
    });
    const px = X + W - 128;
    doc.lineWidth(0.5).rect(px, top + 70, 56, 68).stroke('#999');
    const photo = await fetchImage(s.photo?.url);
    let drawn = false;
    if (photo) { try { doc.image(photo, px + 1, top + 71, { fit: [54, 66], align: 'center', valign: 'center' }); drawn = true; } catch { /* unsupported image */ } }
    if (!drawn) doc.fontSize(7).fillColor('#999').font('Helvetica').text('Photo', px, top + 100, { width: 56, align: 'center' });
    doc.image(await QRCode.toBuffer(String(s.admissionNumber), { margin: 0, width: 180 }), px + 64, top + 72, { width: 52 });

    let y = top + 150;
    const cols = [['Subject', 0, 200], ['Date', 200, 110], ['Time', 310, 70], ['Max Marks', 380, 60], ['Invigilator', 440, W - 464]];
    doc.rect(X + 12, y, W - 24, 16).fill('#e8f0fe');
    cols.forEach(([t, cx, w]) => doc.fontSize(8).fillColor('#1a56db').font('Helvetica-Bold').text(t, X + 18 + cx, y + 4, { width: w - 6, height: 10, ellipsis: true }));
    y += 16;
    subjects.forEach(sub => {
      doc.lineWidth(0.4).rect(X + 12, y, W - 24, 16).stroke('#ddd');
      [sub.subjectName, sub.examDate ? fmtDay(sub.examDate) : 'To be announced', sub.startTime || '-', sub.maxMarks, ''].forEach((v, c) =>
        doc.fontSize(8.5).fillColor('#000').font('Helvetica').text(String(v), X + 18 + cols[c][1], y + 4, { width: cols[c][2] - 6, height: 11, ellipsis: true }));
      y += 16;
    });
    doc.fontSize(7.5).fillColor('#444').font('Helvetica')
      .text(exam.admitCardNote || 'Bring this card to every exam. Reach 15 minutes early. Phones and other electronic devices are not allowed.', X + 12, y + 7, { width: W - 24, height: 30, ellipsis: true });
    const sy = top + H - 22;
    doc.moveTo(X + 20, sy).lineTo(X + 140, sy).moveTo(X + W - 150, sy).lineTo(X + W - 20, sy).stroke('#999');
    doc.fontSize(7.5).fillColor('#555').text('Student Signature', X + 20, sy + 4, { width: 120, align: 'center' });
    doc.text(school.principalName ? `${school.principalName}, Principal` : 'Principal', X + W - 160, sy + 4, { width: 150, align: 'center', height: 10, ellipsis: true });
  }
  doc.end();
  return bufferPromise;
};

// ─── Final report card: one page for each student ─────────────────────────────
const generateFinalReportCards = async ({ school, className, academicYear, config, exams, rows, attendance }) => {
  const doc = createDoc();
  const bufferPromise = bufferFromDoc(doc);
  const X = 30, W = doc.page.width - 60;

  rows.forEach((r, i) => {
    if (i) doc.addPage();
    let y = drawSchoolHeader(doc, school, `FINAL REPORT CARD ${academicYear}`) + 6;
    const a = attendance.get(String(r.studentId));
    y = infoRows(doc, y, [
      ['Student Name', r.name, 'Admission No', r.admissionNumber],
      ['Class', [className, r.section].filter(Boolean).join(' - '), 'Roll No', r.rollNumber],
      ["Father's Name", r.fatherName, 'Date of Birth', fmtDay(r.dateOfBirth)],
      ["Mother's Name", r.motherName, 'Attendance', a ? `${a.present} of ${a.total} days` : '-']
    ]) + 14;

    const tail = [['Total /100', 58], ['Grade', 42]];
    const NAME = 130;
    const each = (W - NAME - 100) / exams.length;
    const cell = (t, x, w, o = {}) => doc.fontSize(o.size || 8).fillColor(o.color || '#000').font(o.bold ? 'Helvetica-Bold' : 'Helvetica')
      .text(String(t), x + 3, y + (o.dy || 6), { width: w - 6, align: o.align || 'center', height: o.h || 11, ellipsis: true });
    doc.rect(X, y, W, 28).fill('#1a56db');
    cell('Subject', X, NAME, { color: '#fff', bold: true, align: 'left', dy: 10 });
    exams.forEach((e, n) => {
      cell(e.name, X + NAME + n * each, each, { color: '#fff', bold: true, size: 7.5, dy: 5 });
      cell(`Weight ${e.weight}%`, X + NAME + n * each, each, { color: '#dbeafe', size: 6.5, dy: 16 });
    });
    let tx = X + NAME + exams.length * each;
    tail.forEach(([t, w]) => { cell(t, tx, w, { color: '#fff', bold: true, size: 7.5, dy: 10 }); tx += w; });
    y += 28;
    r.subjects.forEach((s, n) => {
      if (y > doc.page.height - 120) { doc.addPage(); y = 40; }
      doc.lineWidth(0.5).rect(X, y, W, 20).fillAndStroke(n % 2 ? '#ffffff' : '#f9fafb', '#ddd');
      cell(s.subjectName, X, NAME, { align: 'left' });
      exams.forEach((e, k) => cell(s.parts[String(e.examId)] ?? '-', X + NAME + k * each, each));
      cell(s.total, X + NAME + exams.length * each, 58, { bold: true, color: s.passed ? '#000' : '#dc2626' });
      cell(s.grade, X + NAME + exams.length * each + 58, 42, { bold: true });
      y += 20;
    });
    y += 10;
    doc.rect(X, y, W, 26).fillAndStroke('#e8f0fe', '#1a56db');
    [`Percentage: ${r.percentage}%`, `Grade: ${r.grade || '-'}`, `Rank: ${r.rank || '-'}`, `Result: ${upper(r.result)}`].forEach((t, n) =>
      doc.fontSize(10).fillColor('#1a56db').font('Helvetica-Bold').text(t, X + 10 + n * (W / 4), y + 8, { width: W / 4 - 12 }));
    y += 40;

    if (config.areas.length) {
      doc.fontSize(9).fillColor('#333').font('Helvetica-Bold').text('Co-Scholastic Areas (A to E)', X, y);
      y += 14;
      config.areas.forEach((area, n) => {
        const x = X + (n % 2) * (W / 2), yy = y + Math.floor(n / 2) * 18;
        doc.lineWidth(0.5).rect(x, yy, W / 2, 18).stroke('#ddd');
        doc.fontSize(8).fillColor('#333').font('Helvetica').text(area, x + 6, yy + 5, { width: W / 2 - 50, height: 11, ellipsis: true });
        doc.font('Helvetica-Bold').text(r.coScholastic.find(g => g.area === area)?.grade || '-', x + W / 2 - 40, yy + 5, { width: 34, align: 'center' });
      });
      y += Math.ceil(config.areas.length / 2) * 18 + 12;
    }
    doc.fontSize(9).fillColor('#333').font('Helvetica-Bold').text("Class Teacher's Remarks:", X, y);
    doc.font('Helvetica').text(r.remarks || '-', X + 125, y, { width: W - 125, height: 26, ellipsis: true });

    const sy = Math.max(y + 60, doc.page.height - 95);
    ['Class Teacher', school.principalName ? `${school.principalName}, Principal` : 'Principal', 'Parent / Guardian'].forEach((t, n) => {
      const x = 40 + n * 180;
      doc.moveTo(x, sy).lineTo(x + 150, sy).stroke('#999');
      doc.fontSize(8).fillColor('#555').font('Helvetica').text(t, x, sy + 5, { width: 150, align: 'center', height: 11, ellipsis: true });
    });
  });
  doc.end();
  return bufferPromise;
};

// ─── Gate pass slip ───────────────────────────────────────────────────────────
const generateGatePass = async ({ school, pass }) => {
  const doc = createDoc();
  const bufferPromise = bufferFromDoc(doc);
  let y = drawSchoolHeader(doc, school, `GATE PASS ${pass.passNumber}`) + 10;
  const left = new Date(pass.leftAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  y = infoRows(doc, y, [
    ['Student', pass.studentName, 'Admission No', pass.admissionNumber], ['Class', pass.className, 'Left At', left],
    ['Picked Up By', pass.pickupName, 'Relation', pass.pickupRelation], ['Mobile', pass.pickupMobile, 'Approved By', pass.verifiedBy === 'otp' ? 'Parent OTP' : 'School admin']
  ]);
  doc.fontSize(9).fillColor('#333').font('Helvetica').text(`Reason: ${pass.reason}`, 36, y + 12, { width: 520 });
  doc.moveTo(400, y + 80).lineTo(555, y + 80).stroke('#999');
  doc.fontSize(8).fillColor('#555').text('Authorised Signatory', 400, y + 85, { width: 155, align: 'center' });
  doc.end();
  return bufferPromise;
};

// ─── Subscription receipt, from the platform to a school ──────────────────────
const generateSubscriptionInvoice = async ({ school, invoice }) => {
  const doc = createDoc();
  const bufferPromise = bufferFromDoc(doc);
  let y = drawSchoolHeader(doc, { name: process.env.FROM_NAME || 'School ERP' }, 'SUBSCRIPTION RECEIPT') + 10;
  y = infoRows(doc, y, [
    ['Receipt No', invoice.invoiceNumber, 'Date', fmtMoment(invoice.createdAt)], ['School', school.name, 'School Code', school.schoolCode],
    ['Plan', invoice.planName, 'Billing', upper(invoice.cycle)], ['From', fmtDay(invoice.periodStart), 'To', fmtDay(invoice.periodEnd)],
    ['Payment Mode', upper(invoice.paymentMode), 'Reference', invoice.reference]
  ]) + 16;
  doc.rect(30, y, doc.page.width - 60, 30).fillAndStroke('#e8f0fe', '#1a56db');
  doc.fontSize(12).fillColor('#1a56db').font('Helvetica-Bold').text(`Amount Paid: ${rs(invoice.amount)}`, 40, y + 9);
  doc.fontSize(9).fillColor('#333').font('Helvetica').text(`${numberToWords(invoice.amount)} Only`, 40, y + 42);
  doc.end();
  return bufferPromise;
};

// Every PDF gets the school's logo, loaded once
const withLogo = (make) => async (data) => make({ ...data, school: { ...data.school, logoBuffer: await fetchImage(data.school?.logo?.url) } });

module.exports = Object.fromEntries(Object.entries({
  generateAdmitCards,
  generateFinalReportCards,
  generateGatePass,
  generateSubscriptionInvoice,
  generateCertificate,
  generatePayslip,
  generateFeeReceipt,
  generateReportCard,
  generateAttendanceSheet,
  generateStudentIDCards
}).map(([name, make]) => [name, withLogo(make)]));
