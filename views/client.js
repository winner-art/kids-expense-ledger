/** 客户端脚本：标签页预取与异步切换 */
// 先切换界面、再异步取数据：标签页瞬间切换，内容随后填入
function routerScript() {
  return `<script>
(function () {
  var wrap = document.querySelector("main.wrap");
  if (!wrap || !window.fetch || !window.DOMParser) return;

  var CACHE_TTL = 30000;
  var cache = {};

  function pathOf(url) {
    try {
      return new URL(url, location.origin).pathname;
    } catch (e) {
      return "";
    }
  }

  function activeKey(path) {
    if (path.indexOf("/bills/new") === 0) return "new";
    if (path.indexOf("/bills") === 0) return "bills";
    if (path.indexOf("/summary") === 0) return "summary";
    if (path.indexOf("/family") === 0) return "family";
    return "";
  }

  function setActive(path) {
    var key = activeKey(path);
    var links = document.querySelectorAll(".tabbar a, .topbar nav a");
    for (var i = 0; i < links.length; i++) {
      var mine = activeKey(pathOf(links[i].getAttribute("href") || ""));
      links[i].classList.toggle("active", key !== "" && mine === key);
    }
  }

  function grab(html) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    var main = doc.querySelector("main.wrap");
    return main ? main.innerHTML : null;
  }

  function load(url) {
    return fetch(url, { credentials: "same-origin" })
      .then(function (res) {
        if (!res.ok) throw new Error("http " + res.status);
        return res.text();
      })
      .then(grab);
  }

  function render(url, html) {
    wrap.innerHTML = html;
    setActive(pathOf(url));
    document.documentElement.classList.remove("navigating");
    window.scrollTo(0, 0);
  }

  // 先把标签高亮切过去，再用缓存或骨架屏占位，最后用真实数据替换
  function go(url) {
    var hit = cache[url];
    setActive(pathOf(url));
    if (hit && Date.now() - hit.at < CACHE_TTL) {
      render(url, hit.html);
    } else {
      document.documentElement.classList.add("navigating");
      wrap.innerHTML =
        '<div class="skeleton"><i style="width:64%"></i><i style="width:88%"></i><i style="width:52%"></i><i style="width:76%"></i></div>';
    }
    load(url)
      .then(function (html) {
        if (!html) {
          location.href = url;
          return;
        }
        cache[url] = { html: html, at: Date.now() };
        render(url, html);
        warm();
      })
      .catch(function () {
        location.href = url;
      });
  }

  // 空闲时把其他标签页也取回来，下次点击零等待
  function warm() {
    var links = document.querySelectorAll(".tabbar a");
    for (var i = 0; i < links.length; i++) {
      (function (href) {
        if (!href || cache[href]) return;
        if (pathOf(href) === location.pathname) return;
        load(href)
          .then(function (html) {
            if (html) cache[href] = { html: html, at: Date.now() };
          })
          .catch(function () {});
      })(links[i].getAttribute("href"));
    }
  }

  // 汇总页下钻：点了才去取对应层级的内容
  document.addEventListener("click", function (event) {
    var trigger = event.target.closest ? event.target.closest("[data-url]") : null;
    if (!trigger) return;
    event.preventDefault();
    var box = trigger.nextElementSibling;
    if (!box || !box.classList.contains("drill-box")) {
      box = document.createElement("div");
      box.className = "drill-box";
      trigger.parentNode.insertBefore(box, trigger.nextSibling);
    }
    if (box.dataset.loaded === "1") {
      box.hidden = !box.hidden;
      trigger.classList.toggle("open", !box.hidden);
      return;
    }
    trigger.classList.add("open");
    box.innerHTML = '<div class="skeleton"><i style="width:58%"></i><i style="width:82%"></i></div>';
    fetch(trigger.getAttribute("data-url"), { credentials: "same-origin" })
      .then(function (resp) {
        return resp.text();
      })
      .then(function (html) {
        box.innerHTML = html;
        box.dataset.loaded = "1";
      })
      .catch(function () {
        box.innerHTML = '<div class="empty">加载失败，请重试</div>';
      });
  });

  document.addEventListener("click", function (event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    var link = event.target.closest ? event.target.closest("a[href]") : null;
    if (!link || link.target === "_blank") return;
    var href = link.getAttribute("href") || "";
    if (href.charAt(0) !== "/" || href.indexOf("/export") >= 0) return;
    event.preventDefault();
    history.pushState({ url: href }, "", href);
    go(href);
  });

  // 确认框点了「取消」时事件已被取消，不能把页面停在加载状态
  document.addEventListener("submit", function (event) {
    if (event.defaultPrevented) return;
    document.documentElement.classList.add("navigating");
  });

  window.addEventListener("popstate", function () {
    go(location.pathname + location.search);
  });

  window.addEventListener("pageshow", function () {
    document.documentElement.classList.remove("navigating");
    warm();
  });

})();
</script>`;
}

module.exports = { routerScript };
