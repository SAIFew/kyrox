// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import { Script, console2 } from "forge-std/Script.sol";

import { AggregatorV3Interface } from "../src/interfaces/AggregatorV3Interface.sol";
import { KyroxMainnetVault } from "../src/mainnet/KyroxMainnetVault.sol";
import { KyroxSyntheticStock } from "../src/mainnet/KyroxSyntheticStock.sol";

/// @title DeployMainnet
/// @notice Deploys KyroxMainnetVault and the synthetic stocks on Base Mainnet.
/// @dev Dry run (simulation only, nothing is sent):
///   forge script script/DeployMainnet.s.sol --rpc-url $BASE_MAINNET_RPC_URL --account <keystore>
/// Broadcast requires an explicit `--broadcast` AND an encrypted keystore
/// (`--account`) or hardware wallet (`--ledger`). A `PRIVATE_KEY` environment
/// variable is refused. After deployment every role is handed to the Safe and
/// the deployer renounces all of its roles. Buys start DISABLED for every
/// asset; the Safe enables them after funding the reserve and recording the
/// owner approval in deployments/base-mainnet.json.
contract DeployMainnet is Script {
    uint256 internal constant BASE_MAINNET_CHAIN_ID = 8453;

    struct AssetConfig {
        string symbol;
        string name;
        address feed;
        uint32 maxFeedAgeSeconds;
        uint256 minPriceUsdc;
        uint256 maxPriceUsdc;
        uint256 supplyCapWholeTokens;
    }

    error WrongChain(uint256 chainId);
    error PrivateKeyEnvRefused();
    error NotConfigured(string field);
    error NoCode(string field, address account);

    function run() external returns (KyroxMainnetVault vault, address[] memory stocks) {
        if (block.chainid != BASE_MAINNET_CHAIN_ID) revert WrongChain(block.chainid);
        if (bytes(vm.envOr("PRIVATE_KEY", string(""))).length != 0) revert PrivateKeyEnvRefused();
        if (bytes(vm.envOr("DEPLOYER_PRIVATE_KEY", string(""))).length != 0) {
            revert PrivateKeyEnvRefused();
        }

        string memory path = vm.envOr("KYROX_MAINNET_CONFIG", string("config/base-mainnet.json"));
        string memory json = vm.readFile(path);

        address usdc = _requireContract(json, ".usdc");
        address sequencer = _requireContract(json, ".sequencerUptimeFeed");
        // The admin must be a deployed multisig (Safe), never an EOA.
        address safe = _requireContract(json, ".admin");
        address guardian = _requireAddress(json, ".guardian");
        address reserveManager = _requireAddress(json, ".reserveManager");

        KyroxMainnetVault.RiskParams memory risk = KyroxMainnetVault.RiskParams({
            spreadBps: uint16(vm.parseJsonUint(json, ".risk.spreadBps")),
            collateralRatioBps: uint32(vm.parseJsonUint(json, ".risk.collateralRatioBps")),
            maxTradeUsdc: vm.parseJsonUint(json, ".risk.maxTradeUsdc"),
            dailyLimitUsdc: vm.parseJsonUint(json, ".risk.dailyLimitUsdc")
        });

        AssetConfig[] memory configs = _readAssets(json);
        _sequencerSanityCheck(sequencer);

        address deployer = msg.sender;
        console2.log("Deployer (temporary admin):", deployer);
        console2.log("Final admin (Safe):", safe);

        vm.startBroadcast();
        vault = new KyroxMainnetVault(usdc, sequencer, deployer, risk);
        stocks = new address[](configs.length);
        for (uint256 i = 0; i < configs.length; ++i) {
            stocks[i] = _deployAsset(vault, configs[i], safe, deployer);
        }
        vault.grantRole(vault.GUARDIAN_ROLE(), guardian);
        vault.grantRole(vault.RESERVE_MANAGER_ROLE(), reserveManager);
        vault.grantRole(vault.DEFAULT_ADMIN_ROLE(), safe);
        vault.renounceRole(vault.DEFAULT_ADMIN_ROLE(), deployer);
        vm.stopBroadcast();

        console2.log("KyroxMainnetVault:", address(vault));
        for (uint256 i = 0; i < stocks.length; ++i) {
            console2.log(configs[i].symbol, stocks[i]);
        }
        console2.log("Buys are DISABLED. Fund the reserve and enable from the Safe after approval.");
    }

    function _deployAsset(
        KyroxMainnetVault vault,
        AssetConfig memory c,
        address safe,
        address deployer
    ) internal returns (address tokenAddress) {
        KyroxSyntheticStock token = new KyroxSyntheticStock(c.name, c.symbol, 18, deployer);
        token.grantRole(token.VAULT_ROLE(), address(vault));
        vault.listAsset(
            address(token),
            c.feed,
            c.maxFeedAgeSeconds,
            c.minPriceUsdc,
            c.maxPriceUsdc,
            c.supplyCapWholeTokens * 1e18
        );
        // Hand token administration to the Safe.
        token.grantRole(token.DEFAULT_ADMIN_ROLE(), safe);
        token.renounceRole(token.DEFAULT_ADMIN_ROLE(), deployer);
        tokenAddress = address(token);
    }

    function _readAssets(string memory json) internal view returns (AssetConfig[] memory out) {
        uint256 count;
        while (vm.keyExistsJson(json, string.concat(".assets[", vm.toString(count), "]"))) {
            ++count;
        }
        if (count == 0) revert NotConfigured(".assets");
        out = new AssetConfig[](count);
        for (uint256 i = 0; i < count; ++i) {
            string memory key = string.concat(".assets[", vm.toString(i), "]");
            out[i] = AssetConfig({
                symbol: vm.parseJsonString(json, string.concat(key, ".symbol")),
                name: vm.parseJsonString(json, string.concat(key, ".name")),
                feed: _requireContract(json, string.concat(key, ".feed")),
                maxFeedAgeSeconds: uint32(
                    vm.parseJsonUint(json, string.concat(key, ".maxFeedAgeSeconds"))
                ),
                minPriceUsdc: vm.parseJsonUint(json, string.concat(key, ".minPriceUsdc")),
                maxPriceUsdc: vm.parseJsonUint(json, string.concat(key, ".maxPriceUsdc")),
                supplyCapWholeTokens: vm.parseJsonUint(
                    json, string.concat(key, ".supplyCapWholeTokens")
                )
            });
            // Fail early on a dead or mis-scaled feed.
            (, int256 answer,, uint256 updatedAt,) =
                AggregatorV3Interface(out[i].feed).latestRoundData();
            if (answer <= 0 || updatedAt == 0) revert NotConfigured(string.concat(key, ".feed"));
            console2.log(out[i].symbol, AggregatorV3Interface(out[i].feed).description());
        }
    }

    function _sequencerSanityCheck(address sequencer) internal view {
        (, int256 status,,,) = AggregatorV3Interface(sequencer).latestRoundData();
        if (status != 0 && status != 1) revert NotConfigured(".sequencerUptimeFeed");
    }

    function _requireAddress(string memory json, string memory key)
        internal
        pure
        returns (address value)
    {
        value = vm.parseJsonAddress(json, key);
        if (value == address(0)) revert NotConfigured(key);
    }

    function _requireContract(string memory json, string memory key)
        internal
        view
        returns (address value)
    {
        value = _requireAddress(json, key);
        if (value.code.length == 0) revert NoCode(key, value);
    }
}
