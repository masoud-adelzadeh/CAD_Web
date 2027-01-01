import {BlockInsertionService} from './catalog/insertion';
import { cad as state, recordState, uid, initialLayers, requestRedraw, isEntityEditable } from './state';
import { worldToScreen, parseCoordinateInput, solve3PointArc } from './geometry';
import { getEntityBounds, renderEntity, hitTestEntity, offsetEntity, createArc, createEllipse, createCircle } from './entities';
import { scaleEntityUnits, translateDrawingEntity, unitMM, expandBlockGeometry } from './drafting-geometry';
const cad: any = state;
const clone = <T>(v: T): T => v === undefined ? v : JSON.parse(JSON.stringify(v));
const g = () => window as any;
const tell = (s: string) => {
  g().logConsole?.(s, 'prompt-text');
  g().setPromptText?.(s, []);
};
const refresh = () => {
  g().updateLayersUI?.();
  g().updateSelectionUI?.();
  g().updateHistoryUI?.();
  g().updateStatusBarUnits?.();
  requestRedraw();
};
function begin(tool: string, prompt: string) {
  g().cancelCurrentTool();
  cad.tool = tool;
  cad.lastExecutedCommand = tool.toUpperCase();
  tell(prompt);
}
function restorePreviousView() {
  const previous = previousViews.get(activeId);
  if (previous) {
    const current = {...cad.viewport}; cad.viewport = {...previous};
    previousViews.set(activeId,current);
  }
  finish();
}
let clipboard: any = null;
const previousViews = new Map<string, any>();
function rememberView() {
  previousViews.set(activeId, { ...cad.viewport });
}
function finish() {
  g().cancelCurrentTool();
  refresh();
}

export function copySelection(base?: any) {
  const entities = clone(cad.entities.filter((e: any) => cad.selectedIds.has(e.id)));
  if (!entities.length) {
    tell('COPYCLIP: Select objects first.');
    return;
  }
  if (!base) {
    const bounds = entities.map(getEntityBounds).filter(Boolean);
    base = { x: Math.min(...bounds.map(b => b.xMin)), y: Math.min(...bounds.map(b => b.yMin)) };
    if (!Number.isFinite(base.x) || !Number.isFinite(base.y)) base = { x: 0, y: 0 };
  }
  const blocks: any = Object.create(null), layerIds = new Set<string>();
  const include = (items: any[], depth = 0) => {
    if (depth > 16) return;
    for (const e of items) {
      layerIds.add(e.layer);
      if (e.type === 'dimension' || e.type === 'leader') {
        for (const key of ['textHeight', 'arrowSize', 'textOffset', 'extLineOvershoot', 'extLineOffset', 'leaderLandingLength']) if (e[key] === undefined && cad.settings.dimStyle?.[key] !== undefined) e[key] = cad.settings.dimStyle[key];
      }
      if (e.type === 'insert' && !Object.hasOwn(blocks, e.blockName) && cad.blocks[e.blockName]) {
        blocks[e.blockName] = clone(cad.blocks[e.blockName]);
        include(blocks[e.blockName].entities, depth + 1);
      }
    }
  };
  include(entities);
  clipboard = clone({ format: 'antigravity-cad-clipboard-v1', entities, blocks, layers: cad.layers.filter((l: any) => layerIds.has(l.id)), units: cad.settings.units, base });
  navigator.clipboard?.writeText(JSON.stringify(clipboard)).catch(() => {
  });
  tell(`COPYCLIP: ${entities.length} object(s) copied. Use Ctrl+V to pick an insertion point or PASTEORIG.`);
}
function validClipboard(p: any) {
  return p?.format === 'antigravity-cad-clipboard-v1' && Array.isArray(p.entities) && p.entities.length <= 20000 && Array.isArray(p.layers) && p.blocks && typeof p.blocks === 'object' && Number.isFinite(p.base?.x) && Number.isFinite(p.base?.y) && p.entities.every((e: any) => e && typeof e.type === 'string' && typeof e.id === 'string');
}
export async function startPaste(original = false) {
  // The internal copy remains available if this browser denies system clipboard reads.
  try {
    const text = await navigator.clipboard?.readText();
    if (text?.length < 10000000) {
      const payload = JSON.parse(text);
      if (validClipboard(payload)) clipboard = payload;
    }
  } catch {
  }
  if (!clipboard) {
    tell('PASTECLIP: Copy CAD objects first.');
    return;
  }
  begin('pasteclip', 'PASTECLIP: Specify insertion point (click or x,y). PASTEORIG uses original coordinates.');
  cad.commandData.payload = clone(clipboard);
  if (original) placePaste({ x: 0, y: 0 }, true);
}
function placePaste(point: any, original = false) {
  const p = cad.commandData.payload;
  if (!p) return;
  const f = (unitMM[p.units] || 1) / (unitMM[cad.settings.units] || 1), dx = original ? 0 : point.x - p.base.x * f, dy = original ? 0 : point.y - p.base.y * f;
  recordState('Paste');
  const layerMap = new Map<string, string>();
  for (const layer of p.layers) {
    const existing = cad.layers.find((l: any) => l.name === layer.name);
    if (existing) layerMap.set(layer.id, existing.id); else {
      const added = { ...clone(layer), id: uid() };
      cad.layers.push(added);
      layerMap.set(layer.id, added.id);
    }
  }
  const blockMap = new Map<string, string>();
  for (const name of Object.keys(p.blocks)) {
    if (['__proto__', 'prototype', 'constructor'].includes(name)) continue;
    let dest = name;
    const converted = clone(p.blocks[name]);
    if (!Array.isArray(converted.entities)) continue;
    converted.entities.forEach((e: any) => scaleEntityUnits(e, f));
    if (converted.basePoint) {
      converted.basePoint.x *= f;
      converted.basePoint.y *= f;
    }
    if (cad.blocks[dest] && JSON.stringify(cad.blocks[dest]) !== JSON.stringify(converted)) dest = `${name}_${uid()}`;
    blockMap.set(name, dest);
  }
  const remap = (e: any) => {
    e.id = uid();
    e.layer = layerMap.get(e.layer) || cad.activeLayerId;
    if (e.type === 'insert') e.blockName = blockMap.get(e.blockName) || e.blockName;
    return e;
  };
  for (const [name, dest] of blockMap) {
    const b = clone(p.blocks[name]);
    b.name = dest;
    if (b.basePoint) {
      b.basePoint.x *= f;
      b.basePoint.y *= f;
    }
    b.entities = b.entities.map((e: any) => remap(scaleEntityUnits(e, f)));
    cad.blocks[dest] = b;
  }
  const ids: string[] = [], idMap = new Map<string, string>();
  const pasted = p.entities.map((raw: any) => {
    const e = remap(translateDrawingEntity(scaleEntityUnits(clone(raw), f), dx, dy));
    idMap.set(raw.id, e.id);
    ids.push(e.id);
    return e;
  });
  pasted.forEach((e: any) => {
    if (e.boundaryId) e.boundaryId = idMap.get(e.boundaryId);
    if (e.targetEntityId) e.targetEntityId = idMap.get(e.targetEntityId);
  });
  cad.entities.push(...pasted);
  finish();
  cad.selectedIds = new Set(ids);
  refresh();
  g().cadAutosave?.changed();
}

// Mouse, OSNAP and exact keyboard input share the same construction steps.
function curvePoint(p: {x:number;y:number}, radius?:number) {
  const d = cad.commandData, tool = cad.tool;
  const prompt = (message:string) => { tell(message); requestRedraw(); return true; };
  if (![p.x,p.y].every(Number.isFinite)) return prompt('Enter finite coordinates.');
  const commit = (name:string, entity:any) => {
    recordState(name);
    cad.entities.push(entity);
    cad.lastPoint = p;
    finish();
    g().cadAutosave?.changed();
    return true;
  };
  if (!cad.commandStep) {
    if (tool==='arc') d.p1=p;
    else d.center=p;
    cad.commandStep=1;
    cad.lastPoint=p;
    return prompt(tool==='arc' ? 'ARC: Specify a point on the arc.' :
      tool==='ellipse' ? 'ELLIPSE: Specify the first axis endpoint.' : 'CIRCLE: Specify radius or [Diameter (D)].');
  }
  if (tool==='arc') {
    if (cad.commandStep===1) {
      if (p.x===d.p1.x && p.y===d.p1.y) return prompt('ARC: Choose a distinct second point.');
      d.p2=p;
      cad.lastPoint=p;
      cad.commandStep=2;
      return prompt('ARC: Specify endpoint.');
    }
    const arc=solve3PointArc(d.p1,d.p2,p);
    if (!arc) return prompt('ARC: Points must be distinct and non-collinear. Choose another endpoint.');
    return commit('Arc',createArc(arc.cx,arc.cy,arc.r,arc.startAngle,arc.endAngle,arc.ccw));
  }
  const c=d.center;
  if (tool==='circle') {
    const r=(radius ?? Math.hypot(p.x-c.x,p.y-c.y))/(d.diameter?2:1);
    if (!(r>0 && Number.isFinite(r))) return prompt('CIRCLE: Enter a positive distance.');
    return commit('Circle',createCircle(c.x,c.y,r));
  }
  if (cad.commandStep===1) {
    if (Math.hypot(p.x-c.x,p.y-c.y)<0.001) return prompt('ELLIPSE: Minimum radius is 0.001.');
    d.majorEnd=p;
    cad.commandStep=2;
    cad.lastPoint=p;
    return prompt('ELLIPSE: Specify second radius or pick a point.');
  }
  const m=d.majorEnd, angle=Math.atan2(m.y-c.y,m.x-c.x);
  const rx=Math.hypot(m.x-c.x,m.y-c.y);
  const ry=radius ?? Math.abs((p.y-c.y)*Math.cos(angle)-(p.x-c.x)*Math.sin(angle));
  if (!(ry>=0.001 && Number.isFinite(rx+ry))) return prompt('ELLIPSE: Minimum radius is 0.001.');
  return commit('Ellipse',createEllipse(c.x,c.y,rx,ry,angle));
}

export function handleWorkflowCommand(raw: string): boolean {
  const u = raw.trim().toUpperCase();
  if (['ellipse','arc','circle'].includes(cad.tool)) {
    const d=cad.commandData;
    if (cad.tool==='circle' && d.center && ['D','DIAMETER','R','RADIUS'].includes(u)) {
      d.diameter=u.startsWith('D');
      tell(d.diameter ? 'CIRCLE: Specify diameter.' : 'CIRCLE: Specify radius.');
      requestRedraw();
      return true;
    }
    if ((cad.tool==='circle' && d.center || cad.tool==='ellipse' && d.majorEnd)
        && u && Number.isFinite(Number(u))) return curvePoint(d.center,Number(u));
    const p=parseCoordinateInput(raw,d.p2 || d.p1 || d.majorEnd || d.center);
    if (p) return curvePoint(p);
  }
  if (cad.tool === 'cataloginsert' || cad.tool === 'pasteclip' || cad.tool === 'copybase' || cad.tool === 'zoomwindow' || cad.tool === 'zoom') {
    const p = parseCoordinateInput(raw, cad.commandData.p1);
    if (p) {
      handleWorkflowPoint(p);
      return true;
    }
  }
  if (cad.tool === 'zoom') {
    if (['E', 'EXTENTS'].includes(u)) {
      rememberView();
      g().zoomExtents();
      finish();
      return true;
    }
    if (['P', 'PREVIOUS'].includes(u)) {
      restorePreviousView();
      return true;
    }
    if (['W', 'WINDOW'].includes(u)) {
      begin('zoomwindow', 'ZOOM WINDOW: Specify first corner.');
      return true;
    }
  }
  if (['COPYCLIP', 'COPYBASE', 'PASTECLIP', 'PASTEORIG', 'PAN', 'P', 'Z', 'ZOOM', 'ZW', 'ZOOMWINDOW', 'ZE', 'ZOOMEXTENTS', 'ZP', 'ZOOMPREVIOUS'].includes(u)) {
    if (u === 'COPYCLIP') copySelection();
    else if (u === 'COPYBASE') {
      if (!cad.selectedIds.size) {
        tell('COPYBASE: Select objects first.');
        return true;
      }
      begin('copybase', 'COPYBASE: Specify base point (click or x,y).');
    }
    else if (u === 'PASTECLIP' || u === 'PASTEORIG') void startPaste(u === 'PASTEORIG');
    else if (u === 'PAN' || u === 'P') begin('pan', 'PAN: Drag with the left mouse button. Esc finishes. Middle-drag also pans.');
    else if (u === 'ZP' || u === 'ZOOMPREVIOUS') restorePreviousView();
    else if (u === 'ZE' || u === 'ZOOMEXTENTS') {
      rememberView();
      g().zoomExtents();
    }
    else if (u === 'ZW' || u === 'ZOOMWINDOW') begin('zoomwindow', 'ZOOM WINDOW: Specify first corner.');
    else begin('zoom', 'ZOOM: [Window / Extents / Previous] or pick first window corner.');
    return true;
  }
  return false;
}
export function handleWorkflowPoint(p: any, rawPoint = p): boolean {
  if (['ellipse','arc','circle'].includes(cad.tool)) return curvePoint(p);
  if (BlockInsertionService.place(p)) return true;
  if (cad.tool === 'copybase') {
    copySelection(p);
    finish();
    return true;
  }
  if (cad.tool === 'pasteclip') {
    placePaste(p);
    return true;
  }
  if (cad.tool === 'zoom' || cad.tool === 'zoomwindow') {
    cad.tool = 'zoomwindow';
    if (!cad.commandData.p1) {
      cad.commandData.p1 = p;
      tell('ZOOM WINDOW: Specify opposite corner.');
    }
    else {
      const a = cad.commandData.p1, w = Math.abs(p.x - a.x), h = Math.abs(p.y - a.y);
      if (w > 1e-10 && h > 1e-10) {
        rememberView();
        cad.viewport = { x: (a.x + p.x) / 2, y: (a.y + p.y) / 2, zoom: Math.min(cad.canvas.width / w, cad.canvas.height / h) };
        finish();
      } else tell('ZOOM WINDOW: Pick a nonzero window.');
    }
    return true;
  }
  if (cad.tool === 'offset') {
    const data = cad.commandData;
    if (!data.offsetDist) {
      if (!data.p1) {
        data.p1 = p;
        tell('OFFSET: Specify second distance point or type a distance.');
      } else {
        const d = Math.hypot(p.x - data.p1.x, p.y - data.p1.y);
        if (d > 0) {
          data.offsetDist = d;
          cad.commandStep = 1;
          tell('OFFSET: Select object to offset.');
        }
      }
    }
    else if (!data.sourceId) {
      const source = [...cad.entities].reverse().find((e: any) => isEntityEditable(e) && hitTestEntity(e, rawPoint.x, rawPoint.y));
      if (source) {
        data.sourceId = source.id;
        cad.commandStep = 2;
        tell('OFFSET: Pick side to offset.');
      } else tell('OFFSET: Select a line, polyline, rectangle, circle or arc.');
    }
    else {
      const source = cad.entities.find((e: any) => e.id === data.sourceId), result = offsetEntity(source, data.offsetDist, rawPoint);
      if (result) {
        recordState('Offset');
        cad.entities.push(...(Array.isArray(result) ? result : [result]));
        g().cadAutosave?.changed();
      }
      delete data.sourceId;
      cad.commandStep = 1;
      tell(result ? 'OFFSET: Select another object or Esc to finish.' : 'OFFSET: No valid offset at this distance. Select another object or Esc to finish.');
      refresh();
    }
    return true;
  }
  return false;
}
export function renderWorkflowPreview(ctx: CanvasRenderingContext2D) {
  BlockInsertionService.preview(ctx);
  const rawPoint = { x: cad.mouse.worldX, y: cad.mouse.worldY };
  const p = cad.tool==='zoomwindow'||cad.tool==='zoom' ? rawPoint : cad.activeSnap || cad.activeTrackingSnap || rawPoint;
  if (cad.tool === 'pasteclip' && cad.commandData.payload) {
    const data = cad.commandData.payload, f = (unitMM[data.units] || 1) / (unitMM[cad.settings.units] || 1);
    const blocks = clone(data.blocks);
    for (const b of Object.values(blocks) as any[]) {
      if (b.basePoint) {
        b.basePoint.x *= f;
        b.basePoint.y *= f;
      }
      b.entities?.forEach((sub: any) => scaleEntityUnits(sub, f));
    }
    ctx.save();
    for (const raw of data.entities) {
      const e = translateDrawingEntity(scaleEntityUnits(clone(raw), f), p.x - data.base.x * f, p.y - data.base.y * f);
      for (const child of expandBlockGeometry([e], blocks)) {
        child.layer = cad.layers.some((l: any) => l.id === child.layer) ? child.layer : cad.activeLayerId;
        renderEntity(ctx, child, true);
      }
    }
    ctx.restore();
  }
  if (cad.tool === 'zoomwindow' && cad.commandData.p1) {
    const a = worldToScreen(cad.commandData.p1.x, cad.commandData.p1.y), b = worldToScreen(p.x, p.y);
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.restore();
  }
}

const documentKeys = ['entities', 'layers', 'blocks', 'settings', 'viewport', 'activeLayerId', 'activeLineType', 'activeLineTypeScale', 'history', 'redoStack'];
let documents: any[] = [], activeId = '', tabs: HTMLElement, defaultPaperLayout: any;
function capture() {
  const data: any = {};
  for (const key of documentKeys) data[key] = clone(cad[key]);
  if (g().cadPaperSpace) data.paperLayout = clone(g().cadPaperSpace.layout);
  return data;
}
function saveActive() {
  const doc = documents.find(d => d.id === activeId);
  if (doc) doc.data = capture();
}
function applyDocument(doc: any) {
  g().cancelCurrentTool();
  for (const key of documentKeys) if (doc.data[key] !== undefined) cad[key] = clone(doc.data[key]);
  cad.selectedIds.clear();
  if (doc.data.paperLayout && g().cadPaperSpace) {
    Object.assign(g().cadPaperSpace.layout, clone(doc.data.paperLayout));
    g().cadPaperSpace.draw();
  }
  document.getElementById('cadModelTab')?.click();
  refresh();
}
function paintTabs() {
  if (!tabs) return;
  tabs.replaceChildren();
  for (const doc of documents) {
    const wrap = document.createElement('span');
    wrap.className = 'drawing-tab';
    const btn = document.createElement('button');
    btn.textContent = doc.name;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(doc.id === activeId));
    btn.onclick = () => switchDocument(doc.id);
    btn.ondblclick = () => {
      const name = window.prompt('Drawing name:', doc.name);
      if (name?.trim()) {
        doc.name = name.trim().slice(0, 100);
        paintTabs();
        g().cadAutosave?.changed();
      }
    };
    const close = document.createElement('button');
    close.textContent = '×';
    close.title = `Close ${doc.name}`;
    close.onclick = () => {
      if (!window.confirm(`Close ${doc.name}? Save or export first to keep a separate copy.`)) return;
      if (doc.id === activeId) {
        if (documents.length === 1) newDocument(); else switchDocument(documents.find(d => d.id !== doc.id).id);
      }
      previousViews.delete(doc.id);
      documents = documents.filter(d => d.id !== doc.id);
      paintTabs();
      g().cadAutosave?.changed();
    };
    wrap.append(btn, close);
    tabs.append(wrap);
  }
  const add = document.createElement('button');
  add.textContent = '+ New drawing';
  add.onclick = newDocument;
  tabs.append(add);
}
export function switchDocument(id: string) {
  const doc = documents.find(d => d.id === id);
  if (!doc || id === activeId) return;
  saveActive();
  activeId = id;
  applyDocument(doc);
  paintTabs();
  g().cadAutosave?.changed();
}
export function newDocument() {
  saveActive();
  const data = capture();
  data.entities = [];
  data.blocks = {};
  data.layers = clone(initialLayers);
  data.activeLayerId = 'layer_0';
  data.history = [];
  data.redoStack = [];
  data.viewport = { x: 0, y: 0, zoom: 1 };
  if (defaultPaperLayout) data.paperLayout = clone(defaultPaperLayout);
  const doc = { id: uid(), name: `Drawing ${documents.length + 1}`, data };
  documents.push(doc);
  activeId = doc.id;
  applyDocument(doc);
  paintTabs();
  g().cadAutosave?.changed();
}
export function serializeWorkspace() {
  saveActive();
  return { version: 1, activeId, documents };
}
export function restoreWorkspace(data: any) {
  if (data?.version !== 1 || !Array.isArray(data.documents) || !data.documents.length) return false;
  documents = data.documents;
  activeId = documents.some(d => d.id === data.activeId) ? data.activeId : documents[0].id;
  applyDocument(documents.find(d => d.id === activeId));
  paintTabs();
  return true;
}
export function initDraftingWorkflow() {
  defaultPaperLayout = clone(g().cadPaperSpace?.layout);
  documents = [{ id: uid(), name: 'Drawing 1', data: capture() }];
  activeId = documents[0].id;
  tabs = document.createElement('nav');
  tabs.id = 'drawingTabs';
  tabs.setAttribute('aria-label', 'Drawings');
  document.querySelector('.app-header')?.after(tabs);
  paintTabs();
  document.getElementById('btnNewDoc')!.onclick = newDocument;
  const controls = document.createElement('div');
  controls.id = 'draftingActions';
  controls.setAttribute('aria-label', 'Drawing actions');
  tabs.after(controls);
  for (const [label, command] of [['Pan', 'PAN'], ['Zoom Window', 'ZW'], ['Copy', 'COPYCLIP'], ['Copy Base', 'COPYBASE'], ['Paste', 'PASTECLIP'], ['Paste Origin', 'PASTEORIG']]) {
    const b = document.createElement('button');
    b.className = 'btn btn-sm';
    b.textContent = label;
    b.title = label;
    b.onclick = () => handleWorkflowCommand(command);
    controls.append(b);
  }
  window.addEventListener('keydown', e => {
    const target = document.activeElement as HTMLElement;
    const editing = target?.matches('input,textarea,select,[contenteditable="true"]');
    if (editing && target.id !== 'cmdInput') return;
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 'c' && (target.id !== 'cmdInput' || !(target as HTMLInputElement).value)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      handleWorkflowCommand(e.shiftKey ? 'COPYBASE' : 'COPYCLIP');
    }
    if (k === 'v' && (target.id !== 'cmdInput' || !(target as HTMLInputElement).value)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      void startPaste(e.shiftKey);
    }
  }, true);
  Object.assign(g(), { drawingWorkspace: { newDocument, switchDocument, serialize: serializeWorkspace, restore: restoreWorkspace }, copySelection, startPaste, handleWorkflowCommand });
}
