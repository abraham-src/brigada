# Brigada

**¿Tembló? Reporta tu edificio hablando.** Para brigadistas de edificios de la Ciudad de México: dictan lo que ven,
y la pantalla muestra en grande dónde no entrar.

Si alguien contradice un peligro reportado, Brigada avisa antes de cambiarlo:

> **Ana:** Huele a gas en el piso 2, que nadie entre.
> **Mario:** Ya pueden entrar al piso 2.
> **Brigada:** Ojo, eso cambia lo que dijo Ana: «Huele a gas en el piso 2, que nadie entre». ¿Lo cambio?

Es una app de escritorio para Windows. El celular es opcional.

## Usarlo

Necesita Windows, Microsoft Edge, [Node.js](https://nodejs.org) 22 o más nuevo, y una clave gratis de
[Groq](https://console.groq.com) en la variable `GROQ_API_KEY`.

1. Corre `instalar.cmd` (una vez). Crea `Brigada.exe`.
2. Abre `Brigada.exe`, escribe el nombre del edificio y empieza a dictar.

Sin internet puede contestar con un modelo en la misma computadora: instala [Ollama](https://ollama.com) y
descarga `qwen3.5:4b`.

## Documentos

- [Documentación del proyecto](docs/Brigada_documentacion.pdf): problema, arquitectura, base de datos y seguridad.
- [Plan de negocio](docs/Brigada_plan_de_negocio.pdf)
- [Presentación](docs/Brigada_presentacion.pptx)

## Cómo está hecho

| Carpeta | Qué tiene |
|---|---|
| `web/` | La interfaz |
| `escritorio/` | La ventana de Windows |
| `supabase/` | La base de datos y la función que habla con la IA |
| `local/` | El servidor que corre en la computadora |
| `pruebas/` | Pruebas automáticas y un ensayo con modelos reales |

`supabase/functions/sala/logica.js` es la misma en la nube y en la computadora.

## Publicar en Supabase

```
npx supabase login
npx supabase link --project-ref TU-PROYECTO
npx supabase db push
npx supabase secrets set GROQ_API_KEY=... SALA_CLAVE_CREAR=...
npx supabase functions deploy sala
```

Luego pon la dirección del proyecto en `web/config.js`. Brigada usará Supabase en lugar del archivo local. Con
`Brigada.exe --local` vuelve a guardar en la computadora.

## Pruebas

```
npm install
npm run pruebas
```

## Origen

Parte de un prototipo propio de memoria de equipo por voz. Se programó con ayuda de Claude Code. El código QR usa
[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).

## Importante

No sustituye al 911, a Protección Civil ni la revisión de un especialista. Nunca indica que un edificio es seguro.
