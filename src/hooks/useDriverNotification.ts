import { vibrateDevice } from "@/lib/haptics";
import { playOrderAlert } from "@/lib/orderAlert";
import { useCallback } from "react";
import { toast } from "sonner";

export function useDriverNotification() {
  const notifyNewOrder = useCallback(() => {
    toast("Nuevo pedido disponible", {
      description: "Hay un pedido esperando ser aceptado",
      duration: 5000,
    });

    playOrderAlert();

    vibrateDevice(200);

    try {
      if ("Notification" in window) {
        if (Notification.permission === "granted") {
          new Notification("Nuevo pedido!", {
            body: "Hay un pedido disponible cerca de ti",
          });
        } else if (Notification.permission !== "denied") {
          Notification.requestPermission()
            .then((permission) => {
              if (permission === "granted") {
                new Notification("Nuevo pedido!", {
                  body: "Hay un pedido disponible cerca de ti",
                });
              }
            })
            .catch((error) => {
              if (import.meta.env.DEV) console.warn("No se pudo pedir permiso de notificaciones", error);
            });
        }
      }
    } catch (error) {
      if (import.meta.env.DEV) console.warn("Notificaciones del navegador no disponibles", error);
    }
  }, []);

  return { notifyNewOrder };
}
