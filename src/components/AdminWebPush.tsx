import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { trpc } from "@/providers/trpc";
import { toast } from "sonner";
import { reportNonFatal } from "@/lib/errors";

function browserSupportsPush() {
  return !Capacitor.isNativePlatform() && window.isSecureContext &&
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export async function removeLocalAdminPush() {
  if (!browserSupportsPush()) return;
  const registration = await navigator.serviceWorker.getRegistration("/");
  const current = await registration?.pushManager.getSubscription();
  await current?.unsubscribe();
}

export default function AdminWebPush() {
  const supported = browserSupportsPush();
  const config = trpc.admin.webPushConfig.useQuery(undefined, { enabled: supported, retry: false });
  const subscribe = trpc.admin.webPushSubscribe.useMutation();
  const unsubscribe = trpc.admin.webPushUnsubscribe.useMutation();
  const [endpoint, setEndpoint] = useState("");
  const [busy, setBusy] = useState(false);
  const status = trpc.admin.webPushStatus.useQuery({ endpoint }, {
    enabled: !!endpoint && !!config.data?.publicKey, retry: false,
  });

  useEffect(() => {
    if (!supported) return;
    let active = true;
    void navigator.serviceWorker.getRegistration("/").then(async (reg) => {
      const current = await reg?.pushManager.getSubscription();
      if (active) setEndpoint(current?.endpoint ?? "");
    }).catch((error) => reportNonFatal("admin push subscription lookup", error));
    return () => { active = false; };
  }, [supported]);

  if (!supported || !config.data?.publicKey) return null;
  const key = config.data.publicKey;
  const enabled = status.data?.enabled === true;

  async function toggle() {
    setBusy(true);
    try {
      if (!enabled && await Notification.requestPermission() !== "granted") {
        toast.error("Permite las notificaciones de RAPIDY en los ajustes del navegador.");
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration("/");
      if (!registration?.active) throw new Error("No hay un servicio de notificaciones activo");
      let current = await registration.pushManager.getSubscription();
      if (enabled && current) {
        await unsubscribe.mutateAsync({ endpoint: current.endpoint });
        await current.unsubscribe();
        setEndpoint("");
        toast.success("Avisos desactivados en este navegador.");
        return;
      }
      const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
      const keyBytes = Uint8Array.from(raw, char => char.charCodeAt(0));
      const existingKey = current?.options.applicationServerKey;
      if (current && (!existingKey || new Uint8Array(existingKey).join() !== keyBytes.join())) {
        await current.unsubscribe();
        current = null;
      }
      current ??= await registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: keyBytes,
      });
      const keys = current.toJSON().keys;
      if (!keys) throw new Error("Faltan claves de suscripción");
      await subscribe.mutateAsync({ endpoint: current.endpoint, auth: keys.auth, p256dh: keys.p256dh });
      if (endpoint === current.endpoint) await status.refetch();
      setEndpoint(current.endpoint);
      toast.success("Avisos de pedidos activados en este navegador.");
    } catch {
      toast.error("No se pudo cambiar el estado de los avisos. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" onClick={() => void toggle()} disabled={busy || (!!endpoint && status.isLoading)}
      className="self-end mx-4 mt-3 px-3 min-h-11 rounded-xl border border-zinc-200 dark:border-white/15 text-sm font-semibold">
      {busy ? "Guardando avisos…" : enabled ? "Desactivar avisos web" : "Activar avisos web"}
    </button>
  );
}
