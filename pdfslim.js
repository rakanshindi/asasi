/* تخفيف ملفات العقود (PDF) قبل الرفع — مشترك بين أساسي والعقارات.
   يصغّر الصور الضخمة اللي داخل الملف بس (مثل شعار عقد إيجار)، والنص والصفحات ما تنلمس.
   لو صار أي خطأ، أو الملف موقّع رقمياً أو محمي، يرجع الملف الأصلي مثل ما هو. */
(() => {
  let libP = null;
  const lib = () => libP || (libP = new Promise((res, rej) => {
    if (window.PDFLib) return res(window.PDFLib);
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js";
    s.onload = () => window.PDFLib ? res(window.PDFLib) : rej(new Error("pdf-lib"));
    s.onerror = () => { libP = null; rej(new Error("pdf-lib")); };
    document.head.appendChild(s);
  }));
  const pipe = async (b, S) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(S)).arrayBuffer());
  const has = (u, t) => { // بحث عن كلمة داخل الملف الخام
    const c = [...t].map(x => x.charCodeAt(0));
    for (let i = u.indexOf(c[0]); i >= 0; i = u.indexOf(c[0], i + 1)) if (c.every((x, j) => u[i + j] === x)) return true;
    return false;
  };
  const TW = 1400;   // أقصى عرض تقريبي للشعارات
  const SIDE = 1800; // أقصى ضلع لصفحات المسح الضوئي

  async function slimBytes(u8) {
    if (has(u8, "/ByteRange") || has(u8, "/Encrypt")) return null;
    const { PDFDocument, PDFName, PDFRawStream, PDFNumber } = await lib();
    const N = x => PDFName.of(x), doc = await PDFDocument.load(u8, { updateMetadata: false }), cx = doc.context;
    const nm = (d, k) => String(d.get(N(k)) || "");
    const save = (ref, old, z, W, H, more) => {
      const nd = old.dict.clone(cx);
      nd.set(N("Width"), PDFNumber.of(W)); nd.set(N("Height"), PDFNumber.of(H)); nd.set(N("Length"), PDFNumber.of(z.length));
      if (more) more(nd);
      cx.assign(ref, PDFRawStream.of(nd, z));
    };
    let hit = 0;
    for (const [ref, o] of cx.enumerateIndirectObjects()) {
      if (!(o instanceof PDFRawStream)) continue;
      const d = o.dict;
      if (nm(d, "Subtype") !== "/Image" || nm(d, "BitsPerComponent") !== "8" || d.get(N("DecodeParms")) || d.get(N("Decode")) || d.get(N("Mask"))) continue;
      const w = +nm(d, "Width"), h = +nm(d, "Height"), sm = d.get(N("SMask")), fl = nm(d, "Filter");
      if (fl === "/FlateDecode") {
        if (w <= TW * 1.5 || nm(d, "ColorSpace") === "/DeviceGray") continue;
        const px = await pipe(o.contents, new DecompressionStream("deflate"));
        if (px.length !== w * h * 3) continue;
        let mo = null, ma = null;
        if (sm) {
          mo = cx.lookup(sm);
          if (!(mo instanceof PDFRawStream) || +nm(mo.dict, "Width") !== w || +nm(mo.dict, "Height") !== h || nm(mo.dict, "Filter") !== "/FlateDecode" || mo.dict.get(N("DecodeParms")) || mo.dict.get(N("Matte"))) continue;
          ma = await pipe(mo.contents, new DecompressionStream("deflate"));
          if (ma.length !== w * h) continue;
        }
        const f = Math.floor(w / TW), W = Math.floor(w / f), H = Math.floor(h / f);
        if (f < 2 || !H) continue;
        const R = new Uint8Array(W * H * 3), A = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          let r = 0, g = 0, b = 0, a = 0;
          for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) {
            const p = (y * f + j) * w + x * f + i, al = ma ? ma[p] : 255;
            r += px[p * 3] * al; g += px[p * 3 + 1] * al; b += px[p * 3 + 2] * al; a += al;
          }
          const q = y * W + x;
          if (a) { R[q * 3] = r / a; R[q * 3 + 1] = g / a; R[q * 3 + 2] = b / a; }
          A[q] = Math.round(a / (f * f));
        }
        const z = await pipe(R, new CompressionStream("deflate"));
        if (z.length >= o.contents.length) continue;
        save(ref, o, z, W, H);
        if (sm) save(sm, mo, await pipe(A, new CompressionStream("deflate")), W, H);
        hit++;
      } else if (fl === "/DCTDecode") { // صفحة مصوّرة بالسكانر أو الجوال
        if (o.contents.length < 150000) continue;
        const cs = d.lookup(N("ColorSpace")), s = String(cs || "");
        const icc = /^\[ ?\/ICCBased/.test(s) ? cx.lookup(cs.get(1)) : null;
        const n = icc ? +nm(icc.dict, "N") : s === "/DeviceRGB" ? 3 : s === "/DeviceGray" ? 1 : 0;
        if (n !== 3 && n !== 1) continue;
        const im = await createImageBitmap(new Blob([o.contents], { type: "image/jpeg" }), { imageOrientation: "none" }).catch(() => null);
        if (!im || im.width !== w || im.height !== h) continue;
        const k = Math.min(1, SIDE / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k), cv = document.createElement("canvas");
        cv.width = W; cv.height = H; const c = cv.getContext("2d"); c.imageSmoothingQuality = "high"; c.drawImage(im, 0, 0, W, H); im.close();
        const b = await new Promise(r => cv.toBlob(r, "image/jpeg", 0.55)); cv.width = cv.height = 0;
        if (!b || b.size > o.contents.length * 0.85) continue;
        save(ref, o, new Uint8Array(await b.arrayBuffer()), W, H, nd => nd.set(N("ColorSpace"), N("DeviceRGB")));
        hit++;
      }
    }
    if (!hit) return null;
    const out = await doc.save({ useObjectStreams: true });
    if (out.length > u8.length * 0.95) return null;
    const chk = await PDFDocument.load(out, { updateMetadata: false }); // نتأكد إنه يفتح وبنفس عدد الصفحات
    return chk.getPageCount() === doc.getPageCount() ? out : null;
  }
  window.slimPdfBytes = slimBytes;
  window.slimPdf = async file => {
    try {
      const out = await Promise.race([file.arrayBuffer().then(b => slimBytes(new Uint8Array(b))), new Promise(r => setTimeout(r, 30000, null))]);
      return out ? new File([out], file.name || "contract.pdf", { type: "application/pdf" }) : file;
    } catch (e) { console.warn("slimPdf", e); return file; }
  };
})();
