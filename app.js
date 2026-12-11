const $ = (id) => document.getElementById(id);
const CADA = 2500;   // cada cuánto se revisa si alguien más dijo algo
const NOMBRE = { alerta: "Alerta", pendiente: "Pendiente", aviso: "Aviso" };

const guardado = {
  leer: (k) => { try { return localStorage.getItem("sala-" + k) ?? ""; } catch { return ""; } },
  poner: (k, v) => { try { v ? localStorage.setItem("sala-" + k, v) : localStorage.removeItem("sala-" + k); } catch { /* modo privado */ } },
};

// El código viaja después del "#": esa parte no llega a ningún servidor. Se guarda y se borra de la barra.
function codigoDelEnlace() {
  const c = new URLSearchParams(location.hash.slice(1)).get("sala");
  if (!c) return "";
  history.replaceState(null, "", location.pathname);
  return c;
}
let codigo = codigoDelEnlace() || guardado.leer("codigo");
let estado = { recuerdos: [], turnos: [] };
let ocupado = false;
let leido = null;      // último turno ya dicho en voz alta
let firma = "";
const vistas = new Set();

async function pedir(cuerpo) {
  let r;
  try {
    r = await fetch(window.SALA.api, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(window.SALA.llave ? { apikey: window.SALA.llave } : {}),
      },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(cuerpo.accion === "decir" ? 90000 : 12000),
    });
  } catch {
    throw new Error("No hay conexión. Revisa tu internet e intenta otra vez.");
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error ?? "Algo falló. Intenta otra vez."), { estado: r.status });
  return d;
}

const nodo = (etiqueta, clase, texto) => {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto !== undefined) n.textContent = texto;   // siempre como texto: nadie puede meter HTML
  return n;
};

function tarjeta(r, fuentes) {
  const t = nodo("article", `tarjeta ${r.tipo}`);
  if (!vistas.has(r.id)) t.classList.add("nueva");   // solo se anima lo recién llegado
  if (r.estado === "propuesta") {
    t.classList.add("propuesta");
    t.append(nodo("p", "ojo", "Contradice un reporte"));
  }
  if (fuentes.includes(r.id)) t.classList.add("fuente");
  t.append(nodo("p", "que", r.texto));
  const meta = [NOMBRE[r.tipo], r.lugar, r.responsable ? `a cargo de ${r.responsable}` : "", `lo dijo ${r.autor}`];
  t.append(nodo("p", "meta", meta.filter(Boolean).join(", ")));
  if (r.estado === "propuesta") {
    const previo = estado.recuerdos.find((x) => x.id === r.contradice);
    if (previo) {
      t.append(nodo("p", "antes", `Sigue anotado: ${previo.texto}`));
    }
    const a = nodo("div", "acciones");
    for (const [texto, aceptar, clase] of [["Dejar la alerta", false, "principal"], ["Sí, ya se resolvió", true, ""]]) {
      const b = nodo("button", clase, texto);
      b.onclick = async () => {
        a.querySelectorAll("button").forEach((x) => { x.disabled = true; });
        try {
          await pedir({ accion: "resolver", codigo, id: r.id, aceptar });
        } catch (e) {
          $("error").textContent = e.message;
        }
        firma = "";
        refrescar();
      };
      a.append(b);
    }
    t.append(a);
  } else if (r.tipo !== "aviso") {
    const b = nodo("button", "hecho", r.tipo === "alerta" ? "Ya se resolvió" : "Hecho");
    b.onclick = async () => {
      b.disabled = true;
      await pedir({ accion: "hecho", codigo, id: r.id }).catch((e) => { $("error").textContent = e.message; });
      firma = "";
      refrescar();
    };
    t.append(b);
  }
  return t;
}

const peso = (r) => (r.estado === "propuesta" ? 3 : { alerta: 2, pendiente: 1 }[r.tipo] ?? 0);

function pintarSemaforo() {
  const alertas = estado.recuerdos.filter((r) => r.tipo === "alerta" && r.estado === "vigente");
  const lugares = [...new Set(alertas.map((r) => r.lugar).filter(Boolean))].join(", ");
  const clase = alertas.length ? "rojo" : "";
  if ($("semaforo").className !== clase) $("semaforo").className = clase;
  $("semaforo").replaceChildren(nodo("b", "", alertas.length ? "NO ENTRAR" : "SIN ALERTAS REPORTADAS"),
    nodo("span", "", alertas.length ? lugares || "Hay peligro reportado" : "Espera a Protección Civil antes de entrar"));
}

function pintar() {
  pintarSemaforo();
  const turno = estado.turnos[0];
  const pensando = ocupado || (turno && !turno.cerrado && Date.now() - Date.parse(turno.creado) < 90000);
  $("orbe").classList.toggle("pensando", Boolean(pensando));
  if (turno) {
    $("dijo").textContent = `${turno.autor}: ${turno.texto}`;
    $("respuesta").textContent = turno.respuesta ?? (pensando ? "Déjame ver…" : "No pude contestar. Inténtalo otra vez.");
  } else {
    $("dijo").textContent = "";
    $("respuesta").textContent = "Toca el micrófono y di qué ves.";
  }
  const fuentes = turno?.fuentes ?? [];
  $("fuentes").replaceChildren(...fuentes.map((id) => estado.recuerdos.find((r) => r.id === id)).filter(Boolean)
    .map((r) => nodo("li", "", `${r.autor} dijo: ${r.texto}`)));
  const orden = [...estado.recuerdos].sort((a, b) =>
    peso(b) - peso(a) || b.id - a.id);
  $("cuenta").textContent = orden.length ? `(${orden.length})` : "";
  $("lista").replaceChildren(...(orden.length ? orden.map((r) => tarjeta(r, fuentes))
    : [nodo("p", "vacio", "Todavía nada. Prueba con: «Huele a gas en el piso 2».")]));
  estado.recuerdos.forEach((r) => vistas.add(r.id));
}

function decirEnVoz(turno) {
  if ($("altavoz").getAttribute("aria-pressed") !== "true" || !turno?.respuesta) return;
  const u = new SpeechSynthesisUtterance(turno.respuesta);
  const voces = speechSynthesis.getVoices();
  u.voice = voces.find((v) => v.lang === "es-MX") ?? voces.find((v) => v.lang.startsWith("es")) ?? null;
  u.lang = "es-MX";
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

async function refrescar() {
  const para = codigo;
  if (!para) return;
  try {
    const d = await pedir({ accion: "leer", codigo: para });
    if (para !== codigo) return;
    $("conexion").className = "punto";
    $("conexion").title = "Conectado";
    $("nombre-sala").textContent = d.sala;
    const nueva = JSON.stringify(d);
    if (nueva !== firma) {
      firma = nueva;
      estado = d;
      pintar();
    }
    const ultimo = d.turnos.find((t) => t.respuesta);
    if (leido !== null && ultimo && ultimo.id > leido) decirEnVoz(ultimo);
    leido = Math.max(leido ?? 0, ultimo?.id ?? 0);
  } catch (e) {
    if (para !== codigo) return;
    $("conexion").className = "punto mal";
    $("conexion").title = e.message;
    if (e.estado === 404) salir(e.message);
  }
}

// Una consulta a la vez: la siguiente se programa cuando termina la anterior
let reloj;
async function ciclo() {
  clearTimeout(reloj);
  if (!document.hidden) await refrescar();
  clearTimeout(reloj);
  if (codigo) reloj = setTimeout(ciclo, CADA);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && codigo) ciclo(); });

function mostrar() {
  $("entrada").hidden = Boolean(codigo);
  $("sala").hidden = !codigo;
  if (codigo) {
    guardado.poner("codigo", codigo);
    pintar();
    ciclo();
  }
}

function salir(aviso = "") {
  codigo = "";
  guardado.poner("codigo", "");
  estado = { recuerdos: [], turnos: [] };
  firma = "";
  leido = null;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  mostrar();
  $("crear").querySelector(".error").textContent = aviso;
}

$("crear").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  const boton = f.querySelector("button");
  boton.disabled = true;
  f.querySelector(".error").textContent = "";
  try {
    const d = await pedir({ accion: "crear", nombre: f.nombre.value, clave: window.SALA.clave || f.clave.value });
    codigo = d.codigo;
    f.reset();
    mostrar();
  } catch (err) {
    f.querySelector(".error").textContent = err.message;
  }
  boton.disabled = false;
};

async function enviar() {
  const texto = $("texto").value.trim();
  if (!texto || ocupado) return;
  ocupado = true;
  $("enviar").disabled = true;
  $("error").textContent = "";
  $("dijo").textContent = `${$("autor").value.trim() || "Tú"}: ${texto}`;
  $("respuesta").textContent = "Déjame ver…";
  $("fuentes").replaceChildren();
  $("orbe").classList.add("pensando");
  try {
    await pedir({ accion: "decir", codigo, autor: $("autor").value, texto });
    $("texto").value = "";
  } catch (e) {
    $("error").textContent = e.message;   // lo escrito se queda para reintentar
  }
  ocupado = false;
  $("enviar").disabled = false;
  firma = "";
  await refrescar();
  pintar();
}
$("decir").onsubmit = (e) => { e.preventDefault(); enviar(); };
$("autor").value = guardado.leer("autor");
$("autor").onchange = () => guardado.poner("autor", $("autor").value.trim());

// Dictado del navegador (Chrome, Edge, Safari). Pide https o localhost: si no hay, queda el teclado.
const Dictado = window.SpeechRecognition ?? window.webkitSpeechRecognition;
if (Dictado && window.isSecureContext) {
  const oido = new Dictado();
  oido.lang = "es-MX";
  oido.interimResults = true;
  const micro = $("micro");
  micro.hidden = false;
  let oyendo = false, completo = false;
  const marcar = (si) => {
    oyendo = si;
    micro.classList.toggle("oyendo", si);
    $("orbe").classList.toggle("oyendo", si);
    micro.setAttribute("aria-label", si ? "Dejar de escuchar" : "Hablar");
  };
  micro.onclick = () => {
    if (oyendo) return oido.stop();
    if (ocupado) return;
    if ("speechSynthesis" in window) speechSynthesis.cancel();   // que no se oiga a sí mismo
    $("error").textContent = "";
    completo = false;
    try { oido.start(); marcar(true); } catch { marcar(false); }
  };
  oido.onresult = (e) => {
    $("texto").value = [...e.results].map((r) => r[0].transcript).join("");
    completo = e.results[e.results.length - 1].isFinal;
  };
  oido.onerror = (e) => {
    if (e.error === "aborted") return;
    $("error").textContent = { "not-allowed": "Falta el permiso del micrófono. También puedes escribir.",
      "no-speech": "No escuché nada. Intenta otra vez." }[e.error] ?? "El dictado falló. Puedes escribirlo.";
  };
  oido.onend = () => { marcar(false); if (completo) enviar(); };
}

$("altavoz").hidden = !("speechSynthesis" in window);
$("altavoz").onclick = () => {
  const si = $("altavoz").getAttribute("aria-pressed") !== "true";
  $("altavoz").setAttribute("aria-pressed", si);
  $("altavoz").textContent = si ? "Voz encendida" : "Voz apagada";
  speechSynthesis.cancel();
  if (si) speechSynthesis.speak(new SpeechSynthesisUtterance(" "));   // iPhone exige un toque para poder hablar
};

const enlace = () => `${window.SALA.enlace || location.origin + location.pathname}#sala=${codigo}`;
function invitar() {
  const q = qrcode(0, "M");
  q.addData(enlace());
  q.make();
  $("qr-img").innerHTML = q.createSvgTag({ cellSize: 8, margin: 8, scalable: true });
  $("copiar").textContent = "Copiar enlace";
  $("qr").showModal();
}
$("recibir").onclick = () => {
  if (ocupado) return;
  $("texto").value = "¿Puedo entrar al edificio?";
  enviar();
};
if (window.SALA.clave) {   // app de escritorio: no pide clave
  $("pide-clave").hidden = true;
  $("crear").clave.required = false;
}
$("invitar").hidden = window.SALA.celular === false;
$("invitar").onclick = invitar;
$("cerrar-qr").onclick = () => $("qr").close();
$("copiar").onclick = async () => {
  try {
    await navigator.clipboard.writeText(enlace());
    $("copiar").textContent = "Copiado";
  } catch {
    $("copiar").textContent = "No se pudo copiar";
  }
};
$("salir").onclick = () => salir();
window.addEventListener("hashchange", () => {
  const c = codigoDelEnlace();
  if (c) { salir(); codigo = c; mostrar(); }
});

mostrar();
