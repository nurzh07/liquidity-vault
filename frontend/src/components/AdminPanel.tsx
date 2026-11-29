import ClmmActions from "./ClmmActions";
import { useEffect, useState } from "react";

import {
  useConnection,
  useWallet,
} from "@solana/wallet-adapter-react";

import {
  ShieldCheck,
  ArrowLeftRight,
  RefreshCw,
} from "lucide-react";

import { ADMIN, explorerTx } from "../lib/config";
import { getVaultData } from "../lib/vault";
import { buildSwapTransaction } from "../lib/admin";

export default function AdminPanel() {
  const { connection } = useConnection();

  const {
    publicKey,
    sendTransaction,
  } = useWallet();

  const [data, setData] = useState<
    Awaited<ReturnType<typeof getVaultData>> | null
  >(null);

  const [amount, setAmount] = useState("20");
  const [aToB, setAToB] = useState(true);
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
      setData(await getVaultData(connection, publicKey));
    } catch (err) {
      setError(String(err));
    }
  }

  useEffect(() => {
    if (publicKey?.equals(ADMIN)) {
      void refresh();
    }
  }, [connection, publicKey]);

  async function swap() {
    if (!publicKey?.equals(ADMIN) || busy) return;

    setBusy(true);
    setError("");
    setSignature("");

    try {
      setStatus("Getting Raydium quote...");

      const result = await buildSwapTransaction(
        connection,
        publicKey,
        amount,
        aToB
      );

      const approved = window.confirm(
        `Swap ${amount} Token ${aToB ? "A" : "B"}\n` +
        `Expected output: ${result.expected}\n` +
        `Minimum output: ${result.minimum}\n` +
        `Network: Devnet`
      );

      if (!approved) {
        setStatus("Swap cancelled");
        return;
      }

      const blockhash =
        await connection.getLatestBlockhash("confirmed");

      result.tx.feePayer = publicKey;
      result.tx.recentBlockhash = blockhash.blockhash;

      setStatus("Simulating transaction...");

      const simulation = await connection.simulateTransaction(
        result.tx
      );

      if (simulation.value.err) {
        console.error(simulation.value.logs);
        throw new Error(
          JSON.stringify(simulation.value.err)
        );
      }

      setStatus("Confirm swap in Phantom...");

      const sig = await sendTransaction(
        result.tx,
        connection,
        {
          skipPreflight: false,
          preflightCommitment: "confirmed",
          maxRetries: 3,
        }
      );

      setSignature(sig);
      setStatus("Waiting for confirmation...");

      const confirmation =
        await connection.confirmTransaction(
          { signature: sig, ...blockhash },
          "confirmed"
        );

      if (confirmation.value.err) {
        throw new Error(
          JSON.stringify(confirmation.value.err)
        );
      }

      setStatus("Swap successful!");
      await refresh();
      window.dispatchEvent(new Event("vault-updated"));

    } catch (err) {
      console.error("Admin swap error:", err);

      setError(
        err instanceof Error ? err.message : String(err)
      );

      setStatus("Swap not confirmed");
    } finally {
      setBusy(false);
    }
  }

  if (!publicKey?.equals(ADMIN)) return null;

  return (
    <section className="panel admin-panel">
      <div className="section-title">
        <h2>
          <ShieldCheck size={24} />
          Admin Panel
        </h2>

        <button onClick={refresh} disabled={busy}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      <p className="admin-authorized">
        ● Administrator authorized
      </p>

      <div className="stats">
        <div className="stat">
          <span>Vault Token A</span>
          <h2>{data?.vaultA ?? "—"}</h2>
        </div>

        <div className="stat">
          <span>Vault Token B</span>
          <h2>{data?.vaultB ?? "—"}</h2>
        </div>
      </div>

      <div className="admin-operation">
        <h2>
          <ArrowLeftRight size={22} />
          Swap Tokens
        </h2>

        <div className="action-tabs">
          <button
            disabled={busy}
            className={aToB ? "selected" : ""}
            onClick={() => setAToB(true)}
          >
            Token A → B
          </button>

          <button
            disabled={busy}
            className={!aToB ? "selected" : ""}
            onClick={() => setAToB(false)}
          >
            Token B → A
          </button>
        </div>

        <div className="amount-box">
          <label>
            Token {aToB ? "A" : "B"} Amount
          </label>

          <input
            value={amount}
            inputMode="decimal"
            disabled={busy}
            onChange={(e) => setAmount(e.target.value)}
          />

          <span>
            Available: {aToB ? data?.vaultA : data?.vaultB}
          </span>
        </div>

        <p>Slippage tolerance: 1%</p>

        <button
          className="submit-action"
          onClick={swap}
          disabled={
            busy ||
            !data ||
            !Number.isFinite(Number(amount)) ||
            Number(amount) <= 0 ||
            Number(amount) >
              Number(aToB ? data.vaultA : data.vaultB)
          }
        >
          {busy ? "Processing..." : "Execute Swap"}
        </button>
      </div>

      <ClmmActions />

      {status && <p>{status}</p>}

      {error && <div className="error">{error}</div>}

      {signature && (
        <a
          href={explorerTx(signature)}
          target="_blank"
          rel="noreferrer"
        >
          View Transaction on Solana Explorer ↗
        </a>
      )}
    </section>
  );
}
