import type { Doctor, Hospital, HospitalTreatment } from '../types/hms';
import {
  buildHospitalTreatmentOptions,
  formatCurrency,
  formatTreatmentPriceRange,
  getTreatmentPriceRange,
  matchesTreatmentQuery,
  type PriceRange,
} from './hmsLogic';

export const DEFAULT_QUICK_TREATMENTS = [
  'Hernia',
  'Gallstone',
  'Piles',
  'Fissure',
  'Fistula',
  'Appendicitis',
  'Uterine Fibroid',
] as const;

const TREATMENT_SYNONYM_GROUPS: string[][] = [
  ['appendicitis', 'appendix', 'appendectomy'],
  ['gallstone', 'gallstones', 'gall bladder', 'gallbladder', 'cholecystectomy'],
  ['piles', 'hemorrhoid', 'hemorrhoids', 'haemorrhoid', 'haemorrhoids'],
  ['uterine fibroid', 'uterine fibroids', 'fibroid', 'fibroids'],
  ['kidney stone', 'kidney stones', 'renal stone', 'renal calculi'],
  ['fissure', 'anal fissure'],
  ['fistula', 'anal fistula'],
];

export type BudgetFitType =
  | 'none'
  | 'fits_range'
  | 'under_budget'
  | 'over_budget'
  | 'lowest_fallback';

export interface BudgetFitEvaluation {
  matches: boolean;
  fitType: BudgetFitType;
  label: string;
}

export interface SalesDirectoryTreatmentMatch {
  treatment: HospitalTreatment;
  priceRange: PriceRange | null;
  formattedPriceRange: string;
  bookingValue: string;
  matchesBudget: boolean;
  budgetFitType: BudgetFitType;
  budgetFitLabel: string;
}

export interface SalesDirectoryHospitalResult {
  hospital: Hospital;
  areaLabel: string;
  doctors: Doctor[];
  allTreatments: SalesDirectoryTreatmentMatch[];
  matchedTreatments: SalesDirectoryTreatmentMatch[];
  isTreatmentSearchActive: boolean;
  isBudgetFallback: boolean;
}

export interface SalesDirectoryQueryResult {
  hospitals: SalesDirectoryHospitalResult[];
  isBudgetFallback: boolean;
  lowestMinCost: number | null;
}

export interface TreatmentAutocompleteOption {
  name: string;
  hospitalCount: number;
}

function normalizeText(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function cleanAddressSegment(segment: string): string {
  return segment
    .replace(/\b\d{6}\b/g, '')
    .replace(/[-–—]+\s*$/g, '')
    .replace(/^\s*[-–—]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const IGNORED_TAIL_SEGMENTS = new Set([
  'india',
  'karnataka',
  'maharashtra',
  'tamil nadu',
  'telangana',
  'kerala',
  'delhi',
  'gujarat',
  'west bengal',
]);

/**
 * Strips non-numeric characters (commas, spaces, currency symbols) so inputs
 * like "60000" and "60,000" parse cleanly into the numeric budget 60000.
 */
export function parseManualBudget(rawValue: string): number | null {
  const digitsOnly = String(rawValue || '').replace(/[^\d]/g, '');
  if (!digitsOnly) return null;
  const parsed = Number.parseInt(digitsOnly, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

/**
 * Range-based price matching against a manually entered patient budget:
 * - Includes any procedure where min_cost <= enteredBudget
 * - Excludes procedures where min_cost > enteredBudget (or price is missing)
 * - Labels "Under ₹X budget" when enteredBudget > max_cost
 * - Labels "Fits ₹X budget" when min_cost <= enteredBudget <= max_cost
 */
export function evaluateManualBudgetFit(
  range: PriceRange | null,
  enteredBudget: number | null
): BudgetFitEvaluation {
  if (enteredBudget === null || !Number.isFinite(enteredBudget) || enteredBudget <= 0) {
    return {
      matches: true,
      fitType: 'none',
      label: '',
    };
  }

  if (!range || range.min <= 0) {
    return {
      matches: false,
      fitType: 'over_budget',
      label: '',
    };
  }

  if (range.min > enteredBudget) {
    return {
      matches: false,
      fitType: 'over_budget',
      label: '',
    };
  }

  const formattedBudget = formatCurrency(enteredBudget);
  if (enteredBudget > range.max) {
    return {
      matches: true,
      fitType: 'under_budget',
      label: `Under ${formattedBudget} budget`,
    };
  }

  return {
    matches: true,
    fitType: 'fits_range',
    label: `Fits ${formattedBudget} budget`,
  };
}

/**
 * Extracts a clean, concise Area badge & dropdown label for a hospital
 * (e.g., "Vijayanagar, Bengaluru" or "Basavanagudi, Bengaluru") without
 * requiring any changes to the database schema.
 */
export function extractSalesHospitalArea(hospital: Hospital): string {
  const area = String(hospital.area || '').trim();
  const city = String(hospital.city || '').trim();
  if (area && city) {
    return `${area}, ${city}`;
  }
  if (area) return area;

  const addr = String(hospital.address || '').trim();
  if (addr) {
    const cleanedParts = addr
      .split(',')
      .map((part) => cleanAddressSegment(part))
      .filter((part) => part.length > 0 && !IGNORED_TAIL_SEGMENTS.has(part.toLowerCase()));

    if (cleanedParts.length >= 2) {
      return cleanedParts.slice(-2).join(', ');
    }
    if (cleanedParts.length === 1) {
      return cleanedParts[0];
    }
  }

  return city;
}

/**
 * Checks if a treatment name matches the user's live-call treatment query,
 * handling exact/partial text, singular/plural forms, and common clinical synonyms.
 */
export function matchesSalesTreatmentQuery(
  candidateName: string,
  query: string
): boolean {
  const cleanQuery = normalizeText(query);
  if (!cleanQuery) return true;
  const cleanCandidate = normalizeText(candidateName);
  if (!cleanCandidate) return false;

  if (matchesTreatmentQuery(candidateName, query)) {
    return true;
  }

  for (const group of TREATMENT_SYNONYM_GROUPS) {
    const queryInGroup = group.some(
      (term) => term === cleanQuery || term.includes(cleanQuery) || cleanQuery.includes(term)
    );
    if (!queryInGroup) continue;
    const candidateInGroup = group.some(
      (term) =>
        term === cleanCandidate ||
        cleanCandidate.includes(term) ||
        term.includes(cleanCandidate)
    );
    if (candidateInGroup) {
      return true;
    }
  }

  return false;
}

/**
 * Dynamically extracts sorted unique area options and detects if all hospitals share one city.
 */
export function getDynamicHospitalAreas(hospitals: Hospital[]): {
  areas: string[];
  commonCity: string;
} {
  const areaMap = new Map<string, string>();
  const cities = new Set<string>();

  for (const hospital of hospitals) {
    const label = extractSalesHospitalArea(hospital);
    if (!label) continue;
    const key = label.toLowerCase();
    if (!areaMap.has(key)) {
      areaMap.set(key, label);
    }

    const explicitCity = String(hospital.city || '').trim();
    if (explicitCity) {
      cities.add(explicitCity);
    } else if (label.includes(',')) {
      const lastPart = label.split(',').pop()?.trim();
      if (lastPart) cities.add(lastPart);
    }
  }

  const areas = Array.from(areaMap.values()).sort((a, b) => a.localeCompare(b));
  const commonCity = cities.size === 1 ? Array.from(cities)[0] : '';
  return { areas, commonCity };
}

/**
 * Builds autocomplete treatment options from all partner hospitals' treatments.
 */
export function getDirectoryTreatmentOptions(
  hospitals: Hospital[]
): TreatmentAutocompleteOption[] {
  const counts = new Map<string, { name: string; hospitalIds: Set<string> }>();

  for (const hospital of hospitals) {
    for (const treatment of hospital.treatments || []) {
      const cleanName = String(treatment?.name || '').trim();
      if (!cleanName) continue;
      const key = cleanName.toLowerCase();
      const existing = counts.get(key);
      if (existing) {
        existing.hospitalIds.add(hospital.id);
      } else {
        counts.set(key, { name: cleanName, hospitalIds: new Set([hospital.id]) });
      }
    }
  }

  return Array.from(counts.values())
    .map((entry) => ({
      name: entry.name,
      hospitalCount: entry.hospitalIds.size,
    }))
    .sort((a, b) => {
      if (b.hospitalCount !== a.hospitalCount) {
        return b.hospitalCount - a.hospitalCount;
      }
      return a.name.localeCompare(b.name);
    });
}

/**
 * Builds the quick-filter chips list below the treatment search input.
 * Prioritizes core live-call procedures (Hernia, Gallstone, Piles, Fissure, Fistula, etc.)
 * and blends in top configured treatments from partner hospitals.
 */
export function getQuickFilterTreatmentChips(hospitals: Hospital[]): string[] {
  const allOptions = getDirectoryTreatmentOptions(hospitals);
  const chips: string[] = [...DEFAULT_QUICK_TREATMENTS];

  for (const option of allOptions) {
    if (chips.length >= 9) break;
    const alreadyCovered = chips.some((chip) => matchesSalesTreatmentQuery(option.name, chip));
    if (!alreadyCovered) {
      chips.push(option.name);
    }
  }

  return chips;
}

/**
 * Filters hospitals by ANY combination of Treatment, Area, and manual Patient Budget in real time,
 * enforcing strict treatment isolation when a treatment search is active.
 *
 * Smart Lowest Available Option Fallback:
 * When a manual budget is entered and ZERO procedures matching the active Treatment + Area
 * fit within that budget (min_cost <= entered_budget), automatically sorts matching priced
 * options by lowest min_cost ascending and displays the cheapest available hospital/procedure(s).
 */
export function filterSalesDirectoryHospitals(
  hospitals: Hospital[],
  doctors: Doctor[],
  filters: {
    treatmentQuery: string;
    selectedArea: string;
    patientBudget: number | null;
  }
): SalesDirectoryQueryResult {
  const cleanTreatmentQuery = String(filters.treatmentQuery || '').trim();
  const isTreatmentSearchActive = cleanTreatmentQuery.length > 0;
  const cleanArea = normalizeText(filters.selectedArea);
  const isAreaFilterActive = Boolean(cleanArea && cleanArea !== 'all');
  const patientBudget =
    typeof filters.patientBudget === 'number' &&
    Number.isFinite(filters.patientBudget) &&
    filters.patientBudget > 0
      ? filters.patientBudget
      : null;
  const isBudgetFilterActive = patientBudget !== null;

  interface CandidateHospital {
    hospital: Hospital;
    areaLabel: string;
    doctors: Doctor[];
    allTreatments: SalesDirectoryTreatmentMatch[];
    candidateTreatments: SalesDirectoryTreatmentMatch[];
  }

  // Step 1: Filter by active Area and Treatment query first (independent of budget)
  const candidates: CandidateHospital[] = [];

  for (const hospital of hospitals) {
    const areaLabel = extractSalesHospitalArea(hospital);

    if (isAreaFilterActive) {
      const areaCandidates = [
        areaLabel,
        hospital.area || '',
        hospital.city || '',
        hospital.address || '',
      ]
        .map((v) => normalizeText(v))
        .filter(Boolean);

      const areaMatched = areaCandidates.some(
        (candidate) => candidate === cleanArea || candidate.includes(cleanArea)
      );
      if (!areaMatched) continue;
    }

    const rawTreatments = Array.isArray(hospital.treatments) ? hospital.treatments : [];
    const bookingOptions = buildHospitalTreatmentOptions(rawTreatments, hospital.id);
    const bookingValueById = new Map<string, string>();
    for (const opt of bookingOptions) {
      if (opt.treatmentId) {
        bookingValueById.set(opt.treatmentId, opt.value);
      }
    }

    const allTreatments: SalesDirectoryTreatmentMatch[] = rawTreatments
      .filter((t) => Boolean(t && String(t.name || '').trim()))
      .map((t) => {
        const priceRange = getTreatmentPriceRange(t);
        const budgetEval = evaluateManualBudgetFit(priceRange, patientBudget);
        return {
          treatment: t,
          priceRange,
          formattedPriceRange: formatTreatmentPriceRange(priceRange),
          bookingValue: bookingValueById.get(t.id) || t.name.trim(),
          matchesBudget: budgetEval.matches,
          budgetFitType: budgetEval.fitType,
          budgetFitLabel: budgetEval.label,
        };
      });

    const candidateTreatments = isTreatmentSearchActive
      ? allTreatments.filter((item) =>
          matchesSalesTreatmentQuery(item.treatment.name, cleanTreatmentQuery)
        )
      : allTreatments;

    if (isTreatmentSearchActive && candidateTreatments.length === 0) {
      continue;
    }

    const hospDoctors = doctors.filter((d) => d.hospitalId === hospital.id);
    candidates.push({
      hospital,
      areaLabel,
      doctors: hospDoctors,
      allTreatments,
      candidateTreatments,
    });
  }

  // Step 2: Normal budget matching (when no budget or >= 1 procedure fits min_cost <= enteredBudget)
  const normalResults: SalesDirectoryHospitalResult[] = [];
  for (const candidate of candidates) {
    if (isTreatmentSearchActive) {
      const matchedTreatments = candidate.candidateTreatments.filter(
        (item) => item.matchesBudget
      );
      if (matchedTreatments.length === 0) continue;

      normalResults.push({
        hospital: candidate.hospital,
        areaLabel: candidate.areaLabel,
        doctors: candidate.doctors,
        allTreatments: candidate.allTreatments,
        matchedTreatments,
        isTreatmentSearchActive: true,
        isBudgetFallback: false,
      });
    } else {
      if (isBudgetFilterActive) {
        const hasAnyWithinBudget = candidate.candidateTreatments.some(
          (item) => item.matchesBudget
        );
        if (!hasAnyWithinBudget) continue;
      }

      normalResults.push({
        hospital: candidate.hospital,
        areaLabel: candidate.areaLabel,
        doctors: candidate.doctors,
        allTreatments: candidate.allTreatments,
        matchedTreatments: [],
        isTreatmentSearchActive: false,
        isBudgetFallback: false,
      });
    }
  }

  if (!isBudgetFilterActive || normalResults.length > 0) {
    return {
      hospitals: normalResults,
      isBudgetFallback: false,
      lowestMinCost: null,
    };
  }

  // Step 3: Zero procedures fit enteredBudget -> Smart "Lowest Available Option" fallback
  const pricedHospitalEntries: Array<{
    candidate: CandidateHospital;
    pricedTreatments: SalesDirectoryTreatmentMatch[];
    hospitalMinCost: number;
  }> = [];

  for (const candidate of candidates) {
    const pricedTreatments = candidate.candidateTreatments
      .filter((item) => item.priceRange !== null && item.priceRange.min > 0)
      .sort((a, b) => (a.priceRange!.min || 0) - (b.priceRange!.min || 0));

    if (pricedTreatments.length === 0) continue;

    pricedHospitalEntries.push({
      candidate,
      pricedTreatments,
      hospitalMinCost: pricedTreatments[0].priceRange!.min,
    });
  }

  if (pricedHospitalEntries.length === 0) {
    return {
      hospitals: [],
      isBudgetFallback: false,
      lowestMinCost: null,
    };
  }

  // Sort matching hospitals by lowest min_cost ascending
  pricedHospitalEntries.sort((a, b) => {
    if (a.hospitalMinCost !== b.hospitalMinCost) {
      return a.hospitalMinCost - b.hospitalMinCost;
    }
    return a.candidate.hospital.name.localeCompare(b.candidate.hospital.name);
  });

  const lowestMinCost = pricedHospitalEntries[0].hospitalMinCost;

  // Keep the lowest-priced available hospital(s) tied at lowestMinCost
  const lowestEntries = pricedHospitalEntries.filter(
    (entry) => entry.hospitalMinCost === lowestMinCost
  );

  const fallbackResults: SalesDirectoryHospitalResult[] = lowestEntries.map((entry) => {
    const lowestTreatments = entry.pricedTreatments
      .filter((item) => item.priceRange!.min === lowestMinCost)
      .map((item) => ({
        ...item,
        matchesBudget: true,
        budgetFitType: 'lowest_fallback' as const,
        budgetFitLabel: `Lowest Available Option • Starts at ${formatCurrency(item.priceRange!.min)}`,
      }));

    const lowestIds = new Set(lowestTreatments.map((t) => t.treatment.id));
    const updatedAllTreatments = entry.candidate.allTreatments.map((item) => {
      if (!lowestIds.has(item.treatment.id)) return item;
      return {
        ...item,
        matchesBudget: true,
        budgetFitType: 'lowest_fallback' as const,
        budgetFitLabel: `Lowest Available Option • Starts at ${formatCurrency(item.priceRange!.min)}`,
      };
    });

    return {
      hospital: entry.candidate.hospital,
      areaLabel: entry.candidate.areaLabel,
      doctors: entry.candidate.doctors,
      allTreatments: updatedAllTreatments,
      matchedTreatments: isTreatmentSearchActive ? lowestTreatments : [],
      isTreatmentSearchActive,
      isBudgetFallback: true,
    };
  });

  return {
    hospitals: fallbackResults,
    isBudgetFallback: true,
    lowestMinCost,
  };
}

/**
 * Picks the best default doctor when booking directly from the Hospital Card footer CTA.
 */
export function resolveDefaultHospitalBookingDoctor(
  hospDoctors: Doctor[],
  matchedTreatment?: HospitalTreatment | null
): Doctor | null {
  if (hospDoctors.length === 0) return null;

  const targetDept = normalizeText(matchedTreatment?.department);
  if (targetDept) {
    const deptDoctor = hospDoctors.find(
      (d) =>
        normalizeText(d.department) === targetDept &&
        d.availabilityStatus !== 'On Leave'
    );
    if (deptDoctor) return deptDoctor;

    const anyDeptDoctor = hospDoctors.find((d) => normalizeText(d.department) === targetDept);
    if (anyDeptDoctor) return anyDeptDoctor;
  }

  const availableDoctor = hospDoctors.find((d) => d.availabilityStatus !== 'On Leave');
  return availableDoctor || hospDoctors[0];
}
