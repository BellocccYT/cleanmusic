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
