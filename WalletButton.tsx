// ============================================
// Vireon - Price Monitoring Worker
//
// Runs as a separate Node.js process (NOT in Next.js).
// Polls active rules every N seconds, compares price to baseline,
// and marks rules as TRIGGERED when conditions are met.
//
// Start: npm run worker
// Prod:  pm2 start npm -- run worker
// ============================================

import cron from "node-cron";
import { createPublicClient, http, isAddress } from "viem";
import { base } from "viem/chains";
import { POOL_ABI, FACTORY_ABI, UNISWAP_V3_FACTORY, FEE_TIERS } from "../src/lib/uniswap/constants";

// ── Config ────────────────────────────────────────────────────────────────────

const APP_URL = process.env.APP_URL || "http://localhost:3000";
const WORKER_SECRET = process.env.WORKER_API_SECRET || "";
const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL_SECONDS || "60");
const RPC_URL = process.env.RPC_URL_FALLBACK || process.env.NEXT_PUBLIC_RPC_URL || "https://mainnet.base.org";

console.log("[Vireon Worker] Starting...");
console.log(`[Vireon Worker] App URL: ${APP_URL}`);
console.log(`[Vireon Worker] Poll interval: ${POLL_INTERVAL}s`);
console.log(`[Vireon Worker] RPC: ${RPC_URL}`);

// ── viem public client ────────────────────────────────────────────────────────

const publicClient = createPublicClient({
  chain: base,
  transport: http(RPC_URL),
});

// ── Price utilities ───────────────────────────────────────────────────────────

/**
 * Fetches sqrtPriceX96 from a pool's slot0.
 * Returns null if the call fails.
 */
async function fetchSlot0(poolAddress: `0x${string}`) {
  try {
    const slot0 = await publicClient.readContract({
      address: poolAddress,
      abi: POOL_ABI,
      functionName: "slot0",
    });
    return slot0;
  } catch (err) {
    console.error(`[Worker] slot0 read failed for ${poolAddress}:`, err);
    return null;
  }
}

/**
 * Convert sqrtPriceX96 to a real price number.
 * token0Decimals / token1Decimals must match the pool's actual ordering.
 */
function sqrtToPrice(
  sqrtPriceX96: bigint,
  token0Decimals: number,
  token1Decimals: number,
  invert: boolean
): number {
  const Q192 = 2n ** 192n;
  const numerator = sqrtPriceX96 * sqrtPriceX96;
  const decimalDiff = token1Decimals - token0Decimals;
  const adj = 10n ** BigInt(Math.abs(decimalDiff));

  let raw: number;
  if (decimalDiff >= 0) {
    raw = Number(numerator * adj) / Number(Q192);
  } else {
    raw = Number(numerator) / Number(Q192 * adj);
  }

  return invert ? 1 / raw : raw;
}

/**
 * Calculate percentage change between two prices.
 */
function pctChange(baseline: number, current: number): number {
  if (baseline === 0) return 0;
  return ((current - baseline) / baseline) * 100;
}

// ── API helpers ───────────────────────────────────────────────────────────────

async function fetchActiveRules() {
  try {
    const res = await fetch(`${APP_URL}/api/rules?status=ACTIVE`);
    const json = await res.json() as any;
    return (json.data || []).filter((r: any) => r.status === "ACTIVE");
  } catch (err) {
    console.error("[Worker] Failed to fetch rules:", err);
    return [];
  }
}

async function markRuleTriggered(
  ruleId: string,
  currentPrice: string,
  priceChange: string
) {
  try {
    await fetch(`${APP_URL}/api/rules/${ruleId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-worker-secret": WORKER_SECRET,
      },
      body: JSON.stringify({
        status: "TRIGGERED",
        triggeredAt: new Date().toISOString(),
        currentPrice,
        priceChange,
      }),
    });
    console.log(`[Worker] Rule ${ruleId} → TRIGGERED (change: ${priceChange}%)`);
  } catch (err) {
    console.error(`[Worker] Failed to trigger rule ${ruleId}:`, err);
  }
}

async function logPriceCheck(
  ruleId: string,
  currentPrice: string,
  priceChange: string
) {
  try {
    // Only log price checks to avoid flooding activity (log every 5th check)
    const shouldLog = Math.random() < 0.2;
    if (!shouldLog) return;

    await fetch(`${APP_URL}/api/activity`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-worker-secret": WORKER_SECRET,
      },
      body: JSON.stringify({
        ruleId,
        type: "PRICE_CHECK",
        message: `Price check — current: ${parseFloat(currentPrice).toFixed(6)}`,
        price: currentPrice,
        priceChange,
      }),
    }).catch(() => {}); // non-critical
  } catch {}
}

// ── Pool token ordering cache ─────────────────────────────────────────────────
// Avoid re-fetching token0/token1 ordering on every poll cycle

const poolTokenCache = new Map<string, {
  token0: string;
  token1: string;
  token0Decimals: number;
  token1Decimals: number;
}>();

async function getPoolTokenInfo(poolAddress: `0x${string}`) {
  if (poolTokenCache.has(poolAddress)) {
    return poolTokenCache.get(poolAddress)!;
  }

  try {
    const [token0, token1] = await Promise.all([
      publicClient.readContract({ address: poolAddress, abi: POOL_ABI, functionName: "token0" }),
      publicClient.readContract({ address: poolAddress, abi: POOL_ABI, functionName: "token1" }),
    ]);

    // Fetch decimals using minimal ERC20 ABI
    const ERC20_DECIMALS_ABI = [{
      inputs: [],
      name: "decimals",
      outputs: [{ name: "", type: "uint8" }],
      stateMutability: "view",
      type: "function" as const,
    }];

    const [d0, d1] = await Promise.all([
      publicClient.readContract({ address: token0 as `0x${string}`, abi: ERC20_DECIMALS_ABI, functionName: "decimals" }),
      publicClient.readContract({ address: token1 as `0x${string}`, abi: ERC20_DECIMALS_ABI, functionName: "decimals" }),
    ]);

    const info = {
      token0: token0 as string,
      token1: token1 as string,
      token0Decimals: d0,
      token1Decimals: d1,
    };

    poolTokenCache.set(poolAddress, info);
    return info;
  } catch (err) {
    console.error(`[Worker] getPoolTokenInfo failed for ${poolAddress}:`, err);
    return null;
  }
}

// ── Main poll loop ────────────────────────────────────────────────────────────

let isRunning = false;

async function pollRules() {
  if (isRunning) {
    console.log("[Worker] Previous poll still running, skipping...");
    return;
  }

  isRunning = true;
  const startTime = Date.now();

  try {
    const rules = await fetchActiveRules();

    if (rules.length === 0) {
      console.log(`[Worker] No active rules to check`);
      return;
    }

    console.log(`[Worker] Checking ${rules.length} active rule(s)...`);

    // Process rules concurrently with a concurrency limit
    const CONCURRENCY = 5;
    for (let i = 0; i < rules.length; i += CONCURRENCY) {
      const batch = rules.slice(i, i + CONCURRENCY);
      await Promise.all(batch.map(processRule));
    }

    const elapsed = Date.now() - startTime;
    console.log(`[Worker] Poll complete in ${elapsed}ms`);
  } finally {
    isRunning = false;
  }
}

async function processRule(rule: any) {
  try {
    // Validate pool address
    if (!isAddress(rule.poolAddress)) {
      console.warn(`[Worker] Rule ${rule.id} has invalid pool address`);
      return;
    }

    // Fetch slot0 (current price)
    const slot0 = await fetchSlot0(rule.poolAddress as `0x${string}`);
    if (!slot0) return;

    const sqrtPriceX96 = slot0[0];

    // Get token ordering for the pool
    const tokenInfo = await getPoolTokenInfo(rule.poolAddress as `0x${string}`);
    if (!tokenInfo) return;

    // Determine if the rule's token is token0 or token1
    const tokenIsToken0 =
      rule.tokenAddress.toLowerCase() === tokenInfo.token0.toLowerCase();

    // Convert sqrtPriceX96 to price of rule.tokenAddress in terms of quoteToken
    const currentPrice = sqrtToPrice(
      sqrtPriceX96,
      tokenInfo.token0Decimals,
      tokenInfo.token1Decimals,
      !tokenIsToken0
    );

    const baseline = parseFloat(rule.baselinePrice);
    const change = pctChange(baseline, currentPrice);

    const currentPriceStr = currentPrice.toFixed(8);
    const changeStr = change.toFixed(4);

    // Log price check (sampled)
    await logPriceCheck(rule.id, currentPriceStr, changeStr);

    // ── Trigger condition check ───────────────────────────────────────────

    // BUY rule: trigger when price has INCREASED by triggerPercent
    if (rule.direction === "BUY" && change >= rule.triggerPercent) {
      console.log(
        `[Worker] BUY rule ${rule.id} triggered! +${change.toFixed(2)}% (threshold: +${rule.triggerPercent}%)`
      );
      await markRuleTriggered(rule.id, currentPriceStr, changeStr);
      return;
    }

    // SELL rule: trigger when price has DECREASED by triggerPercent
    if (rule.direction === "SELL" && change <= -rule.triggerPercent) {
      console.log(
        `[Worker] SELL rule ${rule.id} triggered! ${change.toFixed(2)}% (threshold: -${rule.triggerPercent}%)`
      );
      await markRuleTriggered(rule.id, currentPriceStr, changeStr);
      return;
    }

    console.log(
      `[Worker] Rule ${rule.id} (${rule.direction} ${rule.tokenSymbol}): ` +
      `price=${currentPriceStr}, change=${change >= 0 ? "+" : ""}${change.toFixed(2)}%, ` +
      `threshold=${rule.direction === "BUY" ? "+" : "-"}${rule.triggerPercent}%`
    );
  } catch (err) {
    console.error(`[Worker] Error processing rule ${rule.id}:`, err);
  }
}

// ── Cron schedule ─────────────────────────────────────────────────────────────

const cronExpression = `*/${POLL_INTERVAL} * * * * *`;
// Note: node-cron supports seconds only in 6-field format
// For 60s we use "*/1 * * * *" (every minute)
const minuteExpression = `*/${Math.ceil(POLL_INTERVAL / 60)} * * * *`;

console.log(`[Worker] Scheduling poll: every ${POLL_INTERVAL}s (${minuteExpression})`);

// Initial run immediately
pollRules().catch(console.error);

// Then schedule
cron.schedule(minuteExpression, () => {
  pollRules().catch(console.error);
});

// Handle graceful shutdown
process.on("SIGTERM", () => {
  console.log("[Worker] SIGTERM received, shutting down...");
  process.exit(0);
});

process.on("SIGINT", () => {
  console.log("[Worker] SIGINT received, shutting down...");
  process.exit(0);
});
