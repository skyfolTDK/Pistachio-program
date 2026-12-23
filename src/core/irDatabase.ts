import type { Spectrum } from './types';
import { SCIENTIFIC_PALETTE } from './types';

export type GroupCategory =
  | 'Нитрилы и кратные связи'
  | 'Ароматика'
  | 'Карбонилы и кислоты'
  | 'Кислород и эфиры'
  | 'Азот и нитрогруппы'
  | 'Алифатика'
  | 'Галогены, кремний, сера';

export interface DiagnosticBandRule {
  min: number;
  max: number;
  center: number;
  weight: number;
  strength: 'vs' | 's' | 'm' | 'w';
  vibration: string;
  shortLabel: string;
  required?: boolean;
}

export interface FunctionalGroupRule {
  id: string;
  nameRu: string;
  formula: string;
  category: GroupCategory;
  description: string;
  bands: DiagnosticBandRule[];
  /** Optional wavenumbers that reduce confidence if strongly present (disambiguation) */
  contradictoryBands?: { min: number; max: number; penalty: number }[];
}

export type CompoundCategory =
  | 'Фталонитрилы и нитрилы'
  | 'Ароматические соединения'
  | 'Полимеры'
  | 'Растворители и реагенты'
  | 'Фармацевтика и кислоты'
  | 'Пользовательская база';

export interface ReferenceBand {
  center: number;
  height: number; // Relative absorbance 0.05..1.35
  width: number;  // HWHM in cm-1
  lorentzFraction?: number;
  assignment: string;
  shortLabel: string;
  group: string;
  tolerance?: number;
}

export interface ReferenceCompound {
  id: string;
  nameRu: string;
  nameEn: string;
  formula: string;
  cas?: string;
  category: CompoundCategory;
  functionalGroups: string[];
  description: string;
  bands: ReferenceBand[];
  isCustom?: boolean;
}

export const CUSTOM_LIBRARY_STORAGE_KEY = 'pistachio-ir-custom-library-v1';

/**
 * Детальные спектроскопические корреляционные правила ИК-поглощения
 * (по данным Socrates, Silverstein, Беллами, Тарасевича).
 */
export const FUNCTIONAL_GROUP_RULES: FunctionalGroupRule[] = [
  {
    id: 'ar-nitrile',
    nameRu: 'Ароматический нитрил (сопряжённый)',
    formula: 'Ar–C≡N',
    category: 'Нитрилы и кратные связи',
    description: 'Узкая характеристическая полоса сопряжённой цианогруппы (фталонитрилы, бензонитрилы).',
    bands: [
      { min: 2212, max: 2245, center: 2231, weight: 0.62, strength: 'm', vibration: 'ν(C≡N) сопряжённый нитрил', shortLabel: 'Ar-C≡N', required: true },
      { min: 1575, max: 1615, center: 1595, weight: 0.16, strength: 'm', vibration: 'ν(C=C) аромат. кольцо', shortLabel: 'Ar C=C' },
      { min: 1470, max: 1515, center: 1490, weight: 0.12, strength: 'm', vibration: 'ν(C=C) аромат. кольцо', shortLabel: 'Ar C=C' },
      { min: 3015, max: 3110, center: 3065, weight: 0.1, strength: 'w', vibration: 'ν(=C–H) аромат.', shortLabel: 'Ar-H' },
    ],
  },
  {
    id: 'alk-nitrile',
    nameRu: 'Алифатический нитрил',
    formula: 'R–C≡N',
    category: 'Нитрилы и кратные связи',
    description: 'Валентное колебание несопряжённой нитрильной группы при более высокой частоте.',
    bands: [
      { min: 2242, max: 2272, center: 2254, weight: 0.72, strength: 'm', vibration: 'ν(C≡N) алифат. нитрил', shortLabel: 'R-C≡N', required: true },
      { min: 2845, max: 2990, center: 2935, weight: 0.18, strength: 'm', vibration: 'ν(C–H) алифат.', shortLabel: 'C-H' },
      { min: 1415, max: 1465, center: 1445, weight: 0.1, strength: 'm', vibration: 'δ(CH₂/CH₃)', shortLabel: 'δ(C-H)' },
    ],
  },
  {
    id: 'phthalonitrile-core',
    nameRu: 'Фталонитрильный фрагмент (о-дицианоарен)',
    formula: 'о-Ar(CN)₂',
    category: 'Нитрилы и кратные связи',
    description: 'Характерное сочетание острой полосы C≡N (2228–2242 см⁻¹) со скелетными полосами 1,2-дицианобензола.',
    bands: [
      { min: 2224, max: 2244, center: 2232, weight: 0.45, strength: 's', vibration: 'ν(C≡N) фталонитрил', shortLabel: 'C≡N', required: true },
      { min: 1578, max: 1612, center: 1594, weight: 0.18, strength: 's', vibration: 'ν(C=C) фталонитрильное кольцо', shortLabel: 'Ar C=C', required: true },
      { min: 1472, max: 1510, center: 1488, weight: 0.14, strength: 's', vibration: 'ν(C=C) аромат. скелет', shortLabel: 'Ar C=C' },
      { min: 1255, max: 1320, center: 1285, weight: 0.12, strength: 'm', vibration: 'ν(C–CN) / скелет Ar', shortLabel: 'C-CN' },
      { min: 515, max: 565, center: 540, weight: 0.11, strength: 'm', vibration: 'δ(C–C≡N) деф.', shortLabel: 'δ(CCN)' },
    ],
  },
  {
    id: 'alkyne-cc',
    nameRu: 'Алкин (тройная связь C≡C)',
    formula: '–C≡C– / ≡C–H',
    category: 'Нитрилы и кратные связи',
    description: 'Валентное колебание тройной связи C≡C и (для терминальных алкинов) острая полоса ≡C–H.',
    bands: [
      { min: 2100, max: 2165, center: 2125, weight: 0.58, strength: 'w', vibration: 'ν(C≡C) алкин', shortLabel: 'C≡C', required: true },
      { min: 3260, max: 3340, center: 3300, weight: 0.28, strength: 's', vibration: 'ν(≡C–H) терм. алкин', shortLabel: '≡C-H' },
      { min: 610, max: 690, center: 645, weight: 0.14, strength: 's', vibration: 'δ(≡C–H) деф.', shortLabel: 'δ(≡CH)' },
    ],
  },
  {
    id: 'isocyanate',
    nameRu: 'Изоцианат / карбодиимид',
    formula: '–N=C=O',
    category: 'Нитрилы и кратные связи',
    description: 'Очень интенсивная полоса антисимметричных колебаний кумулированных связей.',
    bands: [
      { min: 2255, max: 2285, center: 2270, weight: 0.85, strength: 'vs', vibration: 'νₐₛ(N=C=O) изоцианат', shortLabel: 'N=C=O', required: true },
      { min: 1350, max: 1410, center: 1380, weight: 0.15, strength: 'w', vibration: 'νₛ(N=C=O)', shortLabel: 'NCO' },
    ],
  },
  {
    id: 'aromatic-ring',
    nameRu: 'Ароматическое бензольное кольцо',
    formula: 'Ar (C₆)',
    category: 'Ароматика',
    description: 'Скелетные валентные колебания кольца C=C (1600 и 1500 см⁻¹) и валентные колебания =C–H (>3000 см⁻¹).',
    bands: [
      { min: 1580, max: 1620, center: 1600, weight: 0.34, strength: 'm', vibration: 'ν(C=C) аромат. кольцо', shortLabel: 'Ar C=C', required: true },
      { min: 1475, max: 1515, center: 1495, weight: 0.3, strength: 's', vibration: 'ν(C=C) аромат. кольцо', shortLabel: 'Ar C=C' },
      { min: 3010, max: 3110, center: 3060, weight: 0.22, strength: 'w', vibration: 'ν(=C–H) аромат.', shortLabel: 'Ar-H' },
      { min: 1435, max: 1468, center: 1450, weight: 0.14, strength: 'm', vibration: 'ν(C=C) аромат. скелет', shortLabel: 'Ar C=C' },
    ],
  },
  {
    id: 'mono-phenyl',
    nameRu: 'Монозамещённый фенил (Ph–)',
    formula: 'C₆H₅–',
    category: 'Ароматика',
    description: 'Характерный сильный дублет внеплоскостных колебаний кольца при ~755 и ~698 см⁻¹ (5 соседних H).',
    bands: [
      { min: 735, max: 772, center: 756, weight: 0.4, strength: 's', vibration: 'γ(C–H) Ph (5 соседних H)', shortLabel: 'Ph γ(CH)', required: true },
      { min: 685, max: 714, center: 698, weight: 0.4, strength: 's', vibration: 'δ(кольцо) монозамещ. Ph', shortLabel: 'Ph δ', required: true },
      { min: 1015, max: 1040, center: 1028, weight: 0.1, strength: 'w', vibration: 'δ(C–H) Ph в плоскости', shortLabel: 'Ph δ(CH)' },
      { min: 3015, max: 3095, center: 3058, weight: 0.1, strength: 'w', vibration: 'ν(C–H) Ph', shortLabel: 'Ph-H' },
    ],
  },
  {
    id: 'ortho-ar',
    nameRu: '1,2-Дизамещённое бензольное кольцо (орто-)',
    formula: 'о-C₆H₄<',
    category: 'Ароматика',
    description: 'Сильная полоса внеплоскостных колебаний 4 соседних атомов H (735–772 см⁻¹) без сильной полосы при 695 см⁻¹.',
    bands: [
      { min: 735, max: 775, center: 755, weight: 0.65, strength: 's', vibration: 'γ(C–H) 1,2-дизамещ. Ar (4 H)', shortLabel: 'о-Ar', required: true },
      { min: 1580, max: 1615, center: 1598, weight: 0.2, strength: 'm', vibration: 'ν(C=C) аромат.', shortLabel: 'Ar C=C' },
      { min: 1470, max: 1508, center: 1486, weight: 0.15, strength: 'm', vibration: 'ν(C=C) аромат.', shortLabel: 'Ar C=C' },
    ],
    contradictoryBands: [{ min: 688, max: 706, penalty: 0.2 }],
  },
  {
    id: 'para-ar',
    nameRu: '1,4-Дизамещённое бензольное кольцо (пара-)',
    formula: 'п-C₆H₄<',
    category: 'Ароматика',
    description: 'Характеристическая полоса внеплоскостных деформационных колебаний 2 соседних H (810–855 см⁻¹).',
    bands: [
      { min: 805, max: 858, center: 832, weight: 0.65, strength: 's', vibration: 'γ(C–H) 1,4-дизамещ. Ar (2 H)', shortLabel: 'п-Ar', required: true },
      { min: 1585, max: 1618, center: 1602, weight: 0.2, strength: 'm', vibration: 'ν(C=C) аромат.', shortLabel: 'Ar C=C' },
      { min: 1490, max: 1522, center: 1508, weight: 0.15, strength: 's', vibration: 'ν(C=C) пара-Ar', shortLabel: 'Ar C=C' },
    ],
  },
  {
    id: 'poly-sub-ar',
    nameRu: '1,2,4- / 1,2,4,5-Замещённое ароматическое кольцо',
    formula: 'Ar (изол. H)',
    category: 'Ароматика',
    description: 'Внеплоскостные колебания изолированного атома водорода в полизамещённом бензольном кольце (865–925 см⁻¹).',
    bands: [
      { min: 865, max: 925, center: 895, weight: 0.58, strength: 'm', vibration: 'γ(C–H) изолированный H кольца', shortLabel: 'изол. Ar-H', required: true },
      { min: 1575, max: 1615, center: 1595, weight: 0.22, strength: 'm', vibration: 'ν(C=C) аромат.', shortLabel: 'Ar C=C' },
      { min: 1465, max: 1515, center: 1490, weight: 0.2, strength: 'm', vibration: 'ν(C=C) аромат.', shortLabel: 'Ar C=C' },
    ],
  },
  {
    id: 'diaryl-ether',
    nameRu: 'Диарилэфирная / арилалкилэфирная связь',
    formula: 'Ar–O–Ar / Ar–O–R',
    category: 'Кислород и эфиры',
    description: 'Очень интенсивное антисимметричное валентное колебание C–O–C (1210–1275 см⁻¹).',
    bands: [
      { min: 1210, max: 1278, center: 1242, weight: 0.56, strength: 'vs', vibration: 'νₐₛ(Ar–O–C) диарилэфир', shortLabel: 'Ar-O-Ar', required: true },
      { min: 1152, max: 1208, center: 1176, weight: 0.22, strength: 'm', vibration: 'ν(C–O) / δ(C–H) фенокси-', shortLabel: 'C-O' },
      { min: 1015, max: 1095, center: 1068, weight: 0.12, strength: 'm', vibration: 'νₛ(C–O–C) эфир', shortLabel: 'C-O-C' },
      { min: 1575, max: 1612, center: 1590, weight: 0.1, strength: 's', vibration: 'ν(C=C) Ar–O', shortLabel: 'Ar C=C' },
    ],
  },
  {
    id: 'aliphatic-ether',
    nameRu: 'Простой алифатический эфир / спирт (C–O)',
    formula: 'C–O–C / C–OH',
    category: 'Кислород и эфиры',
    description: 'Сильная полоса валентного колебания одинарной связи C–O в области 1020–1155 см⁻¹.',
    bands: [
      { min: 1025, max: 1155, center: 1090, weight: 0.72, strength: 's', vibration: 'ν(C–O) спирты / простые эфиры', shortLabel: 'C-O', required: true },
      { min: 2840, max: 2980, center: 2925, weight: 0.28, strength: 'm', vibration: 'ν(C–H) алифат.', shortLabel: 'C-H' },
    ],
  },
  {
    id: 'hydroxyl-oh',
    nameRu: 'Гидроксильная группа (спирты / фенолы)',
    formula: '–OH',
    category: 'Кислород и эфиры',
    description: 'Широкая интенсивная полоса ассоциированных водородной связью O–H (3200–3550 см⁻¹) или узкая свободная O–H (3580–3670 см⁻¹).',
    bands: [
      { min: 3200, max: 3670, center: 3360, weight: 0.65, strength: 's', vibration: 'ν(O–H) гидроксил', shortLabel: 'O-H', required: true },
      { min: 1020, max: 1265, center: 1150, weight: 0.2, strength: 's', vibration: 'ν(C–O) спирт / фенол', shortLabel: 'C-O' },
      { min: 1320, max: 1425, center: 1375, weight: 0.15, strength: 'm', vibration: 'δ(O–H) в плоскости', shortLabel: 'δ(OH)' },
    ],
  },
  {
    id: 'carboxylic-acid',
    nameRu: 'Карбоновая кислота',
    formula: '–COOH',
    category: 'Карбонилы и кислоты',
    description: 'Интенсивный карбонил C=O (1680–1720 см⁻¹) в сочетании с очень широким O–H (2500–3300 см⁻¹) и полосой C–O (~1280 см⁻¹).',
    bands: [
      { min: 1680, max: 1722, center: 1695, weight: 0.45, strength: 'vs', vibration: 'ν(C=O) карбоновая кислота', shortLabel: 'C=O (к-та)', required: true },
      { min: 2520, max: 3280, center: 2950, weight: 0.22, strength: 's', vibration: 'ν(O–H) димер карб. кислоты', shortLabel: 'COOH O-H' },
      { min: 1245, max: 1325, center: 1290, weight: 0.18, strength: 's', vibration: 'ν(C–O) карб. кислота', shortLabel: 'C-O' },
      { min: 895, max: 955, center: 925, weight: 0.15, strength: 'm', vibration: 'γ(O–H) внеплоск. димера', shortLabel: 'γ(OH)' },
    ],
  },
  {
    id: 'ester',
    nameRu: 'Сложный эфир / карбонат',
    formula: '–COO–R',
    category: 'Карбонилы и кислоты',
    description: 'Интенсивная высокочастотная полоса C=O (1722–1778 см⁻¹) и сильные полосы C–O–C (1150–1290 см⁻¹).',
    bands: [
      { min: 1720, max: 1778, center: 1742, weight: 0.56, strength: 'vs', vibration: 'ν(C=O) сложный эфир', shortLabel: 'C=O (эфир)', required: true },
      { min: 1150, max: 1295, center: 1225, weight: 0.28, strength: 'vs', vibration: 'νₐₛ(C–O–C) сложный эфир', shortLabel: 'C-O' },
      { min: 1020, max: 1145, center: 1100, weight: 0.16, strength: 's', vibration: 'νₛ(O–C–C) эфир', shortLabel: 'O-C-C' },
    ],
  },
  {
    id: 'ketone-aldehyde',
    nameRu: 'Кетон / альдегид',
    formula: 'R–C(=O)–R',
    category: 'Карбонилы и кислоты',
    description: 'Сильная полоса валентного колебания карбонильной группы C=O (1685–1725 см⁻¹).',
    bands: [
      { min: 1685, max: 1726, center: 1712, weight: 0.72, strength: 'vs', vibration: 'ν(C=O) кетон / альдегид', shortLabel: 'C=O', required: true },
      { min: 1160, max: 1245, center: 1215, weight: 0.16, strength: 'm', vibration: 'ν(C–C(=O)–C) скелет', shortLabel: 'C-CO-C' },
      { min: 1350, max: 1435, center: 1365, weight: 0.12, strength: 'm', vibration: 'δ(CH₃–C=O)', shortLabel: 'δ(CH₃)' },
    ],
  },
  {
    id: 'imide',
    nameRu: 'Циклический имид (фталимид / полиимид)',
    formula: '–CO–NR–CO–',
    category: 'Карбонилы и кислоты',
    description: 'Характерный дублет карбонильных полос (~1775 и ~1720 см⁻¹) + полоса C–N (~1375 см⁻¹).',
    bands: [
      { min: 1762, max: 1792, center: 1776, weight: 0.36, strength: 'm', vibration: 'νₛ(C=O) имидный цикл', shortLabel: 'C=O имид', required: true },
      { min: 1705, max: 1742, center: 1722, weight: 0.38, strength: 'vs', vibration: 'νₐₛ(C=O) имидный цикл', shortLabel: 'C=O имид', required: true },
      { min: 1350, max: 1400, center: 1375, weight: 0.16, strength: 's', vibration: 'ν(C–N) имид', shortLabel: 'C-N имид' },
      { min: 710, max: 745, center: 725, weight: 0.1, strength: 'm', vibration: 'δ(имидный цикл)', shortLabel: 'δ(имид)' },
    ],
  },
  {
    id: 'anhydride',
    nameRu: 'Ангидрид карбоновой кислоты',
    formula: '–CO–O–CO–',
    category: 'Карбонилы и кислоты',
    description: 'Дублет высокочастотных полос C=O (1840–1865 и 1765–1795 см⁻¹) + полоса C–O–C.',
    bands: [
      { min: 1830, max: 1875, center: 1852, weight: 0.44, strength: 's', vibration: 'νₛ(C=O) ангидрид', shortLabel: 'C=O анг.', required: true },
      { min: 1755, max: 1805, center: 1775, weight: 0.4, strength: 'vs', vibration: 'νₐₛ(C=O) ангидрид', shortLabel: 'C=O анг.', required: true },
      { min: 895, max: 945, center: 908, weight: 0.16, strength: 's', vibration: 'ν(C–O–C) ангидрид', shortLabel: 'C-O-C' },
    ],
  },
  {
    id: 'amide',
    nameRu: 'Амид (Амид I / Амид II)',
    formula: '–CONH– / –CONR₂',
    category: 'Азот и нитрогруппы',
    description: 'Интенсивная полоса C=O (Амид I, 1630–1685 см⁻¹) и деформационная N–H (Амид II, 1515–1570 см⁻¹).',
    bands: [
      { min: 1630, max: 1685, center: 1658, weight: 0.56, strength: 'vs', vibration: 'ν(C=O) Амид I', shortLabel: 'Амид I', required: true },
      { min: 1515, max: 1575, center: 1545, weight: 0.22, strength: 's', vibration: 'δ(N–H) + ν(C–N) Амид II', shortLabel: 'Амид II' },
      { min: 3250, max: 3440, center: 3320, weight: 0.14, strength: 'm', vibration: 'ν(N–H) амид', shortLabel: 'N-H' },
      { min: 1235, max: 1320, center: 1265, weight: 0.08, strength: 'm', vibration: 'ν(C–N) Амид III', shortLabel: 'C-N' },
    ],
  },
  {
    id: 'amine-nh',
    nameRu: 'Амин (–NH₂ / –NH–)',
    formula: 'R–NH₂ / Ar–NH₂',
    category: 'Азот и нитрогруппы',
    description: 'Валентные колебания N–H (3300–3480 см⁻¹), ножничные δ(NH₂) (~1615 см⁻¹) и валентные C–N.',
    bands: [
      { min: 3300, max: 3490, center: 3380, weight: 0.52, strength: 'm', vibration: 'ν(N–H) амин', shortLabel: 'N-H', required: true },
      { min: 1590, max: 1640, center: 1618, weight: 0.24, strength: 'm', vibration: 'δ(NH₂) деф.', shortLabel: 'δ(NH₂)' },
      { min: 1240, max: 1350, center: 1278, weight: 0.24, strength: 's', vibration: 'ν(C–N) амин', shortLabel: 'C-N' },
    ],
  },
  {
    id: 'nitro',
    nameRu: 'Нитрогруппа',
    formula: '–NO₂',
    category: 'Азот и нитрогруппы',
    description: 'Две очень сильные характеристические полосы: антисимметричная (~1530 см⁻¹) и симметричная (~1350 см⁻¹).',
    bands: [
      { min: 1505, max: 1565, center: 1532, weight: 0.5, strength: 'vs', vibration: 'νₐₛ(NO₂) нитрогруппа', shortLabel: 'NO₂ асим.', required: true },
      { min: 1325, max: 1378, center: 1350, weight: 0.42, strength: 'vs', vibration: 'νₛ(NO₂) нитрогруппа', shortLabel: 'NO₂ сим.', required: true },
      { min: 830, max: 875, center: 852, weight: 0.08, strength: 'm', vibration: 'ν(C–N) нитросоединение', shortLabel: 'C-NO₂' },
    ],
  },
  {
    id: 'imine-macrocycle',
    nameRu: 'Имин / изоиндольный цикл (C=N, фталоцианин, триазин)',
    formula: 'C=N / изоиндол',
    category: 'Азот и нитрогруппы',
    description: 'Сопряжённые связи C=N / C–N макроцикла или триазина (продукты полимеризации фталонитрилов).',
    bands: [
      { min: 1500, max: 1535, center: 1515, weight: 0.28, strength: 's', vibration: 'ν(C=N) триазин / макроцикл', shortLabel: 'C=N' },
      { min: 1320, max: 1365, center: 1336, weight: 0.36, strength: 's', vibration: 'ν(C–N) изоиндол / триазин', shortLabel: 'C-N изоиндол', required: true },
      { min: 1080, max: 1130, center: 1118, weight: 0.22, strength: 's', vibration: 'δ(C–H) / скелет макроцикла', shortLabel: 'макроцикл' },
      { min: 718, max: 742, center: 728, weight: 0.14, strength: 's', vibration: 'γ(C–H) фталоцианин', shortLabel: 'Pc γ' },
    ],
  },
  {
    id: 'aliphatic-ch',
    nameRu: 'Алифатические группы (–CH₂– / –CH₃)',
    formula: '–CH₂– / –CH₃',
    category: 'Алифатика',
    description: 'Валентные колебания насыщенных C–H (2845–2975 см⁻¹) и ножничные/деформационные (1455 и 1375 см⁻¹).',
    bands: [
      { min: 2905, max: 2978, center: 2926, weight: 0.44, strength: 's', vibration: 'νₐₛ(C–H) CH₂/CH₃', shortLabel: 'C-H алиф.', required: true },
      { min: 2838, max: 2888, center: 2855, weight: 0.26, strength: 'm', vibration: 'νₛ(C–H) CH₂/CH₃', shortLabel: 'C-H сим.' },
      { min: 1438, max: 1476, center: 1458, weight: 0.18, strength: 'm', vibration: 'δ(CH₂) ножничные / δₐₛ(CH₃)', shortLabel: 'δ(CH₂)' },
      { min: 1358, max: 1392, center: 1376, weight: 0.12, strength: 'm', vibration: 'δₛ(CH₃) зонтичные', shortLabel: 'δ(CH₃)' },
    ],
  },
  {
    id: 'alkene-cc',
    nameRu: 'Алкен (двойная связь C=C)',
    formula: 'C=C',
    category: 'Алифатика',
    description: 'Валентное колебание неароматической связи C=C (1625–1675 см⁻¹) и внеплоскостные =C–H.',
    bands: [
      { min: 1625, max: 1675, center: 1648, weight: 0.62, strength: 'm', vibration: 'ν(C=C) алкен', shortLabel: 'C=C', required: true },
      { min: 900, max: 995, center: 965, weight: 0.24, strength: 's', vibration: 'γ(=C–H) алкен', shortLabel: '=C-H' },
      { min: 3010, max: 3095, center: 3075, weight: 0.14, strength: 'w', vibration: 'ν(=C–H) алкен', shortLabel: '=C-H' },
    ],
  },
  {
    id: 'siloxane',
    nameRu: 'Силоксан / силикон',
    formula: 'Si–O–Si',
    category: 'Галогены, кремний, сера',
    description: 'Очень интенсивный дублет Si–O–Si (1000–1110 см⁻¹) и резкая полоса Si–CH₃ (1258 см⁻¹).',
    bands: [
      { min: 1005, max: 1110, center: 1020, weight: 0.5, strength: 'vs', vibration: 'νₐₛ(Si–O–Si) силоксан', shortLabel: 'Si-O-Si', required: true },
      { min: 1248, max: 1272, center: 1260, weight: 0.3, strength: 's', vibration: 'δₛ(Si–CH₃)', shortLabel: 'Si-CH₃' },
      { min: 775, max: 825, center: 796, weight: 0.2, strength: 's', vibration: 'ν(Si–C) + ρ(CH₃)', shortLabel: 'Si-C' },
    ],
  },
  {
    id: 'cf-fluoro',
    nameRu: 'Фторорганическая группа (C–F / –CF₂– / –CF₃)',
    formula: 'C–F / CF₂',
    category: 'Галогены, кремний, сера',
    description: 'Очень сильные полосы валентных колебаний C–F в диапазоне 1130–1260 см⁻¹.',
    bands: [
      { min: 1190, max: 1245, center: 1208, weight: 0.52, strength: 'vs', vibration: 'νₐₛ(CF₂ / C–F)', shortLabel: 'C-F', required: true },
      { min: 1135, max: 1175, center: 1152, weight: 0.34, strength: 'vs', vibration: 'νₛ(CF₂ / C–F)', shortLabel: 'CF₂', required: true },
      { min: 615, max: 660, center: 638, weight: 0.14, strength: 'm', vibration: 'ω(CF₂) веерные', shortLabel: 'δ(CF₂)' },
    ],
  },
  {
    id: 'sulfoxide-sulfone',
    nameRu: 'Сульфоксид / сульфон',
    formula: 'S=O / –SO₂–',
    category: 'Галогены, кремний, сера',
    description: 'Интенсивная полоса S=O (~1045 см⁻¹) или дублет SO₂ (~1320 и ~1150 см⁻¹).',
    bands: [
      { min: 1025, max: 1072, center: 1046, weight: 0.7, strength: 'vs', vibration: 'ν(S=O) сульфоксид', shortLabel: 'S=O', required: true },
      { min: 680, max: 720, center: 698, weight: 0.18, strength: 'm', vibration: 'ν(C–S)', shortLabel: 'C-S' },
      { min: 930, max: 965, center: 952, weight: 0.12, strength: 'm', vibration: 'ρ(CH₃–S)', shortLabel: 'CH₃-S' },
    ],
  },
  {
    id: 'chloro-ccl',
    nameRu: 'Хлорорганическая связь (C–Cl)',
    formula: 'C–Cl',
    category: 'Галогены, кремний, сера',
    description: 'Интенсивное валентное колебание C–Cl в низкочастотной области (650–800 см⁻¹).',
    bands: [
      { min: 740, max: 785, center: 758, weight: 0.68, strength: 'vs', vibration: 'ν(C–Cl) хлорорганика', shortLabel: 'C-Cl', required: true },
      { min: 655, max: 690, center: 669, weight: 0.32, strength: 's', vibration: 'νₛ(C–Cl)', shortLabel: 'C-Cl' },
    ],
  },
];

/**
 * Встроенная база эталонных ИК-спектров соединений (органические мономеры, фталонитрилы,
 * ароматика, полимеры, растворители, фармацевтические стандарты).
 */
export const BUILTIN_COMPOUNDS: ReferenceCompound[] = [
  // ================= ФТАЛОНИТРИЛЫ И НИТРИЛЫ =================
  {
    id: 'ref-45-diphenylphthalonitrile',
    nameRu: '4,5-Дифенилфталонитрил',
    nameEn: '4,5-Diphenylphthalonitrile',
    formula: 'C₂₀H₁₂N₂',
    cas: '29760-66-5',
    category: 'Фталонитрилы и нитрилы',
    functionalGroups: ['Ar–C≡N', 'о-Ar(CN)₂', 'Ph– (монозамещ.)', '1,2,4,5-Ar'],
    description: 'Дифенилзамещённый фталонитрил (мономер для термостойких матриц и фталоцианинов). Характерен узкой полосой C≡N при 2232 см⁻¹ и дублетом монозамещённых фенилов при 764 и 699 см⁻¹.',
    bands: [
      { center: 3060, height: 0.26, width: 16, assignment: 'ν(=C–H) аромат. кольца (Ph / центральное)', shortLabel: 'Ar-H', group: 'Ароматика' },
      { center: 3032, height: 0.21, width: 14, assignment: 'ν(=C–H) фенильные заместители', shortLabel: 'Ph-H', group: 'Ph–' },
      { center: 2232, height: 0.72, width: 9, assignment: 'ν(C≡N) сопряжённый аромат. нитрил', shortLabel: 'C≡N', group: 'Ar–C≡N' },
      { center: 1596, height: 0.58, width: 12, assignment: 'ν(C=C) аромат. фталонитрильное кольцо', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1558, height: 0.31, width: 11, assignment: 'ν(C=C) сопряжённые фенильные кольца', shortLabel: 'Ph C=C', group: 'Ароматика' },
      { center: 1495, height: 0.52, width: 11, assignment: 'ν(C=C) монозамещённые фенилы (Ph)', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1468, height: 0.44, width: 12, assignment: 'ν(C=C) 1,2,4,5-замещённое бензольное кольцо', shortLabel: 'Ar C=C', group: 'о-Ar(CN)₂' },
      { center: 1445, height: 0.48, width: 11, assignment: 'ν(C=C) фенильное кольцо', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1388, height: 0.29, width: 13, assignment: 'ν(C–C) межкольцевая связь Ar–Ph', shortLabel: 'Ar-Ph', group: 'Ароматика' },
      { center: 1268, height: 0.35, width: 13, assignment: 'ν(C–CN) связь кольца с нитрилом', shortLabel: 'C-CN', group: 'Ar–C≡N' },
      { center: 1185, height: 0.22, width: 12, assignment: 'δ(C–H) в плоскости фенильных колец', shortLabel: 'δ(CH)', group: 'Ph–' },
      { center: 1074, height: 0.34, width: 12, assignment: 'δ(C–H) в плоскости ароматических колец', shortLabel: 'δ(CH)', group: 'Ph–' },
      { center: 1028, height: 0.32, width: 11, assignment: 'δ(C–H) монозамещённый фенил', shortLabel: 'Ph δ(CH)', group: 'Ph–' },
      { center: 912, height: 0.46, width: 13, assignment: 'γ(C–H) изолированные H (H-3, H-6 фталонитрила)', shortLabel: 'изол. H', group: '1,2,4,5-Ar' },
      { center: 764, height: 0.88, width: 14, assignment: 'γ(C–H) внеплоск. монозамещённый фенил (5 H)', shortLabel: 'Ph γ(CH)', group: 'Ph–' },
      { center: 699, height: 1.05, width: 13, assignment: 'δ(кольцо) внеплоск. монозамещённый фенил (Ph)', shortLabel: 'Ph δ', group: 'Ph–' },
      { center: 548, height: 0.36, width: 12, assignment: 'δ(C–C≡N) деформационное колебание нитрила', shortLabel: 'δ(CCN)', group: 'Ar–C≡N' },
    ],
  },
  {
    id: 'ref-phthalonitrile',
    nameRu: 'Фталонитрил (1,2-дицианобензол)',
    nameEn: 'Phthalonitrile (1,2-Dicyanobenzene)',
    formula: 'C₈H₄N₂',
    cas: '91-15-6',
    category: 'Фталонитрилы и нитрилы',
    functionalGroups: ['Ar–C≡N', 'о-Ar(CN)₂', '1,2-Ar'],
    description: 'Базовый о-дицианобензол. Характерная острая полоса C≡N при 2234 см⁻¹ и интенсивная полоса орто-замещённого кольца при 767 см⁻¹.',
    bands: [
      { center: 3092, height: 0.25, width: 14, assignment: 'ν(=C–H) аромат. кольцо', shortLabel: 'Ar-H', group: 'Ароматика' },
      { center: 3046, height: 0.18, width: 14, assignment: 'ν(=C–H) аромат. кольцо', shortLabel: 'Ar-H', group: 'Ароматика' },
      { center: 2234, height: 0.84, width: 9, assignment: 'ν(C≡N) сопряжённый нитрил', shortLabel: 'C≡N', group: 'Ar–C≡N' },
      { center: 1592, height: 0.56, width: 12, assignment: 'ν(C=C) аромат. кольцо', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1484, height: 0.62, width: 11, assignment: 'ν(C=C) 1,2-дизамещённое кольцо', shortLabel: 'Ar C=C', group: 'о-Ar(CN)₂' },
      { center: 1444, height: 0.44, width: 12, assignment: 'ν(C=C) аромат. скелет', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1284, height: 0.42, width: 12, assignment: 'ν(C–CN) валентное', shortLabel: 'C-CN', group: 'Ar–C≡N' },
      { center: 1205, height: 0.32, width: 11, assignment: 'δ(C–H) аромат. в плоскости', shortLabel: 'δ(CH)', group: '1,2-Ar' },
      { center: 1170, height: 0.29, width: 11, assignment: 'δ(C–H) аромат. в плоскости', shortLabel: 'δ(CH)', group: '1,2-Ar' },
      { center: 965, height: 0.24, width: 12, assignment: 'γ(C–H) аромат.', shortLabel: 'γ(CH)', group: '1,2-Ar' },
      { center: 767, height: 1.15, width: 14, assignment: 'γ(C–H) 1,2-дизамещённое кольцо (4 соседних H)', shortLabel: 'о-Ar', group: '1,2-Ar' },
      { center: 526, height: 0.52, width: 12, assignment: 'δ(C–C≡N) деф.', shortLabel: 'δ(CCN)', group: 'Ar–C≡N' },
    ],
  },
  {
    id: 'ref-4-phenoxyphthalonitrile',
    nameRu: '4-Феноксифталонитрил',
    nameEn: '4-Phenoxyphthalonitrile',
    formula: 'C₁₄H₈N₂O',
    cas: '10420-33-4',
    category: 'Фталонитрилы и нитрилы',
    functionalGroups: ['Ar–C≡N', 'Ar–O–Ar', 'Ph–', '1,2,4-Ar'],
    description: 'Монофеноксизамещённый фталонитрил. Сочетает узкий пик C≡N (2231 см⁻¹), сильный диарилэфирный пик Ar–O–Ar (1248 см⁻¹) и полосы фенила (755, 691 см⁻¹).',
    bands: [
      { center: 3072, height: 0.22, width: 15, assignment: 'ν(=C–H) аромат.', shortLabel: 'Ar-H', group: 'Ароматика' },
      { center: 2231, height: 0.74, width: 9, assignment: 'ν(C≡N) фталонитрил', shortLabel: 'C≡N', group: 'Ar–C≡N' },
      { center: 1588, height: 0.85, width: 13, assignment: 'ν(C=C) аромат. (Ar–O / Ar–CN)', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1562, height: 0.45, width: 11, assignment: 'ν(C=C) 1,2,4-замещённое кольцо', shortLabel: 'Ar C=C', group: '1,2,4-Ar' },
      { center: 1485, height: 0.92, width: 12, assignment: 'ν(C=C) феноксильное кольцо', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1308, height: 0.48, width: 13, assignment: 'ν(C–CN) / ν(C–O)', shortLabel: 'C-CN', group: 'Ar–C≡N' },
      { center: 1248, height: 1.18, width: 16, assignment: 'νₐₛ(Ar–O–Ar) диарилэфирная связь', shortLabel: 'Ar-O-Ar', group: 'Ar–O–Ar' },
      { center: 1204, height: 0.64, width: 13, assignment: 'ν(C–O) феноксифрагмент', shortLabel: 'C-O', group: 'Ar–O–Ar' },
      { center: 1166, height: 0.42, width: 12, assignment: 'δ(C–H) Ph в плоскости', shortLabel: 'δ(CH)', group: 'Ph–' },
      { center: 1086, height: 0.48, width: 12, assignment: 'νₛ(Ar–O–Ar) диарилэфир', shortLabel: 'Ar-O-Ar', group: 'Ar–O–Ar' },
      { center: 952, height: 0.38, width: 13, assignment: 'ν(C–O–C) / γ(C–H)', shortLabel: 'γ(CH)', group: '1,2,4-Ar' },
      { center: 842, height: 0.56, width: 13, assignment: 'γ(C–H) 2 соседних H (1,2,4-Ar)', shortLabel: '1,2,4-Ar', group: '1,2,4-Ar' },
      { center: 755, height: 0.78, width: 14, assignment: 'γ(C–H) монозамещённый фенил (5 H)', shortLabel: 'Ph γ(CH)', group: 'Ph–' },
      { center: 691, height: 0.74, width: 13, assignment: 'δ(кольцо) монозамещённый фенил', shortLabel: 'Ph δ', group: 'Ph–' },
      { center: 530, height: 0.42, width: 12, assignment: 'δ(C–C≡N)', shortLabel: 'δ(CCN)', group: 'Ar–C≡N' },
    ],
  },
  {
    id: 'ref-45-diphenoxyphthalonitrile',
    nameRu: '4,5-Дифеноксифталонитрил',
    nameEn: '4,5-Diphenoxyphthalonitrile',
    formula: 'C₂₀H₁₂N₂O₂',
    cas: '80586-98-7',
    category: 'Фталонитрилы и нитрилы',
    functionalGroups: ['Ar–C≡N', 'Ar–O–Ar', 'Ph–', '1,2,4,5-Ar'],
    description: 'Симметричный дифеноксифталонитрил с мощной диарилэфирной полосой при 1236 см⁻¹ и полосой изолированных H кольца при 886 см⁻¹.',
    bands: [
      { center: 3068, height: 0.24, width: 15, assignment: 'ν(=C–H) аромат.', shortLabel: 'Ar-H', group: 'Ароматика' },
      { center: 2231, height: 0.68, width: 9, assignment: 'ν(C≡N) фталонитрил', shortLabel: 'C≡N', group: 'Ar–C≡N' },
      { center: 1589, height: 0.82, width: 13, assignment: 'ν(C=C) аромат. кольцо', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1486, height: 0.96, width: 13, assignment: 'ν(C=C) феноксильные кольца', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1304, height: 0.62, width: 14, assignment: 'ν(C–O) / ν(C–CN)', shortLabel: 'C-O/CN', group: 'Ar–O–Ar' },
      { center: 1236, height: 1.24, width: 17, assignment: 'νₐₛ(Ar–O–Ar) дифенокси-группы', shortLabel: 'Ar-O-Ar', group: 'Ar–O–Ar' },
      { center: 1196, height: 0.72, width: 14, assignment: 'ν(C–O) фенокси-', shortLabel: 'C-O', group: 'Ar–O–Ar' },
      { center: 1164, height: 0.44, width: 12, assignment: 'δ(C–H) Ph', shortLabel: 'δ(CH)', group: 'Ph–' },
      { center: 1072, height: 0.42, width: 12, assignment: 'νₛ(Ar–O–Ar)', shortLabel: 'Ar-O-Ar', group: 'Ar–O–Ar' },
      { center: 886, height: 0.58, width: 13, assignment: 'γ(C–H) изолированные H (1,2,4,5-Ar)', shortLabel: 'изол. H', group: '1,2,4,5-Ar' },
      { center: 754, height: 0.84, width: 14, assignment: 'γ(C–H) монозамещённый фенил (5 H)', shortLabel: 'Ph γ(CH)', group: 'Ph–' },
      { center: 690, height: 0.82, width: 13, assignment: 'δ(кольцо) монозамещённый фенил', shortLabel: 'Ph δ', group: 'Ph–' },
      { center: 534, height: 0.36, width: 12, assignment: 'δ(C–C≡N)', shortLabel: 'δ(CCN)', group: 'Ar–C≡N' },
    ],
  },
  {
    id: 'ref-4-nitrophthalonitrile',
    nameRu: '4-Нитрофталонитрил',
    nameEn: '4-Nitrophthalonitrile',
    formula: 'C₈H₃N₃O₂',
    cas: '31643-49-9',
    category: 'Фталонитрилы и нитрилы',
    functionalGroups: ['Ar–C≡N', '–NO₂', '1,2,4-Ar'],
    description: 'Исходный реагент для нуклеофильного замещения фенолами. Выделяется смещённым C≡N (2239 см⁻¹) и дублетом NO₂ (1536, 1352 см⁻¹).',
    bands: [
      { center: 3104, height: 0.32, width: 14, assignment: 'ν(=C–H) электронодефицитный арен', shortLabel: 'Ar-H', group: 'Ароматика' },
      { center: 2239, height: 0.72, width: 9, assignment: 'ν(C≡N) нитрофталонитрил', shortLabel: 'C≡N', group: 'Ar–C≡N' },
      { center: 1604, height: 0.58, width: 12, assignment: 'ν(C=C) аромат. кольцо', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1536, height: 1.18, width: 15, assignment: 'νₐₛ(NO₂) антисим. нитрогруппа', shortLabel: 'NO₂ асим.', group: '–NO₂' },
      { center: 1480, height: 0.48, width: 12, assignment: 'ν(C=C) 1,2,4-замещённый арен', shortLabel: 'Ar C=C', group: '1,2,4-Ar' },
      { center: 1352, height: 1.12, width: 15, assignment: 'νₛ(NO₂) симм. нитрогруппа', shortLabel: 'NO₂ сим.', group: '–NO₂' },
      { center: 1292, height: 0.38, width: 13, assignment: 'ν(C–CN)', shortLabel: 'C-CN', group: 'Ar–C≡N' },
      { center: 916, height: 0.45, width: 12, assignment: 'γ(C–H) изолированный H (H-3)', shortLabel: 'изол. H', group: '1,2,4-Ar' },
      { center: 855, height: 0.68, width: 13, assignment: 'ν(C–NO₂) / γ(C–H) 2 соседних H', shortLabel: 'C-NO₂', group: '–NO₂' },
      { center: 740, height: 0.74, width: 14, assignment: 'δ(NO₂) ножничные', shortLabel: 'δ(NO₂)', group: '–NO₂' },
    ],
  },
  {
    id: 'ref-benzonitrile',
    nameRu: 'Бензонитрил',
    nameEn: 'Benzonitrile',
    formula: 'C₇H₅N',
    cas: '100-47-0',
    category: 'Фталонитрилы и нитрилы',
    functionalGroups: ['Ar–C≡N', 'Ph–'],
    description: 'Простейший ароматический нитрил: C≡N при 2229 см⁻¹ и дублет монозамещённого бензола 758 и 688 см⁻¹.',
    bands: [
      { center: 3068, height: 0.28, width: 15, assignment: 'ν(=C–H) Ph', shortLabel: 'Ph-H', group: 'Ph–' },
      { center: 2229, height: 0.92, width: 9, assignment: 'ν(C≡N) аромат. нитрил', shortLabel: 'C≡N', group: 'Ar–C≡N' },
      { center: 1598, height: 0.44, width: 12, assignment: 'ν(C=C) Ph', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1490, height: 0.62, width: 11, assignment: 'ν(C=C) Ph', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1448, height: 0.56, width: 11, assignment: 'ν(C=C) Ph', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1288, height: 0.34, width: 12, assignment: 'ν(C–CN)', shortLabel: 'C-CN', group: 'Ar–C≡N' },
      { center: 1026, height: 0.3, width: 11, assignment: 'δ(C–H) Ph в плоскости', shortLabel: 'Ph δ(CH)', group: 'Ph–' },
      { center: 926, height: 0.28, width: 12, assignment: 'γ(C–H) Ph', shortLabel: 'γ(CH)', group: 'Ph–' },
      { center: 758, height: 1.15, width: 13, assignment: 'γ(C–H) Ph (5 соседних H)', shortLabel: 'Ph γ(CH)', group: 'Ph–' },
      { center: 688, height: 0.98, width: 12, assignment: 'δ(кольцо) монозамещённый Ph', shortLabel: 'Ph δ', group: 'Ph–' },
      { center: 548, height: 0.52, width: 11, assignment: 'δ(C–C≡N)', shortLabel: 'δ(CCN)', group: 'Ar–C≡N' },
    ],
  },
  {
    id: 'ref-terephthalonitrile',
    nameRu: 'Терефталонитрил (1,4-дицианобензол)',
    nameEn: 'Terephthalonitrile (1,4-Dicyanobenzene)',
    formula: 'C₈H₄N₂',
    cas: '623-26-7',
    category: 'Фталонитрилы и нитрилы',
    functionalGroups: ['Ar–C≡N', '1,4-Ar'],
    description: 'Пара-дицианобензол: резкая полоса C≡N при 2232 см⁻¹ и сильный пик пара-замещения при 846 см⁻¹.',
    bands: [
      { center: 3098, height: 0.26, width: 14, assignment: 'ν(=C–H) пара-арен', shortLabel: 'Ar-H', group: 'Ароматика' },
      { center: 2232, height: 0.88, width: 9, assignment: 'ν(C≡N) аромат. нитрил', shortLabel: 'C≡N', group: 'Ar–C≡N' },
      { center: 1506, height: 0.72, width: 12, assignment: 'ν(C=C) пара-замещённое кольцо', shortLabel: 'Ar C=C', group: '1,4-Ar' },
      { center: 1406, height: 0.44, width: 12, assignment: 'ν(C=C) скелет', shortLabel: 'Ar C=C', group: '1,4-Ar' },
      { center: 1278, height: 0.48, width: 12, assignment: 'ν(C–CN)', shortLabel: 'C-CN', group: 'Ar–C≡N' },
      { center: 1024, height: 0.28, width: 11, assignment: 'δ(C–H) пара-Ar', shortLabel: 'δ(CH)', group: '1,4-Ar' },
      { center: 846, height: 1.18, width: 14, assignment: 'γ(C–H) 1,4-дизамещённое кольцо (2 H)', shortLabel: 'п-Ar', group: '1,4-Ar' },
      { center: 556, height: 0.64, width: 12, assignment: 'δ(C–C≡N)', shortLabel: 'δ(CCN)', group: 'Ar–C≡N' },
    ],
  },
  {
    id: 'ref-cu-phthalocyanine',
    nameRu: 'Фталоцианин меди (CuPc)',
    nameEn: 'Copper(II) Phthalocyanine',
    formula: 'C₃₂H₁₆CuN₈',
    cas: '147-14-8',
    category: 'Фталонитрилы и нитрилы',
    functionalGroups: ['C=N / изоиндол', '1,2-Ar'],
    description: 'Продукт циклотетрамеризации фталонитрила: полоса C≡N при 2232 см⁻¹ полностью исчезает, появляются сильные полосы изоиндола (1334, 1120, 1091, 728 см⁻¹).',
    bands: [
      { center: 3052, height: 0.16, width: 15, assignment: 'ν(=C–H) бензольные фрагменты', shortLabel: 'Ar-H', group: 'Ароматика' },
      { center: 1609, height: 0.34, width: 12, assignment: 'ν(C=C) изоиндол', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1506, height: 0.62, width: 13, assignment: 'ν(C=N) макроцикл фталоцианина', shortLabel: 'C=N Pc', group: 'C=N / изоиндол' },
      { center: 1465, height: 0.44, width: 12, assignment: 'ν(C=C) изоиндольный цикл', shortLabel: 'изоиндол', group: 'C=N / изоиндол' },
      { center: 1420, height: 0.66, width: 12, assignment: 'ν(C–C) изоиндол', shortLabel: 'изоиндол', group: 'C=N / изоиндол' },
      { center: 1334, height: 0.96, width: 13, assignment: 'ν(C–N) пиррольные звенья Pc', shortLabel: 'C-N Pc', group: 'C=N / изоиндол' },
      { center: 1286, height: 0.54, width: 12, assignment: 'ν(C–N) изоиндол', shortLabel: 'C-N', group: 'C=N / изоиндол' },
      { center: 1165, height: 0.58, width: 12, assignment: 'δ(C–H) изоиндол в плоскости', shortLabel: 'δ(CH)', group: 'C=N / изоиндол' },
      { center: 1120, height: 0.92, width: 13, assignment: 'δ(C–H) + скелет макроцикла Pc', shortLabel: 'Pc скелет', group: 'C=N / изоиндол' },
      { center: 1091, height: 0.94, width: 13, assignment: 'ν(C–N) азаметиновые мостики', shortLabel: 'C-N=C', group: 'C=N / изоиндол' },
      { center: 900, height: 0.44, width: 12, assignment: 'ν(Cu–N) / деф. макроцикла', shortLabel: 'M-N', group: 'C=N / изоиндол' },
      { center: 754, height: 0.88, width: 13, assignment: 'γ(C–H) орто-фенилены Pc', shortLabel: 'о-Ar', group: '1,2-Ar' },
      { center: 728, height: 1.15, width: 13, assignment: 'γ(C–H) + внеплоск. скелет Pc', shortLabel: 'Pc γ', group: 'C=N / изоиндол' },
    ],
  },

  // ================= АРОМАТИЧЕСКИЕ СОЕДИНЕНИЯ =================
  {
    id: 'ref-biphenyl',
    nameRu: 'Бифенил (дифенил)',
    nameEn: 'Biphenyl',
    formula: 'C₁₂H₁₀',
    cas: '92-52-4',
    category: 'Ароматические соединения',
    functionalGroups: ['Ph–', 'Ароматика'],
    description: 'Эталон сопряжённых фенильных колец без функциональных заместителей.',
    bands: [
      { center: 3064, height: 0.34, width: 15, assignment: 'ν(=C–H) Ph', shortLabel: 'Ph-H', group: 'Ph–' },
      { center: 3034, height: 0.42, width: 14, assignment: 'ν(=C–H) Ph', shortLabel: 'Ph-H', group: 'Ph–' },
      { center: 1597, height: 0.36, width: 12, assignment: 'ν(C=C) Ph', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1568, height: 0.28, width: 11, assignment: 'ν(C=C) бифенил', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1480, height: 0.88, width: 12, assignment: 'ν(C=C) фенильные кольца', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1430, height: 0.62, width: 12, assignment: 'ν(C=C) скелет Ph', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1074, height: 0.34, width: 11, assignment: 'δ(C–H) Ph', shortLabel: 'δ(CH)', group: 'Ph–' },
      { center: 1008, height: 0.38, width: 11, assignment: 'дыхание кольца Ph', shortLabel: 'Ph дых.', group: 'Ph–' },
      { center: 730, height: 1.22, width: 14, assignment: 'γ(C–H) монозамещённый фенил (5 H)', shortLabel: 'Ph γ(CH)', group: 'Ph–' },
      { center: 697, height: 1.08, width: 13, assignment: 'δ(кольцо) монозамещённый фенил', shortLabel: 'Ph δ', group: 'Ph–' },
    ],
  },
  {
    id: 'ref-diphenyl-ether',
    nameRu: 'Дифениловый эфир',
    nameEn: 'Diphenyl ether',
    formula: 'C₁₂H₁₀O',
    cas: '101-84-8',
    category: 'Ароматические соединения',
    functionalGroups: ['Ar–O–Ar', 'Ph–'],
    description: 'Эталон диарилэфирной связи Ar–O–Ar (мощная полоса 1238 см⁻¹) и монозамещённых фенилов.',
    bands: [
      { center: 3064, height: 0.24, width: 16, assignment: 'ν(=C–H) Ph', shortLabel: 'Ph-H', group: 'Ph–' },
      { center: 1588, height: 0.86, width: 13, assignment: 'ν(C=C) Ar–O', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1488, height: 0.98, width: 13, assignment: 'ν(C=C) фенильное кольцо', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1238, height: 1.26, width: 18, assignment: 'νₐₛ(Ar–O–Ar) диарилэфир', shortLabel: 'Ar-O-Ar', group: 'Ar–O–Ar' },
      { center: 1164, height: 0.56, width: 12, assignment: 'δ(C–H) Ph', shortLabel: 'δ(CH)', group: 'Ph–' },
      { center: 1072, height: 0.42, width: 12, assignment: 'νₛ(Ar–O–Ar)', shortLabel: 'Ar-O-Ar', group: 'Ar–O–Ar' },
      { center: 1024, height: 0.36, width: 11, assignment: 'δ(C–H) Ph', shortLabel: 'Ph δ(CH)', group: 'Ph–' },
      { center: 866, height: 0.44, width: 13, assignment: 'νₛ(C–O–C) / γ(C–H)', shortLabel: 'C-O-C', group: 'Ar–O–Ar' },
      { center: 752, height: 0.96, width: 14, assignment: 'γ(C–H) Ph (5 H)', shortLabel: 'Ph γ(CH)', group: 'Ph–' },
      { center: 692, height: 0.92, width: 13, assignment: 'δ(кольцо) Ph', shortLabel: 'Ph δ', group: 'Ph–' },
    ],
  },
  {
    id: 'ref-bisphenol-a',
    nameRu: 'Бисфенол A',
    nameEn: 'Bisphenol A',
    formula: 'C₁₅H₁₆O₂',
    cas: '80-05-7',
    category: 'Ароматические соединения',
    functionalGroups: ['–OH (фенол)', '1,4-Ar', '–CH₃'],
    description: 'Дифенилолпропан — ключевой бисфенол для поликарбонатов, эпоксидов и бисфталонитрилов.',
    bands: [
      { center: 3340, height: 0.86, width: 110, lorentzFraction: 0.45, assignment: 'ν(O–H) фенольный гидроксил (H-связи)', shortLabel: 'O-H', group: '–OH' },
      { center: 2968, height: 0.46, width: 18, assignment: 'νₐₛ(CH₃) изопропилиден', shortLabel: 'CH₃', group: 'Алифатика' },
      { center: 1612, height: 0.56, width: 13, assignment: 'ν(C=C) пара-Ar', shortLabel: 'Ar C=C', group: '1,4-Ar' },
      { center: 1598, height: 0.52, width: 12, assignment: 'ν(C=C) пара-Ar', shortLabel: 'Ar C=C', group: '1,4-Ar' },
      { center: 1510, height: 1.05, width: 14, assignment: 'ν(C=C) 1,4-дизамещённое кольцо', shortLabel: 'п-Ar C=C', group: '1,4-Ar' },
      { center: 1442, height: 0.62, width: 15, assignment: 'δ(O–H) + δ(CH₃)', shortLabel: 'δ(OH)', group: '–OH' },
      { center: 1364, height: 0.54, width: 13, assignment: 'δₛ(C(CH₃)₂) дублет гем-диметил', shortLabel: 'C(CH₃)₂', group: 'Алифатика' },
      { center: 1236, height: 1.15, width: 20, assignment: 'ν(Ar–OH) фенольный C–O', shortLabel: 'Ar-OH', group: '–OH' },
      { center: 1176, height: 0.84, width: 14, assignment: 'δ(C–H) пара-Ar / C–O', shortLabel: 'C-O', group: '1,4-Ar' },
      { center: 1014, height: 0.42, width: 12, assignment: 'δ(C–H) пара-Ar', shortLabel: 'δ(CH)', group: '1,4-Ar' },
      { center: 827, height: 1.08, width: 15, assignment: 'γ(C–H) 1,4-дизамещённое кольцо (2 H)', shortLabel: 'п-Ar', group: '1,4-Ar' },
    ],
  },
  {
    id: 'ref-phthalic-anhydride',
    nameRu: 'Фталевый ангидрид',
    nameEn: 'Phthalic anhydride',
    formula: 'C₈H₄O₃',
    cas: '85-44-9',
    category: 'Ароматические соединения',
    functionalGroups: ['–CO–O–CO–', '1,2-Ar'],
    description: 'Циклический ангидрид: характерный дублет C=O при 1852 и 1764 см⁻¹ и полоса C–O–C при 906 см⁻¹.',
    bands: [
      { center: 3085, height: 0.18, width: 16, assignment: 'ν(=C–H) аромат.', shortLabel: 'Ar-H', group: 'Ароматика' },
      { center: 1852, height: 0.84, width: 13, assignment: 'νₛ(C=O) циклический ангидрид', shortLabel: 'C=O анг.', group: '–CO–O–CO–' },
      { center: 1764, height: 1.24, width: 16, assignment: 'νₐₛ(C=O) циклический ангидрид', shortLabel: 'C=O анг.', group: '–CO–O–CO–' },
      { center: 1600, height: 0.36, width: 12, assignment: 'ν(C=C) аромат.', shortLabel: 'Ar C=C', group: '1,2-Ar' },
      { center: 1470, height: 0.32, width: 12, assignment: 'ν(C=C) орто-арен', shortLabel: 'Ar C=C', group: '1,2-Ar' },
      { center: 1258, height: 0.94, width: 16, assignment: 'ν(C–O) ангидридный цикл', shortLabel: 'C-O', group: '–CO–O–CO–' },
      { center: 1112, height: 0.52, width: 13, assignment: 'δ(C–H) орто-Ar', shortLabel: 'δ(CH)', group: '1,2-Ar' },
      { center: 906, height: 1.12, width: 15, assignment: 'ν(C–O–C) циклический ангидрид', shortLabel: 'C-O-C', group: '–CO–O–CO–' },
      { center: 714, height: 0.96, width: 14, assignment: 'γ(C–H) орто-арен / δ(кольцо)', shortLabel: 'о-Ar', group: '1,2-Ar' },
    ],
  },
  {
    id: 'ref-phthalimide',
    nameRu: 'Фталимид',
    nameEn: 'Phthalimide',
    formula: 'C₈H₅NO₂',
    cas: '85-41-6',
    category: 'Ароматические соединения',
    functionalGroups: ['–CO–NH–CO–', '1,2-Ar'],
    description: 'Имид фталевой кислоты: N–H при 3200 см⁻¹, дублет имидных C=O при 1774 и 1746 см⁻¹ и полоса C–N при 1384 см⁻¹.',
    bands: [
      { center: 3202, height: 0.72, width: 42, assignment: 'ν(N–H) имид (H-связанный)', shortLabel: 'N-H', group: '–CO–NR–CO–' },
      { center: 1774, height: 0.78, width: 13, assignment: 'νₛ(C=O) имидный цикл', shortLabel: 'C=O имид', group: '–CO–NR–CO–' },
      { center: 1746, height: 1.18, width: 16, assignment: 'νₐₛ(C=O) имидный цикл', shortLabel: 'C=O имид', group: '–CO–NR–CO–' },
      { center: 1606, height: 0.46, width: 13, assignment: 'ν(C=C) аромат.', shortLabel: 'Ar C=C', group: '1,2-Ar' },
      { center: 1384, height: 0.68, width: 14, assignment: 'ν(C–N) имид', shortLabel: 'C-N имид', group: '–CO–NR–CO–' },
      { center: 1306, height: 0.86, width: 15, assignment: 'ν(C–N–C) имидный цикл', shortLabel: 'C-N-C', group: '–CO–NR–CO–' },
      { center: 1054, height: 0.62, width: 14, assignment: 'δ(N–H) / скелет', shortLabel: 'δ(NH)', group: '–CO–NR–CO–' },
      { center: 718, height: 1.04, width: 14, assignment: 'γ(C–H) орто-Ar + δ(имид)', shortLabel: 'о-Ar', group: '1,2-Ar' },
    ],
  },
  {
    id: 'ref-aniline',
    nameRu: 'Анилин',
    nameEn: 'Aniline',
    formula: 'C₆H₇N',
    cas: '62-53-3',
    category: 'Ароматические соединения',
    functionalGroups: ['Ar–NH₂', 'Ph–'],
    description: 'Первичный ароматический амин: дублет N–H при 3432 и 3356 см⁻¹, δ(NH₂) при 1620 см⁻¹ и ν(C–N) при 1276 см⁻¹.',
    bands: [
      { center: 3432, height: 0.56, width: 22, assignment: 'νₐₛ(NH₂) первичный амин', shortLabel: 'NH₂ асим.', group: 'Ar–NH₂' },
      { center: 3356, height: 0.68, width: 24, assignment: 'νₛ(NH₂) первичный амин', shortLabel: 'NH₂ сим.', group: 'Ar–NH₂' },
      { center: 3038, height: 0.24, width: 16, assignment: 'ν(=C–H) Ph', shortLabel: 'Ph-H', group: 'Ph–' },
      { center: 1620, height: 0.94, width: 14, assignment: 'δ(NH₂) ножничные амина', shortLabel: 'δ(NH₂)', group: 'Ar–NH₂' },
      { center: 1602, height: 0.86, width: 13, assignment: 'ν(C=C) Ph', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1498, height: 0.98, width: 13, assignment: 'ν(C=C) Ph', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1276, height: 0.82, width: 15, assignment: 'ν(C–N) ароматический амин', shortLabel: 'Ar-N', group: 'Ar–NH₂' },
      { center: 1174, height: 0.34, width: 12, assignment: 'δ(C–H) Ph', shortLabel: 'δ(CH)', group: 'Ph–' },
      { center: 752, height: 1.08, width: 14, assignment: 'γ(C–H) Ph (5 H)', shortLabel: 'Ph γ(CH)', group: 'Ph–' },
      { center: 692, height: 0.94, width: 13, assignment: 'δ(кольцо) Ph', shortLabel: 'Ph δ', group: 'Ph–' },
    ],
  },
  {
    id: 'ref-nitrobenzene',
    nameRu: 'Нитробензол',
    nameEn: 'Nitrobenzene',
    formula: 'C₆H₅NO₂',
    cas: '98-95-3',
    category: 'Ароматические соединения',
    functionalGroups: ['–NO₂', 'Ph–'],
    description: 'Эталон ароматической нитрогруппы: νₐₛ(NO₂) при 1524 см⁻¹ и νₛ(NO₂) при 1348 см⁻¹.',
    bands: [
      { center: 3080, height: 0.24, width: 16, assignment: 'ν(=C–H) Ph', shortLabel: 'Ph-H', group: 'Ph–' },
      { center: 1605, height: 0.38, width: 12, assignment: 'ν(C=C) Ph', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1524, height: 1.24, width: 16, assignment: 'νₐₛ(NO₂) нитрогруппа', shortLabel: 'NO₂ асим.', group: '–NO₂' },
      { center: 1478, height: 0.44, width: 12, assignment: 'ν(C=C) Ph', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1348, height: 1.18, width: 15, assignment: 'νₛ(NO₂) нитрогруппа', shortLabel: 'NO₂ сим.', group: '–NO₂' },
      { center: 1070, height: 0.32, width: 12, assignment: 'δ(C–H) Ph', shortLabel: 'δ(CH)', group: 'Ph–' },
      { center: 852, height: 0.64, width: 13, assignment: 'ν(C–N) / δ(NO₂)', shortLabel: 'C-NO₂', group: '–NO₂' },
      { center: 792, height: 0.56, width: 13, assignment: 'γ(C–H) Ph', shortLabel: 'Ph γ(CH)', group: 'Ph–' },
      { center: 702, height: 1.06, width: 14, assignment: 'δ(кольцо) Ph + δ(NO₂)', shortLabel: 'Ph δ', group: 'Ph–' },
    ],
  },

  // ================= ФАРМАЦЕВТИКА И КИСЛОТЫ =================
  {
    id: 'ref-benzoic-acid',
    nameRu: 'Бензойная кислота',
    nameEn: 'Benzoic acid',
    formula: 'C₇H₆O₂',
    cas: '65-85-0',
    category: 'Фармацевтика и кислоты',
    functionalGroups: ['–COOH', 'Ph–'],
    description: 'Ароматическая карбоновая кислота: широкое O–H (3000–2550 см⁻¹), C=O при 1686 см⁻¹, C–O при 1292 см⁻¹.',
    bands: [
      { center: 2950, height: 0.44, width: 220, lorentzFraction: 0.55, assignment: 'ν(O–H) димер карбоновой кислоты', shortLabel: 'COOH O-H', group: '–COOH' },
      { center: 1686, height: 1.24, width: 18, assignment: 'ν(C=O) карбоновая кислота', shortLabel: 'C=O (к-та)', group: '–COOH' },
      { center: 1602, height: 0.44, width: 12, assignment: 'ν(C=C) Ph', shortLabel: 'Ar C=C', group: 'Ph–' },
      { center: 1454, height: 0.54, width: 13, assignment: 'ν(C=C) Ph + δ(O–H)', shortLabel: 'Ar C=C', group: 'Ph–' },
      { center: 1424, height: 0.66, width: 14, assignment: 'δ(O–H) в плоскости димера', shortLabel: 'δ(OH)', group: '–COOH' },
      { center: 1292, height: 1.04, width: 17, assignment: 'ν(C–O) карбоновая кислота', shortLabel: 'C-O', group: '–COOH' },
      { center: 934, height: 0.68, width: 18, assignment: 'γ(O–H) внеплоск. димера', shortLabel: 'γ(OH)', group: '–COOH' },
      { center: 708, height: 1.12, width: 14, assignment: 'δ(кольцо) монозамещённый Ph', shortLabel: 'Ph δ', group: 'Ph–' },
    ],
  },
  {
    id: 'ref-aspirin',
    nameRu: 'Ацетилсалициловая кислота (Аспирин)',
    nameEn: 'Acetylsalicylic acid (Aspirin)',
    formula: 'C₉H₈O₄',
    cas: '50-78-2',
    category: 'Фармацевтика и кислоты',
    functionalGroups: ['–COO–R', '–COOH', '1,2-Ar'],
    description: 'Два карбонила: сложноэфирный (1754 см⁻¹) и карбоксильный (1688 см⁻¹), сильные полосы C–O (1220, 1188 см⁻¹).',
    bands: [
      { center: 3000, height: 0.34, width: 220, lorentzFraction: 0.55, assignment: 'ν(O–H) карбоновая кислота', shortLabel: 'O-H', group: '–COOH' },
      { center: 1754, height: 1.05, width: 15, assignment: 'ν(C=O) сложноэфирная ацетоксигруппа', shortLabel: 'C=O эфир', group: '–COO–R' },
      { center: 1688, height: 1.18, width: 18, assignment: 'ν(C=O) карбоксильная группа', shortLabel: 'C=O к-та', group: '–COOH' },
      { center: 1605, height: 0.68, width: 13, assignment: 'ν(C=C) орто-арен', shortLabel: 'Ar C=C', group: '1,2-Ar' },
      { center: 1458, height: 0.58, width: 14, assignment: 'ν(C=C) Ar / δₐₛ(CH₃)', shortLabel: 'Ar C=C', group: '1,2-Ar' },
      { center: 1370, height: 0.54, width: 13, assignment: 'δₛ(CH₃) ацетильная группа', shortLabel: 'δ(CH₃)', group: 'Алифатика' },
      { center: 1306, height: 0.78, width: 16, assignment: 'ν(C–O) карбоновая кислота', shortLabel: 'C-O', group: '–COOH' },
      { center: 1220, height: 0.96, width: 18, assignment: 'ν(C–O) фенольный эфир', shortLabel: 'Ar-O', group: '–COO–R' },
      { center: 1188, height: 1.12, width: 16, assignment: 'ν(C–O–C) сложный эфир', shortLabel: 'C-O-C', group: '–COO–R' },
      { center: 916, height: 0.64, width: 16, assignment: 'γ(O–H) внеплоск.', shortLabel: 'γ(OH)', group: '–COOH' },
      { center: 754, height: 0.84, width: 14, assignment: 'γ(C–H) 1,2-дизамещённое кольцо', shortLabel: 'о-Ar', group: '1,2-Ar' },
    ],
  },
  {
    id: 'ref-paracetamol',
    nameRu: 'Парацетамол (Ацетаминофен)',
    nameEn: 'Paracetamol (Acetaminophen)',
    formula: 'C₈H₉NO₂',
    cas: '103-90-2',
    category: 'Фармацевтика и кислоты',
    functionalGroups: ['–CONH–', '–OH (фенол)', '1,4-Ar'],
    description: 'Вторичный амид + фенол: N–H при 3324 см⁻¹, Амид I при 1654 см⁻¹, Амид II при 1564 см⁻¹, пара-Ar при 836 см⁻¹.',
    bands: [
      { center: 3324, height: 0.76, width: 22, assignment: 'ν(N–H) амид', shortLabel: 'N-H', group: '–CONH–' },
      { center: 3162, height: 0.62, width: 65, assignment: 'ν(O–H) фенольный гидроксил', shortLabel: 'O-H', group: '–OH' },
      { center: 1654, height: 1.16, width: 16, assignment: 'ν(C=O) Амид I', shortLabel: 'Амид I', group: '–CONH–' },
      { center: 1610, height: 0.74, width: 13, assignment: 'ν(C=C) пара-Ar', shortLabel: 'Ar C=C', group: '1,4-Ar' },
      { center: 1564, height: 1.04, width: 16, assignment: 'δ(N–H) + ν(C–N) Амид II', shortLabel: 'Амид II', group: '–CONH–' },
      { center: 1506, height: 0.94, width: 14, assignment: 'ν(C=C) пара-Ar', shortLabel: 'п-Ar C=C', group: '1,4-Ar' },
      { center: 1442, height: 0.76, width: 14, assignment: 'δ(CH₃) + δ(O–H)', shortLabel: 'δ(CH₃)', group: 'Алифатика' },
      { center: 1326, height: 0.68, width: 14, assignment: 'ν(C–N) Амид III', shortLabel: 'C-N', group: '–CONH–' },
      { center: 1258, height: 0.92, width: 16, assignment: 'ν(Ar–OH) фенол', shortLabel: 'Ar-OH', group: '–OH' },
      { center: 1226, height: 0.88, width: 15, assignment: 'ν(C–O) / ν(C–N)', shortLabel: 'C-O', group: '–OH' },
      { center: 836, height: 0.94, width: 14, assignment: 'γ(C–H) 1,4-дизамещённое кольцо', shortLabel: 'п-Ar', group: '1,4-Ar' },
    ],
  },

  // ================= ПОЛИМЕРЫ =================
  {
    id: 'ref-polystyrene',
    nameRu: 'Полистирол (PS, стандарт NIST)',
    nameEn: 'Polystyrene (PS)',
    formula: '(C₈H₈)ₙ',
    cas: '9003-53-6',
    category: 'Полимеры',
    functionalGroups: ['Ph–', '–CH₂–'],
    description: 'Калибровочный полимерный стандарт (NIST SRM 1921b): 3026, 2924, 1601, 1493, 1452, 756 и 698 см⁻¹.',
    bands: [
      { center: 3060, height: 0.36, width: 15, assignment: 'ν(=C–H) Ph', shortLabel: 'Ph-H', group: 'Ph–' },
      { center: 3026, height: 0.62, width: 15, assignment: 'ν(=C–H) Ph', shortLabel: 'Ph-H', group: 'Ph–' },
      { center: 2924, height: 0.78, width: 20, assignment: 'νₐₛ(CH₂) основная цепь', shortLabel: 'CH₂ асим.', group: 'Алифатика' },
      { center: 2850, height: 0.34, width: 17, assignment: 'νₛ(CH₂) основная цепь', shortLabel: 'CH₂ сим.', group: 'Алифатика' },
      { center: 1601, height: 0.56, width: 12, assignment: 'ν(C=C) Ph', shortLabel: 'Ar C=C', group: 'Ph–' },
      { center: 1493, height: 0.88, width: 11, assignment: 'ν(C=C) Ph', shortLabel: 'Ph C=C', group: 'Ph–' },
      { center: 1452, height: 0.94, width: 13, assignment: 'δ(CH₂) + ν(C=C) Ph', shortLabel: 'δ(CH₂)/Ph', group: 'Ph–' },
      { center: 1028, height: 0.42, width: 12, assignment: 'δ(C–H) Ph в плоскости', shortLabel: 'Ph δ(CH)', group: 'Ph–' },
      { center: 906, height: 0.35, width: 13, assignment: 'γ(C–H) Ph', shortLabel: 'γ(CH)', group: 'Ph–' },
      { center: 756, height: 0.98, width: 15, assignment: 'γ(C–H) Ph (5 соседних H)', shortLabel: 'Ph γ(CH)', group: 'Ph–' },
      { center: 698, height: 1.32, width: 14, assignment: 'δ(кольцо) монозамещённый Ph', shortLabel: 'Ph δ', group: 'Ph–' },
    ],
  },
  {
    id: 'ref-polyethylene',
    nameRu: 'Полиэтилен (PE / HDPE)',
    nameEn: 'Polyethylene (PE)',
    formula: '(C₂H₄)ₙ',
    cas: '9002-88-4',
    category: 'Полимеры',
    functionalGroups: ['–CH₂–'],
    description: 'Чисто алифатический полимер: 4 характерные полосы CH₂ (2916, 2848, 1468, 720 см⁻¹).',
    bands: [
      { center: 2916, height: 1.24, width: 18, assignment: 'νₐₛ(CH₂) метиленовая цепь', shortLabel: 'CH₂ асим.', group: 'Алифатика' },
      { center: 2848, height: 1.02, width: 15, assignment: 'νₛ(CH₂) метиленовая цепь', shortLabel: 'CH₂ сим.', group: 'Алифатика' },
      { center: 1472, height: 0.78, width: 11, assignment: 'δ(CH₂) ножничные (крист. фаза)', shortLabel: 'δ(CH₂)', group: 'Алифатика' },
      { center: 1462, height: 0.64, width: 12, assignment: 'δ(CH₂) ножничные', shortLabel: 'δ(CH₂)', group: 'Алифатика' },
      { center: 730, height: 0.48, width: 10, assignment: 'ρ(CH₂) маятниковые (крист.)', shortLabel: 'ρ(CH₂)', group: 'Алифатика' },
      { center: 719, height: 0.74, width: 11, assignment: 'ρ(CH₂) маятниковые (n≥4)', shortLabel: 'ρ(CH₂)', group: 'Алифатика' },
    ],
  },
  {
    id: 'ref-polypropylene',
    nameRu: 'Полипропилен (PP)',
    nameEn: 'Polypropylene (PP)',
    formula: '(C₃H₆)ₙ',
    cas: '9003-07-0',
    category: 'Полимеры',
    functionalGroups: ['–CH₃', '–CH₂–'],
    description: 'В отличие от ПЭ имеет сильную полосу δₛ(CH₃) при 1376 см⁻¹ и характеристические пики изотактичности 1167, 998, 973 см⁻¹.',
    bands: [
      { center: 2952, height: 1.02, width: 18, assignment: 'νₐₛ(CH₃)', shortLabel: 'CH₃ асим.', group: 'Алифатика' },
      { center: 2918, height: 1.08, width: 18, assignment: 'νₐₛ(CH₂)', shortLabel: 'CH₂ асим.', group: 'Алифатика' },
      { center: 2868, height: 0.62, width: 15, assignment: 'νₛ(CH₃)', shortLabel: 'CH₃ сим.', group: 'Алифатика' },
      { center: 2838, height: 0.56, width: 15, assignment: 'νₛ(CH₂)', shortLabel: 'CH₂ сим.', group: 'Алифатика' },
      { center: 1456, height: 0.92, width: 15, assignment: 'δₐₛ(CH₃) + δ(CH₂)', shortLabel: 'δ(CH₃/CH₂)', group: 'Алифатика' },
      { center: 1376, height: 1.06, width: 13, assignment: 'δₛ(CH₃) зонтичные', shortLabel: 'δ(CH₃)', group: 'Алифатика' },
      { center: 1167, height: 0.48, width: 12, assignment: 'ν(C–C) + ρ(CH₃) изотакт. PP', shortLabel: 'PP скелет', group: 'Алифатика' },
      { center: 998, height: 0.42, width: 11, assignment: 'ρ(CH₃) спиральная конформация', shortLabel: 'PP изотакт.', group: 'Алифатика' },
      { center: 973, height: 0.46, width: 11, assignment: 'ρ(CH₃) + ν(C–C)', shortLabel: 'ρ(CH₃)', group: 'Алифатика' },
      { center: 841, height: 0.36, width: 12, assignment: 'ρ(CH₂) изотакт. PP', shortLabel: 'ρ(CH₂)', group: 'Алифатика' },
    ],
  },
  {
    id: 'ref-pmma',
    nameRu: 'ПММА (Полиметилметакрилат)',
    nameEn: 'Poly(methyl methacrylate) (PMMA)',
    formula: '(C₅H₈O₂)ₙ',
    cas: '9011-14-7',
    category: 'Полимеры',
    functionalGroups: ['–COO–R', '–CH₃', '–CH₂–'],
    description: 'Акриловый полимер с интенсивным сложноэфирным C=O при 1726 см⁻¹ и мощной двойной зоной C–O–C (1240, 1146 см⁻¹).',
    bands: [
      { center: 2994, height: 0.36, width: 18, assignment: 'ν(C–H) O–CH₃', shortLabel: 'OCH₃', group: 'Алифатика' },
      { center: 2950, height: 0.48, width: 20, assignment: 'ν(C–H) CH₃ / CH₂', shortLabel: 'C-H', group: 'Алифатика' },
      { center: 1726, height: 1.24, width: 17, assignment: 'ν(C=O) сложный эфир', shortLabel: 'C=O эфир', group: '–COO–R' },
      { center: 1448, height: 0.56, width: 16, assignment: 'δ(CH₃–O) + δ(CH₂)', shortLabel: 'δ(CH₃)', group: 'Алифатика' },
      { center: 1240, height: 0.84, width: 20, assignment: 'νₐₛ(C–C–O) эфир', shortLabel: 'C-O', group: '–COO–R' },
      { center: 1190, height: 0.82, width: 17, assignment: 'ν(C–O–C) эфир', shortLabel: 'C-O-C', group: '–COO–R' },
      { center: 1146, height: 1.18, width: 19, assignment: 'ν(C–O–C) сложный эфир', shortLabel: 'C-O-C', group: '–COO–R' },
      { center: 988, height: 0.44, width: 14, assignment: 'ρ(O–CH₃)', shortLabel: 'OCH₃', group: '–COO–R' },
      { center: 842, height: 0.32, width: 13, assignment: 'ρ(CH₂)', shortLabel: 'ρ(CH₂)', group: 'Алифатика' },
      { center: 750, height: 0.42, width: 14, assignment: 'δ(C=O) + скелет цепи', shortLabel: 'скелет', group: '–COO–R' },
    ],
  },
  {
    id: 'ref-pet',
    nameRu: 'ПЭТ (Полиэтилентерефталат)',
    nameEn: 'Poly(ethylene terephthalate) (PET)',
    formula: '(C₁₀H₈O₄)ₙ',
    cas: '25038-59-9',
    category: 'Полимеры',
    functionalGroups: ['–COO–R', '1,4-Ar'],
    description: 'Ароматический полиэфир: C=O при 1715 см⁻¹, мощные эфирные C–O (1242, 1096 см⁻¹) и пик терефталата 724 см⁻¹.',
    bands: [
      { center: 2968, height: 0.18, width: 20, assignment: 'ν(C–H) O–CH₂–CH₂–O', shortLabel: 'CH₂', group: 'Алифатика' },
      { center: 1715, height: 1.18, width: 17, assignment: 'ν(C=O) ароматический сложный эфир', shortLabel: 'C=O эфир', group: '–COO–R' },
      { center: 1506, height: 0.28, width: 12, assignment: 'ν(C=C) 1,4-фенилен', shortLabel: 'п-Ar', group: '1,4-Ar' },
      { center: 1408, height: 0.48, width: 13, assignment: 'ν(C=C) терефталатное кольцо', shortLabel: 'Ar C=C', group: '1,4-Ar' },
      { center: 1340, height: 0.44, width: 13, assignment: 'ω(CH₂) транс-конформация', shortLabel: 'CH₂', group: 'Алифатика' },
      { center: 1242, height: 1.26, width: 21, assignment: 'ν(C(=O)–O) терефталат', shortLabel: 'C-O эфир', group: '–COO–R' },
      { center: 1096, height: 1.12, width: 18, assignment: 'ν(O–CH₂) сложный эфир', shortLabel: 'O-CH₂', group: '–COO–R' },
      { center: 1018, height: 0.62, width: 13, assignment: 'δ(C–H) 1,4-фенилен', shortLabel: 'п-Ar δ', group: '1,4-Ar' },
      { center: 872, height: 0.48, width: 13, assignment: 'γ(C–H) пара-фенилен', shortLabel: 'п-Ar γ', group: '1,4-Ar' },
      { center: 724, height: 1.08, width: 14, assignment: 'δ(C=O) + γ(кольцо) терефталат', shortLabel: 'Ar-COO', group: '1,4-Ar' },
    ],
  },
  {
    id: 'ref-polyimide',
    nameRu: 'Полиимид (Kapton-тип, PMDA-ODA)',
    nameEn: 'Polyimide (Kapton-type)',
    formula: '(C₂₂H₁₀N₂O₅)ₙ',
    cas: '25038-81-7',
    category: 'Полимеры',
    functionalGroups: ['–CO–NR–CO–', 'Ar–O–Ar', '1,4-Ar'],
    description: 'Термостойкий полиимид: имидный дублет 1776/1720 см⁻¹, C–N имида 1376 см⁻¹, диарилэфир 1240 см⁻¹ и деф. имида 725 см⁻¹.',
    bands: [
      { center: 3068, height: 0.14, width: 16, assignment: 'ν(=C–H) аромат.', shortLabel: 'Ar-H', group: 'Ароматика' },
      { center: 1776, height: 0.62, width: 13, assignment: 'νₛ(C=O) имидный цикл', shortLabel: 'C=O имид', group: '–CO–NR–CO–' },
      { center: 1720, height: 1.24, width: 18, assignment: 'νₐₛ(C=O) имидный цикл', shortLabel: 'C=O имид', group: '–CO–NR–CO–' },
      { center: 1598, height: 0.44, width: 13, assignment: 'ν(C=C) аромат.', shortLabel: 'Ar C=C', group: 'Ароматика' },
      { center: 1500, height: 1.08, width: 14, assignment: 'ν(C=C) пара-фенилен (ODA)', shortLabel: 'п-Ar C=C', group: '1,4-Ar' },
      { center: 1376, height: 0.96, width: 16, assignment: 'ν(C–N) имидный цикл', shortLabel: 'C-N имид', group: '–CO–NR–CO–' },
      { center: 1240, height: 1.02, width: 18, assignment: 'νₐₛ(Ar–O–Ar) эфирный мостик', shortLabel: 'Ar-O-Ar', group: 'Ar–O–Ar' },
      { center: 1116, height: 0.54, width: 14, assignment: 'δ(имидный цикл)', shortLabel: 'имид', group: '–CO–NR–CO–' },
      { center: 882, height: 0.44, width: 13, assignment: 'γ(C–H) 1,2,4,5-пиромеллит', shortLabel: 'изол. H', group: '1,2,4,5-Ar' },
      { center: 822, height: 0.62, width: 14, assignment: 'γ(C–H) пара-фенилен', shortLabel: 'п-Ar', group: '1,4-Ar' },
      { center: 725, height: 0.74, width: 13, assignment: 'δ(C=O) внеплоск. имида', shortLabel: 'δ(имид)', group: '–CO–NR–CO–' },
    ],
  },
  {
    id: 'ref-pdms',
    nameRu: 'ПДМС (Полидиметилсилоксан / силикон)',
    nameEn: 'Polydimethylsiloxane (PDMS)',
    formula: '(C₂H₆OSi)ₙ',
    cas: '9016-00-6',
    category: 'Полимеры',
    functionalGroups: ['Si–O–Si', 'Si–CH₃'],
    description: 'Силиконовый эластомер/масло: Si–CH₃ при 1258 см⁻¹, двойная силоксановая полоса 1078/1012 см⁻¹ и Si–C при 792 см⁻¹.',
    bands: [
      { center: 2962, height: 0.34, width: 16, assignment: 'νₐₛ(CH₃) в Si–CH₃', shortLabel: 'Si-CH₃', group: 'Si–O–Si' },
      { center: 1258, height: 0.94, width: 13, assignment: 'δₛ(CH₃) в Si–CH₃', shortLabel: 'Si-CH₃', group: 'Si–O–Si' },
      { center: 1078, height: 1.06, width: 22, assignment: 'νₐₛ(Si–O–Si) силоксановая цепь', shortLabel: 'Si-O-Si', group: 'Si–O–Si' },
      { center: 1012, height: 1.24, width: 22, assignment: 'νₐₛ(Si–O–Si) силоксановая цепь', shortLabel: 'Si-O-Si', group: 'Si–O–Si' },
      { center: 864, height: 0.36, width: 14, assignment: 'ρ(CH₃) Si–CH₃', shortLabel: 'Si-CH₃', group: 'Si–O–Si' },
      { center: 792, height: 1.16, width: 18, assignment: 'ν(Si–C) + ρ(CH₃)', shortLabel: 'Si-C', group: 'Si–O–Si' },
    ],
  },
  {
    id: 'ref-ptfe',
    nameRu: 'ПТФЭ (Политетрафторэтилен / Тефлон)',
    nameEn: 'Polytetrafluoroethylene (PTFE)',
    formula: '(C₂F₄)ₙ',
    cas: '9002-84-0',
    category: 'Полимеры',
    functionalGroups: ['C–F / CF₂'],
    description: 'Чистый фторполимер без C–H: доминирующий дублет CF₂ при 1208 и 1152 см⁻¹ и веерная полоса при 638 см⁻¹.',
    bands: [
      { center: 1208, height: 1.28, width: 20, assignment: 'νₐₛ(CF₂) антисим.', shortLabel: 'CF₂ асим.', group: 'C–F / CF₂' },
      { center: 1152, height: 1.22, width: 19, assignment: 'νₛ(CF₂) симм.', shortLabel: 'CF₂ сим.', group: 'C–F / CF₂' },
      { center: 638, height: 0.56, width: 14, assignment: 'ω(CF₂) веерные', shortLabel: 'ω(CF₂)', group: 'C–F / CF₂' },
      { center: 554, height: 0.44, width: 14, assignment: 'δ(CF₂) деф.', shortLabel: 'δ(CF₂)', group: 'C–F / CF₂' },
      { center: 504, height: 0.62, width: 15, assignment: 'ρ(CF₂) маятниковые', shortLabel: 'ρ(CF₂)', group: 'C–F / CF₂' },
    ],
  },

  // ================= РАСТВОРИТЕЛИ И РЕАГЕНТЫ =================
  {
    id: 'ref-acetone',
    nameRu: 'Ацетон',
    nameEn: 'Acetone',
    formula: 'C₃H₆O',
    cas: '67-64-1',
    category: 'Растворители и реагенты',
    functionalGroups: ['C=O (кетон)', '–CH₃'],
    description: 'Кетон: мощная полоса C=O при 1714 см⁻¹, δ(CH₃) при 1362 см⁻¹ и скелетное C–C(=O)–C при 1221 см⁻¹.',
    bands: [
      { center: 3004, height: 0.22, width: 18, assignment: 'νₐₛ(CH₃)', shortLabel: 'CH₃', group: 'Алифатика' },
      { center: 1714, height: 1.28, width: 18, assignment: 'ν(C=O) кетон', shortLabel: 'C=O кетон', group: 'C=O (кетон)' },
      { center: 1422, height: 0.48, width: 16, assignment: 'δₐₛ(CH₃)', shortLabel: 'δ(CH₃)', group: 'Алифатика' },
      { center: 1362, height: 0.86, width: 14, assignment: 'δₛ(CH₃–C=O)', shortLabel: 'δ(CH₃)', group: 'Алифатика' },
      { center: 1221, height: 0.92, width: 15, assignment: 'νₐₛ(C–C(=O)–C)', shortLabel: 'C-CO-C', group: 'C=O (кетон)' },
      { center: 1092, height: 0.22, width: 13, assignment: 'ρ(CH₃)', shortLabel: 'ρ(CH₃)', group: 'Алифатика' },
      { center: 530, height: 0.36, width: 14, assignment: 'δ(C–C=O)', shortLabel: 'δ(CCO)', group: 'C=O (кетон)' },
    ],
  },
  {
    id: 'ref-ethanol',
    nameRu: 'Этанол',
    nameEn: 'Ethanol',
    formula: 'C₂H₆O',
    cas: '64-17-5',
    category: 'Растворители и реагенты',
    functionalGroups: ['–OH (спирт)', 'C–O', '–CH₂– / –CH₃'],
    description: 'Алифатический спирт: широкая O–H (3340 см⁻¹), C–H (2974, 2890 см⁻¹) и сильный дублет C–O (1088, 1046 см⁻¹).',
    bands: [
      { center: 3342, height: 0.94, width: 125, lorentzFraction: 0.45, assignment: 'ν(O–H) ассоциированный спирт', shortLabel: 'O-H', group: '–OH' },
      { center: 2974, height: 0.68, width: 18, assignment: 'νₐₛ(CH₃)', shortLabel: 'CH₃', group: 'Алифатика' },
      { center: 2890, height: 0.44, width: 19, assignment: 'ν(CH₂/CH₃)', shortLabel: 'C-H', group: 'Алифатика' },
      { center: 1454, height: 0.34, width: 16, assignment: 'δ(CH₂/CH₃)', shortLabel: 'δ(CH)', group: 'Алифатика' },
      { center: 1380, height: 0.42, width: 15, assignment: 'δ(O–H) + δₛ(CH₃)', shortLabel: 'δ(OH)', group: '–OH' },
      { center: 1088, height: 0.88, width: 16, assignment: 'ν(C–O) первичный спирт', shortLabel: 'C-O', group: 'C–O' },
      { center: 1046, height: 1.24, width: 17, assignment: 'ν(C–O) первичный спирт', shortLabel: 'C-O', group: 'C–O' },
      { center: 880, height: 0.56, width: 15, assignment: 'ν(C–C–O) скелет', shortLabel: 'C-C-O', group: 'C–O' },
    ],
  },
  {
    id: 'ref-dmf',
    nameRu: 'ДМФА (N,N-Диметилформамид)',
    nameEn: 'N,N-Dimethylformamide (DMF)',
    formula: 'C₃H₇NO',
    cas: '68-12-2',
    category: 'Растворители и реагенты',
    functionalGroups: ['–CONR₂ (амид)', '–CH₃'],
    description: 'Полярный апротонный растворитель (часто используется в синтезе фталонитрилов): мощный амидный C=O при 1672 см⁻¹.',
    bands: [
      { center: 2930, height: 0.36, width: 20, assignment: 'ν(C–H) N–CH₃', shortLabel: 'N-CH₃', group: 'Алифатика' },
      { center: 2860, height: 0.28, width: 18, assignment: 'ν(C–H) альдегидный H–C=O', shortLabel: 'O=C-H', group: '–CONH–' },
      { center: 1672, height: 1.32, width: 19, assignment: 'ν(C=O) третичный амид (Амид I)', shortLabel: 'C=O ДМФА', group: '–CONH–' },
      { center: 1498, height: 0.42, width: 14, assignment: 'δ(CH₃–N)', shortLabel: 'δ(NCH₃)', group: 'Алифатика' },
      { center: 1438, height: 0.54, width: 15, assignment: 'δₐₛ(CH₃)', shortLabel: 'δ(CH₃)', group: 'Алифатика' },
      { center: 1388, height: 0.88, width: 14, assignment: 'δ(C–H) + ν(C–N) амид', shortLabel: 'C-N ДМФА', group: '–CONH–' },
      { center: 1256, height: 0.56, width: 14, assignment: 'νₐₛ(C–N–C)', shortLabel: 'C-N-C', group: '–CONH–' },
      { center: 1092, height: 0.82, width: 14, assignment: 'ρ(CH₃–N)', shortLabel: 'ρ(NCH₃)', group: '–CONH–' },
      { center: 658, height: 0.64, width: 14, assignment: 'δ(O=C–N)', shortLabel: 'δ(OCN)', group: '–CONH–' },
    ],
  },
  {
    id: 'ref-dmso',
    nameRu: 'ДМСО (Диметилсульфоксид)',
    nameEn: 'Dimethyl sulfoxide (DMSO)',
    formula: 'C₂H₆OS',
    cas: '67-68-5',
    category: 'Растворители и реагенты',
    functionalGroups: ['S=O', '–CH₃'],
    description: 'Полярный растворитель: доминирующая полоса S=O при 1046 см⁻¹ и полоса ρ(CH₃) при 952 см⁻¹.',
    bands: [
      { center: 2996, height: 0.28, width: 18, assignment: 'νₐₛ(CH₃–S)', shortLabel: 'CH₃', group: 'Алифатика' },
      { center: 2914, height: 0.24, width: 16, assignment: 'νₛ(CH₃–S)', shortLabel: 'CH₃', group: 'Алифатика' },
      { center: 1436, height: 0.44, width: 15, assignment: 'δₐₛ(CH₃)', shortLabel: 'δ(CH₃)', group: 'Алифатика' },
      { center: 1408, height: 0.48, width: 14, assignment: 'δ(CH₃)', shortLabel: 'δ(CH₃)', group: 'Алифатика' },
      { center: 1310, height: 0.34, width: 13, assignment: 'δₛ(CH₃–S)', shortLabel: 'δ(CH₃)', group: 'S=O' },
      { center: 1046, height: 1.32, width: 19, assignment: 'ν(S=O) сульфоксид', shortLabel: 'S=O', group: 'S=O' },
      { center: 952, height: 0.68, width: 15, assignment: 'ρ(CH₃) маятниковые', shortLabel: 'ρ(CH₃)', group: 'S=O' },
      { center: 698, height: 0.46, width: 14, assignment: 'νₐₛ(C–S–C)', shortLabel: 'C-S', group: 'S=O' },
    ],
  },
  {
    id: 'ref-acetonitrile',
    nameRu: 'Ацетонитрил',
    nameEn: 'Acetonitrile',
    formula: 'C₂H₃N',
    cas: '75-05-8',
    category: 'Растворители и реагенты',
    functionalGroups: ['R–C≡N', '–CH₃'],
    description: 'Алифатический нитрил: C≡N при 2254 см⁻¹ (выше на ~22 см⁻¹, чем у ароматических фталонитрилов).',
    bands: [
      { center: 3002, height: 0.32, width: 16, assignment: 'νₐₛ(CH₃)', shortLabel: 'CH₃', group: 'Алифатика' },
      { center: 2944, height: 0.28, width: 14, assignment: 'νₛ(CH₃)', shortLabel: 'CH₃', group: 'Алифатика' },
      { center: 2294, height: 0.32, width: 10, assignment: 'комбинационная полоса δₛ(CH₃)+ν(C–C)', shortLabel: 'комб.', group: 'R–C≡N' },
      { center: 2254, height: 0.92, width: 10, assignment: 'ν(C≡N) алифатический нитрил', shortLabel: 'R-C≡N', group: 'R–C≡N' },
      { center: 1444, height: 0.56, width: 16, assignment: 'δₐₛ(CH₃)', shortLabel: 'δ(CH₃)', group: 'Алифатика' },
      { center: 1376, height: 0.62, width: 13, assignment: 'δₛ(CH₃)', shortLabel: 'δ(CH₃)', group: 'Алифатика' },
      { center: 1038, height: 0.48, width: 15, assignment: 'ρ(CH₃)', shortLabel: 'ρ(CH₃)', group: 'Алифатика' },
      { center: 918, height: 0.42, width: 12, assignment: 'ν(C–C) скелет', shortLabel: 'C-C', group: 'R–C≡N' },
    ],
  },
  {
    id: 'ref-chloroform',
    nameRu: 'Хлороформ',
    nameEn: 'Chloroform',
    formula: 'CHCl₃',
    cas: '67-66-3',
    category: 'Растворители и реагенты',
    functionalGroups: ['C–Cl'],
    description: 'Хлорированный растворитель: резкий C–H при 3019 см⁻¹, δ(C–H) при 1216 см⁻¹ и сверхмощный C–Cl при 758 см⁻¹.',
    bands: [
      { center: 3019, height: 0.44, width: 14, assignment: 'ν(C–H) CHCl₃', shortLabel: 'C-H', group: 'C–Cl' },
      { center: 1216, height: 0.88, width: 14, assignment: 'δ(C–H) деформационное', shortLabel: 'δ(CH)', group: 'C–Cl' },
      { center: 758, height: 1.34, width: 19, assignment: 'νₐₛ(C–Cl₃) хлороформ', shortLabel: 'C-Cl', group: 'C–Cl' },
      { center: 669, height: 0.66, width: 14, assignment: 'νₛ(C–Cl₃)', shortLabel: 'C-Cl', group: 'C–Cl' },
    ],
  },
];

/**
 * Загружает пользовательские эталоны, сохранённые локально.
 */
export function loadCustomCompounds(): ReferenceCompound[] {
  try {
    const raw = localStorage.getItem(CUSTOM_LIBRARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ReferenceCompound =>
        Boolean(item && typeof item.id === 'string' && typeof item.nameRu === 'string' && Array.isArray(item.bands))
    );
  } catch {
    return [];
  }
}

export function saveCustomCompounds(compounds: ReferenceCompound[]): void {
  try {
    localStorage.setItem(CUSTOM_LIBRARY_STORAGE_KEY, JSON.stringify(compounds));
  } catch {
    // Игнорируем ограничения квоты localStorage
  }
}

/**
 * Синтезирует эталонный ИК-спектр поглощения (4000–450 см⁻¹) из таблицы полос соединения.
 */
export function synthesizeCompoundXY(
  compound: ReferenceCompound,
  xStart = 450,
  xEnd = 4000,
  nPoints = 1776
): { x: Float64Array; y: Float64Array } {
  const x = new Float64Array(nPoints);
  const y = new Float64Array(nPoints);
  const step = (xEnd - xStart) / (nPoints - 1);

  for (let i = 0; i < nPoints; i++) {
    const wn = xStart + i * step;
    x[i] = wn;
    let val = 0.01;
    for (const b of compound.bands) {
      const dx = (wn - b.center) / Math.max(4, b.width);
      if (Math.abs(dx) > 12) continue;
      const g = Math.exp(-0.693147 * dx * dx);
      const l = 1 / (1 + dx * dx);
      const lf = b.lorentzFraction ?? 0.38;
      val += b.height * (lf * l + (1 - lf) * g);
    }
    y[i] = val;
  }

  return { x, y };
}

/**
 * Превращает эталонное соединение из базы в готовый объект Spectrum для загрузки на рабочий график.
 */
export function createSpectrumFromCompound(
  compound: ReferenceCompound,
  colorIndex = 0
): Spectrum {
  const { x, y } = synthesizeCompoundXY(compound);
  const peaks = compound.bands
    .map((b) => {
      const idx = Math.max(0, Math.min(x.length - 1, Math.round(((b.center - x[0]) / (x[x.length - 1] - x[0])) * (x.length - 1))));
      return {
        index: idx,
        wavenumber: b.center,
        intensity: y[idx],
        prominence: b.height,
        assignment: b.assignment,
        shortAssignment: b.shortLabel,
        groupLabel: b.group,
        expectedCenter: b.center,
        deltaCm: 0,
      };
    })
    .sort((a, b) => b.wavenumber - a.wavenumber);

  return {
    id: `lib-${compound.id}-${Date.now()}`,
    name: `${compound.nameRu} (эталон)`,
    fileName: `${compound.nameEn.replace(/[^a-zA-Z0-9_-]+/g, '_')}.ref`,
    sourceFormat: 'demo',
    color: SCIENTIFIC_PALETTE[colorIndex % SCIENTIFIC_PALETTE.length],
    visible: true,
    selected: false,
    x,
    y,
    yUnit: 'Abs',
    original: { x: x.slice(), y: y.slice(), yUnit: 'Abs' },
    history: [],
    metadata: {
      'Источник': compound.isCustom ? 'Пользовательская база Pistachio-IR' : 'Встроенная база Pistachio-IR',
      'Соединение': `${compound.nameRu} (${compound.nameEn})`,
      'Формула': compound.formula,
      ...(compound.cas ? { 'CAS': compound.cas } : {}),
      'Группы': compound.functionalGroups.join(', '),
      'Диапазон': '4000–450 см⁻¹',
    },
    peaks,
    integrals: [],
  };
}
