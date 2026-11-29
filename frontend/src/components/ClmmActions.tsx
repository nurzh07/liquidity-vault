import { useEffect, useState } from "react";

import {
  useConnection,
  useWallet,
} from "@solana/wallet-adapter-react";

import {
  PlusCircle,
  Coins,
  XCircle,
  RefreshCw,
} from "lucide-react";

import { ADMIN, explorerTx } from "../lib/config";
import { getVaultData } from "../lib/vault";
import { buildClmmTransaction } from "../lib/clmm";

export default function ClmmActions() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [data, setData] = useState<
    Awaited<ReturnType<typeof getVaultData>> | null
  >(null);

  const [maxA, setMaxA] = useState("10");
  const [maxB, setMaxB] = useState("10");
  const [range, setRange] = useState("5");
  const [min0, setMin0] = useState("0");
  const [min1, setMin1] = useState("0");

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

  async function execute(
    mode: "open" | "collect" | "close"
  ) {
    if (!publicKey?.equals(ADMIN) || busy) return;

    setBusy(true);
    setError("");
    setSignature("");

    try {
      setStatus("Preparing CLMM transaction...");

      const result = await buildClmmTransaction(
        connection,
        publicKey,
        mode,
        maxA,
        maxB,
        range,
        min0,
        min1
      );

      if (!window.confirm(
        result.description + "\nNetwork: Devnet"
      )) {
        setStatus("Operation cancelled");
        return;
      }

      const blockhash =
        await connection.getLatestBlockhash("confirmed");

      result.tx.feePayer = publicKey;
      result.tx.recentBlockhash = blockhash.blockhash;

      if (result.signers.length) {
        result.tx.partialSign(...result.signers);
      }

      setStatus("Simulating transaction...");

      const simulation =
        await connection.simulateTransaction(result.tx);

      if (simulation.value.err) {
        console.error(simulation.value.logs);

        throw new Error(
          JSON.stringify(simulation.value.err)
        );
      }

      setStatus("Confirm in Phantom...");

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

      setStatus(
        mode === "open"
          ? "Position opened successfully!"
          : mode === "collect"
          ? "Fees collected successfully!"
          : "Position closed successfully!"
      );

      await refresh();

      window.dispatchEvent(
        new Event("vault-updated")
      );

    } catch (err) {
      console.error("CLMM error:", err);
      setError(err instanceof Error ? err.message : String(err));
      setStatus("Transaction not confirmed");
    } finally {
      setBusy(false);
    }
  }

  if (!publicKey?.equals(ADMIN)) return null;

  return (
    <div className="admin-operation">
      <div className="section-title">
        <h2>CLMM Position Management</h2>

        <button onClick={refresh} disabled={busy}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      <p>Status: {!data ? "Loading..." :
        data.active ? "Active" : "Inactive"}</p>

      <p>Liquidity: {data?.liquidity ?? "—"}</p>

      <p>
        Tick range: {data?.tickLower ?? "—"}
        {" / "}
        {data?.tickUpper ?? "—"}
      </p>

      <p>Vault A: {data?.vaultA ?? "—"}</p>
      <p>Vault B: {data?.vaultB ?? "—"}</p>

      {!data?.active && (
        <>
          <div className="amount-box">
            <label>Maximum Token A</label>
            <input value={maxA} disabled={busy}
              onChange={e => setMaxA(e.target.value)} />
          </div>

          <div className="amount-box">
            <label>Maximum Token B</label>
            <input value={maxB} disabled={busy}
              onChange={e => setMaxB(e.target.value)} />
          </div>

          <div className="amount-box">
            <label>Price range ± %</label>
            <input value={range} disabled={busy}
              onChange={e => setRange(e.target.value)} />
          </div>

          <button
            className="submit-action"
            disabled={busy || !data}
            onClick={() => execute("open")}
          >
            <PlusCircle size={18} />
            Open Position
          </button>
        </>
      )}

      {data?.active && (
        <>
          <button
            className="submit-action"
            disabled={busy}
            onClick={() => execute("collect")}
          >
            <Coins size={18} />
            Collect Fees
          </button>

          <div className="amount-box">
            <label>Minimum Token 0 (base units)</label>
            <input value={min0} disabled={busy}
              onChange={e => setMin0(e.target.value)} />
          </div>

          <div className="amount-box">
            <label>Minimum Token 1 (base units)</label>
            <input value={min1} disabled={busy}
              onChange={e => setMin1(e.target.value)} />
          </div>

          <button
            className="submit-action danger-action"
            disabled={
              busy ||
              (min0 === "0" && min1 === "0")
            }
            onClick={() => execute("close")}
          >
            <XCircle size={18} />
            Close Position
          </button>
        </>
      )}

      {status && <p>{status}</p>}
      {error && <div className="error">{error}</div>}

      {signature && (
        <a href={explorerTx(signature)}
          target="_blank" rel="noreferrer">
          View Transaction on Solana Explorer ↗
        </a>
      )}
    </div>
  );
}
