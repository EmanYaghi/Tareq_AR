/* Transparent H.264 character video: RGB at left, alpha mask at right.
 * No new camera stream, no tracking changes, no dependency on WebM alpha. */
(() => {
  'use strict';
  if (!window.AFRAME) return;
  const T = AFRAME.THREE;
  AFRAME.registerComponent('tareq-animation', {
    schema: { src: {type: 'string'}, height: {type: 'number', default: 1.05} },
    init() {
      const video = this.video = document.createElement('video');
      video.id = 'tareqAnimationVideo';
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.loop = true;
      video.preload = 'auto';
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.setAttribute('aria-hidden', 'true');
      video.tabIndex = -1;
      video.style.cssText = 'position:fixed;left:0;top:0;width:4px;height:4px;opacity:.01;pointer-events:none;z-index:0';
      document.body.appendChild(video);
      this.texture = new T.VideoTexture(video);
      this.texture.minFilter = T.LinearFilter;
      this.texture.magFilter = T.LinearFilter;
      this.texture.generateMipmaps = false;
      this.material = new T.ShaderMaterial({
        uniforms: { frame: { value: this.texture } },
        vertexShader: 'varying vec2 vUV; void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: `uniform sampler2D frame; varying vec2 vUV;
          void main(){
            float x=clamp(vUV.x,0.001,0.999)*0.5;
            vec3 rgb=texture2D(frame,vec2(x,vUV.y)).rgb;
            vec3 m=texture2D(frame,vec2(0.5+x,vUV.y)).rgb;
            float a=smoothstep(0.025,0.975,dot(m,vec3(0.299,0.587,0.114)));
            if(a<0.015) discard;
            gl_FragColor=vec4(rgb,a);
          }`,
        transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false
      });
      this.geometry = new T.PlaneGeometry(this.data.height * 512/720, this.data.height);
      this.mesh = new T.Mesh(this.geometry, this.material);
      this.mesh.visible = false;
      this.el.setObject3D('mesh', this.mesh);
      this.active = false;
      this.generation = 0;
      this.lastTime = -1; this.lastProgress = 0; this.lastAttempt = 0;
      this.playPending = false;
      const retryButton = document.getElementById('animationRetry');
      this.setRetry = visible => retryButton?.classList.toggle('hidden', !visible);
      // The original video first frame is a safe static fallback while decoding.
      this.fallbackReady=false;
      this.fallback = new T.TextureLoader().load('assets/character/tareq-animation-fallback.png', () => {
        this.fallbackReady=true;
        if (this.active && (video.readyState < 2 || video.paused)) this.useFallback();
      });
      this.fallbackMaterial = new T.MeshBasicMaterial({map:this.fallback,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false});
      this.useFallback = () => {this.mesh.material=this.fallbackMaterial;this.mesh.visible=this.fallbackReady;};
      this.onFrame = () => {
        if (!this.active || video.readyState < 2) return;
        this.mesh.material=this.material; this.mesh.visible=true; this.texture.needsUpdate=true;
        if(!video.paused) this.setRetry(false);
      };
      this.onError = () => { if(this.active){this.useFallback();this.setRetry(true);} console.warn('[Tareq AR] Character video error',video.error); };
      this.tryPlay = (gesture=false) => {
        if (document.hidden || (!this.active && !gesture)) return;
        if (!gesture && (this.playPending || Date.now()-this.lastAttempt<1200)) return;
        this.lastAttempt=Date.now(); const generation=this.generation;
        video.muted=true; video.defaultMuted=true;
        if(video.error){try{video.load();}catch(_){}}
        let promise;
        try {promise=video.play();} catch(error){if(this.active)this.setRetry(true);return;}
        this.playPending=true;
        Promise.resolve(promise).then(()=>{
          if(generation!==this.generation) {if(!this.active)video.pause();return;}
          if(this.active){this.lastProgress=Date.now();this.onFrame();}
        }).catch(()=>{if(this.active && generation===this.generation){this.useFallback();this.setRetry(true);}}).finally(()=>{this.playPending=false;});
      };
      video.addEventListener('loadeddata',this.onFrame);
      video.addEventListener('playing',this.onFrame);
      video.addEventListener('error',this.onError);
      video.src=this.data.src;
      this.prepare = () => {this.tryPlay(true);};
      this.show = () => {
        if(!this.active){this.active=true;++this.generation;this.lastTime=-1;this.lastProgress=Date.now();this.el.setAttribute('visible',true);this.useFallback();}
        this.onFrame(); this.tryPlay();
      };
      this.hide = () => {
        this.active=false;++this.generation;this.mesh.visible=false;this.el.setAttribute('visible',false);video.pause();this.setRetry(false);this.lastAttempt=0;this.playPending=false;
      };
      this.retry = () => {if(this.active)this.tryPlay(true);};
      this.retryButton=retryButton;
      retryButton?.addEventListener('click',this.retry);
      document.addEventListener('pointerup',this.retry);
      this.onVisibility=()=>{if(!document.hidden && this.active)this.tryPlay();};
      document.addEventListener('visibilitychange',this.onVisibility);
      window.TareqAnimation=Object.freeze({show:this.show,hide:this.hide,prepare:this.prepare});
    },
    tick() {
      if(!this.active || document.hidden) return;
      const v=this.video, now=Date.now();
      if(this.playPending && now-this.lastAttempt>4500) this.playPending=false;
      if(v.readyState>=2 && v.currentTime!==this.lastTime){this.lastTime=v.currentTime;this.lastProgress=now;this.onFrame();}
      if(v.paused || v.ended || now-this.lastProgress>2200){
        if(!v.paused && now-this.lastProgress>2200 && now-this.lastAttempt>1500){try{v.pause();if(v.readyState>=1)v.currentTime=(v.currentTime+.05)%(v.duration||5);}catch(_){}}
        this.tryPlay();
        if(now-this.lastProgress>3500){this.useFallback();this.setRetry(true);}
      }
    },
    remove() {
      this.hide();
      document.removeEventListener('pointerup', this.retry);
      this.retryButton?.removeEventListener('click', this.retry);
      document.removeEventListener('visibilitychange',this.onVisibility);
      this.fallback.dispose(); this.fallbackMaterial.dispose();
      this.video.removeEventListener('loadeddata', this.onFrame);
      this.video.removeEventListener('playing', this.onFrame);
      this.video.removeEventListener('error', this.onError);
      this.video.removeAttribute('src');
      this.video.load();
      this.video.remove();
      this.el.removeObject3D('mesh');
      this.texture.dispose(); this.material.dispose(); this.geometry.dispose();
      if (window.TareqAnimation?.show === this.show) delete window.TareqAnimation;
    }
  });
})();
