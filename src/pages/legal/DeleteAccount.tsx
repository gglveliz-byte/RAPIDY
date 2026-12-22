/**
 * @file DeleteAccount.tsx
 * @description Portal público de Eliminación de Cuenta y Datos Personales (Rapidy Ecuador 🇪🇨).
 * Registra una solicitud con folio conforme a la Ley Orgánica de Protección de Datos Personales (LOPDP
 * Art. 15), las directivas de Google Play (Data Deletion Policy) y la conservación legal de registros
 * fiscales/transaccionales. El flujo autenticado anonimiza el perfil y desactiva la cuenta.
 * Sistema de Diseño: Dark Velvet (#0E0E12), fondo #F7F7FA, acentos Flame Orange (#FF6A00) y botones rose-600.
 */

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  ArrowLeft,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Lock,
  Phone,
  User,
  HelpCircle,
  Copy,
  Check,
  Clock,
  FileSpreadsheet,
  Layers,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { trpcMutate } from "@/hooks/useDeliveryData";
import {
  COMPANY_DOMICILE,
  COMPANY_LEGAL_NAME,
  COMPANY_RUC,
  LEGAL_CONTACT_PHONE_DISPLAY,
  LEGAL_CONTACT_TEL,
} from "@contracts/privacy-contacts";
import { parsePhone } from "@contracts/phone";

interface DeletionRecord {
  ticketId: string;
  fullName: string;
  phone: string;
  role: string;
  reason: string;
  requestedAt: string;
  status: "pendiente" | "en_proceso";
  legalBasis: string;
}

export default function DeleteAccount() {
  const navigate = useNavigate();

  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    role: "customer",
    reasonCategory: "privacy",
    reasonDetails: "",
    confirmCheck: false,
  });

  const [ticketResult, setTicketResult] = useState<DeletionRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [showFaq, setShowFaq] = useState<string | null>("sri");
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!form.fullName.trim() || !form.phone.trim() || !form.confirmCheck) return;
    const phone = parsePhone(form.phone);
    if (!phone) { setError("Ingresa el celular registrado con su código de país."); return; }

    setLoading(true);
    setError("");
    try {
      const result = await trpcMutate<{
        success: boolean;
        ticketId?: string;
        requestedAt?: string;
      }>("customer.requestDeletion", {
        phone: phone.number,
        fullName: form.fullName.trim(),
        role: form.role,
        reason: `${form.reasonCategory}${
          form.reasonDetails ? `: ${form.reasonDetails.trim()}` : ""
        }`,
      });

      if (!result?.success || !result.ticketId) throw new Error("No pudimos confirmar el registro. Contáctanos al " + LEGAL_CONTACT_PHONE_DISPLAY + " si el problema continúa.");
      const newRecord: DeletionRecord = {
        ticketId: result.ticketId,
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        role: form.role,
        reason: `${form.reasonCategory}${
          form.reasonDetails ? `: ${form.reasonDetails.trim()}` : ""
        }`,
        requestedAt: result?.requestedAt ?? new Date().toISOString(),
        status: "pendiente",
        legalBasis: "LOPDP Ecuador (Art. 15) & Google Play Data Deletion Policy",
      };
      setTicketResult(newRecord);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "";
      setError(message || "No pudimos registrar la solicitud. Inténtalo de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopyTicket = (ticket: string) => {
    if (!navigator?.clipboard?.writeText) return;
    void navigator.clipboard.writeText(ticket).then(() => {
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
    }).catch(() => { /* portapapeles no disponible */ });
  };

  return (
    <div className="mobile-container max-w-2xl mx-auto bg-surface min-h-screen pb-16 font-sans">
      {/* Cabecera Fija Dark Velvet */}
      <header className="sticky top-0 z-30 bg-ink border-b border-white/10 px-4 pt-4 pb-4 shadow-md">
        <div className="flex items-center justify-between mb-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="text-white/80 hover:text-white flex items-center gap-1.5 transition-colors touch-target"
            aria-label="Volver"
          >
            <ArrowLeft className="w-5 h-5" />
            <span className="text-xs font-semibold">Volver</span>
          </button>
          <div className="inline-flex items-center gap-1.5 bg-white/10 border border-white/15 px-2.5 py-1 rounded-full">
            <span className="w-2 h-2 rounded-full bg-brand animate-pulse" />
            <span className="text-[11px] font-bold text-white tracking-wide">
              LOPDP Ecuador 🇪🇨 & Google Play
            </span>
          </div>
        </div>
        <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
          <Trash2 className="w-5 h-5 text-brand" />
          Eliminación de Cuenta y Supresión de Datos
        </h1>
        <p className="text-white/70 text-xs mt-0.5">
          Derecho de Supresión • Ley Orgánica de Protección de Datos Personales del Ecuador
        </p>
      </header>

      {/* Contenido Principal */}
      <main className="px-4 pt-4 space-y-4">
        <section className="rounded-2xl border border-orange-200 dark:border-brand/30 bg-orange-50 dark:bg-brand/10 p-4 text-sm text-zinc-800 dark:text-zinc-200" aria-label="Contacto para eliminación de datos">
          <h2 className="font-bold">Contacto para eliminar tu cuenta o datos</h2>
          <p className="mt-1">Puedes usar el formulario o llamar al <a className="font-semibold underline" href={LEGAL_CONTACT_TEL}>{LEGAL_CONTACT_PHONE_DISPLAY}</a>. Si tienes un folio, inclúyelo. No envíes contraseñas ni códigos.</p>
          <p className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-300">
            Si tienes una sesión de cliente iniciada, también puedes eliminar tu cuenta desde tu{" "}
            <Link to="/profile" className="font-semibold underline">Perfil</Link>.
          </p>
          <p className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-300">Responsable: {COMPANY_LEGAL_NAME} • RUC {COMPANY_RUC} • {COMPANY_DOMICILE}</p>
        </section>
        {/* Banner de Garantía Legal */}
        <section className="bg-white dark:bg-[#16161B] rounded-3xl p-4 border border-gray-200/80 dark:border-white/10 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-300" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-gray-950 dark:text-zinc-50">Aviso Legal sobre Eliminación de Cuenta y Datos</h2>
              <p className="text-xs text-gray-600 dark:text-zinc-300 mt-1 leading-relaxed">
                Conforme al <strong>Art. 15 de la LOPDP</strong> y a las directivas de{" "}
                <strong>Google Play</strong>, puedes solicitar la eliminación de tu cuenta y datos personales.
                Este formulario registra una <strong>solicitud con folio</strong>; no borra tus datos automáticamente.
                Las solicitudes se atienden en el plazo legal de hasta <strong>15 días</strong>.
              </p>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-gray-100 dark:border-white/10 grid grid-cols-2 gap-2 text-[11px]">
            <div className="bg-surface p-2.5 rounded-2xl border border-gray-200/60 dark:border-white/10">
              <span className="font-bold text-gray-900 dark:text-zinc-100 block mb-0.5">⏱️ Tiempo de Respuesta</span>
              <span className="text-gray-600 dark:text-zinc-300">Plazo legal de hasta 15 días para atender la solicitud.</span>
            </div>
            <div className="bg-surface p-2.5 rounded-2xl border border-gray-200/60 dark:border-white/10">
              <span className="font-bold text-gray-900 dark:text-zinc-100 block mb-0.5">🔒 Salvedad Legal</span>
              <span className="text-gray-600 dark:text-zinc-300">Registros fiscales y transaccionales por 7 años cuando aplique.</span>
            </div>
          </div>
        </section>

        {/* Estado: Éxito con Ticket o Formulario */}
        {ticketResult ? (
          <section className="bg-white dark:bg-[#16161B] rounded-3xl p-6 border border-gray-200/80 dark:border-white/10 shadow-sm text-center">
            <div className="w-14 h-14 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mx-auto mb-3 shadow-inner">
              <CheckCircle2 className="w-8 h-8 text-rose-600 dark:text-rose-400" />
            </div>
            <span className="inline-block bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full mb-2">
              Solicitud Registrada
            </span>
            <h2 className="text-lg font-bold text-gray-950 dark:text-zinc-50">Solicitud de Baja Registrada</h2>
            <p className="text-xs text-gray-600 dark:text-zinc-300 max-w-md mx-auto mt-1 leading-relaxed">
              Registramos la solicitud para <strong>{ticketResult.phone}</strong>. Guarda el folio: el registro no elimina tus datos automáticamente y se atenderá en el plazo legal de hasta 15 días.
            </p>

            {/* Código de Ticket */}
            <div className="mt-4 p-3.5 bg-ink rounded-2xl text-left border border-white/10">
              <div className="flex items-center justify-between text-[11px] text-white/60 mb-1">
                <span>Folio de solicitud (Ecuador)</span>
                <span className="text-brand font-mono font-semibold">Pendiente de revisión</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-base font-bold text-white tracking-wider">
                  {ticketResult.ticketId}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyTicket(ticketResult.ticketId)}
                  className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-medium flex items-center gap-1 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-brand" />
                      <span className="text-brand">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-white/80" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Resumen */}
            <div className="mt-4 bg-surface rounded-2xl p-3 text-left border border-gray-200/60 dark:border-white/10 space-y-1.5 text-xs">
              <div className="flex justify-between text-gray-700 dark:text-zinc-200">
                <span className="text-gray-500 dark:text-zinc-400">Titular:</span>
                <span className="font-semibold">{ticketResult.fullName}</span>
              </div>
              <div className="flex justify-between text-gray-700 dark:text-zinc-200">
                <span className="text-gray-500 dark:text-zinc-400">Rol:</span>
                <span className="capitalize font-medium">
                  {ticketResult.role === "customer"
                    ? "Cliente consumidor"
                    : ticketResult.role === "driver"
                    ? "Repartidor asociado"
                    : "Comercio aliado"}
                </span>
              </div>
              <div className="flex justify-between text-gray-700 dark:text-zinc-200">
                <span className="text-gray-500 dark:text-zinc-400">Fundamento:</span>
                <span className="font-semibold text-gray-900 dark:text-zinc-100">LOPDP Art. 15 y retención legal</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate("/home")}
              className="mt-5 w-full h-11 bg-ink hover:bg-black text-white text-xs font-semibold rounded-2xl transition-all shadow-xs"
            >
              Volver a la App
            </button>
          </section>
        ) : (
          <section className="bg-white dark:bg-[#16161B] rounded-3xl p-5 border border-gray-200/80 dark:border-white/10 shadow-xs">
            <div className="border-b border-gray-100 dark:border-white/10 pb-3 mb-4">
              <h3 className="text-sm font-bold text-gray-900 dark:text-zinc-100 flex items-center gap-2">
                <Lock className="w-4 h-4 text-brand" />
                Formulario de Solicitud de Supresión
              </h3>
              <p className="text-[11px] text-gray-500 dark:text-zinc-400 mt-0.5">
                Datos vinculados a tu cuenta registrada en Rapidy Ecuador.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Rol */}
              <div>
                <label className="text-xs font-bold text-gray-800 dark:text-zinc-200 block mb-1">
                  Rol de la cuenta *
                </label>
                <div className="relative">
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className="w-full h-11 px-3.5 pr-8 bg-white dark:bg-[#16161B] border border-gray-200 dark:border-white/10 rounded-2xl text-xs text-gray-900 dark:text-zinc-100 focus:border-brand focus:ring-1 focus:ring-brand outline-none appearance-none cursor-pointer"
                  >
                    <option value="customer">Cliente Consumidor (Comprador)</option>
                    <option value="driver">Repartidor Asociado (Driver / Courier)</option>
                    <option value="merchant">Comercio Aliado (Restaurante o Tienda)</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-gray-400 dark:text-zinc-400 absolute right-3 top-3.5 pointer-events-none" />
                </div>
              </div>

              {/* Nombre completo */}
              <div>
                <label className="text-xs font-bold text-gray-800 dark:text-zinc-200 block mb-1">
                  Nombre y Apellidos completos *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Ej. Carlos Patricio Mendoza Vera"
                    className="w-full h-11 pl-10 pr-3.5 border border-gray-200 dark:border-white/10 rounded-2xl text-xs text-gray-900 dark:text-zinc-100 focus:border-brand focus:ring-1 focus:ring-brand outline-none"
                  />
                  <User className="w-4 h-4 text-gray-400 dark:text-zinc-400 absolute left-3.5 top-3.5" />
                </div>
              </div>

              {/* Teléfono ecuatoriano */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-gray-800 dark:text-zinc-200 block">
                    Celular registrado *
                  </label>
                  <span className="text-[10px] text-gray-500 dark:text-zinc-400 font-mono">
                    Con código de país
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="0991234567 o +593991234567"
                    className="w-full h-11 pl-10 pr-3.5 border border-gray-200 dark:border-white/10 rounded-2xl text-xs text-gray-900 dark:text-zinc-100 focus:border-brand focus:ring-1 focus:ring-brand outline-none font-mono"
                  />
                  <Phone className="w-4 h-4 text-gray-400 dark:text-zinc-400 absolute left-3.5 top-3.5" />
                </div>
                {form.phone && !parsePhone(form.phone) && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-300 mt-1 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Ingresa un celular válido; si no es ecuatoriano, escríbelo con su código de país.
                  </p>
                )}
              </div>

              {/* Motivo de la baja */}
              <div>
                <label className="text-xs font-bold text-gray-800 dark:text-zinc-200 block mb-1">
                  Motivo de la solicitud *
                </label>
                <div className="relative mb-2">
                  <select
                    value={form.reasonCategory}
                    onChange={(e) => setForm({ ...form, reasonCategory: e.target.value })}
                    className="w-full h-11 px-3.5 pr-8 bg-white dark:bg-[#16161B] border border-gray-200 dark:border-white/10 rounded-2xl text-xs text-gray-900 dark:text-zinc-100 focus:border-brand focus:ring-1 focus:ring-brand outline-none appearance-none cursor-pointer"
                  >
                    <option value="privacy">Privacidad y supresión de datos (LOPDP)</option>
                    <option value="inactive">Ya no utilizo la aplicación</option>
                    <option value="service">Experiencia con entregas o pedidos</option>
                    <option value="device">Cambio de número o dispositivo</option>
                    <option value="other">Otro motivo particular</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-gray-400 dark:text-zinc-400 absolute right-3 top-3.5 pointer-events-none" />
                </div>
                <textarea
                  rows={2}
                  value={form.reasonDetails}
                  onChange={(e) => setForm({ ...form, reasonDetails: e.target.value })}
                  placeholder="Detalles adicionales (opcional)..."
                  className="w-full p-3 border border-gray-200 dark:border-white/10 rounded-2xl text-xs text-gray-900 dark:text-zinc-100 focus:border-brand focus:ring-1 focus:ring-brand outline-none resize-none"
                />
              </div>

              {/* Confirmación expresa */}
              <div className="p-3.5 bg-rose-50/70 dark:bg-rose-500/10 rounded-2xl border border-rose-200/80 dark:border-rose-500/30">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    id="confirmCheck"
                    required
                    checked={form.confirmCheck}
                    onChange={(e) => setForm({ ...form, confirmCheck: e.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded border-gray-300 dark:border-white/20 text-rose-600 dark:text-rose-400 focus:ring-rose-500 cursor-pointer"
                  />
                  <span className="text-[11px] text-gray-800 dark:text-zinc-200 leading-relaxed">
                    <strong>Solicitud de Eliminación (Art. 15 LOPDP):</strong> Declaro ser titular de la cuenta
                    o estar autorizado para solicitarla, y pido la eliminación de mi cuenta y datos personales.
                    Entiendo que esta solicitud se registra con un folio y se atiende en el plazo legal de hasta
                    15 días; que el flujo con sesión autenticada anonimiza datos de perfil/contacto y desactiva la
                    cuenta; y que ciertos registros (pedidos, chat, comprobantes o fiscales) pueden conservarse
                    por obligación legal o de seguridad.
                  </span>
                </label>
              </div>

              {/* Botón de Eliminación */}
              {error && (
                <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}
              <button
                type="submit"
                disabled={loading || !form.confirmCheck}
                className="w-full h-12 bg-rose-600 dark:bg-rose-500/15 hover:bg-rose-700 dark:hover:bg-rose-500/15 active:scale-[0.99] text-white font-bold rounded-2xl text-xs shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                {loading ? "Registrando solicitud..." : "Solicitar Eliminación de Cuenta"}
              </button>
            </form>
          </section>
        )}

        {/* Políticas de Transparencia de Datos Google Play y SRI */}
        <section className="bg-white dark:bg-[#16161B] rounded-3xl p-4 border border-gray-200/80 dark:border-white/10 shadow-xs space-y-2">
          <div className="flex items-center gap-2 mb-2 px-1">
            <HelpCircle className="w-4 h-4 text-brand" />
            <h3 className="text-xs font-bold text-gray-900 dark:text-zinc-100">
              Política de Transparencia de Datos • Ecuador
            </h3>
          </div>

          {/* Item 1 */}
          <div className="border border-gray-200/70 dark:border-white/10 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowFaq(showFaq === "deleted" ? null : "deleted")}
              className="w-full p-3 bg-gray-50/80 dark:bg-white/5 hover:bg-gray-100/80 dark:hover:bg-white/10 flex items-center justify-between text-left transition-colors"
            >
              <span className="text-xs font-semibold text-gray-800 dark:text-zinc-200 flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-brand" />
                ¿Qué hace el flujo de eliminación de cuenta?
              </span>
              {showFaq === "deleted" ? <ChevronUp className="w-4 h-4 text-gray-500 dark:text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-gray-500 dark:text-zinc-400" />}
            </button>
            {showFaq === "deleted" && (
              <div className="p-3 bg-white dark:bg-[#16161B] text-xs text-gray-600 dark:text-zinc-300 leading-relaxed border-t border-gray-100 dark:border-white/10 space-y-1">
                <p>• <strong>Formulario público:</strong> registra una solicitud con folio para revisión y contacto; no elimina datos de inmediato.</p>
                <p>• <strong>Baja con sesión autenticada:</strong> anonimiza nombre, teléfono y dirección del perfil, elimina el token de notificaciones y revoca las sesiones; la cuenta queda desactivada.</p>
                <p>• <strong>Otros registros:</strong> pedidos, chat, comprobantes de pago y registros de seguridad pueden conservarse cuando exista obligación legal, resolución de disputas o necesidad de seguridad.</p>
              </div>
            )}
          </div>

          {/* Item 2 */}
          <div className="border border-gray-200/70 dark:border-white/10 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowFaq(showFaq === "sri" ? null : "sri")}
              className="w-full p-3 bg-gray-50/80 dark:bg-white/5 hover:bg-gray-100/80 dark:hover:bg-white/10 flex items-center justify-between text-left transition-colors"
            >
              <span className="text-xs font-semibold text-gray-800 dark:text-zinc-200 flex items-center gap-2">
                <FileSpreadsheet className="w-3.5 h-3.5 text-brand" />
                Salvedad Tributaria Obligatoria (SRI Ecuador - 7 Años)
              </span>
              {showFaq === "sri" ? <ChevronUp className="w-4 h-4 text-gray-500 dark:text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-gray-500 dark:text-zinc-400" />}
            </button>
            {showFaq === "sri" && (
              <div className="p-3 bg-white dark:bg-[#16161B] text-xs text-gray-600 dark:text-zinc-300 leading-relaxed border-t border-gray-100 dark:border-white/10">
                <p>
                  Conforme al <strong>Código Tributario del Ecuador</strong> y las disposiciones del{" "}
                  <strong>Servicio de Rentas Internas (SRI)</strong>, la documentación fiscal y los
                  comprobantes de venta deben conservarse hasta <strong>7 años</strong>. Los registros
                  transaccionales vinculados pueden conservarse para cumplir obligaciones legales,
                  contables o de defensa en disputas.
                </p>
                <p className="mt-1.5 text-gray-500 dark:text-zinc-400 bg-gray-50 dark:bg-white/5 p-2 rounded-xl text-[11px]">
                  * Cuando corresponda, estos registros se conservan con acceso restringido y para fines
                  de cumplimiento legal, sin uso comercial.
                </p>
              </div>
            )}
          </div>

          {/* Item 3 */}
          <div className="border border-gray-200/70 dark:border-white/10 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowFaq(showFaq === "sla" ? null : "sla")}
              className="w-full p-3 bg-gray-50/80 dark:bg-white/5 hover:bg-gray-100/80 dark:hover:bg-white/10 flex items-center justify-between text-left transition-colors"
            >
              <span className="text-xs font-semibold text-gray-800 dark:text-zinc-200 flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-brand" />
                Plazos de Tramitación y Consulta (LOPDP)
              </span>
              {showFaq === "sla" ? <ChevronUp className="w-4 h-4 text-gray-500 dark:text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-gray-500 dark:text-zinc-400" />}
            </button>
            {showFaq === "sla" && (
              <div className="p-3 bg-white dark:bg-[#16161B] text-xs text-gray-600 dark:text-zinc-300 leading-relaxed border-t border-gray-100 dark:border-white/10 space-y-1.5">
                <p>
                  El plazo legal para responder solicitudes de derechos sobre datos personales es de hasta{" "}
                  <strong>15 días</strong> conforme a la LOPDP.
                </p>
                <p>
                  Para consultar o retirar una solicitud de eliminación, contáctanos al{" "}
                  <a href={LEGAL_CONTACT_TEL} className="text-brand font-semibold underline">
                    {LEGAL_CONTACT_PHONE_DISPLAY}
                  </a>{" "}
                  e indica tu folio si ya tienes uno.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Footer Google Play Policy */}
        <footer className="text-center pt-2 pb-6">
          <div className="inline-flex items-center gap-2 text-xs text-gray-500 dark:text-zinc-400 bg-white/80 dark:bg-white/10 border border-gray-200/80 dark:border-white/10 px-3.5 py-1.5 rounded-full shadow-xs">
            <ShieldCheck className="w-4 h-4 text-brand" />
            <span>URL pública de eliminación conforme a Google Play Data Safety • {COMPANY_LEGAL_NAME} • Rapidy Ecuador</span>
          </div>
          <p className="text-[10px] text-gray-400 dark:text-zinc-400 mt-2">
            RUC {COMPANY_RUC} • Contacto oficial:{" "}
            <a href={LEGAL_CONTACT_TEL} className="underline font-semibold">{LEGAL_CONTACT_PHONE_DISPLAY}</a>
          </p>
        </footer>
      </main>
    </div>
  );
}
