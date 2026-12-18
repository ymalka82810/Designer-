// בדיקות אוטומטיות לאתר: פותחות אותו בדפדפן אמיתי (מחשב וטלפון) ובודקות שהוא עובד.
// הרצה: npm install, ואז npm test
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests',
  // כל בדיקה בנפרד (ולא קובץ שלם) נכנסת לחלוקה בין המכונות, כדי שכולן יסיימו בערך יחד
  fullyParallel: true,
  timeout: 30000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'off',
    ...(process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } } : {}),
  },
  projects: [
    { name: 'מחשב', use: { ...devices['Desktop Chrome'], viewport: { width: 1300, height: 900 } } },
    { name: 'טלפון', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'python3 -m http.server 4173 --bind 127.0.0.1',
    url: 'http://127.0.0.1:4173/index.html',
    reuseExistingServer: !process.env.CI,
  },
});
