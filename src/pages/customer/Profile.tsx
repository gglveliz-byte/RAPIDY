/**
 * @archivo src/pages/customer/Profile.tsx
 * @modulo 02-customer-profile (Perfil, Domicilio e Historial de Clientes)
 * @proposito
 *   Pantalla de perfil de cliente para Rapidy.
 *   Diseñada con cabecera superior fixed Dark Velvet, botón de cierre de sesión integrado
 *   en el encabezado, tarjeta de presentación del cliente, editor de domicilio con GPS Nominatim,
 *   vista previa del historial de pedidos con modal completo deslizable y marco legal.
 *
 * @resumen_contenido
 *   - Componente `CustomerProfile`: Datos del cliente, botón de logout en cabecera fixed,
 *     editor de dirección, vista previa de última orden, modal de historial y enlaces legales.
 *
 * @dependencias_internas
 *   - `CustomerBottomNav` (@/components/CustomerBottomNav)
 *   - `useCustomerSession` (@/hooks/useCustomerSession)
 *   - `useCustomerOrders`, `useUpdateCustomerProfile` (@/hooks/useDeliveryData)
 *   - `getAddressFromCoords` (@/lib/locationUtils)
 *   - `ProfileOrdersModal` (./components/ProfileOrdersModal)
 *   - `ThemeToggle` (@/components/ThemeToggle)
 *   - `useTheme` (@/hooks/useTheme)
 *
 * @dependencias_externas
 *   - `react` (`useState`)
 *   - `react-router` (`useNavigate`)
 *   - `lucide-react` (`User`, `Phone`, `MapPin`, `ShoppingBag`, `ChevronRight`, `LogOut`, `Navigation`, `Pencil`, `Check`, `X`, `Shield`, `Undo2`, `Trash2`, `Sparkles`, `Clock`, `Sun`, `Moon`)
 *
 * @tablas_bd_o_redis
 *   - PostgreSQL (Neon): `customers`, `orders`
 */

import { SupportLink } from "@/pages/Support";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import {
  AlertTriangle,
  User,
  Phone,
  MapPin,
  ShoppingBag,
  ChevronRight,
  LogOut,
  Navigation,
  Pencil,
  Check,
  X,
  Shield,
  Undo2,
  Trash2,
  Sparkles,
  Clock,
  Loader2,
} from "lucide-react";
import { useCustomerSession } from "@/hooks/useCustomerSession";
import { trpcMutate, useCustomerOrders, useUpdateCustomerProfile } from "@/hooks/useDeliveryData";
import { CustomerBottomNav } from "@/components/CustomerBottomNav";
import { getAddressFromCoords } from "@/lib/locationUtils";
import { ProfileOrdersModal } from "./components/ProfileOrdersModal";
import { getOrderStatusMeta } from "@contracts/orderStatus";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function CustomerProfile() {
  const navigate = useNavigate();
  const { customer, login, logout, isAuthenticated } = useCustomerSession();
  const [editingAddress, setEditingAddress] = useState(false);
  const [editAddress, setEditAddress] = useState("");
  const [geoLoading, setGeoLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showAllOrdersModal, setShowAllOrdersModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const deleteDialogRef = useRef<HTMLDivElement>(null);

  const customerId = customer?.id ?? 0;
  const { data: orders, loading: ordersLoading, error: ordersError, refresh: refreshOrders } =
    useCustomerOrders(customerId);
  const updateCustomerProfile = useUpdateCustomerProfile();

  const closeDeleteModal = () => {
    if (deletingAccount) return;
    setShowDeleteModal(false);
    setDeleteConfirm(false);
    setDeleteError("");
  };

  useEffect(() => {
    if (!showDeleteModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deletingAccount) {
        setShowDeleteModal(false);
        setDeleteConfirm(false);
        setDeleteError("");
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    deleteDialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showDeleteModal, deletingAccount]);

  const handleDeleteAccount = async () => {
    if (!customer || !deleteConfirm || deletingAccount) return;
    setDeletingAccount(true);
    setDeleteError("");
    try {
      await trpcMutate("customer.deleteAccount", {});
      setShowDeleteModal(false);
      toast.success("Tu cuenta fue eliminada y tu sesión se cerró.");
      void logout();
      navigate("/customer-login", { replace: true });
    } catch (err: unknown) {
      setDeleteError(err instanceof Error && err.message ? err.message : "No pudimos eliminar tu cuenta. Inténtalo de nuevo.");
      setDeletingAccount(false);
    }
  };

  if (!isAuthenticated || !customer) {
    return (
      <div className="mobile-container bg-surface dark:bg-[#0E0E12] min-h-screen flex flex-col items-center justify-center px-6 text-center select-none pb-safe-nav">
        <div className="w-20 h-20 rounded-full bg-orange-50 dark:bg-brand/10 border border-orange-100 dark:border-brand/20 flex items-center justify-center mb-4 shadow-xs">
          <User className="w-10 h-10 text-brand" />
        </div>
        <h2 className="text-xl font-black text-zinc-900 dark:text-white mb-2">Inicia sesión en Rapidy</h2>
        <p className="text-zinc-500 dark:text-zinc-400 text-sm max-w-[260px] mb-6">
          Registrate o ingresa con tu número de celular para realizar pedidos
        </p>
        <button
          onClick={() => navigate("/register")}
          className="h-12 px-8 bg-brand hover:bg-brand-strong text-white font-bold rounded-2xl shadow-md shadow-brand/30 active:scale-95 transition-all cursor-pointer"
        >
          Crear cuenta
        </button>

        <CustomerBottomNav active="profile" />
      </div>
    );
  }

  const handleGetLocation = async () => {
    if (!navigator.geolocation) {
      toast.error("Tu navegador no soporta geolocalización.");
      return;
    }
    setGeoLoading(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 })
      );
      const addr = await getAddressFromCoords(pos.coords.latitude, pos.coords.longitude);
      setEditAddress(addr);
    } catch {
      toast.error("No pudimos obtener tu ubicación. Escríbela manualmente.");
    } finally {
      setGeoLoading(false);
    }
  };

  const startEditing = () => {
    setEditAddress(customer.address);
    setEditingAddress(true);
  };

  const cancelEditing = () => {
    setEditingAddress(false);
    setEditAddress("");
  };

  const saveAddress = async () => {
    if (saving) return;
    if (!editAddress.trim()) {
      toast.error("Ingresa una dirección válida.");
      return;
    }
    setSaving(true);
    try {
      await updateCustomerProfile.mutateAsync({ address: editAddress.trim() });
      login({ ...customer, address: editAddress.trim() });
      setEditingAddress(false);
      toast.success("Dirección actualizada.");
    } catch (err: any) {
      toast.error(err?.message || "No pudimos guardar la dirección.");
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/customer-login", { replace: true });
  };

  const ordersList = orders || [];
  const previewOrders = ordersList.slice(0, 2);

  return (
    <div className="mobile-container bg-surface dark:bg-[#0E0E12] min-h-screen text-zinc-900 dark:text-white pb-32 select-none">
      {/* 1. Cabecera Fija Dark Velvet (Fixed Top Header con datos del cliente y salir) */}
      <header className="fixed top-0 left-0 right-0 max-w-[480px] mx-auto z-40 bg-ink/95 dark:bg-ink/95 backdrop-blur-2xl border-b border-white/10 dark:border-white/10 shadow-xl px-4 pt-safe pb-2.5 transition-all flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-brand ring-1 ring-brand/40 shadow-xs shrink-0">
            <User className="w-4 h-4 text-brand" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <span className="text-xs sm:text-sm font-black text-white tracking-tight truncate">
                {customer.firstName} {customer.lastName}
              </span>
              <Sparkles className="w-3 h-3 text-brand shrink-0" />
            </div>
            <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-zinc-400 font-medium truncate">
              <Phone className="w-3 h-3 text-brand shrink-0" />
              <span className="truncate">{customer.phone}</span>
            </div>
          </div>
        </div>

        {/* Acciones de cabecera: ThemeToggle + Salir */}
        <div className="flex items-center gap-2 shrink-0 ml-2">
          <ThemeToggle size="sm" />
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 hover:text-red-300 text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-xs shrink-0"
            aria-label="Cerrar sesión"
          >
            <LogOut className="w-3.5 h-3.5 stroke-[2.2]" />
            <span>Salir</span>
          </button>
        </div>
      </header>

      {/* 2. Contenido desplazable por detrás de la cabecera fija */}
      <div className="px-4 pt-[calc(env(safe-area-inset-top,0px)+68px)] space-y-4">
        {/* Tarjeta de Dirección de Entrega con Edición / GPS */}
        <div className="bg-white dark:bg-[#1A1A1E] rounded-2xl border border-zinc-100 dark:border-white/10 shadow-[0_4px_16px_rgba(0,0,0,0.05)] dark:shadow-none p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
              Dirección de entrega
            </span>
            {!editingAddress && (
              <button
                onClick={startEditing}
                className="w-7 h-7 rounded-lg bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-100 dark:border-white/10 flex items-center justify-center text-zinc-500 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
                aria-label="Editar dirección"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {editingAddress ? (
            <div>
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-brand mt-1 shrink-0" />
                <textarea
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  rows={2}
                  className="flex-1 text-xs sm:text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-white/15 rounded-xl p-2.5 focus:border-brand focus:ring-1 focus:ring-brand outline-none resize-none text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
                  placeholder="Ingresa tu dirección completa"
                />
              </div>
              <button
                type="button"
                onClick={handleGetLocation}
                disabled={geoLoading}
                className="mt-2 w-full h-8 border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-800/80 rounded-xl text-xs text-zinc-700 dark:text-zinc-200 font-semibold flex items-center justify-center gap-2 hover:bg-zinc-50 dark:hover:bg-zinc-800 active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer shadow-xs"
              >
                <Navigation className="w-3.5 h-3.5 text-brand" />
                {geoLoading ? "Obteniendo ubicación..." : "Usar mi ubicación GPS actual"}
              </button>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={saveAddress}
                  disabled={saving}
                  className="flex-1 h-8 bg-brand hover:bg-brand-strong text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1 shadow-sm shadow-brand/30 transition-all cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  {saving ? "Guardando..." : "Guardar"}
                </button>
                <button
                  onClick={cancelEditing}
                  className="h-8 px-3 border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-xs font-semibold rounded-xl flex items-center justify-center gap-1 transition-all cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-xs sm:text-sm text-zinc-700 dark:text-zinc-200">
              <MapPin className="w-4 h-4 text-brand mt-0.5 shrink-0" />
              <span className="font-semibold text-zinc-900 dark:text-white">{customer.address || "Sin dirección guardada"}</span>
            </div>
          )}
        </div>

        {/* Sección de Historial de Pedidos (Preview + Botón de Modal) */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-base font-black text-zinc-900 dark:text-white tracking-tight">
              Historial de pedidos
            </h2>
            {ordersList.length > 0 && (
              <button
                onClick={() => setShowAllOrdersModal(true)}
                className="text-xs font-bold text-brand hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                <span>Ver todos ({ordersList.length})</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {ordersLoading ? (
            <div className="bg-white dark:bg-[#1A1A1E] rounded-2xl border border-zinc-100 dark:border-white/10 shadow-sm p-5">
              <div className="h-14 bg-zinc-100 dark:bg-zinc-800 rounded-xl animate-pulse" />
            </div>
          ) : ordersError ? (
            <div className="bg-white dark:bg-[#1A1A1E] rounded-2xl border border-rose-100 dark:border-rose-950/40 shadow-sm p-5 text-center">
              <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">No pudimos cargar tus pedidos</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">{ordersError.message}</p>
              <button
                onClick={() => refreshOrders()}
                className="mt-3 h-10 px-4 bg-brand text-white text-xs font-bold rounded-xl"
              >
                Reintentar
              </button>
            </div>
          ) : ordersList.length === 0 ? (
            <div className="bg-white dark:bg-[#1A1A1E] rounded-2xl border border-zinc-100 dark:border-white/10 shadow-[0_2px_12px_rgba(0,0,0,0.04)] dark:shadow-none p-6 text-center">
              <ShoppingBag className="w-10 h-10 text-zinc-300 dark:text-zinc-600 mx-auto mb-2" />
              <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">No tienes pedidos aún</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {previewOrders.map((order: any) => {
                const meta = getOrderStatusMeta(order.status);
                return (
                  <button
                    key={order.id}
                    onClick={() => navigate(`/order/${order.id}`)}
                    className="w-full bg-white dark:bg-[#1A1A1E] rounded-2xl border border-zinc-100 dark:border-white/10 shadow-[0_2px_12px_rgba(0,0,0,0.04)] dark:shadow-none p-3.5 flex items-center justify-between text-left hover:border-brand/40 hover:shadow-md transition-all group cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-zinc-900 dark:text-white group-hover:text-brand transition-colors">
                          Pedido #{order.id}
                        </span>
                        <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
                          {meta.shortLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-zinc-400 mt-1">
                        <Clock className="w-3.5 h-3.5 text-zinc-400" />
                        <span>
                          {new Date(order.createdAt).toLocaleDateString("es-ES", {
                            day: "numeric",
                            month: "short",
                          })}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-brand">${parseFloat(order.total || "0").toFixed(2)}</span>
                      <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-brand transition-colors" />
                    </div>
                  </button>
                );
              })}

              {ordersList.length > 2 && (
                <button
                  onClick={() => setShowAllOrdersModal(true)}
                  className="w-full py-2.5 px-4 bg-white dark:bg-[#1A1A1E] border border-zinc-200/80 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/5 rounded-2xl text-xs font-bold text-zinc-700 dark:text-zinc-200 flex items-center justify-center gap-1.5 shadow-xs transition-all cursor-pointer"
                >
                  <span>Ver los {ordersList.length} pedidos anteriores</span>
                  <ChevronRight className="w-3.5 h-3.5 text-brand" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Información y Marco Legal */}
        <div>
          <h2 className="text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-2">
            Información y Marco Legal
          </h2>
          <div className="bg-white dark:bg-[#1A1A1E] rounded-2xl border border-zinc-100 dark:border-white/10 shadow-[0_2px_12px_rgba(0,0,0,0.04)] dark:shadow-none divide-y divide-zinc-100 dark:divide-white/5 overflow-hidden">
            <button
              onClick={() => navigate("/legal")}
              className="w-full p-3.5 flex items-center justify-between text-left hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Shield className="w-4 h-4 text-brand" />
                <span className="text-xs sm:text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                  Centro Legal y Privacidad
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400" />
            </button>

            <button
              onClick={() => navigate("/boton-de-arrepentimiento")}
              className="w-full p-3.5 flex items-center justify-between text-left hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Undo2 className="w-4 h-4 text-brand" />
                <span className="text-xs sm:text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                  Devolución y Desistimiento (🇪🇨)
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400" />
            </button>

            <button
              onClick={() => {
                setDeleteConfirm(false);
                setDeleteError("");
                setShowDeleteModal(true);
              }}
              className="w-full p-3.5 flex items-center justify-between text-left hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Trash2 className="w-4 h-4 text-zinc-400" />
                <span className="text-xs sm:text-sm font-semibold text-zinc-500 dark:text-zinc-400">
                  Eliminar cuenta y datos
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400" />
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-lg px-4 pb-24"><SupportLink role="customer" /></div>

      {/* Modal Deslizable con Todos los Pedidos */}
      <ProfileOrdersModal
        isOpen={showAllOrdersModal}
        onClose={() => setShowAllOrdersModal(false)}
        orders={ordersList}
      />

      {/* Confirmación para eliminar la cuenta con sesión autenticada */}
      {showDeleteModal && (
        <div
          className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm select-none px-0 sm:px-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          tabIndex={-1}
          ref={deleteDialogRef}
          onClick={closeDeleteModal}
        >
          <div
            className="relative w-full max-w-[460px] max-h-[90dvh] overflow-y-auto rounded-t-[32px] sm:rounded-3xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-white/10 shadow-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-5 text-zinc-900 dark:text-white z-[131] animate-in slide-in-from-bottom-8 duration-200"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/25 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 id="delete-account-title" className="text-base font-black tracking-tight">Eliminar mi cuenta</h2>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">Esta acción cierra tu sesión</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDeleteModal}
                disabled={deletingAccount}
                aria-label="Cerrar confirmación"
                className="w-11 h-11 rounded-full bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 flex items-center justify-center transition-colors disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
              <p>
                Se <strong className="text-zinc-900 dark:text-white">anonimizarán</strong> tu nombre, teléfono y dirección,
                se desactivará tu cuenta, se eliminará el token de notificaciones y se revocarán todas tus sesiones.
              </p>
              <p>
                Los pedidos, mensajes de chat, comprobantes de pago o registros fiscales y de seguridad pueden
                conservarse cuando exista obligación legal, resolución de disputas o necesidad de seguridad.
              </p>
              <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3 text-[11px] text-amber-900 dark:text-amber-200">
                No podrás volver a iniciar sesión con esta cuenta. Si solo deseas solicitar la baja sin sesión,
                puedes usar el formulario público.
              </div>
            </div>

            <label
              htmlFor="delete-account-confirm"
              className="mt-4 flex items-start gap-2.5 rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/70 p-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
            >
              <input
                id="delete-account-confirm"
                type="checkbox"
                checked={deleteConfirm}
                disabled={deletingAccount}
                onChange={(event) => setDeleteConfirm(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-rose-600"
              />
              <span>Entiendo que esta acción es irreversible sobre mi perfil y confirmo que deseo eliminar mi cuenta.</span>
            </label>

            {deleteError && (
              <div role="alert" className="mt-3 p-3 rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 text-xs font-semibold text-rose-700 dark:text-rose-300">
                {deleteError}
              </div>
            )}

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={closeDeleteModal}
                disabled={deletingAccount}
                className="flex-1 min-h-11 rounded-2xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteAccount()}
                disabled={!deleteConfirm || deletingAccount}
                className="flex-1 min-h-11 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {deletingAccount ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Eliminando...
                  </>
                ) : (
                  "Eliminar mi cuenta"
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                closeDeleteModal();
                navigate("/eliminar-cuenta");
              }}
              disabled={deletingAccount}
              className="mt-3 w-full min-h-11 text-center text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 underline disabled:opacity-50"
            >
              Prefiero usar el formulario público sin sesión
            </button>
          </div>
        </div>
      )}

      {/* Navegación Inferior Flotante en Tema Oscuro (oculta cuando el modal de pedidos está abierto) */}
      {!showAllOrdersModal && !showDeleteModal && <CustomerBottomNav active="profile" />}
    </div>
  );
}
