import React, { useEffect, useMemo, useState } from 'react';
import { X, Download, Image as ImageIcon, FileSpreadsheet } from 'lucide-react';
import type { PlotAnnotation, PlotMode, Spectrum, ViewBounds } from '../core/types';
import {
  exportSVGAsPNG,
  generatePublicationSVG,
  spectraToCombinedCSV,
  spectrumToCSV,
  spectrumToJcampDX,
  triggerBlobDownload,
} from '../core/exporters';
import { useI18n } from '../core/i18n';

interface ExportModalProps {
  spectra: Spectrum[];
  activeSpectrum: Spectrum | null;
  bounds: ViewBounds;
  invertedX: boolean;
  plotMode: PlotMode;
  stackAutoSpacing: boolean;
  stackOffset: number;
  stackScaleBar: number | 'auto';
  normalizeView: boolean;
  showGrid: boolean;
  showPeaks: boolean;
  showPeakAssignments?: boolean;
  annotations?: PlotAnnotation[];
  onApplyColors?: (colors: Record<string, string>) => void;
  onClose: () => void;
}

type ExportPreset = 'standard' | 'publication';
type AspectKey = '3:2' | '4:3' | '16:10' | '16:9';

const ASPECT_SIZES: Record<AspectKey, { label: string; w: number; h: number }> = {
  '3:2': { label: '3:2', w: 1200, h: 800 },
  '4:3': { label: '4:3', w: 1200, h: 900 },
  '16:10': { label: '16:10', w: 1200, h: 750 },
  '16:9': { label: '16:9', w: 1200, h: 680 },
};

const JOURNAL_PALETTE = [
  '#000000',
  '#DC2626',
  '#1D4ED8',
  '#15803D',
  '#7C3AED',
  '#D97706',
  '#0F766E',
  '#475569',
];

export const ExportModal: React.FC<ExportModalProps> = ({
  spectra,
  activeSpectrum,
  bounds,
  invertedX,
  plotMode,
  stackAutoSpacing,
  stackOffset,
  stackScaleBar,
  normalizeView,
  showGrid,
  showPeaks,
  showPeakAssignments = false,
  annotations = [],
  onApplyColors,
  onClose,
}) => {
  const { lang, t } = useI18n();
  const [tab, setTab] = useState<'data' | 'image'>('image');
  const [delimiter, setDelimiter] = useState<',' | ';'>(';');
  const [decimalComma, setDecimalComma] = useState(false);
  const [descendingX, setDescendingX] = useState(true);

  // Параметры экспорта изображения (Стандартный RU и For Publication EN)
  const [preset, setPreset] = useState<ExportPreset>('publication');
  const [aspect, setAspect] = useState<AspectKey>('3:2');
  const [lineWidth, setLineWidth] = useState<number>(1.8);
  const [overrideLineWidth, setOverrideLineWidth] = useState<boolean>(false);
  const [colorOverrides, setColorOverrides] = useState<Record<string, string>>({});
  const [chartTitle, setChartTitle] = useState('');
  const [includeLegend, setIncludeLegend] = useState(true);
  const [includeGrid, setIncludeGrid] = useState(false);
  const [includePeaks, setIncludePeaks] = useState(showPeaks);
  const [includeAnnotations, setIncludeAnnotations] = useState(true);
  const [exportingPng, setExportingPng] = useState(false);

  const visibleSpectra = useMemo(() => spectra.filter((s) => s.visible), [spectra]);

  const handleSelectPreset = (next: ExportPreset) => {
    setPreset(next);
    if (next === 'publication') {
      setAspect('3:2');
      setIncludeGrid(false);
      setLineWidth((w) => (w < 1.4 ? 1.8 : w));
    } else {
      setAspect('16:9');
      setIncludeGrid(showGrid);
      setChartTitle((prev) => prev || activeSpectrum?.name || t('ИК-Фурье спектр', 'FTIR Spectrum'));
    }
  };

  const dims = ASPECT_SIZES[aspect];
  const isPub = preset === 'publication';

  const svgString = useMemo(() => {
    if (tab !== 'image' || visibleSpectra.length === 0) return '';
    return generatePublicationSVG({
      spectra,
      bounds,
      invertedX,
      plotMode,
      stackAutoSpacing,
      stackOffset,
      stackScaleBar,
      normalizeView,
      showGrid: includeGrid,
      showPeaks: includePeaks,
      showPeakAssignments,
      showLegend: includeLegend,
      annotations: includeAnnotations ? annotations : [],
      title: chartTitle.trim() || undefined,
      width: dims.w,
      height: dims.h,
      language: isPub ? 'en' : lang,
      publicationStyle: isPub,
      lineWidth,
      overrideLineWidth,
      colorOverrides,
    });
  }, [
    tab,
    visibleSpectra.length,
    spectra,
    bounds,
    invertedX,
    plotMode,
    stackAutoSpacing,
    stackOffset,
    stackScaleBar,
    normalizeView,
    includeGrid,
    includePeaks,
    showPeakAssignments,
    includeLegend,
    includeAnnotations,
    annotations,
    chartTitle,
    dims.w,
    dims.h,
    isPub,
    lang,
    lineWidth,
    overrideLineWidth,
    colorOverrides,
  ]);

  // Безопасный blob URL для живого предпросмотра SVG без инъекции HTML
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!svgString) {
      setPreviewUrl(null);
      return;
    }
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [svgString]);

  const handleApplyJournalPalette = () => {
    const next: Record<string, string> = {};
    visibleSpectra.forEach((sp, i) => {
      next[sp.id] = JOURNAL_PALETTE[i % JOURNAL_PALETTE.length];
    });
    setColorOverrides(next);
  };

  const handleApplyMonochrome = () => {
    const next: Record<string, string> = {};
    visibleSpectra.forEach((sp) => {
      next[sp.id] = '#000000';
    });
    setColorOverrides(next);
  };

  const handleDownloadActiveCSV = () => {
    if (!activeSpectrum) return;
    const csv = spectrumToCSV(activeSpectrum, { delimiter, decimalComma, descendingX });
    triggerBlobDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `${activeSpectrum.name.replace(/[\\/:*?"<>|]+/g, '_')}.csv`
    );
  };

  const handleDownloadCombinedCSV = () => {
    const target = visibleSpectra.length > 0 ? visibleSpectra : spectra;
    if (target.length === 0) return;
    const csv = spectraToCombinedCSV(target, { delimiter, decimalComma, descendingX });
    triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'pistachio-ir-spectra-matrix.csv');
  };

  const handleDownloadJcamp = () => {
    if (!activeSpectrum) return;
    const dx = spectrumToJcampDX(activeSpectrum);
    triggerBlobDownload(
      new Blob([dx], { type: 'text/plain;charset=utf-8' }),
      `${activeSpectrum.name.replace(/[\\/:*?"<>|]+/g, '_')}.dx`
    );
  };

  const fileSuffix = isPub ? 'publication' : 'plot';

  const handleDownloadSVG = () => {
    if (!svgString) return;
    triggerBlobDownload(
      new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }),
      `pistachio-ir-${fileSuffix}.svg`
    );
  };

  const handleDownloadPNG = async () => {
    if (!svgString) return;
    setExportingPng(true);
    try {
      const pngBlob = await exportSVGAsPNG(svgString, dims.w * 2, dims.h * 2);
      triggerBlobDownload(pngBlob, `pistachio-ir-${fileSuffix}-${dims.w * 2}x${dims.h * 2}.png`);
    } finally {
      setExportingPng(false);
    }
  };

  const hasCustomColors = Object.keys(colorOverrides).length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div
        className={`bg-white border border-slate-300 w-full flex flex-col max-h-[92vh] ${
          tab === 'image' ? 'max-w-5xl' : 'max-w-lg'
        }`}
      >
        <div className="px-5 py-3 bg-[#F1F5F9] border-b border-slate-200 flex items-center justify-between shrink-0">
          <h2 className="text-sm font-semibold text-slate-900">
            {t('Экспорт спектров и графиков', 'Export Spectra & Figures')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
          {/* Переключатель вкладок: График / Данные */}
          <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 border border-slate-200 max-w-md">
            <button
              type="button"
              onClick={() => setTab('image')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'image' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              {t('График (SVG / PNG)', 'Plot (SVG / PNG)')}
            </button>
            <button
              type="button"
              onClick={() => setTab('data')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'data' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {t('Данные (CSV / JCAMP-DX)', 'Data (CSV / JCAMP-DX)')}
            </button>
          </div>

          {tab === 'data' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    {t('Разделитель CSV', 'CSV delimiter')}
                  </label>
                  <select
                    value={delimiter}
                    onChange={(e) => setDelimiter(e.target.value as ',' | ';')}
                    className="w-full px-2.5 py-1.5 border border-slate-300 bg-white"
                  >
                    <option value=";">{t('Точка с запятой (;) — Excel RU', 'Semicolon (;) — EU Excel')}</option>
                    <option value=",">{t('Запятая (,) — стандарт', 'Comma (,) — standard')}</option>
                  </select>
                </div>
                <div className="flex flex-col justify-end gap-1.5">
                  <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={decimalComma}
                      onChange={(e) => setDecimalComma(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    {t('Десятичная запятая', 'Decimal comma')}
                  </label>
                  <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={descendingX}
                      onChange={(e) => setDescendingX(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    {t('Порядок 4000 → 400 см⁻¹', 'Order 4000 → 400 cm⁻¹')}
                  </label>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={!activeSpectrum}
                  onClick={handleDownloadActiveCSV}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('Скачать активный спектр (.csv)', 'Download active spectrum (.csv)')}
                </button>
                <button
                  type="button"
                  disabled={!activeSpectrum}
                  onClick={handleDownloadJcamp}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('Скачать активный спектр в JCAMP-DX (.dx)', 'Download active spectrum as JCAMP-DX (.dx)')}
                </button>
                <button
                  type="button"
                  disabled={visibleSpectra.length < 2}
                  onClick={handleDownloadCombinedCSV}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t(
                    `Объединенная матрица видимых спектров (${visibleSpectra.length} шт., .csv)`,
                    `Combined matrix of visible spectra (${visibleSpectra.length}, .csv)`
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
              {/* Левая колонка: живой предпросмотр итогового рисунка */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-medium text-slate-700">{t('Предпросмотр рисунка', 'Figure preview')}</span>
                  <span className="font-mono tabular-nums">
                    {dims.w}×{dims.h} SVG · {dims.w * 2}×{dims.h * 2} PNG
                  </span>
                </div>
                <div className="border border-slate-300 bg-[#F8FAFC] p-3 flex items-center justify-center min-h-[320px]">
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt={t('Предпросмотр экспортируемого ИК-графика', 'Exported IR plot preview')}
                      className="max-w-full max-h-[440px] object-contain border border-slate-200 bg-white"
                    />
                  ) : (
                    <span className="text-xs text-slate-500">
                      {t('Нет видимых спектров для экспорта.', 'No visible spectra to export.')}
                    </span>
                  )}
                </div>
              </div>

              {/* Правая колонка: параметры For Publication, пропорции, толщина и цвета линий */}
              <div className="space-y-4 text-xs">
                {/* Выбор стиля: For Publication (EN) / Стандартный */}
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1.5">
                    {t('Стиль оформления', 'Figure style')}
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('publication')}
                      className={`py-1.5 px-2 text-xs font-medium cursor-pointer whitespace-nowrap ${
                        preset === 'publication' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      For Publication (EN)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('standard')}
                      className={`py-1.5 px-2 text-xs font-medium cursor-pointer whitespace-nowrap ${
                        preset === 'standard' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t('Стандартный (RU)', 'Standard (EN)')}
                    </button>
                  </div>
                </div>

                {/* Пропорции прямоугольника */}
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1.5">
                    {t('Пропорции графика (прямоугольник)', 'Plot aspect ratio (rectangle)')}
                  </label>
                  <div className="grid grid-cols-4 gap-1">
                    {(['3:2', '4:3', '16:10', '16:9'] as const).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setAspect(key)}
                        className={`py-1.5 text-xs font-mono border cursor-pointer ${
                          aspect === key
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent-border)] font-semibold'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {ASPECT_SIZES[key].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Толщина линий */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-medium text-slate-600">
                      {t('Толщина линий графика', 'Line thickness')}
                    </label>
                    <span className="font-mono tabular-nums text-slate-900 font-medium">
                      {lineWidth.toFixed(1)} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={4.0}
                    step={0.2}
                    value={lineWidth}
                    onChange={(e) => {
                      setLineWidth(parseFloat(e.target.value));
                      setOverrideLineWidth(true);
                    }}
                    className="w-full accent-[var(--accent)]"
                  />
                  <div className="mt-1.5 flex items-center gap-1">
                    {[1.0, 1.5, 2.0, 2.5, 3.0].map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => {
                          setLineWidth(w);
                          setOverrideLineWidth(true);
                        }}
                        className={`flex-1 py-0.5 text-[11px] font-mono border cursor-pointer ${
                          overrideLineWidth && Math.abs(lineWidth - w) < 0.05
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent-border)]'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {w.toFixed(1)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Выбор цветов линий для каждого видимого спектра */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-600">{t('Цвета линий', 'Line colors')}</span>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={handleApplyJournalPalette}
                        className="text-slate-600 hover:text-[var(--accent)] underline cursor-pointer"
                      >
                        {t('Журнал', 'Journal')}
                      </button>
                      <span className="text-slate-300">·</span>
                      <button
                        type="button"
                        onClick={handleApplyMonochrome}
                        className="text-slate-600 hover:text-[var(--accent)] underline cursor-pointer"
                      >
                        {t('Ч/Б', 'B&W')}
                      </button>
                      {hasCustomColors && (
                        <>
                          <span className="text-slate-300">·</span>
                          <button
                            type="button"
                            onClick={() => setColorOverrides({})}
                            className="text-slate-500 hover:text-slate-900 underline cursor-pointer"
                          >
                            {t('Сброс', 'Reset')}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="border border-slate-200 divide-y divide-slate-200 max-h-36 overflow-y-auto bg-white">
                    {visibleSpectra.map((sp) => {
                      const currentColor = colorOverrides[sp.id] ?? sp.color;
                      return (
                        <div key={sp.id} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                            <input
                              type="color"
                              value={currentColor}
                              onChange={(e) =>
                                setColorOverrides((prev) => ({
                                  ...prev,
                                  [sp.id]: e.target.value,
                                }))
                              }
                              aria-label={t(`Цвет линии для ${sp.name}`, `Line color for ${sp.name}`)}
                              className="h-5 w-6 border border-slate-300 bg-white p-0 cursor-pointer shrink-0"
                            />
                            <span className="truncate text-slate-800">{sp.name}</span>
                          </label>
                          <span className="font-mono text-[10px] text-slate-400 uppercase shrink-0">
                            {currentColor}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {hasCustomColors && onApplyColors && (
                    <button
                      type="button"
                      onClick={() => onApplyColors(colorOverrides)}
                      className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      {t('Применить эти цвета и на рабочем графике', 'Apply these colors to the workspace plot')}
                    </button>
                  )}
                </div>

                {/* Заголовок и опции */}
                <div className="space-y-2.5 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      {t('Заголовок графика (необязательно)', 'Plot title (optional)')}
                    </label>
                    <input
                      type="text"
                      value={chartTitle}
                      onChange={(e) => setChartTitle(e.target.value)}
                      placeholder={
                        isPub
                          ? t('Обычно пусто для статей (подпись в caption)', 'Usually blank for papers (title in caption)')
                          : t('Например: ИК-спектры образцов', 'e.g. Sample IR Spectra')
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 bg-white"
                    />
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-700">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeLegend}
                        onChange={(e) => setIncludeLegend(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      {t('Подписи кривых', 'Curve labels')}
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeGrid}
                        onChange={(e) => setIncludeGrid(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      {t('Сетка', 'Grid')}
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includePeaks}
                        onChange={(e) => setIncludePeaks(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      {t('Пики', 'Peaks')}
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeAnnotations}
                        onChange={(e) => setIncludeAnnotations(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      {t('Аннотации', 'Annotations')}
                      {annotations.length > 0 ? ` (${annotations.length})` : ''}
                    </label>
                  </div>
                </div>

                {/* Кнопки скачивания */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    disabled={visibleSpectra.length === 0}
                    onClick={handleDownloadSVG}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t('Скачать SVG', 'Download SVG')}
                  </button>
                  <button
                    type="button"
                    disabled={visibleSpectra.length === 0 || exportingPng}
                    onClick={handleDownloadPNG}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {exportingPng ? t('Рендеринг…', 'Rendering…') : `PNG (${dims.w * 2} px)`}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
