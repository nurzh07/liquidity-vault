import { readableError } from "../lib/uiText";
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
    signTransaction,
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
      setError(readableError(err));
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
      setStatus("Подготавливаем транзакцию…");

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

      setStatus("Подтвердите в кошельке…");


      if (!signTransaction) {
        throw new Error(
          "Кошелёк не поддерживает подписание транзакций"
        );
      }

      console.log("STEP 1: Signing transaction");

      const signed = await signTransaction(tx);

      console.log("STEP 2: Transaction signed");

      setStatus("Отправляем транзакцию в Solana…");

      const sig = await connection.sendRawTransaction(
        signed.serialize(),
        {
          skipPreflight: false,
          preflightCommitment: "confirmed",
          maxRetries: 3,
        }
      );

      console.log("STEP 3: Transaction submitted");

      console.log("Transaction signature:", sig);
      setSignature(sig);
      setStatus("Ожидаем подтверждение сети…");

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

      setStatus("Транзакция подтверждена!");
      window.dispatchEvent(new Event("vault-updated"));
      setAmount("");

      await refresh();
    } catch (err) {
      console.error("Vault error:", err);
      setError(readableError(err));

      setStatus(
        "Подтверждение не получено. Если есть ссылка на транзакцию, проверьте её в Explorer."
      );
    } finally {
      setBusy(false);
    }
  }

  const locked =
    data?.active || Number(data?.vaultB ?? 0) > 0;

  return (
    <>
      <section className="panel asset-panel">
        <div className="section-title">
          <h2>Активы и баланс</h2>

          <button onClick={refresh} disabled={busy}>
            <RefreshCw size={16} />
            Обновить
          </button>
        </div>

        <div className="stats vault-stats">
          <div className="stat">
            <span>Токен A в хранилище</span>
            <h2>{data?.vaultA ?? "—"}</h2>
          </div>

          <div className="stat">
            <span>Токен B в хранилище</span>
            <h2>{data?.vaultB ?? "—"}</h2>
          </div>

          <div className="stat">
            <span>Ваш токен A</span>
            <h2>
              {connected ? data?.userA ?? "—" : "—"}
            </h2>
          </div>

          <div className="stat">
            <span>Ваши доли (Share)</span>
            <h2>
              {connected ? data?.userShares ?? "—" : "—"}
            </h2>
          </div>
        </div>

        <p>
          Позиция CLMM: {
            !data ? "Загрузка…" :
            data.active ? "Открыта" : "Закрыта"
          }
        </p>

        <p>
          Объём ликвидности (CLMM): {data?.liquidity ?? "—"}
        </p>

        <p>
          Баланс хранилища не включает средства, размещённые в открытой позиции CLMM.
        </p>
      </section>

      <section className="panel action-panel">
        <h2>Пополнение и вывод</h2>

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
            Пополнить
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
            Вывести
          </button>
        </div>

        <p>
          {action === "deposit"
            ? "Внесите токен A в хранилище и получите доли (Share)."
            : "Обменяйте свои доли (Share) на токен A по текущей стоимости доли."}
        </p>

        <div className="amount-box">
          <label>
            {action === "deposit"
              ? "Количество токенов A"
              : "Количество долей"}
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
            Доступно: {
              action === "deposit"
                ? data?.userA ?? "—"
                : data?.userShares ?? "—"
            }
          </span>
        </div>

        {locked && (
          <div className="error">
            Пополнение и вывод временно недоступны: открыта позиция CLMM или в хранилище остался токен B. Администратор должен закрыть позицию и обменять B на A.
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
            ? "Подключите кошелёк вверху"
            : busy
            ? "Выполняется…"
            : action === "deposit"
            ? "Пополнить хранилище"
            : "Вывести токены A"}
        </button>

        {status && <p className="transaction-status" role="status">{status}</p>}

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
              Открыть транзакцию в Explorer ↗
            </a>
          </p>
        )}
      </section>
    </>
  );
}
