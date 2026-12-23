import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  Hand,
  Maximize2,
  ArrowLeftRight,
  Grid3X3,
  Tag,
  Download,
  Crosshair,
  FlaskConical,
  X,
  ChevronDown,
  ChevronRight,
  Check,
  MousePointer2,
  Square,
  Minus,
  Type,
} from 'lucide-react';
import type {
  ActiveSection,
  AnnotationStyleDefaults,
  BottomTab,
  CursorTool,
  LineStyle,
  Peak,
  PlotAnnotation,
  PlotMode,
  PreviewOverlay,
  ProcessCategory,
  Spectrum,
  ViewBounds,
} from './core/types';
import { SCIENTIFIC_PALETTE } from './core/types';
import { parseSpectrumFile } from './core/parsers';
import { createDemoSpectra } from './core/sampleSpectra';
import {
  applyATRCorrection,
  applyBaselineCorrection,
  averageSpectra,
  computeALSBaseline,
  computeAnchorBaseline,
  computePolyBaseline,
  computeRubberbandBaseline,
  convertYUnit,
  findPeaks,
  integrateRegion,
  movingAverageFilter,
  normalizeSpectrum,
  resampleToGrid,
  savitzkyGolayFilter,
  truncateSpectrum,
} from './core/math/spectralMath';
import { IRCanvasPlot } from './components/IRCanvasPlot';
import { SpectraSidebar } from './components/SpectraSidebar';
import { BottomAnalysisTray } from './components/BottomAnalysisTray';
import { BatchA2RView } from './components/BatchA2RView';
import { CompoundLibraryView } from './components/CompoundLibraryView';
import { A2RInspectorModal } from './components/A2RInspectorModal';
import { ExportModal } from './components/ExportModal';
import { PistachioIcon } from './components/PistachioIcon';
import { APP_THEMES, THEME_STORAGE_KEY, getThemeById, loadSavedThemeId, type ThemeId } from './core/themes';
import {
  BUILTIN_COMPOUNDS,
  createSpectrumFromCompound,
  loadCustomCompounds,
  saveCustomCompounds,
  type ReferenceCompound,
} from './core/irDatabase';
import {
  computeStackLayout,
  formatScaleValue,
  formatUnitShort,
  getScaleBarPresets,
} from './core/stackLayout';
import {
  I18nProvider,
  translateThemeDesc,
  translateThemeName,
  useI18n,
} from './core/i18n';

function computeFullBounds(
  spectra: Spectrum[],
  plotMode: PlotMode,
  stackAutoSpacing: boolean,
  stackOffset: number,
  normalizeView: boolean,
  invertedX: boolean
): ViewBounds {
  const visible = spectra.filter((s) => s.visible && s.x.length > 0);
  if (visible.length === 0) {
    return { xMin: 650, xMax: 4000, yMin: -0.05, yMax: 1.2 };
  }

  let xMin = Infinity;
  let xMax = -Infinity;
  visible.forEach((sp) => {
    if (sp.x[0] < xMin) xMin = sp.x[0];
    if (sp.x[sp.x.length - 1] > xMax) xMax = sp.x[sp.x.length - 1];
  });

  if (plotMode === 'stack') {
    const layout = computeStackLayout(visible, normalizeView, stackAutoSpacing, stackOffset, invertedX, xMin, xMax);
    return {
      xMin,
      xMax,
      yMin: layout.yMin,
      yMax: layout.yMax,
    };
  }

  let yMin = Infinity;
  let yMax = -Infinity;

  visible.forEach((sp) => {
    if (normalizeView) {
      if (0 < yMin) yMin = 0;
      if (1 > yMax) yMax = 1;
    } else {
      for (let i = 0; i < sp.y.length; i++) {
        const v = sp.y[i];
        if (v < yMin) yMin = v;
        if (v > yMax) yMax = v;
      }
    }
  });

  const ySpan = yMax - yMin || 1;
  return {
    xMin,
    xMax,
    yMin: yMin - ySpan * 0.06,
    yMax: yMax + ySpan * 0.08,
  };
}

function AppWorkspace() {
  const { lang, setLang, t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeSection, setActiveSection] = useState<ActiveSection>('spectra');
  const [spectra, setSpectra] = useState<Spectrum[]>([]);
  const [activeSpectrumId, setActiveSpectrumId] = useState<string | null>(null);

  // Plot configuration
  const [plotMode, setPlotMode] = useState<PlotMode>('overlay');
  const [stackAutoSpacing, setStackAutoSpacing] = useState(true);
  const [stackOffset, setStackOffset] = useState(20);
  const [stackScaleBar, setStackScaleBar] = useState<number | 'auto'>('auto');
  const [normalizeView, setNormalizeView] = useState(false);
  const [invertedX, setInvertedX] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showPeaks, setShowPeaks] = useState(true);
  const [showPeakAssignments, setShowPeakAssignments] = useState(true);
  const [cursorTool, setCursorTool] = useState<CursorTool>('zoom');
  const [customBounds, setCustomBounds] = useState<ViewBounds | null>(null);

  // Пользовательская + встроенная база ИК-соединений
  const [customCompounds, setCustomCompounds] = useState<ReferenceCompound[]>(loadCustomCompounds);
  const allCompounds = useMemo(
    () => [...BUILTIN_COMPOUNDS, ...customCompounds],
    [customCompounds]
  );

  // Состояние панели инструментов, выпадающих меню и темы оформления
  const [activeTool, setActiveTool] = useState<ProcessCategory | null>(null);
  const [openMenu, setOpenMenu] = useState<'file' | 'tools' | null>(null);
  const [styleSubmenuOpen, setStyleSubmenuOpen] = useState(false);
  const [themeId, setThemeId] = useState<ThemeId>(loadSavedThemeId);
  const currentTheme = useMemo(() => getThemeById(themeId), [themeId]);
  const menuBarRef = useRef<HTMLDivElement>(null);
  const [previewOverlay, setPreviewOverlay] = useState<PreviewOverlay | null>(null);
  const [baselineAnchors, setBaselineAnchors] = useState<number[]>([]);
  const [annotations, setAnnotations] = useState<PlotAnnotation[]>([]);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [annotationDefaults, setAnnotationDefaults] = useState<AnnotationStyleDefaults>({
    color: '#DC2626',
    lineWidth: 1.8,
    lineStyle: 'dashed',
    fillOpacity: 0.1,
    arrowEnd: true,
    fontSize: 13,
    bold: true,
    background: true,
  });
  const [integralBaselineMode, setIntegralBaselineMode] = useState<'linear' | 'zero'>('linear');
  const [bottomTab, setBottomTab] = useState<BottomTab>('predict');
  const [trayCollapsed, setTrayCollapsed] = useState(false);

  // Применяем выбранную тему оформления к корню документа и сохраняем в localStorage
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeId);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeId);
    } catch {
      // Игнорируем недоступность localStorage
    }
  }, [themeId]);

  // Закрытие верхних контекстных меню по клику вне или клавише Escape
  useEffect(() => {
    if (!openMenu) {
      setStyleSubmenuOpen(false);
      return;
    }
    const onMouseDown = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setStyleSubmenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setStyleSubmenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  // Modals & Notification banner
  const [showExportModal, setShowExportModal] = useState(false);
  const [inspectorState, setInspectorState] = useState<{
    spectrum: Spectrum;
    onApply: (updated: Spectrum) => void;
  } | null>(null);
  const [notice, setNotice] = useState<{ text: string; type: 'info' | 'warn'; inspectSpectrumId?: string } | null>(null);

  const activeSpectrum = useMemo(
    () => spectra.find((s) => s.id === activeSpectrumId) ?? spectra[0] ?? null,
    [spectra, activeSpectrumId]
  );

  const stackMeta = useMemo(() => {
    const visible = spectra.filter((s) => s.visible && s.x.length > 0);
    const layout = computeStackLayout(visible, normalizeView, true, stackOffset, invertedX);
    const scaleUnit = activeSpectrum?.yUnit ?? layout.primaryUnit;
    return {
      autoAverageStep: layout.autoAverageStep,
      unit: scaleUnit,
      unitShort: formatUnitShort(scaleUnit, normalizeView, lang),
      presets: getScaleBarPresets(scaleUnit, normalizeView),
      inputStep: normalizeView
        ? 0.1
        : scaleUnit === '%T'
          ? 5
          : scaleUnit === 'Abs' || scaleUnit === 'T'
            ? 0.05
            : Math.max(0.001, Number((layout.autoAverageStep / 10).toPrecision(1))),
    };
  }, [spectra, normalizeView, stackOffset, invertedX, activeSpectrum, lang]);

  // Сбрасываем выбранный фиксированный калибр при смене единиц оси Y или нормализации
  useEffect(() => {
    setStackScaleBar('auto');
  }, [stackMeta.unit, normalizeView]);

  const fullBounds = useMemo(
    () => computeFullBounds(spectra, plotMode, stackAutoSpacing, stackOffset, normalizeView, invertedX),
    [spectra, plotMode, stackAutoSpacing, stackOffset, normalizeView, invertedX]
  );

  const bounds = customBounds ?? fullBounds;

  const showToast = useCallback((text: string, type: 'info' | 'warn' = 'info', inspectSpectrumId?: string) => {
    setNotice({ text, type, inspectSpectrumId });
  }, []);

  // File import handler (.a2r, .dx, .jdx, .spc, .csv, .txt, .dpt, .xy)
  const handleImportFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const added: Spectrum[] = [];
      const allWarnings: string[] = [];
      let inspectId: string | undefined;

      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        try {
          const res = await parseSpectrumFile(file);
          if (res.warnings.length > 0) allWarnings.push(...res.warnings);
          res.spectra.forEach((raw, idx) => {
            const id = `sp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            const colorIdx = (spectra.length + added.length + idx) % SCIENTIFIC_PALETTE.length;
            added.push({
              ...raw,
              id,
              color: SCIENTIFIC_PALETTE[colorIdx],
              visible: true,
              selected: added.length === 0 && spectra.length === 0,
            });
            if (res.warnings.length > 0 && raw.rawA2R && !inspectId) {
              inspectId = id;
            }
          });
        } catch (err) {
          allWarnings.push(
            t(
              `Не удалось открыть «${file.name}»: ${err instanceof Error ? err.message : 'ошибка чтения'}`,
              `Failed to open "${file.name}": ${err instanceof Error ? err.message : 'read error'}`
            )
          );
        }
      }

      if (added.length > 0) {
        setSpectra((prev) => [...prev, ...added]);
        setActiveSpectrumId(added[0].id);
        setCustomBounds(null);
        if (activeSection === 'batch' || activeSection === 'library') setActiveSection('spectra');
      }

      if (allWarnings.length > 0) {
        showToast(allWarnings[0], 'warn', inspectId);
      } else if (added.length > 0) {
        showToast(
          added.length === 1
            ? t(
                `Загружен спектр «${added[0].name}» (${added[0].x.length} точек)`,
                `Loaded spectrum "${added[0].name}" (${added[0].x.length} pts)`
              )
            : t(`Загружено спектров: ${added.length}`, `Loaded spectra: ${added.length}`),
          'info'
        );
      }
    },
    [spectra.length, activeSection, showToast, t]
  );

  // Открытие файлов по двойному клику в Windows при запуске внутри Electron
  useEffect(() => {
    const desktop = (
      window as unknown as {
        pistachioDesktop?: {
          notifyReady: () => void;
          onOpenFiles: (cb: (files: { name: string; bytes: ArrayBuffer }[]) => void) => () => void;
        };
      }
    ).pistachioDesktop;
    if (!desktop) return;

    const unsubscribe = desktop.onOpenFiles((incoming) => {
      const files = incoming.map((item) => new File([item.bytes], item.name));
      if (files.length > 0) void handleImportFiles(files);
    });
    desktop.notifyReady();
    return unsubscribe;
  }, [handleImportFiles]);

  const handleLoadDemo = () => {
    const demos = createDemoSpectra();
    setSpectra(demos);
    setActiveSpectrumId(demos[0].id);
    setCustomBounds(null);
    setActiveSection('spectra');
    showToast(
      t(
        'Загружены демонстрационные ИК-спектры (Полистирол и Аспирин).',
        'Loaded sample FTIR spectra (Polystyrene & Aspirin).'
      ),
      'info'
    );
  };

  // Helper: get target spectrum IDs for batch operations (all selected, or active if none selected)
  const getTargetIds = useCallback((): Set<string> => {
    const selected = spectra.filter((s) => s.selected).map((s) => s.id);
    if (selected.length > 0) return new Set(selected);
    if (activeSpectrum) return new Set([activeSpectrum.id]);
    return new Set();
  }, [spectra, activeSpectrum]);

  // Apply non-destructive transform with history stack push
  const transformTargets = useCallback(
    (
      label: string,
      fn: (sp: Spectrum) => { x: Float64Array; y: Float64Array; yUnit: Spectrum['yUnit'] }
    ) => {
      const targets = getTargetIds();
      if (targets.size === 0) return;

      try {
        setSpectra((prev) =>
          prev.map((sp) => {
            if (!targets.has(sp.id)) return sp;
            const nextData = fn(sp);
            const step = {
              id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              label,
              timestamp: Date.now(),
              x: sp.x.slice(),
              y: sp.y.slice(),
              yUnit: sp.yUnit,
            };
            return {
              ...sp,
              x: nextData.x,
              y: nextData.y,
              yUnit: nextData.yUnit,
              history: [...sp.history, step],
              peaks: [],
              integrals: [],
            };
          })
        );
        setCustomBounds(null);
        showToast(t(`Применено: ${label}`, `Applied: ${label}`), 'info');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : t('Ошибка обработки спектра', 'Spectrum processing error'),
          'warn'
        );
      }
    },
    [getTargetIds, showToast, t]
  );

  const handleUndoSpectrum = (id: string) => {
    setSpectra((prev) =>
      prev.map((sp) => {
        if (sp.id !== id || sp.history.length === 0) return sp;
        const last = sp.history[sp.history.length - 1];
        return {
          ...sp,
          x: last.x,
          y: last.y,
          yUnit: last.yUnit,
          history: sp.history.slice(0, -1),
          peaks: [],
          integrals: [],
        };
      })
    );
    setCustomBounds(null);
  };

  const handleResetSpectrum = (id: string) => {
    setSpectra((prev) =>
      prev.map((sp) => {
        if (sp.id !== id) return sp;
        return {
          ...sp,
          x: sp.original.x.slice(),
          y: sp.original.y.slice(),
          yUnit: sp.original.yUnit,
          history: [],
          peaks: [],
          integrals: [],
        };
      })
    );
    setCustomBounds(null);
  };

  const handleDuplicateSpectrum = (id: string) => {
    const src = spectra.find((s) => s.id === id);
    if (!src) return;
    const nextId = `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const copy: Spectrum = {
      ...src,
      id: nextId,
      name: `${src.name} (${t('копия', 'copy')})`,
      color: SCIENTIFIC_PALETTE[spectra.length % SCIENTIFIC_PALETTE.length],
      x: src.x.slice(),
      y: src.y.slice(),
      original: { x: src.original.x.slice(), y: src.original.y.slice(), yUnit: src.original.yUnit },
      history: [...src.history],
      peaks: [...src.peaks],
      integrals: [...src.integrals],
      selected: false,
    };
    setSpectra((prev) => [...prev, copy]);
    setActiveSpectrumId(nextId);
  };

  const handleDeleteSpectrum = (id: string) => {
    setSpectra((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeSpectrumId === id) {
        setActiveSpectrumId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleMoveSpectrum = (id: string, direction: 'up' | 'down') => {
    setSpectra((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item);
      return next;
    });
  };

  const handleChangeSpectrumColor = (id: string, color: string) => {
    setSpectra((prev) => prev.map((s) => (s.id === id ? { ...s, color } : s)));
  };

  const handleRenameSpectrum = (id: string, name: string) => {
    setSpectra((prev) => prev.map((s) => (s.id === id ? { ...s, name } : s)));
  };

  const handleUpdateSpectrumStyle = (
    id: string,
    patch: { color?: string; lineWidth?: number; lineStyle?: LineStyle }
  ) => {
    setSpectra((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handleApplyColorsBatch = (colors: Record<string, string>) => {
    setSpectra((prev) => prev.map((s) => (colors[s.id] ? { ...s, color: colors[s.id] } : s)));
    showToast(
      t('Цвета линий применены к рабочему графику.', 'Line colors applied to workspace plot.'),
      'info'
    );
  };

  const handleAddAnnotation = (ann: PlotAnnotation) => {
    setAnnotations((prev) => [...prev, ann]);
    setSelectedAnnotationId(ann.id);
    setActiveTool('annotate');
  };

  const handleUpdateAnnotation = (id: string, patch: Partial<PlotAnnotation>) => {
    setAnnotations((prev) =>
      prev.map((a) => (a.id === id ? ({ ...a, ...patch } as PlotAnnotation) : a))
    );
  };

  const handleDeleteAnnotation = (id: string) => {
    setAnnotations((prev) => prev.filter((a) => a.id !== id));
    setSelectedAnnotationId((curr) => (curr === id ? null : curr));
  };

  const handleSelectDrawTool = (tool: CursorTool) => {
    setCursorTool(tool);
    if (tool === 'select' || tool === 'rect' || tool === 'line' || tool === 'text') {
      setActiveTool('annotate');
    }
  };

  const handleOpenA2RInspector = (id: string) => {
    const sp = spectra.find((s) => s.id === id);
    if (!sp?.rawA2R) return;
    setInspectorState({
      spectrum: sp,
      onApply: (updated) => {
        setSpectra((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
        setCustomBounds(null);
        showToast(
          t(`Поток .a2r для «${updated.name}» обновлен.`, `Updated .a2r stream for "${updated.name}".`),
          'info'
        );
      },
    });
  };

  // Processing handlers
  const handleApplyBaseline = (
    method: 'als' | 'rubberband' | 'poly' | 'anchors',
    params: { lambda: number; p: number; polyDegree: number }
  ) => {
    const labelMap = {
      als: t(
        `Базовая линия ALS (λ=10^${Math.log10(params.lambda).toFixed(1)})`,
        `ALS Baseline (λ=10^${Math.log10(params.lambda).toFixed(1)})`
      ),
      rubberband: t('Базовая линия Rubberband', 'Rubberband Baseline'),
      poly: t(
        `Базовая линия ModPoly (степень ${params.polyDegree})`,
        `ModPoly Baseline (deg ${params.polyDegree})`
      ),
      anchors: t(
        `Базовая линия по точкам (${baselineAnchors.length} тчк)`,
        `Anchor Baseline (${baselineAnchors.length} pts)`
      ),
    };
    transformTargets(labelMap[method], (sp) => {
      const isT = sp.yUnit === '%T' || sp.yUnit === 'T';
      let base: Float64Array;
      if (method === 'als') base = computeALSBaseline(sp.y, params.lambda, params.p, 10, isT);
      else if (method === 'rubberband') base = computeRubberbandBaseline(sp.x, sp.y, isT);
      else if (method === 'poly') base = computePolyBaseline(sp.x, sp.y, params.polyDegree, 18, isT);
      else base = computeAnchorBaseline(sp.x, sp.y, baselineAnchors);
      return { x: sp.x, y: applyBaselineCorrection(sp.y, base, sp.yUnit), yUnit: sp.yUnit };
    });
    if (method === 'anchors') {
      setBaselineAnchors([]);
      setCursorTool('zoom');
    }
  };

  const handleApplySmooth = (method: 'sg' | 'ma', windowSize: number, polyOrder: number) => {
    const label =
      method === 'sg'
        ? t(
            `Савицкий–Голей (окно ${windowSize}, полином ${polyOrder})`,
            `Savitzky–Golay (win ${windowSize}, poly ${polyOrder})`
          )
        : t(`Скользящее среднее (окно ${windowSize})`, `Moving Average (win ${windowSize})`);
    transformTargets(label, (sp) => ({
      x: sp.x,
      y: method === 'sg' ? savitzkyGolayFilter(sp.x, sp.y, windowSize, polyOrder, 0) : movingAverageFilter(sp.y, windowSize),
      yUnit: sp.yUnit,
    }));
  };

  const handleApplyNormalize = (mode: 'minmax' | 'vector' | 'snv' | 'area' | 'peak', peakWn?: number) => {
    const names = {
      minmax: t('Нормализация Min–Max [0..1]', 'Min–Max Normalization [0..1]'),
      vector: t('Векторная нормализация (L2)', 'Vector Normalization (L2)'),
      snv: t('Нормализация SNV', 'SNV Normalization'),
      area: t('Нормализация по площади', 'Area Normalization'),
      peak: t(`Нормализация по пику ${peakWn} см⁻¹`, `Peak Normalization at ${peakWn} cm⁻¹`),
    };
    transformTargets(names[mode], (sp) => ({
      x: sp.x,
      y: normalizeSpectrum(sp.x, sp.y, mode, peakWn),
      yUnit: sp.yUnit,
    }));
  };

  const handleApplyUnitConversion = (target: 'Abs' | '%T' | 'T') => {
    transformTargets(t(`Конвертация оси Y → ${target}`, `Y-Axis Conversion → ${target}`), (sp) => ({
      x: sp.x,
      y: convertYUnit(sp.y, sp.yUnit, target),
      yUnit: target,
    }));
  };

  const handleApplyATR = (nCrystal: number, nSample: number, angleDeg: number, refWn: number) => {
    transformTargets(
      t(`ATR-коррекция (n=${nCrystal}, ${angleDeg}°)`, `ATR Correction (n=${nCrystal}, ${angleDeg}°)`),
      (sp) => ({
        x: sp.x,
        y: applyATRCorrection(sp.x, sp.y, sp.yUnit, nCrystal, nSample, angleDeg, refWn),
        yUnit: sp.yUnit,
      })
    );
  };

  const handleApplyTruncate = (minWn: number, maxWn: number) => {
    transformTargets(
      t(
        `Обрезка диапазона ${Math.max(minWn, maxWn)}–${Math.min(minWn, maxWn)} см⁻¹`,
        `Truncate ${Math.max(minWn, maxWn)}–${Math.min(minWn, maxWn)} cm⁻¹`
      ),
      (sp) => {
        const cut = truncateSpectrum(sp.x, sp.y, minWn, maxWn);
        return { x: cut.x, y: cut.y, yUnit: sp.yUnit };
      }
    );
  };

  const handleApplyDerivative = (order: 1 | 2, windowSize: number) => {
    transformTargets(
      t(
        `${order}-я производная Савицкого–Голея (окно ${windowSize})`,
        `${order === 1 ? '1st' : '2nd'} Savitzky–Golay Derivative (win ${windowSize})`
      ),
      (sp) => ({
        x: sp.x,
        y: savitzkyGolayFilter(sp.x, sp.y, windowSize, 3, order),
        yUnit: order === 1 ? 'd1' : 'd2',
      })
    );
  };

  const handleApplySubtraction = (subtrahendId: string, factor: number, createNew: boolean) => {
    if (!activeSpectrum) return;
    const other = spectra.find((s) => s.id === subtrahendId);
    if (!other) return;
    const resampledB = resampleToGrid(other.x, other.y, activeSpectrum.x);
    const diffY = new Float64Array(activeSpectrum.y.length);
    for (let i = 0; i < diffY.length; i++) {
      diffY[i] = activeSpectrum.y[i] - factor * resampledB[i];
    }

    if (createNew) {
      const nextId = `sp-sub-${Date.now()}`;
      const newSp: Spectrum = {
        id: nextId,
        name: `${activeSpectrum.name} − ${factor.toFixed(2)}·${other.name}`,
        fileName: 'subtraction.csv',
        sourceFormat: activeSpectrum.sourceFormat,
        color: SCIENTIFIC_PALETTE[spectra.length % SCIENTIFIC_PALETTE.length],
        visible: true,
        selected: false,
        x: activeSpectrum.x.slice(),
        y: diffY,
        yUnit: activeSpectrum.yUnit,
        original: { x: activeSpectrum.x.slice(), y: diffY.slice(), yUnit: activeSpectrum.yUnit },
        history: [],
        metadata: {
          [t('Операция', 'Operation')]: t(`Вычитание A − ${factor.toFixed(2)}·B`, `Subtraction A − ${factor.toFixed(2)}·B`),
          [t('Спектр A', 'Spectrum A')]: activeSpectrum.name,
          [t('Спектр B', 'Spectrum B')]: other.name,
        },
        peaks: [],
        integrals: [],
      };
      setSpectra((prev) => [...prev, newSp]);
      setActiveSpectrumId(nextId);
      setCustomBounds(null);
      showToast(t('Создан разностный спектр.', 'Difference spectrum created.'), 'info');
    } else {
      transformTargets(
        t(`Вычитание − ${factor.toFixed(2)}·${other.name}`, `Subtract − ${factor.toFixed(2)}·${other.name}`),
        () => ({
          x: activeSpectrum.x,
          y: diffY,
          yUnit: activeSpectrum.yUnit,
        })
      );
    }
  };

  const handleAverageSelected = () => {
    const selected = spectra.filter((s) => s.selected);
    if (selected.length < 2) return;
    const res = averageSpectra(selected);
    if (!res) {
      showToast(
        t(
          'У выбранных спектров нет общего перекрытия волновых чисел.',
          'Selected spectra have no overlapping wavenumber range.'
        ),
        'warn'
      );
      return;
    }
    const nextId = `sp-avg-${Date.now()}`;
    const newSp: Spectrum = {
      id: nextId,
      name: t(`Средний спектр (${selected.length} шт.)`, `Average Spectrum (${selected.length})`),
      fileName: 'average.csv',
      sourceFormat: selected[0].sourceFormat,
      color: SCIENTIFIC_PALETTE[spectra.length % SCIENTIFIC_PALETTE.length],
      visible: true,
      selected: false,
      x: res.x,
      y: res.y,
      yUnit: selected[0].yUnit,
      original: { x: res.x.slice(), y: res.y.slice(), yUnit: selected[0].yUnit },
      history: [],
      metadata: {
        [t('Операция', 'Operation')]: t(`Усреднение ${selected.length} спектров`, `Average of ${selected.length} spectra`),
      },
      peaks: [],
      integrals: [],
    };
    setSpectra((prev) => [...prev, newSp]);
    setActiveSpectrumId(nextId);
    setCustomBounds(null);
    showToast(
      t(
        `Создан усредненный спектр из ${selected.length} спектров.`,
        `Created averaged spectrum from ${selected.length} spectra.`
      ),
      'info'
    );
  };

  const handleFindPeaks = (minProminence: number, minDistanceCm: number, maxPeaks: number) => {
    const targets = getTargetIds();
    if (targets.size === 0) return;
    let totalFound = 0;
    setSpectra((prev) =>
      prev.map((sp) => {
        if (!targets.has(sp.id)) return sp;
        const pks = findPeaks(sp.x, sp.y, sp.yUnit, { minProminence, minDistanceCm, maxPeaks });
        totalFound += pks.length;
        return { ...sp, peaks: pks };
      })
    );
    setShowPeaks(true);
    setBottomTab('peaks');
    setTrayCollapsed(false);
    showToast(t(`Найдено пиков: ${totalFound}`, `Peaks detected: ${totalFound}`), 'info');
  };

  const handleClearPeaks = () => {
    const targets = getTargetIds();
    setSpectra((prev) => prev.map((sp) => (targets.has(sp.id) ? { ...sp, peaks: [] } : sp)));
  };

  const handleAddIntegral = (xStart: number, xEnd: number, mode: 'linear' | 'zero' = integralBaselineMode) => {
    if (!activeSpectrum) return;
    const region = integrateRegion(activeSpectrum.x, activeSpectrum.y, activeSpectrum.yUnit, xStart, xEnd, mode);
    setSpectra((prev) =>
      prev.map((sp) => (sp.id === activeSpectrum.id ? { ...sp, integrals: [...sp.integrals, region] } : sp))
    );
    setBottomTab('integrals');
    setTrayCollapsed(false);
    showToast(
      t(
        `Площадь [${Math.round(region.xEnd)}–${Math.round(region.xStart)} см⁻¹]: S = ${region.netArea.toFixed(3)}`,
        `Area [${Math.round(region.xEnd)}–${Math.round(region.xStart)} cm⁻¹]: S = ${region.netArea.toFixed(3)}`
      ),
      'info'
    );
  };

  const handleFocusWavenumber = (wn: number) => {
    const halfSpan = 220;
    setCustomBounds({
      ...bounds,
      xMin: wn - halfSpan,
      xMax: wn + halfSpan,
    });
  };

  const handleLoadReferenceCompound = (compound: ReferenceCompound, switchToSpectra = true) => {
    const sp = createSpectrumFromCompound(compound, spectra.length);
    if (lang === 'en') {
      sp.name = `${compound.nameEn} (ref.)`;
    }
    setSpectra((prev) => [...prev, sp]);
    setActiveSpectrumId(sp.id);
    setCustomBounds(null);
    setShowPeaks(true);
    setShowPeakAssignments(true);
    if (switchToSpectra) {
      setActiveSection('spectra');
      setBottomTab('predict');
      setTrayCollapsed(false);
    }
    const cname = lang === 'en' ? compound.nameEn : compound.nameRu;
    showToast(
      t(
        `Загружен эталон из базы: ${cname} (${compound.formula}).`,
        `Loaded library reference: ${cname} (${compound.formula}).`
      ),
      'info'
    );
  };

  const handleApplyPeakAssignments = (spectrumId: string, peaks: Peak[], sourceLabel?: string) => {
    setSpectra((prev) => prev.map((sp) => (sp.id === spectrumId ? { ...sp, peaks } : sp)));
    setShowPeaks(true);
    setShowPeakAssignments(true);
    showToast(
      sourceLabel
        ? t(
            `Отнесено пиков: ${peaks.length} (эталон: ${sourceLabel}).`,
            `Assigned ${peaks.length} peaks (reference: ${sourceLabel}).`
          )
        : t(
            `Отнесено пиков: ${peaks.length} по функциональным группам.`,
            `Assigned ${peaks.length} peaks by functional groups.`
          ),
      'info'
    );
  };

  const handleApplyCompoundAssignment = (spectrumId: string, peaks: Peak[], compound: ReferenceCompound) => {
    const cname = lang === 'en' ? compound.nameEn : compound.nameRu;
    handleApplyPeakAssignments(spectrumId, peaks, cname);
    setActiveSection('spectra');
    setBottomTab('predict');
    setTrayCollapsed(false);
  };

  const handleAddCustomCompound = (compound: ReferenceCompound) => {
    setCustomCompounds((prev) => {
      const next = [compound, ...prev];
      saveCustomCompounds(next);
      return next;
    });
    const cname = lang === 'en' ? compound.nameEn : compound.nameRu;
    showToast(
      t(`Соединение «${cname}» добавлено в базу.`, `Added "${cname}" to compound library.`),
      'info'
    );
  };

  const handleDeleteCustomCompound = (id: string) => {
    setCustomCompounds((prev) => {
      const next = prev.filter((c) => c.id !== id);
      saveCustomCompounds(next);
      return next;
    });
    showToast(
      t('Соединение удалено из пользовательской базы.', 'Compound removed from custom library.'),
      'info'
    );
  };

  const handleNavClick = (sec: ActiveSection) => {
    setOpenMenu(null);
    setActiveSection(sec);
    if (sec === 'compare') {
      setBottomTab('compare');
      setTrayCollapsed(false);
    }
  };

  const handleOpenToolFromMenu = (tool: ProcessCategory) => {
    setOpenMenu(null);
    if (activeSection === 'batch' || activeSection === 'library') setActiveSection('spectra');
    setActiveTool(tool);
  };

  const handleClearWorkspace = () => {
    setOpenMenu(null);
    setSpectra([]);
    setActiveSpectrumId(null);
    setCustomBounds(null);
    setPreviewOverlay(null);
    setBaselineAnchors([]);
    setAnnotations([]);
    setSelectedAnnotationId(null);
    setActiveTool(null);
    showToast(t('Рабочая область очищена.', 'Workspace cleared.'), 'info');
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F8FAFC] text-slate-900">
      {/* Скрытый выбор файлов */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".a2r,.dx,.jdx,.jcamp,.spc,.csv,.txt,.dpt,.xy,.tsv"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Верхняя панель меню в стиле лабораторной станции */}
      <header className="h-12 px-4 bg-white border-b border-slate-200 flex items-center justify-between gap-6 shrink-0 relative z-30">
        {/* Левая группа: логотип с иконкой фисташки + контекстные меню + вкладки разделов */}
        <div ref={menuBarRef} className="flex items-center gap-1 h-full min-w-0">
          <button
            type="button"
            onClick={() => handleNavClick('spectra')}
            className="flex items-center gap-2 pr-3 mr-1 text-base font-bold tracking-tight text-[var(--accent-text)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PistachioIcon className="h-7 w-7 shrink-0" />
            <span>Pistachio-IR</span>
          </button>

          <span className="h-5 w-px bg-slate-200 mx-1 shrink-0" aria-hidden="true" />

          {/* Контекстное меню «Файл» */}
          <div className="relative h-full flex items-center">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'file' ? null : 'file'))}
              onMouseEnter={() => {
                if (openMenu && openMenu !== 'file') setOpenMenu('file');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                openMenu === 'file'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>{t('Файл', 'File')}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {openMenu === 'file' && (
              <div className="absolute left-0 top-full mt-0.5 w-64 bg-white border border-slate-300 shadow-md py-1 z-50 text-xs">
                <button
                  type="button"
                  onMouseEnter={() => setStyleSubmenuOpen(false)}
                  onClick={() => {
                    setOpenMenu(null);
                    fileInputRef.current?.click();
                  }}
                  className="w-full text-left px-3.5 py-2 text-slate-800 hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)] flex items-center justify-between cursor-pointer"
                >
                  <span>{t('Открыть / Импорт файлов…', 'Open / Import Files…')}</span>
                  <span className="font-mono text-[10px] text-slate-400">.a2r, .dx, .csv</span>
                </button>
                <button
                  type="button"
                  onMouseEnter={() => setStyleSubmenuOpen(false)}
                  onClick={() => {
                    setOpenMenu(null);
                    handleLoadDemo();
                  }}
                  className="w-full text-left px-3.5 py-2 text-slate-800 hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)] cursor-pointer"
                >
                  {t('Загрузить тестовые ИК-спектры', 'Load Sample IR Spectra')}
                </button>
                <div className="my-1 border-t border-slate-200" />
                <button
                  type="button"
                  disabled={spectra.length === 0}
                  onMouseEnter={() => setStyleSubmenuOpen(false)}
                  onClick={() => {
                    setOpenMenu(null);
                    setShowExportModal(true);
                  }}
                  className="w-full text-left px-3.5 py-2 text-slate-800 hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)] disabled:opacity-40 disabled:hover:bg-white flex items-center justify-between cursor-pointer"
                >
                  <span>{t('Экспорт данных и графика…', 'Export Data & Plot…')}</span>
                  <span className="font-mono text-[10px] text-slate-400">CSV, DX, SVG</span>
                </button>
                <button
                  type="button"
                  disabled={!activeSpectrum?.rawA2R}
                  onMouseEnter={() => setStyleSubmenuOpen(false)}
                  onClick={() => {
                    setOpenMenu(null);
                    if (activeSpectrum) handleOpenA2RInspector(activeSpectrum.id);
                  }}
                  className="w-full text-left px-3.5 py-2 text-slate-800 hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)] disabled:opacity-40 disabled:hover:bg-white cursor-pointer"
                >
                  {t('Инспектор потоков .a2r…', '.a2r Stream Inspector…')}
                </button>

                <div className="my-1 border-t border-slate-200" />

                {/* Подменю выбора стиля оформления */}
                <div
                  className="relative"
                  onMouseEnter={() => setStyleSubmenuOpen(true)}
                  onMouseLeave={() => setStyleSubmenuOpen(false)}
                >
                  <button
                    type="button"
                    onClick={() => setStyleSubmenuOpen((v) => !v)}
                    className={`w-full text-left px-3.5 py-2 flex items-center justify-between gap-2 cursor-pointer ${
                      styleSubmenuOpen
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'text-slate-800 hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span>{t('Стиль оформления', 'Theme Style')}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="inline-block h-3 w-3 rounded-[2px] border"
                        style={{
                          backgroundColor: currentTheme.swatch,
                          borderColor: currentTheme.swatchBorder ?? 'rgba(0,0,0,0.18)',
                        }}
                      />
                      <span className="text-[11px] text-slate-500">
                        {translateThemeName(currentTheme.id, currentTheme.name, lang)}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    </span>
                  </button>

                  {styleSubmenuOpen && (
                    <div className="absolute left-full top-0 ml-0.5 w-60 bg-white border border-slate-300 shadow-md py-1 z-50 text-xs">
                      {APP_THEMES.filter((th) => !th.special).map((th) => {
                        const selected = th.id === themeId;
                        return (
                          <button
                            key={th.id}
                            type="button"
                            onClick={() => {
                              setThemeId(th.id);
                              setOpenMenu(null);
                              setStyleSubmenuOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 cursor-pointer ${
                              selected
                                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                                : 'text-slate-800 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="inline-block h-3.5 w-3.5 rounded-[2px] border shrink-0"
                                style={{
                                  backgroundColor: th.swatch,
                                  borderColor: th.swatchBorder ?? 'rgba(0,0,0,0.18)',
                                }}
                              />
                              <span className="truncate">{translateThemeName(th.id, th.name, lang)}</span>
                            </span>
                            {selected && <Check className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />}
                          </button>
                        );
                      })}

                      <div className="my-1 border-t border-slate-200" />

                      {APP_THEMES.filter((th) => th.special).map((th) => {
                        const selected = th.id === themeId;
                        const desc = translateThemeDesc(th.id, th.description, lang);
                        return (
                          <button
                            key={th.id}
                            type="button"
                            onClick={() => {
                              setThemeId(th.id);
                              setOpenMenu(null);
                              setStyleSubmenuOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 cursor-pointer ${
                              selected
                                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                                : 'text-slate-800 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="inline-block h-3.5 w-3.5 rounded-[2px] border shrink-0"
                                style={{
                                  backgroundColor: th.swatch,
                                  borderColor: th.swatchBorder ?? '#C7B57E',
                                }}
                              />
                              <span className="min-w-0">
                                <span
                                  className="block font-semibold leading-tight"
                                  style={{ fontFamily: '"Comic Sans MS", "Comic Sans", "Pangolin", cursive, sans-serif' }}
                                >
                                  {translateThemeName(th.id, th.name, lang)}
                                </span>
                                {desc && (
                                  <span className="block text-[10px] text-slate-500 mt-0.5">{desc}</span>
                                )}
                              </span>
                            </span>
                            {selected && <Check className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Переключатель языка интерфейса */}
                <div
                  onMouseEnter={() => setStyleSubmenuOpen(false)}
                  className="px-3.5 py-2 flex items-center justify-between gap-2 text-slate-800"
                >
                  <span>{t('Язык интерфейса', 'Language')}</span>
                  <div className="inline-flex border border-slate-300 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => {
                        setLang('ru');
                        setOpenMenu(null);
                      }}
                      className={`px-2 py-0.5 text-[11px] font-mono cursor-pointer ${
                        lang === 'ru'
                          ? 'bg-[var(--accent)] text-white font-semibold'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      RU
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLang('en');
                        setOpenMenu(null);
                      }}
                      className={`px-2 py-0.5 text-[11px] font-mono cursor-pointer ${
                        lang === 'en'
                          ? 'bg-[var(--accent)] text-white font-semibold'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      EN
                    </button>
                  </div>
                </div>

                <div className="my-1 border-t border-slate-200" />
                <button
                  type="button"
                  disabled={spectra.length === 0}
                  onMouseEnter={() => setStyleSubmenuOpen(false)}
                  onClick={handleClearWorkspace}
                  className="w-full text-left px-3.5 py-2 text-rose-700 hover:bg-rose-50 disabled:opacity-40 disabled:hover:bg-white cursor-pointer"
                >
                  {t('Очистить рабочую область', 'Clear Workspace')}
                </button>
              </div>
            )}
          </div>

          {/* Контекстное меню «Инструменты» */}
          <div className="relative h-full flex items-center">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'tools' ? null : 'tools'))}
              onMouseEnter={() => {
                if (openMenu && openMenu !== 'tools') setOpenMenu('tools');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                openMenu === 'tools' || activeTool !== null
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>{t('Инструменты', 'Tools')}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {openMenu === 'tools' && (
              <div className="absolute left-0 top-full mt-0.5 w-72 bg-white border border-slate-300 shadow-md py-1 z-50 text-xs">
                {(
                  [
                    {
                      id: 'baseline',
                      title: t('Базовая линия', 'Baseline Correction'),
                      sub: t('ALS, Rubberband, ModPoly, точки', 'ALS, Rubberband, ModPoly, anchor points'),
                    },
                    {
                      id: 'smooth',
                      title: t('Сглаживание и нормализация', 'Smoothing & Normalization'),
                      sub: t('Савицкий–Голей, SNV, Min–Max', 'Savitzky–Golay, SNV, Min–Max'),
                    },
                    {
                      id: 'optics',
                      title: t('Шкала, ATR и обрезка', 'Y-Scale, ATR & Truncate'),
                      sub: t('Поглощение ↔ Пропускание, НПВО, диапазон', 'Absorbance ↔ Transmittance, ATR, range'),
                    },
                    {
                      id: 'arithmetic',
                      title: t('Арифметика и производные', 'Arithmetic & Derivatives'),
                      sub: t('A − k·B, среднее, 1-я / 2-я', 'A − k·B, average, 1st / 2nd derivative'),
                    },
                    {
                      id: 'peaks',
                      title: t('Пики и интегрирование', 'Peaks & Integration'),
                      sub: t('Автопоиск, площади полос', 'Auto-detect, band areas'),
                    },
                    {
                      id: 'annotate',
                      title: t('Оформление и аннотации', 'Styling & Annotations'),
                      sub: t('Линии, пунктир, зоны выделения, текст', 'Lines, dashes, highlight boxes, text labels'),
                    },
                  ] as const
                ).map((tool) => {
                  const selected = activeTool === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => handleOpenToolFromMenu(tool.id)}
                      className={`w-full text-left px-3.5 py-2 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-medium flex items-center justify-between">
                        <span>{tool.title}</span>
                        {selected && (
                          <span className="text-[10px] font-mono text-[var(--accent)]">
                            {t('открыто', 'open')}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{tool.sub}</div>
                    </button>
                  );
                })}
                <div className="my-1 border-t border-slate-200" />
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setActiveSection('spectra');
                    setBottomTab('predict');
                    setTrayCollapsed(false);
                  }}
                  className="w-full text-left px-3.5 py-2 text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <div className="font-medium">
                    {t('Предсказание групп и отнесение пиков', 'Group Prediction & Peak Assignment')}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {t('Анализ функциональных групп и assignment (± см⁻¹)', 'Functional group analysis & assignment (± cm⁻¹)')}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setActiveSection('library');
                  }}
                  className="w-full text-left px-3.5 py-2 text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <div className="font-medium">
                    {t(`База ИК-соединений (${allCompounds.length})`, `IR Compound Library (${allCompounds.length})`)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {t('Поиск эталонов, фталонитрилы, полимеры, растворители', 'Reference search, phthalonitriles, polymers, solvents')}
                  </div>
                </button>
                {activeTool && (
                  <>
                    <div className="my-1 border-t border-slate-200" />
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        setActiveTool(null);
                      }}
                      className="w-full text-left px-3.5 py-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                    >
                      {t('Скрыть панель инструмента', 'Hide Tool Panel')}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <span className="h-5 w-px bg-slate-200 mx-1 shrink-0" aria-hidden="true" />

          {/* Вкладки разделов слева рядом с контекстными меню */}
          <nav className="flex items-center gap-1 h-full text-sm font-medium text-slate-600">
            {(
              [
                { id: 'spectra', label: t('Спектры', 'Spectra') },
                { id: 'library', label: t('База соединений', 'Compound Library') },
                { id: 'batch', label: t('Конвертер .a2r', '.a2r Converter') },
                { id: 'compare', label: t('Сравнение', 'Compare') },
              ] as const
            ).map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`h-full px-2.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-[var(--accent)] border-[var(--accent)]'
                      : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Язык интерфейса и основное действие справа */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label={t('Выбор языка', 'Language selector')}
            className="inline-flex items-center border border-slate-300 bg-slate-50 shrink-0"
          >
            <button
              type="button"
              onClick={() => setLang('ru')}
              title="Русский"
              className={`px-2 py-1 text-[11px] font-mono leading-none transition-colors cursor-pointer ${
                lang === 'ru'
                  ? 'bg-white text-slate-900 font-semibold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              RU
            </button>
            <span className="w-px h-3.5 bg-slate-300" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setLang('en')}
              title="English"
              className={`px-2 py-1 text-[11px] font-mono leading-none transition-colors cursor-pointer ${
                lang === 'en'
                  ? 'bg-white text-slate-900 font-semibold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-1.5 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('Открыть файлы', 'Open Files')}
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE */}
      {activeSection === 'batch' ? (
        <BatchA2RView
          onSendToWorkspace={(batchSpectra) => {
            setSpectra((prev) => [...prev, ...batchSpectra]);
            if (batchSpectra[0]) setActiveSpectrumId(batchSpectra[0].id);
            setCustomBounds(null);
            setActiveSection('spectra');
            showToast(
              t(
                `Добавлено из пакета: ${batchSpectra.length} спектров.`,
                `Added ${batchSpectra.length} spectra from batch.`
              ),
              'info'
            );
          }}
          onInspectBatchSpectrum={(sp, onUpdated) => {
            setInspectorState({ spectrum: sp, onApply: onUpdated });
          }}
        />
      ) : activeSection === 'library' ? (
        <CompoundLibraryView
          compounds={allCompounds}
          activeSpectrum={activeSpectrum}
          onLoadReferenceCompound={handleLoadReferenceCompound}
          onApplyCompoundAssignment={handleApplyCompoundAssignment}
          onAddCustomCompound={handleAddCustomCompound}
          onDeleteCustomCompound={handleDeleteCustomCompound}
        />
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Control & Processing Console */}
          <SpectraSidebar
            spectra={spectra}
            activeSpectrumId={activeSpectrum?.id ?? null}
            onSelectActive={setActiveSpectrumId}
            onToggleVisible={(id) =>
              setSpectra((prev) => prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)))
            }
            onToggleSelected={(id) =>
              setSpectra((prev) => prev.map((s) => (s.id === id ? { ...s, selected: !s.selected } : s)))
            }
            onSelectAll={(selected) => setSpectra((prev) => prev.map((s) => ({ ...s, selected })))}
            onUndoSpectrum={handleUndoSpectrum}
            onResetSpectrum={handleResetSpectrum}
            onDuplicateSpectrum={handleDuplicateSpectrum}
            onDeleteSpectrum={handleDeleteSpectrum}
            onMoveSpectrum={handleMoveSpectrum}
            onChangeColor={handleChangeSpectrumColor}
            onRenameSpectrum={handleRenameSpectrum}
            onUpdateSpectrumStyle={handleUpdateSpectrumStyle}
            onOpenA2RInspector={handleOpenA2RInspector}
            activeTool={activeTool}
            onCloseTool={() => setActiveTool(null)}
            cursorTool={cursorTool}
            onCursorToolChange={handleSelectDrawTool}
            baselineAnchors={baselineAnchors}
            onClearBaselineAnchors={() => setBaselineAnchors([])}
            annotations={annotations}
            selectedAnnotationId={selectedAnnotationId}
            annotationDefaults={annotationDefaults}
            onAnnotationDefaultsChange={(patch) =>
              setAnnotationDefaults((prev) => ({ ...prev, ...patch }))
            }
            onSelectAnnotation={(id) => {
              setSelectedAnnotationId(id);
              if (id) setActiveTool('annotate');
            }}
            onUpdateAnnotation={handleUpdateAnnotation}
            onDeleteAnnotation={handleDeleteAnnotation}
            onClearAnnotations={() => {
              setAnnotations([]);
              setSelectedAnnotationId(null);
            }}
            onPreviewChange={setPreviewOverlay}
            onApplyBaseline={handleApplyBaseline}
            onApplySmooth={handleApplySmooth}
            onApplyNormalize={handleApplyNormalize}
            onApplyUnitConversion={handleApplyUnitConversion}
            onApplyATR={handleApplyATR}
            onApplyTruncate={handleApplyTruncate}
            onApplyDerivative={handleApplyDerivative}
            onApplySubtraction={handleApplySubtraction}
            onAverageSelected={handleAverageSelected}
            onFindPeaks={handleFindPeaks}
            onClearPeaks={handleClearPeaks}
            onAddManualIntegral={(xStart, xEnd, mode) => handleAddIntegral(xStart, xEnd, mode)}
            integralBaselineMode={integralBaselineMode}
            onIntegralBaselineModeChange={setIntegralBaselineMode}
          />

          {/* Right Stage: Plot Toolbar + HiDPI Canvas + Collapsible Bottom Tray */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {/* Workspace Plot Toolbar */}
            <div className="h-10 px-3 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 overflow-x-auto">
              <div className="flex items-center gap-2 shrink-0">
                {/* Cursor mode segmented buttons */}
                <div className="flex items-center p-0.5 bg-slate-200/70 border border-slate-200">
                  <button
                    type="button"
                    title={t('Масштабирование рамкой (ЛКМ) / колесом мыши', 'Box zoom (drag) or mouse wheel')}
                    onClick={() => setCursorTool('zoom')}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      cursorTool === 'zoom' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                    {t('Зум', 'Zoom')}
                  </button>
                  <button
                    type="button"
                    title={t('Перемещение графика (или Shift + ЛКМ)', 'Pan plot (or Shift + drag)')}
                    onClick={() => setCursorTool('pan')}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      cursorTool === 'pan' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Hand className="h-3.5 w-3.5" />
                    {t('Сдвиг', 'Pan')}
                  </button>
                  <button
                    type="button"
                    title={t('Выделить интервал интегрирования на графике', 'Select integration interval on plot')}
                    onClick={() => setCursorTool('integrate')}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      cursorTool === 'integrate' ? 'bg-[#1D4ED8] text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    {t('Площадь', 'Area')}
                  </button>
                </div>

                {/* Инструменты графического редактирования и аннотаций */}
                <div className="flex items-center p-0.5 bg-slate-200/70 border border-slate-200">
                  <button
                    type="button"
                    title={t('Выбрать и перетащить нарисованную зону, линию или текст', 'Select & drag box, line, or text label')}
                    onClick={() => handleSelectDrawTool('select')}
                    className={`inline-flex items-center gap-1 px-1.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      cursorTool === 'select' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <MousePointer2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={t('Нарисовать прямоугольник/квадрат для выделения зоны на графике (Shift — квадрат)', 'Draw highlight box on plot (hold Shift for square)')}
                    onClick={() => handleSelectDrawTool('rect')}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      cursorTool === 'rect' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Square className="h-3.5 w-3.5" />
                    {t('Зона', 'Box')}
                  </button>
                  <button
                    type="button"
                    title={t('Нарисовать линию или стрелку на графике (Shift — ровно по осям)', 'Draw line or arrow on plot (hold Shift to snap)')}
                    onClick={() => handleSelectDrawTool('line')}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      cursorTool === 'line' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Minus className="h-3.5 w-3.5" />
                    {t('Линия', 'Line')}
                  </button>
                  <button
                    type="button"
                    title={t('Разместить текстовую подпись в любом месте графика', 'Place text label anywhere on plot')}
                    onClick={() => handleSelectDrawTool('text')}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      cursorTool === 'text' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Type className="h-3.5 w-3.5" />
                    {t('Текст', 'Text')}
                  </button>
                </div>

                <button
                  type="button"
                  title={t('Сбросить масштаб 1:1 (или двойной клик по графику)', 'Reset zoom 1:1 (or double-click plot)')}
                  onClick={() => setCustomBounds(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <Maximize2 className="h-3 w-3" />
                  1:1
                </button>

                <button
                  type="button"
                  title={t('Переключить направление оси волновых чисел', 'Toggle wavenumber axis direction')}
                  onClick={() => setInvertedX((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  {invertedX ? '4000→400' : '400→4000'}
                </button>

                {/* Режим отображения: наложение или стопка друг над другом (Stack) */}
                <div className="flex items-center p-0.5 bg-slate-200/70 border border-slate-200">
                  <button
                    type="button"
                    title={t('Наложить все спектры на общую ось Y', 'Overlay all spectra on a shared Y axis')}
                    onClick={() => {
                      setPlotMode('overlay');
                      setCustomBounds(null);
                    }}
                    className={`px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      plotMode === 'overlay' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('Наложение', 'Overlay')}
                  </button>
                  <button
                    type="button"
                    title={t('Расположить спектры друг над другом в едином поле с масштабным отрезком Y', 'Stack spectra vertically in one frame with calibrated Y scale bar')}
                    onClick={() => {
                      setPlotMode('stack');
                      setCustomBounds(null);
                    }}
                    className={`px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      plotMode === 'stack' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Stack
                  </button>
                </div>

                {plotMode === 'stack' && (
                  <div className="inline-flex items-center gap-2 whitespace-nowrap">
                    <div className="inline-flex items-center gap-1 text-xs text-slate-600">
                      <span>{t('Сдвиг', 'Offset')}</span>
                      <button
                        type="button"
                        title={t('Автоматически подобрать вертикальный сдвиг без пересечений', 'Auto-compute non-overlapping vertical offset')}
                        onClick={() => {
                          setStackAutoSpacing(true);
                          setCustomBounds(null);
                        }}
                        className={`px-1.5 py-0.5 text-[11px] font-medium border cursor-pointer ${
                          stackAutoSpacing
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent-border)]'
                            : 'bg-white text-slate-600 border-slate-300 hover:text-slate-900'
                        }`}
                      >
                        {t('Авто', 'Auto')}
                      </button>
                      <input
                        type="number"
                        title={t(
                          `Ручной вертикальный шаг между спектрами (${stackMeta.unitShort})`,
                          `Manual vertical offset between spectra (${stackMeta.unitShort})`
                        )}
                        step={stackMeta.inputStep}
                        min={0}
                        value={stackAutoSpacing ? stackMeta.autoAverageStep : stackOffset}
                        onChange={(e) => {
                          const raw = parseFloat(e.target.value);
                          const next = Number.isFinite(raw) ? Math.max(0, raw) : 0;
                          setStackAutoSpacing(false);
                          setStackOffset(next);
                          setCustomBounds(null);
                        }}
                        className="w-16 px-1.5 py-0.5 text-xs font-mono tabular-nums border border-slate-300 bg-white"
                      />
                      <span className="text-[11px] font-mono text-slate-500">{stackMeta.unitShort}</span>
                    </div>

                    <label
                      title={t('Величина вертикального масштабного отрезка оси Y', 'Calibrated Y-axis scale bar value')}
                      className="inline-flex items-center gap-1 text-xs text-slate-600"
                    >
                      <span>{t('Шкала', 'Scale')}</span>
                      <select
                        value={stackScaleBar === 'auto' ? 'auto' : String(stackScaleBar)}
                        onChange={(e) => {
                          const val = e.target.value;
                          setStackScaleBar(val === 'auto' ? 'auto' : parseFloat(val));
                        }}
                        className="px-1.5 py-0.5 text-xs font-mono border border-slate-300 bg-white text-slate-800 cursor-pointer"
                      >
                        <option value="auto">{t('Авто', 'Auto')}</option>
                        {stackMeta.presets.map((p) => (
                          <option key={p} value={String(p)}>
                            {formatScaleValue(p)} {stackMeta.unitShort}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setNormalizeView((v) => !v);
                    setCustomBounds(null);
                  }}
                  className={`px-2 py-1 text-xs font-medium border whitespace-nowrap cursor-pointer ${
                    normalizeView
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
                      : 'bg-white text-slate-600 border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {t('Норм. вид', 'Norm. View')}
                </button>
                <button
                  type="button"
                  title={t('Сетка координат', 'Coordinate Grid')}
                  onClick={() => setShowGrid((v) => !v)}
                  className={`p-1.5 border cursor-pointer ${
                    showGrid
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
                      : 'bg-white text-slate-500 border-slate-300'
                  }`}
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title={t('Подписи пиков на графике', 'Peak Labels on Plot')}
                  onClick={() => setShowPeaks((v) => !v)}
                  className={`p-1.5 border cursor-pointer ${
                    showPeaks
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
                      : 'bg-white text-slate-500 border-slate-300'
                  }`}
                >
                  <Tag className="h-3.5 w-3.5" />
                </button>
                {spectra.length === 0 && (
                  <button
                    type="button"
                    onClick={handleLoadDemo}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <FlaskConical className="h-3.5 w-3.5 text-[var(--accent)]" />
                    {t('Демо', 'Demo')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={spectra.length === 0}
                  onClick={() => setShowExportModal(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('Экспорт', 'Export')}
                </button>
              </div>
            </div>

            {/* Interactive IR Canvas */}
            <IRCanvasPlot
              spectra={spectra}
              activeSpectrumId={activeSpectrum?.id ?? null}
              onSelectActive={setActiveSpectrumId}
              bounds={bounds}
              onBoundsChange={setCustomBounds}
              onResetZoom={() => setCustomBounds(null)}
              invertedX={invertedX}
              plotMode={plotMode}
              stackAutoSpacing={stackAutoSpacing}
              stackOffset={stackOffset}
              stackScaleBar={stackScaleBar}
              normalizeView={normalizeView}
              showGrid={showGrid}
              showPeaks={showPeaks}
              showPeakAssignments={showPeakAssignments}
              showIntegrals={true}
              cursorTool={cursorTool}
              previewOverlay={previewOverlay}
              baselineAnchors={baselineAnchors}
              annotations={annotations}
              selectedAnnotationId={selectedAnnotationId}
              annotationDefaults={annotationDefaults}
              onSelectAnnotation={(id) => {
                setSelectedAnnotationId(id);
                if (id) setActiveTool('annotate');
              }}
              onAddAnnotation={handleAddAnnotation}
              onUpdateAnnotation={handleUpdateAnnotation}
              onDeleteAnnotation={handleDeleteAnnotation}
              onAddBaselineAnchor={(wn) => setBaselineAnchors((prev) => [...prev, wn])}
              onAddIntegral={(xStart, xEnd) => handleAddIntegral(xStart, xEnd)}
              onOpenFilesClick={() => fileInputRef.current?.click()}
              onLoadDemo={handleLoadDemo}
              onDropFiles={handleImportFiles}
              theme={currentTheme}
            />

            {/* Collapsible Bottom Analytical Tray */}
            <BottomAnalysisTray
              spectra={spectra}
              activeSpectrum={activeSpectrum}
              activeTab={bottomTab}
              onTabChange={setBottomTab}
              collapsed={trayCollapsed}
              onToggleCollapsed={() => setTrayCollapsed((v) => !v)}
              currentBounds={bounds}
              compounds={allCompounds}
              showPeakAssignments={showPeakAssignments}
              onTogglePeakAssignments={setShowPeakAssignments}
              onApplyPeakAssignments={handleApplyPeakAssignments}
              onLoadReferenceCompound={handleLoadReferenceCompound}
              onOpenLibrary={() => setActiveSection('library')}
              onFocusWavenumber={handleFocusWavenumber}
              onDeleteIntegral={(spId, intId) =>
                setSpectra((prev) =>
                  prev.map((sp) =>
                    sp.id === spId ? { ...sp, integrals: sp.integrals.filter((r) => r.id !== intId) } : sp
                  )
                )
              }
              onUndoSpectrum={handleUndoSpectrum}
              onResetSpectrum={handleResetSpectrum}
              onOpenA2RInspector={handleOpenA2RInspector}
            />
          </div>
        </div>
      )}

      {/* Subtle Bottom-Right Toast Notification */}
      {notice && (
        <div
          className={`fixed bottom-4 right-4 z-40 max-w-md border px-3.5 py-2.5 text-xs flex items-center gap-3 bg-white shadow-sm ${
            notice.type === 'warn' ? 'border-amber-400 text-amber-900' : 'border-slate-300 text-slate-800'
          }`}
        >
          <span className="flex-1 leading-snug">{notice.text}</span>
          {notice.inspectSpectrumId && (
            <button
              type="button"
              onClick={() => {
                handleOpenA2RInspector(notice.inspectSpectrumId!);
                setNotice(null);
              }}
              className="font-medium text-[var(--accent)] underline whitespace-nowrap cursor-pointer"
            >
              {t('Инспектор .a2r', '.a2r Inspector')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Modals */}
      {inspectorState && (
        <A2RInspectorModal
          spectrum={inspectorState.spectrum}
          onClose={() => setInspectorState(null)}
          onApply={inspectorState.onApply}
        />
      )}

      {showExportModal && (
        <ExportModal
          spectra={spectra}
          activeSpectrum={activeSpectrum}
          bounds={bounds}
          invertedX={invertedX}
          plotMode={plotMode}
          stackAutoSpacing={stackAutoSpacing}
          stackOffset={stackOffset}
          stackScaleBar={stackScaleBar}
          normalizeView={normalizeView}
          showGrid={showGrid}
          showPeaks={showPeaks}
          showPeakAssignments={showPeakAssignments}
          annotations={annotations}
          onApplyColors={handleApplyColorsBatch}
          onClose={() => setShowExportModal(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <AppWorkspace />
    </I18nProvider>
  );
}
