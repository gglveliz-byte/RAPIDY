import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowLeft, Bike, CheckCircle2, Store } from "lucide-react";
import PhoneInput from "@/components/PhoneInput";
import { trpc } from "@/providers/trpc";

const inputStyle = "min-h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-orange-500 dark:border-white/20 dark:bg-zinc-800 dark:text-white";
const buttonStyle = "min-h-11 rounded-lg bg-[#FF790F] px-4 text-sm font-bold text-stone-950 hover:bg-orange-400 disabled:opacity-50";
const statusCopy = { pending: "Recibida. Tu solicitud está en revisión.", approved: "Tu solicitud fue aprobada. Ya puedes ingresar al panel.", rejected: "La solicitud no fue aprobada." };
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export default function Apply() {
  const [params, setParams] = useSearchParams();
  const kind = params.get("tipo") === "repartidor" ? "driver" : "merchant";
  const [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState<"Moto" | "Bicicleta" | "Auto">("Moto");
  const [sent, setSent] = useState("");
  const [typed, setTyped] = useState("");
  const [lookup, setLookup] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [error, setError] = useState("");
  const categories = trpc.category.list.useQuery(undefined, { enabled: kind === "merchant" && !sent });
  const submit = trpc.partner.submit.useMutation();
  const status = trpc.partner.status.useQuery({ reference: lookup }, { enabled: !!lookup, retry: false });

  function switchTo(value: "negocio" | "repartidor") {
    setPhone("");
    setError("");
    setSent("");
    setParams({ tipo: value });
  }

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const data = new FormData(e.currentTarget);
    const get = (key: string) => String(data.get(key) ?? "").trim();
    const password = String(data.get("password") ?? "");
    if (password !== data.get("repeatPassword")) { setError("Las contraseñas no coinciden."); return; }
    if (!phone || !data.get("accepted")) { setError("Completa tu WhatsApp y acepta la revisión de la solicitud."); return; }
    const base = { name: get("name"), phone, zone: get("zone"), password, accepted: true as const };
    try {
      const result = await submit.mutateAsync(kind === "merchant"
        ? { ...base, kind, email: get("email"), businessName: get("businessName"), categoryId: Number(get("categoryId")), address: get("address") }
        : { ...base, kind, vehicle, plate: vehicle === "Bicicleta" ? undefined : get("plate") });
      setSent(result.reference);
      setTyped(result.reference);
    } catch (e) {
      setError(e instanceof Error && e.message && !e.message.startsWith("[") ? e.message : "Revisa los campos de la solicitud e inténtalo de nuevo.");
    }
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
          <div className="mb-5 grid gap-2 min-[355px]:grid-cols-2" role="group" aria-label="Tipo de solicitud">
            <button type="button" aria-pressed={kind === "merchant"} onClick={() => switchTo("negocio")} disabled={submit.isPending}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border px-2 text-sm font-bold ${kind === "merchant" ? "border-orange-600 bg-orange-100 text-orange-950" : "dark:border-white/20"}`}><Store size={17} /> Negocio</button>
            <button type="button" aria-pressed={kind === "driver"} onClick={() => switchTo("repartidor")} disabled={submit.isPending}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border px-2 text-sm font-bold ${kind === "driver" ? "border-orange-600 bg-orange-100 text-orange-950" : "dark:border-white/20"}`}><Bike size={17} /> Repartidor</button>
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
                  <input name="address" required minLength={5} maxLength={400} autoComplete="street-address" className={inputStyle} /></label>
              </> : <>
                <label className="space-y-1 text-sm font-semibold"><span>Vehículo</span>
                  <select name="vehicle" value={vehicle} onChange={e => setVehicle(e.target.value as typeof vehicle)} className={inputStyle}>
                    <option>Moto</option><option>Bicicleta</option><option>Auto</option>
                  </select></label>
                {vehicle !== "Bicicleta" && <label className="space-y-1 text-sm font-semibold"><span>Placa</span>
                  <input name="plate" required minLength={3} maxLength={12} autoCapitalize="characters" className={inputStyle} /></label>}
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
              <span>Acepto que RAPIDY use estos datos para evaluar mi solicitud. <Link to="/politica-de-privacidad" target="_blank" rel="noopener" className="underline">Ver privacidad</Link>.</span>
            </label>
            {error && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">{error}</p>}
            <button type="submit" disabled={submit.isPending || (kind === "merchant" && !categories.data?.length)} className={buttonStyle}>
              {submit.isPending ? "Guardando…" : "Enviar solicitud"}
            </button>
            {kind === "merchant" && categories.isError && <button type="button" onClick={() => void categories.refetch()} className="ml-2 text-sm underline">Recargar categorías</button>}
          </form>}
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
