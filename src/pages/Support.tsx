import { useState } from "react";
import { Link } from "react-router";
import { ArrowLeft, Headphones, Mail, MessageCircle } from "lucide-react";
import { trpc } from "@/providers/trpc";
import AdminLayout from "@/components/AdminLayout";

const profile = { customer: "/profile", driver: "/driver/profile", merchant: "/commerce/profile" } as const;
export type SupportRole = keyof typeof profile;
const card = "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-zinc-900";
const field = "w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 dark:border-white/20";
const primary = "min-h-11 rounded-xl bg-brand px-4 py-2.5 font-semibold text-zinc-950 disabled:opacity-50";
const secondary = "min-h-11 rounded-xl border border-zinc-300 px-4 py-2.5 font-semibold text-zinc-700 dark:border-white/20 dark:text-zinc-200 disabled:opacity-50";
const muted = "text-sm text-zinc-600 dark:text-zinc-300";

export function SupportLink({ role }: { role: SupportRole }) {
  return <Link to={profile[role] + "/soporte"} className={card + " my-4 flex items-center gap-2 text-zinc-900 dark:text-zinc-100"}><Headphones size={19} aria-hidden /> Ayuda y soporte</Link>;
}

export default function Support({ role }: { role: SupportRole }) {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState<number>();
  const settings = trpc.settings.getPublic.useQuery();
  const tickets = trpc.support.mine.useQuery({ role }, { refetchInterval: 30_000 });
  const submit = trpc.support.create.useMutation({ onSuccess: (ticket) => {
    setSubject(""); setMessage(""); setSent(ticket.id); void tickets.refetch();
  } });
  const raw = settings.data?.support_phone?.trim() ?? "";
  const international = raw.replace(/[\s()-]/g, "");
  const phone = /^\+?[1-9]\d{7,14}$/.test(international) ? international.replace(/^\+/, "") : "";
  const email = settings.data?.support_email?.trim() ?? "";
  return <main className="mx-auto min-h-dvh max-w-xl space-y-4 bg-zinc-50 p-4 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
    <Link to={profile[role]} className="inline-flex min-h-11 items-center gap-2"><ArrowLeft size={18} aria-hidden /> Volver al perfil</Link>
    <h1 className="text-2xl font-bold">Ayuda y soporte</h1>
    {settings.isError && <p role="alert" className={muted}>No se pudieron cargar los contactos. <button type="button" onClick={() => void settings.refetch()} className="underline">Reintentar</button></p>}
    {(phone || email) && <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {phone && <a className={card + " flex items-center gap-2"} href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={19} aria-hidden /> WhatsApp</a>}
      {/^[^@\s?&#]+@[^@\s?&#]+\.[^@\s?&#]+$/.test(email) && <a className={card + " flex items-center gap-2"} href={`mailto:${encodeURIComponent(email).replace("%40", "@")}`}><Mail size={19} aria-hidden /> Correo</a>}
    </div>}
    <form className={card + " space-y-3"} onSubmit={(e) => {
      e.preventDefault();
      if (submit.isPending || subject.trim().length < 3 || message.trim().length < 10) return;
      setSent(undefined);
      submit.mutate({ role, subject, message });
    }}>
      <h2 className="font-semibold">Escríbenos desde RAPIDY</h2>
      <p className={muted}>No incluyas contraseñas, códigos ni datos bancarios.</p>
      <label className="block space-y-1">Asunto<input className={field} value={subject} onChange={(e) => setSubject(e.target.value)} required minLength={3} maxLength={120} /></label>
      <label className="block space-y-1">Mensaje<textarea className={field} rows={4} value={message} onChange={(e) => setMessage(e.target.value)} required minLength={10} maxLength={2000} /></label>
      <button className={primary} disabled={submit.isPending || subject.trim().length < 3 || message.trim().length < 10}>{submit.isPending ? "Enviando…" : "Enviar solicitud"}</button>
      {submit.error && <p role="alert">{submit.error.message}</p>}
      {sent && <p role="status">Solicitud #{sent} recibida. Aquí podrás ver la respuesta.</p>}
    </form>
    <h2 className="font-semibold">Mis solicitudes</h2>
    {tickets.isPending && <p role="status">Cargando solicitudes…</p>}
    {tickets.isError && <p role="alert">No se pudieron cargar tus solicitudes. <button type="button" onClick={() => void tickets.refetch()} className="underline">Reintentar</button></p>}
    {tickets.isSuccess && !tickets.data.length && <p className={muted}>Aún no tienes solicitudes.</p>}
    {tickets.data?.map((ticket) => <article className={card + " break-words"} key={ticket.id}>
      <p className={muted}>#{ticket.id} · {ticket.resolvedAt ? "Atendida" : "Pendiente"}</p>
      <h3 className="font-semibold">{ticket.subject}</h3>
      <p className="whitespace-pre-wrap">{ticket.message}</p>
      {ticket.reply && <p className="mt-2 whitespace-pre-wrap border-t pt-2"><strong>Respuesta: </strong>{ticket.reply}</p>}
    </article>)}
  </main>;
}

function ResolveTicket({ id, refresh }: { id: number; refresh: () => void }) {
  const [reply, setReply] = useState("");
  const resolve = trpc.support.resolve.useMutation({ onSuccess: refresh });
  return <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); if (!resolve.isPending && reply.trim().length >= 3) resolve.mutate({ id, reply }); }}>
    <label className="block space-y-1">Respuesta<textarea required minLength={3} maxLength={2000} rows={3} value={reply} onChange={(e) => setReply(e.target.value)} className={field} /></label>
    <button className={primary} disabled={resolve.isPending || reply.trim().length < 3}>Responder y cerrar</button>
    {resolve.error && <p role="alert">{resolve.error.message}</p>}
  </form>;
}

export function AdminSupport() {
  const [resolved, setResolved] = useState(false);
  const [before, setBefore] = useState<number>();
  const queue = trpc.support.queue.useQuery({ resolved, before });
  const refresh = () => { void queue.refetch(); };
  const labels = { customer: "Cliente", merchant: "Comercio", driver: "Repartidor" } as const;
  return <AdminLayout><section className="mx-auto max-w-3xl space-y-4 p-4">
    <h1 className="text-2xl font-bold">Solicitudes de soporte</h1>
    <div className="flex flex-wrap gap-3">
      <button type="button" className={resolved ? secondary : primary} aria-pressed={!resolved} onClick={() => { setResolved(false); setBefore(undefined); }}>Pendientes</button>
      <button type="button" className={resolved ? primary : secondary} aria-pressed={resolved} onClick={() => { setResolved(true); setBefore(undefined); }}>Atendidas</button>
      <button type="button" className="min-h-11 underline" onClick={refresh}>Actualizar</button>
    </div>
    {queue.isPending && <p role="status">Cargando solicitudes…</p>}
    {queue.isError && <p role="alert">No se pudieron cargar las solicitudes. <button onClick={refresh} className="underline">Reintentar</button></p>}
    {queue.isSuccess && !queue.data.length && <p className={muted}>No hay solicitudes en esta vista.</p>}
    {queue.data?.slice(0, 50).map((ticket) => <article className={card + " break-words"} key={ticket.id}>
      <p className={muted}>Solicitud #{ticket.id} · {labels[ticket.role]} #{ticket.requesterId}</p>
      <h2 className="font-semibold">{ticket.subject}</h2>
      <p className="whitespace-pre-wrap">{ticket.message}</p>
      {ticket.resolvedAt ? <p className="mt-2 whitespace-pre-wrap border-t pt-2"><strong>Respuesta: </strong>{ticket.reply}</p> : <ResolveTicket id={ticket.id} refresh={refresh} />}
    </article>)}
    {before && <button className="underline" onClick={() => setBefore(undefined)}>Volver a las más recientes</button>}
    {queue.data && queue.data.length > 50 && <button className="underline" onClick={() => setBefore(queue.data[49].id)}>Ver anteriores</button>}
  </section></AdminLayout>;
}
