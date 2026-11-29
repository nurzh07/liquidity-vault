import "./polyfills";
import ReactDOM from "react-dom/client";

import {
  ConnectionProvider,
  WalletProvider,
} from "@solana/wallet-adapter-react";

import {
  WalletModalProvider,
} from "@solana/wallet-adapter-react-ui";



import {
  SolflareWalletAdapter,
} from "@solana/wallet-adapter-solflare";

import {
  WalletAdapterNetwork,
} from "@solana/wallet-adapter-base";

import { RPC_URL } from "./lib/config";
import App from "./App";

import "@solana/wallet-adapter-react-ui/styles.css";
import "./index.css";


const wallets = [
  new SolflareWalletAdapter({
    network: WalletAdapterNetwork.Devnet,
  }),
];

ReactDOM.createRoot(
  document.getElementById("root")!
).render(
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <App />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
);
