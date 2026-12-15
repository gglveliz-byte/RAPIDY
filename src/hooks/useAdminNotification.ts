import { playOrderAlert } from "@/lib/orderAlert";
/**
 * @archivo src/hooks/useAdminNotification.ts
 * @modulo 04-admin-panel (Sistema de Notificaciones y Alertas Sonoras de Administración)
 * @proposito
 *   Emite alertas sonoras sintetizadas en tiempo real mediante Web Audio API (sin depender de archivos de audio
 *   externos ni CDNs), vibración y notificaciones flotantes interactivas (Sonner toast con redirección directa al pedido)
 *   cuando un cliente realiza un pedido con pago por transferencia bancaria o re-sube un comprobante de pago.
 *
 * @dependencias_externas
 *   - `react` (`useCallback`)
 *   - `sonner` (`toast`)
 *   - `react-router` (`useNavigate`)
 */

import { useCallback } from "react";
import { toast } from "sonner";
import { useNavigate } from "react-router";

export interface TransferAlertPayload {
  orderId: number;
  total?: string | number;
  customerPhone?: string;
  deliveryAddress?: string;
  isResubmit?: boolean;
}

export function useAdminNotification() {
  const navigate = useNavigate();


  const notifyNewTransfer = useCallback(
    (payload: TransferAlertPayload) => {
      // 1. Sonido acampanado
      playOrderAlert();

      // 2. Vibración háptica en dispositivos móviles
      try {
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate([200, 100, 200]);
        }
      } catch {}

      // 3. Notificación nativa del sistema operativo
      try {
        if (typeof window !== "undefined" && "Notification" in window) {
          const title = payload.isResubmit
            ? `💳 Comprobante Re-subido: Pedido #${payload.orderId}`
            : `💳 Nueva Transferencia: Pedido #${payload.orderId}`;
          const body = `Monto: $${Number(payload.total || 0).toFixed(2)}. Pulsa para validar el comprobante.`;

          if (Notification.permission === "granted") {
            new Notification(title, { body, icon: "/icon-192.png" });
          } else if (Notification.permission !== "denied") {
            Notification.requestPermission().then((p) => {
              if (p === "granted") {
                new Notification(title, { body, icon: "/icon-192.png" });
              }
            });
          }
        }
      } catch {}

      // 4. Toast visible interactivo con botón de acción directa
      const formattedTotal = Number(payload.total || 0).toFixed(2);
      toast.warning(
        payload.isResubmit
          ? `¡Comprobante re-subido en Pedido #${payload.orderId}!`
          : `¡Nueva transferencia por validar en Pedido #${payload.orderId}!`,
        {
          description: `Total: $${formattedTotal} • Requiere confirmación de fondos`,
          duration: 10000,
          action: {
            label: "Revisar Pedido",
            onClick: () => navigate(`/admin/orders?orderId=${payload.orderId}`),
          },
        },
      );
    },
    [navigate],
  );

  return { notifyNewTransfer };
}
