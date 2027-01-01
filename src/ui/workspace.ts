/* CAD Studio Workspace Dock Manager
   Separates viewport layout from drafting state; never serializes drawing data.
   All panel preferences remain in the local browser. */

import { createCatalogPanel } from '../catalog/panel';
import { executeCommand } from '../commands';
import { logConsole } from '../ui';

const KEY = 'antigravity-cad-v2-page-workspace';

interface PanelConfig {
  title: string;
  icon: string;
  slot: 'left' | 'right' | 'bottom' | 'float';
  open: boolean;
}

const PANEL_INFO: Record<string, PanelConfig> = {
  tools: { title: 'Tool Sets', icon: '☷', slot: 'left', open: true },
  layers: { title: 'Layers', icon: '▱', slot: 'right', open: true },
  properties: { title: 'Properties', icon: '▤', slot: 'right', open: true },
  drafting: { title: 'Drafting & OSNAP', icon: '⊞', slot: 'right', open: false },
  catalog: { title: 'CAD Library', icon: '▧', slot: 'float', open: false }
};

const WDEFAULT = {
  leftWidth: 216,
  rightWidth: 296,
  bottomHeight: 175,
  consoleHeight: 76,
  consoleOpen: true,
  zen: false,
  iconsOnly: false,
  panels: Object.fromEntries(
    Object.entries(PANEL_INFO).map(([id, o], i) => [
      id,
      {
        slot: o.slot,
        open: o.open,
        order: i,
        weight: 1,
        rect: id === 'catalog' ? { x: 20, y: 10, w: 820, h: 650 } : { x: 230 + i * 24, y: 72 + i * 24, w: 320, h: 360 }
      }
    ])
  )
};

let state = JSON.parse(JSON.stringify(WDEFAULT));
let workspace: HTMLElement | null = null;
let footer: HTMLElement | null = null;
const docks: Record<string, HTMLElement> = {};
const gutters: Record<string, HTMLElement> = {};
let floatLayer: HTMLElement;
let indicator: HTMLElement;
let menu: HTMLElement;
const panels: Record<string, HTMLElement> = {};
let resizeObserver: ResizeObserver | null = null;
let savePending: any = null;
let initialized = false;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const previous = JSON.parse(raw);
    if (!previous || !previous.panels) return;
    for (const field of ['leftWidth', 'rightWidth', 'bottomHeight', 'consoleHeight', 'consoleOpen', 'zen', 'iconsOnly'] as const) {
      if (typeof previous[field] === typeof (WDEFAULT as any)[field]) {
        state[field] = previous[field];
      }
    }
    for (const id of Object.keys(PANEL_INFO)) {
      const p = previous.panels[id];
      if (p && ['left', 'right', 'bottom', 'float'].includes(p.slot)) {
        state.panels[id] = { ...state.panels[id], ...p };
      }
    }
  } catch (e) {
    /* unavailable or corrupt storage => default layout */
  }
}

function persist() {
  clearTimeout(savePending);
  savePending = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {}
  }, 80);
}

function notifyResize() {
  window.dispatchEvent(new Event('resize'));
}

function create<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, html?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (html !== undefined) el.innerHTML = html;
  return el;
}

export function addToolbarLabels(toolbar: HTMLElement) {
  const names: Record<string, string> = {
    select: 'Select',
    line: 'Line',
    polyline: 'Polyline',
    rectangle: 'Rectangle',
    polygon: 'Polygon',
    circle: 'Circle',
    arc: '3-pt Arc',
    ellipse: 'Ellipse',
    spline: 'Spline',
    xline: 'XLine',
    ray: 'Ray',
    point: 'Point',
    hatch: 'Hatch',
    offset: 'Offset',
    move: 'Move',
    copy: 'Copy',
    rotate: 'Rotate',
    mirror: 'Mirror',
    scale: 'Scale',
    stretch: 'Stretch',
    trim: 'Trim',
    extend: 'Extend',
    fillet: 'Fillet',
    chamfer: 'Chamfer',
    array: 'Array',
    break: 'Break',
    join: 'Join',
    lengthen: 'Lengthen',
    matchprop: 'Match Prop',
    align: 'Align',
    explode: 'Explode',
    delete: 'Erase',
    block: 'Make Block',
    insert: 'Insert Block',
    steel: 'Steel Shapes',
    dimlin: 'Linear Dim',
    dimension: 'Aligned Dim',
    dimang: 'Angular Dim',
    dimarc: 'Arc Length',
    dimrad: 'Radius Dim',
    dimdia: 'Diameter Dim',
    dimord: 'Ordinate Dim',
    dimcont: 'Continue Dim',
    dimbase: 'Baseline Dim',
    leader: 'Leader',
    text: 'Text',
    dist: 'Measure Dist',
    area: 'Measure Area',
    list: 'List Info',
    id: 'ID Point',
    divide: 'Divide',
    measure: 'Measure'
  };

  const groupNames = ['Selection', 'Draw', 'Modify', 'Blocks & Steel', 'Annotate', 'Inquiry'];
  toolbar.querySelector('.toolbar-header')?.remove();
  const groups: HTMLDetailsElement[] = [];
  let buttons: HTMLElement[] = [];
  const addGroup = () => {
    if (!buttons.length) return;
    const group = document.createElement('details');
    group.className = 'studio-tool-group';
    group.dataset.toolGroup = groupNames[groups.length] || 'Tools';
    group.open = true;
    const heading = create('summary', 'studio-tool-group-label');
    heading.textContent = group.dataset.toolGroup;
    const body = create('div', 'studio-tool-group-body');
    body.setAttribute('role', 'group');
    body.setAttribute('aria-label', group.dataset.toolGroup + ' tools');
    for (const btn of buttons) {
      const t = btn.dataset.tool || '';
      let label = btn.querySelector<HTMLElement>('.studio-tool-label');
      if (!label) { label = create('span', 'studio-tool-label'); btn.append(label); }
      label.textContent = names[t] || t;
      const hk = btn.querySelector('.hotkey')?.textContent || '';
      btn.setAttribute('aria-label', label.textContent);
      btn.title = label.textContent + (hk ? ` (${hk})` : '');
      btn.dataset.searchText = `${label.textContent} ${t} ${hk}`.toLowerCase();
      body.append(btn);
    }
    group.append(heading, body); groups.push(group); buttons = [];
  };
  for (const child of Array.from(toolbar.children)) {
    if (child.classList.contains('tool-group-divider')) addGroup();
    else if (child.classList.contains('tool-btn')) buttons.push(child as HTMLElement);
  }
  addGroup(); toolbar.replaceChildren(...groups);
}

function makePane(id: string, content: HTMLElement) {
  const p = create('section', 'studio-panel');
  p.dataset.studioId = id;
  p.id = 'studioPane_' + id;
  p.setAttribute('aria-label', PANEL_INFO[id].title);
  const title = create('div', 'studio-panel-title');
  title.innerHTML = `<span class="studio-panel-title-icon">${PANEL_INFO[id].icon}</span><span class="studio-panel-title-label">${PANEL_INFO[id].title}</span><span class="studio-panel-actions"><button type="button" class="studio-icon-btn studio-panel-menu" title="Panel options" aria-label="${id} panel options">⋯</button><button type="button" class="studio-icon-btn studio-panel-close" title="Hide ${PANEL_INFO[id].title}" aria-label="Hide ${id} panel">×</button></span>`;
  const body = create('div', 'studio-panel-body');
  body.append(content);
  p.append(title, body, create('div', 'studio-float-resize'));

  (p.querySelector('.studio-panel-close') as HTMLElement).onclick = () => toggle(id, false);
  (p.querySelector('.studio-panel-menu') as HTMLElement).onclick = (e: MouseEvent) => {
    e.stopPropagation();
    showMenu(id, e.clientX, e.clientY);
  };
  title.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    startPanelDrag(e, id);
  });
  title.addEventListener('dblclick', (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const loc = state.panels[id].slot;
    move(id, loc === 'float' ? (PANEL_INFO[id].slot || 'right') : 'float');
  });
  p.querySelector('.studio-float-resize')!.addEventListener('pointerdown', (e: Event) => {
    const pe = e as PointerEvent;
    if (pe.button !== 0) return;
    pe.stopPropagation();
    startFloatResize(pe, id);
  });
  return p;
}

function ensureDockOrder(dockName: string) {
  const dock = docks[dockName];
  if (!dock) return;
  const entries = Object.keys(panels)
    .filter(id => state.panels[id].open && state.panels[id].slot === dockName)
    .sort((a, b) => state.panels[a].order - state.panels[b].order);
  dock.replaceChildren();
  for (const [i, id] of entries.entries()) {
    if (i) {
      const split = create('div', 'studio-splitter');
      split.setAttribute('role', 'separator');
      split.setAttribute('aria-label', 'Resize adjacent panels');
      const prev = entries[i - 1];
      const next = id;
      split.addEventListener('pointerdown', e => beginInnerResize(e as PointerEvent, dockName, prev, next, split));
      dock.append(split);
    }
    const p = panels[id];
    p.classList.remove('studio-floating');
    p.style.left = '';
    p.style.top = '';
    p.style.width = '';
    p.style.height = '';
    p.style.flexGrow = String(Math.max(0.1, state.panels[id].weight || 1));
    dock.append(p);
  }
  dock.classList.toggle('studio-empty', entries.length === 0);
  if (dockName === 'bottom') {
    dock.style.height = entries.length ? `${clamp(state.bottomHeight, 100, window.innerHeight * 0.45)}px` : '';
  }
}

function arrange() {
  if (!workspace || !footer) return;
  for (const id of Object.keys(panels)) {
    if (!state.panels[id].open) {
      panels[id].remove();
      continue;
    }
    if (state.panels[id].slot === 'float') {
      const p = panels[id];
      const rect = state.panels[id].rect || {};
      const width = clamp(rect.w || 320, 220, Math.max(220, workspace.clientWidth - 20));
      const height = clamp(rect.h || 340, 160, Math.max(160, workspace.clientHeight - 20));
      p.classList.add('studio-floating');
      p.style.flexGrow = '';
      p.style.width = width + 'px';
      p.style.height = height + 'px';
      p.style.left = clamp(rect.x || 20, 0, Math.max(0, workspace.clientWidth - width)) + 'px';
      p.style.top = clamp(rect.y || 20, 0, Math.max(0, workspace.clientHeight - height)) + 'px';
      floatLayer.append(p);
    }
  }
  for (const loc of ['left', 'right', 'bottom']) ensureDockOrder(loc);
  for (const loc of ['left', 'right']) {
    const has = !docks[loc].classList.contains('studio-empty');
    gutters[loc].classList.toggle('studio-empty', !has);
    docks[loc].style.width = has ? `${clamp(state[loc + 'Width'], 165, Math.max(165, workspace.clientWidth - 200))}px` : '';
  }
  footer.classList.toggle('studio-console-collapsed', !state.consoleOpen);
  const cmdHistory = document.getElementById('cmdHistory');
  if (cmdHistory) {
    cmdHistory.style.height = `${clamp(state.consoleHeight, 32, Math.max(40, window.innerHeight * 0.4))}px`;
  }
  workspace.classList.toggle('studio-zen', state.zen);
  panels.tools?.classList.toggle('studio-icons-only', state.iconsOnly);
  const iconsToggle = document.getElementById('studioIconsOnly') as HTMLInputElement | null;
  if (iconsToggle) iconsToggle.checked = state.iconsOnly;
  for (const b of Array.from(document.querySelectorAll<HTMLElement>('.studio-toggle'))) {
    const id = b.dataset.studioPanel!;
    const on = id === 'console' ? state.consoleOpen : state.panels[id]?.open;
    b.classList.toggle('active', Boolean(on));
    b.setAttribute('aria-pressed', String(Boolean(on)));
  }
  document.getElementById('studioZenBtn')?.classList.toggle('active', state.zen);
  document.getElementById('btnToggleCleanScreen')?.classList.toggle('active', state.zen);
  persist();
  requestAnimationFrame(notifyResize);
}

function toggle(id: string, show?: boolean) {
  if (id === 'console') {
    state.consoleOpen = show ?? !state.consoleOpen;
    arrange();
    return;
  }
  if (!state.panels[id]) return;
  state.panels[id].open = show ?? !state.panels[id].open;
  if (state.panels[id].open && state.zen) state.zen = false;
  arrange();
}

function move(id: string, loc: string) {
  if (! workspace || !state.panels[id] || !['left', 'right', 'bottom', 'float'].includes(loc)) return;
  const item = state.panels[id];
  if (loc === 'float' && item.slot !== 'float') {
    const panelRect = panels[id].getBoundingClientRect();
    const ws = workspace.getBoundingClientRect();
    item.rect = {
      x: clamp(panelRect.left - ws.left + 22, 5, Math.max(5, workspace.clientWidth - 245)),
      y: clamp(panelRect.top - ws.top + 18, 5, Math.max(5, workspace.clientHeight - 175)),
      w: Math.min(325, workspace.clientWidth - 20),
      h: Math.min(360, workspace.clientHeight - 20)
    };
  }
  item.slot = loc;
  item.open = true;
  item.order = Math.max(0, ...Object.values(state.panels).filter((x: any) => x.slot === loc).map((x: any) => x.order || 0)) + 1;
  state.zen = false;
  arrange();
}

function beginPointer(e: PointerEvent, act: (ev: PointerEvent, done: boolean) => void, cleanup?: (ev: PointerEvent) => void) {
  e.preventDefault();
  let cleaned = false;
  function onMove(ev: PointerEvent) {
    act(ev, false);
  }
  function onUp(ev: PointerEvent) {
    if (cleaned) return;
    cleaned = true;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    cleanup?.(ev);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  document.body.style.userSelect = 'none';
}

function beginColumnResize(e: PointerEvent, loc: 'left' | 'right') {
  if (e.button !== 0 || !workspace) return;
  const origin = e.clientX;
  const start = state[loc + 'Width'];
  const handle = e.currentTarget as HTMLElement;
  document.body.style.cursor = 'col-resize';
  handle.classList.add('studio-resizing');
  beginPointer(
    e,
    ev => {
      if (!workspace) return;
      const dx = ev.clientX - origin;
      state[loc + 'Width'] = clamp(start + (loc === 'left' ? dx : -dx), 165, Math.min(540, workspace.clientWidth * 0.48));
      docks[loc].style.width = state[loc + 'Width'] + 'px';
      notifyResize();
    },
    () => {
      handle.classList.remove('studio-resizing');
      persist();
    }
  );
}

function beginInnerResize(e: PointerEvent, loc: string, a: string, b: string, handle: HTMLElement) {
  if (e.button !== 0) return;
  const dir = loc === 'bottom' ? 'x' : 'y';
  const pa = panels[a];
  const pb = panels[b];
  const size1 = dir === 'x' ? pa.offsetWidth : pa.offsetHeight;
  const size2 = dir === 'x' ? pb.offsetWidth : pb.offsetHeight;
  const total = size1 + size2;
  const origin = dir === 'x' ? e.clientX : e.clientY;
  const startA = state.panels[a].weight || 1;
  const startB = state.panels[b].weight || 1;
  const sum = startA + startB;
  document.body.style.cursor = dir === 'x' ? 'col-resize' : 'row-resize';
  handle.classList.add('studio-resizing');
  beginPointer(
    e,
    ev => {
      const diff = (dir === 'x' ? ev.clientX : ev.clientY) - origin;
      const v = clamp(size1 + diff, Math.min(90, total * 0.38), total - Math.min(90, total * 0.38));
      state.panels[a].weight = Math.max(0.1, (sum * v) / total);
      state.panels[b].weight = Math.max(0.1, (sum * (1 - v / total)));
      pa.style.flexGrow = String(state.panels[a].weight);
      pb.style.flexGrow = String(state.panels[b].weight);
      notifyResize();
    },
    () => {
      handle.classList.remove('studio-resizing');
      persist();
    }
  );
}

function beginBottomResize(e: PointerEvent) {
  if (e.button !== 0 || docks.bottom.classList.contains('studio-empty')) return;
  const start = state.bottomHeight;
  const origin = e.clientY;
  document.body.style.cursor = 'row-resize';
  beginPointer(
    e,
    ev => {
      state.bottomHeight = clamp(start + origin - ev.clientY, 100, window.innerHeight * 0.45);
      docks.bottom.style.height = state.bottomHeight + 'px';
      notifyResize();
    },
    () => persist()
  );
}

function startConsoleResize(e: PointerEvent) {
  if (e.button !== 0 || !footer) return;
  const start = state.consoleHeight;
  const origin = e.clientY;
  state.consoleOpen = true;
  footer.classList.remove('studio-console-collapsed');
  document.body.style.cursor = 'row-resize';
  beginPointer(
    e,
    ev => {
      state.consoleHeight = clamp(start + origin - ev.clientY, 32, window.innerHeight * 0.4);
      const hist = document.getElementById('cmdHistory');
      if (hist) hist.style.height = state.consoleHeight + 'px';
      notifyResize();
    },
    () => {
      persist();
      arrange();
    }
  );
}

function startFloatResize(e: PointerEvent, id: string) {
  if (!workspace) return;
  const p = panels[id];
  const r = p.getBoundingClientRect();
  const start = { x: e.clientX, y: e.clientY, w: r.width, h: r.height };
  document.body.style.cursor = 'nwse-resize';
  beginPointer(
    e,
    ev => {
      if (!workspace) return;
      const item = state.panels[id];
      item.rect.w = clamp(start.w + ev.clientX - start.x, 220, Math.max(220, workspace.clientWidth - item.rect.x));
      item.rect.h = clamp(start.h + ev.clientY - start.y, 160, Math.max(160, workspace.clientHeight - item.rect.y));
      p.style.width = item.rect.w + 'px';
      p.style.height = item.rect.h + 'px';
      notifyResize();
    },
    () => persist()
  );
}

function dropLocation(ev: PointerEvent) {
  if (!workspace) return 'float';
  const r = workspace.getBoundingClientRect();
  if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return 'float';
  if (ev.clientX < r.left + 85) return 'left';
  if (ev.clientX > r.right - 85) return 'right';
  if (ev.clientY > r.bottom - 85) return 'bottom';
  return 'float';
}

function showIndicator(loc: string) {
  if (!workspace) return;
  indicator.style.display = 'block';
  indicator.style.left = (loc === 'left' ? 0 : loc === 'right' ? workspace.clientWidth * 0.76 : 0) + 'px';
  indicator.style.top = (loc === 'bottom' ? workspace.clientHeight * 0.7 : 0) + 'px';
  indicator.style.width = (loc === 'left' || loc === 'right' ? workspace.clientWidth * 0.24 : workspace.clientWidth) + 'px';
  indicator.style.height = (loc === 'bottom' ? workspace.clientHeight * 0.3 : workspace.clientHeight) + 'px';
  if (loc === 'float') {
    indicator.style.display = 'none';
  }
}

function startPanelDrag(e: PointerEvent, id: string) {
  if (!workspace) return;
  const start = { x: e.clientX, y: e.clientY };
  const panel = panels[id];
  const r = panel.getBoundingClientRect();
  let dragged = false;
  document.body.style.cursor = 'grabbing';
  beginPointer(
    e,
    ev => {
      if (!workspace) return;
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!dragged && Math.hypot(dx, dy) > 6) dragged = true;
      if (!dragged) return;
      const loc = dropLocation(ev);
      showIndicator(loc);
      if (state.panels[id].slot === 'float') {
        const ws = workspace.getBoundingClientRect();
        const rect = state.panels[id].rect;
        rect.x = clamp(r.left - ws.left + dx, 0, Math.max(0, workspace.clientWidth - panel.offsetWidth));
        rect.y = clamp(r.top - ws.top + dy, 0, Math.max(0, workspace.clientHeight - panel.offsetHeight));
        panel.style.left = rect.x + 'px';
        panel.style.top = rect.y + 'px';
      }
    },
    ev => {
      indicator.style.display = 'none';
      if (!dragged || !workspace) return;
      const loc = dropLocation(ev);
      if (loc === 'float') {
        const ws = workspace.getBoundingClientRect();
        const sx = clamp(r.left - ws.left + ev.clientX - start.x, 0, Math.max(0, workspace.clientWidth - 220));
        const sy = clamp(r.top - ws.top + ev.clientY - start.y, 0, Math.max(0, workspace.clientHeight - 160));
        const rec = state.panels[id].rect;
        rec.x = sx;
        rec.y = sy;
        rec.w = clamp(state.panels[id].slot === 'float' ? panel.offsetWidth : Math.max(270, r.width), 220, Math.max(220, workspace.clientWidth - 20));
        rec.h = clamp(state.panels[id].slot === 'float' ? panel.offsetHeight : Math.min(380, Math.max(240, r.height)), 160, Math.max(160, workspace.clientHeight - 20));
      }
      move(id, loc);
    }
  );
}

function showMenu(id: string, x: number, y: number) {
  const lines: Array<[string, string | null]> = [
    ['Dock left', 'left'],
    ['Dock right', 'right'],
    ['Dock bottom', 'bottom'],
    ['Float panel', 'float'],
    ['—', null],
    ['Hide panel', 'hide']
  ];
  menu.replaceChildren();
  for (const [text, loc] of lines) {
    if (loc === null) {
      menu.append(create('div', 'studio-menu-separator'));
      continue;
    }
    const btn = create('button', '', text);
    btn.type = 'button';
    btn.onclick = () => {
      menu.style.display = 'none';
      if (loc === 'hide') toggle(id, false);
      else move(id, loc);
    };
    menu.append(btn);
  }
  menu.style.display = 'block';
  menu.style.left = Math.min(x, window.innerWidth - 165) + 'px';
  menu.style.top = Math.min(y, window.innerHeight - 215) + 'px';
}

function reset() {
  state = clone(WDEFAULT);
  try {
    localStorage.removeItem(KEY);
  } catch (e) {}
  arrange();
}

function applyPreset(which: string) {
  const layouts: Record<string, Record<string, ['left' | 'right' | 'bottom' | 'float', boolean]>> = {
    draft: {
      tools: ['left', true],
      layers: ['right', true],
      properties: ['right', true],
      drafting: ['right', false]
    },
    inspect: {
      tools: ['left', false],
      layers: ['right', true],
      properties: ['right', true],
      drafting: ['bottom', true]
    },
    technical: {
      tools: ['left', true],
      layers: ['right', true],
      properties: ['right', true],
      drafting: ['bottom', true]
    },
    minimal: {
      tools: ['left', false],
      layers: ['right', false],
      properties: ['right', false],
      drafting: ['right', false]
    }
  };
  const preset = layouts[which];
  if (!preset) return;
  for (const [id, [slot, open]] of Object.entries(preset)) {
    state.panels[id].slot = slot;
    state.panels[id].open = open;
  }
  state.zen = false;
  arrange();
}

function focusMode() {
  state.zen = !state.zen;
  if (state.zen) {
    logConsole('CLEAN SCREEN [Ctrl+0] ON: Canvas maximized. Press Ctrl+0 or click Focus to restore.', 'prompt-text');
  } else {
    logConsole('CLEAN SCREEN [Ctrl+0] OFF: Normal layout restored.', 'info');
  }
  arrange();
}

export function initWorkspaceDock() {
  if (initialized) return;
  workspace = document.getElementById('studioWorkspace');
  footer = document.querySelector('.bottom-bar');
  if (!workspace || !footer) return;
  initialized = true;

  loadState();
  const canvas = document.getElementById('canvasContainer');
  const bar = document.getElementById('sidebarRight');
  const toolbar = document.getElementById('mainToolbar');
  if (!canvas || !bar || !toolbar) return;

  bar.classList.remove('collapsed');
  toolbar.classList.remove('collapsed');

  const resizerRight = document.getElementById('resizerRightSidebar');
  const resizerBottom = document.getElementById('resizerBottomBar');
  const btnFloatExpand = document.getElementById('btnFloatingExpandToolbar');
  if (resizerRight) resizerRight.style.display = 'none';
  if (resizerBottom) resizerBottom.style.display = 'none';
  if (btnFloatExpand) btnFloatExpand.style.display = 'none';

  const oldTabs: Record<string, HTMLElement> = {
    layers: document.getElementById('tabLayers')!,
    properties: document.getElementById('tabProperties')!,
    drafting: document.getElementById('tabSettings')!
  };

  const toolContent = create('div', 'studio-toolset');
  toolContent.append(
    create(
      'div',
      'studio-tool-filter',
      '<input id="studioToolSearch" type="search" placeholder="Find command / tool…" aria-label="Search drawing tools" autocomplete="off"><label class="studio-icons-toggle"><input id="studioIconsOnly" type="checkbox"> Icons only</label>'
    ),
    toolbar,
    create('div', 'studio-tool-help', 'Type a command anywhere on the canvas. Drag a title to float or dock.')
  );
  addToolbarLabels(toolbar);
  const iconsOnly = toolContent.querySelector<HTMLInputElement>('#studioIconsOnly')!;
  iconsOnly.checked = state.iconsOnly;
  iconsOnly.onchange = () => { state.iconsOnly = iconsOnly.checked; arrange(); };

  for (const loc of ['left', 'right'] as const) {
    docks[loc] = create('aside', `studio-side-dock studio-${loc}`);
    docks[loc].id = 'studioDock_' + loc;
    gutters[loc] = create('div', 'studio-dock-gutter');
    gutters[loc].setAttribute('role', 'separator');
    gutters[loc].setAttribute('title', 'Drag to resize ' + loc + ' panels');
    gutters[loc].onpointerdown = e => beginColumnResize(e as PointerEvent, loc);
  }

  docks.bottom = create('aside', 'studio-bottom-dock');
  docks.bottom.id = 'studioDock_bottom';
  const bottomGrip = create('div', 'studio-console-resizer');
  bottomGrip.title = 'Drag to resize bottom-docked panels';
  bottomGrip.onpointerdown = e => beginBottomResize(e as PointerEvent);

  floatLayer = create('div', 'studio-float-layer');
  indicator = create('div', 'studio-drop-indicator');
  workspace.insertBefore(docks.left, canvas);
  workspace.insertBefore(gutters.left, canvas);
  workspace.insertBefore(gutters.right, bar);
  workspace.insertBefore(docks.right, bar);
  workspace.insertBefore(floatLayer, bar);
  workspace.append(indicator);
  bar.style.display = 'none';

  const consoleGrip = document.getElementById('studioConsoleGrip');
  if (consoleGrip) {
    footer.insertBefore(docks.bottom, consoleGrip);
    footer.insertBefore(bottomGrip, consoleGrip);
    bottomGrip.classList.add('studio-bottom-grip');
    consoleGrip.onpointerdown = e => startConsoleResize(e as PointerEvent);
    consoleGrip.ondblclick = () => toggle('console');
  }

  for (const [id, content] of Object.entries({ tools: toolContent, ...oldTabs, catalog: createCatalogPanel() })) {
    if (content) panels[id] = makePane(id, content);
  }

  menu = create('div', 'studio-float-menu');
  document.body.append(menu);
  document.addEventListener('pointerdown', e => {
    const t = e.target as HTMLElement;
    if (!menu.contains(t) && !t.closest('.studio-panel-menu')) menu.style.display = 'none';
  });

  for (const b of Array.from(document.querySelectorAll<HTMLElement>('.studio-toggle'))) {
    b.onclick = () => toggle(b.dataset.studioPanel!);
  }

  const zenBtn = document.getElementById('studioZenBtn');
  if (zenBtn) zenBtn.onclick = focusMode;
  const resetBtn = document.getElementById('studioResetBtn');
  if (resetBtn) resetBtn.onclick = reset;
  const draftPresetBtn = document.getElementById('studioDraftPreset');
  if (draftPresetBtn) draftPresetBtn.onclick = () => applyPreset('draft');
  const inspectPresetBtn = document.getElementById('studioInspectPreset');
  if (inspectPresetBtn) inspectPresetBtn.onclick = () => applyPreset('inspect');
  const quickSaveBtn = document.getElementById('studioQuickSave');
  if (quickSaveBtn) quickSaveBtn.onclick = () => document.getElementById('btnSaveJSON')?.click();
  const quickOpenBtn = document.getElementById('studioQuickOpen');
  if (quickOpenBtn) quickOpenBtn.onclick = () => document.getElementById('btnHeaderImport')?.click();

  const layoutHelpBtn = document.getElementById('studioLayoutHelp');
  if (layoutHelpBtn) {
    layoutHelpBtn.onclick = () =>
      alert(
        'CAD workspace panels:\n• Click a panel toggle above to show or hide it.\n• Drag the inner edge of a left/right dock to resize.\n• Drag between panels to split their height.\n• Drag a panel heading to an edge to dock it, or into the drawing to float.\n• Drag the corner of floating panels to resize.\n• Click ⋯ on a panel for explicit positioning.\n• Double-click a title to float/dock.\n• Drag the command history handle to resize.\n• Ctrl+0: focus canvas; Ctrl+1/2/3/4: toggle panels; Ctrl+`: toggle console.\n• Reset Layout restores defaults.'
      );
  }

  const headerButton = document.getElementById('btnHeaderTogglePanels');
  const panelMenu = document.getElementById('studioPanelMenu');
  if (headerButton && panelMenu) {
    headerButton.title = 'Manage dockable workspace panels';
    headerButton.addEventListener(
      'click',
      e => {
        e.preventDefault();
        e.stopImmediatePropagation();
        panelMenu.hidden = !panelMenu.hidden;
      },
      true
    );
  }

  const clean = document.getElementById('btnToggleCleanScreen');
  if (clean) {
    clean.addEventListener(
      'click',
      e => {
        e.preventDefault();
        e.stopImmediatePropagation();
        focusMode();
      },
      true
    );
  }

  document.querySelectorAll<HTMLElement>('#studioPanelMenu button[data-layout-action]').forEach(btn => {
    btn.onclick = () => {
      const act = btn.dataset.layoutAction!;
      if (act === 'reset') reset();
      else if (act === 'focus') focusMode();
      else if (act.startsWith('preset:')) applyPreset(act.split(':')[1]);
      if (panelMenu) panelMenu.hidden = true;
    };
  });

  document.querySelectorAll<HTMLElement>('#studioPanelMenu button[data-studio-panel]').forEach(btn => {
    btn.onclick = () => {
      toggle(btn.dataset.studioPanel!);
      if (panelMenu) panelMenu.hidden = true;
    };
  });

  document.addEventListener('pointerdown', e => {
    const t = e.target as HTMLElement;
    if (panelMenu && !panelMenu.contains(t) && !t.closest('#btnHeaderTogglePanels')) {
      panelMenu.hidden = true;
    }
  });

  const searchInput = panels.tools?.querySelector<HTMLInputElement>('#studioToolSearch');
  if (searchInput) {
    searchInput.oninput = () => {
      const q = searchInput.value.trim().toLowerCase();
      for (const group of Array.from(toolbar.querySelectorAll<HTMLDetailsElement>('.studio-tool-group'))) {
        let matches = 0;
        for (const button of Array.from(group.querySelectorAll<HTMLElement>('.tool-btn'))) {
          const match = !q || (button.dataset.searchText || '').includes(q);
          button.style.display = match ? '' : 'none'; if (match) matches++;
        }
        group.hidden = matches === 0;
        if (q) {
          if (group.dataset.searchOpen === undefined) group.dataset.searchOpen = String(group.open);
          group.open = matches > 0;
        } else if (group.dataset.searchOpen !== undefined) {
          group.open = group.dataset.searchOpen === 'true'; delete group.dataset.searchOpen;
        }
      }
    };
  }

  window.addEventListener(
    'keydown',
    e => {
      if (!e.ctrlKey && !e.metaKey) return;
      if (e.altKey || e.shiftKey) return;
      const key =
        e.key === '`'
          ? 'console'
          : ({ '0': 'zen', '1': 'tools', '2': 'layers', '3': 'properties', '4': 'drafting' } as Record<string, string>)[e.key];
      if (!key) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (key === 'zen') focusMode();
      else toggle(key);
    },
    true
  );

  (window as any).studioRevealPanel = (id: string) => {
    if (state.panels[id] && !state.panels[id].open) toggle(id, true);
  };

  window.addEventListener('resize', () => {
    if (!workspace) return;
    for (const id of Object.keys(panels)) {
      if (state.panels[id].slot === 'float' && state.panels[id].open) {
        const p = panels[id];
        if (p.offsetLeft + p.offsetWidth > workspace.clientWidth) {
          p.style.left = Math.max(0, workspace.clientWidth - p.offsetWidth) + 'px';
        }
        if (p.offsetTop + p.offsetHeight > workspace.clientHeight) {
          p.style.top = Math.max(0, workspace.clientHeight - p.offsetHeight) + 'px';
        }
      }
    }
  });

  try {
    resizeObserver = new ResizeObserver(() => {
      const canvasEl = document.getElementById('cadCanvas') as HTMLCanvasElement | null;
      if ((canvasEl && canvasEl.width !== canvas.clientWidth) || (canvasEl && canvasEl.height !== canvas.clientHeight)) {
        notifyResize();
      }
    });
    resizeObserver.observe(canvas);
  } catch (e) {}

  // AutoComplete lists implemented commands only; it does not intercept coordinate entry.
  const commands: Array<[string, string]> = [
    ['LINE', 'L'],
    ['PLINE', 'PL'],
    ['RECTANGLE', 'REC'],
    ['CIRCLE', 'C'],
    ['ARC', 'A'],
    ['HATCH', 'H'],
    ['OFFSET', 'O'],
    ['MOVE', 'M'],
    ['COPY', 'CO'],
    ['ROTATE', 'RO'],
    ['MIRROR', 'MI'],
    ['SCALE', 'SC'],
    ['STRETCH', 'S'],
    ['TRIM', 'TR'],
    ['EXTEND', 'EX'],
    ['FILLET', 'F'],
    ['CHAMFER', 'CHA'],
    ['ARRAY', 'AR'],
    ['BREAK', 'BR'],
    ['JOIN', 'J'],
    ['LENGTHEN', 'LEN'],
    ['MATCHPROP', 'MA'],
    ['ALIGN', 'AL'],
    ['EXPLODE', 'X'],
    ['ERASE', 'E'],
    ['BLOCK', 'B'],
    ['INSERT', 'I'],
    ['STEEL', 'STL'],
    ['UNITS', 'UNITS'],
    ['OSNAP', 'DS'],
    ['OTRACK', 'F11'],
    ['DIMALIGNED', 'DAL'],
    ['DIMLINEAR', 'DLI'],
    ['DIMRAD', 'DRA'],
    ['DIMDIA', 'DDI'],
    ['LEADER', 'LD'],
    ['DIMSTYLE', 'D'],
    ['TEXT', 'T'],
    ['ZOOM', 'Z'],
    ['UNDO', 'U'],
    ['REDO', 'REDO'],
    ['IMPORT', 'OPEN'],
    ['DXF', 'DXF'],
    ['SVG', 'SVG'],
    ['PNG', 'PNG'],
    ['PANELS', 'PANELS'],
    ['LAYERS', 'LA'],
    ['PROPERTIES', 'PROPS']
  ];

  const input = document.getElementById('cmdInput') as HTMLInputElement | null;
  const suggest = document.getElementById('studioCommandSuggest');
  let candidates: Array<[string, string]> = [];
  let highlight = 0;

  function drawSuggestions() {
    if (!suggest || !input) return;
    suggest.replaceChildren();
    for (const [i, [name, alias]] of candidates.entries()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.classList.toggle('highlighted', i === highlight);
      btn.innerHTML = `<strong>${name}</strong><code>${alias}</code>`;
      btn.onmousedown = e => e.preventDefault();
      btn.onclick = () => {
        input.value = name;
        suggest.style.display = 'none';
        input.focus();
      };
      suggest.append(btn);
    }
    suggest.style.display = 'block';
  }

  function refreshSuggestions() {
    if (!input || !suggest) return;
    const q = input.value.trim().toUpperCase();
    candidates =
      q && !/[\s,@<>\d#]/.test(q)
        ? commands.filter(([name, alias]) => name.startsWith(q) || alias.startsWith(q)).slice(0, 9)
        : [];
    if (!candidates.length) {
      suggest.style.display = 'none';
      return;
    }
    highlight = 0;
    drawSuggestions();
  }

  if (input && suggest) {
    input.addEventListener('input', refreshSuggestions);
    input.addEventListener('blur', () => {
      setTimeout(() => (suggest.style.display = 'none'), 120);
    });
    window.addEventListener(
      'keydown',
      e => {
        if (document.activeElement !== input || suggest.style.display === 'none') return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          highlight = (highlight + (e.key === 'ArrowDown' ? 1 : -1) + candidates.length) % candidates.length;
          drawSuggestions();
        } else if (e.key === 'Tab') {
          e.preventDefault();
          e.stopPropagation();
          input.value = candidates[highlight][0];
          suggest.style.display = 'none';
        }
      },
      true
    );
  }

  // Command palette: Ctrl+K searches commands and UI actions; click or Enter executes.
  const palette = document.getElementById('studioCommandPalette');
  const search = document.getElementById('studioPaletteSearch') as HTMLInputElement | null;
  const results = document.getElementById('studioPaletteResults');
  const actions = [
    ...commands.map(([label, alias]) => ({
      label,
      alias,
      action: () => {
        if (input) {
          input.value = '';
          input.blur();
        }
        executeCommand(label);
      }
    })),
    ...Object.keys(PANEL_INFO).map(id => ({
      label: 'Show ' + PANEL_INFO[id].title,
      alias: 'PANEL',
      action: () => toggle(id, true)
    })),
    { label: 'Reset workspace layout', alias: 'LAYOUT', action: reset },
    { label: 'Focus canvas', alias: 'FOCUS', action: focusMode },
    { label: 'Drafting workspace', alias: 'PRESET', action: () => applyPreset('draft') },
    { label: 'Inspection workspace', alias: 'PRESET', action: () => applyPreset('inspect') },
    { label: 'Technical workspace', alias: 'PRESET', action: () => applyPreset('technical') },
    { label: 'Zoom to drawing', alias: 'ZOOM', action: () => document.getElementById('btnZoomFit')?.click() }
  ];

  let paletteMatches: typeof actions = [];
  let paletteIndex = 0;

  function closePalette() {
    if (!palette || !search) return;
    palette.hidden = true;
    search.blur();
  }

  function paintPalette() {
    if (!search || !results) return;
    const q = search.value.trim().toLowerCase();
    paletteMatches = actions.filter(c => (c.label + ' ' + c.alias).toLowerCase().includes(q)).slice(0, 12);
    paletteIndex = 0;
    results.replaceChildren();
    for (const [index, c] of paletteMatches.entries()) {
      const b = create('button', 'studio-palette-item');
      b.type = 'button';
      const primary = create('strong');
      primary.textContent = c.label;
      const meta = create('small');
      meta.textContent = c.alias;
      b.append(primary, meta);
      b.onclick = () => {
        closePalette();
        c.action();
      };
      b.addEventListener('mouseenter', () => {
        paletteIndex = index;
        results.querySelectorAll('button').forEach((btn, j) => btn.classList.toggle('highlighted', j === index));
      });
      b.classList.toggle('highlighted', index === paletteIndex);
      results.append(b);
    }
  }

  function openPalette() {
    if (!palette || !search) return;
    palette.hidden = false;
    search.value = '';
    paintPalette();
    search.focus();
  }

  const paletteBtn = document.getElementById('studioPaletteButton');
  if (paletteBtn && palette) {
    paletteBtn.onclick = () => {
      if (palette.hidden) openPalette();
      else closePalette();
    };
  }

  if (palette && search && results) {
    search.oninput = paintPalette;
    const shade = palette.querySelector('.studio-palette-shade') as HTMLElement | null;
    if (shade) shade.onclick = closePalette;

    window.addEventListener(
      'keydown',
      e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (palette.hidden) openPalette();
          else closePalette();
          return;
        }
        if (palette.hidden) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          closePalette();
          return;
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopImmediatePropagation();
          paletteIndex = (paletteIndex + (e.key === 'ArrowDown' ? 1 : -1) + paletteMatches.length) % Math.max(1, paletteMatches.length);
          results.querySelectorAll('button').forEach((b, j) => b.classList.toggle('highlighted', j === paletteIndex));
          return;
        }
        if (e.key === 'Enter' && paletteMatches.length) {
          e.preventDefault();
          e.stopImmediatePropagation();
          const pick = paletteMatches[paletteIndex];
          closePalette();
          pick.action();
          return;
        }
      },
      true
    );
  }

  window.addEventListener(
    'keydown',
    e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopImmediatePropagation();
        document.getElementById('btnSaveJSON')?.click();
      } else if (e.key.toLowerCase() === 'o') {
        e.preventDefault();
        e.stopImmediatePropagation();
        document.getElementById('btnHeaderImport')?.click();
      }
    },
    true
  );

  (window as any).studioWorkspace = {
    getState: () => clone(state),
    toggle,
    move,
    reset,
    applyPreset,
    focusMode
  };

  arrange();
}
