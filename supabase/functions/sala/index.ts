// Edge Function de Supabase: la única puerta a la base. Las tablas no se pueden leer con la llave pública.
import { atender, Aviso, crearIA, GROQ } from "./logica.js";

const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const SECRETA = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

async function rest(ruta: string, metodo = "GET", cuerpo?: unknown) {
  const r = await fetch(`${URL_BASE}/rest/v1/${ruta}`, {
    method: metodo,
    headers: { apikey: SECRETA, Authorization: `Bearer ${SECRETA}`, "Content-Type": "application/json" },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`base: HTTP ${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

const db = {
  crearSala: (nombre: string, huella: string) => rest("salas", "POST", { nombre, huella }),
  sala: async (huella: string) => (await rest(`salas?huella=eq.${huella}&select=id,nombre`))[0] ?? null,
  recuerdos: (sala: string) =>
    rest(`recuerdos_sala?sala=eq.${sala}&estado=in.(vigente,propuesta)&order=id.desc&limit=300` +
      "&select=id,tipo,texto,lugar,autor,responsable,contradice,estado,creado"),
  turnos: (sala: string) =>
    rest(`turnos_sala?sala=eq.${sala}&order=id.desc&limit=15&select=id,autor,texto,respuesta,fuentes,cerrado,creado`),
  abrirTurno: (sala: string, autor: string, texto: string) =>
    rest("rpc/sala_abrir_turno", "POST", { p_sala: sala, p_autor: autor, p_texto: texto }),
  cerrarTurno: (id: number, respuesta: string | null, fuentes: number[]) =>
    rest(`turnos_sala?id=eq.${id}`, "PATCH", { respuesta, fuentes, cerrado: true }),
  guardar: (sala: string, autor: string, nuevos: unknown[]) =>
    rest("rpc/sala_guardar", "POST", { p_sala: sala, p_autor: autor, p_nuevos: nuevos }),
  hecho: async (sala: string, id: number) =>
    Number.isSafeInteger(id) && await rest("rpc/sala_hecho", "POST", { p_sala: sala, p_id: id }),
  resolver: async (sala: string, id: number, aceptar: boolean) =>
    Number.isSafeInteger(id) && await rest("rpc/sala_resolver", "POST", { p_sala: sala, p_id: id, p_aceptar: aceptar }),
};
const ia = crearIA(GROQ(Deno.env.get("GROQ_API_KEY") ?? ""));
const hoy = () => new Date().toLocaleDateString("es-MX", { dateStyle: "full", timeZone: "America/Mexico_City" });

Deno.serve(async (req: Request) => {
  const json = (d: unknown, status = 200) =>
    new Response(JSON.stringify(d), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Usa POST." }, 405);
  try {
    const t = await req.text();
    if (t.length > 4000) throw new Aviso("Es demasiado largo.", 413);
    let p;
    try {
      p = JSON.parse(t);
    } catch {
      throw new Aviso("Petición inválida.");
    }
    return json(await atender(p, { db, ia, hoy, claveCrear: Deno.env.get("SALA_CLAVE_CREAR") }));
  } catch (e) {
    if (e instanceof Aviso) return json({ error: e.message }, e.estado);
    console.error(e);
    return json({ error: "Algo falló de mi lado. Intenta otra vez." }, 500);
  }
});
