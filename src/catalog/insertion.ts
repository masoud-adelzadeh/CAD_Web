import { cad, recordState, uid, requestRedraw, isEntityEditable } from '../state';
import { createInsert, renderEntity, explodeEntity } from '../entities';
import { scaleEntityUnits, translateDrawingEntity, expandBlockGeometry } from '../drafting-geometry';
import { geometryBounds, type PreparedGeometry } from './import';
import { unitFactor, type PhysicalUnit, type CatalogComponent } from './model';
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
export interface InsertOptions { sourceUnits: PhysicalUnit; scale: number; rotation: number; base: { x: number; y: number }; layer: string; repeat: boolean; explode: boolean; unitConfirmed: boolean; }
export interface CatalogPlacement { entities: any[]; options: InsertOptions; provenance: any; drawingUnits: string; }
export class BlockInsertionService {
  static prepare(geometry: PreparedGeometry, component: CatalogComponent, options: InsertOptions, hash: string): CatalogPlacement {
    if (!options.unitConfirmed) throw Error('Confirm units and converted dimensions before inserting.');
    const f = unitFactor(options.sourceUnits, cad.settings.units) * options.scale;
    if (!Number.isFinite(f) || f <= 0 || f > 1e9 || !Number.isFinite(options.rotation) || ![options.base.x, options.base.y].every(n => Number.isFinite(n) && Math.abs(n) <= 1e9)) throw Error('Invalid insertion scale, rotation or origin.');
    const layer = cad.layers.find(l => l.id === options.layer);
    if (!layer || layer.locked || layer.frozen || !layer.visible) throw Error('Choose an unlocked, visible layer.');
    const entities = geometry.entities.map(raw => {
      const e = scaleEntityUnits(translateDrawingEntity(clone(raw), -options.base.x, -options.base.y), f);
      e.id = uid();
      e.layer = layer.id;
      return e;
    });
    geometryBounds(entities);
    return { entities, options: clone(options), drawingUnits: cad.settings.units, provenance: { schema: 'antigravity-catalog-reference/v1', sourceId: component.sourceId, componentId: component.id, name: component.name, manufacturer: component.manufacturer, partNumber: component.partNumber, revision: component.revision, productUrl: component.productUrl, material: component.material, license: component.license, specifications: clone(component.specifications), sourceUnits: options.sourceUnits, fileUnits: geometry.normalizedFrom || geometry.units, format: geometry.format, representation: 'native-editable-2d', unitFactor: unitFactor(options.sourceUnits, cad.settings.units), userScale: options.scale, geometryHash: hash, approval: 'Not evaluated', engineeringVerification: 'Not evaluated', importedAt: new Date().toISOString() } };

  }
  static begin(payload: CatalogPlacement) {
    const g = window as any;
    g.cancelCurrentTool();
    (cad as any).tool = 'cataloginsert';
    cad.commandData = { catalog: payload };
    cad.selectedIds.clear();
    g.setPromptText?.('CATALOG: Pick insertion point or enter x,y. Esc cancels.', []);
    g.logConsole?.('CATALOG: Pick insertion point; OSNAP applies. Esc cancels.', 'prompt-text');
    requestRedraw();
  }
  static place(p: { x: number; y: number }): boolean {
    if (cad.tool !== 'cataloginsert') return false;
    if (![p.x, p.y].every(n => Number.isFinite(n) && Math.abs(n) <= 1e12)) { (window as any).logConsole?.('Insertion point exceeds supported coordinates.', 'warning'); return true; }
    const payload = cad.commandData.catalog as CatalogPlacement;
    if (!payload) return false;
    if (payload.drawingUnits !== cad.settings.units || !cad.layers.some(l => l.id === payload.options.layer) || !isEntityEditable({ layer: payload.options.layer } as any)) {
      (window as any).cancelCurrentTool();
      (window as any).logConsole?.('Catalog placement cancelled: drawing units or layer changed.', 'warning');
      return true;
    }
    recordState('Insert catalog component');
    const name = 'CAT_' + uid().replace(/[^a-zA-Z0-9_]/g, '_');
    cad.blocks[name] = { name, basePoint: { x: 0, y: 0 }, entities: clone(payload.entities), catalog: clone(payload.provenance) } as any;
    const insert: any = createInsert(name, p.x, p.y, 1, payload.options.rotation, payload.options.layer);
    insert.catalog = clone(payload.provenance);
    let added = [insert];
    if (payload.options.explode) {
      added = explodeEntity(insert) || [];
      for (const e of added) e.catalog = clone(payload.provenance);
      delete cad.blocks[name];
    }
    cad.entities.push(...added);
    cad.selectedIds = new Set(added.map(e => e.id));
    const g = window as any;
    g.cadAutosave?.changed();
    g.updateSelectionUI?.();
    g.updateHistoryUI?.();
    if (!payload.options.repeat) g.cancelCurrentTool(); else g.setPromptText?.('CATALOG: Pick another insertion point. Esc finishes.', []);
    requestRedraw();
    return true;

  }
  static preview(ctx: CanvasRenderingContext2D) {
    if (cad.tool !== 'cataloginsert' || !cad.commandData.catalog) return;
    const data = cad.commandData.catalog as CatalogPlacement, p = cad.activeSnap || (cad as any).activeTrackingSnap || { x: cad.mouse.worldX, y: cad.mouse.worldY };
    const insert = createInsert('_preview', p.x, p.y, 1, data.options.rotation, data.options.layer);
    ctx.save();
    ctx.globalAlpha = .65;
    for (const e of expandBlockGeometry([insert], { _preview: { basePoint: { x: 0, y: 0 }, entities: data.entities } })) renderEntity(ctx, e, true);
    ctx.restore();
  }
}
