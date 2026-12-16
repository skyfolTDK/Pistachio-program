import type { ParsedFileResult, SourceFormat } from '../types';
import { hasNativeMicroLabSignature, parseA2RFile, tryParseSPC } from './a2rParser';
import { parseTextOrJcamp } from './textAndJcampParser';

export function detectFormatFromFileName(fileName: string): SourceFormat {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'a2r') return 'a2r';
  if (ext === 'dx' || ext === 'jdx' || ext === 'jcamp') return 'dx';
  if (ext === 'dpt') return 'dpt';
  if (ext === 'xy') return 'xy';
  if (ext === 'txt' || ext === 'asc' || ext === 'prn') return 'txt';
  if (ext === 'spc') return 'spc';
  return 'csv';
}

export async function parseSpectrumFile(file: File): Promise<ParsedFileResult> {
  const format = detectFormatFromFileName(file.name);
  const buffer = await file.arrayBuffer();

  if (format === 'a2r' || hasNativeMicroLabSignature(buffer)) {
    return parseA2RFile(file.name, buffer);
  }

  if (format === 'spc') {
    const bytes = new Uint8Array(buffer);
    const cand = tryParseSPC(bytes, file.name);
    if (cand) {
      const baseName = file.name.replace(/\.[^.]+$/, '');
      return {
        spectra: [
          {
            name: baseName,
            fileName: file.name,
            sourceFormat: 'spc',
            x: cand.x,
            y: cand.y,
            yUnit: cand.yUnit,
            original: { x: cand.x.slice(), y: cand.y.slice(), yUnit: cand.yUnit },
            history: [],
            metadata: { 'Исходный файл': file.name, 'Формат': 'Galactic SPC' },
            peaks: [],
            integrals: [],
          },
        ],
        warnings: [],
      };
    }
    return { spectra: [], warnings: [`Не удалось прочитать SPC-файл «${file.name}».`] };
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  return parseTextOrJcamp(file.name, text, format);
}
