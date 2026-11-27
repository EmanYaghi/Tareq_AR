(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const screens = ['intro', 'arScreen', 'shareScreen', 'successScreen'].map($);
  const scene = $('arScene');
  const arScreen = $('arScreen');
  const target = $('tareqTarget');
  const config = window.TAREQ_CONFIG || {};
  let arStarted = false;
  let starting = false;
  let targetVisible = false;
  let sceneReady = false;
  let ending = false;
  let sessionAttempted = false;
  let requestInFlight = false;
  let lastSubmitAt = 0;
  let pendingSubmissionId = '';
  let pendingIdea = '';
  function randomToken() { return ((window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : `${Date.now()}${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, ''); }
  let visitorToken;
  try { visitorToken = sessionStorage.getItem('tareqVisitorToken'); } catch (_) {}
  if (!visitorToken || visitorToken.length < 16) { visitorToken = randomToken() + randomToken(); try { sessionStorage.setItem('tareqVisitorToken', visitorToken); } catch (_) {} }

  function show(id) {
    screens.forEach((screen) => screen.classList.toggle('hidden', screen.id !== id));
  }
  function debug(message) {
    if (config.debug) $('debug').textContent = message;
    console.info('[Tareq AR]', message);
  }
  function setStatus(message) { $('status').textContent = message; }
  function setLoading(visible, message) {
    $('loading').classList.toggle('hidden', !visible);
    if (message) $('loadingText').textContent = message;
  }
  function cameraError(message) {
    setLoading(false);
    $('cameraErrorText').textContent = message;
    $('cameraError').classList.remove('hidden');
    setStatus('الكاميرا غير جاهزة');
    $('questionButton').disabled = true;
  }
  function waitForScene() {
    if (sceneReady || scene.hasLoaded) { sceneReady = true; return Promise.resolve(); }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('انتهت مهلة تحميل مشهد الواقع المعزز.')), 15000);
      scene.addEventListener('loaded', () => { clearTimeout(timer); sceneReady = true; resolve(); }, { once: true });
      scene.addEventListener('renderstart', () => { sceneReady = true; }, { once: true });
    });
  }
  function waitForARReady() {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { cleanup(); reject(new Error('MindAR لم يصبح جاهزاً خلال 20 ثانية. تحقق من الكاميرا وWebGL واتصال الإنترنت.')); }, 20000);
      const onReady = () => { cleanup(); resolve(); };
      const onError = () => { cleanup(); reject(new Error('MindAR أبلغ عن خطأ أثناء تهيئة الكاميرا أو محرك التتبع.')); };
      function cleanup() { clearTimeout(timer); scene.removeEventListener('arReady', onReady); scene.removeEventListener('arError', onError); }
      scene.addEventListener('arReady', onReady, { once: true });
      scene.addEventListener('arError', onError, { once: true });
    });
  }
  async function startMindARWithRearCamera(system) {
    const mediaDevices = navigator.mediaDevices;
    const hadOwnMethod = Object.prototype.hasOwnProperty.call(mediaDevices, 'getUserMedia');
    const ownDescriptor = Object.getOwnPropertyDescriptor(mediaDevices, 'getUserMedia');
    const original = mediaDevices.getUserMedia;
    let patched = false;
    try {
      Object.defineProperty(mediaDevices, 'getUserMedia', {
        configurable: true,
        writable: true,
        value: function (constraints) {
          const request = constraints || {};
          let video = request.video;
          if (video === true || video == null) video = { facingMode: { ideal: 'environment' } };
          else if (typeof video === 'object') video = { ...video, facingMode: { ideal: 'environment' } };
          return original.call(mediaDevices, { ...request, audio: false, video });
        }
      });
      patched = true;
    } catch (error) {
      debug(`Could not inject rear-camera preference: ${error.message}`);
    }
    try {
      return await system.start();
    } finally {
      if (patched) {
        if (hadOwnMethod && ownDescriptor) Object.defineProperty(mediaDevices, 'getUserMedia', ownDescriptor);
        else delete mediaDevices.getUserMedia;
      }
    }
  }

  function explainCameraError(error) {
    const name = error && error.name;
    if (!window.isSecureContext) return 'يجب فتح الموقع عبر HTTPS حتى تعمل الكاميرا.';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'هذا المتصفح لا يتيح الكاميرا. افتح الرابط في Chrome أو Safari محدّث.';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return 'إذن الكاميرا مرفوض. افتح إعدادات الموقع واسمح باستخدام الكاميرا، ثم أعد المحاولة.';
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'لم نعثر على كاميرا متاحة على هذا الجهاز.';
    if (name === 'NotReadableError' || name === 'TrackStartError') return 'الكاميرا مشغولة بتطبيق آخر. أغلق التطبيقات التي تستخدمها ثم أعد المحاولة.';
    if (name === 'OverconstrainedError') return 'تعذّر اختيار الكاميرا الخلفية. جرّب إعادة المحاولة أو متصفحاً آخر.';
    if (name === 'AbortError') return 'تم إيقاف تشغيل الكاميرا قبل اكتماله. حاول مرة ثانية.';
    return 'تعذّر تشغيل الكاميرا. تأكد من صلاحيات الموقع وأغلق أي تطبيق يستخدم الكاميرا.';
  }
  async function stopAR() {
    arStarted = false; starting = false; targetVisible = false;
    if (scene && scene.systems && scene.systems['mindar-image-system']) {
      try { scene.systems['mindar-image-system'].stop(); } catch (error) { debug(`Camera stop: ${error.message}`); }
    }
    arStarted = false;
    starting = false;
    targetVisible = false;
    window.TareqAnimation?.hide();
    window.TareqBubbles?.hide();
    $('questionButton').disabled = true;
    // MindAR owns its stream; do not open or stop a second getUserMedia stream.
  }
  async function startAR() {
    if (starting || arStarted || ending) return;
    if (sessionAttempted) { resetExperience(); return; }
    sessionAttempted = true;
    starting = true;
    window.TareqAnimation?.prepare();
    $('cameraError').classList.add('hidden');
    $('retryButton').disabled = true;
    $('startButton').disabled = true;
    setLoading(true, 'نحضّر الكاميرا...');
    setStatus('اسمح للكاميرا بالعمل، ثم وجّهها نحو طارق.');
    try {
      if (!window.isSecureContext) throw Object.assign(new Error('HTTPS required'), { name: 'InsecureContextError' });
      const glProbe = document.createElement('canvas');
      const probeContext = glProbe.getContext('webgl2') || glProbe.getContext('webgl');
      if (!probeContext) throw new Error('هذا الجهاز أو المتصفح لا يوفّر WebGL المطلوب لتشغيل الواقع المعزز.');
      probeContext.getExtension('WEBGL_lose_context')?.loseContext();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('Camera API unavailable'), { name: 'NotSupportedError' });
      if (!window.AFRAME) throw new Error('تعذّر تحميل A-Frame. تحقق من اتصال الإنترنت ثم حدّث الصفحة.');
      await waitForScene();
      if (!scene.systems || !scene.systems['mindar-image-system']) throw new Error('لم يتم تسجيل mindar-image-system في مشهد A-Frame. تحقق من تحميل نسخة MindAR المتوافقة.');
      const targetCheck = await fetch(config.targetPath || 'assets/targets/tareq.mind', { method: 'HEAD', cache: 'no-store' });
      if (!targetCheck.ok) throw new Error(`ملف صورة التتبع غير متاح (${targetCheck.status}). تحقق من assets/targets/tareq.mind.`);
      // MindAR is the sole camera owner. Its own start() requests and attaches the video stream.
      const readyPromise = waitForARReady();
      await Promise.all([startMindARWithRearCamera(scene.systems['mindar-image-system']), readyPromise]);
      const video = Array.from(document.querySelectorAll('video')).find(v => v.srcObject && typeof v.srcObject.getVideoTracks === 'function' && v.srcObject.getVideoTracks().length > 0);
      if (!video) throw new Error('بدأ MindAR دون إنشاء عنصر فيديو للكاميرا.');
      video.classList.add('mindar-video');
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.muted = true;
      video.autoplay = true;
      // Check actual video readiness; do not treat start() resolution alone as proof of a visible feed.
      await new Promise((resolve, reject) => {
        if (video.readyState >= 2 && video.videoWidth > 0) return resolve();
        const timer = setTimeout(() => reject(new Error('لم تصل صورة الكاميرا خلال 10 ثوانٍ.')), 10000);
        const ready = () => { if (video.videoWidth > 0) { clearTimeout(timer); cleanup(); resolve(); } };
        const fail = () => { clearTimeout(timer); cleanup(); reject(new Error('تعذّر قراءة فيديو الكاميرا.')); };
        const cleanup = () => { video.removeEventListener('loadeddata', ready); video.removeEventListener('playing', ready); video.removeEventListener('error', fail); };
        video.addEventListener('loadeddata', ready); video.addEventListener('playing', ready); video.addEventListener('error', fail);
      });
      arStarted = true;
      setLoading(false);
      if (!targetVisible) {setStatus('وجّه الكاميرا نحو صورة طارق على اللوحة.');
      $('instruction').textContent = 'حرّك هاتفك ببطء حتى يتعرّف على صورة طارق.';}
      else {$('questionButton').disabled=false; window.TareqBubbles?.show(); window.TareqAnimation?.show();}
      const track = video.srcObject && video.srcObject.getVideoTracks && video.srcObject.getVideoTracks()[0];
      const facing = track && track.getSettings ? track.getSettings().facingMode : 'unknown';
      debug(`Video active: ${video.videoWidth}×${video.videoHeight}; facingMode=${facing || 'unknown'}`);
    } catch (error) {
      console.error('[Tareq AR] Camera startup failed:', error);
      await stopAR();
      const readableError = error.name === 'InsecureContextError' ? explainCameraError(error) : (error.name === 'Error' && error.message ? error.message : explainCameraError(error));
      cameraError(readableError);
      debug(`${error.name || 'Error'}: ${error.message}`);
    } finally {
      starting = false;
      $('startButton').disabled = false;
      $('retryButton').disabled = false;
    }
  }

  // MindAR 1.2.5 may retain controller / target state after stop(). A fresh page
  // releases all old timers, workers and video textures, while preserving browser stars.
  function resetExperience() {
    if(ending) return;
    ending=true; stopAR(); window.location.reload();
  }
  $('startButton').addEventListener('click', () => { show('arScreen'); startAR(); });
  $('retryButton').addEventListener('click', resetExperience);
  $('closeButton').addEventListener('click', resetExperience);
  target.addEventListener('targetFound', () => {
    if (ending || arScreen.classList.contains('hidden') || (!starting && !arStarted)) return;
    targetVisible = true;
    setStatus('لقينا طارق! أهلاً بالمبدعين! ✨');
    $('instruction').textContent = 'طارق صار جاهز يسألك سؤالاً!';
    $('questionButton').disabled = !arStarted;
    window.TareqBubbles?.show();
    window.TareqAnimation?.show();
    debug('targetFound: targetIndex 0');
  });
  target.addEventListener('targetLost', () => {
    if (ending || arScreen.classList.contains('hidden') || (!starting && !arStarted)) return;
    targetVisible = false;
    window.TareqAnimation?.hide();
    window.TareqBubbles?.hide();
    setStatus('اختفت الصورة — رجّع الكاميرا نحو طارق.');
    $('instruction').textContent = 'خلّي صورة طارق ظاهرة داخل إطار الكاميرا.';
    $('questionButton').disabled = true;
    debug('targetLost: targetIndex 0');
  });
  $('questionButton').addEventListener('click', async () => {
    if (!targetVisible || !arStarted) return;
    $('formMessage').textContent = '';
    await stopAR();
    show('shareScreen');
    $('idea').focus({ preventScroll: true });
  });
  $('backButton').addEventListener('click', resetExperience);
  $('againButton').addEventListener('click', resetExperience);
  function updateCount() { $('count').textContent = String($('idea').value.length); }
  $('idea').addEventListener('input', updateCount);

  function jsonpSubmit(url, params) {
    return new Promise((resolve, reject) => {
      const callbackName = `tareqCallback_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const script = document.createElement('script');
      const timeout = setTimeout(cleanupAndReject, 15000);
      function cleanup() { clearTimeout(timeout); delete window[callbackName]; script.remove(); }
      function cleanupAndReject() { cleanup(); reject(new Error('انتهت مهلة الاتصال. تحقق من الإنترنت وحاول مرة ثانية.')); }
      window[callbackName] = (result) => { cleanup(); resolve(result); };
      const query = new URLSearchParams({ ...params, callback: callbackName });
      script.src = `${url}${url.includes('?') ? '&' : '?'}${query.toString()}`;
      script.onerror = () => { cleanup(); reject(new Error('تعذّر الاتصال بخدمة حفظ المشاركات.')); };
      document.head.appendChild(script);
    });
  }
  $('sendButton').addEventListener('click', async () => {
    const idea = $('idea').value.trim();
    const message = $('formMessage');
    if (requestInFlight) return;
    if (!idea) { message.textContent = 'اكتب فكرتك أولاً 😊'; return; }
    if (idea.length > 140) { message.textContent = 'خلّي فكرتك 140 حرفاً أو أقل.'; return; }
    if ($('website').value.trim()) { message.textContent = 'تعذّر إرسال المشاركة.'; return; }
    const endpoint = config.submitUrl;
    if (!endpoint) { message.textContent = 'خدمة حفظ الأفكار غير مربوطة بعد. أضف رابط Apps Script في الإعدادات.'; return; }
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec(?:\?.*)?$/.test(endpoint)) { message.textContent = 'رابط الحفظ في الإعدادات غير صالح.'; return; }
    if (Date.now() - lastSubmitAt < 4000) { message.textContent = 'انتظر قليلاً قبل إرسال فكرة أخرى.'; return; }
    requestInFlight = true;
    if (!pendingSubmissionId || pendingIdea !== idea) { pendingSubmissionId = randomToken() + randomToken(); pendingIdea = idea; }
    $('sendButton').disabled = true;
    message.textContent = 'عم نحفظ فكرتك...';
    try {
      const result = await jsonpSubmit(endpoint, { idea, honeypot: $('website').value, submissionId: pendingSubmissionId, visitorToken });
      if (!result || result.ok !== true) throw new Error((result && result.message) || 'لم يتم تأكيد حفظ المشاركة.');
      lastSubmitAt = Date.now();
      pendingSubmissionId = '';
      pendingIdea = '';
      $('idea').value = '';
      updateCount();
      show('successScreen');
    } catch (error) {
      console.error('[Tareq AR] Submission failed:', error);
      message.textContent = error.message || 'ما قدرنا نحفظ المشاركة. حاول مرة ثانية.';
    } finally {
      requestInFlight = false;
      $('sendButton').disabled = false;
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && arStarted) stopAR();
    else if (!document.hidden && !arStarted && !starting && !arScreen.classList.contains('hidden')) {
      cameraError('تم إيقاف الكاميرا عند مغادرة الصفحة. اضغط «حاول مرة ثانية» للمتابعة.');
    }
  });
  window.addEventListener('pagehide', stopAR);
  window.addEventListener('pageshow', event => {if(event.persisted && sessionAttempted) resetExperience();});
  scene.addEventListener('loaded', () => { sceneReady = true; debug('A-Frame scene loaded'); }, { once: true });
  scene.addEventListener('arReady', () => { debug('MindAR arReady: target database initialized'); });
  scene.addEventListener('arError', (event) => { cameraError('تعذّر تهيئة تتبّع الصورة. تأكد من اتصال الإنترنت وسلامة ملف tareq.mind ثم أعد المحاولة.'); debug(`MindAR arError: ${JSON.stringify(event.detail || {})}`); });
  scene.addEventListener('renderstart', () => debug('WebGL renderer started'), { once: true });
  window.addEventListener('error', (event) => debug(`JS error: ${event.message}`));
  window.addEventListener('unhandledrejection', (event) => debug(`Promise rejection: ${event.reason}`));
})();
