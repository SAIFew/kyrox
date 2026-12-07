// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import { Test } from "forge-std/Test.sol";

import { DeployMainnet } from "../script/DeployMainnet.s.sol";
import { KyroxMainnetVault } from "../src/mainnet/KyroxMainnetVault.sol";
import { KyroxSyntheticStock } from "../src/mainnet/KyroxSyntheticStock.sol";
import { MockAggregator, MockUSDC } from "./mocks/MainnetMocks.sol";

contract RehearsalSafe {
    address[] internal _owners;

    constructor() {
        _owners.push(address(0x1111));
        _owners.push(address(0x2222));
    }

    function getOwners() external view returns (address[] memory) {
        return _owners;
    }

    function getThreshold() external pure returns (uint256) {
        return 2;
    }

    function isRehearsalSafe() external pure returns (bool) {
        return true;
    }
}

contract DeployMainnetHarness is DeployMainnet {
    function deployWithJson(string memory json, address deployer)
        external
        returns (KyroxMainnetVault vault, address[] memory stocks)
    {
        return _deploy(json, deployer);
    }
}

/// @notice End-to-end, non-broadcast rehearsal of the production deployment script.
/// @dev Uses only local mocks. No RPC, wallet, private key, or real chain state is used.
contract DeployMainnetTest is Test {
    uint256 internal constant START_TIME = 1_700_000_000;
    uint32 internal constant FEED_AGE = 86_400;
    address internal constant FOUNDRY_SENDER = 0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38;

    DeployMainnetHarness internal deployment;
    MockUSDC internal usdc;
    MockAggregator internal sequencer;
    RehearsalSafe internal safe;
    MockAggregator[] internal feeds;

    address internal guardian = makeAddr("guardian");
    address internal reserveManager = makeAddr("reserveManager");

    function setUp() public {
        vm.warp(START_TIME);
        vm.chainId(8453);

        deployment = new DeployMainnetHarness();
        usdc = new MockUSDC();
        sequencer = new MockAggregator(0);
        sequencer.setStatus(0, START_TIME - 2 hours);
        safe = new RehearsalSafe();

        for (uint256 i = 0; i < 7; ++i) {
            MockAggregator feed = new MockAggregator(8);
            feed.set(int256(100e8 + i * 1e8), START_TIME - 60);
            feeds.push(feed);
        }
    }

    function test_run_deploysAndHandsOverEveryRole() public {
        (KyroxMainnetVault vault, address[] memory stocks) =
            deployment.deployWithJson(_configJson(address(safe)), FOUNDRY_SENDER);

        assertEq(address(vault.usdc()), address(usdc));
        assertEq(address(vault.sequencerUptimeFeed()), address(sequencer));
        assertEq(stocks.length, 7);
        assertEq(vault.assets().length, 7);
        assertFalse(vault.paused());

        assertTrue(vault.hasRole(vault.DEFAULT_ADMIN_ROLE(), address(safe)));
        assertFalse(vault.hasRole(vault.DEFAULT_ADMIN_ROLE(), FOUNDRY_SENDER));
        assertTrue(vault.hasRole(vault.GUARDIAN_ROLE(), guardian));
        assertTrue(vault.hasRole(vault.RESERVE_MANAGER_ROLE(), reserveManager));
        assertFalse(vault.hasRole(vault.GUARDIAN_ROLE(), address(safe)));
        assertFalse(vault.hasRole(vault.RESERVE_MANAGER_ROLE(), address(safe)));

        KyroxMainnetVault.RiskParams memory risk = vault.riskParams();
        assertEq(risk.spreadBps, 100);
        assertEq(risk.collateralRatioBps, 15_000);
        assertEq(risk.maxTradeUsdc, 1_000e6);
        assertEq(risk.dailyLimitUsdc, 5_000e6);

        for (uint256 i = 0; i < stocks.length; ++i) {
            KyroxSyntheticStock token = KyroxSyntheticStock(stocks[i]);
            assertEq(token.symbol(), _symbols()[i]);
            assertEq(token.name(), _names()[i]);
            assertEq(token.decimals(), 18);
            assertEq(token.totalSupply(), 0);

            assertTrue(token.hasRole(token.DEFAULT_ADMIN_ROLE(), address(safe)));
            assertFalse(token.hasRole(token.DEFAULT_ADMIN_ROLE(), FOUNDRY_SENDER));
            assertTrue(token.hasRole(token.VAULT_ROLE(), address(vault)));
            assertFalse(token.hasRole(token.VAULT_ROLE(), address(safe)));

            assertEq(vault.assets()[i], stocks[i]);
            KyroxMainnetVault.Asset memory asset = vault.assetConfig(stocks[i]);
            assertTrue(asset.listed);
            assertFalse(asset.buyEnabled);
            assertEq(asset.stockDecimals, 18);
            assertEq(asset.feedDecimals, 8);
            assertEq(asset.maxFeedAgeSeconds, FEED_AGE);
            assertEq(address(asset.feed), address(feeds[i]));
            assertEq(asset.minPriceUsdc, (i + 1) * 1e6);
            assertEq(asset.maxPriceUsdc, 5_000e6);
            assertEq(asset.supplyCap, (100 + i) * 1e18);
        }

        KyroxMainnetVault.Solvency memory solvency = vault.solvency();
        assertEq(solvency.reserve, 0);
        assertEq(solvency.liabilities, 0);
        assertEq(solvency.requiredReserve, 0);
        assertEq(solvency.excess, 0);
        assertTrue(solvency.solvent);
    }

    function test_run_validatesEnvironmentGuards() public {
        vm.chainId(84_532);
        vm.expectRevert(abi.encodeWithSelector(DeployMainnet.WrongChain.selector, 84_532));
        deployment.run();
        vm.chainId(8453);

        vm.setEnv("PRIVATE_KEY", "non-secret-test-value");
        vm.expectRevert(DeployMainnet.PrivateKeyEnvRefused.selector);
        deployment.run();
        vm.setEnv("PRIVATE_KEY", "");

        vm.setEnv("DEPLOYER_PRIVATE_KEY", "non-secret-test-value");
        vm.expectRevert(DeployMainnet.PrivateKeyEnvRefused.selector);
        deployment.run();
        vm.setEnv("DEPLOYER_PRIVATE_KEY", "");

        vm.setEnv("KYROX_DEPLOYER_ADDRESS", "");
        vm.expectRevert(
            abi.encodeWithSelector(DeployMainnet.NotConfigured.selector, "KYROX_DEPLOYER_ADDRESS")
        );
        deployment.run();
        vm.setEnv("KYROX_DEPLOYER_ADDRESS", vm.toString(FOUNDRY_SENDER));
    }

    function test_run_refusesZeroSafeAddress() public {
        vm.expectRevert(abi.encodeWithSelector(DeployMainnet.NotConfigured.selector, ".admin"));
        deployment.deployWithJson(_configJson(address(0)), FOUNDRY_SENDER);
    }

    function test_deploy_rejectsRiskNarrowingOverflow() public {
        vm.expectRevert(
            abi.encodeWithSelector(DeployMainnet.InvalidConfigValue.selector, ".risk.spreadBps")
        );
        deployment.deployWithJson(_configJson(address(safe), 65_536, 15_000), FOUNDRY_SENDER);

        vm.expectRevert(
            abi.encodeWithSelector(
                DeployMainnet.InvalidConfigValue.selector, ".risk.collateralRatioBps"
            )
        );
        deployment.deployWithJson(_configJson(address(safe), 100, 2 ** 32 + 10_000), FOUNDRY_SENDER);
    }

    function test_deploy_rejectsFeedMetadataMismatch() public {
        MockAggregator wrong = new MockAggregator(7);
        wrong.set(100e7, START_TIME - 60);
        feeds[0] = wrong;
        vm.expectRevert(abi.encodeWithSelector(DeployMainnet.FeedMismatch.selector, address(wrong)));
        deployment.deployWithJson(_configJson(address(safe)), FOUNDRY_SENDER);
    }

    function _configJson(address admin) internal view returns (string memory) {
        return _configJson(admin, 100, 15_000);
    }

    function _configJson(address admin, uint256 spreadBps, uint256 collateralRatioBps)
        internal
        view
        returns (string memory json)
    {
        json = string.concat(
            '{"chainId":8453,"usdc":',
            _quotedAddress(address(usdc)),
            ',"sequencerUptimeFeed":',
            _quotedAddress(address(sequencer)),
            ',"admin":',
            _quotedAddress(admin),
            ',"guardian":',
            _quotedAddress(guardian),
            ',"reserveManager":',
            _quotedAddress(reserveManager),
            ',"risk":{"spreadBps":',
            vm.toString(spreadBps),
            ',"collateralRatioBps":',
            vm.toString(collateralRatioBps),
            ',"maxTradeUsdc":1000000000,"dailyLimitUsdc":5000000000},"assets":['
        );

        for (uint256 i = 0; i < feeds.length; ++i) {
            if (i > 0) json = string.concat(json, ",");
            json = string.concat(
                json,
                '{"symbol":"',
                _symbols()[i],
                '","name":"',
                _names()[i],
                '","feed":',
                _quotedAddress(address(feeds[i])),
                ',"feedDecimals":8,"feedDescription":"mock","maxFeedAgeSeconds":86400,"minPriceUsdc":',
                vm.toString((i + 1) * 1e6),
                ',"maxPriceUsdc":5000000000,"supplyCapWholeTokens":',
                vm.toString(100 + i),
                "}"
            );
        }

        return string.concat(json, "]}");
    }

    function _quotedAddress(address account) internal pure returns (string memory) {
        return string.concat('"', vm.toString(account), '"');
    }

    function _symbols() internal pure returns (string[] memory symbols) {
        symbols = new string[](7);
        symbols[0] = "kAAPL";
        symbols[1] = "kNVDA";
        symbols[2] = "kMSFT";
        symbols[3] = "kGOOGL";
        symbols[4] = "kAMZN";
        symbols[5] = "kTSLA";
        symbols[6] = "kMETA";
    }

    function _names() internal pure returns (string[] memory names) {
        names = new string[](7);
        names[0] = "KYROX Synthetic Apple";
        names[1] = "KYROX Synthetic NVIDIA";
        names[2] = "KYROX Synthetic Microsoft";
        names[3] = "KYROX Synthetic Alphabet";
        names[4] = "KYROX Synthetic Amazon";
        names[5] = "KYROX Synthetic Tesla";
        names[6] = "KYROX Synthetic Meta";
    }
}
