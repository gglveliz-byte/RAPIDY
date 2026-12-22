import { useState } from "react";
import { Link } from "react-router";
import { Download, CheckCircle2 } from "lucide-react";
import { usePWAInstall } from "@/hooks/usePWAInstall";

export default function DownloadPartners() {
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
    <div className="mobile-container bg-ink min-h-screen flex flex-col items-center justify-center px-8 text-center">
      <div className="w-full max-w-sm flex flex-col items-center">
        <img
          src="/logotipo.jpeg"
          alt="Rapidy Socios"
          className="w-32 h-32 object-contain mb-6 rounded-3xl shadow-lg ring-4 ring-white/10"
        />
        <h1 className="text-3xl font-bold text-white mb-3 tracking-tight">
          RAPIDY <span className="text-zinc-400">Socios</span>
        </h1>
        
        {isInstalled ? (
          <div className="flex flex-col items-center animate-in fade-in zoom-in duration-500">
            <CheckCircle2 className="w-16 h-16 text-brand mb-4" />
            <h2 className="text-xl font-semibold text-white mb-2">¡Instalación Exitosa!</h2>
            <p className="text-zinc-400 text-center text-sm px-4">
              La aplicación de Socios ya está instalada. Puedes cerrar esta ventana y abrirla desde la pantalla de inicio de tu celular para comenzar a trabajar.
            </p>
          </div>
        ) : (
          <>
            <p className="text-zinc-400 text-base mb-10 px-4">
              Descarga la herramienta de trabajo para gestionar tus pedidos, viajes y ganancias directamente desde tu celular.
            </p>
            
            <button
              type="button"
              onClick={() => void handleInstall()}
              disabled={installing}
              className="w-full h-14 bg-brand flex items-center justify-center gap-3 text-zinc-950 font-bold text-lg rounded-2xl shadow-lg hover:bg-brand-strong active:scale-[0.98] transition-all touch-target border border-brand/20 disabled:opacity-50"
            >
              <Download className="w-6 h-6" />
              {installing ? "Instalando…" : "Descargar App de Socios"}
            </button>
            {notice && (
              <p role="status" className="mt-4 text-sm text-zinc-300">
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
