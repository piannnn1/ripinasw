// ============================================
// Vireon - Wagmi v2 + viem Configuration
// Base Mainnet only. No ethers.js.
// ============================================

"use client";

import { createConfig, http } from "wagmi";
import { base } from "wagmi/chains";
import { injected, walletConnect } from "wagmi/connectors";

const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || "";

export const wagmiConfig = createConfig({
  chains: [base],
  connectors: [
    injected(), // MetaMask + browser wallets
    ...(projectId
      ? [
          walletConnect({
            projectId,
            metadata: {
              name: "Vireon",
              description: "Non-custodial price-based rule engine on Base",
              url: typeof window !== "undefined" ? window.location.origin : "",
              icons: [],
            },
          }),
        ]
      : []),
  ],
  transports: {
    [base.id]: http(
      process.env.NEXT_PUBLIC_RPC_URL || "https://mainnet.base.org"
    ),
  },
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
