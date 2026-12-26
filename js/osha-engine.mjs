// 29 CFR 1910.1200 (OSHA HazCom 2024) deterministic GHS & (f)(12) small-container rules engine

export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveDeadlineStatus(isoDate, referenceDate = new Date()) {
  let refIso = '';
  if (typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate.trim())) {
    refIso = referenceDate.trim();
  } else {
    const d = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    refIso = `${y}-${m}-${day}`;
  }
  return refIso >= String(isoDate || '') ? 'In Effect' : 'Upcoming';
}

export const FIELD_LIMITS = {
  productName: 120,
  cas: 20,
  supplier: 90,
  address: 120,
  phone: 30
};

export function createBlankState() {
  return {
    productName: '',
    cas: '',
    supplier: '',
    address: '',
    phone: '',
    mode: 'full-f1',
    templateId: 'avery-5164',
    frameMode: 'red',
    showCodes: true,
    hazardIds: [],
    extraHCodes: [],
    removedHCodes: [],
    extraPCodes: [],
    removedPCodes: []
  };
}

export function validateCasNumber(raw) {
  const s = String(raw || '').trim();
  if (!s) {
    return { valid: false, fatal: false, level: 'warn', message: 'No CAS number entered (optional for mixtures; identify hazardous ingredients in product identifier).' };
  }
  if (s.length > FIELD_LIMITS.cas) {
    return { valid: false, fatal: true, level: 'danger', message: `BLOCKED: CAS number exceeds ${FIELD_LIMITS.cas} characters (got ${s.length}).` };
  }
  const m = /^(\d{2,7})-(\d{2})-(\d)$/.exec(s);
  if (!m) {
    return { valid: false, fatal: true, level: 'danger', message: 'BLOCKED: Invalid CAS format. Use hyphenated digits (e.g., 67-64-1 or 7647-01-0).' };
  }
  const digits = (m[1] + m[2]).split('').reverse().map(Number);
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) sum += digits[i] * (i + 1);
  const expected = sum % 10;
  if (expected !== Number(m[3])) {
    return { valid: false, fatal: true, level: 'danger', message: `BLOCKED: CAS check digit mismatch for ${s} (expected ${expected}). Verify against supplier SDS.` };
  }
  return { valid: true, fatal: false, level: 'ok', message: `CAS ${s} format and check digit verified.` };
}

export function validateUsPhone(raw) {
  const s = String(raw || '').trim();
  if (!s) {
    return { valid: false, fatal: true, level: 'danger', message: 'BLOCKED: Missing US responsible party telephone number (required under 29 CFR 1910.1200(f)(1)(vi) and (f)(12)(ii)).' };
  }
  if (s.length > FIELD_LIMITS.phone) {
    return { valid: false, fatal: true, level: 'danger', message: `BLOCKED: Telephone exceeds ${FIELD_LIMITS.phone} characters (got ${s.length}).` };
  }
  const digits = s.replace(/\D/g, '');
  if (digits.length === 10 || (digits.length === 11 && digits.startsWith('1'))) {
    return { valid: true, fatal: false, level: 'ok', message: `US contact telephone (${s}) format valid.` };
  }
  return { valid: false, fatal: true, level: 'danger', message: 'BLOCKED: Telephone number does not match standard US 10-digit format (e.g., +1 (800) 555-0199).' };
}

function sortHCode(a, b) {
  const numA = parseInt(a.replace(/\D/g, ''), 10) || 999;
  const numB = parseInt(b.replace(/\D/g, ''), 10) || 999;
  if (numA !== numB) return numA - numB;
  return a.localeCompare(b);
}

export function evaluateOshaLabel(input, hazardsDict, rules) {
  const classMap = new Map(hazardsDict.hazardClasses.map((c) => [c.id, c]));
  const selectedClasses = (input.hazardIds || []).map((id) => classMap.get(id)).filter(Boolean);

  // Phase 1: Collect raw pictograms & active precedence roles
  const rawPictograms = new Set();
  const activeRoles = new Set();
  const ghs07Sources = [];

  for (const hc of selectedClasses) {
    if (hc.pictogram) rawPictograms.add(hc.pictogram);
    if (hc.precedenceRole) activeRoles.add(hc.precedenceRole);
    if (hc.pictogram === 'GHS07') {
      ghs07Sources.push({ id: hc.id, name: hc.name, role: hc.precedenceRole });
    }
  }

  // Two-phase OSHA 29 CFR 1910.1200 Appendix C.2.1 precedence: resolve final kept set BEFORE emitting retain notes
  const coveredGhs07Roles = new Set();
  const precedenceTrace = [];
  const unmatchedTriggeredRules = [];

  if (rawPictograms.has('GHS07')) {
    for (const rule of rules.healthPrecedenceRules) {
      if (!rule.triggerRoles.some((r) => activeRoles.has(r))) continue;
      const matched = ghs07Sources.filter((src) => rule.suppressedTargetRoles.includes(src.role));
      if (matched.length > 0) {
        for (const src of matched) coveredGhs07Roles.add(src.role);
        precedenceTrace.push({
          ruleId: rule.id,
          action: 'covered',
          title: rule.title,
          detail: `${rule.citation}: covered ${matched.map((x) => x.name).join(', ')}.`
        });
      } else {
        unmatchedTriggeredRules.push(rule);
      }
    }
  }

  const remainingGhs07 = ghs07Sources.filter((src) => !coveredGhs07Roles.has(src.role));
  const suppressedPictograms = [];
  if (rawPictograms.has('GHS07') && remainingGhs07.length === 0) {
    rawPictograms.delete('GHS07');
    suppressedPictograms.push('GHS07');
  } else if (rawPictograms.has('GHS07') && remainingGhs07.length > 0) {
    const remNames = remainingGhs07.map((x) => x.name).join(', ');
    for (const rule of unmatchedTriggeredRules) {
      precedenceTrace.push({
        ruleId: rule.id,
        action: 'retained',
        title: rule.title,
        detail: `GHS07 retained because remaining trigger (${remNames}) falls outside ${rule.citation} suppression scope.`
      });
    }
    if (activeRoles.has('ghs05-metal-corr') && !activeRoles.has('ghs05-skin-eye-corr')) {
      precedenceTrace.push({
        ruleId: 'counterexample-metal-corr-keeps-ghs07',
        action: 'retained',
        title: 'Metal Corrosion (GHS05) does NOT suppress GHS07',
        detail: 'GHS05 is triggered only by Corrosive to Metals Cat. 1 (not skin/eye corrosion), so GHS07 is retained under 29 CFR 1910.1200 App. C.2.1.2.'
      });
    }
    if (activeRoles.has('ghs08-other-health') && !activeRoles.has('ghs08-resp-sens')) {
      precedenceTrace.push({
        ruleId: 'counterexample-other-ghs08-keeps-ghs07',
        action: 'retained',
        title: 'Non-Respiratory GHS08 does NOT suppress GHS07',
        detail: 'GHS08 is triggered by carcinogenicity/repro/STOT/aspiration (not respiratory sensitization), so GHS07 is retained.'
      });
    }
    if (coveredGhs07Roles.size > 0) {
      precedenceTrace.push({
        ruleId: 'partial-retain-ghs07',
        action: 'retained',
        title: 'Partial suppression — GHS07 retained',
        detail: `Uncovered GHS07 hazard(s) remain active (${remNames}), so Exclamation Mark (GHS07) stays on the label.`
      });
    }
  }

  const finalPictograms = rules.pictogramOrder.filter((code) => rawPictograms.has(code));
  const ghs09Selected = finalPictograms.includes('GHS09');

  // Signal word precedence: danger > warning > none
  let signalWord = 'none';
  for (const hc of selectedClasses) {
    if ((rules.signalWordPriority[hc.signalWord] || 0) > (rules.signalWordPriority[signalWord] || 0)) {
      signalWord = hc.signalWord;
    }
  }

  // H statements collection, sorting & deduplication
  const rawH = new Set();
  for (const hc of selectedClasses) for (const h of hc.hCodes) rawH.add(h);
  for (const h of input.extraHCodes || []) if (hazardsDict.hStatements[h]) rawH.add(h);
  for (const h of input.removedHCodes || []) rawH.delete(h);

  const omittedH = [];
  for (const dRule of rules.hCodeDeduplication) {
    if (rawH.has(dRule.keep)) {
      for (const om of dRule.omit) {
        if (rawH.has(om)) {
          rawH.delete(om);
          omittedH.push({ omitted: om, by: dRule.keep, reason: dRule.display });
        }
      }
    }
  }
  const finalH = [...rawH].sort(sortHCode).map((code) => ({
    code,
    group: hazardsDict.hStatements[code]?.group || 'H3',
    text: hazardsDict.hStatements[code]?.text || ''
  }));

  // P statements 4-phase grouping
  const rawP = new Set();
  for (const hc of selectedClasses) for (const p of hc.pCodes) rawP.add(p);
  for (const p of input.extraPCodes || []) if (hazardsDict.pStatements[p]) rawP.add(p);
  for (const p of input.removedPCodes || []) rawP.delete(p);

  const pGroups = rules.pPhaseOrder.map((ph) => {
    const items = [...rawP]
      .filter((code) => hazardsDict.pStatements[code]?.phase === ph.phase)
      .sort()
      .map((code) => ({ code: code.replace(/_/g, '+'), rawCode: code, text: hazardsDict.pStatements[code].text }));
    return { phase: ph.phase, label: ph.label, items };
  }).filter((g) => g.items.length > 0);
  const totalPCount = pGroups.reduce((acc, g) => acc + g.items.length, 0);

  const mode = ['full-f1', 'small-100ml', 'small-3ml'].includes(input.mode) ? input.mode : 'full-f1';
  const casCheck = validateCasNumber(input.cas);
  const phoneCheck = validateUsPhone(input.phone);

  const blockingErrors = [];
  const alerts = [];

  const prodTrim = String(input.productName || '').trim();
  const supTrim = String(input.supplier || '').trim();
  const addrTrim = String(input.address || '').trim();

  if (!prodTrim) {
    const msg = 'BLOCKED: Missing Product Identifier (required under 29 CFR 1910.1200(f)(1) and (f)(12)).';
    blockingErrors.push(msg);
    alerts.push({ level: 'danger', text: msg });
  } else if (prodTrim.length > FIELD_LIMITS.productName) {
    const msg = `BLOCKED: Product Identifier exceeds ${FIELD_LIMITS.productName} characters (got ${prodTrim.length}). Shorten input; silent truncation is disabled.`;
    blockingErrors.push(msg);
    alerts.push({ level: 'danger', text: msg });
  }
  if (supTrim.length > FIELD_LIMITS.supplier) {
    const msg = `BLOCKED: Manufacturer/Supplier exceeds ${FIELD_LIMITS.supplier} characters (got ${supTrim.length}).`;
    blockingErrors.push(msg);
    alerts.push({ level: 'danger', text: msg });
  }
  if (addrTrim.length > FIELD_LIMITS.address) {
    const msg = `BLOCKED: Street Address exceeds ${FIELD_LIMITS.address} characters (got ${addrTrim.length}).`;
    blockingErrors.push(msg);
    alerts.push({ level: 'danger', text: msg });
  }
  if (selectedClasses.length === 0) {
    const msg = 'BLOCKED: At least one valid OSHA hazard class (hazard_ids) is required before export.';
    blockingErrors.push(msg);
    alerts.push({ level: 'danger', text: msg });
  }
  if (!casCheck.valid) {
    if (casCheck.fatal) blockingErrors.push(casCheck.message);
    alerts.push({ level: casCheck.level, text: casCheck.message });
  }
  if (!phoneCheck.valid) {
    blockingErrors.push(phoneCheck.message);
    alerts.push({ level: phoneCheck.level, text: phoneCheck.message });
  }
  if (ghs09Selected) {
    alerts.push({ level: 'info', text: rules.ghs09OshaNotice });
  }
  if (mode === 'full-f1' && totalPCount > rules.pRecommendedMax) {
    alerts.push({ level: 'warn', text: `${totalPCount} precautionary statements active (consider consolidating to <=${rules.pRecommendedMax} core statements for compact label legibility).` });
  }
  if (mode === 'small-100ml' || mode === 'small-3ml') {
    alerts.push({ level: 'info', text: rules.smallContainer.prerequisite });
  }

  return {
    mode,
    isDualLayer: mode !== 'full-f1',
    isBlocked: blockingErrors.length > 0,
    blockingErrors,
    selectedClasses,
    finalPictograms,
    suppressedPictograms,
    ghs09Selected,
    precedenceTrace,
    signalWord,
    signalWordLabel: rules.signalWordLabels[signalWord] || 'No Signal Word',
    finalH,
    omittedH,
    pGroups,
    totalPCount,
    casCheck,
    phoneCheck,
    alerts,
    smallContainer: rules.smallContainer,
    disclaimer: rules.disclaimer
  };
}
