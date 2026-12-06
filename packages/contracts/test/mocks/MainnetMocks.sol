// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

import { AggregatorV3Interface } from "../../src/interfaces/AggregatorV3Interface.sol";

/// @notice Freely mintable 6-decimal stand-in for Base Mainnet USDC in tests only.
contract MockUSDC is ERC20 {
    constructor() ERC20("Mock USD Coin", "USDC") { }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @notice Settable Chainlink AggregatorV3 mock.
contract MockAggregator is AggregatorV3Interface {
    uint8 public immutable override decimals;
    uint80 public roundId;
    int256 public answer;
    uint256 public startedAt;
    uint256 public updatedAt;
    bool public shouldRevert;

    constructor(uint8 decimals_) {
        decimals = decimals_;
    }

    function description() external pure override returns (string memory) {
        return "mock";
    }

    function set(int256 answer_, uint256 updatedAt_) external {
        roundId += 1;
        answer = answer_;
        startedAt = updatedAt_;
        updatedAt = updatedAt_;
    }

    /// @dev Sequencer feed shape: answer 0 = up, 1 = down; startedAt = status start.
    function setStatus(int256 answer_, uint256 startedAt_) external {
        roundId += 1;
        answer = answer_;
        startedAt = startedAt_;
        updatedAt = startedAt_;
    }

    function setRevert(bool value) external {
        shouldRevert = value;
    }

    function latestRoundData()
        external
        view
        override
        returns (uint80, int256, uint256, uint256, uint80)
    {
        require(!shouldRevert, "feed down");
        return (roundId, answer, startedAt, updatedAt, roundId);
    }
}
