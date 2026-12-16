import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_MS = 60_000;
const formats = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
type Draft = {
  stream?: MediaStream;
  recorder?: MediaRecorder;
  timeout?: number;
};
function clean(draft: Draft) {
  window.clearTimeout(draft.timeout);
  if (draft.recorder) {
    draft.recorder.onstop = draft.recorder.ondataavailable = draft.recorder.onerror = null;
    if (draft.recorder.state !== "inactive") draft.recorder.stop();
  }
  draft.stream?.getTracks().forEach(track => track.stop());
}

export function ChatRecorder({ onRecord }: { onRecord: (file: File) => void }) {
  const active = useRef<Draft | undefined>(undefined);
  const [phase, setPhase] = useState<"idle" | "requesting" | "recording" | "stopping">("idle");
  const [error, setError] = useState("");
  const supported = typeof MediaRecorder !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function" &&
    formats.some(format => MediaRecorder.isTypeSupported(format));
  function cancel() {
    const draft = active.current;
    active.current = undefined;
    if (draft) clean(draft);
    setPhase("idle");
  }
  useEffect(() => {
    function hide() { if (document.hidden && active.current) cancel(); }
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      const draft = active.current;
      active.current = undefined;
      if (draft) clean(draft);
    };
  }, []);
  async function start() {
    if (!supported || active.current) return;
    const draft: Draft = {};
    active.current = draft;
    setError("");
    setPhase("requesting");
    try {
      const mimeType = formats.find(format => MediaRecorder.isTypeSupported(format))!;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      draft.stream = stream;
      if (active.current !== draft) { clean(draft); return; }
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 });
      draft.recorder = recorder;
      let bytes = 0;
      const parts: Blob[] = [];
      const stop = () => {
        if (active.current === draft && recorder.state === "recording") {
          setPhase("stopping");
          recorder.stop();
        }
      };
      recorder.onerror = () => {
        cancel();
        setError("No se pudo grabar el audio. Puedes adjuntar un archivo.");
      };
      recorder.ondataavailable = ({ data }) => {
        if (!data.size) return;
        bytes += data.size;
        if (bytes > MAX_BYTES) {
          cancel();
          setError("La nota supera 3 MB. Graba una más corta.");
        } else parts.push(data);
      };
      recorder.onstop = () => {
        if (active.current !== draft) return;
        cancel();
        if (bytes < 12) { setError("No se capturó audio. Intenta otra vez."); return; }
        const type = mimeType.split(";")[0];
        onRecord(new File(parts, "Nota de voz." + (type === "audio/mp4" ? "m4a" : type.split("/")[1]), { type }));
      };
      recorder.start(250);
      draft.timeout = window.setTimeout(stop, MAX_MS);
      setPhase("recording");
    } catch {
      if (active.current !== draft) return;
      cancel();
      setError("No hay acceso al micrófono. Revisa los permisos o adjunta un audio.");
    }
  }
  return <>
    {phase === "idle" && <button type="button" disabled={!supported} onClick={() => void start()}
      className="inline-flex items-center gap-1 min-h-11"><Mic size={14} /> Grabar audio</button>}
    {phase === "requesting" && <span role="status">Esperando permiso…</span>}
    {phase === "recording" && <button type="button" className="min-h-11 font-medium" onClick={() => {
      if (active.current?.recorder?.state === "recording") {
        setPhase("stopping");
        active.current.recorder.stop();
      }
    }}>Detener grabación</button>}
    {phase === "stopping" && <span role="status">Preparando nota…</span>}
    {phase !== "idle" && <button type="button" className="min-h-11" onClick={cancel}>Cancelar grabación</button>}
    {!supported && <span>Grabación no disponible. Puedes adjuntar audio.</span>}
    {error && <span role="alert" className="basis-full">{error}</span>}
  </>;
}
