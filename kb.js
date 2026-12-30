/* الكتابة من الجوال (الأساسي والعقارات):
   1) أزرار التطبيق العائمة (البيت و＋/－) تختفي والنافذة مفتوحة أو وقت الكتابة
   2) الآيفون ما يكبّر الشاشة لحاله عند الضغط على خانة (التكبير بالأصابع يبقى بغير وقت الكتابة)
   3) النافذة على قد المساحة الباقية فوق الكيبورد، وأزرار الحفظ والإلغاء ثابتة تحتها */
(function () {
  var R = document.documentElement, vv = window.visualViewport, base = 0, baseW = 0, back = 0;
  var st = document.createElement("style");
  st.textContent =
    "html.kb-type #ghBar,html:has(.ov) #ghBar,html:has(.ovk) #ghBar{display:none!important}" +
    ".ovk>.ac{padding-bottom:0!important}" +
    ".ovk>.ac>.ib2:last-child{position:sticky;bottom:0;z-index:4;margin:14px -14px 0!important;padding:9px 14px 12px;background:var(--card);border-top:1px solid var(--line)}" +
    ".ovk>.ac>.ib2:last-child button{min-height:44px;flex:1;font-size:15px}" +
    "@media(max-width:700px){" +
    "html body .ov>.md{max-height:calc(var(--vvh,100dvh) - 16px)}html body .ovk>.ac{max-height:calc(var(--vvh,100dvh) - 28px)!important}" +
    ".ovk input:not([type=checkbox]):not([type=radio]),.ovk select,.ovk textarea{font-size:16px}" +
    ".md>form:last-child>.mact:last-child{position:sticky;bottom:0;z-index:4;background:var(--card);padding:7px 0 10px}" +
    "html.kb-open .ov,html.kb-open .ovk{align-items:start!important;padding-top:calc(var(--vvt,0px) + 6px)!important}" +
    "html.kb-open body .ov>.md,html.kb-open body .ovk>.ac{max-height:calc(var(--vvh,100dvh) - 12px)!important}}";
  document.head.appendChild(st);

  function field(e) {
    return !!e && (e.tagName === "TEXTAREA" || (e.tagName === "INPUT" && !/^(checkbox|radio|file|button|submit|range|color|hidden)$/.test(e.type)));
  }
  /* الخانة اللي ينكتب فيها تبقى ظاهرة بين أعلى النافذة وأزرارها */
  function show() {
    var a = document.activeElement, m = field(a) && a.closest(".md,.ovk>.ac");
    if (!m) return;
    var f = m.querySelector(":scope>.mact:last-child,:scope>.dmact:last-child,:scope>.ib2:last-child,:scope>form:last-child>.mact:last-child");
    var r = a.getBoundingClientRect(), b = m.getBoundingClientRect(), end = f && !f.contains(a) ? f.getBoundingClientRect().top : b.bottom;
    var p = a.closest(".paddf"), low = p ? p.getBoundingClientRect().bottom : 0;   /* زر الإضافة اللي تحت الخانة يبان معها */
    if (low > end && low - r.top < end - b.top - 40) m.scrollTop += low - end + 4;
    else if (r.bottom > end - 8) m.scrollTop += r.bottom - end + 24;
    else if (r.top < b.top + 24) m.scrollTop -= b.top + 24 - r.top;
  }
  /* نكتب القيمة إذا تغيّرت فقط، عشان المراقب تحت ما يدور على نفسه */
  var last = {};
  function put(k, n) { var v = n.toFixed(1) + "px"; if (last[k] !== v) { last[k] = v; R.style.setProperty(k, v); } }
  function fit() {
    if (!vv || Math.abs(vv.scale - 1) > 0.02) return;
    if (vv.width !== baseW) { baseW = vv.width; base = 0; }
    base = Math.max(base, vv.height);
    var z = parseFloat(R.style.zoom) || 1, open = field(document.activeElement) && base - vv.height > 120, was = R.classList.contains("kb-open");
    put("--vvh", vv.height / z);
    put("--vvt", Math.max(0, vv.offsetTop) / z);
    if (open !== was) R.classList.toggle("kb-open", open);
    if (open && !was) setTimeout(show, 60);
  }
  if (vv) { vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); }
  new MutationObserver(fit).observe(R, { attributes: true, attributeFilter: ["style"] });
  fit();

  /* منع التكبير التلقائي في الآيفون وقت الكتابة فقط */
  var ios = window.CSS && CSS.supports && CSS.supports("-webkit-touch-callout", "none");
  var mv = document.querySelector("meta[name=viewport]"), V = mv && mv.content;
  function lock(on) { if (ios && mv) { var c = on ? V + ", maximum-scale=1" : V; if (mv.content !== c) mv.content = c; } }
  function done() { if (field(document.activeElement)) return; lock(false); R.classList.remove("kb-type"); fit(); }
  function later(ms) { clearTimeout(back); back = setTimeout(done, ms); }
  document.addEventListener("touchstart", function (e) {
    var t = e.target.closest && e.target.closest("input,textarea,select,label");
    if (t) { lock(true); later(1500); }
  }, { capture: true, passive: true });
  document.addEventListener("focusin", function (e) {
    if (!field(e.target)) return;
    clearTimeout(back); lock(true); R.classList.add("kb-type"); fit(); setTimeout(show, 350);
  });
  document.addEventListener("focusout", function () { later(300); });

  /* اختيار اسم من قائمة البحث يقفل القائمة فتصغر النافذة، وتصير الضغطة نفسها برّا النافذة فتقفلها.
     فالنافذة ما تتقفل إلا إذا بدأت الضغطة نفسها من برّاها، وضغطة الاختيار ما توصل لشي ثاني تحتها */
  var from = null, pick = 0;
  document.addEventListener("mousedown", function (e) {
    from = e.target; pick = from.closest && from.closest(".sxo") ? Date.now() : 0;
  }, true);
  document.addEventListener("click", function (e) {
    var t = e.target, out = t.matches && t.matches(".ov,.ovk") && from && from !== t;
    var after = pick && Date.now() - pick < 700 && !(t.closest && t.closest(".sxo"));
    /* زر النافذة لو تحرّك من تحت الإصبع (لأن خانة الكتابة رجعت لحجمها) تنحسب ضغطته بدل ما تضيع */
    var b = e.detail && from && from.closest && from.closest(".ov button,.ovk button"), lost = b && b.isConnected && t !== b && t.contains(b);
    if (e.detail && (out || after || lost)) { e.preventDefault(); e.stopImmediatePropagation(); }
    from = null; pick = 0;
    if (lost && !b.disabled) b.click();
  }, true);
})();
