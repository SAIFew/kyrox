// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import { AccessControl } from "@openzeppelin/contracts/access/AccessControl.sol";
import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title KyroxSyntheticStock
/// @notice Base Mainnet synthetic stock token (for example `kAAPL`). It tracks
/// a Chainlink reference price and is redeemable only against the USDC reserve
/// held by `KyroxMainnetVault`. It is NOT a share, is not issued by the
/// underlying company, and carries no dividend, voting or custody right.
/// @dev Supply changes only through `VAULT_ROLE`. There is no unrestricted mint.
contract KyroxSyntheticStock is ERC20, AccessControl {
    /// @notice Role allowed to mint and burn. Granted only to the vault.
    bytes32 public constant VAULT_ROLE = keccak256("KYROX_VAULT_ROLE");

    uint8 private immutable _decimals;

    event VaultMint(address indexed to, uint256 amount);
    event VaultBurn(address indexed from, uint256 amount);

    error ZeroAddress();
    error ZeroAmount();
    error BurnFromNotSelf(address from);
    error InvalidDecimals(uint8 decimals);

    constructor(string memory name_, string memory symbol_, uint8 decimals_, address admin)
        ERC20(name_, symbol_)
    {
        if (admin == address(0)) revert ZeroAddress();
        if (decimals_ == 0 || decimals_ > 18) revert InvalidDecimals(decimals_);
        _decimals = decimals_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    /// @inheritdoc ERC20
    function decimals() public view override returns (uint8) {
        return _decimals;
    }

    /// @notice Vault-only mint, used when a user buys with USDC.
    function mintByVault(address to, uint256 amount) external onlyRole(VAULT_ROLE) {
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        _mint(to, amount);
        emit VaultMint(to, amount);
    }

    /// @notice Vault-only burn of tokens already transferred to the vault.
    function burnByVault(address from, uint256 amount) external onlyRole(VAULT_ROLE) {
        if (from != msg.sender) revert BurnFromNotSelf(from);
        if (amount == 0) revert ZeroAmount();
        _burn(from, amount);
        emit VaultBurn(from, amount);
    }
}
