"use client";

import { useEffect, useState } from "react";
import type { ActivityEntry, ActivityType } from "@/types";

const TYPE_CONFIG: Record<ActivityType, { icon: string; color: string }> = {
  RULE_CREATED: { icon: "✦", color: "text-sky-vireon" },
  PRICE_CHECK: { icon: "◎", color: "text-base-500" },
  RULE_TRIGGERED: { icon: "⚡", color: "text-yellow-400" },
  SWAP_EXECUTED: { icon: "✓", color: "text-acid" },
  SWAP_FAILED: { icon: "✕", color: "text-warn" },
  RULE_DISABLED: { icon: "○", color: "text-base-600" },
};

function timeAgo(isoStr: string): string {
  const diff = Date.now() - new Date(isoStr).getTime();
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export function ActivityFeed() {
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);

  async function fetchActivity() {
    try {
      const res = await fetch("/api/activity?limit=30");
      const json = await res.json();
      if (json.success) setActivity(json.data);
    } catch {
      // silently fail — non-critical
    } finally {
      setLoading(false);
    }
  }

  // Auto-refresh every 15 seconds
  useEffect(() => {
    fetchActivity();
    const interval = setInterval(fetchActivity, 15000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="glass-panel p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-base font-bold text-white tracking-wide">
          Activity
        </h2>
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-acid animate-pulse-slow" />
          <span className="text-xs font-mono text-base-500">live</span>
        </div>
      </div>

      <div className="space-y-0.5 max-h-[420px] overflow-y-auto">
        {loading && (
          <div className="py-8 text-center">
            <div className="w-5 h-5 border-2 border-base-700 border-t-acid rounded-full animate-spin mx-auto" />
          </div>
        )}

        {!loading && activity.length === 0 && (
          <p className="text-center text-base-600 font-mono text-xs py-8">
            No activity yet
          </p>
        )}

        {activity.map((entry) => {
          const config = TYPE_CONFIG[entry.type];
          return (
            <div
              key={entry.id}
              className="flex items-start gap-3 px-3 py-2.5 rounded-lg hover:bg-base-800/50 transition-colors group"
            >
              {/* Icon */}
              <span className={`${config.color} font-mono text-sm mt-0.5 w-4 text-center flex-shrink-0`}>
                {config.icon}
              </span>

              {/* Content */}
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white/80 leading-snug">
                  {entry.message}
                </p>

                <div className="flex items-center gap-3 mt-1">
                  {entry.price && (
                    <span className="font-mono text-xs text-base-500">
                      ${parseFloat(entry.price).toFixed(6)}
                    </span>
                  )}
                  {entry.priceChange && entry.priceChange !== "0.00" && (
                    <span
                      className={`font-mono text-xs ${
                        parseFloat(entry.priceChange) >= 0
                          ? "text-acid"
                          : "text-warn"
                      }`}
                    >
                      {parseFloat(entry.priceChange) >= 0 ? "+" : ""}
                      {parseFloat(entry.priceChange).toFixed(2)}%
                    </span>
                  )}
                  {entry.txHash && (
                    <a
                      href={`https://basescan.org/tx/${entry.txHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-xs text-sky-vireon hover:underline"
                    >
                      {entry.txHash.slice(0, 10)}... ↗
                    </a>
                  )}
                </div>
              </div>

              {/* Timestamp */}
              <span className="text-xs font-mono text-base-600 flex-shrink-0 mt-0.5">
                {timeAgo(entry.timestamp)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
