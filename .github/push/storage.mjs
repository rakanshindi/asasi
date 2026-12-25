// مساحة التخزين: يقرأ من قوقل كم المساحة المستخدمة في Firestore ويحفظها في backups/storage (للمدير فقط)
// الموقع يقرأها لما يضغط المدير الأساسي «تحديث». السجل عام، فما نكتب أرقام
import admin from "firebase-admin";

let sa;
try { sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || ""); } catch (e) {}
if (!sa || !sa.private_key) { console.log("المفتاح FIREBASE_SERVICE_ACCOUNT ناقص أو منسوخ غلط"); process.exit(1); }
if (sa.project_id !== "asasi-8e7ec") { console.log("هذا مفتاح موقع ثاني، المطلوب مفتاح asasi-8e7ec"); process.exit(1); }
const cred = admin.credential.cert(sa);
admin.initializeApp({ credential: cred });

const now = Date.now();
const q = new URLSearchParams({
  filter: 'metric.type="firestore.googleapis.com/storage/data_and_index_storage_bytes" AND resource.type="firestore.googleapis.com/Database"',
  "interval.startTime": new Date(now - 48 * 3600e3).toISOString(),
  "interval.endTime": new Date(now).toISOString(),
  "aggregation.alignmentPeriod": "3600s",
  "aggregation.perSeriesAligner": "ALIGN_MEAN"
});
const { access_token } = await cred.getAccessToken();
const r = await fetch(`https://monitoring.googleapis.com/v3/projects/${sa.project_id}/timeSeries?${q}`, { headers: { Authorization: "Bearer " + access_token } });
const j = await r.json().catch(() => ({}));
if (r.status === 403) { console.log("::warning::المفتاح ما عنده صلاحية قراءة المساحة (Monitoring Viewer):", j.error && j.error.message); process.exit(0); }
if (!r.ok) { console.log("قوقل رفضت قراءة المساحة:", r.status, j.error && j.error.status, j.error && j.error.message); process.exit(1); }

// أحدث قراءة لكل قاعدة، ونجمعها
let bytes = 0, at = 0;
for (const s of j.timeSeries || []) {
  const p = (s.points || [])[0];
  if (!p) continue;
  bytes += Number(p.value.doubleValue ?? p.value.int64Value) || 0;
  at = Math.max(at, Date.parse(p.interval.endTime));
}
if (!(bytes > 0)) { console.log("ما فيه قراءة للمساحة من قوقل"); process.exit(1); }
await admin.firestore().collection("backups").doc("storage").set({ bytes: Math.round(bytes), at });
console.log("تم حفظ المساحة");
