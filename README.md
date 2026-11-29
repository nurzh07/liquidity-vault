# Liquidity Vault — Solana & Raydium CLMM

## Project Overview

Liquidity Vault is a decentralized liquidity management
application built on Solana Devnet.

Users can deposit tokens, receive vault shares and withdraw
their assets. Administrators can manage liquidity using
Raydium Concentrated Liquidity Market Maker (CLMM).

## Features

### User Dashboard

- Phantom and Solflare wallet connection
- SOL and token balances
- Vault share token balance
- Deposit Token A
- Withdraw assets
- Transaction confirmation
- Solana Explorer integration

### Admin Dashboard

- Administrator authorization
- Swap Token A to Token B
- Swap Token B to Token A
- Open CLMM position
- Collect trading fees
- Close CLMM position
- Slippage protection
- Automatic balance synchronization

## Technology Stack

- Solana
- Rust
- Anchor
- Raydium SDK V2
- React
- TypeScript
- Vite
- SPL Token
- Phantom Wallet
- Helius RPC

## Architecture

User / Administrator
        |
React + TypeScript Frontend
        |
Wallet Adapter
        |
Solana Devnet
        |
Liquidity Vault Program
        |
Raydium CLMM via CPI

## Devnet Addresses

Program ID:
C9pH3cWmgQihD2xPQgWxsb7QyWkNpXQNPxsCBkVJrQM1

Vault:
FpqwK4okMScfCTKEhtWdiyLLTYyv3JuW4bFWerKUQTVo

Token A:
9pqQ6nSjAmt2wWzmXm8wg9h7Xek1kig593NkJ3RfgrVs

Token B:
BCBtQxMBex6ivJ3cMHBbXgFJyTeqWQZhDNjwq8LnLcLV

Raydium Pool:
97pm3KyTiewPK1e9ho64madehSy6Xz7rqHAj2PKPZwr4

CLMM Position:
AbCrC5JcDN3xbLhsmQyu6296HZFBJRuep3UEoaFrSWUQ

## Account Structure

### Vault

- Administrator
- Deposit mint
- Share mint
- Vault token account
- Total deposited
- PDA bump

### UserPosition

- Vault
- Owner
- Deposited amount
- PDA bump

### ClmmPosition

- Vault
- Raydium pool
- Position NFT mint
- Personal position
- Lower tick
- Upper tick
- Liquidity
- Active status
- PDA bump

## Running the Frontend

Requirements:

- Node.js
- npm
- Phantom or Solflare wallet

Install dependencies:

    cd frontend
    npm install

Create frontend/.env.local with your own Devnet RPC URL:

    VITE_RPC_URL=https://api.devnet.solana.com

Start the application:

    npm run dev

Open:

    http://localhost:5173

Production build:

    npm run build

## Security

- Administrator-only liquidity management
- PDA-based vault authority
- Transaction simulation
- Slippage protection
- Wallet-based transaction signing
- Deposits and withdrawals are blocked while a CLMM
  position is active or the vault contains Token B.
- Private keys are not stored in the frontend.

## Week 14 Testing

- Wallet connection: Passed
- Balance loading: Passed
- Deposit: Passed
- Swap A to B: Passed
- Open CLMM position: Passed
- Collect fees: Passed
- Close CLMM position: Passed
- Swap B to A: Passed
- Balance synchronization: Passed
- Frontend production build: Passed
- Final withdrawal verification: Pending

## Known Limitations

- Devnet demonstration only.
- Close-position minimum amounts are calculated manually
  using transaction simulation.
- Vault balances exclude assets deployed in active positions.
- The frontend bundle requires further optimization.
- RPC credentials must not be committed to GitHub.
- Vite environment variables are visible in browser builds.
- The project has not undergone a professional security audit.

## Author

Nurzhigit Nygyman

Almaty Management University (AlmaU)

Solana Development Course — Week 14
