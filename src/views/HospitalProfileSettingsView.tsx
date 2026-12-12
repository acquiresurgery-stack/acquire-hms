import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  Clock,
  ExternalLink,
  ImagePlus,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Stethoscope,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  WEEK_DAYS,
  type Doctor,
  type Hospital,
  type HospitalOperatingHours,
  type WeekDay,
} from '../types/hms';
import { apiFetch } from '../utils/api';
import {
  ALLOWED_HOSPITAL_IMAGE_MIME_TYPES,
  MAX_HOSPITAL_IMAGE_BYTES,
  buildSafeTelHref,
  formatOperatingHoursSummary,
  getHospitalLiveOpenStatus,
  isSafeExternalHttpUrl,
  isSafeHospitalImageUrl,
  isValidHospitalContactPhone,
  normalizeOperatingHours,
} from '../utils/hospitalProfileLogic';
import { extractSalesHospitalArea } from '../utils/salesDirectoryLogic';
import { formatTreatmentPriceRange, getTreatmentPriceRange } from '../utils/hmsLogic';

interface HospitalProfileSettingsViewProps {
  hospital: Hospital;
  doctors: Doctor[];
  onProfileSaved: (updatedHospital: Hospital) => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const DAY_LABELS: Record<WeekDay, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};

interface ProfileDraft {
  logoUrl: string;
  address: string;
  area: string;
  city: string;
  pinCode: string;
  landmark: string;
  googleMapsUrl: string;
  phone: string;
  secondaryPhones: string[];
  operatingHours: HospitalOperatingHours;
}

function makeDraftFromHospital(hospital: Hospital): ProfileDraft {
  return {
    logoUrl: hospital.logoUrl || '',
    address: hospital.address || '',
    area: hospital.area || '',
    city: hospital.city || '',
    pinCode: hospital.pinCode || '',
    landmark: hospital.landmark || '',
    googleMapsUrl: hospital.googleMapsUrl || '',
    phone: hospital.phone || '',
    secondaryPhones: Array.isArray(hospital.secondaryPhones)
      ? [...hospital.secondaryPhones]
      : [],
    operatingHours: normalizeOperatingHours(hospital.operatingHours, hospital.timings),
  };
}

export const HospitalProfileSettingsView: React.FC<HospitalProfileSettingsViewProps> = ({
  hospital,
  doctors,
  onProfileSaved,
  onNotify,
}) => {
  const [draft, setDraft] = useState<ProfileDraft>(() => makeDraftFromHospital(hospital));
  const [dragActive, setDragActive] = useState(false);
  const [imageError, setImageError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [previewImgBroken, setPreviewImgBroken] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const baselineSignature = useMemo(
    () => JSON.stringify(makeDraftFromHospital(hospital)),
    [hospital]
  );

  // Sync draft when hospital ID changes
  useEffect(() => {
    setDraft(makeDraftFromHospital(hospital));
    setImageError('');
    setFormError('');
    setPreviewImgBroken(false);
  }, [hospital.id]);

  useEffect(() => {
    setPreviewImgBroken(false);
  }, [draft.logoUrl]);

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(draft) !== baselineSignature,
    [draft, baselineSignature]
  );

  const hospitalDoctors = useMemo(
    () => doctors.filter((d) => d.hospitalId === hospital.id),
    [doctors, hospital.id]
  );

  const previewHospital: Hospital = useMemo(() => {
    const timingsSummary = formatOperatingHoursSummary(draft.operatingHours, hospital.timings);
    return {
      ...hospital,
      logoUrl: draft.logoUrl,
      address: draft.address,
      area: draft.area,
      city: draft.city,
      pinCode: draft.pinCode,
      landmark: draft.landmark,
      googleMapsUrl: draft.googleMapsUrl,
      phone: draft.phone,
      secondaryPhones: draft.secondaryPhones.map((p) => p.trim()).filter(Boolean),
      operatingHours: draft.operatingHours,
      timings: timingsSummary,
    };
  }, [draft, hospital]);

  const previewAreaLabel = useMemo(
    () => extractSalesHospitalArea(previewHospital),
    [previewHospital]
  );
  const previewOpenStatus = useMemo(
    () => getHospitalLiveOpenStatus(previewHospital),
    [previewHospital]
  );
  const previewTimingsSummary = useMemo(
    () => formatOperatingHoursSummary(draft.operatingHours, hospital.timings),
    [draft.operatingHours, hospital.timings]
  );

  const processImageFile = (file: File | null | undefined) => {
    if (!file) return;
    setImageError('');

    if (!ALLOWED_HOSPITAL_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
      setImageError('Unsupported file format. Please upload a JPG, PNG, or WebP image.');
      return;
    }

    if (file.size > MAX_HOSPITAL_IMAGE_BYTES) {
      setImageError('Image file exceeds the 5MB limit. Please choose a smaller photo.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result || !isSafeHospitalImageUrl(result)) {
        setImageError('Unable to read image file. Please select a valid JPG, PNG, or WebP image.');
        return;
      }
      setDraft((prev) => ({ ...prev, logoUrl: result }));
    };
    reader.onerror = () => {
      setImageError('Failed to load the selected image file. Please try again.');
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    processImageFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    processImageFile(file);
  };

  const handleAddSecondaryPhone = () => {
    if (draft.secondaryPhones.length >= 4) return;
    setDraft((prev) => ({
      ...prev,
      secondaryPhones: [...prev.secondaryPhones, ''],
    }));
  };

  const handleUpdateSecondaryPhone = (index: number, value: string) => {
    setDraft((prev) => ({
      ...prev,
      secondaryPhones: prev.secondaryPhones.map((item, idx) =>
        idx === index ? value : item
      ),
    }));
    setFormError('');
  };

  const handleRemoveSecondaryPhone = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      secondaryPhones: prev.secondaryPhones.filter((_, idx) => idx !== index),
    }));
    setFormError('');
  };

  const handleToggleDay = (day: WeekDay) => {
    setDraft((prev) => ({
      ...prev,
      operatingHours: {
        ...prev.operatingHours,
        mode: 'custom',
        days: {
          ...prev.operatingHours.days,
          [day]: {
            ...prev.operatingHours.days[day],
            isOpen: !prev.operatingHours.days[day].isOpen,
          },
        },
      },
    }));
  };

  const handleChangeDayTime = (
    day: WeekDay,
    field: 'openTime' | 'closeTime',
    value: string
  ) => {
    setDraft((prev) => ({
      ...prev,
      operatingHours: {
        ...prev.operatingHours,
        mode: 'custom',
        days: {
          ...prev.operatingHours.days,
          [day]: {
            ...prev.operatingHours.days[day],
            [field]: value,
          },
        },
      },
    }));
  };

  const applyWeekdayWeekendPreset = (sundayOpen: boolean) => {
    const nextDays = { ...draft.operatingHours.days };
    for (const day of WEEK_DAYS) {
      if (day === 'Sun') {
        nextDays[day] = sundayOpen
          ? { isOpen: true, openTime: '10:00', closeTime: '14:00' }
          : { isOpen: false, openTime: '10:00', closeTime: '14:00' };
      } else {
        nextDays[day] = { isOpen: true, openTime: '09:00', closeTime: '21:00' };
      }
    }
    setDraft((prev) => ({
      ...prev,
      operatingHours: {
        mode: 'custom',
        days: nextDays,
      },
    }));
  };

  const handleReset = () => {
    setDraft(makeDraftFromHospital(hospital));
    setImageError('');
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');

    const cleanAddress = draft.address.trim();
    const cleanPhone = draft.phone.trim();
    const cleanMapsUrl = draft.googleMapsUrl.trim();
    const cleanedSecondaries = draft.secondaryPhones
      .map((p) => p.trim())
      .filter(Boolean);

    if (!cleanAddress) {
      setFormError('Please enter your full street address so sales agents can guide patients.');
      return;
    }

    if (!isValidHospitalContactPhone(cleanPhone)) {
      setFormError('Please enter a valid primary reception phone number (7–15 digits).');
      return;
    }

    for (const sec of cleanedSecondaries) {
      if (!isValidHospitalContactPhone(sec)) {
        setFormError(`Secondary phone number "${sec}" is invalid (must be 7–15 digits).`);
        return;
      }
    }

    if (cleanMapsUrl && !isSafeExternalHttpUrl(cleanMapsUrl)) {
      setFormError('Google Maps link must start with https:// or http://.');
      return;
    }

    setSaving(true);
    try {
      const timingsSummary = formatOperatingHoursSummary(draft.operatingHours, hospital.timings);
      const res = await apiFetch(`/api/hospitals/${encodeURIComponent(hospital.id)}/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logoUrl: draft.logoUrl,
          address: cleanAddress,
          area: draft.area.trim(),
          city: draft.city.trim(),
          pinCode: draft.pinCode.trim(),
          landmark: draft.landmark.trim(),
          googleMapsUrl: cleanMapsUrl,
          phone: cleanPhone,
          secondaryPhones: cleanedSecondaries,
          operatingHours: draft.operatingHours,
          timings: timingsSummary,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const errMsg = data?.error || 'Unable to save hospital profile changes.';
        setFormError(errMsg);
        onNotify('error', 'Save Failed', errMsg);
        return;
      }

      const updatedHospital = data as Hospital;
      setDraft(makeDraftFromHospital(updatedHospital));
      await onProfileSaved(updatedHospital);
      onNotify(
        'success',
        'Profile Updated',
        'Your hospital profile is now live on the Sales Team Hospital & Doctor Directory.'
      );
    } catch {
      setFormError('Unable to reach server. Please check your connection and try again.');
      onNotify('error', 'Network Error', 'Could not save hospital profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const hasValidPreviewLogo =
    !previewImgBroken && isSafeHospitalImageUrl(previewHospital.logoUrl);
  const previewPrimaryTel = buildSafeTelHref(previewHospital.phone);
  const previewValidMapLink = isSafeExternalHttpUrl(previewHospital.googleMapsUrl);
  const previewTreatments = (previewHospital.treatments || []).slice(0, 6);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] px-5 py-4 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-lg sm:text-[20px] font-bold text-slate-900 tracking-tight">
            Hospital Profile &amp; Settings
          </h2>
          <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5">
            Update your public hospital photo, address, contact numbers, and operating hours. Changes sync immediately to the Sales Directory.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-1.5 whitespace-nowrap self-start sm:self-auto">
          {hospital.name} · <span className="font-semibold text-slate-700">{hospital.code}</span>
        </div>
      </div>

      {/* Two-Column Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Editable Profile Form */}
        <form onSubmit={handleSubmit} className="xl:col-span-7 space-y-5" noValidate>
          {formError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Section 1: Hospital Media */}
          <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  Hospital Media
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload your hospital building photo or official logo (JPG, PNG, or WebP up to 5MB).
                </p>
              </div>
              {draft.logoUrl && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Change Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, logoUrl: '' }));
                      setImageError('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100/70 text-xs font-semibold text-rose-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
              aria-label="Upload hospital photo"
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => {
                if (!draft.logoUrl) fileInputRef.current?.click();
              }}
              className={`rounded-xl border-2 border-dashed transition-colors ${
                dragActive
                  ? 'border-[#1A66FF] bg-[#EFF5FF]/70'
                  : draft.logoUrl
                    ? 'border-slate-200 bg-slate-50/50 p-4'
                    : 'border-slate-300 bg-slate-50/50 hover:border-[#1A66FF]/70 hover:bg-[#F8FAFF] p-6 cursor-pointer'
              }`}
            >
              {hasValidPreviewLogo ? (
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <img
                    src={draft.logoUrl}
                    alt={`${hospital.name} building or logo`}
                    referrerPolicy="no-referrer"
                    onError={() => setPreviewImgBroken(true)}
                    className="w-24 h-24 rounded-xl object-cover border border-slate-200 bg-white shadow-2xs shrink-0"
                  />
                  <div className="flex-1 min-w-0 w-full">
                    <div className="h-24 w-full rounded-xl overflow-hidden border border-slate-200 bg-white relative">
                      <img
                        src={draft.logoUrl}
                        alt={`${hospital.name} banner preview`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-2">
                      Square avatar and banner previews — drag a new image here or click Change Photo to replace.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-center py-2">
                  <div className="w-11 h-11 rounded-xl bg-[#EFF5FF] text-[#1A66FF] flex items-center justify-center mb-3">
                    <ImagePlus className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800">
                    Drag &amp; drop hospital photo here, or click to browse
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    JPG, PNG, or WebP · Maximum file size 5MB
                  </p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="mt-3.5 inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#1A66FF]" />
                    Choose Image
                  </button>
                </div>
              )}
            </div>

            {imageError && (
              <p className="text-xs font-medium text-rose-600 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {imageError}
              </p>
            )}
          </section>

          {/* Section 2: Location & Address */}
          <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Location &amp; Address
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Provide complete street details and locality so sales agents can match nearby patients accurately.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="hosp-profile-address"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Full Street Address <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="hosp-profile-address"
                  rows={3}
                  value={draft.address}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, address: e.target.value }));
                    setFormError('');
                  }}
                  placeholder="e.g., No. 24, 1st Cross, Club Road, Vijayanagar, Bengaluru - 560040"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF] transition-colors resize-y"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label
                    htmlFor="hosp-profile-area"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Area / Locality
                  </label>
                  <input
                    id="hosp-profile-area"
                    type="text"
                    value={draft.area}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, area: e.target.value }))
                    }
                    placeholder="e.g., Vijayanagar"
                    className="w-full h-10 px-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="hosp-profile-city"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    City
                  </label>
                  <input
                    id="hosp-profile-city"
                    type="text"
                    value={draft.city}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, city: e.target.value }))
                    }
                    placeholder="e.g., Bengaluru"
                    className="w-full h-10 px-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="hosp-profile-pin"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    PIN Code
                  </label>
                  <input
                    id="hosp-profile-pin"
                    type="text"
                    value={draft.pinCode}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, pinCode: e.target.value }))
                    }
                    placeholder="e.g., 560040"
                    className="w-full h-10 px-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF] tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="hosp-profile-landmark"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Landmark
                  </label>
                  <input
                    id="hosp-profile-landmark"
                    type="text"
                    value={draft.landmark}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, landmark: e.target.value }))
                    }
                    placeholder="e.g., Near Vijayanagar Metro Station"
                    className="w-full h-10 px-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="hosp-profile-maps"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Google Maps Pin Link
                  </label>
                  <input
                    id="hosp-profile-maps"
                    type="url"
                    value={draft.googleMapsUrl}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, googleMapsUrl: e.target.value }));
                      setFormError('');
                    }}
                    placeholder="https://maps.google.com/?q=..."
                    className="w-full h-10 px-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Section 3: Contact Numbers */}
          <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  Contact Numbers
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Direct reception and emergency numbers displayed as click-to-call links for the sales team.
                </p>
              </div>
              {draft.secondaryPhones.length < 4 && (
                <button
                  type="button"
                  onClick={handleAddSecondaryPhone}
                  className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-blue-200 bg-[#EFF5FF] hover:bg-blue-100/80 text-xs font-semibold text-[#1A66FF] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Another Number
                </button>
              )}
            </div>

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="hosp-profile-primary-phone"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Primary Reception / Appointment Phone <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="hosp-profile-primary-phone"
                    type="tel"
                    value={draft.phone}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, phone: e.target.value }));
                      setFormError('');
                    }}
                    placeholder="+91 74835 50200"
                    className="w-full h-10 pl-10 pr-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF] tabular-nums"
                  />
                </div>
              </div>

              {draft.secondaryPhones.length > 0 && (
                <div className="space-y-2.5">
                  <span className="block text-xs font-semibold text-slate-700">
                    Secondary / Emergency Contact Numbers
                  </span>
                  {draft.secondaryPhones.map((num, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="tel"
                          value={num}
                          onChange={(e) => handleUpdateSecondaryPhone(idx, e.target.value)}
                          placeholder={
                            idx === 0
                              ? 'e.g., +91 80 2338 1234 (Emergency Desk)'
                              : 'Additional reception or helpline number'
                          }
                          aria-label={`Secondary contact number ${idx + 1}`}
                          className="w-full h-10 pl-10 pr-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF] tabular-nums"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveSecondaryPhone(idx)}
                        aria-label={`Remove secondary number ${idx + 1}`}
                        className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Section 4: Operating Timings */}
          <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Operating Timings
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure 24/7 availability or daily OPD operating hours. Sales cards show a live Open / Closed badge based on this schedule.
              </p>
            </div>

            {/* Mode Presets */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    operatingHours: { ...prev.operatingHours, mode: '24_7' },
                  }))
                }
                className={`h-10 px-3.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  draft.operatingHours.mode === '24_7'
                    ? 'bg-white text-[#1A66FF] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                24/7 Open (Emergency &amp; OPD)
              </button>
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    operatingHours: { ...prev.operatingHours, mode: 'custom' },
                  }))
                }
                className={`h-10 px-3.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  draft.operatingHours.mode === 'custom'
                    ? 'bg-white text-[#1A66FF] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Custom Daily Timings
              </button>
            </div>

            {draft.operatingHours.mode === '24_7' ? (
              <div className="rounded-xl bg-emerald-50/85 border border-emerald-200 px-4 py-3 flex items-center gap-2.5 text-xs font-medium text-emerald-900">
                <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Your hospital will display an <strong>Open 24/7</strong> status badge across the Sales Directory at all times.
                </span>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">Quick Fill:</span>
                  <button
                    type="button"
                    onClick={() => applyWeekdayWeekendPreset(true)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
                  >
                    Mon–Sat 9 AM–9 PM · Sun 10 AM–2 PM
                  </button>
                  <button
                    type="button"
                    onClick={() => applyWeekdayWeekendPreset(false)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
                  >
                    Mon–Sat 9 AM–9 PM · Sun Closed
                  </button>
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200/90 rounded-xl overflow-hidden">
                  {WEEK_DAYS.map((day) => {
                    const sched = draft.operatingHours.days[day];
                    return (
                      <div
                        key={day}
                        className="px-3.5 py-2.5 bg-white flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-[130px]">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={sched.isOpen}
                            aria-label={`Toggle ${DAY_LABELS[day]} open or closed`}
                            onClick={() => handleToggleDay(day)}
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                              sched.isOpen ? 'bg-[#1A66FF]' : 'bg-slate-300'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                                sched.isOpen ? 'translate-x-4.5' : 'translate-x-1'
                              }`}
                            />
                          </button>
                          <span className="text-xs font-semibold text-slate-800">
                            {DAY_LABELS[day]}
                          </span>
                        </div>

                        {sched.isOpen ? (
                          <div className="flex items-center gap-2 ml-auto">
                            <input
                              type="time"
                              value={sched.openTime}
                              onChange={(e) =>
                                handleChangeDayTime(day, 'openTime', e.target.value)
                              }
                              aria-label={`${DAY_LABELS[day]} opening time`}
                              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF] tabular-nums"
                            />
                            <span className="text-xs text-slate-400">to</span>
                            <input
                              type="time"
                              value={sched.closeTime}
                              onChange={(e) =>
                                handleChangeDayTime(day, 'closeTime', e.target.value)
                              }
                              aria-label={`${DAY_LABELS[day]} closing time`}
                              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF] tabular-nums"
                            />
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-rose-600 ml-auto pr-1">
                            Closed
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Sticky Save Action Bar */}
          <div className="sticky bottom-4 z-20 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-2xl px-4 sm:px-5 py-3.5 shadow-[0_8px_24px_-8px_rgba(15,23,42,0.14)] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              {hasUnsavedChanges ? (
                <span className="font-semibold text-amber-700">
                  You have unsaved profile changes
                </span>
              ) : (
                <span>All profile settings are synced with the Sales Directory</span>
              )}
            </div>
            <div className="flex items-center gap-2.5 ml-auto">
              {hasUnsavedChanges && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#1A66FF] hover:bg-[#1455DB] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving Profile...' : 'Save Profile Changes'}
              </button>
            </div>
          </div>
        </form>

        {/* Right Column: Live Sales Directory Card Preview */}
        <aside className="xl:col-span-5 xl:sticky xl:top-6 space-y-3">
          <div className="flex items-center justify-between px-1">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Sales Directory Card Preview
              </h3>
              <p className="text-xs text-slate-500">
                Live preview of what sales agents see on patient calls
              </p>
            </div>
          </div>

          <div
            data-testid="sales-directory-live-preview"
            className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] flex flex-col overflow-hidden"
          >
            {/* Preview Card Header */}
            <div className="px-5 pt-5 pb-4 border-b border-slate-100 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                {hasValidPreviewLogo ? (
                  <img
                    src={previewHospital.logoUrl}
                    alt={`${previewHospital.name} preview`}
                    referrerPolicy="no-referrer"
                    onError={() => setPreviewImgBroken(true)}
                    className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-[#EFF5FF] border border-blue-100 flex items-center justify-center text-[#1A66FF] shrink-0">
                    <Building2 className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <h4 className="font-display text-base font-bold text-slate-900 leading-snug truncate">
                    {previewHospital.name}
                  </h4>
                  <p className="text-xs text-slate-500 font-mono mt-0.5 tabular-nums">
                    Code: {previewHospital.code}
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-end gap-1.5 shrink-0">
                {previewAreaLabel && (
                  <span className="inline-flex items-center px-3 py-1 rounded-lg bg-[#1A66FF] text-white text-xs font-semibold whitespace-nowrap">
                    {previewAreaLabel}
                  </span>
                )}
                {previewOpenStatus.badgeText && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap border ${
                      previewOpenStatus.isOpen
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}
                  >
                    <Clock className="w-3 h-3 shrink-0" />
                    {previewOpenStatus.badgeText}
                  </span>
                )}
              </div>
            </div>

            {/* Preview Body */}
            <div className="px-5 py-4 space-y-4">
              {/* Location, Phones & Timings */}
              <div className="space-y-2 text-[13px] text-slate-700">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-0.5">
                    <p className="leading-snug">
                      {previewHospital.address || (
                        <span className="text-slate-400 italic">Address not specified</span>
                      )}
                    </p>
                    {(previewHospital.landmark || previewValidMapLink) && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {previewHospital.landmark && (
                          <span>Landmark: {previewHospital.landmark}</span>
                        )}
                        {previewValidMapLink && (
                          <a
                            href={previewHospital.googleMapsUrl}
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
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {previewHospital.phone && previewPrimaryTel ? (
                      <a
                        href={previewPrimaryTel}
                        className="font-medium text-slate-800 hover:text-[#1A66FF] hover:underline tabular-nums"
                      >
                        {previewHospital.phone}
                      </a>
                    ) : (
                      <span className="text-slate-400">Phone not specified</span>
                    )}
                    {(previewHospital.secondaryPhones || []).map((secNum, idx) => {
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
                              className="hover:text-[#1A66FF] hover:underline font-medium"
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

                {previewTimingsSummary && (
                  <div className="flex items-start gap-2.5 text-xs text-slate-600">
                    <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span className="leading-snug tabular-nums">
                      {previewTimingsSummary}
                    </span>
                  </div>
                )}
              </div>

              {/* Preview Procedures */}
              {previewTreatments.length > 0 && (
                <div>
                  <h5 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Procedures &amp; Treatments ({previewHospital.treatments?.length || 0})
                  </h5>
                  <div className="flex flex-wrap gap-1.5">
                    {previewTreatments.map((t) => {
                      const range = getTreatmentPriceRange(t);
                      return (
                        <span
                          key={t.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-violet-50 text-violet-800 border border-violet-200/80 text-[11px] font-medium tabular-nums"
                        >
                          <span>{t.name}</span>
                          {range && (
                            <span className="font-semibold text-violet-950">
                              ({formatTreatmentPriceRange(range)})
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Preview Doctors */}
              <div className="space-y-2">
                <h5 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Stethoscope className="w-3.5 h-3.5 text-[#1A66FF]" />
                  Doctors ({hospitalDoctors.length})
                </h5>
                {hospitalDoctors.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">
                    No doctors assigned yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {hospitalDoctors.slice(0, 3).map((doc) => (
                      <div
                        key={doc.id}
                        className="px-3 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200/80 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {doc.name}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {doc.department}
                            {doc.specialization ? ` · ${doc.specialization}` : ''}
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg bg-[#1A66FF] text-white text-[11px] font-semibold shrink-0">
                          <Calendar className="w-3 h-3" />
                          Book
                        </span>
                      </div>
                    ))}
                    {hospitalDoctors.length > 3 && (
                      <p className="text-[11px] text-slate-500">
                        + {hospitalDoctors.length - 3} more doctors visible in Sales Directory
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Preview Footer CTA */}
            <div className="px-5 pb-5 pt-1">
              <div className="w-full h-10 px-4 rounded-xl bg-[#1A66FF] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 select-none">
                <Plus className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Book Appointment at {previewHospital.name}
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
