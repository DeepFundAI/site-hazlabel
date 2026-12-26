// Converts pure-code UN GHS SVG pictogram primitives into exact PDF 1.4 vector stream commands
import { GHS_PICTOGRAM_INNER, GHS_FRAME_COLORS } from './ghs-pictograms.mjs';

export function hexToRgbOps(hex) {
  const clean = String(hex || '#111827').replace('#', '');
  const r = (parseInt(clean.slice(0, 2), 16) / 255).toFixed(3);
  const g = (parseInt(clean.slice(2, 4), 16) / 255).toFixed(3);
  const b = (parseInt(clean.slice(4, 6), 16) / 255).toFixed(3);
  return `${r} ${g} ${b}`;
}

function fmt(n) { return Number(n).toFixed(3); }

function circlePathOps(cx, cy, r) {
  const k = r * 0.55228475;
  return [
    `${fmt(cx + r)} ${fmt(cy)} m`,
    `${fmt(cx + r)} ${fmt(cy + k)} ${fmt(cx + k)} ${fmt(cy + r)} ${fmt(cx)} ${fmt(cy + r)} c`,
    `${fmt(cx - k)} ${fmt(cy + r)} ${fmt(cx - r)} ${fmt(cy + k)} ${fmt(cx - r)} ${fmt(cy)} c`,
    `${fmt(cx - r)} ${fmt(cy - k)} ${fmt(cx - k)} ${fmt(cy - r)} ${fmt(cx)} ${fmt(cy - r)} c`,
    `${fmt(cx + k)} ${fmt(cy - r)} ${fmt(cx + r)} ${fmt(cy - k)} ${fmt(cx + r)} ${fmt(cy)} c h`
  ].join('\n');
}

function svgPathToPdfOps(d) {
  const tokens = d.match(/[MLCQZmlcqz]|-?\d*\.?\d+/g) || [];
  const ops = [];
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  const num = () => parseFloat(tokens[i++]);

  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i])) {
      cmd = tokens[i++];
    }
    if (cmd === 'M') {
      cx = num(); cy = num();
      ops.push(`${fmt(cx)} ${fmt(cy)} m`);
      cmd = 'L';
    } else if (cmd === 'L') {
      cx = num(); cy = num();
      ops.push(`${fmt(cx)} ${fmt(cy)} l`);
    } else if (cmd === 'C') {
      const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num();
      ops.push(`${fmt(x1)} ${fmt(y1)} ${fmt(x2)} ${fmt(y2)} ${fmt(x)} ${fmt(y)} c`);
      cx = x; cy = y;
    } else if (cmd === 'Q') {
      const qx = num(), qy = num(), x = num(), y = num();
      const c1x = cx + (2 / 3) * (qx - cx);
      const c1y = cy + (2 / 3) * (qy - cy);
      const c2x = x + (2 / 3) * (qx - x);
      const c2y = y + (2 / 3) * (qy - y);
      ops.push(`${fmt(c1x)} ${fmt(c1y)} ${fmt(c2x)} ${fmt(c2y)} ${fmt(x)} ${fmt(y)} c`);
      cx = x; cy = y;
    } else if (cmd === 'Z' || cmd === 'z') {
      ops.push('h');
      cmd = '';
    } else {
      i += 1;
    }
  }
  return ops.join('\n');
}

function parseAttrs(tagStr) {
  const attrs = {};
  const re = /([\w-]+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(tagStr)) !== null) attrs[m[1]] = m[2];
  return attrs;
}

function paintOp(attrs, inheritedFill) {
  const fill = attrs.fill !== undefined ? attrs.fill : inheritedFill;
  const stroke = attrs.stroke || 'none';
  const ops = [];
  if (fill && fill !== 'none') ops.push(`${hexToRgbOps(fill)} rg`);
  if (stroke && stroke !== 'none') {
    ops.push(`${hexToRgbOps(stroke)} RG`);
    ops.push(`${fmt(parseFloat(attrs['stroke-width'] || '1'))} w`);
    if (attrs['stroke-linecap'] === 'round') ops.push('1 J');
  }
  const hasFill = Boolean(fill && fill !== 'none');
  const hasStroke = Boolean(stroke && stroke !== 'none');
  const draw = hasFill && hasStroke ? 'B' : hasFill ? 'f' : hasStroke ? 'S' : 'n';
  return { setup: ops.join('\n'), draw };
}

function rotateMatrixOp(transformStr) {
  const m = /rotate\(\s*(-?[\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/.exec(transformStr || '');
  if (!m) return '';
  const rad = (parseFloat(m[1]) * Math.PI) / 180;
  const cx = parseFloat(m[2]);
  const cy = parseFloat(m[3]);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const e = cx - cx * cos + cy * sin;
  const f = cy - cx * sin - cy * cos;
  return `${fmt(cos)} ${fmt(sin)} ${fmt(-sin)} ${fmt(cos)} ${fmt(e)} ${fmt(f)} cm`;
}

export function renderPictogramPdfOps(code, xPt, topYPt, sizePt, pageHeightPt, frameMode = 'red') {
  const inner = GHS_PICTOGRAM_INNER[code];
  if (!inner) return '';
  const strokeColor = frameMode === 'black' ? GHS_FRAME_COLORS.black : GHS_FRAME_COLORS.red;
  const s = sizePt / 100;
  const out = [];

  out.push('q');
  out.push(`${fmt(s)} 0 0 ${fmt(-s)} ${fmt(xPt)} ${fmt(pageHeightPt - topYPt)} cm`);
  // Diamond frame
  out.push(`1 1 1 rg ${hexToRgbOps(strokeColor)} RG 7.4 w 0 j`);
  out.push('50 4.5 m 95.5 50 l 50 95.5 l 4.5 50 l h B');

  const tagRe = /<(\/?)(g|circle|rect|polygon|path)([^>]*)>/g;
  const fillStack = ['#111827'];
  let m;
  while ((m = tagRe.exec(inner)) !== null) {
    const [, closing, tag, rawAttrs] = m;
    const selfClosing = rawAttrs.trim().endsWith('/');
    if (closing) {
      if (tag === 'g') {
        fillStack.pop();
        out.push('Q');
      }
      continue;
    }
    const attrs = parseAttrs(rawAttrs);
    if (tag === 'g') {
      out.push('q');
      const rot = rotateMatrixOp(attrs.transform);
      if (rot) out.push(rot);
      fillStack.push(attrs.fill || fillStack[fillStack.length - 1]);
      if (selfClosing) {
        fillStack.pop();
        out.push('Q');
      }
      continue;
    }
    const { setup, draw } = paintOp(attrs, fillStack[fillStack.length - 1]);
    out.push('q');
    if (setup) out.push(setup);
    if (tag === 'circle') {
      out.push(circlePathOps(parseFloat(attrs.cx), parseFloat(attrs.cy), parseFloat(attrs.r)));
    } else if (tag === 'rect') {
      out.push(`${fmt(parseFloat(attrs.x))} ${fmt(parseFloat(attrs.y))} ${fmt(parseFloat(attrs.width))} ${fmt(parseFloat(attrs.height))} re`);
    } else if (tag === 'polygon') {
      const pts = attrs.points.trim().split(/\s+/).map((pt) => pt.split(',').map(Number));
      if (pts.length > 0) {
        out.push(`${fmt(pts[0][0])} ${fmt(pts[0][1])} m`);
        for (let k = 1; k < pts.length; k += 1) out.push(`${fmt(pts[k][0])} ${fmt(pts[k][1])} l`);
        out.push('h');
      }
    } else if (tag === 'path') {
      out.push(svgPathToPdfOps(attrs.d || ''));
    }
    out.push(draw);
    out.push('Q');
  }
  out.push('Q');
  return out.join('\n');
}
