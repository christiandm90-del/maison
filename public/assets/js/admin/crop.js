// Ritaglio di un'immagine: trascina il riquadro o i suoi angoli; si può bloccare la proporzione.
import { html, mount, icon, $ } from '../core/util.js';

const RATIOS = [['Libero', 0], ['1:1', 1], ['4:5', 4 / 5], ['3:4', 3 / 4], ['2:3', 2 / 3], ['16:9', 16 / 9]];

/** Apre il ritaglio e restituisce {x,y,w,h} normalizzati (0..1), oppure null se si annulla. */
export function cropImage(img, start = { x: 0, y: 0, w: 1, h: 1 }) {
  return new Promise(resolve => {
    const modal = $('#modal');
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const scale = Math.min(1, 620 / iw, 440 / ih);
    const W = Math.round(iw * scale), H = Math.round(ih * scale);
    let c = { ...start }, ratio = 0, drag = null;
    mount(modal, html`
      <button class="icon-btn modal-x" data-c="cancel" aria-label="Chiudi">${icon('close')}</button>
      <h2>Ritaglia l'immagine</h2>
      <div class="chips">${RATIOS.map(([l, r]) => html`<button class="chip" data-ratio="${r}" aria-pressed="${r === 0}">${l}</button>`)}</div>
      <div class="cropbox"><canvas id="crop" width="${W}" height="${H}" style="width:${W}px;max-width:100%;touch-action:none"></canvas></div>
      <p class="muted" id="cropInfo"></p>
      <div class="modal-foot"><button class="btn btn-ghost left" data-c="reset">Rimuovi ritaglio</button><button class="btn btn-ghost" data-c="cancel">Annulla</button><button class="btn" data-c="ok">Applica</button></div>`);
    const cv = $('#crop', modal), g = cv.getContext('2d');
    const px = () => ({ x: c.x * W, y: c.y * H, w: c.w * W, h: c.h * H });
    function draw() {
      g.clearRect(0, 0, W, H);
      // scacchiera per vedere le trasparenze
      for (let y = 0; y < H; y += 12) for (let x = 0; x < W; x += 12) { g.fillStyle = (x + y) / 12 % 2 ? '#ddd' : '#fff'; g.fillRect(x, y, 12, 12); }
      g.drawImage(img, 0, 0, W, H);
      const r = px();
      g.fillStyle = 'rgba(0,0,0,.55)';
      g.fillRect(0, 0, W, r.y); g.fillRect(0, r.y + r.h, W, H - r.y - r.h); g.fillRect(0, r.y, r.x, r.h); g.fillRect(r.x + r.w, r.y, W - r.x - r.w, r.h);
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(r.x, r.y, r.w, r.h);
      g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,.5)';
      for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(r.x + r.w * i / 3, r.y); g.lineTo(r.x + r.w * i / 3, r.y + r.h); g.moveTo(r.x, r.y + r.h * i / 3); g.lineTo(r.x + r.w, r.y + r.h * i / 3); g.stroke(); }
      g.fillStyle = '#fff';
      for (const [hx, hy] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]) g.fillRect(hx - 6, hy - 6, 12, 12);
      $('#cropInfo', modal).textContent = `Risultato: ${Math.round(c.w * iw)} × ${Math.round(c.h * ih)} px`;
    }
    const clamp = () => {
      c.w = Math.max(.03, Math.min(1, c.w)); c.h = Math.max(.03, Math.min(1, c.h));
      c.x = Math.max(0, Math.min(1 - c.w, c.x)); c.y = Math.max(0, Math.min(1 - c.h, c.y));
    };
    function applyRatio() {
      if (!ratio) return;
      const target = ratio * ih / iw; // rapporto w/h espresso in unità normalizzate
      let w = c.w, h = w / (ratio * ih / iw) ; // h normalizzata
      h = w * iw / (ratio * ih) ;
      if (h > 1) { h = 1; w = h * ratio * ih / iw; }
      c.x += (c.w - w) / 2; c.y += (c.h - h) / 2; c.w = w; c.h = h; clamp(); void target;
    }
    const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    cv.onpointerdown = e => {
      const [x, y] = pos(e); const r = { x: c.x, y: c.y, w: c.w, h: c.h };
      const near = (a, b) => Math.abs(a - b) < 16 / W;
      const left = near(x, r.x), right = near(x, r.x + r.w), top = near(y, r.y), bottom = near(y, r.y + r.h);
      if ((left || right) && (top || bottom)) drag = { mode: 'corner', ax: left ? r.x + r.w : r.x, ay: top ? r.y + r.h : r.y };
      else if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) drag = { mode: 'move', dx: x - r.x, dy: y - r.y };
      else drag = { mode: 'new', sx: x, sy: y };
      cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = e => {
      if (!drag) return;
      let [x, y] = pos(e); x = Math.max(0, Math.min(1, x)); y = Math.max(0, Math.min(1, y));
      if (drag.mode === 'move') { c.x = x - drag.dx; c.y = y - drag.dy; clamp(); }
      else {
        const ax = drag.mode === 'new' ? drag.sx : drag.ax, ay = drag.mode === 'new' ? drag.sy : drag.ay;
        let w = Math.abs(x - ax), h = Math.abs(y - ay);
        if (ratio) h = w * iw / (ratio * ih);
        c = { x: Math.min(ax, x < ax ? x : ax), y: Math.min(ay, y < ay ? ay - h : ay), w, h };
        if (x < ax) c.x = ax - w;
        if (c.y + c.h > 1) { c.h = 1 - c.y; if (ratio) c.w = c.h * ratio * ih / iw; }
        clamp();
      }
      draw();
    };
    cv.onpointerup = cv.onpointercancel = () => { drag = null; };
    const finish = value => { modal.onclick = null; modal.onclose = null; modal.close(); resolve(value); };
    modal.onclick = e => {
      const rt = e.target.closest('[data-ratio]');
      if (rt) { ratio = +rt.dataset.ratio; modal.querySelectorAll('[data-ratio]').forEach(b => b.setAttribute('aria-pressed', b === rt)); applyRatio(); draw(); return; }
      const a = e.target.closest('[data-c]')?.dataset.c;
      if (a === 'ok') finish({ ...c });
      else if (a === 'reset') finish({ x: 0, y: 0, w: 1, h: 1 });
      else if (a === 'cancel') finish(null);
    };
    modal.onclose = () => resolve(null);
    draw();
    if (!modal.open) modal.showModal();
  });
}
