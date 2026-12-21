import { useNavigate } from "react-router";
import { AlertCircle } from "lucide-react";
import DriverLayout from "@/components/DriverLayout";

export function DriverSessionMissing({ title }: { title: string }) {
  const navigate = useNavigate();
  return (
    <DriverLayout title={title} subtitle="Sesión no disponible">
      <section className="flex min-h-[55vh] flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertCircle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">No pudimos recuperar tu sesión</h2>
        <p className="max-w-xs text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          Vuelve a iniciar sesión como repartidor para continuar.
        </p>
        <button
          type="button"
          onClick={() => navigate("/login", { replace: true })}
          className="mt-2 min-h-11 rounded-xl bg-brand px-5 text-xs font-bold text-zinc-950"
        >
          Ir al inicio de sesión
        </button>
      </section>
    </DriverLayout>
  );
}
