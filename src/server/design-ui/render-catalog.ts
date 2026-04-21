export const RENDER_CATALOG_SCRIPT = String.raw`
  function renderCatalog() {
    var wrap = h('div', 'display:flex;flex-direction:column;gap:12px;');
    var search = h('input',
      'background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
      'padding:9px 14px;border-radius:var(--bw-r-md);color:var(--bw-fg);font:inherit;font-size:13px;' +
      'font-family:var(--bw-font-sans);outline:none;' +
      'transition:border-color var(--bw-dur-fast) var(--bw-ease);'
    );
    search.type = 'text';
    search.placeholder = 'Search curated systems\u2026';
    search.value = state.search;
    search.onfocus = function () { search.style.borderColor = 'var(--bw-accent)'; };
    search.onblur = function () { search.style.borderColor = 'var(--bw-line)'; };
    search.oninput = function () { state.search = search.value.toLowerCase(); renderCatalogList(); };
    wrap.appendChild(search);
    var listEl = h('div'); wrap.appendChild(listEl);
    body.appendChild(wrap);

    function renderCatalogList() {
      clearChildren(listEl);
      var q = state.search.trim();
      var filtered = state.catalog.filter(function (e) {
        if (!q) return true;
        return e.slug.toLowerCase().indexOf(q) !== -1
          || e.description.toLowerCase().indexOf(q) !== -1;
      });
      if (filtered.length === 0) {
        listEl.appendChild(emptyNote('No matches.'));
        return;
      }
      for (var i = 0; i < filtered.length; i++) {
        (function (e) {
          var r = row();
          r.onmouseenter = function () { r.style.background = 'var(--bw-bg-3)'; r.style.borderColor = 'var(--bw-line)'; };
          r.onmouseleave = function () { r.style.background = 'var(--bw-bg-2)'; r.style.borderColor = 'var(--bw-line-subtle)'; };
          var left = h('div', 'flex:1;min-width:0;');
          var name = h('div', 'font-weight:600;font-size:13px;color:var(--bw-fg);font-family:var(--bw-font-mono);letter-spacing:-0.1px;');
          name.textContent = e.slug;
          var desc = h('div',
            'font-size:12px;color:var(--bw-fg-muted);margin-top:4px;line-height:1.4;' +
            'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--bw-font-sans);'
          );
          desc.textContent = e.description;
          left.appendChild(name); left.appendChild(desc);
          r.appendChild(left);
          if (e.installed) {
            r.appendChild(pillBtn('Re-import', function () { addFromCatalog(e.slug, true); }));
          } else {
            r.appendChild(pillBtn('Import', function () { addFromCatalog(e.slug, false); }, 'primary'));
          }
          listEl.appendChild(r);
        })(filtered[i]);
      }
    }
    renderCatalogList();
  }
`;
