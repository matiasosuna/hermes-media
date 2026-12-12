// Se inyecta en cada pestaña antes que la página (evaluateOnNewDocument). A diferencia de inyectar.cjs, NO reemplaza la cámara
// ni el micrófono: usan los falsos de Chrome (--use-fake-device-for-media-stream: video con movimiento y un pitido periódico).
// Solo mira lo que llega: guarda las pistas remotas (para medir si el audio suena) y las conexiones (getStats).
// RELOJ_MS: corre el reloj de la página de /events/ (para ver «Join the room» 10 min antes sin esperar).
function medir(RELOJ_MS) {
  if (RELOJ_MS && location.pathname.startsWith('/events')) { const N = Date.now.bind(Date); Date.now = () => N() + RELOJ_MS; }
  document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}'; document.head.appendChild(st); });
  window.__remotos = []; window.__pcs = [];
  const Orig = window.RTCPeerConnection;
  if (Orig) {
    const PC = function (...a) { const pc = new Orig(...a); window.__pcs.push(pc); pc.addEventListener('track', (e) => window.__remotos.push(e.track)); return pc; };
    PC.prototype = Orig.prototype; Object.setPrototypeOf(PC, Orig); window.RTCPeerConnection = PC;
  }
  // pico de amplitud (0–1) de cada audio remoto vivo durante ms
  window.__nivelAudio = async (ms = 4000) => {
    const AC = new AudioContext(); try { await AC.resume(); } catch (e) {}
    const vivos = window.__remotos.filter((t) => t.kind === 'audio' && t.readyState === 'live');
    const an = vivos.map((t) => { const s = AC.createMediaStreamSource(new MediaStream([t])), a = AC.createAnalyser(); a.fftSize = 2048; s.connect(a); return { a, buf: new Float32Array(2048), max: 0 }; });
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      for (const x of an) { x.a.getFloatTimeDomainData(x.buf); for (const v of x.buf) if (Math.abs(v) > x.max) x.max = Math.abs(v); }
      await new Promise((r) => setTimeout(r, 30));
    }
    AC.close().catch(() => {});
    return { pistas: vivos.length, picos: an.map((x) => +x.max.toFixed(4)) };
  };
  // lo que dice WebRTC de lo que llega (acumulado)
  window.__rtp = async () => {
    const o = { audio: [], video: [] };
    for (const pc of window.__pcs) {
      if (pc.connectionState === 'closed') continue;
      (await pc.getStats()).forEach((x) => {
        if (x.type !== 'inbound-rtp') return;
        if (x.kind === 'audio') o.audio.push({ paquetes: x.packetsReceived || 0, energia: +(x.totalAudioEnergy || 0).toFixed(5), nivel: x.audioLevel ?? null });
        else o.video.push({ cuadros: x.framesDecoded || 0, ancho: x.frameWidth || 0, alto: x.frameHeight || 0 });
      });
    }
    return o;
  };
  window.__err = [];
  const f0 = window.fetch;
  window.fetch = async (u, o) => {
    const r = await f0(u, o);
    try { const url = String(u?.url || u); if (/\/api\/(sala|grabaciones)/.test(url) && !r.ok && !url.includes('/stats')) window.__err.push([Date.now(), url.replace(location.origin, ''), r.status]); } catch (e) {}
    return r;
  };
}
module.exports = { medir };
