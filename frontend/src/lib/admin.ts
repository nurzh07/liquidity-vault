import * as anchor from "@anchor-lang/core";
import BN from "bn.js";
import Decimal from "decimal.js";

import {
  PublicKey,
  ComputeBudgetProgram,
} from "@solana/web3.js";

import type { Connection } from "@solana/web3.js";

import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getMint,
} from "@solana/spl-token";

import {
  Raydium,
  swapInternal,
  getPdaExBitmapAccount,
  TickArrayBitmapExtensionLayout,
} from "@raydium-io/raydium-sdk-v2";

import {
  VAULT,
  VAULT_TOKEN_B,
  CLMM_PROGRAM_ID,
  ADMIN,
  MINT_A,
  MINT_B,
  POOL_ID,
} from "./config";

import { getProgram } from "./vault";

const MEMO = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
);

export async function buildSwapTransaction(
  connection: Connection,
  admin: PublicKey,
  amount: string,
  aToB: boolean
) {
  const program = getProgram(connection);

  const vault = await program.account.vault.fetch(VAULT);

  if (!admin.equals(ADMIN) || !admin.equals(vault.admin)) {
    throw new Error("Unauthorized administrator");
  }

  const inputMint = aToB ? MINT_A : MINT_B;

  const mint = await getMint(connection, inputMint);

  if (!/^\d+(\.\d+)?$/.test(amount.trim())) {
    throw new Error("Invalid amount");
  }

  const raw = new Decimal(amount).mul(
    new Decimal(10).pow(mint.decimals)
  );

  if (
    !raw.isPositive() ||
    !raw.isInteger() ||
    raw.gt("18446744073709551615")
  ) {
    throw new Error("Invalid token amount");
  }

  const amountIn = new anchor.BN(raw.toFixed(0));

  const balance = await connection.getTokenAccountBalance(
    aToB ? vault.vaultToken : VAULT_TOKEN_B
  );

  if (raw.gt(balance.value.amount)) {
    throw new Error("Insufficient vault balance");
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
      POOL_ID.toBase58()
    );

  const { poolInfo, poolKeys } = pool;

  const mint0 = new PublicKey(
    String(poolInfo.mintA.address)
  );

  const mint1 = new PublicKey(
    String(poolInfo.mintB.address)
  );

  if (
    !(
      (mint0.equals(MINT_A) && mint1.equals(MINT_B)) ||
      (mint0.equals(MINT_B) && mint1.equals(MINT_A))
    )
  ) {
    throw new Error("Unexpected pool tokens");
  }

  const zeroForOne = inputMint.equals(mint0);

  const { rpcData, tickArrays, configInfo } =
    await raydium.clmm.getSwapPoolInfo(
      POOL_ID.toBase58(),
      zeroForOne
    );

  const bitmapExtension = getPdaExBitmapAccount(
    CLMM_PROGRAM_ID,
    POOL_ID
  ).publicKey;

  const bitmapInfo = await connection.getAccountInfo(
    bitmapExtension
  );

  const quote: any = swapInternal({
    programId: CLMM_PROGRAM_ID,
    poolId: POOL_ID,
    poolInfo: rpcData,
    tickArrays,
    configInfo,
    tickarrayBitmapExtension: bitmapInfo
      ? TickArrayBitmapExtensionLayout.decode(bitmapInfo.data)
      : undefined,
    amountSpecified: new BN(amountIn.toString()),
    sqrtPriceLimitX64: new BN(0),
    zeroForOne,
    isBaseInput: true,
    blockTimestamp: Math.floor(Date.now() / 1000),
    includeExtraTickArrays: true,
  } as any);

  if (quote.accounts.length !== 2) {
    throw new Error(
      "Expected 2 tick arrays, received " +
      quote.accounts.length
    );
  }

  const expected = new anchor.BN(
    quote.amountCalculated.toString()
  );

  const minOut = expected
    .mul(new anchor.BN(9900))
    .div(new anchor.BN(10000));

  if (minOut.lte(new anchor.BN(0))) {
    throw new Error("Invalid swap quote");
  }

  const poolVault0 = new PublicKey(
    String(poolInfo.vault?.A ?? poolKeys?.vault?.A)
  );

  const poolVault1 = new PublicKey(
    String(poolInfo.vault?.B ?? poolKeys?.vault?.B)
  );

  const tx = await program.methods
    .swap(
      amountIn,
      minOut,
      new anchor.BN(0),
      aToB
    )
    .accountsPartial({
      admin,
      vault: VAULT,
      depositMint: MINT_A,
      tokenBMint: MINT_B,
      vaultToken: vault.vaultToken,
      vaultTokenB: VAULT_TOKEN_B,
      clmmProgram: CLMM_PROGRAM_ID,
      ammConfig: new PublicKey(
        String(poolInfo.config.id)
      ),
      poolState: POOL_ID,
      poolInputVault: zeroForOne
        ? poolVault0
        : poolVault1,
      poolOutputVault: zeroForOne
        ? poolVault1
        : poolVault0,
      observationState: new PublicKey(
        String(rpcData.observationId)
      ),
      tokenProgram2022: TOKEN_2022_PROGRAM_ID,
      memoProgram: MEMO,
      bitmapExtension,
      tickArray0: new PublicKey(
        String(quote.accounts[0])
      ),
      tickArray1: new PublicKey(
        String(quote.accounts[1])
      ),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .preInstructions([
      ComputeBudgetProgram.setComputeUnitLimit({
        units: 400000,
      }),
    ])
    .transaction();

  const outputMint = await getMint(
    connection,
    aToB ? MINT_B : MINT_A
  );

  const divisor = new Decimal(10).pow(
    outputMint.decimals
  );

  return {
    tx,
    expected: new Decimal(expected.toString())
      .div(divisor).toString(),
    minimum: new Decimal(minOut.toString())
      .div(divisor).toString(),
  };
}
