export const IMPORT_MODAL_HTML = String.raw`
<div id="board-modal" hidden>
  <div class="bw-modal-backdrop"></div>
  <div class="bw-modal-card">
    <h3>New Board</h3>
    <p class="bw-modal-hint">Create a blank board or duplicate an existing one in this project.</p>
    <div class="bw-modal-row">
      <label>Name <input id="board-name" type="text" placeholder="launch-card" autocomplete="off" /></label>
      <label>From <select id="board-from"><option value="">Blank</option></select></label>
    </div>
    <div class="bw-modal-row">
      <label>Width <input id="board-width" type="number" value="1200" min="1" max="10000" /></label>
      <label>Height <input id="board-height" type="number" value="630" min="1" max="10000" /></label>
    </div>
    <div class="bw-modal-error" id="board-error"></div>
    <div class="bw-modal-actions">
      <button id="board-cancel" type="button">Cancel</button>
      <button id="board-submit" class="primary" type="button">Create</button>
    </div>
    <div class="bw-modal-loading">Creating board...</div>
  </div>
</div>

<div id="import-modal" hidden>
  <div class="bw-modal-backdrop"></div>
  <div class="bw-modal-card">
    <h3>Import URL</h3>
    <p class="bw-modal-hint">Scrape a live website with Playwright and create a new board. Pixel-perfect, fully editable. Takes 10-30 seconds.</p>
    <input id="import-url" type="url" placeholder="https://example.com" autocomplete="off" />
    <div class="bw-modal-row">
      <label>Name <input id="import-name" type="text" placeholder="auto" autocomplete="off" /></label>
      <label>Width <input id="import-width" type="number" value="1440" min="320" max="3840" /></label>
    </div>
    <div class="bw-modal-error" id="import-error"></div>
    <div class="bw-modal-actions">
      <button id="import-cancel" type="button">Cancel</button>
      <button id="import-submit" class="primary" type="button">Import</button>
    </div>
    <div class="bw-modal-loading">Scraping page, downloading assets... tab must stay open.</div>
  </div>
</div>
`;

export const EXPORT_MODAL_HTML = String.raw`
<div id="export-modal" hidden>
  <div class="bw-modal-backdrop"></div>
  <div class="bw-modal-card">
    <div class="bw-xp-header">
      <h3>Export board</h3>
      <p class="bw-modal-hint">Pick one or more output formats. Each writes to <code>out/export/&lt;board&gt;/</code>.</p>
    </div>

    <div class="bw-xp-body">
    <div class="bw-xp-field">
      <label class="bw-xp-field-label" for="export-board">Board</label>
      <select id="export-board"></select>
      <label class="bw-xp-all"><input type="checkbox" id="export-all-boards" /><span>Export all boards</span></label>
    </div>

    <div class="bw-xp-field">
      <span class="bw-xp-field-label">Formats</span>
      <div class="bw-xp-formats">
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-zip" checked /><span><span class="bw-xp-fmt-title">Project ZIP</span><span class="bw-xp-fmt-desc">Resumable snapshot — boards, components, tokens, config</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-agent" checked /><span><span class="bw-xp-fmt-title">AI agent bundle</span><span class="bw-xp-fmt-desc">ZIP + EXPORT.md + IR + render.png + consumer skill</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-png" /><span><span class="bw-xp-fmt-title">PNG</span><span class="bw-xp-fmt-desc">Raster screenshot at authored pixel size</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-jpeg" /><span><span class="bw-xp-fmt-title">JPEG</span><span class="bw-xp-fmt-desc">Raster screenshot (quality 92), smaller files than PNG</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-pdf" /><span><span class="bw-xp-fmt-title">PDF</span><span class="bw-xp-fmt-desc">Single page, vector text preserved (Chromium print-to-PDF)</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-frames" /><span><span class="bw-xp-fmt-title">Frames</span><span class="bw-xp-fmt-desc">PNG sequence from the motion timeline</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-gif" /><span><span class="bw-xp-fmt-title">GIF</span><span class="bw-xp-fmt-desc">Animated GIF via ffmpeg</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-mp4" /><span><span class="bw-xp-fmt-title">MP4</span><span class="bw-xp-fmt-desc">H.264 video via ffmpeg</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-html" /><span><span class="bw-xp-fmt-title">HTML + CSS</span><span class="bw-xp-fmt-desc">Static, framework-free (semantic HTML with deduped classes)</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-react" /><span><span class="bw-xp-fmt-title">Clean React</span><span class="bw-xp-fmt-desc">Loose .tsx files with <code>window.*</code> plumbing unwrapped</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-figma" /><span><span class="bw-xp-fmt-title">Figma</span><span class="bw-xp-fmt-desc">JSON payload + companion plugin template</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-vite" /><span><span class="bw-xp-fmt-title">Vite starter</span><span class="bw-xp-fmt-desc">Runnable project — <code>pnpm install && pnpm dev</code></span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-next" /><span><span class="bw-xp-fmt-title">Next.js starter</span><span class="bw-xp-fmt-desc">App Router, runnable — <code>pnpm install && pnpm dev</code></span></span></label>
      </div>
    </div>

    <div class="bw-xp-field">
      <label class="bw-xp-field-label" for="export-target">Target hint <span style="text-transform:none;letter-spacing:0;font-weight:400;opacity:0.7;">(optional)</span></label>
      <input id="export-target" type="text" placeholder="e.g. port to SwiftUI, recreate in Next.js" autocomplete="off" />
    </div>

    <div class="bw-xp-field">
      <label class="bw-xp-field-label" for="export-responsive">Responsive</label>
      <select id="export-responsive">
        <option value="off" selected>Off — pixel-perfect (authored size)</option>
        <option value="scale">Scale-to-fit — shrinks to viewport (HTML, Vite, Next)</option>
        <option value="breakpoints">Breakpoints — @media queries (HTML only; requires configured breakpoints)</option>
      </select>
    </div>

    <div class="bw-modal-loading">Rendering board + emitting formats... takes a few seconds.</div>
    <div id="export-result" style="display:none;margin-top:12px;font-size:12px;"></div>
    </div>

    <div class="bw-xp-footer">
      <div class="bw-modal-error" id="export-error"></div>
      <div class="bw-modal-actions">
        <button id="export-cancel" type="button">Cancel</button>
        <button id="export-submit" class="primary" type="button">Export</button>
      </div>
    </div>
  </div>
</div>
`;
