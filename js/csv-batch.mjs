// Batch CSV parser (RFC 4180, up to 100 rows free), formula-injection sanitizer & dirty-state lock engine
import { createBlankState, evaluateOshaLabel, FIELD_LIMITS } from './osha-engine.mjs';

export const MAX_FREE_CSV_ROWS = 100;
const FORMULA_PREFIX_RE = /^[\s]*[=+\-@]|^[\t\r]/;

export function sanitizeCsvCellForExport(value) {
  const raw = String(value ?? '');
  const safe = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildSafeCsvTemplate(sampleRows) {
  const headers = ['product_name', 'cas', 'mode', 'hazard_ids', 'supplier', 'address', 'phone', 'copies'];
  const lines = [headers.join(',')];
  for (const row of sampleRows) {
    lines.push(headers.map((h) => sanitizeCsvCellForExport(row[h] ?? '')).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

export function parseCsvMatrix(csvText) {
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new Error('Unclosed quoted field in CSV input.');
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => String(cell || '').trim().length > 0));
}

export function parseAndValidateBatchCsv(csvText, hazardsDict, rules, frameMode = 'red') {
  const errors = [];
  let matrix;
  try {
    matrix = parseCsvMatrix(csvText);
  } catch (err) {
    return { ok: false, errors: [err.message], rows: [], expandedItems: [] };
  }
  if (matrix.length < 2) {
    return { ok: false, errors: ['CSV must contain a header row and at least 1 chemical row.'], rows: [], expandedItems: [] };
  }

  const header = matrix[0].map((h) => String(h || '').trim().toLowerCase());
  const idxOf = (col) => header.indexOf(col);
  const reqCols = ['product_name', 'hazard_ids'];
  for (const col of reqCols) {
    if (idxOf(col) === -1) errors.push(`Missing required header column: "${col}".`);
  }
  if (errors.length > 0) return { ok: false, errors, rows: [], expandedItems: [] };

  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_FREE_CSV_ROWS) {
    return {
      ok: false,
      errors: [`Row count (${dataRows.length}) exceeds the ${MAX_FREE_CSV_ROWS}-row local batch limit. Split CSV into <=${MAX_FREE_CSV_ROWS} rows per run.`],
      rows: [],
      expandedItems: []
    };
  }

  const validHazardIds = new Set(hazardsDict.hazardClasses.map((c) => c.id));
  const validModes = new Set(['full-f1', 'small-100ml', 'small-3ml']);
  const parsedRows = [];
  const expandedItems = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const raw = dataRows[i];
    const lineNo = i + 2;
    const get = (col) => {
      const idx = idxOf(col);
      return idx >= 0 && idx < raw.length ? String(raw[idx] || '').trim() : '';
    };

    const productName = get('product_name');
    const cas = get('cas');
    const modeRaw = (get('mode') || 'full-f1').toLowerCase();
    const hazardRaw = get('hazard_ids');
    const supplier = get('supplier');
    const address = get('address');
    const phone = get('phone');
    const copiesRaw = get('copies');

    if (!validModes.has(modeRaw)) {
      errors.push(`Row ${lineNo}: BLOCKED — invalid mode "${modeRaw}" (use full-f1, small-100ml, or small-3ml).`);
    }

    const hazardIds = hazardRaw
      .split(/[;|]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const unknownHaz = hazardIds.filter((h) => !validHazardIds.has(h));
    if (unknownHaz.length > 0) {
      errors.push(`Row ${lineNo}: BLOCKED — unknown hazard_ids (${unknownHaz.join(', ')}).`);
    }

    const copies = copiesRaw ? Number(copiesRaw) : 1;
    if (!Number.isInteger(copies) || copies < 1 || copies > 20) {
      errors.push(`Row ${lineNo}: BLOCKED — copies must be an integer between 1 and 20 (got "${copiesRaw}").`);
    }

    // Strict full-field blank state reset per row (zero cross-row bleed, zero silent .slice())
    const state = {
      ...createBlankState(),
      productName,
      cas,
      mode: validModes.has(modeRaw) ? modeRaw : 'full-f1',
      supplier,
      address,
      phone,
      frameMode: frameMode === 'black' ? 'black' : 'red',
      showCodes: true,
      hazardIds: hazardIds.filter((h) => validHazardIds.has(h))
    };
    const evalRes = evaluateOshaLabel(state, hazardsDict, rules);
    for (const bErr of evalRes.blockingErrors) {
      errors.push(`Row ${lineNo}: ${bErr}`);
    }
    parsedRows.push({ lineNo, state, evalRes, copies: Number.isInteger(copies) && copies >= 1 ? Math.min(20, copies) : 1 });
  }

  if (errors.length > 0) {
    return { ok: false, blocked: true, errors, rows: [], expandedItems: [], printSlots: [] };
  }

  for (const r of parsedRows) {
    for (let c = 0; c < r.copies; c += 1) {
      expandedItems.push({ lineNo: r.lineNo, state: r.state, evalRes: r.evalRes });
    }
  }
  const printSlots = expandBatchPrintSlots(expandedItems);
  return { ok: true, blocked: false, errors: [], rows: parsedRows, expandedItems, printSlots };
}

export function expandBatchPrintSlots(expandedItems) {
  const slots = [];
  for (const item of expandedItems || []) {
    if (item.evalRes && item.evalRes.isDualLayer) {
      slots.push({ ...item, slotKind: 'outer' });
      slots.push({ ...item, slotKind: item.evalRes.mode === 'small-3ml' ? 'inner-3ml' : 'inner-100ml' });
    } else {
      slots.push({ ...item, slotKind: 'full' });
    }
  }
  return slots;
}

export { FIELD_LIMITS };

export function createBatchController(hazardsDict, rules) {
  let dirty = true;
  let lastResult = null;
  return {
    markDirty() {
      dirty = true;
      lastResult = null;
    },
    isDirty() { return dirty; },
    canExport() { return !dirty && Boolean(lastResult && lastResult.ok && lastResult.expandedItems.length > 0); },
    getResult() { return lastResult; },
    parse(csvText, frameMode = 'red') {
      const res = parseAndValidateBatchCsv(csvText, hazardsDict, rules, frameMode);
      if (res.ok) {
        dirty = false;
        lastResult = res;
      } else {
        dirty = true;
        lastResult = res;
      }
      return res;
    }
  };
}
