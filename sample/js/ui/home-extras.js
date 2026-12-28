(() => {
  'use strict';

  const D = window.DATA;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* 会期・会場は data/eventInfo.json（main.js の DATA_FILES には無いので
     自前で取りに行く）。取れなくてもページは落とさない。 */
  let EVENT = null;
  const eventReady = fetch('data/eventInfo.json')
    .then(r => r.ok ? r.json() : null)
    .then(j => { EVENT = j; })
    .catch(() => { EVENT = null; });

  function factsHTML(){
    const games = (D.GAMES || []).length;
    const e = EVENT || {};
    const cell = (label, value, note) => `
      <div class="b-fact">
        <dt>${esc(label)}</dt>
        <dd>${esc(value)}${note ? `<small>${esc(note)}</small>` : ''}</dd>
      </div>`;
    return cell('会期', e.period || '2026年9月', e.periodNote || '日程は決まり次第')
         + cell('会場', e.venue  || '幕張メッセ', e.booth || e.venueNote || '')
         + cell('出展', games ? `${games}本` : '調整中', '学生制作ゲーム');
  }

  /* --- スクロール連動チャットイントロ（index-b.html と同じロジック） --- */
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CHAT_GAP   = 14;
  const CHAT_SLIDE = 42;
  const easeChat = p => p * p * (3 - 2 * p);

  function measureChat(track){
    const cache = track.chatCache;
    cache.slotH = track.querySelector('.b-chat-slot').offsetHeight;
  }

  function renderChat(track){
    const { msgs, heights, sides, slotH } = track.chatCache;
    const rect = track.getBoundingClientRect();
    const scrolled = -rect.top;
    const progress = msgs.map((m, i) =>
      easeChat(Math.min(Math.max((scrolled - i * slotH) / slotH, 0), 1))
    );
    let cursor = 0;
    msgs.forEach((m, i) => {
      const p = progress[i];
      const slideX = (1 - p) * CHAT_SLIDE * sides[i];
      m.style.opacity = p;
      m.style.transform = `translate(${slideX}px, ${cursor}px)`;
      m.classList.toggle('on', p > 0.02);
      if (p > 0) cursor += (heights[i] + CHAT_GAP) * p;
    });
  }

  function mountChatIntro(track){
    if (track.dataset.chatMounted) return;
    track.dataset.chatMounted = '1';
    if (reduce){
      const section = track.closest('.b-chat-intro');
      if (section) section.classList.add('b-chat-intro--static');
      track.querySelectorAll('.b-chat-msg').forEach(m => m.classList.add('on'));
      return;
    }
    const msgs = [...track.querySelectorAll('.b-chat-msg')];
    track.chatCache = {
      msgs,
      heights: msgs.map(m => m.offsetHeight),
      sides: msgs.map(m => m.dataset.chatSide === 'r' ? 1 : -1),
    };
    measureChat(track);
    renderChat(track);
    addEventListener('scroll', () => renderChat(track), {passive:true});
    addEventListener('resize', () => { measureChat(track); renderChat(track); }, {passive:true});
  }

  function mountVoiceStage(stage){
    if (stage.dataset.voiceMounted) return;
    stage.dataset.voiceMounted = '1';
    const cycle = stage.querySelector('[data-voice-cycle]');
    const paras = cycle ? [...cycle.querySelectorAll('.voice-para')] : [];
    if (!cycle || !paras.length) return;
    const prevBtn = stage.querySelector('[data-voice-prev]');
    const nextBtn = stage.querySelector('[data-voice-next]');
    const countEl = stage.querySelector('[data-voice-count]');

    let idx = 0, locked = false, boxH = 0;

    function measure(){
      boxH = Math.max(0, ...paras.map(p => p.scrollHeight));
      cycle.style.height = boxH + 'px';
    }
    /* ドラッグ中に直接動かした transform/opacity/transition を必ずここで
       クリアする。これにより、通常送り（ボタン／キーボード）はもちろん
       ドラッグの確定・スナップバックの両方とも、この1関数だけで
       「クラスの切り替え」と「直前のドラッグ位置からの滑らかな復帰」を
       同時に処理できる（transition・transform変更が同フレームで走るので、
       直前の描画位置から新しいクラスの位置へアニメーションする）。 */
    function render(){
      paras.forEach((p, i) => {
        p.classList.toggle('on', i === idx);
        p.classList.toggle('before', i < idx);
        p.style.transform = '';
        p.style.opacity = '';
        p.style.transition = '';
      });
      if (countEl) countEl.textContent = `${idx + 1} / ${paras.length}`;
      if (prevBtn) prevBtn.disabled = idx === 0;
      if (nextBtn) nextBtn.disabled = idx === paras.length - 1;
    }
    /* dir: +1で次へ、-1で前へ。端まで来ていたら何もしない。戻り値は
       実際に移動できたかどうか（ドラッグのコミット判定に使う）。 */
    function go(dir){
      const n = idx + dir;
      if (n < 0 || n >= paras.length || locked) return false;
      idx = n;
      render();
      locked = true;
      setTimeout(() => { locked = false; }, reduce ? 120 : 480);
      return true;
    }

    prevBtn?.addEventListener('click', () => go(-1));
    nextBtn?.addEventListener('click', () => go(1));
    /* キーボード：文の箱にフォーカスがあるときだけ、左右キーで送る。
       上下キーは画面のスクロールのために残す。 */
    cycle.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight'){ go(1); e.preventDefault(); }
      else if (e.key === 'ArrowLeft'){ go(-1); e.preventDefault(); }
    });

    /* 「続きがある」と気づいてもらうため、画面に入ったときに一度だけ
       「次へ」ボタンを光らせる */
    if (nextBtn && 'IntersectionObserver' in window && !reduce){
      const io = new IntersectionObserver(entries => {
        if (!entries.some(en => en.isIntersecting)) return;
        io.disconnect();
        setTimeout(() => {
          if (idx !== 0) return;              // もう自分で送っていたら光らせない
          nextBtn.classList.add('hint');
          setTimeout(() => nextBtn.classList.remove('hint'), 2400);
        }, 600);
      }, {threshold:.6});
      io.observe(stage);
    }

    /* 以前はホイールと縦ドラッグでも文を送っていたが、文の上でホイールを
       回したりスマホで縦になぞったりすると、画面が進まなくなっていた
       （スマホは最後の段落まで行っても画面が一切動かなかった）。
       今は「ホイール・縦の指の動き＝画面のスクロール」「ボタン・横スワイプ＝文の送り」
       と役割を分けている（ポートフォリオ化で変更）。
       横スワイプはタッチのときだけ。縦の動きはブラウザに任せる（CSSで touch-action:pan-y）。 */
    let dragging = false, startX = 0, startY = 0, dragDx = 0, dragDir = 0, dragNeighbor = null, horiz = null;
    const boxW = () => cycle.clientWidth || 1;
    function neighborAt(dir){
      const n = idx + dir;
      return (n >= 0 && n < paras.length) ? paras[n] : null;
    }
    function clearNeighbor(){
      if (dragNeighbor){ dragNeighbor.style.transform = ''; dragNeighbor.style.opacity = ''; dragNeighbor.style.transition = ''; }
      dragNeighbor = null;
    }
    function dragStart(e){
      if (locked || e.pointerType !== 'touch') return;
      dragging = true; horiz = null;
      startX = e.clientX; startY = e.clientY; dragDx = 0; dragDir = 0; dragNeighbor = null;
    }
    function dragMove(e){
      if (!dragging) return;
      let dx = e.clientX - startX;
      const dy = e.clientY - startY;
      /* 最初の数pxで「横か縦か」を決める。縦なら何もしない（画面のスクロールになる） */
      if (horiz === null){
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        horiz = Math.abs(dx) > Math.abs(dy) * 1.2;
        if (!horiz){ dragging = false; return; }
      }
      const dir = dx < 0 ? 1 : -1;       // 左へスワイプ＝次へ、右へ＝前へ
      const atEnd = (dir === 1 && idx === paras.length - 1) || (dir === -1 && idx === 0);
      if (atEnd) dx *= 0.35;             // 端は軽く抵抗をつける
      if (dragDir !== dir){
        clearNeighbor();
        dragDir = dir;
        dragNeighbor = atEnd ? null : neighborAt(dir);
      }
      dragDx = dx;
      const curEl = paras[idx];
      const progress = Math.min(1, Math.abs(dx) / boxW());
      curEl.style.transition = 'none';
      curEl.style.transform = `translateX(${dx}px)`;
      curEl.style.opacity = String(1 - progress * 0.85);
      if (dragNeighbor){
        const from = dir === 1 ? boxW() * .5 : -boxW() * .5;
        dragNeighbor.style.transition = 'none';
        dragNeighbor.style.transform = `translateX(${from + dx * .5}px)`;
        dragNeighbor.style.opacity = String(progress);
      }
    }
    function dragEnd(){
      if (!dragging) return;
      dragging = false;
      if (!horiz){ return; }
      const threshold = Math.max(40, Math.min(90, boxW() * 0.18));
      const commit = dragDir !== 0 && Math.abs(dragDx) > threshold;
      /* render()がtransform/opacity/transitionを一括でクリアし、直前の
         ドラッグ位置から新しいクラスの位置へ滑らかに戻す／進める。 */
      if (!(commit && go(dragDir))) render();
      dragDir = 0; dragDx = 0; dragNeighbor = null;
    }
    cycle.addEventListener('pointerdown', dragStart);
    cycle.addEventListener('pointermove', dragMove);
    cycle.addEventListener('pointerup', dragEnd);
    cycle.addEventListener('pointercancel', () => { if (dragging && horiz) render(); dragging = false; clearNeighbor(); });

    measure();
    render();
    addEventListener('resize', () => { measure(); }, {passive:true});
  }

  function youtubeEmbedSrc(url){
    if (!url) return null;
    const m = String(url).match(/(?:youtu\.be\/|[?&]v=|embed\/)([\w-]{11})/);
    return m ? `https://www.youtube.com/embed/${m[1]}?rel=0` : null;
  }
  function docRowHTML(d){
    return `<button class="doc-row" type="button" data-doc-ep="${esc(d.ep)}">
      <span class="doc-row-no">EP.${esc(d.ep)}</span>
      <span class="doc-row-title">${esc(d.title || 'ROAD TO TGS2026')}</span>
      ${d.runtime ? `<span class="doc-row-run">${esc(d.runtime)}</span>` : ''}
    </button>`;
  }
  const DOC_MOBILE_MQ = matchMedia('(max-width:820px)');
  function setDocActive(wrap, ep){
    if (!wrap) return;
    const isNew = wrap.dataset.docActive !== ep;
    wrap.dataset.docActive = ep;
    wrap.querySelectorAll('.doc-row').forEach(r => r.classList.toggle('active', r.dataset.docEp === ep));
    const playerWrap = wrap.querySelector('.doc-player-wrap');
    const row = wrap.querySelector(`.doc-row[data-doc-ep="${CSS.escape(ep)}"]`);
    if (playerWrap && row){
      if (DOC_MOBILE_MQ.matches) row.insertAdjacentElement('afterend', playerWrap);
      else if (playerWrap.parentElement !== wrap) wrap.appendChild(playerWrap);
    }
    if (!isNew) return;
    const player = wrap.querySelector('[data-doc-player]');
    const cap = wrap.querySelector('[data-doc-cap]');
    const d = (D.DOCUMENTARY || []).find(x => x.ep === ep);
    if (!player || !d) return;
    const src = youtubeEmbedSrc(d.url);
    /* YouTube 以外のURL（ポートフォリオ版のダミーリンクなど）は埋め込めないので、
       「準備中」ではなくサムネイル＋リンクのボタンを出す。URLも無いときだけ準備中。 */
    player.innerHTML = src
      ? `<iframe src="${esc(src)}" title="${esc(d.title || '')}" loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowfullscreen></iframe>`
      : d.url
      ? `<a class="doc-player-link" href="${esc(d.url)}" target="_blank" rel="noopener">
          ${d.thumb ? `<img src="${esc(d.thumb)}" alt="EP.${esc(d.ep)} のサムネイル">` : ''}
          <span class="doc-player-play">▶ 動画を見る</span>
        </a>`
      : `<div class="doc-player-empty"><span>NO SIGNAL</span><p>準備中です</p></div>`;
    if (cap) cap.textContent = d.description || '';
  }
  function centerRowInList(row){
    const list = row.closest('.doc-list');
    if (!list) return;
    const target = row.offsetTop - (list.clientHeight - row.clientHeight) / 2;
    list.scrollTo({top: Math.max(0, target), behavior: reduce ? 'auto' : 'smooth'});
  }
  function mountDocList(root){
    if (root.dataset.docMounted) return;
    root.dataset.docMounted = '1';
    const list = D.DOCUMENTARY || [];
    if (!list.length) return;              // 未取得ならまだ描かない（データ到着後に再入場して描く）
    root.innerHTML = list.map(docRowHTML).join('');
    const wrap = root.closest('[data-doc-root]');
    setDocActive(wrap, list[0].ep);
    const rows = [...root.querySelectorAll('.doc-row')];
    rows.forEach(r => r.addEventListener('click', () => {
      setDocActive(wrap, r.dataset.docEp);
      if (!DOC_MOBILE_MQ.matches) centerRowInList(r);
    }));
    /* 2カラム⇔1カラムの境界をまたいだときだけ、動画の位置を計算し直す */
    DOC_MOBILE_MQ.addEventListener('change', () => setDocActive(wrap, wrap.dataset.docActive));
  }

  const GENRE_ICON = {
    'アクション':'i-g-action','アドベンチャー':'i-g-adventure','RPG':'i-g-rpg','シューティング':'i-g-shooting',
    'パズル':'i-g-puzzle','レース':'i-g-race','ホラー':'i-g-horror','シミュレーション':'i-g-sim',
    '音楽・リズム':'i-g-music','ボード・カードゲーム':'i-g-board',
  };
  const genreIconHTML = genre => `<svg class="fi gicon"><use href="#${GENRE_ICON[genre] || 'i-gamepad'}"/></svg>`;
  const gcMediaHTML = (thumb, iconHTML, video) => {
    const embed = youtubeEmbedSrc(video);
    if (embed) return `<div class="gc-media gc-media-video"><iframe src="${esc(embed)}" title="" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`;
    if (thumb) return `<img src="${esc(thumb)}" alt="" loading="lazy">`;
    return `<div class="gc-media">${iconHTML}</div>`;
  };
  function gcVoiceHTML(v){
    if (!v || !(v.quote || []).length) return '';
    const list = v.quote || [];
    const paras = list.map((q, i) => `<p class="voice-para" data-vp="${i}">${esc(q)}</p>`).join('');
    const cite = [v.name, v.affiliation].filter(Boolean).map(esc).join(' ／ ');
    const photo = v.photo ? `<div class="voice-photo">
        <img src="${esc(v.photo)}" alt="${esc(v.label || 'DEVELOPER')}：${esc(v.affiliation || '')}" loading="lazy">
        <span class="corners"></span><span class="brk"></span>
      </div>` : '';
    const nav = list.length > 1 ? `<div class="voice-nav" data-voice-nav>
        <button type="button" class="voice-nav-btn" data-voice-prev aria-label="前の段落"><span aria-hidden="true">◀</span> 前へ</button>
        <span class="voice-count mono" data-voice-count>1 / ${list.length}</span>
        <button type="button" class="voice-nav-btn" data-voice-next aria-label="次の段落">次へ <span aria-hidden="true">▶</span></button>
      </div>` : '';
    return `<div class="voice-stage">
      ${photo}
      <div class="voice-body">
        <span class="voice-label mono"><i class="rec-dot"></i>[${esc(v.label || 'DEVELOPER')}]</span>
        ${v.pull ? `<p class="voice-pull">「${esc(v.pull)}」</p>` : ''}
        <div class="voice-cycle" data-voice-cycle tabindex="0">${paras}</div>
        ${nav}
        ${cite ? `<p class="voice-cite mono">${cite}</p>` : ''}
      </div>
    </div>`;
  }
  function mountGc(el, list, toSlide){
    if (!list.length){
      el.innerHTML = `<p class="mono" style="opacity:.7;padding:.4rem 0">該当する作品がありません。</p>`;
      return;
    }
    const hasNav = list.length > 1;
    const prevBtn = hasNav ? `<button class="gc-arrow prev" type="button" aria-label="前の作品">◀</button>` : '';
    const nextBtn = hasNav ? `<button class="gc-arrow next" type="button" aria-label="次の作品">▶</button>` : '';
    el.innerHTML = `<div class="gc-frame-row">
        ${prevBtn}
        <div class="gc-frame">
          <div class="gc-track" data-gc-track>${list.map(it => {
            const s = toSlide(it);
            return `<div class="gc-slide">${gcMediaHTML(s.thumb, s.icon, s.video)}${s.badge || ''}</div>`;
          }).join('')}</div>
        </div>
        ${nextBtn}
      </div>
      <div class="gc-info" data-gc-info></div>`;
    const track = el.querySelector('[data-gc-track]');
    const infoEl = el.querySelector('[data-gc-info]');
    const prevEl = el.querySelector('.gc-arrow.prev');
    const nextEl = el.querySelector('.gc-arrow.next');
    let idx = 0;
    function render(){
      track.style.transform = `translateX(-${idx * 100}%)`;
      if (prevEl) prevEl.hidden = idx === 0;
      if (nextEl) nextEl.hidden = idx === list.length - 1;
      const s = toSlide(list[idx]);
      infoEl.innerHTML = `
        <div class="gc-name-row">
          <p class="gc-name">作品名：${esc(s.name)}</p>
          ${s.action || ''}
        </div>
        <p class="gc-genre">ジャンル：<b>${esc(s.genre)}</b></p>
        ${s.desc ? `<p class="gc-desc">${esc(s.desc)}</p>` : ''}
        ${gcVoiceHTML(s.voice)}`;
      const stage = infoEl.querySelector('.voice-stage');
      if (stage) mountVoiceStage(stage);
    }
    prevEl?.addEventListener('click', () => { if (idx > 0){ idx--; render(); } });
    nextEl?.addEventListener('click', () => { if (idx < list.length - 1){ idx++; render(); } });
    render();
  }
  const GENRE_ALL = 'すべて';
  function genrePickerHTML(active, available){
    const list = available || (D.GENRES || []);
    return [GENRE_ALL, ...list].map(g =>
      `<button type="button" class="genre-btn${g === active ? ' on' : ''}" data-genre="${esc(g)}"
         title="${esc(g)}" aria-pressed="${g === active}">${genreIconHTML(g)}<span class="g-name">${esc(g)}</span></button>`
    ).join('');
  }
  const YEAR_ALL = 'すべて';
  const YEAR_OPTIONS = [YEAR_ALL, '1年', '2年', '3年', '4年'];
  function yearPickerHTML(active){
    return YEAR_OPTIONS.map(y =>
      `<button type="button" class="genre-btn${y === active ? ' on' : ''}" data-year="${esc(y)}"
         title="${esc(y)}" aria-pressed="${y === active}"><span class="g-name">${esc(y)}</span></button>`
    ).join('');
  }
  function gameGridCardHTML(g){
    const genre = (g.genres || []).join('・');
    return `<a class="hud-card game-card" data-game="${esc(g.id)}" href="#game/${esc(g.id)}" style="--cc:var(--c-games)">
      <span class="corners"></span><span class="brk"></span>
      <div class="hud-thumb">${gcMediaHTML(g.thumb, genreIconHTML((g.genres || [])[0]))}${g.playable ? '<span class="badge">出展作品</span>' : ''}</div>
      <h3>${esc(g.title)}</h3>
      <p class="game-genre">${esc(genre)}</p>
    </a>`;
  }
  function gamesGridListHTML(list){
    if (!list.length) return `<p class="mono" style="opacity:.7;padding:1rem 0">該当する作品がありません。</p>`;
    return list.map(gameGridCardHTML).join('');
  }
  function gameToSlide(g){
    const action = `<a class="btn gc-play-btn" data-game="${esc(g.id)}" href="#game/${esc(g.id)}" style="--bc:var(--c-games)"><svg class="fi"><use href="#i-gamepad"/></svg>ゲームを見る</a>`;
    return {
      thumb: g.thumb, video: g.video, icon: genreIconHTML((g.genres || [])[0]),
      badge: g.playable ? '<span class="badge">出展作品</span>' : '',
      name: g.title, genre: (g.genres || []).join('・'), desc: g.description, action,
    };
  }
  function mountGamesRoot(root){
    if (root.dataset.gamesMounted) return;
    root.dataset.gamesMounted = '1';
    const yearPickerEl = root.querySelector('[data-year-picker]');
    const pickerEl = root.querySelector('[data-genre-picker]');
    const genreEl = root.querySelector('[data-gc="genre"]');
    const activeEl = root.querySelector('[data-genre-active]');
    if (!pickerEl || !genreEl) return;
    let year = YEAR_ALL;
    let genre = GENRE_ALL;
    function renderList(){
      if (yearPickerEl) yearPickerEl.innerHTML = yearPickerHTML(year);
      const availableGenres = (D.GENRES || []).filter(gr =>
        (D.GAMES || []).some(g => (year === YEAR_ALL || g.year === year) && (g.genres || []).includes(gr))
      );
      if (genre !== GENRE_ALL && !availableGenres.includes(genre)) genre = GENRE_ALL;
      pickerEl.innerHTML = genrePickerHTML(genre, availableGenres);
      if (activeEl){
        const label = [year !== YEAR_ALL ? year : '', genre !== GENRE_ALL ? genre : '']
          .filter(Boolean).join('・');
        activeEl.textContent = label || GENRE_ALL;
      }
      const list = (D.GAMES || []).filter(g =>
        (year === YEAR_ALL || g.year === year) &&
        (genre === GENRE_ALL || (g.genres || []).includes(genre))
      );
      const showGrid = year === YEAR_ALL && genre === GENRE_ALL;
      genreEl.classList.toggle('grid-tiles', showGrid);
      genreEl.classList.toggle('games-grid', showGrid);
      genreEl.classList.toggle('game-carousel', !showGrid);
      if (showGrid){
        genreEl.setAttribute('data-cards', 'games');
        genreEl.innerHTML = gamesGridListHTML(list);
      } else {
        genreEl.removeAttribute('data-cards');
        mountGc(genreEl, list, gameToSlide);
      }
    }
    if (yearPickerEl){
      yearPickerEl.addEventListener('click', e => {
        const btn = e.target.closest('[data-year]');
        if (!btn || btn.dataset.year === year) return;
        year = btn.dataset.year;
        renderList();
      });
    }
    pickerEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-genre]');
      if (!btn || btn.dataset.genre === genre) return;
      genre = btn.dataset.genre;
      renderList();
    });
    renderList();
  }

  function mountSkipIntroVideo(v){
    if (v.dataset.skipMounted) return;
    v.dataset.skipMounted = '1';
    const skip = Number(v.dataset.skipIntro);
    if (!Number.isFinite(skip) || skip <= 0) return;
    const seek = () => { try { v.currentTime = skip; } catch {} };
    if (v.readyState >= 1) seek(); else v.addEventListener('loadedmetadata', seek, { once: true });
    v.addEventListener('ended', () => { seek(); v.play().catch(() => {}); });
  }

  /* --- 枠を埋める（home-b.js と同じ「まだ埋めていない枠だけ」方式） --- */
  function fill(root){
    const scope = root || document;
    const slots  = [...scope.querySelectorAll('[data-b="facts"]')].filter(el => !el.dataset.bFilled);
    const chats  = [...scope.querySelectorAll('.b-chat-track')].filter(el => !el.dataset.chatMounted);
    const docs   = [...scope.querySelectorAll('[data-doc-list]')].filter(el => !el.dataset.docMounted);
    const games  = [...scope.querySelectorAll('[data-games-root]')].filter(el => !el.dataset.gamesMounted);
    const voices = [...scope.querySelectorAll('.voice-stage')].filter(el => !el.dataset.voiceMounted);
    const skipVideos = [...scope.querySelectorAll('video[data-skip-intro]')].filter(el => !el.dataset.skipMounted);
    if (!slots.length && !chats.length && !docs.length && !games.length && !voices.length && !skipVideos.length) return;
    slots.forEach(el => { el.innerHTML = factsHTML(); el.dataset.bFilled = '1'; });
    chats.forEach(mountChatIntro);
    docs.forEach(mountDocList);
    games.forEach(mountGamesRoot);
    voices.forEach(mountVoiceStage);
    skipVideos.forEach(mountSkipIntroVideo);
  }

  function watch(node){
    if (!node) return;
    new MutationObserver(() => fill(node)).observe(node, { childList: true, subtree: true });
    fill(node);
  }

  function start(){
    watch(document.getElementById('browse-body'));
    watch(document.getElementById('panel-body'));
    fill(document);
  }

  eventReady.then(start);
})();
