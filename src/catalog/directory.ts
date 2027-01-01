import type { LibrarySource } from './model';
// Website links, NOT API integrations. CAD formats and access depend on the supplier.
const entries = [
  ['McMaster-Carr', 'https://www.mcmaster.com/cad-models/', 'General hardware', 'Browse parts and download permitted CAD. Its authenticated API requires a separate approved server integration.'],
  ['MISUMI', 'https://www.misumiusa.com/', 'General hardware', 'Browse the supplier catalog; download availability and sign-in depend on the product.'],
  ['Hilti', 'https://www.hilti.com/', 'Fasteners', 'Supplier product and technical resources.'],
  ['TraceParts', 'https://www.traceparts.com/', 'Mechanical', 'CAD catalog; supplier terms and sign-in may apply.'],
  ['3Dfindit / CADENAS', 'https://www.3dfindit.com/', 'Mechanical', 'CAD catalog; supplier terms and sign-in may apply.'],
  ['3D ContentCentral', 'https://www.3dcontentcentral.com/', 'Mechanical', 'Browse supplier CAD; registration may be required.'],
  ['MTC Solutions', 'https://mtcsolutions.com/products/apex-overview/', 'Mass Timber', 'Mass timber connection products. Consult product technical data for available 2D CAD.'],
  ['Rothoblaas', 'https://www.rothoblaas.com/', 'Mass Timber', 'Timber connectors and fasteners; BIM/CAD resources depend on product.'],
  ['Simpson Strong-Tie', 'https://www.strongtie.co.uk/en-UK/bim-cad-library', 'Mass Timber', 'BIM and CAD drawing library; use the appropriate regional product documentation.'],
  ['Nordic Structures', 'https://www.nordic.ca/en/products', 'Mass Timber', 'Engineered wood product information; request compatible drawings when not provided.'],
  ['Element5', 'https://elementfive.co/', 'Mass Timber', 'CLT and glulam products and technical resources.'],
  ['Stora Enso', 'https://www.storaenso.com/en/products/mass-timber-construction', 'Mass Timber', 'Mass timber product information and resources.'],
  ['BIMobject', 'https://www.bimobject.com/', 'Architectural', 'BIM catalog. Most BIM formats require conversion before 2D insertion.'],
  ['CADdetails', 'https://www.caddetails.com/', 'Architectural', 'CAD/BIM supplier catalog; access and permitted use depend on supplier.']
];
export const manufacturerDirectory: LibrarySource[] = entries.map(([name, url, category, description], i) => ({ version: 1, id: 'directory-' + i, name, url, category, description, kind: 'website' }));
