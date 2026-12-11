import test from "node:test";
import assert from "node:assert/strict";
import { atender, Aviso, crearIA, elegirContexto, permisoPeligroso, revisar } from "../supabase/functions/sala/logica.js";
import { baseLocal, crearServidor } from "../local/servidor.js";

const hoy = () => "jueves";
const responde = (d) => async (_mensajes, validar) => validar(JSON.stringify(d));
const sala = async (db) =>
  (await atender({ accion: "crear", nombre: "Equipo", clave: "k" }, { db, claveCrear: "k" })).codigo;

test("crear pide la clave de organizador", async () => {
  const db = baseLocal();
  await assert.rejects(atender({ accion: "crear", nombre: "x", clave: "no" }, { db, claveCrear: "k" }), Aviso);
  await assert.rejects(atender({ accion: "crear", nombre: "x" }, { db, claveCrear: undefined }), Aviso);
  assert.match(await sala(db), /^[A-Z2-9]{20}$/);
});

test("una contradicción espera un sí y luego reemplaza", async () => {
  const db = baseLocal();
  const codigo = await sala(db);
  const di = (texto, d) => atender({ accion: "decir", codigo, autor: "Ana", texto }, {
    db, hoy,
    ia: async (m, validar) => validar(JSON.stringify(m.length === 1 ? { mismo_tema: true, choca: true } : { accion: "guardar", ...d })),
  });
  const a = await di("cuesta 149", { recuerdos: [{ tipo: "aviso", texto: "El plan cuesta 149" }] });
  const viejo = a.guardados[0].id;
  const b = await di("mejor 99", { recuerdos: [{ tipo: "aviso", texto: "El plan cuesta 99", contradice: viejo }] });
  assert.equal(b.guardados[0].estado, "propuesta");
  assert.equal(b.respuesta, "Ojo, eso cambia lo que dijo Ana: «El plan cuesta 149». ¿Lo cambio?");
  const leer = async () => (await atender({ accion: "leer", codigo }, { db })).recuerdos;
  assert.equal((await leer()).find((r) => r.id === viejo).estado, "vigente");
  const resolver = (aceptar) => atender({ accion: "resolver", codigo, id: b.guardados[0].id, aceptar }, { db });
  await resolver(true);
  assert.deepEqual((await leer()).map((r) => r.texto), ["El plan cuesta 99"]);
  await assert.rejects(resolver(false), /ya se había/);
});

test("no se aceptan fuentes ni contradicciones inventadas", () => {
  const r = revisar('{"accion":"preguntar","respuesta":"Sí","fuentes":[1,99,"1"]}', [{ id: 1 }]);
  assert.deepEqual(r.fuentes, [1]);
  const g = revisar('{"accion":"guardar","recuerdos":[{"tipo":"raro","texto":"x","contradice":7}]}', [{ id: 1 }]);
  assert.deepEqual([g.nuevos[0].tipo, g.nuevos[0].contradice], ["aviso", null]);
  assert.throws(() => revisar("hola", []), Aviso);
  assert.throws(() => revisar('{"accion":"preguntar","respuesta":"","fuentes":[1]}', [{ id: 1 }]), Aviso);
});

test("no anota dos veces lo mismo, pero sí otra cifra", () => {
  const ya = [{ id: 1, texto: "Luis entrega el piloto el 20 de enero", autor: "Ana" }];
  const con = (texto) => revisar(JSON.stringify({ accion: "guardar", recuerdos: [{ tipo: "pendiente", texto }] }), ya);
  assert.equal(con("Luis entrega el piloto el 20 de enero.").respuesta, "Eso ya lo tenía anotado.");
  assert.equal(con("Luis entrega el piloto el 27 de enero").nuevos.length, 1);
});

test("segunda revisión: cifras distintas sobre lo mismo", async () => {
  for (const mismo of [true, false]) {
    const db = baseLocal();
    const codigo = await sala(db);
    const di = (texto) => atender({ accion: "decir", codigo, autor: "Ana", texto }, {
      db, hoy,
      ia: async (m, validar) => validar(m.length === 1 ? JSON.stringify({ mismo_tema: true, choca: mismo })
        : JSON.stringify({ accion: "guardar", recuerdos: [{ tipo: "aviso", texto }], respuesta: "ok" })),
    });
    await di("El plan Pro cuesta 149 pesos al mes");
    assert.equal((await di("El plan Pro cuesta 99 pesos al mes")).guardados[0].estado, mismo ? "propuesta" : "vigente");
  }
});

test("una sala no ve lo de otra", async () => {
  const db = baseLocal();
  const a = await sala(db);
  const b = await sala(db);
  const ia = responde({ accion: "guardar", recuerdos: [{ tipo: "aviso", texto: "secreto" }] });
  await atender({ accion: "decir", codigo: a, texto: "x" }, { db, hoy, ia });
  assert.equal((await atender({ accion: "leer", codigo: a }, { db })).recuerdos.length, 1);
  assert.equal((await atender({ accion: "leer", codigo: b }, { db })).recuerdos.length, 0);
  await assert.rejects(atender({ accion: "leer", codigo: "A".repeat(20) }, { db }), /No encontré/);
});

test("un pendiente se marca hecho una sola vez", async () => {
  const db = baseLocal();
  const codigo = await sala(db);
  const ia = responde({ accion: "guardar", recuerdos: [{ tipo: "pendiente", texto: "Cambiar el filtro" }] });
  const { guardados } = await atender({ accion: "decir", codigo, texto: "x" }, { db, hoy, ia });
  const hecho = () => atender({ accion: "hecho", codigo, id: guardados[0].id }, { db });
  await hecho();
  assert.equal((await atender({ accion: "leer", codigo }, { db })).recuerdos.length, 0);
  await assert.rejects(hecho(), /ya no estaba/);
});

test("límite de 20 turnos por minuto", async () => {
  const db = baseLocal();
  const codigo = await sala(db);
  const ia = responde({ accion: "nada", respuesta: "Hola" });
  for (let i = 0; i < 20; i++) await atender({ accion: "decir", codigo, texto: "hola" }, { db, hoy, ia });
  await assert.rejects(atender({ accion: "decir", codigo, texto: "hola" }, { db, hoy, ia }), /muy rápido/);
});

test("si la IA falla, el turno se cierra y no queda pensando", async () => {
  const db = baseLocal();
  const codigo = await sala(db);
  const ia = async () => { throw new Aviso("x", 503); };
  await assert.rejects(atender({ accion: "decir", codigo, texto: "hola" }, { db, hoy, ia }));
  assert.equal((await atender({ accion: "leer", codigo }, { db })).turnos[0].cerrado, true);
});

test("pasa al siguiente modelo si uno está saturado o contesta vacío", async () => {
  const visto = [];
  const ia = crearIA(["a", "b", "c"].map((modelo) => ({ url: "u", modelo })), async (_u, o) => {
    const m = JSON.parse(o.body).model;
    visto.push(m);
    const content = m === "b" ? "" : '{"accion":"nada","respuesta":"Hola"}';
    return m === "a" ? new Response("", { status: 429 }) : Response.json({ choices: [{ message: { content } }] });
  });
  assert.equal((await ia([], (t) => revisar(t, []))).respuesta, "Hola");
  assert.deepEqual(visto, ["a", "b", "c"]);
});

test("el contexto trae lo parecido aunque sea viejo", () => {
  const r = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, texto: i ? "otra cosa" : "La reunión es el martes" }));
  const c = elegirContexto(r, "¿cuándo es la reunion?", 10);
  assert.equal(c.length, 10);
  assert.equal(c[0].id, 1);
});

test("el servidor no entrega archivos fuera de web", async (t) => {
  const s = crearServidor({ db: baseLocal(), claveCrear: "k" });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  t.after(() => s.close());
  const u = `http://127.0.0.1:${s.address().port}`;
  assert.equal((await fetch(`${u}/..%2fpackage.json`)).status, 404);
  assert.equal((await fetch(`${u}/functions/v1/sala`, { method: "POST", body: "{" })).status, 400);
});

test("nadie da permiso de entrar sin confirmar si hay una alerta", () => {
  const gas = { id: 1, tipo: "alerta", estado: "vigente", texto: "Huele a gas", lugar: "Piso 2" };
  for (const t of ["Ya pueden entrar al piso 2", "Ya pueden entrar", "El piso 2 ya es seguro", "Ya se puede pasar al piso 2", "Ya no hay gas"])
    assert.equal(permisoPeligroso(t, [gas])?.id, 1, t);
  for (const t of ["¿Puedo entrar al piso 2?", "Que nadie entre al piso 2", "No pueden subir al piso 2", "La escalera norte está despejada", "Ya pueden entrar al piso 5"])
    assert.equal(permisoPeligroso(t, [gas]), null, t);
  assert.equal(permisoPeligroso("Ya pueden entrar", []), null);
});
