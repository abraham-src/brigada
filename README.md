# Jarvis Sala

La memoria de un equipo, por voz. Alguien dicta un acuerdo, aparece en la pantalla de todos, y cualquiera
puede preguntar después qué se decidió y quién lo dijo.

**Cuando algo contradice un acuerdo, Jarvis avisa y pide permiso antes de cambiarlo.**

> **Ana:** Acordamos que el plan Pro cuesta 149 pesos al mes.
> **Mario, dos días después:** El plan Pro va a costar 99 pesos.
> **Jarvis:** Ojo, eso cambia lo que dijo Ana: «El plan Pro cuesta 149 pesos al mes». ¿Lo cambio?

Se entra con un código QR, sin instalar nada ni crear una cuenta.

## Qué es nuevo y qué ya existía

- **Nuevo, todo lo de este repositorio:** la página, la base de datos, la función de Supabase, la versión local y
  las pruebas. Se programó el 10 de diciembre de 2026 con ayuda de Claude Code. El historial de git tiene las
  fechas reales.
- **Ya existía y no está aquí:** Jarvis, el asistente de voz para Windows que se conecta a la sala. Parte de
  Genesis, un proyecto anterior en equipo.
- **De terceros:** [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) para dibujar el QR.

## Cómo funciona

```
Celular o pantalla ──┐
                     ├─► Edge Function "sala" ─► Postgres (Supabase)
Jarvis en Windows ───┘            │
                                  └─► gpt-oss-120b, gpt-oss-20b o Qwen (Groq)
```

1. La función comprueba el código de la sala y lee los acuerdos vigentes.
2. Un modelo abierto decide si la frase guarda algo o pregunta, y contesta solo con lo que el equipo dijo.
3. El código revisa lo que escribió el modelo: se descartan las fuentes inventadas y las respuestas vacías.
4. Si algo parece chocar con un acuerdo, una segunda consulta lo confirma comparando solo esas dos frases.
5. Un cambio queda como propuesta hasta que alguien lo acepta. El acuerdo anterior se conserva en la base.

`supabase/functions/sala/logica.js` corre igual en Supabase y en la laptop: el plan B no es otra versión.

### Para qué usa Supabase

- **Postgres:** salas, acuerdos y preguntas. Los cambios se resuelven dentro de la base, uno a la vez.
- **Edge Functions:** la única puerta a los datos; ahí vive la clave del modelo.
- **RLS sin políticas:** con la llave pública no se puede leer ni escribir ninguna tabla.

## Correrlo en tu laptop

Necesita Node 22 o más nuevo, y `GROQ_API_KEY` u [Ollama](https://ollama.com) con `qwen3.5:4b`.

```
npm run local                      # http://127.0.0.1:8790
npm run local -- --red             # también para celulares en la misma red
npm run local -- --sin-internet    # solo con el modelo de esta computadora
```

Al arrancar muestra la clave de organizador, que se pide para abrir una sala. Con `--red`, los celulares
escriben pero no dictan: los navegadores solo dan el micrófono en páginas https.

## Publicarlo

```
npx supabase login
npx supabase link --project-ref TU-PROYECTO
npx supabase db push
npx supabase secrets set GROQ_API_KEY=... SALA_CLAVE_CREAR=...
npx supabase functions deploy sala
```

Después escribe la dirección de tu proyecto en `web/config.js` y publica la carpeta `web/` en GitHub Pages:

```
git subtree push --prefix web origin gh-pages
```

## Pruebas

```
npm install
npm run pruebas                                   # lógica, servidor y permisos en un Postgres real (PGlite)
SALA_CLAVE_CREAR=... node pruebas/ensayo.js URL   # la demo completa con los modelos de verdad
```

## Límites conocidos

- Quien tenga el QR puede leer, escribir y aceptar cambios en esa sala.
- El nombre lo escribe cada persona: no se verifica.
- Una sala acepta 20 frases por minuto. El nivel gratis de Groq puede saturarse antes.
- En cada pregunta el modelo ve hasta 60 acuerdos, los más parecidos a lo que se dijo y los más recientes.
- Cada frase viaja a Groq junto con esos acuerdos. El dictado usa el servicio de voz del navegador.
- El modelo local se equivoca más que los de la nube.
