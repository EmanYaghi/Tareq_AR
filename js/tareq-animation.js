/* Real H.264 MP4 playback. The left half contains RGB, the right half its alpha.
   Decode via HTMLVideoElement and composite in a canvas, then upload one RGBA
   texture to A-Frame. No sprite atlases or VideoTexture-specific shaders. */
(() => {
  'use strict';
  if (!window.AFRAME) return;
  const T = AFRAME.THREE;
  const W=384,H=540, INTERVAL=1000/24;
  AFRAME.registerComponent('tareq-animation', {
    schema:{src:{type:'string'},height:{type:'number',default:1.05}},
    init() {
      const video=this.video=document.createElement('video');
      video.id='tareqAnimationVideo'; video.muted=true; video.defaultMuted=true;
      video.playsInline=true; video.loop=true; video.preload='auto';
      video.setAttribute('muted',''); video.setAttribute('playsinline','');
      video.setAttribute('webkit-playsinline',''); video.setAttribute('aria-hidden','true');
      video.disablePictureInPicture=true; video.tabIndex=-1;
      // Keep the decoder attached to the document and in the viewport; not display:none.
      video.style.cssText='position:fixed;left:8px;top:8px;width:16px;height:16px;opacity:0.01;pointer-events:none;z-index:2';
      document.body.appendChild(video);
      const raw=this.raw=document.createElement('canvas');raw.width=W*2;raw.height=H;
      this.rawCtx=raw.getContext('2d',{willReadFrequently:true});
      const canvas=this.canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
      this.ctx=canvas.getContext('2d',{alpha:true}); this.output=this.ctx.createImageData(W,H);
      this.texture=new T.CanvasTexture(canvas);this.texture.minFilter=T.LinearFilter;this.texture.magFilter=T.LinearFilter;this.texture.generateMipmaps=false;
      if(T.SRGBColorSpace && 'colorSpace' in this.texture)this.texture.colorSpace=T.SRGBColorSpace;
      else if(T.sRGBEncoding)this.texture.encoding=T.sRGBEncoding;
      this.material=new T.MeshBasicMaterial({map:this.texture,transparent:true,alphaTest:.015,depthWrite:false,side:T.DoubleSide,toneMapped:false});
      this.geometry=new T.PlaneGeometry(this.data.height*W/H,this.data.height);
      this.mesh=new T.Mesh(this.geometry,this.material);this.mesh.visible=false;this.el.setObject3D('mesh',this.mesh);
      this.active=false;this.disposed=false;this.warmed=false;this.pending=null;this.lastAttempt=-Infinity;
      this.lastMedia=-1;this.lastDraw=-Infinity;this.lastAdvance=0;this.hasFrame=false;this.lastRecover=-Infinity;
      this.setRetry=visible=>document.getElementById('animationRetry')?.classList.toggle('hidden',!visible);
      const fallback=this.fallback=new Image();
      fallback.onload=()=>{if(!this.hasFrame&&!this.disposed){this.ctx.clearRect(0,0,W,H);this.ctx.drawImage(fallback,0,0,W,H);this.texture.needsUpdate=true;this.hasFrame=true;this.mesh.visible=this.active;}};
      fallback.src='assets/character/tareq-animation-fallback.png';
      this.draw=()=>{
        if(this.disposed||video.readyState<2||!video.videoWidth||!video.videoHeight)return false;
        if(video.videoWidth/video.videoHeight<1.1){this.setRetry(this.active);return false;}
        try {
          this.rawCtx.drawImage(video,0,0,W*2,H);
          const packed=this.rawCtx.getImageData(0,0,W*2,H).data,out=this.output.data;
          for(let y=0;y<H;y++){
            let l=y*W*8,r=l+W*4,d=y*W*4;
            for(let x=0;x<W;x++,l+=4,r+=4,d+=4){
              out[d]=packed[l];out[d+1]=packed[l+1];out[d+2]=packed[l+2];
              // H.264 alpha is grayscale; remove near-black and near-white coding noise.
              out[d+3]=Math.max(0,Math.min(255,(packed[r]*.299+packed[r+1]*.587+packed[r+2]*.114-6)*255/243));
            }
          }
          this.ctx.putImageData(this.output,0,0);this.texture.needsUpdate=true;this.hasFrame=true;this.mesh.visible=this.active;
          return true;
        }catch(error){console.warn('[Tareq AR] MP4 frame error:',error);this.setRetry(this.active);return false;}
      };
      this.shouldPlay=()=>!this.disposed&&!document.hidden&&(this.active||this.warmed)&&!document.getElementById('arScreen')?.classList.contains('hidden');
      // Never assign this.play: A-Frame wraps it to register tick() with the scene.
      this.startVideo=(gesture=false)=>{
        if(this.disposed||document.hidden||(!gesture&&!this.shouldPlay()))return;
        const now=performance.now();
        if(!gesture&&(this.pending||now-this.lastAttempt<1200))return;
        if(video.error){try{video.load();}catch(_){}}
        video.muted=true;this.lastAttempt=now;
        let p;try{p=video.play();}catch(error){this.setRetry(this.active);return;}
        const request=Promise.resolve(p);this.pending=request;
        request.then(()=>{if(this.disposed||!this.shouldPlay()){video.pause();return;}if(this.active&&video.readyState>=2)this.draw();})
          .catch(error=>{if(!this.disposed&&this.active){this.setRetry(true);console.warn('[Tareq AR] MP4 play:',error.name);}})
          .finally(()=>{if(this.pending===request)this.pending=null;});
      };
      this.onData=()=>{if(this.active)this.draw();};
      this.onError=()=>{console.warn('[Tareq AR] MP4 error:',video.error);if(this.active)this.setRetry(true);};
      video.addEventListener('loadeddata',this.onData);video.addEventListener('error',this.onError);
      video.src=this.data.src;video.load();
      // prepare() is called synchronously from the Start button before camera permissions.
      this.prepare=()=>{this.warmed=true;this.startVideo(true);};
      this.show=()=>{
        if(!this.active){this.active=true;this.warmed=true;this.lastMedia=-1;this.lastAdvance=performance.now();this.el.setAttribute('visible',true);this.mesh.visible=this.hasFrame;this.draw();}
        this.startVideo();
      };
      // Keep a muted decoder warm across short tracking losses, not across page changes.
      this.hide=()=>{this.active=false;this.mesh.visible=false;this.el.setAttribute('visible',false);this.setRetry(false);};
      this.stop=()=>{this.hide();this.warmed=false;video.pause();};
      this.retry=()=>{if(this.active){this.lastAdvance=performance.now();this.lastAttempt=-Infinity;this.startVideo(true);}};
      this.onRetryClick=event=>{if(event.target.closest?.('#animationRetry'))this.retry();};
      document.addEventListener('click',this.onRetryClick);
      this.onVisibility=()=>{if(document.hidden)video.pause();else if(this.shouldPlay())this.startVideo();};
      document.addEventListener('visibilitychange',this.onVisibility);
      this.onPageHide=()=>this.stop();window.addEventListener('pagehide',this.onPageHide);
      this.observer=new MutationObserver(()=>{if(document.getElementById('arScreen')?.classList.contains('hidden'))this.stop();});
      const screen=document.getElementById('arScreen');if(screen)this.observer.observe(screen,{attributes:true,attributeFilter:['class']});
      window.TareqAnimation=Object.freeze({show:this.show,hide:this.hide,prepare:this.prepare,stop:this.stop});
    },
    pause(){
      if(this.video)this.video.pause();
    },
    tick(){
      if(!this.shouldPlay())return;
      const v=this.video,now=performance.now();
      if(this.pending&&now-this.lastAttempt>5000)this.pending=null;
      if(!this.active)return;
      if(v.readyState>=2&&v.currentTime!==this.lastMedia&&now-this.lastDraw>=INTERVAL){
        if(this.draw()){this.lastDraw=now;this.lastMedia=v.currentTime;this.lastAdvance=now;if(!v.paused)this.setRetry(false);}
      }
      if(v.paused||v.ended||now-this.lastAdvance>2000){
        if(now-this.lastAdvance>3500)this.setRetry(true);
        if(!v.paused&&now-this.lastAdvance>3500&&now-this.lastRecover>5000){
          this.lastRecover=now;try{v.pause();if(v.readyState>=1)v.currentTime=(v.currentTime+.08)%(v.duration||5);}catch(_){}
        }
        this.startVideo();
      }
    },
    remove(){
      this.stop();this.disposed=true;this.observer.disconnect();this.fallback.onload=null;
      document.removeEventListener('click',this.onRetryClick);document.removeEventListener('visibilitychange',this.onVisibility);window.removeEventListener('pagehide',this.onPageHide);
      this.video.removeEventListener('loadeddata',this.onData);this.video.removeEventListener('error',this.onError);this.video.removeAttribute('src');this.video.load();this.video.remove();
      this.el.removeObject3D('mesh');this.texture.dispose();this.material.dispose();this.geometry.dispose();if(window.TareqAnimation?.show===this.show)delete window.TareqAnimation;
    }
  });
})();
