/**
 * Phase 4 — Paper Space Layout Tabs & Interactive Plotting UI
 * Adds Model + Layout1 tabs, paper size selector (A4–A0, ANSI A–E, Arch A–E),
 * multi-viewport scale controls (1:1, 1:10, 1:50, 1:100, custom), title block toggle,
 * and true-scale PDF / SVG / PNG plot export.
 */

import {
  PAPER_SIZES,
  PaperLayout,
  pageDimensions,
  viewportDefaults,
  layoutSVG,
  layoutPDF
} from '../io/paperspace';

const download = (blob: Blob, name: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
};

export function installLayoutTabs(cad: any) {
  const container = document.getElementById('canvasContainer');
  if (!container || document.getElementById('cadLayoutTabs')) return;

  const layout: PaperLayout = {
    name: 'Layout1',
    paper: 'A4',
    landscape: true,
    titleBlock: true,
    viewports: [viewportDefaults(297, 210)]
  };
  cad.paperLayout = layout;
  cad.activeSpace = 'MODEL';

  const tabs = document.createElement('div');
  tabs.id = 'cadLayoutTabs';
  tabs.className = 'cad-layout-tabs';
  tabs.innerHTML =
    '<button id="cadModelTab" class="active" type="button" data-space="MODEL">Model</button>' +
    '<button id="cadLayout1Tab" type="button" data-space="LAYOUT1">Layout1</button>' +
    '<span class="cad-layout-hint">Paper Space / True-Scale Plot</span>';
  container.append(tabs);

  const overlay = document.createElement('section');
  overlay.className = 'cad-layout-overlay';
  overlay.id = 'cadLayoutOverlay';
  overlay.hidden = true;
  overlay.innerHTML =
    `<div class="cad-layout-controls">` +
    `<label>Paper <select id="cadPaperSize"></select></label>` +
    `<label>Orientation <select id="cadPaperOrientation"><option value="portrait">Portrait</option><option value="landscape" selected>Landscape</option></select></label>` +
    `<label>Viewport <select id="cadViewportSelect"></select></label>` +
    `<label>Scale <select id="cadViewportScale"><option value="1" selected>1:1</option><option value="10">1:10</option><option value="50">1:50</option><option value="100">1:100</option><option value="custom">Custom</option></select></label>` +
    `<label>Custom 1:<input id="cadCustomScale" type="number" value="1" min="0.001" step="any" style="width:64px"></label>` +
    `<button id="cadAddViewport" class="btn btn-sm" type="button">+ Viewport</button>` +
    `<button id="cadRemoveViewport" class="btn btn-sm" type="button">− Viewport</button>` +
    `<label>Center X <input id="cadVpCenterX" type="number" value="0" step="any" style="width:62px"></label>` +
    `<label>Y <input id="cadVpCenterY" type="number" value="0" step="any" style="width:62px"></label>` +
    `<label><input id="cadTitleBlockCheck" type="checkbox" checked> Title block</label>` +
    `<button id="cadRefreshLayout" class="btn btn-sm" type="button">Refresh</button>` +
    `<button id="cadDownloadSVG" class="btn btn-sm" type="button">Plot SVG</button>` +
    `<button id="cadDownloadPDF" class="btn btn-sm btn-primary" type="button">Plot PDF</button>` +
    `<button id="cadDownloadPlotPNG" class="btn btn-sm" type="button">Plot PNG</button>` +
    `<label>DPI <select id="cadPlotDPI"><option value="150">150</option><option value="300" selected>300</option><option value="600">600</option></select></label>` +
    `</div>` +
    `<div class="cad-paper-scroll"><div id="cadPaperPreview"></div></div>`;
  container.append(overlay);

  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const paperSelect = $<HTMLSelectElement>('cadPaperSize');
  for (const name of Object.keys(PAPER_SIZES)) {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = `${name} (${PAPER_SIZES[name][0]}×${PAPER_SIZES[name][1]} mm)`;
    paperSelect.append(option);
  }

  const selected = () => layout.viewports[Number($<HTMLSelectElement>('cadViewportSelect').value) || 0];

  function vpOptions() {
    const input = $<HTMLSelectElement>('cadViewportSelect');
    const index = Number(input.value) || 0;
    input.replaceChildren();
    layout.viewports.forEach((vp, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = `Viewport ${i + 1} (1:${vp.scale})`;
      input.append(opt);
    });
    input.value = String(Math.min(index, layout.viewports.length - 1));
    updateVpFields();
  }

  function updateVpFields() {
    const v = selected();
    if (!v) return;
    $<HTMLSelectElement>('cadViewportScale').value = [1, 10, 50, 100].includes(v.scale)
      ? String(v.scale)
      : 'custom';
    $<HTMLInputElement>('cadCustomScale').value = String(v.scale);
    $<HTMLInputElement>('cadVpCenterX').value = String(v.centerX);
    $<HTMLInputElement>('cadVpCenterY').value = String(v.centerY);
  }

  function draw() {
    if (overlay.hidden) return;
    const s = layoutSVG(cad, layout);
    $('cadPaperPreview').innerHTML = s;
    const [w, h] = pageDimensions(layout.paper, layout.landscape);
    const ratio = Math.min(720 / w, 860 / h);
    const svg = $('cadPaperPreview').querySelector('svg');
    if (svg) {
      svg.style.width = `${Math.floor(w * ratio)}px`;
      svg.style.height = 'auto';
    }
  }

  function changePage() {
    layout.paper = paperSelect.value;
    layout.landscape = $<HTMLSelectElement>('cadPaperOrientation').value === 'landscape';
    const [w, h] = pageDimensions(layout.paper, layout.landscape);
    const prevScale = layout.viewports[0]?.scale || 1;
    layout.viewports = [viewportDefaults(w, h)];
    layout.viewports[0].scale = prevScale;
    vpOptions();
    draw();
  }

  const changeSelected = () => {
    const v = selected();
    if (!v) return;
    const scaleSel = $<HTMLSelectElement>('cadViewportScale').value;
    v.scale = Math.max(
      0.001,
      Number(scaleSel === 'custom' ? $<HTMLInputElement>('cadCustomScale').value : scaleSel) || 1
    );
    if (scaleSel !== 'custom') {
      $<HTMLInputElement>('cadCustomScale').value = String(v.scale);
    }
    v.centerX = Number($<HTMLInputElement>('cadVpCenterX').value) || 0;
    v.centerY = Number($<HTMLInputElement>('cadVpCenterY').value) || 0;
    vpOptions();
    draw();
  };

  $('cadModelTab').onclick = () => {
    cad.activeSpace = 'MODEL';
    overlay.hidden = true;
    $('cadModelTab').classList.add('active');
    $('cadLayout1Tab').classList.remove('active');
  };

  $('cadLayout1Tab').onclick = () => {
    cad.activeSpace = 'LAYOUT1';
    overlay.hidden = false;
    $('cadModelTab').classList.remove('active');
    $('cadLayout1Tab').classList.add('active');
    draw();
  };

  paperSelect.onchange = changePage;
  $('cadPaperOrientation').onchange = changePage;
  $('cadViewportSelect').onchange = updateVpFields;
  for (const id of ['cadViewportScale', 'cadCustomScale', 'cadVpCenterX', 'cadVpCenterY']) {
    $(id).onchange = changeSelected;
  }
  $('cadTitleBlockCheck').onchange = () => {
    layout.titleBlock = $<HTMLInputElement>('cadTitleBlockCheck').checked;
    draw();
  };
  $('cadRefreshLayout').onclick = draw;
  $('cadAddViewport').onclick = () => {
    const [w, h] = pageDimensions(layout.paper, layout.landscape);
    if (layout.viewports.length >= 8) {
      window.alert('Maximum 8 viewports per layout');
      return;
    }
    const v = viewportDefaults(w, h);
    v.id = 'vp_' + (layout.viewports.length + 1);
    v.w = (w - 32) / 2;
    v.h = (h - 54) / 2;
    v.x = 16 + (layout.viewports.length % 2) * v.w;
    v.y = 16 + Math.floor(layout.viewports.length / 2) * v.h;
    layout.viewports.push(v);
    vpOptions();
    $<HTMLSelectElement>('cadViewportSelect').value = String(layout.viewports.length - 1);
    updateVpFields();
    draw();
  };
  $('cadRemoveViewport').onclick = () => {
    if (layout.viewports.length <= 1) return;
    layout.viewports.splice(Number($<HTMLSelectElement>('cadViewportSelect').value) || 0, 1);
    vpOptions();
    draw();
  };
  $('cadDownloadSVG').onclick = () =>
    download(new Blob([layoutSVG(cad, layout)], { type: 'image/svg+xml' }), 'Antigravity_Layout1.svg');
  $('cadDownloadPDF').onclick = () => download(layoutPDF(cad, layout), 'Antigravity_Layout1.pdf');

  // Helper to rasterize layout SVG to a Canvas at exact physical DPI
  const renderLayoutAtDPI = (dpi: number): Promise<{ canvas: HTMLCanvasElement; widthPx: number; heightPx: number }> => {
    const [w, h] = pageDimensions(layout.paper, layout.landscape);
    const widthPx = Math.round((w * dpi) / 25.4);
    const heightPx = Math.round((h * dpi) / 25.4);
    return new Promise((resolve, reject) => {
      const blob = new Blob([layoutSVG(cad, layout)], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = widthPx;
        c.height = heightPx;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, 0, 0, widthPx, heightPx);
        URL.revokeObjectURL(url);
        resolve({ canvas: c, widthPx, heightPx });
      };
      img.onerror = err => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  };

  $('cadDownloadPlotPNG').onclick = async () => {
    const dpi = Number($<HTMLSelectElement>('cadPlotDPI').value) || 300;
    const [w, h] = pageDimensions(layout.paper, layout.landscape);
    const pw = Math.round((w * dpi) / 25.4);
    const ph = Math.round((h * dpi) / 25.4);
    if (pw * ph > 6e7) {
      window.alert('This paper size at the selected DPI exceeds the safe browser canvas limit. Select a lower DPI.');
      return;
    }
    const { canvas } = await renderLayoutAtDPI(dpi);
    canvas.toBlob(out => {
      if (out) download(out, `Antigravity_Layout1_${dpi}dpi.png`);
    }, 'image/png');
  };

  (window as any).cadPaperSpace = {
    layout,
    draw,
    pageDimensions: () => pageDimensions(layout.paper, layout.landscape),
    layoutPDF: () => layoutPDF(cad, layout),
    layoutSVG: () => layoutSVG(cad, layout),
    renderLayoutAtDPI
  };
  vpOptions();
}
