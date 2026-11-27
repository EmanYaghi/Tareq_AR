/* Tareq MP4 overlay. Independent of A-Frame component lifecycle and WebGL textures.
   Uses the same target projection as visitor-bubbles.js. */
(() => {
  'use strict';
  const VERSION = 'overlay-debug-20261127-1';
  const $ = id => document.getElementById(id);
  const screen = $('arScreen'), scene = $('arScene'), target = $('tareqTarget'), retry = $('animationRetry');
  const W=384,H=540, HW=1.05*W/H/2, HH=1.05/2;
  const video=document.createElement('video');
  video.id='tareqAnimationVideo'; video.muted=true; video.defaultMuted=true; video.playsInline=true; video.loop=true; video.preload='auto';
  video.setAttribute('muted',''); video.setAttribute('playsinline',''); video.setAttribute('webkit-playsinline',''); video.setAttribute('aria-hidden','true');
  video.disablePictureInPicture=true; video.tabIndex=-1;
  video.style.cssText='position:absolute;left:0;top:0;width:12px;height:12px;opacity:.02;pointer-events:none;z-index:2;';
  screen.appendChild(video);
  const canvas=document.createElement('canvas');canvas.id='tareqVideoOverlay';canvas.width=W;canvas.height=H;
  canvas.setAttribute('aria-hidden','true');
  canvas.style.cssText=`position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0;z-index:3;pointer-events:none;display:none;`;
  screen.appendChild(canvas);
  const ctx=canvas.getContext('2d',{alpha:true});
  const raw=document.createElement('canvas');raw.width=W*2;raw.height=H;
  const rctx=raw.getContext('2d',{willReadFrequently:true});const out=ctx.createImageData(W,H);
  let active=false,warm=false,frame=0,pending=null,lastAttempt=-Infinity,lastMedia=-1,lastDraw=-Infinity,lastAdvance=0,lastRecovery=-Infinity;
  let frames=0,hasFrame=false,projected=false,error='',playError='',projectionError='',test=false,debugTime=0;
  const debugMode=new URLSearchParams(location.search).get('arDebug')==='1';
  let debugPanel, debugOutput;
  function report(){return {version:VERSION,source:video.currentSrc||video.src,active,warm,screenVisible:!screen.classList.contains('hidden'),targetVisible:!!target.object3D?.visible,camera:!!scene.camera,projected,projectionError,readyState:video.readyState,networkState:video.networkState,paused:video.paused,time:Number(video.currentTime.toFixed(2)),duration:Number.isFinite(video.duration)?video.duration:null,size:`${video.videoWidth}x${video.videoHeight}`,frames,display:canvas.style.display,mediaError:video.error?`${video.error.code}: ${video.error.message}`:'',playError,error};}
  function updateDebug(){if(!debugOutput)return;debugOutput.textContent=JSON.stringify(report(),null,2);}
  if(debugMode){
    debugPanel=document.createElement('aside');debugPanel.style.cssText='position:fixed;left:4px;top:4px;max-width:min(94vw,400px);max-height:48vh;overflow:auto;z-index:10000;background:#001b;color:#fff;padding:8px;font:11px monospace;direction:ltr;';
    const header=document.createElement('div');header.textContent='Tareq MP4 diagnostics';
    const copy=document.createElement('button');copy.textContent='Copy report';copy.onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(report(),null,2));copy.textContent='Copied';}catch(_){copy.textContent='Select report to copy';}};
    const check=document.createElement('button');check.textContent='Test MP4 only';check.onclick=()=>{test=true;$('intro')?.classList.add('hidden');screen.classList.remove('hidden');$('loading')?.classList.add('hidden');$('cameraError')?.classList.add('hidden');active=true;warm=true;lastAdvance=performance.now();startVideo(true);ensureLoop();};
    const close=document.createElement('button');close.textContent='Hide';close.onclick=()=>{debugPanel.style.display='none';};
    debugOutput=document.createElement('pre');debugOutput.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;margin:4px 0;';
    debugPanel.append(header,copy,check,close,debugOutput);document.body.append(debugPanel);updateDebug();
    setInterval(updateDebug,600);
  }
  function showRetry(value){retry?.classList.toggle('hidden',!value);}
  const fallback=new Image();fallback.onload=()=>{if(!hasFrame){ctx.clearRect(0,0,W,H);ctx.drawImage(fallback,0,0,W,H);hasFrame=true;}};
  fallback.src='assets/character/tareq-animation-fallback.png';
  function draw(){
    if(video.readyState<2||!video.videoWidth||!video.videoHeight)return false;
    if(Math.abs(video.videoWidth/video.videoHeight-2*W/H)>.06){error='Unexpected packed MP4 dimensions';return false;}
    try{
      rctx.drawImage(video,0,0,W*2,H);const pixels=rctx.getImageData(0,0,W*2,H).data,d=out.data;
      for(let y=0;y<H;y++)for(let x=0,l=y*W*8,r=l+W*4,o=y*W*4;x<W;x++,l+=4,r+=4,o+=4){d[o]=pixels[l];d[o+1]=pixels[l+1];d[o+2]=pixels[l+2];d[o+3]=Math.max(0,Math.min(255,(pixels[r]*.299+pixels[r+1]*.587+pixels[r+2]*.114-6)*255/243));}
      ctx.putImageData(out,0,0);hasFrame=true;frames++;error='';return true;
    }catch(e){error=`Canvas: ${e.name}: ${e.message}`;return false;}
  }
  // Affine screen projection of the tracked plane; matches the center, scale,
  // rotation and foreshortening from the same A-Frame camera as the bubbles.
  function position(){
    projected=false;projectionError='';
    if(test){const r=screen.getBoundingClientRect(),s=Math.min(r.width*.7/W,r.height*.6/H);canvas.style.transform=`matrix(${s},0,0,${s},${(r.width-W*s)/2},${(r.height-H*s)/2})`;projected=true;return;}
    const T=window.AFRAME?.THREE,cam=scene.camera,obj=target.object3D;
    if(!T||!cam||!obj||!obj.visible){projectionError='Waiting for visible target and camera';return;}
    const rect=screen.getBoundingClientRect(),vrect=scene.canvas?.getBoundingClientRect()||rect;
    if(!vrect.width||!vrect.height){projectionError='Camera canvas has zero size';return;}
    obj.updateWorldMatrix(true,false);cam.updateWorldMatrix(true,false);
    function project(x,y){const p=new T.Vector3(x,y,.10).applyMatrix4(obj.matrixWorld).project(cam);return {x:vrect.left-rect.left+(p.x+1)*vrect.width/2,y:vrect.top-rect.top+(1-p.y)*vrect.height/2,z:p.z};}
    const a=project(-HW,.025+HH),b=project(HW,.025+HH),c=project(-HW,.025-HH);
    if(![a,b,c].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.z>=-1&&p.z<=1)){projectionError='Target outside camera depth range';return;}
    const m=[(b.x-a.x)/W,(b.y-a.y)/W,(c.x-a.x)/H,(c.y-a.y)/H,a.x,a.y];
    if(Math.abs(m[0]*m[3]-m[1]*m[2])<.000001){projectionError='Target projection is degenerate';return;}
    canvas.style.transform=`matrix(${m.join(',')})`;projected=true;
  }
  function allowed(){return !document.hidden&&!screen.classList.contains('hidden')&&(warm||active);}
  function startVideo(gesture=false){
    if(!allowed())return;const now=performance.now();if(!gesture&&(pending||now-lastAttempt<1200))return;
    video.muted=true;lastAttempt=now;
    if(video.error){try{video.load();}catch(_){}}
    let p;try{p=video.play();}catch(e){playError=`${e.name}: ${e.message}`;showRetry(active);return;}
    const request=Promise.resolve(p);pending=request;
    request.then(()=>{playError='';if(!allowed())video.pause();}).catch(e=>{playError=`${e.name}: ${e.message}`;if(active)showRetry(true);}).finally(()=>{if(pending===request)pending=null;});
  }
  function loop(now){
    frame=0;if(!allowed())return;
    if(pending&&now-lastAttempt>6000)pending=null;
    if(active){
      try{position();}catch(e){projected=false;projectionError=`${e.name}: ${e.message}`;}
      if(video.readyState>=2&&video.currentTime!==lastMedia&&now-lastDraw>=30){if(draw()){lastDraw=now;lastMedia=video.currentTime;lastAdvance=now;}}
      canvas.style.display=projected&&hasFrame?'block':'none';
      const stalled=now-lastAdvance>2500;
      showRetry(stalled||!!playError||!!video.error||!!error);
      if(stalled&&!video.paused&&now-lastRecovery>7000){lastRecovery=now;try{video.pause();if(video.readyState>=1)video.currentTime=(video.currentTime+.1)%(video.duration||5);}catch(_){}}
      if(video.paused||stalled)startVideo();
    }else if(video.paused)startVideo();
    if(now-debugTime>600){debugTime=now;updateDebug();}
    ensureLoop();
  }
  function ensureLoop(){if(!frame&&allowed())frame=requestAnimationFrame(loop);}
  function prepare(){warm=true;startVideo(true);ensureLoop();}
  function show(){if(!active){active=true;warm=true;lastAdvance=performance.now();lastMedia=-1;}startVideo();ensureLoop();}
  function hide(){active=false;projected=false;canvas.style.display='none';showRetry(false);}
  function stop(){hide();warm=false;test=false;cancelAnimationFrame(frame);frame=0;video.pause();}
  retry?.addEventListener('click',()=>{if(active){lastAdvance=performance.now();startVideo(true);ensureLoop();}});
  video.addEventListener('error',()=>{if(active)showRetry(true);updateDebug();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else if(allowed()){startVideo();ensureLoop();}});
  window.addEventListener('pagehide',stop);
  new MutationObserver(()=>{if(screen.classList.contains('hidden'))stop();}).observe(screen,{attributes:true,attributeFilter:['class']});
  // app.js calls these synchronously from the start button and tracking events.
  window.TareqAnimation=Object.freeze({prepare,show,hide,stop,diagnostics:report});
  video.src='assets/character/tareq-animation-packed.mp4?v=overlay1';video.load();
})();
