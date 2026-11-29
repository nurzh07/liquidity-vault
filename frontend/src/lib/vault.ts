import * as anchor from "@anchor-lang/core";

import {
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";

import type { Connection } from "@solana/web3.js";

import {
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  getMint,
} from "@solana/spl-token";

import idl from "../idl/liquidity_vault.json";

import {
  VAULT,
  PROGRAM_ID,
  CLMM_POSITION,
  VAULT_TOKEN_B,
} from "./config";

export function getProgram(connection: Connection) {
  return new anchor.Program(
    idl as anchor.Idl,
    { connection } as anchor.Provider
  ) as any;
}

async function tokenBalance(
  connection: Connection,
  address: PublicKey
) {
  const account = await connection.getAccountInfo(address);

  if (!account) return "0";

  const balance =
    await connection.getTokenAccountBalance(address);

  return balance.value.uiAmountString ?? "0";
}

export async function getVaultData(
  connection: Connection,
  user: PublicKey | null
) {
  const program = getProgram(connection);

  const vault =
    await program.account.vault.fetch(VAULT);

  const clmm =
    await program.account.clmmPosition.fetchNullable(
      CLMM_POSITION
    );

  const depositMint = await getMint(
    connection,
    vault.depositMint
  );

  const shareMint = await getMint(
    connection,
    vault.shareMint
  );

  const vaultA = await tokenBalance(
    connection,
    vault.vaultToken
  );

  const vaultB = await tokenBalance(
    connection,
    VAULT_TOKEN_B
  );

  let userA = "0";
  let userShares = "0";

  if (user) {
    const userToken = getAssociatedTokenAddressSync(
      vault.depositMint,
      user
    );

    const userShare = getAssociatedTokenAddressSync(
      vault.shareMint,
      user
    );

    userA = await tokenBalance(connection, userToken);
    userShares = await tokenBalance(connection, userShare);
  }

  return {
    vaultA,
    vaultB,
    userA,
    userShares,
    active: clmm?.active ?? false,
    tickLower: clmm?.tickLower ?? 0,
    tickUpper: clmm?.tickUpper ?? 0,
    liquidity: clmm?.liquidity?.toString() ?? "0",
    depositDecimals: depositMint.decimals,
    shareDecimals: shareMint.decimals,
  };
}

function toRawAmount(
  amount: string,
  decimals: number
) {
  const value = amount.trim();

  if (!/^\d+(\.\d+)?$/.test(value)) {
    throw new Error("Enter a valid amount");
  }

  const [whole, fraction = ""] = value.split(".");

  if (fraction.length > decimals) {
    throw new Error("Too many decimal places");
  }

  const raw = new anchor.BN(
    whole + fraction.padEnd(decimals, "0")
  );

  if (
    raw.lte(new anchor.BN(0)) ||
    raw.bitLength() > 64
  ) {
    throw new Error("Invalid amount");
  }

  return raw;
}

export async function buildVaultTransaction(
  connection: Connection,
  user: PublicKey,
  action: "deposit" | "withdraw",
  amount: string
) {
  const program = getProgram(connection);

  const vault =
    await program.account.vault.fetch(VAULT);

  const data = await getVaultData(connection, user);

  if (data.active) {
    throw new Error("CLMM position is active");
  }

  if (Number(data.vaultB) !== 0) {
    throw new Error("Vault Token B must be zero");
  }

  const raw = toRawAmount(
    amount,
    action === "deposit"
      ? data.depositDecimals
      : data.shareDecimals
  );

  const userToken = getAssociatedTokenAddressSync(
    vault.depositMint,
    user
  );

  const userShare = getAssociatedTokenAddressSync(
    vault.shareMint,
    user
  );

  const [position] = PublicKey.findProgramAddressSync(
    [
      new TextEncoder().encode("position"),
      VAULT.toBytes(),
      user.toBytes(),
    ],
    PROGRAM_ID
  );

  const accounts = {
    user,
    vault: VAULT,
    depositMint: vault.depositMint,
    shareMint: vault.shareMint,
    vaultToken: vault.vaultToken,
    userToken,
    userShare,
    position,
    clmmPosition: CLMM_POSITION,
    vaultTokenB: VAULT_TOKEN_B,
    tokenProgram: TOKEN_PROGRAM_ID,
  };

  const tx = new Transaction();

  const positionInfo =
    await connection.getAccountInfo(position);

  if (!positionInfo) {
    if (action === "withdraw") {
      throw new Error("User position does not exist");
    }

    const openIx = await program.methods
      .openUserPosition()
      .accountsPartial({
        user,
        vault: VAULT,
        position,
        systemProgram: SystemProgram.programId,
      })
      .instruction();

    tx.add(openIx);
  }

  if (action === "deposit") {
    if (Number(amount) > Number(data.userA)) {
      throw new Error("Insufficient Token A balance");
    }

    const ix = await program.methods
      .deposit(raw)
      .accountsPartial({
        ...accounts,
        associatedTokenProgram:
          ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction();

    tx.add(ix);
  } else {
    if (Number(amount) > Number(data.userShares)) {
      throw new Error("Insufficient share balance");
    }

    const ix = await program.methods
      .withdraw(raw)
      .accountsPartial(accounts)
      .instruction();

    tx.add(ix);
  }

  return tx;
}
