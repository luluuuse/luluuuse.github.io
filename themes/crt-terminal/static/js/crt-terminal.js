(function () {
  "use strict";

  // 1. CRT Scanline Toggle (persisted in localStorage)
  const crtBtn = document.getElementById("crt-toggle");
  const savedCrt = localStorage.getItem("crt-scanlines");
  if (savedCrt === "off") {
    document.body.classList.remove("crt-scanlines");
  } else if (savedCrt === "on") {
    document.body.classList.add("crt-scanlines");
  }

  function syncCrtLabel() {
    if (!crtBtn) return;
    const isOn = document.body.classList.contains("crt-scanlines");
    crtBtn.textContent = isOn ? "CRT:ON" : "CRT:OFF";
  }
  syncCrtLabel();

  if (crtBtn) {
    crtBtn.addEventListener("click", function () {
      document.body.classList.toggle("crt-scanlines");
      const isOn = document.body.classList.contains("crt-scanlines");
      localStorage.setItem("crt-scanlines", isOn ? "on" : "off");
      syncCrtLabel();
    });
  }

  // 2. Vim Status Bar Scroll Indicator & Back to Top
  const vimPos = document.getElementById("vim-pos");
  const topBtn = document.getElementById("back-to-top");

  function updateScrollPos() {
    if (!vimPos) return;
    const doc = document.documentElement;
    const maxScroll = doc.scrollHeight - window.innerHeight;
    if (maxScroll <= 0) {
      vimPos.textContent = "EOF";
      return;
    }
    const ratio = window.scrollY / maxScroll;
    if (ratio <= 0.01) {
      vimPos.textContent = "TOP";
    } else if (ratio >= 0.99) {
      vimPos.textContent = "EOF";
    } else {
      vimPos.textContent = Math.round(ratio * 100) + "%";
    }
  }
  window.addEventListener("scroll", updateScrollPos, { passive: true });
  updateScrollPos();

  if (topBtn) {
    topBtn.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  // 3. Search Modal ($ find . -name)
  const modal = document.getElementById("search-modal");
  const trigger = document.getElementById("search-trigger");
  const closeBtn = document.getElementById("search-close");
  const input = document.getElementById("search-input");
  const resultsEl = document.getElementById("search-results");
  let indexData = null;
  let activeIdx = 0;

  async function loadSearchIndex() {
    if (indexData) return indexData;
    const url = document.body.getAttribute("data-search-url") || "/index.json";
    try {
      const res = await fetch(url);
      indexData = await res.json();
    } catch (err) {
      indexData = [];
    }
    return indexData;
  }

  function renderResults(items) {
    if (!resultsEl) return;
    resultsEl.innerHTML = "";
    activeIdx = 0;
    if (!items.length) {
      resultsEl.innerHTML = "<li style='padding:0.65rem 0.9rem;opacity:0.7'>No matching files found.</li>";
      return;
    }
    items.slice(0, 12).forEach(function (item, i) {
      const li = document.createElement("li");
      if (i === 0) li.className = "selected";
      const a = document.createElement("a");
      a.href = item.url;
      a.innerHTML =
        "<strong>" + escapeHtml(item.title) + "</strong>" +
        "<span class='search-res-meta'>" + escapeHtml(item.url) + " · " + escapeHtml(item.date || "") + "</span>";
      li.appendChild(a);
      resultsEl.appendChild(li);
    });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function openSearch() {
    if (!modal || !input) return;
    modal.hidden = false;
    input.value = "";
    input.focus();
    const data = await loadSearchIndex();
    renderResults(data);
  }

  function closeSearch() {
    if (!modal) return;
    modal.hidden = true;
  }

  if (trigger) trigger.addEventListener("click", openSearch);
  if (closeBtn) closeBtn.addEventListener("click", closeSearch);
  if (modal) {
    modal.addEventListener("click", function (e) {
      if (e.target === modal) closeSearch();
    });
  }

  if (input) {
    input.addEventListener("input", async function () {
      const q = input.value.trim().toLowerCase();
      const data = await loadSearchIndex();
      if (!q) {
        renderResults(data);
        return;
      }
      const filtered = data.filter(function (item) {
        const hay = [item.title, item.summary, (item.tags || []).join(" "), item.url]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
      renderResults(filtered);
    });

    input.addEventListener("keydown", function (e) {
      const items = resultsEl ? resultsEl.querySelectorAll("li") : [];
      if (e.key === "Escape") {
        closeSearch();
        return;
      }
      if (!items.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        items[activeIdx].classList.remove("selected");
        activeIdx = (activeIdx + 1) % items.length;
        items[activeIdx].classList.add("selected");
        items[activeIdx].scrollIntoView({ block: "nearest" });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        items[activeIdx].classList.remove("selected");
        activeIdx = (activeIdx - 1 + items.length) % items.length;
        items[activeIdx].classList.add("selected");
        items[activeIdx].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        const link = items[activeIdx].querySelector("a");
        if (link) window.location.href = link.href;
      }
    });
  }

  // 4. Vim Keyboard Shortcuts: j, k, gg, G, /
  let lastGTime = 0;
  document.addEventListener("keydown", function (e) {
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || e.target.isContentEditable) {
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
      }
      return;
    }
    if (modal && !modal.hidden) {
      if (e.key === "Escape") closeSearch();
      return;
    }

    if (e.key === "j") {
      window.scrollBy({ top: 120, behavior: "smooth" });
    } else if (e.key === "k") {
      window.scrollBy({ top: -120, behavior: "smooth" });
    } else if (e.key === "G") {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
    } else if (e.key === "g") {
      const now = Date.now();
      if (now - lastGTime < 450) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        lastGTime = 0;
      } else {
        lastGTime = now;
      }
    } else if (e.key === "/") {
      e.preventDefault();
      openSearch();
    }
  });

  // 5. Copy button for code blocks
  document.querySelectorAll(".prose pre").forEach(function (pre) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.textContent = "copy";
    btn.addEventListener("click", function () {
      const code = pre.querySelector("code");
      const text = code ? code.innerText : pre.innerText;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(function () {
          btn.textContent = "copied";
          setTimeout(function () { btn.textContent = "copy"; }, 1500);
        });
      }
    });
    pre.appendChild(btn);
  });
})();
