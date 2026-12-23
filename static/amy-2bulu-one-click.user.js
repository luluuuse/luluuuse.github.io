// ==UserScript==
// @name         amy 两步路一键下载 GPX
// @namespace    amy-2bulu
// @version      3.0.0
// @description  两步路轨迹一键下载 GPX（自更新加载器：每次打开页面从 GitHub 拉最新版执行）
// @match        https://www.2bulu.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// @updateURL    https://raw.githubusercontent.com/luluuuse/luluuuse.github.io/main/static/amy-2bulu-one-click.user.js
// @downloadURL  https://raw.githubusercontent.com/luluuuse/luluuuse.github.io/main/static/amy-2bulu-one-click.user.js
// ==/UserScript==
(function () {
  'use strict';
  var CORE = 'https://raw.githubusercontent.com/luluuuse/luluuuse.github.io/main/static/amy-2bulu-core.js';
  function run(code) { try { eval(code); } catch (e) { console.error('[amy-2bulu] core error', e); } }
  GM_xmlhttpRequest({
    method: 'GET', url: CORE + '?t=' + Date.now(), timeout: 8000,
    onload: function (r) {
      if (r.status === 200 && r.responseText.indexOf('amy-2bulu') !== -1) {
        GM_setValue('amy_core_cache', r.responseText);
        run(r.responseText);
      } else { run(GM_getValue('amy_core_cache', '')); }
    },
    onerror: function () { run(GM_getValue('amy_core_cache', '')); },
    ontimeout: function () { run(GM_getValue('amy_core_cache', '')); }
  });
})();
