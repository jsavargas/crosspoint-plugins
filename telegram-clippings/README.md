# Telegram Clippings

Envía los clippings del lector (`/My Clippings.txt`) a un bot de Telegram
desde la web del lector, sin cambio de firmware.

El firmware 2.0.0 no completa el handshake TLS con los certificados GoDaddy de
`api.telegram.org`, así que el lector envía las peticiones HTTPS a un **wrapper
de Vercel** (`../vercel-proxy/`), que reenvía a Telegram usando el token que
cada usuario envía en el **cuerpo del POST** (o `BOT_TOKEN` de entorno si se
configura). El mismo despliegue de Vercel sirve para cualquier bot: cada lector
guarda su propio token en su `config.json`. Si tu firmware sí puede hablar HTTPS
con `api.telegram.org`, deja `proxy_url` vacío y rellena `bot_token` para enviar
directamente.

## Instalación

1. Copia esta carpeta a la SD en una de estas rutas:
   - `/plugins/telegram-clippings/`
   - `/.crosspoint/plugins/telegram-clippings/`
   - `/.plugins/telegram-clippings/`
2. En el lector: **Settings → Connectivity → Plugins = Enabled**.
3. **File Transfer → Join a Network** y abre `http://crosspoint.local/` en un
   navegador de la misma red (el lector necesita Wi-Fi con salida a internet).
4. Abre la pestaña **Settings** y la tarjeta **Telegram Clippings**.

## Configuración del bot

1. Crea un bot con [@BotFather](https://t.me/BotFather) y copia su token.
2. Despliega `../vercel-proxy/` en Vercel (no hacen falta variables de entorno;
   opcionalmente `PROXY_KEY` para restringir el acceso y `ALLOWED_CHAT_ID`).
3. Escribe `/start` al bot para que pueda enviarte mensajes.
4. Obtén tu `chat_id` con [@userinfobot](https://t.me/userinfobot).
5. Pega la URL del wrapper, tu `bot_token` y tu `chat_id` en la tarjeta y pulsa
   **Guardar ajustes**. Se guardan en `config.json` dentro de la carpeta del
   plugin:

```json
{
  "proxy_url": "https://crosspoint-telegram-proxy.vercel.app/api/tg",
  "bot_token": "123456:ABCdef...",
  "chat_id": "987654321",
  "attach_txt": true
}
```

El token **no aparece en la URL** ni en `logs.txt`; viaja en el cuerpo HTTPS
hasta el wrapper. Si el wrapper tiene `PROXY_KEY`, rellena también el campo
**Clave del proxy**. Para modo directo (firmware con TLS compatible), deja
`proxy_url` vacío.

## Uso

- **Enviar nuevos**: envía solo los clippings aún no enviados, registrados por
  hash en `sent.json`. Si un envío falla, ese clipping queda pendiente y se
  reintenta al volver a pulsar; nunca se duplican.
- **Enviar todos**: reenvía todas las entradas de `My Clippings.txt`.
- Cada clipping se envía como **un mensaje independiente**, con progreso en vivo
  `x de x clippings…` y una pausa de ~1,1 s entre mensajes (límite de Telegram).
- Al terminar, si hubo al menos un envío y la casilla está activada, se adjunta
  el archivo completo `My Clippings.txt` mediante `sendDocument`
  (`multipart/form-data`). Tope de 32 KB para no agotar la RAM del lector.

## Diagnóstico

- `logs.txt` en la carpeta del plugin registra cada paso: lectura del archivo,
  número de entradas y pendientes, resultado HTTP de cada clipping y del
  archivo, y errores de red o de SD. **El token del bot nunca se registra.**
- En la tarjeta hay enlaces para **Descargar logs.txt** y **Borrar logs**.
- El registro se recorta a las últimas 150 líneas.

## Límites y seguridad

- Telegram: máximo 4096 caracteres por mensaje y ~1 mensaje/segundo por chat.
- Cada clipping se exporta en el firmware con hasta 2000 bytes de texto.
- `config.json` y `logs.txt` quedan en texto plano en la SD, y el transporte TLS
  del lector no verifica el certificado del servidor. Usa un bot dedicado a este
  lector y no compartas la SD ni el `config.json`.
- Los scripts de plugins comparten el origen del portal web sin sandbox: instala
  solo plugins en los que confíes.
