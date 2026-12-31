/**
 * 1099Check — 100% Browser-Local Form 1099-NEC ($2,000 Threshold) CSV Auditor
 *
 * Pure ES module with zero external dependencies and zero network calls.
 * Designed to run both in browser RAM (even completely offline) and in Node.js unit tests.
 */

export const FEDERAL_THRESHOLD_2026 = 2000;
export const LEGACY_AND_STATE_THRESHOLD = 600;

// States where $600-$1,999.99 payments still warrant checking state-level $600 rules
export const NON_CONFORMING_STATE_WATCH = new Set([
  'MA', 'OR', 'VT', 'NJ', 'DC', 'MS', 'WI',
]);

// States known to require direct state 1099-NEC submission outside federal CF/SF forwarding
export const DIRECT_STATE_NON_CFSF = new Set([
  'OR', 'PA', 'VT', 'IA', 'KY', 'NY', 'VA', 'WV',
]);

// States explicitly confirmed to conform to the $2,000 2026 federal 1099-NEC threshold
export const CONFORMING_2000_STATES = new Set([
  'CA',
]);

export const NO_INCOME_TAX_STATES = new Set([
  'AK', 'FL', 'NV', 'NH', 'SD', 'TN', 'TX', 'WA', 'WY',
]);

const US_STATE_CODES = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
  'DC',
]);

const US_STATE_NAME_TO_CODE = new Map([
  ['ALABAMA', 'AL'],
  ['ALASKA', 'AK'],
  ['ARIZONA', 'AZ'],
  ['ARKANSAS', 'AR'],
  ['CALIFORNIA', 'CA'],
  ['COLORADO', 'CO'],
  ['CONNECTICUT', 'CT'],
  ['DELAWARE', 'DE'],
  ['FLORIDA', 'FL'],
  ['GEORGIA', 'GA'],
  ['HAWAII', 'HI'],
  ['IDAHO', 'ID'],
  ['ILLINOIS', 'IL'],
  ['INDIANA', 'IN'],
  ['IOWA', 'IA'],
  ['KANSAS', 'KS'],
  ['KENTUCKY', 'KY'],
  ['LOUISIANA', 'LA'],
  ['MAINE', 'ME'],
  ['MARYLAND', 'MD'],
  ['MASSACHUSETTS', 'MA'],
  ['MICHIGAN', 'MI'],
  ['MINNESOTA', 'MN'],
  ['MISSISSIPPI', 'MS'],
  ['MISSOURI', 'MO'],
  ['MONTANA', 'MT'],
  ['NEBRASKA', 'NE'],
  ['NEVADA', 'NV'],
  ['NEW HAMPSHIRE', 'NH'],
  ['NEW JERSEY', 'NJ'],
  ['NEW MEXICO', 'NM'],
  ['NEW YORK', 'NY'],
  ['NORTH CAROLINA', 'NC'],
  ['NORTH DAKOTA', 'ND'],
  ['OHIO', 'OH'],
  ['OKLAHOMA', 'OK'],
  ['OREGON', 'OR'],
  ['PENNSYLVANIA', 'PA'],
  ['RHODE ISLAND', 'RI'],
  ['SOUTH CAROLINA', 'SC'],
  ['SOUTH DAKOTA', 'SD'],
  ['TENNESSEE', 'TN'],
  ['TEXAS', 'TX'],
  ['UTAH', 'UT'],
  ['VERMONT', 'VT'],
  ['VIRGINIA', 'VA'],
  ['WASHINGTON', 'WA'],
  ['WEST VIRGINIA', 'WV'],
  ['WISCONSIN', 'WI'],
  ['WYOMING', 'WY'],
  ['DISTRICT OF COLUMBIA', 'DC'],
  ['WASHINGTON DC', 'DC'],
  ['WASHINGTON D.C.', 'DC'],
]);

const CARD_OR_1099K_PATTERN = /\b(credit\s*card|debit\s*card|visa|mastercard|amex|american\s*express|discover|paypal|venmo|stripe|square|shopify\s*pay|apple\s*pay|google\s*pay|third[\s-]*party|tps[oe]|1099[\s-]*k|card)\b/i;

const NON_CORP_EXPLICIT_PATTERN = /\b(sole\s*prop|sole\s*proprietor|individual|partnership|single[\s-]*member\s*llc|disregarded)\b/i;
const CORP_EXEMPT_PATTERN = /\b(c[\s-]*corp|s[\s-]*corp|corporation|inc\.?|corp\.?)\b/i;

const LEGAL_PATTERN = /\b(attorney|lawyer|legal|law\s*firm|counsel|esquire|esq\.?|litigation)\b/i;
const MEDICAL_PATTERN = /\b(medical|healthcare|health\s*care|clinic|hospital|physician|dental|dentist|chiropractic)\b/i;

const W9_MISSING_SUBSTRING_PATTERN = /\b(missing|pending|requested|need|needed|no\s*w[\s-]*9|incomplete|unverified|none|not\s*received|awaiting|todo)\b/i;
const W9_MISSING_EXACT_PATTERN = /^(no|n|false|0)$/i;
const W9_ON_FILE_EXACT_PATTERN = /^(yes|y|true|1|received|verified|complete|completed|on\s*file|valid|ok|done)$/i;
const W9_TIN_PATTERN = /^(?:\d{2}-\d{7}|\d{3}-\d{2}-\d{4}|\d{9}|[x*]{2,3}-?[x*]{2,4}-?\d{3,4})$/i;

/**
 * RFC-4180 CSV parser supporting quoted fields, embedded commas, escaped quotes, and CRLF/LF.
 * Only enters quoted mode when `"` opens an empty field; mid-field quotes (e.g. `Bob 6" Gutter LLC`)
 * are preserved as literal characters rather than swallowing subsequent rows.
 */
export function parseCsvStrict(rawText) {
  const text = String(rawText ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    return {
      rows: [],
      unclosedQuote: true,
    };
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return {
    rows: rows.filter((r) => r.some((cell) => String(cell).trim() !== '')),
    unclosedQuote: false,
  };
}

export function parseCsvRows(rawText) {
  return parseCsvStrict(rawText).rows;
}

/**
 * Parses currency strings such as "$1,250.50", "(300.00)", "-45.20", "USD 2,500.00", "2500.00-".
 */
export function parseMoney(value) {
  let raw = String(value ?? '').trim();
  if (!raw) return 0;

  let isNegative = false;
  if (/^\(.*\)$/.test(raw)) {
    isNegative = true;
    raw = raw.slice(1, -1).trim();
  }

  // Strip leading/trailing currency tokens (USD / US$)
  raw = raw.replace(/^(?:us\$|usd)\s*/i, '').replace(/\s*(?:us\$|usd)$/i, '').trim();

  // Support trailing minus (common in bank/ERP exports like "2500.00-")
  if (raw.endsWith('-')) {
    isNegative = true;
    raw = raw.slice(0, -1).trim();
  } else if (raw.startsWith('-')) {
    isNegative = true;
    raw = raw.slice(1).trim();
  } else if (raw.startsWith('+')) {
    raw = raw.slice(1).trim();
  }

  const cleaned = raw.replace(/[$,\s]/g, '');
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return 0;
  return isNegative ? -Math.abs(num) : num;
}

/**
 * Auto-detects column indices from common QuickBooks / Xero / Wave / bank CSV headers.
 * Detects non-monetary columns first so headers like "Payment Method" or "Payment Date"
 * can never collide with the Amount column.
 */
export function detectColumns(headers) {
  const normalized = headers.map((h) => String(h ?? '').trim().toLowerCase());
  const used = new Set();

  const claimCol = (patterns, excludePattern = null) => {
    for (const pat of patterns) {
      const idx = normalized.findIndex((h, i) => {
        if (used.has(i)) return false;
        if (excludePattern && excludePattern.test(h)) return false;
        return pat.test(h);
      });
      if (idx !== -1) {
        used.add(idx);
        return idx;
      }
    }
    return -1;
  };

  const method = claimCol([
    /(payment\s*method|paid\s*via|payment\s*type|type\s*of\s*payment|payment\s*channel|tender|method|channel)/,
  ]);

  const email = claimCol([/(email|e-mail)/]);

  const w9 = claimCol([/(w[\s-]*9|\btin\b|\bein\b|\bssn\b|tax\s*id)/]);

  const state = claimCol([
    /^(state|st|vendor\s*state|payee\s*state|contractor\s*state|region)$/,
    /\bstate\b/,
  ]);

  const entity = claimCol([
    /(entity|tax\s*class|business\s*type|classification|structure)/,
  ]);

  const vendor = claimCol([
    /^(vendor|payee|contractor|recipient|supplier|name)(\s*name)?$/,
    /(vendor|payee|contractor|recipient|supplier)/,
    /^company$/,
  ]);

  const amountExclude = /(?:^|[\s_\-/()])(method|date|time|type|status|channel|via|note|memo|desc|description|id|number|count|qty|code)(?:$|[\s_\-/()])/;
  const amount = claimCol(
    [
      /^(amount|total|paid|gross|debit|sum|payment\s*amount|total\s*paid|gross\s*amount)(\s*\([^)]*\))?$/,
      /\b(amount|total|gross|debit|paid|sum)\b/,
      /^payment(\s*\([^)]*\))?$/,
    ],
    amountExclude,
  );

  const category = claimCol([
    /(category|service|description|memo|expense|account|notes)/,
  ]);

  return { vendor, amount, method, entity, category, state, w9, email };
}

function normalizeVendorKey(name) {
  return String(name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function normalizeStateCode(value) {
  const raw = String(value ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!raw) return '';
  if (US_STATE_CODES.has(raw)) return raw;
  return US_STATE_NAME_TO_CODE.get(raw) || '';
}

export function parseW9Status(rawVal) {
  const trimmed = String(rawVal ?? '').trim();
  if (!trimmed) return 'unknown';
  if (W9_MISSING_EXACT_PATTERN.test(trimmed) || W9_MISSING_SUBSTRING_PATTERN.test(trimmed)) {
    return 'missing';
  }
  if (W9_ON_FILE_EXACT_PATTERN.test(trimmed) || W9_TIN_PATTERN.test(trimmed)) {
    return 'on_file';
  }
  return 'unknown';
}

/**
 * Audits raw vendor payment CSV text against 2026/2027 IRS Form 1099-NEC rules.
 */
export function auditVendorPaymentsCsv(rawText, options = {}) {
  const federalThreshold = Number.isFinite(Number(options.federalThreshold)) && Number(options.federalThreshold) > 0
    ? Number(options.federalThreshold)
    : FEDERAL_THRESHOLD_2026;
  const stateReviewFloor = Number.isFinite(Number(options.stateReviewFloor)) && Number(options.stateReviewFloor) > 0
    ? Number(options.stateReviewFloor)
    : LEGACY_AND_STATE_THRESHOLD;

  const parsed = parseCsvStrict(rawText);
  if (parsed.unclosedQuote) {
    return {
      ok: false,
      error: 'CSV contains an unclosed double quote ("). Check quoted cells and try again.',
      summary: null,
      vendors: [],
    };
  }

  const rows = parsed.rows;
  if (rows.length < 2) {
    return {
      ok: false,
      error: 'CSV needs a header row and at least one payment row.',
      summary: null,
      vendors: [],
    };
  }

  const headers = rows[0];
  const cols = detectColumns(headers);
  if (cols.vendor === -1 || cols.amount === -1) {
    return {
      ok: false,
      error: 'Could not detect required "Vendor/Payee" and "Amount" columns. Ensure headers include Vendor and Amount.',
      summary: null,
      vendors: [],
    };
  }

  const vendorMap = new Map();
  let parsedRows = 0;
  let skippedZeroRows = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const displayName = String(r[cols.vendor] ?? '').trim();
    if (!displayName) continue;

    const amount = parseMoney(r[cols.amount]);
    if (amount === 0) {
      skippedZeroRows += 1;
      continue;
    }

    parsedRows += 1;
    const key = normalizeVendorKey(displayName);
    const methodRaw = cols.method !== -1 ? String(r[cols.method] ?? '').trim() : '';
    const entityRaw = cols.entity !== -1 ? String(r[cols.entity] ?? '').trim() : '';
    const categoryRaw = cols.category !== -1 ? String(r[cols.category] ?? '').trim() : '';
    const stateRaw = cols.state !== -1 ? normalizeStateCode(r[cols.state]) : '';
    const w9Status = cols.w9 !== -1 ? parseW9Status(r[cols.w9]) : 'unknown';
    const emailRaw = cols.email !== -1 ? String(r[cols.email] ?? '').trim() : '';

    const isCardOr1099K = CARD_OR_1099K_PATTERN.test(methodRaw);
    const isLegalService = LEGAL_PATTERN.test(`${displayName} ${categoryRaw} ${entityRaw}`);
    const isMedicalService = MEDICAL_PATTERN.test(`${displayName} ${categoryRaw} ${entityRaw}`);

    const explicitCorp = Boolean(entityRaw && CORP_EXEMPT_PATTERN.test(entityRaw) && !NON_CORP_EXPLICIT_PATTERN.test(entityRaw));
    const explicitNonCorp = Boolean(entityRaw && !explicitCorp);
    const nameSuggestsCorp = CORP_EXEMPT_PATTERN.test(displayName);

    let entry = vendorMap.get(key);
    if (!entry) {
      entry = {
        vendor: displayName,
        email: emailRaw,
        state: stateRaw,
        entityType: entityRaw || (nameSuggestsCorp ? 'Corp (Detected)' : 'Individual / LLC'),
        hasExplicitCorp: false,
        hasExplicitNonCorp: false,
        nameSuggestsCorp,
        isLegalService: false,
        isMedicalService: false,
        w9Status: 'unknown',
        transactionCount: 0,
        totalPaid: 0,
        eligibleNecAmount: 0,
        excluded1099KAmount: 0,
        methods: new Set(),
      };
      vendorMap.set(key, entry);
    }

    entry.transactionCount += 1;
    entry.totalPaid = round2(entry.totalPaid + amount);
    if (methodRaw) entry.methods.add(methodRaw);
    if (!entry.state && stateRaw) entry.state = stateRaw;
    if (!entry.email && emailRaw) entry.email = emailRaw;
    if (entityRaw && (entry.entityType === 'Individual / LLC' || entry.entityType === 'Corp (Detected)')) {
      entry.entityType = entityRaw;
    }
    if (explicitCorp) entry.hasExplicitCorp = true;
    if (explicitNonCorp) entry.hasExplicitNonCorp = true;
    if (isLegalService) entry.isLegalService = true;
    if (isMedicalService) entry.isMedicalService = true;
    if (w9Status === 'on_file') {
      entry.w9Status = 'on_file';
    } else if (w9Status === 'missing' && entry.w9Status !== 'on_file') {
      entry.w9Status = 'missing';
    }

    if (isCardOr1099K) {
      entry.excluded1099KAmount = round2(entry.excluded1099KAmount + amount);
    } else {
      entry.eligibleNecAmount = round2(entry.eligibleNecAmount + amount);
    }
  }

  if (parsedRows === 0) {
    const detectedAmountHeader = String(headers[cols.amount] ?? '').trim() || `column #${cols.amount + 1}`;
    return {
      ok: false,
      error: `No non-zero payment amounts were parsed from detected Amount column "${detectedAmountHeader}" (${skippedZeroRows} row(s) skipped). Verify your CSV headers and numeric values.`,
      summary: null,
      vendors: [],
    };
  }

  const vendors = [];
  let federalRequiredCount = 0;
  let stateReviewCount = 0;
  let excludedCount = 0;
  let belowFloorCount = 0;
  let missingW9RequiredCount = 0;
  let savedFormsVsLegacy600 = 0;
  let totalGrossPaid = 0;
  let totalEligibleNecVolume = 0;
  let totalExcluded1099KVolume = 0;
  let directStateFilingSuggestedCount = 0;

  for (const entry of vendorMap.values()) {
    const hasEntityConflict = entry.hasExplicitCorp && entry.hasExplicitNonCorp;
    // Explicit non-corp always beats name-based corp heuristic; conflicting explicit rows stay reportable conservatively
    const isCorpEntity = entry.hasExplicitNonCorp
      ? false
      : (entry.hasExplicitCorp || entry.nameSuggestsCorp);

    const corpActuallyExempt = isCorpEntity && !entry.isLegalService && !entry.isMedicalService;
    const reportableBase = corpActuallyExempt ? 0 : Math.max(0, entry.eligibleNecAmount);

    let bucket = 'BELOW_THRESHOLD';
    let reason = `Eligible ACH/check payments ($${reportableBase.toFixed(2)}) are below $${stateReviewFloor}.`;

    if (corpActuallyExempt && entry.eligibleNecAmount >= stateReviewFloor) {
      bucket = 'EXCLUDED_CORP_OR_1099K';
      reason = 'C-Corp / S-Corp entity (generally exempt from 1099-NEC unless legal or medical services).';
      excludedCount += 1;
    } else if (reportableBase >= federalThreshold) {
      bucket = 'FILE_FEDERAL';
      if (isCorpEntity && entry.isLegalService) {
        reason = `Attorney / legal fee >= $${federalThreshold} — must file Form 1099-NEC even for corporations.`;
      } else if (isCorpEntity && entry.isMedicalService) {
        reason = `Medical / healthcare payment >= $${federalThreshold} — corporation exemption does not apply; check IRS Form 1099-MISC (Box 6) rather than 1099-NEC.`;
      } else {
        reason = `Eligible non-card payments >= $${federalThreshold} (2026 federal 1099-NEC threshold).`;
      }
      if (hasEntityConflict) {
        reason += ' Conflicting Entity Type rows detected (kept reportable conservatively — verify W-9).';
      }
      if (entry.excluded1099KAmount < 0) {
        reason += ' Negative credit-card/1099-K refund detected — verify cross-channel credit adjustment manually.';
      }
      federalRequiredCount += 1;
      if (entry.w9Status !== 'on_file') {
        missingW9RequiredCount += 1;
      }
      if (entry.state && DIRECT_STATE_NON_CFSF.has(entry.state)) {
        directStateFilingSuggestedCount += 1;
      }
    } else if (reportableBase >= stateReviewFloor) {
      savedFormsVsLegacy600 += 1;
      const isNoTaxState = Boolean(entry.state && NO_INCOME_TAX_STATES.has(entry.state));
      const isConformingState = Boolean(entry.state && CONFORMING_2000_STATES.has(entry.state));
      const isWatchState = Boolean(entry.state && NON_CONFORMING_STATE_WATCH.has(entry.state));

      if (isNoTaxState) {
        bucket = 'BELOW_THRESHOLD';
        reason = `Exempt federally under 2026 $2,000 threshold; ${entry.state} has no state personal income tax (no 1099-NEC needed).`;
        belowFloorCount += 1;
      } else if (isConformingState) {
        bucket = 'BELOW_THRESHOLD';
        reason = `Exempt federally under 2026 $2,000 threshold; ${entry.state} conforms to the $2,000 1099-NEC floor for tax year 2026.`;
        belowFloorCount += 1;
      } else {
        bucket = 'STATE_REVIEW';
        reason = isWatchState
          ? `Exempt federally under 2026 $2,000 rule, but ${entry.state} may still enforce a $600 state threshold. Verify ${entry.state} state tax guidance.`
          : `Between $${stateReviewFloor} and $${(federalThreshold - 0.01).toFixed(2)}: exempt federally for 2026; verify whether your state still enforces $600.`;
        stateReviewCount += 1;
      }
    } else if (entry.excluded1099KAmount > 0 && entry.totalPaid >= stateReviewFloor) {
      bucket = 'EXCLUDED_CORP_OR_1099K';
      reason = `Paid via credit card / third-party network ($${entry.excluded1099KAmount.toFixed(2)}) — reported on 1099-K by processor. Do NOT double-report on 1099-NEC.`;
      excludedCount += 1;
    } else {
      belowFloorCount += 1;
    }

    totalGrossPaid = round2(totalGrossPaid + entry.totalPaid);
    totalEligibleNecVolume = round2(totalEligibleNecVolume + Math.max(0, reportableBase));
    totalExcluded1099KVolume = round2(totalExcluded1099KVolume + Math.max(0, entry.excluded1099KAmount));

    vendors.push({
      vendor: entry.vendor,
      email: entry.email,
      state: entry.state || '',
      entityType: entry.entityType,
      isLegalService: entry.isLegalService,
      isMedicalService: entry.isMedicalService,
      w9Status: entry.w9Status,
      transactionCount: entry.transactionCount,
      totalPaid: entry.totalPaid,
      eligibleNecAmount: round2(reportableBase),
      excluded1099KAmount: entry.excluded1099KAmount,
      methods: Array.from(entry.methods).join('; ') || 'Unspecified',
      bucket,
      reason,
    });
  }

  const bucketOrder = new Map([
    ['FILE_FEDERAL', 0],
    ['STATE_REVIEW', 1],
    ['EXCLUDED_CORP_OR_1099K', 2],
    ['BELOW_THRESHOLD', 3],
  ]);

  vendors.sort((a, b) => {
    const rankDiff = (bucketOrder.get(a.bucket) ?? 9) - (bucketOrder.get(b.bucket) ?? 9);
    if (rankDiff !== 0) return rankDiff;
    return b.eligibleNecAmount - a.eligibleNecAmount;
  });

  return {
    ok: true,
    error: null,
    detectedColumns: cols,
    summary: {
      parsedRows,
      skippedZeroRows,
      uniqueVendors: vendors.length,
      federalRequiredCount,
      stateReviewCount,
      excludedCount,
      belowFloorCount,
      missingW9RequiredCount,
      directStateFilingSuggestedCount,
      totalGrossPaid,
      totalEligibleNecVolume,
      totalExcluded1099KVolume,
      savedFormsVsLegacy600,
    },
    vendors,
  };
}

/**
 * Escapes a single CSV cell per RFC-4180 and mitigates Excel/Sheets CSV formula injection
 * including leading whitespace followed by =, +, -, @, tab, or CR.
 */
export function safeCsvCell(value) {
  let str = String(value ?? '');
  if (/^[\s\t\r]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Builds an RFC-4180 compliant, formula-injection-safe export CSV for filtered vendors.
 */
export function exportAuditCsv(vendors, filterBucket = 'ALL') {
  const headers = [
    'Bucket',
    'Vendor',
    'State',
    'Entity_Type',
    'W9_Status',
    'Transactions',
    'Total_Paid_USD',
    'Reportable_1099NEC_USD',
    'Excluded_1099K_Card_USD',
    'Payment_Methods',
    'Audit_Note',
  ];

  const filtered = filterBucket === 'ALL'
    ? vendors
    : vendors.filter((v) => v.bucket === filterBucket);

  const lines = [headers.map(safeCsvCell).join(',')];
  for (const v of filtered) {
    lines.push([
      v.bucket,
      v.vendor,
      v.state,
      v.entityType,
      v.w9Status,
      v.transactionCount,
      v.totalPaid.toFixed(2),
      v.eligibleNecAmount.toFixed(2),
      v.excluded1099KAmount.toFixed(2),
      v.methods,
      v.reason,
    ].map(safeCsvCell).join(','));
  }

  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Generates a polite, audit-ready W-9 request email template for contractors missing a W-9.
 */
export function buildW9RequestEmail(missingVendors, companyName = '[Your Company Name]') {
  const count = Array.isArray(missingVendors) ? missingVendors.length : 0;
  const sampleName = count > 0 ? missingVendors[0].vendor : '[Contractor Name]';
  const nameList = count > 0
    ? missingVendors.map((v) => `- ${v.vendor} ($${v.eligibleNecAmount.toFixed(2)} reportable, ${v.email || 'no email in CSV'})`).join('\n')
    : '- (No vendors currently flagged as missing a W-9)';

  return [
    `Subject: Action Needed by Jan 15, 2027: Form W-9 for 2026 Form 1099-NEC Filing`,
    '',
    `Hi ${sampleName},`,
    '',
    `We are preparing our 2026 Form 1099-NEC filings ahead of the January 31, 2027 (Feb 1, 2027) IRS deadline. Because our eligible non-card payments to you in 2026 exceeded the $2,000 federal reporting threshold, we need a signed and dated IRS Form W-9 on file.`,
    '',
    `Please reply with your completed Form W-9 (available at https://www.irs.gov/pub/irs-pdf/fw9.pdf) by January 15, 2027 so we can verify your legal name, entity classification, mailing address, and TIN/EIN before e-filing.`,
    '',
    `Note: Submitting a timely W-9 ensures accurate tax reporting and prevents mandatory IRS 24% backup withholding on future payments.`,
    '',
    `Thank you for your work in 2026,`,
    companyName,
    '',
    '---',
    `Internal Checklist — Vendors Needing W-9 (${count}):`,
    nameList,
  ].join('\n');
}

export const SAMPLE_PAYMENTS_CSV = [
  'Vendor,Amount,Payment Method,Entity Type,Category,State,W-9 Status,Email',
  'Summit Roofing & Repair LLC,"$1,450.00",ACH,LLC,Subcontractor,TX,Yes,billing@summitroofing.example',
  'Summit Roofing & Repair LLC,"$1,200.00",Check,LLC,Subcontractor,TX,Yes,billing@summitroofing.example',
  'Clara Morales Design,$1850.00,ACH,Sole Prop,Graphic Design,MA,Yes,clara@moralesdesign.example',
  'Apex Legal Counsel Inc.,$3200.00,Wire,S-Corp,Attorney Fees,CA,Missing,ar@apexlegal.example',
  'CloudHost Infrastructure Inc.,$4900.00,ACH,C-Corp,Web Hosting,DE,Yes,billing@cloudhost.example',
  'BrightSpark Freelance Copy,$2400.00,Credit Card,Individual,Marketing,NY,Missing,hello@brightspark.example',
  'Northstar Cleaning Crew,$1100.00,Zelle,Sole Prop,Janitorial,OR,Missing,ops@northstarclean.example',
  'Northstar Cleaning Crew,$1250.00,ACH,Sole Prop,Janitorial,OR,Missing,ops@northstarclean.example',
  'Bayview Photography Studio,$950.00,PayPal,Sole Prop,Product Photos,FL,No,studio@bayviewphoto.example',
  'Harbor Bookkeeping LLC,$2650.00,ACH,LLC,Accounting,FL,Missing,team@harborbooks.example',
  'Harbor Bookkeeping LLC,"($200.00)",ACH,LLC,Credit Memo,FL,Missing,team@harborbooks.example',
  'QuickPrint Local Shop,$480.00,Check,Sole Prop,Print Flyers,TX,No,orders@quickprint.example',
].join('\n');

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}
