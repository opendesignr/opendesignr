export const RENDER_INSTALLED_SCRIPT = String.raw`
  function renderInstalled() {
    if (state.loading) {
      body.appendChild(emptyNote('Loading…'));
      return;
    }
    if (state.installed.length === 0) {
      body.appendChild(emptyNote(
        'No DESIGN.md files yet.\n\nUse the Catalog tab to import a curated one, or Create a custom one.'
      ));
      return;
    }
    for (var i = 0; i < state.installed.length; i++) {
      (function (entry) {
        var isActive = state.active === entry.name;
        var r = row(isActive ? 'border-color:var(--bw-accent);background:var(--bw-accent-soft);' : '');
        r.style.cursor = 'pointer';
        r.onmouseenter = function () {
          if (isActive) return;
          r.style.background = 'var(--bw-bg-3)'; r.style.borderColor = 'var(--bw-line)';
        };
        r.onmouseleave = function () {
          if (isActive) {
            r.style.background = 'var(--bw-accent-soft)'; r.style.borderColor = 'var(--bw-accent)';
          } else {
            r.style.background = 'var(--bw-bg-2)'; r.style.borderColor = 'var(--bw-line-subtle)';
          }
        };
        r.onclick = function () { openEditor(entry.name); };
        var left = h('div', 'flex:1;min-width:0;');
        var name = h('div',
          'font-weight:600;font-size:13px;color:var(--bw-fg);letter-spacing:-0.1px;' +
          'display:flex;align-items:center;gap:8px;'
        );
        var tag = h('span',
          'font-size:9.5px;padding:2px 7px;border-radius:var(--bw-r-full);letter-spacing:1px;font-weight:500;' +
          'text-transform:uppercase;font-family:var(--bw-font-sans);' +
          (entry.curated
            ? 'background:var(--bw-accent-soft);color:var(--bw-accent);border:1px solid rgba(0,47,167,0.22);'
            : 'background:var(--bw-bg-1);color:var(--bw-fg-muted);border:1px solid var(--bw-line);')
        );
        tag.textContent = entry.curated ? 'curated' : 'custom';
        var slugSpan = h('span', 'font-family:var(--bw-font-mono);font-size:12.5px;'); slugSpan.textContent = entry.name;
        name.appendChild(slugSpan); name.appendChild(tag);
        if (isActive) {
          var activeTag = h('span',
            'font-size:9.5px;padding:2px 7px;border-radius:var(--bw-r-full);letter-spacing:1px;font-weight:600;' +
            'text-transform:uppercase;font-family:var(--bw-font-sans);' +
            'background:var(--bw-accent);color:#fff;border:1px solid transparent;'
          );
          activeTag.textContent = 'active';
          name.appendChild(activeTag);
        }
        var head = h('div',
          'font-size:12px;color:var(--bw-fg-muted);margin-top:4px;line-height:1.4;' +
          'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
        );
        head.textContent = entry.headline;
        left.appendChild(name); left.appendChild(head);
        r.appendChild(left);
        if (isActive) {
          r.appendChild(pillBtn('Unset', function () { setActive(null); }));
        } else {
          r.appendChild(pillBtn('Use', function () { setActive(entry.name); }, 'primary'));
        }
        r.appendChild(pillBtn('Edit', function () { openEditor(entry.name); }));
        r.appendChild(pillBtn('Delete', function () { confirmDelete(entry.name); }, 'danger'));
        body.appendChild(r);
      })(state.installed[i]);
    }
  }
`;
