"use client";

import { useAccount, useConnect, useDisconnect, useChainId, useSwitchChain } from "wagmi";
import { base } from "wagmi/chains";

// ── Helper ────────────────────────────────────────────────────────────────────
function shortAddress(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function WalletButton() {
  const { address, isConnected } = useAccount();
  const { connectors, connect, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();

  // Wrong network
  if (isConnected && chainId !== base.id) {
    return (
      <button
        onClick={() => switchChain({ chainId: base.id })}
        className="btn-danger text-xs"
      >
        ⚠ Switch to Base
      </button>
    );
  }

  // Connected state
  if (isConnected && address) {
    return (
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 glass-panel-light px-3 py-1.5">
          {/* Live indicator */}
          <span className="w-1.5 h-1.5 rounded-full bg-acid animate-pulse-slow" />
          <span className="font-mono text-xs text-acid">{shortAddress(address)}</span>
          <span className="text-xs text-base-500 font-mono">Base</span>
        </div>
        <button
          onClick={() => disconnect()}
          className="text-xs font-mono text-base-500 hover:text-warn transition-colors px-2 py-1.5"
        >
          ✕
        </button>
      </div>
    );
  }

  // Disconnected — show injected (MetaMask) connector first, then WC
  const injectedConnector = connectors.find((c) => c.type === "injected");
  const wcConnector = connectors.find((c) => c.type === "walletConnect");
  const primaryConnector = injectedConnector || connectors[0];

  return (
    <div className="flex gap-2">
      {primaryConnector && (
        <button
          onClick={() => connect({ connector: primaryConnector })}
          disabled={isPending}
          className="btn-primary text-xs"
        >
          {isPending ? "Connecting..." : "Connect Wallet"}
        </button>
      )}
      {wcConnector && primaryConnector?.id !== wcConnector.id && (
        <button
          onClick={() => connect({ connector: wcConnector })}
          disabled={isPending}
          className="btn-secondary text-xs"
        >
          WalletConnect
        </button>
      )}
    </div>
  );
}
