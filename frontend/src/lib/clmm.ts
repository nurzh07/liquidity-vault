import * as anchor from "@anchor-lang/core";
import Decimal from "decimal.js";
import { Buffer } from "buffer";

import {
  PublicKey,
  Keypair,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  ComputeBudgetProgram,
} from "@solana/web3.js";

import type { Connection } from "@solana/web3.js";

import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";

import {
  Raydium,
  getPdaExBitmapAccount,
} from "@raydium-io/raydium-sdk-v2";

import {
  ADMIN,
  VAULT,
  VAULT_TOKEN_B,
  CLMM_POSITION,
  CLMM_PROGRAM_ID,
  POOL_ID,
  MINT_A,
  MINT_B,
} from "./config";

import { getProgram } from "./vault";

const D = Decimal.clone({ precision: 80 });

const METADATA = new PublicKey(
  "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s"
);

const MEMO = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
);

const bn = (v: string | number) =>
  new anchor.BN(v.toString());

export async function buildClmmTransaction(
  connection: Connection,
  admin: PublicKey,
  mode: "open" | "collect" | "close",
  maxA = "10",
  maxB = "10",
  rangePercent = "5",
  min0 = "0",
  min1 = "0"
) {
  const program = getProgram(connection);
  const vault = await program.account.vault.fetch(VAULT);

  if (!admin.equals(ADMIN) || !admin.equals(vault.admin)) {
    throw new Error("Unauthorized administrator");
  }

  const state =
    await program.account.clmmPosition.fetchNullable(
      CLMM_POSITION
    );

  if (mode === "open" && state?.active) {
    throw new Error("Position already active");
  }

  if (mode !== "open" && !state?.active) {
    throw new Error("No active position");
  }

  const poolId = mode === "open"
    ? POOL_ID
    : new PublicKey(state.pool);

  if (!poolId.equals(POOL_ID)) {
    throw new Error("Unexpected pool");
  }

  const raydium = await Raydium.load({
    owner: admin,
    connection,
    cluster: "devnet",
    disableFeatureCheck: true,
    disableLoadToken: true,
    blockhashCommitment: "confirmed",
  });

  const pool: any =
    await raydium.clmm.getPoolInfoFromRpc(
      poolId.toBase58()
    );

  const { poolInfo, poolKeys, rpcPoolInfo } = pool;

  const mint0 = new PublicKey(
    String(poolInfo.mintA.address)
  );

  const mint1 = new PublicKey(
    String(poolInfo.mintB.address)
  );

  if (!(
    (mint0.equals(MINT_A) && mint1.equals(MINT_B)) ||
    (mint0.equals(MINT_B) && mint1.equals(MINT_A))
  )) {
    throw new Error("Unexpected pool tokens");
  }

  const spacing = Number(
    rpcPoolInfo.tickSpacing ??
    poolInfo.config.tickSpacing
  );

  const currentTick = Number(
    rpcPoolInfo.tickCurrent
  );

  if (
    !Number.isInteger(spacing) ||
    spacing <= 0 ||
    !Number.isInteger(currentTick)
  ) {
    throw new Error("Invalid tick information");
  }

  const pda = (seeds: Buffer[], pid: PublicKey) =>
    PublicKey.findProgramAddressSync(seeds, pid)[0];

  const arrayStart = (tick: number) =>
    Math.floor(tick / (spacing * 60)) *
    spacing * 60;

  const tickArray = (tick: number) => {
    const b = Buffer.alloc(4);
    b.writeInt32BE(arrayStart(tick));

    return pda([
      Buffer.from("tick_array"),
      poolId.toBuffer(),
      b,
    ], CLMM_PROGRAM_ID);
  };

  const accounts = {
    admin,
    vault: VAULT,
    clmmPosition: CLMM_POSITION,
    vaultToken: vault.vaultToken,
    vaultTokenB: VAULT_TOKEN_B,
    poolState: poolId,

    poolVault0: new PublicKey(
      String(poolInfo.vault?.A ?? poolKeys?.vault?.A)
    ),

    poolVault1: new PublicKey(
      String(poolInfo.vault?.B ?? poolKeys?.vault?.B)
    ),

    mint0,
    mint1,

    bitmapExtension: getPdaExBitmapAccount(
      CLMM_PROGRAM_ID,
      poolId
    ).publicKey,

    clmmProgram: CLMM_PROGRAM_ID,
    protocolPosition: CLMM_PROGRAM_ID,
    tokenProgram: TOKEN_PROGRAM_ID,
    tokenProgram2022: TOKEN_2022_PROGRAM_ID,
    systemProgram: SystemProgram.programId,
  };

  let builder: any;
  const signers: Keypair[] = [];
  let description = "";

  if (mode === "open") {
    const range = Number(rangePercent) / 100;

    if (!Number.isFinite(range) || range <= 0 || range > 0.5) {
      throw new Error("Range must be between 0 and 50%");
    }

    const lower = Math.floor(
      (currentTick + Math.log(1 - range) /
        Math.log(1.0001)) / spacing
    ) * spacing;

    const upper = Math.ceil(
      (currentTick + Math.log(1 + range) /
        Math.log(1.0001)) / spacing
    ) * spacing;

    const balA = (
      await connection.getTokenAccountBalance(
        vault.vaultToken
      )
    ).value;

    const balB = (
      await connection.getTokenAccountBalance(
        VAULT_TOKEN_B
      )
    ).value;

    const a = new D(maxA).mul(
      new D(10).pow(balA.decimals)
    );

    const b = new D(maxB).mul(
      new D(10).pow(balB.decimals)
    );

    if (
      !a.isPositive() ||
      !b.isPositive() ||
      !a.isInteger() ||
      !b.isInteger() ||
      a.gt(balA.amount) ||
      b.gt(balB.amount)
    ) {
      throw new Error("Invalid amounts or insufficient balance");
    }

    const max0 = mint0.equals(MINT_A) ? a : b;
    const max1 = mint0.equals(MINT_A) ? b : a;

    const sqrtPrice = new D(
      rpcPoolInfo.sqrtPriceX64.toString()
    ).div(new D(2).pow(64));

    const sqrtLower = new D("1.0001")
      .pow(new D(lower).div(2));

    const sqrtUpper = new D("1.0001")
      .pow(new D(upper).div(2));

    if (
      sqrtPrice.lte(sqrtLower) ||
      sqrtPrice.gte(sqrtUpper)
    ) {
      throw new Error("Price outside selected range");
    }

    const liquidity0 = max0
      .mul(sqrtPrice)
      .mul(sqrtUpper)
      .div(sqrtUpper.minus(sqrtPrice));

    const liquidity1 = max1.div(
      sqrtPrice.minus(sqrtLower)
    );

    const liquidity = D.min(
      liquidity0,
      liquidity1
    ).mul("0.98").floor();

    if (!liquidity.isPositive()) {
      throw new Error("Invalid liquidity");
    }

    const nft = Keypair.generate();

    builder = program.methods.openClmmPosition(
      bn(liquidity.toFixed(0)),
      bn(max0.toFixed(0)),
      bn(max1.toFixed(0)),
      lower,
      upper,
      arrayStart(lower),
      arrayStart(upper)
    ).accountsPartial({
      ...accounts,

      nftMint: nft.publicKey,

      nftAccount: getAssociatedTokenAddressSync(
        nft.publicKey,
        VAULT,
        true
      ),

      metadataAccount: pda([
        Buffer.from("metadata"),
        METADATA.toBuffer(),
        nft.publicKey.toBuffer(),
      ], METADATA),

      personalPosition: pda([
        Buffer.from("position"),
        nft.publicKey.toBuffer(),
      ], CLMM_PROGRAM_ID),

      tickArrayLower: tickArray(lower),
      tickArrayUpper: tickArray(upper),

      metadataProgram: METADATA,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      rent: SYSVAR_RENT_PUBKEY,
    });

    signers.push(nft);

    description =
      `Open CLMM position\n` +
      `Maximum A: ${maxA}\n` +
      `Maximum B: ${maxB}\n` +
      `Tick range: ${lower} / ${upper}\n` +
      `Liquidity: ${liquidity.toFixed(0)}`;

  } else {
    const nftMint = new PublicKey(state.nftMint);

    const manageAccounts = {
      ...accounts,
      nftMint,

      nftAccount: getAssociatedTokenAddressSync(
        nftMint,
        VAULT,
        true
      ),

      personalPosition: state.personalPosition,
      tickArrayLower: tickArray(state.tickLower),
      tickArrayUpper: tickArray(state.tickUpper),
      memoProgram: MEMO,
    };

    if (mode === "collect") {
      builder = program.methods
        .collectFees()
        .accountsPartial(manageAccounts);

      description = "Collect CLMM trading fees";

    } else {
      min0 = min0.trim();
      min1 = min1.trim();

      console.log("Close minimums:", { min0, min1 });

      if (
        !/^\d+$/.test(min0) ||
        !/^\d+$/.test(min1) ||
        bn(min0).bitLength() > 64 ||
        bn(min1).bitLength() > 64 ||
        (min0 === "0" && min1 === "0")
      ) {
        throw new Error(
          "Set valid minimum output amounts before closing"
        );
      }

      builder = program.methods
        .closeClmmPosition(
          bn(min0),
          bn(min1)
        )
        .accountsPartial(manageAccounts);

      description =
        `Close CLMM position\n` +
        `Minimum token 0: ${min0} base units\n` +
        `Minimum token 1: ${min1} base units`;
    }
  }

  const tx = await builder
    .preInstructions([
      ComputeBudgetProgram.setComputeUnitLimit({
        units: 1000000,
      }),
    ])
    .transaction();

  return { tx, signers, description };
}
