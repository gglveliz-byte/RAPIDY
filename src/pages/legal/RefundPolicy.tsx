/**
 * @archivo src/pages/legal/RefundPolicy.tsx
 * @modulo Legal & Cumplimiento Regulatorio - Rapidy Ecuador
 * @proposito
 *   Presenta la Política de Cancelaciones y Reembolsos de Rapidy para la
 *   República del Ecuador, conforme a la Ley Orgánica de Defensa del Consumidor
 *   (LODC) y a los medios reales disponibles: efectivo y transferencia bancaria con
 *   validación manual, sin reembolsos automáticos, tarjetas ni billeteras.
 *
 * @resumen_contenido
 *   - Cabecera oficial Dark Velvet (#0E0E12) con badge tricolor ecuatoriano y border-white/10.
 *   - Pestañas interactivas: "Cancelación", "Incidencias", "Reintegros" y "Marco Legal".
 *   - Cancelación sin costo antes de preparación gastronómica o empaque en comercio.
 *   - Protocolo manual ante faltantes, derrames, empaque dañado y retraso logístico.
 *   - Reintegros coordinados manualmente con soporte en Dólares ($ USD), sin pasarelas
 *     ni plazos bancarios automáticos.
 *   - Moneda exclusiva: Dólares de los Estados Unidos de América ($ USD).
 *   - Acceso a la guía de Defensa del Consumidor y su registro de reclamo con folio.
 *
 * @dependencias_internas
 *   - Ninguna (Página legal modular autocontenida).
 *
 * @dependencias_externas
 *   - react (useState)
 *   - react-router (useNavigate)
 *   - lucide-react (ArrowLeft, Clock, CheckCircle2, ShieldCheck, AlertTriangle, ChevronRight,
 *     Landmark, Building2, DollarSign, FileText, BadgeCheck)
 */

import { useState } from "react";
import { useNavigate } from "react-router";
import {
  ArrowLeft,
  Clock,
  CheckCircle2,
  ShieldCheck,
  AlertTriangle,
  ChevronRight,
  Landmark,
  Building2,
  DollarSign,
  FileText,
  BadgeCheck,
} from "lucide-react";
import {
  COMPANY_DOMICILE,
  COMPANY_LEGAL_NAME,
  COMPANY_RUC,
  LEGAL_CONTACT_PHONE_DISPLAY,
  LEGAL_CONTACT_TEL,
} from "@contracts/privacy-contacts";

export default function RefundPolicy() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"cancelacion" | "incidencias" | "reintegros" | "legal">("cancelacion");

  return (
    <div className="mobile-container max-w-2xl mx-auto bg-[#F7F7FA] dark:bg-[#0A0A0D] min-h-screen pb-14 text-zinc-900 dark:text-zinc-100">
      {/* Cabecera oficial estilo Rapidy: Dark Velvet con borde translúcido */}
      <header className="bg-[#0E0E12] px-4 pt-4 pb-8 border-b border-white/10 shadow-xl">
        <div className="flex items-center justify-between mb-3">
          <button
            onClick={() => navigate(-1)}
            className="text-white/90 hover:text-white touch-target flex items-center gap-1.5 transition-colors cursor-pointer group"
            aria-label="Volver a la vista anterior"
          >
            <ArrowLeft className="w-5 h-5 group-hover:-translate-x-0.5 transition-transform" />
            <span className="text-sm font-semibold">Volver</span>
          </button>

          <div className="flex items-center gap-1.5 bg-[#FF6A00]/20 border border-[#FF6A00]/30 text-[#FF6A00] px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider">
            <span>🇪🇨</span>
            <span>Ecuador • LODC</span>
          </div>
        </div>

        <div className="flex items-center gap-2 mb-1">
          <span className="text-[10px] font-black tracking-widest uppercase bg-white/10 text-zinc-300 px-2 py-0.5 rounded-md">
            Garantía Rapidy
          </span>
          <span className="text-[11px] text-zinc-400 font-medium flex items-center gap-1">
            <DollarSign className="w-3 h-3 text-[#FF6A00]" />
            Dólares ($ USD)
          </span>
        </div>

        <h1 className="text-2xl font-black text-white tracking-tight">
          Cancelaciones y Reembolsos
        </h1>
        <p className="text-zinc-400 text-xs mt-0.5">
          Gestión de cancelaciones, incidencias y reembolsos manuales en USD
        </p>
      </header>

      {/* Contenedor superpuesto -mt-4 */}
      <main className="px-4 -mt-4 space-y-3.5">
        {/* Selector de pestañas interactivas */}
        <div className="bg-white dark:bg-[#16161B] rounded-2xl p-1.5 border border-zinc-200/80 dark:border-white/10 shadow-xs grid grid-cols-4 gap-1">
          <button
            onClick={() => setActiveTab("cancelacion")}
            className={`py-2 px-1 text-xs font-bold rounded-xl transition-all cursor-pointer text-center ${
              activeTab === "cancelacion"
                ? "bg-[#FF6A00] text-white shadow-xs"
                : "text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/10"
            }`}
          >
            Cancelación
          </button>
          <button
            onClick={() => setActiveTab("incidencias")}
            className={`py-2 px-1 text-xs font-bold rounded-xl transition-all cursor-pointer text-center ${
              activeTab === "incidencias"
                ? "bg-[#FF6A00] text-white shadow-xs"
                : "text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/10"
            }`}
          >
            Incidencias
          </button>
          <button
            onClick={() => setActiveTab("reintegros")}
            className={`py-2 px-1 text-xs font-bold rounded-xl transition-all cursor-pointer text-center ${
              activeTab === "reintegros"
                ? "bg-[#FF6A00] text-white shadow-xs"
                : "text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/10"
            }`}
          >
            Reintegros
          </button>
          <button
            onClick={() => setActiveTab("legal")}
            className={`py-2 px-1 text-xs font-bold rounded-xl transition-all cursor-pointer text-center ${
              activeTab === "legal"
                ? "bg-[#FF6A00] text-white shadow-xs"
                : "text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/10"
            }`}
          >
            Marco Legal
          </button>
        </div>

        {/* Tab 1: Cancelación */}
        {activeTab === "cancelacion" && (
          <div className="space-y-3">
            {/* Cancelación sin costo */}
            <div className="bg-white dark:bg-[#16161B] rounded-3xl p-5 border border-zinc-200/80 dark:border-white/10 border-l-4 border-l-[#FF6A00] shadow-xs">
              <div className="flex items-center gap-2 text-xs font-black text-zinc-900 dark:text-zinc-100 mb-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#FF6A00] shrink-0" />
                <span>Cancelación Antes de Preparación (Reembolso Manual en $ USD)</span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Puedes solicitar la cancelación sin cargo siempre que el pedido se encuentre en estado{" "}
                <strong className="text-zinc-900 dark:text-zinc-100">"Pendiente"</strong> o antes de que el comercio comience su preparación
                o empaque físico. Si pagaste por transferencia, el reintegro del monto abonado se coordina
                manualmente con soporte; no existe reembolso automático.
              </p>
            </div>

            {/* Cocina en proceso */}
            <div className="bg-white dark:bg-[#16161B] rounded-2xl p-5 border border-zinc-200/80 dark:border-white/10 border-l-4 border-l-amber-500 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-black text-zinc-900 dark:text-zinc-100 mb-1.5">
                <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                <span>Pedido en Preparación Gastronómica</span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Una vez que el establecimiento gastronómico inicia la cocción y preparación de alimentos a medida,
                por lo general no aplica la cancelación unilateral sin costo, conforme a las excepciones legales para
                bienes perecederos de consumo inmediato. Esto no limita tu derecho a reportar incidencias de calidad,
                higiene o entrega en mal estado, que se revisan caso por caso con soporte.
              </p>
            </div>

            {/* Cancelación por parte del local */}
            <div className="bg-white dark:bg-[#16161B] rounded-2xl p-5 border border-zinc-200/80 dark:border-white/10 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-black text-zinc-900 dark:text-zinc-100 mb-1.5">
                <Building2 className="w-4 h-4 text-[#FF6A00] shrink-0" />
                <span>Cancelación por Imposibilidad del Comercio</span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Si el local asociado carece de disponibilidad, agotó el stock de un platillo o no puede procesar el pedido
                por causas operativas, la orden puede cancelarse. Si ya habías pagado por transferencia, soporte coordina
                manualmente el reintegro del <strong className="text-zinc-900 dark:text-zinc-100">100% del monto abonado en $ USD</strong>;
                este reintegro no es automático ni inmediato.
              </p>
            </div>
          </div>
        )}

        {/* Tab 2: Incidencias */}
        {activeTab === "incidencias" && (
          <div className="space-y-3">
            <div className="bg-white dark:bg-[#16161B] rounded-3xl p-5 border border-zinc-200/80 dark:border-white/10 shadow-xs">
              <h3 className="text-xs font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                <BadgeCheck className="w-4 h-4 text-[#FF6A00]" />
                Protocolo ante irregularidades en la entrega
              </h3>
              <ul className="text-xs text-zinc-600 dark:text-zinc-300 space-y-2">
                <li className="p-3 bg-zinc-50 dark:bg-white/5 rounded-2xl border border-zinc-100 dark:border-white/10 flex items-start gap-2.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#FF6A00] mt-1.5 shrink-0" />
                  <div>
                    <strong className="text-zinc-900 dark:text-zinc-100 block mb-0.5">Producto o ítem faltante:</strong>
                    Repórtalo por Soporte con el detalle del pedido. Si se confirma el faltante, se coordina manualmente
                    el reembolso proporcional del valor del artículo omitido en $ USD.
                  </div>
                </li>
                <li className="p-3 bg-zinc-50 dark:bg-white/5 rounded-2xl border border-zinc-100 dark:border-white/10 flex items-start gap-2.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#FF6A00] mt-1.5 shrink-0" />
                  <div>
                    <strong className="text-zinc-900 dark:text-zinc-100 block mb-0.5">Empaque dañado o producto derramado:</strong>
                    Envía fotografías del empaque o producto por Soporte. El caso se revisa y, según corresponda, se
                    coordina manualmente la reposición o el reintegro del monto.
                  </div>
                </li>
                <li className="p-3 bg-zinc-50 dark:bg-white/5 rounded-2xl border border-zinc-100 dark:border-white/10 flex items-start gap-2.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#FF6A00] mt-1.5 shrink-0" />
                  <div>
                    <strong className="text-zinc-900 dark:text-zinc-100 block mb-0.5">Pedido incorrecto o cambiado:</strong>
                    Soporte revisa el caso con el comercio y coordina, cuando sea posible, la reposición de la orden
                    correcta o el reintegro manual del monto abonado.
                  </div>
                </li>
                <li className="p-3 bg-zinc-50 dark:bg-white/5 rounded-2xl border border-zinc-100 dark:border-white/10 flex items-start gap-2.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#FF6A00] mt-1.5 shrink-0" />
                  <div>
                    <strong className="text-zinc-900 dark:text-zinc-100 block mb-0.5">Retraso injustificado en logística:</strong>
                    Reporta la demora por Soporte. La procedencia de un rechazo de entrega o de un reintegro se evalúa
                    caso por caso según el estado del pedido y la calidad del producto.
                  </div>
                </li>
              </ul>
            </div>

            {/* Alerta de plazo de reclamo */}
            <div className="bg-amber-50/80 dark:bg-amber-500/10 rounded-2xl border border-amber-200/90 dark:border-amber-500/30 p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-black text-amber-950 dark:text-amber-100 mb-1">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                <span>Plazo recomendado para reportar incidencias</span>
              </div>
              <p className="text-xs text-amber-900/90 leading-relaxed">
                Por razones sanitarias y de trazabilidad con el comercio, se recomienda reportar incidencias sobre alimentos preparados dentro de las{" "}
                <strong>2 horas posteriores a la recepción</strong>. Para productos no perecederos, se recomienda hacerlo dentro de las 24 horas.
                Estos plazos internos buscan facilitar la revisión y <strong>no extinguen los derechos legales del consumidor</strong>.
              </p>
            </div>
          </div>
        )}

        {/* Tab 3: Reintegros */}
        {activeTab === "reintegros" && (
          <div className="space-y-3">
            <div className="bg-white dark:bg-[#16161B] rounded-3xl p-5 border border-zinc-200/80 dark:border-white/10 shadow-xs">
              <h3 className="text-xs font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Landmark className="w-4 h-4 text-[#FF6A00]" />
                Gestión Manual de Reintegros en Ecuador ($ USD)
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 mb-3 leading-relaxed">
                Rapidy no es una entidad financiera ni ejecuta transferencias automáticas. Solo se aceptan pagos en
                efectivo y transferencia bancaria con comprobante validado manualmente. Los reintegros aprobados se
                coordinan caso por caso con soporte, en Dólares de los Estados Unidos de América ($ USD):
              </p>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between p-3 bg-zinc-50 dark:bg-white/5 rounded-2xl border border-zinc-100 dark:border-white/10">
                  <div>
                    <span className="font-bold text-zinc-900 dark:text-zinc-100 block">Pago en efectivo</span>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Devolución coordinada con soporte</span>
                  </div>
                  <span className="font-bold text-zinc-800 dark:text-zinc-200 text-xs">Sin plazo automático</span>
                </div>

                <div className="flex items-center justify-between p-3 bg-zinc-50 dark:bg-white/5 rounded-2xl border border-zinc-100 dark:border-white/10">
                  <div>
                    <span className="font-bold text-zinc-900 dark:text-zinc-100 block">Pago por transferencia bancaria</span>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Reintegro manual con los datos del titular</span>
                  </div>
                  <span className="font-bold text-zinc-800 dark:text-zinc-200 text-xs">Depende de coordinación y banco</span>
                </div>

                <div className="p-3 bg-amber-50/80 dark:bg-amber-500/10 rounded-2xl border border-amber-200/90 dark:border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-100 leading-relaxed">
                  <strong className="block mb-0.5">No disponibles:</strong>
                  No existen reembolsos automáticos, pagos con tarjeta de crédito o débito, billetera "Rapidy Cash"
                  ni integración automática con SPI/BCE. Para solicitar un reintegro, usa Soporte dentro de la app o
                  comunícate al{" "}
                  <a href={LEGAL_CONTACT_TEL} className="font-semibold underline">{LEGAL_CONTACT_PHONE_DISPLAY}</a>.
                </div>
              </div>
            </div>

            {/* Aviso sobre moneda */}
            <div className="bg-[#0E0E12] text-white rounded-2xl p-4 border border-white/10 shadow-md flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-[#FF6A00]/20 border border-[#FF6A00]/40 flex items-center justify-center shrink-0 mt-0.5">
                <DollarSign className="w-4 h-4 text-[#FF6A00]" />
              </div>
              <div className="text-xs space-y-1">
                <span className="font-black text-white block">Moneda de Curso Legal: Dólares ($ USD)</span>
                <p className="text-zinc-400 leading-relaxed">
                  Todos los cobros y restituciones se expresan y gestionan en Dólares ($ USD). Las cuentas receptoras de
                  un reintegro por transferencia deben pertenecer al titular del pedido o estar debidamente autorizadas.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Marco Legal */}
        {activeTab === "legal" && (
          <div className="space-y-3">
            <div className="bg-white dark:bg-[#16161B] rounded-3xl p-5 border border-zinc-200/80 dark:border-white/10 border-l-4 border-l-[#FF6A00] shadow-xs">
              <div className="flex items-center gap-2 text-xs font-black text-zinc-900 dark:text-zinc-100 mb-1.5">
                <FileText className="w-4 h-4 text-[#FF6A00] shrink-0" />
                <span>Ley Orgánica de Defensa del Consumidor (LODC)</span>
              </div>
              <p className="text-xs text-zinc-700 dark:text-zinc-200 font-semibold mb-2">
                Derechos del consumidor y devolución en compras electrónicas
              </p>
              <div className="text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-white/5 p-3 rounded-2xl border-l-2 border-[#FF6A00] leading-relaxed space-y-2">
                <p>
                  La <strong>LODC</strong> reconoce los derechos del consumidor a recibir información veraz y clara
                  (Art. 4 y Art. 15) y, en compras efectuadas por medios electrónicos, el derecho a solicitar la
                  devolución o desistimiento en los plazos y condiciones que establece el <strong>Art. 45</strong>,
                  cuando la naturaleza del bien lo permita.
                </p>
                <p>
                  Cuando una orden no cumpla las condiciones pactadas o presente una incidencia, el consumidor puede
                  reportarla por los canales de soporte. Rapidy revisa el caso con el comercio y coordina la solución
                  que corresponda, incluyendo la reposición o el reintegro manual del valor pagado.
                </p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#16161B] rounded-2xl p-5 border border-zinc-200/80 dark:border-white/10 shadow-xs">
              <h3 className="text-xs font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Landmark className="w-4 h-4 text-[#FF6A00]" />
                Alcance del Servicio y Facturación
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Rapidy es una plataforma tecnológica de intermediación; no es una entidad financiera ni procesa pagos
                automáticos. Los pagos se realizan en efectivo o por transferencia bancaria con validación manual y los
                reintegros son gestionados por soporte. La emisión de comprobantes o facturas por la venta corresponde
                al comercio cuando aplique; la aplicación no genera facturación electrónica.
              </p>
            </div>

            {/* Enlace a Defensa del Consumidor */}
            <button
              onClick={() => navigate("/defensa-del-consumidor")}
              className="w-full bg-white dark:bg-[#16161B] border border-zinc-200/80 dark:border-white/10 hover:border-[#FF6A00]/50 rounded-2xl p-4 flex items-center justify-between text-left shadow-xs hover:shadow-md transition-all cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#FF6A00]/15 flex items-center justify-center text-[#FF6A00] group-hover:scale-105 transition-transform">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] uppercase font-black tracking-wider text-[#FF6A00] block">
                    Guía y registro de reclamo
                  </span>
                  <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    Defensa del Consumidor Ecuador
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-[#FF6A00] group-hover:translate-x-0.5 transition-all" />
            </button>
          </div>
        )}

        {/* Footer legal */}
        <div className="text-center pt-3 pb-6">
          <div className="flex items-center justify-center gap-1.5 text-xs text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-[#FF6A00]" />
            <span>Garantía de Satisfacción LODC • {COMPANY_LEGAL_NAME} • Rapidy Ecuador</span>
          </div>
          <p className="text-[11px] text-zinc-400 mt-1">
            Conforme a la normativa de comercio electrónico y protección al consumidor de la República del Ecuador.
          </p>
          <p className="text-[10px] text-zinc-400 mt-1">
            RUC {COMPANY_RUC} • {COMPANY_DOMICILE} • Contacto oficial:{" "}
            <a href={LEGAL_CONTACT_TEL} className="underline font-semibold">{LEGAL_CONTACT_PHONE_DISPLAY}</a>
          </p>
        </div>
      </main>
    </div>
  );
}
