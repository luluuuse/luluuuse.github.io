// ==UserScript==
// @name         amy 两步路一键下载 GPX
// @namespace    amy-2bulu-one-click
// @version      2.9.3
// @description  在两步路轨迹详情页右下角加一个按钮，点击直接用页面自身轨迹接口导出 GPX，不走下载按钮、不触发人机验证。只用页面自身接口，不读 cookie、不外传数据。
// @match        https://www.2bulu.com/*
// @updateURL    https://raw.githubusercontent.com/luluuuse/luluuuse.github.io/main/static/amy-2bulu-one-click.user.js
// @downloadURL  https://raw.githubusercontent.com/luluuuse/luluuuse.github.io/main/static/amy-2bulu-one-click.user.js
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function downloadBlob(name, text, mime) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
  }
function normalizeTrackId(value) {
    var decoded = String(value || '').trim();
    for (var i = 0; i < 4 && decoded.indexOf('%') >= 0; i++) {
      try { var n = decodeURIComponent(decoded); if (n === decoded) break; decoded = n; }
      catch (e) { break; }
    }
    return /[\/=+]/.test(decoded) ? encodeURIComponent(decoded) : decoded;
  }
function trackIdFromUrl(url) {
    var m = String(url).match(/[?&]trackId=([^&#]+)/i);
    if (m) return normalizeTrackId(m[1]);
    m = String(url).match(/\/track\/t-([^?#]+)\.htm/i);
    if (m) return normalizeTrackId(m[1]);
    return '';
  }
function normalizeResponse(data) {
    if (data instanceof ArrayBuffer) data = new TextDecoder('utf-8').decode(new Uint8Array(data));
    else if (ArrayBuffer.isView(data)) data = new TextDecoder('utf-8').decode(data);
    if (typeof data === 'string') { try { return JSON.parse(data); } catch (e) { return data; } }
    return data;
  }
function unwrapData(data) {
    var n = normalizeResponse(data);
    return n && n.data !== undefined ? normalizeResponse(n.data) : n;
  }
async function waitPageRequest(timeoutMs) {
    var start = Date.now();
    while (Date.now() - start < timeoutMs) {
      var req = window.request || (typeof request !== 'undefined' ? request : null);
      if (req && typeof req.get === 'function') return req;
      await sleep(300);
    }
    throw new Error('window.request 未就绪（详情页未正常加载/被风控）');
  }
async function fetchTrackData(trackId) {
    var req = await waitPageRequest(20000);
    var opts = {
      params: { trackId: trackId, operationCode: window.operationCode || '' },
      decrypt: true, responseType: 'arraybuffer'
    };
    var res = await Promise.all([
      req.get('https://www.2bulu.com/track/get_track_positions_list.htm', opts),
      req.get('https://www.2bulu.com/track/get_track_marker_list_new.htm', opts)
        .catch(function () { return null; })
    ]);
    var payload = unwrapData(res[0]);
    if (!payload || !Array.isArray(payload.trackPositions)) {
      throw new Error('轨迹点接口无 trackPositions 数组');
    }
    var markers = unwrapData(res[1]);
    if (!Array.isArray(markers)) {
      markers = (markers && (markers.trackMarkers || markers.markerList || markers.list)) || [];
    }
    return { trackPositions: payload.trackPositions, trackMarkers: markers };
  }
function toNumber(v) { var n = Number(v); return Number.isFinite(n) ? n : null; }
function toIsoTime(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    var d = Number.isFinite(n) ? new Date(n < 100000000000 ? n * 1000 : n) : new Date(v);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }
function normalizeSegments(raw) {
    return raw.map(function (seg) {
      if (!Array.isArray(seg)) return [];
      return seg.map(function (p) {
        var lat = toNumber(p.lat != null ? p.lat : p.latitude);
        var lng = toNumber(p.lng != null ? p.lng : (p.lon != null ? p.lon : p.longitude));
        if (lat === null || lng === null) return null;
        return {
          lat: lat, lng: lng,
          ele: toNumber(p.elev != null ? p.elev : (p.ele != null ? p.ele : (p.elevation != null ? p.elevation : p.altitude))),
          time: toIsoTime(p.createTime != null ? p.createTime : (p.time != null ? p.time : p.timestamp))
        };
      }).filter(Boolean);
    }).filter(function (s) { return s.length > 0; });
  }
function normalizeMarkers(raw) {
    return (raw || []).map(function (mk, i) {
      var lat = toNumber(mk.latitude != null ? mk.latitude : mk.lat);
      var lng = toNumber(mk.longitude != null ? mk.longitude : (mk.lng != null ? mk.lng : mk.lon));
      if (lat === null || lng === null) return null;
      return {
        lat: lat, lng: lng,
        ele: toNumber(mk.elevation != null ? mk.elevation : (mk.elev != null ? mk.elev : mk.ele)),
        time: toIsoTime(mk.createTime != null ? mk.createTime : mk.time),
        name: String(mk.text || mk.name || mk.title || ('标注点 ' + (i + 1))).trim(),
        desc: String(mk.description || mk.desc || mk.remark || '').trim(),
        mediaUrl: mk.commnFileUrl || mk.bigUrl || mk.centerUrl || mk.smallUrl || ''
      };
    }).filter(Boolean);
  }
function xmlEscape(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
function getTrackName(fallback) {
    // 优先用页面标题：去掉「-GPS导航轨迹下载|...」后缀，保留完整原名（含日期和【步行】前缀若有）
    var title = document.title
      .replace(/\s*-\s*GPS.*$/i, '')
      .replace(/\s*\|.*$/, '')
      .trim();
    // 页面里带【步行】/【登山】等前缀的标题元素更完整，优先取它
    var els = document.querySelectorAll('h1, h2, .track-title, .title');
    for (var i = 0; i < els.length; i++) {
      var txt = (els[i].textContent || '').replace(/\s+/g, ' ').trim();
      if (/^【.+】/.test(txt) && txt.length > 6 && txt.length < 80) return txt;
    }
    if (title && title.length > 4) return title;
    return fallback || '两步路轨迹';
  }
function sanitizeFilename(name) {
    return String(name || '两步路轨迹').replace(/[\\/:*?"<>|\r\n\t]+/g, '_').slice(0, 100);
  }
function distanceBetween(a, b) {
    var R = 6371008.8, rad = function (d) { return d * Math.PI / 180; };
    var dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    var v = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(v));
  }
function isValidTime(iso) {
    if (!iso) return false;
    var t = Date.parse(iso);
    // v2 根因修复：1970-01-01 等占位时间戳以前被当有效时间放行；未来时间同样无效
    return isFinite(t) && t >= Date.UTC(2000, 0, 1) && t <= Date.now() + 86400000;
  }
function calculateStats(segments, markers) {
    var points = segments.flat();
    var timed = points.filter(function (p) { return isValidTime(p.time); });
    var dist = 0, gain = 0, loss = 0, maxEle = null, minEle = null;
    segments.forEach(function (seg) {
      for (var i = 0; i < seg.length; i++) {
        if (seg[i].ele !== null) {
          if (maxEle === null || seg[i].ele > maxEle) maxEle = seg[i].ele;
          if (minEle === null || seg[i].ele < minEle) minEle = seg[i].ele;
        }
        if (i > 0) {
          dist += distanceBetween(seg[i - 1], seg[i]);
          if (seg[i - 1].ele !== null && seg[i].ele !== null) {
            var d = seg[i].ele - seg[i - 1].ele;
            if (d > 0) gain += d; else loss += -d;
          }
        }
      }
    });
    return {
      startTime: timed.length ? timed[0].time : null,
      endTime: timed.length ? timed[timed.length - 1].time : null,
      distanceKm: +(dist / 1000).toFixed(2),
      elevationGainM: Math.round(gain), elevationLossM: Math.round(loss),
      maxEleM: maxEle, minEleM: minEle,
      segmentCount: segments.length, positionCount: points.length,
      markerCount: markers.length,
      eleCoverage: points.length ? +(points.filter(function (p) { return p.ele !== null; }).length / points.length).toFixed(3) : 0,
      timeCoverage: points.length ? +(timed.length / points.length).toFixed(3) : 0,
      validTimeCoverage: points.length ? +(timed.length / points.length).toFixed(3) : 0,
      hasHeartRate: false
    };
  }
function buildGpx(segments, markers, name, stats) {
    var desc = '开始时间: ' + (stats.startTime || '未知') + '; 结束时间: ' + (stats.endTime || '未知') +
      '; 距离: ' + stats.distanceKm + ' km; 累计爬升: ' + stats.elevationGainM + ' m' +
      '; 累计下降: ' + stats.elevationLossM + ' m; 轨迹点: ' + stats.positionCount;
    var L = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<gpx version="1.1" creator="amy-2bulu-one-click/1.0.0"',
      ' xmlns="http://www.topografix.com/GPX/1/1"',
      ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
      ' xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">',
      '  <metadata><name>' + xmlEscape(name) + '</name><desc>' + xmlEscape(desc) + '</desc>' +
      '<time>' + (stats.startTime || new Date().toISOString()) + '</time></metadata>'
    ];
    markers.forEach(function (mk) {
      L.push('  <wpt lat="' + mk.lat.toFixed(7) + '" lon="' + mk.lng.toFixed(7) + '">');
      if (mk.ele !== null) L.push('    <ele>' + mk.ele.toFixed(2) + '</ele>');
      if (isValidTime(mk.time)) L.push('    <time>' + mk.time + '</time>');
      L.push('    <name>' + xmlEscape(mk.name) + '</name>');
      if (mk.desc) L.push('    <desc>' + xmlEscape(mk.desc) + '</desc>');
      if (mk.mediaUrl) L.push('    <link href="' + xmlEscape(mk.mediaUrl) + '"><text>媒体文件</text></link>');
      L.push('  </wpt>');
    });
    L.push('  <trk><name>' + xmlEscape(name) + '</name><desc>' + xmlEscape(desc) + '</desc>');
    segments.forEach(function (seg) {
      L.push('    <trkseg>');
      seg.forEach(function (p) {
        L.push('      <trkpt lat="' + p.lat.toFixed(7) + '" lon="' + p.lng.toFixed(7) + '">');
        if (p.ele !== null) L.push('        <ele>' + p.ele.toFixed(2) + '</ele>');
        if (isValidTime(p.time)) L.push('        <time>' + p.time + '</time>'); // v2 不写1970占位时间
        L.push('      </trkpt>');
      });
      L.push('    </trkseg>');
    });
    L.push('  </trk>', '</gpx>');
    return L.join('\n');
  }


  // 两步路部分轨迹的轨迹点时间戳比标注点慢8小时（服务端时区处理不一致），
  // 用标注点时间校准：标注点整体比轨迹区间晚约8小时则把轨迹点整体+8小时
  function fixTrackTimeShift(segments, markers) {
    var pts = segments.flat().filter(function (p) { return isValidTime(p.time); });
    var mks = markers.filter(function (m) { return isValidTime(m.time); });
    if (!pts.length || !mks.length) return 0;
    var tStart = Date.parse(pts[0].time), tEnd = Date.parse(pts[pts.length - 1].time);
    var mStart = Date.parse(mks[0].time), mEnd = Date.parse(mks[mks.length - 1].time);
    var shiftStart = (mStart - tStart) / 3600000, shiftEnd = (mEnd - tEnd) / 3600000;
    if (shiftStart > 6 && shiftStart < 10 && shiftEnd > 6 && shiftEnd < 10) {
      segments.forEach(function (seg) {
        seg.forEach(function (p) {
          if (isValidTime(p.time)) p.time = new Date(Date.parse(p.time) + 8 * 3600000).toISOString();
        });
      });
      return 8;
    }
    return 0;
  }

  function buildButton() {
    if (document.getElementById('amy-2bulu-dl')) return;
    if (!trackIdFromUrl(location.href)) return;
    var btn = document.createElement('button');
    btn.id = 'amy-2bulu-dl';
    btn.textContent = '⬇ 一键下载 GPX';
    btn.style.cssText = 'position:fixed;right:20px;bottom:24px;z-index:999999;padding:12px 20px;' +
      'background:#c0392b;color:#fff;border:0;border-radius:24px;font-size:15px;font-weight:bold;' +
      'cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.35)';
    var LS = 'amy2buluDlGuard';
    function guard() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } }
    function saveGuard(g) { try { localStorage.setItem(LS, JSON.stringify(g)); } catch (e) {} }
    btn.onclick = async function () {
      var g = guard(); var now = Date.now();
      var today = new Date().toISOString().slice(0, 10);
      if (g.day !== today) { g = { day: today, count: 0, last: 0, lockUntil: 0 }; }
      if (g.lockUntil && now < g.lockUntil) {
        btn.textContent = '⏸ 已锁定，' + Math.ceil((g.lockUntil - now) / 60000) + ' 分钟后再下（防风控）';
        return;
      }
      if (g.last && now - g.last < 5000) {
        btn.textContent = '⏳ 间隔太短，' + Math.ceil((5000 - (now - g.last)) / 1000) + ' 秒后再点';
        return;
      }
      btn.disabled = true;
      btn.textContent = '取轨迹数据中…';
      try {
        var data = await fetchTrackData(trackIdFromUrl(location.href));
        var segments = normalizeSegments(data.trackPositions);
        var markers = normalizeMarkers(data.trackMarkers);
        if (!segments.length) throw new Error('无有效轨迹点');
        fixTrackTimeShift(segments, markers);
        var stats = calculateStats(segments, markers);
        var name = getTrackName('');
        downloadBlob(sanitizeFilename(name) + '.gpx', buildGpx(segments, markers, name, stats), 'application/gpx+xml');
        g.count = (g.count || 0) + 1; g.last = Date.now(); saveGuard(g);
        btn.textContent = '✅ 已下载 ' + stats.distanceKm + 'km / 爬升' + stats.elevationGainM + 'm（今日第' + g.count + '条）';
      } catch (e) {
        // 接口失败疑似风控：锁定3分钟，绝不连点重试
        g.lockUntil = Date.now() + 3 * 60000; g.last = Date.now(); saveGuard(g);
        btn.textContent = '❌ ' + (e && e.message || e) + '（已锁定3分钟防风控）';
      }
      setTimeout(function () { btn.disabled = false; btn.textContent = '⬇ 一键下载 GPX'; }, 4000);
    };
    document.body.appendChild(btn);
  }
  // 列表页：点任意轨迹链接时打标记，详情页据此自动下载
  function markAutoDl(e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href*="t-"][href*=".htm"]') : null;
    if (a && !trackIdFromUrl(location.href)) {
      try { localStorage.setItem('amy2buluAutoDl', String(Date.now())); } catch (err) {}
    }
  }
  document.addEventListener('click', markAutoDl, true);
  // 鼠标中键新标签打开：click/auxclick 都可能不触发，mousedown(button=1) 最可靠
  document.addEventListener('auxclick', function (e) { if (e.button === 1) markAutoDl(e); }, true);
  document.addEventListener('mousedown', function (e) { if (e.button === 1) markAutoDl(e); }, true);

  buildButton();
  setInterval(buildButton, 2000);

  // 详情页：带标记进入则随机延迟后自动触发下载（模拟真人看几眼再下）
  (function autoDownload() {
    if (!trackIdFromUrl(location.href)) return;
    var ts = 0;
    try { ts = +localStorage.getItem('amy2buluAutoDl') || 0; localStorage.removeItem('amy2buluAutoDl'); } catch (e) {}
    if (!ts || Date.now() - ts > 120000) return;
    var delay = 8000 + Math.random() * 12000; // 随机 8-20 秒
    var startAt = Date.now();
    var btn = document.getElementById('amy-2bulu-dl');
    var origClick = btn ? btn.onclick : null;
    var fired = false;
    function fire() {
      if (fired) return; fired = true;
      clearInterval(tick);
      var b = document.getElementById('amy-2bulu-dl');
      if (b && origClick) { b.onclick = origClick; b.click(); }
    }
    // 后台标签页定时器会被 Chrome 节流，倒计时归零直接在 tick 里触发，不另设 setTimeout
    var tick = setInterval(function () {
      var remain = Math.ceil((delay - (Date.now() - startAt)) / 1000);
      var b = document.getElementById('amy-2bulu-dl');
      if (remain <= 0) { fire(); return; }
      if (b) b.textContent = '⏳ ' + remain + ' 秒后自动下载（点我取消）';
    }, 1000);
    // 切回这个标签页时若已超时，立即触发（后台节流的兜底）
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && Date.now() - startAt >= delay) fire();
    });
    if (btn) {
      btn.onclick = function () { fired = true; clearInterval(tick); btn.onclick = origClick; btn.textContent = '⬇ 一键下载 GPX'; };
    }
  })();

  /* ================= 批量模式 =================
     列表页点「收集10页」：自动翻页收集候选，命名过滤+去重后入队；
     点「开始批量下载」：逐条打开详情，随机10-20秒自动下载，断点续跑。 */
  var BQ = 'amy2buluBatchQueue', BD = 'amy2buluDownloadedNames';
  function bqLoad() { try { return JSON.parse(localStorage.getItem(BQ)) || null; } catch (e) { return null; } }
  function bqSave(q) { try { localStorage.setItem(BQ, JSON.stringify(q)); } catch (e) {} }
  function bdLoad() { try { return JSON.parse(localStorage.getItem(BD)) || []; } catch (e) { return []; } }
  function cleanTitle(title) {
    return String(title || '')
      .replace(/^【[^】]*】\s*/, '')
      .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, '')
      .replace(/\d{4}[-./年]\d{1,2}[-./月]\d{1,2}日?/g, '')
      .replace(/\b20\d{6}\b/g, '')
      .replace(/\d{1,2}:\d{2}(:\d{2})?/g, '')
      .replace(/\s+/g, ' ').trim();
  }
  function routeKey(title) {
    return cleanTitle(title).replace(/[\s\-—~～·、,，.。()（）]/g, '').toLowerCase();
  }
  function standardName(title) {
    var raw = String(title || '').trim();
    if (!/^【(步行|登山|徒步|其他)】/.test(raw)) return false;
    var name = cleanTitle(raw);
    if (name.length < 4) return false;
    // 剔除个人记录式/无地名命名
    if (/(记录|溜达|随便|测试|未命名|我的轨迹|运动|打卡)/.test(name)) return false;
    // 须含路线/地形关键词或连接符串联的地名
    return /(山|峰|岭|顶|环线|穿越|古道|峡谷|瀑布|寺|寨|沟|潭|湖|河|长城|草甸|森林|公园|景区|线|道|洞|崖|坡|梁|台|门|村|镇|县|市)/.test(name);
  }
  function corePlace(title) {
    return routeKey(title)
      .replace(/^(长沙|郑州|武汉|北京|上海|广州|深圳|成都|重庆|西安|南京|杭州|合肥|南昌|昆明|贵阳|太原|石家庄|济南|沈阳|长春|哈尔滨|福州|海口|南宁|兰州|银川|西宁|呼和浩特|乌鲁木齐|拉萨|天津)/, '')
      .replace(/(森林公园|公园|风景区|景区|小环线|大环线|环线|徒步|穿越线|穿越|路线|线路|山脊|小环|大环)/g, '');
  }
  function similarity(a, b) {
    function grams(s) { var g = {}; for (var i = 0; i < s.length - 1; i++) g[s.slice(i, i + 2)] = 1; return g; }
    var ga = grams(a), gb = grams(b), inter = 0, total = 0, k;
    for (k in ga) { total++; if (gb[k]) inter++; }
    return total ? inter / total : 0;
  }
  function collectFromPage(q) {
    var done = {}; bdLoad().forEach(function (n) { done[n] = 1; });
    document.querySelectorAll('a[href*="t-"][href*=".htm"]').forEach(function (a) {
      var title = (a.textContent || '').replace(/\s+/g, ' ').trim();
      if (!standardName(title)) return;
      var key = routeKey(title);
      if (done[key]) return;
      // 解析列表项文本：距离/标注点/日期/地点/赞/下载/收藏
      var box = a.closest('li') || a.parentElement;
      var txt = box ? (box.textContent || '') : '';
      var meta = {};
      var m;
      if ((m = txt.match(/([\d.]+)\s*km\s*(\d+)/))) { meta.km = +m[1]; meta.markers = +m[2]; }
      if ((m = txt.match(/赞\((\d+)\)\s*下载\((\d+)\)\s*收藏\((\d+)\)/))) {
        meta.likes = +m[1]; meta.downloads = +m[2]; meta.favs = +m[3];
      }
      if ((m = txt.match(/(20\d{2}-\d{2}-\d{2})/))) meta.date = m[1];
      // 质量门槛：标注点太少、年代太久的不要
      if (meta.markers !== undefined && meta.markers < 3) return;
      if (meta.date && meta.date < '2018-01-01') return;
      // 相似路线去重：与已入队路线名高度相似则只留下载量高的
      var dupIdx = q.items.findIndex(function (i) {
        return routeKey(i.title) === key || corePlace(i.title) === corePlace(title) || similarity(routeKey(i.title), key) > 0.55;
      });
      // 主题线（爱心/520等）每个地区组只留一条，有就行不重复下
      var theme = (title.match(/(爱心|心形|心越|520|1314|玫瑰)/) || [])[1];
      if (theme && q.items.some(function (i) { return /(爱心|心形|心越|520|1314|玫瑰)/.test(i.title); })) return;
      var item = { href: a.href, title: title, status: 'pending', meta: meta };
      if (dupIdx >= 0) {
        var old = q.items[dupIdx];
        if (old.status === 'pending' && (meta.downloads || 0) > ((old.meta || {}).downloads || 0)) q.items[dupIdx] = item;
        return;
      }
      q.items.push(item);
    });
  }
  function nextListUrl(url) {
    var m = String(url).match(/^(.*-)(\d+)(\.htm.*)$/);
    return m ? m[1] + (+m[2] + 1) + m[3] : null;
  }
  function batchPanel() {
    if (trackIdFromUrl(location.href)) return;
    if (document.getElementById('amy-2bulu-batch')) return;
    var q = bqLoad();
    var panel = document.createElement('div');
    panel.id = 'amy-2bulu-batch';
    panel.style.cssText = 'position:fixed;left:16px;bottom:24px;z-index:999999;background:#fff;border:1px solid #c0392b;' +
      'border-radius:8px;padding:10px 12px;width:290px;box-shadow:0 4px 16px rgba(0,0,0,.25);font-size:13px;color:#222;line-height:1.6';
    var pend = q ? q.items.filter(function (i) { return i.status === 'pending'; }).length : 0;
    var doneN = q ? q.items.filter(function (i) { return i.status === 'done'; }).length : 0;
    var phaseTxt = !q ? '空闲' : q.phase === 'collect' ? ('收集中，还剩 ' + (q.pagesLeft || 0) + ' 页') :
      q.phase === 'download' ? '批量下载中' : '空闲';
    panel.innerHTML = '<div style="font-weight:bold;color:#c0392b">amy 批量下载 <span style="font-weight:normal;color:#888">核心2026-12-23-HN1025</span></div>' +
      '<div id="amy-b-status">状态：' + phaseTxt + '</div>' +
      '<div>队列:' + (q ? q.items.length : 0) + ' 待下:' + pend + ' 已下:' + doneN + '</div>' +
      '<button id="amy-b-collect" style="margin:4px 4px 0 0;padding:6px 10px;background:#c0392b;color:#fff;border:0;border-radius:5px;cursor:pointer">收集本列表10页</button>' +
      '<button id="amy-b-start" style="margin:4px 4px 0 0;padding:6px 10px;background:#27ae60;color:#fff;border:0;border-radius:5px;cursor:pointer">开始批量下载</button>' +
      '<button id="amy-b-stop" style="margin:4px 4px 0 0;padding:6px 10px;background:#e67e22;color:#fff;border:0;border-radius:5px;cursor:pointer">停止/取消</button>' +
      '<button id="amy-b-purge" style="margin:4px 4px 0 0;padding:6px 10px;background:#8e44ad;color:#fff;border:0;border-radius:5px;cursor:pointer">清理不合格</button>' +
      '<button id="amy-b-clear" style="margin:4px 4px 0 0;padding:6px 10px;background:#eee;border:1px solid #bbb;border-radius:5px;cursor:pointer">清空队列</button>' +
      '<button id="amy-b-export" style="margin:4px 4px 0 0;padding:6px 10px;background:#2980b9;color:#fff;border:0;border-radius:5px;cursor:pointer">导出队列清单</button>' +
      '<input id="amy-b-delinput" placeholder="删除编号,如16,22,24" style="margin:4px 4px 0 0;padding:5px;width:150px;border:1px solid #bbb;border-radius:5px">' +
      '<button id="amy-b-delnums" style="margin:4px 0 0;padding:6px 10px;background:#7f8c8d;color:#fff;border:0;border-radius:5px;cursor:pointer">按编号删除</button>' +
      '<button id="amy-b-auditdel" style="margin:4px 0 0;padding:6px 10px;background:#16a085;color:#fff;border:0;border-radius:5px;cursor:pointer">执行amy审核删除</button>' +
      '<div id="amy-b-list" style="margin-top:6px;max-height:180px;overflow:auto;font-size:12px;border-top:1px solid #eee;padding-top:4px">' +
      (q ? q.items.map(function (i, n) { return (n + 1) + '. [' + (i.status === 'done' ? '已下' : '待下') + '] ' + i.title; }).join('<br>') : '') + '</div>';
    document.body.appendChild(panel);
    document.getElementById('amy-b-collect').onclick = function () {
      var q2 = bqLoad() || { items: [], phase: 'idle' };
      q2.phase = 'collect'; q2.pagesLeft = 10; q2.collecting = false; q2.lastCollectPage = ''; bqSave(q2);
      collectStep();
    };
    document.getElementById('amy-b-start').onclick = function () {
      var q2 = bqLoad();
      if (!q2 || !q2.items.some(function (i) { return i.status === 'pending'; })) { alert('队列为空，先收集'); return; }
      q2.phase = 'download'; bqSave(q2); gotoNext();
    };
    document.getElementById('amy-b-stop').onclick = function () {
      var q2 = bqLoad(); if (q2) { q2.phase = 'idle'; q2.pagesLeft = 0; q2.collecting = false; q2.lastCollectPage = ''; bqSave(q2); }
      if (window.__amyCollectTimer) clearInterval(window.__amyCollectTimer);
      location.reload();
    };
    document.getElementById('amy-b-purge').onclick = function () {
      var q2 = bqLoad(); if (!q2) return;
      var before = q2.items.length;
      var kept = [], themeKept = q2.items.some(function (i) { return i.status === 'done' && /(爱心|心形|心越|520|1314|玫瑰)/.test(i.title); });
      q2.items.forEach(function (i) {
        if (i.status !== 'pending') { kept.push(i); return; }
        if (!standardName(i.title)) return;
        if (/(爱心|心形|心越|520|1314|玫瑰)/.test(i.title)) {
          if (themeKept) return; themeKept = true; kept.push(i); return;
        }
        var dup = kept.some(function (k) {
          return k.status === 'pending' && (corePlace(k.title) === corePlace(i.title) || similarity(routeKey(k.title), routeKey(i.title)) > 0.55);
        });
        if (!dup) kept.push(i);
      });
      q2.items = kept;
      bqSave(q2);
      alert('已清理 ' + (before - q2.items.length) + ' 条不合格待下轨迹，队列剩 ' + q2.items.length + ' 条');
      location.reload();
    };
    document.getElementById('amy-b-export').onclick = function () {
      var q2 = bqLoad(); if (!q2) return;
      var txt = q2.items.map(function (i, n) { return (n + 1) + '. [' + i.status + '] ' + i.title + ' ' + i.href; }).join('\n');
      downloadBlob('amy-queue.txt', txt, 'text/plain');
    };
    document.getElementById('amy-b-delnums').onclick = function () {
      var input = (document.getElementById('amy-b-delinput') || {}).value || '';
      if (!input) return;
      var nums = input.split(/[,，\s]+/).map(Number).filter(Boolean);
      var q2 = bqLoad(); if (!q2) return;
      q2.items = q2.items.filter(function (i, n) { return nums.indexOf(n + 1) < 0; });
      bqSave(q2); location.reload();
    };
    document.getElementById('amy-b-auditdel').onclick = function () {
      var nums = [1,6,8,9,11,13,14,15,16,17,19,24,25,28,29,30,33,34,35,36];
      var q2 = bqLoad(); if (!q2) return;
      q2.items = q2.items.filter(function (i, n) { return nums.indexOf(n + 1) < 0; });
      bqSave(q2); location.reload();
    };
    document.getElementById('amy-b-clear').onclick = function () {
      localStorage.removeItem(BQ); location.reload();
    };
    // 收集续跑：从列表页逐页收集
    if (q && q.phase === 'collect') collectStep();
  }
  function collectStep() {
    var q = bqLoad(); if (!q || q.phase !== 'collect') return;
    // 同一页只收集一次，防止面板重建/重复调用把 pagesLeft 扣光
    var pageKey = location.pathname;
    if (q.lastCollectPage === pageKey && q.collecting) return;
    q.lastCollectPage = pageKey; q.collecting = true; bqSave(q);
    // 等列表渲染出来再收集，最多等15秒；等不到才判定验证页
    var waited = 0;
    (function waitList() {
      var linkCount = document.querySelectorAll('a[href*="t-"][href*=".htm"]').length;
      if (linkCount === 0 && waited < 15000) { waited += 1000; setTimeout(waitList, 1000); return; }
      var q2 = bqLoad(); if (!q2 || q2.phase !== 'collect') return;
      if (linkCount === 0) {
        q2.phase = 'idle'; q2.collecting = false; bqSave(q2);
        alert('页面无轨迹列表（可能出验证），收集已暂停。过验证后点「收集本列表10页」继续。');
        location.reload(); return;
      }
      collectFromPage(q2);
      q2.pagesLeft--; q2.collecting = false;
      if (q2.pagesLeft > 0) {
        var nx = nextListUrl(location.href);
        if (nx) {
          bqSave(q2);
          var delay = 10000 + Math.random() * 10000;
          var endAt = Date.now() + delay;
          window.__amyCollectTimer = setInterval(function () {
            var remain = Math.ceil((endAt - Date.now()) / 1000);
            var el = document.getElementById('amy-b-status');
            if (el) el.textContent = '状态：收集中，还剩 ' + q2.pagesLeft + ' 页，' + Math.max(remain, 0) + ' 秒后翻页';
            if (remain <= 0) { clearInterval(window.__amyCollectTimer); location.href = nx; }
          }, 1000);
          return;
        }
      }
      q2.phase = 'idle'; bqSave(q2);
      alert('收集完成：队列共 ' + q2.items.length + ' 条（命名标准、未覆盖）。点「开始批量下载」开始。');
      location.reload();
    })();
  }
  function gotoNext() {
    var q = bqLoad(); if (!q) return;
    var nxt = q.items.find(function (i) { return i.status === 'pending'; });
    if (!nxt) { q.phase = 'idle'; bqSave(q); alert('批量下载全部完成'); return; }
    location.href = nxt.href;
  }
  // 详情页批量续跑：随机10-20秒自动下载，成功后记录并跳下一条；失败暂停
  (function batchDetail() {
    if (!trackIdFromUrl(location.href)) return;
    var q = bqLoad(); if (!q || q.phase !== 'download') return;
    var cur = q.items.find(function (i) { return i.status === 'pending' && trackIdFromUrl(i.href) === trackIdFromUrl(location.href); });
    if (!cur) return;
    var delay = 10000 + Math.random() * 10000;
    var startAt = Date.now(), fired = false;
    var tick = setInterval(function () {
      var remain = Math.ceil((delay - (Date.now() - startAt)) / 1000);
      var b = document.getElementById('amy-2bulu-dl');
      if (remain > 0) { if (b) b.textContent = '⏳ 批量:' + remain + '秒后下载（点我暂停批量）'; return; }
      if (fired) return; fired = true; clearInterval(tick);
      if (!b) return;
      b.click();
      var pollStart = Date.now();
      var poll = setInterval(function () {
        var t = b.textContent || '';
        if (Date.now() - pollStart > 40000) {
          clearInterval(poll);
          q.phase = 'idle'; bqSave(q);
          b.textContent = '⚠️ 批量暂停：本条下载超时无结果，检查后回列表页续跑';
          return;
        }
        if (t.indexOf('✅') === 0) {
          clearInterval(poll);
          cur.status = 'done';
          var names = bdLoad(); names.push(routeKey(cur.title));
          try { localStorage.setItem(BD, JSON.stringify(names)); } catch (e) {}
          bqSave(q);
          setTimeout(gotoNext, 2000 + Math.random() * 3000);
        } else if (t.indexOf('❌') === 0 || t.indexOf('⏸') === 0) {
          clearInterval(poll);
          q.phase = 'idle'; bqSave(q);
          b.textContent = '⚠️ 批量已暂停（疑似限流），冷却后回列表页点开始续跑';
        }
      }, 1000);
    }, 1000);
    var btn0 = document.getElementById('amy-2bulu-dl');
    if (btn0) {
      var orig = btn0.onclick;
      btn0.onclick = function () {
        if (!fired) { fired = true; clearInterval(tick); q.phase = 'idle'; bqSave(q); btn0.onclick = orig; btn0.textContent = '⬇ 一键下载 GPX（批量已暂停）'; }
        else if (orig) orig();
      };
    }
  })();
  batchPanel();
  setInterval(function () {
    var old = document.getElementById('amy-2bulu-batch');
    var q = bqLoad();
    if (old && q && q.phase !== 'collect') old.remove();
    batchPanel();
  }, 3000);

})();
