// Zero-dependency ISO 32000-1 Vector PDF 1.4 generator (exact US Letter 612x792 pt & 4x6 Thermal 288x432 pt)
import { hexToRgbOps, renderPictogramPdfOps } from './pdf-svg-paths.mjs';
import { computeFullLabelLayout, computeSmall100mlLayout, computeSmall3mlLayout, measureTextPt, wrapEnglishText } from './label-layout.mjs';
import { expandBatchPrintSlots } from './csv-batch.mjs';

function f(n) { return Number(n).toFixed(2); }

const WINANSI_MAP = {
  '\u00B0': 0xB0, // degree °
  '\u00B1': 0xB1, // plus-minus ±
  '\u00B5': 0xB5, // micro sign µ
  '\u03BC': 0xB5, // greek small mu μ -> WinAnsi micro
  '\u00D7': 0xD7, // multiplication ×
  '\u00A9': 0xA9, // copyright ©
  '\u00AE': 0xAE, // registered ®
  '\u2122': 0x99  // trademark ™
};

export function normalizePdfText(str) {
  return String(str ?? '')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/·/g, '|');
}

export function encodePdfWinAnsi(str) {
  const norm = normalizePdfText(str);
  let out = '';
  for (const ch of norm) {
    const code = ch.charCodeAt(0);
    if (ch === '\\') out += '\\\\';
    else if (ch === '(') out += '\\(';
    else if (ch === ')') out += '\\)';
    else if (code >= 0x20 && code <= 0x7E) out += ch;
    else if (Object.prototype.hasOwnProperty.call(WINANSI_MAP, ch)) {
      out += String.fromCharCode(WINANSI_MAP[ch]);
    } else {
      out += ' ';
    }
  }
  return out;
}

function drawTextPdf(ops, x, topY, text, fs, bold, color, pageH, align = 'left') {
  const display = normalizePdfText(text);
  const encoded = encodePdfWinAnsi(display);
  let tx = x;
  if (align === 'center') tx = x - measureTextPt(display, fs, bold) / 2;
  else if (align === 'right') tx = x - measureTextPt(display, fs, bold);
  const py = pageH - topY;
  ops.push(`BT /${bold ? 'F2' : 'F1'} ${f(fs)} Tf ${hexToRgbOps(color)} rg ${f(tx)} ${f(py)} Td (${encoded}) Tj ET`);
}

function drawLinePdf(ops, x1, topY1, x2, topY2, width, color, pageH) {
  ops.push(`q ${hexToRgbOps(color)} RG ${f(width)} w ${f(x1)} ${f(pageH - topY1)} m ${f(x2)} ${f(pageH - topY2)} l S Q`);
}

function drawRectPdf(ops, x, topY, w, h, { fill = '', stroke = '', strokeWidth = 0.8 } = {}, pageH) {
  const py = pageH - topY - h;
  ops.push('q');
  if (fill) ops.push(`${hexToRgbOps(fill)} rg`);
  if (stroke) ops.push(`${hexToRgbOps(stroke)} RG ${f(strokeWidth)} w`);
  ops.push(`${f(x)} ${f(py)} ${f(w)} ${f(h)} re ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`);
  ops.push('Q');
}

function drawCropMarks(ops, x, topY, w, h, pageH, len = 6, off = 2) {
  const corners = [
    [x - off - len, topY, x - off, topY], [x, topY - off - len, x, topY - off],
    [x + w + off, topY, x + w + off + len, topY], [x + w, topY - off - len, x + w, topY - off],
    [x - off - len, topY + h, x - off, topY + h], [x, topY + h + off, x, topY + h + off + len],
    [x + w + off, topY + h, x + w + off + len, topY + h], [x + w, topY + h + off, x + w, topY + h + off + len]
  ];
  for (const [x1, y1, x2, y2] of corners) drawLinePdf(ops, x1, y1, x2, y2, 0.35, '#9CA3AF', pageH);
}

function renderLayoutAt(ops, layout, ox, oy, pageH) {
  const { box, frameMode, rects, lines, pictograms, texts } = layout;
  drawRectPdf(ops, ox + box.x, oy + box.y, box.w, box.h, { fill: '#FFFFFF', stroke: '#111827', strokeWidth: box.border }, pageH);
  for (const r of rects) {
    drawRectPdf(ops, ox + r.x, oy + r.y, r.w, r.h, { fill: r.fill, stroke: r.stroke, strokeWidth: r.strokeWidth }, pageH);
  }
  for (const ln of lines) {
    drawLinePdf(ops, ox + ln.x1, oy + ln.y1, ox + ln.x2, oy + ln.y2, ln.width, ln.color, pageH);
  }
  for (const p of pictograms) {
    ops.push(renderPictogramPdfOps(p.code, ox + p.x, oy + p.y, p.size, pageH, frameMode));
  }
  for (const t of texts) {
    drawTextPdf(ops, ox + t.x, oy + t.y, t.text, t.fs, t.bold, t.color, pageH, t.align || 'left');
  }
}

function drawCalibrationRuler(ops, x, topY, pageH) {
  // Exact 6.000 inch = 432.00 pt bar with inch top ticks and mm bottom ticks
  const rulerW = 432.0;
  const barY = topY + 12;
  drawLinePdf(ops, x, barY, x + rulerW, barY, 0.9, '#111827', pageH);
  for (let q = 0; q <= 24; q += 1) {
    const tx = x + q * 18;
    const h = q % 4 === 0 ? 9 : q % 2 === 0 ? 6 : 3.5;
    drawLinePdf(ops, tx, barY - h, tx, barY, q % 4 === 0 ? 0.8 : 0.45, '#111827', pageH);
    if (q % 4 === 0) drawTextPdf(ops, tx, barY - 10.5, `${q / 4} in`, 6.2, true, '#111827', pageH, 'center');
  }
  const ptPerMm = 72 / 25.4;
  for (let mm = 0; mm <= 150; mm += 5) {
    const tx = x + mm * ptPerMm;
    const h = mm % 10 === 0 ? 6.5 : 3.5;
    drawLinePdf(ops, tx, barY, tx, barY + h, mm % 10 === 0 ? 0.65 : 0.35, '#4B5563', pageH);
    if (mm % 20 === 0 || mm === 150) {
      drawTextPdf(ops, tx, barY + 13, `${mm}${mm === 150 ? ' mm' : ''}`, 5.5, false, '#4B5563', pageH, 'center');
    }
  }
}

function assemblePdfDocument(pages) {
  const objects = [];
  const addObj = (body) => { objects.push(body); return objects.length; };
  const catalogId = addObj('');
  const pagesId = addObj('');
  const f1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const pageIds = [];
  for (const pg of pages) {
    const stream = pg.ops.join('\n') + '\n';
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
    const pid = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pg.w} ${pg.h}] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pid);
  }
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks = ['%PDF-1.4\n'];
  const offsets = [0];
  let byteLen = chunks[0].length;
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(byteLen);
    const block = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    chunks.push(block);
    byteLen += block.length;
  }
  const xrefPos = byteLen;
  chunks.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= objects.length; i += 1) {
    chunks.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const text = chunks.join('');
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}

export function buildDualLayerProofPdf(state, evalRes, dualSpec) {
  const W = dualSpec.pageWidthPt;
  const H = dualSpec.pageHeightPt;
  const ops = [];
  const modeShort = evalRes.mode === 'small-3ml' ? '<=3 mL Vial' : '<=100 mL Container';
  const modeLabel = evalRes.mode === 'small-3ml' ? '<=3 mL Vial (f)(12)(iii)' : '<=100 mL Container (f)(12)(ii)';

  drawTextPdf(ops, 36, 30, `HazLabel Local - Dual-Layer Proof Sheet (${modeShort})`, 10.0, true, '#111827', H);
  const subName = wrapEnglishText(`Product: ${state.productName || 'Untitled'} | Print at 100% Actual Size (US Letter 8.5 x 11 in)`, 420, 7.2, 1, false).lines[0] || '';
  drawTextPdf(ops, 36, 42, subName, 7.2, false, '#374151', H);
  drawTextPdf(ops, W - 36, 30, '29 CFR 1910.1200(f)(12)', 8.0, true, '#1E3A5F', H, 'right');
  drawTextPdf(ops, W - 36, 42, 'US Letter (612 x 792 pt)', 7.0, false, '#4B5563', H, 'right');
  drawLinePdf(ops, 36, 48, W - 36, 48, 0.8, '#111827', H);

  drawTextPdf(ops, 36, 58, 'Calibration Check: Verify 0-6 in (152.4 mm) bar with a physical ruler before applying labels.', 6.6, false, '#374151', H);
  drawCalibrationRuler(ops, 90, 64, H);

  // Top zone: Linked Immediate Outer Package Full Label (4.0" x 3.3333")
  const outer = dualSpec.outerLabel;
  const outerX = (W - outer.widthPt) / 2;
  const outerY = 114;
  drawTextPdf(ops, 36, 106, 'ZONE 1: IMMEDIATE OUTER PACKAGE - FULL (f)(1) LABEL + MANDATORY (f)(12)(iv) STORAGE STATEMENT (4.0" x 3.333")', 7.4, true, '#1E3A5F', H);
  const outerLayout = computeFullLabelLayout(state, evalRes, { widthPt: outer.widthPt, heightPt: outer.heightPt, includeOuterStorage: true });
  renderLayoutAt(ops, outerLayout, outerX, outerY, H);
  drawCropMarks(ops, outerX, outerY, outer.widthPt, outer.heightPt, H);

  // Prerequisite notice box
  const preY = outerY + outer.heightPt + 14;
  drawRectPdf(ops, 36, preY, W - 72, 26, { fill: '#FFFBEB', stroke: '#D97706', strokeWidth: 0.6 }, H);
  const preLines = wrapEnglishText(`OSHA (f)(12) PREREQUISITE: ${evalRes.smallContainer.prerequisite}`, W - 84, 6.4, 2, true).lines;
  preLines.forEach((ln, idx) => drawTextPdf(ops, 42, preY + 10 + idx * 9, ln, 6.4, true, '#92400E', H));

  // Bottom zone: multi-up Inner Labels
  const innerSpec = evalRes.mode === 'small-3ml' ? dualSpec.inner3ml : dualSpec.inner100ml;
  const innerTopTitleY = preY + 42;
  drawTextPdf(ops, 36, innerTopTitleY, `ZONE 2: INNER CONTAINERS - ${modeLabel.toUpperCase()} (${innerSpec.perSheet}-UP, ${innerSpec.widthIn}" x ${innerSpec.heightIn}")`, 7.4, true, '#1E3A5F', H);

  const innerLayout = evalRes.mode === 'small-3ml'
    ? computeSmall3mlLayout(state, evalRes, { widthPt: innerSpec.widthPt, heightPt: innerSpec.heightPt })
    : computeSmall100mlLayout(state, evalRes, { widthPt: innerSpec.widthPt, heightPt: innerSpec.heightPt });

  const gridW = innerSpec.cols * innerSpec.widthPt + (innerSpec.cols - 1) * innerSpec.hGutterPt;
  const startX = (W - gridW) / 2;
  const startY = innerTopTitleY + 10;
  for (let r = 0; r < innerSpec.rows; r += 1) {
    for (let c = 0; c < innerSpec.cols; c += 1) {
      const ix = startX + c * (innerSpec.widthPt + innerSpec.hGutterPt);
      const iy = startY + r * (innerSpec.heightPt + innerSpec.vGutterPt);
      renderLayoutAt(ops, innerLayout, ix, iy, H);
      drawCropMarks(ops, ix, iy, innerSpec.widthPt, innerSpec.heightPt, H, 4.5, 1.5);
    }
  }

  // Footer disclaimer (always safely inside bottom margin)
  drawLinePdf(ops, 36, H - 36, W - 36, H - 36, 0.5, '#9CA3AF', H);
  drawTextPdf(ops, W / 2, H - 23, evalRes.disclaimer, 6.8, false, '#374151', H, 'center');
  return assemblePdfDocument([{ w: W, h: H, ops }]);
}

function renderBatchInnerSlot(ops, slot, x, y, cellW, cellH, pageH) {
  // Dashed cell guide showing physical die-cut boundary around the exact-size inner label(s)
  drawRectPdf(ops, x + 2, y + 2, cellW - 4, cellH - 4, { fill: '#FFFFFF', stroke: '#CBD5E1', strokeWidth: 0.5 }, pageH);
  if (slot.slotKind === 'inner-100ml') {
    const lw = 189;
    const lh = 90;
    const ix = x + (cellW - lw) / 2;
    const iy = y + Math.max(18, (cellH - lh) / 2 + 2);
    drawTextPdf(ops, x + cellW / 2, y + 12, 'INNER <=100 mL (f)(12)(ii) · 2.625" × 1.25" — Trim to crop marks', 5.8, true, '#1E3A5F', pageH, 'center');
    const innerLayout = computeSmall100mlLayout(slot.state, slot.evalRes, { widthPt: lw, heightPt: lh });
    renderLayoutAt(ops, innerLayout, ix, iy, pageH);
    drawCropMarks(ops, ix, iy, lw, lh, pageH, 4.5, 1.5);
    drawTextPdf(ops, x + cellW / 2, y + cellH - 7, 'Paired Inner Label — Store inside adjacent Immediate Outer Package', 5.0, false, '#4B5563', pageH, 'center');
  } else {
    // inner-3ml: 2-up exact 1.5" x 0.5" (108 x 36 pt) vial labels centered in cell
    const lw = 108;
    const lh = 36;
    const gap = 18;
    const totalW = lw * 2 + gap;
    const startX = x + (cellW - totalW) / 2;
    const iy = y + (cellH - lh) / 2 + 2;
    drawTextPdf(ops, x + cellW / 2, y + 14, 'INNER <=3 mL VIAL (f)(12)(iii) · 1.5" × 0.5" (2-Up) — Trim to crop marks', 5.8, true, '#1E3A5F', pageH, 'center');
    const innerLayout = computeSmall3mlLayout(slot.state, slot.evalRes, { widthPt: lw, heightPt: lh });
    for (let c = 0; c < 2; c += 1) {
      const vx = startX + c * (lw + gap);
      renderLayoutAt(ops, innerLayout, vx, iy, pageH);
      drawCropMarks(ops, vx, iy, lw, lh, pageH, 4.0, 1.5);
    }
    drawTextPdf(ops, x + cellW / 2, y + cellH - 10, 'Paired Micro-Vial Labels — Keep inside adjacent Immediate Outer Package', 5.0, false, '#4B5563', pageH, 'center');
  }
}

export function buildAveryBatchPdf(items, templateSpec, disclaimer) {
  const W = templateSpec.pageWidthPt;
  const H = templateSpec.pageHeightPt;
  const slots = expandBatchPrintSlots(items);
  const pages = [];
  const perPage = templateSpec.perPage;
  const totalPages = Math.max(1, Math.ceil(slots.length / perPage));

  for (let p = 0; p < totalPages; p += 1) {
    const ops = [];
    const slice = slots.slice(p * perPage, (p + 1) * perPage);
    drawTextPdf(ops, templateSpec.marginLeftPt, 20, `HazLabel Local - ${templateSpec.name} | Print 100% Actual Size | Page ${p + 1}/${totalPages}`, 7.0, true, '#4B5563', H);
    drawTextPdf(ops, W - templateSpec.marginLeftPt, 20, `Slots ${p * perPage + 1}-${p * perPage + slice.length} of ${slots.length}`, 6.8, false, '#6B7280', H, 'right');

    slice.forEach((slot, idx) => {
      const col = idx % templateSpec.cols;
      const row = Math.floor(idx / templateSpec.cols);
      const x = templateSpec.marginLeftPt + col * templateSpec.hPitchPt;
      const y = templateSpec.marginTopPt + row * templateSpec.vPitchPt;
      if (slot.slotKind === 'inner-100ml' || slot.slotKind === 'inner-3ml') {
        renderBatchInnerSlot(ops, slot, x, y, templateSpec.labelWidthPt, templateSpec.labelHeightPt, H);
      } else {
        const layout = computeFullLabelLayout(slot.state, slot.evalRes, {
          widthPt: templateSpec.labelWidthPt,
          heightPt: templateSpec.labelHeightPt,
          includeOuterStorage: slot.slotKind === 'outer'
        });
        renderLayoutAt(ops, layout, x, y, H);
      }
    });

    drawTextPdf(ops, W / 2, H - 14, disclaimer, 6.2, false, '#4B5563', H, 'center');
    pages.push({ w: W, h: H, ops });
  }
  return assemblePdfDocument(pages);
}

export function buildThermal4x6BatchPdf(items, thermalSpec) {
  const W = thermalSpec.pageWidthPt;
  const H = thermalSpec.pageHeightPt;
  const m = thermalSpec.quietMarginPt;
  const slots = expandBatchPrintSlots(items);
  const pages = slots.map((slot) => {
    const ops = [];
    if (slot.slotKind === 'inner-100ml') {
      drawRectPdf(ops, m, m, thermalSpec.labelWidthPt, thermalSpec.labelHeightPt, { fill: '#FFFFFF', stroke: '#9CA3AF', strokeWidth: 0.6 }, H);
      drawTextPdf(ops, W / 2, m + 16, 'INNER CONTAINER LABELS (<=100 mL)', 8.2, true, '#1E3A5F', H, 'center');
      drawTextPdf(ops, W / 2, m + 27, '29 CFR 1910.1200(f)(12)(ii) · 3-Up (2.625" × 1.25")', 6.4, false, '#4B5563', H, 'center');
      const innerLayout = computeSmall100mlLayout(slot.state, slot.evalRes, { widthPt: 189, heightPt: 90 });
      const ix = (W - 189) / 2;
      for (let r = 0; r < 3; r += 1) {
        const iy = m + 42 + r * 116;
        renderLayoutAt(ops, innerLayout, ix, iy, H);
        drawCropMarks(ops, ix, iy, 189, 90, H, 5.0, 2.0);
      }
      drawTextPdf(ops, W / 2, H - m - 10, 'Pair with preceding 4" × 6" Immediate Outer Package label', 5.8, false, '#4B5563', H, 'center');
    } else if (slot.slotKind === 'inner-3ml') {
      drawRectPdf(ops, m, m, thermalSpec.labelWidthPt, thermalSpec.labelHeightPt, { fill: '#FFFFFF', stroke: '#9CA3AF', strokeWidth: 0.6 }, H);
      drawTextPdf(ops, W / 2, m + 16, 'INNER VIAL LABELS (<=3 mL)', 8.2, true, '#1E3A5F', H, 'center');
      drawTextPdf(ops, W / 2, m + 27, '29 CFR 1910.1200(f)(12)(iii) · 6-Up (1.5" × 0.5")', 6.4, false, '#4B5563', H, 'center');
      const innerLayout = computeSmall3mlLayout(slot.state, slot.evalRes, { widthPt: 108, heightPt: 36 });
      const startX = (W - (108 * 2 + 16)) / 2;
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 2; c += 1) {
          const vx = startX + c * (108 + 16);
          const vy = m + 64 + r * 88;
          renderLayoutAt(ops, innerLayout, vx, vy, H);
          drawCropMarks(ops, vx, vy, 108, 36, H, 4.5, 1.8);
        }
      }
      drawTextPdf(ops, W / 2, H - m - 10, 'Pair with preceding 4" × 6" Immediate Outer Package label', 5.8, false, '#4B5563', H, 'center');
    } else {
      const layout = computeFullLabelLayout(slot.state, slot.evalRes, {
        widthPt: thermalSpec.labelWidthPt,
        heightPt: thermalSpec.labelHeightPt,
        includeOuterStorage: slot.slotKind === 'outer'
      });
      renderLayoutAt(ops, layout, m, m, H);
    }
    return { w: W, h: H, ops };
  });
  return assemblePdfDocument(pages);
}
