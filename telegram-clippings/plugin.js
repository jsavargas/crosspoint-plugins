// Telegram Clippings — envía los clippings del lector a Telegram.
// Se ejecuta en el portal web del lector (/plugins, /files, /plugins-run).
// El propio lector hace las peticiones HTTPS vía api.relay: a un wrapper
// Vercel (recomendado por el TLS del firmware 2.0.0) o directamente a
// api.telegram.org. No hace falta recompilar el firmware.
CrossPoint.registerPlugin((container, api) => {
  const MAX_MSG_CHARS = 4000;          // Telegram permite 4096 por sendMessage
  const MAX_TXT_UPLOAD_BYTES = 32 * 1024; // tope conservador de RAM del cuerpo del relay
  const MAX_LOG_LINES = 150;
  const MAX_SENT_HASHES = 4000;
  const MESSAGE_DELAY_MS = 1100;       // ~1 mensaje/segundo por chat

  const title = document.createElement('h2');
  title.textContent = 'Telegram Clippings';
  container.appendChild(title);

  const intro = document.createElement('p');
  intro.textContent = 'Envía cada clipping del lector como mensaje independiente y, al final, el archivo My Clippings.txt.';
  container.appendChild(intro);

  // --- Pestañas: Lista / Config ---
  const tabBar = document.createElement('div');
  tabBar.style.display = 'flex';
  tabBar.style.gap = '8px';
  tabBar.style.margin = '12px 0';
  tabBar.style.borderBottom = '1px solid #ddd';
  tabBar.style.paddingBottom = '8px';

  const tabListBtn = document.createElement('button');
  tabListBtn.textContent = 'Lista';
  const tabConfigBtn = document.createElement('button');
  tabConfigBtn.textContent = 'Config';
  tabBar.append(tabListBtn, tabConfigBtn);
  container.appendChild(tabBar);

  const viewList = document.createElement('div');
  const viewConfig = document.createElement('div');
  container.append(viewList, viewConfig);

  function setActiveTab(tab) {
    const isList = tab === 'list';
    viewList.style.display = isList ? '' : 'none';
    viewConfig.style.display = isList ? 'none' : '';
    tabListBtn.style.fontWeight = isList ? 'bold' : 'normal';
    tabConfigBtn.style.fontWeight = isList ? 'normal' : 'bold';
    tabListBtn.style.textDecoration = isList ? 'underline' : 'none';
    tabConfigBtn.style.textDecoration = isList ? 'none' : 'underline';
  }
  tabListBtn.addEventListener('click', () => setActiveTab('list'));
  tabConfigBtn.addEventListener('click', () => setActiveTab('config'));

  // --- Vista: Lista (últimos 10 clippings) ---
  const recentsTitle = document.createElement('h3');
  recentsTitle.textContent = 'Últimos 20 clippings';
  recentsTitle.style.marginTop = '0';
  recentsTitle.style.marginBottom = '8px';
  recentsTitle.style.fontSize = '14px';
  recentsTitle.style.color = '#555';
  viewList.appendChild(recentsTitle);

  const refreshBtn = document.createElement('button');
  refreshBtn.textContent = 'Actualizar lista';
  refreshBtn.style.marginBottom = '8px';
  viewList.appendChild(refreshBtn);

  const recentsContainer = document.createElement('div');
  recentsContainer.style.borderTop = '1px solid #ddd';
  recentsContainer.style.paddingTop = '8px';
  recentsContainer.style.minHeight = '60px';
  viewList.appendChild(recentsContainer);

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  async function loadRecentClippings() {
    try {
      const res = await fetch('/download?path=' + encodeURIComponent('/My Clippings.txt'));
      if (!res.ok) {
        recentsContainer.innerHTML = '<p style="color:#b00">No se pudo leer My Clippings.txt</p>';
        return;
      }
      const raw = await res.text();
      const entries = parseClippings(raw);
      // Tomar los últimos 20 (o todos los que haya si son menos)
      const last20 = entries.slice(-20);
      if (last20.length === 0) {
        recentsContainer.innerHTML = '<p>No hay clippings en My Clippings.txt</p>';
        return;
      }
      let html = '';
      for (const entry of last20) {
        const header = escapeHtml(entry.book) + (entry.author ? ' (' + escapeHtml(entry.author) + ')' : '');
        const loc = entry.location ? '<br>' + escapeHtml(entry.location) : '';
        const fullText = escapeHtml(entry.text);
        html += '<div style="margin-bottom: 6px; padding-bottom: 6px; border-bottom: 1px dashed #ccc;">';
        html += '<div><strong>' + header + '</strong>' + loc + '</div>';
        html += '<div style="font-size: 12px; color: #666; margin-top: 2px; white-space: pre-wrap;">' + fullText + '</div>';
        html += '</div>';
      }
      recentsContainer.innerHTML = html;
    } catch (e) {
      recentsContainer.innerHTML = '<p style="color:#b00">Error al cargar clippings</p>';
    }
  }

  refreshBtn.addEventListener('click', () => loadRecentClippings());

  // --- Vista: Config (formulario, botones de envío, logs) ---
  const form = document.createElement('div');
  const proxyLabel = document.createElement('label');
  proxyLabel.textContent = 'URL del wrapper de Vercel (recomendado): ';
  const proxyInput = document.createElement('input');
  proxyInput.type = 'text';
  proxyInput.autocomplete = 'off';
  proxyInput.value = 'https://crosspoint-telegram-proxy.vercel.app/api/tg';
  proxyInput.placeholder = 'https://crosspoint-telegram-proxy.vercel.app/api/tg';
  proxyInput.style.width = '100%';
  proxyLabel.appendChild(proxyInput);
  form.appendChild(proxyLabel);

  const tokenLabel = document.createElement('label');
  tokenLabel.textContent = 'Token del bot (de @BotFather; se envía por POST al wrapper): ';
  tokenLabel.style.display = 'block';
  tokenLabel.style.marginTop = '8px';
  const tokenInput = document.createElement('input');
  tokenInput.type = 'password';
  tokenInput.autocomplete = 'off';
  tokenInput.placeholder = '123456:ABCdef...';
  tokenInput.style.width = '100%';
  tokenLabel.appendChild(tokenInput);
  form.appendChild(tokenLabel);

  const keyLabel = document.createElement('label');
  keyLabel.textContent = 'Clave del proxy (solo si PROXY_KEY está configurado en Vercel): ';
  keyLabel.style.display = 'block';
  keyLabel.style.marginTop = '8px';
  const keyInput = document.createElement('input');
  keyInput.type = 'password';
  keyInput.autocomplete = 'off';
  keyInput.placeholder = 'Opcional';
  keyInput.style.width = '100%';
  keyLabel.appendChild(keyInput);
  form.appendChild(keyLabel);

  const chatLabel = document.createElement('label');
  chatLabel.textContent = 'chat_id (tu ID de usuario o grupo): ';
  chatLabel.style.display = 'block';
  chatLabel.style.marginTop = '8px';
  const chatInput = document.createElement('input');
  chatInput.type = 'password';
  chatInput.autocomplete = 'off';
  chatInput.placeholder = '987654321';
  chatInput.style.width = '100%';
  // Máscarar chat_id: mostrar solo los primeros 3 dígitos y ocultar el resto
  function maskChatId(id) {
    if (!id) return id;
    const s = String(id);
    if (s.length <= 3) return s + '***';
    return s.slice(0, 3) + '*'.repeat(s.length - 3);
  }
  // Aplicar máscara al valor existente al cargar
  const originalValue = chatInput.value;
  chatInput.value = maskChatId(originalValue);
  // Reaplicar máscara cuando el usuario escribe (ocultar caracteres ingresados)
  chatInput.addEventListener('input', () => {
    const clean = chatInput.value.replace(/[*]*/g, '');
    chatInput.value = maskChatId(clean);
  });
  chatLabel.appendChild(chatInput);
  form.appendChild(chatLabel);

  const saveBtn = document.createElement('button');
  saveBtn.textContent = 'Guardar ajustes';
  saveBtn.style.marginTop = '8px';
  form.appendChild(saveBtn);
  viewConfig.appendChild(form);

  const attachLabel = document.createElement('label');
  attachLabel.style.display = 'block';
  attachLabel.style.marginTop = '12px';
  const attachCheck = document.createElement('input');
  attachCheck.type = 'checkbox';
  attachCheck.checked = true;
  attachLabel.appendChild(attachCheck);
  attachLabel.appendChild(document.createTextNode(' Adjuntar My Clippings.txt al finalizar'));
  viewConfig.appendChild(attachLabel);

  const buttons = document.createElement('div');
  buttons.style.marginTop = '12px';
  const newBtn = document.createElement('button');
  newBtn.textContent = 'Enviar nuevos';
  const allBtn = document.createElement('button');
  allBtn.textContent = 'Enviar todos';
  allBtn.style.marginLeft = '8px';
  buttons.append(newBtn, allBtn);
  viewList.appendChild(buttons);

  const status = document.createElement('p');
  status.textContent = 'Listo.';
  viewList.appendChild(status);

  const logBar = document.createElement('div');
  logBar.style.marginTop = '8px';
  const diagBtn = document.createElement('button');
  diagBtn.textContent = 'Probar conexión';
  const testBtn = document.createElement('button');
  testBtn.textContent = 'Enviar prueba a Telegram';
  testBtn.style.marginLeft = '8px';
  const logsLink = document.createElement('a');
  logsLink.href = api.pluginFile('logs.txt');
  logsLink.target = '_blank';
  logsLink.textContent = 'Descargar logs.txt';
  const clearLogsBtn = document.createElement('button');
  clearLogsBtn.textContent = 'Borrar logs';
  clearLogsBtn.style.marginLeft = '8px';
  logsLink.style.marginLeft = '8px';
  logBar.append(diagBtn, testBtn, clearLogsBtn, logsLink);
  viewConfig.appendChild(logBar);

  const diagResult = document.createElement('pre');
  diagResult.style.marginTop = '8px';
  diagResult.style.padding = '8px';
  diagResult.style.background = '#f7f7f7';
  diagResult.style.border = '1px solid #ddd';
  diagResult.style.borderRadius = '4px';
  diagResult.style.fontSize = '12px';
  diagResult.style.whiteSpace = 'pre-wrap';
  diagResult.style.display = 'none';
  viewConfig.appendChild(diagResult);

  function showDiagResult(text) {
    diagResult.style.display = '';
    diagResult.textContent = text;
  }

  function setStatus(text) { status.textContent = text; }

  function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

  function toBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function byteLength(str) { return new TextEncoder().encode(str).length; }

  // Hash estable y sin dependencias (FNV-1a + DJB2 sobre UTF-8) para no reenviar duplicados.
  function hashEntry(str) {
    const bytes = new TextEncoder().encode(str.trim());
    let h1 = 0x811c9dc5;
    let h2 = 5381;
    for (let i = 0; i < bytes.length; i++) {
      h1 = Math.imul(h1 ^ bytes[i], 0x01000193) >>> 0;
      h2 = (Math.imul(h2, 33) ^ bytes[i]) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }

  async function readPluginText(file) {
    try {
      const r = await fetch(api.pluginFile(file));
      if (!r.ok) return '';
      return await r.text();
    } catch (e) {
      return '';
    }
  }

  async function writePluginText(file, text) {
    if (byteLength(text) > 240 * 1024) throw new Error('archivo demasiado grande para escribir en SD');
    await api.writeFile(api.dir + '/' + file, toBase64(text));
  }

  async function appendLog(line) {
    const entry = '[' + new Date().toISOString() + '] ' + line;
    try {
      const prev = await readPluginText('logs.txt');
      const lines = (prev ? prev.replace(/\n$/, '').split('\n') : []).concat(entry);
      const kept = lines.length > MAX_LOG_LINES ? lines.slice(-MAX_LOG_LINES) : lines;
      await writePluginText('logs.txt', kept.join('\n') + '\n');
    } catch (e) {
      setStatus('No se pudo escribir logs.txt: ' + (e && e.message ? e.message : String(e)));
    }
  }

  async function logDeviceStatus() {
    try {
      const r = await fetch('/api/status');
      if (!r.ok) {
        const line = 'DIAG /api/status HTTP ' + r.status;
        await appendLog(line);
        return line;
      }
      const st = await r.json();
      const line = 'DIAG dispositivo: mode=' + st.mode + ' ip=' + st.ip + ' rssi=' + st.rssi +
        ' freeHeap=' + st.freeHeap + ' firmware=' + st.version;
      await appendLog(line);
      if (st.mode !== 'STA') await appendLog('DIAG: modo ' + st.mode + ' (sin salida a internet en AP).');
      return line;
    } catch (e) {
      const line = 'DIAG /api/status error: ' + (e && e.message ? e.message : String(e));
      await appendLog(line);
      return line;
    }
  }

  async function probe(label, url) {
    try {
      const res = await api.relay('GET', url, {}, '');
      const line = 'DIAG ' + label + ': HTTP upstream=' + res.status + ' body=' + res.body.slice(0, 80).replace(/\s+/g, ' ');
      await appendLog(line);
      return line;
    } catch (e) {
      const line = 'DIAG ' + label + ' FALLÓ: ' + (e && e.message ? e.message : String(e));
      await appendLog(line);
      return line;
    }
  }

  async function runDiagnostics() {
    if (busy) return;
    setBusy(true);
    showDiagResult('Ejecutando diagnóstico…');
    const lines = [];
    try {
      await appendLog('--- Diagnóstico de conexión ---');
      lines.push(await logDeviceStatus());
      lines.push(await probe('http://example.com (DNS + TCP 80, sin TLS)', 'http://example.com/'));
      lines.push(await probe('https://1.1.1.1 (TCP 443 + TLS, sin DNS)', 'https://1.1.1.1/'));
      lines.push(await probe('https://example.com (DNS + TCP 443 + TLS)', 'https://example.com/'));
      const cfg = await readConfig();
      const target = apiTarget(cfg);
      if (target.base) {
        try {
          const payload = (target.viaProxy && target.token) ? { bot_token: target.token } : {};
          const res = await api.relay('POST', target.base + '/getMe',
            authHeaders(cfg, { 'Content-Type': 'application/json' }), JSON.stringify(payload));
          const line = 'DIAG getMe del bot: HTTP upstream=' + res.status + ' body=' + res.body.slice(0, 160);
          await appendLog(line);
          lines.push(line);
        } catch (e) {
          const line = 'DIAG getMe del bot FALLÓ: ' + (e && e.message ? e.message : String(e));
          await appendLog(line);
          lines.push(line);
        }
      }
      setStatus('Diagnóstico guardado en logs.txt');
      showDiagResult(lines.join('\n\n'));
    } finally {
      setBusy(false);
    }
  }

  async function runTestMessage() {
    if (busy) return;
    setBusy(true);
    showDiagResult('Enviando prueba…');
    try {
      const cfg = await readConfig();
      const target = apiTarget(cfg);
      const chatId = (cfg.chat_id || '').trim();
      if (!chatId || (!target.viaProxy && !target.token)) {
        setStatus('Configura el token (o la URL del wrapper) y el chat_id antes de probar.');
        showDiagResult('No se envió: falta token/wrapper o chat_id. Guarda los ajustes primero.');
        return;
      }
      const testText = '✅ Prueba de conexión desde CrossPoint Telegram Clippings — ' + new Date().toLocaleString();
      setStatus('Enviando mensaje de prueba…');
      await appendLog('Prueba manual: enviando mensaje de prueba…');
      const result = await sendMessage(cfg, target, chatId, testText);
      if (result.ok) {
        setStatus('Mensaje de prueba enviado.');
        showDiagResult('✅ Mensaje de prueba enviado correctamente a Telegram.');
        await appendLog('Prueba manual: mensaje de prueba OK.');
      } else {
        setStatus('Error en la prueba: ' + result.detail);
        showDiagResult('❌ Error enviando mensaje de prueba: ' + result.detail);
        await appendLog('Prueba manual FALLÓ: ' + result.detail);
      }
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      setStatus('Error: ' + msg + ' (ver logs.txt)');
      showDiagResult('❌ Excepción enviando prueba: ' + msg);
      await appendLog('Prueba manual EXCEPCIÓN: ' + msg);
    } finally {
      setBusy(false);
    }
  }

  async function readConfig() {
    const text = await readPluginText('config.json');
    if (!text) return {};
    try { return JSON.parse(text) || {}; } catch (e) { return {}; }
  }

  async function saveConfig(cfg) {
    await writePluginText('config.json', JSON.stringify(cfg, null, 2) + '\n');
  }

  async function readSent() {
    const text = await readPluginText('sent.json');
    if (!text) return new Set();
    try {
      const data = JSON.parse(text);
      return new Set(Array.isArray(data.hashes) ? data.hashes : []);
    } catch (e) {
      return new Set();
    }
  }

  async function saveSent(hashes) {
    const list = Array.from(hashes).slice(-MAX_SENT_HASHES);
    await writePluginText('sent.json', JSON.stringify({ hashes: list }, null, 2) + '\n');
  }

  function parseClippings(raw) {
    // ClippingsManager escribe formato Kindle: "\n==========\n" entre entradas.
    const chunks = raw.split(/\r?\n(?:==========|----------)\r?\n/);
    const out = [];
    for (const chunk of chunks) {
      const entry = chunk.replace(/^\r?\n+|\r?\n+$/g, '');
      if (!entry.trim()) continue;
      const lines = entry.split(/\r?\n/);
      const head = (lines[0] || '').trim();
      const location = (lines[1] || '').trim();
      const m = /^(.*?)\s+\(([^()]*)\)\s*$/.exec(head);
      const book = m ? m[1].trim() : head;
      const author = m ? m[2].trim() : '';
      let start = 2;
      while (start < lines.length && !lines[start].trim()) start++;
      const text = lines.slice(start).join('\n').trim();
      out.push({ book, author, location, text, raw: entry });
    }
    return out;
  }

  function formatMessage(c) {
    const header = c.book + (c.author ? ' (' + c.author + ')' : '');
    const loc = c.location ? '\n' + c.location : '';
    let msg = header + loc + '\n\n' + c.text;
    if (msg.length > MAX_MSG_CHARS) msg = msg.slice(0, MAX_MSG_CHARS - 1) + '…';
    return msg;
  }

  function checkTelegram(res, expect) {
    let data = null;
    try { data = JSON.parse(res.body); } catch (e) {}
    if (res.status === 200 && data && data.ok === true) {
      const r = data.result;
      const valid =
        expect === 'message'  ? (r && typeof r.message_id === 'number') :
        expect === 'document' ? (r && typeof r.message_id === 'number' && r.document) :
        expect === 'getMe'    ? (r && typeof r.id === 'number' && r.is_bot === true) :
        true;
      if (valid) return { ok: true, detail: '' };
      return { ok: false, detail: 'Respuesta inesperada de Telegram (ver logs.txt)' };
    }
    const detail = (data && data.description) ? data.description : ('HTTP ' + res.status);
    return { ok: false, detail: String(detail).slice(0, 200) };
  }

  function apiTarget(cfg) {
    const token = (cfg.bot_token || '').trim();
    const proxy = (cfg.proxy_url || '').trim().replace(/\/+$/, '');
    if (proxy) return { base: proxy, viaProxy: true, token };
    return { base: 'https://api.telegram.org/bot' + token, viaProxy: false, token };
  }

  function authHeaders(cfg, extra) {
    const headers = Object.assign({}, extra);
    const key = (cfg.proxy_key || '').trim();
    if (key) headers['x-proxy-key'] = key;
    return headers;
  }

  async function sendMessage(cfg, target, chatId, text) {
    const payload = { chat_id: chatId, text, disable_notification: true };
    if (target.viaProxy && target.token) payload.bot_token = target.token;
    const res = await api.relay('POST', target.base + '/sendMessage',
      authHeaders(cfg, { 'Content-Type': 'application/json' }), JSON.stringify(payload));
    return checkTelegram(res, 'message');
  }

  async function sendDocument(cfg, target, chatId, filename, content) {
    const boundary = '----cp' + Date.now().toString(16);
    const tokenPart = (target.viaProxy && target.token)
      ? '--' + boundary + '\r\n' +
        'Content-Disposition: form-data; name="bot_token"\r\n\r\n' + target.token + '\r\n'
      : '';
    const body =
      tokenPart +
      '--' + boundary + '\r\n' +
      'Content-Disposition: form-data; name="chat_id"\r\n\r\n' + chatId + '\r\n' +
      '--' + boundary + '\r\n' +
      'Content-Disposition: form-data; name="document"; filename="' + filename + '"\r\n' +
      'Content-Type: text/plain; charset=utf-8\r\n\r\n' + content + '\r\n' +
      '--' + boundary + '--\r\n';
    const res = await api.relay('POST', target.base + '/sendDocument',
      authHeaders(cfg, { 'Content-Type': 'multipart/form-data; boundary=' + boundary }), body);
    return checkTelegram(res);
  }

  let busy = false;
  function setBusy(value) {
    busy = value;
    newBtn.disabled = value;
    allBtn.disabled = value;
    saveBtn.disabled = value;
    diagBtn.disabled = value;
    testBtn.disabled = value;
  }

  async function runSend(sendAll) {
    if (busy) return;
    setBusy(true);
    const cfg = await readConfig();
    const target = apiTarget(cfg);
    const chatId = (cfg.chat_id || '').trim();
    if (!chatId || (!target.viaProxy && !target.token)) {
      setStatus('Configura el token (o la URL del wrapper) y el chat_id antes de enviar.');
      await appendLog('Envío cancelado: faltan token o chat_id.');
      setBusy(false);
      return;
    }
    proxyInput.value = (cfg.proxy_url || '').trim();
    tokenInput.value = target.token;
    keyInput.value = (cfg.proxy_key || '').trim();
    chatInput.value = chatId;

    try {
      await appendLog('Inicio envío (' + (sendAll ? 'todos' : 'nuevos') + ').');
      await logDeviceStatus();
      setStatus('Leyendo My Clippings.txt…');
      const res = await fetch('/download?path=' + encodeURIComponent('/My Clippings.txt'));
      if (!res.ok) throw new Error('No se pudo leer /My Clippings.txt (HTTP ' + res.status + ')');
      const raw = await res.text();
      const entries = parseClippings(raw);
      await appendLog('My Clippings.txt: ' + byteLength(raw) + ' bytes, ' + entries.length + ' clippings.');
      if (!entries.length) {
        setStatus('No hay clippings en My Clippings.txt.');
        await appendLog('Sin entradas para enviar.');
        setBusy(false);
        return;
      }

      const sent = sendAll ? new Set() : await readSent();
      const queue = [];
      for (let i = 0; i < entries.length; i++) {
        const hash = hashEntry(entries[i].raw);
        if (!sent.has(hash)) queue.push({ index: i + 1, entry: entries[i], hash });
      }
      await appendLog('Pendientes: ' + queue.length + ' de ' + entries.length + '.');
      if (!queue.length) {
        setStatus('No hay clippings pendientes.');
        setBusy(false);
        return;
      }

      let okCount = 0;
      let errors = 0;
      for (const item of queue) {
        setStatus('Enviando ' + okCount + ' de ' + queue.length + ' clippings…');
        try {
          const result = await sendMessage(cfg, target, chatId, formatMessage(item.entry));
          if (result.ok) {
            okCount++;
            sent.add(item.hash);
            await saveSent(sent);
            await appendLog('Clipping ' + item.index + '/' + entries.length + ' OK: ' +
              item.entry.book.slice(0, 60));
            setStatus('Enviando ' + okCount + ' de ' + queue.length + ' clippings…');
          } else {
            errors++;
            await appendLog('Clipping ' + item.index + '/' + entries.length + ' FALLÓ: ' + result.detail);
            setStatus('Error en clipping ' + item.index + ': ' + result.detail + ' (ver logs.txt)');
          }
        } catch (e) {
          errors++;
          await appendLog('Clipping ' + item.index + '/' + entries.length + ' EXCEPCIÓN: ' +
            (e && e.message ? e.message : String(e)));
          setStatus('Error de red en clipping ' + item.index + ' (ver logs.txt)');
        }
        await sleep(MESSAGE_DELAY_MS);
      }

      let summary = okCount + ' de ' + queue.length + ' clippings enviados';
      if (errors) summary += ', ' + errors + ' con error';

      if (attachCheck.checked && okCount > 0) {
        const bytes = byteLength(raw);
        if (bytes > MAX_TXT_UPLOAD_BYTES) {
          await appendLog('Archivo no adjuntado: ' + bytes + ' bytes > ' + MAX_TXT_UPLOAD_BYTES + ' bytes.');
          summary += ' · My Clippings.txt supera 32 KB, no adjuntado';
        } else {
          setStatus('Enviando My Clippings.txt…');
          await appendLog('Enviando My Clippings.txt (' + bytes + ' bytes)…');
          try {
            const docResult = await sendDocument(cfg, target, chatId, 'My Clippings.txt', raw);
            if (docResult.ok) {
              await appendLog('My Clippings.txt OK.');
              summary += ' · archivo enviado';
            } else {
              await appendLog('My Clippings.txt FALLÓ: ' + docResult.detail);
              summary += ' · error al enviar archivo: ' + docResult.detail;
            }
          } catch (e) {
            await appendLog('My Clippings.txt EXCEPCIÓN: ' + (e && e.message ? e.message : String(e)));
            summary += ' · error de red al enviar archivo';
          }
        }
      }
      setStatus(summary);
      await appendLog('Fin: ' + summary + '.');

      // Si quedó algo nuevo enviado, refresca la vista de lista también.
      if (okCount > 0) loadRecentClippings();
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      setStatus('Error: ' + msg + ' (ver logs.txt)');
      await appendLog('ERROR GENERAL: ' + msg);
    } finally {
      setBusy(false);
    }
  }

  diagBtn.addEventListener('click', () => runDiagnostics());
  testBtn.addEventListener('click', () => runTestMessage());
  newBtn.addEventListener('click', () => runSend(false));
  allBtn.addEventListener('click', () => runSend(true));

  saveBtn.addEventListener('click', async () => {
    setBusy(true);
    try {
      await saveConfig({
        proxy_url: proxyInput.value.trim().replace(/\/+$/, ''),
        bot_token: tokenInput.value.trim(),
        proxy_key: keyInput.value.trim(),
        chat_id: chatInput.value.trim(),
        attach_txt: attachCheck.checked
      });
      setStatus('Ajustes guardados en config.json.');
      await appendLog('Ajustes guardados (token no registrado).');
    } catch (e) {
      setStatus('No se pudo guardar: ' + (e && e.message ? e.message : String(e)));
      await appendLog('Error guardando config.json: ' + (e && e.message ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  });

  clearLogsBtn.addEventListener('click', async () => {
    try {
      // /api/plugin-fs rechaza cuerpos vacíos: dejamos una línea de aviso.
      await writePluginText('logs.txt', '[' + new Date().toISOString() + '] logs.txt borrado\n');
      setStatus('logs.txt borrado.');
    } catch (e) {
      setStatus('No se pudo borrar logs.txt: ' + (e && e.message ? e.message : String(e)));
    }
  });

  // Carga inicial de config.json sin romper el render si falla.
  (async () => {
    try {
      const cfg = await readConfig();
      if (cfg.proxy_url) proxyInput.value = cfg.proxy_url;
      if (cfg.bot_token) tokenInput.value = cfg.bot_token;
      if (cfg.proxy_key) keyInput.value = cfg.proxy_key;
      if (cfg.chat_id) chatInput.value = maskChatId(cfg.chat_id);
      if (typeof cfg.attach_txt === 'boolean') attachCheck.checked = cfg.attach_txt;
      await appendLog('Plugin cargado.');
    } catch (e) {
      await appendLog('Error cargando config.json: ' + (e && e.message ? e.message : String(e)));
    }
  })();

  attachCheck.addEventListener('change', async () => {
    try {
      const cfg = await readConfig();
      cfg.attach_txt = attachCheck.checked;
      await saveConfig(cfg);
    } catch (e) {
      await appendLog('Error guardando preferencia de archivo: ' + (e && e.message ? e.message : String(e)));
    }
  });

  // Iniciar en la vista de Lista y cargarla.
  setActiveTab('list');
  loadRecentClippings();
});