import { reportNonFatal } from "@/lib/errors";
import { LEGAL_CONTACT_PHONE_DISPLAY, LEGAL_CONTACT_TEL } from "@contracts/privacy-contacts";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowLeft, Bike, CheckCircle2, Store } from "lucide-react";
import PhoneInput from "@/components/PhoneInput";
import { trpc } from "@/providers/trpc";
import { getAddressFromCoords } from "@/lib/locationUtils";
import { parsePhone } from "@contracts/phone";
import { readPartnerPoint, type PartnerPoint } from "@contracts/partner-location";

const inputStyle = "min-h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-orange-500 dark:border-white/20 dark:bg-zinc-800 dark:text-white";
const buttonStyle = "min-h-11 rounded-lg bg-[#FF790F] px-4 text-sm font-bold text-stone-950 hover:bg-orange-400 disabled:opacity-50";
const statusCopy = { pending: "Recibida. Tu solicitud está en revisión.", approved: "Tu solicitud fue aprobada. Ya puedes ingresar al panel.", rejected: "La solicitud no fue aprobada.", withdrawn: "La solicitud fue retirada." };
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

async function toPrivateJpeg(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10_000_000) {
    throw new Error("Elige una foto JPG, PNG o WebP de hasta 10 MB.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const cap = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * cap));
    canvas.height = Math.max(1, Math.round(bitmap.height * cap));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No pudimos preparar la foto.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.86, 0.75, 0.64, 0.53]) {
      const data = canvas.toDataURL("image/jpeg", quality);
      if (data.length < 933350) return data;
    }
    throw new Error("Usa una foto más pequeña.");
  } finally { bitmap.close(); }
}

export default function Apply() {
  const [params, setParams] = useSearchParams();
  const selected = params.get("tipo");
  const kind = selected === "repartidor" ? "driver" : selected === "negocio" ? "merchant" : null;
  const [address, setAddress] = useState("");
  const [mapLink, setMapLink] = useState("");
  const [point, setPoint] = useState<PartnerPoint | null>(null);
  const [mapNotice, setMapNotice] = useState("");
  const [locating, setLocating] = useState(false);
  const [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState<"Moto" | "Bicicleta" | "Auto">("Moto");
  const [sent, setSent] = useState("");
  const [typed, setTyped] = useState("");
  const [lookup, setLookup] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [error, setError] = useState("");
  const [preparing, setPreparing] = useState(false);
  const categories = trpc.category.list.useQuery(undefined, { enabled: kind === "merchant" && !sent });
  const submit = trpc.partner.submit.useMutation();
  const status = trpc.partner.status.useQuery({ reference: lookup }, { enabled: !!lookup, retry: false });

  function switchTo(value: "negocio" | "repartidor") {
    setPhone("");
    setAddress("");
    setMapLink("");
    setPoint(null);
    setMapNotice("");
    setError("");
    setSent("");
    setParams({ tipo: value });
  }

  function readMap() {
    const pin = readPartnerPoint(mapLink);
    setPoint(pin);
    setMapNotice(pin ? "Punto guardado. Confirma que corresponda al local." :
      "No pude extraer coordenadas. Pega el enlace completo de Google Maps o las coordenadas del punto.");
  }

  async function locateMe() {
    if (locating) return;
    if (!navigator.geolocation) { setMapNotice("Aquí no está disponible la ubicación."); return; }
    setLocating(true);
    setMapNotice("");
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000, enableHighAccuracy: true }));
      const { latitude, longitude } = position.coords;
      setPoint({ lat: latitude, lng: longitude });
      setMapLink(`${latitude.toFixed(6)},${longitude.toFixed(6)}`);
      setMapNotice("Punto guardado. Verifica la dirección del local.");
      try {
        const suggestion = await getAddressFromCoords(latitude, longitude);
        if (suggestion) setAddress(current => current.trim() ? current : suggestion);
      } catch (error) { reportNonFatal("partner reverse geocode", error); }
    } catch { setMapNotice("No se pudo obtener tu ubicación. Escribe la dirección o pega el punto."); }
    finally { setLocating(false); }
  }

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (preparing || submit.isPending) return;
    setError("");
    if (!kind) return;
    const data = new FormData(e.currentTarget);
    const get = (key: string) => String(data.get(key) ?? "").trim();
    const password = String(data.get("password") ?? "");
    if (password !== data.get("repeatPassword")) { setError("Las contraseñas no coinciden."); return; }
    const validPhone = parsePhone(phone);
    if (!validPhone || !data.get("accepted")) { setError("Completa un WhatsApp válido y acepta la revisión de la solicitud."); return; }
    const base = { name: get("name"), phone: validPhone.number, zone: get("zone"), password, accepted: true as const };
    setPreparing(true);
    try {
      const selectedPhoto = data.get("photo");
      const needsPhoto = kind === "merchant" || vehicle !== "Bicicleta";
      if (needsPhoto && (!(selectedPhoto instanceof File) || !selectedPhoto.size)) throw new Error("Adjunta la foto solicitada.");
      const photo = needsPhoto ? await toPrivateJpeg(selectedPhoto as File) : undefined;
      const result = await submit.mutateAsync(kind === "merchant"
        ? { ...base, kind, email: get("email"), businessName: get("businessName"), categoryId: Number(get("categoryId")),
            address: get("address"), pin: point ?? undefined, photo: photo! }
        : { ...base, kind, vehicle, plate: vehicle === "Bicicleta" ? undefined : get("plate"),
            licenseType: (vehicle === "Bicicleta" ? undefined : get("licenseType")) as
              "A" | "A1" | "B" | "C" | "C1" | "D" | "D1" | "E" | "E1" | "F" | "G" | "Otra" | undefined, photo });
      setSent(result.reference);
      setTyped(result.reference);
    } catch (e) {
      setError(e instanceof Error && e.message && !e.message.startsWith("[") ? e.message : "Revisa los campos de la solicitud e inténtalo de nuevo.");
    } finally { setPreparing(false); }
  }

  return <main className="min-h-[100dvh] bg-[#f8f6f3] px-4 py-5 text-zinc-900 dark:bg-[#171513] dark:text-white sm:px-8 sm:py-8">
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <Link to="/" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} /> Inicio</Link>
        <Link to="/login" className="inline-flex min-h-11 items-center text-sm font-bold underline">Ya soy socio</Link>
      </div>
      <header className="mt-2 max-w-2xl">
        <p className="text-xs font-extrabold uppercase tracking-widest text-orange-800 dark:text-orange-300">RAPIDY · Socios</p>
        <h1 className="mt-1 text-3xl font-black leading-tight">Postula para trabajar con RAPIDY</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">Revisamos tus datos antes de habilitar el acceso. El registro no activa tu cuenta automáticamente.</p>
      </header>

      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(16rem,0.48fr)]">
        <section className="min-w-0 rounded-2xl border bg-white p-4 dark:border-white/15 dark:bg-zinc-900 sm:p-6">
          {!kind ? <div className="space-y-3">
            <button type="button" className={buttonStyle + " w-full"} onClick={() => switchTo("repartidor")}><Bike className="mr-2 inline" size={17} /> Quiero registrarme como repartidor</button>
            <button type="button" className={buttonStyle + " w-full"} onClick={() => switchTo("negocio")}><Store className="mr-2 inline" size={17} /> Quiero registrar mi negocio</button>
          </div> : <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-black">{kind === "merchant" ? "Registro de negocio" : "Registro de repartidor"}</h2>
            <button type="button" className="min-h-11 text-sm font-semibold underline" disabled={preparing}
              onClick={() => { setSent(""); setParams({}); }}>Cambiar tipo de solicitud</button>
          </div>
          {sent ? <div role="status" className="space-y-3">
            <CheckCircle2 className="text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-xl font-black">Solicitud recibida</h2>
            <p className="text-sm">Guarda este folio para consultar el estado. Admin revisará y confirmará tu contacto antes de habilitar el acceso.</p>
            <code className="block select-all break-all rounded-lg bg-zinc-100 p-3 text-sm dark:bg-zinc-800">{sent}</code>
          </div> : <form key={kind} onSubmit={send} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-semibold"><span>{kind === "merchant" ? "Nombre del responsable" : "Nombre completo"}</span>
                <input name="name" required minLength={2} maxLength={200} autoComplete="name" className={inputStyle} /></label>
              <label className="space-y-1 text-sm font-semibold"><span>Ciudad o zona de trabajo</span>
                <input name="zone" required minLength={2} maxLength={120} autoComplete="address-level2" className={inputStyle} /></label>
              <div className="sm:col-span-2"><PhoneInput value={phone} onChange={setPhone} /></div>
              {kind === "merchant" ? <>
                <label className="space-y-1 text-sm font-semibold"><span>Nombre del negocio</span>
                  <input name="businessName" required minLength={2} maxLength={200} autoComplete="organization" className={inputStyle} /></label>
                <label className="space-y-1 text-sm font-semibold"><span>Categoría</span>
                  <select name="categoryId" required defaultValue="" className={inputStyle}>
                    <option value="" disabled>{categories.isFetching ? "Cargando…" : "Selecciona una categoría"}</option>
                    {categories.data?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-sm font-semibold"><span>Correo para ingresar</span>
                  <input type="email" name="email" required maxLength={200} autoComplete="email" className={inputStyle} /></label>
                <label className="space-y-1 text-sm font-semibold"><span>Dirección del local</span>
                  <input name="address" value={address} onChange={e => setAddress(e.target.value)} required minLength={5} maxLength={400} autoComplete="street-address" className={inputStyle} /></label>
                <div className="space-y-2 rounded-xl border p-3 dark:border-white/20 sm:col-span-2">
                  <label className="block text-sm font-semibold">Punto del local (opcional)
                    <input className={inputStyle} placeholder="Enlace completo de Google Maps o latitud, longitud"
                      value={mapLink} onChange={e => { setMapLink(e.target.value); setPoint(null); setMapNotice(""); }} />
                  </label>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold">
                    <button type="button" className="min-h-10 underline" onClick={readMap}>Leer punto</button>
                    <button type="button" className="min-h-10 underline" onClick={() => void locateMe()} disabled={locating}>{locating ? "Buscando ubicación…" : "Usar mi ubicación"}</button>
                    <a className="inline-flex min-h-10 items-center underline" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address || "Mapa")}`} target="_blank" rel="noopener noreferrer">Abrir Google Maps</a>
                  </div>
                  {mapNotice && <p role="status" className="text-xs">{mapNotice}</p>}
                </div>
                <label className="space-y-1 text-sm font-semibold sm:col-span-2"><span>Foto del frente del local</span>
                  <input type="file" name="photo" required accept="image/jpeg,image/png,image/webp" className={inputStyle + " py-2"} /></label>
              </> : <>
                <label className="space-y-1 text-sm font-semibold"><span>Vehículo</span>
                  <select name="vehicle" value={vehicle} onChange={e => setVehicle(e.target.value as typeof vehicle)} className={inputStyle}>
                    <option>Moto</option><option>Bicicleta</option><option>Auto</option>
                  </select></label>
                {vehicle !== "Bicicleta" && <label className="space-y-1 text-sm font-semibold"><span>Placa</span>
                  <input name="plate" required minLength={3} maxLength={12} autoCapitalize="characters" className={inputStyle} /></label>}
                {vehicle !== "Bicicleta" && <>
                  <label className="space-y-1 text-sm font-semibold"><span>Tipo de licencia</span>
                    <select name="licenseType" required defaultValue="" className={inputStyle}><option value="" disabled>Selecciona el tipo</option>
                      {["A", "A1", "B", "C", "C1", "D", "D1", "E", "E1", "F", "G", "Otra"].map(l => <option key={l}>{l}</option>)}
                    </select></label>
                  <label className="space-y-1 text-sm font-semibold sm:col-span-2"><span>Foto de tu licencia</span>
                    <input type="file" name="photo" required accept="image/jpeg,image/png,image/webp" className={inputStyle + " py-2"} />
                    <small className="block text-zinc-600 dark:text-zinc-300">Solo la verá Admin para revisar tu solicitud. No adjuntes otros documentos.</small></label>
                </>}
                <p className="text-xs text-zinc-600 dark:text-zinc-300 sm:col-span-2">Ingresarás con tu número de celular una vez que Admin verifique tus datos y apruebe la solicitud.</p>
              </>}
              <label className="space-y-1 text-sm font-semibold"><span>Contraseña</span>
                <input type="password" name="password" autoComplete="new-password" required minLength={10} maxLength={72} className={inputStyle} /></label>
              <label className="space-y-1 text-sm font-semibold"><span>Repite la contraseña</span>
                <input type="password" name="repeatPassword" autoComplete="new-password" required minLength={10} maxLength={72} className={inputStyle} /></label>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300">Mínimo 10 caracteres. La usarás solo si aprueban tu acceso.</p>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="accepted" required className="mt-1 h-4 w-4 accent-orange-600" />
              <span>He leído el aviso para postulantes y solicito que RAPIDY revise mi registro.</span>
            </label>
            <p className="text-xs text-zinc-600 dark:text-zinc-300">Admin usa tus datos y tu foto para validar la solicitud. La foto se elimina al cerrar la revisión y el expediente se conserva 30 días después del cierre. Para retirar tu solicitud sin iniciar sesión, contáctanos con tu folio al <a href={LEGAL_CONTACT_TEL} className="font-semibold underline">{LEGAL_CONTACT_PHONE_DISPLAY}</a>. Si aprueban tu acceso, los datos necesarios para tu cuenta se conservan por separado. <Link to="/politica-de-privacidad#postulantes" target="_blank" rel="noopener" className="underline">Ver privacidad</Link>.</p>
            {error && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">{error}</p>}
            <button type="submit" disabled={preparing || submit.isPending || (kind === "merchant" && !categories.data?.length)} className={buttonStyle}>
              {preparing || submit.isPending ? "Guardando…" : "Enviar solicitud"}
            </button>
            {kind === "merchant" && categories.isError && <button type="button" onClick={() => void categories.refetch()} className="ml-2 text-sm underline">Recargar categorías</button>}
          </form>}
          </>}
        </section>
        <aside className="min-w-0 self-start rounded-2xl border bg-white p-4 dark:border-white/15 dark:bg-zinc-900 sm:p-5">
          <h2 className="text-lg font-black">Consulta tu solicitud</h2>
          <p className="mb-3 mt-1 text-sm text-zinc-600 dark:text-zinc-300">Solo necesitas el folio que recibiste.</p>
          <form onSubmit={e => { e.preventDefault(); const code = typed.trim(); setLookupError(""); if (!uuid.test(code)) { setLookupError("Introduce un folio válido."); setLookup(""); return; } if (code === lookup) void status.refetch(); else setLookup(code); }}>
            <label className="block text-sm font-semibold">Folio
              <input value={typed} onChange={e => setTyped(e.target.value)} maxLength={36} className={inputStyle + " mt-1"} /></label>
            <button className={buttonStyle + " mt-2"} disabled={status.isFetching}>Consultar</button>
          </form>
          <div role="status" className="mt-3 text-sm">
            {lookupError || (status.isError ? "No pudimos consultar el folio." : lookup && !status.isFetching && status.data === null ? "No encontramos ese folio." : lookup && status.data ? statusCopy[status.data] : "")}
          </div>
        </aside>
      </div>
    </div>
  </main>;
}
