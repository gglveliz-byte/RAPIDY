/**
 * @archivo src/pages/legal/ConsumerProtection.tsx
 * @modulo Legal & Defensa del Consumidor
 * @proposito
 *   Guía de derechos del consumidor y registro de reclamo en la República del Ecuador.
 *   Provee información transparente sobre los derechos del consumidor bajo la Ley Orgánica
 *   de Defensa del Consumidor (LODC), canales directos a organismos estatales (Defensoría del
 *   Pueblo del Ecuador - DPE y Ministerio de Producción, Comercio Exterior, Inversiones y Pesca - MPCEIP),
 *   y un reclamo persistido en el backend con folio y revisión por soporte.
 *
 * @resumen_contenido
 *   - Cabecera fija Dark Velvet (#0E0E12) con borde border-white/10, botón volver y badge ecuatoriano.
 *   - Módulo informativo de derechos y marco legal ecuatoriano (LODC, DPE, MPCEIP, 1800-DEFENSA).
 *   - Registro de reclamo con validaciones para Cédula/RUC y móvil ecuatoriano (+593).
 *   - Persistencia en `legal_requests` con folio único y cola de revisión admin.
 *   - Aviso explícito de que el registro es en Rapidy y no sustituye canales oficiales.
 *   - Estética oficial Rapidy: Flame Orange (#FF6A00), tarjetas rounded-3xl / rounded-2xl y fondo #F7F7FA.
 *
 * @dependencias_externas
 *   - react (useState), react-router (useNavigate)
 *   - lucide-react (ArrowLeft, ExternalLink, MessageSquare, CheckCircle2, Phone, Building2, ShieldCheck, Scale, Clock, Send, AlertCircle, FileText)
 */

import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { trpcMutate } from "@/hooks/useDeliveryData";
import {
  COMPANY_DOMICILE,
  COMPANY_LEGAL_NAME,
  COMPANY_RUC,
  LEGAL_CONTACT_PHONE_DISPLAY,
  LEGAL_CONTACT_TEL,
} from "@contracts/privacy-contacts";
import {
  ArrowLeft,
  ExternalLink,
  MessageSquare,
  CheckCircle2,
  Phone,
  Building2,
  ShieldCheck,
  Scale,
  Send,
  AlertCircle,
  FileText,
} from "lucide-react";

interface ClaimFormState {
  name: string;
  idNumber: string;
  phone: string;
  email: string;
  orderId: string;
  incidentType: string;
  details: string;
}

interface LocalDraft {
  reference: string;
  createdAt: string;
  contact: string;
}

function maskContact(phone: string, email: string): string {
  const digits = phone.replace(/\D/g, "");
  const maskedPhone = digits.length <= 4 ? "****" : `****${digits.slice(-4)}`;
  if (!email) return maskedPhone;
  const [user, domain] = email.split("@");
  if (!domain) return `${maskedPhone} • ${email}`;
  return `${maskedPhone} • ${user.slice(0, 2)}***@${domain}`;
}

const INCIDENT_OPTIONS = [
  "Alimentos en mal estado o vencidos",
  "Demora extrema en la entrega",
  "Cobro no reconocido o diferencia de precio",
  "Faltante de productos en el pedido",
  "Pedido entregado a otra persona o extraviado",
  "Inconveniente de trato o seguridad con repartidor",
  "Otro motivo / Solicitud formal de mediación",
];

const LODC_RIGHTS = [
  { title: "Información Veraz y Clara", desc: "Precios finales en USD con subtotal de productos, costo de envío y total a pagar." },
  { title: "Calidad e Inocuidad", desc: "Alimentos preparados y productos en condiciones óptimas de empaque e higiene." },
  { title: "Reparación o Devolución", desc: "Reposición o reembolso coordinado manualmente con soporte cuando corresponda, conforme a la LODC." },
  { title: "Trato Equitativo y Digno", desc: "No discriminación y mediación transparente, oportuna e imparcial." },
];

export default function ConsumerProtection() {
  const navigate = useNavigate();

  const [form, setForm] = useState<ClaimFormState>({
    name: "",
    idNumber: "",
    phone: "",
    email: "",
    orderId: "",
    incidentType: INCIDENT_OPTIONS[0],
    details: "",
  });

  const [localDraft, setLocalDraft] = useState<LocalDraft | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErrorMessage(null);

    const cleanId = form.idNumber.trim();
    if (cleanId.length !== 10 && cleanId.length !== 13) {
      setErrorMessage("La cédula de identidad debe tener 10 dígitos o el RUC 13 dígitos.");
      return;
    }

    const cleanPhone = form.phone.trim().replace(/\s+/g, "");
    if (cleanPhone.length < 9) {
      setErrorMessage("Ingresa un número celular ecuatoriano válido (+593 o 09...).");
      return;
    }

    if (!form.details.trim() || form.details.trim().length < 15) {
      setErrorMessage("Por favor describe lo sucedido con mayor detalle (al menos 15 caracteres).");
      return;
    }

    setLoading(true);
    try {
      const result = await trpcMutate<{ success: boolean; ticketId: string; createdAt: string }>("legal.createClaim", {
        fullName: form.name.trim(),
        idNumber: cleanId,
        phone: cleanPhone,
        email: form.email.trim(),
        orderReference: form.orderId.trim(),
        incidentType: form.incidentType,
        details: form.details.trim(),
      });
      const createdAt = new Date(result.createdAt).toLocaleString("es-EC", {
        timeZone: "America/Guayaquil",
        dateStyle: "medium",
        timeStyle: "short",
      });
      setLocalDraft({
        reference: result.ticketId,
        createdAt,
        contact: maskContact(form.phone, form.email),
      });
    } catch (error) {
      setErrorMessage(error instanceof Error && error.message ? error.message : "No pudimos registrar tu reclamo. Inténtalo de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetForm = () => {
    setLocalDraft(null);
    setErrorMessage(null);
    setForm({ name: "", idNumber: "", phone: "", email: "", orderId: "", incidentType: INCIDENT_OPTIONS[0], details: "" });
  };

  return (
    <div className="min-h-screen bg-[#F7F7FA] dark:bg-[#0A0A0D] text-gray-900 dark:text-zinc-100 pb-16">
      {/* Cabecera Fija Dark Velvet Oficial */}
      <header className="sticky top-0 z-30 bg-[#0E0E12] border-b border-white/10 px-4 py-3 shadow-md">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Volver"
            className="flex items-center gap-1.5 text-white/90 hover:text-white transition-colors py-1 px-2 -ml-2 rounded-xl hover:bg-white/5 active:scale-95"
          >
            <ArrowLeft className="w-5 h-5 text-[#FF6A00]" />
            <span className="text-xs font-semibold">Volver</span>
          </button>
          <div className="flex items-center gap-1.5 bg-[#FF6A00]/15 border border-[#FF6A00]/30 px-3 py-1 rounded-full">
            <span className="text-sm">🇪🇨</span>
            <span className="text-[11px] font-bold text-[#FF6A00] tracking-wide uppercase">
              Protección al Consumidor 🇪🇨
            </span>
          </div>
        </div>
      </header>

      {/* Hero Banner Dark Velvet con acentos Flame Orange */}
      <div className="bg-[#0E0E12] text-white px-4 pt-6 pb-10 border-b border-white/10">
        <div className="max-w-2xl mx-auto space-y-2">
          <div className="inline-flex items-center gap-1.5 bg-white/10 backdrop-blur-xs px-2.5 py-1 rounded-lg text-[11px] text-white/90 font-medium">
            <Scale className="w-3.5 h-3.5 text-[#FF6A00]" />
            <span>República del Ecuador • LODC</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Defensa del Consumidor
          </h1>
          <p className="text-xs sm:text-sm text-gray-300 dark:text-zinc-300 leading-relaxed max-w-xl">
            Tus derechos como consumidor están amparados por la legislación ecuatoriana. Aquí puedes registrar tu reclamo en Rapidy para revisión de soporte y encontrar los canales oficiales de las entidades reguladoras nacionales.
          </p>
        </div>
      </div>

      {/* Contenedor Principal Superpuesto */}
      <main className="max-w-2xl mx-auto px-4 -mt-5 space-y-5">
        {/* Tarjeta 1: Marco Legal Ecuatoriano (LODC) */}
        <section className="bg-white dark:bg-[#16161B] rounded-3xl p-5 sm:p-6 shadow-sm border border-gray-100 dark:border-white/10 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#FF6A00]/10 border border-[#FF6A00]/25 flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5 text-[#FF6A00]" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-gray-900 dark:text-zinc-100">
                Ley Orgánica de Defensa del Consumidor (LODC)
              </h2>
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5">
                Marco regulatorio nacional aplicable a todas las transacciones en Rapidy Ecuador
              </p>
            </div>
          </div>
          <p className="text-xs text-gray-600 dark:text-zinc-300 leading-relaxed">
            Conforme a la <strong>Ley Orgánica de Defensa del Consumidor (LODC)</strong> y la Constitución del Ecuador, todo usuario de nuestra app goza de derechos fundamentales:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {LODC_RIGHTS.map((r) => (
              <div key={r.title} className="p-3 rounded-2xl bg-[#F7F7FA] dark:bg-[#0A0A0D] border border-gray-100 dark:border-white/10 flex items-start gap-2.5">
                <div className="w-2 h-2 rounded-full bg-[#FF6A00] mt-1.5 shrink-0" />
                <div className="text-[11px] text-gray-700 dark:text-zinc-200 leading-normal">
                  <strong className="text-gray-900 dark:text-zinc-100 block font-semibold">{r.title}</strong>
                  {r.desc}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Tarjeta 2: Organismos Oficiales de Protección del Estado Ecuatoriano */}
        <section className="bg-white dark:bg-[#16161B] rounded-3xl p-5 sm:p-6 shadow-sm border border-gray-100 dark:border-white/10 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0E0E12] text-[#FF6A00] flex items-center justify-center shrink-0 border border-white/10">
              <Building2 className="w-5 h-5 text-[#FF6A00]" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-gray-900 dark:text-zinc-100">
                Organismos Oficiales del Estado Ecuatoriano
              </h2>
              <p className="text-xs text-gray-500 dark:text-zinc-400">
                Instancias públicas de supervisión, tutela constitucional y mediación estatal
              </p>
            </div>
          </div>
          <p className="text-xs text-gray-600 dark:text-zinc-300 leading-relaxed">
            Si tras presentar tu reclamo no obtienes una solución satisfactoria, puedes acudir a las autoridades competentes del Ecuador:
          </p>

          <div className="space-y-3 pt-1">
            {/* Defensoría del Pueblo del Ecuador (DPE) */}
            <div className="p-4 rounded-2xl border border-gray-200/80 dark:border-white/10 bg-gradient-to-br from-white dark:from-[#1A1A1E] to-[#F7F7FA] dark:to-[#16161B] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-gray-900 dark:text-zinc-100">Defensoría del Pueblo del Ecuador (DPE)</span>
                    <span className="text-[10px] font-semibold bg-[#FF6A00]/15 text-[#FF6A00] px-2 py-0.5 rounded-full">
                      Tutela Constitucional
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 dark:text-zinc-300 mt-1">
                    Institución Nacional de Derechos Humanos encargada de tutelar los derechos de consumidores en todo el país.
                  </p>
                </div>
                <a
                  href="https://www.dpe.gob.ec"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#16161B] hover:bg-gray-50 dark:hover:bg-white/5 text-gray-800 dark:text-zinc-200 text-xs font-semibold rounded-xl border border-gray-300 dark:border-white/20 shadow-2xs transition-all shrink-0 hover:border-[#FF6A00] hover:text-[#FF6A00]"
                >
                  <span>Portal Oficial DPE</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#16161B] border border-gray-200 dark:border-white/10 text-xs">
                <div className="flex items-center gap-2 text-gray-700 dark:text-zinc-200">
                  <Phone className="w-4 h-4 text-[#FF6A00] shrink-0" />
                  <span className="text-[11px] sm:text-xs">
                    Línea Nacional Gratuita de Asesoría: <strong>1800-DEFENSA (1800 333 367)</strong>
                  </span>
                </div>
                <a href="tel:1800333367" className="text-[11px] font-bold text-[#FF6A00] hover:underline shrink-0 ml-2">
                  Llamar
                </a>
              </div>
            </div>

            {/* MPCEIP */}
            <div className="p-4 rounded-2xl border border-gray-200/80 dark:border-white/10 bg-gradient-to-br from-white dark:from-[#1A1A1E] to-[#F7F7FA] dark:to-[#16161B] space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-gray-900 dark:text-zinc-100 block">
                    Ministerio de Producción, Comercio Exterior, Inversiones y Pesca (MPCEIP)
                  </span>
                  <p className="text-[11px] text-gray-600 dark:text-zinc-300 mt-1">
                    Órgano rector del control comercial, metrología y cumplimiento de estándares de calidad en bienes y servicios.
                  </p>
                </div>
                <a
                  href="https://www.produccion.gob.ec/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#16161B] hover:bg-gray-50 dark:hover:bg-white/5 text-gray-800 dark:text-zinc-200 text-xs font-semibold rounded-xl border border-gray-300 dark:border-white/20 shadow-2xs transition-all shrink-0 hover:border-[#FF6A00] hover:text-[#FF6A00]"
                >
                  <span>Portal MPCEIP</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Tarjeta 3: Registro de reclamo del consumidor */}
        <section className="bg-white dark:bg-[#16161B] rounded-3xl p-5 sm:p-6 shadow-sm border border-gray-100 dark:border-white/10 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#FF6A00]/15 border border-[#FF6A00]/30 flex items-center justify-center shrink-0">
                <MessageSquare className="w-5 h-5 text-[#FF6A00]" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-gray-900 dark:text-zinc-100">Reclamo de consumidor</h2>
                <p className="text-xs text-gray-500 dark:text-zinc-400">Tu reclamo se registra en Rapidy con folio para revisión de soporte</p>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-1 text-[11px] text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-2.5 py-1 rounded-full font-medium">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Registro con folio</span>
            </div>
          </div>

          <div className="flex items-start gap-1.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-100">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Este formulario registra tu reclamo en Rapidy para revisión de soporte; no reemplaza la
              presentación ante una autoridad. Conserva tu folio y consulta el estado en Soporte. También
              puedes comunicarte al{" "}
              <a href={LEGAL_CONTACT_TEL} className="underline font-semibold">{LEGAL_CONTACT_PHONE_DISPLAY}</a>.
            </span>
          </div>

          {localDraft ? (
            <div className="p-6 rounded-2xl bg-orange-50/60 dark:bg-brand/10 border border-orange-200/80 dark:border-brand/30 text-center space-y-3">
              <div className="w-12 h-12 bg-[#FF6A00] text-white rounded-full flex items-center justify-center mx-auto shadow-md shadow-[#FF6A00]/25">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-zinc-100">Reclamo registrado</h3>
                <p className="text-xs text-gray-600 dark:text-zinc-300 mt-1 max-w-md mx-auto">
                  Recibimos tu reclamo en Rapidy con el folio de seguimiento. El equipo de soporte lo
                  revisará y responderá en el plazo legal de hasta 15 días.
                </p>
              </div>
              <div className="my-3 p-3 bg-white dark:bg-[#16161B] rounded-xl border border-orange-200 dark:border-brand/30 max-w-sm mx-auto shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400 block">
                  Folio de seguimiento
                </span>
                <span className="font-mono text-base font-extrabold text-[#FF6A00] tracking-wider block mt-0.5">
                  {localDraft.reference}
                </span>
              </div>
              <div className="text-[11px] text-gray-600 dark:text-zinc-300 space-y-1 max-w-md mx-auto">
                <p><strong>Contacto registrado:</strong> {localDraft.contact}</p>
                <p><strong>Fecha de registro:</strong> {localDraft.createdAt}</p>
                <p>
                  Tu reclamo queda guardado en Rapidy para seguimiento por soporte. Para consultar el
                  estado, usa Soporte en la app o comunícate al{" "}
                  <a href={LEGAL_CONTACT_TEL} className="underline font-semibold">{LEGAL_CONTACT_PHONE_DISPLAY}</a>.
                  Conoce también nuestra{" "}
                  <Link to="/politica-de-privacidad" className="underline font-semibold">Política de Privacidad</Link>.
                </p>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="px-5 py-2.5 bg-[#0E0E12] hover:bg-black text-white text-xs font-semibold rounded-xl shadow-xs transition-all active:scale-95"
                >
                  Registrar otro reclamo
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleClaimSubmit} className="space-y-4 pt-1">
              {errorMessage && (
                <div className="p-3 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-semibold text-gray-700 dark:text-zinc-200 block mb-1">Nombres y Apellidos *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Ej. Juan Pérez Morejón"
                    className="w-full h-11 px-3.5 bg-[#F7F7FA] dark:bg-[#0A0A0D] border border-gray-200 dark:border-white/10 rounded-xl text-xs text-gray-900 dark:text-zinc-100 focus:bg-white dark:focus:bg-[#16161B] focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20 outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 dark:text-zinc-200 block mb-1">Cédula (10 dígitos) o RUC *</label>
                  <input
                    type="text"
                    required
                    maxLength={13}
                    value={form.idNumber}
                    onChange={(e) => setForm({ ...form, idNumber: e.target.value.replace(/\D/g, "") })}
                    placeholder="Ej. 1712345678 o RUC"
                    className="w-full h-11 px-3.5 bg-[#F7F7FA] dark:bg-[#0A0A0D] border border-gray-200 dark:border-white/10 rounded-xl text-xs text-gray-900 dark:text-zinc-100 focus:bg-white dark:focus:bg-[#16161B] focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20 outline-none transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-semibold text-gray-700 dark:text-zinc-200 block mb-1">Teléfono Celular (+593) *</label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="Ej. 0991234567 o +593 99..."
                    className="w-full h-11 px-3.5 bg-[#F7F7FA] dark:bg-[#0A0A0D] border border-gray-200 dark:border-white/10 rounded-xl text-xs text-gray-900 dark:text-zinc-100 focus:bg-white dark:focus:bg-[#16161B] focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20 outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 dark:text-zinc-200 block mb-1">Correo Electrónico (opcional)</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="correo@ejemplo.com"
                    className="w-full h-11 px-3.5 bg-[#F7F7FA] dark:bg-[#0A0A0D] border border-gray-200 dark:border-white/10 rounded-xl text-xs text-gray-900 dark:text-zinc-100 focus:bg-white dark:focus:bg-[#16161B] focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20 outline-none transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-semibold text-gray-700 dark:text-zinc-200 block mb-1">N° de Pedido o Comercio</label>
                  <input
                    type="text"
                    value={form.orderId}
                    onChange={(e) => setForm({ ...form, orderId: e.target.value })}
                    placeholder="Ej. #RP-1048 o Local"
                    className="w-full h-11 px-3.5 bg-[#F7F7FA] dark:bg-[#0A0A0D] border border-gray-200 dark:border-white/10 rounded-xl text-xs text-gray-900 dark:text-zinc-100 focus:bg-white dark:focus:bg-[#16161B] focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20 outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 dark:text-zinc-200 block mb-1">Tipo de Incidencia *</label>
                  <select
                    value={form.incidentType}
                    onChange={(e) => setForm({ ...form, incidentType: e.target.value })}
                    className="w-full h-11 px-3 bg-[#F7F7FA] dark:bg-[#0A0A0D] border border-gray-200 dark:border-white/10 rounded-xl text-xs text-gray-900 dark:text-zinc-100 focus:bg-white dark:focus:bg-[#16161B] focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20 outline-none transition-all"
                  >
                    {INCIDENT_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-zinc-200 block mb-1">Descripción Detallada de los Hechos *</label>
                <textarea
                  rows={4}
                  required
                  value={form.details}
                  onChange={(e) => setForm({ ...form, details: e.target.value })}
                  placeholder="Explica detalladamente lo sucedido con el pedido, comercio o repartidor..."
                  className="w-full p-3.5 bg-[#F7F7FA] dark:bg-[#0A0A0D] border border-gray-200 dark:border-white/10 rounded-xl text-xs text-gray-900 dark:text-zinc-100 focus:bg-white dark:focus:bg-[#16161B] focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20 outline-none transition-all resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 bg-[#FF6A00] hover:bg-[#e65f00] disabled:opacity-50 text-white text-xs sm:text-sm font-bold rounded-2xl shadow-md shadow-[#FF6A00]/25 transition-all flex items-center justify-center gap-2 active:scale-[0.99]"
              >
                <Send className="w-4 h-4" />
                <span>{loading ? "Enviando reclamo…" : "Enviar reclamo"}</span>
              </button>

              <div className="flex items-start justify-center gap-2 pt-1 text-gray-500 dark:text-zinc-400 text-[11px]">
                <FileText className="w-3.5 h-3.5 text-[#FF6A00] shrink-0 mt-0.5" />
                <span>
                  Tus datos se guardan en Rapidy únicamente para gestionar este reclamo y cumplir la LOPDP.
                </span>
              </div>
            </form>
          )}
        </section>

        {/* Tarjeta 4: Aviso de alcance del formulario */}
        <section className="bg-gradient-to-r from-[#0E0E12] to-[#1B1B22] text-white rounded-3xl p-5 shadow-sm border border-white/10 flex flex-col sm:flex-row items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FF6A00]/15 border border-[#FF6A00]/30 flex items-center justify-center shrink-0 text-[#FF6A00]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="text-center sm:text-left space-y-1">
            <h3 className="text-xs sm:text-sm font-bold text-white">Registro y canales oficiales</h3>
            <p className="text-[11px] sm:text-xs text-gray-300 dark:text-zinc-300 leading-relaxed">
              Tu reclamo queda registrado en Rapidy para revisión de soporte. También puedes presentarlo
              ante la Defensoría del Pueblo o la autoridad competente, o comunicarte al{" "}
              <a href={LEGAL_CONTACT_TEL} className="underline font-semibold text-white">{LEGAL_CONTACT_PHONE_DISPLAY}</a>{" "}
              o acude a los organismos oficiales listados en esta página.
            </p>
          </div>
        </section>

        {/* Footer institucional */}
        <footer className="text-center pt-2 pb-6 space-y-1">
          <p className="text-[11px] text-gray-400 dark:text-zinc-400">
            {COMPANY_LEGAL_NAME} • Rapidy Ecuador • RUC {COMPANY_RUC} • Domicilio: {COMPANY_DOMICILE}
          </p>
          <p className="text-[10px] text-gray-400 dark:text-zinc-400">
            Contacto oficial:{" "}
            <a href={LEGAL_CONTACT_TEL} className="underline font-semibold">{LEGAL_CONTACT_PHONE_DISPLAY}</a>{" "}
            • Operaciones bajo legislación de comercio electrónico y LODC de la República del Ecuador
          </p>
          <p className="text-[10px] text-gray-400 dark:text-zinc-400">
            Orientación conforme a la Ley Orgánica de Defensa del Consumidor (LODC)
          </p>
        </footer>
      </main>
    </div>
  );
}
