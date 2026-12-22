import { useState } from "react";
import { FileText, RefreshCw, Scale, UserMinus } from "lucide-react";
import { toast } from "sonner";
import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/providers/trpc";

type LegalKind = "claim" | "regret";
type LegalStatus = "pending" | "in_review" | "resolved" | "rejected";
type DeletionStatus = "pending" | "processed" | "rejected";

interface LegalRow {
  id: number;
  ticketId: string;
  kind: string;
  fullName: string;
  idNumberLast4: string;
  phone: string;
  email: string | null;
  orderReference: string | null;
  incidentType: string | null;
  reason: string | null;
  details: string;
  status: string;
  adminReply: string | null;
  resolvedAt: Date | string | null;
  createdAt: Date | string;
}

interface DeletionRow {
  id: number;
  ticketId: string;
  phone: string;
  fullName: string;
  role: string;
  reason: string | null;
  status: string;
  adminNote: string | null;
  createdAt: Date | string;
  processedAt: Date | string | null;
}

const statusLabels: Record<string, string> = {
  pending: "Pendiente",
  in_review: "En revisión",
  resolved: "Resuelta",
  rejected: "Rechazada",
  processed: "Procesada",
};
const kindLabels: Record<string, string> = { claim: "Reclamo", regret: "Arrepentimiento" };
const roleLabels: Record<string, string> = { customer: "Cliente", driver: "Repartidor", merchant: "Comercio" };

function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("es-EC", {
    timeZone: "America/Guayaquil",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

const panel = "rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#16161B]";
const muted = "text-xs text-zinc-500 dark:text-zinc-400";
const primary = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#FF6A00] px-4 text-xs font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-bold text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10";
const field = "w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs text-zinc-900 outline-none focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20 dark:border-white/15 dark:bg-[#111115] dark:text-zinc-100";
const badge = "inline-flex items-center rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300";

function LegalRequestCard({ item }: { item: LegalRow }) {
  const utils = trpc.useUtils();
  const [revealId, setRevealId] = useState(false);
  const [reply, setReply] = useState(item.adminReply ?? "");
  const detail = trpc.legal.detail.useQuery({ id: item.id }, { enabled: revealId, retry: false });
  const update = trpc.legal.update.useMutation({
    onSuccess: () => {
      toast.success("Solicitud actualizada.");
      void utils.legal.queue.invalidate();
    },
    onError: (error) => toast.error(error.message || "No se pudo actualizar la solicitud."),
  });
  const closed = item.status === "resolved" || item.status === "rejected";

  const act = (status: "in_review" | "resolved" | "rejected") => {
    if (status !== "in_review" && reply.trim().length < 3) {
      toast.error("Escribe una respuesta antes de cerrar la solicitud.");
      return;
    }
    update.mutate({ id: item.id, status, reply: status === "in_review" ? undefined : reply.trim() });
  };

  return (
    <article className={panel + " space-y-2 break-words"}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={badge}>{kindLabels[item.kind] ?? item.kind}</span>
        <span className={badge}>{statusLabels[item.status] ?? item.status}</span>
        <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">{item.ticketId}</span>
      </div>
      <p className={muted}>Creada {formatDate(item.createdAt)}{item.resolvedAt ? ` · Cerrada ${formatDate(item.resolvedAt)}` : ""}</p>
      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{item.fullName}</p>
      <p className="text-xs text-zinc-700 dark:text-zinc-300">
        Teléfono: {item.phone}{item.email ? ` · Correo: ${item.email}` : ""}
      </p>
      <p className="text-xs text-zinc-700 dark:text-zinc-300">
        Cédula/RUC: {revealId && detail.data ? detail.data.idNumber : `••••••••${item.idNumberLast4}`}
        <button type="button" className="ml-2 underline" onClick={() => setRevealId((value) => !value)}>
          {revealId ? "Ocultar" : "Ver identificación"}
        </button>
      </p>
      {detail.isError && <p role="alert" className="text-xs text-red-600">No se pudo leer la identificación.</p>}
      {item.orderReference && <p className="text-xs text-zinc-700 dark:text-zinc-300">Pedido/comercio: {item.orderReference}</p>}
      {item.incidentType && <p className="text-xs text-zinc-700 dark:text-zinc-300">Tipo: {item.incidentType}</p>}
      {item.reason && <p className="text-xs text-zinc-700 dark:text-zinc-300">Motivo: {item.reason}</p>}
      <p className="whitespace-pre-wrap text-xs text-zinc-700 dark:text-zinc-200">{item.details}</p>
      {item.adminReply && (
        <p className="whitespace-pre-wrap border-t border-zinc-100 pt-2 text-xs text-zinc-700 dark:border-white/10 dark:text-zinc-200">
          <strong>Respuesta registrada:</strong> {item.adminReply}
        </p>
      )}
      {!closed && (
        <div className="space-y-2 border-t border-zinc-100 pt-3 dark:border-white/10">
          <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
            Respuesta / gestión
            <textarea
              rows={2}
              maxLength={3000}
              value={reply}
              onChange={(event) => setReply(event.target.value)}
              placeholder="Respuesta al ciudadano o nota de gestión…"
              className={field + " mt-1"}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {item.status === "pending" && (
              <button type="button" className={secondary} disabled={update.isPending} onClick={() => act("in_review")}>
                Tomar en revisión
              </button>
            )}
            <button type="button" className={primary} disabled={update.isPending} onClick={() => act("resolved")}>
              Responder y resolver
            </button>
            <button type="button" className={secondary} disabled={update.isPending} onClick={() => act("rejected")}>
              Rechazar
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function DeletionRequestCard({ item }: { item: DeletionRow }) {
  const utils = trpc.useUtils();
  const [note, setNote] = useState(item.adminNote ?? "");
  const resolve = trpc.legal.resolveDeletion.useMutation({
    onSuccess: () => {
      toast.success("Solicitud de baja actualizada.");
      void utils.legal.deletionQueue.invalidate();
    },
    onError: (error) => toast.error(error.message || "No se pudo actualizar la solicitud de baja."),
  });

  const submit = (status: "processed" | "rejected") => {
    if (note.trim().length < 3) {
      toast.error("Escribe una nota de gestión (mínimo 3 caracteres).");
      return;
    }
    resolve.mutate({ id: item.id, status, note: note.trim() });
  };

  return (
    <article className={panel + " space-y-2 break-words"}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={badge}>{statusLabels[item.status] ?? item.status}</span>
        <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">{item.ticketId}</span>
        <span className="text-[11px] text-zinc-500">{roleLabels[item.role] ?? item.role}</span>
      </div>
      <p className={muted}>Solicitada {formatDate(item.createdAt)}{item.processedAt ? ` · Procesada ${formatDate(item.processedAt)}` : ""}</p>
      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{item.fullName}</p>
      <p className="text-xs text-zinc-700 dark:text-zinc-300">Teléfono: {item.phone}</p>
      {item.reason && <p className="whitespace-pre-wrap text-xs text-zinc-700 dark:text-zinc-300">Motivo: {item.reason}</p>}
      {item.adminNote && <p className="whitespace-pre-wrap text-xs text-zinc-700 dark:text-zinc-300"><strong>Nota admin:</strong> {item.adminNote}</p>}
      {item.status === "pending" && (
        <div className="space-y-2 border-t border-zinc-100 pt-3 dark:border-white/10">
          <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
            Nota de verificación / gestión
            <textarea
              rows={2}
              maxLength={2000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Identidad verificada, método de contacto, acción ejecutada…"
              className={field + " mt-1"}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} disabled={resolve.isPending} onClick={() => submit("processed")}>
              Marcar procesada
            </button>
            <button type="button" className={secondary} disabled={resolve.isPending} onClick={() => submit("rejected")}>
              Rechazar
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

export default function AdminLegalRequests() {
  const [tab, setTab] = useState<"legal" | "deletions">("legal");
  const [kind, setKind] = useState<"all" | LegalKind>("all");
  const [legalStatus, setLegalStatus] = useState<"all" | LegalStatus>("pending");
  const [deletionStatus, setDeletionStatus] = useState<"all" | DeletionStatus>("pending");
  const queue = trpc.legal.queue.useQuery({
    kind: kind === "all" ? undefined : kind,
    status: legalStatus === "all" ? undefined : legalStatus,
  });
  const deletions = trpc.legal.deletionQueue.useQuery({
    status: deletionStatus === "all" ? undefined : deletionStatus,
  });

  const refresh = () => {
    if (tab === "legal") void queue.refetch();
    else void deletions.refetch();
  };
  const active = tab === "legal" ? queue : deletions;

  return (
    <AdminLayout>
      <section className="mx-auto max-w-4xl space-y-4 p-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-black tracking-tight text-zinc-900 dark:text-zinc-100">
              <Scale className="h-5 w-5 text-[#FF6A00]" aria-hidden="true" /> Solicitudes legales
            </h1>
            <p className={muted}>Reclamos, desistimientos y solicitudes de eliminación de cuenta con trazabilidad.</p>
          </div>
          <button type="button" className={secondary} onClick={refresh} disabled={active.isFetching}>
            <RefreshCw className={"h-4 w-4 " + (active.isFetching ? "animate-spin" : "")} aria-hidden="true" /> Actualizar
          </button>
        </header>

        <div className="flex flex-wrap gap-2">
          <button type="button" className={tab === "legal" ? primary : secondary} aria-pressed={tab === "legal"} onClick={() => setTab("legal")}>
            <FileText className="h-4 w-4" aria-hidden="true" /> Reclamos y arrepentimiento
          </button>
          <button type="button" className={tab === "deletions" ? primary : secondary} aria-pressed={tab === "deletions"} onClick={() => setTab("deletions")}>
            <UserMinus className="h-4 w-4" aria-hidden="true" /> Eliminación de cuenta
          </button>
        </div>

        {tab === "legal" ? (
          <>
            <div className="flex flex-wrap gap-2">
              <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                Tipo
                <select value={kind} onChange={(event) => setKind(event.target.value as "all" | LegalKind)} className={field + " ml-2 inline-block w-auto"}>
                  <option value="all">Todos</option>
                  <option value="claim">Reclamos</option>
                  <option value="regret">Arrepentimiento</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                Estado
                <select value={legalStatus} onChange={(event) => setLegalStatus(event.target.value as "all" | LegalStatus)} className={field + " ml-2 inline-block w-auto"}>
                  <option value="pending">Pendientes</option>
                  <option value="in_review">En revisión</option>
                  <option value="resolved">Resueltas</option>
                  <option value="rejected">Rechazadas</option>
                  <option value="all">Todas</option>
                </select>
              </label>
            </div>
            {queue.isPending && <p role="status" className={muted}>Cargando solicitudes…</p>}
            {queue.isError && (
              <p role="alert" className="text-xs text-red-600">
                No se pudieron cargar las solicitudes. <button type="button" className="underline" onClick={() => void queue.refetch()}>Reintentar</button>
              </p>
            )}
            {queue.isSuccess && queue.data.length === 0 && <p className={muted}>No hay solicitudes en esta vista.</p>}
            {queue.isSuccess && queue.data.map((item) => <LegalRequestCard key={item.id} item={item} />)}
          </>
        ) : (
          <>
            <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              Estado
              <select value={deletionStatus} onChange={(event) => setDeletionStatus(event.target.value as "all" | DeletionStatus)} className={field + " ml-2 inline-block w-auto"}>
                <option value="pending">Pendientes</option>
                <option value="processed">Procesadas</option>
                <option value="rejected">Rechazadas</option>
                <option value="all">Todas</option>
              </select>
            </label>
            {deletions.isPending && <p role="status" className={muted}>Cargando solicitudes de baja…</p>}
            {deletions.isError && (
              <p role="alert" className="text-xs text-red-600">
                No se pudieron cargar las solicitudes de baja. <button type="button" className="underline" onClick={() => void deletions.refetch()}>Reintentar</button>
              </p>
            )}
            {deletions.isSuccess && deletions.data.length === 0 && <p className={muted}>No hay solicitudes de baja en esta vista.</p>}
            {deletions.isSuccess && deletions.data.map((item) => <DeletionRequestCard key={item.id} item={item} />)}
          </>
        )}
      </section>
    </AdminLayout>
  );
}
