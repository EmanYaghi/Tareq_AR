/* Visitor ideas: tracked HTML cards (native Arabic shaping, accessible buttons).
 * Camera and target events remain owned by the original app.js / MindAR. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const scene = $('arScene'), target = $('tareqTarget'), model = $('tareqModel');
  const overlay = $('visitorBubbles'), cards = $('visitorBubbleCards');
  const notice = $('visitorBubbleNotice'), detail = $('visitorBubbleDetail');
  const REFRESH = 10000, ROTATE = 7500;
  let active = false, generation = 0, frame = 0, poll = 0, rotation = 0;
  let cancelRead = null, messages = [], offset = 0, buttons = [], slots = 0;
  let previousFocus = null;
  const endpoint = window.TAREQ_CONFIG?.submitUrl;
  const validEndpoint = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec(?:\?.*)?$/.test(endpoint || '');

  function requestIdeas() {
    return new Promise((resolve, reject) => {
      if (!validEndpoint) { reject(new Error('Invalid endpoint')); return; }
      const callback = `tareqCallback_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const script = document.createElement('script');
      let finished = false;
      const timer = setTimeout(() => finish(new Error('Read timeout')), 12000);
      function finish(error, result) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        delete window[callback];
        script.remove();
        cancelRead = null;
        if (error) reject(error); else resolve(result);
      }
      cancelRead = () => finish(new Error('Read cancelled'));
      window[callback] = result => finish(null, result);
      script.onerror = () => finish(new Error('Read failed'));
      const url = new URL(endpoint);
      url.searchParams.set('action', 'list');
      url.searchParams.set('callback', callback);
      script.src = url.toString();
      document.head.appendChild(script);
    });
  }
  function setNotice(text) {
    notice.textContent = text;
    notice.classList.toggle('hidden', !text);
  }
  function closeDetail(restore = true) {
    detail.classList.add('hidden');
    $('visitorBubbleText').textContent = '';
    if (restore && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    previousFocus = null;
  }
  function openDetail(message, button) {
    previousFocus = button;
    $('visitorBubbleText').textContent = message;
    detail.classList.remove('hidden');
    $('visitorBubbleClose').focus({ preventScroll: true });
  }
  $('visitorBubbleClose').addEventListener('click', () => closeDetail());
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !detail.classList.contains('hidden')) closeDetail();
  });
  function countSlots() { return overlay.clientWidth >= 650 ? 4 : 2; }
  function renderCards() {
    slots = countSlots();
    const count = Math.min(slots, messages.length);
    cards.replaceChildren(); buttons = [];
    for (let i = 0; i < count; i++) {
      const message = messages[(offset + i) % messages.length];
      const button = document.createElement('button');
      button.type = 'button'; button.className = `visitor-bubble tone-${i % 4}`;
      button.style.visibility = 'hidden';
      button.setAttribute('aria-label', `اقرأ الفكرة: ${message}`);
      const inner = document.createElement('span'); inner.className = 'visitor-bubble-inner';
      const label = document.createElement('span'); label.className = 'visitor-bubble-label';
      label.textContent = '✦ فكرة زائر';
      const text = document.createElement('span'); text.className = 'visitor-bubble-text';
      text.dir = 'auto'; text.textContent = message;
      inner.append(label, text); button.append(inner);
      button.addEventListener('click', () => openDetail(message, button));
      cards.append(button); buttons.push(button);
    }
  }
  async function refresh(token) {
    if (!active || token !== generation) return;
    try {
      const result = await requestIdeas();
      if (!active || token !== generation) return;
      if (!result || result.ok !== true || !Array.isArray(result.messages)) throw new Error('List endpoint not deployed');
      const next = result.messages.filter(m => typeof m === 'string' && m.trim()).map(m => m.trim().slice(0, 140)).slice(0, 100);
      if (JSON.stringify(next) !== JSON.stringify(messages)) {
        messages = next; offset = 0;
        renderCards();
      }
      setNotice(messages.length ? '' : 'لسّه ما في أفكار. شاركنا أول فكرة!');
    } catch (error) {
      if (!active || token !== generation) return;
      setNotice(messages.length ? 'تعذّر تحديث الأفكار مؤقتاً.' : 'تعذّر تحميل أفكار الزوار. سنحاول مجدداً.');
      console.warn('[Tareq AR] Visitor ideas:', error.message);
    } finally {
      if (active && token === generation) poll = setTimeout(() => refresh(token), REFRESH);
    }
  }
  // Convert coordinates relative to MindAR's target into actual screen pixels.
  // The overlay follows the same target, not a fixed position over the video.
  function placeCards() {
    if (!active) return;
    frame = requestAnimationFrame(placeCards);
    if (!scene.camera || !window.AFRAME?.THREE || !overlay.clientWidth) return;
    if (slots !== countSlots()) renderCards();
    const T = window.AFRAME.THREE;
    const rect = overlay.getBoundingClientRect();
    const canvasRect = scene.canvas?.getBoundingClientRect() || rect;
    target.object3D.updateWorldMatrix(true, false);
    const bottom = document.querySelector('.bottom-panel').getBoundingClientRect();
    const top = $('status').getBoundingClientRect();
    const minY = Math.max(8, top.bottom - rect.top + 12);
    const maxY = Math.min(rect.height - 8, bottom.top - rect.top - 12);
    const usable = maxY - minY;
    const compact = slots === 2;
    const anchors = compact ? [[-.52,.29,.15],[.55,-.04,.15]] : [[-.59,.37,.15],[.65,.31,.15],[-.56,-.16,.15],[.65,-.22,.15]];
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const center = new T.Vector3(0,.08,.14).applyMatrix4(target.object3D.matrixWorld).project(scene.camera);
    const centerX = canvasRect.left - rect.left + (center.x + 1) * canvasRect.width / 2;
    buttons.forEach((button,i) => {
      const a = anchors[i];
      const p = new T.Vector3(...a).applyMatrix4(target.object3D.matrixWorld).project(scene.camera);
      const w = button.offsetWidth, h = button.offsetHeight + 10;
      const leftSide = i % 2 === 0;
      if (![p.x,p.y,p.z,centerX].every(Number.isFinite) || p.z < -1 || p.z > 1 || usable < h) {
        button.style.visibility = 'hidden'; return;
      }
      let x = canvasRect.left - rect.left + (p.x + 1) * canvasRect.width / 2;
      let y = canvasRect.top - rect.top + (1 - p.y) * canvasRect.height / 2;
      // Keep cards on opposite sides of the character and inside the UI safe area.
      x = leftSide ? Math.min(x, centerX - w/2 - 14) : Math.max(x, centerX + w/2 + 14);
      x = clamp(x, w/2+8, rect.width-w/2-8);
      if (!compact) {
        const half = minY + usable/2;
        const lo = i < 2 ? minY : half + 5, hi = i < 2 ? half - 5 : maxY;
        if (hi-lo < h) { button.style.visibility = 'hidden'; return; }
        y = clamp(y, lo+h/2, hi-h/2);
      } else y = clamp(y, minY+h/2, maxY-h/2);
      button.style.transform = `translate3d(${Math.round(x-w/2)}px,${Math.round(y-h/2)}px,0)`;
      button.style.visibility = 'visible';
    });
  }
  function rotate() {
    if (active && detail.classList.contains('hidden') && messages.length > slots) {
      offset = (offset + slots) % messages.length;
      renderCards();
    }
  }
  function show() {
    if (active) return;
    active = true; const token = ++generation;
    model.setAttribute('visible', true);
    overlay.classList.remove('hidden');
    renderCards(); setNotice(messages.length ? '' : 'عم نحمّل أفكار الزوار...');
    frame = requestAnimationFrame(placeCards);
    rotation = setInterval(rotate, ROTATE);
    refresh(token);
  }
  function hide() {
    active = false; generation++;
    clearTimeout(poll); clearInterval(rotation); cancelAnimationFrame(frame);
    if (cancelRead) cancelRead();
    model.setAttribute('visible', false);
    overlay.classList.add('hidden');
    closeDetail(false); cards.replaceChildren(); buttons = [];
  }
  model.addEventListener('model-error', e => console.error('[Tareq AR] GLB load failed', e.detail));
  window.TareqBubbles = Object.freeze({ show, hide });
})();
