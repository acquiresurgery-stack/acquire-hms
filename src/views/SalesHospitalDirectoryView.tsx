import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react';
import type { Doctor, Hospital } from '../types/hms';
import { formatCurrency } from '../utils/hmsLogic';
import {
  buildSafeTelHref,
  formatOperatingHoursSummary,
  getHospitalLiveOpenStatus,
  isSafeExternalHttpUrl,
  isSafeHospitalImageUrl,
} from '../utils/hospitalProfileLogic';
import {
  filterSalesDirectoryHospitals,
  getDirectoryTreatmentOptions,
  getDynamicHospitalAreas,
  getQuickFilterTreatmentChips,
  matchesSalesTreatmentQuery,
  parseManualBudget,
  resolveDefaultHospitalBookingDoctor,
} from '../utils/salesDirectoryLogic';

export interface DirectoryBookingPrefill {
  hospitalId: string;
  doctorName: string;
  department: string;
  chiefComplaint?: string;
  patientMobile?: string;
}

interface SalesHospitalDirectoryViewProps {
  role: 'admin' | 'sales' | 'front_desk';
  hospitals: Hospital[];
  doctors: Doctor[];
  onBookAppointment?: (prefill: DirectoryBookingPrefill) => void;
  onManageHospitalTreatments?: (hospital: Hospital) => void;
  onEditDoctor?: (doctor: Doctor) => void;
  onNotify: (type: 'success' | 'error', title: string, message?: string) => void;
}

export const SalesHospitalDirectoryView: React.FC<SalesHospitalDirectoryViewProps> = ({
  role,
  hospitals,
  doctors,
  onBookAppointment,
  onManageHospitalTreatments,
  onEditDoctor,
}) => {
  const [treatmentInput, setTreatmentInput] = useState('');
  const [selectedTreatmentTag, setSelectedTreatmentTag] = useState('');
  const [selectedArea, setSelectedArea] = useState('all');
  const [budgetInput, setBudgetInput] = useState('');
  const [autocompleteOpen, setAutocompleteOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [brokenLogoIds, setBrokenLogoIds] = useState<Record<string, boolean>>({});

  const treatmentBoxRef = useRef<HTMLDivElement>(null);
  const treatmentInputRef = useRef<HTMLInputElement>(null);
  const budgetInputRef = useRef<HTMLInputElement>(null);

  // Active treatment search query: uses locked chip if selected, or live typed text
  const activeTreatmentQuery = (selectedTreatmentTag || treatmentInput).trim();
  const parsedBudget = useMemo(() => parseManualBudget(budgetInput), [budgetInput]);

  const { areas, commonCity } = useMemo(
    () => getDynamicHospitalAreas(hospitals),
    [hospitals]
  );

  const treatmentCatalog = useMemo(
    () => getDirectoryTreatmentOptions(hospitals),
    [hospitals]
  );

  const quickChips = useMemo(
    () => getQuickFilterTreatmentChips(hospitals),
    [hospitals]
  );

  const autocompleteSuggestions = useMemo(() => {
    const query = treatmentInput.trim();
    const catalogMap = new Map<string, { name: string; hospitalCount: number }>();

    for (const item of treatmentCatalog) {
      catalogMap.set(item.name.toLowerCase(), item);
    }

    // Ensure quick-chip treatments also appear in autocomplete suggestions
    for (const chip of quickChips) {
      const covered = Array.from(catalogMap.values()).some((existing) =>
        matchesSalesTreatmentQuery(existing.name, chip)
      );
      if (!covered) {
        catalogMap.set(chip.toLowerCase(), { name: chip, hospitalCount: 0 });
      }
    }

    const allSuggestions = Array.from(catalogMap.values());
    if (!query) {
      return allSuggestions.slice(0, 10);
    }

    return allSuggestions
      .filter((item) => matchesSalesTreatmentQuery(item.name, query))
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(query.toLowerCase()) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(query.toLowerCase()) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        if (b.hospitalCount !== a.hospitalCount) return b.hospitalCount - a.hospitalCount;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 10);
  }, [treatmentCatalog, quickChips, treatmentInput]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [treatmentInput, autocompleteOpen]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        treatmentBoxRef.current &&
        !treatmentBoxRef.current.contains(event.target as Node)
      ) {
        setAutocompleteOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const queryResult = useMemo(
    () =>
      filterSalesDirectoryHospitals(hospitals, doctors, {
        treatmentQuery: activeTreatmentQuery,
        selectedArea,
        patientBudget: parsedBudget,
      }),
    [hospitals, doctors, activeTreatmentQuery, selectedArea, parsedBudget]
  );

  const filteredResults = queryResult.hospitals;
  const isBudgetFallback = queryResult.isBudgetFallback;
  const lowestMinCost = queryResult.lowestMinCost;

  const fallbackTreatmentPhrase = useMemo(() => {
    if (!activeTreatmentQuery) return 'surgery';
    return /surgery$/i.test(activeTreatmentQuery)
      ? activeTreatmentQuery
      : `${activeTreatmentQuery} surgery`;
  }, [activeTreatmentQuery]);

  const hasAnyActiveFilter = Boolean(
    activeTreatmentQuery || selectedArea !== 'all' || parsedBudget !== null
  );

  const selectTreatment = (name: string) => {
    const clean = name.trim();
    if (!clean) {
      setSelectedTreatmentTag('');
      setTreatmentInput('');
      setAutocompleteOpen(false);
      return;
    }
    setSelectedTreatmentTag(clean);
    setTreatmentInput('');
    setAutocompleteOpen(false);
  };

  const clearTreatment = () => {
    setSelectedTreatmentTag('');
    setTreatmentInput('');
    setAutocompleteOpen(false);
    treatmentInputRef.current?.focus();
  };

  const clearBudget = () => {
    setBudgetInput('');
    budgetInputRef.current?.focus();
  };

  const resetAllFilters = () => {
    setSelectedTreatmentTag('');
    setTreatmentInput('');
    setSelectedArea('all');
    setBudgetInput('');
    setAutocompleteOpen(false);
  };

  const handleTreatmentKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !treatmentInput && selectedTreatmentTag) {
      e.preventDefault();
      setSelectedTreatmentTag('');
      setAutocompleteOpen(true);
      return;
    }

    if (e.key === 'Escape') {
      setAutocompleteOpen(false);
      return;
    }

    if (!autocompleteOpen || autocompleteSuggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % autocompleteSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex(
        (prev) =>
          (prev - 1 + autocompleteSuggestions.length) % autocompleteSuggestions.length
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const picked = autocompleteSuggestions[highlightedIndex];
      if (picked) {
        selectTreatment(picked.name);
      } else if (treatmentInput.trim()) {
        selectTreatment(treatmentInput.trim());
      }
    }
  };

  const allAreasLabel = commonCity ? `All Areas (${commonCity})` : 'All Areas';

  return (
    <div className="space-y-5">
      {/* Multi-Criteria Live-Call Search Card */}
      <section
        aria-label="Hospital and Doctor Directory filters"
        className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="font-display text-lg sm:text-[20px] font-bold text-slate-900 tracking-tight leading-snug">
              Hospital &amp; Doctor Directory
            </h2>
            <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5">
              Search partner hospitals instantly by treatment, area, and cost range for patients on live calls
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
              Showing <strong className="text-slate-900">{filteredResults.length}</strong> of{' '}
              {hospitals.length} {hospitals.length === 1 ? 'hospital' : 'hospitals'}
            </span>
            {hasAnyActiveFilter && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-[#1A66FF] hover:bg-blue-50/70 border border-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Three Side-by-Side Filters */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mt-4">
          {/* 1. Treatment / Procedure Search with Autocomplete */}
          <div ref={treatmentBoxRef} className="relative">
            <div
              onClick={() => treatmentInputRef.current?.focus()}
              className={`h-11 px-3 rounded-xl border bg-white flex items-center gap-2 transition-all cursor-text ${
                autocompleteOpen || activeTreatmentQuery
                  ? 'border-[#1A66FF] ring-2 ring-[#1A66FF]/15'
                  : 'border-slate-200/95 hover:border-slate-300'
              }`}
            >
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-xs sm:text-[13px] text-slate-500 whitespace-nowrap shrink-0 select-none">
                Treatment:
              </span>

              {selectedTreatmentTag && (
                <span className="inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200/80 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 max-w-[160px]">
                  <span className="truncate">{selectedTreatmentTag}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      clearTreatment();
                    }}
                    aria-label={`Remove ${selectedTreatmentTag} filter`}
                    className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}

              <input
                ref={treatmentInputRef}
                type="text"
                value={treatmentInput}
                onFocus={() => setAutocompleteOpen(true)}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  if (selectedTreatmentTag) {
                    setSelectedTreatmentTag('');
                  }
                  setTreatmentInput(nextVal);
                  setAutocompleteOpen(true);
                }}
                onKeyDown={handleTreatmentKeyDown}
                placeholder={
                  selectedTreatmentTag ? '' : 'Hernia, Gallstone, Piles...'
                }
                aria-label="Search by treatment or procedure"
                aria-expanded={autocompleteOpen}
                aria-autocomplete="list"
                className="flex-1 min-w-[40px] bg-transparent text-xs sm:text-[13px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />

              {activeTreatmentQuery && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    clearTreatment();
                  }}
                  aria-label="Clear treatment search"
                  className="w-5 h-5 rounded-full bg-slate-400/80 hover:bg-slate-500 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Autocomplete Dropdown */}
            {autocompleteOpen && autocompleteSuggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Treatment suggestions"
                className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 max-h-64 overflow-y-auto"
              >
                {autocompleteSuggestions.map((option, index) => {
                  const isSelected =
                    Boolean(activeTreatmentQuery) &&
                    matchesSalesTreatmentQuery(option.name, activeTreatmentQuery) &&
                    option.name.toLowerCase() === activeTreatmentQuery.toLowerCase();
                  const isHighlighted = index === highlightedIndex;
                  return (
                    <button
                      key={option.name}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectTreatment(option.name);
                      }}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-xs sm:text-[13px] transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-[#EFF5FF] text-[#1A66FF]'
                          : 'text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span className="font-medium truncate">{option.name}</span>
                      <span
                        className={`text-[11px] tabular-nums whitespace-nowrap shrink-0 ${
                          option.hospitalCount > 0 ? 'text-slate-500' : 'text-slate-400'
                        }`}
                      >
                        {option.hospitalCount}{' '}
                        {option.hospitalCount === 1 ? 'hospital' : 'hospitals'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Area / Location Dropdown */}
          <div className="relative h-11 rounded-xl border border-slate-200/95 hover:border-slate-300 focus-within:border-[#1A66FF] focus-within:ring-2 focus-within:ring-[#1A66FF]/15 bg-white flex items-center px-3.5 transition-all">
            <span className="text-xs sm:text-[13px] text-slate-500 whitespace-nowrap shrink-0 mr-1.5 pointer-events-none select-none">
              Area:
            </span>
            <select
              value={selectedArea}
              onChange={(e) => setSelectedArea(e.target.value)}
              aria-label="Filter hospitals by area"
              className="appearance-none flex-1 min-w-0 h-full bg-transparent text-xs sm:text-[13px] font-medium text-slate-900 pr-6 focus:outline-none cursor-pointer truncate"
            >
              <option value="all">{allAreasLabel}</option>
              {areas.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
          </div>

          {/* 3. Manual Patient Budget (₹) Numeric Input */}
          <div
            onClick={() => budgetInputRef.current?.focus()}
            className={`relative h-11 rounded-xl border bg-white flex items-center gap-2 px-3.5 transition-all cursor-text ${
              parsedBudget !== null
                ? 'border-[#1A66FF] ring-2 ring-[#1A66FF]/15'
                : 'border-slate-200/95 hover:border-slate-300 focus-within:border-[#1A66FF] focus-within:ring-2 focus-within:ring-[#1A66FF]/15'
            }`}
          >
            <label
              htmlFor="directory-patient-budget"
              className="text-xs sm:text-[13px] text-slate-500 whitespace-nowrap shrink-0 select-none cursor-text"
            >
              Patient Budget (₹):
            </label>
            <input
              ref={budgetInputRef}
              id="directory-patient-budget"
              type="text"
              inputMode="numeric"
              value={budgetInput}
              onChange={(e) => {
                const digitsOnly = e.target.value.replace(/[^\d]/g, '');
                setBudgetInput(digitsOnly);
              }}
              placeholder="e.g. 60000"
              aria-label="Patient Budget in rupees"
              className="flex-1 min-w-0 h-full bg-transparent text-xs sm:text-[13px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none tabular-nums"
            />
            {budgetInput && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  clearBudget();
                }}
                aria-label="Clear patient budget"
                className="w-5 h-5 rounded-full bg-slate-400/80 hover:bg-slate-500 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Quick-Filter Treatment Chips */}
        <div
          className="flex flex-wrap items-center gap-2 mt-3.5"
          role="group"
          aria-label="Quick treatment filters"
        >
          {quickChips.map((chip) => {
            const isActive =
              Boolean(activeTreatmentQuery) &&
              matchesSalesTreatmentQuery(chip, activeTreatmentQuery);
            return (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  if (isActive) {
                    clearTreatment();
                  } else {
                    selectTreatment(chip);
                  }
                }}
                aria-pressed={isActive}
                className={`px-3 py-1.5 rounded-full text-xs transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                  isActive
                    ? 'bg-[#EFF5FF] border-[#93C5FD] text-[#1A66FF] font-semibold shadow-[0_1px_2px_rgba(26,102,255,0.08)]'
                    : 'bg-white border-slate-200/95 text-slate-700 font-medium hover:border-blue-300 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {isActive ? `${chip} (Active)` : chip}
              </button>
            );
          })}
        </div>
      </section>

      {/* Smart Lowest Available Option Fallback Notice Banner */}
      {isBudgetFallback && parsedBudget !== null && lowestMinCost !== null && (
        <div
          role="status"
          data-testid="budget-fallback-banner"
          className="bg-amber-50/95 border border-amber-200/95 rounded-2xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(180,83,9,0.06)]"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs sm:text-[13px] font-medium text-amber-950 leading-relaxed">
              We don&rsquo;t have any{' '}
              <strong className="font-semibold">{fallbackTreatmentPhrase}</strong> options under{' '}
              <strong className="font-semibold tabular-nums">
                {formatCurrency(parsedBudget)}
              </strong>
              . Showing our lowest available starting cost (
              <strong className="font-semibold tabular-nums">
                {formatCurrency(lowestMinCost)}
              </strong>
              ) below:
            </p>
          </div>
          <button
            type="button"
            onClick={clearBudget}
            className="px-3.5 h-9 rounded-lg bg-white border border-amber-300 hover:bg-amber-100/70 text-amber-900 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            Clear Budget Filter
          </button>
        </div>
      )}

      {/* Hospital Cards Grid */}
      {filteredResults.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] px-6 py-14 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#EFF5FF] text-[#1A66FF] flex items-center justify-center mx-auto mb-3.5">
            <Building2 className="w-6 h-6" />
          </div>
          <h3 className="font-display text-base font-bold text-slate-900">
            No matching partner hospitals found
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto mt-1.5 leading-relaxed">
            {activeTreatmentQuery && parsedBudget !== null
              ? `No partner hospital offers "${activeTreatmentQuery}" within a ${formatCurrency(parsedBudget)} budget${selectedArea !== 'all' ? ` in ${selectedArea}` : ''}.`
              : activeTreatmentQuery
                ? `No partner hospital currently lists "${activeTreatmentQuery}"${selectedArea !== 'all' ? ` in ${selectedArea}` : ''}.`
                : parsedBudget !== null
                  ? `No partner hospital has procedures starting at or below ${formatCurrency(parsedBudget)}${selectedArea !== 'all' ? ` in ${selectedArea}` : ''}.`
                  : 'Try adjusting the selected area or patient budget to view available partner hospitals.'}
          </p>
          {hasAnyActiveFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-4 inline-flex items-center gap-1.5 px-4 h-9 rounded-lg bg-[#1A66FF] hover:bg-[#1455DB] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset All Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {filteredResults.map((result) => {
            const {
              hospital,
              areaLabel,
              doctors: hospDoctors,
              allTreatments,
              matchedTreatments,
              isTreatmentSearchActive,
            } = result;

            const primaryMatchedTreatment = matchedTreatments[0] || null;
            const defaultFooterDoctor = resolveDefaultHospitalBookingDoctor(
              hospDoctors,
              primaryMatchedTreatment?.treatment
            );
            const telHref = buildSafeTelHref(hospital.phone);
            const secondaryPhones = Array.isArray(hospital.secondaryPhones)
              ? hospital.secondaryPhones.map((p) => String(p || '').trim()).filter(Boolean)
              : [];
            const hasValidLogo =
              !brokenLogoIds[hospital.id] && isSafeHospitalImageUrl(hospital.logoUrl);
            const liveOpenStatus = getHospitalLiveOpenStatus(hospital);
            const timingsSummary = formatOperatingHoursSummary(
              hospital.operatingHours,
              hospital.timings
            );
            const hasValidMapLink = isSafeExternalHttpUrl(hospital.googleMapsUrl);
            const hasAvailableDoctor =
              hospDoctors.length === 0 ||
              hospDoctors.some((d) => d.availabilityStatus !== 'On Leave');

            const handleBookDoctor = (doc: Doctor) => {
              if (!onBookAppointment) return;
              onBookAppointment({
                hospitalId: hospital.id,
                doctorName: doc.name,
                department:
                  doc.department ||
                  primaryMatchedTreatment?.treatment.department ||
                  'General Medicine',
                ...(primaryMatchedTreatment
                  ? { chiefComplaint: primaryMatchedTreatment.bookingValue }
                  : {}),
              });
            };

            const handleBookAtHospital = () => {
              if (!onBookAppointment) return;
              onBookAppointment({
                hospitalId: hospital.id,
                doctorName: defaultFooterDoctor?.name || '',
                department:
                  defaultFooterDoctor?.department ||
                  primaryMatchedTreatment?.treatment.department ||
                  '',
                ...(primaryMatchedTreatment
                  ? { chiefComplaint: primaryMatchedTreatment.bookingValue }
                  : {}),
              });
            };

            return (
              <article
                key={hospital.id}
                className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] hover:border-slate-300/90 transition-colors flex flex-col h-full overflow-hidden"
              >
                {/* Card Header */}
                <div className="px-5 pt-5 pb-4 border-b border-slate-100 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {hasValidLogo ? (
                      <img
                        src={hospital.logoUrl}
                        alt={hospital.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenLogoIds((prev) => ({ ...prev, [hospital.id]: true }))
                        }
                        className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-[#EFF5FF] border border-blue-100 flex items-center justify-center text-[#1A66FF] shrink-0">
                        <Building2 className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-display text-base sm:text-[17px] font-bold text-slate-900 leading-snug truncate">
                        {hospital.name}
                      </h3>
                      <p className="text-xs text-slate-500 font-mono mt-0.5 tabular-nums">
                        Code: {hospital.code}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {areaLabel && (
                      <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[#1A66FF] text-white text-xs font-semibold whitespace-nowrap">
                        {areaLabel}
                      </span>
                    )}
                    {liveOpenStatus.badgeText && (
                      <span
                        data-testid="hospital-open-status-badge"
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap border ${
                          liveOpenStatus.isOpen
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        <Clock className="w-3 h-3 shrink-0" />
                        {liveOpenStatus.badgeText}
                      </span>
                    )}
                    {role === 'admin' && onManageHospitalTreatments && (
                      <button
                        type="button"
                        onClick={() => onManageHospitalTreatments(hospital)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-3 h-3 text-[#1A66FF]" />
                        Manage Treatments
                      </button>
                    )}
                  </div>
                </div>

                {/* Card Body */}
                <div className="px-5 py-4 flex-1 flex flex-col gap-4">
                  {/* Location, Contacts & Timings Block */}
                  <div className="space-y-2 text-[13px] text-slate-700">
                    <div className="flex items-start gap-2.5">
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-0.5">
                        <span className="leading-snug block">
                          {hospital.address || 'Address not specified'}
                        </span>
                        {(hospital.landmark || hasValidMapLink) && (
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            {hospital.landmark && (
                              <span>Landmark: {hospital.landmark}</span>
                            )}
                            {hasValidMapLink && (
                              <a
                                href={hospital.googleMapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#1A66FF] font-medium hover:underline"
                              >
                                View Map
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <Phone className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        {hospital.phone && telHref ? (
                          <a
                            href={telHref}
                            className="font-medium text-slate-800 hover:text-[#1A66FF] hover:underline tabular-nums transition-colors"
                          >
                            {hospital.phone}
                          </a>
                        ) : (
                          <span className="text-slate-400">Phone not specified</span>
                        )}
                        {secondaryPhones.map((secNum, idx) => {
                          const secHref = buildSafeTelHref(secNum);
                          return (
                            <span
                              key={`${secNum}-${idx}`}
                              className="inline-flex items-center gap-1.5 text-xs text-slate-600 tabular-nums"
                            >
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              {secHref ? (
                                <a
                                  href={secHref}
                                  className="hover:text-[#1A66FF] hover:underline font-medium transition-colors"
                                >
                                  {secNum}
                                </a>
                              ) : (
                                <span>{secNum}</span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {timingsSummary && (
                      <div className="flex items-start gap-2.5 text-xs text-slate-600">
                        <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        <span className="leading-snug tabular-nums">{timingsSummary}</span>
                      </div>
                    )}
                  </div>

                  {/* Treatment Display — STRICT ISOLATION RULE */}
                  {isTreatmentSearchActive ? (
                    <div
                      data-testid="matched-treatment-banner"
                      className={`rounded-xl border px-4 py-3 space-y-2.5 ${
                        result.isBudgetFallback
                          ? 'bg-amber-50/75 border-amber-200/95'
                          : 'bg-[#ECFDF5] border-emerald-200/95'
                      }`}
                    >
                      <div
                        className={`text-[11px] font-bold uppercase tracking-wider ${
                          result.isBudgetFallback ? 'text-amber-800' : 'text-emerald-700'
                        }`}
                      >
                        {matchedTreatments.length > 1
                          ? 'Matched Treatments'
                          : 'Matched Treatment'}
                      </div>
                      <div className="space-y-2">
                        {matchedTreatments.map((item) => (
                          <div
                            key={item.treatment.id}
                            className="flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="text-sm font-bold text-slate-900">
                                {item.treatment.name}
                              </span>
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold tabular-nums whitespace-nowrap ${
                                  item.budgetFitType === 'lowest_fallback'
                                    ? 'bg-amber-200/80 text-amber-950'
                                    : 'bg-emerald-200/80 text-emerald-950'
                                }`}
                              >
                                {item.formattedPriceRange}
                              </span>
                              {item.budgetFitLabel && (
                                <span
                                  data-testid="budget-fit-label"
                                  className={`inline-flex items-center text-[11px] font-semibold whitespace-nowrap tabular-nums ${
                                    item.budgetFitType === 'lowest_fallback'
                                      ? 'px-2 py-0.5 rounded-md bg-white/90 border border-amber-200 text-amber-900'
                                      : 'text-emerald-800'
                                  }`}
                                >
                                  {item.budgetFitType === 'lowest_fallback'
                                    ? item.budgetFitLabel
                                    : `· ${item.budgetFitLabel}`}
                                </span>
                              )}
                            </div>
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              {hasAvailableDoctor
                                ? 'Available immediately'
                                : 'Check schedule'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    allTreatments.length > 0 && (
                      <div data-testid="all-treatments-pills">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                          Procedures &amp; Treatments (
                          {parsedBudget !== null
                            ? allTreatments.filter((t) => t.matchesBudget).length
                            : allTreatments.length}
                          )
                        </h4>
                        <div className="flex flex-wrap gap-1.5">
                          {(parsedBudget !== null
                            ? allTreatments.filter((t) => t.matchesBudget)
                            : allTreatments
                          ).map((item) => (
                            <button
                              key={item.treatment.id}
                              type="button"
                              onClick={() => selectTreatment(item.treatment.name)}
                              title={`Filter directory by ${item.treatment.name}`}
                              className={`inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                                item.budgetFitType === 'lowest_fallback'
                                  ? 'bg-amber-50/90 text-amber-950 border-amber-200/90 hover:bg-amber-100/70'
                                  : 'bg-violet-50 text-violet-800 border-violet-200/80 hover:bg-violet-100/80'
                              }`}
                            >
                              <span>{item.treatment.name}</span>
                              {item.priceRange && (
                                <span
                                  className={`font-semibold ${
                                    item.budgetFitType === 'lowest_fallback'
                                      ? 'text-amber-950'
                                      : 'text-violet-950'
                                  }`}
                                >
                                  ({item.formattedPriceRange})
                                </span>
                              )}
                              {item.budgetFitLabel && (
                                <span
                                  data-testid="budget-fit-label"
                                  className={`text-[11px] font-semibold ${
                                    item.budgetFitType === 'lowest_fallback'
                                      ? 'text-amber-800'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  · {item.budgetFitLabel}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    )
                  )}

                  {/* Doctors List — Zero Internal Scrollbars */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                      <Stethoscope className="w-4 h-4 text-[#1A66FF] shrink-0" />
                      Doctors ({hospDoctors.length})
                    </h4>

                    {hospDoctors.length === 0 ? (
                      <div className="px-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-500">
                        No doctors assigned to this hospital yet.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {hospDoctors.map((doc) => (
                          <div
                            key={doc.id}
                            className="px-3.5 py-3 rounded-xl bg-slate-50/55 border border-slate-200/85 hover:border-blue-200/90 hover:bg-[#F8FAFF] transition-colors flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-900 truncate">
                                {doc.name}
                              </div>
                              <div className="text-xs text-slate-500 truncate mt-0.5">
                                {doc.department || 'General Medicine'}
                                {doc.specialization ? ` · ${doc.specialization}` : ''}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {role === 'admin' && onEditDoctor && (
                                <button
                                  type="button"
                                  onClick={() => onEditDoctor(doc)}
                                  className="px-2.5 h-8 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  Edit
                                </button>
                              )}
                              {onBookAppointment && (
                                <button
                                  type="button"
                                  onClick={() => handleBookDoctor(doc)}
                                  className="inline-flex items-center gap-1.5 px-3.5 h-8 rounded-lg bg-[#1A66FF] hover:bg-[#1455DB] text-white text-xs font-semibold transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
                                >
                                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                                  Book
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer — Full-Width Primary CTA */}
                {onBookAppointment && (
                  <div className="mt-auto px-5 pb-5 pt-2">
                    <button
                      type="button"
                      onClick={handleBookAtHospital}
                      className="w-full h-11 px-4 rounded-xl bg-[#1A66FF] hover:bg-[#1455DB] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        Book Appointment at {hospital.name}
                      </span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
