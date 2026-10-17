// --- Application State Management ---
import { Layer, CadEntity, CadSettings, Viewport, SnapPoint, GripPoint } from './types';

export function uid(): string {
  return Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
}

export interface HistoryItem {
  name: string;
  data: string;
}

export const initialLayers: Layer[] = [
  { id: 'layer_0', name: '0', color: '#ffffff', lineWidth: 0.25, lineType: 'continuous', visible: true, frozen: false, locked: false },
  { id: 'layer_outline', name: 'Outline', color: '#00e5ff', lineWidth: 0.50, lineType: 'continuous', visible: true, frozen: false, locked: false },
  { id: 'layer_center', name: 'Centerlines', color: '#ef4444', lineWidth: 0.18, lineType: 'center', visible: true, frozen: false, locked: false },
  { id: 'layer_hidden', name: 'Hidden', color: '#f59e0b', lineWidth: 0.18, lineType: 'dashed', visible: true, frozen: false, locked: false },
  { id: 'layer_dims', name: 'Dimensions', color: '#22c55e', lineWidth: 0.20, lineType: 'continuous', visible: true, frozen: false, locked: false },
  { id: 'layer_annotations', name: 'Annotations', color: '#c084fc', lineWidth: 0.25, lineType: 'continuous', visible: true, frozen: false, locked: false }
];

export const initialBlocks: Record<string, any> = {
  'DOOR_36': {
    name: 'DOOR_36',
    desc: '36" Standard Interior Door with 90° Swing Arc',
    basePoint: { x: 0, y: 0 },
    entities: [
      { type: 'line', x1: 0, y1: 0, x2: 2, y2: 4, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 },
      { type: 'line', x1: 36, y1: 0, x2: 38, y2: 4, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 },
      { type: 'line', x1: 2, y1: 2, x2: 2, y2: 38, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.50 },
      { type: 'arc', cx: 2, cy: 2, r: 36, startAngle: 0, endAngle: Math.PI / 2, ccw: true, layer: 'layer_outline', lineType: 'dashed', lineWidth: 0.25 }
    ]
  },
  'WINDOW_48': {
    name: 'WINDOW_48',
    desc: '48" Exterior Double-Pane Window with Frame & Mullion',
    basePoint: { x: 24, y: 3 },
    entities: [
      { type: 'rectangle', x: 0, y: 0, width: 48, height: 6, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.50 },
      { type: 'line', x1: 2, y1: 2, x2: 46, y2: 2, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.25 },
      { type: 'line', x1: 2, y1: 4, x2: 46, y2: 4, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.25 },
      { type: 'line', x1: 24, y1: 0, x2: 24, y2: 6, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 }
    ]
  },
  'HEX_BOLT_M12': {
    name: 'HEX_BOLT_M12',
    desc: 'M12 Precision Hex Bolt with Shank & Thread Centerline',
    basePoint: { x: 0, y: 0 },
    entities: [
      { type: 'polyline', closed: true, points: [
        { x: -5, y: -9 }, { x: 5, y: -9 }, { x: 10, y: 0 }, { x: 5, y: 9 }, { x: -5, y: 9 }, { x: -10, y: 0 }
      ], layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.50 },
      { type: 'line', x1: 0, y1: -6, x2: 35, y2: -6, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 },
      { type: 'line', x1: 0, y1: 6, x2: 35, y2: 6, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 },
      { type: 'line', x1: 35, y1: -6, x2: 35, y2: 6, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 },
      { type: 'line', x1: 15, y1: -5, x2: 35, y2: -5, layer: 'layer_hidden', lineType: 'dashed', lineWidth: 0.18 },
      { type: 'line', x1: 15, y1: 5, x2: 35, y2: 5, layer: 'layer_hidden', lineType: 'dashed', lineWidth: 0.18 },
      { type: 'line', x1: -14, y1: 0, x2: 42, y2: 0, layer: 'layer_center', lineType: 'center', lineWidth: 0.18 }
    ]
  },
  'NORTH_ARROW': {
    name: 'NORTH_ARROW',
    desc: 'Architectural / Civil North Compass Indicator',
    basePoint: { x: 0, y: 0 },
    entities: [
      { type: 'circle', cx: 0, cy: 0, r: 18, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 },
      { type: 'polyline', closed: true, points: [
        { x: -5, y: 0 }, { x: 0, y: 24 }, { x: 5, y: 0 }
      ], layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.50 },
      { type: 'line', x1: -18, y1: 0, x2: 18, y2: 0, layer: 'layer_center', lineType: 'continuous', lineWidth: 0.20 },
      { type: 'line', x1: 0, y1: -18, x2: 0, y2: 0, layer: 'layer_center', lineType: 'continuous', lineWidth: 0.20 },
      { type: 'text', x: -4, y: 28, text: 'N', height: 9, rotation: 0, layer: 'layer_annotations' }
    ]
  },
  'FLANGE_MOUNT': {
    name: 'FLANGE_MOUNT',
    desc: '4-Bolt Circular Mounting Flange Bracket',
    basePoint: { x: 0, y: 0 },
    entities: [
      { type: 'circle', cx: 0, cy: 0, r: 40, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.50 },
      { type: 'circle', cx: 0, cy: 0, r: 18, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.50 },
      { type: 'circle', cx: 0, cy: 0, r: 28, layer: 'layer_center', lineType: 'center', lineWidth: 0.18 },
      { type: 'circle', cx: 28, cy: 0, r: 4, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 },
      { type: 'circle', cx: -28, cy: 0, r: 4, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 },
      { type: 'circle', cx: 0, cy: 28, r: 4, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 },
      { type: 'circle', cx: 0, cy: -28, r: 4, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 }
    ]
  },
  'TITLE_BLOCK': {
    name: 'TITLE_BLOCK',
    desc: 'Engineering Title Block & Drawing Border',
    basePoint: { x: 0, y: 0 },
    entities: [
      { type: 'rectangle', x: 0, y: 0, width: 280, height: 190, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.70 },
      { type: 'rectangle', x: 170, y: 0, width: 110, height: 45, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.50 },
      { type: 'line', x1: 170, y1: 22, x2: 280, y2: 22, layer: 'layer_outline', lineType: 'continuous', lineWidth: 0.35 },
      { type: 'text', x: 174, y: 32, text: 'CAD STUDIO PROJECT', height: 6, rotation: 0, layer: 'layer_annotations' },
      { type: 'text', x: 174, y: 10, text: 'DWG NO: AGY-2026-01 | SCALE: 1:1', height: 4, rotation: 0, layer: 'layer_annotations' }
    ]
  }
};

export const cad: any = {
  canvas: null as HTMLCanvasElement | null,
  ctx: null as CanvasRenderingContext2D | null,
  theme: 'dark',
  tool: 'select',
  toolPhase: 'IDLE',
  subToolData: null,
  activeLayerId: 'layer_outline',
  activeLineType: 'ByLayer',
  activeLineTypeScale: 1.0,
  selectedIds: new Set<string>(),
  hotGrip: null as GripPoint | null,
  hotGripStartPos: null as { x: number; y: number } | null,
  hotGripMouseDown: null as { x: number; y: number } | null,
  hotGripEntitySnapshot: null,
  gripDragMode: false,
  hoveredGrip: null as GripPoint | null,
  entities: [] as CadEntity[],
  layers: [...initialLayers],
  blocks: { ...initialBlocks },
  hatchSettings: {
    pattern: 'ANSI31',
    scale: 8,
    angle: 45,
    opacity: 0.65
  },
  viewport: {
    x: 0,
    y: 0,
    zoom: 1
  } as Viewport,
  mouse: {
    screenX: 0,
    screenY: 0,
    worldX: 0,
    worldY: 0,
    downScreenX: 0,
    downScreenY: 0,
    downWorldX: 0,
    downWorldY: 0,
    isDown: false,
    isPanning: false,
    isBoxSelecting: false,
    boxSelectionAnchored: false,
    selectionStart: null as { x: number; y: number } | null,
    isDraggingEntities: false,
    dragStartWorld: null as { x: number; y: number } | null,
    dragStartScreen: null as { x: number; y: number } | null,
    dragHasMoved: false,
    dragEntitySnapshots: null as CadEntity[] | null
  },
  commandStep: 0,
  commandData: {} as Record<string, any>,
  lastPoint: null as { x: number; y: number } | null,
  history: [] as HistoryItem[],
  redoStack: [] as string[],
  activeSnap: null as SnapPoint | null,
  activeTrackingSnap: null as SnapPoint | null,
  trackedPoints: [] as any[],
  snapOverride: null as string | null,
  stagedHatchIds: [] as string[],
  settings: {
    grid: true,
    snap: false,
    ortho: false,
    polar: false,
    polarAngle: 45,
    osnap: true,
    otrack: true,
    showLineweights: true,
    ltscale: 1.0,
    pdmode: 34,
    pdsize: 5,
    majorGridSize: 50,
    minorGridSize: 10,
    snapDist: 10,
    units: 'mm',
    unitFormat: 'decimal',
    dimUnit: 'byDrawing',
    dimScale: 1.0,
    dimSuffix: '',
    dimPrecision: 2,
    dimPrintUnit: 'as_drawn',
    dimTextSize: 12,
    arrowSize: 8,
    dimStyle: {
      name: 'STANDARD',
      arrowStyle: 'closedFilled',
      arrowSize: 8,
      leaderArrowStyle: 'closedFilled',
      leaderArrowSize: 8,
      textHeight: 11,
      textOffset: 4,
      leaderLandingLength: 12,
      extLineOvershoot: 3,
      extLineOffset: 2,
      dimUnit: 'byDrawing',
      precision: 2,
      prefix: '',
      suffix: ''
    },
    snaps: {
      endpoint: true,
      midpoint: true,
      center: true,
      geometric_center: true,
      quadrant: true,
      intersection: true,
      perpendicular: false,
      tangent: false,
      nearest: true,
      node: true
    }
  } as CadSettings
};

export function getLayer(layerId: string): Layer {
  if (Array.isArray(cad.layers)) {
    const found = cad.layers.find((l: Layer) => l && l.id === layerId);
    if (found) return found;
    if ((cad.layers as any)[layerId]) return (cad.layers as any)[layerId];
    return cad.layers[0];
  }
  return (cad.layers as any)?.[layerId] || Object.values(cad.layers || {})[0];
}

export function isEntityEditable(entity: CadEntity | null | undefined): boolean {
  if (!entity) return false;
  const layer = getLayer(entity.layer);
  if (!layer) return true;
  return layer.visible !== false && !layer.frozen && !layer.locked;
}

export function recordState(actionName: string = 'Action'): void {
  const snapshot = JSON.stringify({
    entities: cad.entities,
    layers: cad.layers,
    blocks: cad.blocks, settings: cad.settings, viewport: cad.viewport
  });
  cad.history.push({ name: actionName, data: snapshot });
  cad.redoStack = [];
  if (cad.history.length > 50) cad.history.shift();
  if (typeof (window as any).updateHistoryUI === 'function') {
    (window as any).updateHistoryUI();
  }
  if ((window as any).cadAutosave && typeof (window as any).cadAutosave.changed === 'function') {
    (window as any).cadAutosave.changed();
  }
}

export function undo(): void {
  if (cad.history.length === 0) {
    if (typeof (window as any).logConsole === 'function') (window as any).logConsole('Nothing to undo.');
    return;
  }
  const current = JSON.stringify({
    entities: cad.entities,
    layers: cad.layers,
    blocks: cad.blocks, settings: cad.settings, viewport: cad.viewport
  });
  cad.redoStack.push(current);
  const prev = cad.history.pop()!;
  const state = JSON.parse(prev.data);
  cad.entities = state.entities;
  cad.layers = state.layers;
  if (state.blocks) cad.blocks = state.blocks;
  if (state.settings) cad.settings = state.settings;
  if (state.viewport) cad.viewport = state.viewport;
  (window as any).updateStatusBarUnits?.();
  (window as any).cadAutosave?.changed();
  cad.selectedIds.clear();
  if (typeof (window as any).updateLayersUI === 'function') (window as any).updateLayersUI();
  if (typeof (window as any).updateSelectionUI === 'function') (window as any).updateSelectionUI();
  if (typeof (window as any).requestRedraw === 'function') (window as any).requestRedraw();
  if (typeof (window as any).logConsole === 'function') (window as any).logConsole(`Undo: ${prev.name}`, 'info');
}

export function redo(): void {
  if (cad.redoStack.length === 0) {
    if (typeof (window as any).logConsole === 'function') (window as any).logConsole('Nothing to redo.');
    return;
  }
  const current = JSON.stringify({
    entities: cad.entities,
    layers: cad.layers,
    blocks: cad.blocks, settings: cad.settings, viewport: cad.viewport
  });
  cad.history.push({ name: 'State', data: current });
  const nextData = cad.redoStack.pop()!;
  const state = JSON.parse(nextData);
  cad.entities = state.entities;
  cad.layers = state.layers;
  if (state.blocks) cad.blocks = state.blocks;
  if (state.settings) cad.settings = state.settings;
  if (state.viewport) cad.viewport = state.viewport;
  (window as any).updateStatusBarUnits?.();
  (window as any).cadAutosave?.changed();
  cad.selectedIds.clear();
  if (typeof (window as any).updateLayersUI === 'function') (window as any).updateLayersUI();
  if (typeof (window as any).updateSelectionUI === 'function') (window as any).updateSelectionUI();
  if (typeof (window as any).requestRedraw === 'function') (window as any).requestRedraw();
  if (typeof (window as any).logConsole === 'function') (window as any).logConsole('Redo applied.', 'info');
}

let redrawHandler: (() => void) | null = null;

export function setRedrawHandler(handler: () => void): void {
  redrawHandler = handler;
}

export function requestRedraw(): void {
  if (redrawHandler) {
    redrawHandler();
  } else if (typeof window !== 'undefined' && typeof (window as any).requestRedraw === 'function') {
    (window as any).requestRedraw();
  }
}

// Expose globals for backward compatibility and test driving
if (typeof window !== 'undefined') {
  (window as any).cad = cad;
  (window as any).uid = uid;
  (window as any).getLayer = getLayer;
  (window as any).isEntityEditable = isEntityEditable;
  (window as any).recordState = recordState;
  (window as any).undo = undo;
  (window as any).redo = redo;
  (window as any).requestRedraw = requestRedraw;
}
