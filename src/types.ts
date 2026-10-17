// --- TypeScript Interface Definitions for Antigravity 2D CAD Studio ---

export type UnitType = 'mm' | 'm' | 'in' | 'ft' | 'unitless';

export interface Point {
  bulge?: number;
  x: number;
  y: number;
}

export interface BBox {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

export interface Layer {
  id: string;
  name: string;
  color: string;
  lineWidth: number;
  lineType: string;
  visible: boolean;
  frozen: boolean;
  locked: boolean;
}

export interface DimStyle {
  arrowStyle?: 'closedFilled' | 'open30' | 'architecturalTick' | 'dot' | 'origin';
  arrowSize?: number;
  textHeight?: number;
  textOffset?: number;
  extLineOffset?: number;
  extLineExtension?: number;
  precision?: number;
  units?: UnitType;
  unitFormat?: 'decimal' | 'fractional' | 'architectural';
  dualUnits?: boolean;
  dualPrecision?: number;
  prefix?: string;
  suffix?: string;
  scaleFactor?: number;
  textColor?: string | null;
  dimLineColor?: string | null;
  leaderArrowStyle?: string;
  leaderArrowSize?: number;
  leaderLandingLength?: number;
}

export interface CadSettings {
  grid: boolean;
  gridSnap?: boolean;
  gridSize?: number;
  snap: boolean;
  osnap: boolean;
  otrack: boolean;
  ortho: boolean;
  showLineweights?: boolean;
  majorGridSize?: number;
  minorGridSize?: number;
  snapDist?: number;
  units: UnitType;
  unitPrecision?: number;
  unitFormat: string;
  dimUnit?: string;
  dimScale?: number;
  dimSuffix?: string;
  dimPrecision?: number;
  dimPrintUnit?: string;
  dimStyle?: DimStyle;
  currentDimStyle?: string;
  currentMLeaderStyle?: string;
  currentHatchPattern?: string;
  currentHatchScale?: number;
  currentHatchAngle?: number;
  osnaps?: Record<string, boolean>;
  snaps?: Record<string, boolean>;
  [key: string]: any;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface BaseEntity {
  id: string;
  type: string;
  layer: string;
  color: string | null;
  lineWidth: number | null;
  lineType?: string;
  lineTypeScale?: number;
}

export interface LineEntity extends BaseEntity {
  type: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PolylineEntity extends BaseEntity {
  type: 'polyline';
  points: Point[];
  closed: boolean;
}

export interface RectangleEntity extends BaseEntity {
  type: 'rectangle';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CircleEntity extends BaseEntity {
  type: 'circle';
  cx: number;
  cy: number;
  r: number;
}

export interface ArcEntity extends BaseEntity {
  type: 'arc';
  cx: number;
  cy: number;
  r: number;
  startAngle: number;
  endAngle: number;
  ccw: boolean;
}

export interface TextEntity extends BaseEntity {
  type: 'text';
  x: number;
  y: number;
  text: string;
  height: number;
  rotation: number;
}

export interface EllipseEntity extends BaseEntity {
  type: 'ellipse';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotation: number;
}

export interface SplineEntity extends BaseEntity {
  type: 'spline';
  points: Point[];
  closed?: boolean;
}

export interface XLineEntity extends BaseEntity {
  type: 'xline';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RayEntity extends BaseEntity {
  type: 'ray';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PointEntity extends BaseEntity {
  type: 'point';
  x: number;
  y: number;
}

export interface DimensionEntity extends BaseEntity {
  type: 'dimension';
  dimType: 'aligned' | 'linear' | 'radial' | 'diameter' | 'angular' | 'ordinate' | 'arclength';
  linearOrientation?: 'horizontal' | 'vertical';
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  offsetDist?: number;
  dimX?: number | null;
  dimY?: number | null;
  cx?: number;
  cy?: number;
  r?: number;
  angle?: number;
  startAngle?: number;
  endAngle?: number;
  ccw?: boolean;
  ordinateAxis?: 'X' | 'Y' | 'x' | 'y';
  targetEntityId?: string | null;
  styleOverrides?: Partial<DimStyle>;
}

export interface LeaderEntity extends BaseEntity {
  type: 'leader';
  points: Point[];
  text: string;
  arrowStyle: string;
  arrowSize: number;
  textHeight: number;
  landingLength: number;
  textColor?: string | null;
}

export interface HatchEntity extends BaseEntity {
  type: 'hatch';
  pattern: string;
  scale: number;
  angle: number;
  boundary?: Point[];
  boundaryPoints?: Point[];
  extraBoundaries?: Point[][];
  boundaryEntityId?: string | null;
  boundaryId?: string | null;
}

export interface InsertEntity extends BaseEntity {
  mirrored?: boolean;
  type: 'insert';
  blockName: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

export type CadEntity =
  | LineEntity
  | PolylineEntity
  | RectangleEntity
  | CircleEntity
  | ArcEntity
  | EllipseEntity
  | SplineEntity
  | XLineEntity
  | RayEntity
  | PointEntity
  | TextEntity
  | DimensionEntity
  | LeaderEntity
  | HatchEntity
  | InsertEntity;

export interface GripPoint {
  x: number;
  y: number;
  type: string;
  entId: string;
  index?: number;
}

export interface SnapPoint {
  x: number;
  y: number;
  type: string;
  dist?: number;
  label?: string;
  angle?: number;
  refPt?: Point;
}

export interface CommandPromptAction {
  label: string;
  callback: () => void;
}
