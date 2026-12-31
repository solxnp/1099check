import {
  auditVendorPaymentsCsv,
  exportAuditCsv,
  safeCsvCell,
  buildW9RequestEmail,
  SAMPLE_PAYMENTS_CSV,
} from './csv-auditor.js';
import { calculateFilingQuotes } from './pricing-engine.js';

const MAX_CSV_BYTES = 10 * 1024 * 1024;
const MAX_TABLE_PREVIEW_ROWS = 500;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtMoney(n) {
  const num = Number(n) || 0;
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function downloadTextFile(filename, content, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([`\uFEFF${content}`], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function bucketBadgeHtml(bucket) {
  switch (bucket) {
    case 'FILE_FEDERAL':
      return '<span class="badge badge-file">File Federal 1099-NEC</span>';
    case 'STATE_REVIEW':
      return '<span class="badge badge-state">Check $600 State Rule</span>';
    case 'EXCLUDED_CORP_OR_1099K':
      return '<span class="badge badge-excl">Excluded (1099-K / Corp)</span>';
    default:
      return '<span class="badge badge-below">No Federal Filing</span>';
  }
}

function w9BadgeHtml(status, bucket) {
  if (status === 'on_file') {
    return '<span class="badge badge-ok">On File</span>';
  }
  if (bucket === 'FILE_FEDERAL') {
    return '<span class="badge badge-danger">Missing W-9</span>';
  }
  return '<span class="badge badge-below">Unverified</span>';
}

function renderBarChartSvg(quotes) {
  if (!quotes.length) return '';
  const standalone = quotes.filter((q) => q.billingModel !== 'monthly-subscription');
  const maxVal = Math.max(1, ...standalone.map((q) => q.totalCost));
  const rowH = 42;
  const padTop = 18;
  const labelW = 210;
  const chartW = 540;
  const totalW = labelW + chartW + 110;
  const totalH = padTop + standalone.length * rowH + 14;

  const bars = standalone.map((q, idx) => {
    const y = padTop + idx * rowH;
    const width = Math.max(6, Math.round((q.totalCost / maxVal) * chartW));
    const fill = idx === 0 && q.totalCost > 0 ? '#0f766e' : '#334155';
    return `
      <g>
        <text x="4" y="${y + 18}" font-size="13" font-weight="${idx === 0 && q.totalCost > 0 ? '700' : '500'}" fill="#0f172a">${esc(q.name)}</text>
        <rect x="${labelW}" y="${y + 4}" width="${width}" height="20" rx="5" fill="${fill}" />
        <text x="${labelW + width + 8}" y="${y + 19}" font-size="13" font-weight="700" fill="${idx === 0 && q.totalCost > 0 ? '#0f766e' : '#0f172a'}">${esc(fmtMoney(q.totalCost))}</text>
      </g>
    `;
  }).join('');

  return `<svg viewBox="0 0 ${totalW} ${totalH}" role="img" aria-label="Standalone 1099-NEC e-file total cost comparison bar chart">${bars}</svg>`;
}

/**
 * Initializes Step 1 CSV Auditor synchronously so it works 100% offline even if pricing JSON fails.
 */
function initCsvAuditor(onSyncCounts) {
  const dropzone = document.getElementById('csv-dropzone');
  const fileInput = document.getElementById('csv-file-input');
  const csvTextarea = document.getElementById('csv-raw-text');
  const btnLoadSample = document.getElementById('btn-load-sample');
  const btnRunAudit = document.getElementById('btn-run-audit');
  const btnClearAudit = document.getElementById('btn-clear-audit');
  const auditErrorEl = document.getElementById('audit-error');
  const auditNoticeEl = document.getElementById('audit-notice');
  const auditResultsWrap = document.getElementById('audit-results-wrap');
  const auditStatsEl = document.getElementById('audit-stats');
  const auditTableBody = document.getElementById('audit-table-body');
  const w9EmailBox = document.getElementById('w9-email-preview');
  const btnCopyW9 = document.getElementById('btn-copy-w9');
  const btnExportAllCsv = document.getElementById('btn-export-audit-all');
  const btnExportFederalCsv = document.getElementById('btn-export-audit-federal');
  const btnSyncCalc = document.getElementById('btn-sync-to-calc');
  const filterTabs = document.querySelectorAll('.tab-btn[data-bucket]');

  if (!csvTextarea) return;

  let latestAudit = null;
  let activeFilter = 'ALL';
  let auditSessionId = 0;

  function resetFilterTabs() {
    activeFilter = 'ALL';
    filterTabs.forEach((b) => b.classList.toggle('active', b.dataset.bucket === 'ALL'));
  }

  function showAuditError(message) {
    if (auditErrorEl) {
      auditErrorEl.textContent = message;
      auditErrorEl.classList.remove('hidden');
    }
    if (auditNoticeEl) auditNoticeEl.classList.add('hidden');
    if (auditResultsWrap) auditResultsWrap.classList.add('hidden');
    latestAudit = null;
  }

  function renderAuditTable() {
    if (!latestAudit || !latestAudit.ok || !auditTableBody) return;
    const rows = activeFilter === 'ALL'
      ? latestAudit.vendors
      : latestAudit.vendors.filter((v) => v.bucket === activeFilter);

    const notices = [];
    if (latestAudit.summary.skippedZeroRows > 0) {
      notices.push(`Skipped ${latestAudit.summary.skippedZeroRows} row(s) with $0 or unparseable amount values.`);
    }
    if (rows.length > MAX_TABLE_PREVIEW_ROWS) {
      notices.push(`Showing first ${MAX_TABLE_PREVIEW_ROWS} of ${rows.length} matching vendors for fast rendering. Click "Download Full Audit CSV" for every row.`);
    }
    if (auditNoticeEl) {
      if (notices.length > 0) {
        auditNoticeEl.textContent = notices.join(' ');
        auditNoticeEl.classList.remove('hidden');
      } else {
        auditNoticeEl.classList.add('hidden');
      }
    }

    if (!rows.length) {
      auditTableBody.innerHTML = '<tr><td colspan="7" class="empty-cell">No vendors match this filter.</td></tr>';
      return;
    }

    const visibleRows = rows.slice(0, MAX_TABLE_PREVIEW_ROWS);

    auditTableBody.innerHTML = visibleRows.map((v) => `
      <tr>
        <td>
          <strong>${esc(v.vendor)}</strong>
          <div class="sub-meta">${esc(v.entityType)} · ${v.transactionCount} txn(s) · ${esc(v.methods)}</div>
        </td>
        <td>${esc(v.state || '-')}</td>
        <td>${esc(fmtMoney(v.eligibleNecAmount))}</td>
        <td>${esc(fmtMoney(v.excluded1099KAmount))}</td>
        <td>${w9BadgeHtml(v.w9Status, v.bucket)}</td>
        <td>${bucketBadgeHtml(v.bucket)}</td>
        <td class="reason-cell">${esc(v.reason)}</td>
      </tr>
    `).join('');
  }

  function runAudit(rawText) {
    const text = String(rawText ?? '');
    if (new Blob([text]).size > MAX_CSV_BYTES) {
      showAuditError('Input exceeds the 10 MB browser-local safety limit. Please split your export by quarter or remove unused columns.');
      return;
    }

    const res = auditVendorPaymentsCsv(text);
    if (!res.ok) {
      showAuditError(res.error);
      return;
    }

    if (auditErrorEl) auditErrorEl.classList.add('hidden');
    if (auditResultsWrap) auditResultsWrap.classList.remove('hidden');
    latestAudit = res;
    resetFilterTabs();
    const s = res.summary;

    if (auditStatsEl) {
      auditStatsEl.innerHTML = `
        <div class="stat-pill">
          <div class="label">Federal 1099-NEC Required (&ge; $2,000)</div>
          <div class="value brand">${s.federalRequiredCount} vendors</div>
        </div>
        <div class="stat-pill">
          <div class="label">Check State $600 Rule ($600–$1,999)</div>
          <div class="value amber">${s.stateReviewCount} vendors</div>
        </div>
        <div class="stat-pill">
          <div class="label">Excluded (1099-K / Corp)</div>
          <div class="value">${s.excludedCount} vendors</div>
        </div>
        <div class="stat-pill">
          <div class="label">Missing W-9 on Required Filings</div>
          <div class="value ${s.missingW9RequiredCount > 0 ? 'danger' : 'brand'}">${s.missingW9RequiredCount} urgent</div>
        </div>
      `;
    }

    if (w9EmailBox) {
      const missingList = res.vendors.filter((v) => v.bucket === 'FILE_FEDERAL' && v.w9Status !== 'on_file');
      w9EmailBox.value = buildW9RequestEmail(missingList);
    }

    renderAuditTable();
  }

  function handleLocalCsvFile(file) {
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      showAuditError('File exceeds the 10 MB browser-local safety limit. Please split your export by quarter or remove unused columns.');
      if (fileInput) fileInput.value = '';
      return;
    }
    const thisSession = ++auditSessionId;
    const reader = new FileReader();
    reader.onload = () => {
      if (thisSession !== auditSessionId) return;
      csvTextarea.value = String(reader.result ?? '');
      runAudit(csvTextarea.value);
      if (fileInput) fileInput.value = '';
    };
    reader.onerror = () => {
      if (thisSession !== auditSessionId) return;
      showAuditError('Could not read the selected file locally. Please verify file permissions and ensure it is a valid UTF-8 CSV.');
      if (fileInput) fileInput.value = '';
    };
    reader.readAsText(file);
  }

  if (btnLoadSample) {
    btnLoadSample.addEventListener('click', () => {
      auditSessionId += 1;
      csvTextarea.value = SAMPLE_PAYMENTS_CSV;
      runAudit(SAMPLE_PAYMENTS_CSV);
    });
  }

  if (btnRunAudit) {
    btnRunAudit.addEventListener('click', () => {
      auditSessionId += 1;
      runAudit(csvTextarea.value);
    });
  }

  if (btnClearAudit) {
    btnClearAudit.addEventListener('click', () => {
      auditSessionId += 1;
      csvTextarea.value = '';
      latestAudit = null;
      resetFilterTabs();
      if (fileInput) fileInput.value = '';
      if (auditResultsWrap) auditResultsWrap.classList.add('hidden');
      if (auditErrorEl) auditErrorEl.classList.add('hidden');
      if (auditNoticeEl) auditNoticeEl.classList.add('hidden');
    });
  }

  if (fileInput) {
    fileInput.addEventListener('change', (ev) => {
      handleLocalCsvFile(ev.target.files?.[0]);
    });
  }

  if (dropzone) {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      handleLocalCsvFile(e.dataTransfer?.files?.[0]);
    });
  }

  filterTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.bucket || 'ALL';
      filterTabs.forEach((b) => b.classList.toggle('active', b === btn));
      renderAuditTable();
    });
  });

  if (btnExportAllCsv) {
    btnExportAllCsv.addEventListener('click', () => {
      if (!latestAudit?.ok) return;
      downloadTextFile('1099check-full-vendor-audit.csv', exportAuditCsv(latestAudit.vendors, 'ALL'));
    });
  }

  if (btnExportFederalCsv) {
    btnExportFederalCsv.addEventListener('click', () => {
      if (!latestAudit?.ok) return;
      downloadTextFile('1099check-federal-filing-list.csv', exportAuditCsv(latestAudit.vendors, 'FILE_FEDERAL'));
    });
  }

  if (btnCopyW9 && w9EmailBox) {
    btnCopyW9.addEventListener('click', async () => {
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
        await navigator.clipboard.writeText(w9EmailBox.value);
        btnCopyW9.textContent = 'Copied W-9 Request Email';
        setTimeout(() => { btnCopyW9.textContent = 'Copy W-9 Request Email'; }, 2000);
      } catch {
        w9EmailBox.focus();
        w9EmailBox.select();
        btnCopyW9.textContent = 'Selected — Press Ctrl/Cmd+C';
        setTimeout(() => { btnCopyW9.textContent = 'Copy W-9 Request Email'; }, 2500);
      }
    });
  }

  if (btnSyncCalc) {
    btnSyncCalc.addEventListener('click', () => {
      if (!latestAudit?.ok) return;
      onSyncCounts(latestAudit.summary);
    });
  }
}

async function init() {
  const auditSection = document.getElementById('csv-auditor-root');
  const calcSection = document.getElementById('efile-calc-root');
  if (!auditSection && !calcSection) return;

  const formCountInput = document.getElementById('calc-form-count');
  const directStateInput = document.getElementById('calc-direct-state');
  const tinMatchInput = document.getElementById('calc-tin-count');
  const mailToggle = document.getElementById('calc-mail-toggle');
  const rushToggle = document.getElementById('calc-rush-toggle');
  const portalToggle = document.getElementById('calc-portal-toggle');
  const calcTableBody = document.getElementById('calc-table-body');
  const calcChartWrap = document.getElementById('calc-chart-wrap');
  const calcSummaryEl = document.getElementById('calc-summary-strip');
  const exportCalcBtn = document.getElementById('btn-export-quotes');

  let renderCalculator = () => {};

  // Always wire Step 1 synchronously BEFORE any network fetch so offline audit always works
  initCsvAuditor((summary) => {
    if (formCountInput) formCountInput.value = String(summary.federalRequiredCount);
    if (directStateInput) directStateInput.value = String(Math.min(summary.federalRequiredCount, summary.directStateFilingSuggestedCount));
    if (tinMatchInput) tinMatchInput.value = String(summary.missingW9RequiredCount);
    renderCalculator();
    const target = document.getElementById('efile-calc-root');
    if (target) target.scrollIntoView({ behavior: 'smooth' });
  });

  // Update deadline countdown without requiring pricing.json
  const countdownEl = document.getElementById('days-to-deadline');
  if (countdownEl) {
    const target = new Date('2027-02-01T23:59:59Z').getTime();
    const days = Math.max(0, Math.ceil((target - Date.now()) / 86400000));
    countdownEl.textContent = `${days} days left`;
  }

  // Step 2 E-File Calculator loads pricing/affiliates JSON independently
  let pricingData = null;
  let affiliatesData = null;

  try {
    const [pRes, aRes] = await Promise.all([
      fetch('./data/pricing.json'),
      fetch('./data/affiliates.json'),
    ]);
    if (!pRes.ok || !aRes.ok) throw new Error('Failed to load pricing or affiliate JSON');
    pricingData = await pRes.json();
    affiliatesData = await aRes.json();
  } catch {
    const errBox = document.getElementById('calc-error-banner');
    if (errBox) {
      errBox.textContent = 'E-File pricing table is temporarily offline — Step 1 Local CSV Auditor above still works 100% offline.';
      errBox.classList.remove('hidden');
    }
    return;
  }

  let latestQuoteResult = null;

  renderCalculator = () => {
    if (!formCountInput || !calcTableBody) return;
    const result = calculateFilingQuotes(pricingData, {
      formCount: formCountInput.value,
      directStateCount: directStateInput ? directStateInput.value : 0,
      tinMatchCount: tinMatchInput ? tinMatchInput.value : 0,
      needPostalMail: mailToggle ? mailToggle.checked : false,
      isRushWindow: rushToggle ? rushToggle.checked : false,
      needOnlinePortal: portalToggle ? portalToggle.checked : false,
    });
    latestQuoteResult = result;

    if (calcSummaryEl) {
      const cheapest = result.input.formCount > 0 ? result.cheapestProvider : null;
      calcSummaryEl.innerHTML = `
        <div class="stat-pill">
          <div class="label">Lowest Per-Form E-File</div>
          <div class="value brand">${cheapest ? esc(`${cheapest.name.split(' ')[0]} · ${fmtMoney(cheapest.totalCost)}`) : '$0.00'}</div>
        </div>
        <div class="stat-pill">
          <div class="label">Savings vs Highest Standalone</div>
          <div class="value">${esc(fmtMoney(result.spreadSavings))}</div>
        </div>
        <div class="stat-pill">
          <div class="label">IRS 30-Day Late Penalty Risk</div>
          <div class="value danger">${esc(fmtMoney(result.penaltyExposure.within30DaysBothCopies))}</div>
        </div>
        <div class="stat-pill">
          <div class="label">After-Aug-1 Penalty Risk</div>
          <div class="value danger">${esc(fmtMoney(result.penaltyExposure.afterAug1BothCopies))}</div>
        </div>
      `;
    }

    if (calcChartWrap) {
      calcChartWrap.innerHTML = renderBarChartSvg(result.quotes);
    }

    const links = affiliatesData?.links || {};
    calcTableBody.innerHTML = result.quotes.map((q) => {
      const linkMeta = links[q.id] || {};
      const href = linkMeta.url || q.officialPricingUrl || '#';
      const relAttr = linkMeta.isSponsored ? 'noopener noreferrer sponsored' : 'noopener noreferrer';
      const ctaText = linkMeta.ctaLabel || `View ${q.name}`;
      const isLowest = result.input.formCount > 0
        && q.billingModel !== 'monthly-subscription'
        && q.id === result.cheapestProvider?.id;
      const notesHtml = q.notes.length
        ? `<div class="sub-meta-note">${q.notes.map(esc).join(' ')}</div>`
        : '';

      return `
        <tr class="${isLowest ? 'highlight-row' : ''}">
          <td>
            <strong>${esc(q.name)}</strong>
            ${isLowest ? ' <span class="badge badge-file">Lowest Total</span>' : ''}
            ${q.billingModel === 'monthly-subscription' ? ' <span class="badge badge-excl">Year-Round Plan</span>' : ''}
            <div class="sub-meta">${esc(q.tagline)}</div>
            ${notesHtml}
          </td>
          <td>${esc(fmtMoney(q.breakdown.efileBase))}</td>
          <td>${esc(fmtMoney(q.breakdown.mailCost + q.breakdown.portalCost))}</td>
          <td>${esc(fmtMoney(q.breakdown.stateCost + q.breakdown.tinCost))}</td>
          <td><strong>${esc(fmtMoney(q.totalCost))}</strong><div class="sub-meta">${esc(fmtMoney(q.effectivePerForm))}/form</div></td>
          <td>
            <a class="btn btn-sm ${isLowest ? 'btn-primary' : ''}" href="${esc(href)}" target="_blank" rel="${relAttr}">${esc(ctaText)}</a>
          </td>
        </tr>
      `;
    }).join('');
  };

  for (const el of [formCountInput, directStateInput, tinMatchInput, mailToggle, rushToggle, portalToggle]) {
    if (el) el.addEventListener('input', renderCalculator);
    if (el) el.addEventListener('change', renderCalculator);
  }

  if (exportCalcBtn) {
    exportCalcBtn.addEventListener('click', () => {
      if (!latestQuoteResult) return;
      const header = ['Provider', 'Model', 'EFile_Base_USD', 'Mail_And_Portal_USD', 'State_And_TIN_USD', 'Total_USD', 'Per_Form_USD']
        .map(safeCsvCell)
        .join(',');
      const rows = latestQuoteResult.quotes.map((q) => [
        q.name,
        q.billingModel,
        q.breakdown.efileBase.toFixed(2),
        (q.breakdown.mailCost + q.breakdown.portalCost).toFixed(2),
        (q.breakdown.stateCost + q.breakdown.tinCost).toFixed(2),
        q.totalCost.toFixed(2),
        q.effectivePerForm.toFixed(2),
      ].map(safeCsvCell).join(','));
      downloadTextFile('1099check-efile-quote-comparison.csv', `${header}\r\n${rows.join('\r\n')}\r\n`);
    });
  }

  renderCalculator();
}

init();
