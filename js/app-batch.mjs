// Route /batch-csv/ controller: Up to 100 rows free, strict dirty-state lock, Avery 5163/5164 & 4x6 Thermal PDF
import { US_TEMPLATES, OSHA_HAZARDS, OSHA_RULES, CSV_SAMPLES } from './data-bundle.mjs';
import { escapeXml } from './osha-engine.mjs';
import { createBatchController, buildSafeCsvTemplate } from './csv-batch.mjs';
import { computeFullLabelLayout, computeSmall100mlLayout, computeSmall3mlLayout } from './label-layout.mjs';
import { renderLayoutToSvg } from './label-svg-renderer.mjs';
import { buildAveryBatchPdf, buildThermal4x6BatchPdf } from './pdf-generator.mjs';
import { downloadPdfBytes, downloadCsvText } from './export-utils.mjs';

const $ = (id) => document.getElementById(id);
const controller = createBatchController(OSHA_HAZARDS, OSHA_RULES);
let frameMode = 'red';

const EXPORT_BTN_IDS = ['btn-batch-5163', 'btn-batch-5164', 'btn-batch-4x6'];

function setExportLock(locked) {
  for (const id of EXPORT_BTN_IDS) {
    const btn = $(id);
    if (btn) btn.disabled = locked;
  }
}

function renderSampleButtons() {
  $('csv-sample-chips').innerHTML = CSV_SAMPLES.samples.map((s) =>
    `<button type="button" class="chip" data-sample="${s.id}">${escapeXml(s.title)}</button>`
  ).join('');
}

function renderDirtyUi(reason = 'Unsaved CSV edits — click "Validate & Parse CSV" to unlock PDF export.') {
  setExportLock(true);
  const banner = $('batch-state-banner');
  banner.className = 'status-line warn-banner';
  banner.textContent = reason;
  $('batch-summary').innerHTML = '<span class="muted-txt">Export locked until current CSV text passes validation.</span>';
  $('batch-table-wrap').innerHTML = '';
  $('batch-preview-grid').innerHTML = '';
}

function runParse() {
  const csvText = $('csv-textarea').value;
  const res = controller.parse(csvText, frameMode);
  const diag = $('batch-diagnostics');
  const banner = $('batch-state-banner');

  if (!res.ok) {
    setExportLock(true);
    banner.className = 'status-line danger-banner';
    banner.textContent = `BLOCKED — Validation failed (${res.errors.length} issue${res.errors.length > 1 ? 's' : ''}) — all exports locked and stale output cleared.`;
    diag.innerHTML = `<ul class="alert-list">${res.errors.map((e) => `<li class="alert-danger">${escapeXml(e)}</li>`).join('')}</ul>`;
    $('batch-summary').innerHTML = '';
    $('batch-table-wrap').innerHTML = '';
    $('batch-preview-grid').innerHTML = '';
    return;
  }

  setExportLock(false);
  const totalSlots = res.printSlots.length;
  const dualPairs = res.expandedItems.filter((it) => it.evalRes.isDualLayer).length;
  const p5163 = Math.ceil(totalSlots / 10);
  const p5164 = Math.ceil(totalSlots / 6);
  banner.className = 'status-line ok-banner';
  banner.textContent = dualPairs > 0
    ? `Validated ${res.rows.length} rows (${totalSlots} paired print slots: ${dualPairs} Outer + ${dualPairs} Inner). PDF exports unlocked.`
    : `Validated ${res.rows.length} rows (${totalSlots} labels). PDF exports unlocked.`;

  // Check if any row clips on compact Avery 5163 and surface explicit warning
  const tpl5163 = US_TEMPLATES.templates[0];
  const clippedRows = [];
  for (const r of res.rows) {
    const checkLay = computeFullLabelLayout(r.state, r.evalRes, {
      widthPt: tpl5163.labelWidthPt,
      heightPt: tpl5163.labelHeightPt,
      includeOuterStorage: r.evalRes.isDualLayer
    });
    if (checkLay.bodyClipped) {
      clippedRows.push(`Row ${r.lineNo} (${r.state.productName}): ${checkLay.overflowLineCount} overflow line(s) on Avery 5163`);
    }
  }
  diag.innerHTML = clippedRows.length
    ? `<div class="overflow-alert-box" role="alert"><strong>TEXT OVERFLOW WARNING (bodyClipped on Avery 5163):</strong> ${escapeXml(clippedRows.join('; '))}. Use Avery 5164 or 4"×6" Thermal for full unclipped text.</div>`
    : '';

  $('batch-summary').innerHTML = `
    <div class="badge-row">
      <span class="badge">${res.rows.length} CSV Rows</span>
      <span class="badge">${totalSlots} Print Slots${dualPairs > 0 ? ` (${dualPairs} Outer + ${dualPairs} Inner)` : ''}</span>
      <span class="badge">Avery 5163: ${p5163} pg</span>
      <span class="badge">Avery 5164: ${p5164} pg</span>
      <span class="badge">4"×6" Thermal: ${totalSlots} pg</span>
    </div>`;

  // Table preview
  const rowsHtml = res.rows.slice(0, 100).map((r) => `<tr>
    <td>${r.lineNo}</td>
    <td><strong>${escapeXml(r.state.productName)}</strong><div class="muted-txt">${escapeXml(r.state.cas || 'No CAS')}</div></td>
    <td><code>${escapeXml(r.state.mode)}</code>${r.evalRes.isDualLayer ? '<div class="muted-txt">Outer + Inner pair</div>' : ''}</td>
    <td>${escapeXml(r.evalRes.signalWordLabel)}</td>
    <td>${escapeXml(r.evalRes.finalPictograms.join(', ') || 'None')}</td>
    <td>${r.copies}</td>
  </tr>`).join('');
  $('batch-table-wrap').innerHTML = `<div class="table-wrap"><table class="data-table">
    <thead><tr><th>Line</th><th>Product Identifier</th><th>Mode</th><th>Signal</th><th>Pictograms</th><th>Copies</th></tr></thead>
    <tbody>${rowsHtml}</tbody></table></div>`;

  // First 2 print-slot SVG previews (shows paired Outer + Inner when dual-layer rows are present)
  const previews = res.printSlots.slice(0, 2).map((slot, idx) => {
    if (slot.slotKind === 'inner-100ml') {
      const lay = computeSmall100mlLayout(slot.state, slot.evalRes);
      return `<div class="dual-pane"><div class="pane-cap">Slot #${idx + 1} (Inner <=100 mL): ${escapeXml(slot.state.productName)} (2.625" × 1.25")</div><div class="pane-svg">${renderLayoutToSvg(lay).svg}</div></div>`;
    }
    if (slot.slotKind === 'inner-3ml') {
      const lay = computeSmall3mlLayout(slot.state, slot.evalRes);
      return `<div class="dual-pane"><div class="pane-cap">Slot #${idx + 1} (Inner <=3 mL Vial): ${escapeXml(slot.state.productName)} (1.5" × 0.5")</div><div class="pane-svg">${renderLayoutToSvg(lay).svg}</div></div>`;
    }
    const layout = computeFullLabelLayout(slot.state, slot.evalRes, {
      widthPt: tpl5163.labelWidthPt,
      heightPt: tpl5163.labelHeightPt,
      includeOuterStorage: slot.slotKind === 'outer'
    });
    const roleTag = slot.slotKind === 'outer' ? 'Outer Box (f)(12)(iv)' : 'Full (f)(1)';
    return `<div class="dual-pane"><div class="pane-cap">Slot #${idx + 1} (${roleTag}): ${escapeXml(slot.state.productName)} (4.0" × 2.0")</div><div class="pane-svg">${renderLayoutToSvg(layout).svg}</div></div>`;
  }).join('');
  $('batch-preview-grid').innerHTML = previews;
}

function bindEvents() {
  $('csv-sample-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-sample]');
    if (!btn) return;
    const sample = CSV_SAMPLES.samples.find((s) => s.id === btn.dataset.sample);
    if (!sample) return;
    $('csv-textarea').value = sample.csv;
    controller.markDirty();
    runParse();
  });

  $('batch-frame-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-frame]');
    if (!btn) return;
    frameMode = btn.dataset.frame;
    document.querySelectorAll('#batch-frame-chips button').forEach((b) => b.classList.toggle('active', b.dataset.frame === frameMode));
    if (!controller.isDirty()) runParse();
  });

  $('csv-textarea').addEventListener('input', () => {
    controller.markDirty();
    renderDirtyUi();
  });

  $('btn-parse-csv').addEventListener('click', runParse);

  $('inp-upload-csv').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 500000) {
      controller.markDirty();
      renderDirtyUi('Upload rejected: CSV file must be <= 500 KB.');
      return;
    }
    $('csv-textarea').value = await file.text();
    controller.markDirty();
    runParse();
  });

  $('btn-download-template').addEventListener('click', () => {
    const templateRows = [
      { product_name: 'Acetone, ACS Reagent Grade', cas: '67-64-1', mode: 'full-f1', hazard_ids: 'flam-liq-2;eye-irrit-2a;stot-se-3-narc', supplier: 'Apex Chemical Supply Co.', address: '1200 Industrial Pkwy, Houston, TX 77032', phone: '+1 (800) 555-0199', copies: 2 },
      { product_name: 'Methanol Analytical Standard 50 mL', cas: '67-56-1', mode: 'small-100ml', hazard_ids: 'flam-liq-2;acute-tox-3;stot-se-1', supplier: 'Apex Chemical Supply Co.', address: '1200 Industrial Pkwy, Houston, TX 77032', phone: '+1 (800) 555-0199', copies: 1 }
    ];
    downloadCsvText(buildSafeCsvTemplate(templateRows), 'hazlabel-batch-template.csv');
    $('batch-export-status').textContent = 'Downloaded formula-safe CSV template (hazlabel-batch-template.csv).';
  });

  $('btn-batch-5163').addEventListener('click', () => {
    if (!controller.canExport()) return;
    const tpl = US_TEMPLATES.templates.find((t) => t.id === 'avery-5163');
    const bytes = buildAveryBatchPdf(controller.getResult().expandedItems, tpl, OSHA_RULES.disclaimer);
    downloadPdfBytes(bytes, 'hazlabel-batch-avery-5163-us-letter.pdf');
    $('batch-export-status').textContent = `Downloaded Avery 5163 PDF (${(bytes.length / 1024).toFixed(1)} KB, US Letter 612×792 pt).`;
  });

  $('btn-batch-5164').addEventListener('click', () => {
    if (!controller.canExport()) return;
    const tpl = US_TEMPLATES.templates.find((t) => t.id === 'avery-5164');
    const bytes = buildAveryBatchPdf(controller.getResult().expandedItems, tpl, OSHA_RULES.disclaimer);
    downloadPdfBytes(bytes, 'hazlabel-batch-avery-5164-us-letter.pdf');
    $('batch-export-status').textContent = `Downloaded Avery 5164 PDF (${(bytes.length / 1024).toFixed(1)} KB, US Letter 612×792 pt).`;
  });

  $('btn-batch-4x6').addEventListener('click', () => {
    if (!controller.canExport()) return;
    const tpl = US_TEMPLATES.templates.find((t) => t.id === 'thermal-4x6');
    const bytes = buildThermal4x6BatchPdf(controller.getResult().expandedItems, tpl);
    downloadPdfBytes(bytes, 'hazlabel-batch-thermal-4x6.pdf');
    $('batch-export-status').textContent = `Downloaded 4"×6" Thermal Roll PDF (${(bytes.length / 1024).toFixed(1)} KB, 288×432 pt per page).`;
  });
}

renderSampleButtons();
$('csv-textarea').value = CSV_SAMPLES.samples[0].csv;
bindEvents();
runParse();
