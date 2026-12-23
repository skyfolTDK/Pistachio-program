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
  ChevronUp,
  ChevronDown,
  Pencil,
  MousePointer2,
  Square,
  Minus,
  Type,
} from 'lucide-react';
import type {
  AnnotationStyleDefaults,
  CursorTool,
  LineStyle,
  PlotAnnotation,
  PreviewOverlay,
  ProcessCategory,
  Spectrum,
  YUnit,
} from '../core/types';
import { LINE_STYLE_OPTIONS, getLineDashPattern } from '../core/types';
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
import { translateLineStyle, useI18n } from '../core/i18n';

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
  onMoveSpectrum: (id: string, direction: 'up' | 'down') => void;
  onChangeColor: (id: string, color: string) => void;
  onRenameSpectrum: (id: string, name: string) => void;
  onUpdateSpectrumStyle: (id: string, patch: { color?: string; lineWidth?: number; lineStyle?: LineStyle }) => void;
  onOpenA2RInspector: (id: string) => void;
  activeTool: ProcessCategory | null;
  onCloseTool: () => void;
  cursorTool: CursorTool;
  onCursorToolChange: (tool: CursorTool) => void;
  baselineAnchors: number[];
  onClearBaselineAnchors: () => void;
  annotations: PlotAnnotation[];
  selectedAnnotationId: string | null;
  annotationDefaults: AnnotationStyleDefaults;
  onAnnotationDefaultsChange: (patch: Partial<AnnotationStyleDefaults>) => void;
  onSelectAnnotation: (id: string | null) => void;
  onUpdateAnnotation: (id: string, patch: Partial<PlotAnnotation>) => void;
  onDeleteAnnotation: (id: string) => void;
  onClearAnnotations: () => void;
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

const QUICK_COLORS = ['#000000', '#DC2626', '#1D4ED8', '#15803D', '#7C3AED', '#D97706', '#0891B2', '#475569'];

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
  onMoveSpectrum,
  onChangeColor,
  onRenameSpectrum,
  onUpdateSpectrumStyle,
  onOpenA2RInspector,
  activeTool,
  onCloseTool,
  cursorTool,
  onCursorToolChange,
  baselineAnchors,
  onClearBaselineAnchors,
  annotations,
  selectedAnnotationId,
  annotationDefaults,
  onAnnotationDefaultsChange,
  onSelectAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onClearAnnotations,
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
  const { lang, t } = useI18n();
  const toolTitles: Record<ProcessCategory, string> = {
    baseline: t('Базовая линия', 'Baseline Correction'),
    smooth: t('Сглаживание и нормализация', 'Smoothing & Normalization'),
    optics: t('Шкала, ATR и обрезка', 'Y-Scale, ATR & Truncate'),
    arithmetic: t('Арифметика и производные', 'Arithmetic & Derivatives'),
    peaks: t('Пики и интегрирование', 'Peaks & Integration'),
    annotate: t('Оформление и аннотации', 'Styling & Annotations'),
  };
  const activeSpectrum = useMemo(
    () => spectra.find((s) => s.id === activeSpectrumId) ?? spectra[0] ?? null,
    [spectra, activeSpectrumId]
  );

  // Состояние inline-переименования спектра в списке
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingValue, setRenamingValue] = useState('');

  const selectedAnnotation = useMemo(
    () => annotations.find((a) => a.id === selectedAnnotationId) ?? null,
    [annotations, selectedAnnotationId]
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
        label: t(`Базовая линия (${baseMethod.toUpperCase()})`, `Baseline (${baseMethod.toUpperCase()})`),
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
        label:
          smoothMethod === 'sg'
            ? t(`Савицкий–Голей (окно ${smoothWindow})`, `Savitzky–Golay (win ${smoothWindow})`)
            : t(`Скользящее среднее (${smoothWindow})`, `Moving Average (${smoothWindow})`),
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
    t,
  ]);

  const selectedCount = spectra.filter((s) => s.selected).length;
  const targetLabel =
    selectedCount > 1
      ? t(`к выбранным (${selectedCount})`, `selected (${selectedCount})`)
      : t('к активному', 'active');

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
            <span className="text-xs font-semibold text-slate-800">{t('Спектры', 'Spectra')}</span>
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
              {selectedCount < spectra.length ? t('Выбрать все', 'Select all') : t('Снять выбор', 'Clear selection')}
            </button>
          )}
        </div>

        <div className="overflow-y-auto flex-1 divide-y divide-slate-200 bg-white">
          {spectra.length === 0 ? (
            <div className="px-4 py-6 text-xs text-slate-500">
              {t('Нет открытых спектров. Загрузите файлы .a2r, .dx или .csv.', 'No spectra loaded. Import .a2r, .dx, or .csv files.')}
            </div>
          ) : (
            spectra.map((sp, idx) => {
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
                      aria-label={t(`Выбрать ${sp.name}`, `Select ${sp.name}`)}
                      className="h-3.5 w-3.5 accent-[var(--accent)] cursor-pointer"
                    />
                    <label
                      title={t('Изменить цвет линии спектра', 'Change curve color')}
                      onClick={(e) => e.stopPropagation()}
                      className="relative inline-block h-3 w-3 shrink-0 cursor-pointer border border-black/15"
                      style={{ backgroundColor: sp.color }}
                    >
                      <input
                        type="color"
                        value={sp.color}
                        onChange={(e) => onChangeColor(sp.id, e.target.value)}
                        aria-label={t(`Цвет линии ${sp.name}`, `Line color for ${sp.name}`)}
                        className="sr-only"
                      />
                    </label>
                    {renamingId === sp.id ? (
                      <input
                        type="text"
                        autoFocus
                        value={renamingValue}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenamingValue(e.target.value)}
                        onBlur={() => {
                          const trimmed = renamingValue.trim();
                          if (trimmed) onRenameSpectrum(sp.id, trimmed);
                          setRenamingId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const trimmed = renamingValue.trim();
                            if (trimmed) onRenameSpectrum(sp.id, trimmed);
                            setRenamingId(null);
                          } else if (e.key === 'Escape') {
                            setRenamingId(null);
                          }
                        }}
                        className="flex-1 min-w-0 px-1.5 py-0.5 text-xs bg-white border border-[var(--accent)] text-slate-900 focus:outline-none"
                      />
                    ) : (
                      <span
                        title={t('Двойной клик для переименования графика', 'Double-click to rename spectrum')}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setRenamingId(sp.id);
                          setRenamingValue(sp.name);
                        }}
                        className={`text-xs truncate flex-1 ${isActive ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'}`}
                      >
                        {sp.name}
                      </span>
                    )}
                    <button
                      type="button"
                      title={t('Переименовать подпись графика', 'Rename spectrum label')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingId(sp.id);
                        setRenamingValue(sp.name);
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title={sp.visible ? t('Скрыть кривую', 'Hide curve') : t('Показать кривую', 'Show curve')}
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
                      {xHi}–{xLo} {t('см⁻¹', 'cm⁻¹')} · {sp.x.length} · {unitLabel(sp.yUnit)} · {sp.sourceFormat.toUpperCase()}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {spectra.length > 1 && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            title={t('Поднять выше в списке и стопке', 'Move up in list & stack')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveSpectrum(sp.id, 'up');
                            }}
                            className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-25 disabled:hover:text-slate-400 cursor-pointer disabled:cursor-default"
                          >
                            <ChevronUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === spectra.length - 1}
                            title={t('Опустить ниже в списке и стопке', 'Move down in list & stack')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveSpectrum(sp.id, 'down');
                            }}
                            className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-25 disabled:hover:text-slate-400 cursor-pointer disabled:cursor-default"
                          >
                            <ChevronDown className="h-3 w-3" />
                          </button>
                        </>
                      )}
                      {sp.rawA2R && (
                        <button
                          type="button"
                          title={t('Инспектор потоков .a2r', '.a2r Stream Inspector')}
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
                            title={t(
                              `Отменить шаг (${sp.history[sp.history.length - 1].label})`,
                              `Undo step (${sp.history[sp.history.length - 1].label})`
                            )}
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
                            title={t('Сбросить к исходному файлу', 'Reset to original file')}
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
                        title={t('Дублировать спектр', 'Duplicate spectrum')}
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
                        title={t('Удалить спектр', 'Delete spectrum')}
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
              {toolTitles[activeTool]}
            </span>
            <button
              type="button"
              onClick={onCloseTool}
              title={t('Скрыть панель инструмента', 'Hide tool panel')}
              className="p-0.5 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4 bg-white">
            {!activeSpectrum ? (
              <p className="text-xs text-slate-500">
                {t('Откройте хотя бы один спектр, чтобы применить инструмент.', 'Open at least one spectrum to use this tool.')}
              </p>
            ) : (
              <>
                {/* 1. BASELINE CORRECTION */}
                {activeTool === 'baseline' && (
                <div className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t('Метод базовой линии', 'Baseline Method')}
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 border border-slate-200">
                      {(
                        [
                          { id: 'als', label: t('ALS (асимметр.)', 'ALS (asym.)') },
                          { id: 'rubberband', label: 'Rubberband' },
                          { id: 'poly', label: t('Полином (ModPoly)', 'Polynomial (ModPoly)') },
                          { id: 'anchors', label: t('По точкам', 'Anchor Points') },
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
                          <span className="text-slate-600">{t('Гладкость log₁₀(λ)', 'Smoothness log₁₀(λ)')}</span>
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
                          <span className="text-slate-600">{t('Асимметрия (p)', 'Asymmetry (p)')}</span>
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
                        <span className="text-slate-600">{t('Степень полинома', 'Polynomial Degree')}</span>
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
                        {t(
                          'Кликайте по графику, чтобы расставить опорные точки базовой линии (минимум 2).',
                          'Click on the plot to place baseline anchor points (minimum 2).'
                        )}
                      </p>
                      <div className="flex items-center justify-between">
                        <span className="font-mono tabular-nums text-slate-800">
                          {t('Точек:', 'Points:')} {baselineAnchors.length}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => onCursorToolChange('baselineAnchor')}
                            className={`text-xs font-medium cursor-pointer ${
                              cursorTool === 'baselineAnchor' ? 'text-[var(--accent)] underline' : 'text-slate-600'
                            }`}
                          >
                            {t('Режим точек', 'Pick points')}
                          </button>
                          {baselineAnchors.length > 0 && (
                            <button
                              type="button"
                              onClick={onClearBaselineAnchors}
                              className="text-xs text-rose-600 hover:underline cursor-pointer"
                            >
                              {t('Очистить', 'Clear')}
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
                    {t('Показывать пунктирный предпросмотр на графике', 'Show dashed baseline preview on plot')}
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
                    {t(`Вычесть базовую линию (${targetLabel})`, `Subtract Baseline (${targetLabel})`)}
                  </button>
                </div>
              )}

              {/* 2. SMOOTHING & NORMALIZATION */}
              {activeTool === 'smooth' && (
                <div className="space-y-4">
                  <div className="space-y-3 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">{t('Сглаживание шума', 'Noise Smoothing')}</h3>
                    <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setSmoothMethod('sg')}
                        className={`py-1.5 text-xs font-medium cursor-pointer ${
                          smoothMethod === 'sg' ? 'bg-white text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        {t('Савицкий–Голей', 'Savitzky–Golay')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSmoothMethod('ma')}
                        className={`py-1.5 text-xs font-medium cursor-pointer ${
                          smoothMethod === 'ma' ? 'bg-white text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        {t('Скользящее ср.', 'Moving Avg.')}
                      </button>
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600">{t('Ширина окна (точек)', 'Window Width (pts)')}</span>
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
                          <span className="text-slate-600">{t('Порядок полинома', 'Polynomial Order')}</span>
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
                      {t('Живой предпросмотр кривой', 'Live curve preview')}
                    </label>

                    <button
                      type="button"
                      onClick={() => onApplySmooth(smoothMethod, smoothWindow, smoothPoly)}
                      className="w-full py-2 px-3 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
                    >
                      {t(`Применить сглаживание (${targetLabel})`, `Apply Smoothing (${targetLabel})`)}
                    </button>
                  </div>

                  {/* Normalization */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900">{t('Нормализация интенсивности', 'Intensity Normalization')}</h3>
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
                        {t('Векторная (L2)', 'Vector (L2)')}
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
                        {t('По площади', 'By Area')}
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
                        {t('По пику (см⁻¹)', 'By Peak (cm⁻¹)')}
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
                      {t(`Преобразование оси Y (сейчас: ${activeSpectrum.yUnit})`, `Y-Axis Conversion (current: ${activeSpectrum.yUnit})`)}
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
                    <h3 className="text-xs font-semibold text-slate-900">{t('ATR-коррекция (НПВО)', 'ATR Correction')}</h3>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">{t('Кристалл ATR', 'ATR Crystal')}</label>
                        <select
                          value={atrCrystal}
                          onChange={(e) => setAtrCrystal(e.target.value as 'diamond' | 'znse' | 'ge' | 'si')}
                          className="w-full px-2 py-1.5 text-xs border border-slate-300 bg-white"
                        >
                          <option value="diamond">{t('Алмаз (n=2.40)', 'Diamond (n=2.40)')}</option>
                          <option value="znse">ZnSe (n=2.43)</option>
                          <option value="ge">{t('Германий (n=4.00)', 'Germanium (n=4.00)')}</option>
                          <option value="si">{t('Кремний (n=3.42)', 'Silicon (n=3.42)')}</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">{t('n образца', 'Sample n')}</label>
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
                        <label className="block text-[11px] text-slate-600 mb-1">{t('Угол падения (°)', 'Incidence Angle (°)')}</label>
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
                        <label className="block text-[11px] text-slate-600 mb-1">{t('Опорное ν (см⁻¹)', 'Ref. ν (cm⁻¹)')}</label>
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
                      {t(`Применить ATR-коррекцию (${targetLabel})`, `Apply ATR Correction (${targetLabel})`)}
                    </button>
                  </div>

                  {/* Truncate Range */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900">{t('Обрезка диапазона (см⁻¹)', 'Truncate Range (cm⁻¹)')}</h3>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">{t('От (верхн.)', 'From (high)')}</label>
                        <input
                          type="number"
                          value={cutMax}
                          onChange={(e) => setCutMax(parseFloat(e.target.value) || 4000)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">{t('До (нижн.)', 'To (low)')}</label>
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
                      {t(`Обрезать диапазон (${targetLabel})`, `Truncate Range (${targetLabel})`)}
                    </button>
                  </div>
                </div>
              )}

              {/* 4. ARITHMETIC & DERIVATIVES */}
              {activeTool === 'arithmetic' && (
                <div className="space-y-4">
                  {/* Subtraction A - k*B */}
                  <div className="space-y-2.5 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">{t('Вычитание спектров (A − k·B)', 'Spectral Subtraction (A − k·B)')}</h3>
                    <div className="text-[11px] text-slate-600 truncate">
                      {t('Спектр A:', 'Spectrum A:')} <span className="font-medium text-slate-900">{activeSpectrum.name}</span>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">{t('Вычитаемый спектр B', 'Subtrahend Spectrum B')}</label>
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
                        <span className="text-slate-600">{t('Коэффициент k', 'Factor k')}</span>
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
                      {t('Предпросмотр разностного спектра', 'Preview difference spectrum')}
                    </label>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={!subtrahendId || spectra.length < 2}
                        onClick={() => onApplySubtraction(subtrahendId, subFactor, true)}
                        className="py-1.5 px-2 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer"
                      >
                        {t('Новый спектр', 'New Spectrum')}
                      </button>
                      <button
                        type="button"
                        disabled={!subtrahendId || spectra.length < 2}
                        onClick={() => onApplySubtraction(subtrahendId, subFactor, false)}
                        className="py-1.5 px-2 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      >
                        {t('Заменить A', 'Replace A')}
                      </button>
                    </div>
                  </div>

                  {/* Average selected */}
                  <div className="space-y-2 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">{t('Усреднение', 'Averaging')}</h3>
                    <button
                      type="button"
                      disabled={selectedCount < 2}
                      onClick={onAverageSelected}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      {t(`Усреднить выбранные (${selectedCount})`, `Average Selected (${selectedCount})`)}
                    </button>
                  </div>

                  {/* Derivatives */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900">{t('Производные Савицкого–Голея', 'Savitzky–Golay Derivatives')}</h3>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600">{t('Окно дифференцирования', 'Differentiation Window')}</span>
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
                        {t('1-я (dY/dν)', '1st (dY/dν)')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyDerivative(2, derivWindow)}
                        className="py-1.5 px-2 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                      >
                        {t('2-я (d²Y/dν²)', '2nd (d²Y/dν²)')}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 5. PEAKS & AREA INTEGRATION */}
              {activeTool === 'peaks' && (
                <div className="space-y-4">
                  <div className="space-y-3 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">{t('Автопоиск пиков и подписи', 'Peak Detection & Labels')}</h3>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600">{t('Мин. выраженность (% от диап.)', 'Min. Prominence (% range)')}</span>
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
                        <label className="block text-[11px] text-slate-600 mb-1">{t('Мин. шаг (см⁻¹)', 'Min. Spacing (cm⁻¹)')}</label>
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
                        <label className="block text-[11px] text-slate-600 mb-1">{t('Макс. пиков', 'Max Peaks')}</label>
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
                        {t(`Найти пики (${targetLabel})`, `Find Peaks (${targetLabel})`)}
                      </button>
                      <button
                        type="button"
                        onClick={onClearPeaks}
                        className="py-2 px-2.5 text-xs text-slate-600 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 cursor-pointer"
                      >
                        {t('Сброс', 'Clear')}
                      </button>
                    </div>
                  </div>

                  {/* Area Integration */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900">{t('Интегрирование площадей', 'Band Area Integration')}</h3>
                    <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => onIntegralBaselineModeChange('linear')}
                        className={`py-1 text-xs font-medium cursor-pointer ${
                          integralBaselineMode === 'linear' ? 'bg-white text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        {t('Линейная базовая', 'Linear Baseline')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onIntegralBaselineModeChange('zero')}
                        className={`py-1 text-xs font-medium cursor-pointer ${
                          integralBaselineMode === 'zero' ? 'bg-white text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        {t('До Y = 0', 'To Y = 0')}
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
                      {cursorTool === 'integrate'
                        ? t('Выделите полосу мышью на графике', 'Drag across band on plot')
                        : t('Выделить интервал на графике', 'Select Interval on Plot')}
                    </button>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">{t('ν₁ (см⁻¹)', 'ν₁ (cm⁻¹)')}</label>
                        <input
                          type="number"
                          value={intEnd}
                          onChange={(e) => setIntEnd(parseFloat(e.target.value) || 1790)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">{t('ν₂ (см⁻¹)', 'ν₂ (cm⁻¹)')}</label>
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
                      {t('Вычислить площадь интервала', 'Calculate Interval Area')}
                    </button>
                  </div>
                </div>
              )}

              {/* 6. STYLING, LABELS & GRAPHICAL ANNOTATIONS */}
              {activeTool === 'annotate' && (
                <div className="space-y-4">
                  {/* Оформление и подпись активного графика */}
                  <div className="space-y-3 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">{t('Стиль и подпись кривой', 'Curve Style & Label')}</h3>

                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">{t('Подпись активного графика', 'Active Spectrum Label')}</label>
                      <input
                        type="text"
                        value={activeSpectrum.name}
                        onChange={(e) => onRenameSpectrum(activeSpectrum.id, e.target.value)}
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 bg-white text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">{t('Цвет кривой', 'Curve Color')}</label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={activeSpectrum.color}
                          onChange={(e) => onUpdateSpectrumStyle(activeSpectrum.id, { color: e.target.value })}
                          className="h-6 w-7 border border-slate-300 bg-white p-0 cursor-pointer shrink-0"
                        />
                        <div className="flex flex-wrap gap-1">
                          {QUICK_COLORS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => onUpdateSpectrumStyle(activeSpectrum.id, { color: c })}
                              className={`h-5 w-5 border cursor-pointer ${
                                activeSpectrum.color.toLowerCase() === c.toLowerCase()
                                  ? 'border-slate-900 ring-1 ring-slate-900'
                                  : 'border-slate-300'
                              }`}
                              style={{ backgroundColor: c }}
                              aria-label={t(`Цвет ${c}`, `Color ${c}`)}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600">{t('Толщина линии', 'Line Width')}</span>
                        <span className="font-mono tabular-nums text-slate-900">
                          {(activeSpectrum.lineWidth ?? 1.8).toFixed(1)} px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={4.6}
                        step={0.2}
                        value={activeSpectrum.lineWidth ?? 1.8}
                        onChange={(e) =>
                          onUpdateSpectrumStyle(activeSpectrum.id, { lineWidth: parseFloat(e.target.value) })
                        }
                        className="w-full accent-[var(--accent)]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1.5">{t('Вид линии кривой', 'Line Style')}</label>
                      <div className="grid grid-cols-2 gap-1">
                        {LINE_STYLE_OPTIONS.map((opt) => {
                          const active = (activeSpectrum.lineStyle ?? 'solid') === opt.id;
                          const dash = getLineDashPattern(opt.id, 1.5).join(',');
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onUpdateSpectrumStyle(activeSpectrum.id, { lineStyle: opt.id })}
                              className={`px-2 py-1.5 border text-left transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-text)]'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <svg viewBox="0 0 80 8" className="w-full h-2 mb-1">
                                <line
                                  x1="0"
                                  y1="4"
                                  x2="80"
                                  y2="4"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeDasharray={dash || undefined}
                                />
                              </svg>
                              <span className="block text-[10px] leading-tight truncate">
                                {translateLineStyle(opt.id, lang)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Инструменты рисования на графике */}
                  <div className="space-y-3 pb-4 border-b border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900">{t('Рисование и текст на графике', 'Drawing & Text Annotations')}</h3>
                    <div className="grid grid-cols-4 gap-1 p-0.5 bg-slate-100 border border-slate-200">
                      {(
                        [
                          { id: 'select', label: t('Выбор', 'Select'), icon: MousePointer2 },
                          { id: 'rect', label: t('Зона', 'Box'), icon: Square },
                          { id: 'line', label: t('Линия', 'Line'), icon: Minus },
                          { id: 'text', label: t('Текст', 'Text'), icon: Type },
                        ] as const
                      ).map((item) => {
                        const Icon = item.icon;
                        const active = cursorTool === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onCursorToolChange(item.id)}
                            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 text-[10px] font-medium cursor-pointer ${
                              active ? 'bg-white text-[var(--accent-text)] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-[11px] text-slate-500 leading-snug">
                      {cursorTool === 'rect'
                        ? t(
                            'Потяните мышью по графику, чтобы выделить зону прямоугольником (Shift — квадрат).',
                            'Drag across the plot to draw a highlight rectangle (hold Shift for a square).'
                          )
                        : cursorTool === 'line'
                          ? t(
                              'Потяните мышью для линии или стрелки (Shift — строго горизонтально/вертикально).',
                              'Drag on the plot to draw a line or arrow (hold Shift to snap horizontally/vertically).'
                            )
                          : cursorTool === 'text'
                            ? t(
                                'Кликните в любом месте активного графика, чтобы разместить текстовую подпись.',
                                'Click anywhere on the active plot to place a text label.'
                              )
                            : t(
                                'Кликните по фигуре или тексту, чтобы выделить и перетащить; Delete — удалить.',
                                'Click a shape or text to select and move; press Delete to remove.'
                              )}
                    </p>

                    {/* Свойства выбранного объекта или стиль новых объектов */}
                    <div className="space-y-2.5 border border-slate-200 bg-[#F8FAFC] p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-800">
                          {selectedAnnotation
                            ? selectedAnnotation.type === 'rect'
                              ? t('Выбрана зона (прямоугольник)', 'Selected Box Region')
                              : selectedAnnotation.type === 'line'
                                ? t('Выбрана линия / стрелка', 'Selected Line / Arrow')
                                : t('Выбрана текстовая подпись', 'Selected Text Label')
                            : t('Параметры новых объектов', 'New Annotation Style')}
                        </span>
                        {selectedAnnotation && (
                          <button
                            type="button"
                            onClick={() => onDeleteAnnotation(selectedAnnotation.id)}
                            className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                          >
                            {t('Удалить', 'Delete')}
                          </button>
                        )}
                      </div>

                      {/* Цвет объекта */}
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">{t('Цвет', 'Color')}</label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={selectedAnnotation ? selectedAnnotation.color : annotationDefaults.color}
                            onChange={(e) => {
                              const color = e.target.value;
                              if (selectedAnnotation) onUpdateAnnotation(selectedAnnotation.id, { color });
                              onAnnotationDefaultsChange({ color });
                            }}
                            className="h-6 w-7 border border-slate-300 bg-white p-0 cursor-pointer shrink-0"
                          />
                          <div className="flex flex-wrap gap-1">
                            {QUICK_COLORS.map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => {
                                  if (selectedAnnotation) onUpdateAnnotation(selectedAnnotation.id, { color: c });
                                  onAnnotationDefaultsChange({ color: c });
                                }}
                                className="h-4.5 w-4.5 border border-slate-300 cursor-pointer"
                                style={{ backgroundColor: c }}
                                aria-label={t(`Цвет объекта ${c}`, `Annotation color ${c}`)}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Текстовые параметры */}
                      {(selectedAnnotation?.type === 'text' || (!selectedAnnotation && cursorTool === 'text')) && (
                        <div className="space-y-2">
                          {selectedAnnotation?.type === 'text' && (
                            <div>
                              <label className="block text-[11px] text-slate-600 mb-1">{t('Текст подписи', 'Label Text')}</label>
                              <input
                                type="text"
                                value={selectedAnnotation.text}
                                onChange={(e) => onUpdateAnnotation(selectedAnnotation.id, { text: e.target.value })}
                                className="w-full px-2 py-1 text-xs border border-slate-300 bg-white"
                              />
                            </div>
                          )}
                          <div>
                            <div className="flex justify-between text-[11px] mb-0.5">
                              <span className="text-slate-600">{t('Размер шрифта', 'Font Size')}</span>
                              <span className="font-mono tabular-nums text-slate-900">
                                {selectedAnnotation?.type === 'text'
                                  ? selectedAnnotation.fontSize
                                  : annotationDefaults.fontSize}{' '}
                                px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={10}
                              max={28}
                              step={1}
                              value={
                                selectedAnnotation?.type === 'text'
                                  ? selectedAnnotation.fontSize
                                  : annotationDefaults.fontSize
                              }
                              onChange={(e) => {
                                const fontSize = parseInt(e.target.value, 10);
                                if (selectedAnnotation?.type === 'text') {
                                  onUpdateAnnotation(selectedAnnotation.id, { fontSize });
                                }
                                onAnnotationDefaultsChange({ fontSize });
                              }}
                              className="w-full accent-[var(--accent)]"
                            />
                          </div>
                          <div className="flex items-center gap-4 text-xs text-slate-700">
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={
                                  selectedAnnotation?.type === 'text' ? selectedAnnotation.bold : annotationDefaults.bold
                                }
                                onChange={(e) => {
                                  const bold = e.target.checked;
                                  if (selectedAnnotation?.type === 'text') {
                                    onUpdateAnnotation(selectedAnnotation.id, { bold });
                                  }
                                  onAnnotationDefaultsChange({ bold });
                                }}
                                className="accent-[var(--accent)]"
                              />
                              {t('Жирный', 'Bold')}
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={
                                  selectedAnnotation?.type === 'text'
                                    ? selectedAnnotation.background
                                    : annotationDefaults.background
                                }
                                onChange={(e) => {
                                  const background = e.target.checked;
                                  if (selectedAnnotation?.type === 'text') {
                                    onUpdateAnnotation(selectedAnnotation.id, { background });
                                  }
                                  onAnnotationDefaultsChange({ background });
                                }}
                                className="accent-[var(--accent)]"
                              />
                              {t('Подложка', 'Background')}
                            </label>
                          </div>
                        </div>
                      )}

                      {/* Параметры линии/рамки для прямоугольника и линии */}
                      {(!selectedAnnotation ? cursorTool !== 'text' : selectedAnnotation.type !== 'text') && (
                        <div className="space-y-2">
                          <div>
                            <div className="flex justify-between text-[11px] mb-0.5">
                              <span className="text-slate-600">{t('Толщина контура', 'Stroke Width')}</span>
                              <span className="font-mono tabular-nums text-slate-900">
                                {(selectedAnnotation && selectedAnnotation.type !== 'text'
                                  ? selectedAnnotation.lineWidth
                                  : annotationDefaults.lineWidth
                                ).toFixed(1)}{' '}
                                px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.8}
                              max={5.0}
                              step={0.2}
                              value={
                                selectedAnnotation && selectedAnnotation.type !== 'text'
                                  ? selectedAnnotation.lineWidth
                                  : annotationDefaults.lineWidth
                              }
                              onChange={(e) => {
                                const lineWidth = parseFloat(e.target.value);
                                if (selectedAnnotation && selectedAnnotation.type !== 'text') {
                                  onUpdateAnnotation(selectedAnnotation.id, { lineWidth });
                                }
                                onAnnotationDefaultsChange({ lineWidth });
                              }}
                              className="w-full accent-[var(--accent)]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] text-slate-600 mb-1">{t('Вид линии', 'Line Style')}</label>
                            <div className="grid grid-cols-2 gap-1">
                              {LINE_STYLE_OPTIONS.map((opt) => {
                                const currentStyle =
                                  selectedAnnotation && selectedAnnotation.type !== 'text'
                                    ? selectedAnnotation.lineStyle
                                    : annotationDefaults.lineStyle;
                                const active = currentStyle === opt.id;
                                const dash = getLineDashPattern(opt.id, 1.5).join(',');
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => {
                                      if (selectedAnnotation && selectedAnnotation.type !== 'text') {
                                        onUpdateAnnotation(selectedAnnotation.id, { lineStyle: opt.id });
                                      }
                                      onAnnotationDefaultsChange({ lineStyle: opt.id });
                                    }}
                                    className={`px-2 py-1 border text-left cursor-pointer ${
                                      active
                                        ? 'bg-white border-[var(--accent)] text-[var(--accent-text)]'
                                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    <svg viewBox="0 0 80 8" className="w-full h-2 mb-0.5">
                                      <line
                                        x1="0"
                                        y1="4"
                                        x2="80"
                                        y2="4"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeDasharray={dash || undefined}
                                      />
                                    </svg>
                                    <span className="block text-[10px] leading-tight truncate">
                                      {translateLineStyle(opt.id, lang)}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Заливка для прямоугольника */}
                          {(selectedAnnotation?.type === 'rect' || (!selectedAnnotation && cursorTool === 'rect')) && (
                            <div>
                              <div className="flex justify-between text-[11px] mb-0.5">
                                <span className="text-slate-600">{t('Заливка зоны', 'Region Fill')}</span>
                                <span className="font-mono tabular-nums text-slate-900">
                                  {Math.round(
                                    (selectedAnnotation?.type === 'rect'
                                      ? selectedAnnotation.fillOpacity
                                      : annotationDefaults.fillOpacity) * 100
                                  )}
                                  %
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={0.35}
                                step={0.05}
                                value={
                                  selectedAnnotation?.type === 'rect'
                                    ? selectedAnnotation.fillOpacity
                                    : annotationDefaults.fillOpacity
                                }
                                onChange={(e) => {
                                  const fillOpacity = parseFloat(e.target.value);
                                  if (selectedAnnotation?.type === 'rect') {
                                    onUpdateAnnotation(selectedAnnotation.id, { fillOpacity });
                                  }
                                  onAnnotationDefaultsChange({ fillOpacity });
                                }}
                                className="w-full accent-[var(--accent)]"
                              />
                            </div>
                          )}

                          {/* Стрелка для линии */}
                          {(selectedAnnotation?.type === 'line' || (!selectedAnnotation && cursorTool === 'line')) && (
                            <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={
                                  selectedAnnotation?.type === 'line'
                                    ? selectedAnnotation.arrowEnd
                                    : annotationDefaults.arrowEnd
                                }
                                onChange={(e) => {
                                  const arrowEnd = e.target.checked;
                                  if (selectedAnnotation?.type === 'line') {
                                    onUpdateAnnotation(selectedAnnotation.id, { arrowEnd });
                                  }
                                  onAnnotationDefaultsChange({ arrowEnd });
                                }}
                                className="accent-[var(--accent)]"
                              />
                              {t('Стрелка на конце линии', 'Arrowhead at end')}
                            </label>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Список аннотаций на графике */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-slate-900">
                        {t(`Объекты на графике (${annotations.length})`, `Plot Annotations (${annotations.length})`)}
                      </h3>
                      {annotations.length > 0 && (
                        <button
                          type="button"
                          onClick={onClearAnnotations}
                          className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                        >
                          {t('Очистить все', 'Clear all')}
                        </button>
                      )}
                    </div>
                    {annotations.length === 0 ? (
                      <p className="text-[11px] text-slate-500">
                        {t(
                          'Пока нет выделенных зон или подписей. Выберите «Зона», «Линия» или «Текст» и отметьте область на графике.',
                          'No boxes or labels yet. Choose Box, Line, or Text and mark an area on the plot.'
                        )}
                      </p>
                    ) : (
                      <div className="border border-slate-200 divide-y divide-slate-200 max-h-36 overflow-y-auto bg-white">
                        {annotations.map((ann) => {
                          const isSel = ann.id === selectedAnnotationId;
                          const label =
                            ann.type === 'text'
                              ? t(`Текст: «${ann.text}»`, `Text: "${ann.text}"`)
                              : ann.type === 'rect'
                                ? t(
                                    `Зона ${Math.round(Math.max(ann.x1, ann.x2))}–${Math.round(Math.min(ann.x1, ann.x2))} см⁻¹`,
                                    `Box ${Math.round(Math.max(ann.x1, ann.x2))}–${Math.round(Math.min(ann.x1, ann.x2))} cm⁻¹`
                                  )
                                : `${ann.arrowEnd ? t('Стрелка', 'Arrow') : t('Линия', 'Line')} (${Math.round(ann.x1)}→${Math.round(ann.x2)})`;
                          return (
                            <div
                              key={ann.id}
                              onClick={() => {
                                onSelectAnnotation(ann.id);
                                onCursorToolChange('select');
                              }}
                              className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] cursor-pointer ${
                                isSel ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium' : 'hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 min-w-0 truncate">
                                <span
                                  className="inline-block h-2.5 w-2.5 shrink-0 border border-black/15"
                                  style={{ backgroundColor: ann.color }}
                                />
                                <span className="truncate">{label}</span>
                              </span>
                              <button
                                type="button"
                                title={t('Удалить объект', 'Delete annotation')}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteAnnotation(ann.id);
                                }}
                                className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
            )}
          </div>
        </div>
      ) : (
        <div className="px-3.5 py-2.5 border-t border-slate-200 bg-[#F8FAFC] text-[11px] text-slate-500">
          {t(
            'Обработка, оформление кривых и аннотации доступны в меню «Инструменты» сверху.',
            'Processing, curve styling, and annotations are available in the "Tools" menu above.'
          )}
        </div>
      )}
    </aside>
  );
};
