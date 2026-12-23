import { useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, CheckCircle2, MessageCircle, RefreshCw } from "lucide-react";
import { trpc } from "@/providers/trpc";

const defaultBody = "Hola. Tu saldo vencido de Rapidy es de {{1}}. Fecha de vencimiento: {{2}}. Puedes revisar el detalle y cómo pagar desde tu billetera en Rapidy.";
const keyFor = ({ name, language }: { name: string; language: string }) => JSON.stringify([name, language]);
const languages = [{ value: "es", label: "Español" }, { value: "es_MX", label: "Español (México)" }, { value: "es_ES", label: "Español (España)" }];
const statuses: Record<string, string> = {
  APPROVED: "Aprobada", PENDING: "En revisión", REJECTED: "Rechazada", PAUSED: "Pausada", DISABLED: "Deshabilitada",
};
const noticeStatuses: Record<string, string> = {
  accepted: "Aceptado por proveedor", sent: "Enviado", delivered: "Entregado", read: "Leído", failed: "Fallido",
};
function formatNoticeDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("es-EC", {
    timeZone: "America/Guayaquil", dateStyle: "short", timeStyle: "short",
  }) : "Fecha no disponible";
}
const input = "block min-h-11 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#16161B]";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-zinc-200 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/15";
const primary = `${button} border-transparent bg-emerald-700 text-white hover:bg-emerald-800`;
const card = "min-w-0 space-y-3 rounded-xl border border-zinc-200 p-3.5 dark:border-white/10 sm:p-4";

function Feedback({ error, success }: { error?: boolean | { message: string } | null; success?: string }) {
  const message = typeof error === "object" && error ? error.message : "";
  // Only display explicit, static server guidance; never display provider bodies or URLs.
  const guidance = [
    "Revisa que la clave de NeuroAPI tenga el permiso whatsapp_cloud_api.",
    "La clave incluye varias cuentas de WhatsApp. Usa una clave limitada a la WABA de RAPIDY para crear plantillas aquí.",
    "Verifica primero el webhook entrante firmado de este número de RAPIDY.",
    "NeuroAPI no confirmó la operación. Revisa el estado antes de repetir.",
    "NeuroAPI no confirmó ese remitente como conectado y operativo.",
    "Configura URL pública y secreto webhook para verificar un número nuevo.",
    "Verifica billetera, consentimiento, remitente y plantilla aprobada antes de activar.",
  ];
  const diagnostic = /^(?:NeuroAPI no confirmó la operación\.|Revisa que la clave de NeuroAPI tenga el permiso whatsapp_cloud_api\.) \[(?:scope|numbers|limits|signup|templates) (?:HTTP [1-5][0-9]{2}|red) (?:http|json|schema|network)(?: [A-Za-z0-9_(), ]{1,240})?\]$/.test(message);
  return error ? <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{guidance.includes(message) || diagnostic ? message : "No se pudo completar. Revisa la configuración o inténtalo de nuevo."}</p>
    : success ? <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{success}</p> : null;
}

export default function AdminWhatsAppTemplates() {
  const [mode, setMode] = useState<"coexistence" | "cloud_only" | "selectable">("selectable");
  const [sender, setSender] = useState("");
  const [selection, setSelection] = useState("");
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("es");
  const [body, setBody] = useState(defaultBody);
  const [returned, setReturned] = useState(false);
  const [connectUrlError, setConnectUrlError] = useState(false);
  const [confirmDispatch, setConfirmDispatch] = useState(false);
  const utils = trpc.useUtils();
  const config = trpc.admin.waTemplates.get.useQuery();
  const templates = trpc.admin.waTemplates.list.useQuery(undefined, { enabled: config.data?.configured === true });
  const recent = trpc.admin.waTemplates.recent.useQuery();
  const numbers = trpc.admin.waTemplates.numbers.useQuery(undefined, {
    enabled: !!(config.data?.canConnect || config.data?.configured),
  });
  useEffect(() => {
    const current = new URL(window.location.href);
    if (current.searchParams.get("whatsapp") !== "return") return;
    setReturned(true);
    // The return URL is not proof of a connected or verified number.
    current.searchParams.delete("whatsapp");
    window.history.replaceState(window.history.state, "", current);
  }, []);
  const refresh = () => {
    void utils.admin.waTemplates.get.invalidate();
    void utils.admin.waTemplates.numbers.invalidate();
    void utils.admin.waTemplates.list.invalidate();
  };
  const connect = trpc.admin.waTemplates.connect.useMutation({
    onSuccess: ({ url }) => {
      try {
        const target = new URL(url);
        if (!["https://neurochat.com.ec", "https://www.neurochat.com.ec"].includes(target.origin) ||
          target.pathname !== "/connect/session" || target.username || target.password ||
          !target.searchParams.get("id") || !target.searchParams.get("token")) throw new Error();
        // Backend validates the provider hostname against its explicit allowlist.
        window.location.assign(target.href);
      } catch {
        setConnectUrlError(true);
      }
    },
  });
  const verifySender = trpc.admin.waTemplates.verifySender.useMutation({
    onSuccess: () => { setConfirmDispatch(false); refresh(); },
  });
  const create = trpc.admin.waTemplates.create.useMutation({
    onSuccess: () => { setName(""); void utils.admin.waTemplates.list.invalidate(); },
  });
  const save = trpc.admin.waTemplates.save.useMutation({
    onSuccess: (_, selected) => {
      utils.admin.waTemplates.get.setData(undefined, (current) =>
        current ? { ...current, templateName: selected.name, language: selected.language } : current);
      setSelection("");
      setConfirmDispatch(false);
      void utils.admin.waTemplates.get.invalidate();
    },
  });
  const dispatch = trpc.admin.waTemplates.setSending.useMutation({
    onSuccess: () => { setConfirmDispatch(false); void utils.admin.waTemplates.get.invalidate(); },
  });
  const data = config.data;
  const current = data?.templateName && data.language ? keyFor({ name: data.templateName, language: data.language }) : "";
  const options = templates.data?.templates ?? [];
  const eligible = options.filter((item) => item.eligible);
  const selected = eligible.find((item) => keyFor(item) === (selection || current));
  const activeTemplate = eligible.find((item) => keyFor(item) === current);
  const chosenNumber = (numbers.data?.numbers ?? []).find((item) => item.sender === sender);
  const placeholders = body.match(/{{[^}]*}}/g) ?? [];
  const bodyValid = (placeholders.length === 0 && !/[{}]/.test(body)) ||
    (placeholders.length === 2 && placeholders[0] === "{{1}}" && placeholders[1] === "{{2}}" &&
      !/[{}]/.test(body.replace(/{{[12]}}/g, "")));
  const canCreate = !!data?.webhookVerified && numbers.data?.canCreateTemplates !== false && !numbers.isError && /^[a-z0-9_]{1,128}$/.test(name.trim()) && body.trim().length >= 5 && body.trim().length <= 1024 && bodyValid;
  const canActivate = data?.sendingAllowed && data.webhookVerified && data.optedIn && !!activeTemplate && !templates.isError && !!data.sender;
  const submitTemplate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canCreate && data?.configured && !create.isPending) create.mutate({ name: name.trim(), language, body: body.trim() });
  };

  return (
    <section id="whatsapp" aria-labelledby="whatsapp-collection-title" className="min-w-0 space-y-4 rounded-2xl border border-zinc-100 bg-white p-4 dark:border-white/10 dark:bg-[#1A1A1E] sm:p-5">
      <header className="space-y-1">
        <h2 id="whatsapp-collection-title" className="flex items-center gap-2 text-base font-bold">
          <MessageCircle className="size-5 shrink-0 text-emerald-600" aria-hidden="true" /> WhatsApp: cobranza
        </h2>
        <p className="text-xs text-zinc-600 dark:text-zinc-300">Conecta tu número, presenta plantillas de utilidad y elige la que se usará para avisar a repartidores con deuda vencida. Esto no modifica el OTP.</p>
      </header>
      {config.isPending ? <p role="status" className="text-sm">Cargando configuración de WhatsApp…</p> : config.isError || !data ? (
        <div><Feedback error /><button type="button" className={button} onClick={() => void config.refetch()}>Reintentar configuración</button></div>
      ) : <>
        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">1. Número de WhatsApp</h3>
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${data.sender ? "bg-emerald-100 text-emerald-900" : "bg-zinc-100 text-zinc-700"}`}>
              {data.sender && <CheckCircle2 className="size-3" aria-hidden="true" />}
              {data.sender ? "Número configurado" : "Sin número"}
            </span>
          </div>
          {data.displayNumber && <p className="break-all text-sm">Número actual: <strong>{data.displayNumber}</strong></p>}
          {data.sender && <div className={`space-y-2 rounded-xl p-3 text-xs ${data.webhookVerified ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200" : "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"}`}>
            <p className="font-bold">{data.webhookVerified ? "Webhook entrante verificado" : "Webhook pendiente de verificación"}</p>
            {!data.webhookVerified && <>
              <p>Envía un WhatsApp de prueba desde otro teléfono al número de RAPIDY. Después actualiza este estado para comprobar que recibimos el webhook firmado. Hasta entonces no podrás presentar plantillas ni activar los avisos.</p>
              <button type="button" className={button} disabled={config.isFetching} onClick={() => void config.refetch()}>
                <RefreshCw className="size-4" aria-hidden="true" /> {config.isFetching ? "Comprobando…" : "Comprobar webhook"}
              </button>
            </>}
          </div>}
          {returned && <p role="status" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Volviste de la conexión. Actualiza la lista y verifica tu número antes de usarlo.</p>}
          {data.canConnect ? (
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <label className="space-y-1 text-xs font-semibold">Modo de conexión
                <select className={input} value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
                  <option value="selectable">Elegir durante la conexión</option>
                  <option value="coexistence">Conservar WhatsApp Business en el móvil</option>
                  <option value="cloud_only">Solo API de WhatsApp</option>
                </select>
              </label>
              <button type="button" className={primary} disabled={connect.isPending} onClick={() => { setConnectUrlError(false); connect.mutate({ mode }); }}>
                {connect.isPending ? "Abriendo conexión…" : "Conectar WhatsApp"} <ArrowUpRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          ) : <p className="text-xs">La conexión de números no está disponible. Comprueba que RAPIDY tenga su propia clave de NeuroAPI con permisos de WhatsApp.</p>}
          <Feedback error={connect.error || connectUrlError} />
          {(data.canConnect || data.configured) && <div className="space-y-2 border-t border-zinc-200 pt-3 dark:border-white/10">
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <label className="space-y-1 text-xs font-semibold">Número disponible
                <select className={input} value={sender} onChange={(event) => { setSender(event.target.value); verifySender.reset(); }}>
                  <option value="">Selecciona un número</option>
                  {(numbers.data?.numbers ?? []).map((number) => <option key={number.sender} value={number.sender}>{number.display}</option>)}
                </select>
              </label>
              <button type="button" className={button} disabled={!chosenNumber || verifySender.isPending}
                onClick={() => chosenNumber && verifySender.mutate({ sender: chosenNumber.sender })}>
                {verifySender.isPending ? "Verificando…" : "Verificar y usar"}
              </button>
            </div>
            <button type="button" className={button} disabled={numbers.isFetching} onClick={() => void numbers.refetch()}>
              <RefreshCw className="size-4" aria-hidden="true" />{numbers.isFetching ? "Consultando…" : "Actualizar números"}
            </button>
            {numbers.isSuccess && !numbers.data.numbers.length && <p className="text-xs">No hay números disponibles todavía.</p>}
            <Feedback error={numbers.error || verifySender.error} success={verifySender.isSuccess ? "Número verificado y guardado." : undefined} />
          </div>}
        </div>

        <div className={card}>
          <h3 className="text-sm font-bold">2. Plantillas de utilidad</h3>
          {!data.configured ? <p className="text-xs">Conecta y verifica un número para gestionar sus plantillas.</p> : <>
            <form onSubmit={submitTemplate} className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="space-y-1 text-xs font-semibold">Nombre de la plantilla
                  <input className={input} value={name} maxLength={128} required placeholder="recordatorio_de_mora" onChange={(event) => setName(event.target.value)} />
                </label>
                <label className="space-y-1 text-xs font-semibold">Idioma
                  <select className={input} value={language} onChange={(event) => setLanguage(event.target.value)}>
                    {languages.map(({ value, label }) => <option value={value} key={value}>{label}</option>)}
                  </select>
                </label>
              </div>
              <label className="block space-y-1 text-xs font-semibold">Texto del mensaje
                <textarea className={input} rows={4} value={body} maxLength={1024} required onChange={(event) => setBody(event.target.value)} />
              </label>
              <p className="text-xs text-zinc-500 dark:text-zinc-300">Puedes usar texto fijo o ambas variables en este orden: {"{{1}}"} importe y {"{{2}}"} fecha de vencimiento (hora de Ecuador). Marca el propósito de cobranza sin texto promocional. Para presentar plantillas, usa una clave de NeuroAPI limitada a la cuenta de WhatsApp (WABA) de RAPIDY.</p>
              <div aria-label="Vista previa del mensaje" className="break-words whitespace-pre-wrap rounded-xl bg-emerald-50 p-3 text-sm dark:bg-emerald-950/40">
                <p className="pb-1 text-xs font-semibold">Vista previa · datos de ejemplo</p>
                {body.replaceAll("{{1}}", "$12,50").replaceAll("{{2}}", "30/12/2026")}
              </div>
              {numbers.data?.canCreateTemplates === false && <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">No se puede presentar desde esta clave. Usa una clave limitada a la WABA de RAPIDY.</p>}
              <button type="submit" className={primary} disabled={!canCreate || create.isPending}>
                {create.isPending ? "Presentando…" : "Enviar plantilla a revisión"}
              </button>
              <Feedback error={create.error} success={create.isSuccess ? "Plantilla presentada. Espera su aprobación antes de asignarla." : undefined} />
            </form>
            <div className="space-y-2 border-t border-zinc-200 pt-3 dark:border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold">Catálogo del número</h4>
                <button type="button" className={button} disabled={templates.isFetching} onClick={() => void templates.refetch()}>
                  <RefreshCw className="size-4" aria-hidden="true" />{templates.isFetching ? "Consultando…" : "Actualizar plantillas"}
                </button>
              </div>
              <Feedback error={templates.error} />
              {!templates.isPending && !templates.isError && options.length === 0 && <p className="text-xs">No hay plantillas en el catálogo.</p>}
              {options.length > 0 && <ul className="max-h-52 divide-y overflow-auto rounded-xl border px-3 dark:divide-white/10 dark:border-white/15">
                {options.map((item) => <li className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2 text-xs" key={keyFor(item)}>
                  <span className="break-all font-semibold">{item.name} · {item.language}</span>
                  <span>{statuses[item.status.toUpperCase()] ?? item.status}{item.eligible ? " · Compatible" : ""}</span>
                </li>)}
              </ul>}
            </div>
          </>}
        </div>

        <div className={card}>
          <h3 className="text-sm font-bold">3. Aviso de deuda vencida</h3>
          {current && <p className="break-all text-xs">Plantilla actual: <strong>{data.templateName} ({data.language})</strong></p>}
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <label className="space-y-1 text-xs font-semibold">Plantilla aprobada
              <select className={input} disabled={!eligible.length || save.isPending} value={selected ? keyFor(selected) : ""}
                onChange={(event) => { setSelection(event.target.value); save.reset(); }}>
                <option value="">{eligible.length ? "Selecciona una plantilla" : "Sin plantillas compatibles"}</option>
                {eligible.map((item) => <option key={keyFor(item)} value={keyFor(item)}>{item.name} ({item.language})</option>)}
              </select>
            </label>
            <button type="button" className={button} disabled={!selected || keyFor(selected) === current || save.isPending}
              onClick={() => selected && save.mutate({ name: selected.name, language: selected.language })}>
              {save.isPending ? "Guardando…" : "Guardar plantilla"}
            </button>
          </div>
          <Feedback error={save.error} success={save.isSuccess ? "Plantilla guardada. No se envió ningún mensaje." : undefined} />
          <div className="space-y-2 border-t border-zinc-200 pt-3 dark:border-white/10">
            <p className="text-xs font-semibold">Despacho automático: {data.enabled ? "activado" : data.sendingEnabled ? "solicitado, pero no disponible" : "desactivado"}</p>
            {!data.enabled && !canActivate && <p className="text-xs">Para activar el despacho necesitas un número y webhook verificados, una plantilla compatible guardada y el envío habilitado en el servidor. También deben estar registrados los consentimientos de los repartidores con su número de WhatsApp exacto.</p>}
            {!data.sendingEnabled && canActivate && <label className="flex items-start gap-2 text-xs">
              <input type="checkbox" checked={confirmDispatch} onChange={(event) => setConfirmDispatch(event.target.checked)} />
              Autorizo los avisos automáticos de deuda vencida a los repartidores correspondientes.
            </label>}
            <button type="button" className={button} disabled={dispatch.isPending || (!data.sendingEnabled && (!canActivate || !confirmDispatch))}
              onClick={() => dispatch.mutate({ enabled: !data.sendingEnabled })}>
              {dispatch.isPending ? "Guardando…" : data.sendingEnabled ? "Pausar avisos automáticos" : "Activar avisos automáticos"}
            </button>
            <Feedback error={dispatch.error} success={dispatch.isSuccess ? "Preferencia de despacho guardada." : undefined} />
          </div>
        </div>

        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">4. Historial de avisos</h3>
            <button type="button" className={button} disabled={recent.isFetching} onClick={() => void recent.refetch()}>
              <RefreshCw className="size-4" aria-hidden="true" /> {recent.isFetching ? "Consultando…" : "Actualizar historial"}
            </button>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-300">Últimos 20 intentos de avisos de deuda vencida. La entrega y lectura solo aparecen cuando el proveedor las confirma.</p>
          <Feedback error={recent.isError} />
          {!recent.isPending && !recent.isError && !recent.data?.notices.length && <p className="text-xs">Aún no hay avisos registrados.</p>}
          {!!recent.data?.notices.length && <ul className="max-h-60 divide-y overflow-auto rounded-xl border px-3 dark:divide-white/10 dark:border-white/15">
            {recent.data.notices.map((notice) => {
              const state = notice.status ? noticeStatuses[notice.status.toLowerCase()] ?? "Estado informado por proveedor"
                : notice.acceptedAt ? "Aceptado por proveedor" : "Sin confirmación";
              return <li className="space-y-1 py-2 text-xs" key={`${notice.driverId}:${notice.attemptedAt}:${notice.deadline}`}>
                <div className="flex flex-wrap justify-between gap-2"><strong>Repartidor #{notice.driverId}</strong><span className="font-semibold">{state}</span></div>
                <p>Intento: {formatNoticeDate(notice.attemptedAt)} · Vencimiento: {formatNoticeDate(notice.deadline)}</p>
                {notice.statusAt && <p>Actualizado: {formatNoticeDate(notice.statusAt)}</p>}
              </li>;
            })}
          </ul>}
        </div>
      </>}
    </section>
  );
}
