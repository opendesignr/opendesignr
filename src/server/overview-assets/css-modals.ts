export const OVERVIEW_MODAL_CSS = String.raw`
#import-modal[hidden], #export-modal[hidden] { display: none; }
#import-modal, #export-modal {
  position: fixed; inset: 0; z-index: 100;
  font-family: var(--bw-font-sans);
}
#import-modal .bw-modal-backdrop, #export-modal .bw-modal-backdrop {
  position: absolute; inset: 0;
  background: rgba(20, 20, 20, 0.32);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}
#import-modal .bw-modal-card, #export-modal .bw-modal-card {
  position: relative;
  width: 440px; max-width: calc(100vw - 32px);
  margin: 12vh auto 0;
  padding: 24px;
  background: var(--bw-bg-1);
  border: 1px solid var(--bw-line);
  border-radius: 14px;
  box-shadow: var(--bw-sh-xl);
  color: var(--bw-fg);
}
#export-modal .bw-modal-card {
  width: 560px;
  padding: 0;
  max-height: calc(100vh - 48px);
  margin: 24px auto;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
#export-modal .bw-xp-header {
  padding: 22px 24px 0;
}
#export-modal .bw-xp-body {
  padding: 4px 24px 18px;
  overflow-y: auto;
  flex: 1 1 auto;
  min-height: 0;
}
#export-modal .bw-xp-footer {
  padding: 14px 24px 18px;
  border-top: 1px solid var(--bw-line);
  background: var(--bw-bg-1);
  flex: 0 0 auto;
}
#export-modal .bw-xp-footer .bw-modal-error { margin-top: 0; margin-bottom: 10px; }
#export-modal .bw-xp-footer .bw-modal-error:empty { display: none; }
#export-modal .bw-xp-footer .bw-modal-actions { margin-top: 0; }
#import-modal h3, #export-modal h3 {
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.2px;
}
#import-modal .bw-modal-hint, #export-modal .bw-modal-hint {
  margin: 0 0 14px;
  color: var(--bw-fg-muted);
  font-size: 12.5px;
  line-height: 1.45;
}
#import-modal input[type="url"],
#import-modal input[type="text"],
#import-modal input[type="number"],
#export-modal input[type="url"],
#export-modal input[type="text"],
#export-modal input[type="number"],
#export-modal select {
  width: 100%;
  padding: 9px 11px;
  border: 1px solid var(--bw-line);
  border-radius: 7px;
  font: inherit;
  font-size: 13px;
  background: var(--bw-bg-0, #fff);
  color: var(--bw-fg);
  box-sizing: border-box;
  outline: none;
  transition: border-color var(--bw-dur-fast) var(--bw-ease);
}
#import-modal input:focus, #export-modal input:focus, #export-modal select:focus { border-color: var(--bw-accent); }
#import-modal .bw-modal-row, #export-modal .bw-modal-row {
  display: flex; gap: 10px; margin-top: 10px;
}
#import-modal .bw-modal-row label, #export-modal .bw-modal-row label {
  flex: 1;
  font-size: 11px;
  color: var(--bw-fg-muted);
  display: flex; flex-direction: column; gap: 5px;
  text-transform: uppercase;
  letter-spacing: 0.4px;
}
#import-modal .bw-modal-row label input, #export-modal .bw-modal-row label input { font-size: 13px; text-transform: none; letter-spacing: 0; }

/* Export modal — scoped form + format-list styles (do not share with
   #import-modal — label flex-direction differs). */
#export-modal .bw-xp-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 14px;
}
#export-modal .bw-xp-field-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--bw-fg-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
#export-modal .bw-xp-all {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--bw-bg-0, #fff);
  border: 1px solid var(--bw-line);
  font-size: 12.5px;
  color: var(--bw-fg);
  cursor: pointer;
  text-transform: none;
  letter-spacing: 0;
  width: fit-content;
  transition: background var(--bw-dur-fast) var(--bw-ease);
}
#export-modal .bw-xp-all:hover { background: var(--bw-bg-2); }
#export-modal .bw-xp-all input[type="checkbox"] {
  width: 14px; height: 14px; margin: 0; flex: none;
  accent-color: var(--bw-accent, #2b6ef6);
  cursor: pointer;
}
#export-modal select:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
#export-modal .bw-xp-formats {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--bw-line);
  border-radius: 8px;
  background: var(--bw-bg-0, #fff);
}
#export-modal .bw-xp-fmt {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 10px;
  align-items: flex-start;
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
  transition: background var(--bw-dur-fast) var(--bw-ease);
  text-transform: none;
  letter-spacing: 0;
}
#export-modal .bw-xp-fmt:hover { background: var(--bw-bg-2); }
#export-modal .bw-xp-fmt input[type="checkbox"] {
  width: 15px; height: 15px;
  margin: 2px 0 0 0;
  flex: none;
  accent-color: var(--bw-accent, #2b6ef6);
  cursor: pointer;
}
#export-modal .bw-xp-fmt-title {
  display: block;
  font-size: 13px;
  font-weight: 600;
  color: var(--bw-fg);
  line-height: 1.3;
}
#export-modal .bw-xp-fmt-desc {
  display: block;
  font-size: 12px;
  color: var(--bw-fg-muted);
  line-height: 1.4;
  margin-top: 2px;
}
#export-modal .bw-xp-fmt-desc code {
  font-family: var(--bw-font-mono);
  font-size: 11.5px;
  background: var(--bw-bg-2);
  padding: 0 4px;
  border-radius: 3px;
}
#import-modal .bw-modal-error, #export-modal .bw-modal-error {
  margin-top: 12px;
  color: #c84b34;
  font-size: 12px;
  min-height: 16px;
  font-family: var(--bw-font-mono);
  word-break: break-word;
}
#import-modal .bw-modal-actions, #export-modal .bw-modal-actions {
  display: flex; gap: 8px; justify-content: flex-end;
  margin-top: 18px;
}
#import-modal .bw-modal-actions button, #export-modal .bw-modal-actions button {
  padding: 8px 16px;
  border: 1px solid var(--bw-line);
  background: var(--bw-bg-2);
  border-radius: 7px;
  cursor: pointer;
  font: inherit;
  font-size: 12.5px;
  color: var(--bw-fg);
  transition: background var(--bw-dur-fast) var(--bw-ease);
}
#import-modal .bw-modal-actions button:hover:not(:disabled), #export-modal .bw-modal-actions button:hover:not(:disabled) { background: var(--bw-bg-3); }
#import-modal .bw-modal-actions button.primary, #export-modal .bw-modal-actions button.primary {
  background: var(--bw-accent, #2b6ef6);
  color: #fff;
  border-color: var(--bw-accent, #2b6ef6);
}
#import-modal .bw-modal-actions button.primary:hover:not(:disabled), #export-modal .bw-modal-actions button.primary:hover:not(:disabled) {
  background: var(--bw-accent-hover, #1f59d9);
}
#import-modal .bw-modal-actions button:disabled, #export-modal .bw-modal-actions button:disabled { opacity: 0.55; cursor: not-allowed; }
#import-modal .bw-modal-loading, #export-modal .bw-modal-loading {
  display: none;
  margin-top: 12px;
  padding: 10px 12px;
  background: var(--bw-bg-2);
  border-radius: 7px;
  font-size: 12px;
  color: var(--bw-fg-muted);
  font-family: var(--bw-font-mono);
}
#import-modal.loading .bw-modal-loading, #export-modal.loading .bw-modal-loading { display: block; }
`;
