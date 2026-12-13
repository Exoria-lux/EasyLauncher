'use strict';
const params = new URLSearchParams(location.search);
const theme = params.get('theme');
if (theme && theme !== 'light') document.documentElement.dataset.theme = theme;
document.documentElement.dataset.scheme = params.get('scheme') === 'dark' ? 'dark' : 'light';
// Themes other than light/dark carry their colours (from the main process's themes.js) as variables.
for (const [name, value] of Object.entries(JSON.parse(params.get('colors') || 'null') || {})) {
  if (/^#[0-9a-f]{6}$/i.test(value)) document.documentElement.style.setProperty('--' + name, value);
}
for (const text of JSON.parse(params.get('text'))) {
  const paragraph = document.createElement('p');
  paragraph.textContent = text;
  document.getElementById('noticeText').appendChild(paragraph);
}
document.getElementById('exit').onclick = () => window.close();
document.getElementById('accept').onclick = () => window.usageNotice.accept(document.getElementById('remember').checked);
