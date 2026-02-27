"use client";

import { useState } from "react";
import {
  useAccount,
  usePublicClient,
  useWriteContract,
  useWaitForTransactionReceipt,
} from "wagmi";
import { parseUnits } from "viem";
import { ROUTER_ABI, ERC20_ABI, UNISWAP_V3_ROUTER } from "@/lib/uniswap/constants";
import { buildSwapParams } from "@/lib/uniswap/swap";
import type { Rule } from "@/types";

interface RuleCardProps {
  rule: Rule;
  onDisable: (id: string) => void;
  onExecuted: (id: string, txHash: string) => void;
}

function StatusBadge({ status }: { status: Rule["status"] }) {
  const map = {
    ACTIVE: "status-active",
    TRIGGERED: "status-triggered",
    EXECUTED: "status-executed",
    FAILED: "status-failed",
    DISABLED: "status-disabled",
  };
  return <span className={map[status]}>{status}</span>;
}

export function RuleCard({ rule, onDisable, onExecuted }: RuleCardProps) {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [executing, setExecuting] = useState(false);
  const [execError, setExecError] = useState<string | null>(null);

  const baselinePrice = parseFloat(rule.baselinePrice);
  const isOwner = address?.toLowerCase() === rule.ownerAddress.toLowerCase();
  const canExecute = rule.status === "TRIGGERED" && isOwner;

  // ── Execute swap ─────────────────────────────────────────────────────────
  // This is called ONLY when the user clicks "Execute Swap" after the rule
  // has been triggered by the monitoring worker.
  // The user must confirm the transaction in their wallet.

  async function handleExecuteSwap() {
    if (!address || !publicClient) return;
    setExecuting(true);
    setExecError(null);

    try {
      // 1. Fetch current price for slippage calculation
      const priceRes = await fetch(
        `/api/price?token=${rule.tokenAddress}&quote=${rule.quoteTokenAddress}`
      );
      const priceJson = await priceRes.json();
      const currentPrice = priceJson.data?.price || rule.baselinePrice;

      // 2. Build swap parameters
      const swapParams = buildSwapParams(rule, address, currentPrice);

      // 3. Check allowance (for SELL, we need to approve tokenIn = the token)
      //    For BUY, tokenIn is the quote token (e.g. USDC)
      const tokenInAddress =
        rule.direction === "SELL"
          ? (rule.tokenAddress as `0x${string}`)
          : (rule.quoteTokenAddress as `0x${string}`);

      const allowance = await publicClient.readContract({
        address: tokenInAddress,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [address, UNISWAP_V3_ROUTER],
      });

      // 4. If allowance insufficient, request approval first
      if (allowance < swapParams.amountIn) {
        await writeContractAsync({
          address: tokenInAddress,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [UNISWAP_V3_ROUTER, swapParams.amountIn * 2n], // approve 2x to save gas next time
        });
      }

      // 5. Simulate the swap to catch reverts before spending gas
      await publicClient.simulateContract({
        address: UNISWAP_V3_ROUTER,
        abi: ROUTER_ABI,
        functionName: "exactInputSingle",
        args: [swapParams],
        account: address,
      });

      // 6. Execute swap — user confirms in wallet
      const txHash = await writeContractAsync({
        address: UNISWAP_V3_ROUTER,
        abi: ROUTER_ABI,
        functionName: "exactInputSingle",
        args: [swapParams],
      });

      // 7. Update rule status on server
      await fetch(`/api/rules/${rule.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "EXECUTED",
          txHash,
          executedAt: new Date().toISOString(),
        }),
      });

      onExecuted(rule.id, txHash);
    } catch (err: any) {
      const msg = err?.shortMessage || err?.message || "Swap failed";
      setExecError(msg);

      // Mark rule as failed on server
      await fetch(`/api/rules/${rule.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "FAILED", errorMessage: msg }),
      }).catch(() => {});
    } finally {
      setExecuting(false);
    }
  }

  // ── Disable rule ─────────────────────────────────────────────────────────

  async function handleDisable() {
    await fetch(`/api/rules/${rule.id}`, { method: "DELETE" });
    onDisable(rule.id);
  }

  return (
    <div
      className={`glass-panel p-5 animate-slide-up transition-all ${
        rule.status === "TRIGGERED" ? "border-yellow-400/40 glow-warn" : ""
      } ${rule.status === "EXECUTED" ? "border-sky-vireon/30 opacity-70" : ""}`}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span
              className={`font-display font-bold text-base ${
                rule.direction === "BUY" ? "text-acid" : "text-warn"
              }`}
            >
              {rule.direction === "BUY" ? "▲" : "▼"} {rule.direction}
            </span>
            <span className="font-mono text-white text-sm">{rule.tokenSymbol}</span>
            <span className="text-base-500 font-mono text-xs">/ {rule.quoteTokenSymbol}</span>
          </div>
          <StatusBadge status={rule.status} />
        </div>
        {isOwner && rule.status === "ACTIVE" && (
          <button onClick={handleDisable} className="text-base-600 hover:text-warn transition-colors text-xs font-mono">
            Disable ✕
          </button>
        )}
      </div>

      {/* Rule details */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="glass-panel-light px-3 py-2">
          <p className="label-text">Trigger</p>
          <p className="font-mono text-sm text-white">
            {rule.direction === "BUY" ? "+" : "-"}{rule.triggerPercent}%
          </p>
        </div>
        <div className="glass-panel-light px-3 py-2">
          <p className="label-text">Amount</p>
          <p className="font-mono text-sm text-white">{rule.tradeAmount}</p>
        </div>
        <div className="glass-panel-light px-3 py-2">
          <p className="label-text">Baseline Price</p>
          <p className="font-mono text-sm text-white">
            {parseFloat(rule.baselinePrice).toFixed(6)}
          </p>
        </div>
        <div className="glass-panel-light px-3 py-2">
          <p className="label-text">Target Price</p>
          <p className={`font-mono text-sm ${rule.direction === "BUY" ? "text-acid" : "text-warn"}`}>
            {(
              baselinePrice *
              (1 + (rule.direction === "BUY" ? 1 : -1) * (rule.triggerPercent / 100))
            ).toFixed(6)}
          </p>
        </div>
      </div>

      {/* Pool info */}
      <div className="mb-4">
        <p className="label-text">Pool</p>
        <p className="font-mono text-xs text-base-500 truncate">
          {rule.poolAddress}
          <span className="ml-2 text-base-600">({rule.feeTier / 10000}% fee)</span>
        </p>
      </div>

      {/* TX hash for executed rules */}
      {rule.txHash && (
        <div className="mb-4">
          <p className="label-text">Transaction</p>
          <a
            href={`https://basescan.org/tx/${rule.txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-xs text-sky-vireon hover:underline truncate block"
          >
            {rule.txHash.slice(0, 20)}...{rule.txHash.slice(-8)}
            <span className="ml-1 opacity-60">↗</span>
          </a>
        </div>
      )}

      {/* Error message */}
      {rule.errorMessage && (
        <div className="bg-warn/10 border border-warn/20 rounded-lg px-3 py-2 mb-4">
          <p className="text-warn text-xs font-mono">{rule.errorMessage}</p>
        </div>
      )}

      {/* Execution error */}
      {execError && (
        <div className="bg-warn/10 border border-warn/20 rounded-lg px-3 py-2 mb-3">
          <p className="text-warn text-xs font-mono">{execError}</p>
        </div>
      )}

      {/* Execute button (only when triggered) */}
      {canExecute && (
        <div className="border-t border-yellow-400/20 pt-4">
          <p className="text-xs font-mono text-yellow-400/80 mb-3 text-center">
            ⚡ Price condition met — confirm swap in wallet
          </p>
          <button
            onClick={handleExecuteSwap}
            disabled={executing}
            className="w-full py-2.5 rounded-lg font-display font-bold text-sm 
                       bg-yellow-400/10 border border-yellow-400/40 text-yellow-400 
                       hover:bg-yellow-400/20 transition-colors disabled:opacity-40"
          >
            {executing ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-3.5 h-3.5 border-2 border-yellow-400/30 border-t-yellow-400 rounded-full animate-spin" />
                Awaiting Wallet...
              </span>
            ) : (
              "Execute Swap →"
            )}
          </button>
        </div>
      )}

      {/* Timestamp */}
      <p className="text-xs font-mono text-base-600 mt-3">
        Created {new Date(rule.createdAt).toLocaleString()}
      </p>
    </div>
  );
}
