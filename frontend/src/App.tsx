import VaultHistory from "./components/VaultHistory";
import { readableError } from "./lib/uiText";
import AdminPanel from "./components/AdminPanel";
import VaultActions from "./components/VaultActions";
import { useEffect, useState } from "react";
import {
  useConnection,
  useWallet,
} from "@solana/wallet-adapter-react";

import {
  WalletMultiButton,
} from "@solana/wallet-adapter-react-ui";

import {
  Layers3,
  Wallet,
  RefreshCw,
  
} from "lucide-react";

import {
  VAULT,
  VAULT_TOKEN_B,
  ADMIN,
  PROGRAM_ID,
} from "./lib/config";

import "./App.css";

export default function App() {
  const { connection } = useConnection();
  const { publicKey, connected } = useWallet();

  const [sol, setSol] = useState("—");
  const [tokenB, setTokenB] = useState("—");
  const [programStatus, setProgramStatus] =
    useState("Проверка…");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const isAdmin =
    publicKey?.equals(ADMIN) ?? false;


  useEffect(() => {
    const update = () => { void refresh(); };
    window.addEventListener("vault-updated", update);

    return () => {
      window.removeEventListener("vault-updated", update);
    };
  }, [connection, publicKey]);

  async function refresh() {
    setLoading(true);
    setError("");

    try {
      const [program, balanceB, vault] =
        await Promise.all([
          connection.getAccountInfo(PROGRAM_ID),
          connection.getTokenAccountBalance(
            VAULT_TOKEN_B
          ),
          connection.getAccountInfo(VAULT),
        ]);

      setProgramStatus(
        program?.executable && vault
          ? "В сети"
          : "Недоступен"
      );

      setTokenB(
        balanceB.value.uiAmountString ?? "—"
      );

      if (publicKey) {
        const balance =
          await connection.getBalance(publicKey);

        setSol((balance / 1e9).toFixed(4));
      } else {
        setSol("—");
      }
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, [connection, publicKey]);

  return (
    <div className="app">
      <header>
        <div className="brand">
          <Layers3 size={32} />
          <span>Liquidity Vault</span>
        </div>

        <div className="header-right">
          <span className="network">
            ● Devnet · тестовая сеть
          </span>
          <WalletMultiButton>{connected ? undefined : "Подключить кошелёк"}</WalletMultiButton>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
          <span className="eyebrow">
            SOLANA × RAYDIUM
          </span>

          <h1>Управление ликвидностью</h1>

          <p>
            Пополняйте хранилище, получайте доли и управляйте ликвидностью через Raydium.
          </p>
          <div className="workspace-nav">
            <a href="#user-actions">Мои активы и операции ↓</a>
            {isAdmin && <a href="#admin-actions">Панель администратора ↓</a>}
          </div>
          </div>
          <div className="hero-network">
            <strong>Solana Devnet</strong>
            <span>Тестовые токены, не реальные деньги</span>
          </div>
        </section>

        <div className="section-title">
          <h2>Обзор</h2>

          <button
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCw size={16} />
            {loading ? "Загрузка…" : "Обновить"}
          </button>
        </div>

        {error && (
          <div className="error">{error}</div>
        )}

        <div className="stats">
          <div className="stat">
            <span>Смарт-контракт</span>
            <h2>{programStatus}</h2>
          </div>

          <div className="stat">
            <span>Токен B в хранилище</span>
            <h2>{tokenB}</h2>
          </div>

          <div className="stat">
            <span>Ваш баланс SOL</span>
            <h2>{sol}</h2>
          </div>

          <div className="stat">
            <span>Ваша роль</span>
            <h2>{connected ? (isAdmin ? "Администратор" : "Пользователь") : "Гость"}</h2>
          </div>
        </div>

        <section className="panel wallet-summary">
          <h2>
            <Wallet size={22} />
            Ваш кошелёк
          </h2>

          <p>
            {connected
              ? publicKey?.toBase58()
              : "Подключите Phantom или Solflare"}
          </p>

        </section>

        <div id="user-actions" className="user-grid">
          <VaultActions />
        </div>

        {isAdmin && <div id="admin-actions"><AdminPanel /></div>}

        <VaultHistory />
        <section className="panel contract-panel">
          <h2>Смарт-контракт</h2>
          <p className="address">
            {PROGRAM_ID.toBase58()}
          </p>

          <a
            href={
              "https://explorer.solana.com/address/" +
              PROGRAM_ID.toBase58() +
              "?cluster=devnet"
            }
            target="_blank"
            rel="noreferrer"
          >
            Посмотреть программу в Explorer ↗
          </a>
        </section>
      </main>

      <footer>
        Liquidity Vault · Solana Devnet · Учебный проект
      </footer>
    </div>
  );
}
