import {
  WEEK_DAYS,
  type Hospital,
  type HospitalDaySchedule,
  type HospitalOperatingHours,
  type WeekDay,
} from '../types/hms';

export const ALLOWED_HOSPITAL_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const MAX_HOSPITAL_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

const TIME_24_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

export function isValidTime24(value?: string | null): boolean {
  return TIME_24_REGEX.test(String(value || '').trim());
}

export function time24ToMinutes(time24: string): number {
  const match = String(time24 || '').trim().match(TIME_24_REGEX);
  if (!match) return 0;
  return Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10);
}

export function formatTime24To12(time24: string): string {
  const match = String(time24 || '').trim().match(TIME_24_REGEX);
  if (!match) return time24 || '';
  const rawHour = Number.parseInt(match[1], 10);
  const minutes = match[2];
  const suffix = rawHour >= 12 ? 'PM' : 'AM';
  const hour12 = rawHour % 12 === 0 ? 12 : rawHour % 12;
  return `${String(hour12).padStart(2, '0')}:${minutes} ${suffix}`;
}

export function createDefaultOperatingHours(existingTimings?: string): HospitalOperatingHours {
  const is247 = /24\s*[/x×]\s*7|24\s*hours/i.test(String(existingTimings || ''));
  const days = {} as Record<WeekDay, HospitalDaySchedule>;
  for (const day of WEEK_DAYS) {
    if (day === 'Sun') {
      days[day] = { isOpen: true, openTime: '10:00', closeTime: '14:00' };
    } else {
      days[day] = { isOpen: true, openTime: '09:00', closeTime: '21:00' };
    }
  }
  return {
    mode: is247 ? '24_7' : 'custom',
    days,
  };
}

export function normalizeOperatingHours(
  raw?: Partial<HospitalOperatingHours> | null,
  fallbackTimings?: string
): HospitalOperatingHours {
  const defaults = createDefaultOperatingHours(fallbackTimings);
  if (!raw || typeof raw !== 'object') return defaults;

  const mode = raw.mode === '24_7' ? '24_7' : 'custom';
  const days = {} as Record<WeekDay, HospitalDaySchedule>;

  for (const day of WEEK_DAYS) {
    const candidate = raw.days?.[day];
    if (candidate && typeof candidate === 'object') {
      const openTime = isValidTime24(candidate.openTime)
        ? candidate.openTime.trim()
        : defaults.days[day].openTime;
      const closeTime = isValidTime24(candidate.closeTime)
        ? candidate.closeTime.trim()
        : defaults.days[day].closeTime;
      days[day] = {
        isOpen: Boolean(candidate.isOpen),
        openTime,
        closeTime,
      };
    } else {
      days[day] = { ...defaults.days[day] };
    }
  }

  return { mode, days };
}

/**
 * Formats structured operating hours into a crisp, call-ready summary string:
 * e.g. "24/7 Open (Emergency & OPD)" or
 * "Mon–Sat: 09:00 AM – 09:00 PM · Sun: 10:00 AM – 02:00 PM"
 */
export function formatOperatingHoursSummary(
  hours?: HospitalOperatingHours | null,
  fallbackTimings?: string
): string {
  if (!hours) {
    return String(fallbackTimings || '').trim();
  }
  if (hours.mode === '24_7') {
    return '24/7 Open (Emergency & OPD)';
  }

  type Group = {
    days: WeekDay[];
    signature: string;
    label: string;
  };

  const groups: Group[] = [];
  for (const day of WEEK_DAYS) {
    const sched = hours.days?.[day];
    const signature = sched?.isOpen
      ? `open:${sched.openTime}-${sched.closeTime}`
      : 'closed';
    const label = sched?.isOpen
      ? `${formatTime24To12(sched.openTime)} – ${formatTime24To12(sched.closeTime)}`
      : 'Closed';

    const last = groups[groups.length - 1];
    if (last && last.signature === signature) {
      last.days.push(day);
    } else {
      groups.push({ days: [day], signature, label });
    }
  }

  return groups
    .map((group) => {
      const dayRange =
        group.days.length === 1
          ? group.days[0]
          : group.days.length === 2
            ? `${group.days[0]}, ${group.days[1]}`
            : `${group.days[0]}–${group.days[group.days.length - 1]}`;
      return `${dayRange}: ${group.label}`;
    })
    .join(' · ');
}

export interface HospitalLiveOpenStatus {
  isOpen: boolean | null;
  badgeText: string;
  detailText: string;
}

const JS_DAY_TO_WEEKDAY: WeekDay[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Computes the live Open / Closed status badge for Sales Directory cards
 * and the Hospital Profile live preview.
 */
export function getHospitalLiveOpenStatus(
  hospital: Pick<Hospital, 'operatingHours' | 'timings'>,
  now: Date = new Date()
): HospitalLiveOpenStatus {
  const hours = hospital.operatingHours;
  const fallbackTimings = String(hospital.timings || '').trim();

  if (hours?.mode === '24_7' || (!hours && /24\s*[/x×]\s*7|24\s*hours/i.test(fallbackTimings))) {
    return {
      isOpen: true,
      badgeText: 'Open 24/7',
      detailText: '24/7 Open (Emergency & OPD)',
    };
  }

  if (hours?.mode === 'custom' && hours.days) {
    const todayIdx = now.getDay();
    const todayKey = JS_DAY_TO_WEEKDAY[todayIdx];
    const todaySched = hours.days[todayKey];
    const currentMin = now.getHours() * 60 + now.getMinutes();

    if (todaySched?.isOpen) {
      const openMin = time24ToMinutes(todaySched.openTime);
      const closeMin = time24ToMinutes(todaySched.closeTime);
      const isOvernight = closeMin <= openMin;
      const isCurrentlyOpen = isOvernight
        ? currentMin >= openMin || currentMin < closeMin
        : currentMin >= openMin && currentMin < closeMin;

      if (isCurrentlyOpen) {
        return {
          isOpen: true,
          badgeText: 'Open Now',
          detailText: `Open until ${formatTime24To12(todaySched.closeTime)}`,
        };
      }

      if (!isOvernight && currentMin < openMin) {
        return {
          isOpen: false,
          badgeText: 'Closed Now',
          detailText: `Opens today at ${formatTime24To12(todaySched.openTime)}`,
        };
      }
    }

    // Find next open day within the next 7 days
    for (let offset = 1; offset <= 7; offset++) {
      const nextKey = JS_DAY_TO_WEEKDAY[(todayIdx + offset) % 7];
      const nextSched = hours.days[nextKey];
      if (nextSched?.isOpen) {
        const dayWord = offset === 1 ? 'tomorrow' : nextKey;
        return {
          isOpen: false,
          badgeText: 'Closed Now',
          detailText: `Opens ${dayWord} at ${formatTime24To12(nextSched.openTime)}`,
        };
      }
    }

    return {
      isOpen: false,
      badgeText: 'Closed',
      detailText: 'Operating hours closed',
    };
  }

  if (fallbackTimings) {
    return {
      isOpen: null,
      badgeText: '',
      detailText: fallbackTimings,
    };
  }

  return {
    isOpen: null,
    badgeText: '',
    detailText: '',
  };
}

/**
 * Validates that a hospital image URL is strictly a safe uploaded raster data URL
 * (JPEG/PNG/WebP) or an https:// URL, blocking XSS / SVG / javascript: payloads.
 */
export function isSafeHospitalImageUrl(url?: string | null): boolean {
  const clean = String(url || '').trim();
  if (!clean) return false;
  if (SAFE_DATA_IMAGE_REGEX.test(clean)) return true;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validates external map links to strictly http:// or https:// protocols.
 */
export function isSafeExternalHttpUrl(url?: string | null): boolean {
  const clean = String(url || '').trim();
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Formats a clean tel: href from a display phone number.
 */
export function buildSafeTelHref(phone?: string | null): string {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
}

/**
 * Validates hospital contact numbers (supports mobile +91 numbers and landlines 7–15 digits).
 */
export function isValidHospitalContactPhone(phone?: string | null): boolean {
  const clean = String(phone || '').trim();
  if (!clean) return false;
  const digits = clean.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}
