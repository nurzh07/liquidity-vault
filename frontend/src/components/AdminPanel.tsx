import { readableError } from "../lib/uiText";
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
      setError(readableError(err));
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
      setStatus("Получаем расчёт обмена Raydium…");

      const result = await buildSwapTransaction(
        connection,
        publicKey,
        amount,
        aToB
      );

      const approved = window.confirm(
        `Обмен: ${amount} токенов ${aToB ? "A" : "B"}\n` +
        `Ожидается получить: ${result.expected}\n` +
        `Минимум к получению: ${result.minimum}\n` +
        `Сеть: Devnet`
      );

      if (!approved) {
        setStatus("Обмен отменён");
        return;
      }

      const blockhash =
        await connection.getLatestBlockhash("confirmed");

      result.tx.feePayer = publicKey;
      result.tx.recentBlockhash = blockhash.blockhash;

      setStatus("Проверяем транзакцию (симуляция)…");

      const simulation = await connection.simulateTransaction(
        result.tx
      );

      if (simulation.value.err) {
        console.error(simulation.value.logs);
        throw new Error(
          JSON.stringify(simulation.value.err)
        );
      }

      setStatus("Подтвердите обмен в кошельке…");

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
      setStatus("Ожидаем подтверждение сети…");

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

      setStatus("Обмен подтверждён!");
      await refresh();
      window.dispatchEvent(new Event("vault-updated"));

    } catch (err) {
      console.error("Admin swap error:", err);

      setError(readableError(err));

      setStatus("Подтверждение обмена не получено");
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
          Панель администратора
        </h2>

        <button onClick={refresh} disabled={busy}>
          <RefreshCw size={16} />
          Обновить
        </button>
      </div>

      <p className="admin-authorized">
        ● Доступ администратора подтверждён
      </p>

      <div className="stats">
        <div className="stat">
          <span>Токен A в хранилище</span>
          <h2>{data?.vaultA ?? "—"}</h2>
        </div>

        <div className="stat">
          <span>Токен B в хранилище</span>
          <h2>{data?.vaultB ?? "—"}</h2>
        </div>
      </div>

      <div className="admin-grid">
      <div className="admin-operation swap-operation">
        <h2>
          <ArrowLeftRight size={22} />
          Обмен токенов
        </h2>

        <p>Обмен средств хранилища через пул Raydium.</p>
        <div className="action-tabs">
          <button
            disabled={busy}
            className={aToB ? "selected" : ""}
            onClick={() => setAToB(true)}
          >
            Токен A → B
          </button>

          <button
            disabled={busy}
            className={!aToB ? "selected" : ""}
            onClick={() => setAToB(false)}
          >
            Токен B → A
          </button>
        </div>

        <div className="amount-box">
          <label>
            Количество токенов {aToB ? "A" : "B"}
          </label>

          <input
            value={amount}
            inputMode="decimal"
            disabled={busy}
            onChange={(e) => setAmount(e.target.value)}
          />

          <span>
            Доступно: {aToB ? data?.vaultA : data?.vaultB}
          </span>
        </div>

        <p>Допустимое проскальзывание: 1%</p>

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
          {busy ? "Выполняется…" : "Выполнить обмен"}
        </button>

      {status && <p className="transaction-status" role="status">{status}</p>}

      {error && <div className="error">{error}</div>}

      {signature && (
        <a
          href={explorerTx(signature)}
          target="_blank"
          rel="noreferrer"
        >
          Открыть транзакцию в Explorer ↗
        </a>
      )}
      </div>
      <ClmmActions />
      </div>
    </section>
  );
}
