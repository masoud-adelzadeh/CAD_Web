/** Strict, isolated 2D import. Nothing here mutates the active drawing. */
import DxfParser from 'dxf-parser';
import { getEntityBounds } from '../entities';
import { expandBlockGeometry, scaleEntityUnits } from '../drafting-geometry';
import type { PhysicalUnit } from './model';
import { UNIT_MM } from './model';
export interface PreparedGeometry { entities: any[]; units: PhysicalUnit | null; bounds: { xMin: number; yMin: number; xMax: number; yMax: number }; layers: string[]; format: string; normalizedFrom?: PhysicalUnit; }
const MAX = 10000;
const number = (n: any) => {
  if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > 1e9) throw Error('Invalid or excessive geometry coordinate.');
  return n;
};
const point = (p: any) => {
  if (!p) throw Error('Missing geometry point.');
  if (p.z !== undefined && Math.abs(p.z) > 1e-8) throw Error('3D geometry is not supported in the 2D catalog importer.');
  return { x: number(p.x), y: number(p.y) };
};
const positive = (n: any) => {
  n = number(n);
  if (n <= 0) throw Error('Geometry length must be positive.');
  return n;
};
const base = (type: string, layer = '0') => ({ type, id: crypto.randomUUID(), layer: typeof layer === 'string' ? layer.slice(0, 100) : '0', color: null, lineWidth: null });
function checkNormal(e: any) {
  if (e.extrusionDirection && (Math.abs(e.extrusionDirection.x || 0) > 1e-8 || Math.abs(e.extrusionDirection.y || 0) > 1e-8 || Math.abs((e.extrusionDirection.z ?? 1) - 1) > 1e-8)) throw Error('DXF extrusion planes are not supported; export a flat XY drawing.');
}
function parseDXF(text: string) {
  const Parser = (DxfParser as any).default || DxfParser;
  const dxf = new Parser().parseSync(text);
  if (!dxf || !Array.isArray(dxf.entities)) throw Error('Invalid DXF drawing.');
  let count = 0, vertices = 0;
  const convert = (e: any): any => {
    if (++count > MAX) throw Error('Component exceeds 10,000 entities.');
    checkNormal(e);
    const b = base('', e.layer);
    if (e.elevation && Math.abs(e.elevation) > 1e-8) throw Error('DXF elevations must be zero.');
    if (e.type === 'LINE') {
      const a = point(e.vertices?.[0]), p = point(e.vertices?.[1]);
      return { ...b, type: 'line', x1: a.x, y1: a.y, x2: p.x, y2: p.y };
    }
    if (['LWPOLYLINE', 'POLYLINE'].includes(e.type)) {
      if (e.is3dPolyline || e.isPolyfaceMesh || e.is3dPolygonMesh) throw Error('3D polylines/meshes are unsupported.');
      const pts = e.vertices;
      if (!Array.isArray(pts) || pts.length < 2 || (vertices += pts.length) > 50000) throw Error('Invalid or excessive polyline vertices.');
      return { ...b, type: 'polyline', closed: !!(e.shape || e.closed), points: pts.map((p: any) => ({ ...point(p), ...(p.bulge ? { bulge: number(p.bulge) } : {}) })) };
    }
    if (e.type === 'CIRCLE' || e.type === 'ARC') {
      const c = point(e.center);
      return { ...b, type: e.type.toLowerCase(), cx: c.x, cy: c.y, r: positive(e.radius), ...(e.type === 'ARC' ? { startAngle: number(e.startAngle), endAngle: number(e.endAngle), ccw: true } : {}) };
    }
    if (e.type === 'POINT') {
      const p = point(e.position);
      return { ...b, type: 'point', ...p };
    }
    if (e.type === 'TEXT') {
      const p = point(e.startPoint);
      return { ...b, type: 'text', ...p, text: String(e.text || '').slice(0, 2000), height: positive(e.textHeight), rotation: number(e.rotation || 0) };
    }
    if (e.type === 'ELLIPSE') {
      const p = point(e.center), a = point(e.majorAxisEndPoint);
      if (Math.abs((e.endAngle ?? Math.PI * 2) - (e.startAngle ?? 0) - Math.PI * 2) > 1e-6) throw Error('Partial DXF ellipses are unsupported.');
      const r = positive(Math.hypot(a.x, a.y));
      return { ...b, type: 'ellipse', cx: p.x, cy: p.y, rx: r, ry: r * positive(e.axisRatio), rotation: Math.atan2(a.y, a.x) };
    }
    if (e.type === 'INSERT') {
      const p = point(e.position), sx = number(e.xScale ?? 1), sy = number(e.yScale ?? 1);
      if (Math.abs(Math.abs(sx) - Math.abs(sy)) > 1e-8 || sx === 0 || e.columnCount > 1 || e.rowCount > 1) throw Error('Nonuniform or array block inserts are unsupported.');
      return { ...b, type: 'insert', ...p, blockName: e.name, scale: Math.abs(sx), mirrored: sx * sy < 0, rotation: number(e.rotation || 0) + (sy < 0 ? 180 : 0) };
    }
    throw Error(`DXF ${String(e.type).slice(0, 40)} is unsupported by the catalog importer. Export plain 2D lines, arcs, polylines and blocks.`);

  };
  const blocks: any = Object.create(null);
  for (const [name, raw] of Object.entries(dxf.blocks || {}) as [string, any][]) {
    if (['__proto__', 'constructor', 'prototype'].includes(name)) throw Error('Invalid block name.');
    blocks[name] = { basePoint: point(raw.position || { x: 0, y: 0 }), entities: (raw.entities || []).map(convert) };
  }
  const entities = dxf.entities.map(convert);
  let expandedCount = 0;
  const validate = (items: any[], seen = new Set<string>(), depth = 0) => {
    if (depth > 12) throw Error('Block nesting exceeds 12 levels.');
    for (const e of items) {
      if (++expandedCount > MAX) throw Error('Expanded component exceeds 10,000 entities.');
      if (e.type === 'insert') {
        if (seen.has(e.blockName) || !blocks[e.blockName]) throw Error('Missing or cyclic block definition.');
        validate(blocks[e.blockName].entities, new Set([...seen, e.blockName]), depth + 1);
      }
    }
  };
  validate(entities);
  const codes: Record<number, PhysicalUnit> = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' };
  return { entities: expandBlockGeometry(entities, blocks), units: codes[dxf.header?.$INSUNITS] || null };

}
const numeric = (el: Element, key: string, fallback = 0) => {
  const raw = el.getAttribute(key);
  if (raw === null) return fallback;
  if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(raw.trim())) throw Error(`Unsupported SVG ${key} value.`);
  return number(Number(raw));
};
function svgPath(d: string): any[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/g) || [];
  if (tokens.length > 100000 || d.replace(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?|[\s,]/g, '').length) throw Error('Invalid/excessive SVG path.');
  let i = 0, cmd = '', x = 0, y = 0, start = { x: 0, y: 0 }, pts: any[] = [], out: any[] = [];
  const flush = (closed = false) => {
    if (pts.length >= 2) {
      if (closed && Math.hypot(pts[0].x - pts.at(-1).x, pts[0].y - pts.at(-1).y) < 1e-10) pts.pop();
      out.push({ ...base('polyline'), points: pts, closed });
    }
    pts = [];
  };
  const take = () => {
    if (i >= tokens.length || /^[a-z]$/i.test(tokens[i])) throw Error('Incomplete SVG path.');
    return number(Number(tokens[i++]));
  };
  while (i < tokens.length) {
    if (/^[a-z]$/i.test(tokens[i])) cmd = tokens[i++];
    const upper = cmd.toUpperCase(), relative = cmd !== upper;
    if (!['M', 'L', 'H', 'V', 'A', 'Z'].includes(upper)) throw Error(`SVG path ${cmd} is unsupported; export line/circular-arc outlines.`);
    if (upper === 'Z') {
      flush(true);
      x = start.x;
      y = start.y;
      cmd = '';
      continue;
    }
    if (upper === 'M') {
      flush();
      x = (relative ? x : 0) + take();
      y = (relative ? y : 0) + take();
      start = { x, y };
      pts = [{ x, y: -y }];
      cmd = relative ? 'l' : 'L';
      continue;
    }
    if (!pts.length) throw Error('SVG path must start with M.');
    if (upper === 'H') x = (relative ? x : 0) + take(); else if (upper === 'V') y = (relative ? y : 0) + take();
    else if (upper === 'L') {
      x = (relative ? x : 0) + take();
      y = (relative ? y : 0) + take();
    }
    else {
      const rx = Math.abs(take()), ry = Math.abs(take());
      take();
      const large = take(), sweep = take(), ex = (relative ? x : 0) + take(), ey = (relative ? y : 0) + take();
      if (Math.abs(rx - ry) > 1e-8 || ![0, 1].includes(large) || ![0, 1].includes(sweep)) throw Error('Only circular SVG arcs are supported.');
      const chord = Math.hypot(ex - x, ey - y), r = Math.max(rx, chord / 2);
      if (chord < 1e-12) throw Error('Ambiguous SVG arc.');
      if (r > 0) {
        let angle = 2 * Math.asin(Math.min(1, chord / (2 * r)));
        if (large) angle = 2 * Math.PI - angle;
        pts.at(-1).bulge = Math.tan((sweep ? -angle : angle) / 4);
      }
      x = ex;
      y = ey;
    }
    pts.push({ x, y: -y });

  }
  flush();
  return out;

}
function parseSVG(text: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('SVG document declarations are unsupported.');
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), root = doc.documentElement;
  if (root.localName !== 'svg' || doc.querySelector('parsererror')) throw Error('Invalid SVG file.');
  if (doc.querySelectorAll('*').length > MAX) throw Error('SVG exceeds 10,000 elements.');
  let entities: any[] = [];
  for (const el of Array.from(doc.querySelectorAll('*'))) {
    const tag = el.localName;
    if (!['svg', 'g', 'title', 'desc', 'metadata', 'line', 'rect', 'circle', 'ellipse', 'polyline', 'polygon', 'path'].includes(tag)) throw Error(`SVG ${tag} is unsupported. Scripts, external resources, clipping and embedded images are never imported.`);
    for (const a of Array.from(el.attributes)) if (/^on/i.test(a.name) || ['href', 'xlink:href', 'transform', 'clip-path', 'mask'].includes(a.name) || a.name === 'style' && /url\(|transform|display\s*:\s*none/i.test(a.value)) throw Error('SVG scripts, references and transforms are unsupported; export flattened outlines.');
    if (tag === 'svg' && el !== root) throw Error('Nested SVG viewports are unsupported.');
    const b = base(tag), n = (k: string, f = 0) => numeric(el, k, f);
    if (tag === 'line') entities.push({ ...b, x1: n('x1'), y1: -n('y1'), x2: n('x2'), y2: -n('y2') });
    if (tag === 'rect') {
      if (n('rx') || n('ry')) throw Error('Rounded SVG rectangles must be exported as paths.');
      entities.push({ ...b, type: 'rectangle', x: n('x'), y: -n('y') - positive(n('height')), width: positive(n('width')), height: positive(n('height')) });
    }
    if (tag === 'circle') entities.push({ ...b, cx: n('cx'), cy: -n('cy'), r: positive(n('r')) });
    if (tag === 'ellipse') entities.push({ ...b, cx: n('cx'), cy: -n('cy'), rx: positive(n('rx')), ry: positive(n('ry')), rotation: 0 });
    if (tag === 'polyline' || tag === 'polygon') {
      const raw = el.getAttribute('points') || '', ns = raw.trim().split(/[\s,]+/).map(Number);
      if (ns.length % 2 || ns.length < 4 || ns.length > 100000) throw Error('Invalid SVG points.');
      const pts = [];
      for (let j = 0;j < ns.length;j += 2)pts.push({ x: number(ns[j]), y: -number(ns[j + 1]) });
      entities.push({ ...b, type: 'polyline', points: pts, closed: tag === 'polygon' });
    }
    if (tag === 'path') entities.push(...svgPath(el.getAttribute('d') || ''));

  }
  const width = (root.getAttribute('width') || '').match(/^([\d.]+)(mm|cm|m|in|ft)$/), height = (root.getAttribute('height') || '').match(/^([\d.]+)(mm|cm|m|in|ft)$/);
  let units: PhysicalUnit | null = null;
  if (width && height) {
    const w = positive(Number(width[1])) * UNIT_MM[width[2]], h = positive(Number(height[1])) * UNIT_MM[height[2]];
    const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    let f = UNIT_MM[width[2]];
    if (vb.length === 4) {
      vb.forEach(number);
      const sx = w / positive(vb[2]), sy = h / positive(vb[3]);
      if (Math.abs(sx - sy) > Math.max(sx, sy) * 1e-7) throw Error('Nonuniform SVG viewport scaling is unsupported.');
      f = sx;
    } else if (width[2] !== height[2]) throw Error('SVG width and height units must match without a viewBox.');
    entities.forEach(e => scaleEntityUnits(e, f));
    units = 'mm';
  }
  return { entities, units, normalizedFrom: width && height ? width[2] as PhysicalUnit : undefined };

}
function parseNative(text: string) {
  const v = JSON.parse(text);
  if (v?.schema !== 'antigravity-component/v1' || !Array.isArray(v.entities) || v.entities.length > MAX) throw Error('Expected antigravity-component/v1 with at most 10,000 entities.');
  let vertices = 0;
  const entities = v.entities.map((e: any) => {
    const b = base(e.type, e.layer);
    if (e.type === 'line') return { ...b, x1: number(e.x1), y1: number(e.y1), x2: number(e.x2), y2: number(e.y2) };
    if (e.type === 'rectangle') return { ...b, x: number(e.x), y: number(e.y), width: positive(e.width), height: positive(e.height) };
    if (e.type === 'polyline') {
      if (!Array.isArray(e.points) || e.points.length < 2 || (vertices += e.points.length) > 50000) throw Error('Invalid native polyline.');
      return { ...b, closed: e.closed === true, points: e.points.map((p: any) => ({ ...point(p), ...(p.bulge ? { bulge: number(p.bulge) } : {}) })) };
    }
    if (e.type === 'circle' || e.type === 'arc') return { ...b, cx: number(e.cx), cy: number(e.cy), r: positive(e.r), ...(e.type === 'arc' ? { startAngle: number(e.startAngle), endAngle: number(e.endAngle), ccw: e.ccw !== false } : {}) };
    if (e.type === 'point') return { ...b, ...point(e) };
    if (e.type === 'text') return { ...b, ...point(e), text: String(e.text || '').slice(0, 2000), height: positive(e.height), rotation: number(e.rotation || 0) };
    if (e.type === 'ellipse') return { ...b, cx: number(e.cx), cy: number(e.cy), rx: positive(e.rx), ry: positive(e.ry), rotation: number(e.rotation || 0) };
    throw Error('Unsupported native component entity. Nested blocks and executable extensions are not accepted.');

  });
  return { entities, units: Object.hasOwn(UNIT_MM, v.units) ? v.units : null };

}
export interface CADImportAdapter { version: 1; format: string; parse(text: string): { entities: any[]; units: PhysicalUnit | null; normalizedFrom?: PhysicalUnit }; }
export class CADImportAdapterRegistry {
private adapters = new Map<string, CADImportAdapter>(); register(a: CADImportAdapter) {
    if (a.version !== 1) throw Error('Unsupported CAD adapter version.');
    this.adapters.set(a.format, a);
  } parse(format: string, text: string): PreparedGeometry {
    if (new TextEncoder().encode(text).length > 8 * 1024 * 1024) throw Error('CAD file exceeds 8 MiB.');
    const a = this.adapters.get(format.toLowerCase());
    if (!a) throw Error(`Unsupported format ${format}. Use a flat 2D DXF or SVG.`);
    const data = a.parse(text);
    if (!data.entities.length || data.entities.length > MAX) throw Error('No supported 2D geometry or component exceeds the entity limit.');
    const bounds = geometryBounds(data.entities);
    if (new Set(data.entities.map(e => e.layer)).size > 200) throw Error('Component exceeds 200 layers.');
    return { ...data, bounds, layers: [...new Set(data.entities.map(e => e.layer))], format };
  }
}
export function geometryBounds(entities: any[]) {
  const boxes = entities.map(getEntityBounds);
  if (boxes.some(b => !b || Object.values(b).some(n => !Number.isFinite(n)))) throw Error('Invalid component bounds.');
  const b = { xMin: Math.min(...boxes.map(b => b.xMin)), yMin: Math.min(...boxes.map(b => b.yMin)), xMax: Math.max(...boxes.map(b => b.xMax)), yMax: Math.max(...boxes.map(b => b.yMax)) };
  if (Math.max(...Object.values(b).map(Math.abs)) > 1e12) throw Error('Component dimensions exceed supported limits.');
  return b;
}
export const importAdapters = new CADImportAdapterRegistry(); importAdapters.register({ version: 1, format: 'dxf', parse: parseDXF }); importAdapters.register({ version: 1, format: 'svg', parse: parseSVG }); importAdapters.register({ version: 1, format: 'json', parse: parseNative });
