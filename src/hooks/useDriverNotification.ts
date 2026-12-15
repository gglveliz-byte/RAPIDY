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

    try {
      if ("vibrate" in navigator) {
        navigator.vibrate(200);
      }
    } catch {}

    try {
      if ("Notification" in window) {
        if (Notification.permission === "granted") {
          new Notification("Nuevo pedido!", {
            body: "Hay un pedido disponible cerca de ti",
          });
        } else if (Notification.permission !== "denied") {
          Notification.requestPermission().then((p) => {
            if (p === "granted") {
              new Notification("Nuevo pedido!", {
                body: "Hay un pedido disponible cerca de ti",
              });
            }
          });
        }
      }
    } catch {}
  }, []);

  return { notifyNewOrder };
}
