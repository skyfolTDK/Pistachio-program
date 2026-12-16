import React, { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  RotateCcw,
  Undo2,
  Copy,
  Trash2,
  SlidersHorizontal,
  Crosshair,
  Plus,
  Layers,
  X,
} from 'lucide-react';
import type { CursorTool, PreviewOverlay, ProcessCategory, Spectrum, YUnit } from '../core/types';
import {
  applyATRCorrection,
  computeALSBaseline,
  computeAnchorBaseline,
  computePolyBaseline,
  computeRubberbandBaseline,
  movingAverageFilter,
  resampleToGrid,
  savitzkyGolayFilter,
} from '../core/math/spectralMath';

interface SpectraSidebarProps {
  spectra: Spectrum[];
  activeSpectrumId: string | null;
  onSelectActive: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleSelected: (id: string) => void;
  onSelectAll: (selected: boolean) => void;
  onUndoSpectrum: (id: string) => void;
  onResetSpectrum: (id: string) => void;
  onDuplicateSpectrum: (id: string) => void;
  onDeleteSpectrum: (id: string) => void;
  onOpenA2RInspector: (id: string) => void;
  activeTool: ProcessCategory | null;
  onCloseTool: () => void;
  cursorTool: CursorTool;
  onCursorToolChange: (tool: CursorTool) => void;
  baselineAnchors: number[];
  onClearBaselineAnchors: () => void;
  onPreviewChange: (overlay: PreviewOverlay | null) => void;
  onApplyBaseline: (method: 'als' | 'rubberband' | 'poly' | 'anchors', params: { lambda: number; p: number; polyDegree: number }) => void;
  onApplySmooth: (method: 'sg' | 'ma', windowSize: number, polyOrder: number) => void;
  onApplyNormalize: (mode: 'minmax' | 'vector' | 'snv' | 'area' | 'peak', peakWn?: number) => void;
  onApplyUnitConversion: (target: 'Abs' | '%T' | 'T') => void;
  onApplyATR: (nCrystal: number, nSample: number, angleDeg: number, refWn: number) => void;
  onApplyTruncate: (minWn: number, maxWn: number) => void;
  onApplyDerivative: (order: 1 | 2, windowSize: number) => void;
  onApplySubtraction: (subtrahendId: string, factor: number, createNew: boolean) => void;
  onAverageSelected: () => void;
  onFindPeaks: (minProminence: number, minDistanceCm: number, maxPeaks: number) => void;
  onClearPeaks: () => void;
  onAddManualIntegral: (xStart: number, xEnd: number, baselineMode: 'linear' | 'zero') => void;
  integralBaselineMode: 'linear' | 'zero';
  onIntegralBaselineModeChange: (mode: 'linear' | 'zero') => void;
}

const TOOL_TITLES: Record<ProcessCategory, string> = {
  baseline: 'Базовая линия',
  smooth: 'Сглаживание и нормализация',
  optics: 'Шкала, ATR и обрезка',
  arithmetic: 'Арифметика и производные',
  peaks: 'Пики и интегрирование',
};

export const SpectraSidebar: React.FC<SpectraSidebarProps> = ({
  spectra,
  activeSpectrumId,
  onSelectActive,
  onToggleVisible,
  onToggleSelected,
  onSelectAll,
  onUndoSpectrum,
  onResetSpectrum,
  onDuplicateSpectrum,
  onDeleteSpectrum,
  onOpenA2RInspector,
  activeTool,
  onCloseTool,
  cursorTool,
  onCursorToolChange,
  baselineAnchors,
  onClearBaselineAnchors,
  onPreviewChange,
  onApplyBaseline,
  onApplySmooth,
  onApplyNormalize,
  onApplyUnitConversion,
  onApplyATR,
  onApplyTruncate,
  onApplyDerivative,
  onApplySubtraction,
  onAverageSelected,
  onFindPeaks,
  onClearPeaks,
  onAddManualIntegral,
  integralBaselineMode,
  onIntegralBaselineModeChange,
}) => {
  const activeSpectrum = useMemo(
    () => spectra.find((s) => s.id === activeSpectrumId) ?? spectra[0] ?? null,
    [spectra, activeSpectrumId]
  );

  // Baseline params
  const [baseMethod, setBaseMethod] = useState<'als' | 'rubberband' | 'poly' | 'anchors'>('als');
  const [alsLogLambda, setAlsLogLambda] = useState(5.0);
  const [alsP, setAlsP] = useState(0.01);
  const [polyDegree, setPolyDegree] = useState(3);
  const [showBasePreview, setShowBasePreview] = useState(true);

  // Smooth & Norm params
  const [smoothMethod, setSmoothMethod] = useState<'sg' | 'ma'>('sg');
  const [smoothWindow, setSmoothWindow] = useState(11);
  const [smoothPoly, setSmoothPoly] = useState(3);
  const [showSmoothPreview, setShowSmoothPreview] = useState(false);
  const [normPeakWn, setNormPeakWn] = useState(1601);

  // Optics params
  const [atrCrystal, setAtrCrystal] = useState<'diamond' | 'znse' | 'ge' | 'si'>('diamond');
  const [atrNSample, setAtrNSample] = useState(1.5);
  const [atrAngle, setAtrAngle] = useState(45);
  const [atrRefWn, setAtrRefWn] = useState(1000);
  const [cutMin, setCutMin] = useState(650);
  const [cutMax, setCutMax] = useState(4000);

  // Arithmetic & Derivatives params
  const [subtrahendId, setSubtrahendId] = useState<string>('');
  const [subFactor, setSubFactor] = useState(1.0);
  const [showSubPreview, setShowSubPreview] = useState(false);
  const [derivWindow, setDerivWindow] = useState(11);

  // Peaks & Integrals params
  const [peakPromPct, setPeakPromPct] = useState(6);
  const [peakMinDist, setPeakMinDist] = useState(20);
  const [peakMaxCount, setPeakMaxCount] = useState(25);
  const [intStart, setIntStart] = useState(1660);
  const [intEnd, setIntEnd] = useState(1790);

  const crystalN: Record<'diamond' | 'znse' | 'ge' | 'si', number> = {
    diamond: 2.4,
    znse: 2.43,
    ge: 4.0,
    si: 3.42,
  };

  // Sync default subtrahend when spectra list changes
  useEffect(() => {
    if (!activeSpectrum) return;
    if (!subtrahendId || subtrahendId === activeSpectrum.id || !spectra.some((s) => s.id === subtrahendId)) {
      const other = spectra.find((s) => s.id !== activeSpectrum.id);
      if (other) setSubtrahendId(other.id);
    }
  }, [spectra, activeSpectrum, subtrahendId]);

  // Расчёт живого предпросмотра для открытого инструмента
  useEffect(() => {
    if (!activeSpectrum || !activeTool) {
      onPreviewChange(null);
      return;
    }

    if (activeTool === 'baseline' && showBasePreview) {
      const isT = activeSpectrum.yUnit === '%T' || activeSpectrum.yUnit === 'T';
      let baseY: Float64Array;
      if (baseMethod === 'als') {
        baseY = computeALSBaseline(activeSpectrum.y, Math.pow(10, alsLogLambda), alsP, 10, isT);
      } else if (baseMethod === 'rubberband') {
        baseY = computeRubberbandBaseline(activeSpectrum.x, activeSpectrum.y, isT);
      } else if (baseMethod === 'poly') {
        baseY = computePolyBaseline(activeSpectrum.x, activeSpectrum.y, polyDegree, 18, isT);
      } else {
        baseY = computeAnchorBaseline(activeSpectrum.x, activeSpectrum.y, baselineAnchors);
      }
      onPreviewChange({
        type: 'baseline',
        label: `Базовая линия (${baseMethod.toUpperCase()})`,
        spectrumId: activeSpectrum.id,
        x: activeSpectrum.x,
        y: baseY,
        color: '#DC2626',
      });
      return;
    }

    if (activeTool === 'smooth' && showSmoothPreview) {
      const sy =
        smoothMethod === 'sg'
          ? savitzkyGolayFilter(activeSpectrum.x, activeSpectrum.y, smoothWindow, smoothPoly, 0)
          : movingAverageFilter(activeSpectrum.y, smoothWindow);
      onPreviewChange({
        type: 'transformed',
        label: smoothMethod === 'sg' ? `Савицкий–Голей (окно ${smoothWindow})` : `Скользящее среднее (${smoothWindow})`,
        spectrumId: activeSpectrum.id,
        x: activeSpectrum.x,
        y: sy,
      });
      return;
    }

    if (activeTool === 'arithmetic' && showSubPreview && subtrahendId) {
      const other = spectra.find((s) => s.id === subtrahendId);
      if (other) {
        const resampledB = resampleToGrid(other.x, other.y, activeSpectrum.x);
        const diffY = new Float64Array(activeSpectrum.y.length);
        for (let i = 0; i < diffY.length; i++) {
          diffY[i] = activeSpectrum.y[i] - subFactor * resampledB[i];
        }
        onPreviewChange({
          type: 'subtraction',
          label: `A − ${subFactor.toFixed(2)}·B`,
          spectrumId: activeSpectrum.id,
          x: activeSpectrum.x,
          y: diffY,
          color: '#7C3AED',
        });
        return;
      }
    }

    onPreviewChange(null);
  }, [
    activeSpectrum,
    activeTool,
    showBasePreview,
    baseMethod,
    alsLogLambda,
    alsP,
    polyDegree,
    baselineAnchors,
    showSmoothPreview,
    smoothMethod,
    smoothWindow,
    smoothPoly,
    showSubPreview,
    subtrahendId,
    subFactor,
    spectra,
    onPreviewChange,
  ]);

  const selectedCount = spectra.filter((s) => s.selected).length;
  const targetLabel = selectedCount > 1 ? `к выбранным (${selectedCount})` : 'к активному';

  const unitLabel = (u: YUnit) => (u === '%T' ? '%T' : u === 'T' ? 'T' : u === 'd1' ? 'd1' : u === 'd2' ? 'd2' : u);

  return (
    <aside className="w-[332px] shrink-0 bg-[#F8FAFC] border-r border-slate-200 flex flex-col min-h-0">
      {/* Список загруженных спектров (занимает всю высоту, если панель инструмента закрыта) */}
      <div
        className={`flex flex-col min-h-[160px] ${
          activeTool ? 'border-b border-slate-200 max-h-[42%]' : 'flex-1'
        }`}
      >
        <div className="px-3.5 py-2.5 bg-[#F1F5F9] border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-800">Спектры</span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {spectra.length}
            </span>
          </div>
          {spectra.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectAll(selectedCount < spectra.length)}
              className="text-xs text-slate-600 hover:text-[var(--accent)] transition-colors cursor-pointer"
            >
              {selectedCount < spectra.length ? 'Выбрать все' : 'Снять выбор'}
            </button>
          )}
        </div>

        <div className="overflow-y-auto flex-1 divide-y divide-slate-200 bg-white">
          {spectra.length === 0 ? (
            <div className="px-4 py-6 text-xs text-slate-500">
              Нет открытых спектров. Загрузите файлы .a2r, .dx или .csv.
            </div>
          ) : (
            spectra.map((sp) => {
              const isActive = sp.id === activeSpectrum?.id;
              const xLo = Math.round(sp.x[0] ?? 0);
              const xHi = Math.round(sp.x[sp.x.length - 1] ?? 0);
              return (
                <div
                  key={sp.id}
                  onClick={() => onSelectActive(sp.id)}
                  className={`px-3 py-2 cursor-pointer transition-colors ${
                    isActive ? 'bg-[var(--accent-soft)]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={sp.selected}
                      onChange={(e) => {
                        e.stopPropagation();
                        onToggleSelected(sp.id);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Выбрать ${sp.name}`}
                      className="h-3.5 w-3.5 accent-[var(--accent)] cursor-pointer"
                    />
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0"
                      style={{ backgroundColor: sp.color }}
                    />
                    <span className={`text-xs truncate flex-1 ${isActive ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'}`}>
                      {sp.name}
                    </span>
                    <button
                      type="button"
                      title={sp.visible ? 'Скрыть кривую' : 'Показать кривую'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleVisible(sp.id);
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {sp.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </button>
                  </div>

                  {/* Clean unboxed inline metadata with typographic separators */}
                  <div className="mt-1 pl-6 flex items-center justify-between gap-2">
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 truncate">
                      {xHi}–{xLo} см⁻¹ · {sp.x.length} · {unitLabel(sp.yUnit)} · {sp.sourceFormat.toUpperCase()}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {sp.rawA2R && (
                        <button
                          type="button"
                          title="Инспектор потоков .a2r"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenA2RInspector(sp.id);
                          }}
                          className="p-1 text-[var(--accent)] hover:bg-[var(--accent-soft-hover)] transition-colors cursor-pointer"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                        </button>
                      )}
                      {sp.history.length > 0 && (
                        <>
                          <button
                            type="button"
                            title={`Отменить шаг (${sp.history[sp.history.length - 1].label})`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUndoSpectrum(sp.id);
                            }}
                            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                          >
                            <Undo2 className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Сбросить к исходному файлу"
                            onClick={(e) => {
                              e.stopPropagation();
                              onResetSpectrum(sp.id);
                            }}
                            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        title="Дублировать спектр"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicateSpectrum(sp.id);
                        }}
                        className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Удалить спектр"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSpectrum(sp.id);
                        }}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Панель активного инструмента (открывается из верхнего меню «Инструменты») */}
      {activeTool ? (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3.5 py-2 bg-[#F1F5F9] border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-[var(--accent-text)] truncate">
              {TOOL_TITLES[activeTool]}
            </span>
            <button
              type="button"
              onClick={onCloseTool}
              title="Скрыть панель инструмента"
              className="p-0.5 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4 bg-white">
            {!activeSpectrum ? (
              <p className="text-xs text-slate-500">
                Откройте хотя бы один спектр, чтобы применить инструмент.
              </p>
            ) : (
              <>
                {/* 1. BASELINE CORRECTION */}
                {activeTool === 'baseline' && (
                <div className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Метод базовой линии
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 border border-slate-200">
                      {(
                        [
                          { id: 'als', label: 'ALS (асимметр.)' },
                          { id: 'rubberband', label: 'Rubberband' },
                          { id: 'poly', label: 'Полином (ModPoly)' },
                          { id: 'anchors', label: 'По точкам' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setBaseMethod(m.id);
                            if (m.id === 'anchors') onCursorToolChange('baselineAnchor');
                            else if (cursorTool === 'baselineAnchor') onCursorToolChange('zoom');
                          }}
                          className={`py-1.5 px-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            baseMethod === m.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {baseMethod === 'als' && (
                    <div className="space-y-3">
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-slate-600">Гладкость log₁₀(λ)</span>
                          <span className="font-mono tabular-nums text-slate-900">{alsLogLambda.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={8.5}
                          step={0.1}
                          value={alsLogLambda}
                          onChange={(e) => setAlsLogLambda(parseFloat(e.target.value))}
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-slate-600">Асимметрия (p)</span>
                          <span className="font-mono tabular-nums text-slate-900">{alsP.toFixed(4)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.0005}
                          max={0.08}
                          step={0.0005}
                          value={alsP}
                          onChange={(e) => setAlsP(parseFloat(e.target.value))}
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>
                    </div>
                  )}

                  {baseMethod === 'poly' && (
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600">Степень полинома</span>
                        <span className="font-mono tabular-nums text-slate-900">{polyDegree}</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={5}
                        step={1}
                        value={polyDegree}
                        onChange={(e) => setPolyDegree(parseInt(e.target.value, 10))}
                        className="w-full accent-[var(--accent)]"
                      />
                    </div>
                  )}

                  {baseMethod === 'anchors' && (
                    <div className="space-y-2 border border-slate-200 bg-[#F8FAFC] p-2.5 text-xs">
                      <p className="text-slate-600">
                        Кликайте по графику, чтобы расставить опорные точки базовой линии (минимум 2).
                      </p>
                      <div className="flex items-center justify-between">
                        <span className="font-mono tabular-nums text-slate-800">
                          Точек: {baselineAnchors.length}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => onCursorToolChange('baselineAnchor')}
                            className={`text-xs font-medium cursor-pointer ${
                              cursorTool === 'baselineAnchor' ? 'text-[var(--accent)] underline' : 'text-slate-600'
                            }`}
                          >
                            Режим точек
                          </button>
                          {baselineAnchors.length > 0 && (
                            <button
                              type="button"
                              onClick={onClearBaselineAnchors}
                              className="text-xs text-rose-600 hover:underline cursor-pointer"
                            >
                              Очистить
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showBasePreview}
                      onChange={(e) => setShowBasePreview(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    Показывать пунктирный предпросмотр на графике
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      onApplyBaseline(baseMethod, {
                        lambda: Math.pow(10, alsLogLambda),
                        p: alsP,
                        polyDegree,
                      })
                    }
                    className="w-full py-2 px-3 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
                  >
                    Вычесть базовую линию ({targetLabel})
                  </button>
                </div>
              )}

              {/* 2. SMOOTHING & NORMALIZATION */}
              {activeTool === 'smooth' && (
                <div className="space-y-4">
                  <div className="space-y-3 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">Сглаживание шума</h3>
                    <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setSmoothMethod('sg')}
                        className={`py-1.5 text-xs font-medium cursor-pointer ${
                          smoothMethod === 'sg' ? 'bg-white text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        Савицкий–Голей
                      </button>
                      <button
                        type="button"
                        onClick={() => setSmoothMethod('ma')}
                        className={`py-1.5 text-xs font-medium cursor-pointer ${
                          smoothMethod === 'ma' ? 'bg-white text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        Скользящее ср.
                      </button>
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600">Ширина окна (точек)</span>
                        <span className="font-mono tabular-nums text-slate-900">{smoothWindow}</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={41}
                        step={2}
                        value={smoothWindow}
                        onChange={(e) => setSmoothWindow(parseInt(e.target.value, 10))}
                        className="w-full accent-[var(--accent)]"
                      />
                    </div>

                    {smoothMethod === 'sg' && (
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-slate-600">Порядок полинома</span>
                          <span className="font-mono tabular-nums text-slate-900">{smoothPoly}</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={4}
                          step={1}
                          value={smoothPoly}
                          onChange={(e) => setSmoothPoly(parseInt(e.target.value, 10))}
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>
                    )}

                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showSmoothPreview}
                        onChange={(e) => setShowSmoothPreview(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      Живой предпросмотр кривой
                    </label>

                    <button
                      type="button"
                      onClick={() => onApplySmooth(smoothMethod, smoothWindow, smoothPoly)}
                      className="w-full py-2 px-3 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
                    >
                      Применить сглаживание ({targetLabel})
                    </button>
                  </div>

                  {/* Normalization */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900">Нормализация интенсивности</h3>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onApplyNormalize('minmax')}
                        className="py-1.5 px-2 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                      >
                        Min–Max [0..1]
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyNormalize('vector')}
                        className="py-1.5 px-2 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                      >
                        Векторная (L2)
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyNormalize('snv')}
                        className="py-1.5 px-2 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                      >
                        SNV (z-score)
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyNormalize('area')}
                        className="py-1.5 px-2 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                      >
                        По площади
                      </button>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="number"
                        value={normPeakWn}
                        onChange={(e) => setNormPeakWn(parseFloat(e.target.value) || 1600)}
                        className="w-24 px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => onApplyNormalize('peak', normPeakWn)}
                        className="flex-1 py-1.5 px-2 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                      >
                        По пику (см⁻¹)
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. OPTICS: ABS/%T, ATR CORRECTION, TRUNCATE */}
              {activeTool === 'optics' && (
                <div className="space-y-4">
                  <div className="space-y-2 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Преобразование оси Y (сейчас: {activeSpectrum.yUnit})
                    </h3>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onApplyUnitConversion('Abs')}
                        className="py-1.5 text-xs font-medium border border-slate-300 bg-[#F8FAFC] hover:bg-slate-100 text-slate-800 cursor-pointer"
                      >
                        → Abs
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyUnitConversion('%T')}
                        className="py-1.5 text-xs font-medium border border-slate-300 bg-[#F8FAFC] hover:bg-slate-100 text-slate-800 cursor-pointer"
                      >
                        → %T
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyUnitConversion('T')}
                        className="py-1.5 text-xs font-medium border border-slate-300 bg-[#F8FAFC] hover:bg-slate-100 text-slate-800 cursor-pointer"
                      >
                        → T (0–1)
                      </button>
                    </div>
                  </div>

                  {/* ATR Correction */}
                  <div className="space-y-2.5 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">ATR-коррекция (НПВО)</h3>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">Кристалл ATR</label>
                        <select
                          value={atrCrystal}
                          onChange={(e) => setAtrCrystal(e.target.value as 'diamond' | 'znse' | 'ge' | 'si')}
                          className="w-full px-2 py-1.5 text-xs border border-slate-300 bg-white"
                        >
                          <option value="diamond">Алмаз (n=2.40)</option>
                          <option value="znse">ZnSe (n=2.43)</option>
                          <option value="ge">Германий (n=4.00)</option>
                          <option value="si">Кремний (n=3.42)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">n образца</label>
                        <input
                          type="number"
                          step="0.05"
                          min="1.1"
                          max="2.2"
                          value={atrNSample}
                          onChange={(e) => setAtrNSample(parseFloat(e.target.value) || 1.5)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">Угол падения (°)</label>
                        <input
                          type="number"
                          step="1"
                          min="30"
                          max="70"
                          value={atrAngle}
                          onChange={(e) => setAtrAngle(parseFloat(e.target.value) || 45)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">Опорное ν (см⁻¹)</label>
                        <input
                          type="number"
                          step="50"
                          value={atrRefWn}
                          onChange={(e) => setAtrRefWn(parseFloat(e.target.value) || 1000)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onApplyATR(crystalN[atrCrystal], atrNSample, atrAngle, atrRefWn)}
                      className="w-full py-2 px-3 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
                    >
                      Применить ATR-коррекцию ({targetLabel})
                    </button>
                  </div>

                  {/* Truncate Range */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900">Обрезка диапазона (см⁻¹)</h3>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">От (верхн.)</label>
                        <input
                          type="number"
                          value={cutMax}
                          onChange={(e) => setCutMax(parseFloat(e.target.value) || 4000)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">До (нижн.)</label>
                        <input
                          type="number"
                          value={cutMin}
                          onChange={(e) => setCutMin(parseFloat(e.target.value) || 650)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onApplyTruncate(cutMin, cutMax)}
                      className="w-full py-1.5 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                    >
                      Обрезать диапазон ({targetLabel})
                    </button>
                  </div>
                </div>
              )}

              {/* 4. ARITHMETIC & DERIVATIVES */}
              {activeTool === 'arithmetic' && (
                <div className="space-y-4">
                  {/* Subtraction A - k*B */}
                  <div className="space-y-2.5 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">Вычитание спектров (A − k·B)</h3>
                    <div className="text-[11px] text-slate-600 truncate">
                      Спектр A: <span className="font-medium text-slate-900">{activeSpectrum.name}</span>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Вычитаемый спектр B</label>
                      <select
                        value={subtrahendId}
                        onChange={(e) => setSubtrahendId(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 bg-white"
                      >
                        {spectra
                          .filter((s) => s.id !== activeSpectrum.id)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600">Коэффициент k</span>
                        <span className="font-mono tabular-nums text-slate-900">{subFactor.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={3}
                        step={0.05}
                        value={subFactor}
                        onChange={(e) => setSubFactor(parseFloat(e.target.value))}
                        className="w-full accent-[var(--accent)]"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showSubPreview}
                        onChange={(e) => setShowSubPreview(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      Предпросмотр разностного спектра
                    </label>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={!subtrahendId || spectra.length < 2}
                        onClick={() => onApplySubtraction(subtrahendId, subFactor, true)}
                        className="py-1.5 px-2 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer"
                      >
                        Новый спектр
                      </button>
                      <button
                        type="button"
                        disabled={!subtrahendId || spectra.length < 2}
                        onClick={() => onApplySubtraction(subtrahendId, subFactor, false)}
                        className="py-1.5 px-2 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      >
                        Заменить A
                      </button>
                    </div>
                  </div>

                  {/* Average selected */}
                  <div className="space-y-2 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">Усреднение</h3>
                    <button
                      type="button"
                      disabled={selectedCount < 2}
                      onClick={onAverageSelected}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Усреднить выбранные ({selectedCount})
                    </button>
                  </div>

                  {/* Derivatives */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900">Производные Савицкого–Голея</h3>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600">Окно дифференцирования</span>
                        <span className="font-mono tabular-nums text-slate-900">{derivWindow}</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={31}
                        step={2}
                        value={derivWindow}
                        onChange={(e) => setDerivWindow(parseInt(e.target.value, 10))}
                        className="w-full accent-[var(--accent)]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onApplyDerivative(1, derivWindow)}
                        className="py-1.5 px-2 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                      >
                        1-я (dY/dν)
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyDerivative(2, derivWindow)}
                        className="py-1.5 px-2 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                      >
                        2-я (d²Y/dν²)
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 5. PEAKS & AREA INTEGRATION */}
              {activeTool === 'peaks' && (
                <div className="space-y-4">
                  <div className="space-y-3 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">Автопоиск пиков и подписи</h3>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600">Мин. выраженность (% от диап.)</span>
                        <span className="font-mono tabular-nums text-slate-900">{peakPromPct}%</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={35}
                        step={1}
                        value={peakPromPct}
                        onChange={(e) => setPeakPromPct(parseInt(e.target.value, 10))}
                        className="w-full accent-[var(--accent)]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">Мин. шаг (см⁻¹)</label>
                        <input
                          type="number"
                          min={2}
                          max={200}
                          value={peakMinDist}
                          onChange={(e) => setPeakMinDist(parseInt(e.target.value, 10) || 15)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">Макс. пиков</label>
                        <input
                          type="number"
                          min={3}
                          max={80}
                          value={peakMaxCount}
                          onChange={(e) => setPeakMaxCount(parseInt(e.target.value, 10) || 25)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                        />
                      </div>
                    </div>

                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => onFindPeaks(peakPromPct / 100, peakMinDist, peakMaxCount)}
                        className="flex-1 py-2 px-3 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
                      >
                        Найти пики ({targetLabel})
                      </button>
                      <button
                        type="button"
                        onClick={onClearPeaks}
                        className="py-2 px-2.5 text-xs text-slate-600 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                      >
                        Сброс
                      </button>
                    </div>
                  </div>

                  {/* Area Integration */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900">Интегрирование площадей</h3>
                    <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => onIntegralBaselineModeChange('linear')}
                        className={`py-1 text-xs font-medium cursor-pointer ${
                          integralBaselineMode === 'linear' ? 'bg-white text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        Линейная базовая
                      </button>
                      <button
                        type="button"
                        onClick={() => onIntegralBaselineModeChange('zero')}
                        className={`py-1 text-xs font-medium cursor-pointer ${
                          integralBaselineMode === 'zero' ? 'bg-white text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        До Y = 0
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onCursorToolChange(cursorTool === 'integrate' ? 'zoom' : 'integrate')}
                      className={`w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium border transition-colors cursor-pointer ${
                        cursorTool === 'integrate'
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                          : 'bg-[#F8FAFC] text-slate-800 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                      {cursorTool === 'integrate' ? 'Выделите полосу мышью на графике' : 'Выделить интервал на графике'}
                    </button>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">ν₁ (см⁻¹)</label>
                        <input
                          type="number"
                          value={intEnd}
                          onChange={(e) => setIntEnd(parseFloat(e.target.value) || 1790)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">ν₂ (см⁻¹)</label>
                        <input
                          type="number"
                          value={intStart}
                          onChange={(e) => setIntStart(parseFloat(e.target.value) || 1660)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddManualIntegral(intStart, intEnd, integralBaselineMode)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Вычислить площадь интервала
                    </button>
                  </div>
                </div>
              )}
            </>
            )}
          </div>
        </div>
      ) : (
        <div className="px-3.5 py-2.5 border-t border-slate-200 bg-[#F8FAFC] text-[11px] text-slate-500">
          Обработка, базовая линия и пики доступны в меню «Инструменты» сверху.
        </div>
      )}
    </aside>
  );
};
