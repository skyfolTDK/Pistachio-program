import React, { useState } from 'react';
import { X, Download, Image as ImageIcon, FileSpreadsheet } from 'lucide-react';
import type { PlotMode, Spectrum, ViewBounds } from '../core/types';
import {
  exportSVGAsPNG,
  generatePublicationSVG,
  spectraToCombinedCSV,
  spectrumToCSV,
  spectrumToJcampDX,
  triggerBlobDownload,
} from '../core/exporters';

interface ExportModalProps {
  spectra: Spectrum[];
  activeSpectrum: Spectrum | null;
  bounds: ViewBounds;
  invertedX: boolean;
  plotMode: PlotMode;
  stackOffset: number;
  normalizeView: boolean;
  showGrid: boolean;
  showPeaks: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  spectra,
  activeSpectrum,
  bounds,
  invertedX,
  plotMode,
  stackOffset,
  normalizeView,
  showGrid,
  showPeaks,
  onClose,
}) => {
  const [tab, setTab] = useState<'data' | 'image'>('data');
  const [delimiter, setDelimiter] = useState<',' | ';'>(';');
  const [decimalComma, setDecimalComma] = useState(false);
  const [descendingX, setDescendingX] = useState(true);

  const [chartTitle, setChartTitle] = useState(activeSpectrum?.name ?? 'ИК-Фурье спектр');
  const [includeLegend, setIncludeLegend] = useState(true);
  const [includeGrid, setIncludeGrid] = useState(showGrid);
  const [includePeaks, setIncludePeaks] = useState(showPeaks);
  const [exportingPng, setExportingPng] = useState(false);

  const visibleSpectra = spectra.filter((s) => s.visible);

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

  const buildSvg = () =>
    generatePublicationSVG({
      spectra,
      bounds,
      invertedX,
      plotMode,
      stackOffset,
      normalizeView,
      showGrid: includeGrid,
      showPeaks: includePeaks,
      showLegend: includeLegend,
      title: chartTitle.trim() || undefined,
    });

  const handleDownloadSVG = () => {
    const svg = buildSvg();
    triggerBlobDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'pistachio-ir-plot.svg');
  };

  const handleDownloadPNG = async () => {
    setExportingPng(true);
    try {
      const svg = buildSvg();
      const pngBlob = await exportSVGAsPNG(svg, 2400, 1360);
      triggerBlobDownload(pngBlob, 'pistachio-ir-plot-2400px.png');
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div className="bg-white border border-slate-300 w-full max-w-lg flex flex-col">
        <div className="px-5 py-3.5 bg-[#F1F5F9] border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Экспорт спектров и графиков</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setTab('data')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'data' ? 'bg-white text-slate-900' : 'text-slate-600'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Данные (CSV / JCAMP-DX)
            </button>
            <button
              type="button"
              onClick={() => setTab('image')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'image' ? 'bg-white text-slate-900' : 'text-slate-600'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              График (SVG / PNG)
            </button>
          </div>

          {tab === 'data' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Разделитель CSV</label>
                  <select
                    value={delimiter}
                    onChange={(e) => setDelimiter(e.target.value as ',' | ';')}
                    className="w-full px-2.5 py-1.5 border border-slate-300 bg-white"
                  >
                    <option value=";">Точка с запятой (;) — Excel RU</option>
                    <option value=",">Запятая (,) — стандарт</option>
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
                    Десятичная запятая
                  </label>
                  <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={descendingX}
                      onChange={(e) => setDescendingX(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    Порядок 4000 → 400 см⁻¹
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
                  Скачать активный спектр (.csv)
                </button>
                <button
                  type="button"
                  disabled={!activeSpectrum}
                  onClick={handleDownloadJcamp}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Скачать активный спектр в JCAMP-DX (.dx)
                </button>
                <button
                  type="button"
                  disabled={visibleSpectra.length < 2}
                  onClick={handleDownloadCombinedCSV}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Объединенная матрица видимых спектров ({visibleSpectra.length} шт., .csv)
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">Заголовок графика (опционально)</label>
                <input
                  type="text"
                  value={chartTitle}
                  onChange={(e) => setChartTitle(e.target.value)}
                  placeholder="Например: ИК-спектры образцов полистирола"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 bg-white"
                />
              </div>

              <div className="flex flex-wrap gap-4 text-xs text-slate-700">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeLegend}
                    onChange={(e) => setIncludeLegend(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Легенда
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeGrid}
                    onChange={(e) => setIncludeGrid(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Сетка
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includePeaks}
                    onChange={(e) => setIncludePeaks(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Подписи пиков
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={visibleSpectra.length === 0}
                  onClick={handleDownloadSVG}
                  className="inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Скачать векторный SVG
                </button>
                <button
                  type="button"
                  disabled={visibleSpectra.length === 0 || exportingPng}
                  onClick={handleDownloadPNG}
                  className="inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {exportingPng ? 'Рендеринг...' : 'Скачать PNG (2400 px)'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
