/* Tareq AR: rotating tracked light bulbs and persistent likes.
 * Does not own camera, character animation or audio. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const scene = $('arScene'), target = $('tareqTarget');
  const overlay = $('visitorBubbles'), cards = $('visitorBubbleCards');
  const notice = $('visitorBubbleNotice'), detail = $('visitorBubbleDetail');
  if (!scene || !target || !overlay || !cards || !notice || !detail) return;
  const REFRESH = 10000, ROTATE = 6500;
  const endpoint = window.TAREQ_CONFIG?.submitUrl;
  const validEndpoint = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec(?:\?.*)?$/.test(endpoint || '');
  let active = false, generation = 0, frame = 0, poll = 0, rotation = 0;
  let ideas = [], offset = 0, buttons = [], slots = 0, previousFocus = null, selected = null;
  let read = null, mutation = 0, pending = null;
  let voteToken;
  try { voteToken = localStorage.getItem('tareqVoteTokenV1'); } catch (_) {}
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(voteToken || '')) {
    voteToken = window.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
    try { localStorage.setItem('tareqVoteTokenV1', voteToken); } catch (_) {}
  }
  const style = document.createElement('style');
  style.textContent = `
    .visitor-bubbles .tareq-bulb {position:absolute;left:0;top:0;display:block;width:76px;height:78px;padding:0;border:0;background:none;pointer-events:auto;cursor:pointer;will-change:transform;touch-action:manipulation;color:#102a63}
    .tareq-bulb-float {display:flex;position:relative;align-items:center;flex-direction:column;justify-content:center;width:100%;height:100%;animation:tareq-light-float 2.8s ease-in-out infinite alternate;animation-delay:var(--delay);filter:drop-shadow(0 0 8px var(--glow))}
    .tareq-bulb svg {width:56px;height:56px;overflow:visible;display:block}
    .tareq-bulb .bulb-fill {fill:var(--light)}
    .tareq-bulb .bulb-count {display:block;min-width:36px;padding:1px 6px;border-radius:20px;background:#102a63ed;color:white;font-size:11px;line-height:1.5;font-weight:800;text-align:center;direction:ltr;white-space:nowrap}
    .tareq-bulb.is-liked .bulb-count {background:#c32c54}
    .tareq-bulb:focus-visible {outline:2px solid white;border-radius:18px;outline-offset:2px}
    @keyframes tareq-light-float {from{transform:translateY(-4px) rotate(-3deg)}to{transform:translateY(4px) rotate(3deg)}}
    #visitorBubbleDetail .tareq-like-button {position:static;display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:46px;height:auto;margin-top:15px;padding:8px 12px;border-radius:14px;background:#fff0f3;border:1px solid #ffc3d1;color:#a82449;font-size:.9rem;font-weight:800;cursor:pointer}
    #visitorBubbleDetail .tareq-like-button[aria-pressed=true] {background:#bd2850;color:#fff;border-color:#bd2850}
    #visitorBubbleDetail .tareq-like-button:disabled {opacity:.65;cursor:wait}
    #visitorBubbleDetail .tareq-vote-status {display:block;margin-top:6px;font-size:.72rem;color:#69758f;min-height:1.3em}
    #visitorBubbleDetail {max-height:55%;}
    @media(max-height:540px){.visitor-bubbles .tareq-bulb{width:62px;height:61px}.tareq-bulb svg{width:42px;height:42px}}
    @media(prefers-reduced-motion:reduce){.tareq-bulb-float{animation:none}}
  `;
  document.head.append(style);
  const like = document.createElement('button');
  like.type = 'button'; like.className = 'tareq-like-button'; like.setAttribute('aria-pressed', 'false');
  const voteStatus = document.createElement('span'); voteStatus.className = 'tareq-vote-status'; voteStatus.setAttribute('role','status');
  detail.append(like, voteStatus);
  const bulbSVG = `<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><g stroke="#fff5c8" stroke-width="2.5" stroke-linecap="round" fill="none"><path d="M32 2v5M12 9l4 4M4 27h6M52 9l-4 4M60 27h-6"/></g><path class="bulb-fill" d="M32 10c-11 0-19 8-19 19 0 8 5 12 10 17l1 3h16l1-3c5-5 10-9 10-17 0-11-8-19-19-19z" stroke="#fff" stroke-width="2.5"/><path d="M25 28l7 7 7-7M32 35v12" stroke="#a46e13" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M24 49h16v5H24zM26 55h12v4H26z" fill="#dbe5f8" stroke="#526587" stroke-width="1.5" stroke-linejoin="round"/><path d="M20 24c1-5 4-8 8-9" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85"/></svg>`;
  const tones = [['#ffdf55','#ffcf3c'],['#a4eaff','#5edaff'],['#ffbcd9','#ff80b7'],['#d9c4ff','#ad8bff'],['#ffce93','#ffa643'],['#bbf4d8','#70e4b0']];
  function request(params) {
    let cancel = () => {};
    const promise = new Promise((resolve, reject) => {
      if (!validEndpoint) { reject(new Error('Invalid endpoint')); return; }
      const callback = `tareqCallback_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const script = document.createElement('script'); let finished = false;
      const timer = setTimeout(() => finish(new Error('Timeout')), 15000);
      function finish(error, result) {
        if (finished) return; finished = true; clearTimeout(timer);
        delete window[callback]; script.remove();
        if (error) reject(error); else resolve(result);
      }
      cancel = () => finish(new Error('Cancelled'));
      window[callback] = result => finish(null, result);
      script.onerror = () => finish(new Error('Network error'));
      const url = new URL(endpoint);
      Object.entries({...params, callback, voteToken}).forEach(([k,v]) => url.searchParams.set(k,v));
      script.src = url.toString(); document.head.append(script);
    });
    return { promise, cancel };
  }
  function setNotice(text) { notice.textContent = text; notice.classList.toggle('hidden', !text); }
  function countSlots() { return overlay.clientWidth >= 650 && overlay.clientHeight >= 600 ? 6 : 4; }
  function updateButton(button, idea) {
    button.classList.toggle('is-liked', idea.liked);
    button.querySelector('.bulb-count').textContent = `${idea.liked ? '♥' : '♡'} ${idea.likes}`;
    button.setAttribute('aria-label', `اكتشف فكرة: ${idea.text}، ${idea.likes} إعجاب`);
  }
  function renderCards() {
    slots = countSlots(); cards.replaceChildren(); buttons = [];
    const count = Math.min(slots, ideas.length);
    for (let i = 0; i < count; i++) {
      const idea = ideas[(offset + i) % ideas.length];
      const button = document.createElement('button'); button.type = 'button'; button.className = 'tareq-bulb';
      button.style.visibility = 'hidden';
      button.style.setProperty('--light', tones[i][0]); button.style.setProperty('--glow', tones[i][1]);
      button.style.setProperty('--delay', `${-i*.43}s`);
      const inner = document.createElement('span'); inner.className = 'tareq-bulb-float';
      inner.innerHTML = bulbSVG; // constant markup only, never visitor content
      const countLabel = document.createElement('span'); countLabel.className = 'bulb-count'; inner.append(countLabel);
      button.append(inner); updateButton(button, idea);
      button.addEventListener('click', () => openDetail(idea.id, button));
      cards.append(button); buttons.push({button,id:idea.id});
    }
  }
  function refreshDetail() {
    if (selected === null) return;
    const idea = ideas.find(x => x.id === selected);
    if (!idea) { closeDetail(false); return; }
    $('visitorBubbleText').textContent = idea.text;
    like.textContent = `${idea.liked ? '♥ أعجبتني الفكرة' : '♡ أعجبني الاختراع'} · ${idea.likes}`;
    like.setAttribute('aria-pressed', String(idea.liked));
    like.disabled = !!pending || !idea.canVote;
    if (!idea.canVote) voteStatus.textContent = 'الإعجاب غير متاح لهذه الفكرة حالياً.';
  }
  function openDetail(id, button) {
    selected = id; previousFocus = button; voteStatus.textContent = '';
    detail.classList.remove('hidden'); refreshDetail(); $('visitorBubbleClose').focus({preventScroll:true});
  }
  function closeDetail(restore = true) {
    selected = null; detail.classList.add('hidden'); $('visitorBubbleText').textContent = ''; voteStatus.textContent = '';
    if (restore && previousFocus?.isConnected) previousFocus.focus({preventScroll:true}); previousFocus = null;
  }
  $('visitorBubbleClose').addEventListener('click', () => closeDetail());
  document.addEventListener('keydown', event => { if(event.key === 'Escape' && selected !== null) closeDetail(); });
  like.addEventListener('click', async () => {
    const idea = ideas.find(x => x.id === selected);
    if (!active || !idea?.canVote || pending) return;
    const id = idea.id; mutation++;
    pending = request({ action:'like', ideaId:id, liked:idea.liked ? '0' : '1' });
    voteStatus.textContent = 'عم نحفظ اختيارك...'; refreshDetail();
    try {
      const result = await pending.promise;
      if (!result || result.ok !== true || result.id !== id || typeof result.liked !== 'boolean' || !Number.isFinite(result.likes)) throw new Error('Vote not confirmed');
      const current = ideas.find(x => x.id === id);
      if(current) { current.liked = result.liked; current.likes = Math.max(0,Math.floor(result.likes)); }
      if (selected === id) voteStatus.textContent = result.liked ? 'تم حفظ إعجابك!' : 'تم إلغاء الإعجاب.';
      buttons.forEach(({button,id:bid}) => { if (bid === id && current) updateButton(button,current); });
    } catch (_) { if(selected === id) voteStatus.textContent = 'لم نتأكد من الحفظ. جرّب مرة ثانية.'; }
    finally { pending = null; mutation++; refreshDetail(); if(active) scheduleRefresh(0); }
  });
  function parseIdeas(result) {
    if (!result || result.ok !== true) throw new Error('List unavailable');
    if (Array.isArray(result.ideas)) return result.ideas.slice(0,100).filter(x => x && typeof x.text === 'string' && x.text.trim()).map((x,i) => ({id: typeof x.id === 'string' && /^[A-Za-z0-9_-]{12,100}$/.test(x.id) ? x.id : `legacy:${i}`,text:x.text.trim().slice(0,140),likes:Math.max(0,Math.floor(Number(x.likes)||0)),liked:x.liked===true,canVote:typeof x.id==='string' && /^[A-Za-z0-9_-]{12,100}$/.test(x.id)}));
    if (Array.isArray(result.messages)) return result.messages.filter(x=>typeof x==='string' && x.trim()).slice(0,100).map((text,i)=>({id:`legacy:${i}`,text:text.trim().slice(0,140),likes:0,liked:false,canVote:false}));
    throw new Error('Invalid list');
  }
  function scheduleRefresh(delay=REFRESH) { clearTimeout(poll); if(active) poll=setTimeout(()=>refresh(generation),delay); }
  async function refresh(token) {
    if(!active || token !== generation) return;
    if(read || pending) { scheduleRefresh(REFRESH); return; }
    const revision = mutation, job = request({action:'list'}); read = job;
    try {
      const result = await job.promise;
      if(!active || token!==generation || revision!==mutation || pending) return;
      const next = parseIdeas(result);
      const same = ideas.length===next.length && ideas.every((x,i)=>x.id===next[i].id && x.text===next[i].text);
      const first = ideas[offset]?.id;
      ideas = next;
      if (!same) { const index=next.findIndex(x=>x.id===first); offset=index<0?0:index; renderCards(); }
      else buttons.forEach(({button,id})=>{const idea=ideas.find(x=>x.id===id);if(idea)updateButton(button,idea);});
      refreshDetail(); setNotice(ideas.length?'':'لسّه ما في أفكار. شاركنا أول فكرة!');
    } catch(error) {
      if(active && token===generation) setNotice(ideas.length?'':'تعذّر تحميل أفكار الزوار. سنحاول مجدداً.');
    } finally { if(read===job) read=null; if(active && token===generation) scheduleRefresh(revision===mutation?REFRESH:100); }
  }
  function placeCards() {
    if(!active) return;
    frame=requestAnimationFrame(placeCards);
    if(!scene.camera || !window.AFRAME?.THREE || !overlay.clientWidth) return;
    if(slots!==countSlots())renderCards();
    const T=window.AFRAME.THREE, rect=overlay.getBoundingClientRect(), canvasRect=scene.canvas?.getBoundingClientRect()||rect;
    target.object3D.updateWorldMatrix(true,false);
    const bottom=document.querySelector('.bottom-panel').getBoundingClientRect(), top=$('status').getBoundingClientRect();
    const minY=Math.max(4,top.bottom-rect.top+6), maxY=Math.min(rect.height-4,bottom.top-rect.top-6), usable=maxY-minY;
    const rows=Math.ceil(slots/2), clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
    const project=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(target.object3D.matrixWorld).project(scene.camera);
    const center=project(0,.04,.15);
    const centerX=canvasRect.left-rect.left+(center.x+1)*canvasRect.width/2;
    const band=usable/rows;
    buttons.forEach(({button},i)=>{
      const left=i%2===0, row=Math.floor(i/2), yAnchor=rows===3?[.42,.05,-.32][row]:[.30,-.24][row];
      const p=project(left?-.52:.52,yAnchor,.15), w=button.offsetWidth,h=button.offsetHeight;
      if(![p.x,p.y,p.z,centerX].every(Number.isFinite)||p.z<-1||p.z>1||band<h+5||rect.width<2*w+20){button.style.visibility='hidden';return;}
      let x=canvasRect.left-rect.left+(p.x+1)*canvasRect.width/2;
      let y=canvasRect.top-rect.top+(1-p.y)*canvasRect.height/2;
      // Keep distinct columns and row bands even when the image is close or off-center.
      const split=clamp(centerX,w+12,rect.width-w-12);
      x=left?clamp(x,w/2+5,split-w/2-5):clamp(x,split+w/2+5,rect.width-w/2-5);
      y=clamp(y,minY+row*band+h/2+2,minY+(row+1)*band-h/2-2);
      button.style.transform=`translate3d(${Math.round(x-w/2)}px,${Math.round(y-h/2)}px,0)`;
      button.style.visibility='visible';
    });
  }
  function rotate() { if(active && selected===null && !pending && ideas.length>slots){offset=(offset+slots)%ideas.length;renderCards();} }
  function show() {
    if(active)return; active=true; generation++; overlay.classList.remove('hidden');
    renderCards();setNotice(ideas.length?'':'عم نحمّل أفكار الزوار...');
    frame=requestAnimationFrame(placeCards);rotation=setInterval(rotate,ROTATE);refresh(generation);
  }
  function hide() {
    active=false;generation++;clearTimeout(poll);clearInterval(rotation);cancelAnimationFrame(frame);
    if(read){const old=read;read=null;old.cancel();} overlay.classList.add('hidden');closeDetail(false);cards.replaceChildren();buttons=[];
    // In-flight write is allowed to finish so a saved like is not lost.
  }
  window.TareqBubbles=Object.freeze({show,hide});
})();
