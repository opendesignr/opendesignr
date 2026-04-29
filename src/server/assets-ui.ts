// Asset library data layer. No DOM / no drawer — the actual asset panel
// lives inside the overview's right-rail #panel (see overview.ts). This
// module just caches the asset list, fires subscribers on changes, and
// exposes a tiny API on window.__bwAssets so:
//   • the chat's @-mention dropdown can filter assets
//   • the overview panel can render and mutate the library
//   • chat uploads (+/drop/paste) refresh the cache via window.__bwAssets.refresh()

export const ASSETS_UI_SCRIPT = String.raw`
(function () {
  if (window.self !== window.top) return;

  var state = { items: [] };
  var subscribers = [];

  function notify() {
    for (var i = 0; i < subscribers.length; i++) {
      try { subscribers[i](state.items); } catch (_) {}
    }
  }

  function refresh() {
    return fetch('/__opendesignr/assets.json')
      .then(function (r) { return r.json(); })
      .then(function (j) {
        state.items = (j && j.items) ? j.items : [];
        notify();
        return state.items;
      })
      .catch(function (err) {
        console.warn('[boardwright] assets load failed:', err);
        return state.items;
      });
  }

  // Upload helper — shared between the chat drawer's +/drop/paste flows and
  // the overview's Assets panel. Returns a Promise<{ files, errors }>.
  function upload(fileList) {
    var files = [];
    for (var i = 0; i < fileList.length; i++) files.push(fileList[i]);
    if (!files.length) return Promise.resolve({ files: [], errors: [] });
    var fd = new FormData();
    for (var j = 0; j < files.length; j++) fd.append('file', files[j], files[j].name || 'file');
    return fetch('/api/upload', { method: 'POST', body: fd })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, json: j }; }); })
      .then(function (res) {
        if (!res.ok || !res.json || res.json.ok === false) {
          var err = (res.json && res.json.error) || ('HTTP ' + res.ok);
          throw new Error(err);
        }
        return refresh().then(function () {
          return { files: res.json.files || [], errors: res.json.errors || [] };
        });
      });
  }

  function remove(absPath) {
    return fetch('/__opendesignr/assets', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: absPath }),
    }).then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error || 'delete failed');
        return refresh();
      });
  }

  function rename(fromAbs, toName) {
    return fetch('/__opendesignr/assets/rename', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: fromAbs, to: toName }),
    }).then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error || 'rename failed');
        return refresh();
      });
  }

  // Eager initial fetch so the chat's @-mention dropdown has items the first
  // time a user types without needing to open any panel.
  refresh();

  window.__bwAssets = {
    getItems: function () { return state.items.slice(); },
    refresh: refresh,
    upload: upload,
    remove: remove,
    rename: rename,
    subscribe: function (cb) {
      if (typeof cb !== 'function') return function () {};
      subscribers.push(cb);
      // Fire immediately so late-subscribers see current state.
      try { cb(state.items); } catch (_) {}
      return function () {
        var idx = subscribers.indexOf(cb);
        if (idx >= 0) subscribers.splice(idx, 1);
      };
    },
  };
})();
`;
