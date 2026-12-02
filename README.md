# 👽 ALIENBOT

¡Bienvenido a **ALIENBOT**! Un bot rápido, ligero y **modular** para crear y convertir stickers directamente en WhatsApp. Diseñado para que cualquier persona pueda usarlo fácilmente y añadir sus propios comandos sin miedo a romper el código.

## ✨ ¿Qué puede hacer ALIENBOT?
- 🖼️ Convertir imágenes, GIFs y videos en stickers.
- 🎵 Crear stickers con sonido (a partir de videos con audio).
- 📸 Convertir stickers en imágenes normales (PNG).
- 🎬 Convertir stickers animados en videos (MP4).
- 🧩 **Modular:** Cualquiera puede crear nuevos comandos fácilmente.
- 📥 Descargar contenido de casi cualquier plataforma.

---

## 🚀 Guía de Instalación

### 🪟 Opción A: Windows (La más fácil)

1. **Descarga Node.js:** Ve a [nodejs.org](https://nodejs.org/) y descarga la versión **LTS** (la del botón verde). Instálalo dándole "Siguiente" a todo.
2. **Descarga el bot:** Puedes descargar el código como ZIP desde el botón verde "Code" en GitHub y descomprimirlo, o abrir una consola y usar:
   ```bash
   git clone https://github.com/Sunnyglassess/Alien-Bot.git
   ```
3. Abre la carpeta del bot, haz clic en la barra de direcciones de arriba, escribe `cmd` y presiona **Enter**. Se abrirá una consola negra.
4. Escribe el siguiente comando y presiona Enter (espera a que termine de descargar todo):
   ```bash
   npm install
   ```
5. Cuando termine, haz doble clic en el archivo **`start.bat`**. ¡El bot se iniciará!

---

### 📱 Opción B: Android (Termux)

*⚠️ **IMPORTANTE:** Descarga Termux desde [F-Droid](https://f-droid.org/packages/com.termux/) o desde su [GitHub oficial](https://github.com/termux/termux-app/releases). **NO** lo descargues de la Play Store, esa versión está desactualizada y fallará.*

1. Abre Termux, Instala todo lo necesario y inicia el bot (copia y pega esto) [*Puede tardar varios minutos*]:
   ```bash
   pkg update && pkg upgrade -y && pkg install nodejs ffmpeg git -y && git clone https://github.com/Sunnyglassess/Alien-Bot && cd Alien-Bot && bash start.sh
   ```
   *Si se para en algun momento, solo dale a tu tecla de enviar*
   *(Tip: Si quieres que el bot siga encendido cuando bloqueas el celular, escribe `termux-wake-lock` antes de iniciarlo).*

2. Si ya lo habias descargado e iniciado anteriormente lo unico que tienes que escribir sera
```bash 
   cd Alien-Bot && bash start.sh
   ```
---
## 🔄 ¿Cómo actualizar el bot?
Si suben nuevas funciones o correcciones al repositorio, puedes actualizar tu bot sin perder tu sesión de WhatsApp ni tus dependencias(Esto te ahorrara mucho tiempo):

En Windows: Haz doble clic en el archivo update.bat (o ejecuta update.bat en la consola).

En Android (Termux): Entra a la aplicación y ejecuta:

```bash 
   cd Alien-Bot && bash update.sh
   ```
(Nota: Si modificaste archivos originales del bot como index.js o los comandos por defecto, el actualizador los reemplazará por la versión más reciente de GitHub; tus comandos propios nuevos que hayas creado en comandos/ se conservarán).

## 🔑 ¿Cómo vincular tu WhatsApp?
Al iniciar el bot por primera vez, la consola te pedirá **tu número de teléfono**.
1. Escribe tu número con código de país, **sin el símbolo `+`, sin espacios y sin guiones**. 
   *(Ejemplo: si eres de México, sería `5215512345678`)*.
2. Presiona **Enter**.
3. La consola te mostrará el código de vinculación: `ALIENBOT`.
4. Abre WhatsApp en tu celular > **Dispositivos vinculados** > **Vincular un dispositivo** > **Vincular con número de teléfono**.
5. Escribe el código **`ALIENBOT`** en mayúsculas y listo. ¡Tu bot está en línea! 🤖

---

## 📖 Manual de Comandos

Para los comandos de stickers, **recuerda responder (citando) al archivo correspondiente**. Para descargas, puedes escribir el enlace directamente o citar un mensaje que lo contenga.

-   **`!sticker`** o **`!s`**: Responde a una foto o video para hacer un sticker. Añade **`-d`** (`!s -d` o `!sticker -d`) para deformar y estirar la imagen o video a **512x512** sin recortar ni dejar bordes.
-   **`!soundsticker`** o **`!sa`**: Responde a un video con audio para hacer un sticker sonoro. Añade **`-d`** (`!sa -d` o `!soundsticker -d`) para deformar y estirar el video a **512x512**.
-   **`!toimage`**: Responde a un sticker para convertirlo en imagen PNG (si era animado, te dará el primer cuadro).
-   **`!tovideo`**: Responde a un sticker animado para convertirlo en video MP4 (con su audio incluido si es un sticker sonoro; usa **`-na`** para descargarlo silenciado).
-   **`!download`**, **`!dl`** o **`!yt`**: Busca y descarga videos o música por nombre en YouTube o desde un enlace directo (YouTube, TikTok, Instagram, X/Twitter, Facebook, etc..).
    -   **Uso:** `!yt <búsqueda>` o `!dl <link> [calidad] [opciones]` (Ejemplos: `!yt time to pretend`, `!yt time to pretend -a`, `!dl https://... 720`).
    -   **Calidades:** `1080`, `720` (por defecto), `480`, `360`, `240`, `144`.
    -   **`-a`** (o `-mp3`): Descarga únicamente el audio en formato MP3.
    -   **`-ptt`** (o `-vn`): Envía el audio directamente como nota de voz.
    -   **`-mute`** (o `-na`): Descarga el video sin pista de audio.
    -   **`-doc`**: Envía el archivo como documento para evitar la compresión de WhatsApp (permite hasta 100 MB).
    -   **`-ss <inicio> -to <fin>`**: Recorta el fragmento indicado antes de enviarlo (Ejemplo: `!yt time to pretend -ss 00:15 -to 00:45`).

## 🛠️ ¿Cómo crear tu propio comando? (¡Muy fácil!)

El bot carga automáticamente todo lo que esté en la carpeta `comandos/`. 
Para hacer un comando nuevo (por ejemplo, `!ping`):

1. Ve a la carpeta `comandos/`.
2. Crea un archivo llamado `ping.js`.
3. Pega esto dentro:

```javascript
export default {
    name: 'ping',
    aliases: ['p'],
    execute: async (sock, msg, jid) => {
        await sock.sendMessage(jid, { text: '🏓 Pong!' }, { quoted: msg });
    }
};
```

4. Guarda el archivo, reinicia el bot y el comando `!ping` ya funcionará automáticamente.

---
## ❓ Preguntas Frecuentes y Solución de Problemas (FAQ)

Aquí encontrarás respuestas a los errores más comunes. Si algo no funciona, revisa esta lista antes de pedir ayuda.

### 🔧 Errores de Instalación y Consola

**1. En Windows, abro `start.bat` pero la ventana se abre y se cierra de inmediato.**
-   **Solución:** Esto significa que hubo un error de código o falta algo. Abre la consola en la carpeta del bot (escribe `cmd` en la barra de direcciones) y ejecuta `node index.js` manualmente. Así podrás leer el error exacto en la pantalla sin que se cierre.

**2. Al ejecutar `npm install` me sale un error rojo gigante (especialmente con `sharp` o `ffmpeg`).**
-   **Solución:** A veces los archivos se descargan corruptos. Borra la carpeta `node_modules` y el archivo `package-lock.json` (si existe). Luego vuelve a ejecutar `npm install`.
-   *En Termux:* Asegúrate de haber ejecutado `pkg install nodejs ffmpeg git -y` antes de intentar instalar.

**3. En Termux, el bot se apaga solo o se desconecta cuando bloqueo el celular.**
-   **Solución:** Android cierra las apps en segundo plano para ahorrar batería. Antes de iniciar el bot (`bash start.sh`), escribe el comando `termux-wake-lock`. Esto le dice a Android que mantenga Termux despierto.

**4. ¿Cómo detengo el bot si ya lo inicié?**
-   **En Windows:** Cierra la ventana negra de la consola o presiona `Ctrl + C`.
-   **En Termux:** Presiona `Ctrl + C` en tu teclado de Termux (o el botón de volumen abajo + C).

---

### 🔑 Problemas de Vinculación (El código ALIENBOT)

**5. El código `ALIENBOT` me da error o dice "Código inválido".**
-   **Solución:** Revisa estos puntos:
  1. Debes escribirlo todo en **MAYÚSCULAS**.
  2. El código caduca rápido (suele durar unos minutos). Si tardaste mucho, reinicia el bot para generar uno nuevo.
  3. Asegúrate de que no tengas el bot corriendo en otra terminal o en otro celular. WhatsApp solo permite 1 conexión a la vez.
  4. Revisa si pusiste correctamente tu número 

**6. Al poner mi número en la consola, dice "Número inválido" o falla la conexión.**
-   **Solución:** El número **NO** debe llevar el símbolo `+`, ni guiones, ni espacios, ni paréntesis. Tampoco pongas el `0` inicial si tu país lo usa para llamadas locales.
  -   *Incorrecto:* `+52 155 1234 5678` o `01551512345678`
  -   *Correcto:* `5215512345678`

---

### 👽 Problemas con los Comandos y Stickers

**7. El bot no responde a mis comandos (`!sticker`, `!s`, etc.).**
-   **Solución:** 
  1. Asegúrate de estar **respondiendo (citando)** a la imagen, video o sticker, no enviando el comando solo.
  2. Si el archivo es un video o imagen pesado, dale unos segundos al bot para descargarlo y procesarlo.
  3. Revisa la consola: si hay un texto en rojo, significa que el archivo está dañado o es demasiado grande.

**8. Uso `!soundsticker` pero el sticker sale sin sonido o el bot me da error.**
-   **Solución:** WhatsApp tiene límites estrictos para los stickers con audio:
  1. El video de origen **debe tener audio** (no puedes usar un video silenciado).
  2. El video debe durar **10 segundos o menos**.
  3. El archivo final debe pesar menos de 1 MB. Si tu video es muy pesado o largo, el bot intentará comprimirlo, pero si falla, no tendrá sonido.

**9. Uso `!tovideo` en un sticker pero dice "El sticker es estático".**
-   **Solución:** Este comando solo funciona con **stickers animados**. Si intentas convertir un sticker que no se mueve (estático) a video, el bot te avisará que es imposible. Para stickers estáticos, usa `!toimage`.

**10. `!toimage` me devuelve una imagen en blanco o con solo un cuadro.**
-   **Solución:** Es el comportamiento normal. Si el sticker era animado (un GIF), `!toimage` extrae solo el primer fotograma (el inicio del sticker). Para tener toda la animación, usa `!tovideo`.

---

### 🎨 Personalización

**11. ¿Cómo cambio el texto de "Hecho por..." o el autor del sticker?**
-   **Solución:** Abre la carpeta `comandos`, entra en `sticker.js` y `soundsticker.js`. Busca la línea:
    ```javascript
    pack: `Hecho por ${msg.``pushName || 'User'}`, 
    author: 'AlienBot: By San!'
    ```
    Cambia los textos entre commilas a tu gusto.


**12. ¿Cómo cambio el código de vinculación de `ALIENBOT` a otro?**
-   **Solución:** Abre el archivo `index.js` en la carpeta principal. Busca la línea `const PAIRING_CODE = 'ALIENBOT';` y cámbialo por el código de 8 letras que prefieras (en mayúsculas).

**13. El bot se desconectó y no vuelve a conectar.**
-   **Solución:** En la consola, presiona `Ctrl + C` para apagarlo y vuelve a iniciarlo. Si el problema persiste, ve a WhatsApp > Dispositivos vinculados y elimina el bot; luego inicia el bot de nuevo para generar un código nuevo.

*Hecho con 💚 usando [Baileys](https://github.com/WhiskeySockets/Baileys) y [wa-sticker-formatter](https://github.com/AlenVelocity/wa-sticker-formatter).*
