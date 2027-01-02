// Small helpers shared by the pages' scripts.
export const $ = (id) => document.getElementById(id);

// Builds elements with text, never HTML, so story and player text cannot inject markup.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'colour') node.style.setProperty('--hero', value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...shown(children));
  return node;
}
// Lets callers write `condition && element`.
const shown = (children) => children.filter((c) => c !== null && c !== undefined && c !== false && c !== '');
export const fill = (id, ...children) => $(id).replaceChildren(...shown(children));

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

// Wi-Fi can lose a request without saying so. Giving up and asking again beats waiting forever.
export const ask = (url, options = {}) => fetch(url, { ...options, signal: AbortSignal.timeout(6000) });

export async function post(url, body = {}) {
  let res;
  try {
    res = await ask(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    return { ok: false, error: 'Could not reach the story computer. What you typed is safe, so try again.' };
  }
  const answer = await res.json().catch(() => ({}));
  return { ...answer, ok: res.ok };
}

// The buttons along the top, each showing its own part of the page.
export function tabs() {
  const buttons = document.querySelectorAll('nav button');
  for (const button of buttons) {
    button.addEventListener('click', () => {
      for (const b of buttons) {
        b.setAttribute('aria-pressed', String(b === button));
        $(`view-${b.dataset.view}`).hidden = b !== button;
      }
    });
  }
}
