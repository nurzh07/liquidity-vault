import { readableError } from "../lib/uiText";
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
      setError(readableError(err));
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
      setStatus("Готовим операцию CLMM…");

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
        result.description + "\nСеть: Devnet"
      )) {
        setStatus("Операция отменена");
        return;
      }

      const blockhash =
        await connection.getLatestBlockhash("confirmed");

      result.tx.feePayer = publicKey;
      result.tx.recentBlockhash = blockhash.blockhash;

      if (result.signers.length) {
        result.tx.partialSign(...result.signers);
      }

      setStatus("Проверяем транзакцию (симуляция)…");

      const simulation =
        await connection.simulateTransaction(result.tx);

      if (simulation.value.err) {
        console.error(simulation.value.logs);

        throw new Error(
          JSON.stringify(simulation.value.err)
        );
      }

      setStatus("Подтвердите в кошельке…");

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

      setStatus(
        mode === "open"
          ? "Позиция открыта!"
          : mode === "collect"
          ? "Сбор комиссий подтверждён!"
          : "Позиция закрыта!"
      );

      await refresh();

      window.dispatchEvent(
        new Event("vault-updated")
      );

    } catch (err) {
      console.error("CLMM error:", err);
      setError(readableError(err));
      setStatus("Подтверждение транзакции не получено");
    } finally {
      setBusy(false);
    }
  }

  if (!publicKey?.equals(ADMIN)) return null;

  return (
    <div className="admin-operation clmm-operation">
      <div className="section-title">
        <h2>Позиция ликвидности (CLMM)</h2>

        <button onClick={refresh} disabled={busy}>
          <RefreshCw size={16} />
          Обновить
        </button>
      </div>

      <p className="position-summary">Статус: {!data ? "Загрузка…" :
        data.active ? "Открыта" : "Закрыта"}</p>

      <p>Ликвидность: {data?.liquidity ?? "—"}</p>

      <p>
        Диапазон тиков: {data?.tickLower ?? "—"}
        {" / "}
        {data?.tickUpper ?? "—"}
      </p>

      <p>В хранилище A: {data?.vaultA ?? "—"}</p>
      <p>В хранилище B: {data?.vaultB ?? "—"}</p>

      {!data?.active && (
        <>
          <div className="amount-box">
            <label>Максимум токенов A</label>
            <input value={maxA} disabled={busy}
              onChange={e => setMaxA(e.target.value)} />
          </div>

          <div className="amount-box">
            <label>Максимум токенов B</label>
            <input value={maxB} disabled={busy}
              onChange={e => setMaxB(e.target.value)} />
          </div>

          <div className="amount-box">
            <label>Диапазон цены ± %</label>
            <input value={range} disabled={busy}
              onChange={e => setRange(e.target.value)} />
          </div>

          <button
            className="submit-action"
            disabled={busy || !data}
            onClick={() => execute("open")}
          >
            <PlusCircle size={18} />
            Открыть позицию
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
            Собрать комиссии
          </button>

          <p className="field-help">Перед закрытием рассчитайте минимальные суммы по симуляции. Здесь вводятся базовые единицы токенов, а не целые токены.</p>
          <div className="amount-box">
            <label>Минимум токена 0 (базовые единицы)</label>
            <input value={min0} disabled={busy}
              onChange={e => setMin0(e.target.value)} />
          </div>

          <div className="amount-box">
            <label>Минимум токена 1 (базовые единицы)</label>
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
            Закрыть позицию
          </button>
        </>
      )}

      {status && <p className="transaction-status" role="status">{status}</p>}
      {error && <div className="error">{error}</div>}

      {signature && (
        <a href={explorerTx(signature)}
          target="_blank" rel="noreferrer">
          Открыть транзакцию в Explorer ↗
        </a>
      )}
    </div>
  );
}
