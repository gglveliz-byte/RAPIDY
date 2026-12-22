import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/router";
import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Banknote, Wallet as WalletIcon } from "lucide-react";
import { toast } from "sonner";
import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/providers/trpc";

const money = (cents: number) => new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(cents / 100);
const localDate = (value: Date | string) => new Date(value).toLocaleString("es-EC", { dateStyle: "short", timeStyle: "short", timeZone: "America/Guayaquil" });
const field = "w-full rounded-lg border bg-background px-3 py-2 text-base";
const button = "min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold";
const proofTypes = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 2 * 1024 * 1024;
type WalletRequest = inferRouterOutputs<AppRouter>["wallet"]["adminList"]["requests"][number];

function CollectionRules({ initial }: { initial: Record<string, string | null> }) {
  const [daily, setDaily] = useState(initial.wallet_debt_daily === "true");
  const [threshold, setThreshold] = useState((Number(initial.wallet_debt_threshold_cents ?? 0) / 100).toFixed(2));
  const [grace, setGrace] = useState(initial.wallet_debt_grace_hours ?? "24");
  const [bank, setBank] = useState(initial.wallet_debt_bank_details ?? "");
  const save = trpc.admin.updateSettingsBulk.useMutation();
  const utils = trpc.useUtils();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    const decimal = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(threshold.trim());
    const hours = Number(grace);
    if (!decimal || !grace.trim() || !Number.isInteger(hours) || hours < 0 || hours > 168) {
      toast.error("Ingresa el umbral en dólares y un plazo de 0 a 168 horas.");
      return;
    }
    const cents = Number(decimal[1]) * 100 + Number((decimal[2] ?? "").padEnd(2, "0"));
    if (cents > 10_000_000) {
      toast.error("El umbral máximo es $100.000,00.");
      return;
    }
    if ((daily || cents > 0) && !bank.trim()) {
      toast.error("Configura la cuenta receptora antes de aplicar un vencimiento.");
      return;
    }
    try {
      await save.mutateAsync({ settings: [
        { key: "wallet_debt_daily", value: String(daily) },
        { key: "wallet_debt_threshold_cents", value: String(cents) },
        { key: "wallet_debt_grace_hours", value: String(hours) },
        { key: "wallet_debt_bank_details", value: bank.trim() },
      ] });
      await utils.admin.settings.invalidate();
      toast.success("Reglas de cobranza guardadas.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "No se pudieron guardar las reglas."); }
  };
  return <form className="space-y-3 rounded-xl border p-4" onSubmit={submit}>
    <h2 className="font-bold">Reglas de cobranza</h2>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={daily} onChange={e => setDaily(e.target.checked)} /> Corte diario a medianoche de Ecuador continental</label>
    <div className="grid grid-cols-2 gap-3">
      <label className="text-sm">Umbral de deuda (USD)<input className={field} inputMode="decimal" required value={threshold} onChange={e => setThreshold(e.target.value)} /><span className="text-xs text-muted-foreground">0 lo desactiva.</span></label>
      <label className="text-sm">Plazo de pago (horas)<input className={field} type="number" required min={0} max={168} step={1} value={grace} onChange={e => setGrace(e.target.value)} /></label>
    </div>
    <label className="block text-sm">Cuenta RAPIDY para cobrar deuda<textarea className={field} rows={3} maxLength={1200} value={bank} placeholder="Entidad, cuenta y titular" onChange={e => setBank(e.target.value)} /></label>
    <p className="text-xs text-muted-foreground">No es la cuenta de transferencias del cliente. Una deuda vencida impide nuevas asignaciones, no finalizar entregas ni reportar depósitos.</p>
    <button className={button} disabled={save.isPending}>{save.isPending ? "Guardando…" : "Guardar reglas"}</button>
  </form>;
}

function RequestDetails({ request, done }: {
  request: WalletRequest;
  done: () => void;
}) {
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState<string>();
  const [confirmedPayment, setConfirmedPayment] = useState(false);
  const [reason, setReason] = useState("");
  const [action, setAction] = useState<"confirm" | "reject">("confirm");
  const fileGeneration = useRef(0);
  const [visible, setVisible] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const [error, setError] = useState("");
  const attachment = trpc.wallet.getProof.useQuery({ id: request.id, as: "admin" }, { enabled: visible && request.hasProof, gcTime: 0 });
  const resolve = trpc.wallet.resolve.useMutation();
  const claim = trpc.wallet.claimWithdrawal.useMutation();
  const utils = trpc.useUtils();
  const isWithdrawal = request.kind === "withdrawal";
  const canConfirm = !isWithdrawal || request.claim === "mine";
  const activeAction = canConfirm ? action : "reject";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (resolve.isPending) return;
    setError("");
    if (activeAction === "reject" && reason.trim().length < 3) return setError("Escribe el motivo del rechazo.");
    if (activeAction === "confirm" && isWithdrawal && (!proof || !reference.trim() || !confirmedPayment)) {
      return setError("Registra un pago ya realizado con referencia y comprobante.");
    }
    if (activeAction === "confirm" && !isWithdrawal && (!confirmedPayment || !attachment.data?.proof)) {
      return setError("Abre el comprobante y confirma el abono en tu cuenta antes de registrarlo.");
    }
    try {
      await resolve.mutateAsync({
        id: request.id, action: activeAction,
        ...(activeAction === "reject" ? { reason: reason.trim() } : isWithdrawal ? { reference: reference.trim(), proof } : {}),
      });
      await utils.wallet.adminList.invalidate();
      toast.success(activeAction === "confirm" ? "Pago registrado." : "Solicitud rechazada.");
      done();
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo procesar la solicitud."); }
  };

  const changeClaim = async (claimAction: "claim" | "release") => {
    if (claim.isPending) return;
    setError("");
    try {
      await claim.mutateAsync({ id: request.id, action: claimAction });
      await utils.wallet.adminList.invalidate();
      setConfirmedPayment(false);
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo actualizar la solicitud."); }
  };

  return <section className="space-y-3 rounded-xl border border-primary/40 p-4" aria-label="Detalle de solicitud">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-bold">{isWithdrawal ? "Retiro" : "Abono a RAPIDY"} · {money(request.amountCents)}</h2>
      <button className={button} type="button" onClick={done}>Cerrar detalle</button>
    </header>
    <p className="text-sm">{request.driverName || `Repartidor #${request.driverId}`}</p>
    {isWithdrawal && request.status === "pending" && request.claim === "unclaimed" && <div className="space-y-2 text-sm">
      <p>Toma el retiro antes de transferir. Mientras esté a tu cargo, otro administrador no puede registrar el pago.</p>
      <button type="button" className={button} disabled={claim.isPending} onClick={() => void changeClaim("claim")}>Tomar retiro</button>
    </div>}
    {isWithdrawal && request.status === "pending" && request.claim === "other" && <p className="text-sm">Otro administrador está procesando este retiro.</p>}
    {isWithdrawal && request.status === "pending" && request.claim === "mine" && <button type="button" className={button}
      disabled={claim.isPending || resolve.isPending} onClick={() => void changeClaim("release")}>Liberar retiro (no transferí)</button>}
    {isWithdrawal && request.bankAccount && request.status === "pending" && <dl className="space-y-1 rounded-lg bg-muted p-3 text-sm">
      <div><dt className="inline font-semibold">Banco: </dt><dd className="inline">{request.bankAccount.bank}</dd></div>
      <div><dt className="inline font-semibold">Cuenta: </dt><dd className="inline">{request.bankAccount.accountNumber} ({request.bankAccount.accountType === "savings" ? "ahorros" : "corriente"})</dd></div>
      <div><dt className="inline font-semibold">Titular: </dt><dd className="inline">{request.bankAccount.holderName}</dd></div>
    </dl>}
    {request.reference && <p className="break-all text-sm">Referencia: {request.reference}</p>}
    {request.reason && <p className="break-words text-sm">Motivo: {request.reason}</p>}
    {request.hasProof && <div>
      <button className={button} onClick={() => setVisible(p => !p)} type="button">{visible ? "Ocultar comprobante" : "Ver comprobante"}</button>
      {visible && attachment.isPending && <p>Cargando…</p>}
      {visible && attachment.isError && <button type="button" className={button} onClick={() => void attachment.refetch()}>Reintentar comprobante</button>}
      {visible && attachment.data?.proof && /^data:image\/(jpeg|png|webp);base64,/.test(attachment.data.proof) &&
        <img src={attachment.data.proof} className="mt-2 max-h-72 rounded-lg object-contain" alt="Comprobante bancario de la solicitud" />}
    </div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {request.status === "pending" && (!isWithdrawal || request.claim !== "other") && <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm">Acción<select className={field} value={activeAction} onChange={e => { setAction(e.target.value as typeof action); setConfirmedPayment(false); setError(""); }}>
        <option value="confirm" disabled={!canConfirm}>Registrar pago</option><option value="reject">Rechazar solicitud</option>
      </select></label>
      {activeAction === "reject" ? <label className="block text-sm">Motivo<textarea className={field} required minLength={3} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} /></label> : <>
        {isWithdrawal && <>
          <label className="block text-sm">Referencia bancaria<input className={field} required maxLength={80} value={reference} onChange={e => setReference(e.target.value)} /></label>
          <label className="block text-sm">Subir comprobante (máx. 2 MB)<input className={field} required type="file" accept={proofTypes.join(",")} onChange={e => {
            const current = ++fileGeneration.current;
            setProof(undefined); setError(""); setLoadingFile(false);
            const f = e.target.files?.[0];
            if (!f) return;
            if (!proofTypes.includes(f.type) || f.size > MAX_BYTES) { e.target.value = ""; setError("Usa una imagen JPG, PNG o WebP de hasta 2 MB."); return; }
            const reader = new FileReader(); setLoadingFile(true);
            reader.onload = () => { if (current === fileGeneration.current) { setProof(String(reader.result)); setLoadingFile(false); } };
            reader.onerror = () => { if (current === fileGeneration.current) { setError("No se pudo leer el archivo."); setLoadingFile(false); } };
            reader.readAsDataURL(f);
          }} /></label>
        </>}
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmedPayment} onChange={e => setConfirmedPayment(e.target.checked)} />
          {isWithdrawal ? "Ya hice la transferencia fuera de RAPIDY y el comprobante corresponde al monto mostrado." : "Verifiqué en el banco que el depósito fue acreditado por este monto."}
        </label>
      </>}
      <button className={button} disabled={resolve.isPending || loadingFile}>{resolve.isPending ? "Registrando…" : activeAction === "confirm" ? "Confirmar registro" : "Confirmar rechazo"}</button>
    </form>}
  </section>;
}

const statusLabel = { pending: "Pendiente", confirmed: "Registrado", rejected: "Rechazado" };
export default function AdminWallet() {
  const [status, setStatus] = useState<"pending" | "confirmed" | "rejected">("pending");
  const [selected, select] = useState<WalletRequest["id"]>();
  const q = trpc.wallet.adminList.useQuery({ status, limit: 50 }, { gcTime: 0 });
  const settings = trpc.admin.settings.useQuery(undefined, { gcTime: 0 });
  const chosen = q.data?.requests.find(r => r.id === selected);
  return <AdminLayout><main className="mx-auto max-w-5xl space-y-4 p-4">
    <Link className="text-sm underline" to="/admin/settings">Volver a configuración</Link>
    <h1 className="flex items-center gap-2 text-xl font-bold"><WalletIcon size={22} /> Billetera de repartidores</h1>
    <p className="text-sm text-muted-foreground">Retiros a favor del repartidor y depósitos por deuda en efectivo. RAPIDY registra; no ejecuta transferencias.</p>
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">Filtrar por estado</legend>
      {(["pending", "confirmed", "rejected"] as const).map(s => <button type="button" className={button + (s === status ? " bg-muted" : "")} aria-pressed={s === status} onClick={() => { setStatus(s); select(undefined); }} key={s}>{statusLabel[s]}</button>)}
    </fieldset>
    {q.isPending && <p>Cargando solicitudes…</p>}
    {q.isError && <p role="alert">{q.error.message} <button className={button} onClick={() => void q.refetch()}>Reintentar</button></p>}
    {q.data && !q.data.enabled && <p className="rounded-lg border p-3 text-sm">La billetera todavía no está activa. No se crearán movimientos nuevos desde este panel.</p>}
    {q.data?.enabled && !q.data.requests.length && <p>No hay solicitudes en este estado.</p>}
    {!!q.data?.requests.length && <ul className="grid gap-2 sm:grid-cols-2">{q.data.requests.map(r => <li key={r.id}>
      <button className="flex w-full items-start gap-3 rounded-xl border p-3 text-left" type="button" onClick={() => select(r.id)}>
        <Banknote className="shrink-0" size={20} /><span className="min-w-0 flex-1">
          <strong className="block">{r.kind === "withdrawal" ? "Retiro" : "Depósito por deuda"} · {money(r.amountCents)}</strong>
          <span className="block truncate text-sm text-muted-foreground">{r.driverName || `Repartidor #${r.driverId}`} · {localDate(r.createdAt)}</span>
        </span>
      </button>
    </li>)}</ul>}
    {chosen && <RequestDetails key={chosen.id} request={chosen} done={() => select(undefined)} />}
    {settings.isError && <p role="alert">No se pudieron cargar las reglas. <button className={button} onClick={() => void settings.refetch()}>Reintentar</button></p>}
    {settings.data && <CollectionRules initial={Object.fromEntries(settings.data.map(row => [row.key, row.value]))} />}
  </main></AdminLayout>;
}
