import { lastPanel } from "@/lib/sessionRecovery";
import { Link, Navigate } from "react-router";
import { ArrowRight } from "lucide-react";
import { useCustomerSession } from "@/hooks/useCustomerSession";

const action = "flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 text-sm font-extrabold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white motion-safe:transition active:translate-y-0.5 sm:min-h-14 sm:px-4";

export default function Welcome() {
  const { isAuthenticated } = useCustomerSession();
  const panel = lastPanel();
  if (panel) return <Navigate to={panel} replace />;
  if (isAuthenticated) return <Navigate to="/home" replace />;

  return (
    <main className="relative isolate flex min-h-[100dvh] flex-col justify-end overflow-hidden bg-[#171513] text-white">
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <img src="/rapidy-portada.webp" alt="" aria-hidden="true" width={900} height={1600}
          className="absolute inset-0 h-full w-full scale-110 select-none object-cover object-center opacity-60 blur-3xl" />
        <img src="/rapidy-portada.webp" alt="Repartidor de RAPIDY frente a la iglesia y la fuente de la piña"
          width={900} height={1600} fetchPriority="high"
          className="absolute left-1/2 top-[max(0px,calc(25dvh_-_44.444vw))] h-auto w-[min(100%,56.25dvh)] max-w-none -translate-x-1/2 select-none [mask-image:linear-gradient(to_bottom,transparent,black_8%,black_90%,transparent)] [@media(min-aspect-ratio:9/16)]:[mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)] md:left-[39%]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_44%,rgba(17,13,12,.36)_65%,rgba(17,13,12,.94)_100%)] md:bg-[linear-gradient(105deg,transparent_35%,rgba(17,13,12,.32)_57%,rgba(17,13,12,.88)_100%)]" aria-hidden="true" />
      </div>

      <div className="mx-auto w-full max-w-lg px-5 pb-[max(0.7rem,env(safe-area-inset-bottom))] pt-[min(45dvh,17rem)] md:ml-auto md:mr-[clamp(1.5rem,7vw,7rem)] md:w-[46%] md:px-0 md:pb-5 md:pt-36">
        <div className="max-w-md [text-shadow:0_2px_16px_#110d0c,0_1px_3px_#110d0c]">
          <p className="text-xs font-black uppercase tracking-[0.22em] text-[#FFB471]">RAPIDY</p>
          <h1 className="mt-1 text-[clamp(1.55rem,6.6vw,2.65rem)] font-black leading-[1.04] lg:text-5xl">Todo lo que quieras, en un solo pedido</h1>
          <p className="mt-2 text-sm text-stone-100 sm:text-base">Descubre negocios locales y pide desde tu celular.</p>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Link to="/register" className={action + " bg-gradient-to-b from-[#ffb567] to-[#ff790f] text-[#261308] shadow-[0_4px_0_#9c4208,0_10px_24px_#110d0c99,inset_0_1px_0_#ffe2b7] hover:brightness-110 active:shadow-[0_2px_0_#9c4208,0_4px_12px_#110d0c99]"}>
            Crear cuenta <ArrowRight size={15} className="hidden sm:block" />
          </Link>
          <Link to="/customer-login" className={action + " bg-gradient-to-b from-[#fff9ee] to-[#efdcc6] text-[#281a12] shadow-[0_4px_0_#ab8a6d,0_10px_24px_#110d0c99,inset_0_1px_0_white] hover:brightness-105 active:shadow-[0_2px_0_#ab8a6d,0_4px_12px_#110d0c99]"}>
            Iniciar sesión
          </Link>
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-x-4 text-xs [text-shadow:0_1px_6px_#110d0c]">
          <Link to="/socios" className="inline-flex min-h-11 items-center font-bold text-[#FFB471] hover:underline">Trabaja con nosotros</Link>
          <Link to="/login" className="inline-flex min-h-11 items-center font-semibold text-white hover:underline">Ya soy socio</Link>
        </div>
        <footer className="flex flex-wrap gap-x-4 text-xs text-stone-200 [text-shadow:0_1px_6px_#110d0c]">
          <Link className="py-2 hover:underline" to="/terminos-y-condiciones">Términos</Link>
          <Link className="py-2 hover:underline" to="/politica-de-privacidad">Privacidad</Link>
          <Link className="py-2 hover:underline" to="/legal">Centro legal</Link>
        </footer>
      </div>
    </main>
  );
}
