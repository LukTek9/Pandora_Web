// Erreurs lisibles : panneau unique pour le chargement bloqué, les nuanceurs refusés, la perte du périphérique.
const $ = (s) => document.querySelector(s), log = new Map(); let context = navigator.userAgent;
const text = () => [context, location.search, ...[...log].map(([m, n]) => (n > 1 ? `(${n} fois) ` : '') + m)].join('\n\n');

export function report(title, detail) {
  if (detail) { if (log.has(detail) || log.size < 60) log.set(detail, (log.get(detail) ?? 0) + 1); }
  const d = $('#err'); $('#err pre').textContent = [...log.keys()].join('\n\n').slice(0, 20000); if (d.open) return;
  $('#err h2').textContent = title; document.exitPointerLock?.(); d.showModal();
}
const closeReport = () => $('#err').close();

$('#err .copy').onclick = async (e) => {
  try { await navigator.clipboard.writeText(text()); e.target.textContent = 'Copié'; } catch { const p = $('#err pre'); p.textContent = text(); getSelection().selectAllChildren(p); e.target.textContent = 'Sélectionné : Ctrl+C'; }
};
$('#err .reload').onclick = () => location.reload();
$('#err .go').onclick = closeReport;

// Avant tout chargement : une carte graphique réelle est indispensable
export async function checkGPU() {
  if (!navigator.gpu) throw new Error('WebGPU est nécessaire : Chrome, Edge ou Firefox récent, sur http://localhost.');
  const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), i = a?.info ?? {}, name = [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' '); context += `\nCarte : ${name || 'inconnue'}`;
  if (!a || i.isFallbackAdapter || a.isFallbackAdapter || /swiftshader|llvmpipe|basic render/i.test(name)) throw new Error('Accélération graphique désactivée : activez-la dans les réglages du navigateur (Chrome : chrome://settings/system), puis relancez-le.');
}

// rewrite : réécriture du WGSL avant compilation
export function watchDevice(dev, rewrite) {
  const make = dev.createShaderModule.bind(dev);
  dev.createShaderModule = (d) => {
    const code = rewrite(d.code), m = make({ ...d, code });
    m.getCompilationInfo().then(({ messages }) => { for (const e of messages) if (e.type === 'error') report('Le navigateur refuse un programme graphique', `Nuanceur « ${d.label ?? ''} », ligne ${e.lineNum} : ${e.message}\n${(code.split('\n')[e.lineNum - 1] ?? '').slice(0, 400)}`); }, () => {});
    return m;
  };
  dev.addEventListener('uncapturederror', (e) => report('Erreur de la carte graphique', e.error.message.slice(0, 1500)));
  dev.lost.then((i) => { if (i.reason !== 'destroyed') report('La carte graphique a cessé de répondre', `Périphérique perdu : ${i.message || i.reason}`); });
}

// Chargement : étape immobile depuis 30 s. On compte les battements, pas l'horloge : un calcul long ne déclenche rien.
export function watchLoad(state) {
  let last = '', n = 0, shown = ''; const over = () => { if (!shown) return; log.delete(shown); shown = ''; closeReport(); };
  const t = setInterval(() => { const s = state(); if (s !== last) { last = s; n = 0; over(); } else if (++n === 30) { shown = `Étape immobile depuis 30 s : ${s}`; report('Le chargement n’avance plus', shown); } }, 1000);
  return () => { clearInterval(t); over(); };
}
