(() => {
  'use strict';
  const section = document.getElementById('xetlo-motion');
  if (!section) return;
  const video = section.querySelector('video');
  const button = section.querySelector('button');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  let visible = false, loaded = false, userPaused = false, failed = false;
  let playToken = 0, timer;
  video.muted = true;
  const allowed = () => !motion.matches && !connection?.saveData && !failed;
  const cancel = () => { ++playToken; clearTimeout(timer); video.pause(); };
  function fallback(permanent = false) {
    if (permanent) failed = true;
    cancel(); section.classList.remove('is-playing'); button.hidden = true;
  }
  function sync() {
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
    video.play().catch(() => { if (token === playToken) fallback(); });
  }
  video.addEventListener('playing', () => {
    clearTimeout(timer);
    if (!allowed() || !visible || document.hidden || userPaused) { cancel(); return; }
    section.classList.add('is-playing'); button.hidden = false; button.textContent = 'Pause animation';
  });
  video.addEventListener('error', () => fallback(true));
  button.addEventListener('click', () => {
    userPaused = !userPaused;
    button.textContent = userPaused ? 'Play animation' : 'Pause animation';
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
