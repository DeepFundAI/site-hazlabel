// Route /hazcom-2024-guide/ controller: Timeline, (f)(12) Reference, 9-Pictogram Index & Precedence Simulator
import { OSHA_HAZARDS, OSHA_RULES } from './data-bundle.mjs';
import { createBlankState, evaluateOshaLabel, escapeXml, resolveDeadlineStatus } from './osha-engine.mjs';
import { renderStandalonePictogramSvg } from './ghs-pictograms.mjs';

const TRANSFER_KEY = 'hazlabel_transfer_v1';
const $ = (id) => document.getElementById(id);

const SIM_SCENARIOS = [
  {
    id: 'sim-ghs06-acute4',
    label: 'Methanol + Acute Tox 4 (GHS06 suppresses GHS07)',
    productName: 'Methanol, Anhydrous HPLC Grade',
    cas: '67-56-1',
    mode: 'full-f1',
    hazardIds: ['flam-liq-2', 'acute-tox-3', 'acute-tox-4-oral']
  },
  {
    id: 'sim-ghs06-keeps-eye',
    label: 'GHS06 + Eye Irritant 2A (keeps GHS07 per App. C.2.1.2)',
    productName: 'Methanol Eye-Irritant Blend',
    cas: '67-56-1',
    mode: 'full-f1',
    hazardIds: ['flam-liq-2', 'acute-tox-3', 'stot-se-1', 'eye-irrit-2a']
  },
  {
    id: 'sim-metal-corr-keeps-ghs07',
    label: 'Metal Corrosion + Acute Tox 4 (GHS05 keeps GHS07)',
    productName: 'Mild Acidic Descaler Blend',
    cas: '7664-38-2',
    mode: 'full-f1',
    hazardIds: ['metal-corr-1', 'acute-tox-4-oral']
  },
  {
    id: 'sim-carc-keeps-ghs07',
    label: 'Carcinogenicity Cat. 2 + Skin Irritant (GHS08 keeps GHS07)',
    productName: 'Chlorinated Solvent Calibration Mix',
    cas: '67-66-3',
    mode: 'full-f1',
    hazardIds: ['carc-2', 'skin-irrit-2']
  },
  {
    id: 'sim-skin-corr-overrides',
    label: 'Skin Corrosion + Eye Irritant (GHS05 suppresses GHS07)',
    productName: 'Hydrochloric Acid 37% Reagent',
    cas: '7647-01-0',
    mode: 'small-100ml',
    hazardIds: ['skin-corr-1', 'eye-irrit-2a']
  }
];

let simName = SIM_SCENARIOS[0].productName;
let simCas = SIM_SCENARIOS[0].cas;
let simMode = SIM_SCENARIOS[0].mode;
let simHazardIds = [...SIM_SCENARIOS[0].hazardIds];

function renderTimelineAndPictograms() {
  const now = new Date();
  $('deadline-rows').innerHTML = OSHA_RULES.deadlines.map((d) => {
    const status = resolveDeadlineStatus(d.isoDate, now);
    const cls = status === 'In Effect' ? 'badge danger' : 'badge';
    return `<tr><td><strong>${escapeXml(d.date)}</strong></td><td>${escapeXml(d.scope)}</td><td><span class="${cls}" data-iso-date="${escapeXml(d.isoDate)}">${escapeXml(status)}</span></td></tr>`;
  }).join('');

  $('guide-pic-grid').innerHTML = OSHA_HAZARDS.pictograms.map((p) => {
    const svg = renderStandalonePictogramSvg(p.code, { sizePx: 72, frameMode: 'red', title: `${p.code} ${p.name}` });
    const tag = p.oshaMandatory
      ? '<span class="badge">OSHA Mandatory</span>'
      : '<span class="badge warn">US OSHA Non-Mandatory</span>';
    return `<div class="pic-card">
      <div>${svg}</div>
      <div class="pic-card-code">${escapeXml(p.code)} — ${escapeXml(p.name)}</div>
      <div class="mt-8">${tag}</div>
      <p class="pic-card-desc">${escapeXml(p.summary)}</p>
    </div>`;
  }).join('');
}

function renderSimulatorControls() {
  $('sim-scenarios').innerHTML = SIM_SCENARIOS.map((sc) =>
    `<button type="button" class="chip" data-sc="${sc.id}">${escapeXml(sc.label)}</button>`
  ).join('');

  $('sim-hazard-chips').innerHTML = OSHA_HAZARDS.hazardClasses.map((hc) =>
    `<button type="button" class="chip hazard-chip" data-hid="${hc.id}"><span>${escapeXml(hc.name)}</span><span class="mini-tag">${hc.pictogram}</span></button>`
  ).join('');
}

function updateSimulatorView() {
  const hSet = new Set(simHazardIds);
  document.querySelectorAll('#sim-hazard-chips button[data-hid]').forEach((b) => b.classList.toggle('active', hSet.has(b.dataset.hid)));

  const st = { ...createBlankState(), productName: simName, cas: simCas, mode: simMode, phone: '+1 (800) 555-0199', hazardIds: simHazardIds };
  const ev = evaluateOshaLabel(st, OSHA_HAZARDS, OSHA_RULES);

  $('sim-final-pics').innerHTML = ev.finalPictograms.length
    ? ev.finalPictograms.map((code) => `<span class="pic-thumb">${renderStandalonePictogramSvg(code, { sizePx: 52, frameMode: 'red', title: code })}<span>${code}</span></span>`).join('')
    : '<span class="muted-txt">No pictograms active (blank diamonds are never printed).</span>';

  $('sim-signal-word').textContent = ev.signalWordLabel;
  $('sim-suppressed').textContent = ev.suppressedPictograms.length ? ev.suppressedPictograms.join(', ') : 'None';

  $('sim-trace-list').innerHTML = ev.precedenceTrace.length
    ? ev.precedenceTrace.map((t) => `<li class="trace-${t.action}"><strong>${escapeXml(t.title)}</strong> — ${escapeXml(t.detail)}</li>`).join('')
    : '<li class="muted-txt">No precedence suppression or counterexample triggered.</li>';

  $('sim-h-dedup').innerHTML = ev.omittedH.length
    ? ev.omittedH.map((o) => `<li>Omitted <strong>${escapeXml(o.omitted)}</strong> (superseded by ${escapeXml(o.by)}): ${escapeXml(o.reason)}</li>`).join('')
    : '<li class="muted-txt">No redundant H-statements omitted.</li>';
}

function bindEvents() {
  $('sim-scenarios').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-sc]');
    if (!btn) return;
    const sc = SIM_SCENARIOS.find((x) => x.id === btn.dataset.sc);
    if (!sc) return;
    simName = sc.productName;
    simCas = sc.cas;
    simMode = sc.mode;
    simHazardIds = [...sc.hazardIds];
    updateSimulatorView();
  });

  $('sim-hazard-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-hid]');
    if (!btn) return;
    const hid = btn.dataset.hid;
    if (simHazardIds.includes(hid)) simHazardIds = simHazardIds.filter((x) => x !== hid);
    else simHazardIds.push(hid);
    updateSimulatorView();
  });

  $('btn-load-workbench').addEventListener('click', () => {
    try {
      sessionStorage.setItem(TRANSFER_KEY, JSON.stringify({
        productName: simName,
        cas: simCas,
        mode: simMode,
        hazardIds: simHazardIds
      }));
    } catch { /* storage blocked fallback */ }
    window.location.href = '../';
  });
}

renderTimelineAndPictograms();
renderSimulatorControls();
updateSimulatorView();
bindEvents();
