'use strict';
(() => {
  const reveal = hash => {
    const id = hash?.slice(1);
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;
    const parent = target.closest('details[data-doc]');
    if (parent) parent.open = true;
  };
  document.addEventListener('click', e => {
    const link=e.target.closest('a[href^="#"]');
    if (link) reveal(link.hash);
  });
  addEventListener('hashchange',()=>reveal(location.hash));
  reveal(location.hash);
  if(location.hash) requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView());
})();

/* Start only when the illustration is visible. The rest of the page is
   usable from its first paint, and static values remain in the DOM. */
(() => {
  const visual = document.querySelector('.front-visual');
  const replay = document.querySelector('#replayIntro');
  const pause = document.querySelector('#pauseIntro');
  if (!visual || !replay || !pause || !('IntersectionObserver' in window)) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let played = false, timer = null;
  const stop = () => {
    clearTimeout(timer); visual.classList.remove('intro-playing'); pause.disabled = true;
  };
  const play = () => {
    stop();
    if (reduce.matches || document.hidden) return;
    played = true;
    // Restart the CSS timeline for an explicit replay.
    void visual.offsetWidth;
    visual.classList.add('intro-playing');
    pause.disabled = false;
    timer = setTimeout(stop, 2500);
  };
  function supportsMotion() {
    replay.hidden = pause.hidden = reduce.matches;
    if (reduce.matches) stop();
  }
  supportsMotion();
  reduce.addEventListener('change', supportsMotion);
  replay.addEventListener('click', play);
  pause.addEventListener('click', () => { played = true; stop(); replay.focus({preventScroll:true}); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  const observer = new IntersectionObserver(entries => {
    if (played || reduce.matches || document.hidden) return;
    if (entries.some(e => e.isIntersecting && e.intersectionRatio >= .18)) {
      play();
      if (played) observer.disconnect();
    }
  }, {threshold: [.18]});
  observer.observe(visual);
})();

/* Small meaningful transitions around real content, not hidden sections. */
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const nav = Array.from(document.querySelectorAll('#navLinks a[href^="#"]'));
  const anchors = [ ['top', 'top'], ['demo','demo'], ['start-testing','start-testing'], ['technical','technical'] ];
  let latest, pending = false;
  const active = () => {
    pending=false;
    const offset = 145;
    let section = 'top';
    for (const [id,key] of anchors) {
      if (document.getElementById(id).getBoundingClientRect().top <= offset) section=key;
    }
    if (section === latest) return;
    latest=section;
    nav.forEach(a=>{
      if (a.hash===('#'+section)) a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    });
  };
  const queue=()=>{if(!pending){pending=true;requestAnimationFrame(active)}};
  window.addEventListener('scroll',queue,{passive:true});
  window.addEventListener('resize',queue);
  window.addEventListener('hashchange',queue);
  document.addEventListener('toggle',queue,true);
  active();
  if ('IntersectionObserver' in window && !reduced.matches) {
    const observe = new IntersectionObserver(entries => {
      for(const entry of entries) if(entry.isIntersecting) {
        if(!reduced.matches) entry.target.classList.add('section-entered');
        observe.unobserve(entry.target);
      }
    },{threshold:.12});
    document.querySelectorAll('.section-heading,.feature-heading').forEach(el=>observe.observe(el));
  }
  document.querySelectorAll('.feature-grid article').forEach(card => {
    let timer;
    card.addEventListener('pointerdown', e => {
      if(e.pointerType!=='touch' || reduced.matches) return;
      card.classList.add('is-tapped');
      clearTimeout(timer);timer=setTimeout(()=>card.classList.remove('is-tapped'),320);
    },{passive:true});
    // Avoid a no-op hover-only UI: the link opens the correct existing
    // reference case, not the last-selected case for a different feature.
    card.querySelector('[data-case-link]')?.addEventListener('click',e=>{
      const id=e.currentTarget.dataset.caseLink;
      document.querySelector('[data-case="'+id+'"]')?.click();
    });
  });
  const result=document.querySelector('#replayResult');
  if (!result) return;
  let last = [document.querySelector('#actualTotal')?.textContent,document.querySelector('#currency')?.textContent,document.querySelector('#verdict')?.textContent].join('|');
  let timer;
  const feedback=()=>{
    const now = [document.querySelector('#actualTotal')?.textContent,document.querySelector('#currency')?.textContent,document.querySelector('#verdict')?.textContent].join('|');
    if(last===now)return; last=now;
    result.dataset.verdict=document.querySelector('#verdict').textContent;
    clearTimeout(timer); result.classList.remove('result-changed');
    if(reduced.matches)return;
    void result.offsetWidth;
    result.classList.add('result-changed');
    timer=setTimeout(()=>result.classList.remove('result-changed'),570);
  };
  const observeResult=new MutationObserver(feedback);
  // Watch exact text results already produced by Xetlo; no counters to invent.
  for (const id of ['actualTotal','currency','verdict']) {
    observeResult.observe(document.getElementById(id),{childList:true,characterData:true,subtree:true});
  }
  reduced.addEventListener('change',()=>{if(reduced.matches){clearTimeout(timer);result.classList.remove('result-changed')}});
})();
