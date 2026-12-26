// Pure client-side export & strict whitelist JSON import helpers (zero network calls, CSP connect-src 'none' safe)
import { createBlankState, FIELD_LIMITS } from './osha-engine.mjs';

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadSvgFile(svgString, filename) {
  triggerBlobDownload(new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }), filename);
}

export function downloadPdfBytes(pdfBytes, filename) {
  triggerBlobDownload(new Blob([pdfBytes], { type: 'application/pdf' }), filename);
}

export function downloadCsvText(csvString, filename) {
  triggerBlobDownload(new Blob([csvString], { type: 'text/csv;charset=utf-8' }), filename);
}

export function downloadJsonFile(dataObj, filename) {
  const json = JSON.stringify(dataObj, null, 2) + '\n';
  triggerBlobDownload(new Blob([json], { type: 'application/json;charset=utf-8' }), filename);
}

export function downloadPng300Dpi(svgString, widthPt, heightPt, filename) {
  return new Promise((resolve, reject) => {
    const pxPerPt = 300 / 72;
    const targetW = Math.max(1, Math.round(widthPt * pxPerPt));
    const targetH = Math.max(1, Math.round(heightPt * pxPerPt));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);

    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error('PNG_ENCODE_FAILED'));
        triggerBlobDownload(blob, filename);
        resolve({ width: targetW, height: targetH, dpi: 300 });
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('SVG_IMAGE_DECODE_FAILED'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);
  });
}

export function sanitizeFilename(name, fallback = 'hazlabel') {
  const cleaned = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 44);
  return cleaned || fallback;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function parseImportedHazJson(text, hazardsDict, templatesDict) {
  if (typeof text !== 'string' || text.length > 200000) {
    throw new Error('File exceeds 200 KB limit or is invalid. Current label preserved.');
  }
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('Malformed JSON syntax. Current label preserved.');
  }
  if (!isPlainObject(obj) || obj.format !== 'hazlabel-local-v1' || !isPlainObject(obj.state)) {
    throw new Error('Unrecognized file format. Import a JSON backup exported by HazLabel Local.');
  }

  const s = obj.state;
  const validTemplates = new Set(templatesDict.templates.map((t) => t.id));
  const validModes = new Set(['full-f1', 'small-100ml', 'small-3ml']);
  const validHazards = new Set(hazardsDict.hazardClasses.map((c) => c.id));
  const validH = new Set(Object.keys(hazardsDict.hStatements));
  const validP = new Set(Object.keys(hazardsDict.pStatements));

  if (typeof s.productName !== 'string') throw new Error('Import rejected: productName must be a string.');
  for (const field of ['cas', 'supplier', 'address', 'phone']) {
    if (s[field] !== undefined && typeof s[field] !== 'string') {
      throw new Error(`Import rejected: ${field} must be a string.`);
    }
  }
  const mode = s.mode === undefined ? 'full-f1' : s.mode;
  if (!validModes.has(mode)) throw new Error('Import rejected: invalid mode.');
  const templateId = s.templateId === undefined ? 'avery-5164' : s.templateId;
  if (!validTemplates.has(templateId)) throw new Error('Import rejected: invalid US templateId.');
  const frameMode = s.frameMode === undefined ? 'red' : s.frameMode;
  if (frameMode !== 'red' && frameMode !== 'black') throw new Error('Import rejected: frameMode must be red or black.');
  const showCodes = s.showCodes === undefined ? true : s.showCodes;
  if (typeof showCodes !== 'boolean') throw new Error('Import rejected: showCodes must be boolean.');

  const checkCodes = (arr, set, name, maxLen) => {
    if (arr === undefined) return [];
    if (!Array.isArray(arr) || arr.length > maxLen) throw new Error(`Import rejected: ${name} must be an array (max ${maxLen}).`);
    const out = [];
    for (const item of arr) {
      if (typeof item !== 'string' || !set.has(item)) throw new Error(`Import rejected: unknown code in ${name}.`);
      if (!out.includes(item)) out.push(item);
    }
    return out;
  };

  const prodTrim = s.productName.trim();
  const casTrim = (s.cas || '').trim();
  const supTrim = (s.supplier || '').trim();
  const addrTrim = (s.address || '').trim();
  const phoneTrim = (s.phone || '').trim();

  if (prodTrim.length > FIELD_LIMITS.productName) throw new Error(`Import rejected: productName exceeds ${FIELD_LIMITS.productName} chars.`);
  if (casTrim.length > FIELD_LIMITS.cas) throw new Error(`Import rejected: cas exceeds ${FIELD_LIMITS.cas} chars.`);
  if (supTrim.length > FIELD_LIMITS.supplier) throw new Error(`Import rejected: supplier exceeds ${FIELD_LIMITS.supplier} chars.`);
  if (addrTrim.length > FIELD_LIMITS.address) throw new Error(`Import rejected: address exceeds ${FIELD_LIMITS.address} chars.`);
  if (phoneTrim.length > FIELD_LIMITS.phone) throw new Error(`Import rejected: phone exceeds ${FIELD_LIMITS.phone} chars.`);

  // Full state reset from createBlankState() guarantees zero cross-chemical residue (zero silent .slice())
  return {
    format: obj.format,
    exportedAt: typeof obj.exportedAt === 'string' && obj.exportedAt.length <= 40 ? obj.exportedAt : '',
    state: {
      ...createBlankState(),
      productName: prodTrim,
      cas: casTrim,
      supplier: supTrim,
      address: addrTrim,
      phone: phoneTrim,
      mode,
      templateId,
      frameMode,
      showCodes,
      hazardIds: checkCodes(s.hazardIds, validHazards, 'hazardIds', 25),
      extraHCodes: checkCodes(s.extraHCodes, validH, 'extraHCodes', 30),
      removedHCodes: checkCodes(s.removedHCodes, validH, 'removedHCodes', 30),
      extraPCodes: checkCodes(s.extraPCodes, validP, 'extraPCodes', 40),
      removedPCodes: checkCodes(s.removedPCodes, validP, 'removedPCodes', 40)
    }
  };
}
