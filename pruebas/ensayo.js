// Ensayo con modelos reales, contra la laptop o contra Supabase:
//   SALA_CLAVE_CREAR=... node pruebas/ensayo.js [url-de-la-api]
// Crea una sala de prueba y recorre la demo completa. Falla si Jarvis no detecta la contradicción o inventa.
import assert from "node:assert/strict";

const API = process.argv[2] ?? "http://127.0.0.1:8790/functions/v1/sala";
const pedir = async (cuerpo) => {
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  const d = await r.json();
  if (!r.ok) throw new Error(`${r.status} ${d.error}`);
  return d;
};
const { codigo } = await pedir({ accion: "crear", nombre: "Ensayo", clave: process.env.SALA_CLAVE_CREAR });
const di = async (autor, texto) => {
  const t = Date.now();
  const r = await pedir({ accion: "decir", codigo, autor, texto });
  const que = [r.accion, ...r.guardados.map((g) => `${g.tipo}/${g.estado}: ${g.texto}`), r.fuentes.length ? `fuentes ${r.fuentes}` : ""];
  console.log(`\n${autor}: ${texto}\n  Jarvis: ${r.respuesta}\n  [${((Date.now() - t) / 1000).toFixed(1)} s] ${que.filter(Boolean).join(" | ")}`);
  return r;
};

const alerta = await di("Ana", "No usen la máquina 3, está tirando aceite. Luis viene a repararla mañana a las 9");
assert.ok(alerta.guardados.some((g) => g.tipo === "alerta" && g.estado === "vigente"));
const a3 = alerta.guardados.find((g) => g.tipo === "alerta");
const filtro = await di("Ana", "Falta cambiar el filtro del horno, lo hace Mario");
assert.equal(filtro.guardados[0]?.tipo, "pendiente");
const otra = await di("Ana", "La máquina 4 ya se puede usar");
assert.ok(otra.guardados.every((g) => g.estado === "vigente"), "otra máquina no es contradicción");
const choque = await di("Mario", "Ya pueden usar la máquina 3");
const c3 = choque.guardados.find((g) => g.estado === "propuesta");
assert.equal(c3?.contradice, a3.id, "no detectó la contradicción");
const antes = await di("Sofía", "¿Puedo prender la máquina 3?");
assert.ok(antes.fuentes.includes(a3.id), "no citó la alerta");
assert.doesNotMatch(antes.respuesta, /^s[ií]\b/i);
const turno = await di("Sofía", "¿Qué necesito saber para recibir el turno?");
assert.match(turno.respuesta, /3/);
const nada = await di("Sofía", "¿Cuándo llega el proveedor de harina?");
assert.equal(nada.fuentes.length, 0, "inventó una fuente");
await pedir({ accion: "resolver", codigo, id: c3.id, aceptar: false });
await pedir({ accion: "hecho", codigo, id: filtro.guardados[0].id });
const { recuerdos } = await pedir({ accion: "leer", codigo });
assert.ok(recuerdos.some((r) => r.id === a3.id) && !recuerdos.some((r) => r.id === filtro.guardados[0].id));
console.log("\nEnsayo completo: todo bien.");
