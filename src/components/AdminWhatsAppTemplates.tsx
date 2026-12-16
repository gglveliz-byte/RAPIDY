import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { trpc } from "@/providers/trpc";

export default function AdminWhatsAppTemplates() {
  const [selection, setSelection] = useState<string | null>(null);
  const utils = trpc.useUtils();
  const config = trpc.admin.waTemplates.get.useQuery();
  const templates = trpc.admin.waTemplates.list.useQuery(undefined, {
    enabled: config.data?.configured === true,
  });
  const save = trpc.admin.waTemplates.save.useMutation({
    onSuccess: (_, selected) => {
      utils.admin.waTemplates.get.setData(undefined, (current) =>
        current ? { ...current, templateName: selected.name, language: selected.language } : current,
      );
      setSelection(null);
    },
  });
  const keyFor = ({ name, language }: { name: string; language: string }) => JSON.stringify([name, language]);
  const current = config.data?.templateName && config.data.language
    ? keyFor({ name: config.data.templateName, language: config.data.language })
    : "";
  const options = templates.data?.templates ?? [];
  const selected = options.find((item) => keyFor(item) === (selection ?? current));
  const button = "inline-flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-semibold border dark:border-white/15 disabled:opacity-50";

  return (
    <section aria-labelledby="whatsapp-collection-title" className="min-w-0 space-y-3 rounded-2xl border border-zinc-100 bg-white p-4 dark:border-white/10 dark:bg-[#1A1A1E] sm:p-5">
      <h2 id="whatsapp-collection-title" className="flex items-center gap-2 text-sm font-bold sm:text-base">
        <MessageCircle className="h-4 w-4 shrink-0 text-brand-strong dark:text-brand" aria-hidden="true" />
        WhatsApp: cobranza por mora
      </h2>
      <p className="text-xs text-zinc-600 dark:text-zinc-300">
        Elige una plantilla de utilidad aprobada, sin variables, para avisar a repartidores con deuda vencida. Guardarla no envía mensajes ni cambia el OTP.
      </p>
      {config.isPending ? <p role="status" className="text-sm">Cargando configuración de WhatsApp…</p> :
        config.isError ? <div>
          <p role="alert" className="text-sm">No se pudo consultar la configuración.</p>
          <button type="button" className={button} onClick={() => void config.refetch()}>Reintentar configuración</button>
        </div> : !config.data.configured ? (
          <p className="text-sm">NeuroAPI para mensajería no está configurado en el servidor.</p>
        ) : (
          <>
            <p className="text-xs font-semibold">Despacho automático: {config.data.enabled ? "activado" : "desactivado"}</p>
            {current && <p className="break-all text-xs">Plantilla guardada: {config.data.templateName} ({config.data.language})</p>}
            {templates.isPending ? <p role="status" className="text-sm">Cargando plantillas de NeuroAPI…</p> :
              templates.isError ? <div>
                <p role="alert" className="text-sm">No se pudo consultar el catálogo de NeuroAPI.</p>
                <button type="button" className={button} onClick={() => void templates.refetch()}>Reintentar catálogo</button>
              </div> : options.length === 0 ? (
                <p className="text-sm">No hay plantillas aprobadas compatibles con el aviso de mora.</p>
              ) : (
                <div className="grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <label className="block min-w-0 text-xs font-semibold" htmlFor="collection-whatsapp-template">
                    Plantilla aprobada
                    <select id="collection-whatsapp-template" value={selected ? keyFor(selected) : ""}
                      disabled={save.isPending}
                      onChange={(event) => { setSelection(event.target.value); save.reset(); }}
                      className="mt-1 block min-h-11 w-full rounded-xl border bg-transparent px-3 text-sm dark:border-white/15 dark:bg-[#16161B]">
                      <option value="">Selecciona una plantilla</option>
                      {options.map((item) => (
                        <option key={keyFor(item)} value={keyFor(item)}>{item.name} ({item.language})</option>
                      ))}
                    </select>
                  </label>
                  <button className={button} type="button" disabled={!selected || keyFor(selected) === current || save.isPending}
                    onClick={() => selected && save.mutate({ name: selected.name, language: selected.language })}>
                    {save.isPending ? "Guardando…" : "Guardar plantilla"}
                  </button>
                </div>
              )}
            {save.isError && <p role="alert" className="text-sm">No se pudo guardar la plantilla. Inténtalo de nuevo.</p>}
            {save.isSuccess && <p role="status" className="text-sm">Plantilla guardada. No se envió ningún mensaje.</p>}
          </>
        )}
    </section>
  );
}
