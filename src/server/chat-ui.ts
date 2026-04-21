// Browser-side chat drawer. Toggle with `T` key or the coral bubble at
// top-right. Sends messages to /api/chat and streams SSE back. Disabled inside
// iframes (overview embed).
//
// Visual styling draws from /__boardwright/ui-tokens.css — all colors,
// spacing, and fonts are token-referenced so the drawer reads as part of the
// same dark design system as the overview and design modal.

import { CHAT_ATTACHMENTS_SCRIPT } from './chat-ui/attachments.js';
import { CHAT_MENTIONS_DROP_SCRIPT } from './chat-ui/mentions-drop.js';
import { CHAT_SELECTION_SCRIPT } from './chat-ui/selection.js';
import { CHAT_SHELL_SCRIPT } from './chat-ui/shell.js';
import { CHAT_STREAM_SCRIPT } from './chat-ui/stream.js';
import { CHAT_SUBMIT_RESTORE_SCRIPT } from './chat-ui/submit-restore.js';

export const CHAT_UI_SCRIPT = [
  CHAT_SHELL_SCRIPT,
  CHAT_ATTACHMENTS_SCRIPT,
  CHAT_MENTIONS_DROP_SCRIPT,
  CHAT_SELECTION_SCRIPT,
  CHAT_STREAM_SCRIPT,
  CHAT_SUBMIT_RESTORE_SCRIPT,
].join('\n');
