// בדיקות על הקבצים עצמם, בלי דפדפן
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
// כל קבצי הקוד של האתר (בתיקייה js)
const appCode = () => fs.readdirSync(path.join(__dirname, '..', 'js')).filter(f => f.endsWith('.js')).map(f => read('js/' + f)).join('\n');

test('כל אלמנט שהקוד מחפש לפי id קיים בדף', () => {
  const html = read('index.html');
  const ids = [...appCode().matchAll(/getElementById\('([\w-]+)'\)/g)].map(m => m[1]);
  const missing = [...new Set(ids)].filter(id => !html.includes(`id="${id}"`));
  expect(missing, 'חסרים בדף: ' + missing.join(', ')).toEqual([]);
});

test('לכל הקבצים בדף יש אותה גרסה (?v=)', () => {
  const versions = [...read('index.html').matchAll(/\?v=(\d+)/g)].map(m => m[1]);
  expect(versions.length).toBeGreaterThan(4);
  expect(new Set(versions).size, 'גרסאות שונות: ' + [...new Set(versions)].join(', ')).toBe(1);
});

test('כל קובץ שהדף טוען קיים', () => {
  const html = read('index.html');
  const files = [...html.matchAll(/(?:src|href)="([^"#:]+?)(?:\?[^"]*)?"/g)].map(m => m[1]).filter(f => !f.startsWith('http'));
  const missing = files.filter(f => !fs.existsSync(path.join(__dirname, '..', f)));
  expect(missing).toEqual([]);
});

test('קבצי הגופנים ב-fonts.js קיימים', () => {
  const src = read('fonts.js').replace(/\/\/.*$/gm, ''); // בלי הערות (דוגמאות)
  const files = [...src.matchAll(/['"](fonts\/[^'"]+)['"]/g)].map(m => m[1]);
  const missing = files.filter(f => !fs.existsSync(path.join(__dirname, '..', f)));
  expect(missing).toEqual([]);
});
