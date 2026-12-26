// Route / controller: Single & Small-Container Dual-Layer Workbench (100% client-side, zero fetch)
import { US_TEMPLATES, OSHA_HAZARDS, OSHA_RULES, US_PRESETS } from './data-bundle.mjs';
import { createBlankState, evaluateOshaLabel, escapeXml } from './osha-engine.mjs';
import { renderWorkbenchSvgs } from './label-svg-renderer.mjs';
import { buildDualLayerProofPdf, buildAveryBatchPdf, buildThermal4x6BatchPdf } from './pdf-generator.mjs';
import { downloadSvgFile, downloadPng300Dpi, downloadPdfBytes, downloadJsonFile, parseImportedHazJson, sanitizeFilename } from './export-utils.mjs';

const TRANSFER_KEY = 'hazlabel_transfer_v1';

function stateFromPreset(preset) {
  return {
    ...createBlankState(),
    productName: preset.productName,
    cas: preset.cas,
    supplier: preset.supplier,
    address: preset.address,
    phone: preset.phone,
    mode: preset.mode || 'full-f1',
    templateId: preset.templateId || 'avery-5164',
    frameMode: 'red',
    showCodes: true,
    hazardIds: [...preset.hazardIds]
  };
}

let state = stateFromPreset(US_PRESETS.presets[0]); // Default: Acetone <=100 mL Dual-Layer showcase
let lastRender = null;
let lastEval = null;

const $ = (id) => document.getElementById(id);

function loadIncomingTransfer() {
  try {
    const raw = sessionStorage.getItem(TRANSFER_KEY);
    if (!raw) return;
    sessionStorage.removeItem(TRANSFER_KEY);
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.hazardIds)) return;
    // Full state reset from createBlankState() guarantees zero cross-chemical residue (zero silent .slice())
    state = {
      ...createBlankState(),
      productName: String(data.productName || 'Simulator Chemical Sample'),
      cas: String(data.cas || ''),
      supplier: String(data.supplier || 'Apex Chemical Supply Co.'),
      address: String(data.address || '1200 Industrial Pkwy, Houston, TX 77032'),
      phone: String(data.phone || '+1 (800) 555-0199'),
      mode: ['full-f1', 'small-100ml', 'small-3ml'].includes(data.mode) ? data.mode : 'full-f1',
      templateId: 'avery-5164',
      frameMode: 'red',
      showCodes: true,
      hazardIds: data.hazardIds.filter((id) => OSHA_HAZARDS.hazardClasses.some((c) => c.id === id))
    };
    const status = $('export-status');
    if (status) status.textContent = `Loaded "${state.productName}" from Precedence Simulator (full state reset applied).`;
  } catch { /* ignore malformed storage */ }
}

function syncInputsFromState() {
  $('inp-name').value = state.productName;
  $('inp-cas').value = state.cas;
  $('inp-supplier').value = state.supplier;
  $('inp-address').value = state.address;
  $('inp-phone').value = state.phone;
  $('chk-show-codes').checked = state.showCodes;
  const isDual = state.mode !== 'full-f1';
  document.querySelectorAll('#mode-chips button').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.mode));
  document.querySelectorAll('#tpl-chips button').forEach((b) => {
    b.disabled = isDual;
    b.classList.toggle('chip-disabled', isDual);
    b.classList.toggle('active', !isDual && b.dataset.tpl === state.templateId);
    b.title = isDual
      ? 'Disabled in dual-layer mode — uses fixed US Letter Outer (4"x3.333") + Inner grid.'
      : '';
  });
  const tplNote = $('tpl-disabled-note');
  if (tplNote) {
    tplNote.textContent = isDual ? '— Disabled in dual-layer mode (uses fixed US Letter Outer + Inner proof layout)' : '';
  }
  document.querySelectorAll('#frame-chips button').forEach((b) => b.classList.toggle('active', b.dataset.frame === state.frameMode));
  const hSet = new Set(state.hazardIds);
  document.querySelectorAll('#hazard-groups button[data-hid]').forEach((b) => b.classList.toggle('active', hSet.has(b.dataset.hid)));
}

function renderStaticControls() {
  $('preset-chips').innerHTML = US_PRESETS.presets.map((p) =>
    `<button type="button" class="chip" data-preset="${p.id}">${escapeXml(p.label)}</button>`
  ).join('');

  $('tpl-chips').innerHTML = US_TEMPLATES.templates.map((t) =>
    `<button type="button" class="chip" data-tpl="${t.id}">${escapeXml(t.name)}</button>`
  ).join('');

  const groups = ['Physical', 'Health', 'Environmental (OSHA Non-Mandatory)'];
  $('hazard-groups').innerHTML = groups.map((grp) => {
    const items = OSHA_HAZARDS.hazardClasses.filter((c) => c.group === grp);
    const chips = items.map((c) => {
      const badge = c.pictogram === 'GHS09' ? 'GHS09 Optional' : c.pictogram;
      return `<button type="button" class="chip hazard-chip" data-hid="${c.id}"><span>${escapeXml(c.name)}</span><span class="mini-tag">${badge}</span></button>`;
    }).join('');
    return `<div class="hazard-group"><div class="sub-label">${escapeXml(grp)}</div><div class="chip-group">${chips}</div></div>`;
  }).join('');

  $('sel-add-h').innerHTML = '<option value="">Add custom H-statement...</option>' +
    Object.entries(OSHA_HAZARDS.hStatements).map(([k, v]) => `<option value="${k}">${k}: ${escapeXml(v.text)}</option>`).join('');
  $('sel-add-p').innerHTML = '<option value="">Add custom P-statement...</option>' +
    Object.entries(OSHA_HAZARDS.pStatements).map(([k, v]) => `<option value="${k}">${k.replace(/_/g, '+')}: ${escapeXml(v.text)}</option>`).join('');
}

const ALL_EXPORT_BTNS = [
  'btn-export-pdf',
  'btn-export-svg',
  'btn-export-outer-svg',
  'btn-export-png',
  'btn-export-outer-png',
  'btn-export-json'
];

function renderAll() {
  lastEval = evaluateOshaLabel(state, OSHA_HAZARDS, OSHA_RULES);

  // Prerequisite callout visibility
  const preBox = $('f12-prereq-box');
  if (lastEval.isDualLayer) {
    preBox.style.display = 'block';
    preBox.innerHTML = `<strong>29 CFR 1910.1200(f)(12) Statutory Prerequisite:</strong> ${escapeXml(lastEval.smallContainer.prerequisite)}`;
  } else {
    preBox.style.display = 'none';
  }

  // Toggle split outer buttons visibility based on dual-layer mode
  const btnOuterSvg = $('btn-export-outer-svg');
  const btnOuterPng = $('btn-export-outer-png');
  const btnSvg = $('btn-export-svg');
  const btnPng = $('btn-export-png');
  if (lastEval.isDualLayer) {
    const innerShort = lastEval.mode === 'small-3ml' ? '<=3 mL' : '<=100 mL';
    btnOuterSvg.style.display = '';
    btnOuterPng.style.display = '';
    btnSvg.textContent = `Download Inner SVG (${innerShort})`;
    btnOuterSvg.textContent = 'Download Outer SVG (f)(12)(iv)';
    btnPng.textContent = `Download Inner 300 DPI PNG (${innerShort})`;
    btnOuterPng.textContent = 'Download Outer 300 DPI PNG';
  } else {
    btnOuterSvg.style.display = 'none';
    btnOuterPng.style.display = 'none';
    btnSvg.textContent = 'Download Vector SVG';
    btnPng.textContent = 'Download 300 DPI PNG';
  }

  const stage = $('svg-preview-box');
  const clipAlert = $('body-clipped-alert');
  const pdfBtn = $('btn-export-pdf');
  const statusEl = $('export-status');

  // Hard BLOCKED lock when any fatal validation error exists (clears stale preview & locks all exports)
  if (lastEval.isBlocked) {
    lastRender = null;
    for (const id of ALL_EXPORT_BTNS) {
      const el = $(id);
      if (el) el.disabled = true;
    }
    clipAlert.style.display = 'none';
    clipAlert.innerHTML = '';
    stage.innerHTML = `<div class="blocked-preview" role="alert">
      <div class="blocked-preview-title">BLOCKED — Export Locked (${lastEval.blockingErrors.length} Compliance Error${lastEval.blockingErrors.length > 1 ? 's' : ''})</div>
      <div>Stale label preview cleared. Resolve all blocking errors below to unlock PDF, SVG, PNG, and JSON exports:</div>
      <ul class="alert-list mt-8">${lastEval.blockingErrors.map((e) => `<li class="alert-danger">${escapeXml(e)}</li>`).join('')}</ul>
    </div>`;
    pdfBtn.textContent = 'Export Blocked — Fix Errors Above';
    statusEl.className = 'status-line danger-banner mt-10';
    statusEl.textContent = `BLOCKED: ${lastEval.blockingErrors.length} fatal validation error(s) — all exports locked.`;
  } else {
    lastRender = renderWorkbenchSvgs(state, lastEval, US_TEMPLATES);
    for (const id of ALL_EXPORT_BTNS) {
      const el = $(id);
      if (el) el.disabled = false;
    }
    statusEl.className = 'status-line mt-10';

    if (lastRender.outer) {
      const innerLabelTitle = lastEval.mode === 'small-3ml'
        ? 'Inner Vial Label (<=3 mL · 1.5" × 0.5")'
        : 'Inner Container Label (<=100 mL · 2.625" × 1.25")';
      stage.innerHTML = `<div class="dual-preview-grid">
        <div class="dual-pane"><div class="pane-cap">${innerLabelTitle}</div><div class="pane-svg" id="inner-svg-wrap">${lastRender.primary.svg}</div></div>
        <div class="dual-pane"><div class="pane-cap">Linked Immediate Outer Package (Full (f)(1) + (f)(12)(iv) · 4.0" × 3.333")</div><div class="pane-svg" id="outer-svg-wrap">${lastRender.outer.svg}</div></div>
      </div>`;
      pdfBtn.textContent = 'Download Dual-Layer US Letter PDF (Inner + Outer)';
    } else {
      stage.innerHTML = `<div class="single-pane"><div class="pane-cap">${escapeXml(lastRender.template.name)} (${lastRender.template.labelWidthIn}" × ${lastRender.template.labelHeightIn}")</div><div class="pane-svg" id="inner-svg-wrap">${lastRender.primary.svg}</div></div>`;
      if (state.templateId === 'thermal-4x6') {
        pdfBtn.textContent = 'Download 4"×6" Thermal PDF';
      } else {
        pdfBtn.textContent = `Download ${lastRender.template.name} PDF`;
      }
    }

    const clippedLay = (lastRender.outer && lastRender.outer.layout.bodyClipped)
      ? lastRender.outer.layout
      : (lastRender.primary && lastRender.primary.layout.bodyClipped ? lastRender.primary.layout : null);
    if (clippedLay) {
      clipAlert.style.display = 'block';
      clipAlert.innerHTML = `<strong>TEXT OVERFLOW WARNING (bodyClipped):</strong> ${clippedLay.overflowLineCount || 1} line(s) of H/P statements exceed the physical label area. Switch to a larger print template (Avery 5164 or 4"×6" Thermal) or remove redundant custom statements.`;
    } else {
      clipAlert.style.display = 'none';
      clipAlert.innerHTML = '';
    }
  }

  // Active H & P pills
  $('active-h-list').innerHTML = lastEval.finalH.length
    ? lastEval.finalH.map((h) => `<span class="code-pill">${h.code}: ${escapeXml(h.text)}<button type="button" class="pill-x" data-rm-h="${h.code}" aria-label="Remove ${h.code}">×</button></span>`).join('')
    : '<span class="muted-txt">No H-statements active (label collapses cleanly to single column).</span>';

  const flatP = lastEval.pGroups.flatMap((g) => g.items);
  $('active-p-list').innerHTML = flatP.length
    ? flatP.map((p) => `<span class="code-pill p-pill">${p.code}: ${escapeXml(p.text.slice(0, 56))}${p.text.length > 56 ? '...' : ''}<button type="button" class="pill-x" data-rm-p="${p.rawCode}" aria-label="Remove ${p.code}">×</button></span>`).join('')
    : '<span class="muted-txt">No P-statements active.</span>';

  // Precedence trace & Compliance alerts
  $('precedence-trace').innerHTML = lastEval.precedenceTrace.length
    ? lastEval.precedenceTrace.map((t) => `<li class="trace-${t.action}"><strong>${escapeXml(t.title)}</strong> — ${escapeXml(t.detail)}</li>`).join('')
    : '<li class="muted-txt">No pictogram precedence overrides triggered for current selection.</li>';

  const combinedAlerts = [...lastEval.alerts];
  if (lastRender && ((lastRender.outer && lastRender.outer.layout.bodyClipped) || (lastRender.primary && lastRender.primary.layout.bodyClipped))) {
    combinedAlerts.unshift({
      level: 'danger',
      text: 'Text overflow (bodyClipped): Switch to a larger label format (Avery 5164 or 4"x6" Thermal) or trim redundant custom statements.'
    });
  }
  $('compliance-alerts').innerHTML = combinedAlerts.length
    ? combinedAlerts.map((a) => `<li class="alert-${a.level}">${escapeXml(a.text)}</li>`).join('')
    : '<li class="alert-ok">All core OSHA 29 CFR 1910.1200 fields populated.</li>';
}

function bindEvents() {
  $('preset-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-preset]');
    if (!btn) return;
    const preset = US_PRESETS.presets.find((p) => p.id === btn.dataset.preset);
    if (!preset) return;
    state = stateFromPreset(preset);
    syncInputsFromState();
    renderAll();
    $('export-status').textContent = `Loaded preset: ${preset.label} (full state reset).`;
  });

  $('mode-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-mode]');
    if (!btn) return;
    state.mode = btn.dataset.mode;
    syncInputsFromState();
    renderAll();
  });

  $('tpl-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tpl]');
    if (!btn || btn.disabled || state.mode !== 'full-f1') return;
    state.templateId = btn.dataset.tpl;
    syncInputsFromState();
    renderAll();
  });

  $('frame-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-frame]');
    if (!btn) return;
    state.frameMode = btn.dataset.frame;
    syncInputsFromState();
    renderAll();
  });

  for (const [id, key] of [['inp-name', 'productName'], ['inp-cas', 'cas'], ['inp-supplier', 'supplier'], ['inp-address', 'address'], ['inp-phone', 'phone']]) {
    $(id).addEventListener('input', (e) => { state[key] = e.target.value; renderAll(); });
  }
  $('chk-show-codes').addEventListener('change', (e) => { state.showCodes = e.target.checked; renderAll(); });

  $('hazard-groups').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-hid]');
    if (!btn) return;
    const hid = btn.dataset.hid;
    if (state.hazardIds.includes(hid)) state.hazardIds = state.hazardIds.filter((x) => x !== hid);
    else state.hazardIds.push(hid);
    syncInputsFromState();
    renderAll();
  });

  $('active-h-list').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-rm-h]');
    if (!b) return;
    const code = b.dataset.rmH;
    state.extraHCodes = state.extraHCodes.filter((x) => x !== code);
    if (!state.removedHCodes.includes(code)) state.removedHCodes.push(code);
    renderAll();
  });

  $('active-p-list').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-rm-p]');
    if (!b) return;
    const code = b.dataset.rmP;
    state.extraPCodes = state.extraPCodes.filter((x) => x !== code);
    if (!state.removedPCodes.includes(code)) state.removedPCodes.push(code);
    renderAll();
  });

  $('btn-add-h').addEventListener('click', () => {
    const code = $('sel-add-h').value;
    if (!code) return;
    state.removedHCodes = state.removedHCodes.filter((x) => x !== code);
    if (!state.extraHCodes.includes(code)) state.extraHCodes.push(code);
    $('sel-add-h').value = '';
    renderAll();
  });

  $('btn-add-p').addEventListener('click', () => {
    const code = $('sel-add-p').value;
    if (!code) return;
    state.removedPCodes = state.removedPCodes.filter((x) => x !== code);
    if (!state.extraPCodes.includes(code)) state.extraPCodes.push(code);
    $('sel-add-p').value = '';
    renderAll();
  });

  $('btn-export-svg').addEventListener('click', () => {
    if (!lastEval || lastEval.isBlocked || !lastRender) return;
    const slug = sanitizeFilename(state.productName, 'hazlabel');
    const fn = lastEval.isDualLayer ? `${slug}-${state.mode}-inner.svg` : `${slug}-full-f1.svg`;
    downloadSvgFile(lastRender.primary.svg, fn);
    $('export-status').textContent = `Downloaded vector SVG (${fn}).`;
  });

  $('btn-export-outer-svg').addEventListener('click', () => {
    if (!lastEval || lastEval.isBlocked || !lastRender || !lastRender.outer) return;
    const slug = sanitizeFilename(state.productName, 'hazlabel');
    const fn = `${slug}-${state.mode}-outer.svg`;
    downloadSvgFile(lastRender.outer.svg, fn);
    $('export-status').textContent = `Downloaded outer package vector SVG (${fn}).`;
  });

  $('btn-export-png').addEventListener('click', async () => {
    if (!lastEval || lastEval.isBlocked || !lastRender) return;
    const slug = sanitizeFilename(state.productName, 'hazlabel');
    const fn = lastEval.isDualLayer ? `${slug}-${state.mode}-inner-300dpi.png` : `${slug}-full-f1-300dpi.png`;
    try {
      const info = await downloadPng300Dpi(lastRender.primary.svg, lastRender.primary.layout.widthPt, lastRender.primary.layout.heightPt, fn);
      $('export-status').textContent = `Downloaded 300 DPI PNG (${fn}, ${info.width}×${info.height} px).`;
    } catch (err) {
      $('export-status').textContent = `PNG export failed: ${err.message}`;
    }
  });

  $('btn-export-outer-png').addEventListener('click', async () => {
    if (!lastEval || lastEval.isBlocked || !lastRender || !lastRender.outer) return;
    const slug = sanitizeFilename(state.productName, 'hazlabel');
    const fn = `${slug}-${state.mode}-outer-300dpi.png`;
    try {
      const info = await downloadPng300Dpi(lastRender.outer.svg, lastRender.outer.layout.widthPt, lastRender.outer.layout.heightPt, fn);
      $('export-status').textContent = `Downloaded outer 300 DPI PNG (${fn}, ${info.width}×${info.height} px).`;
    } catch (err) {
      $('export-status').textContent = `Outer PNG export failed: ${err.message}`;
    }
  });

  $('btn-export-pdf').addEventListener('click', () => {
    if (!lastEval || lastEval.isBlocked || !lastRender) return;
    const slug = sanitizeFilename(state.productName, 'hazlabel');
    let bytes;
    let fn;
    if (lastEval.isDualLayer) {
      bytes = buildDualLayerProofPdf(state, lastEval, US_TEMPLATES.dualLayerProof);
      fn = `${slug}-dual-layer-${state.mode}-inner-outer-us-letter.pdf`;
    } else if (state.templateId === 'thermal-4x6') {
      const tpl = US_TEMPLATES.templates.find((t) => t.id === 'thermal-4x6');
      bytes = buildThermal4x6BatchPdf([{ state, evalRes: lastEval }], tpl);
      fn = `${slug}-thermal-4x6-full-f1.pdf`;
    } else {
      const tpl = US_TEMPLATES.templates.find((t) => t.id === state.templateId) || US_TEMPLATES.templates[1];
      const items = Array.from({ length: tpl.perPage }, () => ({ state, evalRes: lastEval }));
      bytes = buildAveryBatchPdf(items, tpl, lastEval.disclaimer);
      fn = `${slug}-${tpl.id}-full-f1-us-letter.pdf`;
    }
    downloadPdfBytes(bytes, fn);
    $('export-status').textContent = `Downloaded print-ready PDF (${fn}, ${(bytes.length / 1024).toFixed(1)} KB).`;
  });

  $('btn-export-json').addEventListener('click', () => {
    if (!lastEval || lastEval.isBlocked) return;
    const slug = sanitizeFilename(state.productName, 'hazlabel');
    downloadJsonFile({ format: 'hazlabel-local-v1', exportedAt: new Date().toISOString(), state }, `${slug}-backup.json`);
    $('export-status').textContent = `Exported local JSON backup (${slug}-backup.json).`;
  });

  $('inp-import-json').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = parseImportedHazJson(await file.text(), OSHA_HAZARDS, US_TEMPLATES);
      state = parsed.state;
      syncInputsFromState();
      renderAll();
      $('export-status').textContent = `Imported local HazLabel backup: ${state.productName || 'Untitled'} (full state reset).`;
    } catch (err) {
      $('export-status').textContent = `Import blocked: ${err.message}`;
    }
  });
}

renderStaticControls();
loadIncomingTransfer();
syncInputsFromState();
renderAll();
bindEvents();
