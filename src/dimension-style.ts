import { cad, recordState, requestRedraw, isEntityEditable } from './state';
const g = () => window as any;
const sizes: Record<string, string> = { arrowSize: 'dimStyleArrowSizeInput', leaderArrowSize: 'dimStyleLeaderArrowSizeInput', textHeight: 'dimStyleTextHeightInput', textOffset: 'dimStyleTextOffsetInput', leaderLandingLength: 'dimStyleLeaderLandingInput', extLineOvershoot: 'dimStyleExtOvershootInput', extLineOffset: 'dimStyleExtOffsetInput' };
const defaults = { arrowSize: 8, leaderArrowSize: 8, textHeight: 11, textOffset: 4, leaderLandingLength: 12, extLineOvershoot: 3, extLineOffset: 2 };
const fields: Record<string, string> = { arrowStyle: 'dimStyleArrowSelect', leaderArrowStyle: 'dimStyleLeaderArrowSelect', dimUnit: 'dimStyleUnitSelect', precision: 'dimStylePrecisionSelect', prefix: 'dimStylePrefixInput', suffix: 'dimStyleSuffixInput' };
let baseline: any = null, factor = 1, mode = 'simple', installed = false;
const input = (id: string) => document.getElementById(id) as HTMLInputElement;
export function currentDimensionStyle() {
  return (cad as any).dimStylePreview?.style || cad.settings.dimStyle || {};
}
export function annotationPreview(entity: any) {
  const preview = (cad as any).dimStylePreview;
  return preview?.apply && ['dimension', 'leader'].includes(entity.type) && isEntityEditable(entity) ? annotationWithStyle(entity, preview.style, preview.simple, preview.factor) : entity;
}
function annotationWithStyle(entity: any, style: any, simple: boolean, scale: number) {
  const e = { ...entity };
  if (simple) {
    for (const key of ['arrowSize', 'leaderArrowSize', 'textHeight', 'textOffset', 'landingLength', 'leaderLandingLength', 'extLineOffset', 'extLineOvershoot']) if (typeof e[key] === 'number') e[key] *= scale;
  }
  else {
    e.arrowStyle = e.type === 'leader' ? style.leaderArrowStyle : style.arrowStyle;
    e.arrowSize = e.type === 'leader' ? style.leaderArrowSize : style.arrowSize;
    e.textHeight = style.textHeight;
    if (e.type === 'leader') e.landingLength = style.leaderLandingLength;
    else {
      e.textOffset = style.textOffset;
      e.extLineOffset = style.extLineOffset;
      e.extLineOvershoot = style.extLineOvershoot;
      e.dimUnit = style.dimUnit;
      e.precision = style.precision;
      e.dimPrefix = style.prefix;
      e.dimSuffix = style.suffix;
    }
  }
  return e;
}
function readDraft() {
  const style = { ...baseline };
  for (const [key, id] of Object.entries(sizes)) {
    const value = Number(input(id).value);
    if (!Number.isFinite(value) || value < 0 || (['arrowSize', 'leaderArrowSize', 'textHeight', 'leaderLandingLength'].includes(key) && value === 0)) return null;
    style[key] = value;
  }
  for (const [key, id] of Object.entries(fields)) style[key] = key === 'precision' ? Number(input(id).value) : input(id).value;
  return style;
}
function preview() {
  const style = readDraft();
  if (!style) {
    input('dimStyleSizeReadout').textContent = 'Enter valid sizes (zero is allowed for gaps).';
    return;
  }
  (cad as any).dimStylePreview = { style, apply: input('dimStyleApplyToExistingCheck').checked, simple: mode === 'simple', factor };
  input('dimStyleSizeReadout').textContent = `${(factor * 100).toFixed(1)}% · text ${Number(style.textHeight.toPrecision(5))} ${cad.settings.units} · arrows ${Number(style.arrowSize.toPrecision(5))} ${cad.settings.units}`;
  const canvas = document.getElementById('dimStyleSizePreview') as HTMLCanvasElement, ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#38bdf8';
  ctx.fillStyle = '#e5e7eb';
  ctx.lineWidth = 1;
  const h = Math.max(5, Math.min(60, 16 * factor)), arrow = Math.max(2, Math.min(35, 11 * factor));
  ctx.beginPath();
  ctx.moveTo(30, 100);
  ctx.lineTo(30, 60);
  ctx.lineTo(390, 60);
  ctx.lineTo(390, 100);
  ctx.stroke();
  for (const [x, sign] of [[30, 1], [390, -1]]) {
    ctx.beginPath();
    ctx.moveTo(x, 60);
    ctx.lineTo(x + sign * arrow, 60 - arrow * .35);
    ctx.lineTo(x + sign * arrow, 60 + arrow * .35);
    ctx.closePath();
    ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.font = `${h}px monospace`;
  ctx.fillText('100.00', 210, 50);
  requestRedraw();
}
function selectMode(next: string) {
  mode = next;
  input('dimStyleSimple').hidden = mode !== 'simple';
  input('dimStyleDetailed').hidden = mode !== 'detailed';
  for (const name of ['simple', 'detailed']) input('dimStyleMode_' + name).setAttribute('aria-selected', String(mode === name));
  preview();
}
function step(up: boolean) {
  const next = factor * (up ? 1.1 : 1 / 1.1);
  if (next < 1e-6 || next > 1e6) return;
  const ratio = next / factor;
  factor = next;
  for (const id of Object.values(sizes)) input(id).value = String(Number((Number(input(id).value) * ratio).toPrecision(12)));
  preview();
}
function install() {
  if (installed) return;
  installed = true;
  const modal = input('modalDimStyle'), body = modal.querySelector('.modal-body')!, applyLabel = input('dimStyleApplyToExistingCheck').parentElement!;
  const detailed = document.createElement('section');
  detailed.id = 'dimStyleDetailed';
  for (const node of Array.from(body.childNodes)) if (node !== applyLabel) detailed.append(node);
  const tabs = document.createElement('div');
  tabs.setAttribute('role', 'tablist');
  tabs.className = 'dim-style-modes';
  for (const [name, label] of [['simple', 'Simple size'], ['detailed', 'Detailed settings']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'dimStyleMode_' + name;
    button.textContent = label;
    button.className = 'btn btn-sm';
    button.setAttribute('role', 'tab');
    button.onclick = () => selectMode(name);
    tabs.append(button);
  }
  const simple = document.createElement('section');
  simple.id = 'dimStyleSimple';
  const help = document.createElement('p');
  help.textContent = 'Click Smaller or Larger until the text and arrows fit your drawing. Each step is 10%; stepping back reverses the last size change. The drawing previews your choice before Apply.';
  const buttons = document.createElement('div');
  buttons.className = 'dim-style-steps';
  for (const [id, label, callback] of [['dimStyleSmaller', '− Smaller', () => step(false)], ['dimStyleLarger', '+ Larger', () => step(true)], ['dimStyleResetSize', 'Reset size', () => {
    factor = 1;
    for (const [key, id] of Object.entries(sizes)) input(id).value = String(baseline[key] ?? defaults[key]);
    preview();
  }]] as const) {
    const b = document.createElement('button');
    b.id = id;
    b.type = 'button';
    b.className = 'btn btn-sm';
    b.textContent = label;
    b.onclick = callback;
    buttons.append(b);
  }
  const readout = document.createElement('p');
  readout.id = 'dimStyleSizeReadout';
  readout.setAttribute('aria-live', 'polite');
  const canvas = document.createElement('canvas');
  canvas.id = 'dimStyleSizePreview';
  canvas.width = 420;
  canvas.height = 115;
  canvas.style.width = '100%';
  simple.append(help, buttons, readout, canvas);
  const note = document.createElement('p');
  note.className = 'dim-style-note';
  note.textContent = 'Sizes use drawing units. Text height sets lettering size; arrow sizes set arrowhead length; offsets set clearances; landing length sets the leader shelf. Units and precision control the displayed measurement.';
  detailed.prepend(note);
  const extra = document.createElement('label');
  extra.textContent = 'Extension line gap from object:';
  const gap = document.createElement('input');
  gap.id = 'dimStyleExtOffsetInput';
  gap.type = 'number';
  gap.className = 'prop-input';
  extra.append(gap);
  detailed.append(extra);
  body.replaceChildren(tabs, simple, detailed, applyLabel);
  for (const [key, id] of Object.entries(sizes)) {
    const el = input(id);
    el.removeAttribute('max');
    el.min = ['arrowSize', 'leaderArrowSize', 'textHeight', 'leaderLandingLength'].includes(key) ? '0.00000001' : '0';
    el.step = 'any';
    el.title = key === 'textHeight' ? 'Text height in drawing units' : 'Length in drawing units';
  }
  const small = document.createElement('p');
  small.className = 'dim-style-note';
  small.textContent = 'Apply saves one undoable change. Cancel keeps the original sizes. Smaller/Larger changes appearance; measured distances stay the same.';
  body.append(small);
  body.addEventListener('input', () => {
    if (mode === 'detailed') factor = Number(input('dimStyleTextHeightInput').value) / baseline.textHeight;
    preview();
  });
  body.addEventListener('change', preview);
  // Escape/close-all also clears the render-only preview; no drawing/autosave state was mutated.
  new MutationObserver(() => {
    if (modal.style.display === 'none') {
      delete (cad as any).dimStylePreview;
      requestRedraw();
    }
  }).observe(modal, { attributes: true, attributeFilter: ['style'] });
}
export function openDimensionStyle() {
  install();
  baseline = { ...defaults, ...cad.settings.dimStyle };
  factor = 1;
  baseline.dimUnit = baseline.dimUnit || cad.settings.dimUnit || 'byDrawing';
  baseline.precision = baseline.precision ?? cad.settings.dimPrecision ?? 2;
  baseline.arrowStyle = baseline.arrowStyle || 'closedFilled';
  baseline.leaderArrowStyle = baseline.leaderArrowStyle || 'closedFilled';
  baseline.prefix = baseline.prefix || '';
  baseline.suffix = baseline.suffix || '';
  for (const [key, id] of Object.entries({ ...sizes, ...fields })) input(id).value = String(baseline[key]);
  input('modalDimStyle').style.display = 'flex';
  selectMode('simple');
}
export function closeDimensionStyle() {
  delete (cad as any).dimStylePreview;
  input('modalDimStyle').style.display = 'none';
  requestRedraw();
}
export function applyDimensionStyle() {
  const style = readDraft();
  if (!style) {
    g().logConsole('DIMSTYLE: Enter valid lengths.', 'warning');
    return;
  }
  delete (cad as any).dimStylePreview;
  recordState('Dimension Style');
  if (input('dimStyleApplyToExistingCheck').checked) {
    cad.entities = cad.entities.map(e => ['dimension', 'leader'].includes(e.type) && isEntityEditable(e) ? annotationWithStyle(e, style, mode === 'simple', factor) : e);
    for (const block of Object.values(cad.blocks) as any[]) block.entities = block.entities.map(e => ['dimension', 'leader'].includes(e.type) && isEntityEditable(e) ? annotationWithStyle(e, style, mode === 'simple', factor) : e);
  }
  cad.settings.dimStyle = style;
  Object.assign(cad.settings, { arrowSize: style.arrowSize, dimTextSize: style.textHeight, dimUnit: style.dimUnit, dimPrecision: style.precision, dimPrefix: style.prefix, dimSuffix: style.suffix });
  closeDimensionStyle();
  g().updateSelectionUI?.(false);
  g().logConsole('DIMSTYLE: Size/style applied. Undo restores the previous settings.', 'success');
}
