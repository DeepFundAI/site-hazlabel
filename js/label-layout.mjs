// Shared deterministic point-based layout engine (1 in = 72 pt) for 100% WYSIWYG SVG & Vector PDF output

function charWidthUnits(ch) {
  const code = ch.codePointAt(0);
  if (code <= 0x20) return 0.28;
  if (ch === '°') return 0.42;
  if (ch === '±' || ch === 'µ' || ch === 'μ' || ch === '×') return 0.58;
  if ('WM@%#&'.includes(ch)) return 0.88;
  if (/[A-Z]/.test(ch)) return 0.68;
  if (/[0-9]/.test(ch)) return 0.56;
  if ('ijlI.,:;\'"!|()[]/\\-'.includes(ch)) return 0.30;
  return 0.54;
}

export function measureTextPt(str, fontSizePt, bold = false) {
  const factor = bold ? 1.06 : 1.0;
  let w = 0;
  for (const ch of String(str || '')) w += charWidthUnits(ch) * fontSizePt * factor;
  return w;
}

export function wrapEnglishText(text, maxWidthPt, fontSizePt, maxLines = 60, bold = false) {
  const src = String(text || '').replace(/\s+/g, ' ').trim();
  if (!src) return { lines: [], clipped: false };
  const limit = Math.max(12, maxWidthPt * 0.92);
  const rawTokens = src.split(' ');
  const words = [];
  for (const tok of rawTokens) {
    if (tok.includes('/') && measureTextPt(tok, fontSizePt, bold) > limit * 0.45) {
      const parts = tok.split('/');
      parts.forEach((p, idx) => words.push(idx < parts.length - 1 ? `${p}/` : p));
    } else {
      words.push(tok);
    }
  }
  const lines = [];
  let current = '';
  let clipped = false;

  const pushLine = (line) => {
    lines.push(line);
    if (lines.length >= maxLines) {
      clipped = true;
      return false;
    }
    return true;
  };

  for (let wi = 0; wi < words.length; wi += 1) {
    let word = words[wi];
    // Split oversized single token character-by-character so it never overflows
    while (measureTextPt(word, fontSizePt, bold) > limit) {
      if (current) {
        if (!pushLine(current)) break;
        current = '';
      }
      let cut = 1;
      while (cut < word.length && measureTextPt(word.slice(0, cut + 1), fontSizePt, bold) <= limit) {
        cut += 1;
      }
      if (!pushLine(word.slice(0, cut))) break;
      word = word.slice(cut);
    }
    if (clipped) break;
    const sep = current && !current.endsWith('/') ? ' ' : '';
    const candidate = current ? `${current}${sep}${word}` : word;
    if (measureTextPt(candidate, fontSizePt, bold) <= limit) {
      current = candidate;
    } else {
      if (current && !pushLine(current)) break;
      current = word;
    }
  }
  if (!clipped && current) lines.push(current);
  if (clipped && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 2 && measureTextPt(`${last}...`, fontSizePt, bold) > limit) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[lines.length - 1] = `${last}...`;
  }
  return { lines, clipped };
}

function buildBodyParagraphs(evalRes, showCodes) {
  const paras = [];
  if (evalRes.finalH.length > 0) {
    const hJoined = evalRes.finalH
      .map((h) => (showCodes ? `${h.code}: ${h.text}` : h.text))
      .join('. ');
    paras.push({ heading: 'HAZARD STATEMENTS: ', text: `${hJoined}.`, kind: 'h' });
  }
  for (const grp of evalRes.pGroups) {
    const joined = grp.items
      .map((p) => (showCodes ? `${p.code}: ${p.text}` : p.text))
      .join('. ');
    paras.push({ heading: `${grp.label.toUpperCase()}: `, text: `${joined}.`, kind: 'p' });
  }
  return paras;
}

function layoutFlowBody(paras, innerW, boxH, baseFs, minFs, preferTwoCols) {
  const colGap = 7;
  const colW = (innerW - colGap) / 2;
  const steps = 22;

  const tryFit = (twoCols) => {
    const targetW = twoCols ? colW : innerW;
    for (let s = 0; s <= steps; s += 1) {
      const fs = baseFs - ((baseFs - minFs) * s) / steps;
      const lhRatio = fs <= 4.6 ? 1.18 : 1.22;
      const lh = fs * lhRatio;
      const linesPerCol = Math.max(1, Math.floor((boxH - fs * 0.35) / lh));
      const capacity = twoCols ? linesPerCol * 2 : linesPerCol;
      const rows = [];
      for (const p of paras) {
        const wrapped = wrapEnglishText(`${p.heading}${p.text}`, targetW, fs, 300, p.kind === 'h');
        for (const line of wrapped.lines) rows.push({ text: line, kind: p.kind });
      }
      if (rows.length <= capacity) {
        if (twoCols) {
          const splitIdx = Math.min(linesPerCol, Math.ceil(rows.length / 2));
          return {
            fs,
            lh,
            twoCols: true,
            colW,
            colGap,
            leftRows: rows.slice(0, splitIdx),
            rightRows: rows.slice(splitIdx),
            clipped: false,
            overflowLineCount: 0
          };
        }
        return {
          fs,
          lh,
          twoCols: false,
          colW: innerW,
          colGap: 0,
          leftRows: rows,
          rightRows: [],
          clipped: false,
          overflowLineCount: 0
        };
      }
      if (s === steps) {
        const kept = rows.slice(0, capacity);
        const overflowLineCount = rows.length - capacity;
        return {
          fs,
          lh,
          twoCols,
          colW: twoCols ? colW : innerW,
          colGap: twoCols ? colGap : 0,
          leftRows: twoCols ? kept.slice(0, linesPerCol) : kept,
          rightRows: twoCols ? kept.slice(linesPerCol) : [],
          clipped: true,
          overflowLineCount
        };
      }
    }
    return { fs: minFs, lh: minFs * 1.18, twoCols: false, colW: innerW, colGap: 0, leftRows: [], rightRows: [], clipped: false, overflowLineCount: 0 };
  };

  if (preferTwoCols) {
    return tryFit(true);
  }
  const single = tryFit(false);
  if (!single.clipped || innerW < 180) return single;
  const dual = tryFit(true);
  return (!dual.clipped || dual.overflowLineCount < single.overflowLineCount) ? dual : single;
}

function placePictograms(pics, innerX, startY, innerW, availH, preferredMaxPt, minPicPt = 14) {
  if (!pics.length) return { placed: [], nextY: startY };
  const gap = Math.max(2.5, Math.min(5.0, innerW * 0.018));
  const maxColsFit = Math.max(1, Math.floor((innerW + gap) / (minPicPt + gap)));
  let maxPerRow;
  if (pics.length <= maxColsFit) {
    maxPerRow = pics.length;
  } else {
    const minRows = Math.ceil(pics.length / maxColsFit);
    maxPerRow = Math.min(maxColsFit, Math.ceil(pics.length / minRows));
  }
  const rowsCount = Math.ceil(pics.length / maxPerRow);
  const maxByW = (innerW - gap * (maxPerRow - 1)) / maxPerRow;
  const maxByH = (availH - gap * rowsCount) / rowsCount;
  const picSize = Math.max(8, Math.min(preferredMaxPt, maxByW, maxByH));

  const placed = [];
  let y = startY;
  for (let r = 0; r < rowsCount; r += 1) {
    const slice = pics.slice(r * maxPerRow, (r + 1) * maxPerRow);
    const rowW = slice.length * picSize + (slice.length - 1) * gap;
    const rowStartX = innerX + (innerW - rowW) / 2;
    for (let c = 0; c < slice.length; c += 1) {
      placed.push({ code: slice[c], x: rowStartX + c * (picSize + gap), y, size: picSize });
    }
    y += picSize + gap;
  }
  return { placed, nextY: y };
}

export function computeFullLabelLayout(state, evalRes, { widthPt = 288, heightPt = 240, includeOuterStorage = false } = {}) {
  const W = widthPt;
  const H = heightPt;
  const isCompact = H <= 160;
  const margin = isCompact ? 3.5 : Math.max(4, Math.min(7.5, W * 0.022));
  const border = isCompact ? 1.1 : Math.max(1.2, Math.min(2.0, W * 0.006));
  const pad = isCompact ? 4.2 : Math.max(5, Math.min(8.5, W * 0.026));
  const boxX = margin;
  const boxY = margin;
  const boxW = W - margin * 2;
  const boxH = H - margin * 2;
  const innerX = boxX + border * 0.5 + pad;
  const innerW = boxW - border - pad * 2;
  const innerBottom = boxY + boxH - border * 0.5 - pad * 0.55;
  const frameMode = state.frameMode === 'black' ? 'black' : 'red';
  const accentColor = frameMode === 'black' ? '#111827' : '#D91E18';

  const texts = [];
  const lines = [];
  const rects = [];
  let y = boxY + border * 0.5 + (isCompact ? pad * 0.75 : pad);

  // 1. Header: Product Identifier + CAS
  const titleBaseFs = isCompact ? Math.min(9.0, W * 0.032) : Math.max(8.5, Math.min(13.0, W * 0.042, H * 0.068));
  const nameRaw = String(state.productName || 'Untitled Chemical Product').trim();
  const titleFs = nameRaw.length > 52 ? Math.max(6.8, titleBaseFs * 0.78) : titleBaseFs;
  const titleWrap = wrapEnglishText(nameRaw, innerW, titleFs, 2, true);
  for (const ln of titleWrap.lines) {
    y += titleFs;
    texts.push({ x: innerX, y, fs: titleFs, bold: true, color: '#111827', text: ln });
    y += titleFs * (isCompact ? 0.16 : 0.20);
  }

  const casStr = String(state.cas || '').trim() ? `CAS: ${String(state.cas).trim()}` : '';
  const metaParts = [casStr, includeOuterStorage ? 'OUTER PACKAGE 29 CFR 1910.1200(f)(12)(iv)' : 'OSHA HazCom 2024 (29 CFR 1910.1200(f)(1))'].filter(Boolean);
  const subFs = isCompact ? 5.0 : Math.max(5.5, Math.min(7.2, W * 0.023));
  const subWrap = wrapEnglishText(metaParts.join(' | '), innerW, subFs, 1, false);
  for (const ln of subWrap.lines) {
    y += subFs;
    texts.push({ x: innerX, y, fs: subFs, bold: false, color: '#374151', text: ln });
    y += subFs * 0.20;
  }

  y += isCompact ? 1.2 : 2.0;
  lines.push({ x1: innerX, y1: y, x2: innerX + innerW, y2: y, width: 0.65, color: '#111827' });
  y += isCompact ? 2.2 : 3.2;

  // Pre-compute Footer & Optional Outer Storage Banner
  const footFs = isCompact ? 4.6 : Math.max(5.2, Math.min(7.0, H * 0.030));
  const footLh = footFs * 1.18;
  const supParts = [state.supplier, state.address].filter((v) => String(v || '').trim()).join(' - ');
  const contactStr = [supParts, state.phone ? `US Tel: ${String(state.phone).trim()}` : 'US Tel: Required'].filter(Boolean).join(' | ');
  const contactLines = wrapEnglishText(contactStr, innerW, footFs, 2, true).lines;

  const discFs = isCompact ? 4.0 : Math.max(4.4, Math.min(5.5, H * 0.024));
  const discLh = discFs * 1.18;
  const discLines = wrapEnglishText(evalRes.disclaimer, innerW, discFs, 2, false).lines;

  let storageLines = [];
  const storFs = isCompact ? 4.3 : Math.max(5.0, Math.min(6.4, H * 0.027));
  const storLh = storFs * 1.18;
  let storBannerH = 0;
  if (includeOuterStorage) {
    storageLines = wrapEnglishText(`OUTER PACKAGE REQUIREMENT: ${evalRes.smallContainer.outerStorageStatement}`, innerW - 6, storFs, 3, true).lines;
    storBannerH = storageLines.length * storLh + (isCompact ? 3.5 : 5.0);
  }

  const footerH = 3.0 + contactLines.length * footLh + discLines.length * discLh + (storBannerH ? storBannerH + 2.5 : 0);
  const bodyBottom = innerBottom - footerH;

  // 2. Pictograms & Signal Word (adaptive band height so dense H/P statements never clip)
  const paras = buildBodyParagraphs(evalRes, state.showCodes !== false);
  const totalBodyChars = paras.reduce((acc, p) => acc + p.heading.length + p.text.length, 0);
  const sigFs = isCompact ? 7.8 : Math.max(8.5, Math.min(12.5, H * 0.062));
  const sigBandH = evalRes.signalWord !== 'none' ? sigFs + (isCompact ? 2.5 : 3.5) : 0;
  const minBodyReserve = paras.length > 0 ? Math.min(isCompact ? 56 : 96, H * (isCompact ? 0.44 : 0.42)) : 4;
  const picMaxCap = isCompact ? 22 : (totalBodyChars > 520 ? H * 0.20 : H * 0.26);
  const picMaxBandH = Math.max(14, Math.min(picMaxCap, bodyBottom - y - sigBandH - minBodyReserve));
  const picPref = isCompact ? 21 : Math.min(totalBodyChars > 520 ? 32 : 42, H * 0.21);
  const { placed: pictograms, nextY } = placePictograms(evalRes.finalPictograms, innerX, y, innerW, picMaxBandH, picPref, isCompact ? 12 : 14);
  y = nextY;

  if (evalRes.signalWord !== 'none') {
    const sigColor = evalRes.signalWord === 'danger' ? accentColor : '#111827';
    y += sigFs * 0.85;
    texts.push({ x: innerX + innerW / 2, y, fs: sigFs, bold: true, align: 'center', color: sigColor, text: evalRes.signalWordLabel });
    y += isCompact ? 2.5 : 3.5;
  }

  // 3. Body: True cross-two-column newspaper flow + adaptive font/leading (zero silent ...(see SDS) truncation)
  const bodyAvailH = Math.max(8, bodyBottom - y);
  const baseBodyFs = isCompact ? 5.8 : Math.max(5.5, Math.min(8.2, H * 0.034));
  const minBodyFs = isCompact ? 3.1 : 3.6;
  let bodyClipped = false;
  let overflowLineCount = 0;

  if (paras.length > 0 && bodyAvailH > 8) {
    const hParas = paras.filter((p) => p.kind === 'h');
    const pParas = paras.filter((p) => p.kind === 'p');
    const preferTwoCols = innerW >= 200 && (hParas.length > 0 && pParas.length > 0 || totalBodyChars > 240);
    const fit = layoutFlowBody(paras, innerW, bodyAvailH, baseBodyFs, minBodyFs, preferTwoCols);
    bodyClipped = fit.clipped;
    overflowLineCount = fit.overflowLineCount;

    let ly = y;
    for (const r of fit.leftRows) {
      ly += fit.lh;
      texts.push({ x: innerX, y: ly, fs: fit.fs, bold: r.kind === 'h', color: r.kind === 'h' ? '#111827' : '#1f2937', text: r.text });
    }
    if (fit.twoCols && fit.rightRows.length > 0) {
      let ry = y;
      const rightX = innerX + fit.colW + fit.colGap;
      for (const r of fit.rightRows) {
        ry += fit.lh;
        texts.push({ x: rightX, y: ry, fs: fit.fs, bold: r.kind === 'h', color: r.kind === 'h' ? '#111827' : '#1f2937', text: r.text });
      }
    }
  }

  // 4. Optional Outer Package Mandatory Storage Banner + Footer
  let fy = bodyBottom + 1.2;
  if (includeOuterStorage && storageLines.length > 0) {
    rects.push({ x: innerX, y: fy, w: innerW, h: storBannerH, fill: '#FEF2F2', stroke: accentColor, strokeWidth: 0.65 });
    let sy = fy + (isCompact ? 1.8 : 2.2);
    for (const ln of storageLines) {
      sy += storLh * 0.88;
      texts.push({ x: innerX + 3, y: sy, fs: storFs, bold: true, color: frameMode === 'black' ? '#111827' : '#991B1B', text: ln });
    }
    fy += storBannerH + 2.0;
  }

  lines.push({ x1: innerX, y1: fy, x2: innerX + innerW, y2: fy, width: 0.5, color: '#9CA3AF' });
  fy += 1.2;
  for (const ln of contactLines) {
    fy += footLh;
    texts.push({ x: innerX, y: fy, fs: footFs, bold: true, color: '#111827', text: ln });
  }
  for (const ln of discLines) {
    fy += discLh;
    texts.push({ x: innerX, y: fy, fs: discFs, bold: false, color: '#6B7280', text: ln });
  }

  return { widthPt: W, heightPt: H, box: { x: boxX, y: boxY, w: boxW, h: boxH, border }, frameMode, rects, lines, pictograms, texts, bodyClipped, overflowLineCount };
}

export function computeSmall100mlLayout(state, evalRes, { widthPt = 189, heightPt = 90 } = {}) {
  const W = widthPt;
  const H = heightPt;
  const margin = 3.0;
  const border = 1.0;
  const pad = 4.0;
  const boxX = margin;
  const boxY = margin;
  const boxW = W - margin * 2;
  const boxH = H - margin * 2;
  const innerX = boxX + border * 0.5 + pad;
  const innerW = boxW - border - pad * 2;
  const innerBottom = boxY + boxH - border * 0.5 - pad * 0.6;
  const frameMode = state.frameMode === 'black' ? 'black' : 'red';
  const accentColor = frameMode === 'black' ? '#111827' : '#D91E18';

  const texts = [];
  const lines = [];
  const rects = [];
  let y = boxY + border * 0.5 + pad * 0.8;

  // 1. Product Identifier + CAS
  const nameRaw = String(state.productName || 'Untitled Chemical').trim();
  const titleFs = nameRaw.length > 42 ? 6.2 : 7.6;
  const casPart = String(state.cas || '').trim() ? ` (CAS ${String(state.cas).trim()})` : '';
  const titleWrap = wrapEnglishText(`${nameRaw}${casPart}`, innerW, titleFs, 2, true);
  for (const ln of titleWrap.lines) {
    y += titleFs;
    texts.push({ x: innerX, y, fs: titleFs, bold: true, color: '#111827', text: ln });
    y += 1.2;
  }
  lines.push({ x1: innerX, y1: y + 0.8, x2: innerX + innerW, y2: y + 0.8, width: 0.45, color: '#111827' });
  y += 2.5;

  // Reserve bottom for mandatory (f)(12)(ii) outer-package referral + Manufacturer/Phone
  const stmtFs = 4.6;
  const stmtLines = wrapEnglishText(evalRes.smallContainer.inner100mlStatement, innerW, stmtFs, 2, true).lines;
  const mfgFs = 4.6;
  const mfgText = `${String(state.supplier || 'Manufacturer').trim()} | ${String(state.phone || 'US Tel Required').trim()}`;
  const mfgLines = wrapEnglishText(mfgText, innerW, mfgFs, 1, false).lines;
  const bottomH = 2.0 + stmtLines.length * (stmtFs * 1.18) + mfgLines.length * (mfgFs * 1.18);
  const midBottom = innerBottom - bottomH;

  // 2. Pictograms (left/top) + Signal Word
  const sigFs = 7.4;
  const sigH = evalRes.signalWord !== 'none' ? sigFs + 2.0 : 0;
  const picAvailH = Math.max(12, midBottom - y - sigH);
  const { placed: pictograms, nextY } = placePictograms(evalRes.finalPictograms, innerX, y, innerW, picAvailH, 24, 11);
  y = nextY;

  if (evalRes.signalWord !== 'none') {
    const sigColor = evalRes.signalWord === 'danger' ? accentColor : '#111827';
    texts.push({ x: innerX + innerW / 2, y: Math.min(midBottom - 1, y + sigFs * 0.82), fs: sigFs, bold: true, align: 'center', color: sigColor, text: evalRes.signalWordLabel });
  }

  let fy = midBottom + 0.8;
  lines.push({ x1: innerX, y1: fy, x2: innerX + innerW, y2: fy, width: 0.35, color: '#9CA3AF' });
  fy += 0.8;
  for (const ln of mfgLines) {
    fy += mfgFs * 1.16;
    texts.push({ x: innerX, y: fy, fs: mfgFs, bold: false, color: '#111827', text: ln });
  }
  for (const ln of stmtLines) {
    fy += stmtFs * 1.16;
    texts.push({ x: innerX, y: fy, fs: stmtFs, bold: true, color: frameMode === 'black' ? '#111827' : '#991B1B', text: ln });
  }

  return { widthPt: W, heightPt: H, box: { x: boxX, y: boxY, w: boxW, h: boxH, border }, frameMode, rects, lines, pictograms, texts, bodyClipped: false };
}

export function computeSmall3mlLayout(state, evalRes, { widthPt = 108, heightPt = 36 } = {}) {
  const W = widthPt;
  const H = heightPt;
  const margin = 2.0;
  const border = 0.8;
  const pad = 3.0;
  const boxX = margin;
  const boxY = margin;
  const boxW = W - margin * 2;
  const boxH = H - margin * 2;
  const innerX = boxX + border * 0.5 + pad;
  const innerW = boxW - border - pad * 2;
  const frameMode = state.frameMode === 'black' ? 'black' : 'red';

  const texts = [];
  const nameRaw = String(state.productName || 'Untitled Vial').trim();
  const titleFs = nameRaw.length > 36 ? 5.2 : nameRaw.length > 20 ? 6.0 : 7.0;
  const titleWrap = wrapEnglishText(nameRaw, innerW, titleFs, 2, true);
  let y = boxY + border * 0.5 + 3.0;
  for (const ln of titleWrap.lines) {
    y += titleFs;
    texts.push({ x: innerX, y, fs: titleFs, bold: true, color: '#111827', text: ln });
    y += 1.0;
  }
  const casSub = [String(state.cas || '').trim() ? `CAS ${String(state.cas).trim()}` : '', '<=3 mL: See Outer Pkg'].filter(Boolean).join(' | ');
  const subFs = 4.3;
  const subWrap = wrapEnglishText(casSub, innerW, subFs, 1, false);
  if (subWrap.lines[0]) {
    texts.push({ x: innerX, y: Math.min(boxY + boxH - 2.6, y + subFs + 0.6), fs: subFs, bold: false, color: '#374151', text: subWrap.lines[0] });
  }

  return { widthPt: W, heightPt: H, box: { x: boxX, y: boxY, w: boxW, h: boxH, border }, frameMode, rects: [], lines: [], pictograms: [], texts, bodyClipped: false };
}
