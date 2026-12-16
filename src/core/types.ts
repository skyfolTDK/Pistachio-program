export type YUnit = 'Abs' | '%T' | 'T' | 'd1' | 'd2' | 'arb';

export type SourceFormat = 'a2r' | 'dx' | 'csv' | 'dpt' | 'txt' | 'xy' | 'spc' | 'demo';

export type PlotMode = 'overlay' | 'stack';

export type CursorTool = 'zoom' | 'pan' | 'integrate' | 'baselineAnchor';

export type ActiveSection = 'spectra' | 'process' | 'batch' | 'compare';

export type ProcessCategory = 'baseline' | 'smooth' | 'optics' | 'arithmetic' | 'peaks';

export type BottomTab = 'peaks' | 'integrals' | 'compare' | 'metadata';

export interface Peak {
  index: number;
  wavenumber: number;
  intensity: number;
  prominence: number;
  assignment?: string;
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
