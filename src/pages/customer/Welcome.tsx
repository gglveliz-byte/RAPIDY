import { Link, Navigate } from "react-router";
import { ArrowRight, Bike, ChevronRight, Store } from "lucide-react";
import { useCustomerSession } from "@/hooks/useCustomerSession";

export default function Welcome() {
  const { isAuthenticated } = useCustomerSession();
  if (isAuthenticated) return <Navigate to="/home" replace />;

  return (
    <main className="min-h-[100dvh] bg-[#171513] text-white md:grid md:grid-cols-2">
      <div className="relative min-h-[18rem] bg-[#20180f] h-[47dvh] md:h-auto">
        <img src="/rapidy-portada.webp" alt="Repartidor de RAPIDY frente a la iglesia y la fuente de la piña"
          width={900} height={1600} fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-[center_37%] md:object-[center_62%]" />
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#171513] to-transparent md:hidden" />
      </div>

      <div className="relative flex flex-col justify-center px-5 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-12 md:py-8">
        <div className="mx-auto w-full max-w-md">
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
          <div className="mt-5 border-t border-white/15 pt-3">
            <h2 className="text-sm font-bold">Únete a RAPIDY</h2>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Link to="/socios?tipo=negocio" className="flex min-h-11 items-center gap-2 rounded-lg bg-white/10 px-2.5 text-xs font-semibold hover:bg-white/20 sm:text-sm">
                <Store className="shrink-0 text-[#FFA052]" size={17} /> Registrar negocio <ChevronRight className="ml-auto hidden sm:block" size={15} />
              </Link>
              <Link to="/socios?tipo=repartidor" className="flex min-h-11 items-center gap-2 rounded-lg bg-white/10 px-2.5 text-xs font-semibold hover:bg-white/20 sm:text-sm">
                <Bike className="shrink-0 text-[#FFA052]" size={17} /> Quiero repartir <ChevronRight className="ml-auto hidden sm:block" size={15} />
              </Link>
            </div>
            <Link to="/login" className="mt-2 inline-flex min-h-9 items-center text-xs font-semibold text-[#FFA052] hover:underline">Ya soy socio · Entrar al panel</Link>
          </div>
          <footer className="mt-2 flex flex-wrap gap-x-4 text-xs text-stone-300">
            <Link className="py-2 hover:underline" to="/terminos-y-condiciones">Términos</Link>
            <Link className="py-2 hover:underline" to="/politica-de-privacidad">Privacidad</Link>
            <Link className="py-2 hover:underline" to="/legal">Centro legal</Link>
          </footer>
        </div>
      </div>
    </main>
  );
}
