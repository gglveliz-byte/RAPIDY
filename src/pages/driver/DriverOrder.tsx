import { reportNonFatal } from "@/lib/errors";
import { useState, useEffect, useMemo, useRef } from "react";
import { useParams, useNavigate } from "react-router";
import {
  Phone,
  Package,
  CheckCircle,
  Loader2,
  Store,
  Home,
  Check,
  MessageCircle,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { useDriverSession } from "@/hooks/useDeliveryData";
import { useOrderEvents } from "@/hooks/useOrderEvents";
import { getOrderStatusMeta } from "@contracts/orderStatus";
import { nextStop, point, type Point } from "@contracts/driverRoute";
import { DeliveryMap } from "./DeliveryMap";
import DriverLayout from "@/components/DriverLayout";
import { DriverSessionMissing } from "@/components/DriverSessionMissing";
import { geocodeAddress } from "@/lib/geocoding";

const orderSteps = [
  { key: "driver_assigned", label: "Asignado · retirar del local" },
  { key: "picked_up", label: "Pedido retirado" },
  { key: "on_the_way", label: "En camino al cliente" },
  { key: "delivered", label: "Entregado" },
];


export default function DriverOrder() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const driverSession = useDriverSession();
  const driverId = driverSession?.id ?? null;
  const orderId = Number(id);
  const validOrderId = Number.isSafeInteger(orderId) && orderId > 0;
  const [gps, setGps] = useState<Point | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [overviewDelivery, setOverviewDelivery] = useState<Point | null>(null);

  const { data: order, isLoading, isError, refetch } = trpc.order.getById.useQuery(
    { id: validOrderId ? orderId : 0 },
    { enabled: validOrderId }
  );
  const { data: driverProfile } = trpc.driver.getById.useQuery(
    { id: driverId! },
    { enabled: !!driverId },
  );

  const active = Boolean(order && driverId && order.driverId === driverId &&
    ["driver_assigned", "ready_for_pickup", "picked_up", "on_the_way"].includes(order.status));
  const stop = useMemo(() => order && active ? nextStop(order, order.items, order.commerces) : null, [order, active]);
  const overviewAddress = !active ? order?.deliveryAddress : null;
  const overviewLat = order?.deliveryLat;
  const overviewLng = order?.deliveryLng;
  useEffect(() => {
    setOverviewDelivery(null);
    if (!overviewAddress) return;
    const pin = point(overviewLat ?? null, overviewLng ?? null);
    if (pin) { setOverviewDelivery(pin); return; }
    const ctl = new AbortController();
    geocodeAddress(overviewAddress, { signal: ctl.signal }).then(coords => {
      if (!ctl.signal.aborted && coords) setOverviewDelivery([coords.lat, coords.lng]);
    });
    return () => ctl.abort();
  }, [overviewAddress, overviewLat, overviewLng]);
  const places = useMemo(() => {
    const pins = (order?.commerces ?? []).flatMap(shop => {
      const coords = point(shop.lat, shop.lng);
      return coords ? [{ title: shop.name, point: coords }] : [];
    });
    if (overviewDelivery) pins.push({ title: "Cliente", point: overviewDelivery });
    return pins;
  }, [order?.commerces, overviewDelivery]);

  const utils = trpc.useUtils();
  useOrderEvents(validOrderId ? orderId : undefined, utils);

  const updateStatusMutation = trpc.order.updateStatus.useMutation({
    onSuccess: () => {
      utils.order.getById.invalidate({ id: orderId });
      utils.driver.getEarnings.invalidate({ id: driverId! });
      utils.driver.getOrderHistory.invalidate({ limit: 50 });
      utils.driver.getActiveOrders.invalidate({ id: driverId! });
      utils.driver.getById.invalidate({ id: driverId! });
    },
  });
  const acceptOrderMutation = trpc.driver.acceptOrder.useMutation({
    onSuccess: () => {
      utils.order.getById.invalidate({ id: orderId });
      utils.order.getAvailableForDriver.invalidate();
      utils.driver.getActiveOrders.invalidate({ id: driverId! });
      utils.driver.getById.invalidate({ id: driverId! });
    },
  });
  const markCommercePickupMutation = trpc.driver.markCommercePickup.useMutation({
    onSuccess: () => {
      utils.order.getById.invalidate({ id: orderId });
      utils.driver.getActiveOrders.invalidate({ id: driverId! });
    },
    onError: (error) => toast.error(error.message || "No se pudo marcar el retiro."),
  });
  const { mutate: reportLocation } = trpc.driver.updateLocation.useMutation();
  const reportLocationRef = useRef(reportLocation);
  useEffect(() => {
    reportLocationRef.current = reportLocation;
  }, [reportLocation]);
  useEffect(() => {
    setGps(null);
    setGpsError(null);
    if (!active || !driverId) return;
    if (!navigator.geolocation) {
      setGpsError("Activa tu ubicación para ver la ruta.");
      return;
    }
    let lastReport = 0;
    const watchId = navigator.geolocation.watchPosition(pos => {
      const { latitude, longitude } = pos.coords;
      setGps([latitude, longitude]);
      setGpsError(null);
      if (Date.now() - lastReport < 15000) return;
      lastReport = Date.now();
      reportLocationRef.current({ id: driverId, lat: latitude, lng: longitude });
    }, error => {
      setGps(null);
      setGpsError(error.code === 1 ? "Activa tu ubicación para ver la ruta." : "No se pudo obtener tu ubicación.");
    }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 10000 });
    return () => navigator.geolocation.clearWatch(watchId);
  }, [id, driverId, active]);

  const allCommerceIds: number[] = order?.items ? [...new Set(order.items.map((i: any) => i.commerceId as number))] : [];
  const pickedUpCommerceIds: number[] = (order as any)?.pickedUpCommerceIds || [];
  const allPickedUp = allCommerceIds.length > 0 && allCommerceIds.every((id) => pickedUpCommerceIds.includes(id));

  // Per-commerce status from order.commerces (includes status field: preparing | ready_for_pickup | picked_up)
  const getCommerceStatus = (commerce: any) => commerce?.status || "preparing";


  const getCurrentStep = (status: string) => {
    if (status === "ready_for_pickup" || status === "driver_assigned") return 0;
    if (status === "picked_up") return 1;
    if (status === "on_the_way") return 2;
    if (status === "delivered") return 3;
    return -1;
  };

  const currentStep = order ? getCurrentStep(order.status) : -1;
  const delivered = order?.status === "delivered";
  const isTerminal = delivered || order?.status === "cancelled";
  const isAssigned = order?.driverId === driverId;
  const earningAmount = (
    (Number(order?.deliveryFee ?? 0) *
      Number(order?.driverCommissionRate ?? driverProfile?.commissionRate ?? 75)) /
    100
  ).toFixed(2);

  const handleAcceptOrder = async () => {
    if (!validOrderId || !driverId || acceptOrderMutation.isPending) return;
    try {
      await acceptOrderMutation.mutateAsync({ orderId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo aceptar el pedido.");
    }
  };

  const handleMarkCommercePickup = async (commerceId: number) => {
    if (!validOrderId || !driverId || markCommercePickupMutation.isPending) return;
    try {
      await markCommercePickupMutation.mutateAsync({ driverId, orderId, commerceId });
    } catch (error) { reportNonFatal("driver mark commerce pickup", error); }
  };

  const handleNextStep = async () => {
    if (!validOrderId || !order || updateStatusMutation.isPending) return;
    try {
      if (order.status === "picked_up") {
        await updateStatusMutation.mutateAsync({
          id: orderId,
          status: "on_the_way",
          driverId: driverId || undefined,
        });
      } else if (order.status === "on_the_way") {
        await updateStatusMutation.mutateAsync({
          id: orderId,
          status: "delivered",
          driverId: driverId || undefined,
        });
      }
      utils.order.getById.invalidate({ id: orderId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo actualizar el pedido.");
    }
  };

  if (!driverId) {
    return <DriverSessionMissing title="Pedido" />;
  }

  if (!validOrderId) {
    return (
      <DriverLayout title="Pedido">
        <section className="flex min-h-[55vh] flex-col items-center justify-center gap-4 px-5 text-center">
          <h1 className="font-bold">Pedido no encontrado</h1>
          <button type="button" className="rounded-xl border px-5 py-3" onClick={() => navigate("/driver")}>Volver a pedidos</button>
        </section>
      </DriverLayout>
    );
  }

  if (isLoading) {
    return (
      <div role="status" aria-live="polite" className="mobile-container bg-[#F7F7FA] dark:bg-[#0A0A0D] min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-brand" aria-hidden="true" />
        <span className="sr-only">Cargando pedido…</span>
      </div>
    );
  }

  if (!order) {
    return (
      <DriverLayout title="Pedido">
        <section className="flex min-h-[55vh] flex-col items-center justify-center gap-4 px-5 text-center">
          <h1 className="font-bold">{isError ? "No pudimos cargar el pedido" : "Pedido no encontrado"}</h1>
          {isError && <button type="button" className="rounded-xl bg-brand px-5 py-3 font-bold text-white" onClick={() => { void refetch(); }}>Reintentar</button>}
          <button type="button" className="rounded-xl border px-5 py-3" onClick={() => navigate("/driver")}>Volver a pedidos</button>
        </section>
      </DriverLayout>
    );
  }
  const pickupLabel =
    allCommerceIds.length > 0
      ? `Recogidos: ${pickedUpCommerceIds.length}/${allCommerceIds.length}`
      : "Comercios del pedido";

  const singleCommerce = order.commerces?.length === 1 ? order.commerces[0] : null;
  const singleReadyPickup =
    isAssigned &&
    !delivered &&
    singleCommerce &&
    getCommerceStatus(singleCommerce) === "ready_for_pickup" &&
    !pickedUpCommerceIds.includes(singleCommerce.id);

  const primaryAction = (() => {
    if (delivered) return null;
    if (order.status === "cancelled") return null;
    if (singleReadyPickup) {
      return (
        <button
          onClick={() => handleMarkCommercePickup(singleCommerce.id)}
          disabled={markCommercePickupMutation.isPending}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand text-[13px] font-bold text-zinc-950 transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {markCommercePickupMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Package className="h-4 w-4" aria-hidden="true" />
          )}
          Recoger en {singleCommerce.name}
        </button>
      );
    }
    if (order.status === "ready_for_pickup" && !order.driverId) {
      return (
        <button
          onClick={handleAcceptOrder}
          disabled={acceptOrderMutation.isPending}
          className="h-11 flex-1 rounded-xl bg-brand text-[13px] font-bold text-zinc-950 transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {acceptOrderMutation.isPending ? "Aceptando..." : "Aceptar pedido"}
        </button>
      );
    }
    if (!allPickedUp) {
      return (
        <div className="flex h-11 flex-1 items-center justify-center rounded-xl bg-zinc-100 px-3 text-center text-[11px] font-semibold text-zinc-500 dark:bg-white/5 dark:text-zinc-400">
          {isAssigned ? "Retira el pedido para continuar" : "Esperando asignación"}
        </div>
      );
    }
    if (order.status === "picked_up") {
      return (
        <button
          type="button"
          onClick={handleNextStep}
          disabled={updateStatusMutation.isPending}
          className="h-11 flex-1 rounded-xl bg-brand text-[13px] font-bold text-zinc-950 transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {updateStatusMutation.isPending ? "Actualizando..." : "Camino al cliente"}
        </button>
      );
    }
    if (order.status === "on_the_way") {
      return (
        <button
          type="button"
          onClick={handleNextStep}
          disabled={updateStatusMutation.isPending}
          className="h-11 flex-1 rounded-xl bg-brand text-[13px] font-bold text-zinc-950 transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {updateStatusMutation.isPending ? "Actualizando..." : "Completar entrega"}
        </button>
      );
    }
    return null;
  })();

  return (
    <DriverLayout
      title={`Pedido #${id}`}
      subtitle={getOrderStatusMeta(order.status).label}
      backTo="/driver"
      scroll={false}
    >
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4">
        <DeliveryMap key={JSON.stringify([id, stop?.id, stop?.address, stop?.point])}
          orderId={order.id} stop={stop} gps={active ? gps : null} gpsError={gpsError} places={places} />

        {/* Ruta: retiro y entrega */}
        <section className="rounded-2xl border border-zinc-200/80 bg-white p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#15151A]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Ruta del pedido
            </h2>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              ${earningAmount} para ti
            </span>
          </div>

          <div className="mt-2.5 flex items-start gap-2.5">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand-strong dark:bg-brand/15 dark:text-brand">
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-bold leading-tight">
                {order.commerces?.length === 1
                  ? order.commerces[0].name
                  : `${order.commerces?.length || 0} comercios`}
              </p>
              <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">{pickupLabel}</p>
            </div>
          </div>

          <div className="ml-3.5 h-3 w-px bg-zinc-200 dark:bg-white/10" />

          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12.5px] font-bold leading-tight">Cliente</p>
                {!isTerminal && order.customerPhone && (
                  <a
                    href={`tel:${order.customerPhone}`}
                    aria-label={`Llamar al cliente ${order.customerPhone}`}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md px-2 text-[11px] font-semibold text-sky-600 dark:text-sky-400"
                  >
                    <Phone className="h-3 w-3" aria-hidden="true" />
                    Llamar
                  </a>
                )}
              </div>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                {order.deliveryAddress}
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-zinc-100 pt-2.5 dark:border-white/5">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {(order.items ?? []).reduce((n: number, item: any) => n + (item.quantity || 1), 0)} ítems
            </span>
            <span
              className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                order.paymentMethod === "cash"
                  ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
                  : "bg-zinc-100 text-zinc-600 dark:bg-white/10 dark:text-zinc-300"
              }`}
            >
              {order.paymentMethod === "cash"
                ? `Cobrar $${Number(order.total ?? 0).toFixed(2)} en efectivo`
                : "Pagado por transferencia"}
            </span>
          </div>
        </section>

        {/* Progreso horizontal */}
        <section className="rounded-2xl border border-zinc-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#15151A]">
          <h2 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Progreso
          </h2>
          <div className="flex items-start">
            {orderSteps.map((step, i) => {
              const done = i < currentStep || (i === currentStep && delivered);
              const active = i === currentStep && !delivered;
              return (
                <div key={step.key} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                  <div className="flex w-full items-center">
                    <span
                      className={`h-0.5 flex-1 ${
                        i === 0 ? "bg-transparent" : i <= currentStep ? "bg-brand" : "bg-zinc-200 dark:bg-white/10"
                      }`}
                    />
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                        done
                          ? "bg-emerald-500 text-white"
                          : active
                            ? "bg-brand text-zinc-950"
                            : "bg-zinc-200 text-zinc-500 dark:bg-white/10 dark:text-zinc-400"
                      }`}
                    >
                      {done ? <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}
                    </span>
                    <span
                      className={`h-0.5 flex-1 ${
                        i === orderSteps.length - 1
                          ? "bg-transparent"
                          : i < currentStep
                            ? "bg-brand"
                            : "bg-zinc-200 dark:bg-white/10"
                      }`}
                    />
                  </div>
                  <span
                    className={`line-clamp-2 text-center text-[9px] leading-tight ${
                      i <= currentStep
                        ? "font-bold text-zinc-800 dark:text-zinc-100"
                        : "font-medium text-zinc-400 dark:text-zinc-500"
                    }`}
                  >
                    {["Asignado", "Retirado", "En camino", "Entregado"][i]}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Retiro por comercio */}
        {isAssigned && !allPickedUp && !delivered && !singleReadyPickup && (
          <section className="rounded-2xl border border-zinc-200/80 bg-white p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#15151A]">
            <h2 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Recoger en comercios
            </h2>
            <div className="space-y-2">
              {order.commerces?.map((c: any) => {
                const picked = pickedUpCommerceIds.includes(c.id);
                const cStatus = getCommerceStatus(c);
                const isReady = cStatus === "ready_for_pickup";
                const isPreparing = cStatus === "preparing";
                const statusLabel = isPreparing ? "Preparando" : isReady ? "Listo" : "Recogido";
                const statusColor = isPreparing
                  ? "text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/10"
                  : isReady
                    ? "text-brand-strong bg-brand-soft dark:text-brand dark:bg-brand/15"
                    : "text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-500/10";
                return (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-zinc-100 bg-zinc-50 p-2 dark:border-white/5 dark:bg-[#101014]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Store className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-semibold">{c.name}</p>
                        <span className={`mt-0.5 inline-block rounded-full px-1.5 py-0.5 text-[9px] font-bold ${statusColor}`}>
                          {statusLabel}
                        </span>
                      </div>
                    </div>
                    {picked ? (
                      <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Recogido
                      </span>
                    ) : isReady ? (
                      <button
                        onClick={() => handleMarkCommercePickup(c.id)}
                        disabled={markCommercePickupMutation.isPending}
                        aria-label={`Marcar retiro en ${c.name || "el comercio"}`}
                        className="flex h-9 shrink-0 items-center gap-1 rounded-lg bg-brand px-3 text-[11px] font-bold text-zinc-950 transition-all hover:brightness-110 active:scale-[0.97] disabled:opacity-60"
                      >
                        {markCommercePickupMutation.isPending ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Package className="h-3 w-3" aria-hidden="true" />
                        )}
                        Recoger
                      </button>
                    ) : (
                      <span className="shrink-0 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                        En preparación
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {delivered && (
          <section className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4 text-center dark:border-emerald-500/20 dark:bg-emerald-500/10">
            <CheckCircle className="mx-auto mb-1.5 h-7 w-7 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <p className="text-[13px] font-bold text-zinc-900 dark:text-zinc-100">Entrega completada</p>
            <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-300">
              Ganancia acreditada: ${earningAmount}
            </p>
          </section>
        )}

        {order.status === "cancelled" && (
          <section className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-center dark:border-rose-500/25 dark:bg-rose-500/10">
            <p className="text-[12px] font-bold text-rose-700 dark:text-rose-300">Pedido cancelado</p>
          </section>
        )}
      </div>

      {/* Acciones fijas */}
      <div className="shrink-0 border-t border-zinc-200/80 bg-white/95 px-3 py-2.5 backdrop-blur-xl dark:border-white/10 dark:bg-[#101014]/95">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(`/driver/chat/${id}`)}
            aria-label="Abrir chat del pedido"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-white/10 dark:bg-[#15151A] dark:text-zinc-300"
          >
            <MessageCircle className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
          {delivered ? (
            <button
              type="button"
              onClick={() => navigate("/driver/history")}
              className="h-11 flex-1 rounded-xl bg-brand text-[13px] font-bold text-zinc-950 transition-all hover:brightness-110 active:scale-[0.99]"
            >
              Ver historial
            </button>
          ) : (
            primaryAction ?? <div className="flex-1" />
          )}
        </div>
      </div>
    </DriverLayout>
  );
}
