/**
 * @archivo src/pages/customer/components/HomeFeaturedCommerces.tsx
 * @modulo 02-customer-home (Sección de Restaurantes Destacados)
 * @proposito
 *   Muestra la hilera de "Restaurantes destacados" y platillos populares
 *   conforme al diseño del mockup y compatibilidad nativa con Modo Oscuro (Dark Velvet #0E0E12)
 *   y Modo Claro. Muestra imágenes gastronómicas, tiempos de entrega,
 *   puntuación con estrellas y botón de acceso directo al menú del comercio.
 *
 * @resumen_contenido
 *   - Componente `HomeFeaturedCommerces`: Encabezado con enlace "Ver más >",
 *     carrusel horizontal deslizable con tarjetas dark:bg-[#1A1A1E], bordes sutiles
 *     dark:border-white/10 y badges de estado e información de entrega.
 *
 * @dependencias_internas
 *   - `safeImage` (@/lib/imageUtils)
 *
 * @dependencias_externas
 *   - `lucide-react` (`Star`, `Clock`, `ChevronRight`)
 *   - `react-router` (`useNavigate`)
 *
 * @tablas_bd_o_redis
 *   - PostgreSQL (Neon): `commerces`
 */

import { useNavigate } from "react-router";
import { Star, Clock, ChevronRight } from "lucide-react";
import { imageBackground } from "@/lib/imageUtils";

interface Commerce {
  id: number;
  name: string;
  description: string;
  logo: string;
  coverImage: string;
  rating: string;
  deliveryTime: string;
  minOrder: string;
  isOpen: string;
}

interface HomeFeaturedCommercesProps {
  commerces: Commerce[];
  loading?: boolean;
}

export function HomeFeaturedCommerces({
  commerces,
  loading = false,
}: HomeFeaturedCommercesProps) {
  const navigate = useNavigate();

  return (
    <div className="w-full">
      {/* Section Header */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-base sm:text-lg font-black text-zinc-900 dark:text-white tracking-tight">
          Restaurantes destacados
        </h2>
        <button
          onClick={() => navigate("/search")}
          className="text-xs font-bold text-brand hover:text-brand-strong flex items-center gap-0.5 cursor-pointer transition-colors"
        >
          <span>Ver más</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Horizontal Carousel */}
      {loading ? (
        <div className="flex gap-3 overflow-x-auto no-scrollbar">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="min-w-[200px] h-44 bg-zinc-200 dark:bg-[#1A1A1E] border border-transparent dark:border-white/5 rounded-3xl animate-pulse"
            />
          ))}
        </div>
      ) : commerces.length === 0 ? (
        <div className="p-6 bg-white dark:bg-[#1A1A1E] rounded-2xl text-center border border-zinc-100 dark:border-white/10 shadow-xs">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">No hay restaurantes disponibles en este momento</p>
        </div>
      ) : (
        <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-2">
          {commerces.map((commerce) => (
            <button
              key={commerce.id}
              type="button"
              onClick={() => navigate(`/store/${commerce.id}`)}
              className="min-w-[190px] sm:min-w-[210px] bg-white dark:bg-[#1A1A1E] rounded-3xl overflow-hidden border border-zinc-100 dark:border-white/10 shadow-[0_6px_20px_rgba(0,0,0,0.06)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.35)] hover:shadow-lg hover:-translate-y-1 active:scale-[0.98] transition-all cursor-pointer flex flex-col justify-between group text-left"
            >
              {/* Cover Image */}
              <div
                className="h-28 w-full bg-zinc-100 dark:bg-zinc-800 bg-cover bg-center relative overflow-hidden"
                style={{
                  backgroundImage: imageBackground(commerce.coverImage, "cover"),
                }}
              >
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20" />
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-[10px] font-bold text-white shadow-xs">
                  <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                  <span>{commerce.rating || "4.0"}</span>
                </div>
                <div className="absolute bottom-2 left-2.5 flex items-center gap-1 text-[10px] font-semibold text-white/90">
                  <Clock className="w-3 h-3 text-white/80" />
                  <span>{commerce.deliveryTime || "—"}</span>
                </div>
              </div>

              {/* Info Body */}
              <div className="p-3">
                <h3 className="font-bold text-zinc-900 dark:text-white text-sm truncate group-hover:text-brand transition-colors">
                  {commerce.name}
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                  {commerce.description || "Comida deliciosa"}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

