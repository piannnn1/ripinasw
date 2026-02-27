"use client";

import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { RuleCard } from "./RuleCard";
import type { Rule } from "@/types";

interface RulesListProps {
  newRule?: Rule; // injected when a rule is just created
}

export function RulesList({ newRule }: RulesListProps) {
  const { address, isConnected } = useAccount();
  const [rules, setRules] = useState<Rule[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"ALL" | "ACTIVE" | "TRIGGERED" | "EXECUTED">("ALL");

  async function fetchRules() {
    if (!address) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/rules?owner=${address}`);
      const json = await res.json();
      if (json.success) setRules(json.data);
    } catch {
      // fail silently
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchRules();
  }, [address]);

  // Add new rule to top of list immediately
  useEffect(() => {
    if (newRule) {
      setRules((prev) => [newRule, ...prev.filter((r) => r.id !== newRule.id)]);
    }
  }, [newRule]);

  // Refresh every 30 seconds to pick up worker-triggered status changes
  useEffect(() => {
    if (!address) return;
    const interval = setInterval(fetchRules, 30000);
    return () => clearInterval(interval);
  }, [address]);

  function handleDisable(id: string) {
    setRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: "DISABLED" } : r))
    );
  }

  function handleExecuted(id: string, txHash: string) {
    setRules((prev) =>
      prev.map((r) =>
        r.id === id
          ? { ...r, status: "EXECUTED", txHash, executedAt: new Date().toISOString() }
          : r
      )
    );
  }

  if (!isConnected) {
    return (
      <div className="glass-panel p-8 text-center">
        <p className="text-base-500 font-mono text-sm">
          Connect wallet to view your rules
        </p>
      </div>
    );
  }

  const filteredRules = rules.filter((r) =>
    filter === "ALL" ? true : r.status === filter
  );

  const counts = {
    ALL: rules.length,
    ACTIVE: rules.filter((r) => r.status === "ACTIVE").length,
    TRIGGERED: rules.filter((r) => r.status === "TRIGGERED").length,
    EXECUTED: rules.filter((r) => r.status === "EXECUTED").length,
  };

  return (
    <div>
      {/* Filter tabs */}
      <div className="flex gap-1 mb-4">
        {(["ALL", "ACTIVE", "TRIGGERED", "EXECUTED"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setFilter(tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors ${
              filter === tab
                ? "bg-base-700 text-white"
                : "text-base-500 hover:text-white"
            }`}
          >
            {tab}
            {counts[tab] > 0 && (
              <span
                className={`ml-1.5 px-1.5 py-0.5 rounded text-xs ${
                  tab === "TRIGGERED"
                    ? "bg-yellow-400/20 text-yellow-400"
                    : "bg-base-700 text-base-400"
                }`}
              >
                {counts[tab]}
              </span>
            )}
          </button>
        ))}
        <button
          onClick={fetchRules}
          className="ml-auto text-base-600 hover:text-white transition-colors text-xs font-mono px-2"
        >
          ↻ Refresh
        </button>
      </div>

      {/* List */}
      {loading && rules.length === 0 && (
        <div className="py-12 text-center">
          <div className="w-5 h-5 border-2 border-base-700 border-t-acid rounded-full animate-spin mx-auto" />
        </div>
      )}

      {!loading && rules.length === 0 && (
        <div className="glass-panel p-8 text-center">
          <p className="text-base-500 font-mono text-sm">No rules yet</p>
          <p className="text-base-600 font-mono text-xs mt-1">
            Create your first rule using the form above
          </p>
        </div>
      )}

      <div className="space-y-3">
        {filteredRules.map((rule) => (
          <RuleCard
            key={rule.id}
            rule={rule}
            onDisable={handleDisable}
            onExecuted={handleExecuted}
          />
        ))}
      </div>
    </div>
  );
}
