/**
 * 1099Check — 2026/2027 Form 1099-NEC E-File Cost Engine
 *
 * Models graduated sequential tier pricing, USPS mailing, late-January rush surcharges,
 * IRS TIN matching, direct non-CF/SF state filing, and IRS late-filing penalty exposure.
 */

function clampNonNegativeInt(val, max = 50000) {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/**
 * Computes graduated sequential pricing across brackets (e.g., first 20 at $2.89, next 130 at $2.29).
 */
export function computeGraduatedTotal(count, tiers) {
  const forms = clampNonNegativeInt(count);
  if (forms === 0 || !Array.isArray(tiers) || tiers.length === 0) return 0;

  let remaining = forms;
  let prevCap = 0;
  let total = 0;

  for (const tier of tiers) {
    if (remaining <= 0) break;
    const cap = Number(tier.upTo);
    const rate = Number(tier.rate);
    const bracketWidth = Math.max(0, cap - prevCap);
    const used = Math.min(remaining, bracketWidth);
    total += used * rate;
    remaining -= used;
    prevCap = cap;
  }

  return round2(total);
}

/**
 * Evaluates all 6 providers for a given filing scenario and sorts strictly by calculated total cost.
 */
export function calculateFilingQuotes(pricingData, input = {}) {
  const formCount = clampNonNegativeInt(input.formCount, 50000);
  const directStateCount = Math.min(formCount, clampNonNegativeInt(input.directStateCount, 50000));
  const tinMatchCount = Math.min(formCount, clampNonNegativeInt(input.tinMatchCount, 50000));
  const needPostalMail = Boolean(input.needPostalMail);
  const isRushWindow = Boolean(input.isRushWindow);
  const needOnlinePortal = Boolean(input.needOnlinePortal);

  const providers = Object.values(pricingData?.providers || {});
  const results = providers.map((p) => {
    let efileBase = 0;
    let mailCost = 0;
    let portalCost = 0;
    let stateCost = 0;
    let tinCost = 0;
    let notes = [];

    if (p.billingModel === 'per-form-tiered') {
      efileBase = computeGraduatedTotal(formCount, p.tiers);
      if (needPostalMail && formCount > 0) {
        const perMail = Number(p.postalMailPerForm || 0) + (isRushWindow ? Number(p.postalRushSurcharge || 0) : 0);
        mailCost = round2(formCount * perMail);
        if (isRushWindow && Number(p.postalRushSurcharge || 0) > 0) {
          notes.push(`Includes +$${Number(p.postalRushSurcharge).toFixed(2)}/form late-Jan rush mail surcharge.`);
        }
      }
      if (needOnlinePortal && !p.includesRecipientPortal && formCount > 0) {
        portalCost = round2(formCount * Number(p.onlineAccessPerForm || 0));
      }
      if (directStateCount > 0) {
        stateCost = round2(directStateCount * Number(p.directStatePerForm || 0));
      }
      if (tinMatchCount > 0) {
        tinCost = round2(tinMatchCount * Number(p.tinMatchPerForm || 0));
      }
    } else if (p.billingModel === 'per-form-bundle') {
      const activeTiers = needPostalMail ? p.bundleTiers : p.efileOnlyTiers;
      efileBase = computeGraduatedTotal(formCount, activeTiers);
      if (needPostalMail && formCount > 0) {
        notes.push('Print & USPS mail bundled into per-form checkout tier.');
      }
      if (directStateCount > 0) {
        stateCost = round2(directStateCount * Number(p.directStatePerForm || 0));
      }
      if (tinMatchCount > 0) {
        tinCost = round2(tinMatchCount * Number(p.tinMatchPerForm || 0));
      }
    } else if (p.billingModel === 'per-form-allin') {
      const unitRate = isRushWindow ? Number(p.rushRate || 0) : Number(p.standardRate || 0);
      efileBase = round2(formCount * unitRate);
      if (isRushWindow && formCount > 0) {
        notes.push(`Peak filing rate ($${unitRate.toFixed(2)}/form) applied.`);
      }
      notes.push('Federal, state & USPS recipient mailing bundled in base rate.');
      if (tinMatchCount > 0) {
        tinCost = round2(tinMatchCount * Number(p.tinMatchPerForm || 0));
      }
    } else if (p.billingModel === 'monthly-subscription') {
      const months = Number(p.monthsModelled || 12);
      const activePeople = Math.max(1, formCount);
      efileBase = formCount === 0
        ? 0
        : round2((Number(p.monthlyBase || 0) + activePeople * Number(p.monthlyPerPerson || 0)) * months);
      notes.push(`${months}-month Simple plan ($${p.monthlyBase}/mo + $${p.monthlyPerPerson}/person/mo) includes automated ACH payouts, W-9 collection & 1099-NEC filing.`);
    }

    const totalCost = round2(efileBase + mailCost + portalCost + stateCost + tinCost);
    const effectivePerForm = formCount > 0 ? round2(totalCost / formCount) : 0;

    return {
      id: p.id,
      name: p.name,
      tagline: p.tagline,
      billingModel: p.billingModel,
      bestFor: p.bestFor,
      officialPricingUrl: p.officialPricingUrl,
      includesFreeCorrections: Boolean(p.includesFreeCorrections),
      includesRecipientPortal: Boolean(p.includesRecipientPortal),
      breakdown: {
        efileBase,
        mailCost,
        portalCost,
        stateCost,
        tinCost,
      },
      totalCost,
      effectivePerForm,
      notes,
    };
  });

  results.sort((a, b) => a.totalCost - b.totalCost || a.name.localeCompare(b.name));

  const standaloneQuotes = results.filter((r) => r.billingModel !== 'monthly-subscription');
  const lowestStandalone = standaloneQuotes[0] || results[0] || null;
  const highestStandalone = standaloneQuotes[standaloneQuotes.length - 1] || lowestStandalone;
  const spreadSavings = lowestStandalone && highestStandalone
    ? round2(highestStandalone.totalCost - lowestStandalone.totalCost)
    : 0;

  // IRS late filing penalties apply separately to IRS copy and recipient copy
  const penalties = pricingData?.irsPenalties || {
    within30Days: 60,
    day31ToAug1: 130,
    afterAug1OrNotFiled: 340,
    intentionalDisregard: 690,
  };

  return {
    input: {
      formCount,
      directStateCount,
      tinMatchCount,
      needPostalMail,
      isRushWindow,
      needOnlinePortal,
    },
    quotes: results,
    cheapestProvider: lowestStandalone,
    spreadSavings,
    penaltyExposure: {
      within30DaysBothCopies: formCount * penalties.within30Days * 2,
      day31ToAug1BothCopies: formCount * penalties.day31ToAug1 * 2,
      afterAug1BothCopies: formCount * penalties.afterAug1OrNotFiled * 2,
      intentionalDisregardPerCopy: formCount * penalties.intentionalDisregard,
    },
  };
}
