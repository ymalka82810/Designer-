# שרת התשלומים

שרת קטן ב-Cloudflare Workers שפותח תשלום ב-Grow (משולם), מוודא שהוא שולם, ורושם ב-Firestore שהסימן של האתר הוסר.
האתר רק קורא את הרישום (`entitlements/{uid}`), ו-`firestore.rules` לא נותן לאף משתמש לכתוב אותו.

## הפעלה
1. מפרסמים את `firestore.rules` ב-Firebase Console > Firestore > Rules.
2. ב-Grow: פותחים חשבון ומקבלים `userId` ו-`pageCode` לסביבת הבדיקות (בהמשך גם לסביבה האמיתית).
3. ב-Firebase Console > Project settings > Service accounts: "Generate new private key". הקובץ סודי, לא מעלים אותו ל-GitHub.
4. מהתיקייה הזו:
   ```
   npx wrangler login
   npx wrangler secret put GROW_USER_ID
   npx wrangler secret put GROW_PAGE_CODE
   npx wrangler secret put HOOK_SECRET                 # מחרוזת אקראית ארוכה, אותיות ומספרים בלבד
   npx wrangler secret put FIREBASE_SERVICE_ACCOUNT < key.json
   npx wrangler deploy
   ```
5. את הכתובת שמתקבלת שמים ב-`endpoint` שב-`js/pay-config.js`, ומעדכנים את `?v=` ב-`index.html`. מהרגע הזה האתר מציע תשלום.
6. אחרי תשלום ניסיון מוצלח ואישור של Grow: מחליפים את `GROW_API` ב-`wrangler.toml` לכתובת האמיתית, מעדכנים את `GROW_USER_ID` ו-`GROW_PAGE_CODE`, ופורסים שוב.

## מחירים
`products.mjs` קובע כמה נגבה, ו-`js/pay-config.js` מה מוצג. בדיקה אוטומטית מוודאת שהם זהים.

## לתת למישהו כרטיס נקי בלי תשלום, או לבטל אחרי החזר
ב-Firestore, במסמך `entitlements/{uid}`: השדה `pass` הוא מספר (אלפיות שנייה) שקובע עד מתי המנוי בתוקף, ובשדה `designs` יש שורה לכל עיצוב ששולם. החזר כספי ב-Grow לא מוחק את הרישום לבד.
