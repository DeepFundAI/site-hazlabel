// Pure-vector SVG renderer backed by shared label-layout.mjs (100% WYSIWYG with Vector PDF)
import { escapeXml } from './osha-engine.mjs';
import { renderPictogramGroup } from './ghs-pictograms.mjs';
import { computeFullLabelLayout, computeSmall100mlLayout, computeSmall3mlLayout } from './label-layout.mjs';

const FONT_FAMILY = 'Helvetica, Arial, -apple-system, BlinkMacSystemFont, sans-serif';

export function renderLayoutToSvg(layout) {
  const { widthPt: W, heightPt: H, box, frameMode, rects, lines, pictograms, texts } = layout;
  const wIn = (W / 72).toFixed(4);
  const hIn = (H / 72).toFixed(4);
  const els = [];

  els.push(`<rect x="0" y="0" width="${W.toFixed(2)}" height="${H.toFixed(2)}" fill="#FFFFFF"/>`);
  els.push(`<rect x="${box.x.toFixed(2)}" y="${box.y.toFixed(2)}" width="${box.w.toFixed(2)}" height="${box.h.toFixed(2)}" fill="#FFFFFF" stroke="#111827" stroke-width="${box.border.toFixed(2)}"/>`);

  for (const r of rects) {
    els.push(`<rect x="${r.x.toFixed(2)}" y="${r.y.toFixed(2)}" width="${r.w.toFixed(2)}" height="${r.h.toFixed(2)}" fill="${r.fill}" stroke="${r.stroke}" stroke-width="${r.strokeWidth.toFixed(2)}"/>`);
  }
  for (const ln of lines) {
    els.push(`<line x1="${ln.x1.toFixed(2)}" y1="${ln.y1.toFixed(2)}" x2="${ln.x2.toFixed(2)}" y2="${ln.y2.toFixed(2)}" stroke="${ln.color}" stroke-width="${ln.width.toFixed(2)}"/>`);
  }
  for (const p of pictograms) {
    els.push(renderPictogramGroup(p.code, p.x, p.y, p.size, frameMode));
  }
  for (const t of texts) {
    const anchor = t.align === 'center' ? ' text-anchor="middle"' : t.align === 'right' ? ' text-anchor="end"' : '';
    const weight = t.bold ? '700' : '400';
    els.push(`<text x="${t.x.toFixed(2)}" y="${t.y.toFixed(2)}"${anchor} font-family="${FONT_FAMILY}" font-size="${t.fs.toFixed(2)}" font-weight="${weight}" fill="${t.color}">${escapeXml(t.text)}</text>`);
  }

  const innerContent = els.join('\n  ');
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${wIn}in" height="${hIn}in" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}">\n  ${innerContent}\n</svg>\n`;
  return { svg, layout };
}

export function renderWorkbenchSvgs(state, evalRes, templatesDict) {
  const tpl = templatesDict.templates.find((t) => t.id === state.templateId) || templatesDict.templates[1];
  if (evalRes.mode === 'full-f1') {
    const layout = computeFullLabelLayout(state, evalRes, {
      widthPt: tpl.labelWidthPt,
      heightPt: tpl.labelHeightPt,
      includeOuterStorage: false
    });
    return { primary: renderLayoutToSvg(layout), outer: null, template: tpl };
  }
  const dual = templatesDict.dualLayerProof;
  const innerLayout = evalRes.mode === 'small-100ml'
    ? computeSmall100mlLayout(state, evalRes, { widthPt: dual.inner100ml.widthPt, heightPt: dual.inner100ml.heightPt })
    : computeSmall3mlLayout(state, evalRes, { widthPt: dual.inner3ml.widthPt, heightPt: dual.inner3ml.heightPt });
  const outerLayout = computeFullLabelLayout(state, evalRes, {
    widthPt: dual.outerLabel.widthPt,
    heightPt: dual.outerLabel.heightPt,
    includeOuterStorage: true
  });
  return {
    primary: renderLayoutToSvg(innerLayout),
    outer: renderLayoutToSvg(outerLayout),
    template: tpl
  };
}
