// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import { Test } from "forge-std/Test.sol";

import { KyroxMainnetVault } from "../src/mainnet/KyroxMainnetVault.sol";
import { KyroxSyntheticStock } from "../src/mainnet/KyroxSyntheticStock.sol";
import { MockAggregator, MockUSDC } from "./mocks/MainnetMocks.sol";

/// @notice Shared fixture for the Base Mainnet vault suites.
abstract contract MainnetVaultBase is Test {
    uint256 internal constant START_TIME = 1_700_000_000;
    uint32 internal constant MAX_FEED_AGE = 3_600;
    int256 internal constant AAPL_8DP = 230e8; // $230.00 with 8 feed decimals
    uint16 internal constant SPREAD = 50; // 0.50%
    uint32 internal constant RATIO = 12_000; // 120%
    uint256 internal constant MAX_TRADE = 10_000e6;
    uint256 internal constant DAILY = 25_000e6;
    uint256 internal constant SUPPLY_CAP = 1_000e18;
    uint256 internal constant RESERVE = 100_000e6;

    address internal admin = makeAddr("admin");
    address internal guardian = makeAddr("guardian");
    address internal treasury = makeAddr("treasury");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    MockUSDC internal usdc;
    MockAggregator internal sequencer;
    MockAggregator internal aaplFeed;
    KyroxSyntheticStock internal kAAPL;
    KyroxMainnetVault internal vault;

    function setUp() public virtual {
        vm.warp(START_TIME);
        usdc = new MockUSDC();
        sequencer = new MockAggregator(0);
        sequencer.setStatus(0, START_TIME - 2 hours);
        aaplFeed = new MockAggregator(8);
        aaplFeed.set(AAPL_8DP, START_TIME - 60);

        vault = new KyroxMainnetVault(address(usdc), address(sequencer), admin, _risk());
        kAAPL = new KyroxSyntheticStock("KYROX Synthetic Apple", "kAAPL", 18, admin);

        vm.startPrank(admin);
        kAAPL.grantRole(kAAPL.VAULT_ROLE(), address(vault));
        vault.grantRole(vault.GUARDIAN_ROLE(), guardian);
        vault.grantRole(vault.RESERVE_MANAGER_ROLE(), treasury);
        vault.listAsset(address(kAAPL), address(aaplFeed), MAX_FEED_AGE, 1e6, 10_000e6, SUPPLY_CAP);
        vault.setBuyEnabled(address(kAAPL), true);
        vm.stopPrank();

        usdc.mint(treasury, RESERVE);
        vm.startPrank(treasury);
        usdc.approve(address(vault), type(uint256).max);
        vault.depositReserve(RESERVE);
        vm.stopPrank();

        _fund(alice, 50_000e6);
        _fund(bob, 50_000e6);
    }

    function _risk() internal pure returns (KyroxMainnetVault.RiskParams memory) {
        return KyroxMainnetVault.RiskParams({
            spreadBps: SPREAD,
            collateralRatioBps: RATIO,
            maxTradeUsdc: MAX_TRADE,
            dailyLimitUsdc: DAILY
        });
    }

    function _fund(address who, uint256 amount) internal {
        usdc.mint(who, amount);
        vm.startPrank(who);
        usdc.approve(address(vault), type(uint256).max);
        kAAPL.approve(address(vault), type(uint256).max);
        vm.stopPrank();
    }

    function _buy(address who, uint256 usdcIn) internal returns (uint256) {
        vm.prank(who);
        return vault.buy(address(kAAPL), usdcIn, 0, block.timestamp);
    }

    function _sell(address who, uint256 stockIn) internal returns (uint256) {
        vm.prank(who);
        return vault.sell(address(kAAPL), stockIn, 0, block.timestamp);
    }
}

contract KyroxMainnetVaultTest is MainnetVaultBase {
    // ------------------------------------------------------------------ setup

    function test_constructor_rejectsNonSixDecimalSettlement() public {
        KyroxSyntheticStock wrong = new KyroxSyntheticStock("x", "x", 18, admin);
        vm.expectRevert(abi.encodeWithSelector(KyroxMainnetVault.InvalidUsdcDecimals.selector, 18));
        new KyroxMainnetVault(address(wrong), address(sequencer), admin, _risk());
    }

    function test_constructor_rejectsZeroAddresses() public {
        vm.expectRevert(KyroxMainnetVault.ZeroAddress.selector);
        new KyroxMainnetVault(address(usdc), address(0), admin, _risk());
    }

    function test_constructor_rejectsInvalidRisk() public {
        KyroxMainnetVault.RiskParams memory risk = _risk();
        risk.collateralRatioBps = 9_999;
        vm.expectRevert(KyroxMainnetVault.InvalidRiskParams.selector);
        new KyroxMainnetVault(address(usdc), address(sequencer), admin, risk);

        risk = _risk();
        risk.spreadBps = 501;
        vm.expectRevert(KyroxMainnetVault.InvalidRiskParams.selector);
        new KyroxMainnetVault(address(usdc), address(sequencer), admin, risk);

        risk = _risk();
        risk.dailyLimitUsdc = risk.maxTradeUsdc - 1;
        vm.expectRevert(KyroxMainnetVault.InvalidRiskParams.selector);
        new KyroxMainnetVault(address(usdc), address(sequencer), admin, risk);
    }

    function test_listAsset_requiresVaultRole() public {
        KyroxSyntheticStock unwired = new KyroxSyntheticStock("x", "kX", 18, admin);
        vm.prank(admin);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.StockNotWired.selector, address(unwired))
        );
        vault.listAsset(address(unwired), address(aaplFeed), MAX_FEED_AGE, 1e6, 10_000e6, 1e18);
    }

    function test_listAsset_startsWithBuysDisabled() public {
        KyroxSyntheticStock token = new KyroxSyntheticStock("x", "kX", 18, admin);
        vm.startPrank(admin);
        token.grantRole(token.VAULT_ROLE(), address(vault));
        vault.listAsset(address(token), address(aaplFeed), MAX_FEED_AGE, 1e6, 10_000e6, 1e18);
        vm.stopPrank();
        assertFalse(vault.assetConfig(address(token)).buyEnabled);

        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.BuyDisabled.selector, address(token))
        );
        vault.buy(address(token), 100e6, 0, block.timestamp);
    }

    function test_listAsset_rejectsSettlementTokenAndDuplicates() public {
        vm.startPrank(admin);
        vm.expectRevert(KyroxMainnetVault.SettlementTokenCannotBeStock.selector);
        vault.listAsset(address(usdc), address(aaplFeed), MAX_FEED_AGE, 1e6, 10_000e6, 1e18);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.AssetAlreadyListed.selector, address(kAAPL))
        );
        vault.listAsset(address(kAAPL), address(aaplFeed), MAX_FEED_AGE, 1e6, 10_000e6, 1e18);
        vm.stopPrank();
    }

    function test_listAsset_onlyAdmin() public {
        vm.prank(alice);
        vm.expectRevert();
        vault.listAsset(address(kAAPL), address(aaplFeed), MAX_FEED_AGE, 1e6, 10_000e6, 1e18);
    }

    // ---------------------------------------------------------------- trading

    function test_buy_mintsAtReferencePlusSpread() public {
        uint256 usdcIn = 1_000e6;
        uint256 exec = (uint256(230e6) * (10_000 + SPREAD) + 9_999) / 10_000;
        uint256 expected = (usdcIn * 1e18) / exec;

        assertEq(vault.quoteBuy(address(kAAPL), usdcIn), expected);
        uint256 out = _buy(alice, usdcIn);

        assertEq(out, expected);
        assertEq(kAAPL.balanceOf(alice), expected);
        assertEq(usdc.balanceOf(address(vault)), RESERVE + usdcIn);
        assertLe(out * exec, usdcIn * 1e18);
    }

    function test_sell_paysAtReferenceMinusSpread() public {
        uint256 stock = _buy(alice, 2_300e6);
        uint256 exec = (uint256(230e6) * (10_000 - SPREAD)) / 10_000;
        uint256 expected = (stock * exec) / 1e18;
        uint256 before = usdc.balanceOf(alice);

        assertEq(vault.quoteSell(address(kAAPL), stock), expected);
        uint256 out = _sell(alice, stock);

        assertEq(out, expected);
        assertEq(usdc.balanceOf(alice) - before, expected);
        assertEq(kAAPL.totalSupply(), 0);
    }

    function test_roundTrip_neverProfitsAtUnchangedPrice() public {
        uint256 before = usdc.balanceOf(alice);
        uint256 stock = _buy(alice, 5_000e6);
        _sell(alice, stock);
        uint256 afterBal = usdc.balanceOf(alice);
        assertLt(afterBal, before);
        // Loss is roughly two spreads (≈1%).
        assertApproxEqRel(before - afterBal, 5_000e6 / 100, 0.02e18);
    }

    function test_trade_revertsAfterDeadline() public {
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.DeadlineExpired.selector, block.timestamp - 1)
        );
        vault.buy(address(kAAPL), 100e6, 0, block.timestamp - 1);
    }

    function test_trade_enforcesSlippage() public {
        uint256 quote = vault.quoteBuy(address(kAAPL), 100e6);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.SlippageExceeded.selector, quote, quote + 1)
        );
        vault.buy(address(kAAPL), 100e6, quote + 1, block.timestamp);
    }

    function test_trade_rejectsUnlisted() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(KyroxMainnetVault.AssetNotListed.selector, bob));
        vault.buy(bob, 100e6, 0, block.timestamp);
    }

    function test_stateChangingChecks_requireEverySupplyFeedFresh() public {
        uint256 aaplStock = _buy(alice, 1_000e6);

        MockAggregator secondFeed = new MockAggregator(8);
        secondFeed.set(100e8, block.timestamp);
        KyroxSyntheticStock second = new KyroxSyntheticStock("x", "kX", 18, admin);
        vm.startPrank(admin);
        second.grantRole(second.VAULT_ROLE(), address(vault));
        vault.listAsset(address(second), address(secondFeed), MAX_FEED_AGE, 1e6, 10_000e6, 1e30);
        vault.setBuyEnabled(address(second), true);
        vm.stopPrank();

        vm.startPrank(alice);
        second.approve(address(vault), type(uint256).max);
        vault.buy(address(second), 100e6, 0, block.timestamp);
        vm.stopPrank();
        assertGt(second.totalSupply(), 0);

        uint256 staleAt = block.timestamp - MAX_FEED_AGE - 1;
        secondFeed.set(100e8, staleAt);

        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(
                KyroxMainnetVault.StaleFeed.selector, address(secondFeed), staleAt
            )
        );
        vault.buy(address(kAAPL), 100e6, 0, block.timestamp);

        vm.prank(treasury);
        vm.expectRevert(
            abi.encodeWithSelector(
                KyroxMainnetVault.StaleFeed.selector, address(secondFeed), staleAt
            )
        );
        vault.withdrawExcessReserve(treasury, 1);

        // The fresh asset's holders can still exit even while another feed is stale.
        assertGt(_sell(alice, aaplStock), 0);
    }

    // ---------------------------------------------------------------- oracle

    function test_trade_revertsWhenSequencerDown() public {
        sequencer.setStatus(1, block.timestamp - 10);
        vm.prank(alice);
        vm.expectRevert(KyroxMainnetVault.SequencerDown.selector);
        vault.buy(address(kAAPL), 100e6, 0, block.timestamp);
    }

    function test_trade_revertsDuringSequencerGracePeriod() public {
        uint256 upSince = block.timestamp - 30 minutes;
        sequencer.setStatus(0, upSince);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.SequencerGracePeriod.selector, upSince)
        );
        vault.buy(address(kAAPL), 100e6, 0, block.timestamp);
    }

    function test_trade_revertsOnStaleFeed() public {
        uint256 updatedAt = block.timestamp - MAX_FEED_AGE - 1;
        aaplFeed.set(AAPL_8DP, updatedAt);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(
                KyroxMainnetVault.StaleFeed.selector, address(aaplFeed), updatedAt
            )
        );
        vault.buy(address(kAAPL), 100e6, 0, block.timestamp);
    }

    function test_trade_revertsOnNonPositiveOrFutureAnswer() public {
        aaplFeed.set(0, block.timestamp);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.InvalidFeedAnswer.selector, address(aaplFeed))
        );
        vault.buy(address(kAAPL), 100e6, 0, block.timestamp);

        aaplFeed.set(-1, block.timestamp);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.InvalidFeedAnswer.selector, address(aaplFeed))
        );
        vault.buy(address(kAAPL), 100e6, 0, block.timestamp);

        aaplFeed.set(AAPL_8DP, block.timestamp + 1);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.InvalidFeedAnswer.selector, address(aaplFeed))
        );
        vault.buy(address(kAAPL), 100e6, 0, block.timestamp);
    }

    function test_trade_revertsOutsidePriceBand() public {
        aaplFeed.set(20_000e8, block.timestamp);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(
                KyroxMainnetVault.PriceOutsideBounds.selector, 20_000e6, 1e6, 10_000e6
            )
        );
        vault.buy(address(kAAPL), 100e6, 0, block.timestamp);
    }

    // ------------------------------------------------------------------ caps

    function test_buy_enforcesSupplyCap() public {
        vm.prank(admin);
        vault.setAssetParams(address(kAAPL), MAX_FEED_AGE, 1e6, 10_000e6, 1e18);
        uint256 quote = vault.quoteBuy(address(kAAPL), 1_000e6);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.SupplyCapExceeded.selector, quote, 1e18)
        );
        vault.buy(address(kAAPL), 1_000e6, 0, block.timestamp);
    }

    function test_trade_enforcesPerTradeCap() public {
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(
                KyroxMainnetVault.TradeTooLarge.selector, MAX_TRADE + 1, MAX_TRADE
            )
        );
        vault.buy(address(kAAPL), MAX_TRADE + 1, 0, block.timestamp);
    }

    function test_trade_enforcesDailyLimitAndResets() public {
        _buy(alice, 10_000e6);
        _buy(alice, 10_000e6);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.DailyLimitExceeded.selector, 30_000e6, DAILY)
        );
        vault.buy(address(kAAPL), 10_000e6, 0, block.timestamp);

        vm.warp(block.timestamp + 1 days);
        aaplFeed.set(AAPL_8DP, block.timestamp);
        _buy(alice, 10_000e6);
    }

    // -------------------------------------------------------------- solvency

    function test_buy_revertsWhenUndercollateralized() public {
        // Fresh vault with no reserve: a single buy cannot reach 120% coverage.
        KyroxMainnetVault empty =
            new KyroxMainnetVault(address(usdc), address(sequencer), admin, _risk());
        KyroxSyntheticStock token = new KyroxSyntheticStock("x", "kX", 18, admin);
        vm.startPrank(admin);
        token.grantRole(token.VAULT_ROLE(), address(empty));
        empty.listAsset(address(token), address(aaplFeed), MAX_FEED_AGE, 1e6, 10_000e6, 1e30);
        empty.setBuyEnabled(address(token), true);
        vm.stopPrank();

        vm.startPrank(alice);
        usdc.approve(address(empty), type(uint256).max);
        vm.expectPartialRevert(KyroxMainnetVault.Undercollateralized.selector);
        empty.buy(address(token), 1_000e6, 0, block.timestamp);
        vm.stopPrank();
    }

    function test_priceSpike_blocksBuysButSellsStillPay() public {
        _buy(alice, 10_000e6);
        _buy(bob, 10_000e6);
        // 10x move: liabilities exceed reserve * ratio.
        aaplFeed.set(2_300e8, block.timestamp);
        assertFalse(vault.solvency().solvent);

        vm.prank(bob);
        vm.expectPartialRevert(KyroxMainnetVault.Undercollateralized.selector);
        vault.buy(address(kAAPL), 100e6, 0, block.timestamp);

        uint256 balance = kAAPL.balanceOf(alice);
        uint256 out = _sell(alice, balance / 10);
        assertGt(out, 0);
    }

    function test_sell_revertsWhenReserveCannotPay() public {
        uint256 stock = _buy(alice, 10_000e6);
        uint256 excess = vault.solvency().excess;
        vm.prank(treasury);
        vault.withdrawExcessReserve(treasury, excess);
        aaplFeed.set(9_000e8, block.timestamp);
        vm.expectPartialRevert(KyroxMainnetVault.InsufficientReserve.selector);
        vm.prank(alice);
        vault.sell(address(kAAPL), stock, 0, block.timestamp);
    }

    function test_withdrawExcess_limitedToExcess() public {
        _buy(alice, 10_000e6);
        KyroxMainnetVault.Solvency memory s = vault.solvency();
        assertTrue(s.solvent);

        vm.prank(treasury);
        vm.expectRevert(
            abi.encodeWithSelector(
                KyroxMainnetVault.InsufficientReserve.selector, s.excess + 1, s.excess
            )
        );
        vault.withdrawExcessReserve(treasury, s.excess + 1);

        vm.prank(treasury);
        vault.withdrawExcessReserve(treasury, s.excess);
        assertEq(vault.solvency().excess, 0);
        assertTrue(vault.solvency().solvent);
    }

    function test_withdrawExcess_staleFeedValuedAtMaxPrice() public {
        _buy(alice, 10_000e6);
        uint256 freshExcess = vault.solvency().excess;
        aaplFeed.set(AAPL_8DP, block.timestamp - MAX_FEED_AGE - 1);
        uint256 staleExcess = vault.solvency().excess;
        assertLt(staleExcess, freshExcess);
    }

    function test_solvency_survivesRevertingFeed() public {
        _buy(alice, 1_000e6);
        aaplFeed.setRevert(true);
        KyroxMainnetVault.Solvency memory s = vault.solvency();
        uint256 expected = (kAAPL.totalSupply() * 10_000e6 + 1e18 - 1) / 1e18;
        assertEq(s.liabilities, expected);
    }

    function test_reserve_onlyManager() public {
        vm.prank(alice);
        vm.expectRevert();
        vault.depositReserve(1e6);
        vm.prank(alice);
        vm.expectRevert();
        vault.withdrawExcessReserve(alice, 1e6);
    }

    function test_withdrawExcess_requiresFreshInBandPrices() public {
        _buy(alice, 1_000e6);
        uint256 reserveBefore = usdc.balanceOf(address(vault));

        aaplFeed.set(20_000e8, block.timestamp);
        vm.prank(treasury);
        vm.expectRevert(
            abi.encodeWithSelector(
                KyroxMainnetVault.PriceOutsideBounds.selector, 20_000e6, 1e6, 10_000e6
            )
        );
        vault.withdrawExcessReserve(treasury, 1);

        uint256 updatedAt = block.timestamp - MAX_FEED_AGE - 1;
        aaplFeed.set(20_000e8, updatedAt);
        vm.prank(treasury);
        vm.expectRevert(
            abi.encodeWithSelector(
                KyroxMainnetVault.StaleFeed.selector, address(aaplFeed), updatedAt
            )
        );
        vault.withdrawExcessReserve(treasury, 1);

        aaplFeed.setRevert(true);
        vm.prank(treasury);
        vm.expectRevert();
        vault.withdrawExcessReserve(treasury, 1);
        assertEq(usdc.balanceOf(address(vault)), reserveBefore);
    }

    function test_sell_doesNotConsumeDailyBuyAllowance() public {
        uint256 first = _buy(alice, 10_000e6);
        uint256 second = _buy(alice, 10_000e6);
        uint256 day = vault.currentDay();
        assertEq(vault.dailyVolume(alice, day), 20_000e6);

        // The daily buy allowance is now full, but the holder can still exit.
        // Split the redemption to respect the per-trade cap.
        uint256 total = first + second;
        assertGt(_sell(alice, total / 2), 0);
        assertGt(_sell(alice, total - total / 2), 0);
        assertEq(kAAPL.totalSupply(), 0);
        assertEq(vault.dailyVolume(alice, day), 20_000e6);
    }

    function test_setAssetFeed_allowsHolderExitAfterMigration() public {
        uint256 stock = _buy(alice, 1_000e6);
        MockAggregator replacement = new MockAggregator(8);
        replacement.set(AAPL_8DP, block.timestamp);

        vm.prank(admin);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.BuyMustBeDisabled.selector, address(kAAPL))
        );
        vault.setAssetFeed(address(kAAPL), address(replacement));

        vm.prank(guardian);
        vault.setBuyEnabled(address(kAAPL), false);
        vm.prank(alice);
        vm.expectRevert();
        vault.setAssetFeed(address(kAAPL), address(replacement));

        aaplFeed.setRevert(true);
        vm.prank(admin);
        vault.setAssetFeed(address(kAAPL), address(replacement));
        assertEq(address(vault.assetConfig(address(kAAPL)).feed), address(replacement));
        assertGt(_sell(alice, stock), 0);
    }

    // ------------------------------------------------------- roles and pause

    function test_guardianPauses_onlyAdminUnpauses() public {
        vm.prank(guardian);
        vault.pause();

        vm.prank(alice);
        vm.expectRevert();
        vault.buy(address(kAAPL), 100e6, 0, block.timestamp);
        vm.prank(alice);
        vm.expectRevert();
        vault.sell(address(kAAPL), 1, 0, block.timestamp);

        vm.prank(guardian);
        vm.expectRevert();
        vault.unpause();

        vm.prank(admin);
        vault.unpause();
        _buy(alice, 100e6);
    }

    function test_guardianCanDisableButNotEnableBuys() public {
        vm.prank(guardian);
        vault.setBuyEnabled(address(kAAPL), false);

        vm.prank(guardian);
        vm.expectRevert();
        vault.setBuyEnabled(address(kAAPL), true);

        vm.prank(alice);
        vm.expectRevert();
        vault.setBuyEnabled(address(kAAPL), false);
    }

    function test_sellsAllowedWhenBuysDisabled() public {
        uint256 stock = _buy(alice, 1_000e6);
        vm.prank(guardian);
        vault.setBuyEnabled(address(kAAPL), false);
        assertGt(_sell(alice, stock), 0);
    }

    function test_syntheticStock_onlyVaultMintsAndBurns() public {
        vm.expectRevert();
        kAAPL.mintByVault(alice, 1);
        vm.prank(address(vault));
        vm.expectRevert(abi.encodeWithSelector(KyroxSyntheticStock.BurnFromNotSelf.selector, alice));
        kAAPL.burnByVault(alice, 1);
    }

    // ------------------------------------------------------------------ fuzz

    function testFuzz_roundTripNeverProfits(uint256 usdcIn, int256 price) public {
        price = int256(bound(uint256(price), 20e8, 9_000e8));
        usdcIn = bound(usdcIn, 1e6, MAX_TRADE);
        aaplFeed.set(price, block.timestamp);
        uint256 before = usdc.balanceOf(alice);
        uint256 stock = _buy(alice, usdcIn);
        _sell(alice, stock);
        assertLe(usdc.balanceOf(alice), before);
    }

    function testFuzz_feedDecimalsNormalise(uint8 feedDecimals) public {
        feedDecimals = uint8(bound(feedDecimals, 0, 18));
        MockAggregator feed = new MockAggregator(feedDecimals);
        feed.set(int256(230 * 10 ** uint256(feedDecimals)), block.timestamp);
        KyroxSyntheticStock token = new KyroxSyntheticStock("x", "kX", 8, admin);
        vm.startPrank(admin);
        token.grantRole(token.VAULT_ROLE(), address(vault));
        vault.listAsset(address(token), address(feed), MAX_FEED_AGE, 1e6, 10_000e6, 1e30);
        vm.stopPrank();
        // 230 USDC at $230 less spread -> just under one whole token (8 dp).
        uint256 out = vault.quoteBuy(address(token), 230e6);
        assertEq(out, (uint256(230e6) * 1e8) / ((uint256(230e6) * 10_050 + 9_999) / 10_000));
    }
}
