// Global DOM and CAD studio declarations
interface HTMLElement {
  value?: any;
  checked?: any;
  disabled?: any;
  width?: any;
  height?: any;
  getContext?: any;
}

interface Element {
  value?: any;
  checked?: any;
  dataset?: any;
  onclick?: any;
  blur?: any;
}

interface EventTarget {
  closest?: (selector: string) => Element | null;
  value?: any;
  files?: any;
}

declare const cad: any;
declare function requestRedraw(): void;
declare function cancelCurrentTool(): void;
declare function updateToolbarActiveState(): void;
declare function formatDimensionValue(val: number, isAngular?: boolean): string;
declare function generateSteelProfileEntities(category: string, shapeKey: string, scale?: number, layerId?: string): any[];
declare function updateLayersUI(): void;
declare function updateSelectionUI(autoSwitchTab?: boolean): void;
declare function logConsole(msg: string, type?: string): void;
declare function setPromptText(text: string, actions?: any[]): void;
declare function clearPromptActions(): void;
declare function openUnitsModal(): void;
declare function convertDrawingUnits(unit: string, updateObjects?: boolean): void;
declare function updateStatusBarUnits(): void;
declare function openDimStyleModal(): void;
declare function applyDimStyleSettings(): void;
declare function openSteelLibraryModal(): void;
declare function loadSample(sampleName: string): void;
declare function zoomExtents(): void;
declare function resizeCanvas(): void;
declare function entityCrossesBox(e: any, x1: number, y1: number, x2: number, y2: number): boolean;
declare function restoreCreateBlockModal(): void;
declare function cancelGripStretch(): void;
declare function updateDynamicInputHud(): void;
declare function applyHatchToSelection(): void;
declare function closeExportPNGModal(): void;
declare function executePNGDownload(scale?: number, bg?: string): void;
declare function closeCreateBlockModal(): void;
declare function confirmCreateBlock(): void;
declare function startPickBlockBasePoint(): void;
declare function startSelectBlockObjects(): void;
declare function closeInsertBlockModal(): void;
declare function confirmInsertBlock(): void;
declare function closeSteelLibraryModal(): void;
declare function confirmInsertSteel(): void;
declare function renderSteelProfileList(): void;
declare function closeUnitsModal(): void;
declare function applyUnitsSettings(): void;
declare function closeDimStyleModal(): void;
