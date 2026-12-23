# Jarvis

Asistente personal por voz para iPhone, con Claude como cerebro. Es una web que se instala en la pantalla de inicio: no hace falta App Store, Mac ni servidor.

## Qué hace

- Conversa por voz o por texto, y busca en internet.
- Da el tiempo de tu ubicación o de una ciudad.
- Recuerda lo que le pidas («recuerda que el teléfono de mamá es…»).
- Prepara llamadas, mensajes, WhatsApp, correos, rutas y música. Tú confirmas tocando un botón.
- Ejecuta atajos de la app Atajos: recordatorios, alarmas, luces y lo que tú crees.

## Ponerlo en marcha

1. **Publicar la web.** En GitHub: Settings > Pages > Deploy from a branch, elige la rama y la carpeta `/docs`. La dirección será `https://<usuario>.github.io/jarvis/`.
2. **Crear la clave.** En [platform.claude.com](https://platform.claude.com), crea una clave de API, añade saldo y fija un límite de gasto mensual. La suscripción a claude.ai no incluye la API.
3. **Abrir la dirección en Safari** y pegar la clave en Ajustes. No la escribas nunca en este repositorio.
4. **Activar el dictado** en el iPhone: Ajustes > General > Teclado > Activar Dictado.
5. **Instalarlo** (opcional): Compartir > Añadir a pantalla de inicio. El icono guarda sus datos aparte de Safari, así que pedirá la clave otra vez.

Si el micrófono no funciona desde el icono, usa Jarvis en Safari o dicta con el micrófono del teclado.

## Atajos

**Recordatorios.** En la app Atajos crea uno llamado `Jarvis Recordatorio` con la acción «Añadir nuevo recordatorio», usando «Entrada del atajo» como texto. Después añade esta línea en los Ajustes de Jarvis:

```
Jarvis Recordatorio: crea un recordatorio con el texto recibido
```

Sirve igual para alarmas, notas o luces de Casa.

**«Oye Siri, Jarvis».** Crea un atajo llamado `Jarvis` con tres acciones: «Dictar texto», «Codificar URL» y «Abrir URL» con `https://<usuario>.github.io/jarvis/#q=` seguido del texto codificado. Se abrirá en Safari con la pregunta escrita; toca el círculo para enviarla.

## Límites de iOS

Una web no puede escuchar en segundo plano ni responder a «Jarvis» con el teléfono bloqueado. Tampoco puede leer contactos, agenda o mensajes, ni enviar nada sin que lo toques.

## Privacidad

La clave, la memoria y la conversación se guardan solo en el navegador del teléfono. Lo que dices se envía a la API de Claude; el reconocimiento de voz lo hace Apple. Para el tiempo se envían a Open-Meteo la ciudad o unas coordenadas aproximadas. Otras webs publicadas en el mismo `<usuario>.github.io` comparten almacenamiento con Jarvis: no publiques ahí código en el que no confíes.

## Desarrollo

```
npm install
npm test
npm start   # http://localhost:8000
```

El código está en `src/` y `static/`. `npm run build` regenera `docs/`, que es lo que se publica: inclúyelo en cada commit.
