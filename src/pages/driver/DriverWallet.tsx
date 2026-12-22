import { useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { ArrowLeft, Banknote, Landmark, Receipt, Wallet } from "lucide-react";
import { createIdempotencyKey } from "@/lib/idempotency";
import DriverLayout from "@/components/DriverLayout";
import { DriverSessionMissing } from "@/components/DriverSessionMissing";
import { trpcCall, trpcMutate, useDriverSession } from "@/hooks/useDeliveryData";

type AccountType = "savings" | "checking";
type BankAccount = {bank: string; accountType: AccountType; accountNumber: string; holderName: string};
type RequestRow = {
  id: string; kind: "withdrawal" | "debt_payment"; status: "pending" | "confirmed" | "rejected";
  amountCents: number; createdAt: string | Date; resolvedAt: string | Date | null; reference: string | null;
  reason: string | null; hasProof: boolean;
};
type WalletState = {
  enabled: boolean; availableCents: number; reservedCents: number; paidCents: number; debtCents: number; pendingDebtCents: number;
  withdrawalFrozen: boolean; ordersBlocked: boolean; debtDueAt?: string | Date | null; platformBankDetails: string | null;
  bankAccount: BankAccount | null; requests: RequestRow[];
};

const banks = ["Banco Pichincha", "Banco Guayaquil", "Banco del Pacífico", "Produbanco", "Banco Internacional", "Banco Bolivariano", "Banco del Austro", "BanEcuador"];
const usd = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" });
const date = new Intl.DateTimeFormat("es-EC", {dateStyle: "medium", timeStyle: "short", timeZone: "America/Guayaquil"});
const money = (cents: number) => usd.format(cents / 100);
const panel = "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#1A1A1E]";
const field = "mt-1 block min-h-11 w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";
const action = "min-h-11 rounded-xl bg-brand px-4 py-2 text-sm font-bold text-zinc-950 disabled:opacity-45";
const safeProof = /^data:image\/(jpeg|png|webp);base64,[a-z\d+/]+={0,2}$/i;
const validTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const statusLabel = { pending: "En revisión", confirmed: "Confirmado", rejected: "Rechazado" } as const;

function amountInCents(raw: string): number | undefined {
  const sanitized = raw.trim().replace(",", ".");
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(sanitized)) return;
  const [whole, fraction = ""] = sanitized.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return cents > 0 ? cents : undefined;
}

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message || fallback : fallback;
}
function formatDate(value: string | Date) {
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? "Fecha no disponible" : date.format(timestamp);
}
function fileData(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" && safeProof.test(reader.result) ? resolve(reader.result) : reject(new Error("La imagen no se pudo leer."));
    reader.onerror = () => reject(new Error("La imagen no se pudo leer."));
    reader.readAsDataURL(file);
  });
}

export default function DriverWallet() {
  const driver = useDriverSession();
  const query = useQuery({
    queryKey: ["wallet.getMine", driver?.id],
    queryFn: () => trpcCall<WalletState>("wallet.getMine"),
    enabled: !!driver?.id,
    gcTime: 0,
  });

  if (!driver) {
    return <DriverSessionMissing title="Billetera" />;
  }

  return (
    <DriverLayout title="Billetera" subtitle="Retiros y cobros en efectivo">
      <div className="mx-auto w-full max-w-2xl space-y-3 px-3 py-4 sm:px-5">
        <Link to="/driver/earnings" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} aria-hidden /> Volver a Ganancias</Link>
        {query.isPending ? <p role="status">Cargando billetera…</p> :
          !query.data ? <div role="alert" className={panel}>
            <p>No pudimos cargar la billetera.</p>
            <button className={action + " mt-3"} type="button" onClick={() => void query.refetch()}>Reintentar</button>
          </div> : !query.data.enabled ? <p className={panel}>La billetera todavía no está habilitada.</p> :
            <>
              {query.isError && <p role="alert" className="text-sm text-red-600">No se pudo actualizar la billetera. Los saldos pueden estar desactualizados.</p>}
              <WalletContent key={driver.id} wallet={query.data} refresh={async () => { await query.refetch(); }} />
            </>}
      </div>
    </DriverLayout>
  );
}

function WalletContent({wallet, refresh}: {wallet: WalletState; refresh: () => Promise<void>}) {
  const [accountOpen, setAccountOpen] = useState(false);
  const [account, setAccount] = useState<BankAccount>({bank:"", accountType:"savings", accountNumber:"", holderName:""});
  const [withdrawal, setWithdrawal] = useState("");
  const [deposit, setDeposit] = useState("");
  const [reference, setReference] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState<"account" | "withdrawal" | "debt" | null>(null);
  const busyRef = useRef(false);
  const [feedback, setFeedback] = useState<{scope:"account"|"withdrawal"|"debt"; text:string; error:boolean} | null>(null);
  const retry = useRef<{ withdrawal?: {cents:number; key:string}; debt?: {cents:number; reference:string; file:File; key:string} }>({});
  const [shownProof, setShownProof] = useState<{id:string; src?:string; error?:string} | null>(null);
  const [pendingDebtRetry, setPendingDebtRetry] = useState(false);
  const proofVersion = useRef(0);
  const reportableCents = Math.max(0, wallet.debtCents - wallet.pendingDebtCents);

  async function submit(scope: NonNullable<typeof busy>, perform: () => Promise<void>, success: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(scope);
    setFeedback(null);
    try {
      await perform();
      setFeedback({scope, text:success, error:false});
      await refresh();
    } catch (error) {
      // Refresh preserves the wallet and lets the user see an already-recorded request after a connection loss.
      await refresh();
      setFeedback({scope, text:errorText(error, "No pudimos completar la solicitud. Intenta de nuevo."), error:true});
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  const message = (scope: NonNullable<typeof busy>) => feedback?.scope === scope &&
    <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-sm text-red-700 dark:text-red-400" : "text-sm text-emerald-700 dark:text-emerald-400"}>{feedback.text}</p>;

  function saveAccount(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    const clean = { ...account, bank:account.bank.trim(), holderName:account.holderName.trim(), accountNumber:account.accountNumber.trim() };
    if (clean.bank.length < 2 || clean.holderName.length < 3 || !/^\d{4,24}$/.test(clean.accountNumber)) {
      setFeedback({scope:"account", text:"Completa todos los datos y escribe el número de cuenta solo con dígitos.", error:true});
      return;
    }
    void submit("account", async () => {
      await trpcMutate("wallet.saveBankAccount", clean);
      setAccountOpen(false);
      setAccount({bank:"",accountType:"savings",accountNumber:"",holderName:""});
    }, "Cuenta guardada.");
  }
  function requestWithdrawal(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    const cents = amountInCents(withdrawal);
    if (!cents || cents > 10_000_000 || (cents > wallet.availableCents && retry.current.withdrawal?.cents !== cents)) {
      setFeedback({scope:"withdrawal", text:"Ingresa un importe válido dentro de tu saldo disponible.", error:true});
      return;
    }
    if (!wallet.bankAccount) {
      setFeedback({scope:"withdrawal", text:"Agrega una cuenta bancaria antes de solicitar un retiro.", error:true});
      return;
    }
    if (wallet.withdrawalFrozen) {
      setFeedback({scope:"withdrawal", text:"Los retiros están en pausa hasta resolver el saldo pendiente.", error:true});
      return;
    }
    const key = retry.current.withdrawal?.cents === cents ? retry.current.withdrawal.key : createIdempotencyKey("wd");
    retry.current.withdrawal = {cents,key};
    void submit("withdrawal", async () => {
      await trpcMutate("wallet.requestWithdrawal", {amountCents:cents,idempotencyKey:key});
      delete retry.current.withdrawal;
      setWithdrawal("");
    }, "Retiro solicitado. Puedes seguirlo en el historial.");
  }
  function reportDeposit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    const cents = amountInCents(deposit);
    const ref = reference.trim();
    const previous = retry.current.debt;
    const sameAttempt = previous?.cents === cents && previous?.reference === ref && previous?.file === proofFile;
    if (!cents || cents > 10_000_000 || (cents > reportableCents && !sameAttempt) ||
      !/^[a-z0-9 -]{4,80}$/i.test(ref) || ref.replace(/[ -]/g,"").length < 4 || !proofFile ||
      !validTypes.has(proofFile.type) || proofFile.size > 2 * 1024 * 1024) {
      setFeedback({scope:"debt", text:"Verifica el importe, la referencia y el comprobante JPG, PNG o WebP (máximo 2 MB).", error:true});
      return;
    }
    if (!wallet.platformBankDetails?.trim()) return;
    const key = sameAttempt && previous ? previous.key : createIdempotencyKey("debt");
    retry.current.debt = {cents, reference:ref, file:proofFile, key};
    setPendingDebtRetry(true);
    void submit("debt", async () => {
      await trpcMutate("wallet.reportDebtPayment", {amountCents:cents,idempotencyKey:key,reference:ref,proof:await fileData(proofFile)});
      delete retry.current.debt;
      setPendingDebtRetry(false);
      setDeposit("");
      setReference("");
      setProofFile(null);
      setFileKey(key => key + 1);
    }, "Comprobante enviado. La deuda baja cuando RAPIDY confirme el pago.");
  }

  async function openProof(id: string) {
    const version = ++proofVersion.current;
    if (shownProof?.id === id) {setShownProof(null); return;}
    setShownProof({id});
    try {
      const item = await trpcCall<{proof:string}|null>("wallet.getProof", {id});
      if (!item?.proof || !safeProof.test(item.proof)) throw new Error("No se encontró un comprobante de imagen.");
      if (version === proofVersion.current) setShownProof({id, src:item.proof});
    } catch (error) {
      if (version === proofVersion.current) setShownProof({id, error:errorText(error,"No se pudo mostrar el comprobante.")});
    }
  }

  return <>
    <section aria-labelledby="wallet-balances" className={panel}>
      <h2 id="wallet-balances" className="flex items-center gap-2 font-bold"><Wallet size={18} aria-hidden /> Saldo de retiros</h2>
      <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[["Disponible",wallet.availableCents],["En revisión",wallet.reservedCents],["Pagado",wallet.paidCents]].map(([label,value]) => (
          <div className="min-w-0 rounded-xl bg-zinc-100 px-2.5 py-2 dark:bg-white/5" key={label}>
            <dt className="text-xs font-medium">{label}</dt><dd className="break-words font-extrabold">{money(Number(value))}</dd>
          </div>
        ))}
      </dl>
      {wallet.withdrawalFrozen && <p className="mt-3 text-sm font-semibold text-amber-700 dark:text-amber-400">Los retiros están en pausa hasta resolver el saldo pendiente por efectivo.</p>}
    </section>

    <section aria-labelledby="wallet-bank" className={panel}>
      <h2 id="wallet-bank" className="flex items-center gap-2 font-bold"><Landmark size={18} aria-hidden /> Cuenta para recibir retiros</h2>
      {wallet.bankAccount ? <p className="mt-1 text-sm break-words">{wallet.bankAccount.bank} · ••••{wallet.bankAccount.accountNumber.slice(-4)}</p> : <p className="mt-1 text-sm">Agrega una cuenta bancaria de Ecuador para solicitar retiros.</p>}
      {!accountOpen && <button type="button" className={action + " mt-3"} onClick={() => {
        setAccount(wallet.bankAccount ? {...wallet.bankAccount} : {bank:"",accountType:"savings",accountNumber:"",holderName:""});
        setAccountOpen(true);
      }}>{wallet.bankAccount ? "Editar cuenta" : "Agregar cuenta"}</button>}
      {accountOpen && <form onSubmit={saveAccount} className="mt-3 space-y-2">
        <label className="block text-sm">Banco o cooperativa<input className={field} list="wallet-ecuador-banks" maxLength={100} required value={account.bank} onChange={e => setAccount({...account,bank:e.target.value})} placeholder="Selecciona o escribe el nombre" /></label>
        <datalist id="wallet-ecuador-banks">{banks.map(bank => <option key={bank} value={bank} />)}</datalist>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-sm">Tipo de cuenta<select className={field} value={account.accountType} onChange={e => setAccount({...account,accountType:e.target.value as AccountType})}><option value="savings">Ahorros</option><option value="checking">Corriente</option></select></label>
          <label className="block text-sm">Número de cuenta<input className={field} inputMode="numeric" autoComplete="off" maxLength={24} required value={account.accountNumber} onChange={e => setAccount({...account,accountNumber:e.target.value})} /></label>
        </div>
        <label className="block text-sm">Titular<input className={field} maxLength={120} required value={account.holderName} onChange={e => setAccount({...account,holderName:e.target.value})} /></label>
        <div className="flex flex-wrap items-center gap-3"><button className={action} disabled={!!busy}>Guardar cuenta</button><button type="button" className="min-h-11 px-2 text-sm underline" disabled={busy === "account"} onClick={() => {setAccountOpen(false);setAccount({bank:"",accountType:"savings",accountNumber:"",holderName:""});}}>Cancelar</button></div>
      </form>}
      <div className="mt-2">{message("account")}</div>
    </section>

    <section aria-labelledby="wallet-withdrawal" className={panel}>
      <h2 id="wallet-withdrawal" className="font-bold">Solicitar retiro</h2>
      <p className="mt-1 text-sm">RAPIDY revisa tu solicitud y registra el comprobante cuando te paga.</p>
      {wallet.availableCents <= 0 && <p className="mt-1 text-sm">No tienes saldo disponible para retirar.</p>}
      <form onSubmit={requestWithdrawal} className="mt-3 space-y-2">
        <label className="block text-sm">Importe del retiro (USD)<input className={field} value={withdrawal} onChange={e => setWithdrawal(e.target.value)} inputMode="decimal" placeholder="0,00" maxLength={11} required /></label>
        {message("withdrawal")}
        <button className={action} disabled={!!busy || !wallet.bankAccount || wallet.withdrawalFrozen || wallet.availableCents <= 0}>{busy === "withdrawal" ? "Enviando…" : "Solicitar retiro"}</button>
      </form>
    </section>

    <section aria-labelledby="wallet-debt" className={panel}>
      <h2 id="wallet-debt" className="flex items-center gap-2 font-bold"><Banknote size={18} aria-hidden /> Por pagar a RAPIDY (efectivo)</h2>
      <p className="mt-1 text-xl font-extrabold">{money(wallet.debtCents)}</p>
      {wallet.pendingDebtCents > 0 && <p className="mt-1 text-sm">{money(wallet.pendingDebtCents)} en comprobantes pendientes de revisión. No vuelvas a transferir ese monto.</p>}
      {wallet.debtDueAt && wallet.debtCents > 0 && <p className="mt-1 text-sm">Vencimiento: {formatDate(wallet.debtDueAt)} (Ecuador continental)</p>}
      {wallet.ordersBlocked && <p className="mt-2 text-sm font-semibold text-red-700 dark:text-red-400">Tienes pedidos nuevos bloqueados por deuda vencida. Puedes terminar entregas en curso y reportar el pago.</p>}
      {(reportableCents > 0 || pendingDebtRetry) && (wallet.platformBankDetails?.trim()
        ? <details className="mt-3 rounded-xl bg-zinc-100 p-3 dark:bg-white/5">
          <summary className="min-h-11 cursor-pointer font-bold">Pagar ahora</summary>
          <p className="mt-2 text-sm">Haz la transferencia fuera de la app y luego adjunta el comprobante para revisión.</p>
          <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-white p-3 text-sm dark:bg-zinc-900">{wallet.platformBankDetails}</p>
          <form onSubmit={reportDeposit} className="mt-3 space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-sm">Importe transferido (USD)<input className={field} value={deposit} onChange={e=>setDeposit(e.target.value)} inputMode="decimal" maxLength={11} required /></label>
              <label className="block text-sm">Referencia bancaria<input className={field} value={reference} onChange={e=>setReference(e.target.value)} maxLength={80} required /></label>
            </div>
            <label className="block text-sm">Imagen del comprobante (máximo 2 MB)<input key={fileKey} className={field} type="file" accept="image/jpeg,image/png,image/webp" required onChange={e=> {
              const file = e.target.files?.[0] ?? null;
              if (file && (!validTypes.has(file.type) || file.size > 2 * 1024 * 1024)) {
                e.target.value = "";
                setProofFile(null);
                setFeedback({scope:"debt", text:"Elige una imagen JPG, PNG o WebP que no supere 2 MB.", error:true});
              } else {setProofFile(file);setFeedback(null);}
            }} /></label>

            <button className={action} disabled={!!busy}>{busy === "debt" ? "Enviando…" : "Enviar comprobante"}</button>
          </form>
        </details>
        : <p className="mt-2 text-sm">RAPIDY todavía no ha publicado sus datos bancarios. No hagas una transferencia hasta que estén disponibles aquí.</p>)}
      <div className="mt-2">{message("debt")}</div>
    </section>

    <section aria-labelledby="wallet-history" className={panel}>
      <h2 id="wallet-history" className="flex items-center gap-2 font-bold"><Receipt size={18} aria-hidden /> Historial de solicitudes</h2>
      {!wallet.requests.length ? <p className="mt-2 text-sm">Todavía no tienes solicitudes.</p> : <ul className="mt-2 divide-y divide-zinc-200 dark:divide-white/10">
        {wallet.requests.map(item => <li className="py-3" key={item.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <span className="font-semibold">{item.kind === "withdrawal" ? "Retiro" : "Pago de deuda"} #{item.id.slice(0,8)}</span><strong>{money(item.amountCents)}</strong>
          </div>
          <p className="mt-1 text-xs">{statusLabel[item.status]} · {formatDate(item.createdAt)}{item.resolvedAt ? ` · Resuelto: ${formatDate(item.resolvedAt)}` : ""}</p>
          {item.reference && <p className="mt-1 break-words text-xs">Referencia: {item.reference}</p>}
          {item.reason && <p className="mt-1 break-words text-sm">Motivo: {item.reason}</p>}
          {item.hasProof && <button type="button" className="min-h-11 text-sm underline" aria-expanded={shownProof?.id === item.id} onClick={() => void openProof(item.id)}>{shownProof?.id === item.id ? "Ocultar comprobante" : "Ver comprobante"}</button>}
          {shownProof?.id === item.id && (shownProof.src
            ? <img className="max-h-80 max-w-full rounded-lg object-contain" src={shownProof.src} alt={`Comprobante de solicitud #${item.id.slice(0,8)}`} />
            : <p role={shownProof.error ? "alert":"status"} className="text-sm">{shownProof.error ?? "Cargando comprobante…"}</p>)}
        </li>)}
      </ul>}
    </section>
  </>;
}
