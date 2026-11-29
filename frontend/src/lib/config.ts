import { PublicKey } from "@solana/web3.js";

export const RPC_URL = import.meta.env.VITE_RPC_URL || "https://api.devnet.solana.com";

export const PROGRAM_ID = new PublicKey(
  "C9pH3cWmgQihD2xPQgWxsb7QyWkNpXQNPxsCBkVJrQM1"
);

export const VAULT = new PublicKey(
  "FpqwK4okMScfCTKEhtWdiyLLTYyv3JuW4bFWerKUQTVo"
);

export const MINT_A = new PublicKey(
  "9pqQ6nSjAmt2wWzmXm8wg9h7Xek1kig593NkJ3RfgrVs"
);

export const MINT_B = new PublicKey(
  "BCBtQxMBex6ivJ3cMHBbXgFJyTeqWQZhDNjwq8LnLcLV"
);

export const POOL_ID = new PublicKey(
  "97pm3KyTiewPK1e9ho64madehSy6Xz7rqHAj2PKPZwr4"
);

export const CLMM_PROGRAM_ID = new PublicKey(
  "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"
);

export const ADMIN = new PublicKey(
  "Fjh4niQmTvyNcdvLEQPX6Ajev4vakypPswcYmuBsPLVR"
);

export const [CLMM_POSITION] =
  PublicKey.findProgramAddressSync(
    [
      new TextEncoder().encode("clmm_position"),
      VAULT.toBytes(),
    ],
    PROGRAM_ID
  );

export const [VAULT_TOKEN_B] =
  PublicKey.findProgramAddressSync(
    [
      new TextEncoder().encode("vault_token_b"),
      VAULT.toBytes(),
    ],
    PROGRAM_ID
  );

export const explorerTx = (signature: string) =>
  `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
