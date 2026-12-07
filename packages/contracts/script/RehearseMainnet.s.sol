// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import { StdAssertions } from "forge-std/StdAssertions.sol";
import { StdCheats } from "forge-std/StdCheats.sol";
import { console2 } from "forge-std/console2.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import { DeployMainnet } from "./DeployMainnet.s.sol";
import { KyroxMainnetVault } from "../src/mainnet/KyroxMainnetVault.sol";
import { KyroxSyntheticStock } from "../src/mainnet/KyroxSyntheticStock.sol";

interface IForkRehearsalSafe {
    function getOwners() external view returns (address[] memory);
    function getThreshold() external view returns (uint256);
}

/// @dev Minimal Safe-shaped contract deployed only inside the fork simulation.
/// It proves the deployment accepts a multisig-shaped admin and lets the script
/// exercise role handover. It is never a production Safe and broadcasts nothing.
contract ForkRehearsalSafe is IForkRehearsalSafe {
    address[] internal _owners;

    constructor() {
        _owners.push(address(0xA11CE));
        _owners.push(address(0xB0B));
    }

    function getOwners() external view returns (address[] memory) {
        return _owners;
    }

    function getThreshold() external pure returns (uint256) {
        return 2;
    }
}

/// @title RehearseMainnet
/// @notice Non-broadcast Base Mainnet fork rehearsal of the complete reserve-vault
/// deployment and lifecycle. Intended to be run only through
/// `scripts/rehearse-mainnet-fork.sh`, which never adds `--broadcast` and never
/// supplies a signing credential.
/// @dev Requires `BASE_MAINNET_RPC_URL` and a fork block where all seven equity
/// feeds are fresh. All state changes live only in the local fork simulation.
contract RehearseMainnet is DeployMainnet, StdAssertions, StdCheats {
    address internal constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address internal constant SEQUENCER = 0xBCF85224fc0756B9Fa45aA7892530B47e10b6433;
    address internal constant FOUNDRY_SENDER = 0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38;
    address internal constant GUARDIAN = address(0x600D);
    address internal constant RESERVE_MANAGER = address(0xCAFE);
    address internal constant TRADER = address(0xBEEF);

    uint256 internal constant USDC_6DP = 1e6;
    uint256 internal constant RESERVE = 100_000e6;
    uint256 internal constant TRADE_USDC = 1_000e6;
    uint32 internal constant FEED_AGE = 86_400;

    function rehearse() external {
        if (block.chainid != BASE_MAINNET_CHAIN_ID) revert WrongChain(block.chainid);

        ForkRehearsalSafe safe = new ForkRehearsalSafe();
        (KyroxMainnetVault vault, address[] memory stocks) =
            _deploy(_configJson(address(safe)), FOUNDRY_SENDER);

        _verifyDeployment(vault, stocks, address(safe));
        _rehearseReserveAndTrading(vault, stocks, address(safe));

        console2.log("Fork rehearsal passed at block", block.number);
        console2.log("Rehearsal vault (fork only):", address(vault));
    }

    function _verifyDeployment(KyroxMainnetVault vault, address[] memory stocks, address safe)
        internal
        view
    {
        assertEq(address(vault.usdc()), USDC);
        assertEq(address(vault.sequencerUptimeFeed()), SEQUENCER);
        assertEq(stocks.length, _symbols().length);
        assertEq(vault.assets().length, stocks.length);
        assertFalse(vault.paused());

        assertTrue(vault.hasRole(vault.DEFAULT_ADMIN_ROLE(), safe));
        assertFalse(vault.hasRole(vault.DEFAULT_ADMIN_ROLE(), FOUNDRY_SENDER));
        assertTrue(vault.hasRole(vault.GUARDIAN_ROLE(), GUARDIAN));
        assertTrue(vault.hasRole(vault.RESERVE_MANAGER_ROLE(), RESERVE_MANAGER));
        assertFalse(vault.hasRole(vault.GUARDIAN_ROLE(), FOUNDRY_SENDER));
        assertFalse(vault.hasRole(vault.RESERVE_MANAGER_ROLE(), FOUNDRY_SENDER));

        KyroxMainnetVault.RiskParams memory risk = vault.riskParams();
        assertEq(risk.spreadBps, 100);
        assertEq(risk.collateralRatioBps, 15_000);
        assertEq(risk.maxTradeUsdc, TRADE_USDC);
        assertEq(risk.dailyLimitUsdc, 5_000 * USDC_6DP);

        address[7] memory feeds = _feeds();
        string[7] memory descriptions = _descriptions();
        for (uint256 i = 0; i < stocks.length; ++i) {
            KyroxSyntheticStock token = KyroxSyntheticStock(stocks[i]);
            assertEq(token.decimals(), 18);
            assertEq(token.totalSupply(), 0);
            assertTrue(token.hasRole(token.DEFAULT_ADMIN_ROLE(), safe));
            assertFalse(token.hasRole(token.DEFAULT_ADMIN_ROLE(), FOUNDRY_SENDER));
            assertTrue(token.hasRole(token.VAULT_ROLE(), address(vault)));
            assertFalse(token.hasRole(token.VAULT_ROLE(), safe));

            KyroxMainnetVault.Asset memory asset = vault.assetConfig(stocks[i]);
            assertTrue(asset.listed);
            assertFalse(asset.buyEnabled);
            assertEq(asset.stockDecimals, 18);
            assertEq(asset.feedDecimals, 8);
            assertEq(asset.maxFeedAgeSeconds, FEED_AGE);
            assertEq(address(asset.feed), feeds[i]);
            assertEq(asset.minPriceUsdc, _minPrices()[i]);
            assertEq(asset.maxPriceUsdc, _maxPrices()[i]);
            assertEq(asset.supplyCap, _supplyCaps()[i] * 1e18);
            assertEq(asset.feed.description(), descriptions[i]);
        }
    }

    function _rehearseReserveAndTrading(
        KyroxMainnetVault vault,
        address[] memory stocks,
        address safe
    ) internal {
        KyroxSyntheticStock first = KyroxSyntheticStock(stocks[0]);

        deal(USDC, RESERVE_MANAGER, RESERVE);
        vm.startPrank(RESERVE_MANAGER);
        IERC20(USDC).approve(address(vault), RESERVE);
        vault.depositReserve(RESERVE);
        vm.stopPrank();
        assertEq(IERC20(USDC).balanceOf(address(vault)), RESERVE);

        vm.prank(safe);
        vault.setBuyEnabled(address(first), true);
        assertTrue(vault.assetConfig(address(first)).buyEnabled);

        deal(USDC, TRADER, TRADE_USDC);
        vm.prank(TRADER);
        IERC20(USDC).approve(address(vault), TRADE_USDC);

        uint256 quoted = vault.quoteBuy(address(first), TRADE_USDC);
        assertGt(quoted, 0);
        vm.prank(TRADER);
        uint256 stockOut = vault.buy(address(first), TRADE_USDC, quoted, block.timestamp);
        assertEq(stockOut, quoted);
        assertEq(first.balanceOf(TRADER), quoted);

        vm.prank(TRADER);
        first.approve(address(vault), type(uint256).max);

        KyroxMainnetVault.Solvency memory afterBuy = vault.solvency();
        assertTrue(afterBuy.solvent);
        assertEq(afterBuy.reserve, RESERVE + TRADE_USDC);

        uint256 quotedUsdc = vault.quoteSell(address(first), stockOut);
        assertGt(quotedUsdc, 0);
        vm.prank(TRADER);
        uint256 usdcOut = vault.sell(address(first), stockOut, quotedUsdc, block.timestamp);
        assertEq(usdcOut, quotedUsdc);
        assertEq(first.totalSupply(), 0);

        KyroxMainnetVault.Solvency memory afterSell = vault.solvency();
        assertTrue(afterSell.solvent);
        assertEq(afterSell.liabilities, 0);

        uint256 beforeWithdraw = IERC20(USDC).balanceOf(RESERVE_MANAGER);
        vm.prank(RESERVE_MANAGER);
        vault.withdrawExcessReserve(RESERVE_MANAGER, USDC_6DP);
        assertEq(IERC20(USDC).balanceOf(RESERVE_MANAGER) - beforeWithdraw, USDC_6DP);

        vm.prank(GUARDIAN);
        vault.setBuyEnabled(address(first), false);
        vm.prank(TRADER);
        vm.expectRevert(
            abi.encodeWithSelector(KyroxMainnetVault.BuyDisabled.selector, address(first))
        );
        vault.buy(address(first), TRADE_USDC, 0, block.timestamp);

        vm.prank(GUARDIAN);
        vault.pause();
        assertTrue(vault.paused());
        vm.prank(GUARDIAN);
        vm.expectRevert();
        vault.unpause();
        vm.prank(safe);
        vault.unpause();
        assertFalse(vault.paused());
    }

    function _configJson(address safe) internal view returns (string memory json) {
        address[7] memory feeds = _feeds();
        string[7] memory descriptions = _descriptions();
        json = string.concat(
            '{"chainId":8453,"usdc":"',
            vm.toString(USDC),
            '","sequencerUptimeFeed":"',
            vm.toString(SEQUENCER),
            '","admin":"',
            vm.toString(safe),
            '","guardian":"',
            vm.toString(GUARDIAN),
            '","reserveManager":"',
            vm.toString(RESERVE_MANAGER),
            '","risk":{"spreadBps":100,"collateralRatioBps":15000,',
            '"maxTradeUsdc":1000000000,"dailyLimitUsdc":5000000000},"assets":['
        );

        for (uint256 i = 0; i < feeds.length; ++i) {
            if (i > 0) json = string.concat(json, ",");
            json = string.concat(
                json,
                '{"symbol":"',
                _symbols()[i],
                '","name":"',
                _names()[i],
                '","feed":"',
                vm.toString(feeds[i]),
                '","feedDecimals":8,"feedDescription":"',
                descriptions[i],
                '","maxFeedAgeSeconds":86400,"minPriceUsdc":',
                vm.toString(_minPrices()[i]),
                ',"maxPriceUsdc":',
                vm.toString(_maxPrices()[i]),
                ',"supplyCapWholeTokens":',
                vm.toString(_supplyCaps()[i]),
                "}"
            );
        }
        return string.concat(json, "]}");
    }

    function _symbols() internal pure returns (string[7] memory values) {
        values = ["kAAPL", "kNVDA", "kMSFT", "kGOOGL", "kAMZN", "kTSLA", "kMETA"];
    }

    function _names() internal pure returns (string[7] memory values) {
        values = [
            "KYROX Synthetic Apple",
            "KYROX Synthetic NVIDIA",
            "KYROX Synthetic Microsoft",
            "KYROX Synthetic Alphabet",
            "KYROX Synthetic Amazon",
            "KYROX Synthetic Tesla",
            "KYROX Synthetic Meta"
        ];
    }

    function _feeds() internal pure returns (address[7] memory values) {
        values = [
            0x787f13dEa48Db0897CbCDD985de77809D837F988,
            0x04689a41629776563E6822F76f2e57D148d28513,
            0xeB10A6c9aa7E537aEd766C08c35Dae35B321b18c,
            0x5bF49E0ffA937CE2FfF033c739aD7C634c4D34F2,
            0x06A8E4b3aBB3B7543d8396FB2B763d22820cB295,
            0xFaf869185383a24F8cb00e27BdA6b63B9905DCb4,
            0x6526aE6797A76123638b863AeE4dD27Ba4E4b27D
        ];
    }

    function _descriptions() internal pure returns (string[7] memory values) {
        values = [
            "Coinbase AAPL",
            "Coinbase NVDA",
            "Coinbase MSFT",
            "Coinbase GOOGL",
            "Coinbase AMZN",
            "Coinbase TSLA",
            "Coinbase META"
        ];
    }

    function _minPrices() internal pure returns (uint256[7] memory values) {
        values = [uint256(50e6), 20e6, 100e6, 50e6, 50e6, 50e6, 100e6];
    }

    function _maxPrices() internal pure returns (uint256[7] memory values) {
        values = [uint256(1_000e6), 1_000e6, 2_000e6, 1_000e6, 1_000e6, 2_000e6, 3_000e6];
    }

    function _supplyCaps() internal pure returns (uint256[7] memory values) {
        values = [uint256(500), 500, 250, 500, 500, 250, 200];
    }
}
