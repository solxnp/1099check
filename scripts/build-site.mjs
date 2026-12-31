#!/usr/bin/env node
/**
 * Static SEO Site Builder for 1099Check (https://1099check.solxkit.com).
 * Generates 12 static HTML pages + sitemap.xml from data/pricing.json and data/affiliates.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateFilingQuotes } from '../assets/js/pricing-engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pricing.json'), 'utf8'));
const affiliates = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/affiliates.json'), 'utf8'));

const SITE_URL = pricing.siteUrl.replace(/\/+$/, '');
const LAST_VERIFIED = pricing.lastVerified;
const CF_BEACON = `<!-- Cloudflare Web Analytics --><script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "4a81bf0c6f8843b5af100f5c91f4832d"}'></script><!-- End Cloudflare Web Analytics -->`;

const GUIDE_PAGES = [
  {
    slug: '1099-nec-2000-threshold-2026-2027',
    title: '2026/2027 Form 1099-NEC $2,000 Threshold Explained (Up from $600)',
    desc: 'What changed for 2026 tax year Form 1099-NEC filings due January 31 / February 1, 2027, how the $2,000 federal rule works, and why 2027 payments shift to $2,100.',
    eyebrow: 'IRS 2026/2027 Rule Update',
    sections: [
      {
        heading: 'The Federal Threshold Jumped from $600 to $2,000',
        body: 'For payments made during calendar year 2026 (filed in January 2027), the federal baseline threshold for Form 1099-NEC increased from $600 to $2,000 under federal tax updates. If you paid a non-corporate contractor $1,400 by ACH or check in 2026, you do not owe a federal Form 1099-NEC.',
      },
      {
        heading: 'Aggregate All Payments per Contractor — Not Per Invoice',
        body: 'A common mistake is filtering out individual invoices under $2,000. IRS rules require you to sum every eligible non-card payment (ACH, check, wire, cash, Zelle) made to the same contractor across all 12 months of 2026. Four $550 checks equal $2,200 and trigger a mandatory filing.',
      },
      {
        heading: 'Watch the Next Inflation Bump: $2,100 for Tax Year 2027',
        body: 'Starting with payments made in calendar year 2027 (filed in early 2028), the federal 1099-NEC threshold adjusts for inflation to $2,100. Keep collecting Form W-9 upfront before paying any new vendor so you are never scrambling in January.',
      },
      {
        heading: 'Exceptions That Still Require 1099-NEC',
        body: 'Payments for attorney and legal services must still be reported at or above the threshold even if the law firm operates as a C-Corp or S-Corp. Also check your state tax agency before dropping $600–$1,999.99 contractors, because non-conforming states may keep a $600 state floor.',
      },
    ],
  },
  {
    slug: '1099-nec-vs-1099-k-avoid-double-reporting',
    title: 'Form 1099-NEC vs Form 1099-K (2027): How to Avoid Double Reporting',
    desc: 'Do not report credit card, PayPal, Venmo, or Stripe contractor payments on Form 1099-NEC. Learn the IRS $20,000 / 200-transaction 1099-K rules and clean your CSV first.',
    eyebrow: 'Double-Reporting Prevention',
    sections: [
      {
        heading: 'Why Double Reporting Hurts Both You and Your Contractor',
        body: 'When you pay a contractor via credit card, debit card, PayPal, Venmo, or Stripe, the payment settlement entity is responsible for reporting those transactions on Form 1099-K. If you also include those exact payments on Form 1099-NEC, the IRS matching system sees double income for the contractor — triggering angry vendor emails, corrected 1099 filings, and audit notices.',
      },
      {
        heading: '2026/2027 Form 1099-K Thresholds',
        body: 'Under reinstated statutory thresholds, third-party payment networks (PayPal, Venmo, marketplace processors) report Form 1099-K when gross payments exceed $20,000 AND 200 transactions. Credit and debit card processors have no minimum threshold and report card settlements regardless of amount.',
      },
      {
        heading: 'What Belongs on Form 1099-NEC Instead',
        body: 'Report only non-card payments on Form 1099-NEC: ACH bank transfers, paper checks, domestic wire transfers, cash, and bank-to-bank Zelle transfers. Use our browser-local CSV auditor to automatically strip card and third-party network rows before counting your filing volume.',
      },
    ],
  },
  {
    slug: 'state-600-threshold-conformity-2027',
    title: 'Federal $2,000 vs State $600 1099-NEC Conformity Guide (2027)',
    desc: 'Why some states like Massachusetts still watch $600 thresholds even when the IRS moved to $2,000, plus CF/SF free state forwarding vs direct state filing fees.',
    eyebrow: 'Multi-State Conformity',
    sections: [
      {
        heading: 'Federal Conformity Is Not Automatic in Every State',
        body: 'Raising the federal Form 1099-NEC threshold to $2,000 does not automatically rewrite every state tax code. Rolling-conformity states update along with the IRC, whereas fixed-date or independent states may retain a $600 state information return floor until their legislatures update statutes.',
      },
      {
        heading: 'Key States to Double-Check Before Dropping $600–$1,999 Payees',
        body: 'Massachusetts participates in CF/SF for federal-filed returns, yet has historically enforced a $600 state reporting threshold (meaning $600–$1,999.99 contractors exempt federally may still need a state filing). Oregon and Pennsylvania require direct state filing outside CF/SF. California conforms to the $2,000 federal 1099-NEC floor for tax year 2026, while no-income-tax states (Texas, Florida, Washington, Nevada, Wyoming, South Dakota, Alaska, Tennessee, New Hampshire) require no separate state 1099-NEC.',
      },
      {
        heading: 'CF/SF Free Forwarding vs $1.49 Direct State E-File Fees',
        body: 'Most standalone e-file platforms (TaxBandits, Tax1099, Track1099) forward participating CF/SF states at $0 extra cost when you e-file federal returns, but charge ~$1.49–$1.50 per form for direct state submissions to non-CF/SF states like Oregon or Pennsylvania. Factor direct state counts into your quote before choosing a vendor.',
      },
    ],
  },
  {
    slug: 'irs-1099-late-filing-penalties-2027',
    title: 'IRS Form 1099-NEC Late Filing Penalties (2027): $60 to $690 Per Form',
    desc: 'See exact 2027 IRS late-filing penalty tiers ($60, $130, $340, and $690 intentional disregard), why IRS and recipient copies double your risk, and how e-filing prevents fines.',
    eyebrow: 'Penalty Risk Breakdown',
    sections: [
      {
        heading: 'Exact 2027 IRS Per-Form Penalty Tiers',
        body: 'Missing the January 31 (Monday, February 1, 2027) filing deadline triggers tiered IRS fines per return: $60 per form if filed within 30 days late, $130 per form if filed between 31 days late and August 1, $340 per form if filed after August 1 or never filed, and at least $690 per form with no annual cap for intentional disregard.',
      },
      {
        heading: 'Why Your True Penalty Risk Is Often Double',
        body: 'The IRS assesses one penalty for failing to file timely with the IRS (IRC 6721) and a completely separate identical penalty for failing to furnish timely recipient statements to contractors (IRC 6722). Missing 15 forms by just two weeks exposes a small business to 15 × $60 × 2 = $1,800 — compared to under $50 to e-file on time.',
      },
      {
        heading: 'Electronic Filing Requirement for 10+ Information Returns',
        body: 'Businesses filing 10 or more combined information returns (W-2s, 1099-NEC, 1099-MISC, etc.) in aggregate are required by IRS regulations to e-file rather than mail paper copies.',
      },
    ],
  },
  {
    slug: 'w9-collection-tin-matching-checklist',
    title: 'Missing W-9 Checklist & IRS TIN Matching Guide (2027 Filing Season)',
    desc: 'How to chase missing Form W-9s before January 31, 2027, avoid mandatory 24% IRS backup withholding, and compare TIN Matching fees ($0.35 vs $0.45 vs $1.00).',
    eyebrow: 'W-9 & TIN Hygiene',
    sections: [
      {
        heading: 'Do Not Wait Until January 30 to Request Form W-9',
        body: 'Filing a Form 1099-NEC with a mismatched legal name and TIN/EIN triggers IRS CP2100 B-Notices and forces mandatory 24% backup withholding on future payments. Run your CSV audit in early January and send our copy-paste W-9 request email to every missing vendor immediately.',
      },
      {
        heading: 'Compare IRS TIN Matching Fees Across E-File Platforms',
        body: 'Checking vendor Name + TIN directly against IRS records before submission prevents costly correction cycles. For 2026/2027 filing season, TaxBandits charges $0.35 per TIN match, Track1099 (Avalara) charges ~$0.45, and Tax1099 charges ~$1.00 per lookup.',
      },
      {
        heading: 'Keep Your Vendor Ledger Local Before E-Filing',
        body: 'Never paste raw SSNs or EINs into public AI chat windows. Audit your contractor list locally in browser memory first, verify W-9 status, and upload only your clean final list directly inside an IRS-authorized e-file transmitter.',
      },
    ],
  },
];

const COMPARE_PAGES = [
  {
    slug: 'tax1099-vs-taxbandits',
    ids: ['taxbandits', 'tax1099'],
    title: 'Tax1099 vs TaxBandits (2027): Per-Form Fees, Rush Mail & TIN Matching',
    desc: 'Side-by-side 2026/2027 pricing comparison of TaxBandits ($2.89 base, $0.35 TIN) vs Tax1099 ($2.99 base, $1.00 TIN, QuickBooks/Xero sync) at 10, 25, 100, and 300 forms.',
    verdict: 'TaxBandits wins purely on standalone per-form e-file cost ($2.89 vs $2.99 for forms 1-20), cheaper TIN matching ($0.35 vs $1.00), and zero late-January USPS rush surcharge. Tax1099 wins if you rely heavily on QuickBooks Online / Xero / Bill.com native sync and included online recipient portal access.',
  },
  {
    slug: 'taxbandits-vs-track1099',
    ids: ['taxbandits', 'track1099'],
    title: 'TaxBandits vs Track1099 / Avalara (2027): Base Fees vs Free Corrections',
    desc: 'Compare TaxBandits graduated pricing against Avalara Track1099 ($3.10 first 15 forms, bundled e-delivery and free standard corrections) for 2027 1099-NEC filings.',
    verdict: 'TaxBandits is cheaper out of the gate on small batches (1-20 forms) and avoids Track1099’s late-January postal rush jump ($1.84 to $2.89). Track1099 (Avalara) pulls ahead if you expect vendor corrections (bundled free) or want contractor e-delivery included without the $0.50/form portal add-on.',
  },
  {
    slug: 'efile-per-form-vs-gusto',
    ids: ['taxbandits', 'tax1099', 'gusto'],
    title: 'Per-Form 1099 E-File vs Gusto Simple (2027): When Is Year-Round Payroll Worth It?',
    desc: 'Compare paying ~$3-$5 per form once a year on TaxBandits/Tax1099 vs Gusto Simple ($49/mo + $6/person/mo) for automated year-round contractor ACH and W-9 onboarding.',
    verdict: 'If you only need to file 2026 Form 1099-NECs right now before January 31, standalone per-form e-filing (TaxBandits or Tax1099) costs a tiny fraction of a 12-month payroll subscription. Switch to Gusto Simple for 2027 only if you want year-round automated ACH contractor payments, automatic W-9 onboarding before first payout, and zero January CSV cleanup next year.',
  },
  {
    slug: 'yearli-vs-efile4biz-vs-taxbandits',
    ids: ['taxbandits', 'efile4biz', 'yearli'],
    title: 'Yearli Core vs eFile4Biz vs TaxBandits (2027): Print & Mail Bundle Pricing',
    desc: 'Compare all-in-one print-and-mail bundles (Yearli Core $6.49-$7.79, eFile4Biz $5.25) against TaxBandits e-file + USPS mail add-on ($4.74) for 2027 1099-NEC filings.',
    verdict: 'Even when adding USPS recipient mailing ($1.85/form), TaxBandits ($4.74 combined on 1-20 forms) undercuts both eFile4Biz’s $5.25 bundle and Yearli Core’s $6.49 standard ($7.79 peak) pricing. Yearli Core makes sense mainly for tiny 1-5 form batches that need multiple non-CF/SF direct state filings bundled in a single flat fee.',
  },
];

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtMoney(n) {
  return `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function renderCtaLink(providerId, extraClass = '') {
  const link = affiliates.links?.[providerId] || {};
  const prov = pricing.providers?.[providerId];
  const url = link.url || prov?.officialPricingUrl || '#';
  const label = link.ctaLabel || `View ${prov?.name || providerId}`;
  const rel = link.isSponsored ? 'noopener noreferrer sponsored' : 'noopener noreferrer';
  return `<a class="btn btn-sm ${extraClass}" href="${esc(url)}" target="_blank" rel="${rel}">${esc(label)}</a>`;
}

function renderLayout({ title, description, canonicalPath, depth = 0, bodyHtml, includeAppScript = false, jsonLd = null }) {
  const prefix = depth === 0 ? './' : '../';
  const canonicalUrl = `${SITE_URL}${canonicalPath}`;
  const ldTag = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`
    : '';
  // Note: keep CSP strict ('self' only for scripts) so omit inline JSON-LD script tags to maintain zero CSP violations.
  void ldTag;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; object-src 'none'; base-uri 'self'; form-action 'self'">
  <link rel="canonical" href="${esc(canonicalUrl)}">
  <link rel="icon" type="image/svg+xml" href="${prefix}assets/favicon.svg">
  <link rel="stylesheet" href="${prefix}assets/css/styles.css">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${esc(canonicalUrl)}">
</head>
<body>
  <div class="deadline-strip">
    IRS Tax Year 2026 Form 1099-NEC Filing Deadline: January 31, 2027 (next business day Feb 1, 2027) · New Federal Threshold: $2,000 (up from $600)
  </div>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="${prefix}index.html">
        <img src="${prefix}assets/favicon.svg" alt="" width="24" height="24">
        <span>1099Check</span>
      </a>
      <nav class="nav-links" aria-label="Main navigation">
        <a href="${prefix}index.html#csv-auditor-root">Local CSV Auditor</a>
        <a href="${prefix}index.html#efile-calc-root">E-File Calculator</a>
        <a href="${prefix}guides/1099-nec-2000-threshold-2026-2027.html">$2,000 Rule Guide</a>
        <a href="${prefix}compare/tax1099-vs-taxbandits.html">Tax1099 vs TaxBandits</a>
        <a href="${prefix}methodology.html">Methodology</a>
        <a href="${prefix}disclosure.html">Privacy &amp; Disclosure</a>
      </nav>
    </div>
  </header>

  <main>
    ${bodyHtml}
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <h4>1099Check</h4>
          <p>100% browser-local IRS Form 1099-NEC ($2,000 threshold) CSV vendor auditor &amp; neutral 6-platform e-file cost calculator. Last verified: ${esc(LAST_VERIFIED)}.</p>
        </div>
        <div>
          <h4>2027 Filing Guides</h4>
          <ul>
            ${GUIDE_PAGES.map((g) => `<li><a href="${prefix}guides/${g.slug}.html">${esc(g.eyebrow)}</a></li>`).join('\n            ')}
          </ul>
        </div>
        <div>
          <h4>E-File Comparisons</h4>
          <ul>
            ${COMPARE_PAGES.map((c) => `<li><a href="${prefix}compare/${c.slug}.html">${esc(c.title.split(':')[0])}</a></li>`).join('\n            ')}
          </ul>
        </div>
        <div>
          <h4>Trust &amp; Legal</h4>
          <ul>
            <li><a href="${prefix}methodology.html">Pricing Methodology &amp; Official Sources</a></li>
            <li><a href="${prefix}disclosure.html">Zero-Upload Privacy &amp; Affiliate Disclosure</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        Informational tool only — not CPA or legal advice. Verify state conformity and final filing obligations on IRS.gov and your state tax agency website. ${esc(affiliates.disclosureText)}
      </div>
    </div>
  </footer>
  ${includeAppScript ? `<script type="module" src="${prefix}assets/js/app.js"></script>` : ''}
  ${CF_BEACON}
</body>
</html>
`;
}

function buildIndexPage() {
  const stateRows = pricing.stateNotes.map((s) => `
    <tr>
      <td><strong>${esc(s.name)} (${esc(s.code)})</strong></td>
      <td>${s.stateThreshold === null ? 'No state income tax' : esc(`$${s.stateThreshold.toLocaleString('en-US')}`)}</td>
      <td>${s.cfsf ? '<span class="badge badge-ok">CF/SF Participating</span>' : '<span class="badge badge-state">Direct / N/A</span>'}</td>
      <td class="reason-cell">${esc(s.note)}</td>
    </tr>
  `).join('');

  const bodyHtml = `
    <section class="hero">
      <div class="container">
        <span class="eyebrow">100% Browser-Local · Zero Server Uploads · Tax Year 2026 (Filed Jan 2027)</span>
        <h1>2026/2027 Form 1099-NEC $2,000 Threshold CSV Auditor &amp; E-File Cost Calculator</h1>
        <p class="hero-sub">
          The federal Form 1099-NEC threshold jumped from <strong>$600 to $2,000</strong> for 2026 payments due January 31 (Feb 1, 2027). Drop your vendor payment CSV locally in browser RAM to aggregate yearly totals, strip credit card / PayPal 1099-K duplicates, flag $600 non-conforming states &amp; missing W-9s, and compare 6 IRS-authorized e-file platforms.
        </p>
        <div class="disclosure-bar">
          <strong>Zero-Upload Privacy &amp; Affiliate Disclosure:</strong> Your CSV never leaves your browser tab (works offline). Not CPA tax advice. We may earn a commission on partner links at no extra cost to you; rankings sort strictly by calculated total cost.
        </div>
        <div class="stat-grid">
          <div class="stat-pill">
            <div class="label">2026 Federal 1099-NEC Floor</div>
            <div class="value brand">$2,000</div>
          </div>
          <div class="stat-pill">
            <div class="label">1099-K Third-Party Floor</div>
            <div class="value">$20,000 + 200 txns</div>
          </div>
          <div class="stat-pill">
            <div class="label">IRS / Recipient Deadline</div>
            <div class="value danger" id="days-to-deadline">Feb 1, 2027</div>
          </div>
          <div class="stat-pill">
            <div class="label">Late Penalty (Both Copies)</div>
            <div class="value danger">$120–$680 / form</div>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="csv-auditor-root">
      <div class="container">
        <div class="section-head">
          <div>
            <h2>Step 1: 100% Local Vendor Payment CSV Auditor</h2>
            <p class="section-desc">
              Aggregates multi-payment contractors across the year, strips credit card / PayPal / Venmo / Stripe payments (1099-K), exempts C/S-Corps (except legal fees), and flags missing W-9s — completely inside browser memory.
            </p>
          </div>
          <span class="privacy-badge">Zero Network Uploads · Runs Offline</span>
        </div>

        <div class="card">
          <div class="dropzone" id="csv-dropzone">
            <p><strong>Drop your QuickBooks, Xero, Wave, or bank vendor CSV here</strong> (headers like Vendor, Amount, Payment Method, Entity Type, State, W-9 Status)</p>
            <label class="btn btn-primary" for="csv-file-input">Choose Local CSV File</label>
            <input class="sr-only" id="csv-file-input" type="file" accept=".csv,text/csv">
            <button type="button" class="btn" id="btn-load-sample">Load 12-Row Sample Business CSV</button>
          </div>

          <label for="csv-raw-text" class="sr-only">Paste vendor payment CSV text</label>
          <textarea id="csv-raw-text" class="csv-input" placeholder="Or paste CSV rows here... Click 'Load 12-Row Sample Business CSV' to see multi-payment aggregation, 1099-K exclusion, attorney corp override, and MA $600 state alert in action."></textarea>

          <div class="btn-row">
            <button type="button" class="btn btn-primary" id="btn-run-audit">Run Local $2,000 Threshold Audit</button>
            <button type="button" class="btn" id="btn-clear-audit">Clear</button>
          </div>

          <div id="audit-error" class="alert-box alert-danger hidden" role="alert"></div>
          <div id="audit-notice" class="alert-box alert-amber hidden" role="status"></div>

          <div id="audit-results-wrap" class="hidden">
            <div class="stat-grid" id="audit-stats"></div>

            <div class="btn-row">
              <button type="button" class="btn btn-primary" id="btn-sync-to-calc">Send Required Counts to E-File Calculator Below</button>
              <button type="button" class="btn" id="btn-export-audit-federal">Download Federal Filing CSV (Safe RFC-4180)</button>
              <button type="button" class="btn" id="btn-export-audit-all">Download Full Audit CSV</button>
            </div>

            <div class="filter-tabs" role="tablist" aria-label="Filter audited vendors">
              <button type="button" class="tab-btn active" data-bucket="ALL">All Vendors</button>
              <button type="button" class="tab-btn" data-bucket="FILE_FEDERAL">File Federal (&ge; $2,000)</button>
              <button type="button" class="tab-btn" data-bucket="STATE_REVIEW">Check State $600 ($600–$1,999)</button>
              <button type="button" class="tab-btn" data-bucket="EXCLUDED_CORP_OR_1099K">Excluded (1099-K / Corp)</button>
              <button type="button" class="tab-btn" data-bucket="BELOW_THRESHOLD">No Federal Filing</button>
            </div>

            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Vendor &amp; Methods</th>
                    <th>State</th>
                    <th>Reportable 1099-NEC</th>
                    <th>Excluded 1099-K</th>
                    <th>W-9 Status</th>
                    <th>Action Bucket</th>
                    <th>Audit Reason</th>
                  </tr>
                </thead>
                <tbody id="audit-table-body"></tbody>
              </table>
            </div>

            <div class="card">
              <h3>Copy-Paste W-9 Request Email (Auto-Filled for Missing W-9 Vendors)</h3>
              <p class="section-desc">Send by January 15, 2027 to collect signed W-9s and avoid 24% IRS backup withholding or TIN mismatch penalties.</p>
              <label for="w9-email-preview" class="sr-only">W-9 request email preview</label>
              <textarea id="w9-email-preview" class="email-preview" readonly></textarea>
              <div class="btn-row">
                <button type="button" class="btn btn-amber" id="btn-copy-w9">Copy W-9 Request Email</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="efile-calc-root">
      <div class="container">
        <div class="section-head">
          <div>
            <h2>Step 2: 6-Platform 1099-NEC E-File Cost Calculator (2027 Pricing)</h2>
            <p class="section-desc">
              Compare exact graduated per-form pricing across TaxBandits, Tax1099, Track1099 (Avalara), eFile4Biz, Yearli Core, and Gusto Simple — including TIN matching, USPS mailing, late-January rush surcharges, and direct non-CF/SF state fees.
            </p>
          </div>
          <button type="button" class="btn" id="btn-export-quotes">Export Quote Table CSV</button>
        </div>

        <div id="calc-error-banner" class="alert-box alert-danger hidden" role="alert"></div>

        <div class="card">
          <div class="controls-grid">
            <div class="control-field">
              <label for="calc-form-count">1099-NEC Forms to E-File</label>
              <input id="calc-form-count" type="number" min="0" max="50000" value="15">
            </div>
            <div class="control-field">
              <label for="calc-direct-state">Direct Non-CF/SF State Filings (e.g. OR, PA)</label>
              <input id="calc-direct-state" type="number" min="0" max="50000" value="2">
            </div>
            <div class="control-field">
              <label for="calc-tin-count">IRS TIN Match Lookups Needed</label>
              <input id="calc-tin-count" type="number" min="0" max="50000" value="5">
            </div>
          </div>

          <div class="toggle-row">
            <label class="toggle-item">
              <input id="calc-mail-toggle" type="checkbox" checked>
              Include USPS Postal Mailing to Recipients
            </label>
            <label class="toggle-item">
              <input id="calc-rush-toggle" type="checkbox">
              Late-January Rush Window (Last 5 Days Surcharge)
            </label>
            <label class="toggle-item">
              <input id="calc-portal-toggle" type="checkbox">
              Include Online Recipient Portal Access
            </label>
          </div>

          <div class="stat-grid" id="calc-summary-strip"></div>

          <div class="chart-box" id="calc-chart-wrap"></div>

          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>E-File Platform (Sorted Lowest to Highest)</th>
                  <th>Base E-File</th>
                  <th>USPS Mail / Portal</th>
                  <th>Direct State + TIN</th>
                  <th>Total Cost</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody id="calc-table-body"></tbody>
            </table>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-head">
          <div>
            <h2>Federal $2,000 vs State $600 Conformity Watchlist</h2>
            <p class="section-desc">Even when a contractor is exempt federally under the 2026 $2,000 rule, check whether their state retains a $600 state floor or requires direct state filing outside CF/SF.</p>
          </div>
          <a class="btn btn-sm" href="./guides/state-600-threshold-conformity-2027.html">Full State Conformity Guide</a>
        </div>
        <div class="card">
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>State</th>
                  <th>2026/2027 State Floor</th>
                  <th>CF/SF Status</th>
                  <th>Compliance Note</th>
                </tr>
              </thead>
              <tbody>
                ${stateRows}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <h2>Deep-Dive 2027 Filing Guides &amp; Head-to-Head Comparisons</h2>
        <div class="grid-3">
          ${GUIDE_PAGES.map((g) => `
            <a class="guide-card" href="./guides/${g.slug}.html">
              <span class="badge badge-file">${esc(g.eyebrow)}</span>
              <h3>${esc(g.title)}</h3>
              <p>${esc(g.desc)}</p>
            </a>
          `).join('')}
          ${COMPARE_PAGES.map((c) => `
            <a class="guide-card" href="./compare/${c.slug}.html">
              <span class="badge badge-state">Platform Comparison</span>
              <h3>${esc(c.title)}</h3>
              <p>${esc(c.desc)}</p>
            </a>
          `).join('')}
        </div>
      </div>
    </section>
  `;

  return renderLayout({
    title: '1099Check — 2026/2027 Form 1099-NEC $2,000 Threshold Local CSV Auditor & E-File Calculator',
    description: 'Free 100% browser-local IRS Form 1099-NEC ($2,000 threshold) CSV vendor auditor and 6-platform e-file cost calculator comparing TaxBandits, Tax1099, Track1099, eFile4Biz, Yearli, and Gusto.',
    canonicalPath: '/',
    depth: 0,
    bodyHtml,
    includeAppScript: true,
  });
}

function buildGuidePage(guide) {
  const sectionsHtml = guide.sections.map((sec) => `
    <h2>${esc(sec.heading)}</h2>
    <p>${esc(sec.body)}</p>
  `).join('');

  const bodyHtml = `
    <section class="hero">
      <div class="container">
        <span class="eyebrow">${esc(guide.eyebrow)} · Verified ${esc(LAST_VERIFIED)}</span>
        <h1>${esc(guide.title)}</h1>
        <p class="hero-sub">${esc(guide.desc)}</p>
        <div class="btn-row">
          <a class="btn btn-primary" href="../index.html#csv-auditor-root">Run Free Local CSV Audit</a>
          <a class="btn" href="../index.html#efile-calc-root">Compare 6 E-File Platforms</a>
        </div>
      </div>
    </section>
    <section class="section">
      <div class="container">
        <article class="card prose">
          ${sectionsHtml}
          <div class="alert-box alert-brand">
            <strong>Next Step Before February 1, 2027:</strong> Run your vendor CSV inside <a href="../index.html#csv-auditor-root">1099Check Local Auditor</a> (zero server uploads) to confirm your exact federal count, then compare e-file pricing on ${renderCtaLink('taxbandits')} or ${renderCtaLink('tax1099')}.
          </div>
        </article>
      </div>
    </section>
  `;

  return renderLayout({
    title: `${guide.title} | 1099Check`,
    description: guide.desc,
    canonicalPath: `/guides/${guide.slug}.html`,
    depth: 1,
    bodyHtml,
  });
}

function buildComparePage(comp) {
  const volumes = [10, 25, 100, 300];
  const scenarioTables = volumes.map((vol) => {
    const res = calculateFilingQuotes(pricing, {
      formCount: vol,
      directStateCount: Math.max(1, Math.round(vol * 0.15)),
      tinMatchCount: Math.round(vol * 0.3),
      needPostalMail: true,
      isRushWindow: false,
      needOnlinePortal: false,
    });
    const subset = res.quotes.filter((q) => comp.ids.includes(q.id));
    return `
      <tr>
        <td><strong>${vol} forms</strong><div class="sub-meta">Includes USPS mail, ~15% direct state, ~30% TIN match</div></td>
        ${comp.ids.map((id) => {
          const item = subset.find((q) => q.id === id);
          return `<td><strong>${fmtMoney(item?.totalCost)}</strong><div class="sub-meta">${fmtMoney(item?.effectivePerForm)}/form</div></td>`;
        }).join('')}
      </tr>
    `;
  }).join('');

  const providerCards = comp.ids.map((id) => {
    const p = pricing.providers[id];
    return `
      <div class="card">
        <h3>${esc(p.name)}</h3>
        <p class="section-desc">${esc(p.tagline)}</p>
        <p><strong>Best for:</strong> ${esc(p.bestFor)}</p>
        <div class="btn-row">
          ${renderCtaLink(id, 'btn-primary')}
          <a class="btn btn-sm" href="${esc(p.officialPricingUrl)}" target="_blank" rel="noopener noreferrer">Official Pricing Page</a>
        </div>
      </div>
    `;
  }).join('');

  const bodyHtml = `
    <section class="hero">
      <div class="container">
        <span class="eyebrow">2026/2027 Verified Pricing Comparison · Updated ${esc(LAST_VERIFIED)}</span>
        <h1>${esc(comp.title)}</h1>
        <p class="hero-sub">${esc(comp.desc)}</p>
      </div>
    </section>
    <section class="section">
      <div class="container">
        <div class="alert-box alert-brand">
          <strong>Bottom Line:</strong> ${esc(comp.verdict)}
        </div>
        <div class="card">
          <h2>Total Cost Comparison Across Typical Small-Business Volumes</h2>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Filing Scenario</th>
                  ${comp.ids.map((id) => `<th>${esc(pricing.providers[id].name)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${scenarioTables}
              </tbody>
            </table>
          </div>
          <div class="btn-row">
            <a class="btn btn-primary" href="../index.html#efile-calc-root">Customize Your Exact Counts in Live Calculator</a>
          </div>
        </div>
        <div class="grid-2">
          ${providerCards}
        </div>
      </div>
    </section>
  `;

  return renderLayout({
    title: `${comp.title} | 1099Check`,
    description: comp.desc,
    canonicalPath: `/compare/${comp.slug}.html`,
    depth: 1,
    bodyHtml,
  });
}

function buildMethodologyPage() {
  const sourceList = Object.values(pricing.providers).map((p) => `
    <li><strong>${esc(p.name)}:</strong> <a href="${esc(p.officialPricingUrl)}" target="_blank" rel="noopener noreferrer">${esc(p.officialPricingUrl)}</a> (${esc(p.billingModel)})</li>
  `).join('');

  const bodyHtml = `
    <section class="hero">
      <div class="container">
        <span class="eyebrow">Transparent Math &amp; Official Sources · Verified ${esc(LAST_VERIFIED)}</span>
        <h1>Calculation Methodology &amp; Official Pricing Sources</h1>
        <p class="hero-sub">Every threshold rule, IRS late-filing penalty tier, and sequential per-form bracket on 1099Check is derived from published IRS guidance and vendor pricing pages.</p>
      </div>
    </section>
    <section class="section">
      <div class="container">
        <article class="card prose">
          <h2>1. Local CSV Aggregation &amp; Threshold Logic</h2>
          <ul>
            <li><strong>Per-Vendor Yearly Aggregation:</strong> All rows sharing the same normalized vendor name are summed across the calendar year before testing thresholds. Negative credit memos reduce the vendor's annual total.</li>
            <li><strong>Form 1099-K Deduplication:</strong> Rows marked with credit card, debit card, PayPal, Venmo, Stripe, Square, or third-party payment network channels are excluded from 1099-NEC totals per IRS instructions.</li>
            <li><strong>Corporation Exemption &amp; Attorney Override:</strong> C-Corp and S-Corp vendors are excluded unless the vendor name, entity column, or category indicates legal/attorney or medical/healthcare payments.</li>
            <li><strong>Federal vs. State Split:</strong> Eligible totals &ge; $2,000 enter the Federal 1099-NEC filing bucket (tax year 2026); totals between $600 and $1,999.99 enter the State $600 Review bucket so you never miss non-conforming states.</li>
          </ul>
          <h2>2. Sequential Graduated E-File Pricing Math</h2>
          <p>Providers using tiered brackets (TaxBandits, Tax1099, Track1099/Avalara, eFile4Biz) are modeled sequentially across tiers rather than flat-applying the highest volume discount to early forms. Late-January rush surcharges and direct non-CF/SF state fees are itemized transparently.</p>
          <h2>3. Official Reference Sources</h2>
          <ul>
            <li><strong>IRS Form 1099-NEC &amp; Information Return Penalties:</strong> <a href="https://www.irs.gov/forms-pubs/about-form-1099-nec" target="_blank" rel="noopener noreferrer">https://www.irs.gov/forms-pubs/about-form-1099-nec</a> and <a href="https://www.irs.gov/payments/information-return-penalties" target="_blank" rel="noopener noreferrer">https://www.irs.gov/payments/information-return-penalties</a></li>
            ${sourceList}
          </ul>
        </article>
      </div>
    </section>
  `;

  return renderLayout({
    title: 'Methodology & Official Pricing Sources | 1099Check',
    description: 'How 1099Check calculates 2026/2027 Form 1099-NEC thresholds, 1099-K exclusions, and sequential per-form e-file pricing across 6 IRS-authorized platforms.',
    canonicalPath: '/methodology.html',
    depth: 0,
    bodyHtml,
  });
}

function buildDisclosurePage() {
  const bodyHtml = `
    <section class="hero">
      <div class="container">
        <span class="eyebrow">Privacy-First Architecture &amp; FTC Affiliate Disclosure</span>
        <h1>Zero-Upload Privacy Policy, Tax Disclaimer &amp; Affiliate Disclosure</h1>
        <p class="hero-sub">How we protect your financial CSV files, how this free tool earns revenue, and important tax advice disclaimers.</p>
      </div>
    </section>
    <section class="section">
      <div class="container">
        <article class="card prose">
          <h2>1. 100% Browser-Local Privacy Guarantee</h2>
          <p>1099Check is a static website with zero backend database and zero file-upload endpoints. When you drag a CSV file or paste contractor payment records into the auditor, all parsing, aggregation, and RFC-4180 CSV exports run locally inside your browser tab’s RAM. Our strict Content Security Policy (CSP) blocks third-party data exfiltration; the only external telemetry is privacy-first, cookieless Cloudflare Web Analytics pageview counters.</p>
          <h2>2. Not CPA, Tax, or Legal Advice</h2>
          <p>1099Check provides automated threshold sorting and published price estimates for informational convenience only. We are not a Certified Public Accountant (CPA) firm, law firm, or IRS-authorized e-file transmitter. State conformity rules for $600–$1,999.99 contractor payments vary by jurisdiction; always confirm final filing obligations with IRS.gov, your state Department of Revenue, or a licensed tax professional.</p>
          <h2>3. Affiliate &amp; Partner Disclosure (FTC Compliance)</h2>
          <p>${esc(affiliates.disclosureText)}</p>
          <p>Ranking order inside the live calculator is determined strictly by the calculated dollar total for your inputs — never by affiliate commission rate.</p>
        </article>
      </div>
    </section>
  `;

  return renderLayout({
    title: 'Zero-Upload Privacy, Tax Disclaimer & Affiliate Disclosure | 1099Check',
    description: '1099Check runs 100% locally in your browser with zero file uploads. Read our FTC affiliate disclosure and non-CPA informational disclaimer.',
    canonicalPath: '/disclosure.html',
    depth: 0,
    bodyHtml,
  });
}

function writeOut(relPath, content) {
  const fullPath = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

function buildAll() {
  const urls = [];

  writeOut('index.html', buildIndexPage());
  urls.push('/');

  for (const g of GUIDE_PAGES) {
    const rel = `guides/${g.slug}.html`;
    writeOut(rel, buildGuidePage(g));
    urls.push(`/${rel}`);
  }

  for (const c of COMPARE_PAGES) {
    const rel = `compare/${c.slug}.html`;
    writeOut(rel, buildComparePage(c));
    urls.push(`/${rel}`);
  }

  writeOut('methodology.html', buildMethodologyPage());
  urls.push('/methodology.html');

  writeOut('disclosure.html', buildDisclosurePage());
  urls.push('/disclosure.html');

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>
    <loc>${SITE_URL}${u}</loc>
    <lastmod>${LAST_VERIFIED}</lastmod>
  </url>`).join('\n')}
</urlset>
`;
  writeOut('sitemap.xml', sitemap);

  console.log(`Built ${urls.length} HTML pages + sitemap.xml for ${SITE_URL}`);
}

buildAll();
