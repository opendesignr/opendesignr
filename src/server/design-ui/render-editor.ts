export const RENDER_EDITOR_SCRIPT = String.raw`
  function renderEditor() {
    body.style.padding = '18px 22px 22px';
    var head = h('div', 'display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;gap:12px;');
    var left = h('div', 'display:flex;align-items:center;gap:10px;min-width:0;flex:1;');
    var back = h('button',
      'padding:6px 12px;border-radius:var(--bw-r-sm);font:inherit;font-size:11.5px;font-weight:500;' +
      'cursor:pointer;background:transparent;border:1px solid var(--bw-line);' +
      'color:var(--bw-fg-muted);font-family:var(--bw-font-sans);flex-shrink:0;' +
      'transition:background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);'
    );
    back.textContent = '← Back';
    back.onmouseenter = function () { back.style.background = 'var(--bw-bg-3)'; back.style.color = 'var(--bw-fg)'; };
    back.onmouseleave = function () { back.style.background = 'transparent'; back.style.color = 'var(--bw-fg-muted)'; };
    back.onclick = function () { closeEditor(); };
    var name = h('span', 'font-weight:500;font-size:12.5px;color:var(--bw-fg);font-family:var(--bw-font-mono);' +
      'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;');
    name.textContent = 'design-systems/' + state.editing.name + '/DESIGN.md';
    left.appendChild(back); left.appendChild(name);
    head.appendChild(left);
    var right = h('div', 'display:flex;gap:10px;align-items:center;flex-shrink:0;');
    var dirty = h('span', 'font-size:10.5px;color:var(--bw-warn);letter-spacing:1.2px;text-transform:uppercase;font-weight:600;');
    dirty.textContent = state.editing.dirty ? 'unsaved' : '';
    var saveBtn = pillBtn('Save', function () { saveEditor(); }, 'primary');
    right.appendChild(dirty);
    right.appendChild(saveBtn);
    head.appendChild(right);
    body.appendChild(head);

    var ta = h('textarea',
      'width:100%;box-sizing:border-box;min-height:calc(86vh - 280px);' +
      'background:var(--bw-bg-0);border:1px solid var(--bw-line);' +
      'border-radius:var(--bw-r-md);padding:16px 18px;color:var(--bw-fg);' +
      'font:13px/1.55 var(--bw-font-mono);' +
      'resize:vertical;outline:none;' +
      'transition:border-color var(--bw-dur-fast) var(--bw-ease);'
    );
    ta.value = state.editing.content;
    ta.spellcheck = false;
    ta.onfocus = function () { ta.style.borderColor = 'var(--bw-accent)'; };
    ta.onblur = function () { ta.style.borderColor = 'var(--bw-line)'; };
    ta.oninput = function () {
      state.editing.content = ta.value;
      var d = state.editing.content !== state.editing.original;
      if (d !== state.editing.dirty) {
        state.editing.dirty = d;
        dirty.textContent = d ? 'unsaved' : '';
      }
    };
    ta.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault(); saveEditor();
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        var s = ta.selectionStart, eSel = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(eSel);
        ta.selectionStart = ta.selectionEnd = s + 2;
        ta.dispatchEvent(new Event('input'));
      }
    });
    body.appendChild(ta);
  }
`;
