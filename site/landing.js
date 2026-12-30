'use strict';

const LABELS = {
  de: { light: 'Zu hellem Farbschema wechseln', dark: 'Zu dunklem Farbschema wechseln' },
  en: { light: 'Switch to light colour scheme', dark: 'Switch to dark colour scheme' },
};
const lang = document.documentElement.lang === 'en' ? 'en' : 'de';

const toggle = document.querySelector('.theme-toggle');
if (toggle) {
  toggle.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    toggle.setAttribute('aria-pressed', String(next === 'light'));
    toggle.setAttribute('aria-label', next === 'dark' ? LABELS[lang].light : LABELS[lang].dark);
  });
}

const COPY = {
  de: { done: 'Kopiert', failed: 'Bitte markieren' },
  en: { done: 'Copied', failed: 'Please select it' },
};
for (const button of document.querySelectorAll('[data-copy]')) {
  const label = button.textContent;
  let timer = 0;
  button.setAttribute('aria-live', 'polite');
  button.addEventListener('click', async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(button.dataset.copy); } catch { ok = false; }
    button.textContent = ok ? COPY[lang].done : COPY[lang].failed;
    clearTimeout(timer);
    timer = setTimeout(() => { button.textContent = label; }, 2000);
  });
}
