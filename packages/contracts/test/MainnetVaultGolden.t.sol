// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import { KyroxMainnetVault } from "../src/mainnet/KyroxMainnetVault.sol";
import { KyroxSyntheticStock } from "../src/mainnet/KyroxSyntheticStock.sol";
import { MockAggregator } from "./mocks/MainnetMocks.sol";
import { MainnetVaultBase } from "./KyroxMainnetVault.t.sol";

/// @notice Verifies KyroxMainnetVault.sol math against packages/core/fixtures/mainnet-vault-golden.json.
contract MainnetVaultGoldenTest is MainnetVaultBase {
    struct Vector {
        string name;
        string side;
        uint256 feedAnswer;
        uint8 feedDecimals;
        uint8 stockDecimals;
        uint16 spreadBps;
        uint256 amountIn;
        uint256 expectedAmountOut;
    }

    function test_matchesSharedGoldenVectors() public {
        string memory json = vm.readFile("../core/fixtures/mainnet-vault-golden.json");

        uint256 index = 0;
        while (vm.keyExistsJson(json, string.concat(".vectors[", vm.toString(index), "]"))) {
            _checkVector(_readVector(json, index));
            ++index;
        }
        assertGt(index, 0);
    }

    function _readVector(string memory json, uint256 index)
        internal
        pure
        returns (Vector memory v)
    {
        string memory key = string.concat(".vectors[", vm.toString(index), "]");
        v.name = vm.parseJsonString(json, string.concat(key, ".name"));
        v.side = vm.parseJsonString(json, string.concat(key, ".side"));
        v.feedAnswer = vm.parseUint(vm.parseJsonString(json, string.concat(key, ".feedAnswer")));
        v.feedDecimals = uint8(vm.parseJsonUint(json, string.concat(key, ".feedDecimals")));
        v.stockDecimals = uint8(vm.parseJsonUint(json, string.concat(key, ".stockDecimals")));
        v.spreadBps = uint16(vm.parseJsonUint(json, string.concat(key, ".spreadBps")));
        v.amountIn = vm.parseUint(vm.parseJsonString(json, string.concat(key, ".amountIn")));
        v.expectedAmountOut =
            vm.parseUint(vm.parseJsonString(json, string.concat(key, ".expectedAmountOut")));
    }

    function _checkVector(Vector memory v) internal {
        MockAggregator feed = new MockAggregator(v.feedDecimals);
        feed.set(int256(v.feedAnswer), block.timestamp);
        KyroxSyntheticStock token =
            new KyroxSyntheticStock("Golden", "kGLD", v.stockDecimals, admin);

        KyroxMainnetVault.RiskParams memory risk = _risk();
        risk.spreadBps = v.spreadBps;
        KyroxMainnetVault vlt =
            new KyroxMainnetVault(address(usdc), address(sequencer), admin, risk);

        vm.startPrank(admin);
        token.grantRole(token.VAULT_ROLE(), address(vlt));
        vlt.listAsset(address(token), address(feed), MAX_FEED_AGE, 1, 1e30, 1e30);
        vm.stopPrank();

        uint256 actual = keccak256(bytes(v.side)) == keccak256("buy")
            ? vlt.quoteBuy(address(token), v.amountIn)
            : vlt.quoteSell(address(token), v.amountIn);

        assertEq(actual, v.expectedAmountOut, v.name);
    }
}
