/**
 * Phase 4 — Paper Space & True-Scale Vector / Raster Plotting Engine
 * Supports A4–A0, ANSI A–E, Arch A–E sheets, multiple scaled viewports,
 * engineering title block, and true-scale PDF / SVG / PNG plotting with mm lineweights.
 */

import { Point } from '../types';
import { getHatchPolygons, generateHatchLines, getDimensionGeometry, tessellateSpline } from '../entities';

export const PAPER_SIZES: Record<string, [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  A1: [594, 841],
  A0: [841, 1189],
  'ANSI A': [215.9, 279.4],
  'ANSI B': [279.4, 431.8],
  'ANSI C': [431.8, 558.8],
  'ANSI D': [558.8, 863.6],
  'ANSI E': [863.6, 1117.6],
  'Arch A': [228.6, 304.8],
  'Arch B': [304.8, 457.2],
  'Arch C': [457.2, 609.6],
  'Arch D': [609.6, 914.4],
  'Arch E': [914.4, 1219.2]
};

export const unitToMM: Record<string, number> = {
  mm: 1,
  m: 1000,
  in: 25.4,
  ft: 304.8,
  unitless: 1
};

export interface PaperViewport {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number; // 1:scale (e.g., 1 = 1:1, 10 = 1:10, 50 = 1:50, 100 = 1:100)
  centerX: number;
  centerY: number;
}

export interface PaperLayout {
  name?: string;
  paper: string;
  landscape: boolean;
  titleBlock: boolean;
  viewports: PaperViewport[];
}

export function pageDimensions(name = 'A4', landscape = false): [number, number] {
  const v = PAPER_SIZES[name] || PAPER_SIZES.A4;
  return landscape ? [v[1], v[0]] : [v[0], v[1]];
}

export const mmToPt = (mm: number) => (mm * 72) / 25.4;

export const modelToPage = (p: Point, vp: PaperViewport, mmFactor = 1): Point => ({
  x: vp.x + vp.w / 2 + ((p.x - vp.centerX) * mmFactor) / vp.scale,
  y: vp.y + vp.h / 2 - ((p.y - vp.centerY) * mmFactor) / vp.scale
});

export function viewportDefaults(w: number, h: number): PaperViewport {
  return {
    id: 'viewport_1',
    x: 14,
    y: 16,
    w: Math.max(40, w - 28),
    h: Math.max(40, h - 48),
    scale: 1,
    centerX: 0,
    centerY: 0
  };
}

const cleanNum = (n: number) => (Number.isFinite(n) ? Number(n).toFixed(4) : '0');
const xml = (s: any) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

function visible(cad: any, e: any): boolean {
  const layer = cad.layers.find((l: any) => l.id === e.layer);
  return !layer || (layer.visible !== false && !layer.frozen);
}

const colorFor = (cad: any, e: any): string => {
  const layer = cad.layers.find((l: any) => l.id === e.layer);
  const col = e.color && e.color !== 'ByLayer' ? e.color : layer?.color || '#222222';
  return col === '#ffffff' || col.toLowerCase() === '#fff' ? '#141820' : col;
};

/**
 * Returns physical lineweight in millimeters (mm) for plotting.
 */
export const strokeMM = (cad: any, e: any): number => {
  const layer = cad.layers.find((l: any) => l.id === e.layer);
  return Math.max(0.05, Number(e.lineWidth || layer?.lineWidth || 0.25));
};

function svgEntity(cad: any, e: any, vp: PaperViewport, conversion: number): string {
  const p = (pt: Point) => modelToPage(pt, vp, conversion);
  const strokeWidth = cleanNum(strokeMM(cad, e));
  const strokeColor = xml(colorFor(cad, e));
  const attrs = `fill="none" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round"`;
  const line = (a: Point, b: Point) => {
    const x = p(a);
    const y = p(b);
    return `<line x1="${cleanNum(x.x)}" y1="${cleanNum(x.y)}" x2="${cleanNum(y.x)}" y2="${cleanNum(y.y)}" ${attrs}/>`;
  };

  if (e.type === 'line') {
    return line({ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 });
  }
  if (e.type === 'xline' || e.type === 'ray') {
    const dx = e.x2 - e.x1;
    const dy = e.y2 - e.y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const span = 10000;
    const a = e.type === 'xline' ? { x: e.x1 - ux * span, y: e.y1 - uy * span } : { x: e.x1, y: e.y1 };
    const b = { x: e.x1 + ux * span, y: e.y1 + uy * span };
    return line(a, b);
  }
  if (e.type === 'polyline' && e.points?.length) {
    const pts = e.points.map((q: Point) => p(q));
    return `<polyline points="${pts.map((q: Point) => `${cleanNum(q.x)},${cleanNum(q.y)}`).join(' ')}${
      e.closed ? ` ${cleanNum(pts[0].x)},${cleanNum(pts[0].y)}` : ''
    }" ${attrs}/>`;
  }
  if (e.type === 'spline' && e.points?.length >= 2) {
    const tess = tessellateSpline(e.points, Boolean(e.closed));
    const pts = tess.map((q: Point) => p(q));
    return `<polyline points="${pts.map((q: Point) => `${cleanNum(q.x)},${cleanNum(q.y)}`).join(' ')}" ${attrs}/>`;
  }
  if (e.type === 'rectangle') {
    const a = p({ x: e.x, y: e.y + e.height });
    return `<rect x="${cleanNum(a.x)}" y="${cleanNum(a.y)}" width="${cleanNum(
      (e.width * conversion) / vp.scale
    )}" height="${cleanNum((e.height * conversion) / vp.scale)}" ${attrs}/>`;
  }
  if (e.type === 'circle') {
    const c = p({ x: e.cx, y: e.cy });
    return `<circle cx="${cleanNum(c.x)}" cy="${cleanNum(c.y)}" r="${cleanNum(
      (e.r * conversion) / vp.scale
    )}" ${attrs}/>`;
  }
  if (e.type === 'ellipse') {
    const c = p({ x: e.cx, y: e.cy });
    const rx = (e.rx * conversion) / vp.scale;
    const ry = (e.ry * conversion) / vp.scale;
    const rotDeg = -((e.rotation || 0) * 180) / Math.PI;
    return `<ellipse cx="${cleanNum(c.x)}" cy="${cleanNum(c.y)}" rx="${cleanNum(rx)}" ry="${cleanNum(
      ry
    )}" transform="rotate(${cleanNum(rotDeg)} ${cleanNum(c.x)} ${cleanNum(c.y)})" ${attrs}/>`;
  }
  if (e.type === 'arc') {
    const steps = 64;
    const pts: Point[] = [];
    let from = e.startAngle;
    let to = e.endAngle;
    if (e.ccw !== false) {
      while (to < from) to += 2 * Math.PI;
    } else {
      while (to > from) to -= 2 * Math.PI;
    }
    for (let i = 0; i <= steps; i++) {
      const a = from + ((to - from) * i) / steps;
      pts.push(p({ x: e.cx + e.r * Math.cos(a), y: e.cy + e.r * Math.sin(a) }));
    }
    return `<polyline points="${pts.map(q => `${cleanNum(q.x)},${cleanNum(q.y)}`).join(' ')}" ${attrs}/>`;
  }
  if (e.type === 'hatch') {
    const polys = getHatchPolygons(e);
    if (polys.length === 0) return '';
    if (e.pattern === 'SOLID') {
      const d = polys
        .map(poly => {
          const pts = poly.map(q => p(q));
          return `M ${ pts.map(q => `${cleanNum(q.x)} ${cleanNum(q.y)}`).join(' L ') } Z`;
        })
        .join(' ');
      return `<path d="${d}" fill="${strokeColor}" fill-opacity="0.35" stroke="none"/>`;
    }
    const hLines = generateHatchLines(e);
    return hLines.map(hl => line({ x: hl.x1, y: hl.y1 }, { x: hl.x2, y: hl.y2 })).join('');
  }
  if (e.type === 'dimension') {
    const geom = getDimensionGeometry(e);
    if (geom) {
      return (
        line({ x: e.x1, y: e.y1 }, geom.d1) +
        line({ x: e.x2, y: e.y2 }, geom.d2) +
        line(geom.d1, geom.d2)
      );
    }
  }
  if (e.type === 'text') {
    const q = p({ x: e.x, y: e.y });
    const size = Math.max(1.5, (Number(e.height || 8) * conversion) / vp.scale);
    return `<text x="${cleanNum(q.x)}" y="${cleanNum(q.y)}" font-size="${cleanNum(
      size
    )}" transform="rotate(${cleanNum(-(e.rotation || 0))} ${cleanNum(q.x)} ${cleanNum(
      q.y
    )})" fill="${strokeColor}" stroke="none" font-family="sans-serif">${xml(e.text)}</text>`;
  }
  if (e.type === 'point') {
    const q = p(e);
    const r = 1.4;
    return `<path d="M ${cleanNum(q.x - r)} ${cleanNum(q.y)} L ${cleanNum(q.x + r)} ${cleanNum(
      q.y
    )} M ${cleanNum(q.x)} ${cleanNum(q.y - r)} L ${cleanNum(q.x)} ${cleanNum(q.y + r)}" ${attrs}/>`;
  }
  if (e.type === 'insert') {
    const b = cad.blocks?.[e.blockName];
    if (!b) return '';
    let out = '';
    const theta = ((e.rotation || 0) * Math.PI) / 180;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const sc = e.scale || 1;
    for (const sub of b.entities || []) {
      const map = (pt: Point): Point => ({
        x: e.x + ((pt.x - (b.basePoint?.x || 0)) * c - (pt.y - (b.basePoint?.y || 0)) * s) * sc,
        y: e.y + ((pt.x - (b.basePoint?.x || 0)) * s + (pt.y - (b.basePoint?.y || 0)) * c) * sc
      });
      if (sub.type === 'line') {
        const a = map({ x: sub.x1, y: sub.y1 });
        const bPt = map({ x: sub.x2, y: sub.y2 });
        out += svgEntity(cad, { ...sub, x1: a.x, y1: a.y, x2: bPt.x, y2: bPt.y, layer: e.layer }, vp, conversion);
      } else if (sub.type === 'polyline') {
        out += svgEntity(cad, { ...sub, points: sub.points.map(map), layer: e.layer }, vp, conversion);
      } else if (sub.type === 'circle') {
        const q = map({ x: sub.cx, y: sub.cy });
        out += svgEntity(cad, { ...sub, cx: q.x, cy: q.y, r: sub.r * sc, layer: e.layer }, vp, conversion);
      } else if (sub.type === 'rectangle') {
        const pts = [
          { x: sub.x, y: sub.y },
          { x: sub.x + sub.width, y: sub.y },
          { x: sub.x + sub.width, y: sub.y + sub.height },
          { x: sub.x, y: sub.y + sub.height }
        ].map(map);
        out += svgEntity(cad, { ...sub, type: 'polyline', points: pts, closed: true, layer: e.layer }, vp, conversion);
      }
    }
    return out;
  }
  return '';
}

export function layoutSVG(cad: any, layout: PaperLayout): string {
  const [w, h] = pageDimensions(layout.paper, layout.landscape);
  const conversion = unitToMM[cad.settings.units] || 1;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="white"/>`;
  svg +=
    '<defs>' +
    layout.viewports
      .map((vp, i) => `<clipPath id="clip_${i}"><rect x="${vp.x}" y="${vp.y}" width="${vp.w}" height="${vp.h}"/></clipPath>`)
      .join('') +
    '</defs>';
  for (const [i, vp] of layout.viewports.entries()) {
    svg += `<g clip-path="url(#clip_${i})">`;
    for (const e of cad.entities) {
      if (visible(cad, e)) svg += svgEntity(cad, e, vp, conversion);
    }
    svg += '</g>';
    svg += `<rect class="paper-viewport-frame" data-vp-index="${i}" x="${vp.x}" y="${vp.y}" width="${vp.w}" height="${vp.h}" fill="none" stroke="#64748b" stroke-width="0.20"/>`;
    svg += `<text x="${vp.x + 2}" y="${vp.y + 4}" fill="#475569" font-size="2.8" font-family="monospace">VP ${i + 1} (1:${vp.scale})</text>`;
  }
  svg += `<rect x="7" y="7" width="${w - 14}" height="${h - 14}" fill="none" stroke="#222" stroke-width="0.35"/>`;
  if (layout.titleBlock !== false) {
    const tw = Math.min(110, w * 0.54);
    const th = 19;
    const x = w - 7 - tw;
    const y = h - 7 - th;
    svg += `<g class="paper-title-block"><rect x="${x}" y="${y}" width="${tw}" height="${th}" fill="white" stroke="#222" stroke-width="0.35"/><line x1="${x}" y1="${y + 9}" x2="${x + tw}" y2="${y + 9}" stroke="#222" stroke-width="0.2"/><text x="${x + 3}" y="${y + 6}" fill="#111" font-size="3.7" font-family="sans-serif" font-weight="bold">ANTIGRAVITY 2D CAD STUDIO</text><text x="${x + 3}" y="${y + 15}" fill="#111" font-size="3.2" font-family="sans-serif">${xml(layout.paper)} (${w}x${h} mm) • Scale 1:${layout.viewports[0]?.scale || 1} • ${layout.viewports.length} VP</text></g>`;
  }
  svg += '</svg>';
  return svg;
}

/**
 * Generates a standards-compliant vector PDF with exact physical MediaBox dimensions in points (1 mm = 72/25.4 pt)
 * and lineweights in physical millimeters.
 */
export function layoutPDF(cad: any, layout: PaperLayout): Blob {
  const [w, h] = pageDimensions(layout.paper, layout.landscape);
  const conversion = unitToMM[cad.settings.units] || 1;
  const pts = mmToPt;
  const py = (y: number) => pts(h - y);
  const seq: string[] = [];
  const num = (n: number) => (Number.isFinite(n) ? n : 0).toFixed(4);

  function emitPath(e: any, vp: PaperViewport) {
    const p = (q: Point) => modelToPage(q, vp, conversion);
    const stroke = strokeMM(cad, e);
    seq.push(`${num(pts(stroke))} w`);
    const col = colorFor(cad, e);
    const rgb = /^#([\da-f]{6})$/i.exec(col);
    if (rgb) {
      const n = parseInt(rgb[1], 16);
      seq.push(`${num((n >>> 16) / 255)} ${num(((n >>> 8) & 255) / 255)} ${num((n & 255) / 255)} RG`);
    } else {
      seq.push('0 0 0 RG');
    }
    const move = (q: Point) => `${num(pts(q.x))} ${num(py(q.y))} m`;
    const line = (q: Point) => `${num(pts(q.x))} ${num(py(q.y))} l`;

    if (e.type === 'line') {
      seq.push(move(p({ x: e.x1, y: e.y1 })), line(p({ x: e.x2, y: e.y2 })), 'S');
    } else if (e.type === 'rectangle' || e.type === 'polyline') {
      const a: Point[] =
        e.type === 'rectangle'
          ? [
              { x: e.x, y: e.y },
              { x: e.x + e.width, y: e.y },
              { x: e.x + e.width, y: e.y + e.height },
              { x: e.x, y: e.y + e.height }
            ]
          : e.points;
      if (a?.length) {
        seq.push(move(p(a[0])), ...a.slice(1).map(q => line(p(q))));
        if (e.closed || e.type === 'rectangle') seq.push('h');
        seq.push('S');
      }
    } else if (e.type === 'spline' && e.points?.length >= 2) {
      const a = tessellateSpline(e.points, Boolean(e.closed));
      if (a.length) {
        seq.push(move(p(a[0])), ...a.slice(1).map(q => line(p(q))));
        seq.push('S');
      }
    } else if (e.type === 'circle' || e.type === 'arc') {
      const from = e.type === 'circle' ? 0 : e.startAngle;
      let to = e.type === 'circle' ? Math.PI * 2 : e.endAngle;
      if (e.type === 'arc') {
        if (e.ccw !== false) {
          while (to < from) to += 2 * Math.PI;
        } else {
          while (to > from) to -= 2 * Math.PI;
        }
      }
      const n = 96;
      const point = (a: number) => p({ x: e.cx + e.r * Math.cos(a), y: e.cy + e.r * Math.sin(a) });
      seq.push(move(point(from)));
      for (let i = 1; i <= n; i++) seq.push(line(point(from + ((to - from) * i) / n)));
      if (e.type === 'circle') seq.push('h');
      seq.push('S');
    } else if (e.type === 'ellipse') {
      const n = 96;
      const rot = e.rotation || 0;
      const cosR = Math.cos(rot), sinR = Math.sin(rot);
      const point = (a: number) => {
        const lx = e.rx * Math.cos(a);
        const ly = e.ry * Math.sin(a);
        return p({ x: e.cx + lx * cosR - ly * sinR, y: e.cy + lx * sinR + ly * cosR });
      };
      seq.push(move(point(0)));
      for (let i = 1; i <= n; i++) seq.push(line(point((2 * Math.PI * i) / n)));
      seq.push('h', 'S');
    } else if (e.type === 'text') {
      const q = p({ x: e.x, y: e.y });
      const text = String(e.text || '')
        .replace(/[^\x20-\x7e]/g, '?')
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)');
      seq.push(
        `BT /F1 ${num(pts(Math.max(1, ((e.height || 8) * conversion) / vp.scale)))} Tf ${num(pts(q.x))} ${num(
          py(q.y)
        )} Td (${text}) Tj ET`
      );
    } else if (e.type === 'point') {
      const q = p(e);
      const r = pts(1.4);
      const x = pts(q.x);
      const y = py(q.y);
      seq.push(`${num(x - r)} ${num(y)} m ${num(x + r)} ${num(y)} l S`, `${num(x)} ${num(y - r)} m ${num(x)} ${num(y + r)} l S`);
    }
  }

  for (const vp of layout.viewports) {
    seq.push('q', `${num(pts(vp.x))} ${num(py(vp.y + vp.h))} ${num(pts(vp.w))} ${num(pts(vp.h))} re W n`);
    for (const e of cad.entities) {
      if (visible(cad, e)) emitPath(e, vp);
    }
    seq.push('Q');
  }

  seq.push('0 0 0 RG 0.7 w', `${num(pts(7))} ${num(pts(7))} ${num(pts(w - 14))} ${num(pts(h - 14))} re S`);
  if (layout.titleBlock !== false) {
    const tw = Math.min(110, w * 0.54);
    const th = 19;
    const x = pts(w - 7 - tw);
    const y = pts(7);
    seq.push(`${num(x)} ${num(y)} ${num(pts(tw))} ${num(pts(th))} re S`);
    seq.push(`${num(x)} ${num(y + pts(10))} m ${num(x + pts(tw))} ${num(y + pts(10))} l S`);
    seq.push(`BT /F1 ${num(pts(3.7))} Tf ${num(x + pts(3))} ${num(y + pts(13))} Td (ANTIGRAVITY 2D CAD STUDIO) Tj ET`);
    const paperName = String(layout.paper).replace(/[()\\]/g, '');
    seq.push(
      `BT /F1 ${num(pts(3.4))} Tf ${num(x + pts(3))} ${num(y + pts(3))} Td (${paperName} - ${
        layout.viewports.length
      } viewport\\(s\\)) Tj ET`
    );
  }

  const stream = seq.join('\n') + '\n';
  const objects = [
    null,
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(pts(w))} ${num(
      pts(h)
    )}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
    `<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let body = '%PDF-1.4\n%CAD\n';
  const offsets = [0];
  for (let i = 1; i < objects.length; i++) {
    offsets.push(new TextEncoder().encode(body).length);
    body += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xref = new TextEncoder().encode(body).length;
  body += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i++) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([new TextEncoder().encode(body)], { type: 'application/pdf' });
}
