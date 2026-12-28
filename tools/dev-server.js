#!/usr/bin/env node
/* 依存パッケージ無しの最小限の静的サーバー。
   sample/ が ../assets/ を参照する構成に合わせ、リポジトリ直下を丸ごと配信する
   （file:// だとモジュールスクリプト/fetch が CORS でブロックされるため、
   必ずこれ経由でブラウザから開くこと）。
   実行: node tools/dev-server.js [port] [--lan]
   例  : http://localhost:8080/sample/index.html

   安全のための決まりごと（自分で攻撃を試して見つかった穴をふさいだもの）
   - 既定では自分のPC（127.0.0.1）からしか繋がらない。同じWi-Fiのスマホで
     確かめたいときだけ --lan を付ける（その間は周りの人も開けるので、
     学校や店のWi-Fiでは使わない）。
   - . で始まるファイル・フォルダ（.git など）は返さない。
   - リポジトリの外のファイルは返さない（../ や、名前の頭が同じ隣のフォルダも）。
   - 壊れたURL（%の書き方が不正なもの）が来てもサーバーは落とさず 400 を返す。 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const PORT = Number(args.find(a => /^\d+$/.test(a))) || 8080;
const LAN = args.includes('--lan');
const HOST = LAN ? '0.0.0.0' : '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
};

function sendError(res, code, message){
  /* text/plain＋nosniff で返し、ブラウザにHTMLとして解釈させない */
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
  res.end(message);
}

http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    sendError(res, 400, 'bad request'); return;
  }
  if (urlPath === '/') urlPath = '/sample/index.html';
  const filePath = path.join(ROOT, urlPath);
  /* startsWith(ROOT) だけだと「tgs-portfolio-public-secret」のような隣のフォルダも
     通ってしまうので、ROOT からの相対パスで外に出ていないかを確かめる */
  const rel = path.relative(ROOT, filePath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) { sendError(res, 403, 'forbidden'); return; }
  if (rel.split(path.sep).some(part => part.startsWith('.'))) { sendError(res, 404, 'not found'); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) { sendError(res, 404, 'not found'); return; }
    const ext = path.extname(filePath).toLowerCase();
    /* 開発用なので、ブラウザに古いファイルを使い回させない（直したのに前の画面が出るのを防ぐ） */
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, HOST, () => {
  console.log(`http://localhost:${PORT}/sample/index.html`);
  if (LAN) console.log('※ --lan: 同じネットワークの他の端末からも開けます。確認が終わったら止めてください。');
});
