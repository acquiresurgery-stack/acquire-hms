import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeTelHref,
  createDefaultOperatingHours,
  formatOperatingHoursSummary,
  getHospitalLiveOpenStatus,
  isSafeExternalHttpUrl,
  isSafeHospitalImageUrl,
  isValidHospitalContactPhone,
  normalizeOperatingHours,
} from './hospitalProfileLogic';

describe('hospitalProfileLogic', () => {
  it('formats 24/7 and custom grouped operating hours summaries cleanly', () => {
    const hours247 = createDefaultOperatingHours('24/7 Open');
    assert.equal(hours247.mode, '24_7');
    assert.equal(formatOperatingHoursSummary(hours247), '24/7 Open (Emergency & OPD)');

    const customHours = createDefaultOperatingHours();
    assert.equal(customHours.mode, 'custom');
    assert.equal(
      formatOperatingHoursSummary(customHours),
      'Mon–Sat: 09:00 AM – 09:00 PM · Sun: 10:00 AM – 02:00 PM'
    );

    const sundayClosed = normalizeOperatingHours({
      mode: 'custom',
      days: {
        ...customHours.days,
        Sun: { isOpen: false, openTime: '10:00', closeTime: '14:00' },
      },
    });
    assert.equal(
      formatOperatingHoursSummary(sundayClosed),
      'Mon–Sat: 09:00 AM – 09:00 PM · Sun: Closed'
    );
  });

  it('computes live open and closed status accurately across times and closed days', () => {
    const open247 = getHospitalLiveOpenStatus({
      operatingHours: createDefaultOperatingHours('24/7'),
      timings: '24/7 Open (Emergency & OPD)',
    });
    assert.equal(open247.isOpen, true);
    assert.equal(open247.badgeText, 'Open 24/7');

    const customHours = createDefaultOperatingHours();
    customHours.days.Sun = { isOpen: false, openTime: '10:00', closeTime: '14:00' };

    // Monday 11:30 AM -> Open Now
    const mondayMorning = new Date(2026, 11, 14, 11, 30, 0); // Mon Dec 14 2026
    const openStatus = getHospitalLiveOpenStatus(
      { operatingHours: customHours, timings: '' },
      mondayMorning
    );
    assert.equal(openStatus.isOpen, true);
    assert.equal(openStatus.badgeText, 'Open Now');
    assert.equal(openStatus.detailText, 'Open until 09:00 PM');

    // Monday 07:30 AM -> Closed Now, opens today at 09:00 AM
    const mondayEarly = new Date(2026, 11, 14, 7, 30, 0);
    const earlyStatus = getHospitalLiveOpenStatus(
      { operatingHours: customHours, timings: '' },
      mondayEarly
    );
    assert.equal(earlyStatus.isOpen, false);
    assert.equal(earlyStatus.badgeText, 'Closed Now');
    assert.equal(earlyStatus.detailText, 'Opens today at 09:00 AM');

    // Sunday 11:00 AM (Sun closed) -> Closed Now, opens tomorrow at 09:00 AM
    const sundayMidday = new Date(2026, 11, 13, 11, 0, 0); // Sun Dec 13 2026
    const sundayStatus = getHospitalLiveOpenStatus(
      { operatingHours: customHours, timings: '' },
      sundayMidday
    );
    assert.equal(sundayStatus.isOpen, false);
    assert.equal(sundayStatus.badgeText, 'Closed Now');
    assert.equal(sundayStatus.detailText, 'Opens tomorrow at 09:00 AM');
  });

  it('validates hospital image URLs strictly against XSS/SVG/javascript payloads', () => {
    assert.equal(
      isSafeHospitalImageUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA'),
      true
    );
    assert.equal(
      isSafeHospitalImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
      true
    );
    assert.equal(
      isSafeHospitalImageUrl('data:image/webp;base64,UklGRh4AAABXRUJQ'),
      true
    );
    assert.equal(
      isSafeHospitalImageUrl('https://cdn.example.com/hospital-logo.png'),
      true
    );

    assert.equal(
      isSafeHospitalImageUrl('data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4='),
      false
    );
    assert.equal(isSafeHospitalImageUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHospitalImageUrl('data:text/html;base64,PGh0bWw+'), false);
    assert.equal(isSafeHospitalImageUrl('http://insecure.example.com/logo.png'), false);
    assert.equal(isSafeHospitalImageUrl(''), false);
  });

  it('validates external Google Maps URLs and phone numbers safely', () => {
    assert.equal(isSafeExternalHttpUrl('https://maps.google.com/?q=Vijayanagar'), true);
    assert.equal(isSafeExternalHttpUrl('http://maps.google.com/?q=Vijayanagar'), true);
    assert.equal(isSafeExternalHttpUrl('javascript:alert(1)'), false);
    assert.equal(isSafeExternalHttpUrl('data:text/html,hello'), false);

    assert.equal(isValidHospitalContactPhone('+91 74835 50200'), true);
    assert.equal(isValidHospitalContactPhone('080-23456789'), true);
    assert.equal(isValidHospitalContactPhone('12345'), false);
    assert.equal(isValidHospitalContactPhone(''), false);

    assert.equal(buildSafeTelHref('+91 74835 50200'), 'tel:+917483550200');
    assert.equal(buildSafeTelHref(''), '');
  });
});
