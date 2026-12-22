import { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import type { ParsedTransactionWithMeta } from "@solana/web3.js";
import { PROGRAM_ID, VAULT, MINT_A, MINT_B, explorerTx } from "../lib/config";
import "./VaultHistory.css";

const names: Record<string,string> = {
  Deposit:"Пополнение", Withdraw:"Вывод", Swap:"Обмен",
  OpenClmmPosition:"Открытие позиции", CloseClmmPosition:"Закрытие позиции",
  CollectFees:"Сбор комиссий", OpenUserPosition:"Создание счёта",
  InitializeVault:"Создание хранилища", InitTokenB:"Создание счёта B"
};

function describe(tx: ParsedTransactionWithMeta) {
  const ops = new Set<string>();
  let ours = false;
  for (const line of tx.meta?.logMessages ?? []) {
    if (/^Program \S+ invoke /.test(line)) ours = line === 'Program '+PROGRAM_ID.toBase58()+' invoke [1]';
    if (/^Program \S+ (success|failed)/.test(line)) ours = false;
    const match = line.match(/^Program log: Instruction: (\w+)/);
    if (ours && match && names[match[1]]) ops.add(names[match[1]]);
  }
  const meta = tx.meta;
  const changes: string[] = [];
  if (meta && !meta.err && meta.preTokenBalances && meta.postTokenBalances) {
    for (const [mint,label] of [[MINT_A.toBase58(),"A"],[MINT_B.toBase58(),"B"]]) {
      const owned = (b: {mint:string;owner?:string}) => b.mint === mint && b.owner === VAULT.toBase58();
      const pre = meta.preTokenBalances.filter(owned);
      const post = meta.postTokenBalances.filter(owned);
      if (!pre.length || !post.length) continue;
      const sum = (list: typeof pre) => list.reduce((n,b)=>n+BigInt(b.uiTokenAmount.amount),0n);
      const delta = sum(post)-sum(pre);
      if (!delta) continue;
      const decimals = post[0].uiTokenAmount.decimals;
      const digits = (delta < 0n ? -delta : delta).toString().padStart(decimals+1,"0");
      const fraction = decimals ? digits.slice(-decimals).replace(/0+$/,"") : "";
      changes.push((delta<0n?"−":"+")+(decimals?digits.slice(0,-decimals):digits)+(fraction?","+fraction:"")+" "+label);
    }
  }
  return {title:[...ops].join(" · ") || "Операция хранилища", amount:changes.join(" / ") || "—"};
}

type Row = {sig:string; time:string; failed:boolean; title:string; amount:string};
type Result = {key:string; rows:Row[]; note:string; busy:boolean};

export default function VaultHistory() {
  const {connection} = useConnection();
  const {publicKey} = useWallet();
  const key = publicKey?.toBase58() ?? "";
  const [version,setVersion] = useState(0);
  const [result,setResult] = useState<Result>({key:"",rows:[],note:"",busy:false});
  useEffect(()=>{
    const update = ()=>setVersion(v=>v+1);
    window.addEventListener("vault-updated",update);
    return ()=>window.removeEventListener("vault-updated",update);
  },[]);
  useEffect(()=>{
    if (!publicKey) return;
    let stop = false;
    const address = publicKey;
    setResult(prev=>({key,rows:prev.key===key?prev.rows:[],note:"",busy:true}));
    async function load(){
      try {
        const list=await connection.getSignaturesForAddress(address,{limit:10},"confirmed");
        const rows:Row[]=[];
        let missing=0;
        for (const item of list) {
          if(stop) return;
          try {
            const tx=await connection.getParsedTransaction(item.signature,{commitment:"confirmed",maxSupportedTransactionVersion:0});
            if(!tx) {missing++;continue;}
            if(!tx.transaction.message.instructions.some(ix=>ix.programId.equals(PROGRAM_ID))) continue;
            rows.push({sig:item.signature,time:item.blockTime?new Date(item.blockTime*1000).toLocaleString("ru-RU"):"—",
              failed:item.err!==null,...describe(tx)});
          } catch { missing++; }
        }
        if(!stop) setResult({key,rows,busy:false,note:missing?"Не удалось загрузить часть операций ("+missing+"). Повторите позже.":""});
      } catch {
        if(!stop) setResult(prev=>({...prev,busy:false,note:"Не удалось обновить историю. Проверьте подключение или откройте Explorer."}));
      }
    }
    const timer=window.setTimeout(()=>void load(),500);
    return ()=>{stop=true;window.clearTimeout(timer);};
  },[connection,publicKey,key,version]);
  if(!key) return null;
  const busy=result.key!==key || result.busy;
  const rows=result.key===key?result.rows:[];
  return <section className="panel vault-history">
    <div className="section-title"><h2>История операций</h2>
      <button disabled={busy} onClick={()=>setVersion(v=>v+1)}>{busy?"Загрузка…":"Обновить"}</button>
    </div>
    <p>Операции хранилища среди последних 10 транзакций этого кошелька в Devnet. Плюс — поступление в хранилище, минус — списание из него.</p>
    {!busy && result.note && <p role="status">{result.note}</p>}
    {!busy && !result.note && !rows.length && <p>В последних транзакциях операций с хранилищем нет.</p>}
    {rows.map(row=><div className="vh-row" key={row.sig}>
      <div><strong>{row.title}</strong><small>{row.time}</small></div>
      <span>{row.amount}</span>
      <span className={row.failed?"vh-fail":"vh-ok"}>{row.failed?"Ошибка":"Подтверждено"}</span>
      <a href={explorerTx(row.sig)} target="_blank" rel="noreferrer">Транзакция ↗</a>
    </div>)}
    <a className="vh-all" href={"https://explorer.solana.com/address/"+key+"?cluster=devnet"} target="_blank" rel="noreferrer">Вся история кошелька в Explorer ↗</a>
  </section>;
}
