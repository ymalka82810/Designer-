// הגדרות התשלום. כל עוד endpoint ריק אין תשלום באתר: הסימן מופיע, וחלון ההסרה אומר שהאפשרות תיפתח בקרוב.
// endpoint: הכתובת של שרת התשלומים (server/pay-worker), למשל https://card-pay.example.workers.dev
// המחירים כאן הם רק לתצוגה. המחיר שנגבה נקבע בשרת (server/pay-worker/products.mjs), ובדיקה מוודאת שהם זהים.
window.PAY_CONFIG = {
  endpoint: '',
  prices: { design: 29, year: 89 }, // בשקלים
};
