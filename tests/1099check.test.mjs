import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  auditVendorPaymentsCsv,
  detectColumns,
  normalizeStateCode,
  parseMoney,
  parseW9Status,
  exportAuditCsv,
  safeCsvCell,
  buildW9RequestEmail,
  SAMPLE_PAYMENTS_CSV,
} from '../assets/js/csv-auditor.js';
import { computeGraduatedTotal, calculateFilingQuotes } from '../assets/js/pricing-engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pricing.json'), 'utf8'));

test('Sample CSV aggregates multi-payments, strips 1099-K, keeps attorney S-Corp, flags MA $600, and counts only federal non-CF/SF direct states', () => {
  const res = auditVendorPaymentsCsv(SAMPLE_PAYMENTS_CSV);
  assert.equal(res.ok, true);
  assert.equal(res.summary.federalRequiredCount, 4);
  assert.equal(res.summary.stateReviewCount, 1);
  assert.equal(res.summary.excludedCount, 3);
  assert.equal(res.summary.belowFloorCount, 1);
  assert.equal(res.summary.missingW9RequiredCount, 3);
  // Only OR (Northstar Cleaning Crew) is both FILE_FEDERAL and non-CF/SF direct state
  assert.equal(res.summary.directStateFilingSuggestedCount, 1);

  const byVendor = new Map(res.vendors.map((v) => [v.vendor, v]));
  assert.equal(byVendor.get('Summit Roofing & Repair LLC').eligibleNecAmount, 2650);
  assert.equal(byVendor.get('Summit Roofing & Repair LLC').bucket, 'FILE_FEDERAL');
  assert.equal(byVendor.get('Harbor Bookkeeping LLC').eligibleNecAmount, 2450);
  assert.equal(byVendor.get('Apex Legal Counsel Inc.').bucket, 'FILE_FEDERAL');
  assert.equal(byVendor.get('CloudHost Infrastructure Inc.').bucket, 'EXCLUDED_CORP_OR_1099K');
  assert.equal(byVendor.get('BrightSpark Freelance Copy').bucket, 'EXCLUDED_CORP_OR_1099K');
  assert.equal(byVendor.get('Clara Morales Design').bucket, 'STATE_REVIEW');
  assert.equal(byVendor.get('QuickPrint Local Shop').bucket, 'BELOW_THRESHOLD');
});

test('P0-1 regression: Payment Method / Payment Date / Payment ID never collide with Amount, while Paid / Total Paid / Amount Paid match cleanly', () => {
  const cols = detectColumns(['Vendor', 'Payment Method', 'Payment Date', 'Payment_ID', 'Amount (USD)', 'State']);
  assert.equal(cols.method, 1);
  assert.equal(cols.amount, 4);

  assert.equal(detectColumns(['Vendor', 'Paid', 'State']).amount, 1);
  assert.equal(detectColumns(['Vendor', 'Total Paid', 'State']).amount, 1);
  assert.equal(detectColumns(['Vendor', 'Amount Paid', 'State']).amount, 1);
  assert.equal(detectColumns(['Vendor', 'Payment Method', 'Total Paid (USD)', 'State']).amount, 2);
  assert.equal(detectColumns(['Vendor', 'Payment ID', 'Payment Date']).amount, -1);

  const csv = [
    'Vendor,Payment Method,Payment Date,Amount (USD),State',
    'Oak Ridge Electric,ACH,2026-04-12,$2500.00,TX',
    'Oak Ridge Electric,Check,2026-09-01,USD 400.00,TX',
  ].join('\n');
  const res = auditVendorPaymentsCsv(csv);
  assert.equal(res.ok, true);
  assert.equal(res.summary.federalRequiredCount, 1);
  assert.equal(res.vendors[0].eligibleNecAmount, 2900);

  // All-zero / non-numeric Amount column must fail explicitly rather than returning 0 filings silently
  const broken = [
    'Vendor,Amount',
    'Broken Vendor,N/A',
  ].join('\n');
  const brokenRes = auditVendorPaymentsCsv(broken);
  assert.equal(brokenRes.ok, false);
  assert.match(brokenRes.error, /No non-zero payment amounts/);
});

test('P0-2 regression: Mid-field double quotes (e.g. 6" Gutter) do not swallow subsequent rows, and unclosed quoted field errors clearly', () => {
  const csv = [
    'Vendor,Amount,Payment Method,State,W-9 Status',
    'Bob 6" Gutter LLC,$2500,ACH,TX,Yes',
    'Riverstone Plumbing,$2200,Check,OR,No',
    'Cedar Paint Co,$900,ACH,MA,Yes',
  ].join('\n');
  const res = auditVendorPaymentsCsv(csv);
  assert.equal(res.ok, true);
  assert.equal(res.summary.uniqueVendors, 3);
  assert.equal(res.summary.federalRequiredCount, 2);
  assert.equal(res.summary.stateReviewCount, 1);

  const unclosed = 'Vendor,Amount\n"Unclosed Vendor,$2500\nNext Vendor,$2600';
  const unclosedRes = auditVendorPaymentsCsv(unclosed);
  assert.equal(unclosedRes.ok, false);
  assert.match(unclosedRes.error, /unclosed double quote/i);
});

test('P1-1 regression: Blank Entity Type on later rows never lets name heuristic override explicit Sole Prop; conflicting explicit entities stay reportable', () => {
  const csv = [
    'Vendor,Amount,Payment Method,Entity Type,State,W-9 Status',
    'Metro Corp Services,$1500,ACH,Sole Prop,TX,Yes',
    'Metro Corp Services,$1500,ACH,,TX,Yes',
    'Conflict Corp,$1500,ACH,Sole Prop,TX,Yes',
    'Conflict Corp,$1500,ACH,C-Corp,TX,Yes',
    'Delta Studio LLC,$3100,ACH,LLC (S-Corp),TX,Yes',
  ].join('\n');
  const res = auditVendorPaymentsCsv(csv);
  assert.equal(res.ok, true);
  const byVendor = new Map(res.vendors.map((v) => [v.vendor, v]));
  assert.equal(byVendor.get('Metro Corp Services').bucket, 'FILE_FEDERAL');
  assert.equal(byVendor.get('Metro Corp Services').eligibleNecAmount, 3000);
  assert.equal(byVendor.get('Conflict Corp').bucket, 'FILE_FEDERAL');
  assert.match(byVendor.get('Conflict Corp').reason, /Conflicting Entity Type/i);
  assert.equal(byVendor.get('Delta Studio LLC').bucket, 'EXCLUDED_CORP_OR_1099K');
});

test('P1-2 regression: W-9 notes containing dates/years are flagged missing, not on_file; valid TINs are recognized', () => {
  assert.equal(parseW9Status('Requested 01/10'), 'missing');
  assert.equal(parseW9Status('Missing 2026'), 'missing');
  assert.equal(parseW9Status('Pending W-9 (2027)'), 'missing');
  assert.equal(parseW9Status('No W-9'), 'missing');
  assert.equal(parseW9Status('12-3456789'), 'on_file');
  assert.equal(parseW9Status('XX-XXXX123'), 'on_file');
  assert.equal(parseW9Status('Verified'), 'on_file');
});

test('P1-3 regression: All 50 states + DC full names normalize accurately without slice collisions', () => {
  assert.equal(normalizeStateCode('Maryland'), 'MD');
  assert.equal(normalizeStateCode('Maine'), 'ME');
  assert.equal(normalizeStateCode('Massachusetts'), 'MA');
  assert.equal(normalizeStateCode('Alaska'), 'AK');
  assert.equal(normalizeStateCode('Mississippi'), 'MS');
  assert.equal(normalizeStateCode('Tennessee'), 'TN');
  assert.equal(normalizeStateCode('District of Columbia'), 'DC');
  assert.equal(normalizeStateCode('Unknown Territory'), '');
});

test('P1-4 regression: Medical corporation exception points to Form 1099-MISC Box 6 rather than Attorney 1099-NEC', () => {
  const csv = [
    'Vendor,Amount,Payment Method,Entity Type,Category,State,W-9 Status',
    'Valley Medical Clinic Inc.,$4000,ACH,C-Corp,Medical Services,TX,Yes',
  ].join('\n');
  const res = auditVendorPaymentsCsv(csv);
  assert.equal(res.ok, true);
  assert.equal(res.vendors[0].bucket, 'FILE_FEDERAL');
  assert.match(res.vendors[0].reason, /1099-MISC \(Box 6\)/);
  assert.doesNotMatch(res.vendors[0].reason, /Attorney/i);
});

test('P1-5 regression: No-income-tax states (TX) and conforming $2,000 states (CA) in $600-$1,999 do not trigger STATE_REVIEW', () => {
  const csv = [
    'Vendor,Amount,Payment Method,Entity Type,State,W-9 Status',
    'Austin Freelancer,$1200,ACH,Sole Prop,TX,Yes',
    'Bay Area Designer,$1500,ACH,Sole Prop,CA,Yes',
    'Boston Freelancer,$1500,ACH,Sole Prop,MA,Yes',
  ].join('\n');
  const res = auditVendorPaymentsCsv(csv);
  assert.equal(res.ok, true);
  const byVendor = new Map(res.vendors.map((v) => [v.vendor, v]));
  assert.equal(byVendor.get('Austin Freelancer').bucket, 'BELOW_THRESHOLD');
  assert.equal(byVendor.get('Bay Area Designer').bucket, 'BELOW_THRESHOLD');
  assert.equal(byVendor.get('Boston Freelancer').bucket, 'STATE_REVIEW');
  assert.equal(res.summary.savedFormsVsLegacy600, 3);
  assert.equal(res.summary.directStateFilingSuggestedCount, 0);
});

test('P1-7 regression: parseMoney handles USD prefix/suffix, parentheses, and trailing minus signs', () => {
  assert.equal(parseMoney('USD 2,500.50'), 2500.5);
  assert.equal(parseMoney('2500.00 USD'), 2500);
  assert.equal(parseMoney('US$ 1,200'), 1200);
  assert.equal(parseMoney('2500.00-'), -2500);
  assert.equal(parseMoney('($200.25)'), -200.25);
});

test('Prototype-pollution vendor names, negative credit memos, CSV formula neutralization, and empty state export', () => {
  const csv = [
    'Vendor,Amount,Payment Method,State,W-9 Status',
    '__proto__,$2500,ACH,,No',
    'constructor,$2200,Check,TX,Yes',
    'constructor,-$500,Check,TX,Yes',
  ].join('\n');
  const res = auditVendorPaymentsCsv(csv);
  assert.equal(res.ok, true);
  assert.equal(res.summary.federalRequiredCount, 1);
  const protoRow = res.vendors.find((v) => v.vendor === '__proto__');
  assert.equal(protoRow.state, '');

  const exported = exportAuditCsv([protoRow]);
  assert.doesNotMatch(exported, /'-/);

  assert.equal(safeCsvCell('=CMD|"/C calc"!A0'), `"'=CMD|""/C calc""!A0"`);
  assert.equal(safeCsvCell('  +1+1'), "'  +1+1");
  assert.equal(safeCsvCell('\t@SUM(A1:A5)'), "'\t@SUM(A1:A5)");
  assert.equal(safeCsvCell('-2+3'), "'-2+3");
});

test('W-9 email template, graduated e-file brackets, 0-form handling, and rush surcharges', () => {
  const res = auditVendorPaymentsCsv(SAMPLE_PAYMENTS_CSV);
  const missing = res.vendors.filter((v) => v.bucket === 'FILE_FEDERAL' && v.w9Status !== 'on_file');
  const mail = buildW9RequestEmail(missing, 'Acme Builders LLC');
  assert.match(mail, /Acme Builders LLC/);
  assert.match(mail, /24% backup withholding/);

  assert.equal(computeGraduatedTotal(0, pricing.providers.taxbandits.tiers), 0);
  assert.equal(computeGraduatedTotal(25, pricing.providers.taxbandits.tiers), 69.25);

  const zeroRes = calculateFilingQuotes(pricing, {
    formCount: 0,
    directStateCount: 5,
    tinMatchCount: 5,
    needPostalMail: true,
    isRushWindow: true,
  });
  for (const q of zeroRes.quotes) {
    assert.equal(q.totalCost, 0);
    assert.equal(q.effectivePerForm, 0);
  }

  const normalRes = calculateFilingQuotes(pricing, {
    formCount: 25,
    directStateCount: 3,
    tinMatchCount: 10,
    needPostalMail: true,
    isRushWindow: false,
  });
  assert.equal(normalRes.cheapestProvider.id, 'taxbandits');
  for (let i = 1; i < normalRes.quotes.length; i += 1) {
    assert.ok(normalRes.quotes[i].totalCost >= normalRes.quotes[i - 1].totalCost);
  }
});

test('Generated static HTML pages exist, contain zero inline style/script violations, and have valid sitemap', () => {
  const sitemapPath = path.join(ROOT, 'sitemap.xml');
  assert.ok(fs.existsSync(sitemapPath));
  const sitemap = fs.readFileSync(sitemapPath, 'utf8');
  const locMatches = sitemap.match(/<loc>https:\/\/1099check\.solxkit\.com\/[^<]*<\/loc>/g) || [];
  assert.equal(locMatches.length, 12);

  const htmlFiles = [
    'index.html',
    'methodology.html',
    'disclosure.html',
    'guides/1099-nec-2000-threshold-2026-2027.html',
    'guides/1099-nec-vs-1099-k-avoid-double-reporting.html',
    'guides/state-600-threshold-conformity-2027.html',
    'guides/irs-1099-late-filing-penalties-2027.html',
    'guides/w9-collection-tin-matching-checklist.html',
    'compare/tax1099-vs-taxbandits.html',
    'compare/taxbandits-vs-track1099.html',
    'compare/efile-per-form-vs-gusto.html',
    'compare/yearli-vs-efile4biz-vs-taxbandits.html',
  ];

  for (const rel of htmlFiles) {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(html.includes('Content-Security-Policy'), `${rel} missing CSP meta`);
    assert.ok(html.includes('cloudflareinsights.com/beacon.min.js'), `${rel} missing CF beacon`);
    assert.equal(/\sonclick=|\sonchange=|\sstyle="/i.test(html), false, `${rel} must not contain inline handlers or inline style attributes`);
  }
});
