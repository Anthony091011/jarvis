# Carlos

Asistente personal por voz para iPhone. Funciona sin Claude con órdenes sencillas, y con Claude para conversar de cualquier tema. Es una web que se instala en la pantalla de inicio: no hace falta App Store, Mac ni servidor.

## Qué hace

- Se activa al decir «Carlos» con la app abierta, o al tocar el círculo.
- Conversa por voz o por texto, y busca en internet.
- Habla con una voz natural (ElevenLabs) o con la del iPhone.
- Da el tiempo de tu ubicación o de una ciudad.
- Recuerda lo que le pidas («recuerda que el teléfono de mamá es…»).
- Prepara llamadas, mensajes, WhatsApp, correos, rutas y música. Tú confirmas tocando un botón.
- Ejecuta atajos de la app Atajos: recordatorios, alarmas, luces y lo que tú crees.

## Ponerlo en marcha

1. **Publicar la web.** En GitHub: Settings > Pages > Deploy from a branch, elige la rama y la carpeta `/docs`. La dirección será `https://<usuario>.github.io/jarvis/`.
2. **Abrir la dirección en Safari.** No hay que pegar ninguna clave: las frases con la voz George vienen incluidas.
3. **Activar el dictado** en el iPhone: Ajustes > General > Teclado > Activar Dictado.
4. **Instalarlo** (opcional): Compartir > Añadir a pantalla de inicio. El icono guarda sus datos aparte de Safari, así que tendrá su propia memoria y ajustes.

Si el micrófono no funciona desde el icono, usa Carlos en Safari o dicta con el micrófono del teclado.

## Sin clave de Claude

Con internet, además de lo que hace sin conexión, responde a «¿Qué tiempo hace en Madrid?», «¿Quién fue Cervantes?» (Wikipedia), «Llévame a…», «Pon música de…» y prepara una búsqueda en Google para lo demás. Entiende frases concretas, no una conversación libre.

Para conversar, crea una clave en [platform.claude.com](https://platform.claude.com), añade saldo y un límite de gasto, y pégala en Ajustes. La suscripción a claude.ai no incluye la API.

## Atajos

**Recordatorios.** En la app Atajos crea uno llamado `Carlos Recordatorio` con la acción «Añadir nuevo recordatorio», usando «Entrada del atajo» como texto. Después añade esta línea en los Ajustes de Carlos:

```
Carlos Recordatorio: crea un recordatorio con el texto recibido
```

Sirve igual para alarmas, notas o luces de Casa.

## Decir «Carlos»

**Con la app abierta.** Di «Carlos, …». Carlos intenta escuchar nada más abrirse; si iOS no lo permite, toca la pantalla una vez. La pantalla queda encendida mientras espera, y eso gasta batería. Se desactiva en Ajustes.

**Desde fuera de la app (iOS 18).** Atajos vocales lanza un atajo con una frase tuya, sin «Oye Siri»:

1. En la app Atajos crea uno llamado `Abrir Carlos` con tres acciones: «Dictar texto», «Codificar URL» y «Abrir URL» con `https://<usuario>.github.io/jarvis/#q=` seguido del texto codificado.
2. En Ajustes > Accesibilidad > Atajos vocales, añade ese atajo y graba la frase, por ejemplo «Despierta, Carlos». Si usas solo «Carlos», también saltará cuando la app ya esté abierta.
3. Al decirla, dictas la pregunta y se abre Safari con ella escrita. Toca el círculo para enviarla.

Con versiones anteriores sirve el mismo atajo con «Oye Siri, abrir Carlos».

## Sin internet

La app se abre igual tras haberla usado una vez con conexión. En ese modo entiende órdenes sencillas en español:

- «¿Qué hora es?», «¿Qué día es hoy?»
- «¿Cuánto es 15 por 8?», «20 por ciento de 350»
- «Recuerda que…», «¿Cuál es el teléfono de mamá?», «Olvida…», «¿Qué recuerdas?»
- «Llama a mamá», «Escribe a mamá que llego tarde» (SMS, si hay cobertura)
- «Recuérdame…» y los nombres de tus atajos

Lo que está grabado suena con George; lo demás, con la voz del iPhone. Si Safari no reconoce la voz sin red, dicta con el micrófono del teclado. Lo hablado sin conexión no lo ve Claude después, salvo lo guardado en la memoria.

## Voz

La app incluye frases grabadas con la voz George de [ElevenLabs](https://elevenlabs.io), que suenan con y sin internet y sin clave. Lo que no está grabado lo dice la voz del iPhone.

Con una clave de ElevenLabs (permiso para texto a voz y para leer voces; opcional) cualquier respuesta suena con la voz que elijas mientras haya internet. ElevenLabs cobra por caracteres según su plan.

Para cambiar las frases: `node voice-pack/script.js` da los textos que hay que grabar y `voice-pack/cut.py` corta los audios (necesita ffmpeg y numpy). Las grabaciones se hicieron con el plan gratuito, que exige citar a ElevenLabs y no permite el uso comercial.

## Límites de iOS

Una web no puede escuchar en segundo plano ni con el teléfono bloqueado. Tampoco puede leer contactos, agenda o mensajes, ni enviar nada sin que lo toques.

## Privacidad

Las claves, la memoria y la conversación se guardan solo en el navegador del teléfono. Lo que dices se envía a la API de Claude solo si pones su clave, y lo que preguntas sobre un tema, a Wikipedia; el reconocimiento de voz lo hace Apple, también mientras espera oír «Carlos». Si pones una clave de ElevenLabs, recibe el texto de las respuestas. Para el tiempo se envían a Open-Meteo la ciudad o unas coordenadas aproximadas. Otras webs publicadas en el mismo `<usuario>.github.io` comparten almacenamiento con Carlos: no publiques ahí código en el que no confíes.

## Desarrollo

```
npm install
npm test
npm start   # http://localhost:8000
```

El código está en `src/` y `static/`. `npm run build` regenera `docs/`, que es lo que se publica: inclúyelo en cada commit.
