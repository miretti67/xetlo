(() => {
  'use strict';
  const section = document.getElementById('xetlo-motion');
  if (!section) return;
  const video = section.querySelector('video');
  const frame = section.querySelector('.xetlo-motion-frame');
  const still = frame.querySelector('img');
  const button = section.querySelector('button');
  const state = section.querySelector('#walkthroughState');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  let visible = false, loaded = false, userPaused = false, failed = false;
  let playToken = 0, timer;
  let imageFailed = still.complete && still.naturalWidth === 0;
  const updateFrame = () => {
    still.hidden = imageFailed; frame.hidden = imageFailed && !section.classList.contains('is-playing');
    if (frame.hidden) state.textContent = 'Visual preview unavailable. Use the written steps above.';
    else if (motion.matches || connection?.saveData) state.textContent = 'Motion is off. Use the written steps or static preview.';
    else state.textContent = '20-second walkthrough, silent by default';
  };
  still.addEventListener('error', () => { imageFailed = true; updateFrame(); });
  still.addEventListener('load', () => { imageFailed = false; updateFrame(); });
  updateFrame();
  video.muted = true;
  const allowed = () => !motion.matches && !connection?.saveData && !failed;
  const label = () => { button.hidden = !allowed(); button.textContent = userPaused ? 'Play walkthrough' : 'Pause walkthrough'; updateFrame(); };
  label();
  const cancel = () => { ++playToken; clearTimeout(timer); video.pause(); };
  function fallback(permanent = false) {
    if (permanent) failed = true;
    cancel(); section.classList.remove('is-playing'); updateFrame(); label();
  }
  function sync() {
    label();
    if (!allowed()) { fallback(); return; }
    if (!visible || document.hidden || userPaused) { cancel(); return; }
    if (!loaded) {
      loaded = true;
      let supported = 0, errors = 0;
      for (const [src, type] of [['media/xetlo/azure-hero.webm','video/webm'],['media/xetlo/azure-hero.mp4','video/mp4']]) {
        if (!video.canPlayType(type)) continue;
        ++supported;
        const source = document.createElement('source');
        source.src = src; source.type = type;
        source.addEventListener('error', () => { if (++errors >= supported) fallback(true); });
        video.append(source);
      }
      if (!supported) { fallback(true); return; }
      video.load();
    }
    const token = ++playToken;
    clearTimeout(timer);
    timer = setTimeout(() => { if (token === playToken && video.paused) fallback(true); }, 6000);
    video.play().catch(() => { if (token === playToken) { userPaused = true; fallback(); } });
  }
  video.addEventListener('playing', () => {
    clearTimeout(timer);
    if (!allowed() || !visible || document.hidden || userPaused) { cancel(); return; }
    section.classList.add('is-playing'); updateFrame(); label();
  });
  video.addEventListener('error', () => fallback(true));
  button.addEventListener('click', () => {
    userPaused = !userPaused;
    label();
    sync();
  });
  motion.addEventListener?.('change', sync);
  connection?.addEventListener?.('change', sync);
  document.addEventListener('visibilitychange', sync);
  if (!('IntersectionObserver' in window)) return;
  const init = () => {
    new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting && entries[0].intersectionRatio >= .15;
      sync();
    }, {threshold: [.15]}).observe(section);
  };
  if (document.readyState === 'complete') init();
  else window.addEventListener('load', init, {once: true});
})();
