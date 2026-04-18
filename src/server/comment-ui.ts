// In-browser comment mode: press `C` to toggle, click the canvas to drop a
// coral pin, type a note, Cmd/Ctrl+Enter (or click Send) to POST it to
// /__boardwright/comment. The MCP inbox surfaces it to whichever agent has
// called `await_comment` / `poll_comments`.
//
// Disabled inside iframes (overview embed) — parent owns the interaction.

export const COMMENT_UI_SCRIPT = String.raw`
(function () {
  if (window.self !== window.top) return;

  var boardMeta = document.querySelector('meta[name="boardwright:board"]');
  var boardName = boardMeta ? (boardMeta.getAttribute('content') || '') : '';
  var rootEl = document.getElementById('root');
  if (!rootEl) return;

  var active = false;

  var banner = document.createElement('div');
  banner.style.cssText =
    'position:fixed;top:12px;right:12px;z-index:99998;' +
    'font:500 12px/1.3 ui-rounded,-apple-system,"SF Pro Rounded",system-ui,sans-serif;' +
    'background:rgba(31,31,35,0.82);color:#fff;padding:8px 12px;border-radius:999px;' +
    'backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);pointer-events:none;' +
    'transition:opacity 120ms ease;opacity:0;';
  banner.textContent = 'Comment mode — click to pin · press C to exit';
  document.body.appendChild(banner);

  var overlay = document.createElement('div');
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:99997;cursor:crosshair;display:none;' +
    'background:rgba(255,94,126,0.04);';
  document.body.appendChild(overlay);

  function setActive(on) {
    active = !!on;
    overlay.style.display = active ? 'block' : 'none';
    banner.style.opacity = active ? '1' : '0';
    document.body.style.cursor = active ? 'crosshair' : '';
  }

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && active) { setActive(false); e.preventDefault(); return; }
    if (e.key === 'c' || e.key === 'C') {
      var t = document.activeElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      setActive(!active);
    }
  });

  overlay.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    dropPin(e.clientX, e.clientY);
  });

  function boardCoordFromClient(clientX, clientY) {
    var r = rootEl.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return { bx: clientX, by: clientY };
    var meta = document.querySelector('meta[name="boardwright:board"]');
    var w = meta ? parseInt(meta.getAttribute('data-width') || '0', 10) : 0;
    var h = meta ? parseInt(meta.getAttribute('data-height') || '0', 10) : 0;
    if (!w || !h) return { bx: clientX - r.left, by: clientY - r.top };
    var bx = Math.round(((clientX - r.left) / r.width) * w);
    var by = Math.round(((clientY - r.top) / r.height) * h);
    return { bx: bx, by: by };
  }

  function makeEl(tag, style, text) {
    var el = document.createElement(tag);
    if (style) el.style.cssText = style;
    if (text != null) el.textContent = text;
    return el;
  }

  function dropPin(clientX, clientY) {
    var coord = boardCoordFromClient(clientX, clientY);

    var pin = makeEl('div',
      'position:fixed;z-index:99999;width:24px;height:24px;border-radius:12px;' +
      'background:#FF5E7E;border:3px solid #fff;' +
      'box-shadow:0 6px 18px rgba(229,52,90,0.5),0 2px 6px rgba(0,0,0,0.2);' +
      'transform:translate(-50%,-50%);pointer-events:auto;cursor:pointer;' +
      'left:' + clientX + 'px;top:' + clientY + 'px;'
    );
    document.body.appendChild(pin);

    var px = clientX + 18;
    var py = clientY - 8;
    if (px + 320 > window.innerWidth) px = clientX - 18 - 320;
    var popup = makeEl('div',
      'position:fixed;z-index:100000;left:' + px + 'px;top:' + py + 'px;' +
      'width:320px;background:#fff;border-radius:14px;' +
      'box-shadow:0 24px 48px rgba(0,0,0,0.18),0 6px 14px rgba(0,0,0,0.08);' +
      'font:500 13px/1.4 ui-rounded,-apple-system,"SF Pro Rounded",system-ui,sans-serif;' +
      'color:#1F1F23;overflow:hidden;'
    );

    var header = makeEl('div',
      'padding:10px 14px;background:#FAF7F2;border-bottom:1px solid #ECE7DE;' +
      'font-size:11px;font-weight:600;letter-spacing:0.4px;color:#6A6A72;' +
      'display:flex;justify-content:space-between;align-items:center;'
    );
    var headerLeft = makeEl('span', '', (boardName || 'board') + ' · ' + coord.bx + ',' + coord.by);
    var headerRight = makeEl('span', 'color:#9A9AA2;', 'C to exit');
    header.appendChild(headerLeft);
    header.appendChild(headerRight);
    popup.appendChild(header);

    var textarea = makeEl('textarea',
      'width:100%;min-height:80px;border:0;outline:0;resize:vertical;' +
      'padding:12px 14px;font:inherit;color:inherit;background:#fff;' +
      'box-sizing:border-box;'
    );
    textarea.placeholder = 'Note for Claude — what should change here?';
    popup.appendChild(textarea);

    var footer = makeEl('div',
      'display:flex;justify-content:flex-end;gap:8px;padding:8px 10px;' +
      'background:#fff;border-top:1px solid #F2EDE4;'
    );
    var cancel = makeEl('button',
      'border:0;background:transparent;color:#6A6A72;font:inherit;' +
      'padding:6px 12px;border-radius:8px;cursor:pointer;',
      'Cancel'
    );
    cancel.onclick = function () { remove(); };
    var send = makeEl('button',
      'border:0;background:#FF5E7E;color:#fff;font:inherit;font-weight:600;' +
      'padding:6px 14px;border-radius:8px;cursor:pointer;',
      'Send \u2318\u21A9'
    );
    send.onclick = submit;
    footer.appendChild(cancel);
    footer.appendChild(send);
    popup.appendChild(footer);

    document.body.appendChild(popup);
    setTimeout(function () { textarea.focus(); }, 50);

    function remove() {
      if (pin.parentNode) pin.parentNode.removeChild(pin);
      if (popup.parentNode) popup.parentNode.removeChild(popup);
    }

    function submit() {
      var text = textarea.value.trim();
      if (!text) { textarea.focus(); return; }
      send.disabled = true;
      send.textContent = 'Sending…';
      fetch('/__boardwright/comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text,
          board: boardName || undefined,
          x: coord.bx,
          y: coord.by,
        }),
      })
        .then(function (r) { return r.json(); })
        .then(function () {
          pin.style.background = '#7FB77E';
          pin.title = text;
          if (popup.parentNode) popup.parentNode.removeChild(popup);
          setActive(false);
        })
        .catch(function () {
          send.disabled = false;
          send.textContent = 'Retry';
        });
    }

    textarea.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); submit(); }
      if (e.key === 'Escape') { e.preventDefault(); remove(); }
    });
  }
})();
`;
