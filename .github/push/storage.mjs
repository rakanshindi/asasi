// مساحة التخزين: يحسب حجم كل سجلات Firestore (بيانات وصور وعقود) مرة في اليوم ويحفظ المجموع في backups/storage (للمدير فقط)
// قوقل تشترط بطاقة عشان تعطي رقمها، فنحسبه هنا بقاعدة الأحجام المنشورة + تقدير الفهارس. قراءة فقط، والسجل عام فما نكتب بيانات
import admin from "firebase-admin";

let sa;
try { sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || ""); } catch (e) {}
if (!sa || !sa.private_key) { console.log("المفتاح FIREBASE_SERVICE_ACCOUNT ناقص أو منسوخ غلط"); process.exit(1); }
if (sa.project_id !== "asasi-8e7ec") { console.log("هذا مفتاح موقع ثاني، المطلوب مفتاح asasi-8e7ec"); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

const str = s => Buffer.byteLength(s) + 1;
const nameSize = p => p.split("/").reduce((n, x) => n + str(x), 16);
let ix = 0; // حجم الفهارس
// حجم القيمة. pre = اسم المستند + اسم الحقل، لفهرس تصاعدي وتنازلي
function size(v, pre, name) {
  let n;
  if (v === null || v === undefined || typeof v === "boolean") n = 1;
  else if (typeof v === "string") n = str(v);
  else if (typeof v === "number") n = 8;
  else if (Buffer.isBuffer(v)) n = v.length;
  else if (v instanceof admin.firestore.Timestamp) n = 8;
  else if (v instanceof admin.firestore.DocumentReference) n = nameSize(v.path);
  else if (Array.isArray(v)) { // كل عنصر له فهرس واحد
    n = 0; for (const x of v) { const k = ix, z = size(x, pre, name); ix = k + pre + Math.min(z, 1500) + 32; n += z; }
  } else { n = 0; for (const [k, x] of Object.entries(v)) n += str(k) + size(x, pre + str(k), name); return n; }
  if (!Array.isArray(v)) ix += 2 * (pre + Math.min(n, 1500) + 32);
  return n;
}
let docs = 0, data = 0;
async function add(q) {
  for await (const d of q.stream()) {
    docs++;
    const nm = nameSize(d.ref.path); data += nm + 32;
    for (const [k, v] of Object.entries(d.data())) data += str(k) + size(v, nm + str(k), nm);
  }
}
for (const c of await db.listCollections()) await add(c);
for (const g of ["c", "parts"]) await add(db.collectionGroup(g)); // ملفات عقود المشاريع، وأجزاء النسخ الاحتياطية
if (!docs) { console.log("ما فيه سجلات"); process.exit(1); }
await db.collection("backups").doc("storage").set({ bytes: Math.round(data + ix), at: Date.now() });
const mb = n => (n / 1048576).toFixed(1);
console.log(`تم حفظ المساحة — قراءات: ${docs} — بيانات: ${mb(data)} ميجا — فهارس: ${mb(ix)} ميجا`);
