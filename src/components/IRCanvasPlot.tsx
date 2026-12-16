import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Upload, FlaskConical } from 'lucide-react';
import type { CursorTool, PlotMode, PreviewOverlay, Spectrum, ViewBounds } from '../core/types';
import type { AppTheme } from '../core/themes';
import { interpolateY } from '../core/math/spectralMath';

interface IRCanvasPlotProps {
  spectra: Spectrum[];
  activeSpectrumId: string | null;
  bounds: ViewBounds;
  onBoundsChange: (next: ViewBounds) => void;
  onResetZoom: () => void;
  invertedX: boolean;
  plotMode: PlotMode;
  stackOffset: number;
  normalizeView: boolean;
  showGrid: boolean;
  showPeaks: boolean;
  showIntegrals: boolean;
  cursorTool: CursorTool;
  previewOverlay: PreviewOverlay | null;
  baselineAnchors: number[];
  onAddBaselineAnchor: (wn: number) => void;
  onAddIntegral: (xStart: number, xEnd: number) => void;
  onOpenFilesClick: () => void;
  onLoadDemo: () => void;
  onDropFiles: (files: FileList) => void;
  theme: AppTheme;
}

const PAD = { top: 20, right: 24, bottom: 48, left: 68 };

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
  stackOffset,
  normalizeView,
  showGrid,
  showPeaks,
  showIntegrals,
  cursorTool,
  previewOverlay,
  baselineAnchors,
  onAddBaselineAnchor,
  onAddIntegral,
  onOpenFilesClick,
  onLoadDemo,
  onDropFiles,
  theme,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 900, height: 480 });
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [hoverInfo, setHoverInfo] = useState<{
    px: number;
    py: number;
    wn: number;
    yVal: number;
    snappedY: number | null;
    snappedPy: number | null;
  } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    mode: 'zoom' | 'pan' | 'integrate';
    startPx: number;
    startPy: number;
    currPx: number;
    currPy: number;
    startBounds: ViewBounds;
  } | null>(null);

  const [dragVisual, setDragVisual] = useState<{
    mode: 'zoom' | 'integrate';
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  const visibleSpectra = useMemo(() => spectra.filter((s) => s.visible), [spectra]);
  const activeSpectrum = useMemo(
    () => visibleSpectra.find((s) => s.id === activeSpectrumId) ?? visibleSpectra[0] ?? null,
    [visibleSpectra, activeSpectrumId]
  );

  // Precompute display transforms per visible spectrum
  const displayTransforms = useMemo(() => {
    const map = new Map<string, { min: number; span: number; offset: number }>();
    visibleSpectra.forEach((sp, idx) => {
      let min = Infinity;
      let max = -Infinity;
      if (normalizeView) {
        for (let i = 0; i < sp.y.length; i++) {
          if (sp.y[i] < min) min = sp.y[i];
          if (sp.y[i] > max) max = sp.y[i];
        }
      } else {
        min = 0;
        max = 1;
      }
      const span = max - min || 1;
      const offset = plotMode === 'stack' ? idx * stackOffset : 0;
      map.set(sp.id, { min, span, offset });
    });
    return map;
  }, [visibleSpectra, normalizeView, plotMode, stackOffset]);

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

  const plotW = Math.max(10, size.width - PAD.left - PAD.right);
  const plotH = Math.max(10, size.height - PAD.top - PAD.bottom);

  const wnToPx = useCallback(
    (wn: number) => {
      const t = (wn - bounds.xMin) / (bounds.xMax - bounds.xMin || 1);
      return PAD.left + (invertedX ? 1 - t : t) * plotW;
    },
    [bounds.xMin, bounds.xMax, invertedX, plotW]
  );

  const pxToWn = useCallback(
    (px: number) => {
      const t = (px - PAD.left) / plotW;
      const frac = invertedX ? 1 - t : t;
      return bounds.xMin + frac * (bounds.xMax - bounds.xMin);
    },
    [bounds.xMin, bounds.xMax, invertedX, plotW]
  );

  const valToPy = useCallback(
    (val: number) => {
      const t = (val - bounds.yMin) / (bounds.yMax - bounds.yMin || 1);
      return PAD.top + (1 - t) * plotH;
    },
    [bounds.yMin, bounds.yMax, plotH]
  );

  const pyToVal = useCallback(
    (py: number) => {
      const t = 1 - (py - PAD.top) / plotH;
      return bounds.yMin + t * (bounds.yMax - bounds.yMin);
    },
    [bounds.yMin, bounds.yMax, plotH]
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
    const yTicks = computeNiceTicks(bounds.yMin, bounds.yMax, Math.max(4, Math.floor(plotH / 70)));

    // 2. Gridlines
    if (showGrid) {
      ctx.strokeStyle = theme.gridColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const xt of xTicks) {
        const x = Math.round(wnToPx(xt)) + 0.5;
        if (x >= PAD.left && x <= PAD.left + plotW) {
          ctx.moveTo(x, PAD.top);
          ctx.lineTo(x, PAD.top + plotH);
        }
      }
      for (const yt of yTicks) {
        const y = Math.round(valToPy(yt)) + 0.5;
        if (y >= PAD.top && y <= PAD.top + plotH) {
          ctx.moveTo(PAD.left, y);
          ctx.lineTo(PAD.left + plotW, y);
        }
      }
      ctx.stroke();

      // Zero line subtle highlight if visible
      if (bounds.yMin < 0 && bounds.yMax > 0) {
        const zy = Math.round(valToPy(0)) + 0.5;
        ctx.strokeStyle = theme.zeroLineColor;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(PAD.left, zy);
        ctx.lineTo(PAD.left + plotW, zy);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 3. Clipped plot area for curves, integrals, previews, peaks
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.left, PAD.top, plotW, plotH);
    ctx.clip();

    // 3a. Shaded Integral Regions
    if (showIntegrals) {
      for (const sp of visibleSpectra) {
        const tr = displayTransforms.get(sp.id);
        if (!tr || sp.integrals.length === 0) continue;
        const mapYVal = (yv: number) => (normalizeView ? (yv - tr.min) / tr.span : yv) + tr.offset;

        for (const reg of sp.integrals) {
          const y0 = interpolateY(sp.x, sp.y, reg.xStart);
          const y1 = interpolateY(sp.x, sp.y, reg.xEnd);
          const base0 = reg.baselineMode === 'linear' ? y0 : 0;
          const base1 = reg.baselineMode === 'linear' ? y1 : 0;

          ctx.beginPath();
          ctx.moveTo(wnToPx(reg.xStart), valToPy(mapYVal(base0)));
          ctx.lineTo(wnToPx(reg.xStart), valToPy(mapYVal(y0)));
          for (let i = 0; i < sp.x.length; i++) {
            if (sp.x[i] > reg.xStart && sp.x[i] < reg.xEnd) {
              ctx.lineTo(wnToPx(sp.x[i]), valToPy(mapYVal(sp.y[i])));
            }
          }
          ctx.lineTo(wnToPx(reg.xEnd), valToPy(mapYVal(y1)));
          ctx.lineTo(wnToPx(reg.xEnd), valToPy(mapYVal(base1)));
          ctx.closePath();

          ctx.fillStyle = `${sp.color}24`;
          ctx.fill();

          // Baseline chord
          ctx.strokeStyle = sp.color;
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(wnToPx(reg.xStart), valToPy(mapYVal(base0)));
          ctx.lineTo(wnToPx(reg.xEnd), valToPy(mapYVal(base1)));
          ctx.stroke();
          ctx.setLineDash([]);

          // Area label
          const midX = wnToPx((reg.xStart + reg.xEnd) / 2);
          const midY = valToPy(mapYVal((reg.peakMaxY + (base0 + base1) / 2) / 2));
          ctx.font = `500 10px ${theme.canvasMonoFont}`;
          ctx.fillStyle = theme.labelColor;
          ctx.textAlign = 'center';
          ctx.fillText(`S=${reg.netArea.toFixed(2)}`, midX, midY);
        }
      }
    }

    // 3b. Spectrum curves
    for (const sp of visibleSpectra) {
      const tr = displayTransforms.get(sp.id);
      if (!tr || sp.x.length < 2) continue;
      const isActive = sp.id === activeSpectrum?.id;

      ctx.beginPath();
      let started = false;
      const n = sp.x.length;
      for (let i = 0; i < n; i++) {
        const xi = sp.x[i];
        // Include 1 point outside bounds on each side for seamless clipping
        if (xi < bounds.xMin && i + 1 < n && sp.x[i + 1] < bounds.xMin) continue;
        if (xi > bounds.xMax && i > 0 && sp.x[i - 1] > bounds.xMax) break;

        const px = wnToPx(xi);
        const yDisp = (normalizeView ? (sp.y[i] - tr.min) / tr.span : sp.y[i]) + tr.offset;
        const py = valToPy(yDisp);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.strokeStyle = sp.color;
      ctx.lineWidth = isActive ? 1.85 : 1.35;
      ctx.globalAlpha = isActive || visibleSpectra.length === 1 ? 1 : 0.82;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 3c. Live Processing Preview Overlay (baseline / smoothing / subtraction)
    if (previewOverlay && previewOverlay.x.length > 1) {
      const tr = displayTransforms.get(previewOverlay.spectrumId) ?? { min: 0, span: 1, offset: 0 };
      ctx.beginPath();
      for (let i = 0; i < previewOverlay.x.length; i++) {
        const px = wnToPx(previewOverlay.x[i]);
        const yDisp = (normalizeView ? (previewOverlay.y[i] - tr.min) / tr.span : previewOverlay.y[i]) + tr.offset;
        const py = valToPy(yDisp);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = previewOverlay.color ?? (previewOverlay.type === 'baseline' ? '#DC2626' : theme.accent);
      ctx.lineWidth = 1.75;
      ctx.setLineDash(previewOverlay.type === 'baseline' ? [6, 4] : [3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 3d. Manual Baseline Anchor Points
    if (activeSpectrum && baselineAnchors.length > 0) {
      const tr = displayTransforms.get(activeSpectrum.id) ?? { min: 0, span: 1, offset: 0 };
      for (const wn of baselineAnchors) {
        const yVal = interpolateY(activeSpectrum.x, activeSpectrum.y, wn);
        const px = wnToPx(wn);
        const py = valToPy((normalizeView ? (yVal - tr.min) / tr.span : yVal) + tr.offset);
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // 3e. Peak Labels with simple horizontal collision avoidance
    if (showPeaks) {
      const placedLabels: { x: number; y: number }[] = [];
      ctx.font = `500 10px ${theme.canvasMonoFont}`;
      ctx.textAlign = 'center';

      for (const sp of visibleSpectra) {
        if (sp.peaks.length === 0) continue;
        const tr = displayTransforms.get(sp.id);
        if (!tr) continue;
        const isT = sp.yUnit === '%T' || sp.yUnit === 'T';

        for (const pk of sp.peaks) {
          if (pk.wavenumber < bounds.xMin || pk.wavenumber > bounds.xMax) continue;
          const px = wnToPx(pk.wavenumber);
          const yDisp = (normalizeView ? (pk.intensity - tr.min) / tr.span : pk.intensity) + tr.offset;
          const py = valToPy(yDisp);
          const labelY = isT ? Math.min(PAD.top + plotH - 8, py + 17) : Math.max(PAD.top + 12, py - 10);

          // Skip overlapping label
          const collides = placedLabels.some((p) => Math.abs(p.x - px) < 34 && Math.abs(p.y - labelY) < 13);
          if (collides) continue;
          placedLabels.push({ x: px, y: labelY });

          // Tick line
          ctx.strokeStyle = sp.color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px, isT ? py + 6 : py - 6);
          ctx.stroke();

          // Text with subtle halo for crispness
          const txt = `${Math.round(pk.wavenumber)}`;
          ctx.fillStyle = theme.plotHalo;
          const tw = ctx.measureText(txt).width;
          ctx.fillRect(px - tw / 2 - 2, labelY - 9, tw + 4, 11);
          ctx.fillStyle = theme.labelColor;
          ctx.fillText(txt, px, labelY);
        }
      }
    }

    // 3f. Drag selection rectangle (Box Zoom or Integrate Band)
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
        ctx.fillRect(rx, PAD.top, rw, plotH);
        ctx.strokeStyle = '#1D4ED8';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(dragVisual.x0, PAD.top);
        ctx.lineTo(dragVisual.x0, PAD.top + plotH);
        ctx.moveTo(dragVisual.x1, PAD.top);
        ctx.lineTo(dragVisual.x1, PAD.top + plotH);
        ctx.stroke();
      }
    }

    // 3g. Live Snapping Crosshair
    if (hoverInfo && visibleSpectra.length > 0) {
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(Math.round(hoverInfo.px) + 0.5, PAD.top);
      ctx.lineTo(Math.round(hoverInfo.px) + 0.5, PAD.top + plotH);
      const hy = hoverInfo.snappedPy ?? hoverInfo.py;
      ctx.moveTo(PAD.left, Math.round(hy) + 0.5);
      ctx.lineTo(PAD.left + plotW, Math.round(hy) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);

      if (hoverInfo.snappedPy !== null && activeSpectrum) {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = activeSpectrum.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hoverInfo.px, hoverInfo.snappedPy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore(); // End plot clip

    // 4. Crisp Axis Frame
    ctx.strokeStyle = theme.axisColor;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(PAD.left + 0.5, PAD.top + 0.5, plotW, plotH);

    // 5. X-Axis Ticks & Labels
    ctx.fillStyle = theme.axisColor;
    ctx.font = `400 11px ${theme.canvasMonoFont}`;
    ctx.textAlign = 'center';
    ctx.beginPath();
    for (const xt of xTicks) {
      const px = wnToPx(xt);
      if (px < PAD.left - 1 || px > PAD.left + plotW + 1) continue;
      ctx.moveTo(px, PAD.top + plotH);
      ctx.lineTo(px, PAD.top + plotH + 5);
      ctx.fillText(Math.round(xt).toString(), px, PAD.top + plotH + 18);
    }
    ctx.stroke();

    ctx.font = `600 12px ${theme.canvasSansFont}`;
    ctx.fillStyle = theme.labelColor;
    ctx.fillText('Волновое число (см⁻¹)', PAD.left + plotW / 2, size.height - 10);

    // 6. Y-Axis Ticks & Labels
    ctx.fillStyle = theme.axisColor;
    ctx.font = `400 11px ${theme.canvasMonoFont}`;
    ctx.textAlign = 'right';
    ctx.beginPath();
    for (const yt of yTicks) {
      const py = valToPy(yt);
      if (py < PAD.top - 1 || py > PAD.top + plotH + 1) continue;
      ctx.moveTo(PAD.left - 5, py);
      ctx.lineTo(PAD.left, py);
      const label = Math.abs(yt) < 1e-6 ? '0' : Number(yt.toPrecision(3)).toString();
      ctx.fillText(label, PAD.left - 9, py + 4);
    }
    ctx.stroke();

    // Rotated Y-Axis title
    const primaryUnit = activeSpectrum?.yUnit ?? 'Abs';
    const yLabel = normalizeView
      ? 'Норм. интенсивность (0–1)'
      : primaryUnit === '%T'
        ? 'Пропускание (%T)'
        : primaryUnit === 'T'
          ? 'Пропускание (T)'
          : primaryUnit === 'd1'
            ? '1-я производная (dY/dν)'
            : primaryUnit === 'd2'
              ? '2-я производная (d²Y/dν²)'
              : 'Поглощение (Abs)';

    ctx.save();
    ctx.translate(16, PAD.top + plotH / 2);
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
    stackOffset,
    normalizeView,
    showGrid,
    showPeaks,
    showIntegrals,
    visibleSpectra,
    activeSpectrum,
    displayTransforms,
    previewOverlay,
    baselineAnchors,
    hoverInfo,
    dragVisual,
    plotW,
    plotH,
    wnToPx,
    valToPy,
    theme,
  ]);

  // Pointer interaction handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (visibleSpectra.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (px < PAD.left || px > PAD.left + plotW || py < PAD.top || py > PAD.top + plotH) return;

    if (cursorTool === 'baselineAnchor' && e.button === 0 && !e.shiftKey) {
      onAddBaselineAnchor(pxToWn(px));
      return;
    }

    const mode: 'zoom' | 'pan' | 'integrate' =
      e.button === 1 || e.shiftKey || cursorTool === 'pan'
        ? 'pan'
        : cursorTool === 'integrate'
          ? 'integrate'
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
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    // Update hover crosshair
    if (px >= PAD.left && px <= PAD.left + plotW && py >= PAD.top && py <= PAD.top + plotH) {
      const wn = pxToWn(px);
      const yVal = pyToVal(py);
      let snappedY: number | null = null;
      let snappedPy: number | null = null;
      if (activeSpectrum) {
        const rawY = interpolateY(activeSpectrum.x, activeSpectrum.y, wn);
        const tr = displayTransforms.get(activeSpectrum.id) ?? { min: 0, span: 1, offset: 0 };
        snappedY = rawY;
        const dispY = (normalizeView ? (rawY - tr.min) / tr.span : rawY) + tr.offset;
        snappedPy = valToPy(dispY);
      }
      setHoverInfo({ px, py, wn, yVal, snappedY, snappedPy });
    } else {
      setHoverInfo(null);
    }

    const drag = dragRef.current;
    if (!drag || !drag.active) return;

    drag.currPx = Math.max(PAD.left, Math.min(PAD.left + plotW, px));
    drag.currPy = Math.max(PAD.top, Math.min(PAD.top + plotH, py));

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
    }

    dragRef.current = null;
    setDragVisual(null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (visibleSpectra.length === 0) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (px < PAD.left || px > PAD.left + plotW || py < PAD.top || py > PAD.top + plotH) return;

    const zoomFactor = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const focusX = pxToWn(px);
    const focusY = pyToVal(py);

    const nextXMin = focusX - (focusX - bounds.xMin) * zoomFactor;
    const nextXMax = focusX + (bounds.xMax - focusX) * zoomFactor;
    const nextYMin = focusY - (focusY - bounds.yMin) * zoomFactor;
    const nextYMax = focusY + (bounds.yMax - focusY) * zoomFactor;

    if (Math.abs(nextXMax - nextXMin) < 1 || Math.abs(nextXMax - nextXMin) > 25000) return;
    onBoundsChange({ xMin: nextXMin, xMax: nextXMax, yMin: nextYMin, yMax: nextYMax });
  };

  const cursorClass =
    cursorTool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : cursorTool === 'integrate'
        ? 'cursor-col-resize'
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
          if (dragRef.current) {
            dragRef.current = null;
            setDragVisual(null);
          }
        }}
        onDoubleClick={onResetZoom}
        onWheel={handleWheel}
      />

      {/* Live Monospace Coordinate Readout HUD */}
      {hoverInfo && visibleSpectra.length > 0 && (
        <div className="pointer-events-none absolute top-3 right-5 bg-white border border-slate-200 px-2.5 py-1 text-xs font-mono tabular-nums text-slate-700 flex items-center gap-3">
          <span>
            <span className="text-slate-400">ν </span>
            <span className="font-semibold text-slate-900">{hoverInfo.wn.toFixed(1)}</span>
            <span className="text-slate-400"> см⁻¹</span>
          </span>
          <span className="text-slate-300" aria-hidden="true">|</span>
          <span>
            <span className="text-slate-400">Y </span>
            <span className="font-semibold text-slate-900">
              {(hoverInfo.snappedY ?? hoverInfo.yVal).toFixed(4)}
            </span>
            <span className="text-slate-400"> {activeSpectrum?.yUnit ?? 'Abs'}</span>
          </span>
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
          <span className="font-medium">Предпросмотр: {previewOverlay.label}</span>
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
              Перетащите ИК-спектры в рабочую область
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Поддерживаются бинарные файлы Agilent / A2 Technologies <span className="font-mono text-slate-900">.a2r</span>, а также <span className="font-mono text-slate-900">.dx</span>, <span className="font-mono text-slate-900">.jdx</span>, <span className="font-mono text-slate-900">.spc</span>, <span className="font-mono text-slate-900">.csv</span>, <span className="font-mono text-slate-900">.dpt</span>, <span className="font-mono text-slate-900">.txt</span> и <span className="font-mono text-slate-900">.xy</span>. Обработка выполняется локально в браузере.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenFilesClick}
                className="px-4 py-2 text-sm font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Выбрать файлы
              </button>
              <button
                type="button"
                onClick={onLoadDemo}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FlaskConical className="h-4 w-4 text-[var(--accent)]" />
                Загрузить тестовые ИК-спектры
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
            Отпустите файлы (.a2r, .dx, .csv, .dpt) для загрузки в Pistachio-IR
          </div>
        </div>
      )}
    </div>
  );
};
