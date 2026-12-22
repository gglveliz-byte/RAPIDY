/**
 * @archivo src/pages/PrivacyPolicy.tsx
 * @modulo Legal & Compliance - Rapidy Ecuador
 * @proposito
 *   Política de Privacidad oficial de Rapidy exclusiva para la República del Ecuador.
 *   Cumple con la Ley Orgánica de Protección de Datos Personales (LOPDP, Registro Oficial
 *   Suplemento 459 del 26 de mayo de 2021), las directrices de la Superintendencia de
 *   Protección de Datos Personales del Ecuador y los estándares de Google Play Data Safety
 *   (medidas técnicas básicas, retención legal y solicitud de eliminación de cuenta).
 *
 * @resumen_contenido
 *   - Componente `PrivacyPolicy`: Vista pública con diseño Dark Velvet `#0E0E12` y acentos
 *     Flame Orange `#FF6A00`, tarjetas luminosas `#F7F7FA` y acordeones interactivos.
 *   - Principios rectores del Art. 10 de la LOPDP (Juridicidad, lealtad, transparencia,
 *     minimización y pertinencia).
 *   - Tratamiento de datos de geolocalización (GPS) en tiempo real con cero rastreo en segundo plano.
 *   - Derechos (Arts. 13, 14, 15, 16, 17 y 19 LOPDP: Acceso, Rectificación, Eliminación, Oposición, Portabilidad y Suspensión).
 *   - Enlace directo al flujo de solicitud de eliminación de cuenta en `/eliminar-cuenta`.
 *   - Canal de atención para solicitudes de privacidad.
 *
 * @dependencias_externas
 *   - `react`, `react-router`, `lucide-react`
 */

import { useState } from "react";
import {
  COMPANY_DOMICILE,
  COMPANY_LEGAL_NAME,
  COMPANY_RUC,
  LEGAL_CONTACT_PHONE_DISPLAY,
  LEGAL_CONTACT_TEL,
} from "@contracts/privacy-contacts";
import { useNavigate } from "react-router";
import {
  ArrowLeft,
  Shield,
  ShieldCheck,
  Lock,
  MapPin,
  Trash2,
  Eye,
  Mail,
  ChevronDown,
  ChevronUp,
  Server,
  Building2,
  CheckCircle2
} from "lucide-react";

export default function PrivacyPolicy() {
  const navigate = useNavigate();
  const [openSection, setOpenSection] = useState<number | null>(null);

  const toggleSection = (id: number) => {
    setOpenSection((prev) => (prev === id ? null : id));
  };

  const arcoRights = [
    {
      id: "art-13",
      name: "Acceso (Art. 13 LOPDP)",
      desc: "Derecho a conocer de manera gratuita qué datos personales tuyos poseemos, su origen y el tratamiento aplicado."
    },
    {
      id: "art-14",
      name: "Rectificación y Actualización (Art. 14 LOPDP)",
      desc: "Derecho a corregir o completar en cualquier momento información inexacta, desactualizada o incompleta."
    },
    {
      id: "art-15",
      name: "Eliminación / Supresión (Art. 15 LOPDP)",
      desc: "Derecho a solicitar la eliminación de tu cuenta y datos cuando hayan dejado de ser necesarios o cuando corresponda, sin perjuicio de los registros que deban conservarse por obligación legal o de seguridad."
    },
    {
      id: "art-16",
      name: "Oposición (Art. 16 LOPDP)",
      desc: "Derecho a oponerte a tratamientos específicos de tus datos, como comunicaciones comerciales no deseadas."
    },
    {
      id: "art-17",
      name: "Portabilidad (Art. 17 LOPDP)",
      desc: "Derecho a recibir tus datos en un formato interoperable, estructurado y legible por medios automatizados cuando corresponda."
    },
    {
      id: "art-19",
      name: "Suspensión del Tratamiento (Art. 19 LOPDP)",
      desc: "Derecho a solicitar la suspensión del tratamiento de tus datos en los casos previstos por la LOPDP."
    }
  ];

  return (
    <div className="min-h-screen bg-[#F7F7FA] dark:bg-[#0A0A0D] text-zinc-800 dark:text-zinc-200 pb-16">
      {/* Cabecera Dark Velvet oficial Rapidy */}
      <header className="sticky top-0 z-30 bg-[#0E0E12] border-b border-white/10 shadow-md">
        <div className="max-w-2xl mx-auto px-4 pt-4 pb-6">
          <div className="flex items-center justify-between mb-3">
            <button
              onClick={() => navigate(-1)}
              className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-white transition-colors text-sm font-semibold cursor-pointer active:scale-95"
              aria-label="Volver a la pantalla anterior"
            >
              <ArrowLeft className="w-5 h-5 text-[#FF6A00]" />
              <span>Volver</span>
            </button>

            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FF6A00]/15 text-[#FF6A00] border border-[#FF6A00]/30">
              <span>🇪🇨</span> Ecuador Exclusivo
            </span>
          </div>

          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] uppercase font-black tracking-wider bg-white/10 text-zinc-300 px-2 py-0.5 rounded-md border border-white/5">
              Marco LOPDP • RO Suplemento 459
            </span>
            <span className="text-[10px] font-medium text-zinc-400">
              Google Play Data Safety
            </span>
          </div>

          <h1 className="text-2xl font-black text-white tracking-tight">
            Política de Privacidad
          </h1>
          <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
            Protección de Datos Personales • Rapidy Ecuador • Actualizado: 22 de diciembre de 2026
          </p>
        </div>
      </header>

      {/* Contenido principal sobrepuesto */}
      <main className="max-w-2xl mx-auto px-4 -mt-3 space-y-3.5">
        {/* Banner de Marco Regulatorio Nacional */}
        <section className="bg-white dark:bg-[#16161B] rounded-2xl p-4 border border-zinc-200/80 dark:border-white/10 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FF6A00]/10 flex items-center justify-center flex-shrink-0 text-[#FF6A00]">
              <Shield className="w-5 h-5" />
            </div>
            <div className="text-xs space-y-1">
              <h2 className="font-bold text-zinc-900 dark:text-zinc-100 text-sm">
                Compromiso y Marco Jurídico Ecuatoriano
              </h2>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Esta Política de Privacidad rige exclusivamente en el territorio de la{" "}
                <strong className="text-zinc-900 dark:text-zinc-100">República del Ecuador</strong> y se fundamenta en la{" "}
                <strong className="text-zinc-900 dark:text-zinc-100">
                  Ley Orgánica de Protección de Datos Personales (LOPDP)
                </strong>, publicada en el Registro Oficial Suplemento 459 del 26 de mayo de 2021, bajo la tutela de la{" "}
                <strong className="text-zinc-900 dark:text-zinc-100">
                  Superintendencia de Protección de Datos Personales del Ecuador
                </strong>.
              </p>
            </div>
          </div>
        </section>

        {/* Responsable del Tratamiento */}
        <section className="bg-white dark:bg-[#16161B] rounded-2xl p-4 border border-zinc-200/80 dark:border-white/10 shadow-xs">
          <h2 className="text-xs font-black uppercase tracking-wider text-[#FF6A00] mb-2 flex items-center gap-1.5">
            <Building2 className="w-4 h-4" /> Responsable del Tratamiento
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
            <strong className="text-zinc-900 dark:text-zinc-100">{COMPANY_LEGAL_NAME}</strong>, RUC {COMPANY_RUC}, con domicilio en {COMPANY_DOMICILE}, es el titular de la plataforma Rapidy y responsable del tratamiento de los datos personales descritos en esta política.
          </p>
          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed mt-1.5">
            Contacto oficial:{" "}
            <a href={LEGAL_CONTACT_TEL} className="text-[#FF6A00] font-semibold underline">{LEGAL_CONTACT_PHONE_DISPLAY}</a>.
          </p>
        </section>

        {/* Principios del Tratamiento (Art. 10 LOPDP) */}
        <section className="bg-white dark:bg-[#16161B] rounded-2xl p-4 border border-zinc-200/80 dark:border-white/10 shadow-xs">
          <h2 className="text-xs font-black uppercase tracking-wider text-[#FF6A00] mb-2 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" /> Principios Rectores (Art. 10 LOPDP)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 bg-zinc-50 dark:bg-white/5 rounded-xl border border-zinc-100 dark:border-white/10">
              <p className="font-bold text-zinc-900 dark:text-zinc-100">Juridicidad y Lealtad</p>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5">
                Tratamos tus datos con apego estricto a la Constitución y leyes ecuatorianas, sin prácticas engañosas.
              </p>
            </div>
            <div className="p-2.5 bg-zinc-50 dark:bg-white/5 rounded-xl border border-zinc-100 dark:border-white/10">
              <p className="font-bold text-zinc-900 dark:text-zinc-100">Finalidad y Transparencia</p>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5">
                Datos recolectados únicamente para los propósitos legítimos y explícitos que te informamos.
              </p>
            </div>
            <div className="p-2.5 bg-zinc-50 dark:bg-white/5 rounded-xl border border-zinc-100 dark:border-white/10">
              <p className="font-bold text-zinc-900 dark:text-zinc-100">Minimización y Pertinencia</p>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5">
                Solo solicitamos los datos estrictamente necesarios para procesar y entregar tu orden.
              </p>
            </div>
            <div className="p-2.5 bg-zinc-50 dark:bg-white/5 rounded-xl border border-zinc-100 dark:border-white/10">
              <p className="font-bold text-zinc-900 dark:text-zinc-100">Seguridad y Confidencialidad</p>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5">
                Aplicamos medidas técnicas y organizativas para evitar accesos, alteraciones o filtraciones.
              </p>
            </div>
          </div>
        </section>

        {/* Recolección de Datos y Fines Específicos */}
        <section className="bg-white dark:bg-[#16161B] rounded-2xl p-4 border-l-4 border-l-[#FF6A00] border-y border-r border-zinc-200/80 dark:border-white/10 shadow-xs space-y-3">
          <div>
            <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">
              1. Datos Recopilados y Fines de Uso
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Declaración formal para Google Play Data Safety y LOPDP Ecuador.
            </p>
          </div>

          <div className="space-y-2.5">
            {/* Identidad */}
            <div className="p-3 bg-zinc-50 dark:bg-white/5 rounded-xl border border-zinc-100 dark:border-white/10">
              <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100 mb-1">
                <Eye className="w-3.5 h-3.5 text-[#FF6A00]" />
                <span>Identificación y Contacto Operativo</span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Nombre, apellido y número telefónico móvil para crear tu perfil, validar tu sesión mediante OTP y coordinar la entrega con el repartidor. En postulaciones de comercios o repartidores también se recibe correo electrónico y datos del negocio o vehículo.
              </p>
            </div>

            {/* Geolocalización GPS en Tiempo Real */}
            <div className="p-3 bg-orange-50/50 dark:bg-brand/10 rounded-xl border border-orange-200/60 dark:border-brand/30">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  <MapPin className="w-3.5 h-3.5 text-[#FF6A00]" />
                  <span>Geolocalización en Tiempo Real (GPS)</span>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FF6A00]/15 text-[#FF6A00]">
                  Solo en Uso Activo
                </span>
              </div>
              <p className="text-xs text-zinc-700 dark:text-zinc-200 leading-relaxed">
                Tu ubicación GPS se consulta <strong>únicamente mientras mantienes la aplicación abierta y tienes un pedido en curso o buscas comercios cercanos</strong>. Se utiliza exclusivamente para:
              </p>
              <ul className="text-xs text-zinc-600 dark:text-zinc-300 mt-1.5 space-y-1 list-disc list-inside">
                <li>Calcular distancias, tarifas de envío justas y tiempos de entrega estimados.</li>
                <li>Trazar la ruta de despacho hacia tu puerta en el mapa en vivo.</li>
                <li>En repartidores, mostrar su ubicación mientras están conectados o tienen un pedido activo para asignación y seguimiento.</li>
                <li>
                  <strong className="text-zinc-800 dark:text-zinc-200">Cero rastreo oculto:</strong> Rapidy no recopila tu ubicación en segundo plano sin tu consentimiento ni la utiliza para publicidad de terceros.
                </li>
              </ul>
            </div>

            {/* Pedidos, entregas y pagos */}
            <div className="p-3 bg-zinc-50 dark:bg-white/5 rounded-xl border border-zinc-100 dark:border-white/10">
              <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100 mb-1">
                <Building2 className="w-3.5 h-3.5 text-[#FF6A00]" />
                <span>Pedidos, Entregas y Pagos</span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Dirección de entrega, teléfono de contacto, detalle e importes del pedido, estado del pedido y, si pagas por transferencia, la imagen del comprobante bancario que adjuntas para validación manual por administración. No se procesan tarjetas de crédito o débito ni se almacenan datos completos de tarjetas.
              </p>
            </div>

            {/* Chat, soporte y seguridad */}
            <div className="p-3 bg-zinc-50 dark:bg-white/5 rounded-xl border border-zinc-100 dark:border-white/10">
              <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100 mb-1">
                <Mail className="w-3.5 h-3.5 text-[#FF6A00]" />
                <span>Chat, Soporte y Seguridad</span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Mensajes de chat asociados a un pedido (remitente, contenido y estado de lectura), solicitudes de soporte, registros de verificación OTP (teléfono, IP y fechas) y token de notificaciones push del dispositivo. Se usan para coordinar la entrega, autenticarte, atender solicitudes y enviar avisos operativos.
              </p>
            </div>
          </div>
        </section>

        {/* Transferencia y Cero Venta de Datos */}
        <section className="bg-white dark:bg-[#16161B] rounded-2xl p-4 border border-zinc-200/80 dark:border-white/10 shadow-xs">
          <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100 mb-1">
            2. Cero Venta de Datos y Transmisión Operativa
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
            <strong className="text-zinc-900 dark:text-zinc-100">Rapidy no comercializa, no alquila y no comparte tus datos personales con redes publicitarias ni intermediarios de mercadeo.</strong> Tus datos solo se comunican a los actores indispensables para cumplir con tu pedido:
          </p>
          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 bg-zinc-50 dark:bg-white/5 rounded-xl border border-zinc-100 dark:border-white/10 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#FF6A00] flex-shrink-0 mt-0.5" />
              <div>
                <strong className="text-zinc-900 dark:text-zinc-100">Comercio Aliado:</strong>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">Recibe el detalle de tus productos y tu nombre para preparar y empaquetar la orden.</p>
              </div>
            </div>
            <div className="p-2.5 bg-zinc-50 dark:bg-white/5 rounded-xl border border-zinc-100 dark:border-white/10 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#FF6A00] flex-shrink-0 mt-0.5" />
              <div>
                <strong className="text-zinc-900 dark:text-zinc-100">Repartidor Asignado:</strong>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">Accede temporalmente a tu dirección y teléfono de contacto para completar la entrega física.</p>
              </div>
            </div>
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed mt-2.5">
            Para operar el servicio nos apoyamos en proveedores tecnológicos de alojamiento y base de datos, mensajería para códigos OTP por WhatsApp, notificaciones push y mapas/geocodificación. Estos proveedores tratan datos solo para prestar esos servicios y no para publicidad de terceros.
          </p>
        </section>

        {/* Derechos (Arts. 13-17 y 19 LOPDP) */}
        <section className="bg-white dark:bg-[#16161B] rounded-2xl p-4 border border-zinc-200/80 dark:border-white/10 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">
              3. Tus Derechos sobre tus Datos Personales
            </h2>
            <span className="text-[10px] font-bold text-[#FF6A00] bg-[#FF6A00]/10 px-2 py-0.5 rounded-full">
              Arts. 13-17 y 19 LOPDP
            </span>
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed mb-3">
            Como titular ecuatoriano, puedes ejercer cualquiera de los siguientes derechos de forma libre y gratuita comunicándote a nuestro canal de privacidad. Las solicitudes se atienden en el plazo legal de hasta 15 días conforme a la LOPDP.
          </p>

          <div className="space-y-2">
            {arcoRights.map((right) => (
              <div
                key={right.id}
                className="p-2.5 bg-zinc-50 dark:bg-white/5 hover:bg-zinc-100/80 dark:hover:bg-white/10 transition-colors rounded-xl border border-zinc-100 dark:border-white/10"
              >
                <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF6A00]"></span>
                  <span>{right.name}</span>
                </div>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5 pl-3 leading-relaxed">
                  {right.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section id="postulantes" className="mb-6 space-y-3 rounded-2xl border bg-white dark:bg-[#16161B] p-5 text-sm text-zinc-700 dark:text-zinc-200">
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">Solicitudes de negocios y repartidores</h2>
          <p>Rapidy usa el nombre, contacto, zona y datos del negocio o vehículo para evaluar tu solicitud y, si la aprueba, habilitar tu acceso. El equipo administrador revisa las solicitudes. Sin los datos necesarios no podremos completar esa revisión.</p>
          <p>Admin puede ver la foto del local o de la licencia solicitada. No se publica ni se copia al perfil de la cuenta. La foto se elimina del expediente activo al cerrar la revisión; el resto del expediente se conserva 30 días después del cierre. Los datos necesarios para operar una cuenta aprobada se conservan por separado.</p>
          <p>Si eliges sugerir una dirección con tu ubicación, se consultan las coordenadas del local con el servicio de mapas. También puedes indicar la dirección manualmente y pegar un punto de Google Maps. La foto no se envía al servicio de mapas.</p>
          <p>Para consultar tus datos, corregirlos o retirar la solicitud sin cuenta, contáctanos con tu folio al <a href={LEGAL_CONTACT_TEL} className="font-semibold underline">{LEGAL_CONTACT_PHONE_DISPLAY}</a>. No envíes contraseñas ni códigos. Admin verificará el contacto de la solicitud antes de procesar un retiro.</p>
        </section>

        {/* Tarjeta de Solicitud de Eliminación de Cuenta */}
        <section className="bg-white dark:bg-[#16161B] rounded-2xl p-4 border border-zinc-200/80 dark:border-white/10 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                ¿Deseas dar de baja tu cuenta?
              </h3>
              <span className="text-[9px] uppercase font-black px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-300">
                Art. 15 LOPDP
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
              Solicita la eliminación desde el formulario o contáctanos al{" "}
              <a className="font-semibold underline" href={LEGAL_CONTACT_TEL}>{LEGAL_CONTACT_PHONE_DISPLAY}</a>.
              El formulario registra una solicitud con folio; el flujo con sesión autenticada anonimiza tu perfil/contacto y desactiva tu cuenta, conservando registros transaccionales, fiscales o de seguridad cuando corresponda.
            </p>
          </div>

          <button
            onClick={() => navigate("/eliminar-cuenta")}
            className="w-full sm:w-auto px-3.5 py-2 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/15 text-red-700 dark:text-red-300 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all active:scale-95 flex-shrink-0 cursor-pointer border border-red-200/60 dark:border-red-500/30"
          >
            <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
            <span>Eliminar Cuenta</span>
          </button>
        </section>

        {/* Acordeones de Seguridad, Cifrado y Retención Fiscal */}
        <section className="bg-white dark:bg-[#16161B] rounded-2xl border border-zinc-200/80 dark:border-white/10 shadow-xs overflow-hidden divide-y divide-zinc-100 dark:divide-white/10">
          <div>
            <button
              onClick={() => toggleSection(1)}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
              aria-expanded={openSection === 1}
            >
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#FF6A00]" />
                <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  4. Seguridad Técnica y Tratamiento de Pagos
                </span>
              </div>
              {openSection === 1 ? (
                <ChevronUp className="w-4 h-4 text-zinc-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-400" />
              )}
            </button>
            {openSection === 1 && (
              <div className="px-4 pb-4 pt-1 text-xs text-zinc-600 dark:text-zinc-300 space-y-2 border-t border-zinc-100 dark:border-white/10 bg-zinc-50/50 dark:bg-white/5 leading-relaxed">
                <p>
                  Rapidy aplica medidas técnicas y organizativas para proteger tu información, entre ellas:
                </p>
                <ul className="list-disc list-inside space-y-1 text-zinc-600 dark:text-zinc-300">
                  <li><strong>Datos en Tránsito:</strong> conexión HTTPS con cabeceras de seguridad (HSTS) entre la aplicación y el servidor.</li>
                  <li><strong>Sesiones y Acceso:</strong> cookies de sesión HttpOnly, control de acceso por rol y hash de códigos OTP.</li>
                  <li><strong>Pagos:</strong> solo se aceptan efectivo y transferencia bancaria con comprobante validado manualmente por administración. No se procesan tarjetas de crédito o débito, no existe pasarela de pagos ni billetera virtual, y no se almacenan datos completos de tarjetas.</li>
                </ul>
              </div>
            )}
          </div>

          <div>
            <button
              onClick={() => toggleSection(2)}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
              aria-expanded={openSection === 2}
            >
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-[#FF6A00]" />
                <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  5. Plazos de Conservación y Retención Legal
                </span>
              </div>
              {openSection === 2 ? (
                <ChevronUp className="w-4 h-4 text-zinc-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-400" />
              )}
            </button>
            {openSection === 2 && (
              <div className="px-4 pb-4 pt-1 text-xs text-zinc-600 dark:text-zinc-300 space-y-2 border-t border-zinc-100 dark:border-white/10 bg-zinc-50/50 dark:bg-white/5 leading-relaxed">
                <p>
                  Conservamos tus datos personales mientras tu cuenta esté activa y mientras sean necesarios para prestar el servicio, atender solicitudes o cumplir obligaciones legales.
                </p>
                <p>
                  <strong>Retención fiscal y transaccional:</strong> de acuerdo con el Código Tributario del Ecuador y las disposiciones del <strong>Servicio de Rentas Internas (SRI)</strong>, los registros de pedidos, pagos y documentación fiscal aplicable pueden conservarse hasta 7 años cuando corresponda.
                </p>
                <p>
                  <strong>Otros registros:</strong> los mensajes de chat, comprobantes de transferencia y registros de seguridad (como OTP) pueden conservarse cuando sea necesario para resolver disputas, prevenir fraudes o cumplir obligaciones legales. Las solicitudes de baja se conservan para gestionarlas y acreditar su atención. Puedes solicitar la eliminación de datos que no estén sujetos a esas obligaciones a través del canal de privacidad.
                </p>
              </div>
            )}
          </div>

          <div>
            <button
              onClick={() => toggleSection(3)}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
              aria-expanded={openSection === 3}
            >
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#FF6A00]" />
                <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  6. Canal Oficial de Privacidad y Reclamos
                </span>
              </div>
              {openSection === 3 ? (
                <ChevronUp className="w-4 h-4 text-zinc-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-400" />
              )}
            </button>
            {openSection === 3 && (
              <div className="px-4 pb-4 pt-1 text-xs text-zinc-600 dark:text-zinc-300 space-y-2 border-t border-zinc-100 dark:border-white/10 bg-zinc-50/50 dark:bg-white/5 leading-relaxed">
                <p>
                  Para ejercer tus derechos (Arts. 13, 14, 15, 16, 17 y 19 LOPDP), plantear dudas o solicitar aclaraciones sobre el tratamiento de tus datos personales, comunícate con nuestro canal de privacidad:
                </p>
                <div className="p-2.5 bg-white dark:bg-[#16161B] rounded-lg border border-zinc-200 dark:border-white/10">
                  <p className="text-zinc-900 dark:text-zinc-100 font-bold">Atención de Privacidad • Rapidy</p>
                  <p className="text-zinc-600 dark:text-zinc-300">{COMPANY_LEGAL_NAME} • RUC {COMPANY_RUC}</p>
                  <p className="text-zinc-600 dark:text-zinc-300">Domicilio: {COMPANY_DOMICILE}</p>
                  <a
                    href={LEGAL_CONTACT_TEL}
                    className="inline-flex items-center gap-1 text-[#FF6A00] font-semibold hover:underline mt-1"
                  >
                    {LEGAL_CONTACT_PHONE_DISPLAY}
                  </a>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                    Plazo legal de respuesta: hasta 15 días conforme a la LOPDP.
                  </p>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Asimismo, tienes derecho a presentar reclamaciones ante la{" "}
                  <strong>Superintendencia de Protección de Datos Personales del Ecuador</strong> si consideras que tus derechos no han sido satisfechos.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Pie de Garantía de Confianza */}
        <footer className="pt-4 pb-2 text-center">
          <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#16161B] border border-zinc-200 dark:border-white/10 shadow-2xs text-xs text-zinc-500 dark:text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-[#FF6A00]" />
            <span>Tus datos y privacidad protegidos por la Ley del Ecuador</span>
          </div>
          <p className="text-[11px] text-zinc-400 mt-2">
            © 2026 {COMPANY_LEGAL_NAME} • Rapidy • Plataforma de intermediación tecnológica en Ecuador.
          </p>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            RUC {COMPANY_RUC} • Contacto oficial:{" "}
            <a href={LEGAL_CONTACT_TEL} className="underline font-semibold">{LEGAL_CONTACT_PHONE_DISPLAY}</a>
          </p>
        </footer>
      </main>
    </div>
  );
}
