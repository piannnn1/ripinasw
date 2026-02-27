// ============================================
// Vireon - Price Utilities
// Convert sqrtPriceX96 → real price, fetch pool, check liquidity
// ============================================

import { createPublicClient, http, isAddress } from "viem";
import { base } from "viem/chains";
import {
  FACTORY_ABI,
  POOL_ABI,
  ERC20_ABI,
  UNISWAP_V3_FACTORY,
  FEE_TIERS,
} from "@/lib/uniswap/constants";
import type { PriceResult } from "@/types";

// ── Public client (read-only, no wallet needed) ──────────────────────────────

export function getPublicClient(rpcUrl?: string) {
  return createPublicClient({
    chain: base,
    transport: http(rpcUrl || process.env.NEXT_PUBLIC_RPC_URL || "https://mainnet.base.org"),
  });
}

// ── sqrtPriceX96 → price ─────────────────────────────────────────────────────

/**
 * Converts Uniswap V3 sqrtPriceX96 (uint160) to a human-readable price.
 *
 * Formula:
 *   price = (sqrtPriceX96 / 2^96)^2
 *
 * We must account for token decimal differences:
 *   adjustedPrice = price * (10^decimals0) / (10^decimals1)
 *
 * @param sqrtPriceX96 - raw value from slot0()
 * @param token0Decimals - decimals of token0 in the pool
 * @param token1Decimals - decimals of token1 in the pool
 * @param invertPrice - if our tokenIn is token1 (not token0), we need to invert
 */
export function sqrtPriceX96ToPrice(
  sqrtPriceX96: bigint,
  token0Decimals: number,
  token1Decimals: number,
  invertPrice: boolean
): number {
  // Use full BigInt math to avoid floating-point precision loss
  // price96 = sqrtPriceX96^2 / 2^192
  const Q96 = 2n ** 96n;
  const numerator = sqrtPriceX96 * sqrtPriceX96;
  const denominator = Q96 * Q96;

  // Adjust for decimal difference
  const decimalAdjustment = 10n ** BigInt(Math.abs(token1Decimals - token0Decimals));

  let rawPrice: number;
  if (token1Decimals >= token0Decimals) {
    rawPrice = Number(numerator * decimalAdjustment) / Number(denominator);
  } else {
    rawPrice = Number(numerator) / Number(denominator * decimalAdjustment);
  }

  return invertPrice ? 1 / rawPrice : rawPrice;
}

// ── Pool discovery ────────────────────────────────────────────────────────────

/**
 * Finds the best (most liquid) Uniswap V3 pool for a token pair
 * by trying all standard fee tiers and picking the one with the
 * highest liquidity.
 *
 * Returns null if no valid pool found.
 */
export async function findBestPool(
  tokenA: `0x${string}`,
  tokenB: `0x${string}`,
  rpcUrl?: string
): Promise<{
  poolAddress: `0x${string}`;
  feeTier: number;
  token0: `0x${string}`;
  token1: `0x${string}`;
  token0Decimals: number;
  token1Decimals: number;
} | null> {
  const client = getPublicClient(rpcUrl);

  // Try all fee tiers in parallel
  const poolCandidates = await Promise.all(
    FEE_TIERS.map(async (fee) => {
      try {
        const poolAddress = await client.readContract({
          address: UNISWAP_V3_FACTORY,
          abi: FACTORY_ABI,
          functionName: "getPool",
          args: [tokenA, tokenB, fee],
        });

        // Zero address = pool doesn't exist
        if (!poolAddress || poolAddress === "0x0000000000000000000000000000000000000000") {
          return null;
        }

        // Fetch liquidity to verify pool has depth
        const liquidity = await client.readContract({
          address: poolAddress as `0x${string}`,
          abi: POOL_ABI,
          functionName: "liquidity",
        });

        if (liquidity === 0n) return null;

        return { poolAddress: poolAddress as `0x${string}`, fee, liquidity };
      } catch {
        return null;
      }
    })
  );

  // Pick the most liquid pool
  const validPools = poolCandidates.filter(Boolean) as NonNullable<typeof poolCandidates[0]>[];
  if (validPools.length === 0) return null;

  const best = validPools.reduce((a, b) => (a!.liquidity > b!.liquidity ? a : b))!;

  // Fetch token0 and token1 ordering from pool
  const [token0, token1] = await Promise.all([
    client.readContract({ address: best.poolAddress, abi: POOL_ABI, functionName: "token0" }),
    client.readContract({ address: best.poolAddress, abi: POOL_ABI, functionName: "token1" }),
  ]);

  // Fetch decimals for both tokens
  const [token0Decimals, token1Decimals] = await Promise.all([
    client.readContract({ address: token0 as `0x${string}`, abi: ERC20_ABI, functionName: "decimals" }),
    client.readContract({ address: token1 as `0x${string}`, abi: ERC20_ABI, functionName: "decimals" }),
  ]);

  return {
    poolAddress: best.poolAddress,
    feeTier: best.fee,
    token0: token0 as `0x${string}`,
    token1: token1 as `0x${string}`,
    token0Decimals,
    token1Decimals,
  };
}

// ── Price fetching ────────────────────────────────────────────────────────────

/**
 * Fetches the current price of tokenA in terms of tokenB from Uniswap V3.
 * Automatically discovers pool and handles token ordering.
 */
export async function fetchTokenPrice(
  tokenA: `0x${string}`,
  tokenB: `0x${string}`,
  rpcUrl?: string
): Promise<PriceResult | null> {
  if (!isAddress(tokenA) || !isAddress(tokenB)) return null;

  const pool = await findBestPool(tokenA, tokenB, rpcUrl);
  if (!pool) return null;

  const client = getPublicClient(rpcUrl);

  const slot0 = await client.readContract({
    address: pool.poolAddress,
    abi: POOL_ABI,
    functionName: "slot0",
  });

  const sqrtPriceX96 = slot0[0];

  // Determine if tokenA is token0 or token1 in this pool
  const tokenAIsToken0 = tokenA.toLowerCase() === pool.token0.toLowerCase();

  // If tokenA is token0, price = token1/token0 (need to invert to get tokenA price in tokenB)
  // If tokenA is token1, price = token1/token0 directly gives tokenA in token0 units
  const price = sqrtPriceX96ToPrice(
    sqrtPriceX96,
    pool.token0Decimals,
    pool.token1Decimals,
    !tokenAIsToken0 // invert if tokenA is token1
  );

  return {
    price: price.toFixed(8),
    sqrtPriceX96: sqrtPriceX96.toString(),
    poolAddress: pool.poolAddress,
    feeTier: pool.feeTier,
    liquidityOk: true,
  };
}

// ── Percentage change ─────────────────────────────────────────────────────────

/**
 * Calculates percentage change between baseline and current price.
 * Returns a signed number (positive = increase, negative = decrease).
 */
export function calculatePriceChange(
  baselinePrice: string,
  currentPrice: string
): number {
  const base = parseFloat(baselinePrice);
  const current = parseFloat(currentPrice);
  if (base === 0) return 0;
  return ((current - base) / base) * 100;
}

// ── Token metadata ────────────────────────────────────────────────────────────

export async function fetchTokenMetadata(
  tokenAddress: `0x${string}`,
  rpcUrl?: string
): Promise<{ symbol: string; decimals: number; name: string } | null> {
  try {
    const client = getPublicClient(rpcUrl);
    const [symbol, decimals, name] = await Promise.all([
      client.readContract({ address: tokenAddress, abi: ERC20_ABI, functionName: "symbol" }),
      client.readContract({ address: tokenAddress, abi: ERC20_ABI, functionName: "decimals" }),
      client.readContract({ address: tokenAddress, abi: ERC20_ABI, functionName: "name" }),
    ]);
    return { symbol, decimals, name };
  } catch {
    return null;
  }
}
