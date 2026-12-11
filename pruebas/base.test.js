// Corre la migración real en un Postgres de verdad (PGlite), sin Docker ni Supabase.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const SQL = readFileSync(new URL("../supabase/migrations/20261210000000_sala.sql", import.meta.url), "utf8");

test("la base: permisos, contradicciones y límite", async () => {
  const pg = new PGlite();
  await pg.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await pg.exec(SQL);
  await pg.exec(SQL);   // se puede correr dos veces
  await pg.exec("set role service_role");
  const uno = async (q, v) => Object.values((await pg.query(q, v)).rows[0])[0];
  const sala = await uno("insert into salas (nombre, huella) values ('A','h') returning id");
  const otra = await uno("insert into salas (nombre, huella) values ('B','i') returning id");
  const guardar = async (s, n) => (await uno("select sala_guardar($1,'Ana',$2)", [s, n]))[0];
  const a = await guardar(sala, [{ tipo: "aviso", texto: "149", responsable: null, contradice: null }]);
  const b = await guardar(sala, [{ tipo: "aviso", texto: "99", responsable: null, contradice: a.id }]);
  assert.deepEqual([a.estado, b.estado], ["vigente", "propuesta"]);

  // desde otra sala no se toca
  assert.equal((await guardar(otra, [{ tipo: "aviso", texto: "x", contradice: a.id }])).contradice, null);
  assert.equal(await uno("select sala_resolver($1,$2,true)", [otra, b.id]), false);

  assert.equal(await uno("select sala_resolver($1,$2,true)", [sala, b.id]), true);
  assert.equal(await uno("select sala_resolver($1,$2,false)", [sala, b.id]), false);
  assert.equal(await uno("select estado from recuerdos_sala where id=$1", [a.id]), "reemplazado");

  const p = await guardar(sala, [{ tipo: "pendiente", texto: "filtro", lugar: "Horno" }]);
  assert.equal(p.lugar, "Horno");
  assert.equal(await uno("select sala_hecho($1,$2)", [otra, p.id]), false);
  assert.equal(await uno("select sala_hecho($1,$2)", [sala, p.id]), true);
  assert.equal(await uno("select sala_hecho($1,$2)", [sala, p.id]), false);

  for (let i = 0; i < 20; i++) assert.ok(await uno("select sala_abrir_turno($1,'Ana','x')", [sala]));
  assert.equal(await uno("select sala_abrir_turno($1,'Ana','x')", [sala]), null);

  // la llave pública no entra a nada
  await pg.exec("set role anon");
  for (const q of ["select * from salas", "select * from recuerdos_sala", "select * from turnos_sala",
    `select sala_resolver('${sala}',1,true)`]) {
    await assert.rejects(pg.query(q), /permission denied/);
  }
});
