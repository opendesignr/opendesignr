export const RENDER_CREATE_SCRIPT = String.raw`
  function renderCreate() {
    var wrap = h('div', 'max-width:480px;');
    var p = h('p', 'color:var(--bw-fg-muted);font-size:13px;line-height:1.6;margin:0 0 20px;');
    p.textContent = 'Scaffold a blank DESIGN.md (9-section Stitch format) under ./design-systems/<name>/. Then edit it here or tell the chat drawer what you want it to look like.';
    wrap.appendChild(p);
    var label2 = h('div', 'font-size:10.5px;color:var(--bw-fg-subtle);text-transform:uppercase;letter-spacing:1.4px;margin-bottom:8px;font-weight:600;');
    label2.textContent = 'Name';
    wrap.appendChild(label2);
    var input = h('input',
      'background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
      'padding:9px 14px;border-radius:var(--bw-r-md);color:var(--bw-fg);font:inherit;font-size:13px;' +
      'font-family:var(--bw-font-mono);outline:none;width:100%;box-sizing:border-box;margin-bottom:8px;' +
      'transition:border-color var(--bw-dur-fast) var(--bw-ease);'
    );
    input.type = 'text';
    input.placeholder = 'my-brand';
    input.autofocus = true;
    input.onfocus = function () { input.style.borderColor = 'var(--bw-accent)'; };
    input.onblur = function () { input.style.borderColor = 'var(--bw-line)'; };
    var hint = h('div', 'font-size:11.5px;color:var(--bw-fg-subtle);margin-bottom:20px;line-height:1.5;');
    hint.textContent = 'Lowercase letters, digits, dots, or dashes. Example: my-brand, acme, team.internal';
    wrap.appendChild(input);
    wrap.appendChild(hint);
    var submit = pillBtn('Create DESIGN.md', function () {
      var v = input.value.trim();
      if (!NAME_RE.test(v)) {
        setStatus('Invalid name — use lowercase letters, digits, dots, or dashes.');
        return;
      }
      createBlank(v);
    }, 'primary');
    submit.style.padding = '10px 20px';
    submit.style.fontSize = '13px';
    wrap.appendChild(submit);
    body.appendChild(wrap);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') submit.click();
    });
    setTimeout(function () { input.focus(); }, 0);
  }
`;
