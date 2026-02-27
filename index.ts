"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { isAddress } from "viem";
import { USDC_ADDRESS, WETH_ADDRESS } from "@/lib/uniswap/constants";
import type { CreateRulePayload, Rule, RuleDirection } from "@/types";

interface CreateRuleFormProps {
  onRuleCreated: (rule: Rule) => void;
}

const QUOTE_TOKENS = [
  { label: "USDC", address: USDC_ADDRESS },
  { label: "WETH", address: WETH_ADDRESS },
];

export function CreateRuleForm({ onRuleCreated }: CreateRuleFormProps) {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [tokenAddress, setTokenAddress] = useState("");
  const [quoteToken, setQuoteToken] = useState(USDC_ADDRESS);
  const [direction, setDirection] = useState<RuleDirection>("SELL");
  const [triggerPercent, setTriggerPercent] = useState("5");
  const [tradeAmount, setTradeAmount] = useState("");

  // Token preview state
  const [tokenPreview, setTokenPreview] = useState<{
    symbol?: string;
    price?: string;
    checking: boolean;
    error?: string;
  }>({ checking: false });

  // ── Token address validation + price preview ─────────────────────────────

  async function checkToken(addr: string) {
    if (!isAddress(addr)) {
      setTokenPreview({ checking: false, error: "Invalid address" });
      return;
    }

    setTokenPreview({ checking: true });

    try {
      const res = await fetch(
        `/api/price?token=${addr}&quote=${quoteToken}`
      );
      const json = await res.json();

      if (!json.success) {
        setTokenPreview({ checking: false, error: json.error });
        return;
      }

      // Also fetch symbol
      const metaRes = await fetch(`/api/price?token=${addr}&quote=${quoteToken}`);
      const metaJson = await metaRes.json();

      setTokenPreview({
        checking: false,
        price: json.data?.price,
        symbol: "TOKEN", // Will be resolved on rule creation
      });
    } catch {
      setTokenPreview({ checking: false, error: "Failed to fetch price" });
    }
  }

  // ── Form submission ──────────────────────────────────────────────────────

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isConnected || !address) return;

    setError(null);
    setLoading(true);

    try {
      const payload: CreateRulePayload = {
        ownerAddress: address,
        tokenAddress,
        quoteTokenAddress: quoteToken,
        direction,
        triggerPercent: parseFloat(triggerPercent),
        tradeAmount,
        feeTier: 3000, // auto-detected server-side, but we pass default
      };

      const res = await fetch("/api/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (!json.success) {
        setError(json.error || "Failed to create rule");
        return;
      }

      onRuleCreated(json.data);

      // Reset form
      setTokenAddress("");
      setTradeAmount("");
      setTokenPreview({ checking: false });
    } catch (err) {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (!isConnected) {
    return (
      <div className="glass-panel p-6 text-center">
        <p className="text-base-500 font-mono text-sm">
          Connect your wallet to create rules
        </p>
      </div>
    );
  }

  return (
    <div className="glass-panel p-6 animate-fade-in">
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-display text-lg font-bold text-white tracking-wide">
          New Rule
        </h2>
        <span className="text-xs font-mono text-base-500 bg-base-800 px-2 py-1 rounded">
          Base Mainnet
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Token Address */}
        <div>
          <label className="label-text">Token Address</label>
          <input
            type="text"
            value={tokenAddress}
            onChange={(e) => {
              setTokenAddress(e.target.value);
              if (isAddress(e.target.value)) checkToken(e.target.value);
            }}
            placeholder="0x..."
            className="input-field"
            required
          />
          {tokenPreview.checking && (
            <p className="text-xs font-mono text-acid/60 mt-1.5 animate-pulse">
              Checking pool...
            </p>
          )}
          {tokenPreview.price && !tokenPreview.checking && (
            <p className="text-xs font-mono text-acid mt-1.5">
              ✓ Pool found · Price: {parseFloat(tokenPreview.price).toFixed(6)} {QUOTE_TOKENS.find(q => q.address === quoteToken)?.label}
            </p>
          )}
          {tokenPreview.error && !tokenPreview.checking && (
            <p className="text-xs font-mono text-warn mt-1.5">
              ✕ {tokenPreview.error}
            </p>
          )}
        </div>

        {/* Quote Token */}
        <div>
          <label className="label-text">Quote Token (Pair)</label>
          <div className="flex gap-2">
            {QUOTE_TOKENS.map((qt) => (
              <button
                key={qt.address}
                type="button"
                onClick={() => setQuoteToken(qt.address)}
                className={`px-4 py-2 rounded-lg text-sm font-mono transition-colors ${
                  quoteToken === qt.address
                    ? "bg-acid/10 border border-acid/40 text-acid"
                    : "bg-base-800 border border-base-600 text-base-500 hover:border-base-500"
                }`}
              >
                {qt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Direction */}
        <div>
          <label className="label-text">Trigger Condition</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDirection("BUY")}
              className={`py-3 rounded-lg text-sm font-display font-semibold transition-all ${
                direction === "BUY"
                  ? "bg-acid/10 border border-acid/50 text-acid glow-acid"
                  : "bg-base-800 border border-base-600 text-base-500 hover:border-base-500"
              }`}
            >
              ▲ BUY
              <span className="block text-xs font-mono font-normal mt-0.5 opacity-70">
                when price rises
              </span>
            </button>
            <button
              type="button"
              onClick={() => setDirection("SELL")}
              className={`py-3 rounded-lg text-sm font-display font-semibold transition-all ${
                direction === "SELL"
                  ? "bg-warn/10 border border-warn/50 text-warn glow-warn"
                  : "bg-base-800 border border-base-600 text-base-500 hover:border-base-500"
              }`}
            >
              ▼ SELL
              <span className="block text-xs font-mono font-normal mt-0.5 opacity-70">
                when price drops
              </span>
            </button>
          </div>
        </div>

        {/* Trigger Percent */}
        <div>
          <label className="label-text">
            Trigger at {triggerPercent}% {direction === "BUY" ? "increase" : "decrease"}
          </label>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min="0.5"
              max="50"
              step="0.5"
              value={triggerPercent}
              onChange={(e) => setTriggerPercent(e.target.value)}
              className="flex-1 accent-acid h-1 rounded-full"
            />
            <div className="relative">
              <input
                type="number"
                value={triggerPercent}
                onChange={(e) => setTriggerPercent(e.target.value)}
                min="0.01"
                max="100"
                step="0.01"
                className="input-field w-20 text-right pr-7"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-base-500 font-mono text-xs">%</span>
            </div>
          </div>
        </div>

        {/* Trade Amount */}
        <div>
          <label className="label-text">
            Trade Amount {direction === "BUY" ? `(${QUOTE_TOKENS.find(q => q.address === quoteToken)?.label})` : "(Token)"}
          </label>
          <div className="relative">
            <input
              type="number"
              value={tradeAmount}
              onChange={(e) => setTradeAmount(e.target.value)}
              placeholder="0.00"
              min="0"
              step="any"
              className="input-field pr-16"
              required
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-base-500 font-mono text-xs">
              {direction === "BUY"
                ? QUOTE_TOKENS.find(q => q.address === quoteToken)?.label
                : "TOKEN"}
            </span>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="bg-warn/10 border border-warn/30 rounded-lg px-4 py-3">
            <p className="text-warn text-sm font-mono">{error}</p>
          </div>
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={loading || !isAddress(tokenAddress) || !tradeAmount}
          className="btn-primary w-full"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-3.5 h-3.5 border-2 border-base-950/30 border-t-base-950 rounded-full animate-spin" />
              Validating Pool...
            </span>
          ) : (
            "Save Rule"
          )}
        </button>

        <p className="text-xs text-base-500 text-center font-mono leading-relaxed">
          Rules are monitored every 60s. Execution requires your wallet signature.
          No private keys are stored.
        </p>
      </form>
    </div>
  );
}
