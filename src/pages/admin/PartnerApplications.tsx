import { useState } from "react";
import { Link } from "react-router";
import { Bike, Store } from "lucide-react";
import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/providers/trpc";

const filters = [["pending", "Pendientes"], ["approved", "Aprobadas"], ["rejected", "Rechazadas"]] as const;
const button = "inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-semibold disabled:opacity-50 dark:border-white/20";

export default function PartnerApplications() {
  const [state, setState] = useState<(typeof filters)[number][0]>("pending");
  const [page, setPage] = useState(0);
  const [target, setTarget] = useState<{ id: string; decision: "approve" | "reject" } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const query = trpc.partner.list.useQuery({ state, page });
  const review = trpc.partner.review.useMutation();

  async function commit() {
    if (!target) return;
    const { id, decision } = target;
    if (decision === "approve" && !confirmed) return;
    setNotice("");
    try {
      await review.mutateAsync(decision === "approve" ? { id, decision, contactConfirmed: true } : { id, decision });
      setTarget(null);
      setConfirmed(false);
      setNotice(decision === "approve" ? "Solicitud aprobada. Se habilitó el acceso." : "Solicitud rechazada. No se creó una cuenta.");
      await query.refetch();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo completar la revisión.");
    }
  }

  return <AdminLayout>
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-7">
      <header>
        <p className="text-xs font-bold uppercase tracking-widest text-orange-800 dark:text-orange-300">Altas de socios</p>
        <h1 className="mt-1 text-2xl font-black sm:text-3xl">Solicitudes</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">Confirma que la persona controla el contacto antes de aprobar. En repartidores, verifica además los requisitos de conducción aplicables.</p>
      </header>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar solicitudes">
        {filters.map(([value, label]) => <button type="button" key={value} aria-pressed={state === value}
          className={button + (state === value ? " border-orange-600 bg-orange-100 text-orange-950" : "")}
          onClick={() => { setTarget(null); setNotice(""); setPage(0); setState(value); }}>{label}</button>)}
      </div>
      {notice && <p role="status" className="rounded-lg border bg-white p-3 text-sm dark:border-white/15 dark:bg-zinc-900">{notice}</p>}
      {query.isPending && <p role="status" className="text-sm">Cargando solicitudes…</p>}
      {query.isError && <button className={button} onClick={() => void query.refetch()}>No se pudieron cargar. Reintentar</button>}
      {query.data?.rows.length === 0 && <p className="rounded-xl border p-4 text-sm dark:border-white/20">No hay solicitudes en esta categoría.</p>}
      <div className="grid gap-3 xl:grid-cols-2">
        {query.data?.rows.map(row => {
          const merchant = row.kind === "merchant";
          const Icon = merchant ? Store : Bike;
          return <article key={row.id} className="min-w-0 space-y-3 rounded-xl border bg-white p-4 dark:border-white/15 dark:bg-zinc-900">
            <header className="flex items-start gap-2">
              <Icon className="mt-1 shrink-0 text-orange-700 dark:text-orange-300" size={20} />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">{merchant ? "Negocio" : "Repartidor"} · {new Date(row.createdAt).toLocaleDateString("es-EC", { timeZone: "America/Guayaquil" })}</p>
                <h2 className="break-words font-black">{row.businessName ?? row.name}</h2>
              </div>
            </header>
            <dl className="grid gap-2 text-sm min-[360px]:grid-cols-2">
              {merchant && <div><dt className="text-xs text-zinc-500">Responsable</dt><dd className="break-words">{row.name}</dd></div>}
              <div><dt className="text-xs text-zinc-500">Zona</dt><dd className="break-words">{row.zone}</dd></div>
              <div><dt className="text-xs text-zinc-500">WhatsApp</dt><dd>+{row.phone}</dd></div>
              {row.email && <div><dt className="text-xs text-zinc-500">Correo</dt><dd className="break-all">{row.email}</dd></div>}
              {row.category && <div><dt className="text-xs text-zinc-500">Categoría</dt><dd>{row.category}</dd></div>}
              {row.address && <div><dt className="text-xs text-zinc-500">Dirección</dt><dd className="break-words">{row.address}</dd></div>}
              {row.vehicle && <div><dt className="text-xs text-zinc-500">Vehículo</dt><dd>{row.vehicle} {row.plate && <>· {row.plate}</>}</dd></div>}
            </dl>
            {state === "pending" && target?.id !== row.id && <div className="flex flex-wrap gap-2">
              <button className={button} onClick={() => { setTarget({ id: row.id, decision: "approve" }); setConfirmed(false); setNotice(""); }}>Revisar y aprobar</button>
              <button className={button} onClick={() => { setTarget({ id: row.id, decision: "reject" }); setConfirmed(false); setNotice(""); }}>Rechazar</button>
            </div>}
            {target?.id === row.id && <div className="space-y-2 rounded-lg border p-3 text-sm dark:border-white/15">
              {target.decision === "approve" ? <>
                <p>{merchant ? "El negocio podrá entrar al panel, pero queda cerrado y pendiente de publicación." : "El repartidor podrá entrar y quedará inicialmente desconectado."}</p>
                <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} className="mt-1 h-4 w-4 accent-orange-600" />
                  <span>{merchant ? "Confirmé que el responsable controla el WhatsApp y el correo." : "Verifiqué el WhatsApp y los requisitos del repartidor."}</span></label>
              </> : <p>¿Rechazar esta solicitud? No se habilitará ninguna cuenta.</p>}
              <div className="flex flex-wrap gap-2">
                <button className={button + " bg-[#FF790F] text-stone-950"} onClick={() => void commit()} disabled={review.isPending || (target.decision === "approve" && !confirmed)}>
                  {target.decision === "approve" ? "Confirmar aprobación" : "Confirmar rechazo"}
                </button>
                <button className={button} disabled={review.isPending} onClick={() => setTarget(null)}>Cancelar</button>
              </div>
            </div>}
            {state === "approved" && <Link className="inline-flex min-h-9 items-center text-sm font-semibold underline" to={merchant ? "/admin/commerces" : "/admin/drivers"}>
              {merchant ? "Ver comercios" : "Ver repartidores"}
            </Link>}
          </article>;
        })}
      </div>
      {(page > 0 || query.data?.more) && <div className="flex gap-2">
        <button className={button} disabled={!page} onClick={() => setPage(page - 1)}>Anterior</button>
        <button className={button} disabled={!query.data?.more} onClick={() => setPage(page + 1)}>Siguiente</button>
      </div>}
    </div>
  </AdminLayout>;
}
