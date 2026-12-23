export type YUnit = 'Abs' | '%T' | 'T' | 'd1' | 'd2' | 'arb';

export type SourceFormat = 'a2r' | 'dx' | 'csv' | 'dpt' | 'txt' | 'xy' | 'spc' | 'demo';

export type PlotMode = 'overlay' | 'stack';

export type CursorTool =
  | 'zoom'
  | 'pan'
  | 'integrate'
  | 'baselineAnchor'
  | 'select'
  | 'rect'
  | 'line'
  | 'text';

export type ActiveSection = 'spectra' | 'library' | 'batch' | 'compare';

export type ProcessCategory = 'baseline' | 'smooth' | 'optics' | 'arithmetic' | 'peaks' | 'annotate';

export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'dashdot' | 'longdash' | 'dashdotdot';

export const LINE_STYLE_OPTIONS: { id: LineStyle; label: string; dash: number[] }[] = [
  { id: 'solid', label: 'Сплошная', dash: [] },
  { id: 'dashed', label: 'Пунктир', dash: [8, 5] },
  { id: 'dotted', label: 'Точки', dash: [2, 4] },
  { id: 'dashdot', label: 'Штрих-пунктир', dash: [10, 4, 2, 4] },
  { id: 'longdash', label: 'Длинный пунктир', dash: [16, 6] },
  { id: 'dashdotdot', label: 'Штрих-две точки', dash: [10, 4, 2, 3, 2, 4] },
];

export function getLineDashPattern(style: LineStyle | undefined, lineWidth = 1.6): number[] {
  const scale = Math.max(0.75, lineWidth / 1.6);
  const found = LINE_STYLE_OPTIONS.find((o) => o.id === style);
  if (!found || found.dash.length === 0) return [];
  return found.dash.map((v) => Number((v * scale).toFixed(1)));
}

export interface RectAnnotation {
  id: string;
  type: 'rect';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  lineWidth: number;
  lineStyle: LineStyle;
  fillOpacity: number; // 0..0.4
}

export interface LineAnnotation {
  id: string;
  type: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  lineWidth: number;
  lineStyle: LineStyle;
  arrowEnd: boolean;
}

export interface TextAnnotation {
  id: string;
  type: 'text';
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
  bold: boolean;
  background: boolean;
}

export type PlotAnnotation = RectAnnotation | LineAnnotation | TextAnnotation;

export interface AnnotationStyleDefaults {
  color: string;
  lineWidth: number;
  lineStyle: LineStyle;
  fillOpacity: number;
  arrowEnd: boolean;
  fontSize: number;
  bold: boolean;
  background: boolean;
}

export type BottomTab = 'peaks' | 'predict' | 'integrals' | 'compare' | 'metadata';

export interface Peak {
  index: number;
  wavenumber: number;
  intensity: number;
  prominence: number;
  assignment?: string;
  shortAssignment?: string;
  groupLabel?: string;
  expectedCenter?: number;
  deltaCm?: number;
}

export interface IntegralRegion {
  id: string;
  xStart: number;
  xEnd: number;
  area: number;
  baselineArea: number;
  netArea: number;
  peakMaxX: number;
  peakMaxY: number;
  baselineMode: 'linear' | 'zero';
}

export interface HistoryStep {
  id: string;
  label: string;
  timestamp: number;
  x: Float64Array;
  y: Float64Array;
  yUnit: YUnit;
}

export interface A2RCandidateStream {
  id: string;
  label: string;
  container: string;
  streamName?: string;
  byteOffset: number;
  pointCount: number;
  dtype: 'float32' | 'float64' | 'int32' | 'spc' | 'ascii';
  endian: 'LE' | 'BE';
  xStart: number;
  xEnd: number;
  yUnit: YUnit;
  x: Float64Array;
  y: Float64Array;
  confidence: number;
  notes: string;
}

export interface A2RInspectionData {
  fileName: string;
  fileSize: number;
  rawBuffer: ArrayBuffer;
  containerType: 'OLE2/CFB' | 'ZIP' | 'SPC' | 'XML/Text' | 'Binary';
  streams: { name: string; size: number }[];
  candidates: A2RCandidateStream[];
  selectedCandidateId: string;
  extractedMetadata: Record<string, string>;
}

export interface Spectrum {
  id: string;
  name: string;
  fileName: string;
  sourceFormat: SourceFormat;
  color: string;
  lineWidth?: number;
  lineStyle?: LineStyle;
  visible: boolean;
  selected: boolean;
  x: Float64Array;
  y: Float64Array;
  yUnit: YUnit;
  original: {
    x: Float64Array;
    y: Float64Array;
    yUnit: YUnit;
  };
  history: HistoryStep[];
  metadata: Record<string, string>;
  peaks: Peak[];
  integrals: IntegralRegion[];
  rawA2R?: A2RInspectionData;
}

export interface PreviewOverlay {
  type: 'baseline' | 'transformed' | 'subtraction';
  label: string;
  spectrumId: string;
  x: Float64Array;
  y: Float64Array;
  color?: string;
}

export interface ViewBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface ParsedFileResult {
  spectra: Omit<Spectrum, 'id' | 'color' | 'visible' | 'selected'>[];
  warnings: string[];
  a2rInspection?: A2RInspectionData;
}

export const SCIENTIFIC_PALETTE = [
  '#1D4ED8', // Cobalt
  '#DC2626', // Crimson
  '#1E6B3B', // Pistachio Emerald
  '#D97706', // Amber
  '#7C3AED', // Indigo Violet
  '#0891B2', // Teal
  '#334155', // Graphite
  '#BE185D', // Magenta-Rose
];
