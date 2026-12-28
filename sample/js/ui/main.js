/* =========================================================
   UIレイヤー
   MODE: browse → boarding → cockpit → ejecting → browse
   3Dレイヤーとは window.KRC 経由でやり取りする
   ========================================================= */
(() => {
'use strict';
const $  = (s,r=document)=>r.querySelector(s);
const $$ = (s,r=document)=>[...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* スマホ／タブレット判定。3D側の負荷（解像度・ブルーム・敵の数）を落とす。
   前提がスマホ閲覧なので、絵の豪華さより滑らかさを優先する。 */
const lowPower = matchMedia('(pointer:coarse)').matches || Math.min(innerWidth, innerHeight) < 700;
/* ---------------------------------------------------------
   タッチ操作系かどうか（＝操作方法の切り替え）
   ---------------------------------------------------------
   lowPower（描画負荷の判断）とは別物なので分けて持つ。小さいノートPCを
   lowPower 扱いしても、操作方法まで変えてしまわないため。

   タッチスクリーン付きのWindowsノートは、マウスを繋いでいても
   (pointer:coarse) / (hover:none) を報告することがある。以前はそれだけで
   判定していたため、PCなのにスマホ用UI（中央固定の照準＋スティック＋
   FIREボタン）に切り替わり、さらに cursor:none が効かず
   「画面中央の照準」と「OSの矢印カーソル」の照準が2つ見える状態になっていた。
   （クリックでの射撃も isTouch で止めていたので、撃つこともできなかった）

   そこで：
   　①マウス相当（any-pointer:fine かつ any-hover:hover）が1つでもあればPC扱い
   　②実際に届いたポインタイベントの pointerType で最終的に上書きする
   　　（ハイブリッド機で、指を使えばスマホ操作／マウスを使えばPC操作になる）
   CSS側もこの判定に追従できるよう、結果は body.touch クラスに集約する。
   メディアクエリで直接切り替えるとJSの判定とずれ、上のような食い違いが起きる。
   --------------------------------------------------------- */
const coarseOnly = matchMedia('(hover:none)').matches || matchMedia('(pointer:coarse)').matches;
const hasMouse = matchMedia('(any-pointer:fine)').matches && matchMedia('(any-hover:hover)').matches;
let isTouch = coarseOnly && !hasMouse;

/* ---------------------------------------------------------
   読み込み時は必ずページ先頭から見せる
   ---------------------------------------------------------
   ブラウザは再読み込み時に前回のスクロール位置を復元する。ここは起動
   演出から始まるサイトなので、途中から表示されると演出が成立しない。
   復元そのものを切ったうえで、実際に先頭へ戻す。
   ・scrollRestoration を切るだけでは、復元済みの位置には効かない
   ・load は画像やフォントの確定後にもう一度ずれることがあるので両方で戻す
   ・html に scroll-behavior:smooth があるため instant を明示する
     （省くと先頭までスクロールしていく様子が見えてしまう）
   降機時もここと同じ toTop() でホームの先頭へ戻す（eject 参照）。
   --------------------------------------------------------- */
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const toTop = () => scrollTo({top:0, left:0, behavior:'instant'});
toTop();
addEventListener('load', toTop);

/* icon は index.html のSVGスプライトの symbol id。コックピットのメニュー板
   （scene.js の gateTexture）が canvas に塗るときだけ使う。空文字なら板は
   ラベルだけになる。値はスプライトの symbol id をそのまま入れる。
   ※ここには以前 Font Awesome の私用領域の文字（U+F015 など。エディタでは空文字に見える）が入っていた。
     webfont をやめてスプライトのパスを塗る方式に変えた際に取り残され、
     getElementById が引けず板のアイコンだけが消えていた。
   ※以前あった brand は Font Awesome の Free/Brands を選ぶための項目。
     webfont をやめたので不要になった。 */
const THEMES = {
  home:        {color:'#2f6fed', label:'HOME',              title:'ホーム',                 icon:'i-house'},
  games:       {color:'#16a34a', label:'GAMES',       title:'ゲーム一覧',             icon:'i-gamepad'},
  documentary: {color:'#ca8a04', label:'DOCUMENTARY', title:'ドキュメンタリー',       icon:'i-film'},
  /* externalUrl を持つテーマは、内部ページを開かず学校公式サイトへ新規タブで
     飛ばす（ロボット搭乗中にSCHOOLを選んだときの導線。ホーム改稿案B
     （index-b.html／home-b.js）のブラウズ側と同じ行き先に揃えてある）。 */
  school:      {color:'#dc2626', label:'SCHOOL',      title:'国際理工について知る',   icon:'i-school', externalUrl:'https://www.itc.ac.jp/'},
};
const ORDER = ['home','games','documentary','school'];
/* コックピットの目の前に並ぶメニュー板（ゲート）の並び順。左端から右端へ。
   ORDER はページ番号（01 / Games …）とヘッダーナビの並びを決めていて、
   index.html に番号が直接書いてあるため動かせない。板の並びだけをここで持つ。
   ここを入れ替えれば板の位置もHUDのレーダーの光点も一緒に動く
   （レーダーは板のワールド座標をそのまま点にしているため）。 */
const GATE_ORDER = ['home','documentary','games','school'];
const hexToRgb = h => [1,3,5].map(i=>parseInt(h.slice(i,i+2),16));

const KRC = window.KRC = {
  pointer:{x:innerWidth/2, y:innerHeight/2},
  /* 狙っている画面座標。PCはカーソル位置、スマホは常に画面中央（＝中央固定の照準）。
     視界の向きとは別管理で、3D側のレイキャストはこちらだけを見る。 */
  aim:{x:innerWidth/2, y:innerHeight/2},
  /* 左スティックの倒し量 -1〜1。3D側が「回る速さ」として積算する */
  stick:{x:0, y:0},
  /* 画面ドラッグぶんの回転量。スティックと違って「速さ」ではなく1回ぶんの
     動きなので、3D側は毎フレーム足し込んだあと0に戻す（drain）。 */
  lookNudge:{yaw:0, pitchU:0},
  touch:isTouch,
  mode:'browse',
  /* カーソルが開いているページの上にあるか（3D側の照準判定を止めるために使う） */
  overPanel:false,
  reduce, low:lowPower,
  themes:THEMES, order:ORDER, gateOrder:GATE_ORDER,
  /* コックピットに浮かべる作品カードの元（3D側が搭乗後に呼ぶ） */
  works:() => (D.GAMES || []),
  modelUrl:'../assets/glb/testmodel.glb',
  /* 3D側が登録 */ board:null, eject:null, fire:null, setTheme:null, poke:null, getRadar:null, panel3D:null, kick:null,
  /* UI側が登録 */ onAimHover:null, onHit:null, onGateSelect:null, onWorkSelect:null, onPanelReady:null,
                   onRobotHover:null, on3DFail:null, onOpeningEnd:null,
};

/* 操作説明やHUDの並びをCSS側で切り替えるための目印。
   スマホ用UI（照準・スティック・FIREボタン）とPC用のカーソル照準は、
   すべてこのクラスひとつで排他になる（＝どちらか片方しか出ない）。 */
document.body.classList.toggle('touch', isTouch);
/* 実際に届いた入力で操作方法を確定させる。
   マウスが動いた／押された時点でPC操作、指で触られた時点でスマホ操作。
   照準の座標もここで持ち替える（PC＝カーソル位置／スマホ＝画面中央）。 */
function setInputMode(touch){
  if (touch === isTouch) return;
  isTouch = touch;
  KRC.touch = touch;
  document.body.classList.toggle('touch', touch);
  if (touch) centerAim();
  else { KRC.aim.x = KRC.pointer.x; KRC.aim.y = KRC.pointer.y; }
}
addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') setInputMode(false);
  else if (e.pointerType === 'touch') setInputMode(true);
  /* 動かさずにクリックしただけでも照準を戻す（動きが止まって伏せた直後に
     押そうとした場合、押している間くらいは見えていてほしい） */
  if (e.pointerType !== 'touch') wakeCursor();
}, {capture:true, passive:true});

/* ---------------------------------------------------------
   テーマ / ビュー
   --------------------------------------------------------- */
let current = 'home';
/* テーマ色から派生する変数をまとめて書き換える。
   --theme だけ差し替えると罫線（--theme-line 系）が前のページの色のまま残るので、
   色を触るときは必ずここを通すこと。tokens.css 側の初期値と対になっている。 */
function setThemeVars(color){
  const [r,g,b] = hexToRgb(color);
  const css = document.documentElement.style;
  css.setProperty('--theme', color);
  css.setProperty('--theme-soft',   `rgba(${r},${g},${b},.16)`);
  css.setProperty('--theme-glow',   `rgba(${r},${g},${b},.45)`);
  css.setProperty('--theme-line',   `rgba(${r},${g},${b},.5)`);
  css.setProperty('--theme-line-2', `rgba(${r},${g},${b},.75)`);
  return [r,g,b];
}
function applyTheme(key){
  const t = THEMES[key] || THEMES.home;
  const [r,g,b] = setThemeVars(t.color);
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.view === key));
  if (KRC.setTheme) KRC.setTheme(r,g,b);
  fallback2D.setColor(r,g,b);
}
/* ページ見出し。ブラウズでもコックピットでも同じものを使うことで、
   搭乗の有無による見え方の差を「3Dかどうか」だけに抑える。 */
const HEAD_META = {
  home:        '',
  games:       '<span>[TITLES: 08]</span>',
  documentary: '<span>[EP: 15]</span>',
  school:      '',
};
const HEAD_LEAD = {
  home:        '国際理工カレッジの学生がつくったゲームと、その制作の記録。想いを、カタチに。',
  games:       '学生チームが制作したゲーム。会場ではすべて試遊できます。',
  documentary: '企画から本番まで、学生たちの制作を追うWebドキュメンタリー。',
  school:      '入学後どんな成長ができるか、教育内容とあわせて紹介しています。',
};
/* index.html 冒頭のSVGスプライトの <symbol id="i-*"> を指す。
   アイコンを差し替えるときはスプライト側にも <symbol> を足すこと。 */
const icon = id => `<svg class="fi"><use href="#${id}"/></svg>`;
function pageHeadHTML(key){
  const t = THEMES[key], no = String(ORDER.indexOf(key)).padStart(2,'0');
  return `<div class="container"><div class="page-head reveal">
      <span class="sec-wm">${no} / ${t.label}</span>
      <span class="eyebrow">${no} / ${t.label}</span>
      <h2 class="page-title">${t.label}<span class="dot">.</span><span class="jp">${t.title}</span></h2>
      ${HEAD_META[key] ? `<div class="meta">${HEAD_META[key]}</div>` : ''}
      <p class="lead">${HEAD_LEAD[key] || ''}</p>
    </div></div>`;
}
/* ---------------------------------------------------------
   データ駆動カード（コンテンツ層 / ブロック12）
   data.js の window.DATA を各ビューのカードに描画する。
   テンプレート内の <div class="grid-tiles" data-cards="games">
   のようなマーカーを見つけ、中身を生成して差し込む。
   実データはすべて data.js 側にあり、ここは表示ロジックだけ。
   --------------------------------------------------------- */
const D = window.DATA || {};
const GENRE_EMOJI = {
  'アクション':'🗡️','アドベンチャー':'🧭','RPG':'🐉','シューティング':'🚀',
  'パズル':'🧩','レース':'🏎️','ホラー':'👻','シミュレーション':'🏙️',
  '音楽・リズム':'🎵','ボード・カードゲーム':'🃏',
};
function esc(s){ return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function excerpt(s, n){ s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; }
function pad2(n){ return String(n).padStart(2, '0'); }
function gameEmoji(g){ return GENRE_EMOJI[(g.genres || [])[0]] || '🎮'; }
function thumbHTML(thumb, emoji){
  if (thumb) return `<div class="img" style="padding:0"><img src="${esc(thumb)}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover"></div>`;
  return `<div class="img">${emoji || '🎮'}</div>`;
}

let gameFilter = { genre: 'ALL', year: 'ALL' };
function gameMatches(g){
  const okG = gameFilter.genre === 'ALL' || (g.genres || []).includes(gameFilter.genre);
  const okY = gameFilter.year  === 'ALL' || g.year === gameFilter.year;
  return okG && okY;
}
function filteredGames(){ return (D.GAMES || []).filter(gameMatches); }
function gameCardHTML(g){
  const genre = (g.genres || []).join('・');
  /* 一覧カードはサムネ・タイトル・ジャンルの3点だけに絞る（NO/年度・チーム名・
     概要文は詳細ページ側に譲る）。スマホ幅では2列で並べて一覧性を上げる
     （responsive.css の .grid-tiles[data-cards="games"] 参照）。 */
  return `<a class="hud-card game-card reveal" data-game="${esc(g.id)}" style="--cc:var(--c-games)">
    <span class="corners"></span><span class="brk"></span>
    <div class="hud-thumb">${thumbHTML(g.thumb, gameEmoji(g))}${g.playable ? '<span class="badge">出展作品</span>' : ''}</div>
    <h3>${esc(g.title)}</h3>
    <p class="game-genre">${esc(genre)}</p>
  </a>`;
}
/* home-extras.js（別IIFE）のジャンル別グリッドからも同じカード見た目を
   使えるように公開する。 */
window.gameCardHTML = gameCardHTML;
function gamesGridHTML(){
  const list = filteredGames();
  if (!list.length) return `<p class="mono" style="opacity:.7;padding:1rem 0">該当する作品がありません。</p>`;
  return list.map(gameCardHTML).join('');
}
function gameFilterHTML(){
  const chip = (type, val, label) =>
    `<button type="button" class="f-chip${gameFilter[type] === val ? ' on' : ''}" data-fg="${type}" data-fv="${esc(val)}">${esc(label)}</button>`;
  const genres = ['ALL', ...(D.GENRES || [])];
  /* const years = ['ALL', ...(D.YEARS || [])];  ← 学年データが揃うまで休止 */
  const shown = filteredGames().length, total = (D.GAMES || []).length;
  return `<div class="f-row"><span class="f-label">ジャンル</span>${genres.map(v => chip('genre', v, v === 'ALL' ? 'すべて' : v)).join('')}</div>
    <div class="f-count mono">全 ${total} 件中 ${shown} 件を表示</div>`;
}

/* --- ドキュメンタリー / Steam / 学科 / 説明会 のカード --- */
function docCardHTML(d){
  const online = d.status === '公開';
  const badge = online
    ? '<span class="badge rec"><span class="dotled"></span>ONLINE</span>'
    : `<span class="badge">${esc(d.status || '近日')}</span>`;
  const tag = online && d.url ? 'a' : 'div';
  const href = online && d.url ? ` href="${esc(d.url)}" target="_blank" rel="noopener"` : '';
  return `<${tag} class="hud-card reveal"${href} style="--cc:var(--c-documentary)">
    <span class="corners"></span><span class="brk"></span>
    <div class="hud-thumb">${thumbHTML(d.thumb, '🎬')}${badge}</div>
    <div class="meta"><span>[EP: ${esc(d.ep)}]</span>${d.runtime ? `<span>[RUN: ${esc(d.runtime)}]</span>` : ''}</div>
    <h3>CH.${esc(String(Number(d.ep)))} — ${esc(d.title)}</h3>
    <p>${esc(d.description)}</p>
  </${tag}>`;
}
function docPreviewHTML(d){
  return `<a class="hud-card reveal" href="#" data-view="documentary" style="--cc:var(--c-documentary)">
    <span class="corners"></span><span class="brk"></span>
    <div class="hud-thumb">${thumbHTML(d.thumb, '🎬')}<span class="badge">EP ${esc(d.ep)}</span></div>
    <div class="meta"><span>[EP: ${esc(d.ep)}]</span>${d.runtime ? `<span>[RUN: ${esc(d.runtime)}]</span>` : ''}</div>
    <h3>CH.${esc(String(Number(d.ep)))}</h3>
    <p>${esc(d.description)}</p>
  </a>`;
}
/* 「静かな間奏」セクション（ホーム）。HUDカードのように詰め込まず、
   等幅ラベル1つだけを添えて余白で読ませる。段落ごとに <p> を分けるのは、
   長めの語りを詰め込みすぎて熱量が死なないようにするため（壁打ち参照）。 */
const VOICE_LABEL = {teacher:'TEACHER', student:'STUDENT'};
function voiceHTML(v){
  const qa = v.qa || null;
  const count = qa ? qa.length : (v.quote || []).length;
  const paras = qa
    ? qa.map((item, i) => `<div class="voice-para voice-qa" data-vp="${i}">
        <div class="voice-qa-row voice-qa-q">
          <span class="voice-qa-badge">Q</span>
          <p class="voice-qa-text">${esc(item.q)}</p>
        </div>
        <div class="voice-qa-row voice-qa-a">
          <span class="voice-qa-badge voice-qa-badge--a">A</span>
          <p class="voice-qa-text">${esc(item.a)}</p>
        </div>
      </div>`).join('')
    : (v.quote || []).map((q, i) => `<p class="voice-para" data-vp="${i}">${esc(q)}</p>`).join('');
  const cite = [v.name, v.affiliation].filter(Boolean).map(esc).join(' ／ ');
  /* 写真は角の切り欠き＋走査線（.showcase/.hud-cardと同じcorners/brk演出）。
     人物写真なので alt は役割＋所属までに留め、表情等は書かない。 */
  const photo = v.photo ? `<div class="voice-photo">
      <img src="${esc(v.photo)}" alt="${esc(VOICE_LABEL[v.role] || '')}：${esc(v.affiliation || '')}" loading="lazy">
      <span class="corners"></span><span class="brk"></span>
    </div>` : '';
  const prevLabel = qa ? '前の質問' : '前の段落';
  const nextLabel = qa ? '次の質問' : '次の段落';
  const nav = count > 1 ? `<div class="voice-nav" data-voice-nav>
      <button type="button" class="voice-nav-btn" data-voice-prev aria-label="${prevLabel}"><span aria-hidden="true">◀</span> 前へ</button>
      <span class="voice-count mono" data-voice-count>1 / ${count}</span>
      <button type="button" class="voice-nav-btn" data-voice-next aria-label="${nextLabel}">次へ <span aria-hidden="true">▶</span></button>
    </div>` : '';
  return `<div class="voice-stage">
    ${photo}
    <div class="voice-body">
      <span class="voice-label mono"><i class="rec-dot"></i>[${esc(VOICE_LABEL[v.role] || (v.role||'').toUpperCase())}]</span>
      ${v.pull ? `<p class="voice-pull">「${esc(v.pull)}」</p>` : ''}
      <div class="voice-cycle" data-voice-cycle tabindex="0">${paras}</div>
      ${nav}
      ${cite ? `<p class="voice-cite mono">${cite}</p>` : ''}
    </div>
  </div>`;
}
function schoolCardHTML(s){
  return `<div class="hud-card reveal" style="--cc:var(--c-school)">
    <span class="corners"></span><span class="brk"></span>
    <div class="hud-thumb">${thumbHTML(s.thumb, '🏫')}</div>
    <h3>${esc(s.title)}</h3>
    <p>${esc(s.description)}</p>
  </div>`;
}
function eventCardHTML(ev){
  return `<div class="hud-card reveal" style="--cc:var(--c-school)">
    <span class="corners"></span><span class="brk"></span>
    <div class="hud-thumb"><div class="img">📅</div></div>
    <div class="meta"><span>[${esc(ev.date)}]</span></div>
    <h3>${esc(ev.title)}</h3>
    <p>${esc(ev.description)}</p>
  </div>`;
}

function showcaseSlideHTML(s, i){
  const g = s.gameId && (D.GAMES || []).find(x => x.id === s.gameId);
  const title = s.title || (g && g.title) || '出展作品';
  const cap   = s.caption || (g && g.team) || '';
  const no    = (g && g.id) || pad2(i + 1);
  /* 画像が無い間は「受信待ち」の画にしておく。空白のままだと、
     作り忘れなのか本当に何も無いのかが見て分からない。 */
  const media = s.src
    ? `<img class="sc-media" src="${esc(s.src)}" alt="${esc(s.alt || title)}" loading="lazy" decoding="async">`
    : `<div class="sc-wait" aria-hidden="true">
         <svg class="fi"><use href="#i-satellite-dish"/></svg>
         <b>NO SIGNAL</b>
         <span>ゲーム画面を準備中です</span>
       </div>`;
  return `<div class="sc-slide${i === 0 ? ' on' : ''}" data-sc-i="${i}" aria-hidden="${i !== 0}">
    ${media}
    <div class="sc-cap">
      <span class="sc-no mono">[NO: ${esc(no)}]</span>
      <b class="sc-title">${esc(title)}</b>
      ${cap ? `<span class="sc-sub">${esc(cap)}</span>` : ''}
    </div>
  </div>`;
}
function showcaseHTML(list){
  const nav = list.length < 2 ? '' : `
    <button class="sc-arrow prev" type="button" aria-label="前のゲーム画面"><svg class="fi"><use href="#i-arrow-left"/></svg></button>
    <button class="sc-arrow next" type="button" aria-label="次のゲーム画面"><svg class="fi"><use href="#i-arrow-right-long"/></svg></button>
    <div class="sc-dots">${list.map((s, i) =>
      `<button class="sc-dot${i === 0 ? ' on' : ''}" type="button" data-sc-go="${i}" aria-label="${i + 1}枚目を表示"></button>`
    ).join('')}</div>`;
  return `<span class="corners"></span><span class="brk"></span>
    <div class="sc-track">${list.map(showcaseSlideHTML).join('')}</div>${nav}`;
}
/* 1要素ぶんの組み立て＋操作の紐付け。二重に呼ばれても効かないようにしてある
   （ヒーローは静的HTML、テンプレート側は fillCards 経由で来るため） */
function mountShowcase(el){
  if (el.dataset.scMounted) return;
  const list = D.SHOWCASE || [];
  if (!list.length){ el.hidden = true; return; }   // データごと消したいときは配列を空に
  el.dataset.scMounted = '1';
  el.innerHTML = showcaseHTML(list);

  const slides = $$('.sc-slide', el), dots = $$('.sc-dot', el);
  let idx = 0, timer = null;
  const interval = Number(el.dataset.interval ?? 6000);
  const auto = list.length > 1 && interval > 0 && !reduce;

  function go(n){
    idx = (n + slides.length) % slides.length;
    slides.forEach((s, i) => { s.classList.toggle('on', i === idx); s.setAttribute('aria-hidden', String(i !== idx)); });
    dots.forEach((d, i) => d.classList.toggle('on', i === idx));
  }
  function restart(){ if (!auto) return; clearInterval(timer); timer = setInterval(step, interval); }
  /* 下層ページに移るとヒーローごと display:none になる。見えていない間に
     送っても誰も見ていないので、そのときは1回ぶん素通りして表示を止めておく
     （ホームに戻ると、離れたときの画面から続きが再開する）。 */
  function step(){ if (el.offsetParent !== null) go(idx + 1); }

  el.addEventListener('click', e => {
    const dot = e.target.closest('[data-sc-go]');
    if (dot){ go(Number(dot.dataset.scGo)); restart(); return; }
    const arrow = e.target.closest('.sc-arrow');
    if (arrow){ go(idx + (arrow.classList.contains('next') ? 1 : -1)); restart(); }
  });
  restart();
}
function mountShowcases(root){ (root || document).querySelectorAll('[data-showcase]').forEach(mountShowcase); }

/* ビューごとのカード生成器 */
const CARD_RENDERERS = {
  games:        gamesGridHTML,
  documentary:  () => (D.DOCUMENTARY || []).map(docCardHTML).join(''),
  docPreview:   () => (D.DOCUMENTARY || []).slice(0, 3).map(docPreviewHTML).join(''),
  school:       () => (D.SCHOOL || []).map(schoolCardHTML).join(''),
  schoolEvents: () => (D.SCHOOL_EVENTS || []).map(eventCardHTML).join(''),
};
/* 集計値（[data-count] のテキストを data-label の %d に差し込み） */
function countText(key){
  const n = {
    games: (D.GAMES || []).length,
    documentary: (D.DOCUMENTARY || []).length,
    school: (D.SCHOOL || []).length,
    schoolEvents: (D.SCHOOL_EVENTS || []).length,
  }[key];
  return n == null ? null : pad2(n);
}
function fillCards(container){
  container.querySelectorAll('[data-cards]').forEach(el => {
    const r = CARD_RENDERERS[el.dataset.cards];
    if (r) el.innerHTML = r();
  });
  container.querySelectorAll('[data-gamefilter]').forEach(el => el.innerHTML = gameFilterHTML());
  /* 「先生・生徒の声」。voices.json 取り込み前は該当ロールが見つからず
     空のまま（krc:data-updated で届き次第このまま呼び直される）。 */
  container.querySelectorAll('[data-voice]').forEach(el => {
    const v = (D.VOICES || []).find(x => x.role === el.dataset.voice);
    el.innerHTML = v ? voiceHTML(v) : '';
    el.classList.toggle('has-photo', !!(v && v.photo));
  });
  mountShowcases(container);
  container.querySelectorAll('[data-count]').forEach(el => {
    const v = countText(el.dataset.count);
    if (v != null && el.dataset.label) el.textContent = el.dataset.label.replace('%d', v);
  });
}
/* フィルタ変更時：表示中の games グリッドとフィルタUIだけ再描画 */
function refreshGamesGrid(){
  document.querySelectorAll('[data-cards="games"]').forEach(el => {
    el.innerHTML = CARD_RENDERERS.games();
    $$('.reveal', el).forEach(x => x.classList.add('on'));
  });
  document.querySelectorAll('[data-gamefilter]').forEach(el => el.innerHTML = gameFilterHTML());
}
/* 集計値の初期反映：ページ見出しメタ（HEAD_META）を data から更新。
   ヒーローの統計4つ（EPISODES/TITLES/ON STEAM）はゲーム画面に置き換えたので、
   ここで数える先はページ見出しだけになった。
   DOCUMENTARY は data.js が data/documentary.json を非同期取得するため、
   ここより後にデータが届くことがある。再実行できるよう名前付き関数にして
   おき、下の krc:data-updated ハンドラから呼び直す。 */
function applyDynamicCounts(){
  const g = (D.GAMES || []).length, ep = (D.DOCUMENTARY || []).length;
  HEAD_META.games       = `<span>[TITLES: ${pad2(g)}]</span>`;
  HEAD_META.documentary = `<span>[EP: ${pad2(ep)}]</span>`;
}
applyDynamicCounts();
function renderInto(container, key, withHead){
  const tpl = $('#tpl-' + key);
  container.innerHTML = withHead ? pageHeadHTML(key) : '';
  if (tpl) container.appendChild(tpl.content.cloneNode(true));
  fillCards(container);
  /* 起動幕が下りている間は伏せたままにする。ヒーローも #tpl-home に入ったので、
     ここで即 .on を付けると幕が上がった瞬間にもう全部出ていて、revealBrowse() の
     せり上がりが効かなくなる。幕が上がるときに revealBrowse() がまとめて出す。 */
  if (document.documentElement.classList.contains('booting')) return;
  /* #browse-body（実際にスクロールする本編ページ）は、画面内に入ったものから
     順にふわっと出す「スクロールで出現」にする（io は下のIntersectionObserver、
     しきい値14%）。折り返し済みで最初から画面内にある要素は observe した
     瞬間にほぼ即座に発火するので、これまでの「表示直後にまとめて出る」見た目は
     そのまま保たれる。
     コックピットパネル（3D空間に浮く別ウィンドウ、panelBody）はスクロールの
     概念が薄く、intersection観測とも相性が悪いので、従来どおり出現時に
     まとめて出す。 */
  if (container === $('#browse-body')){
    $$('.reveal', container).forEach(el => io.observe(el));
  } else {
    $$('.reveal', container).forEach((el,i)=> setTimeout(()=>el.classList.add('on'), 60+i*70));
  }
}

/* ブラウズ時のビュー切替（ワイプ付き） */
const wipe = $('#wipe'), wipeLabel = $('#wipe-label');
let transitioning = false;
/* ヒーローの文言は #tpl-home に直接書いてあるので、ここで差し替えるものは無い。
   （下層ページはヒーローを持たず、pageHeadHTML の見出しだけになる） */
let renderedView = 'home';
function renderBrowse(key){
  current = key;
  applyTheme(key);
  /* ホームだけ巨大ヒーロー。下層ページはページ見出し＋本文 */
  document.body.classList.toggle('subpage', key !== 'home');
  renderInto($('#browse-body'), key, key !== 'home');
  renderedView = key;
}
function goTo(key){
  if (transitioning) return;
  const t = THEMES[key];
  if (KRC.mode === 'cockpit'){ openPanel(key); return; }
  if (key === current){ applyTheme(key); return; }
  transitioning = true;
  setThemeVars(t.color);
  wipeLabel.textContent = t.label;
  wipe.className = 'in';
  setTimeout(()=>{
    renderBrowse(key);
    scrollTo({top:0, behavior:'instant'});
    wipe.className = 'out';
    setTimeout(()=>{
      wipe.className=''; transitioning=false;
      /* 切り替え中にブラウザの「戻る・進む」が押されていたら、URLの指す画面に合わせ直す */
      if (KRC.mode === 'browse' && detailGameId == null){
        const want = viewFromHash();
        if (want && want !== current) goTo(want);
      }
    }, 560);
  }, 520);
}

document.addEventListener('click', e => {
  /* 作品カード → 詳細ページ（ハッシュ #game/NNN 経由で状態を一元管理） */
  /* 作品フィルタのチップ */
  const fchip = e.target.closest('[data-fg]');
  if (fchip){ e.preventDefault(); gameFilter[fchip.dataset.fg] = fchip.dataset.fv; refreshGamesGrid(); return; }

  const back = e.target.closest('[data-game-back]');
  if (back){ e.preventDefault(); location.hash = 'games'; return; }
  const card = e.target.closest('[data-game]');
  if (card){
    e.preventDefault();
    const h = 'game/' + card.dataset.game;
    /* 同じハッシュ再クリックは hashchange が飛ばないので直接開く */
    if (location.hash.slice(1) === h) openGameDetail(card.dataset.game);
    else location.hash = h;
    return;
  }

  /* 搭乗ボタン。#tpl-home の中にあり描き直しのたびに作り直されるので、
     要素に直接ではなくここで拾う */
  const boardBtn = e.target.closest('[data-board]');
  if (boardBtn){
    e.preventDefault();
    /* どの搭乗ボタン（FLAGSHIP／JOIN US…）から押されたかを、同じ並びの
       パネル側でも押した位置までスクロールできるよう覚えておく
       （finishBoard() 参照）。ボタン自体ではなく何番目かを覚えるのは、
       #browse-body と #panel-body が同じテンプレートから作り直された
       別々のDOMなので、要素の参照ではなく並び順でしか対応づけられないため。 */
    boardOriginIndex = [...document.querySelectorAll('#browse-body [data-board]')].indexOf(boardBtn);
    boardWithBreak();
    return;
  }

  const link = e.target.closest('[data-view]');
  if (!link) return;
  e.preventDefault();
  setNavOpen(false);
  const target = link.dataset.view;
  /* 切り替え演出の途中は goTo が何もしないので、URLだけ先に変わらないよう止める */
  if (transitioning) return;
  const browsing = KRC.mode === 'browse';
  /* 詳細を開いたままナビ移動したときの後始末 */
  if (detailGameId != null){
    detailGameId = null;
    history.replaceState(null, '', browsing ? viewUrl('games') : location.pathname + location.search);
    /* 同じ games タブへ戻る場合、goTo は no-op になるので一覧を明示再描画 */
    if (target === current){
      const cockpit = KRC.mode === 'cockpit' && panel.classList.contains('on');
      renderInto(cockpit ? panelBody : $('#browse-body'), 'games', true);
      return;
    }
  }
  /* ブラウズ中は画面の切り替えを履歴に積む（pushState は hashchange を
     起こさないので、表示の切り替えはこのまま goTo で行う） */
  if (browsing && !THEMES[target].externalUrl && viewUrl(target) !== location.pathname + location.search + location.hash){
    history.pushState(null, '', viewUrl(target));
  }
  goTo(target);
});

/* ---------------------------------------------------------
   作品詳細ページ（コンテンツ層 / ブロック12・専用ページ #game/NNN）
   ハッシュを唯一の状態源にする：カード押下 → location.hash 更新 →
   hashchange で開閉。ブラウズ中は #browse-body、搭乗中はパネル内に描く。
   --------------------------------------------------------- */
let detailGameId = null;
/* 詳細を開く直前の一覧のスクロール位置。閉じたときにここへ戻す
   （一覧へ戻るたびに毎回トップへ飛ぶと、下の方の作品を何度も探し直す
   羽目になるため）。cockpit中は panelBody が実スクロール要素、
   ブラウズ中は window 側。 */
let gamesScrollPos = 0;
function teamDetailHTML(g){
  /* メンバーは「名前」だけ／「名前:役職」のどちらでもよい（CSVの members 列で
     `メンバーA:プログラム、メンバーB:グラフィック` のように書く）。data.js を手で書いた場合の
     ただの文字列（役職なし）も、そのまま名前として扱う。 */
  const memberRows = (g.members || []).map(m => {
    const name = typeof m === 'string' ? m : (m && m.name) || '';
    const role = typeof m === 'string' ? '' : (m && m.role) || '';
    if (!name) return '';
    return `<li><span class="m-name">${esc(name)}</span>` +
      (role ? `<span class="m-role">${esc(role)}</span>` : '') + '</li>';
  }).join('');
  const members = memberRows
    ? `<p class="team-fact">チームメンバー</p><ul class="member-list">${memberRows}</ul>`
    : '';
  /* noteUrl未取得のチームがあるため、STEAMと同じくnullなら非表示にする
     （href=""のままだと同じページに飛び直すだけの死んだボタンになる）。 */
  const note = g.noteUrl
    ? `<a class="gd-steam-btn" href="${esc(g.noteUrl)}" target="_blank" rel="noopener">
        <span class="line">NOTEで</span><span class="line">読む</span>
      </a>`
    : '';
  const steam = g.steamUrl
    ? `<a class="gd-steam-btn" href="${esc(g.steamUrl)}" target="_blank" rel="noopener">
        <span class="line">STEAMで</span><span class="line">プレイする</span>
      </a>`
    : '';
  const intro = g.teamIntro
    ? `<div class="team-intro"><p>${esc(g.teamIntro)}</p></div>`
    : '';
  return `<div class="team-panel${intro ? '' : ' team-panel--solo'} reveal">
    <div class="team-panel-info">
      <div class="team-title-box">
        <span class="eyebrow">— TEAM //</span>
        <h2>チーム紹介</h2>
      </div>
      <p class="team-fact">チーム名：${esc(g.team)}</p>
      ${members}
      <div class="gd-actions">${note}${steam}</div>
    </div>
    ${intro}
  </div>`;
}
function detailSectionHTML(eyebrow, title, inner){
  return `<section class="gd-section reveal">
    <div class="team-title-box">
      <span class="eyebrow">— ${esc(eyebrow)} //</span>
      <h2>${esc(title)}</h2>
    </div>
    ${inner}
  </section>`;
}
function gameDetailHTML(g){
  const genres = (g.genres || []).map(x => `<span class="g-chip">${esc(x)}</span>`).join('');
  const video = g.video
    ? `<a class="btn" href="${esc(g.video)}" target="_blank" rel="noopener" style="--bc:var(--c-games)">${icon('i-play')} プレイ動画を見る</a>`
    : '';
  /* 概要はCSVのセル内改行をそのまま活かす。pre-wrapで流すと「折り返し」と
     「改行」が見分けられないので、空行＝段落の区切り（<p>）、単独の改行＝
     行送り（<br>）に組み分ける。詩のように改行を打った原文でも、段落ごとに
     間が空いた原文でも、書かれたとおりに出る。 */
  const overviewParas = (g.overview || '').split(/\n{2,}/)
    .map(p => p.trim()).filter(Boolean)
    .map(p => `<p>${p.split('\n').map(esc).join('<br>')}</p>`).join('');
  const overview = overviewParas
    ? detailSectionHTML('ABOUT', 'ゲーム概要', `<div class="gd-overview">${overviewParas}</div>`)
    : '';
  const hlItems = (g.highlights || []).filter(Boolean);
  const highlights = hlItems.length
    ? detailSectionHTML('HIGHLIGHTS', '見どころ',
        `<ul class="gd-highlights">${hlItems.map(h => `<li>${esc(h)}</li>`).join('')}</ul>`)
    : '';
  return `<div class="container">
    <a class="btn" data-game-back href="#" style="--bc:var(--c-games)">${icon('i-arrow-left')} 作品一覧へ戻る</a>
    <article class="game-detail reveal">
      <div class="gd-thumb">${thumbHTML(g.thumb, gameEmoji(g))}${g.playable ? '<span class="badge">出展作品</span>' : ''}</div>
      <div class="gd-body">
        <div class="meta"><span>[NO: ${esc(g.id)}]</span><span class="dim">[TEAM: ${esc(g.team)}]</span></div>
        <h2 class="gd-title">${esc(g.title)}</h2>
        <div class="gd-genres">${genres}</div>
        <p class="gd-desc">${esc(g.description)}</p>
        <div class="gd-actions">${video}</div>
      </div>
    </article>
    ${overview}
    ${highlights}
    ${teamDetailHTML(g)}
  </div>`;
}
function detailContainer(){
  return (KRC.mode === 'cockpit' && panel.classList.contains('on')) ? panelBody : $('#browse-body');
}
function openGameDetail(id){
  const g = (D.GAMES || []).find(x => x.id === id);
  if (!g) return;
  const cockpit = KRC.mode === 'cockpit' && panel.classList.contains('on');
  /* 一覧から開いたときだけ位置を覚える（詳細→詳細の遷移は今のところ
     無いが、念のため既に詳細を開いている間は上書きしない）。 */
  if (detailGameId == null) gamesScrollPos = cockpit ? panelBody.scrollTop : window.scrollY;
  detailGameId = id;
  /* ブラウズ中に games ビュー以外から来た場合は games の見え方に合わせる */
  if (!cockpit && current !== 'games'){
    current = 'games';
    applyTheme('games');
    document.body.classList.add('subpage');
  }
  const c = detailContainer();
  c.innerHTML = gameDetailHTML(g);
  c.scrollTop = 0;
  if (!cockpit) toTop();
  $$('.reveal', c).forEach((el,i)=> setTimeout(()=>el.classList.add('on'), 60+i*70));
}
function closeGameDetail(){
  if (detailGameId == null) return;
  detailGameId = null;
  const cockpit = KRC.mode === 'cockpit' && panel.classList.contains('on');
  renderInto(cockpit ? panelBody : $('#browse-body'), 'games', true);
  /* トップではなく、詳細を開く前にいた場所へ戻す。
     一覧の中身（作品グリッド）は home-extras.js の
     MutationObserverがこの直後に非同期で流し込むため、ここで即スクロール
     すると後から高さが増えて位置がずれる（スクロールアンカリングで
     さらにずれ幅が増幅される）。中身が入り切ってから合わせるよう
     rAFで1フレーム後ろにずらす。 */
  requestAnimationFrame(() => {
    if (cockpit) panelBody.scrollTop = gamesScrollPos;
    else scrollTo({top: gamesScrollPos, left: 0, behavior: 'instant'});
  });
}
/* ---------------------------------------------------------
   画面とURLの対応（ポートフォリオ化で追加）
   ホーム = ハッシュなし／ゲーム一覧 = #games／ドキュメンタリー = #documentary／
   作品詳細 = #game/NNN。ブラウザの「戻る・進む」と、URLを直接開いたときに
   同じ画面を出せるようにする。外部サイトへ飛ぶページ（SCHOOL）は対象外。
   搭乗中（cockpit）はゲートで移動する別の仕組みなので、作品詳細だけを扱う。
   --------------------------------------------------------- */
function viewFromHash(){
  const h = (location.hash || '').slice(1);
  if (!h || h === 'home') return 'home';
  /* URLは外から好きな文字を入れられるので、THEMES に「自分で書いた名前」が
     あるときだけ受け付ける。THEMES[h] だけで調べると、#constructor や
     #__proto__ のようにどのオブジェクトにも最初からある名前まで通ってしまい、
     goTo の途中でエラーになって以後の画面切り替えが止まっていた。 */
  return (Object.hasOwn(THEMES, h) && !THEMES[h].externalUrl) ? h : null;
}
function viewUrl(key){
  return location.pathname + location.search + (key === 'home' ? '' : '#' + key);
}
function onRoute(){
  const m = (location.hash || '').match(/^#game\/([\w-]+)$/);
  if (m){ openGameDetail(m[1]); return; }
  const view = viewFromHash();
  if (detailGameId != null){
    /* 詳細から一覧へ戻る（戻るボタン・スワイプ・ブラウザの「戻る」）は、
       詳細を開く前のスクロール位置を復元する closeGameDetail に任せる */
    if (view === 'games' || KRC.mode !== 'browse'){ closeGameDetail(); return; }
    detailGameId = null;
  }
  if (KRC.mode === 'browse' && view && view !== current) goTo(view);
}
window.addEventListener('hashchange', onRoute);

/* 詳細ページ内で左→右にスワイプ → 「作品一覧へ戻る」ボタンと同じ動作。
   マウスのドラッグ選択と衝突しないよう pointerType==='touch' のときだけ見る。
   縦方向優位のスワイプ（本文スクロール）は無視する。 */
let swipeStartX = null, swipeStartY = null;
addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch' && detailGameId != null){ swipeStartX = e.clientX; swipeStartY = e.clientY; }
  else { swipeStartX = null; swipeStartY = null; }
});
addEventListener('pointerup', e => {
  if (swipeStartX == null || e.pointerType !== 'touch') return;
  const dx = e.clientX - swipeStartX, dy = e.clientY - swipeStartY;
  swipeStartX = null; swipeStartY = null;
  if (detailGameId != null && dx > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) location.hash = 'games';
});

/* ---------------------------------------------------------
   コックピット内パネル
   --------------------------------------------------------- */
const panel = $('#panel'), panelBody = $('#panel-body');
/* ページを開いているか。DOMの表示（#panel.on）は3D側が「機体が正面に着いた」と
   知らせてきてから点くので、状態はこの変数で持つ。 */
let panelOpen = false;
function openPanel(key){
  /* externalUrl を持つページ（SCHOOL）は内部パネルを開かず、学校公式サイトを
     別タブで開く。ヘッダーナビ経由でここに来た場合の保険（ゲート経由は
     KRC.onGateSelect 側で先に弾く）。 */
  if (THEMES[key].externalUrl){ window.open(THEMES[key].externalUrl, '_blank', 'noopener'); return; }
  current = key;
  applyTheme(key);
  $('#flash').classList.remove('on'); void $('#flash').offsetWidth; $('#flash').classList.add('on');
  /* withHead はブラウズ側（renderBrowse）と同じ条件にする。ホームはヒーローが
     見出しを兼ねているので付けない。ここだけ true にしていたせいで、搭乗中の
     ホームにだけ「HOME. ホーム」の見出しが乗っていた。 */
  renderInto(panelBody, key, key !== 'home');
  panel.scrollTop = 0;
  panel.classList.remove('shatter','dmg-1','dmg-2','dmg-3');     // 崩落中に開き直された場合や前回のひびをリセット
  panelDamage = 0;
  panelOpen = true;
  document.body.classList.add('panel-open');   // 読むモード（射撃UIを引っ込める）
  /* 倒したままページが開くと視界が流れ続けるので、スティックは中立に戻す
     （pointer-events を切るタイミング次第で pointerup を取り逃すため） */
  stickId = null; stickReset();
  /* 3D側：ゲートがあった位置に枠が開き、機体がその正面へ寄る。
     文字のページはその移動が終わってから出す（動いている間にDOMを
     拡大縮小させると、全画面ぶんの描き直しでスマホが固まるため）。 */
  if (KRC.panel3D) KRC.panel3D.show(); else panel.classList.add('on');
  $('#hud-mode').textContent = THEMES[key].label;
  if (KRC.mode === 'cockpit'){
    /* スマホではページがほぼ全画面を覆うので「ページの外を狙う」が成立しない。
       別のページへは、閉じてから別のゲートを撃ってもらう。 */
    toast(isTouch
      ? '✕ ボタンで閉じます／別のページは閉じてからゲートを撃ってください'
      : 'ページの外を狙えば撃てます／別のゲートを撃つとそちらへ移ります／[C] ✕ ESC で閉じる');
  }
}
/* 3D側から：機体がページの正面に着いた＝文字を出してよい */
KRC.onPanelReady = () => { if (panelOpen) panel.classList.add('on'); };
function closePanel(){
  if (!panelOpen || panel.classList.contains('shatter')) return;
  panelOpen = false;
  /* 撃ち落としたときと同じ質感で崩す：グリッチ → 破片 → 落下 */
  panel.classList.add('shatter');
  sfx('gate');
  if (KRC.panel3D) KRC.panel3D.hide();
  setTimeout(()=>{
    panel.classList.remove('on','shatter');
    document.body.classList.remove('panel-open');
  }, 180);
  $('#hud-mode').textContent = 'CRUISE';
}
/* 搭乗中でもいつでもページ内容を読めるようにするトグル。
   画面上のボタンは消したので、いまの入口はキーボードの [C] だけ
   （タッチ端末はゲートを撃つ／✕ で開閉する）。 */
function togglePanel(){
  if (panel.classList.contains('shatter')) return;   // 崩落アニメ中は無視
  if (panelOpen) closePanel();
  else openPanel(current);
}
$('#panel-close').addEventListener('click', closePanel);

/* ---------------------------------------------------------
   カーソル
   --------------------------------------------------------- */
const dot = $('#cur-dot'), ring = $('#cur-ring'), curLabel = $('#cur-label');
const pointer = KRC.pointer;

function centerAim(){ KRC.aim.x = innerWidth/2; KRC.aim.y = innerHeight/2; }
/* 操作方法は途中で切り替わりうるので、リスナは常に張って中で見る */
if (isTouch) centerAim();
['resize','orientationchange'].forEach(ev => addEventListener(ev, () => { if (isTouch) centerAim(); }));

const reticleEl = $('#reticle');
const AIM_SPEED = 900;          // 照準の移動速度[px/秒]（スティック全倒し時）
const AIM_MARGIN = 40;          // 画面端からの余白[px]。ここに張り付くとスクロール開始
const EDGE_SCROLL_SPEED = 700;  // 端に張り付いている間のページスクロール速度[px/秒]
let lastAimT = performance.now();
function updateTouchAim(){
  const now = performance.now();
  const dt = Math.min((now - lastAimT)/1000, .05);
  lastAimT = now;
  if (!isTouch || KRC.mode !== 'cockpit' || panelOpen) return;
  const sx = KRC.stick.x, sy = KRC.stick.y;
  if (!sx && !sy) return;
  KRC.aim.x = Math.min(innerWidth  - AIM_MARGIN, Math.max(AIM_MARGIN, KRC.aim.x + sx*AIM_SPEED*dt));
  KRC.aim.y = Math.min(innerHeight - AIM_MARGIN, Math.max(AIM_MARGIN, KRC.aim.y + sy*AIM_SPEED*dt));
  reticleEl.style.transform = `translate(${KRC.aim.x}px,${KRC.aim.y}px)`;
  /* 縦方向、端に張り付いたままさらに同じ向きへ倒しているならページを送る */
  if (sy > 0 && KRC.aim.y >= innerHeight - AIM_MARGIN) scrollBy(0, sy*EDGE_SCROLL_SPEED*dt);
  else if (sy < 0 && KRC.aim.y <= AIM_MARGIN) scrollBy(0, sy*EDGE_SCROLL_SPEED*dt);
}

/* ---------------------------------------------------------
   オープニング中のカーソル復帰
   ---------------------------------------------------------
   演出中はカーソル（照準）を伏せているが、伏せたままだとSKIPボタンを
   狙えない。マウス／トラックパッドを動かした間だけ照準を戻し、
   CURSOR_WAKE_MS 動きが無ければまた伏せる。
   CSS側の対応は ui-fx.css の body.opening.cursor-wake を参照。
   --------------------------------------------------------- */
const CURSOR_WAKE_MS = 2000;
let cursorWakeTimer = 0;
function wakeCursor(){
  if (KRC.mode !== 'opening') return;
  document.body.classList.add('cursor-wake');
  clearTimeout(cursorWakeTimer);
  cursorWakeTimer = setTimeout(sleepCursor, CURSOR_WAKE_MS);
}
function sleepCursor(){
  clearTimeout(cursorWakeTimer);
  document.body.classList.remove('cursor-wake');
}

addEventListener('pointermove', e => {
  /* マウスが動いた＝PC操作。タッチスクリーン付きノートPCでも、
     触られるまではこちらに寄せる（詳しくは冒頭の isTouch の説明） */
  if (e.pointerType === 'mouse') setInputMode(false);
  else if (e.pointerType === 'touch') setInputMode(true);
  /* 指でなぞった場合は照準そのものが出ない（body.touch で display:none）
     ので、マウス／ペン相当の動きだけを合図にする */
  if (e.pointerType !== 'touch') wakeCursor();
  pointer.x = e.clientX; pointer.y = e.clientY;
  /* PCはカーソルがそのまま照準。スマホは中央固定なので触らない */
  if (!isTouch){ KRC.aim.x = pointer.x; KRC.aim.y = pointer.y; }
  KRC.overPanel = !!(e.target.closest && e.target.closest('#panel'));
}, {passive:true});

const AIM = 'a, button, .hud-card, [data-view]';
addEventListener('pointerover', e => {
  /* 搭乗中の照準表示は3D側(onAimHover)が毎フレーム持っているので、
     ページの上でない限りここでは触らない。触ると、ゲートを捉えたまま
     画面を1回タップしただけでロック表示が消えたきり戻らなくなる
     （onAimHover は「対象が変わった時」しか通知しないため）。 */
  if (KRC.mode === 'cockpit' && !KRC.overPanel) return;
  const t = e.target.closest(AIM);
  /* ページの上でも照準は出したまま。リンクに重なればロック表示に変わる */
  document.body.classList.toggle('aiming', !!t);
  if (t) curLabel.textContent = t.dataset.view ? `LOCK ▸ ${(THEMES[t.dataset.view]||{}).label||''}` : 'TARGET LOCK';
}, {passive:true});

/* コックピット中：3D側からゲート/ドローンへのホバーを毎フレーム通知。
   PCでは照準拡大＋対象の浮き上がりだけを行い、遷移・撃墜は行わない（クリックが必要） */
KRC.onAimHover = (on, label) => {
  if (KRC.mode !== 'cockpit') return;
  document.body.classList.toggle('aiming', on);
  if (on) curLabel.textContent = label;
};

/* =========================================================
   パンチ / キック（＝ページ遷移・ドローン撃墜）
   PC：ホバーは照準拡大のみ。ゲート・ドローンともクリックで発火
   スマホ：タップした瞬間にゲート・ドローンどちらも発火（ホバー概念なし）
   ========================================================= */
const scoreEl = $('#hud-score'), killEl = $('#hud-kill');
let score = 0, kills = 0;

/* 「サイトを壊していく」演出（試験実装）。ページ面(hit.kind==='panel')を
   繰り返し撃つとひびが濃くなり(#panel.dmg-1〜3、core-3d.css)、既定回数で
   本当に壊れる。壊れ切ったときは、元々あった「ページを閉じる」演出
   （closePanel()＝グリッチ→破片→落下、#panel.shatter）をそのまま
   フィナーレとして流用する。ゲートは releasePanelGate() で元の位置へ
   戻るので、また撃てば何度でも壊せる。 */
let panelDamage = 0;
const PANEL_BREAK_HITS = 4;
function breakPanel(){
  panelDamage = 0;
  panel.classList.remove('dmg-1','dmg-2','dmg-3');
  score += 50; kills++;
  scoreEl.textContent = score; killEl.textContent = kills;
  const d = document.createElement('div');
  d.className = 'dmg'; d.textContent = 'SITE DESTROYED +50';
  d.style.left = '50%'; d.style.top = '44%'; d.style.fontSize = '1.3rem';
  document.body.appendChild(d); setTimeout(()=>d.remove(), 900);
  toast('サイトを撃破しました！ゲートが再出現します');
  closePanel();
}

/* 「実サイトを壊す」当たり判定（試験実装）。搭乗後は3Dのゲート部屋を
   出さず実サイト(#browse／.site-header)をそのまま見せているので、
   KRC.fire()（3Dレイキャスト）が何も拾わなかった＝this座標に実際に
   描かれている本物のDOM要素を割り出して撃つ。
   ・#look-layer / #fire-btn / #cockpit は狙いを塞がないよう一時的に
     pointer-events:none にしてから調べる（でないと自分自身に当たる）。
   ・a/button/.nav 配下は上の pointerdown 委譲で既に弾かれているので
     ここに来る時点で「押せる部品」は含まれない＝ナビ操作を壊さない。 */
const siteDamage = new WeakMap();
const SITE_BREAK_HITS = 3;
const BREAKABLE_SITE_SEL =
  '.card, img, video, .flagship-media, ' +
  '.games-block, .ticker, .manifest-sec, .cta-band, ' +
  '.sec, .view, .b-chat-intro';
const TEXT_LINE_SEL = 'h1, h2, h3, .lead, .eyebrow, p, li';
function elementAtBypassingOverlay(x, y){
  const overlays = [lookLayer, fireBtn, $('#cockpit')].filter(Boolean);
  const prev = overlays.map(el => el.style.pointerEvents);
  overlays.forEach(el => { el.style.pointerEvents = 'none'; });
  const el = document.elementFromPoint(x, y);
  overlays.forEach((el, i) => { el.style.pointerEvents = prev[i]; });
  return el;
}
/* 行ごとの当たり判定はDOMを行単位に分割し直さない（.hl-passionなど入れ子の
   装飾付き見出しを壊さないため）。代わりにRange.getClientRects()で「今
   実際に何行に折り返って見えているか」を毎回測るだけにする。キーは
   要素内の相対Y座標（2px単位に丸め、サブピクセルの揺れを吸収）。 */
const lineDamage = new WeakMap(); // 要素 -> Map(行キー -> {hits, broken})
function lineRectsOf(el){
  const range = document.createRange();
  range.selectNodeContents(el);
  return Array.from(range.getClientRects()).filter(r => r.width > 2 && r.height > 2);
}
function strikeTextLine(el, x, y){
  const rects = lineRectsOf(el);
  const rect = rects.find(r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  if (!rect) return null;
  const elTop = el.getBoundingClientRect().top;
  const key = Math.round((rect.top - elTop) / 2) * 2;
  let lines = lineDamage.get(el);
  if (!lines){ lines = new Map(); lineDamage.set(el, lines); }
  let st = lines.get(key);
  if (!st){ st = {hits:0, broken:false}; lines.set(key, st); }
  if (st.broken) return null;
  st.hits++;
  const broken = st.hits >= SITE_BREAK_HITS;
  paintLineHit(el, rect, broken);
  if (broken){
    st.broken = true;
    let doneCount = 0; lines.forEach(s => { if (s.broken) doneCount++; });
    /* krc-broken（core-3d.cssの丸ごとフェードアニメ）は使わない。行ごとに
       既にテキストを消してあるので、それを二重に上書きすると却って
       不自然になる。ここではクリック判定を止めるためだけの印。 */
    if (doneCount >= rects.length) el.classList.add('krc-text-done');
  }
  return {kind:'site', broken};
}
function strikeSite(x, y){
  const el = elementAtBypassingOverlay(x, y);
  if (!el) return null;
  const textTarget = el.closest(TEXT_LINE_SEL);
  if (textTarget){
    if (textTarget.classList.contains('krc-text-done')) return null;
    return strikeTextLine(textTarget, x, y);
  }
  const target = el.closest(BREAKABLE_SITE_SEL);
  if (!target || target.classList.contains('krc-broken')) return null;
  const n = (siteDamage.get(target) || 0) + 1;
  target.classList.remove('krc-dmg-1','krc-dmg-2');
  if (n >= SITE_BREAK_HITS){
    siteDamage.delete(target);
    target.classList.add('krc-broken');
    return {kind:'site', broken:true};
  }
  siteDamage.set(target, n);
  target.classList.add('krc-dmg-'+n);
  return {kind:'site', broken:false};
}
function repairSite(){
  $$('.krc-broken, .krc-dmg-1, .krc-dmg-2').forEach(el => {
    el.classList.remove('krc-broken','krc-dmg-1','krc-dmg-2');
    siteDamage.delete(el);
  });
  $$(TEXT_LINE_SEL).forEach(el => { el.classList.remove('krc-text-done'); lineDamage.delete(el); });
  $$('.krc-shatter-text').forEach(span => span.replaceWith(...span.childNodes));
}
function findLineTextRange(el, top, bottom){
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node, startNode = null, startOffset = 0, endNode = null, endOffset = 0;
  const probe = document.createRange();
  while ((node = walker.nextNode())){
    const text = node.textContent;
    for (let i = 0; i < text.length; i++){
      probe.setStart(node, i); probe.setEnd(node, i + 1);
      const cr = probe.getBoundingClientRect();
      if (cr.width === 0 && cr.height === 0) continue;
      const midY = (cr.top + cr.bottom) / 2;
      if (midY >= top - 1 && midY <= bottom + 1){
        if (!startNode){ startNode = node; startOffset = i; }
        endNode = node; endOffset = i + 1;
      }
    }
  }
  if (!startNode) return null;
  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return range;
}
function shatterLineText(el, rect){
  const range = findLineTextRange(el, rect.top, rect.bottom);
  if (range){
    const span = document.createElement('span');
    span.className = 'krc-shatter-text';
    span.appendChild(range.extractContents());
    range.insertNode(span);
    requestAnimationFrame(() => span.classList.add('go'));
  }
  shatterBurst(rect);
}
function shatterBurst(rect){
  const cx = rect.left + rect.width/2, cy = rect.top + rect.height/2;
  siteHitFx(cx, cy, true);
  const n = 10 + Math.floor(Math.random()*5);
  for (let i=0;i<n;i++){
    const shard = document.createElement('i');
    shard.className = 'krc-shard';
    const sw = rect.width/4 + Math.random()*(rect.width/4);
    const sh = rect.height;
    shard.style.left = (rect.left + Math.random()*Math.max(0, rect.width - sw)) + 'px';
    shard.style.top = rect.top+'px';
    shard.style.width = sw+'px';
    shard.style.height = sh+'px';
    const p = () => (25 + Math.random()*50).toFixed(0);
    shard.style.clipPath = `polygon(${p()}% 0%, 100% ${p()}%, ${p()}% 100%, 0% ${p()}%)`;
    shard.style.setProperty('--dx', ((Math.random()-.5)*150).toFixed(0)+'px');
    shard.style.setProperty('--dy', (40 + Math.random()*90).toFixed(0)+'px');
    shard.style.setProperty('--rot', ((Math.random()-.5)*280).toFixed(0)+'deg');
    shard.style.animationDelay = (Math.random()*70).toFixed(0)+'ms';
    fxLayer.appendChild(shard);
    setTimeout(()=>shard.remove(), 760);
  }
}
function paintLineHit(el, rect, broken){
  if (!broken){
    const cx = rect.left + rect.width/2, cy = rect.top + rect.height/2;
    siteHitFx(cx, cy, false);
    const flash = document.createElement('i');
    flash.className = 'krc-line-flash';
    flash.style.left = rect.left+'px'; flash.style.top = rect.top+'px';
    flash.style.width = rect.width+'px'; flash.style.height = rect.height+'px';
    fxLayer.appendChild(flash);
    setTimeout(()=>flash.remove(), 260);
    return;
  }
  shatterLineText(el, rect);
}
function siteHitFx(x, y, big){
  const burst = document.createElement('i');
  burst.className = 'burst' + (big ? ' big' : '');
  burst.style.left = x+'px'; burst.style.top = y+'px';
  fxLayer.appendChild(burst); setTimeout(()=>burst.remove(), 460);

  if (big){
    const ring = document.createElement('i');
    ring.className = 'fx-ring';
    ring.style.left = x+'px'; ring.style.top = y+'px';
    fxLayer.appendChild(ring); setTimeout(()=>ring.remove(), 620);
  }

  const fire = document.createElement('i');
  fire.className = 'fx-fire' + (big ? ' big' : '');
  fire.style.left = x+'px'; fire.style.top = y+'px';
  fxLayer.appendChild(fire); setTimeout(()=>fire.remove(), 700);

  const smokeN = big ? 9 : 4;
  for (let i=0;i<smokeN;i++){
    const s = document.createElement('i');
    s.className = 'fx-smoke';
    const a = Math.random()*Math.PI*2, d = 8 + Math.random()*(big ? 42 : 20);
    s.style.left = x+'px'; s.style.top = y+'px';
    s.style.setProperty('--dx', Math.cos(a)*d + 'px');
    s.style.setProperty('--dy', Math.sin(a)*d + 'px');
    fxLayer.appendChild(s); setTimeout(()=>s.remove(), 1050);
  }

  const debrisN = big ? 20 : 8;
  for (let i=0;i<debrisN;i++){
    const d = document.createElement('i');
    d.className = 'fx-debris';
    const a = Math.random()*Math.PI*2, dist = 20 + Math.random()*(big ? 110 : 50);
    d.style.left = x+'px'; d.style.top = y+'px';
    d.style.setProperty('--dx', Math.cos(a)*dist + 'px');
    d.style.setProperty('--dy', Math.sin(a)*dist + 'px');
    fxLayer.appendChild(d); setTimeout(()=>d.remove(), 650);
  }

  const sparkN = big ? 14 : 7;
  for (let i=0;i<sparkN;i++){
    const s = document.createElement('i');
    s.className = 'spark';
    const a = Math.random()*Math.PI*2, d = 18 + Math.random()*(big ? 74 : 46);
    s.style.left = x+'px'; s.style.top = y+'px';
    s.style.setProperty('--dx', Math.cos(a)*d + 'px');
    s.style.setProperty('--dy', Math.sin(a)*d + 'px');
    fxLayer.appendChild(s); setTimeout(()=>s.remove(), 520);
  }
}

/* 搭乗直後だけの操作案内（FIREボタンの点滅＋「クリックして攻撃」の文言）。
   finishBoard() が出し、最初の1発（strike()）で消す。 */
let boardHintActive = false;
const boardHintEl = $('#board-hint');
function showBoardHint(){
  boardHintActive = true;
  fireBtn.classList.add('hint');
  boardHintEl.textContent = isTouch ? 'FIREボタンをタップ' : 'クリックして攻撃';
  boardHintEl.classList.add('on');
}
function clearBoardHint(){
  if (!boardHintActive) return;
  boardHintActive = false;
  fireBtn.classList.remove('hint');
  boardHintEl.classList.remove('on');
}

function strike(x, y){
  clearBoardHint();          // 攻撃が成立したかに関わらず、撃った時点で案内は役目を終える
  let hit = KRC.fire ? KRC.fire(x, y) : null;
  /* 3D側（KRC.fire）が何も拾わなかったとき＝搭乗後も実サイトを見せて
     いるこのモードでは基本毎回、実サイト側の当たり判定にフォールバック */
  if (!hit && KRC.mode === 'cockpit') hit = strikeSite(x, y);
  sfx('shot');                                   // 外しても発砲音は鳴らす
  if (!hit) return null;
  document.body.classList.add('recoil');
  setTimeout(()=>document.body.classList.remove('recoil'), 80);
  KRC.onHit(hit, x, y);
  return hit;
}

/* --- 射撃ボタン（スマホ） -----------------------------------
   撃つ先は常に画面中央の照準(KRC.aim)であって、押した指の座標ではない。
   スティックとは別の pointerId で動くので、視点を振りながら撃てる。 */
const fireBtn = $('#fire-btn');
const FIRE_INTERVAL = 150;                       // 長押し連射の間隔[ms]
let fireId = null, fireTimer = null;
function fireOnce(){
  if (KRC.mode !== 'cockpit'){ stopFire(); return; }
  const hit = strike(KRC.aim.x, KRC.aim.y);
  /* ゲートを撃ち抜くとページが開くので、そこで連射を止める */
  if (hit && hit.kind === 'gate') stopFire();
}
/* 連射を止めるだけ。指はまだボタンに乗っているかもしれないので fireId は保持する。
   ここで fireId を消すと、そのあと本当に指が離れたときの pointerup が
   「知らないポインタ」として弾かれ、二度と止められなくなる。 */
function stopFire(){
  clearInterval(fireTimer); fireTimer = null;
  fireBtn.classList.remove('on');
}
/* 指が離れた（or 取り消された） */
function releaseFire(){ stopFire(); fireId = null; }
fireBtn.addEventListener('pointerdown', e => {
  if (KRC.mode !== 'cockpit') return;
  e.preventDefault();
  fireId = e.pointerId;
  fireBtn.classList.add('on');
  try { fireBtn.setPointerCapture(fireId); } catch {}
  /* 連射タイマーを張ってから1発目を撃つ。逆順だと、1発目がゲートに当たって
     stopFire() したあとにタイマーを張り直してしまい、撃ちっぱなしになる。 */
  clearInterval(fireTimer);
  fireTimer = setInterval(fireOnce, FIRE_INTERVAL);
  fireOnce();
});
['pointerup','pointercancel','lostpointercapture'].forEach(ev => fireBtn.addEventListener(ev, e => {
  if (e.pointerId !== fireId) return;
  releaseFire();
}));

/* ページ面への着弾。WebGLの光はページ（素のDOM）の裏に隠れてしまうので、
   弾道・着弾・画面のグリッチをすべてページより手前のDOMで描く。 */
const fxLayer = $('#fx-layer');
function panelBeam(from, to){
  const dx = to.x - from.x, dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const beam = document.createElement('i');
  beam.className = 'beam';
  beam.style.left = from.x+'px'; beam.style.top = from.y+'px';
  beam.style.width = len+'px';
  beam.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
  fxLayer.appendChild(beam);
  setTimeout(()=>beam.remove(), 260);

  const burst = document.createElement('i');
  burst.className = 'burst';
  burst.style.left = to.x+'px'; burst.style.top = to.y+'px';
  fxLayer.appendChild(burst);
  setTimeout(()=>burst.remove(), 460);

  for (let i=0;i<7;i++){
    const s = document.createElement('i');
    s.className = 'spark';
    const a = Math.random()*Math.PI*2, d = 18 + Math.random()*46;
    s.style.left = to.x+'px'; s.style.top = to.y+'px';
    s.style.setProperty('--dx', Math.cos(a)*d + 'px');
    s.style.setProperty('--dy', Math.sin(a)*d + 'px');
    fxLayer.appendChild(s);
    setTimeout(()=>s.remove(), 520);
  }
  /* 撃たれた瞬間だけ画面が乱れる */
  panel.classList.add('shot');
  setTimeout(()=>panel.classList.remove('shot'), 200);
}

KRC.onHit = (hit, x, y) => {
  const m = document.createElement('div');
  m.className = 'hitmark'; m.textContent = '✕';
  m.style.left = x+'px'; m.style.top = y+'px';
  document.body.appendChild(m); setTimeout(()=>m.remove(), 480);

  if (hit.kind === 'panel'){
    panelBeam(hit.from, hit.to);
    if (hit.from2) panelBeam(hit.from2, hit.to);   // 左右の砲から同時に撃っている
    sfx('hit');
    panelDamage++;
    if (panelDamage >= PANEL_BREAK_HITS){ breakPanel(); }
    else { panel.classList.remove('dmg-1','dmg-2','dmg-3'); panel.classList.add('dmg-'+panelDamage); }
    return;
  }
  if (hit.kind === 'drone'){
    const d = document.createElement('div');
    d.className = 'dmg'; d.textContent = '+' + hit.score;
    d.style.left = x+'px'; d.style.top = (y-18)+'px';
    document.body.appendChild(d); setTimeout(()=>d.remove(), 820);
    score += hit.score; kills++;
    scoreEl.textContent = score; killEl.textContent = kills;
    sfx('hit');
    return;
  }
  if (hit.kind === 'site'){
    siteHitFx(x, y, hit.broken);   // 壊れる瞬間(big)は爆発を一回り大きくする
    if (hit.broken){
      sfx('gate');
      $('#flash').classList.remove('on'); void $('#flash').offsetWidth; $('#flash').classList.add('on');
      if (KRC.kick) KRC.kick();
      const d = document.createElement('div');
      d.className = 'dmg'; d.textContent = '+20';
      d.style.left = x+'px'; d.style.top = (y-18)+'px';
      document.body.appendChild(d); setTimeout(()=>d.remove(), 820);
      score += 20; kills++;
      scoreEl.textContent = score; killEl.textContent = kills;
    } else {
      sfx('hit');
    }
  }
};

/* ゲート選択 → ページ遷移（コックピットは維持） */
KRC.onGateSelect = key => {
  sfx('gate');
  /* SCHOOLは内部ページを開かず学校公式サイトへ。撃たれて伏せられたゲートは
     パネルを開かないままだと元の位置に戻れないので、ここで明示的に戻す。 */
  if (THEMES[key].externalUrl){
    if (KRC.setPanelGate) KRC.setPanelGate(null);
    window.open(THEMES[key].externalUrl, '_blank', 'noopener');
    return;
  }
  score += 100; scoreEl.textContent = score;
  const t = THEMES[key];
  setThemeVars(t.color);
  setTimeout(()=>openPanel(key), 160);
};

/* 作品カードを撃ち割った → コックピットの中にその作品の詳細ページを開く。
   一覧（games）のページを開いてから詳細に差し替えるので、詳細の
   「作品一覧へ戻る」でそのまま一覧に戻れる。URLも #game/NNN にそろえる。 */
KRC.onWorkSelect = id => {
  if (!(D.GAMES || []).some(g => g.id === id)) return;
  sfx('gate');
  score += 100; scoreEl.textContent = score;
  if (KRC.setPanelGate) KRC.setPanelGate(null);   // 別の板のページを開いていたら、その板を戻す
  setThemeVars(THEMES.games.color);
  setTimeout(() => {
    if (KRC.mode !== 'cockpit') return;          // 待っている間に降りていたら開かない
    detailGameId = null;
    openPanel('games');
    const h = 'game/' + id;
    if (location.hash.slice(1) === h) openGameDetail(id);
    else location.hash = h;
  }, 700);   // 割れて破片が飛び散るのを見せてから開く
};

addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  /* リンク・ボタン・スティック域の操作を優先。
     #stick-zone を除外していなかったため、スティックを掴むたびに
     その指の位置へ発砲していた（＝狙いを動かすと必ず暴発していた）。 */
  if (e.target.closest('a, button, .nav, #stick-zone')) return;
  /* ページを開いている間も撃てる。ページの外なら空間へ、
     ページの面ならその画面を撃ち抜く（別のゲートを撃てばそちらへ移る）。 */
  if (KRC.mode === 'cockpit'){
    /* スマホの射撃は射撃ボタン専用。画面のどこを触っても撃てる状態だと、
       視点操作やページのスクロールのたびに暴発してしまう。 */
    if (isTouch) return;
    strike(e.clientX, e.clientY);
    return;
  }
  /* ブラウズ中はロボットを小突ける */
  if (KRC.mode === 'browse' && robotHover && KRC.poke){
    KRC.poke();
    sfx('poke');
    const m = document.createElement('div');
    m.className = 'hitmark'; m.textContent = '✦';
    m.style.left = e.clientX+'px'; m.style.top = e.clientY+'px';
    document.body.appendChild(m); setTimeout(()=>m.remove(), 480);
  }
});

/* ロボットにカーソルが乗っているか（3D側から通知） */
let robotHover = false;
KRC.onRobotHover = on => {
  if (on === robotHover) return;
  robotHover = on;
  if (KRC.mode !== 'browse') return;
  document.body.classList.toggle('aiming', on);
  if (on) curLabel.textContent = 'TOUCH KRC-01';
};

/* --- キー操作 --------------------------------------------- */
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'c' && KRC.mode === 'cockpit') togglePanel();
  if (k === 'm' && KRC.mode === 'cockpit') document.body.classList.toggle('uiopen');
  if (e.key === 'Escape'){
    if (KRC.mode === 'cockpit'){ panelOpen ? closePanel() : eject(); }
    else if (KRC.mode === 'boarding') skipBoarding();
    else if (KRC.mode === 'opening' && KRC.skipOpening) KRC.skipOpening();
  }
});

/* --- 視線操作（左スティック・スマホ） -----------------------
   移動は持たないので、画面左側のドラッグは「首を振る」ためだけに使う。

   以前はスティックが KRC.pointer（＝照準の座標）を直接動かしていたため、
   ①指を離すと照準が画面中央へ戻ってしまう ②照準と射撃座標がずれる
   という問題があった。いまは倒し量を -1〜1 で渡すだけにし、
   3D側が「回る速さ」として積算する（＝離しても向きがその場に残る）。 */
const stickZone = $('#stick-zone'), stickBase = $('#stick-base'), stickKnob = $('#stick-knob');
const STICK_R = 52;
const STICK_DEAD = 0.12;                 // 中心付近の遊び。置いた指の微動で視界が流れるのを防ぐ
let stickId = null, stickOrigin = {x:0, y:0};
function stickMove(dx, dy){
  const d = Math.hypot(dx, dy);
  const k = d > STICK_R ? STICK_R/d : 1;
  dx *= k; dy *= k;
  stickKnob.style.transform = `translate(${dx}px,${dy}px)`;
  const nx = dx/STICK_R, ny = dy/STICK_R;
  const n = Math.hypot(nx, ny);
  if (n < STICK_DEAD){ KRC.stick.x = KRC.stick.y = 0; return; }
  /* 遊びのぶんを差し引いて 0〜1 に伸ばし直す（境目で急に動き出さないように） */
  const s = (n - STICK_DEAD)/(1 - STICK_DEAD)/n;
  KRC.stick.x = nx*s; KRC.stick.y = ny*s;
}
function stickReset(){
  KRC.stick.x = KRC.stick.y = 0;   // 視界は戻さない。倒すのをやめるだけ
  stickKnob.style.transform = '';
  stickBase.classList.remove('on');
  stickZone.classList.remove('held');
  /* 掴んだ位置に置いたままの inline left/top を消し、CSS側の定位置
     （left:16%;bottom:22%）へ戻す。常時表示になった今、消さないと
     指を離すたびにスティックが最後に触れた場所に居座ってしまう。 */
  stickBase.style.left = '';
  stickBase.style.top = '';
}
stickZone.addEventListener('pointerdown', e => {
  e.preventDefault();
  stickId = e.pointerId;
  stickOrigin = {x:e.clientX, y:e.clientY};
  /* #stick-base は #stick-zone を基準に絶対配置されるので、ビューポート座標の
     clientX/Y をそのまま入れると zone の左上ぶんずれる（zone は画面左下の
     一部しか占めていない）。zone の位置を引いてローカル座標に直す。 */
  const r = stickZone.getBoundingClientRect();
  stickBase.style.left = (e.clientX - r.left)+'px';
  stickBase.style.top  = (e.clientY - r.top )+'px';
  stickBase.classList.add('on');
  stickZone.classList.add('held');
  stickZone.setPointerCapture(stickId);
});
stickZone.addEventListener('pointermove', e => {
  if (e.pointerId !== stickId) return;
  stickMove(e.clientX - stickOrigin.x, e.clientY - stickOrigin.y);
});
['pointerup','pointercancel'].forEach(ev => stickZone.addEventListener(ev, e => {
  if (e.pointerId !== stickId) return;
  stickId = null;
  stickReset();
}));

const lookLayer = $('#look-layer');

/* --- レーダー --------------------------------------------- */
const radar = $('#radar'), rctx = radar.getContext('2d');
function drawRadar(){
  const R = 66, range = 34;
  rctx.clearRect(0,0,132,132);
  const theme = getComputedStyle(document.documentElement).getPropertyValue('--theme').trim();
  rctx.strokeStyle = theme; rctx.globalAlpha = .5;
  rctx.beginPath(); rctx.arc(R,R,R-2,0,7); rctx.stroke();
  rctx.beginPath(); rctx.arc(R,R,(R-2)/2,0,7); rctx.stroke();
  rctx.globalAlpha = 1;
  const d = KRC.getRadar && KRC.getRadar();
  if (!d) return;
  // 自機（常に上向き）
  rctx.fillStyle = '#fff';
  rctx.beginPath(); rctx.moveTo(R,R-7); rctx.lineTo(R-5,R+6); rctx.lineTo(R+5,R+6); rctx.closePath(); rctx.fill();
  d.gates.forEach(g => {
    const dx = g.x - d.x, dz = g.z - d.z;
    /* 自機の向きを上にするよう回転。
       正面ベクトル f=(sinY,0,cosY)、その右手側 r=f×(0,1,0)=(-cosY,0,sinY) に射影する。
       rx は r への射影なので dz*sinY - dx*cosY。ここを dx*cosY - dz*sinY（＝ -r への
       射影）にすると左右が鏡像になり、レーダーの光点がメニュー板と逆順に並ぶ。 */
    const Y = -d.yaw;
    const rx = dz*Math.sin(Y) - dx*Math.cos(Y);   // 右手側Rへの射影（右が+）
    const rz = dx*Math.sin(Y) + dz*Math.cos(Y);   // 正面Fへの射影（前が+）
    const px = R + (rx/range)*(R-8), py = R - (rz/range)*(R-8);
    const dist = Math.hypot(rx,rz);
    rctx.fillStyle = g.color;
    rctx.globalAlpha = dist > range ? .35 : 1;
    const cx = Math.max(6, Math.min(126, px)), cy = Math.max(6, Math.min(126, py));
    rctx.beginPath(); rctx.arc(cx, cy, 4, 0, 7); rctx.fill();
    rctx.globalAlpha = 1;
  });
}

/* ---------------------------------------------------------
   効果音（WebAudio）
   --------------------------------------------------------- */
let AC = null;
const audio = () => (AC ||= new (window.AudioContext||window.webkitAudioContext)());
function noiseBuf(ctx, sec){
  const b = ctx.createBuffer(1, ctx.sampleRate*sec, ctx.sampleRate), d = b.getChannelData(0);
  for (let i=0;i<d.length;i++) d[i] = (Math.random()*2-1)*(1-i/d.length);
  return b;
}
function beep(ctx,t,freq,dur,vol,type='square'){
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq,t);
  g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(.001,t+dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t+dur+.02);
}
/* 音の高さを f0 → f1 へ一気に変える音（ビームの「ビュン」、爆発の「ドン」など） */
function sweep(ctx, t, type, f0, f1, dur, vol, lp){
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t+dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t+dur);
  let node = o;
  if (lp){
    const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(lp[0], t); f.frequency.exponentialRampToValueAtTime(lp[1], t+dur);
    node = o.connect(f);
  }
  node.connect(g).connect(ctx.destination); o.start(t); o.stop(t+dur+.02);
}
/* 雑音を短く鳴らす（type と周波数で「パキッ」「ドン」などの質感を変える） */
function noiseHit(ctx, t, dur, vol, type, f0, f1){
  const src = ctx.createBufferSource(); src.buffer = noiseBuf(ctx, dur);
  const f = ctx.createBiquadFilter(); f.type = type;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1 || f0, t+dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t+dur);
  src.connect(f).connect(g).connect(ctx.destination); src.start(t); src.stop(t+dur+.02);
}
function sfx(kind){
  let ctx; try{ ctx = audio(); }catch{ return; }
  if (ctx.state === 'suspended') ctx.resume();
  const t = ctx.currentTime;
  switch(kind){
    /* ビームの発射音（ポートフォリオ化で作り直し）。以前は雑音をこもらせた
       「ボフッ」だけだったので、高い音から一気に下がる「ビュン」を主役にして、
       左右2門ぶんの厚み（少しずらした2本目）と、腹に来る低音を重ねた。 */
    case 'shot':
      sweep(ctx, t, 'sawtooth', 2600, 160, .2, .16, [6000, 700]);
      sweep(ctx, t+.012, 'square', 1900, 120, .18, .06, [4000, 500]);
      sweep(ctx, t, 'sine', 140, 42, .16, .38);
      noiseHit(ctx, t, .05, .14, 'highpass', 3000);
      break;
    /* 敵を撃ち落とした音：短い爆発（「ドン」と、崩れる雑音） */
    case 'hit':
      noiseHit(ctx, t, .42, .32, 'lowpass', 2200, 140);
      sweep(ctx, t, 'sine', 95, 32, .32, .34);
      sweep(ctx, t, 'triangle', 1300, 500, .09, .06);
      break;
    case 'poke':  beep(ctx,t,420,.09,.10,'triangle'); beep(ctx,t+.06,640,.1,.08,'triangle'); break;
    case 'lock':  beep(ctx,t,1400,.07,.12); beep(ctx,t+.08,2100,.09,.12); break;
    case 'scan':  beep(ctx,t,620,.05,.05); break;
    case 'dry':   beep(ctx,t,220,.05,.08); break;
    case 'gate': {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf(ctx,.5);
      const f = ctx.createBiquadFilter(); f.type='bandpass'; f.frequency.setValueAtTime(1200,t);
      const g = ctx.createGain(); g.gain.setValueAtTime(.26,t); g.gain.exponentialRampToValueAtTime(.001,t+.5);
      src.connect(f).connect(g).connect(ctx.destination); src.start(t); src.stop(t+.5);
      beep(ctx,t,300,.3,.16,'sawtooth'); break;
    }
    case 'reload': [0,.16,.34].forEach((d,i)=>beep(ctx,t+d,300+i*140,.06,.07)); break;
    case 'servo': {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type='sawtooth'; o.frequency.setValueAtTime(90,t); o.frequency.linearRampToValueAtTime(220,t+.9);
      g.gain.setValueAtTime(.001,t); g.gain.exponentialRampToValueAtTime(.09,t+.3); g.gain.exponentialRampToValueAtTime(.001,t+1.1);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t+1.2); break;
    }
    case 'hatch': {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf(ctx,.35);
      const f = ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.setValueAtTime(500,t);
      const g = ctx.createGain(); g.gain.setValueAtTime(.3,t); g.gain.exponentialRampToValueAtTime(.001,t+.35);
      src.connect(f).connect(g).connect(ctx.destination); src.start(t); src.stop(t+.36);
      beep(ctx,t,70,.4,.2,'sine'); break;
    }
    case 'engine': {
      const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type='sawtooth'; o.frequency.setValueAtTime(50,t); o.frequency.exponentialRampToValueAtTime(140,t+1.4);
      f.type='lowpass'; f.frequency.setValueAtTime(600,t);
      g.gain.setValueAtTime(.001,t); g.gain.exponentialRampToValueAtTime(.13,t+.7); g.gain.exponentialRampToValueAtTime(.001,t+1.8);
      o.connect(f).connect(g).connect(ctx.destination); o.start(t); o.stop(t+1.9); break;
    }
  }
}

/* =========================================================
   搭乗 / 降機
   ========================================================= */
const boardEl = $('#board'), boardText = $('#board-text'), noise = $('#noise');
let boardTimers = [];
function clearTimers(){ boardTimers.forEach(clearTimeout); boardTimers = []; }
const later = (fn,ms) => boardTimers.push(setTimeout(fn,ms));

/* 押された搭乗ボタンが #browse-body 内の何番目の[data-board]か（document
   のクリック委譲ハンドラが押すたびに更新）。-1なら「搭乗ボタン以外の
   経路でパネルが開いた」ので、finishBoard() 側のスクロール調整はしない。 */
let boardOriginIndex = -1;

function board(){
  if (KRC.mode !== 'browse' || !KRC.board) return;
  KRC.mode = 'boarding';
  document.body.classList.add('boarding');
  document.body.classList.remove('aiming');
  closePanel();
  /* 前回降機した時に付けた#boot-frameの.landed（水色HUD枠を消す指定）を
     ここで外しておく。外さないと、2回目以降の搭乗中に body.cockpit が
     付いても .landed の !important が勝ったままで水色が出てこない。 */
  const bootFrameEl = $('#boot-frame');
  if (bootFrameEl) bootFrameEl.classList.remove('landed');
  KRC.board();                                  // 3D側：視点が機体の中へ移る
  if (reduce){ later(finishBoard, 300); return; }

  /* 乗り込む映像（ハッチ展開→突入→起動）を見せるので、暗転は「機体の中へ
     入る瞬間」だけに絞る。#board のフェードは .28s なので、3D側が突入を
     始める2.0秒に間に合うよう1.72秒で点け始める。
     秒数は scene.js の boarding 節と対になっている。片方だけ変えないこと。 */
  boardText.textContent = 'LINK ESTABLISHED';
  later(()=>{ boardEl.classList.add('on'); }, 1720);
  later(()=>{ boardEl.classList.remove('on'); noise.classList.add('on'); }, 2600);
  later(()=>{ noise.classList.remove('on'); }, 3300);
  later(finishBoard, 4000);
}
function finishBoard(){
  clearTimers();
  boardEl.classList.remove('on'); noise.classList.remove('on');
  /* 裂いて落とした#browse/.site-headerを、次に降機してブラウズへ戻る
     ときのために元へ戻しておく。#browseは搭乗後もdisplay:noneにはならず
     見せたまま（下の補足参照）なので、ここで直しておかないと見た目に
     影響する。 */
  document.body.classList.remove('site-breaking');
  /* 3D側も同じ瞬間にコックピットへ送る。搭乗カットの進み方はUI（実時間の
     setTimeout）と3D（毎フレーム更新）で別物なので、フレームが落ちた端末や
     裏に回っていたタブでは3Dだけが取り残される。その状態でbody.cockpitを
     付けると、倉庫を映したままの#bg3dが実サイトの手前に出て画面が
     真っ黒に見えた（この不具合の直接の原因）。 */
  if (KRC.enterCockpit) KRC.enterCockpit();
  KRC.mode = 'cockpit';
  document.body.classList.remove('boarding');
  document.body.classList.add('cockpit');
  current = 'home';
  /* 表示はホームに戻すので、URLが別の画面（#documentary など）を指していたら合わせる */
  { const v = viewFromHash(); if (v && v !== 'home') history.replaceState(null, '', viewUrl('home')); }
  applyTheme(current);
  document.body.classList.remove('subpage');
  if (renderedView !== current) renderBrowse(current);
  requestAnimationFrame(toTop);
  toast(isTouch
    ? '搭乗完了。狙って撃つと実サイトを壊せます／画面下の「降りる」でロボットを降ります'
    : '搭乗完了。マウスで狙ってクリックすると実サイトを壊せます／EJECT ボタンで降ります', 6000);
  showBoardHint();          // 最初の1発を撃つまで、FIREボタン点滅＋クリック案内を出す
  boardOriginIndex = -1;
}
function skipBoarding(){ if (KRC.mode === 'boarding'){ if (KRC.skipBoard) KRC.skipBoard(); finishBoard(); } }
/* 搭乗カットは4秒あるので、キーボードの無い端末でも飛ばせるようにする
   （ESCだけだとスマホから抜けられない）。搭乗を始めたタップ自体は、
   pointerdown が click より先に走る＝まだ mode が browse なので拾わない。 */
addEventListener('pointerdown', () => { if (KRC.mode === 'boarding') skipBoarding(); }, {passive:true});

function eject(){
  if (KRC.mode !== 'cockpit') return;
  KRC.mode = 'ejecting';
  releaseFire();                    // 連射したまま降りると撃ち続けてしまう
  clearBoardHint();                 // 一度も撃たずに降りた場合、案内を残さない
  closePanel();
  document.body.classList.remove('cockpit','uiopen');
  /* 降機したら水色のHUD枠（#boot-frame）はすぐ消す。ここで何もしないと
     body.cockpit が外れた瞬間にbootFrameOutのアニメーションが最初から
     再生され、降機後も7秒間水色が居座ってしまう（ui-fx.css参照）。 */
  const bootFrameEl = $('#boot-frame');
  if (bootFrameEl) bootFrameEl.classList.add('landed');
  boardEl.classList.add('on');
  boardText.textContent = 'LINK CLOSED';
  if (KRC.eject) KRC.eject();
  KRC.onAimHover(false);
  setTimeout(()=>{
    boardEl.classList.remove('on');
    KRC.mode = 'browse';
    current = 'home';
    /* 表示はホームに戻すので、URLが別の画面（#documentary など）を指していたら合わせる */
    { const v = viewFromHash(); if (v && v !== 'home') history.replaceState(null, '', viewUrl('home')); }
    applyTheme(current);
    if (renderedView !== current) renderBrowse(current);
    repairSite();                 // 撃って壊した実サイトの見た目を降機のたびに直す
    requestAnimationFrame(toTop);
    toast(`降機しました ／ ${THEMES[current].label} に戻りました`);
  }, reduce ? 200 : 1000);
}

/* 搭乗ボタンは #tpl-home の中なので上の委譲ハンドラ（[data-board]）で拾う */
$('#eject-btn').addEventListener('click', eject);

let boardBreakPending = false;      // 演出〜board()呼び出しまでの間、二重発火を防ぐ
function boardWithBreak(){
  /* #emergency（EMERGENCYの赤フラッシュ）はindex.htmlにしか無い。
     index-b.htmlにはこの破壊演出自体が無いので、要素が無ければ
     普通にboard()するだけにする。 */
  if (boardBreakPending) return;
  if (!$('#emergency')){ board(); return; }
  if (KRC.mode !== 'browse' || !KRC.board) return;
  boardBreakPending = true;
  sfx('lock');
  sfx('gate');                             // 「壊れる」感の強い既存の破壊音を重ねる
  $('#emergency').classList.add('on');
  /* このプロモサイト本体（#browse＝ヒーローなど／.site-header＝ナビ）を
     実際に裂いて落とす（core-3d.css の siteBreakTear）。#panelのような
     別要素ではなく、いま見えている本物のDOMを直接動かす。 */
  document.body.classList.add('site-breaking');
  toast('緊急発進！');
  setTimeout(()=>{
    $('#emergency').classList.remove('on');
    board();
    boardBreakPending = false;
  }, reduce ? 200 : 1200);
}

setInterval(()=>{ $('#hud-clock').textContent = new Date().toLocaleTimeString('ja-JP',{hour12:false}); }, 1000);

let toastTimer;
/* ms省略時は3.6秒。搭乗直後の案内文（finishBoard()）は長めに読ませたい
   ので、その場合だけ呼び出し側から長い秒数を渡す。 */
function toast(msg, ms = 3600){
  const el = $('#toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>el.classList.remove('on'), ms);
}

/* ---------------------------------------------------------
   毎フレーム（カーソル追従）
   --------------------------------------------------------- */
function tick(){
  /* リング（照準の輪）はドット（中心点）と常に同じ座標に重ねる。
     以前はブラウズ中だけリングを遅れて追わせていたが、中心と輪が
     ずれて見える・反応が遅く感じる、という見え方の問題があったため、
     モードを問わず遅延なしで重ねる方式に統一した。 */
  const x = pointer.x, y = pointer.y;
  dot.style.transform      = `translate(${x}px,${y}px)`;
  ring.style.transform     = `translate(${x}px,${y}px)`;
  curLabel.style.transform = `translate(${x}px,${y}px)`;
  updateTouchAim();   // スティックでの照準移動／端スクロール（スマホ）
  if (KRC.mode === 'cockpit') drawRadar();
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/* ---------------------------------------------------------
   スクロール演出 / ナビ / ティッカー
   --------------------------------------------------------- */
const io = new IntersectionObserver(es => {
  es.forEach((en,i)=>{ if (en.isIntersecting){ setTimeout(()=>en.target.classList.add('on'), i*70); io.unobserve(en.target); } });
}, {threshold:.14});
$$('#browse .reveal').forEach(el => io.observe(el));
addEventListener('scroll', ()=>{ $('#header').classList.toggle('solid', scrollY > 40); }, {passive:true});

/* .site-header は搭乗中(body.cockpit)も隠さず出したままにする方針（同ファイル内の
   該当コメント参照）なので、左右上端に固定の .hud.tl/.hud.tr（core-3d.css）と
   常に高さが重なる。ヘッダーの実測高さを --header-h に反映し、HUD側はそれを
   避けて top を決める（core-3d.css / responsive.css 参照）。ロゴ幅がvw基準で
   伸縮しハンバーガー折返しもあるため、固定値でなくResizeObserverで実測する。 */
new ResizeObserver(([entry]) => {
  document.documentElement.style.setProperty('--header-h', `${entry.target.offsetHeight}px`);
}).observe($('#header'));
/* ハンバーガーの開閉。見た目（三本線⇔×）は #nav.open を見てCSSが入れ替えるので、
   ここでは状態と読み上げ用の属性だけを揃える。 */
function setNavOpen(open){
  $('#nav').classList.toggle('open', open);
  const btn = $('#nav-toggle');
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニュー');
}
$('#nav-toggle').addEventListener('click', ()=> setNavOpen(!$('#nav').classList.contains('open')));


/* ---------------------------------------------------------
   2Dフォールバック
   --------------------------------------------------------- */
const fallback2D = (() => {
  const cv = $('#bg2d'), ctx = cv.getContext('2d');
  let W=0,H=0,t=0,col=[47,111,237],running=false;
  const stars=[];
  function resize(){
    const dpr = Math.min(devicePixelRatio||1,2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width=W*dpr; cv.height=H*dpr; ctx.setTransform(dpr,0,0,dpr,0,0);
    stars.length=0;
    for(let i=0,n=Math.min(140,Math.round(W*H/12000));i<n;i++)
      stars.push({x:Math.random()*W,y:Math.random()*H,z:Math.random()*.9+.1,r:Math.random()*1.6+.3});
  }
  const rgba = a => `rgba(${col[0]},${col[1]},${col[2]},${a})`;
  function draw(){
    if(!running) return;
    t += reduce?0:.006;
    ctx.clearRect(0,0,W,H);
    ctx.strokeStyle=rgba(.06); ctx.lineWidth=1;
    const hz=H*.72;
    for(let i=0;i<14;i++){ const y=hz+Math.pow(i/14,2.2)*(H-hz)*1.6; ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
    for(let i=-12;i<=12;i++){ ctx.beginPath(); ctx.moveTo(W/2+i*W/10,hz); ctx.lineTo(W/2+i*W*.42,H*1.5); ctx.stroke(); }
    const px=(pointer.x/W-.5), py=(pointer.y/H-.5);
    stars.forEach(s=>{ ctx.fillStyle=rgba(.08+s.z*.22); ctx.beginPath(); ctx.arc(s.x-px*40*s.z,s.y-py*30*s.z,s.r*s.z,0,7); ctx.fill(); });
    const cx=W*.5+px*-46, cy=H*.46+py*-30, R=Math.min(W,H)*.21;
    ctx.save(); ctx.translate(cx,cy+Math.sin(t*1.6)*4);
    ctx.strokeStyle=rgba(.5); ctx.lineWidth=1.6;
    ctx.beginPath();
    ctx.moveTo(-R*.72,-R*.9); ctx.lineTo(R*.72,-R*.9); ctx.lineTo(R*.95,-R*.2);
    ctx.lineTo(R*.62,R*.85); ctx.lineTo(-R*.62,R*.85); ctx.lineTo(-R*.95,-R*.2); ctx.closePath();
    ctx.stroke(); ctx.fillStyle='rgba(4,7,14,.72)'; ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.moveTo(-R*.78,-R*.34); ctx.lineTo(R*.78,-R*.34); ctx.lineTo(R*.6,R*.08); ctx.lineTo(-R*.6,R*.08); ctx.closePath(); ctx.clip();
    ctx.fillStyle=rgba(.12); ctx.fillRect(-R,-R,R*2,R*2);
    const lx=Math.max(-1,Math.min(1,(pointer.x-cx)/(W*.42)))*R*.3;
    const ly=Math.max(-1,Math.min(1,(pointer.y-cy)/(H*.42)))*R*.06;
    [-R*.36,R*.36].forEach(ex=>{ ctx.fillStyle=rgba(.95); ctx.beginPath(); ctx.ellipse(ex+lx,-R*.13+ly,R*.12,R*.075,0,0,7); ctx.fill(); });
    ctx.restore();
    ctx.strokeStyle=rgba(.65); ctx.lineWidth=1.4;
    ctx.beginPath(); ctx.moveTo(-R*.78,-R*.34); ctx.lineTo(R*.78,-R*.34); ctx.lineTo(R*.6,R*.08); ctx.lineTo(-R*.6,R*.08); ctx.closePath(); ctx.stroke();
    ctx.restore();
    requestAnimationFrame(draw);
  }
  addEventListener('resize', ()=>{ if(running) resize(); });
  return {
    start(){ if(running) return; running=true; document.body.classList.add('no3d'); resize(); requestAnimationFrame(draw); },
    setColor(r,g,b){ col=[r,g,b]; }
  };
})();

KRC.on3DFail = why => {
  bootLog(`3D SCENE ................. <b class="ng">${why}</b>`);
  fallback2D.start();
  document.body.classList.add('no-board');   // 搭乗ボタンをCSSで隠す（要素は描き直されるため）
  toast('3Dを読み込めないため搭乗機能は無効です（httpで開いてください）');
};

/* ---------------------------------------------------------
   ブート
   --------------------------------------------------------- */
/* ブートログの表示枠は演出簡素化で外したので、要素が無ければ黙って捨てる */
const bootLogEl = $('#boot-log');
function bootLog(html){ if (bootLogEl) bootLogEl.insertAdjacentHTML('beforeend', `<div>&gt; ${html}</div>`); }
const bootLines = [
  'INITIALIZING KRC CORE .... <b>OK</b>',
  'MECH KRC-01 .............. <b>STANDBY</b>',
  'WEAPON SYSTEM ............ <b>ARMED</b>',
  'THEME PALETTE x5 ......... <b>OK</b>',
  'LINK TO TGS2026 .......... <b>ESTABLISHED</b>',
];
let bi = 0;
const bootTimer = setInterval(()=>{ if (bi >= bootLines.length){ clearInterval(bootTimer); return; } bootLog(bootLines[bi++]); }, reduce?60:380);
/* ---------------------------------------------------------
   オープニング
   ---------------------------------------------------------
   毎回見せられると煩わしいので、1日1回・その日の初回訪問時だけ出す。
   localStorage が使えない環境（プライベートモード等）では毎回再生する。
   例外扱いにして塞ぐより、演出が出るほうが害が小さいため。
   実際の可否判定は scene.js の startOpening() が同じキーで行う。
   ここは起動画面の尺を決めるための先読みなので、キーと方式をそろえること。 */
const OPENING_KEY = 'krc.openingDay';
function openingDay(){
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;
}
function openingSeenRecently(){
  try{ return localStorage.getItem(OPENING_KEY) === openingDay(); }
  catch{ return false; }
}
function markOpeningSeen(){
  try{ localStorage.setItem(OPENING_KEY, openingDay()); }catch{}
}
/* オープニングを毎回再生するかどうかの切り替え。
   制作中は毎回リロードで演出を確認するため true にしていたが、公開版では
   false（その日の初回訪問時だけ出す）。演出を作り直すときだけ一時的に true にする。
   判定は scene.js の startOpening() にもあるので、そちらへ KRC 経由で渡す
   （ここだけ true にしても scene.js 側で止められてしまうため）。 */
const OPENING_ALWAYS = false;
KRC.openingAlways = OPENING_ALWAYS;
const wantOpening = !reduce && (OPENING_ALWAYS || !openingSeenRecently());

function revealBrowse(){
  /* 起動中ずっと伏せていた本編UI（ヘッダー／#browse／搭乗ボタン）をここで出す。
     幕を落とすタイミングとは別。オープニングを再生した回は、演出が終わって
     この関数に来るまで伏せたままにする。
     ※ started フラグはカーソルの遅延追従の初期化にだけ使っていたもので、
     そのロジック自体を撤去済みのためここでは立てない（fix: カーソル同期）。 */
  document.documentElement.classList.remove('booting');
  /* renderInto と同じくスクロールで出現させる（io.observe は同じ要素に対して
     複数回呼んでも無害なので、初回描画時の観測漏れをここで拾い直す形でもよい）。 */
  $$('#browse .reveal').forEach(el => io.observe(el));
  /* URLを直接開いたとき（#documentary や #game/014 など）は、その画面を出す */
  if (location.hash) onRoute();
  /* 以前はここで「このボタンから搭乗できます」という吹き出しを左下に出していた。
     搭乗ボタンをヒーローの主導線そのものにしたので、ボタン自身が案内を兼ねる。 */
}
/* #splash-shutter（起動幕の下に控えている「閉じた扉」の初期状態）は、
   3D演出が動く回だけ buildOpeningTimeline() 内の resetSplashShutter() が
   隠してくれる（2D扉は3Dの壁に置き換え済みで常に非表示にする設計。
   index.html の #splash-shutter 直上コメント参照）。だが reduced-motion
   や3D読み込み失敗などでオープニング自体を丸ごとスキップする経路は、
   scene.js を一切呼ばない＝resetSplashShutter() も呼ばれないため、
   初期状態（表示・閉じたまま）の扉がロゴ幕の下からそのまま出てきて
   画面を覆い続けてしまう。scene.js の読み込み完了を待たずに閉じる
   経路なので、KRC経由ではなくここで直接DOMを隠す。 */
function forceHideSplashShutter(){
  const shutter = $('#splash-shutter');
  if (shutter){ shutter.classList.remove('open'); shutter.style.display = 'none'; }
  const smoke = $('#splash-smoke-2d');
  if (smoke) smoke.innerHTML = '';
}

let bootDone = false;
function endBoot(){
  if (bootDone) return;          // SKIP と待ちタイマーの二重発火を防ぐ
  bootDone = true;
  clearInterval(bootTimer);
  const boot = $('#boot');
  /* 3Dが読めなかった／GSAPが無い／2回目以降なら、そのまま本編へ */
  if (wantOpening && KRC.startOpening && KRC.startOpening()){
    KRC.mode = 'opening';
    document.body.classList.add('opening');
    /* 幕を落とすのは、3D側がオープニングの初期状態（露出を落とした暗い倉庫）を
       実際に1フレーム描いたあと。startOpening() が変えるのは変数だけで、絵に
       反映されるのは次のrAFなので、同じフレームで落とすと明るいブラウズの絵が
       一瞬だけ透けて見える。rAFを2回ぶん待ってから溶かす。 */
    requestAnimationFrame(()=> requestAnimationFrame(()=> boot.classList.add('done')));
    return;
  }
  forceHideSplashShutter();
  boot.classList.add('done');
  revealBrowse();
}
KRC.onOpeningEnd = () => {
  document.body.classList.remove('opening');
  sleepCursor();                  // 待機中のタイマーを残さない（本編では常時表示なので影響は無いが、後始末として）
  KRC.mode = 'browse';
  markOpeningSeen();              // スキップした場合も「見た」扱いにして次回は出さない
  revealBrowse();
};
$('#opening-skip').addEventListener('click', ()=>{ if (KRC.skipOpening) KRC.skipOpening(); });

/* ---------------------------------------------------------
   起動画面を閉じるタイミング
   ---------------------------------------------------------
   scene.js は module なので、three.js を CDN から取り終わるまで実行され
   ず、KRC.startOpening はそのあとにしか登録されない。単に 1400ms で
   endBoot すると、取得が間に合わなかった端末では未登録のまま判定が走り、
   エラーも出さずにオープニングだけが飛ぶ（3Dはそのあと普通に出るので、
   「回線の速い端末では出る／遅い端末では出ない」という再現しにくい形に
   なる。実測でモジュール一式は無キャッシュで1.2〜1.5秒かかり、1400msは
   ほぼ余裕が無い）。
   そこで、オープニングを出す回だけは登録を待ってから閉じる。ただし
   ・3Dが読めなかった（no3d）
   ・scene.js / gsap 自体の取得に失敗した
   ・上限 OPENING_WAIT_MAX を超えた
   のいずれかなら待たずに本編へ進む。待っている間はロゴが出たままなので、
   見た目としてはそのまま「読み込み中」として成立する。
   --------------------------------------------------------- */
const BOOT_DUR = reduce ? 400 : (wantOpening ? 3000 : 2800);
/* 待ちの上限[ms]。超えたらオープニング無しで本編へ。
   遅い端末では three.js の取得だけでなく、scene.js 側の同期処理
   （PMREMの環境マップ生成・canvasテクスチャの描画）も効いてくる。
   実測（キャッシュ空・下り3Mbps・ソフトウェアGL）で登録まで約7.4秒かかった
   ため、10秒とっている。速い端末では登録した瞬間に閉じるので待ち時間は増えない。 */
const OPENING_WAIT_MAX = 10000;
/* CDNごと落ちている場合は待つだけ無駄なので、スクリプトの取得失敗を拾う。
   capture で聞かないと、リソースのerrorはwindowまで上がってこない。 */
let scriptFailed = false;
addEventListener('error', e => {
  if (e.target && e.target !== window && e.target.tagName === 'SCRIPT') scriptFailed = true;
}, true);

const bootStart = performance.now();
function endBootWhenReady(){
  const stillWaiting = wantOpening && !KRC.startOpening && !scriptFailed
    && !document.body.classList.contains('no3d')
    && performance.now() - bootStart < OPENING_WAIT_MAX;
  if (stillWaiting){ setTimeout(endBootWhenReady, 80); return; }
  endBoot();
}
setTimeout(endBootWhenReady, BOOT_DUR);

applyTheme('home');
/* ヒーローも #tpl-home の中にあるので、[data-showcase] は renderInto →
   fillCards → mountShowcases が組み立てる（ここで別途呼ぶ必要はない） */
renderInto($('#browse-body'), 'home', false);

/* data.js が data/documentary.json を非同期取得した後に発火する。
   起動直後の初回描画（すぐ上の renderInto）に間に合わなかった場合の保険。
   ワイプ演出は要らないので goTo は使わず、今表示中のビューだけ静かに
   描き直す（documentary の本編一覧・home のプレビュー3件の両方が対象）。 */
window.addEventListener('krc:data-updated', () => {
  applyDynamicCounts();
  if (current !== 'documentary' && current !== 'home') return;
  const cockpit = KRC.mode === 'cockpit' && panel.classList.contains('on');
  renderInto(cockpit ? panelBody : $('#browse-body'), current, current !== 'home');
});
})();
