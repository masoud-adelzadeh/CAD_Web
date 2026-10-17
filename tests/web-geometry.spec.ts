import { test, expect, Page } from '@playwright/test';
const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', e => list.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).drawingWorkspace);
  await page.evaluate(() => {
    const g = window as any;
    g.cad.entities = [];
    g.cad.history = [];
    g.cad.redoStack = [];
    g.cad.selectedIds.clear();
    Object.assign(g.cad.settings, { osnap: false, snap: false, ortho: false });
    g.cad.viewport = { x: 0, y: 0, zoom: 2 };
  });
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));
async function clickWorld(page: Page, x: number, y: number) {
  const p = await page.evaluate(({ x, y }) => {
    const g = window as any, p = g.worldToScreen(x, y), r = g.cad.canvas.getBoundingClientRect();
    return { x: r.left + p.x, y: r.top + p.y };
  }, { x, y });
  await page.mouse.click(p.x, p.y);
}
test('rotated scaled block explodes in place and Undo restores the block', async ({ page }) => {
  const r = await page.evaluate(() => {
    const g = window as any, c = g.cad;
    c.blocks = { L: { basePoint: { x: 5, y: 5 }, entities: [g.createLine(5, 5, 15, 5), g.createLine(15, 5, 15, 10)] } };
    const block = g.createInsert('L', 100, 50, 2, 90);
    c.entities = [block];
    c.selectedIds = new Set([block.id]);
    g.executeCommand('X');
    const out = JSON.parse(JSON.stringify(c.entities));
    g.undo();
    return { out, undo: c.entities };
  });
  expect(r.out).toHaveLength(2);
  expect(r.out[0].x1).toBeCloseTo(100);
  expect(r.out[0].y1).toBeCloseTo(50);
  expect(r.out[0].x2).toBeCloseTo(100);
  expect(r.out[0].y2).toBeCloseTo(70);
  expect(r.out[1].x2).toBeCloseTo(90);
  expect(r.out[1].y2).toBeCloseTo(70);
  expect(r.undo).toHaveLength(1);
  expect(r.undo[0]).toMatchObject({ type: 'insert', rotation: 90, scale: 2 });
});
test('block mirror reflects its asymmetric contents on an oblique axis, and double mirror restores it', async ({ page }) => {
  const r = await page.evaluate(() => {
    const g = window as any, c = g.cad;
    c.blocks = { L: { basePoint: { x: 5, y: 0 }, entities: [g.createLine(5, 0, 20, 0), g.createLine(20, 0, 20, 7), g.createArc(5, 0, 5, 0, Math.PI / 2, true)] } };
    const block = g.createInsert('L', 80, 30, 2, 37);
    c.entities = [block];
    const before = g.explodeEntity(block);
    c.selectedIds = new Set([block.id]);
    c.commandData = { p1: { x: 0, y: 0 }, p2: { x: 100, y: 100 } };
    g.commitMirrorWithChoice(true);
    const mirrored = JSON.parse(JSON.stringify(c.entities[0])), after = g.explodeEntity(c.entities[0]);
    c.selectedIds = new Set([mirrored.id]);
    c.commandData = { p1: { x: 0, y: 0 }, p2: { x: 100, y: 100 } };
    g.commitMirrorWithChoice(true);
    return { before, after, mirrored, again: g.explodeEntity(c.entities[0]) };
  });
  expect(r.mirrored.mirrored).toBe(true);
  for (let i = 0;i < 2;i++) {
    for (const suffix of ['1', '2']) {
      expect(r.after[i]['x' + suffix]).toBeCloseTo(r.before[i]['y' + suffix]);
      expect(r.after[i]['y' + suffix]).toBeCloseTo(r.before[i]['x' + suffix]);
      expect(r.again[i]['x' + suffix]).toBeCloseTo(r.before[i]['x' + suffix]);
      expect(r.again[i]['y' + suffix]).toBeCloseTo(r.before[i]['y' + suffix]);
    }
  }
  expect(r.after[2].ccw).toBe(false);
  expect(r.again[2].ccw).toBe(true);
});
test('mouse FILLET rounds a square without chords; undo/redo and arc snapping retain the corner', async ({ page }) => {
  await page.evaluate(() => {
    const g = window as any;
    g.cad.entities = [g.createRectangle(-50, -50, 100, 100)];
    g.cad.settings.filletRadius = 10;
    g.executeCommand('F');
    g.requestRedraw();
  });
  await clickWorld(page, 20, -50);
  await clickWorld(page, 50, -20);
  const e = await page.evaluate(() => (window as any).cad.entities[0]);
  expect(e.type).toBe('polyline');
  expect(e.closed).toBe(true);
  expect(e.points.filter((p: any) => p.bulge)).toHaveLength(1);
  const result = await page.evaluate(() => {
    const g = window as any, c = g.cad;
    c.settings.osnap = true;
    c.snapOverride = 'center';
    const center = g.calculateSnap(40, -40);
    const sharpHit = g.hitTestEntity(c.entities[0], 50, -50);
    g.undo();
    const undo = c.entities[0].type;
    g.redo();
    return { center, sharpHit, undo, redo: c.entities[0].type };
  });
  expect(result.center.x).toBeCloseTo(40);
  expect(result.center.y).toBeCloseTo(-40);
  expect(result.sharpHit).toBe(false);
  expect(result.undo).toBe('rectangle');
  expect(result.redo).toBe('polyline');
});
test('FILLET Polyline mode rounds all square corners and refuses an oversized radius atomically', async ({ page }) => {
  await page.evaluate(() => {
    const g = window as any;
    g.cad.entities = [g.createRectangle(-50, -50, 100, 100)];
    g.cad.settings.filletRadius = 10;
    g.executeCommand('F');
    g.executeCommand('P');
    g.requestRedraw();
  });
  await clickWorld(page, 0, -50);
  expect(await page.evaluate(() => (window as any).cad.entities[0].points.filter((p: any) => p.bulge).length)).toBe(4);
  await page.evaluate(() => {
    const g = window as any;
    g.undo();
    g.cad.history = [];
    g.cad.settings.filletRadius = 60;
    g.executeCommand('F');
    g.executeCommand('P');
  });
  await clickWorld(page, 0, -50);
  expect(await page.evaluate(() => (window as any).cad.entities[0].type)).toBe('rectangle');
  expect(await page.evaluate(() => (window as any).cad.history.length)).toBe(0);
});
test('failed line and open-polyline fillets do not move or delete geometry', async ({ page }) => {
  const result = await page.evaluate(() => {
    const g = window as any;
    const a = g.createPolyline([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }], false), b = g.createLine(20, 0, 20, -20);
    g.cad.entities = [a, b];
    const before = JSON.stringify(g.cad.entities);
    const tooLarge = g.filletEntities(a, { x: 10, y: 0 }, b, { x: 20, y: -10 }, 30);
    const internal = g.filletEntities(a, { x: 10, y: 0 }, b, { x: 20, y: -10 }, 3);
    return { tooLarge, internal, unchanged: JSON.stringify(g.cad.entities) === before };
  });
  expect(result.tooLarge).toBeNull();
  expect(result.internal).toBeNull();
  expect(result.unchanged).toBe(true);
});
test('JOIN defaults to keeping a square; explicit conversion preserves the full loop and line', async ({ page }) => {
  await page.evaluate(() => {
    const g = window as any, a = g.createRectangle(0, 0, 50, 50), b = g.createLine(0, 0, -20, 0);
    g.cad.entities = [a, b];
    g.cad.selectedIds = new Set([a.id, b.id]);
    g.executeCommand('J');
  });
  expect(await page.evaluate(() => (window as any).cad.entities.length)).toBe(2);
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => (window as any).cad.entities[0].type)).toBe('rectangle');
  expect(await page.evaluate(() => (window as any).cad.history.length)).toBe(0);
  await page.evaluate(() => {
    const g = window as any;
    g.cad.selectedIds = new Set(g.cad.entities.map((e: any) => e.id));
    g.executeCommand('J');
  });
  await page.getByRole('button', { name: 'Convert and Join', exact: true }).click();
  const out = await page.evaluate(() => (window as any).cad.entities);
  expect(out).toHaveLength(1);
  expect(out[0].type).toBe('polyline');
  expect(out[0].closed).toBe(false);
  expect(out[0].points).toHaveLength(6);
  await page.evaluate(() => (window as any).undo());
  expect(await page.evaluate(() => (window as any).cad.entities.length)).toBe(2);
});
test('JOIN rejects unsupported, disconnected and partial chains without deleting selected objects', async ({ page }) => {
  const r = await page.evaluate(() => {
    const g = window as any, c = g.cad;
    const cases = [[g.createLine(0, 0, 10, 0), g.createRectangle(100, 100, 20, 20)], [g.createLine(0, 0, 10, 0), g.createCircle(0, 0, 10)], [g.createLine(0, 0, 10, 0), g.createLine(10, 0, 10, 10), g.createLine(100, 100, 110, 100)]];
    return cases.map(entities => {
      c.entities = entities;
      c.history = [];
      c.selectedIds = new Set(entities.map(e => e.id));
      const before = JSON.stringify(c.entities);
      g.executeCommand('J');
      return { same: JSON.stringify(c.entities) === before, history: c.history.length };
    });
  });
  expect(r).toEqual([{ same: true, history: 0 }, { same: true, history: 0 }, { same: true, history: 0 }]);
});
test('Simple dimension sizing previews reversibly, never autosaves unconfirmed sizes, and applies one undo step', async ({ page }) => {
  await page.evaluate(() => {
    const g = window as any, e = g.createDimension(0, 0, 100, 0, 20);
    e.textHeight = 20;
    e.arrowSize = 10;
    g.cad.entities = [e];
    g.cad.settings.dimStyle.textHeight = 10;
    g.cad.settings.dimStyle.arrowSize = 8;
    g.requestRedraw();
  });
  await page.locator('#btnHeaderDimStyle').click();
  await expect(page.locator('#dimStyleSimple')).toBeVisible();
  await page.locator('#dimStyleSmaller').click();
  await page.locator('#dimStyleLarger').click();
  expect(await page.locator('#dimStyleTextHeightInput').inputValue()).toBe('10');
  await page.locator('#dimStyleLarger').click();
  const draft = await page.evaluate(async () => {
    const g = window as any;
    await g.recovery.flush();
    const saved = JSON.parse((await g.recovery.readRecovery()).drawing);
    return { real: g.cad.settings.dimStyle.textHeight, override: g.cad.entities[0].textHeight, saved: saved.settings.dimStyle.textHeight, preview: g.cad.dimStylePreview.style.textHeight };
  });
  expect(draft).toEqual({ real: 10, override: 20, saved: 10, preview: 11 });
  await page.locator('#btnCancelDimStyle').click();
  expect(await page.evaluate(() => (window as any).cad.dimStylePreview)).toBeUndefined();
  await page.locator('#btnHeaderDimStyle').click();
  await page.locator('#dimStyleLarger').click();
  await page.locator('#btnConfirmDimStyle').click();
  const r = await page.evaluate(() => {
    const g = window as any, c = g.cad;
    const applied = { height: c.settings.dimStyle.textHeight, override: c.entities[0].textHeight, arrow: c.entities[0].arrowSize, history: c.history.length };
    g.undo();
    return { applied, undo: c.settings.dimStyle.textHeight, original: c.entities[0].textHeight };
  });
  expect(r.applied).toMatchObject({ height: 11, override: 22, arrow: 11, history: 1 });
  expect(r.undo).toBe(10);
  expect(r.original).toBe(20);
});
test('Detailed dimension sizing accepts converted unit lengths, zero gaps and integer precision', async ({ page }) => {
  await page.evaluate(() => {
    const g = window as any;
    g.cad.entities = [g.createDimension(0, 0, 1, 0, .1)];
    g.cad.settings.units = 'm';
  });
  await page.locator('#btnHeaderDimStyle').click();
  await page.getByRole('tab', { name: 'Detailed settings', exact: true }).click();
  for (const [id, value] of [['dimStyleTextHeightInput', '.003'], ['dimStyleArrowSizeInput', '.002'], ['dimStyleTextOffsetInput', '0'], ['dimStyleExtOvershootInput', '0'], ['dimStyleExtOffsetInput', '0']]) await page.locator('#' + id).fill(value);
  await page.locator('#dimStylePrecisionSelect').selectOption('0');
  await page.locator('#dimStylePrefixInput').fill('TEST');
  await page.locator('#btnConfirmDimStyle').click();
  const r = await page.evaluate(() => {
    const g = window as any;
    return { style: g.cad.settings.dimStyle, text: g.formatDimensionValue(1, g.cad.entities[0]), height: g.cad.entities[0].textHeight };
  });
  expect(r.style).toMatchObject({ textHeight: .003, arrowSize: .002, textOffset: 0, extLineOvershoot: 0, extLineOffset: 0, precision: 0 });
  expect(r.height).toBe(.003);
  expect(r.text).toContain('TEST');
  expect(r.text).not.toContain('.00');
});
test('curved polyline and mirrored block survive DXF exchange and export real SVG arcs', async ({ page }) => {
  const r = await page.evaluate(() => {
    const g = window as any, c = g.cad, rect = g.createRectangle(0, 0, 100, 100);
    const res = g.filletEntities(rect, { x: 50, y: 0 }, rect, { x: 100, y: 50 }, 10);
    c.entities = [rect];
    c.blocks = { L: { basePoint: { x: 5, y: 0 }, entities: [g.createLine(5, 0, 20, 0), g.createLine(20, 0, 20, 7)] } };
    c.entities.push({ ...g.createInsert('L', 200, 20, 2, 37), mirrored: true });
    const svg = g.exportSVG(false), dxf = g.exportDXF(false);
    c.entities = [];
    c.blocks = {};
    g.importDXF(dxf);
    const poly = c.entities.find(e => e.type === 'polyline'), block = c.entities.find(e => e.type === 'insert');
    return { svg, points: poly?.points, block, exploded: block ? g.explodeEntity(block) : null };
  });
  expect(r.svg).toContain(' A ');
  expect(r.svg).toContain(' Z');
  expect(r.points.filter((p: any) => p.bulge)).toHaveLength(1);
  expect(r.block).toMatchObject({ mirrored: true, scale: 2, rotation: 37 });
  expect(r.exploded).toHaveLength(2);
});
test('filleted open polylines retain both straight runs and an exact SVG arc on reimport', async ({ page }) => {
  const r = await page.evaluate(() => {
    const g = window as any, c = g.cad, e = g.createPolyline([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], false);
    const added = g.filletEntities(e, { x: 50, y: 0 }, e, { x: 100, y: 50 }, 10);
    c.entities = [e];
    const svg = g.exportSVG(false);
    c.entities = [];
    g.importSVG(svg);
    return { added, original: e, imported: c.entities[0] };
  });
  expect(r.original.points).toHaveLength(4);
  expect(r.imported.closed).toBe(false);
  expect(r.imported.points).toHaveLength(4);
  for (let i = 0;i < 4;i++) {
    expect(r.imported.points[i].x).toBeCloseTo(r.original.points[i].x);
    expect(r.imported.points[i].y).toBeCloseTo(r.original.points[i].y);
    expect(r.imported.points[i].bulge || 0).toBeCloseTo(r.original.points[i].bulge || 0);
  }
});
test('dimension setup remains usable on a small screen and Escape discards its preview', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 600 });
  await page.locator('#btnHeaderDimStyle').click();
  await page.locator('#dimStyleLarger').click();
  await page.screenshot({ path: '../deployment/evidence/geometry-dim-simple-small.png' });
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => (window as any).cad.dimStylePreview)).toBeUndefined();
  await page.locator('#btnHeaderDimStyle').click();
  await page.getByRole('tab', { name: 'Detailed settings', exact: true }).click();
  await page.locator('#dimStyleExtOffsetInput').fill('2');
  await page.locator('#btnConfirmDimStyle').click();
  await expect(page.locator('#modalDimStyle')).toBeHidden();
});
