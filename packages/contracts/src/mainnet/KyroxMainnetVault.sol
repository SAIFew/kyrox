// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import { AccessControl } from "@openzeppelin/contracts/access/AccessControl.sol";
import { IAccessControl } from "@openzeppelin/contracts/access/IAccessControl.sol";
import { Pausable } from "@openzeppelin/contracts/utils/Pausable.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { IERC20Metadata } from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { Math } from "@openzeppelin/contracts/utils/math/Math.sol";

import { AggregatorV3Interface } from "../interfaces/AggregatorV3Interface.sol";
import { KyroxSyntheticStock } from "./KyroxSyntheticStock.sol";

/// @title KyroxMainnetVault
/// @notice Reserve-backed synthetic stock venue for Base Mainnet, settled in real USDC.
/// @dev Design summary (see ADR-0013):
/// - Real USDC cannot be minted, so the vault holds a USDC reserve and is the
///   counterparty to every trade. Buys add USDC; sells pay USDC out.
/// - Prices come only from Chainlink Data Feeds, gated by the Base L2 sequencer
///   uptime feed and a grace period. There is no admin price setter.
/// - Every buy must leave `reserve * 10_000 >= liabilities * collateralRatioBps`,
///   where liabilities value outstanding synthetic supply conservatively (a
///   stale or invalid feed is valued at the asset's `maxPrice`).
/// - Sells never need a solvency check: when solvent before, a sell at a price
///   at or below the reference price keeps the vault solvent (ratio >= 1).
/// - A spread on both sides blunts oracle-latency arbitrage. It MUST exceed the
///   feed deviation threshold configured by Chainlink.
/// - Per-asset supply caps, per-trade caps and per-address daily buy caps bound
///   exposure. Sells keep the per-trade cap but do not consume the daily buy
///   allowance, so risk-reducing redemptions cannot be trapped by buy volume.
/// - Newly listed assets start with buys disabled; the admin (a Safe) enables
///   them after the reserve is funded and the owner approval is recorded.
contract KyroxMainnetVault is AccessControl, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice May pause trading. Cannot unpause.
    bytes32 public constant GUARDIAN_ROLE = keccak256("KYROX_GUARDIAN_ROLE");
    /// @notice May deposit reserve and withdraw only the excess above required collateral.
    bytes32 public constant RESERVE_MANAGER_ROLE = keccak256("KYROX_RESERVE_MANAGER_ROLE");

    uint8 public constant USDC_DECIMALS = 6;
    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_SPREAD_BPS = 500;
    uint256 public constant MIN_COLLATERAL_RATIO_BPS = 10_000;
    uint256 public constant MAX_COLLATERAL_RATIO_BPS = 50_000;
    uint256 public constant MAX_ASSETS = 16;
    uint32 public constant MAX_FEED_AGE_SECONDS = 1 days;
    uint256 public constant SEQUENCER_GRACE_PERIOD = 1 hours;

    IERC20 public immutable usdc;
    AggregatorV3Interface public immutable sequencerUptimeFeed;

    struct Asset {
        bool listed;
        bool buyEnabled;
        uint8 stockDecimals;
        uint8 feedDecimals;
        uint32 maxFeedAgeSeconds;
        AggregatorV3Interface feed;
        uint256 minPriceUsdc;
        uint256 maxPriceUsdc;
        uint256 supplyCap;
    }

    struct RiskParams {
        uint16 spreadBps;
        uint32 collateralRatioBps;
        uint256 maxTradeUsdc;
        uint256 dailyLimitUsdc;
    }

    struct Solvency {
        uint256 reserve;
        uint256 liabilities;
        uint256 requiredReserve;
        uint256 excess;
        bool solvent;
    }

    RiskParams private _risk;
    mapping(address stock => Asset asset) private _assets;
    address[] private _assetList;
    mapping(address account => mapping(uint256 day => uint256 usdcNotional)) public dailyVolume;

    event AssetListed(
        address indexed stock,
        address indexed feed,
        uint8 stockDecimals,
        uint8 feedDecimals,
        uint32 maxFeedAgeSeconds,
        uint256 minPriceUsdc,
        uint256 maxPriceUsdc,
        uint256 supplyCap
    );
    event AssetParamsUpdated(
        address indexed stock,
        uint32 maxFeedAgeSeconds,
        uint256 minPriceUsdc,
        uint256 maxPriceUsdc,
        uint256 supplyCap
    );
    event AssetFeedUpdated(address indexed stock, address indexed feed, uint8 feedDecimals);
    event BuyEnabledSet(address indexed stock, bool enabled);
    event RiskParamsUpdated(
        uint16 spreadBps, uint32 collateralRatioBps, uint256 maxTradeUsdc, uint256 dailyLimitUsdc
    );
    event ReserveDeposited(address indexed from, uint256 amount);
    event ReserveWithdrawn(address indexed to, uint256 amount);
    event Trade(
        address indexed trader,
        address indexed stock,
        bool indexed isBuy,
        uint256 usdcAmount,
        uint256 stockAmount,
        uint256 referencePriceUsdc,
        uint256 executionPriceUsdc,
        uint80 feedRoundId,
        uint256 feedUpdatedAt
    );

    error ZeroAddress();
    error ZeroAmount();
    error InvalidUsdcDecimals(uint8 actual);
    error InvalidRiskParams();
    error InvalidAssetParams();
    error InvalidStockDecimals(uint8 decimals);
    error InvalidFeedDecimals(uint8 decimals);
    error StockNotWired(address stock);
    error SettlementTokenCannotBeStock();
    error TooManyAssets();
    error AssetAlreadyListed(address stock);
    error AssetNotListed(address stock);
    error BuyMustBeDisabled(address stock);
    error BuyDisabled(address stock);
    error SequencerDown();
    error SequencerGracePeriod(uint256 upSince);
    error InvalidFeedAnswer(address feed);
    error StaleFeed(address feed, uint256 updatedAt);
    error PriceOutsideBounds(uint256 price, uint256 minPrice, uint256 maxPrice);
    error SupplyCapExceeded(uint256 newSupply, uint256 cap);
    error TradeTooLarge(uint256 usdcNotional, uint256 maxTradeUsdc);
    error DailyLimitExceeded(uint256 used, uint256 limit);
    error InsufficientReserve(uint256 required, uint256 available);
    error Undercollateralized(uint256 reserve, uint256 requiredReserve);
    error UnexpectedTransferAmount(uint256 expected, uint256 received);
    error UnexpectedMintAmount(uint256 expected, uint256 received);
    error ZeroOutput();
    error SlippageExceeded(uint256 amountOut, uint256 minAmountOut);
    error DeadlineExpired(uint256 deadline);

    constructor(
        address usdc_,
        address sequencerUptimeFeed_,
        address admin,
        RiskParams memory risk
    ) {
        if (usdc_ == address(0) || sequencerUptimeFeed_ == address(0) || admin == address(0)) {
            revert ZeroAddress();
        }
        uint8 actual = IERC20Metadata(usdc_).decimals();
        if (actual != USDC_DECIMALS) revert InvalidUsdcDecimals(actual);
        usdc = IERC20(usdc_);
        sequencerUptimeFeed = AggregatorV3Interface(sequencerUptimeFeed_);
        _setRiskParams(risk);
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    // ---------------------------------------------------------------------
    // Administration (DEFAULT_ADMIN_ROLE must be a multisig in production)
    // ---------------------------------------------------------------------

    /// @notice List a synthetic stock. Buys start disabled.
    /// @dev The vault must already hold `VAULT_ROLE` on the token.
    function listAsset(
        address stock,
        address feed,
        uint32 maxFeedAgeSeconds,
        uint256 minPriceUsdc,
        uint256 maxPriceUsdc,
        uint256 supplyCap
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (stock == address(0) || feed == address(0)) revert ZeroAddress();
        if (stock == address(usdc)) revert SettlementTokenCannotBeStock();
        if (_assets[stock].listed) revert AssetAlreadyListed(stock);
        if (_assetList.length >= MAX_ASSETS) revert TooManyAssets();
        _validateAssetParams(maxFeedAgeSeconds, minPriceUsdc, maxPriceUsdc, supplyCap);

        uint8 stockDecimals = IERC20Metadata(stock).decimals();
        if (stockDecimals == 0 || stockDecimals > 18) revert InvalidStockDecimals(stockDecimals);
        uint8 feedDecimals = AggregatorV3Interface(feed).decimals();
        if (feedDecimals > 18) revert InvalidFeedDecimals(feedDecimals);
        bytes32 vaultRole = KyroxSyntheticStock(stock).VAULT_ROLE();
        if (!IAccessControl(stock).hasRole(vaultRole, address(this))) revert StockNotWired(stock);

        _assets[stock] = Asset({
            listed: true,
            buyEnabled: false,
            stockDecimals: stockDecimals,
            feedDecimals: feedDecimals,
            maxFeedAgeSeconds: maxFeedAgeSeconds,
            feed: AggregatorV3Interface(feed),
            minPriceUsdc: minPriceUsdc,
            maxPriceUsdc: maxPriceUsdc,
            supplyCap: supplyCap
        });
        _assetList.push(stock);

        emit AssetListed(
            stock,
            feed,
            stockDecimals,
            feedDecimals,
            maxFeedAgeSeconds,
            minPriceUsdc,
            maxPriceUsdc,
            supplyCap
        );
    }

    function setAssetParams(
        address stock,
        uint32 maxFeedAgeSeconds,
        uint256 minPriceUsdc,
        uint256 maxPriceUsdc,
        uint256 supplyCap
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        Asset storage asset = _requireListedStorage(stock);
        _validateAssetParams(maxFeedAgeSeconds, minPriceUsdc, maxPriceUsdc, supplyCap);
        asset.maxFeedAgeSeconds = maxFeedAgeSeconds;
        asset.minPriceUsdc = minPriceUsdc;
        asset.maxPriceUsdc = maxPriceUsdc;
        asset.supplyCap = supplyCap;
        emit AssetParamsUpdated(stock, maxFeedAgeSeconds, minPriceUsdc, maxPriceUsdc, supplyCap);
    }

    /// @notice Replace a broken or deprecated price feed. Buys must be disabled
    /// first so the Safe cannot change the execution price of an open buy market.
    /// Holders can redeem against the replacement feed once it is healthy.
    function setAssetFeed(address stock, address feed) external onlyRole(DEFAULT_ADMIN_ROLE) {
        Asset storage asset = _requireListedStorage(stock);
        if (feed == address(0)) revert ZeroAddress();
        if (asset.buyEnabled) revert BuyMustBeDisabled(stock);
        uint8 feedDecimals = AggregatorV3Interface(feed).decimals();
        if (feedDecimals > 18) revert InvalidFeedDecimals(feedDecimals);
        asset.feed = AggregatorV3Interface(feed);
        asset.feedDecimals = feedDecimals;
        emit AssetFeedUpdated(stock, feed, feedDecimals);
    }

    /// @notice Enable or disable buys. Sells stay available so holders can exit.
    function setBuyEnabled(address stock, bool enabled) external {
        Asset storage asset = _requireListedStorage(stock);
        // Anyone with GUARDIAN_ROLE may disable; only the admin may enable.
        if (enabled) {
            _checkRole(DEFAULT_ADMIN_ROLE);
        } else if (!hasRole(GUARDIAN_ROLE, msg.sender)) {
            _checkRole(DEFAULT_ADMIN_ROLE);
        }
        asset.buyEnabled = enabled;
        emit BuyEnabledSet(stock, enabled);
    }

    function setRiskParams(RiskParams calldata risk) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setRiskParams(risk);
    }

    function pause() external onlyRole(GUARDIAN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    // ---------------------------------------------------------------------
    // Reserve
    // ---------------------------------------------------------------------

    function depositReserve(uint256 amount) external nonReentrant onlyRole(RESERVE_MANAGER_ROLE) {
        if (amount == 0) revert ZeroAmount();
        _pullUsdc(msg.sender, amount);
        emit ReserveDeposited(msg.sender, amount);
    }

    /// @notice Withdraw USDC above the required collateral. Every supply-bearing
    /// feed must be fresh, valid, and in-band; stale/out-of-band prices cannot
    /// create withdrawable excess.
    function withdrawExcessReserve(address to, uint256 amount)
        external
        nonReentrant
        onlyRole(RESERVE_MANAGER_ROLE)
    {
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        _requireSequencerUp();
        _requireFreshPricesForSupply();
        Solvency memory s = solvency();
        if (amount > s.excess) revert InsufficientReserve(amount, s.excess);
        usdc.safeTransfer(to, amount);
        emit ReserveWithdrawn(to, amount);
    }

    // ---------------------------------------------------------------------
    // Trading
    // ---------------------------------------------------------------------

    /// @notice Buy a synthetic stock with USDC at the Chainlink price plus spread.
    function buy(address stock, uint256 usdcIn, uint256 minStockOut, uint256 deadline)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 stockOut)
    {
        if (block.timestamp > deadline) revert DeadlineExpired(deadline);
        if (usdcIn == 0) revert ZeroAmount();
        Asset memory asset = _requireListed(stock);
        if (!asset.buyEnabled) revert BuyDisabled(stock);

        (uint256 refPrice, uint80 roundId, uint256 updatedAt) = _tradePrice(asset, true);
        uint256 execPrice = Math.mulDiv(refPrice, BPS + _risk.spreadBps, BPS, Math.Rounding.Ceil);
        stockOut = Math.mulDiv(usdcIn, 10 ** uint256(asset.stockDecimals), execPrice);
        if (stockOut == 0) revert ZeroOutput();
        if (stockOut < minStockOut) revert SlippageExceeded(stockOut, minStockOut);

        {
            uint256 newSupply = IERC20(stock).totalSupply() + stockOut;
            if (newSupply > asset.supplyCap) revert SupplyCapExceeded(newSupply, asset.supplyCap);
        }
        _consumeLimits(usdcIn, true);
        _pullUsdc(msg.sender, usdcIn);
        _mintChecked(stock, msg.sender, stockOut);

        {
            _requireFreshPricesForSupply();
            Solvency memory s = solvency();
            if (!s.solvent) revert Undercollateralized(s.reserve, s.requiredReserve);
        }

        emit Trade(
            msg.sender, stock, true, usdcIn, stockOut, refPrice, execPrice, roundId, updatedAt
        );
    }

    /// @notice Sell a synthetic stock for USDC at the Chainlink price minus spread.
    function sell(address stock, uint256 stockIn, uint256 minUsdcOut, uint256 deadline)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 usdcOut)
    {
        if (block.timestamp > deadline) revert DeadlineExpired(deadline);
        if (stockIn == 0) revert ZeroAmount();
        Asset memory asset = _requireListed(stock);

        (uint256 refPrice, uint80 roundId, uint256 updatedAt) = _tradePrice(asset, false);
        uint256 execPrice = Math.mulDiv(refPrice, BPS - _risk.spreadBps, BPS);
        usdcOut = Math.mulDiv(stockIn, execPrice, 10 ** uint256(asset.stockDecimals));
        if (usdcOut == 0) revert ZeroOutput();
        if (usdcOut < minUsdcOut) revert SlippageExceeded(usdcOut, minUsdcOut);
        {
            uint256 available = usdc.balanceOf(address(this));
            if (usdcOut > available) revert InsufficientReserve(usdcOut, available);
        }
        _consumeLimits(usdcOut, false);
        _pullAndBurnChecked(stock, msg.sender, stockIn);
        usdc.safeTransfer(msg.sender, usdcOut);

        emit Trade(
            msg.sender, stock, false, usdcOut, stockIn, refPrice, execPrice, roundId, updatedAt
        );
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    /// @notice Price-only buy quote. Execution checks (pause, buy enablement,
    /// limits, supply cap, reserve and solvency) are not simulated.
    function quoteBuy(address stock, uint256 usdcIn) external view returns (uint256) {
        Asset memory asset = _requireListed(stock);
        (uint256 refPrice,,) = _tradePrice(asset, true);
        uint256 execPrice = Math.mulDiv(refPrice, BPS + _risk.spreadBps, BPS, Math.Rounding.Ceil);
        return Math.mulDiv(usdcIn, 10 ** uint256(asset.stockDecimals), execPrice);
    }

    /// @notice Price-only sell quote. Execution checks (pause, limits and
    /// available reserve) are not simulated.
    function quoteSell(address stock, uint256 stockIn) external view returns (uint256) {
        Asset memory asset = _requireListed(stock);
        (uint256 refPrice,,) = _tradePrice(asset, false);
        uint256 execPrice = Math.mulDiv(refPrice, BPS - _risk.spreadBps, BPS);
        return Math.mulDiv(stockIn, execPrice, 10 ** uint256(asset.stockDecimals));
    }

    /// @notice Reserve, conservatively valued liabilities and excess.
    function solvency() public view returns (Solvency memory s) {
        s.reserve = usdc.balanceOf(address(this));
        uint256 length = _assetList.length;
        for (uint256 i = 0; i < length; ++i) {
            address stock = _assetList[i];
            uint256 supply = IERC20(stock).totalSupply();
            if (supply == 0) continue;
            Asset memory asset = _assets[stock];
            uint256 price = _liabilityPrice(asset);
            s.liabilities += Math.mulDiv(
                supply, price, 10 ** uint256(asset.stockDecimals), Math.Rounding.Ceil
            );
        }
        s.requiredReserve =
            Math.mulDiv(s.liabilities, _risk.collateralRatioBps, BPS, Math.Rounding.Ceil);
        s.solvent = s.reserve >= s.requiredReserve;
        s.excess = s.solvent ? s.reserve - s.requiredReserve : 0;
    }

    function assetConfig(address stock) external view returns (Asset memory) {
        return _assets[stock];
    }

    function assets() external view returns (address[] memory) {
        return _assetList;
    }

    function riskParams() external view returns (RiskParams memory) {
        return _risk;
    }

    function currentDay() public view returns (uint256) {
        return block.timestamp / 1 days;
    }

    // ---------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------

    function _setRiskParams(RiskParams memory risk) private {
        if (
            risk.spreadBps > MAX_SPREAD_BPS || risk.collateralRatioBps < MIN_COLLATERAL_RATIO_BPS
                || risk.collateralRatioBps > MAX_COLLATERAL_RATIO_BPS || risk.maxTradeUsdc == 0
                || risk.dailyLimitUsdc < risk.maxTradeUsdc
        ) revert InvalidRiskParams();
        _risk = risk;
        emit RiskParamsUpdated(
            risk.spreadBps, risk.collateralRatioBps, risk.maxTradeUsdc, risk.dailyLimitUsdc
        );
    }

    function _validateAssetParams(
        uint32 maxFeedAgeSeconds,
        uint256 minPriceUsdc,
        uint256 maxPriceUsdc,
        uint256 supplyCap
    ) private pure {
        if (
            maxFeedAgeSeconds == 0 || maxFeedAgeSeconds > MAX_FEED_AGE_SECONDS || minPriceUsdc == 0
                || maxPriceUsdc < minPriceUsdc || supplyCap == 0
        ) revert InvalidAssetParams();
    }

    function _requireListed(address stock) private view returns (Asset memory a) {
        a = _assets[stock];
        if (!a.listed) revert AssetNotListed(stock);
    }

    function _requireListedStorage(address stock) private view returns (Asset storage a) {
        a = _assets[stock];
        if (!a.listed) revert AssetNotListed(stock);
    }

    function _consumeLimits(uint256 usdcNotional, bool consumeDailyBuyAllowance) private {
        RiskParams memory risk = _risk;
        if (usdcNotional > risk.maxTradeUsdc) {
            revert TradeTooLarge(usdcNotional, risk.maxTradeUsdc);
        }
        if (!consumeDailyBuyAllowance) return;
        uint256 day = currentDay();
        uint256 used = dailyVolume[msg.sender][day] + usdcNotional;
        if (used > risk.dailyLimitUsdc) revert DailyLimitExceeded(used, risk.dailyLimitUsdc);
        dailyVolume[msg.sender][day] = used;
    }

    function _pullUsdc(address from, uint256 amount) private {
        uint256 before = usdc.balanceOf(address(this));
        usdc.safeTransferFrom(from, address(this), amount);
        uint256 received = usdc.balanceOf(address(this)) - before;
        if (received != amount) revert UnexpectedTransferAmount(amount, received);
    }

    function _mintChecked(address stock, address to, uint256 amount) private {
        uint256 before = IERC20(stock).balanceOf(to);
        KyroxSyntheticStock(stock).mintByVault(to, amount);
        uint256 minted = IERC20(stock).balanceOf(to) - before;
        if (minted != amount) revert UnexpectedMintAmount(amount, minted);
    }

    function _pullAndBurnChecked(address stock, address from, uint256 amount) private {
        IERC20 token = IERC20(stock);
        uint256 before = token.balanceOf(address(this));
        token.safeTransferFrom(from, address(this), amount);
        uint256 received = token.balanceOf(address(this)) - before;
        if (received != amount) revert UnexpectedTransferAmount(amount, received);
        KyroxSyntheticStock(stock).burnByVault(address(this), amount);
    }

    /// @dev State-changing solvency checks must not value a stale or out-of-band
    /// feed at a configured maximum that is below its last actual answer. Require
    /// a fresh, valid, in-band price for every outstanding synthetic supply.
    function _requireFreshPricesForSupply() private view {
        uint256 length = _assetList.length;
        for (uint256 i = 0; i < length; ++i) {
            address stock = _assetList[i];
            if (IERC20(stock).totalSupply() == 0) continue;
            _tradePrice(_assets[stock], true);
        }
    }

    function _requireSequencerUp() private view {
        (, int256 answer, uint256 startedAt,,) = sequencerUptimeFeed.latestRoundData();
        // 0 = up, 1 = down. `startedAt` is when the current status began.
        if (answer != 0) revert SequencerDown();
        if (startedAt == 0 || block.timestamp - startedAt <= SEQUENCER_GRACE_PERIOD) {
            revert SequencerGracePeriod(startedAt);
        }
    }

    /// @dev Fresh, positive, in-band feed price in 6-decimal USDC per whole token.
    /// Buys round the reference price up, sells round it down.
    function _tradePrice(Asset memory a, bool roundUp)
        private
        view
        returns (uint256 price, uint80 roundId, uint256 updatedAt)
    {
        _requireSequencerUp();
        int256 answer;
        (roundId, answer,, updatedAt,) = a.feed.latestRoundData();
        if (answer <= 0 || updatedAt == 0 || updatedAt > block.timestamp) {
            revert InvalidFeedAnswer(address(a.feed));
        }
        if (block.timestamp - updatedAt > a.maxFeedAgeSeconds) {
            revert StaleFeed(address(a.feed), updatedAt);
        }
        price = _toUsdc(uint256(answer), a.feedDecimals, roundUp);
        if (price == 0 || price < a.minPriceUsdc || price > a.maxPriceUsdc) {
            revert PriceOutsideBounds(price, a.minPriceUsdc, a.maxPriceUsdc);
        }
    }

    /// @dev Conservative liability price. Never reverts on feed failure: a stale,
    /// invalid or reverting feed is valued at `maxPriceUsdc`; a fresh price above
    /// the band is used as-is (higher is more conservative).
    function _liabilityPrice(Asset memory a) private view returns (uint256) {
        try a.feed.latestRoundData() returns (
            uint80, int256 answer, uint256, uint256 updatedAt, uint80
        ) {
            if (
                answer <= 0 || updatedAt == 0 || updatedAt > block.timestamp
                    || block.timestamp - updatedAt > a.maxFeedAgeSeconds
            ) return a.maxPriceUsdc;
            uint256 price = _toUsdc(uint256(answer), a.feedDecimals, true);
            return price > a.minPriceUsdc ? price : a.minPriceUsdc;
        } catch {
            return a.maxPriceUsdc;
        }
    }

    function _toUsdc(uint256 answer, uint8 feedDecimals, bool roundUp)
        private
        pure
        returns (uint256)
    {
        if (feedDecimals == USDC_DECIMALS) return answer;
        if (feedDecimals > USDC_DECIMALS) {
            return Math.mulDiv(
                answer,
                1,
                10 ** uint256(feedDecimals - USDC_DECIMALS),
                roundUp ? Math.Rounding.Ceil : Math.Rounding.Floor
            );
        }
        return answer * 10 ** uint256(USDC_DECIMALS - feedDecimals);
    }
}
