/**
 * @archivo src/pages/legal/termsData.ts
 * @modulo 08-legal-and-compliance (Datos Normativos de Términos y Condiciones)
 * @proposito
 *   Estructura de datos, cláusulas jurídicas y tipados oficiales para los Términos y
 *   Condiciones de Rapidy en la República del Ecuador 🇪🇨.
 *   Consolida disposiciones generales de la LODC (Arts. 4, 15 y 45), Ley 2002-67,
 *   normas ARCSA y resolución de controversias en Ecuador. Texto sujeto a revisión legal.
 *
 * @resumen_contenido
 *   - Interfaz `LegalClause` para tipado estricto de cláusulas.
 *   - Catálogo de 10 cláusulas jurídicas ecuatorianas alineadas al sistema real.
 *
 * @dependencias_internas
 *   - Ninguna
 *
 * @dependencias_externas
 *   - `lucide-react` (iconos temáticos)
 */

import {
  FileText,
  CheckCircle2,
  DollarSign,
  AlertCircle,
  Bike,
  Building2,
  Scale,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";
import {
  COMPANY_DOMICILE,
  COMPANY_LEGAL_NAME,
  COMPANY_RUC,
  LEGAL_CONTACT_PHONE_DISPLAY,
} from "@contracts/privacy-contacts";

export interface LegalClause {
  id: number;
  title: string;
  badge: string;
  icon: LucideIcon;
  content: {
    summary: string;
    points: { label: string; text: string }[];
    highlight?: string;
  };
}

export const ECUADOR_LEGAL_CLAUSES: LegalClause[] = [
  {
    id: 1,
    title: "1. Naturaleza del Servicio e Intermediación Tecnológica",
    badge: "Plataforma Digital",
    icon: FileText,
    content: {
      summary:
        "Rapidy es una plataforma tecnológica de intermediación a distancia (marketplace trilateral) que conecta a tres partes independientes en la República del Ecuador.",
      points: [
        {
          label: "Titular de la Plataforma:",
          text: `${COMPANY_LEGAL_NAME}, RUC ${COMPANY_RUC}, con domicilio en ${COMPANY_DOMICILE}. Contacto oficial: ${LEGAL_CONTACT_PHONE_DISPLAY}.`,
        },
        {
          label: "Usuarios Consumidores:",
          text: "Personas que emplean la aplicación para solicitar productos y coordinar su adquisición y entrega.",
        },
        {
          label: "Comercios Afiliados:",
          text: "Establecimientos gastronómicos, tiendas de conveniencia y farmacias legalmente domiciliadas en Ecuador que ofertan sus productos de manera autónoma.",
        },
        {
          label: "Repartidores Independientes:",
          text: "Prestadores autónomos de micro-logística que aceptan libremente solicitudes de transporte y entrega por cuenta propia.",
        },
      ],
      highlight:
        "Rapidy no produce, cocina, manipula alimentos ni presta transporte directo. La calidad bromatológica e inocuidad directa es responsabilidad del comercio aliado.",
    },
  },
  {
    id: 2,
    title: "2. Capacidad Legal, Registro y Cédula de Identidad / RUC",
    badge: "Capacidad Civil",
    icon: CheckCircle2,
    content: {
      summary:
        "El uso de Rapidy en Ecuador exige plena capacidad jurídica civil según las disposiciones del Código Civil ecuatoriano.",
      points: [
        {
          label: "Mayoría de Edad:",
          text: "El usuario declara ser mayor de 18 años y contar con capacidad legal para contratar.",
        },
        {
          label: "Identificación Verificable:",
          text: "Cuando la operación lo requiera (por ejemplo, facturación o verificaciones posteriores), podrá solicitarse Cédula de Identidad, RUC vigente o pasaporte legalmente reconocido en el territorio nacional.",
        },
        {
          label: "Custodia de Cuenta:",
          text: "La cuenta es personal e intransferible; el usuario responde por la confidencialidad de sus claves y órdenes generadas.",
        },
      ],
    },
  },
  {
    id: 3,
    title: "3. Precios en Dólares ($ USD), Medios de Pago y Comprobantes",
    badge: "Art. 15 LODC",
    icon: DollarSign,
    content: {
      summary:
        "Conforme al Art. 15 de la Ley Orgánica de Defensa del Consumidor (LODC), todos los precios se expresan en Dólares de los Estados Unidos de América ($ USD).",
      points: [
        {
          label: "Desglose Transparente:",
          text: "En el checkout se muestra el subtotal de los productos, el costo de entrega y el total a pagar. El total confirmado es el monto final del pedido, salvo variaciones informadas antes de confirmar.",
        },
        {
          label: "Medios de Pago:",
          text: "Solo se aceptan efectivo contra entrega en USD y transferencia bancaria con comprobante validado manualmente por la administración. No se procesan tarjetas de crédito o débito, billeteras virtuales ni pasarelas de pago automáticas.",
        },
        {
          label: "Comprobantes:",
          text: "La emisión de facturas o comprobantes fiscales por la venta de productos corresponde al comercio cuando aplique; la aplicación no genera facturación electrónica.",
        },
      ],
      highlight:
        "Sin recargos sorpresa: el total mostrado antes de confirmar el pedido es el monto a pagar. Los pagos por transferencia quedan pendientes hasta que administración valide el comprobante.",
    },
  },
  {
    id: 4,
    title: "4. Inocuidad Alimentaria, Normas ARCSA y Alérgenos",
    badge: "Salud Pública ARCSA",
    icon: AlertCircle,
    content: {
      summary:
        "La salubridad e inocuidad de bienes preparados y farmacéuticos se rige por la Agencia Nacional de Regulación, Control y Vigilancia Sanitaria (ARCSA).",
      points: [
        {
          label: "Responsabilidad Bromatológica:",
          text: "El comercio aliado garantiza contar con permiso de funcionamiento y notificación sanitaria ARCSA, asumiendo la inocuidad, cocción, frescura y empaque.",
        },
        {
          label: "Alérgenos y Restricciones:",
          text: "La aplicación no dispone de un campo específico para registrar alergias, celiaquía o condiciones de salud. Si necesitas información sobre ingredientes o alérgenos, consulta directamente con el comercio antes de ordenar y evita incluir datos de salud en campos de texto libre.",
        },
        {
          label: "Farmacia y Medicamentos:",
          text: "Solo farmacias licenciadas por ARCSA despachan medicamentos de venta libre. Queda vetada la venta de fármacos con receta especial o controlados.",
        },
      ],
    },
  },
  {
    id: 5,
    title: "5. Rol de Comercios Afiliados y Repartidores Independientes",
    badge: "Deslinde Jurídico",
    icon: Bike,
    content: {
      summary:
        "Rapidy funciona como intermediario neutral entre proveedores mercantiles y transportistas urbanos autónomos.",
      points: [
        {
          label: "Independencia de Comercios:",
          text: "Fijan libremente sus precios, ingredientes, recetas, stock y asumen la garantía de sus productos.",
        },
        {
          label: "Autonomía de Repartidores:",
          text: "Prestan servicios de micro-logística por cuenta propia y de forma independiente, sin relación de dependencia laboral con Rapidy.",
        },
        {
          label: "Rol de Rapidy:",
          text: "Opera el software, facilita la geolocalización cuando la función está disponible y el canal de soporte para atender consultas y controversias.",
        },
      ],
    },
  },
  {
    id: 6,
    title: "6. Tiempos de Entrega, Recepción y Política de Espera (10 Min)",
    badge: "Logística Urbana",
    icon: Building2,
    content: {
      summary:
        "Las estimaciones de entrega en la app son calculadas en tiempo real en función del tráfico, clima y operatividad del local.",
      points: [
        {
          label: "Monitoreo GPS:",
          text: "El cliente visualiza el avance de preparación y desplazamiento del repartidor en el mapa de la app.",
        },
        {
          label: "Tiempo de Espera en Domicilio:",
          text: "El repartidor aguardará un máximo de diez (10) minutos tras avisar su llegada por timbre, llamada o chat.",
        },
        {
          label: "Ausencia del Destinatario:",
          text: "Superados los 10 minutos sin contacto, el pedido podrá cancelarse por causas atribuibles al usuario. Los reintegros, si corresponden, se evalúan conforme a la LODC y a la Política de Cancelaciones y Reembolsos.",
        },
      ],
    },
  },
  {
    id: 7,
    title: "7. Cancelaciones, Reembolsos y Reclamos (LODC)",
    badge: "LODC Arts. 4 y 45",
    icon: Scale,
    content: {
      summary:
        "Las cancelaciones, incidencias y reembolsos se gestionan de forma manual a través del canal de soporte, conforme a la LODC y a la Política de Cancelaciones y Reembolsos.",
      points: [
        {
          label: "Cancelación antes de preparación:",
          text: "Puedes solicitar la cancelación antes de que el comercio inicie la preparación o empaque del pedido. La procedencia se revisa según el estado del pedido; si ya realizaste una transferencia, el reintegro se coordina manualmente con soporte.",
        },
        {
          label: "Incidencias y reembolsos:",
          text: "Ante productos incompletos, en mal estado, derramados o no entregados, repórtalo por Soporte con el detalle y fotografías. No existe reembolso automático: cada caso se revisa y, si corresponde, se coordina la reposición o el reintegro manual en USD.",
        },
        {
          label: "Plazo recomendado de reporte:",
          text: "Para facilitar la trazabilidad, se recomienda reportar incidencias dentro de las 2 horas posteriores a la entrega (o 24 horas en productos no perecederos). Este plazo interno no extingue los derechos legales del consumidor.",
        },
      ],
      highlight:
        "Los derechos reconocidos por la LODC se mantienen vigentes. Los reembolsos no son automáticos y se gestionan caso por caso con soporte; no se prometen plazos ni medios que no estén disponibles.",
    },
  },
  {
    id: 8,
    title: "8. Mensajes de Datos y Consentimiento Digital (Ley 2002-67)",
    badge: "Comercio Electrónico",
    icon: FileText,
    content: {
      summary:
        "Aplicación de la Ley de Comercio Electrónico, Firmas Electrónicas y Mensajes de Datos (Ley N° 2002-67 de Ecuador).",
      points: [
        {
          label: "Eficacia Legal Probatoria:",
          text: "Las órdenes digitales y confirmaciones telemáticas gozan de idéntico valor legal que los contratos celebrados en papel.",
        },
        {
          label: "Consentimiento Informado:",
          text: "El uso de la plataforma y la confirmación de un pedido implican la aceptación de estos Términos y de la Política de Privacidad.",
        },
      ],
    },
  },
  {
    id: 9,
    title: "9. Propiedad Intelectual y Reglas de Uso Aceptable",
    badge: "Código INGENIOS",
    icon: ShieldAlert,
    content: {
      summary:
        "El software, código fuente, interfaz, marcas y logotipos de Rapidy están protegidos por el Código INGENIOS de Ecuador.",
      points: [
        {
          label: "Titularidad de Marcas y Algoritmos:",
          text: "Pertenecen exclusivamente a Rapidy o a sus legítimos licenciantes.",
        },
        {
          label: "Prohibición de Abuso:",
          text: "Prohibido el uso de bots, scraping, emuladores o alteración indebida de GPS para simular ubicaciones.",
        },
      ],
    },
  },
  {
    id: 10,
    title: "10. Ley Aplicable, Resolución de Controversias y Jurisdicción",
    badge: "Ecuador • LODC",
    icon: Scale,
    content: {
      summary:
        "Los presentes términos se rigen por el ordenamiento jurídico de la República del Ecuador y no limitan los derechos irrenunciables del consumidor.",
      points: [
        {
          label: "Atención y Mediación:",
          text: "Toda controversia se atenderá primero mediante los canales de soporte de Rapidy. Las partes podrán acudir a mediación en centros acreditados por el Consejo de la Judicatura en Ecuador cuando lo consideren conveniente.",
        },
        {
          label: "Justicia Ordinaria y Autoridades:",
          text: "Sin perjuicio de lo anterior, el consumidor puede acudir a los organismos de protección al consumidor y a los jueces competentes conforme a la LODC; no se le obliga a renunciar a fueros legalmente reconocidos.",
        },
      ],
      highlight:
        "Ley aplicable: República del Ecuador. Se respetan los derechos de los consumidores reconocidos por la LODC y la Constitución.",
    },
  },
];
