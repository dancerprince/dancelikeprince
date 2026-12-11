import { studioAudio } from './studio-audio.js';

const hero = document.querySelector('[data-hang]');
const strip = hero.querySelector('[data-strip]');
const tiles = [...strip.querySelectorAll('[data-tile]')];
// [photo, name, client line], rendered from the archive at build time.
const projects = tiles.map(({ dataset }) => [dataset.photo, dataset.name, dataset.line]);
const audio = studioAudio(hero.querySelector('[data-sound]'));
const loader = hero.querySelector('[data-loader]');
const curtain = hero.querySelector('[data-curtain]');
const cursor = hero.querySelector('[data-cursor]');
const word = hero.querySelector('[data-word] span');
const studio = hero.querySelector('[data-studio]');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(hover: hover) and (pointer: fine)');
const embed = new URLSearchParams(location.search).has('embed');
const mod = (n, m) => (n % m + m) % m;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const mix = (a, b, f) => a + (b - a) * f;
const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const captionBits = tiles.map((t) => [...t.querySelectorAll('.hang-caption > *')]);
const frames = tiles.map((t) => t.querySelector('.hang-frame'));
const videos = frames.map((f) => f.querySelector('video'));
const scripts = new WeakMap();

function scramble(el, text) {
  cancelAnimationFrame(scripts.get(el));
  if (reduce.matches) { el.textContent = text; return; }
  const chars = Array.from(text);
  let start;
  const tick = (now) => {
    start ??= now;
    const progress = (now - start) / 450;
    if (progress >= 1 || reduce.matches) { el.textContent = text; return; }
    const done = Math.floor(progress * chars.length);
    el.textContent = chars.map((ch, i) => i < done || !/[\p{L}\p{N}]/u.test(ch) ? ch : glyphs[Math.random() * glyphs.length | 0]).join('');
    scripts.set(el, requestAnimationFrame(tick));
  };
  scripts.set(el, requestAnimationFrame(tick));
}

let offset = 0, velocity = 0, target = 0, width = 0, viewport = 0, low = 40, high = 62, drop = 6;
let last = 0, frame = 0, hover = -1, active = -1, focus = -1;
let pointer = null, drag = null, suppress = false, ready = embed, playingIntro = false;
let visible = true, sizing = true;
const heights = tiles.map(() => 0);
const positions = tiles.map(() => 0);

function measure() {
  if (!tiles.length) return;
  const old = width;
  const style = getComputedStyle(strip);
  width = tiles[0].getBoundingClientRect().width;
  viewport = strip.clientWidth;
  low = Number(style.getPropertyValue('--tile-low')); high = Number(style.getPropertyValue('--tile-high'));
  drop = Number(style.getPropertyValue('--tile-hover'));
  if (old && width !== old) { offset *= width / old; target *= width / old; }
  sizing = true;
  wake();
}
function effectSteps(before, after) {
  if (!width || Math.floor(before / width) === Math.floor(after / width)) return;
  audio.play('step', Math.floor(after / width));
}
function tileAt() {
  if (!pointer || !fine.matches || drag?.moving || !ready || playingIntro) return -1;
  const bounds = strip.getBoundingClientRect();
  const x = pointer.x - bounds.left, y = pointer.y - bounds.top;
  if (x < 0 || x >= viewport || y < 0) return -1;
  const stripHeight = strip.clientHeight;
  const unit = stripHeight / (innerWidth <= 760 ? 57 : 71);
  return positions.findIndex((left, i) => x >= left && x < left + width && y <= heights[i] * unit);
}
function updateActive() {
  const next = hover >= 0 ? hover : focus;
  if (next === active) return;
  if (active >= 0) {
    tiles[active].classList.remove('is-hover');
    videos[active]?.pause();
  }
  active = next;
  if (next < 0) return;
  tiles[next].classList.add('is-hover');
  const [, name, line] = projects[next];
  scramble(captionBits[next][0], name);
  scramble(captionBits[next][1], line);
  audio.play('hover');
  if (!reduce.matches) {
    audio.play('scramble');
    videos[next]?.play().catch(() => {});
  }
}
function tick(now) {
  frame = 0;
  if (!width || !visible || document.hidden) return;
  const dt = last ? clamp((now - last) / 1000, 0, .032) : 0;
  last = now;
  const before = offset;
  if (!drag && !playingIntro && ready) {
    if (target) {
      const move = reduce.matches ? target : target * (1 - Math.exp(-dt * 13));
      offset += move;
      target -= move;
      if (Math.abs(target) < .75) { offset += target; target = 0; }
    } else if (!reduce.matches) {
      offset += velocity * dt;
      velocity *= Math.exp(-dt * 5);
      if (Math.abs(velocity) < 4) velocity = 0;
      if (focus < 0) offset += (hover < 0 ? 34 : 3) * dt;
    }
  }
  if (ready && !playingIntro) effectSteps(before, offset);
  // Keep a tile immediately off the left edge, then recycle it on the right.
  const span = width * tiles.length;
  for (let i = 0; i < tiles.length; i++) positions[i] = mod(i * width - offset + width, span) - width;
  if (sizing) positions.forEach((left, i) => { heights[i] = mix(low, high, clamp((left + width / 2) / viewport, 0, 1)); });
  hover = tileAt();
  updateActive();
  cursor.classList.toggle('is-drag', hover >= 0 || Boolean(drag?.moving));
  for (let i = 0; i < tiles.length; i++) {
    const left = positions[i];
    const progress = clamp((left + width / 2) / viewport, 0, 1);
    const height = mix(low, high, progress) + (i === active ? drop : 0);
    heights[i] = reduce.matches || sizing ? height : mix(heights[i], height, 1 - Math.exp(-dt * 15));
    const tile = tiles[i];
    tile.style.setProperty('--x', `${left.toFixed(2)}px`);
    tile.style.setProperty('--height', `${heights[i].toFixed(2)}svh`);
    tile.style.setProperty('--parallax', `${(progress - .5) * 5}px`);
    tile.style.setProperty('--zoom', i === active ? '1.07' : '1.025');
  }
  sizing = false;
  // Reduced motion stays idle between input events.
  if (!reduce.matches && ready && !playingIntro || target || drag) wake();
  else last = 0;
}
function wake() { if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick); }
function nudge(direction) {
  if (!ready || playingIntro || !width) return;
  velocity = 0; target = direction * width; wake();
}
function relocate(event) {
  if (!fine.matches || event.pointerType !== 'mouse' || !ready || playingIntro) return;
  pointer = { x: event.clientX, y: event.clientY };
  cursor.style.transform = `translate3d(${pointer.x}px,${pointer.y}px,0)`;
  cursor.hidden = false;
  hero.classList.add('cursor-on');
  wake();
}
function hideCursor() {
  pointer = null; cursor.hidden = true; hero.classList.remove('cursor-on'); wake();
}
hero.addEventListener('pointermove', relocate);
hero.addEventListener('pointerleave', hideCursor);
hero.addEventListener('click', (event) => {
  if (event.target.closest('a, summary')) audio.play('click');
});
hero.querySelector('.hang-menu nav').addEventListener('click', (event) => {
  if (event.target.closest('a')) hero.querySelector('.hang-menu').open = false;
});
if (tiles.length) {
  hero.classList.add('hang-ready');
  new ResizeObserver(measure).observe(strip);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
    if (visible) wake();
    else { hover = -1; focus = -1; updateActive(); hideCursor(); }
  }).observe(strip);
  document.addEventListener('visibilitychange', () => { last = 0; if (!document.hidden) wake(); else videos[active]?.pause(); });
  reduce.addEventListener('change', () => { velocity = 0; if (reduce.matches) videos[active]?.pause(); wake(); });
  strip.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault(); nudge(event.key === 'ArrowRight' ? 1 : -1);
    if (focus >= 0) tiles[(focus + (event.key === 'ArrowRight' ? 1 : tiles.length - 1)) % tiles.length].focus({ preventScroll: true });
  });
  strip.addEventListener('focusin', (event) => {
    focus = event.target.matches(':focus-visible') ? tiles.indexOf(event.target.closest('[data-tile]')) : -1;
    if (focus >= 0) {
      const left = positions[focus];
      if (left < 0 || left + width > viewport) {
        let move = left;
        const span = width * tiles.length;
        if (move > span / 2) move -= span;
        offset += move; velocity = 0; target = 0;
      }
    }
    wake();
  });
  strip.addEventListener('focusout', (event) => { if (!strip.contains(event.relatedTarget)) { focus = -1; wake(); } });
  strip.addEventListener('wheel', (event) => {
    // An explicitly focused strip accepts a vertical wheel too; otherwise it scrolls the page.
    const vertical = Math.abs(event.deltaY) > Math.abs(event.deltaX);
    if (!width || !ready || playingIntro || event.ctrlKey || (vertical && !event.shiftKey && !strip.matches(':focus-visible'))) return;
    event.preventDefault(); velocity = 0; target = 0;
    const before = offset;
    offset += (event.deltaX || event.deltaY) * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? viewport : 1);
    effectSteps(before, offset); wake();
  }, { passive: false });
  strip.addEventListener('dragstart', (event) => event.preventDefault());
  strip.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary || !ready || playingIntro) return;
    suppress = false; target = 0; velocity = 0;
    drag = { id: event.pointerId, start: event.clientX, y: event.clientY, x: event.clientX, time: event.timeStamp, moving: false };
  });
  window.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id) return;
    if (!drag.moving) {
      if (Math.abs(event.clientX - drag.start) < 7 || Math.abs(event.clientY - drag.y) > Math.abs(event.clientX - drag.start)) return;
      drag.moving = true;
      strip.setPointerCapture(event.pointerId);
    }
    const move = drag.x - event.clientX, before = offset;
    offset += move;
    velocity = clamp(move * 1000 / Math.max(12, event.timeStamp - drag.time), -2100, 2100);
    drag.x = event.clientX; drag.time = event.timeStamp;
    effectSteps(before, offset); wake();
  });
  function release(event) {
    if (event.pointerId !== drag?.id) return;
    suppress = drag.moving;
    if (reduce.matches || event.type === 'pointercancel' || event.timeStamp - drag.time > 85) velocity = 0;
    drag = null; wake();
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  strip.addEventListener('click', (event) => {
    if (suppress && event.detail) { event.preventDefault(); event.stopPropagation(); suppress = false; }
  }, true);
  measure();
}

async function intro() {
  if (playingIntro || embed) return;
  ready = true;
  if (loader.open) loader.close();
  if (reduce.matches) { wake(); return; }
  playingIntro = true; hideCursor();
  const animate = (el, keyframes, duration, delay = 0) => el.animate(keyframes, { duration, delay, easing: 'cubic-bezier(.22,.72,.26,1)', fill: 'both' });
  let cover;
  try {
    curtain.hidden = false;
    audio.play('curtain');
    scramble(curtain.firstElementChild, 'Prasanth Prince');
    const rise = animate(curtain, [{ transform: 'translateY(115%)' }, { transform: 'translateY(0)' }], 510);
    await rise.finished;
    rise.cancel();
    audio.play('scramble');
    cover = animate(curtain, [{ transform: 'translateY(0)' }, { transform: 'translateY(-110%)' }], 620);
    const arrivals = frames.map((el, i) => animate(el, [{ transform: 'translate(55px,-92%)', opacity: .3 }, { transform: 'translate(0,0)', opacity: 1 }], 530, 240 + i * 40));
    scramble(word, 'Prasanth\nPrince'); scramble(studio, 'Prasanth Prince Diaries');
    await Promise.allSettled([cover.finished, ...arrivals.map((a) => a.finished)]);
    arrivals.forEach((a) => a.cancel());
  } finally {
    curtain.hidden = true; cover?.cancel(); playingIntro = false; wake();
  }
}

window.slider = { next: () => nudge(1), prev: () => nudge(-1), intro };
if (!embed) {
  loader.showModal();
  const counter = loader.querySelector('[data-counter]');
  const buttons = loader.querySelector('[data-enter]');
  let loaded = 0;
  const loadPhoto = (url) => new Promise((resolve) => {
    const image = new Image();
    const timer = setTimeout(resolve, 4500);
    const done = () => { clearTimeout(timer); resolve(); };
    image.onload = image.onerror = done; image.src = url;
  });
  const urls = [...new Set(tiles.map((tile, i) => videos[i] ? videos[i].getAttribute('poster') : tile.dataset.photo).filter(Boolean))];
  Promise.all(urls.map(async (url) => {
    await loadPhoto(url);
    counter.value = String(Math.round(++loaded / urls.length * 100)).padStart(3, '0');
  })).then(() => {
    counter.value = '100'; buttons.hidden = false; buttons.querySelector('button').focus();
  });
  buttons.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-choice]');
    if (!choice) return;
    audio.set(choice.dataset.choice === 'on'); audio.play('click');
    void intro();
  });
  loader.addEventListener('cancel', (event) => {
    event.preventDefault(); audio.set(false); void intro();
  });
}
wake();
