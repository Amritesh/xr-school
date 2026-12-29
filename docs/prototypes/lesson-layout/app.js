// Layout prototype. The scene is a set of pictures taken from the real chapters, so nothing here is lesson code.
{
const $ = id => document.getElementById(id);
const PHASES = ['Question', 'Try', 'Compare', 'Why', 'Use it'];
const tick = '<svg viewBox="0 0 14 14" role="img" aria-label="done"><path d="M2 7.5 5.6 11 12 3.4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const cross = '<svg viewBox="0 0 14 14" role="img" aria-label="not right"><path d="m3 3 8 8m0-8-8 8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const KEY = {
  arrow: ['<path d="M11 1v12M5.5 8.5 11 15l5.5-6.5" fill="none" stroke="#ffc300" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>', 'Do this next'],
  ring: ['<ellipse cx="11" cy="10" rx="9" ry="6" fill="none" stroke="#7a2cff" stroke-width="3"/>', 'You can use this'],
  light: ['<path d="M1 10h20" stroke="#ffc300" stroke-width="6"/><path d="M1 10h20" stroke="#fff4d6" stroke-width="2.5"/>', 'Light ray'],
  charge: ['<path d="M1 10h20" stroke="#ffc300" stroke-width="4" stroke-dasharray="4 4"/>', 'Moving charge'],
};
// span and far = the part of the close or pulled-back picture that must stay clear: [left, right, top, bottom] as shares of its size.
const LESSONS = {
  light: {
    name: 'Light and Mirrors', span: [.205, .715, .13, .8], far: [.288, .648, .372, .64], ask: 'How does light travel, and what makes a shadow?', key: ['arrow', 'light'],
    stops: ['Light and shadow', 'The lake', 'The bend in the road', 'The ambulance', 'The solar cooker', 'The dewdrop', 'The rainbow', 'The mission'],
    notes: ['Clear sheet', 'Leaf', 'Umbrella'],
    steps: [
      { phase: 0, kind: 'choice', img: 'question', turn: 'Make a guess', say: 'A sunbeam comes through the leaves. Which one will make the darkest shadow?', pop: 'Which one makes the darkest shadow?',
        options: [['The clear sheet', 'You guessed the clear sheet. Now test all three.'], ['The big leaf', 'You guessed the leaf. Now test all three.'], ['The umbrella', 'You guessed the umbrella. Now test all three.']] },
      { phase: 1, kind: 'do', img: 'try', turn: 'Hold it in the sunbeam', say: 'Pick up each one and hold it in the sunbeam. Watch the bright patch on the board.', pop: 'Hold each one in the sunbeam',
        tools: [['Clear sheet', 'clear', 'Nearly all the light passes. There is almost no shadow.', 'Almost none'], ['Leaf', 'leaf', 'A little light passes. The shadow is dim and green.', 'Dim and green'], ['Umbrella', 'umbrella', 'No light passes. The shadow is dark.', 'Dark']] },
      { phase: 2, kind: 'choice', right: 1, img: 'umbrella', turn: 'What do your notes show?', say: 'Look at your notes on the right. What makes one shadow darker than another?', barSay: 'What makes a shadow darker?', pop: 'Compare your three notes',
        options: [['How big the thing is', 'The leaf is big, but its shadow is dim. Read your notes again.'], ['How much light it stops', 'Yes! The more light it stops, the darker the shadow.']] },
      { phase: 3, kind: 'watch', turn: 'See the reason', pop: 'Watch the light rays',
        beats: [['why1', 'Light travels in straight lines. These rays come straight from the sun to the board.'], ['why2', 'The umbrella stops these three rays. Light does not bend round it, so a dark place is left. That is the shadow.'], ['why3', 'The clear sheet is transparent. The leaf is translucent. The umbrella is opaque.']] },
      { phase: 4, kind: 'do', pad: true, img: 'mirror0', turn: 'Turn the mirror', say: 'The flower is in the shade. Turn the mirror to send light to it.', pop: 'Send light to the flower',
        tools: [['Left', '', 'The light passes to the left of the flower. Turn the mirror to the right.'], ['Right', 'lit', 'The flower lights up! A mirror sends light a new way. We call this reflection.'], ['Up', '', 'The light passes over the flower. Tip the mirror down.'], ['Down', '', 'The light lands in front of the flower. Tip the mirror up.']] },
    ],
  },
  electric: {
    name: 'Electric Current', span: [.205, .775, 0, .66], far: [.305, .67, .264, .565], ask: 'What is electric current?', key: ['arrow', 'ring', 'charge'],
    stops: ['What is current?', 'Build a circuit', 'Conductors and insulators', 'Fix the torch', 'Electricity around us', 'Safety', 'Quiz'],
    notes: ['Cell off', 'Cell on'], preset: { 'Cell off': 'Lamp is dark' },
    steps: [
      { phase: 0, kind: 'choice', img: 'ec0', turn: 'Make a guess', say: 'The cell is off. What will the lamp do when you switch it on?', pop: 'What will the lamp do?',
        options: [['It will glow', 'You guessed that it will glow. Now test it.'], ['It will stay dark', 'You guessed that it will stay dark. Now test it.']] },
      { phase: 1, kind: 'do', img: 'ec0', turn: 'Work the circuit', say: 'Switch on the big cell. Look for the yellow arrow.', pop: 'Switch on the big cell',
        tools: [['Switch the big cell on', 'ec1', 'The path is complete, so the charge flows and the lamp glows.', 'Lamp glows', 'Cell on']] },
      { phase: 2, kind: 'choice', right: 0, img: 'ec1', turn: 'Which loop works?', say: 'Look at the board on the wall. Which loop lets the lamp glow?', pop: 'Look at the board on the wall',
        options: [['The complete loop', 'Yes! Charge needs a complete path from the cell, through the lamp and back.'], ['The loop with a gap', 'A gap breaks the path, so the charge cannot flow. Try the other one.']] },
    ],
  },
};

const pick = { glass: 'clear', chapter: 'light', view: 'screen' };
const root = document.querySelector('.lesson'), left = document.querySelector('.left'), right = document.querySelector('.right');
let at = 0, beat = 0, img = '', says = '', tone = '', chosen = -1, done = new Set(), notes = {}, settled = false, token = 0, home = () => {};
const lesson = () => LESSONS[pick.chapter], step = () => lesson().steps[at];
const instruction = () => step().kind === 'watch' ? step().beats[beat][1] : step().say;

function begin(i, show = true) {
  more(false);
  at = i; beat = 0; chosen = -1; done = new Set(); settled = false; tone = '';
  const s = step();
  if (i === 0) notes = { ...(lesson().preset ?? {}) };
  img = s.kind === 'watch' ? s.beats[0][0] : s.img;
  says = s.phase === 0 ? 'Take a guess. Every guess is welcome.' : s.kind === 'watch' ? 'Take your time. Press Next part when you are ready.' : 'I am here if you need me.';
  // While hands are busy the cards fold themselves; when there is something to read they open.
  fold(left, s.kind === 'do'); fold(right, s.kind === 'do');
  draw();
  if (show) pop(s.pop, 'now');
}
function fold(side, on) { side.toggleAttribute('data-folded', on); }

function act(i) {
  const s = step();
  if (s.kind === 'choice') {
    const [, reply] = s.options[i];
    chosen = i; says = reply; settled = s.right === undefined || s.right === i;
    tone = s.right === undefined ? '' : settled ? 'good' : 'bad';
    draw(); pop(reply, 'pixi');
  } else {
    const [name, picture, reply, result, row = name] = s.tools[i];
    if (picture) { img = picture; done.add(i); }
    chosen = i; says = reply;
    settled = s.pad ? settled || Boolean(picture) : done.size === s.tools.length;
    tone = s.pad ? (picture ? 'good' : 'bad') : '';
    if (result) notes[row] = result;
    draw();
    if (result) pop(`${row}: ${result.toLowerCase()}`, 'notes'); else pop(reply, 'pixi');
  }
}
function next() {
  const s = step();
  if (s.kind === 'watch' && beat < s.beats.length - 1) { beat += 1; img = s.beats[beat][0]; draw(); return; }
  if (at < lesson().steps.length - 1) begin(at + 1); else begin(0);
}
function back() {
  if (step().kind === 'watch' && beat > 0) { beat -= 1; img = step().beats[beat][0]; draw(); } else if (at > 0) begin(at - 1);
}

/** A short note over the sky. It stays long enough to read, then slides into the side it belongs to. */
function pop(text, target) {
  home();
  const mine = (token += 1), note = $('note'), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const land = () => { const el = $(bar() && target === 'notes' ? 'pixi' : target); el.classList.remove('glow', 'wait'); void el.offsetWidth; el.classList.add('glow'); };
  if (still || bar()) { land(); return; }
  note.textContent = text; note.hidden = false; $(target).classList.add('wait');
  const box = root.getBoundingClientRect(), scene = free();
  note.style.left = `${scene.mid}px`; note.style.maxWidth = `${Math.min(400, scene.right - scene.left - 32)}px`;
  note.style.top = `${$('scene').getBoundingClientRect().top - box.top + 18}px`;
  note.animate([{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
  const leave = () => {
    if (mine !== token || note.hidden) return;
    clearTimeout(timer);
    const a = note.getBoundingClientRect(), b = $(target).getBoundingClientRect();
    const seen = b.width > 0, side = target === 'notes' ? right : left, s = side.getBoundingClientRect();
    const to = seen ? [b.left + b.width / 2, Math.min(b.top + b.height / 2, s.bottom - 30)] : [s.left + s.width / 2, s.top + 40];
    const fly = note.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .7 }, { transform: `translate(${to[0] - a.left - a.width / 2}px,${to[1] - a.top - a.height / 2}px) scale(.5)`, opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.5,0,.2,1)' });
    fly.onfinish = () => { if (mine === token) { note.hidden = true; land(); } };
  };
  const timer = setTimeout(leave, 1500 + text.length * 28);
  note.onclick = leave;
  home = () => { clearTimeout(timer); note.getAnimations().forEach(a => a.cancel()); note.hidden = true; $(target).classList.remove('wait'); };
}

/** Small windows use one bar along the bottom in place of two cards. */
const bar = () => getComputedStyle($('hud')).display !== 'contents';
function more(on) { $('hud').style.minHeight = on && bar() ? `${$('hud').offsetHeight}px` : ''; $('hud').toggleAttribute('data-more', on); $('more').textContent = on ? 'Close' : 'More'; $('more').setAttribute('aria-expanded', on); }

/** The clear part of the scene, in pixels from the top left of the lesson. */
function free() {
  const box = root.getBoundingClientRect(), l = left.getBoundingClientRect(), r = right.getBoundingClientRect();
  if (bar()) return { left: 0, right: box.width, mid: box.width / 2, top: 0, bottom: $('hud').getBoundingClientRect().top - box.top };
  const a = l.right - box.left, b = r.left - box.left;
  return { left: a, right: b, mid: (a + b) / 2, top: 0, bottom: box.height };
}
/** What the real camera would do: pull back and slide until the whole activity is inside the clear part. */
function place(W, H, [a, b, t, u], clear, w, h) {
  const least = Math.max(w / W, h / H), clamp = (v, low) => Math.min(0, Math.max(low, v));
  let best = null;
  for (let k = least * 1.15; k >= least - 1e-6; k -= least * .01) {
    const x = clamp(clear.mid - (a + b) / 2 * W * k, w - W * k), y = clamp((clear.top + clear.bottom) / 2 - (t + u) / 2 * H * k, h - H * k);
    const out = Math.max(0, clear.left + 6 - x - a * W * k) + Math.max(0, x + b * W * k - clear.right + 6) + Math.max(0, clear.top - y - t * H * k) + Math.max(0, y + u * H * k - clear.bottom + 6);
    if (!best || out < best.out - .5) best = { x, y, k, out };
    if (out === 0) break;
  }
  return best;
}
function frame() {
  const { width: w, height: h } = $('scene').getBoundingClientRect(), clear = free();
  if (!w) return;
  const wide = place(1760, 1000, lesson().span, clear, w, h), afar = place(1760, 1400, lesson().far, clear, w, h);
  const pulled = afar.out < wide.out, f = pulled ? afar : wide, src = `img/${pulled ? 'far/' : ''}${img}.jpg`;
  if ($('img').getAttribute('src') !== src) $('img').src = src;
  $('img').style.transform = `translate(${f.x}px,${f.y}px) scale(${f.k})`;
  const [i, j] = $('lines').querySelectorAll('i'), tag = $('lines').querySelector('span');
  $('lines').classList.toggle('flat', bar());
  i.style.left = `${clear.left}px`; j.style.left = `${bar() ? 0 : clear.right - 3}px`; j.style.top = bar() ? `${clear.bottom - 3}px` : ''; tag.style.left = `${clear.mid}px`;
  tag.style.bottom = `${root.clientHeight - clear.bottom + 14}px`; tag.textContent = bar() ? 'All activity stays above this line' : 'All activity stays between these lines';
}

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function draw() {
  const l = lesson(), s = step(), focus = document.activeElement?.dataset?.i;
  root.className = `lesson ${pick.chapter} ${pick.glass}${pick.view === 'vr' ? ' vr' : ''}`;
  root.toggleAttribute('data-said', chosen >= 0); root.toggleAttribute('data-watch', s.kind === 'watch'); root.toggleAttribute('data-key', at === 0 || s.kind === 'do');
  $('vrnote').hidden = pick.view !== 'vr';
  $('chapter').textContent = l.name; $('stopBtn').innerHTML = `Stop 1 of ${l.stops.length}<span>: ${esc(l.stops[0])}</span>`;
  $('stops').innerHTML = l.stops.map((n, i) => `<li${i ? '' : ' aria-current="step"'}>${i + 1}. ${esc(n)}</li>`).join('');
  $('ask').textContent = l.ask;
  $('steps').innerHTML = PHASES.map((p, i) => `<li data-s="${i < s.phase ? 'done' : i === s.phase ? 'now' : 'next'}"${i === s.phase ? ' aria-current="step"' : ''}><i role="img" aria-label="${p}"></i></li>`).join('') + `<li class="name">${s.phase + 1}. ${PHASES[s.phase]}</li>`;
  // The bar has no room for the notes beside the question, so Compare reads them out first.
  $('now').innerHTML = s.barSay ? `<span class="full">${esc(s.say)}</span><span class="short">${esc(l.notes.map(n => `${n}: ${(notes[n] ?? 'not yet').toLowerCase()}.`).join(' '))} ${esc(s.barSay)}</span>` : esc(instruction());
  $('says').textContent = says; $('pixi').dataset.tone = tone;
  $('turn').textContent = s.turn;
  const acts = $('acts'); acts.className = `acts${s.pad ? ' pad' : ''}`;
  if (s.kind === 'watch') acts.innerHTML = `<div class="beats" role="img" aria-label="Part ${beat + 1} of ${s.beats.length}">${s.beats.map((_, i) => `<i${i <= beat ? ' data-on' : ''}></i>`).join('')}</div>`;
  else acts.innerHTML = (s.options ?? s.tools).map(([n, , , result, row = n], i) => {
    const on = chosen === i, t = on && s.right !== undefined ? (s.right === i ? 'good' : 'bad') : '';
    return `<button data-i="${i}"${on ? ' data-on' : ''}${t ? ` data-tone="${t}"` : ''}><span>${esc(n)}${s.tools && result && notes[row] ? `<small>${esc(notes[row])}</small>` : ''}</span>${t === 'bad' ? cross : t === 'good' || done.has(i) ? tick : ''}</button>`;
  }).join('');
  if (focus) acts.querySelector(`[data-i="${focus}"]`)?.focus();
  $('notes').toggleAttribute('data-none', !Object.keys(notes).length);
  $('rows').innerHTML = l.notes.map(n => `<div${notes[n] ? '' : ' data-empty'}><dt>${esc(n)}</dt><dd>${esc(notes[n] ?? 'Not yet')}</dd></div>`).join('');
  $('key').innerHTML = l.key.map(k => `<li><svg viewBox="0 0 22 20" aria-hidden="true">${KEY[k][0]}</svg>${KEY[k][1]}</li>`).join('');
  const last = at === l.steps.length - 1;
  $('go').textContent = s.kind === 'watch' && beat < s.beats.length - 1 ? 'Next part' : last ? 'Finish' : 'Go on';
  $('go').disabled = s.kind !== 'watch' && !settled; $('back').disabled = at === 0;
  $('foldL').textContent = left.hasAttribute('data-folded') ? 'Show more' : 'Fold'; $('foldR').textContent = right.hasAttribute('data-folded') ? `My notes (${Object.keys(notes).length} of ${l.notes.length})` : 'Fold';
  $('img').alt = `${l.name}: ${instruction()}`;
  document.querySelectorAll('[data-set] button').forEach(b => b.setAttribute('aria-pressed', pick[b.parentNode.dataset.set] === b.dataset.v));
  frame();
}

document.querySelector('.demo').addEventListener('click', e => {
  const b = e.target.closest('[data-set] button'); if (!b) return;
  const key = b.parentNode.dataset.set; more(false); pick[key] = b.dataset.v; home();
  if (key === 'chapter') begin(0); else draw();
});
$('margins').onclick = e => { const on = $('lines').hidden; $('lines').hidden = !on; e.currentTarget.setAttribute('aria-pressed', on); frame(); };
$('acts').addEventListener('click', e => { const b = e.target.closest('button'); if (b) act(Number(b.dataset.i)); });
$('go').onclick = next; $('back').onclick = back; $('restart').onclick = () => begin(0);
$('again').onclick = () => pop(step().pop, 'now');
$('sound').onclick = e => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.textContent = on ? 'Sound on' : 'Sound off'; };
$('stopBtn').onclick = e => { const open = $('stops').hidden; $('stops').hidden = !open; e.currentTarget.setAttribute('aria-expanded', open); };
$('more').onclick = () => { more(!$('hud').hasAttribute('data-more')); frame(); };
$('foldL').onclick = () => { fold(left, !left.hasAttribute('data-folded')); draw(); };
$('foldR').onclick = () => { fold(right, !right.hasAttribute('data-folded')); draw(); };
const watch = new ResizeObserver(frame); watch.observe(root); watch.observe($('hud'));
Object.values(LESSONS).flatMap(l => l.steps).flatMap(s => [s.img, ...(s.tools ?? []).map(t => t[1]), ...(s.beats ?? []).map(b => b[0])]).filter(Boolean).forEach(n => { new Image().src = `img/${innerWidth < 700 || innerHeight < 500 ? 'far/' : ''}${n}.jpg`; });
document.fonts?.ready.then(frame);
begin(0);
}
