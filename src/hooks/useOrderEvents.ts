import { reportNonFatal } from "@/lib/errors";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { trpc } from "@/providers/trpc";

const MAX_RECONNECT_DELAY = 30000;
const BASE_RECONNECT_DELAY = 1500;
const MAX_CONSECUTIVE_FAILURES = 10;

function createReconnectingEventSource(
  url: string,
  onMessage: (data: unknown) => void,
  onStatus?: (status: "connecting" | "connected" | "offline") => void,
): { close: () => void } {
  let eventSource: EventSource | null = null;
  let reconnectAttempts = 0;
  let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  let visibilityListener: (() => void) | null = null;
  let isClosed = false;

  const removeVisibilityListener = () => {
    if (visibilityListener && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", visibilityListener);
      visibilityListener = null;
    }
  };

  const closeSource = () => {
    if (eventSource) {
      try {
        eventSource.close();
      } catch (error) { reportNonFatal("close event source", error); }
      eventSource = null;
    }
  };

  const connect = () => {
    if (isClosed) return;
    if (reconnectAttempts >= MAX_CONSECUTIVE_FAILURES) {
      console.warn(`[SSE] Giving up reconnecting to ${url} after ${reconnectAttempts} failures`);
      onStatus?.("offline");
      return;
    }
    // Don't open a connection when the tab is hidden — avoids QUIC idle-timeout spam
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      removeVisibilityListener();
      const onVisible = () => {
        removeVisibilityListener();
        if (!isClosed) connect();
      };
      visibilityListener = onVisible;
      document.addEventListener("visibilitychange", onVisible);
      return;
    }

    onStatus?.("connecting");
    try {
      eventSource = new EventSource(url);
    } catch (err) {
      console.error("[SSE] EventSource constructor failed:", err);
      onStatus?.("offline");
      return;
    }

    eventSource.onopen = () => {
      reconnectAttempts = 0;
      onStatus?.("connected");
    };

    eventSource.addEventListener("update", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data);
        if (data && data.type === "ping") {
          reconnectAttempts = 0;
          onStatus?.("connected");
          return;
        }
        onMessage(data);
        reconnectAttempts = 0;
        onStatus?.("connected");
      } catch (err) {
        console.error("[SSE] Error parsing event:", err);
      }
    });

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data && data.type === "ping") {
          reconnectAttempts = 0;
          return;
        }
        reconnectAttempts = 0;
      } catch (error) { reportNonFatal("order SSE non-JSON event", error); }
    };

    eventSource.onerror = () => {
      if (isClosed) {
        closeSource();
        return;
      }
      console.warn("[SSE] Connection error on", url);
      onStatus?.("connecting");

      closeSource();

      reconnectAttempts++;
      if (reconnectAttempts > MAX_CONSECUTIVE_FAILURES) {
        console.warn(`[SSE] Max failures reached for ${url}, stopping.`);
        onStatus?.("offline");
        return;
      }

      const delay = Math.min(
        BASE_RECONNECT_DELAY * Math.pow(2, reconnectAttempts - 1) + Math.random() * 1000,
        MAX_RECONNECT_DELAY
      );
      console.log(`[SSE] Reconnecting in ${Math.round(delay)}ms (attempt ${reconnectAttempts})`);
      reconnectTimeout = setTimeout(connect, delay);
    };
  };

  connect();

  return {
    close: () => {
      isClosed = true;
      removeVisibilityListener();
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
        reconnectTimeout = null;
      }
      closeSource();
      onStatus?.("offline");
    }
  };
}

export function useOrderEvents(orderId: number | undefined, utils: ReturnType<typeof trpc.useUtils>) {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!orderId) return;

    const connection = createReconnectingEventSource(
      `/api/events/orders/${orderId}`,
      () => {
        utils.order.getById.invalidate({ id: orderId });
        utils.chat.getByOrder.invalidate({ orderId });
        queryClient.invalidateQueries({ queryKey: ["order.getById", orderId] });
        queryClient.invalidateQueries({ queryKey: ["chat.getByOrder", orderId] });
      },
      (status) => setConnected(status === "connected"),
    );

    return () => connection.close();
  }, [orderId, utils, queryClient]);

  return { connected };
}

export function useCommerceEvents(
  commerceId: number | undefined,
  utils: ReturnType<typeof trpc.useUtils>,
  onNewOrder?: (data?: any) => void
) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!commerceId) return;

    const connection = createReconnectingEventSource(
      `/api/events/commerce/${commerceId}`,
      (data) => {
        const type =
          data && typeof data === "object" && "type" in (data as any)
            ? (data as any).type
            : null;
        if (type === "new_order") {
          onNewOrder?.(data);
        }
        utils.order.getCommerceOrders.invalidate({ commerceId });
        utils.product.getByCommerce.invalidate({ commerceId });
        utils.commerce.getById.invalidate({ id: commerceId });
        utils.commerce.getStats.invalidate({ id: commerceId });
        queryClient.invalidateQueries({ queryKey: ["order.getCommerceOrders", commerceId] });
        queryClient.invalidateQueries({ queryKey: ["product.getByCommerce", commerceId] });
        queryClient.invalidateQueries({ queryKey: ["commerce.getById", commerceId] });
        queryClient.invalidateQueries({ queryKey: ["commerce.getStats", commerceId] });
      }
    );

    return () => connection.close();
  }, [commerceId, utils, queryClient, onNewOrder]);
}

export function useDriverEvents(
  driverId: number | undefined,
  utils: ReturnType<typeof trpc.useUtils>,
  onNewOrder?: () => void
) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!driverId) return;

    const connection = createReconnectingEventSource(
      `/api/events/driver/${driverId}`,
      (data) => {
        const type = data && typeof data === "object" && "type" in (data as any)
          ? (data as any).type
          : null;
        if (type === "location_update") return;
        if (type === "new_available") onNewOrder?.();
        utils.order.getAvailableForDriver.invalidate();
        utils.driver.getOrderHistory.invalidate({ limit: 50 });
        utils.driver.getActiveOrders.invalidate({ id: driverId });
        utils.driver.getEarnings.invalidate({ id: driverId });
        utils.driver.getById.invalidate({ id: driverId });
        utils.driver.getProfile.invalidate({ id: driverId });
        queryClient.invalidateQueries({ queryKey: ["order.getAvailableForDriver"] });
        queryClient.invalidateQueries({ queryKey: ["driver.getOrderHistory"] });
        queryClient.invalidateQueries({ queryKey: ["driver.getActiveOrders", driverId] });
        queryClient.invalidateQueries({ queryKey: ["driver.getEarnings", driverId] });
        queryClient.invalidateQueries({ queryKey: ["driver.getProfile", driverId] });
        queryClient.invalidateQueries({ queryKey: ["driver.getById", driverId] });
      }
    );

    return () => connection.close();
  }, [driverId, utils, onNewOrder, queryClient]);
}

export function useProductEvents(utils: ReturnType<typeof trpc.useUtils>) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const connection = createReconnectingEventSource(
      `/api/events/products`,
      () => {
        utils.product.getFeatured.invalidate();
        utils.product.list.invalidate();
        utils.product.getByCommerce.invalidate();
        utils.product.getTopOrdered.invalidate();
        utils.product.search.invalidate();
        utils.commerce.list.invalidate();
        utils.commerce.getById.invalidate();
        queryClient.invalidateQueries({ queryKey: ["product.getFeatured"] });
        queryClient.invalidateQueries({ queryKey: ["product.getByCommerce"] });
        queryClient.invalidateQueries({ queryKey: ["product.getTopOrdered"] });
        queryClient.invalidateQueries({ queryKey: ["product.search"] });
        queryClient.invalidateQueries({ queryKey: ["commerce.list"] });
        queryClient.invalidateQueries({ queryKey: ["commerce.getById"] });
      }
    );

    return () => connection.close();
  }, [utils, queryClient]);
}

export function useCommercesEvents(utils: ReturnType<typeof trpc.useUtils>) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const connection = createReconnectingEventSource(
      `/api/events/commerces`,
      () => {
        utils.commerce.list.invalidate();
        queryClient.invalidateQueries({ queryKey: ["commerce.list"] });
        queryClient.invalidateQueries({ queryKey: ["commerce.getById"] });
        queryClient.invalidateQueries({ queryKey: ["product.list"] });
        queryClient.invalidateQueries({ queryKey: ["product.getFeatured"] });
        queryClient.invalidateQueries({ queryKey: ["product.getByCommerce"] });
      }
    );

    return () => connection.close();
  }, [utils, queryClient]);
}
