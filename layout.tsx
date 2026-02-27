// ============================================
// Vireon - Swap Execution Builder
// Builds swap parameters for the USER to sign.
// NEVER stores private keys. NEVER auto-executes.
// ============================================

import { parseUnits, encodeFunctionData } from "viem";
import {
  ROUTER_ABI,
  ERC20_ABI,
  UNISWAP_V3_ROUTER,
  DEFAULT_SLIPPAGE_BPS,
  SWAP_DEADLINE_OFFSET,
} from "@/lib/uniswap/constants";
import type { SwapParams, Rule } from "@/types";

// ── Slippage helpers ─────────────────────────────────────────────────────────

/**
 * Applies slippage to an amount.
 * amountOutMinimum = expectedAmount * (10000 - slippageBps) / 10000
 */
export function applySlippage(amount: bigint, slippageBps: bigint = DEFAULT_SLIPPAGE_BPS): bigint {
  return (amount * (10000n - slippageBps)) / 10000n;
}

// ── Swap parameter builder ────────────────────────────────────────────────────

/**
 * Builds the ExactInputSingle swap parameters for a triggered rule.
 *
 * The swap is built but NOT submitted here — it must be confirmed by the user
 * in their wallet (MetaMask / WalletConnect).
 *
 * @param rule - The triggered rule
 * @param recipient - User's wallet address (receives output tokens)
 * @param currentPrice - Current token price (used to estimate amountOutMinimum)
 * @returns SwapParams ready to pass to writeContract / sendTransaction
 */
export function buildSwapParams(
  rule: Rule,
  recipient: `0x${string}`,
  currentPrice: string
): SwapParams {
  const amountIn = parseUnits(rule.tradeAmount, rule.tokenDecimals);

  // Estimate expected output: amountIn * currentPrice
  // For SELL: we're selling tokens, so output is in quote token
  // For BUY: we're buying tokens with quote token
  const priceNum = parseFloat(currentPrice);
  const expectedOut = rule.direction === "SELL"
    ? amountIn * BigInt(Math.floor(priceNum * 1e6)) / BigInt(1e6)
    : amountIn; // BUY: input is already in quote units, output is token

  const amountOutMinimum = applySlippage(expectedOut);

  // Token ordering for the swap
  const tokenIn = rule.direction === "SELL"
    ? rule.tokenAddress as `0x${string}`
    : rule.quoteTokenAddress as `0x${string}`;

  const tokenOut = rule.direction === "SELL"
    ? rule.quoteTokenAddress as `0x${string}`
    : rule.tokenAddress as `0x${string}`;

  return {
    tokenIn,
    tokenOut,
    fee: rule.feeTier,
    recipient,
    amountIn,
    amountOutMinimum,
    sqrtPriceLimitX96: 0n, // 0 = no price limit (rely on slippage)
  };
}

/**
 * Encodes the swap calldata for exactInputSingle.
 * Can be used for gas estimation via publicClient.estimateGas.
 */
export function encodeSwapCalldata(params: SwapParams): `0x${string}` {
  return encodeFunctionData({
    abi: ROUTER_ABI,
    functionName: "exactInputSingle",
    args: [params],
  });
}

/**
 * Encodes an ERC-20 approve() call for the router.
 * Must be sent before the swap if allowance is insufficient.
 */
export function encodeApproveCalldata(amount: bigint): `0x${string}` {
  return encodeFunctionData({
    abi: ERC20_ABI,
    functionName: "approve",
    args: [UNISWAP_V3_ROUTER, amount],
  });
}

/**
 * Deadline timestamp: now + SWAP_DEADLINE_OFFSET seconds.
 */
export function swapDeadline(): bigint {
  return BigInt(Math.floor(Date.now() / 1000) + SWAP_DEADLINE_OFFSET);
}

/**
 * Formats a token amount for display (divides by decimals).
 */
export function formatTokenAmount(raw: bigint, decimals: number): string {
  const divisor = 10n ** BigInt(decimals);
  const whole = raw / divisor;
  const fraction = raw % divisor;
  const fractionStr = fraction.toString().padStart(decimals, "0").slice(0, 6);
  return `${whole}.${fractionStr}`;
}
