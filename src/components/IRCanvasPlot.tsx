import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Upload, FlaskConical } from 'lucide-react';
import type {
  AnnotationStyleDefaults,
  CursorTool,
  PlotAnnotation,
  PlotMode,
  PreviewOverlay,
  Spectrum,
  ViewBounds,
} from '../core/types';
import { getLineDashPattern } from '../core/types';
import type { AppTheme } from '../core/themes';
import { interpolateY } from '../core/math/spectralMath';
import { computeScaleBar, computeStackLayout } from '../core/stackLayout';
import { useI18n } from '../core/i18n';

interface IRCanvasPlotProps {
  spectra: Spectrum[];
  activeSpectrumId: string | null;
  bounds: ViewBounds;
  onBoundsChange: (next: ViewBounds) => void;
  onResetZoom: () => void;
  invertedX: boolean;
  plotMode: PlotMode;
  stackAutoSpacing: boolean;
  stackOffset: number;
  stackScaleBar: number | 'auto';
  normalizeView: boolean;
  showGrid: boolean;
  showPeaks: boolean;
  showPeakAssignments?: boolean;
  showIntegrals: boolean;
  cursorTool: CursorTool;
  previewOverlay: PreviewOverlay | null;
  baselineAnchors: number[];
  annotations: PlotAnnotation[];
  selectedAnnotationId: string | null;
  annotationDefaults: AnnotationStyleDefaults;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (ann: PlotAnnotation) => void;
  onUpdateAnnotation: (id: string, patch: Partial<PlotAnnotation>) => void;
  onDeleteAnnotation: (id: string) => void;
  onAddBaselineAnchor: (wn: number) => void;
  onAddIntegral: (xStart: number, xEnd: number) => void;
  onOpenFilesClick: () => void;
  onLoadDemo: () => void;
  onDropFiles: (files: FileList) => void;
  onSelectActive?: (id: string) => void;
  theme: AppTheme;
}

const PAD_BASE = { top: 20, right: 24, bottom: 48 };

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(30, 64, 175, ${alpha})`;
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function computeNiceTicks(min: number, max: number, approxCount: number): number[] {
  const span = max - min;
  if (span <= 0 || !Number.isFinite(span)) return [min];
  const rawStep = span / Math.max(1, approxCount);
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  let step = mag;
  if (norm <= 1.5) step = 1 * mag;
  else if (norm <= 3) step = 2 * mag;
  else if (norm <= 7) step = 5 * mag;
  else step = 10 * mag;

  const first = Math.ceil(min / step) * step;
  const ticks: number[] = [];
  for (let v = first; v <= max + step * 1e-4; v += step) {
    ticks.push(Number(v.toPrecision(10)));
  }
  return ticks;
}

export const IRCanvasPlot: React.FC<IRCanvasPlotProps> = ({
  spectra,
  activeSpectrumId,
  bounds,
  onBoundsChange,
  onResetZoom,
  invertedX,
  plotMode,
  stackAutoSpacing,
  stackOffset,
  stackScaleBar,
  normalizeView,
  showGrid,
  showPeaks,
  showPeakAssignments = false,
  showIntegrals,
  cursorTool,
  previewOverlay,
  baselineAnchors,
  annotations,
  selectedAnnotationId,
  annotationDefaults,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onAddBaselineAnchor,
  onAddIntegral,
  onOpenFilesClick,
  onLoadDemo,
  onDropFiles,
  onSelectActive,
  theme,
}) => {
  const { lang, t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inlineInputRef = useRef<HTMLInputElement>(null);
  const [size, setSize] = useState({ width: 900, height: 480 });
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Редактор текстовой подписи прямо поверх графика
  const [textEditor, setTextEditor] = useState<{
    id: string | null; // null = создание новой подписи
    px: number;
    py: number;
    x: number;
    y: number;
    value: string;
  } | null>(null);

  const [hoverInfo, setHoverInfo] = useState<{
    px: number;
    py: number;
    wn: number;
    yVal: number;
    snappedY: number | null;
    snappedPy: number | null;
    spectrumId: string | null;
    spectrumName: string | null;
    spectrumColor: string | null;
    spectrumUnit: string | null;
  } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    mode: 'zoom' | 'pan' | 'integrate' | 'rect' | 'line' | 'moveAnnotation';
    startPx: number;
    startPy: number;
    currPx: number;
    currPy: number;
    startBounds: ViewBounds;
    shiftKey?: boolean;
    annotationId?: string;
    origAnn?: PlotAnnotation;
  } | null>(null);

  const [dragVisual, setDragVisual] = useState<{
    mode: 'zoom' | 'integrate' | 'rect' | 'line';
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  useEffect(() => {
    if (textEditor) {
      setTimeout(() => inlineInputRef.current?.focus(), 0);
    }
  }, [textEditor]);

  // Удаление выбранной аннотации клавишей Delete / Backspace
  useEffect(() => {
    if (!selectedAnnotationId || textEditor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onDeleteAnnotation(selectedAnnotationId);
      } else if (e.key === 'Escape') {
        onSelectAnnotation(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedAnnotationId, textEditor, onDeleteAnnotation, onSelectAnnotation]);

  const visibleSpectra = useMemo(() => spectra.filter((s) => s.visible), [spectra]);
  const activeSpectrum = useMemo(
    () => visibleSpectra.find((s) => s.id === activeSpectrumId) ?? visibleSpectra[0] ?? null,
    [visibleSpectra, activeSpectrumId]
  );

  // Отступ слева компактнее в режиме Stack (нет числовых делений оси Y — только название оси)
  const padLeft = plotMode === 'stack' ? 40 : 68;
  const plotW = Math.max(10, size.width - padLeft - PAD_BASE.right);
  const plotH = Math.max(10, size.height - PAD_BASE.top - PAD_BASE.bottom);

  // Единая раскладка Stack (общий масштаб Y + авто/ручные сдвиги)
  const stackLayout = useMemo(
    () =>
      plotMode === 'stack'
        ? computeStackLayout(
            visibleSpectra,
            normalizeView,
            stackAutoSpacing,
            stackOffset,
            invertedX,
            bounds.xMin,
            bounds.xMax
          )
        : null,
    [plotMode, visibleSpectra, normalizeView, stackAutoSpacing, stackOffset, invertedX, bounds.xMin, bounds.xMax]
  );

  // Трансформации отображения для каждой видимой кривой (общие для Overlay и Stack)
  const displayTransforms = useMemo(() => {
    const map = new Map<string, { min: number; span: number; rawMin: number; rawMax: number; yOffset: number }>();
    visibleSpectra.forEach((sp) => {
      if (stackLayout) {
        const st = stackLayout.transforms.get(sp.id);
        if (st) {
          map.set(sp.id, {
            min: normalizeView ? st.rawMin : 0,
            span: normalizeView ? st.rawSpan : 1,
            rawMin: st.rawMin,
            rawMax: st.rawMax,
            yOffset: st.yOffset,
          });
          return;
        }
      }
      let rawMin = Infinity;
      let rawMax = -Infinity;
      for (let i = 0; i < sp.y.length; i++) {
        if (sp.y[i] < rawMin) rawMin = sp.y[i];
        if (sp.y[i] > rawMax) rawMax = sp.y[i];
      }
      if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
        rawMin = 0;
        rawMax = 1;
      }
      const min = normalizeView ? rawMin : 0;
      const max = normalizeView ? rawMax : 1;
      const span = max - min || 1;
      map.set(sp.id, { min, span, rawMin, rawMax, yOffset: 0 });
    });
    return map;
  }, [visibleSpectra, normalizeView, stackLayout]);

  // Observe container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 50 && rect.height > 50) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const wnToPx = useCallback(
    (wn: number) => {
      const t = (wn - bounds.xMin) / (bounds.xMax - bounds.xMin || 1);
      return padLeft + (invertedX ? 1 - t : t) * plotW;
    },
    [bounds.xMin, bounds.xMax, invertedX, padLeft, plotW]
  );

  const pxToWn = useCallback(
    (px: number) => {
      const t = (px - padLeft) / plotW;
      const frac = invertedX ? 1 - t : t;
      return bounds.xMin + frac * (bounds.xMax - bounds.xMin);
    },
    [bounds.xMin, bounds.xMax, invertedX, padLeft, plotW]
  );

  const valToPy = useCallback(
    (val: number) => {
      const t = (val - bounds.yMin) / (bounds.yMax - bounds.yMin || 1);
      return PAD_BASE.top + (1 - t) * plotH;
    },
    [bounds.yMin, bounds.yMax, plotH]
  );

  const pyToVal = useCallback(
    (py: number) => {
      const t = 1 - (py - PAD_BASE.top) / plotH;
      return bounds.yMin + t * (bounds.yMax - bounds.yMin);
    },
    [bounds.yMin, bounds.yMax, plotH]
  );

  // Преобразование исходного Y спектра в координату единого поля
  const mapSpectrumY = useCallback(
    (spId: string, rawY: number) => {
      const tr = displayTransforms.get(spId);
      if (!tr) return rawY;
      return (normalizeView ? (rawY - tr.min) / tr.span : rawY) + tr.yOffset;
    },
    [displayTransforms, normalizeView]
  );

  // Найти ближайшую к курсору кривую по вертикали в режиме Stack
  const findNearestStackSpectrum = useCallback(
    (wn: number, py: number) => {
      let bestSp: Spectrum | null = null;
      let bestRawY = 0;
      let bestPy = 0;
      let bestDist = Infinity;

      for (const sp of visibleSpectra) {
        if (sp.x.length === 0) continue;
        const rawY = interpolateY(sp.x, sp.y, wn);
        const dispPy = valToPy(mapSpectrumY(sp.id, rawY));
        const dist = Math.abs(dispPy - py);
        if (dist < bestDist) {
          bestDist = dist;
          bestSp = sp;
          bestRawY = rawY;
          bestPy = dispPy;
        }
      }
      return bestSp ? { spectrum: bestSp, rawY: bestRawY, snappedPy: bestPy } : null;
    },
    [visibleSpectra, valToPy, mapSpectrumY]
  );

  // Поиск аннотации под курсором (сначала сверху стека отрисовки)
  const hitTestAnnotation = useCallback(
    (px: number, py: number): PlotAnnotation | null => {
      for (let i = annotations.length - 1; i >= 0; i--) {
        const ann = annotations[i];
        if (ann.type === 'text') {
          const tx = wnToPx(ann.x);
          const ty = valToPy(ann.y);
          const estW = Math.max(28, ann.text.length * ann.fontSize * 0.62 + 12);
          const estH = ann.fontSize + 10;
          if (px >= tx - 6 && px <= tx + estW && py >= ty - estH + 4 && py <= ty + 8) {
            return ann;
          }
        } else if (ann.type === 'line') {
          const x1 = wnToPx(ann.x1);
          const y1 = valToPy(ann.y1);
          const x2 = wnToPx(ann.x2);
          const y2 = valToPy(ann.y2);
          if (pointToSegmentDist(px, py, x1, y1, x2, y2) <= 9) {
            return ann;
          }
        } else if (ann.type === 'rect') {
          const rx1 = Math.min(wnToPx(ann.x1), wnToPx(ann.x2));
          const rx2 = Math.max(wnToPx(ann.x1), wnToPx(ann.x2));
          const ry1 = Math.min(valToPy(ann.y1), valToPy(ann.y2));
          const ry2 = Math.max(valToPy(ann.y1), valToPy(ann.y2));
          const inside = px >= rx1 - 6 && px <= rx2 + 6 && py >= ry1 - 6 && py <= ry2 + 6;
          if (inside) return ann;
        }
      }
      return null;
    },
    [annotations, wnToPx, valToPy]
  );

  // Main HiDPI Canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Фон поля графика с учётом выбранной темы
    ctx.fillStyle = theme.plotBg;
    ctx.fillRect(0, 0, size.width, size.height);

    const xTicks = computeNiceTicks(bounds.xMin, bounds.xMax, Math.max(4, Math.floor(plotW / 110)));
    const yTicks =
      plotMode === 'overlay'
        ? computeNiceTicks(bounds.yMin, bounds.yMax, Math.max(4, Math.floor(plotH / 70)))
        : [];

    // 2. Координатная сетка (в Stack — только вертикальные линии по волновым числам)
    if (showGrid) {
      ctx.strokeStyle = theme.gridColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const xt of xTicks) {
        const x = Math.round(wnToPx(xt)) + 0.5;
        if (x >= padLeft && x <= padLeft + plotW) {
          ctx.moveTo(x, PAD_BASE.top);
          ctx.lineTo(x, PAD_BASE.top + plotH);
        }
      }
      if (plotMode === 'overlay') {
        for (const yt of yTicks) {
          const y = Math.round(valToPy(yt)) + 0.5;
          if (y >= PAD_BASE.top && y <= PAD_BASE.top + plotH) {
            ctx.moveTo(padLeft, y);
            ctx.lineTo(padLeft + plotW, y);
          }
        }
      }
      ctx.stroke();

      if (plotMode === 'overlay' && bounds.yMin < 0 && bounds.yMax > 0) {
        const zy = Math.round(valToPy(0)) + 0.5;
        ctx.strokeStyle = theme.zeroLineColor;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(padLeft, zy);
        ctx.lineTo(padLeft + plotW, zy);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 3. Обрезанная область единого поля графика
    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, PAD_BASE.top, plotW, plotH);
    ctx.clip();

    // 3a. Пользовательские зоны выделения (прямоугольники) под кривыми для чистой читаемости
    for (const ann of annotations) {
      if (ann.type !== 'rect') continue;
      const x1 = wnToPx(ann.x1);
      const x2 = wnToPx(ann.x2);
      const y1 = valToPy(ann.y1);
      const y2 = valToPy(ann.y2);
      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);

      if (ann.fillOpacity > 0) {
        ctx.fillStyle = hexToRgba(ann.color, ann.fillOpacity);
        ctx.fillRect(rx, ry, rw, rh);
      }

      ctx.strokeStyle = ann.color;
      ctx.lineWidth = ann.lineWidth;
      ctx.setLineDash(getLineDashPattern(ann.lineStyle, ann.lineWidth));
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);

      if (ann.id === selectedAnnotationId) {
        const corners = [
          [rx, ry],
          [rx + rw, ry],
          [rx, ry + rh],
          [rx + rw, ry + rh],
        ];
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 1.5;
        for (const [cx, cy] of corners) {
          ctx.fillRect(cx - 3.5, cy - 3.5, 7, 7);
          ctx.strokeRect(cx - 3.5, cy - 3.5, 7, 7);
        }
      }
    }

    // 3b. Заливка площадей интегрирования
    if (showIntegrals) {
      for (const sp of visibleSpectra) {
        if (sp.integrals.length === 0) continue;
        for (const reg of sp.integrals) {
          const y0 = interpolateY(sp.x, sp.y, reg.xStart);
          const y1 = interpolateY(sp.x, sp.y, reg.xEnd);
          const base0 = reg.baselineMode === 'linear' ? y0 : 0;
          const base1 = reg.baselineMode === 'linear' ? y1 : 0;

          ctx.beginPath();
          ctx.moveTo(wnToPx(reg.xStart), valToPy(mapSpectrumY(sp.id, base0)));
          ctx.lineTo(wnToPx(reg.xStart), valToPy(mapSpectrumY(sp.id, y0)));
          for (let i = 0; i < sp.x.length; i++) {
            if (sp.x[i] > reg.xStart && sp.x[i] < reg.xEnd) {
              ctx.lineTo(wnToPx(sp.x[i]), valToPy(mapSpectrumY(sp.id, sp.y[i])));
            }
          }
          ctx.lineTo(wnToPx(reg.xEnd), valToPy(mapSpectrumY(sp.id, y1)));
          ctx.lineTo(wnToPx(reg.xEnd), valToPy(mapSpectrumY(sp.id, base1)));
          ctx.closePath();

          ctx.fillStyle = `${sp.color}24`;
          ctx.fill();

          ctx.strokeStyle = sp.color;
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(wnToPx(reg.xStart), valToPy(mapSpectrumY(sp.id, base0)));
          ctx.lineTo(wnToPx(reg.xEnd), valToPy(mapSpectrumY(sp.id, base1)));
          ctx.stroke();
          ctx.setLineDash([]);

          const midX = wnToPx((reg.xStart + reg.xEnd) / 2);
          const midY = valToPy(mapSpectrumY(sp.id, (reg.peakMaxY + (base0 + base1) / 2) / 2));
          ctx.font = `500 10px ${theme.canvasMonoFont}`;
          ctx.fillStyle = theme.labelColor;
          ctx.textAlign = 'center';
          ctx.fillText(`S=${reg.netArea.toFixed(2)}`, midX, midY);
        }
      }
    }

    // 3c. Кривые спектров с индивидуальными цветом, толщиной и типом линии
    for (const sp of visibleSpectra) {
      if (sp.x.length < 2) continue;
      const isActive = sp.id === activeSpectrum?.id;
      const lw = sp.lineWidth ?? (isActive ? 1.9 : 1.5);
      const dash = getLineDashPattern(sp.lineStyle, lw);

      ctx.beginPath();
      let started = false;
      const n = sp.x.length;
      for (let i = 0; i < n; i++) {
        const xi = sp.x[i];
        if (xi < bounds.xMin && i + 1 < n && sp.x[i + 1] < bounds.xMin) continue;
        if (xi > bounds.xMax && i > 0 && sp.x[i - 1] > bounds.xMax) break;

        const px = wnToPx(xi);
        const py = valToPy(mapSpectrumY(sp.id, sp.y[i]));
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.strokeStyle = sp.color;
      ctx.lineWidth = lw;
      ctx.lineCap = sp.lineStyle === 'dotted' ? 'round' : 'butt';
      ctx.setLineDash(dash);
      ctx.globalAlpha = plotMode === 'stack' || isActive || visibleSpectra.length === 1 ? 1 : 0.86;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = 'butt';
      ctx.globalAlpha = 1;
    }

    // 3d. Живой предпросмотр обработки (базовая линия / сглаживание / вычитание)
    if (previewOverlay && previewOverlay.x.length > 1) {
      ctx.beginPath();
      for (let i = 0; i < previewOverlay.x.length; i++) {
        const px = wnToPx(previewOverlay.x[i]);
        const py = valToPy(mapSpectrumY(previewOverlay.spectrumId, previewOverlay.y[i]));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = previewOverlay.color ?? (previewOverlay.type === 'baseline' ? '#DC2626' : theme.accent);
      ctx.lineWidth = 1.75;
      ctx.setLineDash(previewOverlay.type === 'baseline' ? [6, 4] : [3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 3e. Опорные точки ручной базовой линии
    if (activeSpectrum && baselineAnchors.length > 0) {
      for (const wn of baselineAnchors) {
        const yVal = interpolateY(activeSpectrum.x, activeSpectrum.y, wn);
        const px = wnToPx(wn);
        const py = valToPy(mapSpectrumY(activeSpectrum.id, yVal));
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // 3f. Подписи пиков (и кратких отнесений функциональных групп) с защитой от перекрытий
    if (showPeaks) {
      const placedLabels: { x: number; y: number }[] = [];
      ctx.textAlign = 'center';

      for (const sp of visibleSpectra) {
        if (sp.peaks.length === 0) continue;
        const isT = sp.yUnit === '%T' || sp.yUnit === 'T';

        for (const pk of sp.peaks) {
          if (pk.wavenumber < bounds.xMin || pk.wavenumber > bounds.xMax) continue;
          const px = wnToPx(pk.wavenumber);
          const py = valToPy(mapSpectrumY(sp.id, pk.intensity));
          const shortTag = showPeakAssignments ? (pk.shortAssignment || '').trim() : '';
          const labelY = isT
            ? Math.min(PAD_BASE.top + plotH - (shortTag ? 18 : 8), py + 17)
            : Math.max(PAD_BASE.top + (shortTag ? 23 : 13), py - 10);

          const minDx = shortTag ? 46 : 34;
          const minDy = shortTag ? 22 : 13;
          const collides = placedLabels.some((p) => Math.abs(p.x - px) < minDx && Math.abs(p.y - labelY) < minDy);
          if (collides) continue;
          placedLabels.push({ x: px, y: labelY });

          ctx.strokeStyle = sp.color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px, isT ? py + 6 : py - 6);
          ctx.stroke();

          ctx.font = `500 10px ${theme.canvasMonoFont}`;
          const txt = `${Math.round(pk.wavenumber)}`;
          const tw = ctx.measureText(txt).width;
          ctx.fillStyle = theme.plotHalo;
          ctx.fillRect(px - tw / 2 - 2, labelY - 9, tw + 4, 11);
          ctx.fillStyle = theme.labelColor;
          ctx.fillText(txt, px, labelY);

          if (shortTag) {
            ctx.font = `600 9.5px ${theme.canvasSansFont}`;
            const tagY = isT ? labelY + 11 : labelY - 11;
            const tagW = ctx.measureText(shortTag).width;
            ctx.fillStyle = theme.plotHalo;
            ctx.fillRect(px - tagW / 2 - 2, tagY - 8.5, tagW + 4, 10.5);
            ctx.fillStyle = sp.color;
            ctx.fillText(shortTag, px, tagY);
          }
        }
      }
    }

    // 3g. Пользовательские линии/стрелки и текстовые подписи поверх кривых
    for (const ann of annotations) {
      if (ann.type === 'line') {
        const x1 = wnToPx(ann.x1);
        const y1 = valToPy(ann.y1);
        const x2 = wnToPx(ann.x2);
        const y2 = valToPy(ann.y2);

        ctx.strokeStyle = ann.color;
        ctx.lineWidth = ann.lineWidth;
        ctx.setLineDash(getLineDashPattern(ann.lineStyle, ann.lineWidth));
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (ann.arrowEnd) {
          const angle = Math.atan2(y2 - y1, x2 - x1);
          const headLen = Math.max(9, ann.lineWidth * 4.5);
          ctx.fillStyle = ann.color;
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
          ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
          ctx.closePath();
          ctx.fill();
        }

        if (ann.id === selectedAnnotationId) {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = theme.accent;
          ctx.lineWidth = 1.5;
          for (const [cx, cy] of [
            [x1, y1],
            [x2, y2],
          ]) {
            ctx.fillRect(cx - 3.5, cy - 3.5, 7, 7);
            ctx.strokeRect(cx - 3.5, cy - 3.5, 7, 7);
          }
        }
      } else if (ann.type === 'text') {
        if (textEditor && textEditor.id === ann.id) continue;
        const tx = wnToPx(ann.x);
        const ty = valToPy(ann.y);
        ctx.font = `${ann.bold ? '600' : '400'} ${ann.fontSize}px ${theme.canvasSansFont}`;
        ctx.textAlign = 'left';
        const tw = ctx.measureText(ann.text).width;
        const padX = 5;
        const padY = 3;
        const boxH = ann.fontSize + padY * 2;
        const boxTop = ty - ann.fontSize - padY + 2;

        if (ann.background) {
          ctx.fillStyle = theme.plotHalo;
          ctx.fillRect(tx - padX, boxTop, tw + padX * 2, boxH);
        }

        ctx.fillStyle = ann.color;
        ctx.fillText(ann.text, tx, ty);

        if (ann.id === selectedAnnotationId) {
          ctx.strokeStyle = theme.accent;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 2]);
          ctx.strokeRect(tx - padX - 1, boxTop - 1, tw + padX * 2 + 2, boxH + 2);
          ctx.setLineDash([]);
        }
      }
    }

    // 3h. Режим Stack: калиброванный вертикальный масштабный отрезок слева внутри + подписи у каждой кривой
    if (plotMode === 'stack' && stackLayout && visibleSpectra.length > 0) {
      const scaleUnit = activeSpectrum?.yUnit ?? stackLayout.primaryUnit;
      const scaleBar = computeScaleBar({
        ySpan: bounds.yMax - bounds.yMin,
        plotH,
        unit: scaleUnit,
        normalizeView,
        preference: stackScaleBar,
        lang,
      });

      const barX = padLeft + 18;
      const barTop = PAD_BASE.top + 14;
      const barBottom = barTop + scaleBar.barPx;
      const barMidY = (barTop + barBottom) / 2;

      ctx.font = `600 11px ${theme.canvasMonoFont}`;
      const scaleLabelW = ctx.measureText(scaleBar.label).width;
      const subLabel = stackLayout.hasMixedUnits
        ? t('разн. ед.', 'mixed')
        : scaleBar.clamped
          ? t('макс.', 'max')
          : '';
      const subLabelW = subLabel ? 54 : 0;
      const boxRight = barX + 12 + Math.max(scaleLabelW, subLabelW) + 8;

      ctx.fillStyle = theme.plotHalo;
      ctx.fillRect(barX - 8, barTop - 6, boxRight - (barX - 8), scaleBar.barPx + 12);

      ctx.strokeStyle = theme.labelColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(Math.round(barX) + 0.5, barTop);
      ctx.lineTo(Math.round(barX) + 0.5, barBottom);
      ctx.moveTo(barX - 4.5, Math.round(barTop) + 0.5);
      ctx.lineTo(barX + 5.5, Math.round(barTop) + 0.5);
      ctx.moveTo(barX - 4.5, Math.round(barBottom) + 0.5);
      ctx.lineTo(barX + 5.5, Math.round(barBottom) + 0.5);
      ctx.stroke();

      ctx.fillStyle = theme.labelColor;
      ctx.textAlign = 'left';
      ctx.font = `600 11px ${theme.canvasMonoFont}`;
      ctx.fillText(scaleBar.label, barX + 10, barMidY + (subLabel ? -1 : 4));

      if (subLabel) {
        ctx.font = `400 9.5px ${theme.canvasSansFont}`;
        ctx.fillStyle = '#64748B';
        ctx.fillText(subLabel, barX + 10, barMidY + 11);
      }

      // Подписи непосредственно у каждой кривой (с учётом её цвета и вида линии)
      let prevLabelBottom = PAD_BASE.top + 4;
      for (const item of stackLayout.ordered) {
        const { spectrum: sp, transform: tr } = item;
        const isActive = sp.id === activeSpectrum?.id;
        const rawAnchorPy = valToPy(tr.leftAnchorY);

        let labelCenterY = rawAnchorPy - 11;
        labelCenterY = Math.max(PAD_BASE.top + 12, Math.min(PAD_BASE.top + plotH - 10, labelCenterY));
        if (labelCenterY - 8 < prevLabelBottom) {
          labelCenterY = Math.min(PAD_BASE.top + plotH - 10, prevLabelBottom + 10);
        }
        prevLabelBottom = labelCenterY + 8;

        const overlapsScaleBar = labelCenterY + 9 >= barTop - 6 && labelCenterY - 9 <= barBottom + 8;
        const lx = overlapsScaleBar ? boxRight + 10 : padLeft + 12;

        ctx.font = `${isActive ? '600' : '500'} 11px ${theme.canvasSansFont}`;
        ctx.textAlign = 'left';
        const maxLabelW = Math.max(70, padLeft + plotW - lx - 16);
        const nameW = Math.min(ctx.measureText(sp.name).width, maxLabelW);

        ctx.fillStyle = theme.plotHalo;
        ctx.fillRect(lx - 3, labelCenterY - 8, nameW + 26, 16);

        ctx.strokeStyle = sp.color;
        ctx.lineWidth = Math.max(2, Math.min(3.2, sp.lineWidth ?? (isActive ? 2.5 : 2)));
        ctx.setLineDash(getLineDashPattern(sp.lineStyle, 1.4));
        ctx.beginPath();
        ctx.moveTo(lx, labelCenterY);
        ctx.lineTo(lx + 15, labelCenterY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = theme.labelColor;
        ctx.fillText(sp.name, lx + 19, labelCenterY + 3.5, maxLabelW);
      }
    }

    // 3i. Предпросмотр рисуемой фигуры или рамки зума/интегрирования
    if (dragVisual) {
      if (dragVisual.mode === 'zoom') {
        const rx = Math.min(dragVisual.x0, dragVisual.x1);
        const ry = Math.min(dragVisual.y0, dragVisual.y1);
        const rw = Math.abs(dragVisual.x1 - dragVisual.x0);
        const rh = Math.abs(dragVisual.y1 - dragVisual.y0);
        ctx.fillStyle = theme.accentRgba;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);
      } else if (dragVisual.mode === 'integrate') {
        const rx = Math.min(dragVisual.x0, dragVisual.x1);
        const rw = Math.abs(dragVisual.x1 - dragVisual.x0);
        ctx.fillStyle = 'rgba(29, 78, 216, 0.12)';
        ctx.fillRect(rx, PAD_BASE.top, rw, plotH);
        ctx.strokeStyle = '#1D4ED8';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(dragVisual.x0, PAD_BASE.top);
        ctx.lineTo(dragVisual.x0, PAD_BASE.top + plotH);
        ctx.moveTo(dragVisual.x1, PAD_BASE.top);
        ctx.lineTo(dragVisual.x1, PAD_BASE.top + plotH);
        ctx.stroke();
      } else if (dragVisual.mode === 'rect') {
        const rx = Math.min(dragVisual.x0, dragVisual.x1);
        const ry = Math.min(dragVisual.y0, dragVisual.y1);
        const rw = Math.abs(dragVisual.x1 - dragVisual.x0);
        const rh = Math.abs(dragVisual.y1 - dragVisual.y0);
        if (annotationDefaults.fillOpacity > 0) {
          ctx.fillStyle = hexToRgba(annotationDefaults.color, annotationDefaults.fillOpacity);
          ctx.fillRect(rx, ry, rw, rh);
        }
        ctx.strokeStyle = annotationDefaults.color;
        ctx.lineWidth = annotationDefaults.lineWidth;
        ctx.setLineDash(getLineDashPattern(annotationDefaults.lineStyle, annotationDefaults.lineWidth));
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);
      } else if (dragVisual.mode === 'line') {
        ctx.strokeStyle = annotationDefaults.color;
        ctx.lineWidth = annotationDefaults.lineWidth;
        ctx.setLineDash(getLineDashPattern(annotationDefaults.lineStyle, annotationDefaults.lineWidth));
        ctx.beginPath();
        ctx.moveTo(dragVisual.x0, dragVisual.y0);
        ctx.lineTo(dragVisual.x1, dragVisual.y1);
        ctx.stroke();
        ctx.setLineDash([]);
        if (annotationDefaults.arrowEnd) {
          const angle = Math.atan2(dragVisual.y1 - dragVisual.y0, dragVisual.x1 - dragVisual.x0);
          const headLen = Math.max(9, annotationDefaults.lineWidth * 4.5);
          ctx.fillStyle = annotationDefaults.color;
          ctx.beginPath();
          ctx.moveTo(dragVisual.x1, dragVisual.y1);
          ctx.lineTo(
            dragVisual.x1 - headLen * Math.cos(angle - Math.PI / 6),
            dragVisual.y1 - headLen * Math.sin(angle - Math.PI / 6)
          );
          ctx.lineTo(
            dragVisual.x1 - headLen * Math.cos(angle + Math.PI / 6),
            dragVisual.y1 - headLen * Math.sin(angle + Math.PI / 6)
          );
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // 3j. Живое перекрестие и маркер на активной/ближайшей кривой (скрываем при активном выборе/перетаскивании фигур)
    if (
      hoverInfo &&
      visibleSpectra.length > 0 &&
      cursorTool !== 'select' &&
      cursorTool !== 'text' &&
      !textEditor
    ) {
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(Math.round(hoverInfo.px) + 0.5, PAD_BASE.top);
      ctx.lineTo(Math.round(hoverInfo.px) + 0.5, PAD_BASE.top + plotH);
      const hy = hoverInfo.snappedPy ?? hoverInfo.py;
      if (hy >= PAD_BASE.top && hy <= PAD_BASE.top + plotH) {
        ctx.moveTo(padLeft, Math.round(hy) + 0.5);
        ctx.lineTo(padLeft + plotW, Math.round(hy) + 0.5);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      if (hoverInfo.snappedPy !== null && hoverInfo.spectrumColor) {
        ctx.fillStyle = theme.plotBg;
        ctx.strokeStyle = hoverInfo.spectrumColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hoverInfo.px, hoverInfo.snappedPy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore(); // Конец clip области графика

    // 4. Замкнутая внешняя рамка единого поля графика
    ctx.strokeStyle = theme.axisColor;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(padLeft + 0.5, PAD_BASE.top + 0.5, plotW, plotH);

    // 5. Единая нижняя ось X (Волновое число)
    ctx.fillStyle = theme.axisColor;
    ctx.font = `400 11px ${theme.canvasMonoFont}`;
    ctx.textAlign = 'center';
    ctx.beginPath();
    for (const xt of xTicks) {
      const px = wnToPx(xt);
      if (px < padLeft - 1 || px > padLeft + plotW + 1) continue;
      ctx.moveTo(px, PAD_BASE.top + plotH);
      ctx.lineTo(px, PAD_BASE.top + plotH + 5);
      ctx.fillText(Math.round(xt).toString(), px, PAD_BASE.top + plotH + 18);
    }
    ctx.stroke();

    ctx.font = `600 12px ${theme.canvasSansFont}`;
    ctx.fillStyle = theme.labelColor;
    ctx.fillText(t('Волновое число (см⁻¹)', 'Wavenumber (cm⁻¹)'), padLeft + plotW / 2, size.height - 10);

    // 6. Числовые деления оси Y — только в режиме Overlay
    if (plotMode === 'overlay') {
      ctx.fillStyle = theme.axisColor;
      ctx.font = `400 11px ${theme.canvasMonoFont}`;
      ctx.textAlign = 'right';
      ctx.beginPath();
      for (const yt of yTicks) {
        const py = valToPy(yt);
        if (py < PAD_BASE.top - 1 || py > PAD_BASE.top + plotH + 1) continue;
        ctx.moveTo(padLeft - 5, py);
        ctx.lineTo(padLeft, py);
        const label = Math.abs(yt) < 1e-6 ? '0' : Number(yt.toPrecision(3)).toString();
        ctx.fillText(label, padLeft - 9, py + 4);
      }
      ctx.stroke();
    }

    // Вертикальная подпись оси Y слева
    const primaryUnit = activeSpectrum?.yUnit ?? stackLayout?.primaryUnit ?? 'Abs';
    const yLabel = normalizeView
      ? t('Норм. интенсивность', 'Normalized Intensity')
      : primaryUnit === '%T'
        ? t('Пропускание (%T)', 'Transmittance (%T)')
        : primaryUnit === 'T'
          ? t('Пропускание (T)', 'Transmittance (T)')
          : primaryUnit === 'd1'
            ? t('1-я производная (dY/dν)', '1st Derivative (dY/dν)')
            : primaryUnit === 'd2'
              ? t('2-я производная (d²Y/dν²)', '2nd Derivative (d²Y/dν²)')
              : t('Поглощение (Abs)', 'Absorbance (Abs)');

    ctx.save();
    ctx.translate(16, PAD_BASE.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.font = `600 12px ${theme.canvasSansFont}`;
    ctx.fillStyle = theme.labelColor;
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();

    ctx.restore();
  }, [
    size,
    bounds,
    invertedX,
    plotMode,
    stackLayout,
    stackScaleBar,
    normalizeView,
    showGrid,
    showPeaks,
    showPeakAssignments,
    showIntegrals,
    visibleSpectra,
    activeSpectrum,
    previewOverlay,
    baselineAnchors,
    annotations,
    selectedAnnotationId,
    annotationDefaults,
    cursorTool,
    textEditor,
    hoverInfo,
    dragVisual,
    padLeft,
    plotW,
    plotH,
    wnToPx,
    valToPy,
    mapSpectrumY,
    theme,
    lang,
    t,
  ]);

  const commitTextEditor = () => {
    if (!textEditor) return;
    const trimmed = textEditor.value.trim();
    if (trimmed) {
      if (textEditor.id) {
        onUpdateAnnotation(textEditor.id, { text: trimmed });
      } else {
        const newAnn: PlotAnnotation = {
          id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'text',
          x: textEditor.x,
          y: textEditor.y,
          text: trimmed,
          color: annotationDefaults.color,
          fontSize: annotationDefaults.fontSize,
          bold: annotationDefaults.bold,
          background: annotationDefaults.background,
        };
        onAddAnnotation(newAnn);
      }
    }
    setTextEditor(null);
  };

  // Pointer interaction handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (visibleSpectra.length === 0) return;
    if (textEditor) {
      commitTextEditor();
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (px < padLeft || px > padLeft + plotW || py < PAD_BASE.top || py > PAD_BASE.top + plotH) return;

    // Инструмент «Текст»: клик по графику открывает inline-ввод подписи в этой точке
    if (cursorTool === 'text' && e.button === 0 && !e.shiftKey) {
      const hit = hitTestAnnotation(px, py);
      if (hit && hit.type === 'text') {
        onSelectAnnotation(hit.id);
        setTextEditor({
          id: hit.id,
          px: wnToPx(hit.x),
          py: valToPy(hit.y),
          x: hit.x,
          y: hit.y,
          value: hit.text,
        });
        return;
      }
      setTextEditor({
        id: null,
        px,
        py,
        x: pxToWn(px),
        y: pyToVal(py),
        value: '',
      });
      return;
    }

    // Инструмент «Выбор»: выделение и перетаскивание фигур/текста
    if (cursorTool === 'select' && e.button === 0 && !e.shiftKey) {
      const hit = hitTestAnnotation(px, py);
      if (hit) {
        onSelectAnnotation(hit.id);
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = {
          active: true,
          mode: 'moveAnnotation',
          startPx: px,
          startPy: py,
          currPx: px,
          currPy: py,
          startBounds: { ...bounds },
          annotationId: hit.id,
          origAnn: { ...hit },
        };
        return;
      }
      onSelectAnnotation(null);
      if (plotMode === 'stack' && onSelectActive) {
        const nearest = findNearestStackSpectrum(pxToWn(px), py);
        if (nearest) onSelectActive(nearest.spectrum.id);
      }
      return;
    }

    // В режиме Stack клик в режимах навигации активирует ближайшую кривую
    if (plotMode === 'stack' && onSelectActive && cursorTool !== 'rect' && cursorTool !== 'line') {
      const wn = pxToWn(px);
      const nearest = findNearestStackSpectrum(wn, py);
      if (nearest && nearest.spectrum.id !== activeSpectrum?.id) {
        onSelectActive(nearest.spectrum.id);
      }
    }

    if (cursorTool === 'baselineAnchor' && e.button === 0 && !e.shiftKey) {
      onAddBaselineAnchor(pxToWn(px));
      return;
    }

    const mode: 'zoom' | 'pan' | 'integrate' | 'rect' | 'line' =
      e.button === 1 || (e.shiftKey && cursorTool !== 'rect' && cursorTool !== 'line') || cursorTool === 'pan'
        ? 'pan'
        : cursorTool === 'integrate'
          ? 'integrate'
          : cursorTool === 'rect'
            ? 'rect'
            : cursorTool === 'line'
              ? 'line'
              : 'zoom';

    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      mode,
      startPx: px,
      startPy: py,
      currPx: px,
      currPy: py,
      startBounds: { ...bounds },
      shiftKey: e.shiftKey,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    // Обновляем живое перекрестие и координаты
    if (px >= padLeft && px <= padLeft + plotW && py >= PAD_BASE.top && py <= PAD_BASE.top + plotH) {
      const wn = pxToWn(px);
      if (plotMode === 'stack' && visibleSpectra.length > 0) {
        const nearest = findNearestStackSpectrum(wn, py);
        if (nearest) {
          setHoverInfo({
            px,
            py,
            wn,
            yVal: nearest.rawY,
            snappedY: nearest.rawY,
            snappedPy: nearest.snappedPy,
            spectrumId: nearest.spectrum.id,
            spectrumName: nearest.spectrum.name,
            spectrumColor: nearest.spectrum.color,
            spectrumUnit: nearest.spectrum.yUnit,
          });
        } else {
          setHoverInfo(null);
        }
      } else {
        const yVal = pyToVal(py);
        let snappedY: number | null = null;
        let snappedPy: number | null = null;
        if (activeSpectrum) {
          const rawY = interpolateY(activeSpectrum.x, activeSpectrum.y, wn);
          snappedY = rawY;
          snappedPy = valToPy(mapSpectrumY(activeSpectrum.id, rawY));
        }
        setHoverInfo({
          px,
          py,
          wn,
          yVal,
          snappedY,
          snappedPy,
          spectrumId: activeSpectrum?.id ?? null,
          spectrumName: activeSpectrum?.name ?? null,
          spectrumColor: activeSpectrum?.color ?? null,
          spectrumUnit: activeSpectrum?.yUnit ?? null,
        });
      }
    } else {
      setHoverInfo(null);
    }

    const drag = dragRef.current;
    if (!drag || !drag.active) return;

    let clampedPx = Math.max(padLeft, Math.min(padLeft + plotW, px));
    let clampedPy = Math.max(PAD_BASE.top, Math.min(PAD_BASE.top + plotH, py));

    // Shift при рисовании квадрата — равные стороны; при рисовании линии — привязка к 0°/45°/90°
    if (e.shiftKey && drag.mode === 'rect') {
      const dx = clampedPx - drag.startPx;
      const dy = clampedPy - drag.startPy;
      const side = Math.min(Math.abs(dx), Math.abs(dy));
      clampedPx = drag.startPx + Math.sign(dx || 1) * side;
      clampedPy = drag.startPy + Math.sign(dy || 1) * side;
    } else if (e.shiftKey && drag.mode === 'line') {
      const dx = clampedPx - drag.startPx;
      const dy = clampedPy - drag.startPy;
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const dist = Math.hypot(dx, dy);
      clampedPx = drag.startPx + Math.cos(angle) * dist;
      clampedPy = drag.startPy + Math.sin(angle) * dist;
    }

    drag.currPx = clampedPx;
    drag.currPy = clampedPy;

    if (drag.mode === 'pan') {
      const dxPx = drag.currPx - drag.startPx;
      const dyPx = drag.currPy - drag.startPy;
      const xSpan = drag.startBounds.xMax - drag.startBounds.xMin;
      const ySpan = drag.startBounds.yMax - drag.startBounds.yMin;
      const dWn = (dxPx / plotW) * xSpan * (invertedX ? 1 : -1);
      const dVal = (dyPx / plotH) * ySpan;

      onBoundsChange({
        xMin: drag.startBounds.xMin + dWn,
        xMax: drag.startBounds.xMax + dWn,
        yMin: drag.startBounds.yMin + dVal,
        yMax: drag.startBounds.yMax + dVal,
      });
    } else if (drag.mode === 'moveAnnotation') {
      if (drag.annotationId && drag.origAnn) {
        const dWn = pxToWn(drag.currPx) - pxToWn(drag.startPx);
        const dVal = pyToVal(drag.currPy) - pyToVal(drag.startPy);
        const orig = drag.origAnn;
        if (orig.type === 'text') {
          onUpdateAnnotation(orig.id, { x: orig.x + dWn, y: orig.y + dVal });
        } else if (orig.type === 'rect' || orig.type === 'line') {
          onUpdateAnnotation(orig.id, {
            x1: orig.x1 + dWn,
            y1: orig.y1 + dVal,
            x2: orig.x2 + dWn,
            y2: orig.y2 + dVal,
          });
        }
      }
    } else {
      setDragVisual({
        mode: drag.mode,
        x0: drag.startPx,
        y0: drag.startPy,
        x1: drag.currPx,
        y1: drag.currPy,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || !drag.active) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const dx = Math.abs(drag.currPx - drag.startPx);
    const dy = Math.abs(drag.currPy - drag.startPy);

    if (drag.mode === 'zoom' && dx > 10 && dy > 10) {
      const w0 = pxToWn(drag.startPx);
      const w1 = pxToWn(drag.currPx);
      const v0 = pyToVal(drag.startPy);
      const v1 = pyToVal(drag.currPy);
      onBoundsChange({
        xMin: Math.min(w0, w1),
        xMax: Math.max(w0, w1),
        yMin: Math.min(v0, v1),
        yMax: Math.max(v0, v1),
      });
    } else if (drag.mode === 'integrate' && dx > 6) {
      const w0 = pxToWn(drag.startPx);
      const w1 = pxToWn(drag.currPx);
      onAddIntegral(Math.min(w0, w1), Math.max(w0, w1));
    } else if (drag.mode === 'rect' && dx > 6 && dy > 6) {
      const ann: PlotAnnotation = {
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'rect',
        x1: pxToWn(drag.startPx),
        y1: pyToVal(drag.startPy),
        x2: pxToWn(drag.currPx),
        y2: pyToVal(drag.currPy),
        color: annotationDefaults.color,
        lineWidth: annotationDefaults.lineWidth,
        lineStyle: annotationDefaults.lineStyle,
        fillOpacity: annotationDefaults.fillOpacity,
      };
      onAddAnnotation(ann);
    } else if (drag.mode === 'line' && Math.hypot(dx, dy) > 6) {
      const ann: PlotAnnotation = {
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'line',
        x1: pxToWn(drag.startPx),
        y1: pyToVal(drag.startPy),
        x2: pxToWn(drag.currPx),
        y2: pyToVal(drag.currPy),
        color: annotationDefaults.color,
        lineWidth: annotationDefaults.lineWidth,
        lineStyle: annotationDefaults.lineStyle,
        arrowEnd: annotationDefaults.arrowEnd,
      };
      onAddAnnotation(ann);
    }

    dragRef.current = null;
    setDragVisual(null);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const hit = hitTestAnnotation(px, py);
    if (hit && hit.type === 'text') {
      onSelectAnnotation(hit.id);
      setTextEditor({
        id: hit.id,
        px: wnToPx(hit.x),
        py: valToPy(hit.y),
        x: hit.x,
        y: hit.y,
        value: hit.text,
      });
      return;
    }
    if (cursorTool === 'zoom' || cursorTool === 'pan') {
      onResetZoom();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (visibleSpectra.length === 0) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (px < padLeft || px > padLeft + plotW || py < PAD_BASE.top || py > PAD_BASE.top + plotH) return;

    const zoomFactor = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const focusX = pxToWn(px);
    const focusY = pyToVal(py);

    const nextXMin = focusX - (focusX - bounds.xMin) * zoomFactor;
    const nextXMax = focusX + (bounds.xMax - focusX) * zoomFactor;
    if (Math.abs(nextXMax - nextXMin) < 1 || Math.abs(nextXMax - nextXMin) > 25000) return;

    const nextYMin = focusY - (focusY - bounds.yMin) * zoomFactor;
    const nextYMax = focusY + (bounds.yMax - focusY) * zoomFactor;
    onBoundsChange({ xMin: nextXMin, xMax: nextXMax, yMin: nextYMin, yMax: nextYMax });
  };

  const cursorClass =
    cursorTool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : cursorTool === 'integrate'
        ? 'cursor-col-resize'
        : cursorTool === 'select'
          ? 'cursor-default'
          : cursorTool === 'text'
            ? 'cursor-text'
            : 'cursor-crosshair';

  return (
    <div
      ref={containerRef}
      className="relative flex-1 min-h-0 bg-white select-none overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          onDropFiles(e.dataTransfer.files);
        }
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: size.width, height: size.height }}
        className={`block ${cursorClass}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setHoverInfo(null);
          if (dragRef.current && dragRef.current.mode !== 'moveAnnotation') {
            dragRef.current = null;
            setDragVisual(null);
          }
        }}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
      />

      {/* Inline-редактор текста прямо на активном графике */}
      {textEditor && (
        <div
          className="absolute z-20"
          style={{
            left: Math.max(padLeft + 4, Math.min(size.width - 210, textEditor.px - 4)),
            top: Math.max(PAD_BASE.top + 4, Math.min(size.height - 64, textEditor.py - 22)),
          }}
        >
          <input
            ref={inlineInputRef}
            type="text"
            value={textEditor.value}
            placeholder={t('Введите подпись… (Enter)', 'Enter label… (Enter)')}
            onChange={(e) => setTextEditor((prev) => (prev ? { ...prev, value: e.target.value } : null))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitTextEditor();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setTextEditor(null);
              }
            }}
            onBlur={commitTextEditor}
            className="w-52 px-2 py-1 text-xs bg-white border border-[var(--accent)] shadow-sm text-slate-900 focus:outline-none"
          />
        </div>
      )}

      {/* Live Monospace Coordinate Readout HUD */}
      {hoverInfo && visibleSpectra.length > 0 && (
        <div className="pointer-events-none absolute top-3 right-5 bg-white border border-slate-200 px-2.5 py-1 text-xs font-mono tabular-nums text-slate-700 flex items-center gap-3">
          {plotMode === 'stack' && hoverInfo.spectrumName && (
            <>
              <span className="inline-flex items-center gap-1.5 font-sans max-w-[170px] truncate text-slate-700">
                <span
                  className="inline-block h-2 w-2 shrink-0"
                  style={{ backgroundColor: hoverInfo.spectrumColor ?? '#334155' }}
                />
                <span className="truncate">{hoverInfo.spectrumName}</span>
              </span>
              <span className="text-slate-300" aria-hidden="true">|</span>
            </>
          )}
          <span>
            <span className="text-slate-400">ν </span>
            <span className="font-semibold text-slate-900">{hoverInfo.wn.toFixed(1)}</span>
            <span className="text-slate-400"> {t('см⁻¹', 'cm⁻¹')}</span>
          </span>
          {hoverInfo.snappedY !== null && (
            <>
              <span className="text-slate-300" aria-hidden="true">|</span>
              <span>
                <span className="text-slate-400">Y </span>
                <span className="font-semibold text-slate-900">
                  {hoverInfo.snappedY.toFixed(4)}
                </span>
                <span className="text-slate-400"> {hoverInfo.spectrumUnit ?? activeSpectrum?.yUnit ?? 'Abs'}</span>
              </span>
            </>
          )}
        </div>
      )}

      {/* Preview Overlay Indicator */}
      {previewOverlay && (
        <div className="pointer-events-none absolute top-3 left-20 bg-white border border-slate-300 px-2.5 py-1 text-xs text-slate-700 flex items-center gap-2">
          <span
            className="inline-block w-4 h-0.5"
            style={{
              backgroundColor: previewOverlay.color ?? (previewOverlay.type === 'baseline' ? '#DC2626' : theme.accent),
            }}
          />
          <span className="font-medium">
            {t('Предпросмотр:', 'Preview:')} {previewOverlay.label}
          </span>
        </div>
      )}

      {/* Empty Stage Dropzone */}
      {spectra.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center bg-white p-8">
          <div className="max-w-lg w-full border border-dashed border-slate-300 bg-[#F8FAFC] px-8 py-10 text-center">
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center border border-slate-200 bg-white text-[var(--accent)]">
              <Upload className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">
              {t('Перетащите ИК-спектры в рабочую область', 'Drop FTIR Spectra Into Workspace')}
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {lang === 'en' ? (
                <>
                  Supports Agilent / A2 Technologies binary{' '}
                  <span className="font-mono text-slate-900">.a2r</span> files as well as{' '}
                  <span className="font-mono text-slate-900">.dx</span>,{' '}
                  <span className="font-mono text-slate-900">.jdx</span>,{' '}
                  <span className="font-mono text-slate-900">.spc</span>,{' '}
                  <span className="font-mono text-slate-900">.csv</span>,{' '}
                  <span className="font-mono text-slate-900">.dpt</span>,{' '}
                  <span className="font-mono text-slate-900">.txt</span>, and{' '}
                  <span className="font-mono text-slate-900">.xy</span>. Processing runs locally.
                </>
              ) : (
                <>
                  Поддерживаются бинарные файлы Agilent / A2 Technologies{' '}
                  <span className="font-mono text-slate-900">.a2r</span>, а также{' '}
                  <span className="font-mono text-slate-900">.dx</span>,{' '}
                  <span className="font-mono text-slate-900">.jdx</span>,{' '}
                  <span className="font-mono text-slate-900">.spc</span>,{' '}
                  <span className="font-mono text-slate-900">.csv</span>,{' '}
                  <span className="font-mono text-slate-900">.dpt</span>,{' '}
                  <span className="font-mono text-slate-900">.txt</span> и{' '}
                  <span className="font-mono text-slate-900">.xy</span>. Обработка выполняется локально в браузере.
                </>
              )}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenFilesClick}
                className="px-4 py-2 text-sm font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t('Выбрать файлы', 'Choose Files')}
              </button>
              <button
                type="button"
                onClick={onLoadDemo}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FlaskConical className="h-4 w-4 text-[var(--accent)]" />
                {t('Загрузить тестовые ИК-спектры', 'Load Sample IR Spectra')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drag-over highlight */}
      {isDraggingFile && (
        <div
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center border-2 border-dashed border-[var(--accent)]"
          style={{ backgroundColor: theme.accentRgba }}
        >
          <div className="bg-white border border-[var(--accent)] px-5 py-3 text-sm font-medium text-[var(--accent-text)]">
            {t(
              'Отпустите файлы (.a2r, .dx, .csv, .dpt) для загрузки в Pistachio-IR',
              'Drop files (.a2r, .dx, .csv, .dpt) to load into Pistachio-IR'
            )}
          </div>
        </div>
      )}
    </div>
  );
};
