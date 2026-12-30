// Lo scorrimento della home: ogni scena riceve --p, da 0 (entra dal basso) a 1 (al suo posto).
// Il resto è CSS, in index.astro. Senza JavaScript o con "riduci movimento" è una pagina normale.
const clamp = (v: number) => Math.min(1, Math.max(0, v));

for (const card of document.querySelectorAll<HTMLElement>('[data-card]')) { // una luce che segue il mouse
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--x', `${e.clientX - r.left}px`);
    card.style.setProperty('--y', `${e.clientY - r.top}px`);
  });
}

const root = document.documentElement;

// Le anteprime dei progetti: l'immagine cresce dalla scheda fino a riempire la finestra
for (const card of document.querySelectorAll<HTMLAnchorElement>('[data-show]')) {
  const box = document.getElementById(`show-${card.dataset.show}`) as HTMLDialogElement;
  const [small, large] = [card.querySelector('img')!, box.querySelector('img')!];
  const move = (from: HTMLElement, to: HTMLElement, change: () => void) => {
    if (!document.startViewTransition || !root.classList.contains('motion')) return change();
    from.style.viewTransitionName = 'preview';
    document.startViewTransition(() => { from.style.viewTransitionName = ''; to.style.viewTransitionName = 'preview'; change(); })
      .finished.finally(() => { to.style.viewTransitionName = ''; });
  };
  const shut = () => { if (box.open) move(large, small, () => box.close()); };
  card.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // chi vuole una scheda nuova la ottiene
    e.preventDefault();
    large.loading = 'eager';
    large.decode().catch(() => {}).then(() => { if (!box.open) move(small, large, () => box.showModal()); });
  });
  box.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });
  box.addEventListener('click', (e) => { if (e.target === box || (e.target as HTMLElement).closest('[data-close]')) shut(); });
}

if (root.classList.contains('motion')) {
  const $ = (id: string) => document.getElementById(id)!;
  const [stage, scene, line, text] = [$('open'), $('scene'), $('line'), $('words')];
  const words = [...text.querySelectorAll<HTMLElement>('[data-word]')];
  const scenes = [...document.querySelectorAll<HTMLElement>('[data-scene]')];
  // L'alba parte quando le piramidi sono pronte: senza, il nome si vedrebbe attraverso il terreno
  const front = $('front') as HTMLImageElement;
  Promise.race([Promise.all([front.decode(), document.fonts.ready]), new Promise((r) => setTimeout(r, 4000))])
    .catch(() => {}).then(() => root.classList.add('go'));

  let [y, last, drawn, mx, px] = [scrollY, 0, '', 0, 0];
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') mx = (e.clientX / innerWidth) * 2 - 1; });
  requestAnimationFrame(function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
    last = now;
    // Si insegue lo scorrimento con un filo di ritardo: è ciò che rende morbido il movimento
    y += (scrollY - y) * (1 - Math.exp(-dt * 9));
    if (Math.abs(scrollY - y) < 0.1) y = scrollY;
    px += (mx - px) * (1 - Math.exp(-dt * 3));
    const h = innerHeight;
    const key = `${y.toFixed(1)} ${h} ${innerWidth} ${document.body.offsetHeight} ${y < h * 2 ? px.toFixed(3) : ''}`;
    if (key === drawn) return; // pagina ferma: niente da fare
    drawn = key;
    const lag = y - scrollY;
    // Prima si misura tutto, poi si scrive: così il browser calcola la pagina una volta sola
    const tops = scenes.map((el) => el.getBoundingClientRect().top - lag);
    const rail = line.getBoundingClientRect();
    const box = text.getBoundingClientRect();
    const room = stage.offsetHeight - h;
    if (y < h * 2) {
      scene.style.setProperty('--q', clamp(y / room).toFixed(4));
      scene.style.setProperty('--mx', px.toFixed(3));
    }
    scenes.forEach((el, i) => {
      if (tops[i] > h * 1.4 || tops[i] < -h * 2) return;
      el.style.setProperty('--p', (1 - (1 - clamp((h - tops[i]) / (h * Number(el.dataset.scene)))) ** 2.4).toFixed(4));
    });
    if (box.top < h && box.bottom > 0) { // il testo si accende parola per parola
      const read = clamp((h * 0.82 - box.top + lag) / (box.height + h * 0.22)) * (words.length + 4);
      words.forEach((el, i) => el.style.setProperty('--o', (0.14 + 0.86 * clamp((read - i) / 4)).toFixed(3)));
    }
    line.style.setProperty('--t', clamp((h * 0.62 - rail.top + lag) / rail.height).toFixed(4));
  });
}
