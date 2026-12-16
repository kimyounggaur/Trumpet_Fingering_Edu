import a from './ch-a.js';
import b from './ch-b.js';
import c from './ch-c.js';
import d from './ch-d.js';

/**
 * Manual text. A chapter is { id, n (chapter number or appendix letter), t (title), s (one-line summary), b (blocks) }.
 * Blocks: ['p', html] ['h', text] ['ul'|'ol', [html…]] ['fig', id] ['tip'|'warn'|'try'|'teach', html]
 *         ['go', label, selector] ['table', head[], rows[][], caption]. Inline: <b> <kbd> <code> and {ch:id|label} links.
 * The chapter text lives in ch-a … ch-d; tables are computed from the app data in tables.js.
 */
export const CHAPTERS = [...a, ...b, ...c, ...d];
