import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHRINE_FEE_BY_TIER,
  IMBUEMENT_DURATION_HOURS,
  MARKET_FEE_MAX,
  MARKET_FEE_MIN,
  calculateMarketFee,
  evaluateImbuement,
  evaluateImbuementKit,
  getDefaultImbuementState,
  parseStoredImbuementState,
} from '@/lib/imbuements-economy';

describe('calculateMarketFee', () => {
  it('returns 0 for zero or negative amounts', () => {
    expect(calculateMarketFee(0)).toBe(0);
    expect(calculateMarketFee(-500)).toBe(0);
  });

  it('enforces minimum 20 gp fee and maximum 2.5kk gp fee', () => {
    expect(calculateMarketFee(100)).toBe(MARKET_FEE_MIN);
    expect(calculateMarketFee(1_000_000)).toBe(25_000);
    expect(calculateMarketFee(500_000_000)).toBe(MARKET_FEE_MAX);
  });
});

describe('evaluateImbuement (real spreadsheet reference case)', () => {
  it('matches exact Powerful (Tier 3) totals and picks optimal hybrid routes', () => {
    const state = getDefaultImbuementState();

    const voidEv = evaluateImbuement('void', state, 3);
    expect(voidEv.allMarketRoute.totalEconomicCost).toBe(658_500);
    expect(voidEv.allTokenRoute.totalEconomicCost).toBe(418_668);
    expect(voidEv.breakEvenTokenPrice).toBeCloseTo(109_750, 2);
    // 4 GT (279,112) + 5x Grimeleech Wings (121,000) = 400,112
    expect(voidEv.bestRoute.bundleTier).toBe(2);
    expect(voidEv.bestRoute.tokenQty).toBe(4);
    expect(voidEv.bestRoute.totalEconomicCost).toBe(400_112);
    expect(voidEv.bestRoute.isHybrid).toBe(true);
    expect(voidEv.savingsVsAllToken).toBe(18_556);
    expect(voidEv.savingsVsAllMarket).toBe(258_388);

    const vampEv = evaluateImbuement('vampirism', state, 3);
    expect(vampEv.allMarketRoute.totalEconomicCost).toBe(597_500);
    expect(vampEv.allTokenRoute.totalEconomicCost).toBe(418_668);
    expect(vampEv.breakEvenTokenPrice).toBeCloseTo(597_500 / 6, 2);
    // Full 6 GT wins because 5x Piece of Dead Brain = 225,000 > 2 GT (139,556)
    expect(vampEv.bestRoute.bundleTier).toBe(3);
    expect(vampEv.bestRoute.tokenQty).toBe(6);
    expect(vampEv.bestRoute.totalEconomicCost).toBe(418_668);
    expect(vampEv.bestRoute.isHybrid).toBe(false);

    const strikeEv = evaluateImbuement('strike', state, 3);
    expect(strikeEv.allMarketRoute.totalEconomicCost).toBe(520_935);
    expect(strikeEv.allTokenRoute.totalEconomicCost).toBe(418_668);
    expect(strikeEv.breakEvenTokenPrice).toBeCloseTo(520_935 / 6, 2);
    // 4 GT (279,112) + 5x Vexclaw Talon (68,435) = 347,547
    expect(strikeEv.bestRoute.bundleTier).toBe(2);
    expect(strikeEv.bestRoute.tokenQty).toBe(4);
    expect(strikeEv.bestRoute.totalEconomicCost).toBe(347_547);
    expect(strikeEv.bestRoute.isHybrid).toBe(true);
    expect(strikeEv.savingsVsAllToken).toBe(71_121);
    expect(strikeEv.savingsVsAllMarket).toBe(173_388);
  });

  it('picks Market on Basic (Tier 1) for Vampirism and Strike, GT for Void', () => {
    const state = getDefaultImbuementState();

    expect(evaluateImbuement('void', state, 1).bestRoute.bundleTier).toBe(1);
    expect(evaluateImbuement('vampirism', state, 1).bestRoute.bundleTier).toBe(0);
    expect(evaluateImbuement('strike', state, 1).bestRoute.bundleTier).toBe(0);
  });

  it('keeps shrine fees invariant on winner and break-even while adding them to total & gp/h', () => {
    const stateA = getDefaultImbuementState();
    const stateB = getDefaultImbuementState();
    stateB.shrineFees = { 1: 0, 2: 0, 3: 500_000 };

    const a = evaluateImbuement('void', stateA, 3);
    const b = evaluateImbuement('void', stateB, 3);

    expect(a.bestRoute.bundleTier).toBe(b.bestRoute.bundleTier);
    expect(a.breakEvenTokenPrice).toBe(b.breakEvenTokenPrice);
    expect(a.totalBestWithShrine).toBe(400_112 + DEFAULT_SHRINE_FEE_BY_TIER[3]);
    expect(b.totalBestWithShrine).toBe(400_112 + 500_000);
    expect(a.costPerHourGp).toBe(a.totalBestWithShrine / IMBUEMENT_DURATION_HOURS);
  });

  it('separates economic cost from immediate cash-out when depot items are owned', () => {
    const state = getDefaultImbuementState();
    state.ownedQty.some_grimeleech_wings = 5;

    const ev = evaluateImbuement('void', state, 3);
    expect(ev.hasOwnedItemsInTier).toBe(true);
    // Economic still values the 5 wings at 121k
    expect(ev.bestRoute.totalEconomicCost).toBe(400_112);
    // Immediate cash-out skips paying for the 5 owned wings
    expect(ev.bestRoute.totalCashOutCost).toBe(279_112);
  });

  it('evaluates optional ready Imbuement Scroll comparison against best craft + shrine', () => {
    const state = getDefaultImbuementState();
    state.compareScrolls = true;
    // Void best craft + shrine = 400,112 + 250,000 = 650,112
    state.scrollPrices.void = 600_000;

    const ev = evaluateImbuement('void', state, 3);
    expect(ev.scrollComparison?.beatsCraft).toBe(true);
    expect(ev.scrollComparison?.diffGp).toBe(50_112);
  });

  it('flags tight margins below 2% threshold', () => {
    const state = getDefaultImbuementState();
    // Make 2 GT almost equal to 5x Grimeleech Wings (121,000 -> GT ≈ 60,500)
    state.goldTokenPrice = 60_800; // 2 GT = 121,600 (~0.49% diff)
    const ev = evaluateImbuement('void', state, 3);
    expect(ev.tightMargin).toBe(true);
  });

  it('applies optional 2.5% market fee to buy-offer totals', () => {
    const state = getDefaultImbuementState();
    state.includeMarketFee = true;
    const ev = evaluateImbuement('void', state, 3);
    // 25*9000=225000 (fee 5625), 25*12500=312500 (fee 7812), 5*24200=121000 (fee 3025)
    expect(ev.allMarketRoute.marketEconomicFee).toBe(5_625 + 7_812 + 3_025);
  });
});

describe('evaluateImbuementKit', () => {
  it('aggregates optimal 1x Void + 1x Vampirism + 1x Strike Powerful kit', () => {
    const state = getDefaultImbuementState();
    const kit = evaluateImbuementKit(state);

    expect(kit.totalCount).toBe(3);
    expect(kit.totalAllMarketMaterials).toBe(1_776_935);
    expect(kit.totalAllTokenMaterials).toBe(1_256_004);
    expect(kit.totalOptimalMaterials).toBe(1_166_327);
    expect(kit.totalTokensNeeded).toBe(14);
    expect(kit.savingsVsAllToken).toBe(89_677);
    expect(kit.savingsVsAllMarket).toBe(610_608);
    expect(kit.totalShrineFees).toBe(750_000);
    expect(kit.totalOptimalWithShrine).toBe(1_916_327);
    expect(kit.usesHybridRoute).toBe(true);
    expect(kit.marketShoppingList.map((i) => i.id)).toEqual([
      'some_grimeleech_wings',
      'vexclaw_talon',
    ]);
  });

  it('sanitizes malformed localStorage payloads safely', () => {
    const fallback = parseStoredImbuementState(null);
    expect(fallback.goldTokenPrice).toBe(69_778);

    const parsed = parseStoredImbuementState({
      goldTokenPrice: -50,
      selectedTier: 99,
      kitQty: { void: 2, vampirism: -1, strike: 50 },
    });
    expect(parsed.goldTokenPrice).toBe(69_778);
    expect(parsed.selectedTier).toBe(3);
    expect(parsed.kitQty).toEqual({ void: 2, vampirism: 1, strike: 20 });
  });
});
