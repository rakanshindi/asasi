// إشعارات الاستحقاقات:
// يشتغل فور أي حركة (من الموقع عن طريق برنامج قوقل) وكل 5 دقايق احتياط. كل إشعار مرة وحدة:
// 1) استحقاق جديد أو محول لمن عليه الاعتماد  2) معتمد ويحتاج إيصال تحويل للمدير الرئيسي  3) الرفض أو الإيصال الجاهز للموظف
// + تذكير واحد في اليوم الساعة 10 الصبح باللي ينتظر الاعتماد واللي يحتاج إيصال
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
const word = n => n === 1 ? "استحقاق واحد" : n === 2 ? "استحقاقين" : n <= 10 ? `${n} استحقاقات` : `${n} استحقاق`;
const OWNER = "rakanms.office@gmail.com";
let ownP = null;
const owner = () => ownP || (ownP = db.collection("users").where("email", "==", OWNER).limit(1).get().then(q => q.docs[0]));

const dues = db.collection("dues");

// نقرأ بس اللي تغيّر بعد آخر مرة. done = اللي انرسل (رقم الاستحقاق ← الحالة ووقتها)
const ref = db.collection("push_state").doc("dues"), snap = await ref.get();
// المسدد كامل من الرصيد ما يحتاج إيصال، والمسحوب من غسان 1 (gh) مدفوع من قبل
const left = d => { const f = d.get("fr") || []; return f.length ? Math.round(((+d.get("amount") || 0) - f.reduce((t, x) => t + (+x.a || 0), 0)) * 100) : 1; };
const noRc = d => d.get("status") === "ok" && !d.get("del") && !d.get("gh") && !d.get("rc") && left(d) > 0;
const mark = d => d.get("del") || d.get("gh") ? "" :
  d.get("status") === "pending" ? (d.get("appr") ? "p" + d.get("appr") + "|" + (d.get("resub") || 0) : "") :
  d.get("status") === "rej" ? "j" + (d.get("decAt") || 0) :
  d.get("status") === "ok" && d.get("rc") ? "c" + d.get("rc") : noRc(d) ? "n" + (d.get("decAt") || 0) : "";
if (!snap.exists) {
  // أول تشغيل: القديم ينتسجل بدون إشعار
  const cur = admin.firestore.Timestamp.now(), done = {};
  for (const q of [dues.where("status", "==", "rej"), dues.where("status", "==", "pending"), dues.where("status", "==", "ok")])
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
    const k = m[0], amt = `المبلغ: ${money(d.get("amount"))} ريال`, o = k === "n" ? await owner() : null;
    // اللي سوى الحركة بنفسه ما يحتاج إشعار عنها
    const self = k === "p" ? d.get("appr") === d.get("by") && !d.get("trBy") : k === "n" ? !o || d.get("decName") === o.get("name") :
      d.get("byName") && d.get("byName") === d.get(k === "j" ? "decName" : "rcBy");
    let bad = false;
    if (!self) {
      news++;
      const why = String(d.get("rejNote") || "").trim().slice(0, 200), who = String(d.get("byName") || "").trim();
      bad = k === "p" ? await pushTo(d.get("appr"), { title: "📥 استحقاق جديد ينتظر اعتمادك", body: amt + (who ? `\nمن: ${who}` : "") + "\nاضغط للمراجعة", tag: "due-new-" + d.id, n: "wait" }, { TTL: DAY / 1000 })
        : k === "n" ? await pushTo(o.id, { title: "💳 استحقاق معتمد يحتاج إيصال التحويل", body: amt + (d.get("decName") ? `\nاعتمده: ${d.get("decName")}` : "") + "\nاضغط لإرفاق الإيصال", tag: "due-norc-" + d.id, n: "norc" }, { TTL: DAY / 1000 })
        : await pushTo(d.get("by"), k === "j"
          ? { title: "❌ استحقاقك انرفض", body: amt + (why ? `\nالسبب: ${why}` : "") + "\nاضغط للتعديل وإعادة الرفع", tag: "due-rej-" + d.id, n: "rej" }
          : { title: "🧾 إيصال التحويل جاهز", body: amt + "\nاضغط لتحميل الإيصال وإرساله", tag: "due-rc-" + d.id, n: "rc" }, { TTL: DAY / 1000 });
    }
    if (bad && Date.now() - u.toMillis() < DAY) { retry = true; continue; }
    done[d.id] = m; dirty = true;
  }
  if (retry) max = cur;
  if (dirty || max.toMillis() !== cur.toMillis()) await ref.set({ cur: max, done });
  console.log("إشعارات جديدة:", news);
}

// التذكير اليومي: مرة وحدة بعد الساعة 10 الصبح بتوقيت السعودية، وما يرسل بعد 10 الليل
const ksa = new Date(Date.now() + 3 * 3600000), today = ksa.toISOString().slice(0, 10), hour = ksa.getUTCHours();
const dayRef = db.collection("push_state").doc("daily");
if (hour >= 10 && hour < 22 && (await dayRef.get()).get("day") !== today) {
  await dayRef.set({ day: today });
  const per = {};
  for (const d of (await dues.where("status", "==", "pending").get()).docs) if (!d.get("del") && d.get("appr")) per[d.get("appr")] = (per[d.get("appr")] || 0) + 1;
  for (const [uid, n] of Object.entries(per))
    await pushTo(uid, { title: "استحقاقات بانتظار اعتمادك", body: `عندك ${word(n)} بانتظار الاعتماد، اضغط للمراجعة`, tag: "due-wait", n: "wait" }, { TTL: 36000, topic: "due-wait" });
  const need = (await dues.where("status", "==", "ok").get()).docs.filter(noRc).length, o = need && await owner();
  if (o) await pushTo(o.id, { title: "💳 استحقاقات تحتاج إيصال التحويل", body: `عندك ${word(need)} بدون إيصال، اضغط لإرفاق الإيصال`, tag: "due-norc", n: "norc" }, { TTL: 36000, topic: "due-norc" });
  console.log("التذكير اليومي انرسل — تحتاج إيصال:", need);
}

if (process.env.TEST_ALL === "true") {
  const o = (await db.collection("users").where("role", "==", "admin").get()).docs.map(u => u.id);
  for (const uid of o) await pushTo(uid, { title: "🔔 لا تنسى فواتيرك", body: "إشعار تجريبي من أساسي", tag: "due-test", n: "wait" }, { TTL: 3600 });
  const all = await subs();
  console.log("كل الأجهزة المسجّلة:", all.length, "— أشخاص:", new Set(all.map(x => x.get("pid"))).size);
  console.log("تجربة: أجهزة المدراء:", (await subs()).filter(s => o.includes(s.get("pid"))).length);
}
console.log(`تم الإرسال: ${sent} — أجهزة محذوفة: ${removed} — فشل: ${failed}`);
