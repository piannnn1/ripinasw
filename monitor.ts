# ============================================
# Vireon - Environment Configuration
# ============================================

# Base Mainnet RPC (Alchemy / Infura / public)
NEXT_PUBLIC_RPC_URL=https://mainnet.base.org

# Optional: fallback RPC
RPC_URL_FALLBACK=https://base.llamarpc.com

# Chain ID (Base Mainnet = 8453)
NEXT_PUBLIC_CHAIN_ID=8453

# WalletConnect Project ID (get from https://cloud.walletconnect.com)
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=your_project_id_here

# Rules storage path (for local JSON file DB, relative to project root)
RULES_DB_PATH=./data/rules.json

# Activity log path
ACTIVITY_DB_PATH=./data/activity.json

# Worker poll interval in seconds (default: 60)
POLL_INTERVAL_SECONDS=60

# Uniswap V3 addresses on Base Mainnet
NEXT_PUBLIC_UNISWAP_V3_ROUTER=0x2626664c2603336E57B271c5C0b26F421741e481
NEXT_PUBLIC_UNISWAP_V3_FACTORY=0x33128a8fC17869897dcE68Ed026d694621f6FDfD
NEXT_PUBLIC_WETH_ADDRESS=0x4200000000000000000000000000000000000006
NEXT_PUBLIC_USDC_ADDRESS=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913

# API route secret for worker → Next.js communication (generate a random string)
WORKER_API_SECRET=change_me_to_a_random_secret_string

# Base URL for API calls from worker
NEXT_PUBLIC_APP_URL=http://localhost:3000
APP_URL=http://localhost:3000
