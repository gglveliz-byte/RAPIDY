import { useEffect, useRef, useState } from "react";
import { ChatRecorder } from "./ChatRecorder";
import { Paperclip } from "lucide-react";
import { toast } from "sonner";
import { trpcCall, useSendChatMessage } from "@/hooks/useDeliveryData";

type Role = "customer" | "driver";
const mimeTypes = ["image/jpeg", "image/png", "image/webp", "audio/mpeg", "audio/mp4", "audio/ogg", "audio/webm", "audio/wav"];
export function ChatAttach({ orderId, role }: { orderId: number; role: Role }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!file?.type.startsWith("audio/")) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const send = useSendChatMessage(orderId);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  async function submit(selected: File) {
    if (sending || sendingRef.current || !Number.isSafeInteger(orderId) || orderId < 1) return;
    sendingRef.current = true;
    setSending(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(selected);
      });
      await send.mutateAsync({ orderId, as: role, message: "Archivo adjunto", attachment: { mime: selected.type, base64: data } });
      setFile(undefined);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo enviar el archivo.");
    } finally { sendingRef.current = false; setSending(false); }
  }
  return <div className="shrink-0 px-3 py-1 flex items-center gap-2 flex-wrap border-t text-xs">
    <input ref={input} type="file" accept={mimeTypes.join(",")} hidden onChange={e => {
      const selected = e.target.files?.[0];
      e.target.value = "";
      if (!selected) return;
      if (!mimeTypes.includes(selected.type) || selected.size > 3 * 1024 * 1024 || selected.size === 0) {
        toast.error("Selecciona una foto o audio compatible de hasta 3 MB.");
        return;
      }
      setFile(selected);
    }} />
    <button type="button" disabled={sending} onClick={() => input.current?.click()} className="inline-flex min-h-11 items-center gap-1">
      <Paperclip size={14} /> Adjuntar foto o audio
    </button>
    {!file && !sending && <ChatRecorder onRecord={setFile} />}
    {file && <>
      {preview && <audio controls preload="none" src={preview} aria-label="Escuchar audio antes de enviar" className="w-full h-10" />}
      <span className="max-w-32 truncate">{file.name}</span>
      <button type="button" disabled={sending} onClick={() => void submit(file)} className="underline">{sending ? "Enviando…" : "Enviar archivo"}</button>
      <button type="button" disabled={sending} onClick={() => setFile(undefined)}>Quitar</button>
    </>}
  </div>;
}

export function ChatMedia({ orderId, messageId, mime, role }: { orderId: number; messageId: number; mime: string; role: Role }) {
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  useEffect(() => () => { if (source) URL.revokeObjectURL(source); }, [source]);
  async function reveal() {
    if (loading || loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      const data = await trpcCall<{mime: string; base64: string}>("chat.getAttachment", { orderId, messageId, as: role });
      if (data.mime !== mime || !mimeTypes.includes(mime)) throw new Error("Formato de archivo no compatible.");
      setSource(URL.createObjectURL(new Blob([Uint8Array.from(atob(data.base64), char => char.charCodeAt(0))], { type: data.mime })));
    } catch {
      toast.error("No se pudo abrir el archivo. Reintenta.");
    } finally { loadingRef.current = false; setLoading(false); }
  }
  return source
    ? mime.startsWith("image/") ? <img src={source} alt="Foto adjunta" className="max-w-full max-h-56 rounded-md" /> :
      <audio className="w-full max-w-56" src={source} controls preload="none" aria-label="Audio adjunto" />
    : <button type="button" onClick={() => void reveal()} disabled={loading} className="text-xs underline">{loading ? "Cargando…" : mime.startsWith("image/") ? "Abrir foto" : "Abrir audio"}</button>;
}
