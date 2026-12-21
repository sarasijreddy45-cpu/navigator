(() => {
  const globe = document.querySelector('[data-vanta-effect="globe"]');
  const background = globe || document.querySelector('.vanta-background');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const smallScreen = window.matchMedia('(max-width: 580px)');
  let effect;
  function destroy() {
    if (effect) { effect.destroy(); effect = null; }
    globe?.classList.remove('is-globe-active');
  }
  function update() {
    destroy();
    const factory = globe ? window.VANTA?.GLOBE : window.VANTA?.NET;
    if (!background || reducedMotion.matches || (!globe && smallScreen.matches) || !factory || !window.THREE) return;
    try {
      const options = globe ? {
        mouseControls: true,
        touchControls: false,
        gyroControls: false,
        backgroundColor: 0x142a50,
        color: 0x82b4ff,
        color2: 0xf39a72,
        size: 1.05,
        scaleMobile: 1.5
      } : {
        mouseControls: false,
        touchControls: false,
        gyroControls: false,
        backgroundColor: 0x142a50,
        color: 0x688ec6,
        points: 7,
        maxDistance: 19,
        spacing: 19,
        showDots: true
      };
      effect = factory({
        el: background,
        THREE: window.THREE,
        ...options
      });
      globe?.classList.add('is-globe-active');
    } catch {
      // The CSS background remains visible when WebGL is unavailable.
    }
  }
  update();
  reducedMotion.addEventListener?.('change', update);
  smallScreen.addEventListener?.('change', update);
  window.addEventListener('pagehide', destroy);
  window.addEventListener('pageshow', event => { if (event.persisted) update(); });
})();
