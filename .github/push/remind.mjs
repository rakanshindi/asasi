// إشعارات الاستحقاقات:
// 1) تذكير لمن عليه الاعتماد لين يعتمد أو يرفض  2) مرة وحدة للموظف لما ينرفض استحقاقه  3) مرة وحدة للموظف لما يجهز إيصال التحويل
// السجل عام، فنكتب أعداد فقط بدون أسماء ولا مبالغ
import admin from "firebase-admin";
import webpush from "web-push";
import crypto from "node:crypto";
import fs from "node:fs";

const DAY = 86400000;
let sa;
try { sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || ""); } catch (e) {}
if (!sa || !sa.private_key) { console.log("المفتاح FIREBASE_SERVICE_ACCOUNT ناقص أو منسوخ غلط"); process.exit(1); }
if (sa.project_id !== "asasi-8e7ec") { console.log("هذا مفتاح موقع ثاني، المطلوب مفتاح asasi-8e7ec"); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(sa) });

// مفتاح الإشعارات مشتق من مفتاح Firebase، والجزء العام ينكتب في vapid-public.txt للموقع
const b64u = b => Buffer.from(b).toString("base64url");
const priv = crypto.createHash("sha256").update("asasi-vapid|" + sa.private_key).digest();
const ecdh = crypto.createECDH("prime256v1");
ecdh.setPrivateKey(priv);
const PUB = b64u(ecdh.getPublicKey()), pubFile = "vapid-public.txt";
if ((fs.existsSync(pubFile) ? fs.readFileSync(pubFile, "utf8").trim() : "") !== PUB) {
  fs.writeFileSync(pubFile, PUB + "\n");
  console.log("تم تجهيز مفتاح الإشعارات العام");
}
webpush.setVapidDetails("https://rakanshindi.github.io/asasi/", PUB, b64u(priv));
const db = admin.firestore();

// الأجهزة تنقرأ بس لو فيه شي ينرسل (توفير في القراءات)
let subsP = null, sent = 0, removed = 0, failed = 0;
const subs = () => subsP || (subsP = db.collection("push_subs").get().then(q => q.docs));
const act = {}, gone = new Set();
const active = async uid => {
  if (!(uid in act)) act[uid] = (await db.collection("users").doc(uid).get()).get("status") === "active";
  return act[uid];
};
// يرجّع true لو فشل مؤقت في كل الأجهزة (نعيد المرة الجاية)
async function pushTo(uid, msg, opts) {
  if (!uid || typeof uid !== "string") return false;
  const L = (await subs()).filter(s => s.get("pid") === uid && !gone.has(s.id));
  if (!L.length || !(await active(uid))) return false;
  let ok = 0, bad = 0;
  for (const s of L) {
    const d = s.data();
    if (!/^https:\/\//.test(d.endpoint || "") || !d.keys) continue;
    try {
      await webpush.sendNotification({ endpoint: d.endpoint, keys: d.keys }, JSON.stringify(msg), { urgency: "high", timeout: 15000, ...opts });
      ok++; sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) { await s.ref.delete(); gone.add(s.id); removed++; }
      else { bad++; failed++; console.log("فشل:", e.statusCode || e.code || "خطأ اتصال"); }
    }
  }
  return bad > 0 && !ok;
}

const money = a => (Number(a) || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const countText = n => n === 1 ? "عندك استحقاق واحد ينتظر اعتمادك" : n === 2 ? "عندك استحقاقين تنتظر اعتمادك" :
  n <= 10 ? `عندك ${n} استحقاقات تنتظر اعتمادك` : `عندك ${n} استحقاق تنتظر اعتمادك`;

const dues = db.collection("dues");

// 1) بانتظار الاعتماد
const pend = (await dues.where("status", "==", "pending").get()).docs.filter(d => !d.get("del"));
const per = {};
for (const d of pend) { const a = d.get("appr"); if (a) per[a] = (per[a] || 0) + 1; }
console.log("استحقاقات بانتظار الاعتماد:", pend.length);
for (const [uid, n] of Object.entries(per))
  await pushTo(uid, { title: "استحقاقات بانتظار اعتمادك", body: countText(n) + "، اضغط للمراجعة", tag: "due-wait", n: "wait" }, { TTL: 1800, topic: "due-wait" });

// 2 و 3) المرفوض والإيصال الجاهز: نقرأ بس اللي تغيّر بعد آخر مرة. done = اللي انرسل (رقم الاستحقاق ← وقت الرفض أو الإيصال)
const ref = db.collection("push_state").doc("dues"), snap = await ref.get();
const mark = d => d.get("del") || d.get("gh") ? "" : d.get("status") === "rej" ? "j" + (d.get("decAt") || 0) :
  d.get("status") === "ok" && d.get("rc") ? "c" + d.get("rc") : "";
if (!snap.exists) {
  // أول تشغيل: القديم ينتسجل بدون إشعار
  const cur = admin.firestore.Timestamp.now(), done = {};
  for (const q of [dues.where("status", "==", "rej"), dues.where("rc", ">", 0)])
    (await q.get()).forEach(d => { const m = mark(d); if (m) done[d.id] = m; });
  await ref.set({ cur, done });
  console.log("أول تشغيل: القديم بدون إشعار");
} else {
  const cur = snap.get("cur"), done = { ...(snap.get("done") || {}) };
  const from = admin.firestore.Timestamp.fromMillis(cur.toMillis() - 60000);
  const ch = (await dues.where("u", ">", from).get()).docs;
  let max = cur, news = 0, retry = false, dirty = false;
  for (const d of ch) {
    const u = d.get("u");
    if (u.toMillis() > max.toMillis()) max = u;
    const m = mark(d);
    if (!m || done[d.id] === m) continue;
    const rej = m[0] === "j", amt = `المبلغ: ${money(d.get("amount"))} ريال`;
    // اللي رفض أو أرفق الإيصال لاستحقاقه هو ما يحتاج إشعار
    const self = d.get("byName") && d.get("byName") === d.get(rej ? "decName" : "rcBy");
    let bad = false;
    if (!self) {
      news++;
      const why = String(d.get("rejNote") || "").trim().slice(0, 200);
      bad = await pushTo(d.get("by"), rej
        ? { title: "❌ استحقاقك انرفض", body: amt + (why ? `\nالسبب: ${why}` : "") + "\nاضغط للتعديل وإعادة الرفع", tag: "due-rej-" + d.id, n: "rej" }
        : { title: "🧾 إيصال التحويل جاهز", body: amt + "\nاضغط لتحميل الإيصال وإرساله", tag: "due-rc-" + d.id, n: "rc" }, { TTL: DAY / 1000 });
    }
    if (bad && Date.now() - u.toMillis() < DAY) { retry = true; continue; }
    done[d.id] = m; dirty = true;
  }
  if (retry) max = cur;
  if (dirty || max.toMillis() !== cur.toMillis()) await ref.set({ cur: max, done });
  console.log("رفض أو إيصال جديد:", news);
}

if (process.env.TEST_ALL === "true") {
  const o = (await db.collection("users").where("role", "==", "admin").get()).docs.map(u => u.id);
  for (const uid of o) await pushTo(uid, { title: "🔔 لا تنسى فواتيرك", body: "إشعار تجريبي من أساسي", tag: "due-test", n: "wait" }, { TTL: 3600 });
  const all = await subs();
  console.log("كل الأجهزة المسجّلة:", all.length, "— أشخاص:", new Set(all.map(x => x.get("pid"))).size,
    "— عليهم اعتماد وما لهم جهاز:", Object.keys(per).filter(u => !all.some(x => x.get("pid") === u)).length);
  console.log("تجربة: أجهزة المدراء:", (await subs()).filter(s => o.includes(s.get("pid"))).length);
}
console.log(`تم الإرسال: ${sent} — أجهزة محذوفة: ${removed} — فشل: ${failed}`);
