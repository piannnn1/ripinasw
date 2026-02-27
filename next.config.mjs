{
  "name": "vireon",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "worker": "tsx worker/monitor.ts",
    "worker:prod": "node --loader tsx/esm worker/monitor.ts"
  },
  "dependencies": {
    "@tanstack/react-query": "^5.28.0",
    "@uniswap/v3-sdk": "^3.11.0",
    "@wagmi/connectors": "^5.1.0",
    "@wagmi/core": "^2.13.0",
    "next": "14.2.3",
    "node-cron": "^3.0.3",
    "react": "^18",
    "react-dom": "^18",
    "viem": "^2.17.0",
    "wagmi": "^2.12.0"
  },
  "devDependencies": {
    "@types/node": "^20",
    "@types/node-cron": "^3.0.11",
    "@types/react": "^18",
    "@types/react-dom": "^18",
    "autoprefixer": "^10.0.1",
    "postcss": "^8",
    "tailwindcss": "^3.3.0",
    "tsx": "^4.7.0",
    "typescript": "^5"
  }
}
