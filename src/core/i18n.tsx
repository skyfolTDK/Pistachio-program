import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { LineStyle } from './types';
import type { ThemeId } from './themes';
import type { CompoundCategory, GroupCategory } from './irDatabase';
import type { PredictedGroup } from './irAnalyzer';

export type Language = 'ru' | 'en';

export const LANGUAGE_STORAGE_KEY = 'pistachio-ir-lang';

export function loadSavedLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'en' || saved === 'ru') return saved;
  } catch {
    // Ignore unavailable localStorage
  }
  return 'ru';
}

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (ru: string, en: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'ru',
  setLang: () => {},
  t: (ru) => ru,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => loadSavedLanguage());

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback((ru: string, en: string) => (lang === 'en' ? en : ru), [lang]);

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

const LINE_STYLE_EN: Record<LineStyle, string> = {
  solid: 'Solid',
  dashed: 'Dashed',
  dotted: 'Dotted',
  dashdot: 'Dash-dot',
  longdash: 'Long dash',
  dashdotdot: 'Dash-dot-dot',
};

const LINE_STYLE_RU: Record<LineStyle, string> = {
  solid: 'Сплошная',
  dashed: 'Пунктир',
  dotted: 'Точки',
  dashdot: 'Штрих-пунктир',
  longdash: 'Длинный пунктир',
  dashdotdot: 'Штрих-две точки',
};

export function translateLineStyle(id: LineStyle, lang: Language): string {
  return lang === 'en' ? LINE_STYLE_EN[id] : LINE_STYLE_RU[id];
}

const THEME_NAME_EN: Record<ThemeId, string> = {
  pistachio: 'Pistachio',
  emerald: 'Emerald',
  cobalt: 'Cobalt',
  amber: 'Amber',
  plum: 'Plum',
  graphite: 'Graphite',
  pas: 'PAS',
};

const THEME_DESC_EN: Partial<Record<ThemeId, string>> = {
  pistachio: 'Default',
  pas: 'Comic Sans · warm paper',
};

export function translateThemeName(id: ThemeId, fallbackRu: string, lang: Language): string {
  return lang === 'en' ? (THEME_NAME_EN[id] ?? fallbackRu) : fallbackRu;
}

export function translateThemeDesc(id: ThemeId, fallbackRu: string | undefined, lang: Language): string | undefined {
  if (!fallbackRu) return undefined;
  return lang === 'en' ? (THEME_DESC_EN[id] ?? fallbackRu) : fallbackRu;
}

const COMPOUND_CATEGORY_EN: Record<CompoundCategory, string> = {
  'Фталонитрилы и нитрилы': 'Phthalonitriles & Nitriles',
  'Ароматические соединения': 'Aromatic Compounds',
  'Полимеры': 'Polymers',
  'Растворители и реагенты': 'Solvents & Reagents',
  'Фармацевтика и кислоты': 'Pharmaceuticals & Acids',
  'Пользовательская база': 'Custom Library',
};

export function translateCompoundCategory(category: CompoundCategory, lang: Language): string {
  return lang === 'en' ? (COMPOUND_CATEGORY_EN[category] ?? category) : category;
}

const GROUP_CATEGORY_EN: Record<GroupCategory, string> = {
  'Нитрилы и кратные связи': 'Nitriles & Multiple Bonds',
  'Ароматика': 'Aromatics',
  'Карбонилы и кислоты': 'Carbonyls & Acids',
  'Кислород и эфиры': 'Oxygen & Ethers',
  'Азот и нитрогруппы': 'Nitrogen & Nitro Groups',
  'Алифатика': 'Aliphatics',
  'Галогены, кремний, сера': 'Halogens, Silicon & Sulfur',
};

export function translateGroupCategory(category: GroupCategory, lang: Language): string {
  return lang === 'en' ? (GROUP_CATEGORY_EN[category] ?? category) : category;
}

const CONFIDENCE_LEVEL_EN: Record<PredictedGroup['level'], string> = {
  Высокая: 'High',
  Средняя: 'Medium',
  Возможная: 'Possible',
};

export function translateConfidenceLevel(level: PredictedGroup['level'], lang: Language): string {
  return lang === 'en' ? (CONFIDENCE_LEVEL_EN[level] ?? level) : level;
}

const GROUP_RULE_EN: Record<string, string> = {
  'ar-nitrile': 'Aromatic nitrile (conjugated)',
  'alk-nitrile': 'Aliphatic nitrile',
  'phthalonitrile-core': 'Phthalonitrile core (o-dicyanoarene)',
  'alkyne-cc': 'Alkyne (C≡C triple bond)',
  'isocyanate': 'Isocyanate / carbodiimide',
  'aromatic-ring': 'Aromatic benzene ring',
  'mono-phenyl': 'Monosubstituted phenyl (Ph–)',
  'ortho-ar': '1,2-Disubstituted benzene ring (ortho-)',
  'para-ar': '1,4-Disubstituted benzene ring (para-)',
  'poly-sub-ar': '1,2,4- / 1,2,4,5-Substituted aromatic ring',
  'diaryl-ether': 'Diaryl / aryl-alkyl ether bond',
  'aliphatic-ether': 'Aliphatic ether / alcohol (C–O)',
  'hydroxyl-oh': 'Hydroxyl group (alcohols / phenols)',
  'carboxylic-acid': 'Carboxylic acid',
  'ester': 'Ester / carbonate',
  'ketone-aldehyde': 'Ketone / aldehyde',
  'imide': 'Cyclic imide (phthalimide / polyimide)',
  'anhydride': 'Carboxylic anhydride',
  'amide': 'Amide (Amide I / Amide II)',
  'amine-nh': 'Amine (–NH₂ / –NH–)',
  'nitro': 'Nitro group',
  'imine-macrocycle': 'Imine / isoindole ring (C=N, phthalocyanine, triazine)',
  'aliphatic-ch': 'Aliphatic groups (–CH₂– / –CH₃)',
  'alkene-cc': 'Alkene (C=C double bond)',
  'siloxane': 'Siloxane / silicone',
  'cf-fluoro': 'Organofluorine group (C–F / –CF₂– / –CF₃)',
  'sulfoxide-sulfone': 'Sulfoxide / sulfone',
  'chloro-ccl': 'Organochlorine bond (C–Cl)',
};

export function translateGroupRuleName(ruleId: string, fallbackRu: string, lang: Language): string {
  return lang === 'en' ? (GROUP_RULE_EN[ruleId] ?? fallbackRu) : fallbackRu;
}

/**
 * Translates common Russian spectroscopic vibration & assignment phrases into concise English
 * while preserving exact spectroscopic notation (ν, δ, γ, C≡N, Ar–O–Ar, etc.).
 */
const SPEC_TERM_REPLACEMENTS: [RegExp, string][] = [
  [/сопряжённ(?:ый|ая|ое|ые) нитрил/gi, 'conjugated nitrile'],
  [/сопряжённый/gi, 'conjugated'],
  [/алифатическ(?:ий|ая|ое|ие) нитрил/gi, 'aliphatic nitrile'],
  [/нитрильная группа/gi, 'nitrile group'],
  [/нитрил/gi, 'nitrile'],
  [/монозамещённ(?:ый|ое|ая) фенил/gi, 'monosubstituted phenyl'],
  [/монозамещённ(?:ый|ое|ая)/gi, 'monosubstituted'],
  [/дизамещённ(?:ое|ый|ая)/gi, 'disubstituted'],
  [/тетразамещённ(?:ое|ый|ая)/gi, 'tetrasubstituted'],
  [/тризамещённ(?:ое|ый|ая)/gi, 'trisubstituted'],
  [/замещённ(?:ое|ый|ая)/gi, 'substituted'],
  [/диарилэфирн(?:ая|ый|ое)/gi, 'diaryl ether'],
  [/диарилэфир/gi, 'diaryl ether'],
  [/арилалкилэфир/gi, 'aryl-alkyl ether'],
  [/аромат\.\s*кольц[оаеу]/gi, 'arom. ring'],
  [/ароматическ(?:ое|ие|ого|ий)\s*кольц[оаеу]/gi, 'aromatic ring'],
  [/бензольн(?:ое|ого|ых)\s*кольц[оаеу]/gi, 'benzene ring'],
  [/фталонитрильн(?:ое|ого|ый)\s*кольц[оаеу]/gi, 'phthalonitrile ring'],
  [/фталонитрил/gi, 'phthalonitrile'],
  [/фталоцианин/gi, 'phthalocyanine'],
  [/макроцикл/gi, 'macrocycle'],
  [/изоиндольн(?:ый|ое|ого)/gi, 'isoindole'],
  [/аромат\./gi, 'arom.'],
  [/ароматич\./gi, 'arom.'],
  [/алифат\./gi, 'aliph.'],
  [/внеплоск(?:остн(?:ые|ое|ая))?\.?/gi, 'out-of-plane'],
  [/плоскостн(?:ые|ое|ая)\.?/gi, 'in-plane'],
  [/в плоскости/gi, 'in-plane'],
  [/скелетн(?:ые|ое|ая)/gi, 'skeletal'],
  [/деф(?:орм)?\./gi, 'bend'],
  [/деформация/gi, 'bend'],
  [/вал\./gi, 'stretch'],
  [/антисимм?\./gi, 'asym.'],
  [/асимм?\./gi, 'asym.'],
  [/симм?\./gi, 'sym.'],
  [/кольц[оаеу]/gi, 'ring'],
  [/фенил(?:ьн(?:ый|ые|ого|ых))?/gi, 'phenyl'],
  [/нитрогрупп[аы]/gi, 'nitro group'],
  [/карбоксильн(?:ая|ый|ое)/gi, 'carboxyl'],
  [/карбонильн(?:ая|ый|ое)/gi, 'carbonyl'],
  [/карбонил/gi, 'carbonyl'],
  [/гидроксил/gi, 'hydroxyl'],
  [/эфирн(?:ая|ый|ое)/gi, 'ether/ester'],
  [/сложный эфир/gi, 'ester'],
  [/ангидрид/gi, 'anhydride'],
  [/имид/gi, 'imide'],
  [/амид/gi, 'amide'],
  [/амин/gi, 'amine'],
  [/кетон/gi, 'ketone'],
  [/спирт/gi, 'alcohol'],
  [/фенол/gi, 'phenol'],
  [/кислот[аы]/gi, 'acid'],
  [/силоксан/gi, 'siloxane'],
  [/сульфон/gi, 'sulfone'],
  [/орто-/gi, 'ortho-'],
  [/мета-/gi, 'meta-'],
  [/пара-/gi, 'para-'],
  [/изолир\.\s*H/gi, 'isolated H'],
  [/связ[ьи]/gi, 'bond'],
  [/полос[аы]/gi, 'band'],
  [/дублет/gi, 'doublet'],
  [/плечо/gi, 'shoulder'],
  [/широк(?:ая|ий|ое)/gi, 'broad'],
  [/узк(?:ая|ий|ое)/gi, 'sharp'],
  [/область отпечатков/gi, 'fingerprint region'],
  [/Амид I/g, 'Amide I'],
  [/Амид II/g, 'Amide II'],
  [/Амид III/g, 'Amide III'],
  [/и\s+/g, '& '],
];

export function translateSpecText(text: string, lang: Language): string {
  if (lang !== 'en' || !text) return text;
  // Fast path: if no Cyrillic characters, return as-is
  if (!/[А-Яа-яЁё]/.test(text)) return text;
  let out = text;
  for (const [pattern, replacement] of SPEC_TERM_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}
