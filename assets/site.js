/* Tiny runtime for the SPACE.WAW Build pages: renders the page template from component state,
   re-renders on state change, wires forms to the lead endpoint. Shared by the build step (prerender) and the browser. */
(function (root) {
  function get(o, p) { return p.trim().split('.').reduce(function (x, k) { return x == null ? x : x[k]; }, o); }
  function expand(html, scope, H) {
    var reFor = /<sc-for list="\{\{\s*([\w.]+)\s*\}\}" as="(\w+)"[^>]*>((?:(?!<sc-for)[\s\S])*?)<\/sc-for>/, m;
    while ((m = html.match(reFor))) {
      var list = get(scope, m[1]) || [];
      html = html.replace(m[0], function () { return list.map(function (it, i) { var s = Object.assign({}, scope); s[m[2]] = it; s.$index = i; return expand(m[3], s, H); }).join(''); });
    }
    var reIf = /<sc-if value="\{\{\s*([\w.]+)\s*\}\}"[^>]*>((?:(?!<sc-if)[\s\S])*?)<\/sc-if>/;
    while ((m = html.match(reIf))) { var keep = get(scope, m[1]) ? m[2] : ''; html = html.replace(m[0], function () { return keep; }); }
    html = html.replace(/\son([A-Z]\w*)="\{\{\s*([\w.$]+)\s*\}\}"/g, function (_, ev, p) {
      var fn = get(scope, p); if (typeof fn !== 'function') return '';
      H.push(fn); return ' data-on' + ev.toLowerCase() + '="' + (H.length - 1) + '"';
    });
    return html.replace(/\{\{\s*([\w.$]+)\s*\}\}/g, function (_, p) { var v = get(scope, p); return typeof v === 'function' || v == null ? '' : String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); });
  }
  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (o) { Object.assign(this.state, o); if (root.DC && root.DC.render) root.DC.render(); };
  root.DCLogic = DCLogic; root.DCExpand = expand;
  if (typeof document === 'undefined') return;

  var API = 'https://api.spacewaw.pl/api/v1/miniapp/build-lead/';
  var DC = root.DC = { H: [], c: null };
  DC.render = function () {
    var el = document.getElementById('root'), tpl = document.getElementById('tpl').textContent;
    var fields = [].slice.call(el.querySelectorAll('input,textarea')).map(function (f) { return f.type === 'file' ? null : f.value; });
    var active = document.activeElement, ai = [].indexOf.call(el.querySelectorAll('input,textarea,button,a'), active);
    var oldFiles = [].slice.call(el.querySelectorAll('input[type=file]')), label = el.querySelector('[data-files-label]'), labelText = label && label.textContent;
    DC.H = []; el.innerHTML = expand(tpl, Object.assign({}, DC.c.renderVals(), DC.extra || {}), DC.H);
    // keep chosen files: put the original file inputs back in place of the fresh ones
    [].slice.call(el.querySelectorAll('input[type=file]')).forEach(function (f, i) { if (oldFiles[i]) f.parentNode.replaceChild(oldFiles[i], f); });
    if (labelText && el.querySelector('[data-files-label]')) el.querySelector('[data-files-label]').textContent = labelText;
    [].slice.call(el.querySelectorAll('input,textarea')).forEach(function (f, i) { if (fields[i] != null && f.type !== 'file') f.value = fields[i]; });
    if (ai >= 0) { var again = el.querySelectorAll('input,textarea,button,a')[ai]; if (again) again.focus({ preventScroll: true }); }
  };
  function fire(kind, e) {
    var t = e.target.closest && e.target.closest('[data-on' + kind + ']'); if (!t) return;
    if ((kind === 'mouseenter' || kind === 'mouseleave') && e.relatedTarget && t.contains(e.relatedTarget)) return;
    var fn = DC.H[Number(t.getAttribute('data-on' + kind))]; if (fn) fn(e);
  }
  document.addEventListener('click', function (e) { fire('click', e); });
  document.addEventListener('mouseover', function (e) { fire('mouseenter', e); });
  document.addEventListener('mouseout', function (e) { fire('mouseleave', e); });

  // ---- leads ----
  function utm() {
    var o = {}; try { var q = new URLSearchParams(location.search); ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (k) { var v = q.get(k) || sessionStorage.getItem(k); if (v) { o[k] = v; sessionStorage.setItem(k, v); } }); } catch (e) {}
    return o;
  }
  utm();
  function field(scope, name) { var f = scope.querySelector('[name="' + name + '"]'); return f ? f.value.trim() : ''; }
  function message(scope, text, ok) {
    var m = scope.querySelector('[data-form-msg]'); if (!m) return;
    m.textContent = text || ''; m.style.display = text ? 'block' : 'none'; m.style.color = ok ? 'inherit' : '#e2707f';
  }
  DC.send = function (scope, data, files, done) {
    if (DC.sending) return;
    var phone = (data.phone || '').replace(/\D/g, ''), mailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email || '');
    if (phone.length < 9 && !(data.form === 'b2b' && mailOk)) { message(scope, data.form === 'b2b' ? 'Podaj telefon lub e-mail, żebyśmy mogli odpowiedzieć.' : 'Podaj numer telefonu, np. +48 500 100 200.'); var p = scope.querySelector('[name="phone"]'); if (p) p.focus(); return; }
    var fd = new FormData(); Object.assign(data, utm(), { page: location.pathname, lang: document.documentElement.lang || 'pl' });
    Object.keys(data).forEach(function (k) { if (data[k]) fd.append(k, data[k]); });
    var total = 0; [].slice.call(files || []).forEach(function (f) { total += f.size; fd.append('files', f); });
    if (total > 50 * 1024 * 1024) { message(scope, 'Pliki przekraczają 50 MB. Wyślij mniejsze lub link do dysku.'); return; }
    DC.sending = true; message(scope, 'Wysyłamy…', true);
    fetch(API, { method: 'POST', body: fd }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); })
      .then(function (r) {
        DC.sending = false;
        if (r.ok) { message(scope, '', true); done(); return; }
        var er = (r.j && r.j.errors) || {};
        message(scope, er.phone ? 'Sprawdź numer telefonu, np. +48 500 100 200.' : er.files ? 'Nie możemy przyjąć tych plików. Dozwolone: PDF, XLSX, DWG, ZIP, zdjęcia, razem do 50 MB.' : r.status === 429 ? 'Za dużo prób. Zadzwoń do nas: +48 883 013 590.' : 'Nie udało się wysłać. Spróbuj ponownie lub zadzwoń: +48 883 013 590.');
      }).catch(function () { DC.sending = false; message(scope, 'Brak połączenia. Spróbuj ponownie lub zadzwoń: +48 883 013 590.'); });
  };
  DC.field = field; DC.message = message;

  // ---- mobile menu (the design has only the button) ----
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.burger, [data-menu-close], #mmenu a'); if (!b) return;
    var open = document.getElementById('mmenu');
    if (open) { open.remove(); document.body.style.overflow = ''; if (!b.classList.contains('burger')) return; return; }
    if (!b.classList.contains('burger')) return;
    var links = [].slice.call(document.querySelectorAll('header nav a, header a[href]')).filter(function (a, i, all) { return a.textContent.trim() && !/SPACE\.WAW/.test(a.textContent) && !/^tel:/.test(a.getAttribute('href')) && all.findIndex(function (x) { return x.textContent.trim() === a.textContent.trim(); }) === i; });
    var m = document.createElement('div'); m.id = 'mmenu';
    m.innerHTML = '<button data-menu-close aria-label="Zamknij menu">✕</button><nav aria-label="Menu">' + links.map(function (a) { return '<a href="' + a.getAttribute('href') + '">' + a.textContent.trim() + '</a>'; }).join('') + '<a href="tel:+48883013590">+48 883 013 590</a></nav>';
    document.body.appendChild(m); document.body.style.overflow = 'hidden';
  });

  DC.start = function (Component, extra) { DC.c = new Component({}); DC.extra = extra; DC.render(); };
})(typeof window !== 'undefined' ? window : globalThis);

/* Form wiring and the instant estimate for the SPACE.WAW Build pages. */
(function () {
  if (typeof document === 'undefined') return;
  var DC = window.DC, fmt = function (n) { return String(Math.round(n / 1000) * 1000).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };
  // Labour-only price ranges, net, Warsaw 2026: flats per m2 of floor by finish level; bathrooms as a lump sum.
  window.DCEstimate = function (S) {
    var areas = { 'do 30 m²': [24, 30], '30-50 m²': [30, 50], '50-80 m²': [50, 80], '80-120 m²': [80, 120], 'ponad 120 m²': [120, 160] };
    var k = S.st === 'Kamienica' ? 1.3 : S.st === 'Do remontu' ? 1.2 : 1;
    if (S.type === 'Łazienka') return 'od ' + fmt(11000 * (k > 1 ? 1.1 : 1)) + ' do ' + fmt(27000 * (k > 1 ? 1.1 : 1)) + ' zł';
    if (S.type === 'Lokal / biuro') return 'wycena indywidualna';
    var a = areas[S.area] || [50, 80], small = a[1] <= 30 ? 1.12 : 1;
    var lo = a[0] * 1000 * k * small, hi = a[1] * 1500 * k * small;
    return (S.area === 'ponad 120 m²' ? 'od ' + fmt(lo) + ' zł' : fmt(lo) + ' - ' + fmt(hi) + ' zł');
  };
  DC.wycena = function (c) {
    var root = document.getElementById('root'), S = c.state;
    DC.send(root, { form: 'wycena', name: DC.field(root, 'name'), phone: DC.field(root, 'phone'), address: DC.field(root, 'address'), message: DC.field(root, 'message'), website: DC.field(root, 'website'),
      type: S.type, area: S.area, state: S.st, extras: (S.extras || []).join(', ') + (window.DCEstimate ? ' | orientacyjnie: ' + window.DCEstimate(S) : '') }, null, function () { c.setState({ step: 4 }); window.scrollTo(0, 0); });
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-submit]'); if (!b) return;
    var form = b.closest('form'), kind = b.getAttribute('data-submit'), c = DC.c;
    var done = function () { form.innerHTML = '<div style="padding:32px 0;font-size:20px;line-height:1.5">Dziękujemy. Odezwiemy się w ciągu 2 godzin w dni robocze.</div>'; form.scrollIntoView({ block: 'center' }); };
    if (kind === 'home') return DC.send(form, { form: 'wycena', name: DC.field(form, 'name'), phone: DC.field(form, 'phone'), address: DC.field(form, 'address'), website: DC.field(form, 'website'), type: c.state.type }, null, done);
    var f = form.querySelector('input[type=file]');
    DC.send(form, { form: 'b2b', company: DC.field(form, 'company'), nip: DC.field(form, 'nip'), name: DC.field(form, 'name'), phone: DC.field(form, 'phone'), email: DC.field(form, 'email'), project: DC.field(form, 'project'),
      volume: DC.field(form, 'volume'), start: DC.field(form, 'start'), website: DC.field(form, 'website'), works: (c.state.sel || []).join(', ') }, f ? f.files : null, done);
  });
  document.addEventListener('change', function (e) {
    if (e.target.type !== 'file') return;
    var l = document.querySelector('[data-files-label]'), n = e.target.files.length;
    if (l) l.textContent = n ? (n === 1 ? e.target.files[0].name : 'Wybrano plików: ' + n) : 'Przeciągnij przedmiar i rysunki';
  });
})();
