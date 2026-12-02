// Run locally: npx tsx tests/large-property-financials.test.ts
// Pure in-memory synthetic data; no Neon connections or customer records.
import assert from 'node:assert/strict';
import { calculateBuildingFinancials, calculateApartmentFinancials } from '../src/services/financialAccounting';
import type { Apartment, Payment } from '../src/types';
import { currentCollectionMonth } from '../src/services/historicalCollections';

const buildingId = 'synthetic-village-365';
const currentMonth = currentCollectionMonth();
const apartments: Apartment[] = Array.from({ length: 365 }, (_, i) => ({
  id: 'villa-' + (i + 1),
  buildingId,
  unitNumber: String(i + 1),
  floor: 0,
  residentName: 'ساكن تجريبي',
  residentPhone: '',
  isOwner: true,
  monthlyFee: 100,
  status: 'pending',
  overdueMonths: 1,
  collectionStartMonth: currentMonth,
}));
const payments: Payment[] = apartments.flatMap((apartment) =>
  Array.from({ length: 12 }, (_, monthIndex) => ({
    id: apartment.id + '-receipt-' + monthIndex,
    apartmentId: apartment.id,
    buildingId,
    unitNumber: apartment.unitNumber,
    residentName: apartment.residentName,
    amount: 100,
    date: currentMonth + '-01',
    month: currentMonth,
    method: 'cash',
    recordedAt: new Date().toISOString(),
  }))
);
const start = performance.now();
const summary = calculateBuildingFinancials(buildingId, apartments, payments);
const elapsed = performance.now() - start;
assert.equal(summary.totalUnits, 365);
assert.equal(summary.totalExpectedDues, 365 * 100);
assert.equal(summary.totalCollected, 365 * 12 * 100);
assert.equal(summary.totalRemaining, 0);
assert.equal(summary.totalCreditBalance, 365 * 11 * 100);
assert.equal(summary.paidCount, 365);
assert.equal(summary.outstandingCount, 0);
assert.equal(summary.collectionRate, 100);
// A different monthly ledger state must count unpaid villas accurately.
const onlyFirstVilla = calculateBuildingFinancials(buildingId, apartments, payments.filter(p => p.apartmentId === 'villa-1'));
assert.equal(onlyFirstVilla.outstandingCount, 364);
assert.equal(onlyFirstVilla.totalCollected, 1200);

// Verify the grouped-ledger implementation matches direct per-unit accounting.
const reference = apartments.map(a => calculateApartmentFinancials(a, payments));
assert.equal(summary.totalCollected, reference.reduce((n, value) => n + value.totalPaid, 0));
assert.equal(summary.totalRemaining, reference.reduce((n, value) => n + value.remaining, 0));
const isolated = calculateBuildingFinancials('different-building', apartments, payments);
assert.equal(isolated.totalUnits, 0);
console.log('365 units / 4,380 receipts: financial checks passed in ' + elapsed.toFixed(1) + ' ms (synthetic only)');
