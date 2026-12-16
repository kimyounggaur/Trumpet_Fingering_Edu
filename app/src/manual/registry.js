import a from './figs-a.js';
import b from './figs-b.js';
import c from './figs-c.js';
import d from './figs-d.js';
import e from './figs-e.js';
import f from './figs-f.js';

/** Every illustration: [id, width, height, title, caption, draw()]. */
export const FIGS = new Map([...a, ...b, ...c, ...d, ...e, ...f].map(fig => [fig[0], fig]));

/** One figure with its visible caption. Title and caption double as the image's accessible name. */
export const figureHTML = (id, label) => {
  const [, w, h, title, cap, draw] = FIGS.get(id);
  return `<figure class="mf" data-fig="${id}"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${title}. ${cap}">${draw()}</svg><figcaption><b>${label}</b> ${title} — ${cap}</figcaption></figure>`;
};
