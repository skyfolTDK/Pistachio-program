import React, { useRef, useState } from 'react';
import { Upload, Download, FolderArchive, ArrowRight, SlidersHorizontal, Trash2, Table } from 'lucide-react';
import type { Spectrum } from '../core/types';
import { SCIENTIFIC_PALETTE } from '../core/types';
import { parseSpectrumFile } from '../core/parsers';
import {
  applyBaselineCorrection,
  computeALSBaseline,
  convertYUnit,
  normalizeSpectrum,
  savitzkyGolayFilter,
} from '../core/math/spectralMath';
import {
  exportBatchToZip,
  spectraToCombinedCSV,
  triggerBlobDownload,
} from '../core/exporters';

interface BatchItem {
  id: string;
  spectrum: Spectrum;
  warnings: string[];
  container: string;
  confidence: number;
}

interface BatchA2RViewProps {
  onSendToWorkspace: (spectra: Spectrum[]) => void;
  onInspectBatchSpectrum: (spectrum: Spectrum, onUpdated: (next: Spectrum) => void) => void;
}

export const BatchA2RView: React.FC<BatchA2RViewProps> = ({
  onSendToWorkspace,
  onInspectBatchSpectrum,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<BatchItem[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  // Batch pre-processing pipeline options
  const [targetUnit, setTargetUnit] = useState<'keep' | 'Abs' | '%T'>('keep');
  const [applyALS, setApplyALS] = useState(false);
  const [applySmooth, setApplySmooth] = useState(false);
  const [applyNorm, setApplyNorm] = useState(false);

  // CSV options
  const [csvDelimiter, setCsvDelimiter] = useState<',' | ';'>(';');
  const [decimalComma, setDecimalComma] = useState(false);

  const handleFiles = async (fileList: FileList) => {
    setIsBusy(true);
    const nextItems: BatchItem[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      try {
        const res = await parseSpectrumFile(file);
        res.spectra.forEach((raw, idx) => {
          const id = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const sp: Spectrum = {
            ...raw,
            id,
            color: SCIENTIFIC_PALETTE[(items.length + nextItems.length + idx) % SCIENTIFIC_PALETTE.length],
            visible: true,
            selected: true,
          };
          const bestConf = raw.rawA2R?.candidates.find((c) => c.id === raw.rawA2R?.selectedCandidateId)?.confidence ?? 1;
          nextItems.push({
            id,
            spectrum: sp,
            warnings: res.warnings,
            container: raw.rawA2R?.containerType ?? raw.sourceFormat.toUpperCase(),
            confidence: bestConf,
          });
        });
      } catch (err) {
        console.error(err);
      }
    }
    setItems((prev) => [...prev, ...nextItems]);
    setIsBusy(false);
  };

  const applyBatchPipeline = (sp: Spectrum): Spectrum => {
    const x: Float64Array = sp.x.slice();
    let y: Float64Array = sp.y.slice();
    let yUnit = sp.yUnit;

    if (targetUnit !== 'keep' && yUnit !== targetUnit) {
      y = convertYUnit(y, yUnit, targetUnit);
      yUnit = targetUnit;
    }
    if (applyALS) {
      const isT = yUnit === '%T' || yUnit === 'T';
      const base = computeALSBaseline(y, 1e5, 0.01, 10, isT);
      y = applyBaselineCorrection(y, base, yUnit);
    }
    if (applySmooth) {
      y = savitzkyGolayFilter(x, y, 11, 3, 0);
    }
    if (applyNorm) {
      y = normalizeSpectrum(x, y, 'minmax');
    }

    return { ...sp, x, y, yUnit };
  };

  const handleExportZip = async (format: 'csv' | 'dx') => {
    if (items.length === 0) return;
    setIsBusy(true);
    try {
      const processed = items.map((it) => applyBatchPipeline(it.spectrum));
      const blob = await exportBatchToZip(processed, format, { delimiter: csvDelimiter, decimalComma });
      triggerBlobDownload(blob, `pistachio-ir-batch-${format}.zip`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportCombinedMatrix = () => {
    if (items.length === 0) return;
    const processed = items.map((it) => applyBatchPipeline(it.spectrum));
    const csv = spectraToCombinedCSV(processed, { delimiter: csvDelimiter, decimalComma, descendingX: true });
    triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'pistachio-ir-matrix.csv');
  };

  const handleSendAllToWorkspace = () => {
    if (items.length === 0) return;
    const processed = items.map((it) => applyBatchPipeline(it.spectrum));
    onSendToWorkspace(processed);
  };

  return (
    <div className="flex-1 min-h-0 flex bg-[#F8FAFC]">
      {/* Left Config Column */}
      <aside className="w-[332px] shrink-0 bg-white border-r border-slate-200 p-4 flex flex-col gap-5 overflow-y-auto">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Пакетная конвертация .a2r</h2>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            Загрузите серию файлов Agilent MicroLab <span className="font-mono">.a2r</span> (или .dx, .spc, .csv) для единовременной обработки и экспорта в открытые форматы.
          </p>
        </div>

        <div className="space-y-3 pt-3 border-t border-slate-200">
          <h3 className="text-xs font-semibold text-slate-800">Предобработка при экспорте</h3>
          <div>
            <label className="block text-[11px] text-slate-600 mb-1">Целевые единицы оси Y</label>
            <select
              value={targetUnit}
              onChange={(e) => setTargetUnit(e.target.value as 'keep' | 'Abs' | '%T')}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 bg-white"
            >
              <option value="keep">Сохранить исходные</option>
              <option value="Abs">Перевести в Absorbance (Abs)</option>
              <option value="%T">Перевести в Transmittance (%T)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={applyALS}
              onChange={(e) => setApplyALS(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Коррекция базовой линии (ALS)
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={applySmooth}
              onChange={(e) => setApplySmooth(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Сглаживание Савицкого–Голея (окно 11)
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={applyNorm}
              onChange={(e) => setApplyNorm(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Нормализация Min–Max [0..1]
          </label>
        </div>

        <div className="space-y-3 pt-3 border-t border-slate-200">
          <h3 className="text-xs font-semibold text-slate-800">Параметры CSV</h3>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-600 mb-1">Разделитель</label>
              <select
                value={csvDelimiter}
                onChange={(e) => setCsvDelimiter(e.target.value as ',' | ';')}
                className="w-full px-2 py-1.5 text-xs border border-slate-300 bg-white"
              >
                <option value=";">Точка с запятой (;)</option>
                <option value=",">Запятая (,)</option>
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={decimalComma}
                  onChange={(e) => setDecimalComma(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Десятичная «,»
              </label>
            </div>
          </div>
        </div>

        <div className="mt-auto space-y-2 pt-4 border-t border-slate-200">
          <button
            type="button"
            disabled={items.length === 0 || isBusy}
            onClick={() => handleExportZip('csv')}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer"
          >
            <FolderArchive className="h-4 w-4" />
            Скачать ZIP (CSV, {items.length} шт.)
          </button>
          <button
            type="button"
            disabled={items.length === 0 || isBusy}
            onClick={() => handleExportZip('dx')}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Скачать ZIP (JCAMP-DX .dx)
          </button>
          <button
            type="button"
            disabled={items.length === 0 || isBusy}
            onClick={handleExportCombinedMatrix}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <Table className="h-4 w-4" />
            Объединенная матрица CSV
          </button>
          <button
            type="button"
            disabled={items.length === 0 || isBusy}
            onClick={handleSendAllToWorkspace}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-[var(--accent)] bg-[var(--accent-soft)] border border-[var(--accent-border)] hover:bg-[var(--accent-soft-hover)] disabled:opacity-40 cursor-pointer"
          >
            Открыть пакет на графике
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </aside>

      {/* Main Queue Area */}
      <main
        className="flex-1 min-w-0 p-6 flex flex-col gap-4 overflow-hidden"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".a2r,.dx,.jdx,.spc,.csv,.txt,.dpt,.xy"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {/* Drop Bar */}
        <div
          className={`border border-dashed px-6 py-5 flex items-center justify-between gap-4 transition-colors ${
            isDragOver ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-slate-300 bg-white'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div className="h-10 w-10 flex items-center justify-center bg-[#F8FAFC] border border-slate-200 text-[var(--accent)] shrink-0">
              <Upload className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Перетащите группу файлов .a2r сюда
              </div>
              <div className="text-xs text-slate-500">
                Поддерживаются OLE2/CFB, ZIP, Galactic SPC и бинарные ревизии Agilent Cary 630 / MicroLab
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 text-xs font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] whitespace-nowrap cursor-pointer"
            >
              Добавить файлы
            </button>
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => setItems([])}
                className="px-3 py-2 text-xs text-slate-600 bg-[#F8FAFC] border border-slate-300 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
              >
                Очистить список
              </button>
            )}
          </div>
        </div>

        {/* Parsed Queue Table */}
        <div className="flex-1 bg-white border border-slate-200 overflow-auto">
          {items.length === 0 ? (
            <div className="h-full flex items-center justify-center p-8 text-center text-xs text-slate-500">
              Очередь пакетной конвертации пуста. Добавьте файлы .a2r для автоматического разбора и пакетного экспорта.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#F1F5F9] border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-3 font-medium">Файл / Спектр</th>
                  <th className="py-2 px-3 font-medium">Контейнер</th>
                  <th className="py-2 px-3 font-medium">Диапазон (см⁻¹)</th>
                  <th className="py-2 px-3 font-medium">Точек</th>
                  <th className="py-2 px-3 font-medium">Ось Y</th>
                  <th className="py-2 px-3 font-medium">Статус разбора</th>
                  <th className="py-2 px-3 font-medium text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const sp = item.spectrum;
                  const xHi = Math.round(sp.x[sp.x.length - 1] ?? 0);
                  const xLo = Math.round(sp.x[0] ?? 0);
                  const needsCheck = item.confidence < 0.5 || item.warnings.length > 0;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-medium text-slate-900">{sp.name}</td>
                      <td className="py-2 px-3 font-mono text-slate-600">{item.container}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-700">
                        {xHi}–{xLo}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-700">{sp.x.length}</td>
                      <td className="py-2 px-3 font-mono text-slate-700">{sp.yUnit}</td>
                      <td className="py-2 px-3">
                        {needsCheck ? (
                          <span className="text-amber-700 font-medium">▲ Требует проверки потока</span>
                        ) : (
                          <span className="text-[var(--accent)] font-medium">● Распознан ({Math.round(item.confidence * 100)}%)</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {sp.rawA2R && (
                            <button
                              type="button"
                              onClick={() =>
                                onInspectBatchSpectrum(sp, (updated) => {
                                  setItems((prev) =>
                                    prev.map((x) =>
                                      x.id === item.id ? { ...x, spectrum: updated, confidence: 1, warnings: [] } : x
                                    )
                                  );
                                })
                              }
                              className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline cursor-pointer"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              Инспектор
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Удалить из очереди"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </div>
  );
};
