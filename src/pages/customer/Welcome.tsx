import { Link, Navigate } from "react-router";
import { ArrowRight } from "lucide-react";
import { useCustomerSession } from "@/hooks/useCustomerSession";

export default function Welcome() {
  const { isAuthenticated } = useCustomerSession();
  if (isAuthenticated) return <Navigate to="/home" replace />;

  return (
    <main className="flex min-h-[100dvh] flex-col bg-[#171513] text-white md:grid md:grid-cols-2">
      <div className="relative min-h-[min(38dvh,18rem)] flex-1 overflow-hidden bg-[#20180f] md:min-h-[18rem]">
        <img src="/rapidy-portada.webp" alt="" aria-hidden="true"
          width={900} height={1600}
          className="pointer-events-none absolute inset-0 h-full w-full scale-110 select-none object-cover opacity-40 blur-2xl" />
        <img src="/rapidy-portada.webp" alt="Repartidor de RAPIDY frente a la iglesia y la fuente de la piña"
          width={900} height={1600} fetchPriority="high"
          className="absolute inset-0 h-full w-full object-contain" />
      </div>

      <div className="relative flex shrink-0 flex-col justify-center px-5 pb-[max(1rem,env(safe-area-inset-bottom))] md:grid md:grid-rows-[1fr_auto] md:px-12 md:pt-8">
        <div className="mx-auto w-full max-w-md md:self-center">
          <p className="text-xs font-black uppercase tracking-[0.22em] text-[#FFA052]">RAPIDY</p>
          <h1 className="mt-2 text-3xl font-black leading-[1.04] sm:text-4xl lg:text-5xl">Todo lo que quieras, en un solo pedido</h1>
          <p className="mt-3 text-sm text-stone-300 sm:text-base">Descubre negocios locales y pide desde tu celular.</p>
          <div className="mt-5 grid grid-cols-2 gap-2 sm:gap-3">
            <Link to="/register" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#FF790F] px-3 text-sm font-extrabold text-stone-950 hover:bg-orange-300">
              Crear cuenta <ArrowRight size={15} className="hidden sm:block" />
            </Link>
            <Link to="/customer-login" className="flex min-h-12 items-center justify-center rounded-xl border border-white/35 px-3 text-sm font-bold hover:bg-white/10">
              Iniciar sesión
            </Link>
          </div>
          <div className="mt-4 flex flex-wrap justify-between gap-x-4 border-t border-white/15 pt-2 text-xs">
            <Link to="/socios" className="inline-flex min-h-11 items-center font-semibold text-[#FFA052] hover:underline">Trabaja con nosotros</Link>
            <Link to="/login" className="inline-flex min-h-11 items-center font-semibold text-stone-300 hover:underline">Ya soy socio</Link>
          </div>
        </div>
        <footer className="mx-auto mt-2 flex w-full max-w-md flex-wrap gap-x-4 text-xs text-stone-300">
          <Link className="py-2 hover:underline" to="/terminos-y-condiciones">Términos</Link>
          <Link className="py-2 hover:underline" to="/politica-de-privacidad">Privacidad</Link>
          <Link className="py-2 hover:underline" to="/legal">Centro legal</Link>
        </footer>
      </div>
    </main>
  );
}
