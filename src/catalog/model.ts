/** Catalog protocol v1: data only. No executable extensions or credentials. */
export const CATEGORIES = ['General hardware', 'Mass Timber', 'Structural Steel', 'Fasteners', 'Architectural', 'Mechanical', 'Fire Protection', 'Electrical', 'Generic Components'] as const;
export type SourceKind = 'website' | 'manifest';
export type PhysicalUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft';
export const UNIT_MM: Record<PhysicalUnit, number> = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
export interface LibrarySource { version: 1; id: string; name: string; url: string; category: string; description: string; kind: SourceKind; }
export interface CatalogComponent { id: string; name: string; manufacturer: string; partNumber: string; category: string; description: string; material: string; connectionType: string; revision: string; units: PhysicalUnit | null; productUrl: string; license: string; specifications: Record<string, string>; assets: { format: string; url: string }[]; dimensions?: { width: number; height: number }; sourceId: string; }
export interface CatalogAdapter { version: 1; kind: SourceKind; load(source: LibrarySource, signal: AbortSignal): Promise<CatalogComponent[]>; }
export const cleanText = (v: unknown, max = 300): string => typeof v === 'string' ? v.slice(0, max) : '';
export function publicURL(value: string): string {
  const u = new URL(value);
  const h = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || u.username || u.password || u.port && u.port !== '443' || !h.includes('.') || h.includes(':') || h.endsWith('.local') || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.ts.net') || /^\d+[.]/.test(h) || h === 'localhost') throw Error('Use a public HTTPS URL without credentials or a custom port.');
  if ([...u.searchParams.keys()].some(k => /^(api[-_]?key|access[-_]?token|password|secret|authorization)$/i.test(k))) throw Error('Do not place credentials in catalog URLs. Authenticated APIs need a server adapter.');
  u.hash = '';
  return u.href;

}
export function sourceDefinition(v: any): LibrarySource {
  if (v?.version !== 1 || !['website', 'manifest'].includes(v.kind) || !cleanText(v.name).trim()) throw Error('Invalid source definition.');
  return { version: 1, id: cleanText(v.id, 100) || crypto.randomUUID(), name: cleanText(v.name, 100).trim(), url: publicURL(v.url), category: cleanText(v.category, 80) || 'General hardware', description: cleanText(v.description, 1000), kind: v.kind };

}
export function parseManifest(raw: any, source: LibrarySource): CatalogComponent[] {
  if (raw?.schema !== 'antigravity-catalog/v1' || !Array.isArray(raw.components) || raw.components.length > 5000) throw Error('Expected antigravity-catalog/v1, maximum 5,000 components.');
  const ids = new Set<string>();
  return raw.components.map((v: any) => {
    const id = cleanText(v.id, 100), name = cleanText(v.name, 150);
    if (!id || !name || ids.has(id)) throw Error('Missing or duplicate component ID/name.');
    ids.add(id);
    if (!Array.isArray(v.assets) || !v.assets.length || v.assets.length > 8) throw Error('Each component needs 1–8 CAD assets.');
    const units = Object.hasOwn(UNIT_MM, v.units) ? v.units : null;
    const specs: Record<string, string> = Object.create(null);
    for (const [k, value] of Object.entries(v.specifications || {}).slice(0, 50)) if (!['__proto__', 'constructor', 'prototype'].includes(k)) specs[cleanText(k, 80)] = cleanText(value, 500);
    let dimensions;
    if (v.dimensions && Number.isFinite(v.dimensions.width) && Number.isFinite(v.dimensions.height) && v.dimensions.width >= 0 && v.dimensions.height >= 0) dimensions = { width: v.dimensions.width, height: v.dimensions.height };
    return { id, name, sourceId: source.id, manufacturer: cleanText(v.manufacturer, 150) || source.name, partNumber: cleanText(v.partNumber, 100), category: cleanText(v.category, 80) || source.category, description: cleanText(v.description, 2000), material: cleanText(v.material, 150), connectionType: cleanText(v.connectionType, 150), revision: cleanText(v.revision, 100) || 'Unspecified', units, productUrl: v.productUrl ? publicURL(v.productUrl) : source.url, license: cleanText(v.license, 1000), specifications: specs, dimensions, assets: v.assets.map((a: any) => ({ format: cleanText(a.format, 20).toLowerCase(), url: publicURL(a.url) })) };

  });

}
export class LibrarySourceRegistry {
  readonly key = 'antigravity-online-catalog-sources-v1'; sources: LibrarySource[];
  constructor(defaults: LibrarySource[]) {
    this.sources = defaults;
    try {
      const raw = localStorage.getItem(this.key);
      if (raw) {
        const saved = JSON.parse(raw);
        if (!Array.isArray(saved) || saved.length > 200) throw Error();
        this.sources = saved.map(sourceDefinition);
      }
    } catch {
      /* invalid stored configuration uses defaults */
    }
  }
  save(source: LibrarySource) {
    const next = sourceDefinition(source);
    const items = this.sources.filter(s => s.id !== next.id);
    if (items.some(s => s.url === next.url)) throw Error('This catalog URL is already registered.');
    if (items.length >= 200) throw Error('Source limit reached (200).');
    items.push(next);
    this.write(items);
  }
  remove(id: string) {
    this.write(this.sources.filter(s => s.id !== id));
  }
  private write(items: LibrarySource[]) {
    localStorage.setItem(this.key, JSON.stringify(items));
    this.sources = items;
  }
}
/** Session-only registry. Components/assets are deliberately not a personal library. */
export class ComponentRegistry {
private items = new Map<string, CatalogComponent[]>(); replace(source: string, items: CatalogComponent[]) {
    if (this.all().length - (this.items.get(source)?.length || 0) + items.length > 20000) throw Error('Session catalog limit is 20,000 components. Remove a source or reload to release metadata.');
    this.items.set(source, items);
  } remove(source: string) {
    this.items.delete(source);
  } all() {
    return [...this.items.values()].flat();
  }
}
export class CatalogAdapterRegistry {
private adapters = new Map<SourceKind, CatalogAdapter>(); register(a: CatalogAdapter) {
    if (a.version !== 1) throw Error('Unsupported adapter version.');
    this.adapters.set(a.kind, a);
  } get(kind: SourceKind) {
    const a = this.adapters.get(kind);
    if (!a) throw Error('This source supports catalog browsing and assisted import only.');
    return a;
  }
}
export async function fetchPublicText(url: string, signal: AbortSignal, max = 8 * 1024 * 1024): Promise<string> {
  const response = await fetch(publicURL(url), { signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store' });
  if (!response.ok) throw Error(response.status === 401 || response.status === 403 ? 'Catalog requires authentication. Use its website; no credentials are stored in CAD Studio.' : `Catalog returned HTTP ${response.status}.`);
  if (Number(response.headers.get('content-length')) > max) throw Error('Download exceeds the size limit.');
  if (!response.body) throw Error('Empty download.');
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw Error('Download exceeds the size limit.');
      chunks.push(value);
    }
  } catch (e) {
    await reader.cancel().catch(() => {
    });
    throw e;
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const b of chunks) {
    bytes.set(b, at);
    at += b.length;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);

}
export const publicManifestAdapter: CatalogAdapter = {
version: 1, kind: 'manifest', async load(source, signal) {
    return parseManifest(JSON.parse(await fetchPublicText(source.url, signal, 4 * 1024 * 1024)), source);
  }
};
export const unitFactor = (source: PhysicalUnit, target: string) => {
  if (!Object.hasOwn(UNIT_MM, source) || !Object.hasOwn(UNIT_MM, target)) throw Error('Confirm physical source and drawing units before insertion.');
  return UNIT_MM[source] / UNIT_MM[target as PhysicalUnit];
};
