import assert from 'node:assert/strict';
import test from 'node:test';
import type { Doctor, Hospital } from '../types/hms';
import {
  evaluateManualBudgetFit,
  extractSalesHospitalArea,
  filterSalesDirectoryHospitals,
  getDynamicHospitalAreas,
  parseManualBudget,
  resolveDefaultHospitalBookingDoctor,
} from './salesDirectoryLogic';

const sampleHospitals: Hospital[] = [
  {
    id: 'h-athree',
    name: 'Athree Hospital',
    code: 'ATH-335',
    address: 'No. 24, 1st Cross, Club Road, Vijayanagar, Bengaluru - 560040',
    phone: '+91 74835 50200',
    contactPerson: 'Front Desk',
    status: 'active',
    treatments: [
      {
        id: 't-1',
        hospitalId: 'h-athree',
        name: 'Hernia',
        department: 'General Surgery',
        minPrice: 120000,
        maxPrice: 120000,
      },
      {
        id: 't-2',
        hospitalId: 'h-athree',
        name: 'Gallstones',
        department: 'General Surgery',
        minPrice: 40000,
        maxPrice: 100000,
      },
      {
        id: 't-3',
        hospitalId: 'h-athree',
        name: 'Uterine Fibroids',
        department: 'Gynaecology',
        minPrice: 165000,
        maxPrice: 185000,
      },
    ],
  },
  {
    id: 'h-revive',
    name: 'Revive Healthcare Hospital',
    code: 'REV-659',
    address: 'No. 18, Gandhi Bazaar Main Road, Basavanagudi, Bengaluru - 560004',
    phone: '+91 89510 16007',
    contactPerson: 'Front Desk',
    status: 'active',
    treatments: [
      {
        id: 't-4',
        hospitalId: 'h-revive',
        name: 'Hernia',
        department: 'General Surgery',
        minPrice: 85000,
        maxPrice: 100000,
      },
      {
        id: 't-5',
        hospitalId: 'h-revive',
        name: 'Piles',
        department: 'General Surgery',
        minPrice: 35000,
        maxPrice: 50000,
      },
    ],
  },
  {
    id: 'h-apex',
    name: 'Apex Care Hospital',
    code: 'APX-101',
    area: 'Indiranagar',
    city: 'Bengaluru',
    address: '100 Feet Road, Indiranagar, Bengaluru',
    phone: '+91 99001 11223',
    contactPerson: 'Admin',
    status: 'active',
    treatments: [
      {
        id: 't-6',
        hospitalId: 'h-apex',
        name: 'Appendix',
        department: 'General Surgery',
        minPrice: 65000,
        maxPrice: 75000,
      },
    ],
  },
];

const sampleDoctors: Doctor[] = [
  {
    id: 'd-1',
    hospitalId: 'h-athree',
    name: 'Dr. Anantha Krishna',
    department: 'General Surgery',
    specialization: 'Laparoscopic & General Surgeon',
    phone: '+919900000001',
    availabilityStatus: 'Available',
  },
  {
    id: 'd-2',
    hospitalId: 'h-athree',
    name: 'Dr. Madhuri Joshi',
    department: 'Gynaecology',
    specialization: 'OB/GYN',
    phone: '+919900000002',
    availabilityStatus: 'Available',
  },
  {
    id: 'd-3',
    hospitalId: 'h-revive',
    name: 'Dr. Sridhar C.N',
    department: 'General Surgery',
    specialization: 'Laparoscopic Specialist',
    phone: '+919900000003',
    availabilityStatus: 'Available',
  },
];

test('parseManualBudget strips commas, spaces, and symbols cleanly', () => {
  assert.equal(parseManualBudget('60000'), 60000);
  assert.equal(parseManualBudget('60,000'), 60000);
  assert.equal(parseManualBudget(' ₹ 1,25,000 '), 125000);
  assert.equal(parseManualBudget(''), null);
  assert.equal(parseManualBudget('0'), null);
  assert.equal(parseManualBudget('abc'), null);
});

test('evaluateManualBudgetFit handles range-based min_cost <= budget matching and status labels', () => {
  const inRange = evaluateManualBudgetFit({ min: 40000, max: 100000 }, 60000);
  assert.equal(inRange.matches, true);
  assert.equal(inRange.fitType, 'fits_range');
  assert.equal(inRange.label, 'Fits ₹60,000 budget');

  const underBudget = evaluateManualBudgetFit({ min: 35000, max: 50000 }, 60000);
  assert.equal(underBudget.matches, true);
  assert.equal(underBudget.fitType, 'under_budget');
  assert.equal(underBudget.label, 'Under ₹60,000 budget');

  const overBudget = evaluateManualBudgetFit({ min: 85000, max: 120000 }, 60000);
  assert.equal(overBudget.matches, false);
  assert.equal(overBudget.fitType, 'over_budget');
  assert.equal(overBudget.label, '');
});

test('extractSalesHospitalArea parses locality & city cleanly from full street addresses and explicit fields', () => {
  assert.equal(extractSalesHospitalArea(sampleHospitals[0]), 'Vijayanagar, Bengaluru');
  assert.equal(extractSalesHospitalArea(sampleHospitals[1]), 'Basavanagudi, Bengaluru');
  assert.equal(extractSalesHospitalArea(sampleHospitals[2]), 'Indiranagar, Bengaluru');

  const { areas, commonCity } = getDynamicHospitalAreas(sampleHospitals);
  assert.equal(commonCity, 'Bengaluru');
  assert.deepEqual(areas, [
    'Basavanagudi, Bengaluru',
    'Indiranagar, Bengaluru',
    'Vijayanagar, Bengaluru',
  ]);
});

test('strict treatment isolation + normal manual budget matching shows only hospitals within budget', () => {
  // Hernia with 90000 budget:
  // Athree Hernia is 120k (excluded)
  // Revive Hernia is 85k-100k (included, Fits ₹90,000 budget)
  const query = filterSalesDirectoryHospitals(sampleHospitals, sampleDoctors, {
    treatmentQuery: 'Hernia',
    selectedArea: 'all',
    patientBudget: 90000,
  });

  assert.equal(query.isBudgetFallback, false);
  assert.equal(query.lowestMinCost, null);
  assert.equal(query.hospitals.length, 1);
  assert.equal(query.hospitals[0].hospital.code, 'REV-659');
  assert.equal(query.hospitals[0].isTreatmentSearchActive, true);
  assert.equal(query.hospitals[0].matchedTreatments.length, 1);
  assert.equal(query.hospitals[0].matchedTreatments[0].budgetFitLabel, 'Fits ₹90,000 budget');
});

test('smart Lowest Available Option fallback triggers when budget is below all matching surgery costs', () => {
  // Hernia with 4000 budget -> zero hospitals <= 4000; cheapest Hernia is Revive at ₹85,000
  const herniaFallback = filterSalesDirectoryHospitals(sampleHospitals, sampleDoctors, {
    treatmentQuery: 'Hernia',
    selectedArea: 'all',
    patientBudget: 4000,
  });

  assert.equal(herniaFallback.isBudgetFallback, true);
  assert.equal(herniaFallback.lowestMinCost, 85000);
  assert.equal(herniaFallback.hospitals.length, 1);
  assert.equal(herniaFallback.hospitals[0].hospital.code, 'REV-659');
  assert.equal(herniaFallback.hospitals[0].isBudgetFallback, true);
  assert.equal(herniaFallback.hospitals[0].matchedTreatments.length, 1);
  assert.equal(
    herniaFallback.hospitals[0].matchedTreatments[0].budgetFitLabel,
    'Lowest Available Option • Starts at ₹85,000'
  );

  // Empty treatment with 4000 budget -> cheapest overall procedure is Revive Piles at ₹35,000
  const allTreatmentsFallback = filterSalesDirectoryHospitals(sampleHospitals, sampleDoctors, {
    treatmentQuery: '',
    selectedArea: 'all',
    patientBudget: 4000,
  });

  assert.equal(allTreatmentsFallback.isBudgetFallback, true);
  assert.equal(allTreatmentsFallback.lowestMinCost, 35000);
  assert.equal(allTreatmentsFallback.hospitals.length, 1);
  assert.equal(allTreatmentsFallback.hospitals[0].hospital.code, 'REV-659');
  const matchingFallbackPills = allTreatmentsFallback.hospitals[0].allTreatments.filter(
    (t) => t.matchesBudget
  );
  assert.equal(matchingFallbackPills.length, 1);
  assert.equal(matchingFallbackPills[0].treatment.name, 'Piles');
  assert.equal(
    matchingFallbackPills[0].budgetFitLabel,
    'Lowest Available Option • Starts at ₹35,000'
  );

  // Non-existent treatment with low budget -> still returns empty (no fallback when treatment doesn't exist)
  const missingTreatment = filterSalesDirectoryHospitals(sampleHospitals, sampleDoctors, {
    treatmentQuery: 'Nonexistent Procedure',
    selectedArea: 'all',
    patientBudget: 4000,
  });
  assert.equal(missingTreatment.isBudgetFallback, false);
  assert.equal(missingTreatment.hospitals.length, 0);
});

test('supports single-filter Area, synonym Treatment, and default doctor resolution', () => {
  const areaOnly = filterSalesDirectoryHospitals(sampleHospitals, sampleDoctors, {
    treatmentQuery: '',
    selectedArea: 'Basavanagudi, Bengaluru',
    patientBudget: null,
  });
  assert.equal(areaOnly.isBudgetFallback, false);
  assert.equal(areaOnly.hospitals.length, 1);
  assert.equal(areaOnly.hospitals[0].hospital.code, 'REV-659');

  const appendicitis = filterSalesDirectoryHospitals(sampleHospitals, sampleDoctors, {
    treatmentQuery: 'Appendicitis',
    selectedArea: 'all',
    patientBudget: 70000,
  });
  assert.equal(appendicitis.isBudgetFallback, false);
  assert.equal(appendicitis.hospitals.length, 1);
  assert.equal(appendicitis.hospitals[0].hospital.code, 'APX-101');
  assert.equal(
    appendicitis.hospitals[0].matchedTreatments[0].budgetFitLabel,
    'Fits ₹70,000 budget'
  );

  const athreeDoctors = sampleDoctors.filter((d) => d.hospitalId === 'h-athree');
  const fibroidTreatment = sampleHospitals[0].treatments![2];
  const matched = resolveDefaultHospitalBookingDoctor(athreeDoctors, fibroidTreatment);
  assert.equal(matched?.name, 'Dr. Madhuri Joshi');
});
