# 1099Check — 2026/2027 IRS Form 1099-NEC ($2,000 Threshold) Local CSV Auditor & E-File Cost Calculator

**Live Tool:** https://1099check.solxkit.com/

For Tax Year 2026 filings due **January 31, 2027 (next business day Monday, February 1, 2027)**, the IRS federal reporting threshold for Form 1099-NEC increased from **$600 to $2,000** (while Form 1099-K reinstated the $20,000 & 200-transaction floor).

1099Check is a 100% browser-local, zero-backend static compliance toolkit for U.S. small business owners, contractors, and bookkeepers:

1. **100% Browser-Local Vendor Payment CSV Auditor**: Drop or paste QuickBooks, Xero, Wave, or bank vendor CSVs in browser memory (zero server uploads) to sum multi-payment contractors across the year, strip credit card / PayPal / Venmo / Stripe 1099-K duplicates, exempt C/S-Corps (while keeping mandatory attorney/legal fee overrides), flag $600–$1,999.99 non-conforming state risk (e.g. MA, OR), export RFC-4180 formula-safe CSVs, and copy ready-to-send W-9 request emails.
2. **6-Platform Graduated E-File Cost Calculator**: Models sequential bracket pricing, USPS mailing, late-January rush surcharges, IRS TIN matching ($0.35–$1.00), and non-CF/SF direct state filing fees across TaxBandits, Tax1099 (Zenwork), Track1099 (Avalara), eFile4Biz, Yearli Core, and Gusto Simple.
3. **12 Static SEO Guides & Comparisons**: Complete static build with strict CSP headers, zero inline scripts/styles, and cookieless Cloudflare Web Analytics.

## Local Development

```bash
npm run build
npm test
```
