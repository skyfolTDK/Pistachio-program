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
} from 'lucide-react';
import type {
  ActiveSection,
  BottomTab,
  CursorTool,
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
import { A2RInspectorModal } from './components/A2RInspectorModal';
import { ExportModal } from './components/ExportModal';
import { PistachioIcon } from './components/PistachioIcon';
import { APP_THEMES, THEME_STORAGE_KEY, getThemeById, loadSavedThemeId, type ThemeId } from './core/themes';

function computeFullBounds(
  spectra: Spectrum[],
  plotMode: PlotMode,
  stackOffset: number,
  normalizeView: boolean
): ViewBounds {
  const visible = spectra.filter((s) => s.visible && s.x.length > 0);
  if (visible.length === 0) {
    return { xMin: 650, xMax: 4000, yMin: -0.05, yMax: 1.2 };
  }

  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;

  visible.forEach((sp, idx) => {
    if (sp.x[0] < xMin) xMin = sp.x[0];
    if (sp.x[sp.x.length - 1] > xMax) xMax = sp.x[sp.x.length - 1];

    const offset = plotMode === 'stack' ? idx * stackOffset : 0;
    if (normalizeView) {
      if (offset < yMin) yMin = offset;
      if (1 + offset > yMax) yMax = 1 + offset;
    } else {
      for (let i = 0; i < sp.y.length; i++) {
        const v = sp.y[i] + offset;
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

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeSection, setActiveSection] = useState<ActiveSection>('spectra');
  const [spectra, setSpectra] = useState<Spectrum[]>([]);
  const [activeSpectrumId, setActiveSpectrumId] = useState<string | null>(null);

  // Plot configuration
  const [plotMode, setPlotMode] = useState<PlotMode>('overlay');
  const [stackOffset, setStackOffset] = useState(0.5);
  const [normalizeView, setNormalizeView] = useState(false);
  const [invertedX, setInvertedX] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showPeaks, setShowPeaks] = useState(true);
  const [cursorTool, setCursorTool] = useState<CursorTool>('zoom');
  const [customBounds, setCustomBounds] = useState<ViewBounds | null>(null);

  // Состояние панели инструментов, выпадающих меню и темы оформления
  const [activeTool, setActiveTool] = useState<ProcessCategory | null>(null);
  const [openMenu, setOpenMenu] = useState<'file' | 'tools' | null>(null);
  const [styleSubmenuOpen, setStyleSubmenuOpen] = useState(false);
  const [themeId, setThemeId] = useState<ThemeId>(loadSavedThemeId);
  const currentTheme = useMemo(() => getThemeById(themeId), [themeId]);
  const menuBarRef = useRef<HTMLDivElement>(null);
  const [previewOverlay, setPreviewOverlay] = useState<PreviewOverlay | null>(null);
  const [baselineAnchors, setBaselineAnchors] = useState<number[]>([]);
  const [integralBaselineMode, setIntegralBaselineMode] = useState<'linear' | 'zero'>('linear');
  const [bottomTab, setBottomTab] = useState<BottomTab>('peaks');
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

  const fullBounds = useMemo(
    () => computeFullBounds(spectra, plotMode, stackOffset, normalizeView),
    [spectra, plotMode, stackOffset, normalizeView]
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
            `Не удалось открыть «${file.name}»: ${err instanceof Error ? err.message : 'ошибка чтения'}`
          );
        }
      }

      if (added.length > 0) {
        setSpectra((prev) => [...prev, ...added]);
        setActiveSpectrumId(added[0].id);
        setCustomBounds(null);
        if (activeSection === 'batch') setActiveSection('spectra');
      }

      if (allWarnings.length > 0) {
        showToast(allWarnings[0], 'warn', inspectId);
      } else if (added.length > 0) {
        showToast(
          added.length === 1
            ? `Загружен спектр «${added[0].name}» (${added[0].x.length} точек)`
            : `Загружено спектров: ${added.length}`,
          'info'
        );
      }
    },
    [spectra.length, activeSection, showToast]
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
    showToast('Загружены демонстрационные ИК-спектры (Полистирол и Аспирин).', 'info');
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
        showToast(`Применено: ${label}`, 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Ошибка обработки спектра', 'warn');
      }
    },
    [getTargetIds, showToast]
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
      name: `${src.name} (копия)`,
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

  const handleOpenA2RInspector = (id: string) => {
    const sp = spectra.find((s) => s.id === id);
    if (!sp?.rawA2R) return;
    setInspectorState({
      spectrum: sp,
      onApply: (updated) => {
        setSpectra((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
        setCustomBounds(null);
        showToast(`Поток .a2r для «${updated.name}» обновлен.`, 'info');
      },
    });
  };

  // Processing handlers
  const handleApplyBaseline = (
    method: 'als' | 'rubberband' | 'poly' | 'anchors',
    params: { lambda: number; p: number; polyDegree: number }
  ) => {
    const labelMap = {
      als: `Базовая линия ALS (λ=10^${Math.log10(params.lambda).toFixed(1)})`,
      rubberband: 'Базовая линия Rubberband',
      poly: `Базовая линия ModPoly (степень ${params.polyDegree})`,
      anchors: `Базовая линия по точкам (${baselineAnchors.length} тчк)`,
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
        ? `Савицкий–Голей (окно ${windowSize}, полином ${polyOrder})`
        : `Скользящее среднее (окно ${windowSize})`;
    transformTargets(label, (sp) => ({
      x: sp.x,
      y: method === 'sg' ? savitzkyGolayFilter(sp.x, sp.y, windowSize, polyOrder, 0) : movingAverageFilter(sp.y, windowSize),
      yUnit: sp.yUnit,
    }));
  };

  const handleApplyNormalize = (mode: 'minmax' | 'vector' | 'snv' | 'area' | 'peak', peakWn?: number) => {
    const names = {
      minmax: 'Нормализация Min–Max [0..1]',
      vector: 'Векторная нормализация (L2)',
      snv: 'Нормализация SNV',
      area: 'Нормализация по площади',
      peak: `Нормализация по пику ${peakWn} см⁻¹`,
    };
    transformTargets(names[mode], (sp) => ({
      x: sp.x,
      y: normalizeSpectrum(sp.x, sp.y, mode, peakWn),
      yUnit: sp.yUnit,
    }));
  };

  const handleApplyUnitConversion = (target: 'Abs' | '%T' | 'T') => {
    transformTargets(`Конвертация оси Y → ${target}`, (sp) => ({
      x: sp.x,
      y: convertYUnit(sp.y, sp.yUnit, target),
      yUnit: target,
    }));
  };

  const handleApplyATR = (nCrystal: number, nSample: number, angleDeg: number, refWn: number) => {
    transformTargets(`ATR-коррекция (n=${nCrystal}, ${angleDeg}°)`, (sp) => ({
      x: sp.x,
      y: applyATRCorrection(sp.x, sp.y, sp.yUnit, nCrystal, nSample, angleDeg, refWn),
      yUnit: sp.yUnit,
    }));
  };

  const handleApplyTruncate = (minWn: number, maxWn: number) => {
    transformTargets(`Обрезка диапазона ${Math.max(minWn, maxWn)}–${Math.min(minWn, maxWn)} см⁻¹`, (sp) => {
      const cut = truncateSpectrum(sp.x, sp.y, minWn, maxWn);
      return { x: cut.x, y: cut.y, yUnit: sp.yUnit };
    });
  };

  const handleApplyDerivative = (order: 1 | 2, windowSize: number) => {
    transformTargets(`${order}-я производная Савицкого–Голея (окно ${windowSize})`, (sp) => ({
      x: sp.x,
      y: savitzkyGolayFilter(sp.x, sp.y, windowSize, 3, order),
      yUnit: order === 1 ? 'd1' : 'd2',
    }));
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
        metadata: { 'Операция': `Вычитание A − ${factor.toFixed(2)}·B`, 'Спектр A': activeSpectrum.name, 'Спектр B': other.name },
        peaks: [],
        integrals: [],
      };
      setSpectra((prev) => [...prev, newSp]);
      setActiveSpectrumId(nextId);
      setCustomBounds(null);
      showToast('Создан разностный спектр.', 'info');
    } else {
      transformTargets(`Вычитание − ${factor.toFixed(2)}·${other.name}`, () => ({
        x: activeSpectrum.x,
        y: diffY,
        yUnit: activeSpectrum.yUnit,
      }));
    }
  };

  const handleAverageSelected = () => {
    const selected = spectra.filter((s) => s.selected);
    if (selected.length < 2) return;
    const res = averageSpectra(selected);
    if (!res) {
      showToast('У выбранных спектров нет общего перекрытия волновых чисел.', 'warn');
      return;
    }
    const nextId = `sp-avg-${Date.now()}`;
    const newSp: Spectrum = {
      id: nextId,
      name: `Средний спектр (${selected.length} шт.)`,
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
      metadata: { 'Операция': `Усреднение ${selected.length} спектров` },
      peaks: [],
      integrals: [],
    };
    setSpectra((prev) => [...prev, newSp]);
    setActiveSpectrumId(nextId);
    setCustomBounds(null);
    showToast(`Создан усредненный спектр из ${selected.length} спектров.`, 'info');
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
    showToast(`Найдено пиков: ${totalFound}`, 'info');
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
      `Площадь [${Math.round(region.xEnd)}–${Math.round(region.xStart)} см⁻¹]: S = ${region.netArea.toFixed(3)}`,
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
    if (activeSection === 'batch') setActiveSection('spectra');
    setActiveTool(tool);
  };

  const handleClearWorkspace = () => {
    setOpenMenu(null);
    setSpectra([]);
    setActiveSpectrumId(null);
    setCustomBounds(null);
    setPreviewOverlay(null);
    setBaselineAnchors([]);
    setActiveTool(null);
    showToast('Рабочая область очищена.', 'info');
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
              <span>Файл</span>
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
                  <span>Открыть / Импорт файлов…</span>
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
                  Загрузить тестовые ИК-спектры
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
                  <span>Экспорт данных и графика…</span>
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
                  Инспектор потоков .a2r…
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
                      <span>Стиль оформления</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="inline-block h-3 w-3 rounded-[2px] border"
                        style={{
                          backgroundColor: currentTheme.swatch,
                          borderColor: currentTheme.swatchBorder ?? 'rgba(0,0,0,0.18)',
                        }}
                      />
                      <span className="text-[11px] text-slate-500">{currentTheme.name}</span>
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    </span>
                  </button>

                  {styleSubmenuOpen && (
                    <div className="absolute left-full top-0 ml-0.5 w-60 bg-white border border-slate-300 shadow-md py-1 z-50 text-xs">
                      {APP_THEMES.filter((t) => !t.special).map((t) => {
                        const selected = t.id === themeId;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setThemeId(t.id);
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
                                  backgroundColor: t.swatch,
                                  borderColor: t.swatchBorder ?? 'rgba(0,0,0,0.18)',
                                }}
                              />
                              <span className="truncate">{t.name}</span>
                            </span>
                            {selected && <Check className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />}
                          </button>
                        );
                      })}

                      <div className="my-1 border-t border-slate-200" />

                      {APP_THEMES.filter((t) => t.special).map((t) => {
                        const selected = t.id === themeId;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setThemeId(t.id);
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
                                  backgroundColor: t.swatch,
                                  borderColor: t.swatchBorder ?? '#C7B57E',
                                }}
                              />
                              <span className="min-w-0">
                                <span
                                  className="block font-semibold leading-tight"
                                  style={{ fontFamily: '"Comic Sans MS", "Comic Sans", "Pangolin", cursive, sans-serif' }}
                                >
                                  {t.name}
                                </span>
                                {t.description && (
                                  <span className="block text-[10px] text-slate-500 mt-0.5">{t.description}</span>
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

                <div className="my-1 border-t border-slate-200" />
                <button
                  type="button"
                  disabled={spectra.length === 0}
                  onMouseEnter={() => setStyleSubmenuOpen(false)}
                  onClick={handleClearWorkspace}
                  className="w-full text-left px-3.5 py-2 text-rose-700 hover:bg-rose-50 disabled:opacity-40 disabled:hover:bg-white cursor-pointer"
                >
                  Очистить рабочую область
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
              <span>Инструменты</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {openMenu === 'tools' && (
              <div className="absolute left-0 top-full mt-0.5 w-72 bg-white border border-slate-300 shadow-md py-1 z-50 text-xs">
                {(
                  [
                    { id: 'baseline', title: 'Базовая линия', sub: 'ALS, Rubberband, ModPoly, точки' },
                    { id: 'smooth', title: 'Сглаживание и нормализация', sub: 'Савицкий–Голей, SNV, Min–Max' },
                    { id: 'optics', title: 'Шкала, ATR и обрезка', sub: 'Поглощение ↔ Пропускание, НПВО, диапазон' },
                    { id: 'arithmetic', title: 'Арифметика и производные', sub: 'A − k·B, среднее, 1-я / 2-я' },
                    { id: 'peaks', title: 'Пики и интегрирование', sub: 'Автопоиск, площади полос' },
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
                        {selected && <span className="text-[10px] font-mono text-[var(--accent)]">открыто</span>}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{tool.sub}</div>
                    </button>
                  );
                })}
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
                      Скрыть панель инструмента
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
                { id: 'spectra', label: 'Спектры' },
                { id: 'batch', label: 'Конвертер .a2r' },
                { id: 'compare', label: 'Сравнение' },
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

        {/* Основное действие справа */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-1.5 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Открыть файлы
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
            showToast(`Добавлено из пакета: ${batchSpectra.length} спектров.`, 'info');
          }}
          onInspectBatchSpectrum={(sp, onUpdated) => {
            setInspectorState({ spectrum: sp, onApply: onUpdated });
          }}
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
            onOpenA2RInspector={handleOpenA2RInspector}
            activeTool={activeTool}
            onCloseTool={() => setActiveTool(null)}
            cursorTool={cursorTool}
            onCursorToolChange={setCursorTool}
            baselineAnchors={baselineAnchors}
            onClearBaselineAnchors={() => setBaselineAnchors([])}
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
                    title="Масштабирование рамкой (ЛКМ) / колесом мыши"
                    onClick={() => setCursorTool('zoom')}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      cursorTool === 'zoom' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                    Зум
                  </button>
                  <button
                    type="button"
                    title="Перемещение графика (или Shift + ЛКМ)"
                    onClick={() => setCursorTool('pan')}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      cursorTool === 'pan' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Hand className="h-3.5 w-3.5" />
                    Сдвиг
                  </button>
                  <button
                    type="button"
                    title="Выделить интервал интегрирования на графике"
                    onClick={() => setCursorTool('integrate')}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      cursorTool === 'integrate' ? 'bg-[#1D4ED8] text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    Площадь
                  </button>
                </div>

                <button
                  type="button"
                  title="Сбросить масштаб 1:1 (или двойной клик по графику)"
                  onClick={() => setCustomBounds(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <Maximize2 className="h-3 w-3" />
                  1:1
                </button>

                <button
                  type="button"
                  title="Переключить направление оси волновых чисел"
                  onClick={() => setInvertedX((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  {invertedX ? '4000→400' : '400→4000'}
                </button>

                {/* Overlay vs Stack mode */}
                <div className="flex items-center p-0.5 bg-slate-200/70 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setPlotMode('overlay');
                      setCustomBounds(null);
                    }}
                    className={`px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      plotMode === 'overlay' ? 'bg-white text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    Overlay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlotMode('stack');
                      setCustomBounds(null);
                    }}
                    className={`px-2 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      plotMode === 'stack' ? 'bg-white text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    Stack
                  </button>
                </div>

                {plotMode === 'stack' && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 whitespace-nowrap">
                    Шаг
                    <input
                      type="number"
                      step="0.1"
                      min="0.05"
                      max="100"
                      value={stackOffset}
                      onChange={(e) => {
                        setStackOffset(parseFloat(e.target.value) || 0.5);
                        setCustomBounds(null);
                      }}
                      className="w-16 px-1.5 py-0.5 text-xs font-mono border border-slate-300 bg-white"
                    />
                  </label>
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
                  Норм. вид
                </button>
                <button
                  type="button"
                  title="Сетка координат"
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
                  title="Подписи пиков на графике"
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
                    Демо
                  </button>
                )}
                <button
                  type="button"
                  disabled={spectra.length === 0}
                  onClick={() => setShowExportModal(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Экспорт
                </button>
              </div>
            </div>

            {/* Interactive IR Canvas */}
            <IRCanvasPlot
              spectra={spectra}
              activeSpectrumId={activeSpectrum?.id ?? null}
              bounds={bounds}
              onBoundsChange={setCustomBounds}
              onResetZoom={() => setCustomBounds(null)}
              invertedX={invertedX}
              plotMode={plotMode}
              stackOffset={stackOffset}
              normalizeView={normalizeView}
              showGrid={showGrid}
              showPeaks={showPeaks}
              showIntegrals={true}
              cursorTool={cursorTool}
              previewOverlay={previewOverlay}
              baselineAnchors={baselineAnchors}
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
              Инспектор .a2r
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
          stackOffset={stackOffset}
          normalizeView={normalizeView}
          showGrid={showGrid}
          showPeaks={showPeaks}
          onClose={() => setShowExportModal(false)}
        />
      )}
    </div>
  );
}
