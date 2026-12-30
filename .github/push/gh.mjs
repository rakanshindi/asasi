// ينقل عقود العقارات من أساسي إلى إدارة الأملاك (قسم أملاك شركة غسان القابضة). باتجاه واحد فقط، وما يكتب شي في أساسي.
// كل العمائر المسجلة في العقارات تنتقل تلقائي. السجل عام فنكتب أعداد فقط بدون أسماء
import crypto from "node:crypto";
export const OWN = "gh", OWN_NAME = "شركة غسان القابضة";
const N = x => { const n = parseFloat(String(x ?? "").replace(/[٠-٩]/g, c => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[,،\s]/g, "")); return isFinite(n) ? n : 0; };
const dt = s => /^\d{4}-\d\d-\d\d$/.test(s || "") ? s : "", iso = d => d.toISOString().slice(0, 10), hash = x => crypto.createHash("sha1").update(JSON.stringify(x)).digest("hex");
const flatName = s => String(s || "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
// 05xxxxxxxx من أي كتابة: أرقام عربية، 966، فراغات. وإذا الخانة فيها أكثر من رقم ناخذ الأول
export function phone(s) {
  const t = String(s ?? "").replace(/[٠-٩]/g, c => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[\s\-()]/g, ""), m = t.match(/(?:\+|00)?966?0?(5\d{8})(?!\d)|(?<!\d)0?(5\d{8})(?!\d)/);
  return m ? "0" + (m[1] || m[2]) : "";
}
// نفس حساب نهاية العقد في صفحة العقارات
export function leaseEnd(a) {
  const mm = Math.trunc(N(a.yr)) * 12 + Math.trunc(N(a.mo)), dd = Math.trunc(N(a.dy)); if (!dt(a.s) || (!mm && !dd)) return "";
  const d = new Date(a.s + "T00:00:00Z"), day = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() + mm); const cp = mm && d.getUTCDate() !== day; if (cp) d.setUTCDate(0);
  d.setUTCDate(d.getUTCDate() + dd - (a.ic && !(cp && !dd) ? 1 : 0)); return iso(d);
}
// "شقة 101" تصير "101" لأن الموقع يكتب كلمة وحدة قبلها
const uno = s => String(s || "").replace(/^\s*(شقة|شقه|وحدة|وحده)\s*/, "").trim() || "بدون رقم";
// رقم حساب الكهرباء: على الشقة (u.ea) وعلى العمارة للخدمة (b.sea). الفاضي ما ينكتب
const ea = (k, v) => { const s = String(v ?? "").trim(); return s ? { [k]: s } : {}; };
// الإيجار اليومي: الاسم والجوال والمدة على العقار (props.dly)، والمبالغ والملاحظة مع مبالغ العقار (propfin.dly) لأن الموظف بدون صلاحية المبالغ ما يقراها.
// الرقم k من محتوى السجل نفسه، فالمبلغ ما يركب على شخص ثاني. الحوالات الواردة (_ext) ما تنتقل
const clip = s => String(s ?? "").trim().slice(0, 300);
export function daily(b) {
  const us = new Set((b.u || []).map(u => u.id)), who = [], amt = [], seen = {};
  for (const y of b.y || []) {
    if (!y || y._ext) continue;
    const i = y.ins || {}, m = N(i.m), st = i.st || "held", ded = st === "ded" ? Math.min(N(i.ded), m) : 0, h = hash([b.id, y]).slice(0, 12), k = h + (seen[h] = (seen[h] || 0) + 1);
    who.push({ k, u: us.has(y.uid) ? "g_" + y.uid : "", n: clip(y.tn), ph: phone(y.tp) || clip(y.tp), s: dt(y.d), e: leaseEnd({ s: y.d, mo: y.mo, dy: y.dy }), c: clip(y.k), ...(y.lk === false ? {} : { x: true }) });
    amt.push({ k, r: N(y.r), dp: N(y.dp), ex: N(y.e), ...(m ? { im: m, is: st, id: ded } : {}), ...(clip(y.t) ? { t: clip(y.t) } : {}) });
  }
  return who.length ? [{ dly: who }, { dly: amt }] : [{}, {}];
}
// يبني المستندات المطلوبة من بيانات العقارات. have: الأشخاص والعقود الموجودة في إدارة الأملاك
export function plan(src, ids, have) {
  const out = { props: {}, propfin: {}, units: {}, cons: {}, fin: {}, people: {} }, files = {}, own = [OWN], moved = [];
  const ppl = Object.fromEntries(Object.entries(have.people).filter(([, p]) => p.kind === "tenant").map(([id, p]) => [id, { ...p }])), byPh = {};
  for (const id of Object.keys(ppl).sort()) if (ppl[id].phone) byPh[ppl[id].phone] ??= id;
  const list = src.b.filter(b => ids.includes(b.id)), use = {};
  const rows = list.flatMap(b => (b.a || []).filter(a => String(a.tn || "").trim()).map(a => ({ b, a, ph: phone(a.tp), id: "g_" + a.id })));
  // الساري أول، عشان الجوال الجديد ينحسب من العقد الحالي
  rows.sort((x, y) => !!x.a.cl - !!y.a.cl);
  for (const r of rows) {
    const old = have.cons[r.id]?.t, op = old && ppl[old];
    if (r.ph && byPh[r.ph]) r.t = byPh[r.ph];
    else if (op && r.a.cl) r.t = old; // عقد مقفل: جواله القديم ما يغير حساب المستأجر
    else if (op && flatName(op.name) === flatName(r.a.tn) && r.ph && !rows.some(x => x !== r && !x.a.cl && have.cons[x.id]?.t === old && x.ph === op.phone)) {
      if (op.phone !== r.ph) { if (byPh[op.phone] === old) delete byPh[op.phone]; moved.push({ t: old, from: op.phone, to: r.ph }); op.phone = r.ph; } byPh[r.ph] = old; r.t = old;
    } else if (op && !r.ph && !op.phone) r.t = old;
    else { r.t = r.ph ? "gt_" + r.ph : "gt_x" + r.a.id; if (ppl[r.t] && ppl[r.t].phone !== r.ph) r.t = "gt_y" + r.a.id; ppl[r.t] = { name: String(r.a.tn).trim(), phone: r.ph, kind: "tenant", ps: [] }; if (r.ph) byPh[r.ph] = r.t; }
    (use[r.t] ??= new Set).add("g_" + r.b.id);
  }
  const taken = new Set();
  for (const b of list) {
    const p = "g_" + b.id, [dw, da] = daily(b); out.props[p] = { name: b.n || "بدون اسم", city: "", own, sh: { [OWN]: 100 }, on: { [OWN]: OWN_NAME }, ts: 0, ...dw }; out.propfin[p] = { fee: 0, own, ...ea("sea", b.sea), ...da };
    for (const u of b.u || []) out.units["g_" + u.id] = { p, no: uno(u.n), own, ...ea("ea", u.ea) };
  }
  for (const { b, a, ph, id, t } of rows) {
    const p = "g_" + b.id, name = ppl[t].name, un = (b.u || []).find(u => u.id === a.uid); let u = un ? "g_" + un.id : "g_x" + a.id; const no = uno(un?.n || a.un || a.n);
    // شقة عليها عقدين ساريين: كل عقد يبان لحاله
    if (!a.cl && taken.has(u)) u = "g_x" + a.id; if (!a.cl) taken.add(u); if (!out.units[u]) out.units[u] = { p, no, own, ...(a.cl ? {} : ea("ea", un?.ea)) };
    const base = { u, p, own, t }, h = hash([a.cf, a.id, a]), pays = (a.p || []).filter(x => N(x.m)).map(x => { const d = dt(x.d) || "—"; return { d, a: N(x.m), ...(x.ok ? { paid: true, pd: d } : {}) }; });
    if (N(a.dp)) pays.unshift({ d: dt(a.s) || "—", a: N(a.dp), paid: true, pd: dt(a.s) || "—", dp: true });
    out.cons[id] = { ...base, tn: String(a.tn).trim(), un: no, pn: b.n || "", s: dt(a.s) || "—", e: leaseEnd(a) || "—", ...(a.cl ? { end: "انتهى" } : {}), cur: !a.cl, ...(a.cl ? {} : ea("ea", un?.ea)), docs: have.cons[id]?.docs || [] };
    out.fin[id] = { ...base, rent: N(a.r), n: N(a.np), pays, ...(String(a.tid || "").trim() ? { tid: String(a.tid).trim() } : {}) };
    files[id] = { key: "a_" + a.id, name: a.cf || "", h };
  }
  for (const t in use) { const p = ppl[t]; out.people[t] = { ...(p.by ? { by: p.by } : {}), name: p.name, phone: p.phone || "", kind: "tenant", ps: [...new Set([...(p.ps || []).filter(x => !x.startsWith("g_")), ...use[t]])].sort() }; }
  out.people[OWN] = { name: OWN_NAME, phone: "", kind: "owner", ps: list.map(b => "g_" + b.id).sort() };
  return { out, files, moved };
}
const stable = v => Array.isArray(v) ? "[" + v.map(stable) + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map(k => k + ":" + stable(v[k])) + "}" : JSON.stringify(v);
const all = async q => Object.fromEntries((await q.get()).docs.map(d => [d.id, d.data()]));

export async function sync(src, dst, log = console.log) {
  const live = (await src.doc("akar/live").get()).data(); if (!live?.json) return log("العقارات: ما فيه بيانات");
  const D = JSON.parse(live.json); if (!Array.isArray(D.b) || !D.b.length) return log("العقارات: البيانات فاضية، ما تغير شي");
  const cfg = (await dst.doc("sync/cfg").get()).data() || {}, st = (await dst.doc("sync/state").get()).data() || {}, ids = D.b.map(b => b.id);
  const key = hash([live.json, ids, 5]); if (st.key === key) return log("العقارات: ما فيه جديد");
  const [cons, people] = await Promise.all([all(dst.collection("cons").where("own", "array-contains", OWN)), all(dst.collection("people"))]);
  const { out, files, moved } = plan(D, ids, { cons, people }), names = D.b.map(b => ({ id: b.id, n: b.n || "بدون اسم" }));
  const now = { cons, people }; for (const c of ["props", "propfin", "units", "fin"]) now[c] = await all(dst.collection(c).where("own", "array-contains", OWN));
  const gone = Object.keys(cons).filter(id => !out.cons[id]);
  // حماية: اختفاء عقود كثيرة مرة وحدة غالبا خطأ، فنوقف لين يتأكد المدير
  if (gone.length > 5 && gone.length > Object.keys(cons).length * .3 && cfg.force !== key) { await dst.doc("sync/state").set({ names, stop: { n: gone.length, key }, at: Date.now() }, { merge: true }); return log("العقارات: توقف النقل، عقود كثيرة اختفت:", gone.length); }
  // ملفات العقود: ننقلها فقط إذا تغير سجل المستأجر
  const fh = { ...(st.fh || {}) }; let nf = 0;
  for (const id in files) {
    const f = files[id], old = cons[id]?.docs || []; if (!f.name) { if (old.length) await drop(dst, old); out.cons[id].docs = []; delete fh[id]; continue; } if (fh[id] === f.h) continue;
    const snap = await src.collection("afiles").where("key", "==", f.key).get(), G = {}; for (const d of snap.docs) { const x = d.id.slice(f.key.length + 1).split("_"), v = x.length > 1 ? x[0] : "0"; (G[v] ??= []).push(d.data()); }
    const v = Object.keys(G).filter(v => G[v].length >= G[v][0].n).sort().pop(); if (v === undefined) continue; // لسا ما اكتمل رفعه، نجرب المرة الجاية
    const fid = `${id}_${v}`; fh[id] = f.h; if (old[0]?.fid === fid) continue;
    const data = "data:application/pdf;base64," + G[v].sort((a, b) => a.k - b.k).map(x => x.data).join(""), k = Math.ceil(data.length / 7e5);
    for (let i = 0; i < k; i++) await dst.doc(`blobs/${fid}_${i}`).set({ c: "cons", pid: id, by: "sync", d: data.slice(i * 7e5, (i + 1) * 7e5) });
    out.cons[id].docs = [{ id: fid, fid, name: f.name, k, pdf: true }]; if (old.length) await drop(dst, old); nf++;
  }
  const ops = [];
  for (const c in out) for (const id in out[c]) if (!now[c][id] || stable(now[c][id]) !== stable(out[c][id])) ops.push([c, id, out[c][id]]);
  for (const c of ["props", "propfin", "units", "cons", "fin"]) for (const id in now[c]) if (id.startsWith("g_") && !out[c][id]) { ops.push([c, id, null]); if (c === "cons") { await drop(dst, now[c][id].docs || []); delete fh[id]; } }
  for (const id in people) if (people[id].kind === "tenant" && !out.people[id] && (people[id].ps || []).some(x => x.startsWith("g_"))) ops.push(["people", id, { ...people[id], ps: people[id].ps.filter(x => !x.startsWith("g_")) }]);
  // تغير الجوال: ينتقل الدخول للرقم الجديد بنفس الرقم السري
  let busy = 0, back = 0;
  // كل دخول له صاحب (users.e). ما ننقل رقم إلا إذا كان لنفس المستأجر
  const users = await all(dst.collection("users")), refOf = Object.fromEntries(Object.values(users).map(u => [u.e, u.ref]));
  // رقم مستأجر مربوط بحساب شخص ثاني: يرجع لجوال صاحبه المسجل إذا كان بدون دخول
  for (const t in out.people) {
    const h = out.people[t].phone; if (!h || out.people[t].kind !== "tenant") continue; const l = await dst.doc("logins/" + h).get(), ref = l.exists && refOf[l.data().e]; if (!ref || ref === t) continue;
    const real = (people[ref] || (await dst.doc("staff/" + ref).get()).data())?.phone; if (!real || real === h || (await dst.doc("logins/" + real).get()).exists) { busy++; continue; }
    ops.push(["logins", real, l.data()], ["logins", h, null]); back++;
  }
  for (const m of moved) {
    const [a, b] = await Promise.all([dst.doc("logins/" + (m.from || "-")).get(), dst.doc("logins/" + m.to).get()]); if (!a.exists || refOf[a.data().e] !== m.t) continue; if (b.exists) { busy++; continue; }
    ops.push(["logins", m.to, a.data()], ["logins", m.from, null]);
  }
  for (let i = 0; i < ops.length; i += 400) { const w = dst.batch(); for (const [c, id, d] of ops.slice(i, i + 400)) d ? w.set(dst.doc(`${c}/${id}`), d) : w.delete(dst.doc(`${c}/${id}`)); await w.commit(); }
  await dst.doc("sync/state").set({ key, names, fh, at: Date.now(), on: ids });
  log(`العقارات: تحديثات ${ops.length}، ملفات ${nf}، عقود ${Object.keys(out.cons).length}${busy ? `، جوال مستخدم ${busy}` : ""}${back ? `، دخول رجع لصاحبه ${back}` : ""}`);
}
async function drop(db, docs) { for (const f of docs) for (let i = 0; i < f.k; i++) await db.doc(`blobs/${f.fid}_${i}`).delete(); }

if (process.argv[1]?.endsWith("gh.mjs")) {
  const { default: admin } = await import("firebase-admin"), key = (n, p) => { let s; try { s = JSON.parse(process.env[n] || ""); } catch {} if (s?.project_id !== p) { console.log(`المفتاح ${n} ناقص أو لموقع ثاني، نقل العقارات متوقف`); process.exit(0); } return s; };
  const app = (n, p) => admin.initializeApp({ credential: admin.credential.cert(key(n, p)) }, p).firestore();
  await sync(app("FIREBASE_SERVICE_ACCOUNT", "asasi-8e7ec"), app("AMLAK_SERVICE_ACCOUNT", "amlak-f4261"));
}
