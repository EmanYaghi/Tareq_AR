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
      video.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;z-index:-1';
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
      this.onFrame = () => { if (this.active && video.readyState >= 2) this.mesh.visible = true; };
      this.onError = () => { this.mesh.visible = false; console.error('[Tareq AR] Character video error', video.error); };
      video.addEventListener('loadeddata', this.onFrame);
      video.addEventListener('playing', this.onFrame);
      video.addEventListener('error', this.onError);
      video.src = this.data.src;
      const credit = document.getElementById('animationCredit');
      this.show = () => {
        if (this.active) return;
        this.active = true;
        const generation = ++this.generation;
        this.el.setAttribute('visible', true);
        if (credit) credit.style.display = 'block';
        this.onFrame();
        const promise = video.play();
        if (promise && promise.catch) promise.catch(error => {
          if (this.active && this.generation === generation) console.warn('[Tareq AR] Video playback:', error);
        });
      };
      this.hide = () => {
        this.active = false;
        ++this.generation;
        this.mesh.visible = false;
        this.el.setAttribute('visible', false);
        video.pause();
        if (video.readyState >= 1) { try { video.currentTime = 0; } catch (_) {} }
        if (credit) credit.style.display = 'none';
      };
      // Retry a blocked muted playback on the next real user gesture.
      this.retry = () => { if (this.active && video.paused) video.play().catch(() => {}); };
      document.addEventListener('pointerup', this.retry);
      window.TareqAnimation = Object.freeze({ show: this.show, hide: this.hide });
    },
    remove() {
      this.hide();
      document.removeEventListener('pointerup', this.retry);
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
