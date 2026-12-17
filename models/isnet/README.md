# כלי הסרת הרקע (IS-Net, general use)

המודל של "הסרת רקע" באתר. הוא נשמר כאן, באתר עצמו, כדי שלא יהיה תלוי באתרים אחרים.

- מקור: IS-Net (DIS) של Xuebin Qin ואחרים, https://github.com/xuebinqin/DIS , רישיון Apache-2.0.
- הקובץ `isnet-general-use.onnx` מהעותק של rembg, אחרי דחיסה ל-uint8 (onnxruntime `quantize_dynamic`, QUInt8). 44MB במקום 176MB, והתוצאה כמעט זהה.
- למה לא BiRefNet: בדפדפן בלי כרטיס גרפי מתאים (רוב הטלפונים) הוא נכשל תמיד בחוסר זיכרון (std::bad_alloc).
- קלט `input_image` 1x3x1024x1024, ערכים (פיקסל/255 - 0.5). פלט `output_image` 1x1x1024x1024, כבר בין 0 ל-1.
