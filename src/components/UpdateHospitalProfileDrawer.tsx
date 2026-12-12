import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  ChevronDown,
  ChevronUp,
  Clock,
  ImagePlus,
  Loader2,
  MapPin,
  Phone,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  WEEK_DAYS,
  type Hospital,
  type HospitalOperatingHours,
  type WeekDay,
} from '../types/hms';
import { apiFetch } from '../utils/api';
import {
  ALLOWED_HOSPITAL_IMAGE_MIME_TYPES,
  MAX_HOSPITAL_IMAGE_BYTES,
  formatOperatingHoursSummary,
  formatTime24To12,
  getHospitalLiveOpenStatus,
  isSafeExternalHttpUrl,
  isSafeHospitalImageUrl,
  isValidHospitalContactPhone,
  normalizeOperatingHours,
} from '../utils/hospitalProfileLogic';
import { extractSalesHospitalArea } from '../utils/salesDirectoryLogic';

interface UpdateHospitalProfileDrawerProps {
  open: boolean;
  hospital: Hospital | null;
  allHospitals: Hospital[];
  onClose: () => void;
  onSaved: (updatedHospital: Hospital) => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const WEEKDAYS_MON_TO_SAT: WeekDay[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const SUGGESTED_AREAS = [
  'Vijayanagar',
  'Basavanagudi',
  'Jayanagar',
  'Indiranagar',
  'Koramangala',
  'Malleswaram',
  'Rajajinagar',
  'Hebbal',
  'Whitefield',
  'HSR Layout',
  'BTM Layout',
  'Banashankari',
];

export const UpdateHospitalProfileDrawer: React.FC<UpdateHospitalProfileDrawerProps> = ({
  open,
  hospital,
  allHospitals,
  onClose,
  onSaved,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [logoUrl, setLogoUrl] = useState('');
  const [logoBroken, setLogoBroken] = useState(false);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [imageError, setImageError] = useState('');

  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [landmark, setLandmark] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');

  const [phone, setPhone] = useState('');
  const [secondaryPhones, setSecondaryPhones] = useState<string[]>([]);

  const [operatingHours, setOperatingHours] = useState<HospitalOperatingHours>(() =>
    normalizeOperatingHours(undefined)
  );
  const [showPerDayEditor, setShowPerDayEditor] = useState(false);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Populate drawer state whenever opened for a hospital
  useEffect(() => {
    if (!open || !hospital) return;
    setLogoUrl(hospital.logoUrl || '');
    setLogoBroken(false);
    setImageError('');
    setFormError('');

    const derivedArea = hospital.area || extractSalesHospitalArea(hospital) || '';
    setArea(derivedArea === 'Other' ? '' : derivedArea);
    setAddress(hospital.address || '');
    setCity(hospital.city || '');
    setPinCode(hospital.pinCode || '');
    setLandmark(hospital.landmark || '');
    setGoogleMapsUrl(hospital.googleMapsUrl || '');

    setPhone(hospital.phone || '');
    setSecondaryPhones(Array.isArray(hospital.secondaryPhones) ? [...hospital.secondaryPhones] : []);

    const normalized = normalizeOperatingHours(hospital.operatingHours, hospital.timings);
    setOperatingHours(normalized);

    // Auto-expand per-day editor only if Mon–Sat already have differing schedules
    const monSched = normalized.days.Mon;
    const hasCustomWeekdaySplit = WEEKDAYS_MON_TO_SAT.some(
      (d) =>
        normalized.days[d].isOpen !== monSched.isOpen ||
        normalized.days[d].openTime !== monSched.openTime ||
        normalized.days[d].closeTime !== monSched.closeTime
    );
    setShowPerDayEditor(hasCustomWeekdaySplit);
  }, [open, hospital]);

  // Escape key to close drawer
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, saving, onClose]);

  const areaSuggestions = useMemo(() => {
    const set = new Set<string>(SUGGESTED_AREAS);
    for (const h of allHospitals) {
      const loc = (h.area || extractSalesHospitalArea(h) || '').trim();
      if (loc && loc !== 'Other') set.add(loc);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allHospitals]);

  const timingsSummary = useMemo(
    () => formatOperatingHoursSummary(operatingHours),
    [operatingHours]
  );

  const liveStatus = useMemo(
    () => getHospitalLiveOpenStatus({ operatingHours, timings: timingsSummary }),
    [operatingHours, timingsSummary]
  );

  const hasValidImage = Boolean(logoUrl && isSafeHospitalImageUrl(logoUrl) && !logoBroken);

  const handleImageFile = (file?: File | null) => {
    setImageError('');
    if (!file) return;

    if (!ALLOWED_HOSPITAL_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
      setImageError('Please upload a JPG, PNG, or WebP image file.');
      return;
    }
    if (file.size > MAX_HOSPITAL_IMAGE_BYTES) {
      setImageError('Image exceeds the 5MB size limit. Please choose a smaller photo.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!isSafeHospitalImageUrl(result)) {
        setImageError('Could not process this image. Please try another JPG, PNG, or WebP file.');
        return;
      }
      setLogoUrl(result);
      setLogoBroken(false);
    };
    reader.onerror = () => {
      setImageError('Failed to read the selected image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleDropImage = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingImage(false);
    const file = e.dataTransfer.files?.[0];
    handleImageFile(file);
  };

  const handleMonSatTimeChange = (field: 'openTime' | 'closeTime', value: string) => {
    setOperatingHours((prev) => {
      const nextDays = { ...prev.days };
      for (const d of WEEKDAYS_MON_TO_SAT) {
        nextDays[d] = { ...nextDays[d], isOpen: true, [field]: value };
      }
      return { ...prev, mode: 'custom', days: nextDays };
    });
  };

  const handleSundayToggle = (isOpen: boolean) => {
    setOperatingHours((prev) => ({
      ...prev,
      mode: 'custom',
      days: {
        ...prev.days,
        Sun: { ...prev.days.Sun, isOpen },
      },
    }));
  };

  const handleSundayTimeChange = (field: 'openTime' | 'closeTime', value: string) => {
    setOperatingHours((prev) => ({
      ...prev,
      mode: 'custom',
      days: {
        ...prev.days,
        Sun: { ...prev.days.Sun, [field]: value },
      },
    }));
  };

  const handleSingleDayChange = (
    day: WeekDay,
    patch: Partial<{ isOpen: boolean; openTime: string; closeTime: string }>
  ) => {
    setOperatingHours((prev) => ({
      ...prev,
      mode: 'custom',
      days: {
        ...prev.days,
        [day]: { ...prev.days[day], ...patch },
      },
    }));
  };

  const handleAddSecondaryPhone = () => {
    if (secondaryPhones.length >= 5) return;
    setSecondaryPhones((prev) => [...prev, '']);
  };

  const handleSecondaryPhoneChange = (idx: number, val: string) => {
    setSecondaryPhones((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const handleRemoveSecondaryPhone = (idx: number) => {
    setSecondaryPhones((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hospital) return;
    setFormError('');

    const trimmedPhone = phone.trim();
    if (!isValidHospitalContactPhone(trimmedPhone)) {
      setFormError('Please enter a valid primary mobile or reception number (7–15 digits).');
      return;
    }

    const cleanedSecondaries: string[] = [];
    for (const raw of secondaryPhones) {
      const t = raw.trim();
      if (!t) continue;
      if (!isValidHospitalContactPhone(t)) {
        setFormError(`Secondary contact number "${t}" is invalid (must be 7–15 digits).`);
        return;
      }
      if (!cleanedSecondaries.includes(t)) {
        cleanedSecondaries.push(t);
      }
    }

    const trimmedMapUrl = googleMapsUrl.trim();
    if (trimmedMapUrl && !isSafeExternalHttpUrl(trimmedMapUrl)) {
      setFormError('Google Maps link must start with http:// or https://.');
      return;
    }

    if (logoUrl && !isSafeHospitalImageUrl(logoUrl)) {
      setFormError('Uploaded hospital image format is unsupported. Please use JPG, PNG, or WebP.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        logoUrl,
        area: area.trim(),
        address: address.trim(),
        city: city.trim(),
        pinCode: pinCode.trim(),
        landmark: landmark.trim(),
        googleMapsUrl: trimmedMapUrl,
        phone: trimmedPhone,
        secondaryPhones: cleanedSecondaries,
        operatingHours,
        timings: timingsSummary,
      };

      const res = await apiFetch(`/api/hospitals/${encodeURIComponent(hospital.id)}/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data?.error || 'Failed to update hospital profile.';
        setFormError(errMsg);
        onNotify('error', 'Update Failed', errMsg);
        return;
      }

      const updatedHospital: Hospital = {
        ...hospital,
        ...data,
      };
      onNotify(
        'success',
        'Hospital profile updated successfully',
        `${updatedHospital.name} is now synced to the Hospital Access table and Sales Directory.`
      );
      await onSaved(updatedHospital);
      onClose();
    } catch (err: any) {
      const msg = err?.message || 'Unable to save profile changes right now.';
      setFormError(msg);
      onNotify('error', 'Update Failed', msg);
    } finally {
      setSaving(false);
    }
  };

  if (!open || !hospital) return null;

  const monSatOpen = operatingHours.days.Mon.openTime;
  const monSatClose = operatingHours.days.Mon.closeTime;
  const sunSched = operatingHours.days.Sun;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-hospital-profile-title"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col"
      >
        {/* Sticky Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-white flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="update-hospital-profile-title"
              className="text-base font-bold text-slate-900 leading-snug truncate"
            >
              Update Hospital Profile — {hospital.name} ({hospital.code})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Updates sync immediately to the Hospital Access table and Sales Hospital Directory.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close drawer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form id="update-hospital-profile-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-6 bg-[#F4F7FB]">
          {formError && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* a) Hospital Image Upload */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Hospital Photo / Logo</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Shown in the Hospital Access table and Sales Hospital Directory card header.
                </p>
              </div>
              <span className="text-[11px] text-slate-400 whitespace-nowrap">JPG, PNG, WebP · Max 5MB</span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                handleImageFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingImage(true);
              }}
              onDragLeave={() => setIsDraggingImage(false)}
              onDrop={handleDropImage}
              className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
                isDraggingImage
                  ? 'border-[#1A66FF] bg-blue-50/50'
                  : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
              }`}
            >
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="w-24 h-24 rounded-xl border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                  {hasValidImage ? (
                    <img
                      src={logoUrl}
                      alt={`${hospital.name} photo`}
                      referrerPolicy="no-referrer"
                      onError={() => setLogoBroken(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <Building2 className="w-7 h-7 text-blue-500/80" />
                      <span className="text-[10px] font-medium mt-1">No photo</span>
                    </div>
                  )}
                </div>

                <div className="flex-1 text-center sm:text-left space-y-2.5">
                  <div className="text-xs text-slate-600">
                    Drag and drop a hospital building photo or logo here, or select a file from your device.
                  </div>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-semibold text-[#1A66FF] bg-white border border-[#1A66FF]/35 hover:bg-blue-50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {hasValidImage ? (
                        <>
                          <Upload className="w-3.5 h-3.5" />
                          <span>Change Photo</span>
                        </>
                      ) : (
                        <>
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>Upload Photo</span>
                        </>
                      )}
                    </button>

                    {hasValidImage && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogoUrl('');
                          setLogoBroken(false);
                          setImageError('');
                        }}
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-rose-600 bg-white border border-rose-200 hover:bg-rose-50 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {imageError && (
              <p className="text-xs text-rose-600 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{imageError}</span>
              </p>
            )}
          </section>

          {/* b) Hospital Address & Area */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#1A66FF]" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">Hospital Address &amp; Area</h3>
                <p className="text-xs text-slate-500">
                  Powers area-wise filtering and location display in the Sales Hospital Directory.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Area / Locality
                </label>
                <input
                  type="text"
                  list="hospital-area-suggestions"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g., Vijayanagar, Basavanagudi"
                  className="w-full h-10 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                />
                <datalist id="hospital-area-suggestions">
                  {areaSuggestions.map((opt) => (
                    <option key={opt} value={opt} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  City &amp; PIN Code (Optional)
                </label>
                <div className="grid grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Bengaluru"
                    className="col-span-3 h-10 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                  />
                  <input
                    type="text"
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                    placeholder="560040"
                    className="col-span-2 h-10 px-2.5 text-xs text-slate-900 tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Full Street Address
              </label>
              <textarea
                rows={3}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="No. 24, 1st Cross, Club Road, Vijayanagar, Bengaluru - 560040"
                className="w-full p-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF] resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nearby Landmark (Optional)
                </label>
                <input
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="e.g., Near Vijayanagar Metro Station"
                  className="w-full h-10 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Google Maps Link (Optional)
                </label>
                <input
                  type="url"
                  value={googleMapsUrl}
                  onChange={(e) => setGoogleMapsUrl(e.target.value)}
                  placeholder="https://maps.google.com/?q=..."
                  className="w-full h-10 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                />
              </div>
            </div>
          </section>

          {/* c) Hospital Contact Numbers */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#1A66FF]" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">Hospital Contact Numbers</h3>
                <p className="text-xs text-slate-500">
                  Primary number stays synced with the Mobile Number column and clickable dialer links.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Primary Mobile / Reception Number <span className="text-rose-500">*</span>
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+917483550200"
                className="w-full h-10 px-3 text-xs text-slate-900 tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Secondary / Emergency Contact Numbers (Optional)
                </label>
                {secondaryPhones.length < 5 && (
                  <button
                    type="button"
                    onClick={handleAddSecondaryPhone}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1A66FF] hover:text-[#1557DB] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Number</span>
                  </button>
                )}
              </div>

              {secondaryPhones.length === 0 ? (
                <button
                  type="button"
                  onClick={handleAddSecondaryPhone}
                  className="w-full h-10 px-3 rounded-lg border border-dashed border-slate-300 text-xs font-medium text-slate-500 hover:border-[#1A66FF]/50 hover:text-[#1A66FF] hover:bg-blue-50/30 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Secondary / Emergency Number</span>
                </button>
              ) : (
                <div className="space-y-2">
                  {secondaryPhones.map((num, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="tel"
                        value={num}
                        onChange={(e) => handleSecondaryPhoneChange(idx, e.target.value)}
                        placeholder="+91 80 2345 6789"
                        className="flex-1 h-10 px-3 text-xs text-slate-900 tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveSecondaryPhone(idx)}
                        aria-label={`Remove secondary contact ${idx + 1}`}
                        className="w-10 h-10 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* d) Hospital Timings / Operating Hours */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#1A66FF]" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Hospital Timings / Operating Hours</h3>
                  <p className="text-xs text-slate-500">
                    Controls the live Open / Closed badge shown to the sales team.
                  </p>
                </div>
              </div>
              {liveStatus.badgeText && (
                <span
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap border ${
                    liveStatus.isOpen
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  {liveStatus.badgeText}
                </span>
              )}
            </div>

            {/* Segmented Mode Toggle */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setOperatingHours((prev) => ({ ...prev, mode: '24_7' }))}
                className={`h-9 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  operatingHours.mode === '24_7'
                    ? 'bg-white text-[#1A66FF] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                24/7 Open (Emergency &amp; OPD)
              </button>
              <button
                type="button"
                onClick={() => setOperatingHours((prev) => ({ ...prev, mode: 'custom' }))}
                className={`h-9 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  operatingHours.mode === 'custom'
                    ? 'bg-white text-[#1A66FF] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Custom Timings
              </button>
            </div>

            {operatingHours.mode === '24_7' ? (
              <div className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-800">
                This hospital will display as <span className="font-semibold">Open 24/7 (Emergency &amp; OPD)</span> across the Sales Directory at all hours.
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* Mon-Sat Row */}
                <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">Monday – Saturday</span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {formatTime24To12(monSatOpen)} – {formatTime24To12(monSatClose)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Opening Time
                      </label>
                      <input
                        type="time"
                        value={monSatOpen}
                        onChange={(e) => handleMonSatTimeChange('openTime', e.target.value)}
                        className="w-full h-9 px-2.5 text-xs text-slate-900 tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Closing Time
                      </label>
                      <input
                        type="time"
                        value={monSatClose}
                        onChange={(e) => handleMonSatTimeChange('closeTime', e.target.value)}
                        className="w-full h-9 px-2.5 text-xs text-slate-900 tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                      />
                    </div>
                  </div>
                </div>

                {/* Sunday Row */}
                <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-semibold text-slate-800">Sunday</span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {sunSched.isOpen
                          ? `${formatTime24To12(sunSched.openTime)} – ${formatTime24To12(sunSched.closeTime)}`
                          : 'Closed'}
                      </span>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-label="Sunday operating status"
                      aria-checked={sunSched.isOpen}
                      onClick={() => handleSundayToggle(!sunSched.isOpen)}
                      className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer"
                    >
                      <span className="text-[11px] text-slate-500">
                        {sunSched.isOpen ? 'Open' : 'Closed'}
                      </span>
                      <span
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                          sunSched.isOpen ? 'bg-[#1A66FF]' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                            sunSched.isOpen ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </span>
                    </button>
                  </div>

                  {sunSched.isOpen && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Opening Time
                        </label>
                        <input
                          type="time"
                          value={sunSched.openTime}
                          onChange={(e) => handleSundayTimeChange('openTime', e.target.value)}
                          className="w-full h-9 px-2.5 text-xs text-slate-900 tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Closing Time
                        </label>
                        <input
                          type="time"
                          value={sunSched.closeTime}
                          onChange={(e) => handleSundayTimeChange('closeTime', e.target.value)}
                          className="w-full h-9 px-2.5 text-xs text-slate-900 tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A66FF]/20 focus:border-[#1A66FF]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Optional Per-Day Override Disclosure */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowPerDayEditor((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#1A66FF] cursor-pointer"
                  >
                    {showPerDayEditor ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>Customize individual days (Mon–Sun)</span>
                  </button>

                  {showPerDayEditor && (
                    <div className="mt-2.5 divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white overflow-hidden">
                      {WEEK_DAYS.map((day) => {
                        const sched = operatingHours.days[day];
                        return (
                          <div
                            key={day}
                            className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2.5 w-24">
                              <input
                                type="checkbox"
                                checked={sched.isOpen}
                                onChange={(e) =>
                                  handleSingleDayChange(day, { isOpen: e.target.checked })
                                }
                                className="rounded border-slate-300 text-[#1A66FF] focus:ring-[#1A66FF]"
                              />
                              <span className="font-semibold text-slate-800">{day}</span>
                            </div>

                            {sched.isOpen ? (
                              <div className="flex items-center gap-2">
                                <input
                                  type="time"
                                  value={sched.openTime}
                                  onChange={(e) =>
                                    handleSingleDayChange(day, { openTime: e.target.value })
                                  }
                                  className="h-8 px-2 text-xs tabular-nums border border-slate-300 rounded-md bg-white"
                                />
                                <span className="text-slate-400">to</span>
                                <input
                                  type="time"
                                  value={sched.closeTime}
                                  onChange={(e) =>
                                    handleSingleDayChange(day, { closeTime: e.target.value })
                                  }
                                  className="h-8 px-2 text-xs tabular-nums border border-slate-300 rounded-md bg-white"
                                />
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 font-medium">Closed</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between gap-2">
              <span className="text-slate-400 shrink-0">Sales Summary:</span>
              <span className="font-medium text-slate-700 text-right">{timingsSummary}</span>
            </div>
          </section>
        </form>

        {/* Sticky Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="h-10 px-4 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="update-hospital-profile-form"
            disabled={saving}
            data-testid="save-hospital-profile-drawer-btn"
            className="inline-flex items-center gap-2 h-10 px-5 rounded-lg text-xs font-semibold text-white bg-[#1A66FF] hover:bg-[#1557DB] transition-colors shadow-xs cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving Profile...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Save Profile</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
