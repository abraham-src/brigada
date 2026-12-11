// Plan B y desarrollo: la misma página y la misma lógica, en tu laptop y sin Supabase.
//   npm run local                    → http://127.0.0.1:8790
//   npm run local -- --red           → también para celulares en tu misma red
//   npm run local -- --sin-internet  → solo con el modelo de esta PC (Ollama)
import { createServer } from "node:http";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { atender, Aviso, codigoNuevo, crearIA, GROQ } from "../supabase/functions/sala/logica.js";

const AQUI = dirname(fileURLToPath(import.meta.url));
const WEB = join(AQUI, "..", "web");
const TIPO = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
};

// Hace lo mismo que las funciones de la migración, sobre un archivo JSON (o en memoria, si no hay ruta).
export function baseLocal(ruta) {
  let d = { n: 0, salas: [], recuerdos: [], turnos: [] };
  if (ruta && existsSync(ruta)) d = JSON.parse(readFileSync(ruta, "utf8"));
  const fin = (x) => {
    if (ruta) {
      writeFileSync(ruta + ".tmp", JSON.stringify(d));
      renameSync(ruta + ".tmp", ruta);
    }
    return x;
  };
  const ahora = () => new Date().toISOString();
  const de = (lista, sala) => lista.filter((x) => x.sala === sala).sort((a, b) => b.id - a.id);
  return {
    crearSala: async (nombre, huella) => { d.salas.push({ id: ++d.n, nombre, huella }); fin(); },
    sala: async (huella) => d.salas.find((s) => s.huella === huella) ?? null,
    recuerdos: async (sala) =>
      de(d.recuerdos, sala).filter((r) => ["vigente", "propuesta"].includes(r.estado)).slice(0, 300),
    turnos: async (sala) => de(d.turnos, sala).slice(0, 15),
    abrirTurno: async (sala, autor, texto) => {
      const recientes = d.turnos.filter((t) => t.sala === sala && Date.now() - Date.parse(t.creado) < 60000);
      if (recientes.length >= 20) return null;
      d.turnos.push({ id: ++d.n, sala, autor, texto, respuesta: null, fuentes: [], cerrado: false, creado: ahora() });
      return fin(d.n);
    },
    cerrarTurno: async (id, respuesta, fuentes) => {
      Object.assign(d.turnos.find((t) => t.id === id), { respuesta, fuentes, cerrado: true });
      fin();
    },
    guardar: async (sala, autor, nuevos) => fin(nuevos.map((n) => {
      const previo = d.recuerdos.find((r) => r.id === n.contradice && r.sala === sala && r.estado === "vigente");
      const fila = {
        id: ++d.n, sala, ...n, autor, contradice: previo?.id ?? null,
        estado: previo ? "propuesta" : "vigente", creado: ahora(),
      };
      d.recuerdos.push(fila);
      return fila;
    })),
    hecho: async (sala, id) => {
      const r = d.recuerdos.find((x) => x.id === id && x.sala === sala && x.estado === "vigente" && x.tipo !== "aviso");
      if (r) r.estado = "hecho";
      return fin(Boolean(r));
    },
    resolver: async (sala, id, aceptar) => {
      const r = d.recuerdos.find((x) => x.id === id && x.sala === sala && x.estado === "propuesta");
      if (!r) return false;
      r.estado = aceptar ? "vigente" : "rechazado";
      const previo = d.recuerdos.find((x) => x.id === r.contradice && x.estado === "vigente");
      if (aceptar && previo) previo.estado = "reemplazado";
      return fin(true);
    },
  };
}

export function crearServidor({ db, ia, claveCrear, enlace = "", nube = false }) {
  const hoy = () => new Date().toLocaleDateString("es-MX", { dateStyle: "full" });
  return createServer(async (req, res) => {
    const json = (estado, d) =>
      res.writeHead(estado, { "Content-Type": "application/json" }).end(JSON.stringify(d));
    try {
      const ruta = new URL(req.url, "http://local").pathname;
      if (req.method === "POST" && ruta === "/functions/v1/sala") {
        let t = "";
        for await (const c of req) {
          t += c;
          if (t.length > 4000) throw new Aviso("Es demasiado largo.", 413);
        }
        let p;
        try {
          p = JSON.parse(t);
        } catch {
          throw new Aviso("Petición inválida.");
        }
        return json(200, await atender(p, { db, ia, claveCrear, hoy }));
      }
      if (ruta === "/config.js" && !nube) {   // sin Supabase, la página habla con este mismo servidor
        // en esta misma computadora no hace falta escribir la clave de organizador
        const aqui = req.socket.remoteAddress?.endsWith("127.0.0.1") && /^(127\.0\.0\.1|localhost):/.test(req.headers.host);
        const c = { api: "/functions/v1/sala", llave: "", enlace, celular: Boolean(enlace), clave: aqui ? claveCrear : "" };
        return res.writeHead(200, { "Content-Type": TIPO[".js"] }).end(`window.SALA = ${JSON.stringify(c)};`);
      }
      const archivo = normalize(join(WEB, ruta === "/" ? "index.html" : decodeURIComponent(ruta)));
      if (!archivo.startsWith(WEB + sep)) return json(404, { error: "No existe." });
      const datos = await readFile(archivo);
      res.writeHead(200, {
        "Content-Type": TIPO[extname(archivo)] ?? "application/octet-stream", "Cache-Control": "no-cache",
      }).end(datos);
    } catch (e) {
      if (e instanceof Aviso) return json(e.estado, { error: e.message });
      if (["ENOENT", "EISDIR"].includes(e.code)) return json(404, { error: "No existe." });
      console.error(e);
      json(500, { error: "Algo falló de mi lado. Intenta otra vez." });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const red = process.argv.includes("--red");
  const puerto = Number(process.env.PUERTO ?? 8790);
  const ip = red && Object.values(networkInterfaces()).flat().find((i) => i.family === "IPv4" && !i.internal
    && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(i.address))?.address;
  const claveCrear = process.env.SALA_CLAVE_CREAR ?? codigoNuevo().slice(0, 8);
  const supabase = !process.argv.includes("--local") && !readFileSync(join(WEB, "config.js"), "utf8").includes("TU-PROYECTO");
  const nube = process.env.GROQ_API_KEY && !process.argv.includes("--sin-internet");
  const modelos = [
    ...(nube ? GROQ(process.env.GROQ_API_KEY) : []),
    {
      url: "http://127.0.0.1:11434/v1", modelo: process.env.SALA_MODELO_LOCAL ?? "qwen3.5:4b",
      espera: 60000, extra: { reasoning_effort: "none" },
    },
  ];
  const db = baseLocal(process.env.SALA_DATOS ?? join(AQUI, "datos.json"));
  crearServidor({ db, ia: crearIA(modelos), claveCrear, enlace: ip ? `http://${ip}:${puerto}/` : "", nube: supabase })
    .listen(puerto, red ? "0.0.0.0" : "127.0.0.1", () => {
      console.log(`Brigada: http://127.0.0.1:${puerto}${ip ? `   celulares: http://${ip}:${puerto}` : ""}`);
      console.log(`Clave de organizador para abrir bitácoras: ${claveCrear}`);
      console.log(supabase ? "Datos: Supabase" : "Datos: esta computadora");
      console.log(`Modelos: ${modelos.map((m) => m.modelo).join(" → ")}`);
    });
}
