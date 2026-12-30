export type ShapeType =
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'text'
  | 'frame';

export type Tool =
  | 'select'
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'connector'
  | 'text'
  | 'frame'
  | 'pan';

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'rotate';

export type AnchorSide = 'top' | 'right' | 'bottom' | 'left';

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';

export type ConnectorRoute = 'curved' | 'straight' | 'orthogonal';

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Viewport {
  panX: number;
  panY: number;
  zoom: number; // strictly clamped to [0.1, 8.0]
}

export interface Shape {
  id: string;
  type: ShapeType;
  x: number; // world-space top-left
  y: number;
  width: number; // clamped >= 2px
  height: number;
  rotation: number; // degrees, clockwise around center
  fill: string;
  stroke: string;
  strokeWidth: number;
  strokeStyle?: StrokeStyle;
  cornerRadius?: number;
  opacity?: number; // 0.05 to 1
  zIndex: number;
  text?: string;
  fontSize?: number;
  name?: string;
  locked?: boolean;
  hidden?: boolean;
  groupId?: string | null;
  /** For lines: direction from top-left to bottom-right vs bottom-left to top-right */
  lineFlipY?: boolean;
}

export interface Connector {
  id: string;
  sourceId: string;
  targetId: string;
  sourceAnchor: AnchorSide | 'auto';
  targetAnchor: AnchorSide | 'auto';
  route: ConnectorRoute;
  stroke: string;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  label?: string;
  arrowEnd: boolean;
}

export interface SnapGuide {
  axis: 'x' | 'y';
  position: number;
  start: number;
  end: number;
  ticks: Point[];
  label?: string;
}

export interface MeasureLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
}

export interface RenderStats {
  totalShapes: number;
  drawnShapes: number;
  culledShapes: number;
  activeCells: number;
  connectorsCount: number;
  frameTimeMs: number;
  zoomPct: number;
}

export interface Command {
  id: string;
  label: string;
  execute: () => void;
  undo: () => void;
}

export interface HandleDescriptor {
  id: HandleId;
  world: Point;
  screen: Point;
  cursor: string;
}

export interface PrismDocumentState {
  shapes: Shape[];
  connectors?: Connector[];
  viewport: Viewport;
  updatedAt: number;
}
