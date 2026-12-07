// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import { Test } from "forge-std/Test.sol";

import { KyroxMainnetVault } from "../src/mainnet/KyroxMainnetVault.sol";
import { KyroxSyntheticStock } from "../src/mainnet/KyroxSyntheticStock.sol";
import { MockAggregator, MockUSDC } from "./mocks/MainnetMocks.sol";
import { MainnetVaultBase } from "./KyroxMainnetVault.t.sol";

/// @notice Drives random buys, sells, price moves and time jumps. Never reverts.
contract MainnetVaultHandler is Test {
    KyroxMainnetVault internal vault;
    KyroxSyntheticStock internal stock;
    MockUSDC internal usdc;
    MockAggregator internal feed;
    address[] internal actors;

    uint256 public ghostUsdcIn;
    uint256 public ghostUsdcOut;
    uint256 public ghostBuys;
    uint256 public ghostSells;

    constructor(
        KyroxMainnetVault vault_,
        KyroxSyntheticStock stock_,
        MockUSDC usdc_,
        MockAggregator feed_,
        address[] memory actors_
    ) {
        vault = vault_;
        stock = stock_;
        usdc = usdc_;
        feed = feed_;
        actors = actors_;
    }

    function buy(uint256 actorSeed, uint256 usdcIn) external {
        address actor = actors[actorSeed % actors.length];
        usdcIn = bound(usdcIn, 1e6, 10_000e6);
        vm.prank(actor);
        try vault.buy(address(stock), usdcIn, 0, block.timestamp) {
            ghostUsdcIn += usdcIn;
            ghostBuys += 1;
        } catch { }
    }

    function sell(uint256 actorSeed, uint256 fraction) external {
        address actor = actors[actorSeed % actors.length];
        uint256 balance = stock.balanceOf(actor);
        if (balance == 0) return;
        uint256 amount = (balance * bound(fraction, 1, 100)) / 100;
        if (amount == 0) return;
        vm.prank(actor);
        try vault.sell(address(stock), amount, 0, block.timestamp) returns (uint256 out) {
            ghostUsdcOut += out;
            ghostSells += 1;
        } catch { }
    }

    /// @dev Move the price by at most ±0.4% (inside the 0.5% spread).
    function movePrice(uint256 bpsSeed, bool up) external {
        (, int256 answer,,,) = feed.latestRoundData();
        uint256 bps = bound(bpsSeed, 0, 40);
        uint256 current = uint256(answer);
        uint256 next = up ? current * (10_000 + bps) / 10_000 : current * (10_000 - bps) / 10_000;
        if (next < 2e8) next = 2e8;
        feed.set(int256(next), block.timestamp);
    }

    function warp(uint256 secondsSeed) external {
        vm.warp(block.timestamp + bound(secondsSeed, 1, 6 hours));
        (, int256 answer,,,) = feed.latestRoundData();
        feed.set(answer, block.timestamp);
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function actorAt(uint256 i) external view returns (address) {
        return actors[i];
    }
}

contract KyroxMainnetVaultInvariantTest is MainnetVaultBase {
    MainnetVaultHandler internal handler;

    function setUp() public override {
        super.setUp();
        address[] memory actors = new address[](2);
        actors[0] = alice;
        actors[1] = bob;
        handler = new MainnetVaultHandler(vault, kAAPL, usdc, aaplFeed, actors);
        targetContract(address(handler));
    }

    /// @notice The campaign must exercise successful state transitions; an
    /// all-revert run is not allowed to satisfy the accounting invariants.
    function afterInvariant() public view {
        assertGt(handler.ghostBuys(), 0);
        assertGt(handler.ghostSells(), 0);
    }

    /// @notice Every USDC unit in the vault is explained by reserve + buys - sells.
    function invariant_usdcAccounting() public view {
        assertEq(
            usdc.balanceOf(address(vault)), RESERVE + handler.ghostUsdcIn() - handler.ghostUsdcOut()
        );
    }

    /// @notice Synthetic supply is held only by traders, never stranded in the vault.
    function invariant_supplyHeldByTraders() public view {
        uint256 sum;
        for (uint256 i = 0; i < handler.actorCount(); ++i) {
            sum += kAAPL.balanceOf(handler.actorAt(i));
        }
        assertEq(kAAPL.totalSupply(), sum);
        assertEq(kAAPL.balanceOf(address(vault)), 0);
    }

    /// @notice Supply never exceeds the configured cap.
    function invariant_supplyCap() public view {
        assertLe(kAAPL.totalSupply(), SUPPLY_CAP);
    }

    /// @notice Spread and collateral ratio stay within the hard-coded limits.
    function invariant_riskParamsBounded() public view {
        KyroxMainnetVault.RiskParams memory risk = vault.riskParams();
        assertLe(risk.spreadBps, vault.MAX_SPREAD_BPS());
        assertGe(risk.collateralRatioBps, vault.MIN_COLLATERAL_RATIO_BPS());
    }
}
