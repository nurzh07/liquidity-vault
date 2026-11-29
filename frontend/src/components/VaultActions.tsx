import { useEffect, useState } from "react";

import {
  useConnection,
  useWallet,
} from "@solana/wallet-adapter-react";

import {
  ArrowDownToLine,
  ArrowUpFromLine,
  RefreshCw,
} from "lucide-react";

import {
  getVaultData,
  buildVaultTransaction,
} from "../lib/vault";

import { explorerTx } from "../lib/config";

export default function VaultActions() {
  const { connection } = useConnection();

  const {
    publicKey,
    sendTransaction,
    connected,
  } = useWallet();

  const [data, setData] = useState<
    Awaited<ReturnType<typeof getVaultData>> | null
  >(null);

  const [amount, setAmount] = useState("");
  const [action, setAction] =
    useState<"deposit" | "withdraw">("deposit");

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [signature, setSignature] = useState("");


  useEffect(() => {
    const update = () => { void refresh(); };
    window.addEventListener("vault-updated", update);

    return () => {
      window.removeEventListener("vault-updated", update);
    };
  }, [connection, publicKey]);

  async function refresh() {
    try {
      const result = await getVaultData(
        connection,
        publicKey
      );

      setData(result);
      setError("");
    } catch (err) {
      console.error("Vault error:", err);
      setError(String(err));
    }
  }

  useEffect(() => {
    setData(null);
    void refresh();
  }, [connection, publicKey]);

  async function submit() {
    if (!publicKey || busy) return;

    setBusy(true);
    setError("");
    setSignature("");

    try {
      setStatus("Preparing transaction...");

      const tx = await buildVaultTransaction(
        connection,
        publicKey,
        action,
        amount
      );

      const blockhash =
        await connection.getLatestBlockhash("confirmed");

      tx.feePayer = publicKey;
      tx.recentBlockhash = blockhash.blockhash;

      setStatus("Confirm in Phantom...");

      const sig = await sendTransaction(
        tx,
        connection,
        {
          maxRetries: 3,
          skipPreflight: false,
          preflightCommitment: "confirmed",
        }
      );

      console.log("Transaction signature:", sig);
      setSignature(sig);
      setStatus("Waiting for confirmation...");

      const result = await connection.confirmTransaction(
        {
          signature: sig,
          ...blockhash,
        },
        "confirmed"
      );

      if (result.value.err) {
        throw new Error(
          JSON.stringify(result.value.err)
        );
      }

      setStatus("Transaction successful!");
      window.dispatchEvent(new Event("vault-updated"));
      setAmount("");

      await refresh();
    } catch (err) {
      console.error("Vault error:", err);
      setError(
        err instanceof Error
          ? err.message
          : String(err)
      );

      setStatus(
        "Transaction not confirmed. Check Explorer if submitted."
      );
    } finally {
      setBusy(false);
    }
  }

  const locked =
    data?.active || Number(data?.vaultB ?? 0) > 0;

  return (
    <>
      <section className="panel">
        <div className="section-title">
          <h2>Vault Assets</h2>

          <button onClick={refresh} disabled={busy}>
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>

        <div className="stats vault-stats">
          <div className="stat">
            <span>Vault Token A</span>
            <h2>{data?.vaultA ?? "—"}</h2>
          </div>

          <div className="stat">
            <span>Vault Token B</span>
            <h2>{data?.vaultB ?? "—"}</h2>
          </div>

          <div className="stat">
            <span>Your Token A</span>
            <h2>
              {connected ? data?.userA ?? "—" : "—"}
            </h2>
          </div>

          <div className="stat">
            <span>Your Share Tokens</span>
            <h2>
              {connected ? data?.userShares ?? "—" : "—"}
            </h2>
          </div>
        </div>

        <p>
          CLMM Position: {
            !data ? "Loading..." :
            data.active ? "Active" : "Inactive"
          }
        </p>

        <p>
          Active Liquidity: {data?.liquidity ?? "—"}
        </p>

        <p>
          Vault token balances exclude assets
          deployed in an active CLMM position.
        </p>
      </section>

      <section className="panel">
        <h2>Manage Liquidity</h2>

        <div className="action-tabs">
          <button
            className={action === "deposit" ? "selected" : ""}
            disabled={busy}
            onClick={() => {
              setAction("deposit");
              setAmount("");
            }}
          >
            <ArrowDownToLine size={18} />
            Deposit
          </button>

          <button
            className={action === "withdraw" ? "selected" : ""}
            disabled={busy}
            onClick={() => {
              setAction("withdraw");
              setAmount("");
            }}
          >
            <ArrowUpFromLine size={18} />
            Withdraw
          </button>
        </div>

        <p>
          {action === "deposit"
            ? "Deposit Token A and receive shares."
            : "Redeem shares and receive Token A."}
        </p>

        <div className="amount-box">
          <label>
            {action === "deposit"
              ? "Token A Amount"
              : "Share Amount"}
          </label>

          <input
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            disabled={busy}
            onChange={(e) => setAmount(e.target.value)}
          />

          <span>
            Available: {
              action === "deposit"
                ? data?.userA ?? "—"
                : data?.userShares ?? "—"
            }
          </span>
        </div>

        {locked && (
          <div className="error">
            Deposits and withdrawals are locked
            while CLMM is active or Token B is nonzero.
          </div>
        )}

        <button
          className="submit-action"
          disabled={
            !connected ||
            !data ||
            busy ||
            locked ||
            !amount ||
            Number(amount) <= 0 ||
            Number(amount) > Number(action === "deposit" ? data?.userA : data?.userShares)
          }
          onClick={submit}
        >
          {!connected
            ? "Connect Wallet"
            : busy
            ? "Processing..."
            : action === "deposit"
            ? "Deposit Token A"
            : "Withdraw Tokens"}
        </button>

        {status && <p>{status}</p>}

        {error && (
          <div className="error">{error}</div>
        )}

        {signature && (
          <p>
            <a
              href={explorerTx(signature)}
              target="_blank"
              rel="noreferrer"
            >
              View Transaction on Solana Explorer ↗
            </a>
          </p>
        )}
      </section>
    </>
  );
}
