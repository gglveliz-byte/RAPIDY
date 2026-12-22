import { useState } from "react";
import { Link } from "react-router";
import { Download, CheckCircle2 } from "lucide-react";
import { usePWAInstall } from "@/hooks/usePWAInstall";

export default function DownloadApp() {
  const { canInstall, isInstalled, isIos, install } = usePWAInstall();
  const [notice, setNotice] = useState("");
  const [installing, setInstalling] = useState(false);

  const handleInstall = async () => {
    if (installing) return;
    if (!canInstall) {
      setNotice(
        isIos
          ? "En Safari, toca Compartir y elige «Agregar a pantalla de inicio»."
          : "Abre el menú del navegador y selecciona «Instalar aplicación» o «Agregar a la pantalla principal».",
      );
      return;
    }
    setInstalling(true);
    const outcome = await install();
    setInstalling(false);
    if (outcome === "dismissed") {
      setNotice("Instalación cancelada. Puedes intentarlo de nuevo cuando quieras.");
    } else if (outcome === "unavailable") {
      setNotice("Este navegador no permite instalar la aplicación automáticamente. Usa el menú del navegador.");
    }
  };

  return (
    <div className="mobile-container bg-surface dark:bg-[#0E0E12] min-h-screen flex flex-col items-center justify-center px-8 text-center text-zinc-900 dark:text-zinc-100">
      <div className="w-full max-w-sm flex flex-col items-center">
        <img
          src="/logotipo.jpeg"
          alt="Rapidy"
          className="w-32 h-32 object-contain mb-6 rounded-3xl shadow-sm"
        />
        <h1 className="text-3xl font-bold text-brand mb-3 tracking-tight">
          RAPIDY
        </h1>
        
        {isInstalled ? (
          <div className="flex flex-col items-center animate-in fade-in zoom-in duration-500">
            <CheckCircle2 className="w-16 h-16 text-emerald-500 dark:text-emerald-400 mb-4" />
            <h2 className="text-xl font-semibold text-zinc-900 dark:text-white mb-2">¡Instalación Exitosa!</h2>
            <p className="text-zinc-500 dark:text-zinc-400 text-center text-sm px-4">
              La aplicación ya está instalada en tu dispositivo. Puedes cerrar esta ventana y abrir Rapidy desde tu pantalla de inicio.
            </p>
          </div>
        ) : (
          <>
            <p className="text-zinc-500 dark:text-zinc-400 text-base mb-10 px-4">
              Descarga nuestra aplicación para acceder más rápido y pedir lo que quieras en minutos.
            </p>
            
            <button
              type="button"
              onClick={() => void handleInstall()}
              disabled={installing}
              className="w-full h-14 bg-brand flex items-center justify-center gap-3 text-white font-semibold text-lg rounded-2xl shadow-lg hover:bg-brand-strong active:scale-[0.98] transition-all touch-target disabled:opacity-50"
            >
              <Download className="w-6 h-6" />
              {installing ? "Instalando…" : "Descargar App"}
            </button>
            {notice && (
              <p role="status" className="mt-4 text-sm text-zinc-600 dark:text-zinc-300">
                {notice}
              </p>
            )}
          </>
        )}
        <Link to="/" className="mt-6 inline-flex min-h-11 items-center text-sm font-semibold text-brand underline">
          Volver al inicio
        </Link>
      </div>
    </div>
  );
}
