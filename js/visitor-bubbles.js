/* Tracked HTML ideas, anonymous persistent stars, legacy list compatibility. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const scene = $('arScene'), target = $('tareqTarget');
  const overlay = $('visitorBubbles'), cards = $('visitorBubbleCards');
  const notice = $('visitorBubbleNotice'), detail = $('visitorBubbleDetail');
  const detailStar = $('visitorDetailStar'), reactionStatus = $('visitorReactionStatus');
  const REFRESH = 10000, ROTATE = 6500;
  let active = false, generation = 0, frame = 0, poll = 0, rotation = 0, requestSerial = 0, mutationSerial = 0;
  let cancelRead = null, messages = [], offset = 0, buttons = [], slots = 0;
  let previousFocus = null, selected = null, v2 = false;
  let desiredSlots = 4, smoothScale = null, lastSlotChange = 0;
  const pending = new Set();
  const endpoint = window.TAREQ_CONFIG?.submitUrl;
  const validEndpoint = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec(?:\?.*)?$/.test(endpoint || '');
  function getToken() {
    let value;
    try { value = localStorage.getItem('tareqReactionToken'); } catch (_) {}
    if (!/^[A-Za-z0-9_-]{16,100}$/.test(value || '')) {
      try { value = sessionStorage.getItem('tareqReactionToken'); } catch (_) {}
    }
    if (!/^[A-Za-z0-9_-]{16,100}$/.test(value || '')) {
      value = window.crypto?.randomUUID ? crypto.randomUUID() : `r_${Date.now()}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
      try { localStorage.setItem('tareqReactionToken', value); } catch (_) {}
      try { sessionStorage.setItem('tareqReactionToken', value); } catch (_) {}
    }
    return value;
  }
  const visitorToken = getToken();
  function request(params, read = false) {
    return new Promise((resolve, reject) => {
      if (!validEndpoint) { reject(new Error('Invalid endpoint')); return; }
      const callback = `tareqCallback_${Date.now()}_${++requestSerial}_${Math.random().toString(36).slice(2)}`;
      const script = document.createElement('script'); let finished = false;
      const timer = setTimeout(() => finish(new Error('Timeout')), 15000);
      const cancel = () => finish(new Error('Cancelled'));
      function finish(error, result) {
        if (finished) return; finished = true; clearTimeout(timer); script.remove();
        // Allow already-in-flight script execution after cancellation without changing UI.
        window[callback] = () => {}; setTimeout(() => {delete window[callback];}, 30000);
        if (read && cancelRead === cancel) cancelRead = null;
        if (error) reject(error); else resolve(result);
      }
      if (read) cancelRead = cancel;
      window[callback] = result => finish(null, result);
      script.onerror = () => finish(new Error('Connection failed'));
      const url = new URL(endpoint);
      Object.entries({...params, callback, visitorToken}).forEach(([k,v]) => url.searchParams.set(k,v));
      script.src = url.toString(); document.head.appendChild(script);
    });
  }
  function setNotice(text) { notice.textContent = text; notice.classList.toggle('hidden', !text); }
  function findIdea(id) { return messages.find(m => m.key === id); }
  function starLabel(item) { return `${item.starred ? '★' : '☆'} ${item.stars}`; }
  function paintStar(button, item, isDetail = false) {
    if (!item) return;
    button.textContent = isDetail ? `${item.starred ? '★ فكرة مميزة' : '☆ ميّز الفكرة'} · ${item.stars}` : starLabel(item);
    button.setAttribute('aria-pressed', String(item.starred));
    button.setAttribute('aria-label', item.starred ? 'إلغاء تمييز الفكرة' : 'تمييز الفكرة بنجمة');
    button.disabled = !item.id || pending.has(item.id);
    button.classList.toggle('starred', item.starred);
  }
  function syncStars() {
    buttons.forEach(entry => {const item = findIdea(entry.key); if (item) {paintStar(entry.star,item); entry.card.classList.toggle('is-starred',item.starred);}});
    if (selected) {const current = findIdea(selected.key); if (current) {selected = current; paintStar(detailStar,selected,true);}}
  }
  function closeDetail(restore = true) {
    detail.classList.add('hidden'); $('visitorBubbleText').textContent = ''; reactionStatus.textContent = ''; selected = null;
    if (restore && previousFocus?.isConnected) previousFocus.focus({preventScroll:true}); previousFocus = null;
  }
  function openDetail(item, button) {
    selected = findIdea(item.key) || item; previousFocus = button;
    $('visitorBubbleText').textContent = selected.text; reactionStatus.textContent = selected.id ? '' : 'النجوم غير متاحة لهذه الفكرة حالياً.';
    paintStar(detailStar, selected, true); detail.classList.remove('hidden'); $('visitorBubbleClose').focus({preventScroll:true});
  }
  async function react(key) {
    const item = findIdea(key); if (!active || !item?.id || pending.has(item.id)) return;
    const id = item.id, wanted = !item.starred; const token = generation;
    pending.add(id); mutationSerial++; syncStars();
    if (selected?.key === key) reactionStatus.textContent = 'عم نحفظ النجمة...';
    try {
      const result = await request({action:'react',ideaId:id,starred:wanted?'1':'0'});
      if (!result || result.ok !== true || result.id !== id) throw new Error(result?.message || 'تعذّر حفظ النجمة. حاول مجدداً.');
      const current = findIdea(key);
      if (current) {current.starred = !!result.starred; current.stars = Math.max(0, Number(result.stars)||0);}
      if (active && token === generation && selected?.key === key) reactionStatus.textContent = result.starred ? 'تم تمييز الفكرة بنجمة!' : 'تم إلغاء النجمة.';
    } catch (error) {
      if (active && token === generation) {
        if (selected?.key === key) reactionStatus.textContent = 'تعذّر حفظ النجمة. حاول مجدداً.';
        else {setNotice('تعذّر حفظ النجمة. حاول مجدداً.'); setTimeout(()=>{if(active && token===generation && messages.length) setNotice('');},3000);}
      }
    } finally {pending.delete(id); mutationSerial++; if (active) syncStars();}
  }
  $('visitorBubbleClose').addEventListener('click', () => closeDetail());
  detailStar.addEventListener('click', () => {if(selected) react(selected.key);});
  document.addEventListener('keydown', event => {if(event.key==='Escape' && selected) closeDetail();});
  function safeArea() {
    const rect = overlay.getBoundingClientRect(), bottom = document.querySelector('.bottom-panel').getBoundingClientRect(), top = $('status').getBoundingClientRect();
    return {rect, minY:Math.max(5,top.bottom-rect.top+7), maxY:Math.min(rect.height-5,bottom.top-rect.top-7)};
  }
  function countSlots() {return desiredSlots;}
  function renderCards() {
    slots = countSlots(); const count = Math.min(slots,messages.length);
    cards.replaceChildren(); buttons = [];
    for(let i=0;i<count;i++) {
      const item=messages[(offset+i)%messages.length];
      const card=document.createElement('div'); card.className=`visitor-bubble tone-${i%4}`; card.style.visibility='hidden';
      const inner=document.createElement('div'); inner.className='visitor-bubble-inner';
      const open=document.createElement('button'); open.type='button'; open.className='visitor-bubble-open'; open.setAttribute('aria-label',`اقرأ الفكرة: ${item.text}`);
      const label=document.createElement('span'); label.className='visitor-bubble-label'; label.textContent='✦ فكرة زائر';
      const text=document.createElement('span'); text.className='visitor-bubble-text'; text.dir='auto'; text.textContent=item.text;
      open.append(label,text); open.addEventListener('click',()=>openDetail(item,open));
      const star=document.createElement('button'); star.type='button'; star.className='visitor-star'; paintStar(star,item); star.addEventListener('click',()=>react(item.key));
      inner.append(open,star); card.append(inner); cards.append(card); card.classList.toggle('is-starred',item.starred); buttons.push({card,star,key:item.key});
    }
  }
  async function refresh(token) {
    if(!active || token!==generation) return;
    const readMutation = mutationSerial;
    try {
      const result=await request({action:'list',v:'2'},true);
      if(!active || token!==generation) return;
      if(!result || result.ok!==true || !Array.isArray(result.messages)) throw new Error('List endpoint not deployed');
      v2=Array.isArray(result.ideas);
      const next=(v2?result.ideas:result.messages.map(text=>({text}))).filter(x=>typeof x?.text==='string'&&x.text.trim()).slice(0,100).map((x,i)=>({id:/^[A-Za-z0-9_-]{12,100}$/.test(x.id||'')?x.id:'',key:x.id||`legacy-${i}-${x.text}`,text:x.text.trim().slice(0,140),stars:Math.max(0,Number(x.stars)||0),starred:x.starred===true}));
      // A response started before a star write must not overwrite its confirmed result.
      if (readMutation!==mutationSerial || pending.size) next.forEach(x=>{const old=findIdea(x.key);if(old){x.stars=old.stars;x.starred=old.starred;}});
      const changed=JSON.stringify(next.map(x=>[x.key,x.text]))!==JSON.stringify(messages.map(x=>[x.key,x.text]));
      const keep=messages[offset]?.key; messages=next;
      if(changed) {const i=messages.findIndex(x=>x.key===keep);offset=i<0?0:i;renderCards();} else syncStars();
      if(selected && !findIdea(selected.key)) closeDetail(false);
      setNotice(messages.length?'':'لسّه ما في أفكار. شاركنا أول فكرة!');
    } catch(error) {if(active && token===generation) setNotice(messages.length?'تعذّر تحديث الأفكار مؤقتاً.':'تعذّر تحميل أفكار الزوار. سنحاول مجدداً.');}
    finally {if(active && token===generation) poll=setTimeout(()=>refresh(token),REFRESH);}
  }
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  function placeCards() {
    if(!active) return; frame=requestAnimationFrame(placeCards);
    if(!scene.camera || !window.AFRAME?.THREE || !overlay.clientWidth) return;
    const T=window.AFRAME.THREE, {rect,minY,maxY}=safeArea(), canvasRect=scene.canvas?.getBoundingClientRect()||rect;
    target.object3D.updateWorldMatrix(true,false);
    const project=(x,y,z=.10)=>{
      const p=new T.Vector3(x,y,z).applyMatrix4(target.object3D.matrixWorld).project(scene.camera);
      return {x:canvasRect.left-rect.left+(p.x+1)*canvasRect.width/2,y:canvasRect.top-rect.top+(1-p.y)*canvasRect.height/2,z:p.z};
    };
    const top=project(0,.55), bottom=project(0,-.50), center=project(0,.025), l=project(-.373,.025), r=project(.373,.025);
    if(![top,bottom,center,l,r].every(p=>[p.x,p.y,p.z].every(Number.isFinite)&&p.z>=-1&&p.z<=1)){buttons.forEach(({card})=>card.style.visibility='hidden');return;}
    const available=maxY-minY;
    if(available<=0){buttons.forEach(({card})=>card.style.visibility='hidden');return;}
    // Project the actual 1.05-unit character into screen pixels. Match its
    // scale continuously; use hysteresis for the number of visible ideas.
    const projectedHeight=Math.hypot(top.x-bottom.x,top.y-bottom.y);
    const reference=Math.max(130,Math.min(available*.83,rect.width*1.03));
    const rawScale=clamp(projectedHeight/reference,.46,1.45);
    smoothScale=smoothScale===null?rawScale:smoothScale+(rawScale-smoothScale)*.20;
    const scale=smoothScale;
    let wanted=desiredSlots;
    if(wanted===4 && scale<.83) wanted=6;
    else if(wanted===6 && scale>.94) wanted=4;
    else if(wanted===6 && scale<.58) wanted=8;
    else if(wanted===8 && scale>.68) wanted=6;
    // Recompute slots only after distance stabilises; do not interrupt reading/voting.
    if(wanted!==desiredSlots && !selected && !pending.size && Date.now()-lastSlotChange>400){desiredSlots=wanted;lastSlotChange=Date.now();renderCards();}
    const rows=Math.ceil(buttons.length/2), laneH=available/Math.max(1,rows);
    const halfChar=Math.abs(r.x-l.x)/2;
    const groupCenter=clamp(center.y,minY+available*.15,maxY-available*.15);
    buttons.forEach(({card},i)=>{
      const left=i%2===0, row=Math.floor(i/2);
      // Preserve the same scale as the character within legibility / safe area limits.
      const baseW=card.offsetWidth,baseH=card.offsetHeight+10;
      const applied=Math.min(scale,(laneH-5)/Math.max(1,baseH), (rect.width*.48-6)/Math.max(1,baseW));
      if(applied<=0){card.style.visibility='hidden';return;}
      const w=baseW*applied,h=baseH*applied;
      const anchorY=rows===1? .025 : .49-row*.94/(rows-1);
      const anchor=project(left?-.58:.58,anchorY,.15);
      const middle=clamp(center.x,rect.width*.20,rect.width*.80);
      const reach=halfChar+9+w/2;
      let x=left?Math.min(anchor.x,middle-reach):Math.max(anchor.x,middle+reach);
      x=left?clamp(x,w/2+4,Math.max(w/2+4,middle-w/2-4)):clamp(x,Math.min(rect.width-w/2-4,middle+w/2+4),rect.width-w/2-4);
      const spread=Math.max(projectedHeight*.9,rows*(h+7));
      const preferredY=groupCenter+(rows===1?0:(row/(rows-1)-.5)*spread);
      const lo=minY+row*laneH,hi=lo+laneH;
      const y=clamp(preferredY,lo+h/2,hi-h/2);
      card.style.transform=`translate3d(${Math.round(x-w/2)}px,${Math.round(y-h/2)}px,0) scale(${applied.toFixed(3)})`;
      card.style.visibility='visible';
    });
  }
  function rotate() {if(active && !selected && !pending.size && messages.length>slots && !(cards.contains(document.activeElement) && document.activeElement.matches(':focus-visible'))) {offset=(offset+slots)%messages.length;renderCards();}}
  function show() {
    if(active) return; active=true; desiredSlots=4; smoothScale=null; lastSlotChange=0; const token=++generation;
    overlay.classList.remove('hidden'); renderCards(); setNotice(messages.length?'':'عم نحمّل أفكار الزوار...');
    frame=requestAnimationFrame(placeCards); rotation=setInterval(rotate,ROTATE); refresh(token);
  }
  function hide() {
    active=false; generation++; clearTimeout(poll); clearInterval(rotation); cancelAnimationFrame(frame); if(cancelRead) cancelRead();
    overlay.classList.add('hidden'); closeDetail(false); cards.replaceChildren(); buttons=[];
  }
  window.TareqBubbles=Object.freeze({show,hide});
})();
