/* ===== ميكسانات — app logic (vanilla JS, no build step) ===== */
(function () {
  'use strict';

  var CART_KEY = 'mixanat.cart.v1';
  var CUST_KEY = 'mixanat.customer.v1';

  var MENU = null;
  var INDEX = new Map();      // id -> { id, name, price, cat, catId }
  var CART = {};              // id -> qty
  var CUSTOMER = { name: '', phone: '', address: '', notes: '' };
  var MODE = 'delivery';
  var QUERY = '';
  var ACTIVE_CAT = 'all';
  var ERRS = {};

  /* ---------- helpers ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function readStore(key) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  }
  function writeStore(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function norm(text) {
    return String(text || '')
      .replace(/[\u0610-\u061A\u064B-\u0652\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function currency() {
    return (MENU && MENU.restaurant && MENU.restaurant.currency) || 'ج.م';
  }
  function money(n) {
    return Number(n).toLocaleString('en-US') + ' ' + currency();
  }
  function countLabel(n) {
    if (n === 1) return 'صنف واحد';
    if (n === 2) return 'صنفين';
    if (n <= 10) return n + ' أصناف';
    return n + ' صنف';
  }

  function settings() { return (MENU && MENU.settings) || {}; }
  function whatsappNumbers() {
    var list = settings().whatsapp;
    if (Array.isArray(list) && list.length) return list;
    return (MENU && MENU.restaurant && MENU.restaurant.phones || [])
      .map(function (p) { return String(p).replace(/^0/, '20'); });
  }
  function callNumbers() {
    return (MENU && MENU.restaurant && MENU.restaurant.phones) || [];
  }
  function mapHref() {
    var s = settings();
    if (s.mapUrl) return s.mapUrl;
    var q = s.mapQuery || (MENU && MENU.restaurant && MENU.restaurant.name) || '';
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
  }

  var toastTimer = null;
  function saveCustomer() {
    writeStore(CUST_KEY, { name: CUSTOMER.name, phone: CUSTOMER.phone, address: CUSTOMER.address, notes: CUSTOMER.notes, mode: MODE });
  }

  function toast(message) {
    var el = $('#toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2200);
  }

  /* ---------- data ---------- */
  function buildIndex(menu) {
    var map = new Map();
    (menu.categories || []).forEach(function (cat) {
      (cat.items || []).forEach(function (item, i) {
        var id = item.id || (cat.id + ':' + item.name);
        map.set(id, {
          id: id,
          name: item.name,
          price: Number(item.price) || 0,
          cat: cat.name,
          catId: cat.id,
          order: i
        });
      });
    });
    return map;
  }

  function reconcileCart() {
    Object.keys(CART).forEach(function (id) {
      var qty = Number(CART[id]);
      if (!INDEX.has(id) || !isFinite(qty) || qty <= 0) delete CART[id];
      else CART[id] = Math.min(Math.floor(qty), 99);
    });
  }

  function cartLines() {
    return Object.keys(CART).filter(function (id) { return INDEX.has(id) && CART[id] > 0; })
      .map(function (id) {
        var item = INDEX.get(id);
        return {
          id: id, qty: CART[id], name: item.name,
          price: item.price, total: item.price * CART[id]
        };
      });
  }
  function cartCount() {
    return cartLines().reduce(function (sum, line) { return sum + line.qty; }, 0);
  }
  function cartTotal() {
    return cartLines().reduce(function (sum, line) { return sum + line.total; }, 0);
  }

  /* ---------- home ---------- */
  function renderHome() {
    var s = settings();
    var phones = callNumbers();
    var hoursHtml = (Array.isArray(s.hours) && s.hours.length)
      ? s.hours.map(function (row) {
          return '<div class="q-value">' + esc(row.days || '') + ' — ' + esc(row.time || '') + '</div>';
        }).join('')
      : '<div class="q-value small">' + esc(s.hoursNote || 'للاستفسار عن المواعيد اتصل بينا') + '</div>';

    var phonesHtml = phones.map(function (p) {
      return '<a class="q-phone" href="tel:+20' + esc(String(p).replace(/^0/, '')) + '">' +
        '<span class="num">' + esc(p) + '</span><span class="go">اتصال</span></a>';
    }).join('');

    var addressText = s.address
      ? esc(s.address)
      : 'العنوان بيتأكد من المطعم — اتصل بينا نوصّفلك الفرع.';

    $('#quick').innerHTML =
      '<div class="q-card"><div class="q-label">مواعيد العمل</div>' + hoursHtml + '</div>' +
      '<div class="q-card"><div class="q-label">الحجز والطلب</div>' + phonesHtml + '</div>' +
      '<div class="q-card wide">' +
        '<div class="q-label">الفرع</div>' +
        '<div class="q-value small">' + addressText + '</div>' +
        '<a class="btn btn-outline" style="height:40px;font-size:13px;margin-top:10px;align-self:flex-start;padding:0 16px" href="' + esc(mapHref()) + '" target="_blank" rel="noopener">افتح الموقع على الخريطة</a>' +
      '</div>';

    $('#homeCats').innerHTML = (MENU.categories || []).map(function (cat) {
      return '<a class="cat" href="#menu" data-cat="' + esc(cat.id) + '">' +
        '<b>' + esc(cat.name) + '</b>' +
        '<span>' + countLabel(cat.items.length) + '</span></a>';
    }).join('');

    var first = phones[0] ? 'tel:+20' + String(phones[0]).replace(/^0/, '') : '#contact';
    $('#barCall').setAttribute('href', first);
  }

  /* ---------- menu ---------- */
  function qtyControl(id) {
    var qty = CART[id] || 0;
    if (!qty) {
      return '<button class="add-btn" type="button" data-add="' + esc(id) + '">' +
        '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>أضف</button>';
    }
    return '<div class="stepper">' +
      '<button type="button" data-dec="' + esc(id) + '" aria-label="قلل الكمية">−</button>' +
      '<span class="qty">' + qty + '</span>' +
      '<button type="button" data-inc="' + esc(id) + '" aria-label="زود الكمية">+</button>' +
      '</div>';
  }

  function itemsHtml(items) {
    return '<div class="items">' + items.map(function (item) {
      return '<div class="item">' +
        '<div class="item-main">' +
          '<div class="item-name">' + esc(item.name) + '</div>' +
          '<div class="item-price">' + money(item.price) + '</div>' +
        '</div>' +
        '<span class="slot" data-slot="' + esc(item.id) + '">' + qtyControl(item.id) + '</span>' +
      '</div>';
    }).join('') + '</div>';
  }

  function renderChips() {
    var chips = [{ id: 'all', name: 'الكل' }].concat(MENU.categories.map(function (c) {
      return { id: c.id, name: c.name };
    }));
    $('#chips').innerHTML = chips.map(function (c) {
      return '<button class="chip" type="button" data-chip="' + esc(c.id) + '" aria-pressed="' +
        (ACTIVE_CAT === c.id) + '">' + esc(c.name) + '</button>';
    }).join('');
  }

  function renderMenu() {
    var body = $('#menuBody');
    if (!MENU) return;
    var q = norm(QUERY);

    if (q) {
      var hits = Array.from(INDEX.values()).filter(function (item) {
        return norm(item.name).indexOf(q) !== -1 || norm(item.cat).indexOf(q) !== -1;
      });
      if (!hits.length) {
        body.innerHTML = '<div class="empty-search">مفيش صنف بالاسم ده.<br>جرّب كلمة تانية زي «كريب» أو «برجر» أو «نوتيلا».</div>';
        return;
      }
      body.innerHTML = '<div class="cat-head"><h3>نتايج البحث</h3>' +
        '<span class="count">' + countLabel(hits.length) + '</span></div>' + itemsHtml(hits);
      return;
    }

    var cats = MENU.categories.filter(function (c) {
      return ACTIVE_CAT === 'all' || c.id === ACTIVE_CAT;
    });

    body.innerHTML = cats.map(function (cat) {
      var items = cat.items.map(function (item, i) {
        var id = item.id || (cat.id + ':' + item.name);
        return { id: id, name: item.name, price: Number(item.price) || 0 };
      });
      return '<div class="cat-head">' +
        '<h3>' + esc(cat.name) + '</h3>' +
        (cat.en ? '<span class="en">' + esc(cat.en) + '</span>' : '') +
        '<span class="count">' + countLabel(items.length) + '</span>' +
        '</div>' + itemsHtml(items);
    }).join('');
  }

  function syncSlot(id) {
    var slot = document.querySelector('[data-slot="' + cssEscape(id) + '"]');
    if (slot) slot.innerHTML = qtyControl(id);
  }
  function cssEscape(value) {
    if (window.CSS && CSS.escape) return CSS.escape(value);
    return String(value).replace(/["\\]/g, '\\$&');
  }

  function syncCounts() {
    var count = cartCount();
    var total = cartTotal();
    $$('[data-cart-count]').forEach(function (el) {
      el.textContent = count;
      if (el.tagName === 'B' && el.classList.contains('badge')) el.hidden = count === 0;
    });
    $$('[data-cart-total]').forEach(function (el) { el.textContent = money(total); });
    var view = document.body.dataset.view;
    var showMini = count > 0 && (view === 'home' || view === 'menu');
    $('#miniCart').hidden = !showMini;
    document.body.classList.toggle('has-minicart', showMini);
  }

  /* ---------- cart ---------- */
  function renderCart() {
    var box = $('#cartBody');
    var lines = cartLines();

    if (!lines.length) {
      box.innerHTML =
        '<div class="cart-empty">' +
          '<div class="ce-icon"><svg viewBox="0 0 24 24"><path d="M6 7h12l-1.2 11a2 2 0 0 1-2 1.8H9.2a2 2 0 0 1-2-1.8z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg></div>' +
          '<h2>السلة فاضية</h2>' +
          '<p>اختار اللي يعجبك من المنيو.<br>السلة بتفضل محفوظة حتى لو قفلت الصفحة.</p>' +
          '<a class="btn btn-primary" href="#menu">افتح المنيو</a>' +
        '</div>';
      syncCounts();
      return;
    }

    var total = cartTotal();
    var phone = callNumbers()[0] || '';

    box.innerHTML =
      '<div class="card">' +
        '<h2>الطلب</h2>' +
        lines.map(function (line) {
          return '<div class="line">' +
            '<div class="line-main">' +
              '<div class="line-name">' + esc(line.name) + '</div>' +
              '<div class="line-unit">' + money(line.price) + ' للواحد</div>' +
            '</div>' +
            '<div class="stepper">' +
              '<button type="button" data-dec="' + esc(line.id) + '" aria-label="قلل">−</button>' +
              '<span class="qty">' + line.qty + '</span>' +
              '<button type="button" data-inc="' + esc(line.id) + '" aria-label="زود">+</button>' +
            '</div>' +
            '<div class="line-total">' + money(line.total) + '</div>' +
            '<button class="rm" type="button" data-rm="' + esc(line.id) + '" aria-label="امسح الصنف">×</button>' +
          '</div>';
        }).join('') +
      '</div>' +

      '<div class="card">' +
        '<h2>طريقة الاستلام</h2>' +
        '<div class="seg">' +
          '<button type="button" data-mode="delivery" aria-pressed="' + (MODE === 'delivery') + '">توصيل</button>' +
          '<button type="button" data-mode="pickup" aria-pressed="' + (MODE === 'pickup') + '">استلام من الفرع</button>' +
        '</div>' +
        '<div class="field' + (ERRS.name ? ' invalid' : '') + '">' +
          '<label for="c-name">الاسم</label>' +
          '<input id="c-name" type="text" value="' + esc(CUSTOMER.name) + '" placeholder="اسمك" autocomplete="name" data-field="name">' +
          '<div class="err">' + esc(ERRS.name || '') + '</div>' +
        '</div>' +
        '<div class="field' + (ERRS.phone ? ' invalid' : '') + '">' +
          '<label for="c-phone">رقم الموبايل</label>' +
          '<input id="c-phone" type="tel" inputmode="tel" value="' + esc(CUSTOMER.phone) + '" placeholder="01xxxxxxxxx" autocomplete="tel" data-field="phone">' +
          '<div class="err">' + esc(ERRS.phone || '') + '</div>' +
        '</div>' +
        (MODE === 'delivery'
          ? '<div class="field' + (ERRS.address ? ' invalid' : '') + '">' +
              '<label for="c-address">العنوان</label>' +
              '<textarea id="c-address" placeholder="الشارع، رقم العمارة، الدور، وأقرب علامة" data-field="address">' + esc(CUSTOMER.address) + '</textarea>' +
              '<div class="err">' + esc(ERRS.address || '') + '</div>' +
            '</div>'
          : '') +
        '<div class="field">' +
          '<label for="c-notes">ملاحظات <span class="opt">(اختياري)</span></label>' +
          '<input id="c-notes" type="text" value="' + esc(CUSTOMER.notes) + '" placeholder="مثلاً: من غير بصل، أو صوص زيادة" data-field="notes">' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<h2>الإجمالي</h2>' +
        '<div class="summary">' +
          '<div class="sum-row"><span>الأصناف (' + cartCount() + ')</span><span>' + money(total) + '</span></div>' +
          (MODE === 'delivery'
            ? '<div class="sum-row"><span>التوصيل</span><span>يتحدد مع المطعم</span></div>'
            : '<div class="sum-row"><span>الاستلام</span><span>من الفرع</span></div>') +
          '<div class="sum-row total"><span>الإجمالي</span><b>' + money(total) + '</b></div>' +
        '</div>' +
        '<button class="btn btn-primary btn-block" type="button" id="orderBtn">اطلب على واتساب</button>' +
        (phone ? '<a class="btn btn-outline btn-block" href="tel:+20' + esc(String(phone).replace(/^0/, '')) + '">اتصل بينا</a>' : '') +
        '<p class="note">مفيش دفع أونلاين في التطبيق. الطلب بيوصل للمطعم على واتساب، والمطعم يأكد معاك التفاصيل والسعر النهائي.</p>' +
        (MODE === 'delivery' ? '<p class="note warn">' + esc(settings().deliveryNote || '') + '</p>' : '') +
      '</div>';

    $$('[data-field]', box).forEach(function (input) {
      input.addEventListener('input', function () {
        CUSTOMER[input.dataset.field] = input.value;
        saveCustomer();
        var wrap = input.closest('.field');
        if (wrap && wrap.classList.contains('invalid')) {
          wrap.classList.remove('invalid');
          delete ERRS[input.dataset.field];
        }
      });
    });

    var orderBtn = $('#orderBtn', box);
    if (orderBtn) orderBtn.addEventListener('click', startOrder);

    syncCounts();
  }

  /* ---------- order ---------- */
  function normalizePhone(raw) {
    var digits = String(raw || '').replace(/[^\d+]/g, '').replace(/^\+/, '');
    digits = digits.replace(/^00/, '');
    if (/^20\d{10}$/.test(digits)) digits = '0' + digits.slice(2);
    if (/^1[0125]\d{8}$/.test(digits)) digits = '0' + digits;
    return /^01[0125]\d{8}$/.test(digits) ? digits : '';
  }

  function validate() {
    ERRS = {};
    if (CUSTOMER.name.trim().length < 2) ERRS.name = 'اكتب اسمك (حرفين على الأقل).';
    if (!normalizePhone(CUSTOMER.phone)) ERRS.phone = 'اكتب رقم موبايل مصري صحيح، 11 رقم يبدأ بـ 01.';
    if (MODE === 'delivery' && CUSTOMER.address.trim().length < 8) {
      ERRS.address = 'اكتب العنوان بالتفصيل: الشارع ورقم العمارة وعلامة قريبة.';
    }
    return Object.keys(ERRS).length === 0;
  }

  function orderMessage() {
    var lines = cartLines();
    var out = [];
    out.push('طلب جديد من تطبيق ميكسانات');
    out.push('');
    out.push('الاسم: ' + CUSTOMER.name.trim());
    out.push('الموبايل: ' + normalizePhone(CUSTOMER.phone));
    out.push('نوع الطلب: ' + (MODE === 'delivery' ? 'توصيل' : 'استلام من الفرع'));
    if (MODE === 'delivery') out.push('العنوان: ' + CUSTOMER.address.trim());
    if (CUSTOMER.notes.trim()) out.push('ملاحظات: ' + CUSTOMER.notes.trim());
    out.push('');
    out.push('الطلب:');
    lines.forEach(function (line) {
      out.push('• ' + line.qty + ' × ' + line.name + ' — ' + money(line.total));
    });
    out.push('');
    out.push('إجمالي الأصناف: ' + money(cartTotal()));
    if (MODE === 'delivery' && settings().deliveryNote) out.push('(' + settings().deliveryNote + ')');
    return out.join('\n');
  }

  function waLink(number, message) {
    return 'https://wa.me/' + number + '?text=' + encodeURIComponent(message);
  }

  function startOrder() {
    if (!cartLines().length) { toast('السلة فاضية.'); return; }
    if (!validate()) {
      renderCart();
      var first = ERRS.name ? 'name' : (ERRS.phone ? 'phone' : 'address');
      var field = document.querySelector('[data-field="' + first + '"]');
      if (field) field.focus();
      toast('كمّل البيانات الناقصة الأول.');
      return;
    }
    var message = orderMessage();
    var numbers = whatsappNumbers();
    $('#waMsg').textContent = message;
    $('#waOpen').setAttribute('href', waLink(numbers[0], message));
    var second = $('#waOpen2');
    if (numbers[1]) {
      second.hidden = false;
      second.setAttribute('href', waLink(numbers[1], message));
    } else {
      second.hidden = true;
    }
    openSheet();
  }

  function openSheet() {
    $('#sheet').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeSheet() {
    $('#sheet').hidden = true;
    document.body.style.overflow = '';
  }

  function copyMessage() {
    var text = $('#waMsg').textContent;
    var done = function () { toast('الرسالة اتنسخت.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
    function fallback() {
      try {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
        done();
      } catch (e) {
        toast('مش قادر أنسخ. حدد الرسالة وانسخها بإيدك.');
      }
    }
  }

  /* ---------- contact ---------- */
  function renderContact() {
    var s = settings();
    var rows = [];

    callNumbers().forEach(function (p) {
      rows.push('<a class="contact-row" href="tel:+20' + esc(String(p).replace(/^0/, '')) + '">' +
        '<span class="contact-ico"><svg viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.58 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.6a1 1 0 0 1-.25 1z"/></svg></span>' +
        '<span class="contact-txt"><b dir="ltr">' + esc(p) + '</b></span>' +
        '<span class="contact-go">اتصل</span></a>');
    });

    var numbers = whatsappNumbers();
    if (numbers[0]) {
      rows.push('<a class="contact-row" href="https://wa.me/' + esc(numbers[0]) + '" target="_blank" rel="noopener">' +
        '<span class="contact-ico"><svg viewBox="0 0 24 24"><path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5"/></svg></span>' +
        '<span class="contact-txt"><b>واتساب المطعم</b><span dir="ltr">+20 ' + esc(String(numbers[0]).slice(2)) + '</span></span>' +
        '<span class="contact-go">افتح</span></a>');
    }

    rows.push('<a class="contact-row" href="' + esc(mapHref()) + '" target="_blank" rel="noopener">' +
      '<span class="contact-ico"><svg viewBox="0 0 24 24"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg></span>' +
      '<span class="contact-txt"><b>الموقع على الخريطة</b><span>' + esc(s.address || 'افتح خرائط جوجل وشوف أقرب طريق') + '</span></span>' +
      '<span class="contact-go">افتح</span></a>');

    var hours = (Array.isArray(s.hours) && s.hours.length)
      ? s.hours.map(function (row) {
          return '<div class="sum-row"><span>' + esc(row.days || '') + '</span><span>' + esc(row.time || '') + '</span></div>';
        }).join('')
      : '<p class="note">' + esc(s.hoursNote || 'للاستفسار عن المواعيد اتصل بينا') + '</p>';

    $('#contactBody').innerHTML =
      '<div class="card"><h2>أرقام المطعم</h2>' + rows.join('') + '</div>' +
      '<div class="card"><h2>مواعيد العمل</h2>' + hours + '</div>' +
      '<div class="card"><h2>الدفع</h2>' +
        '<p class="note" style="margin-top:0">مفيش دفع أونلاين في التطبيق. بتختار أصنافك، والطلب بيتبعت على واتساب المطعم، والدفع والتأكيد بيتفقوا عليه مع المطعم نفسه.</p>' +
      '</div>';
  }

  /* ---------- routing ---------- */
  var VIEWS = ['home', 'menu', 'cart', 'contact'];
  function route() {
    var name = (location.hash || '#home').slice(1);
    if (VIEWS.indexOf(name) === -1) name = 'home';
    VIEWS.forEach(function (view) {
      var section = document.getElementById('view-' + view);
      if (section) section.hidden = view !== name;
    });
    $$('.tabs a').forEach(function (tab) {
      tab.classList.toggle('active', tab.dataset.tab === name);
    });
    document.body.dataset.view = name;
    if (name === 'cart') renderCart();
    if (name === 'menu' && MENU) renderMenu();
    if (name === 'contact' && MENU) renderContact();
    syncCounts();
    window.scrollTo(0, 0);
  }

  /* ---------- events ---------- */
  function bindGlobalEvents() {
    document.addEventListener('click', function (event) {
      var target = event.target.closest('[data-add],[data-inc],[data-dec],[data-rm],[data-mode],[data-chip],[data-cat],[data-close]');
      if (!target) return;

      if (target.hasAttribute('data-close')) { closeSheet(); return; }

      if (target.hasAttribute('data-cat')) {
        ACTIVE_CAT = target.getAttribute('data-cat');
        QUERY = '';
        var q = $('#q'); if (q) q.value = '';
        var chips = $('#chips'); if (chips) chips.style.display = '';
        if (MENU) { renderChips(); renderMenu(); }
        return;
      }

      if (target.hasAttribute('data-chip')) {
        ACTIVE_CAT = target.getAttribute('data-chip');
        renderChips();
        renderMenu();
        return;
      }

      if (target.hasAttribute('data-mode')) {
        MODE = target.getAttribute('data-mode');
        ERRS = {};
        saveCustomer();
        renderCart();
        return;
      }

      var id = target.getAttribute('data-add') || target.getAttribute('data-inc') ||
               target.getAttribute('data-dec') || target.getAttribute('data-rm');
      if (!id || !INDEX.has(id)) return;

      var qty = CART[id] || 0;
      if (target.hasAttribute('data-add')) qty = qty + 1;
      if (target.hasAttribute('data-inc')) qty = Math.min(qty + 1, 99);
      if (target.hasAttribute('data-dec')) qty = qty - 1;
      if (target.hasAttribute('data-rm')) qty = 0;

      if (qty <= 0) delete CART[id]; else CART[id] = qty;
      writeStore(CART_KEY, CART);

      if (document.body.dataset.view === 'cart') {
        renderCart();
      } else {
        syncSlot(id);
        syncCounts();
        if (target.hasAttribute('data-add')) toast('اتضاف: ' + INDEX.get(id).name);
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !$('#sheet').hidden) closeSheet();
    });

    window.addEventListener('hashchange', route);
  }

  function bindMenuEvents() {
    var input = $('#q');
    input.addEventListener('input', function () {
      QUERY = input.value;
      var chips = $('#chips');
      if (chips) chips.style.display = QUERY.trim() ? 'none' : '';
      renderMenu();
    });
  }

  /* ---------- host bar ----------
     بعض الاستضافات بتحط شريط ثابت أسفل الصفحة (زي شريط المعاينة).
     لو موجود، بنرفع التابات والسلة فوقه بدل ما يغطيهم. */
  function avoidHostBar() {
    var bar = null;
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (['tabs', 'miniCart', 'toast', 'sheet'].indexOf(el.id) !== -1 || el.classList.contains('tabs')) return;
      var cs = window.getComputedStyle(el);
      if (cs.position !== 'fixed') return;
      var r = el.getBoundingClientRect();
      if (r.width > 60 && r.height >= 18 && r.height <= 110 &&
          window.innerHeight - r.bottom < 70 && r.top > window.innerHeight * 0.55) {
        bar = r;
      }
    });
    var lift = bar ? Math.ceil(window.innerHeight - bar.top) + 8 : 0;
    document.documentElement.style.setProperty('--host-bar', lift + 'px');
  }

  /* ---------- boot ---------- */
  function showLoadError(message) {
    $('#menuBody').innerHTML = '<div class="load-error"><b>المنيو مش بيتحمّل.</b>' +
      esc(message) + '</div>';
    $('#homeCats').innerHTML = '';
    $('#quick').innerHTML = '';
  }

  function boot() {
    var storedCart = readStore(CART_KEY);
    if (storedCart && typeof storedCart === 'object') CART = storedCart;
    var storedCustomer = readStore(CUST_KEY);
    if (storedCustomer && typeof storedCustomer === 'object') {
      CUSTOMER.name = storedCustomer.name || '';
      CUSTOMER.phone = storedCustomer.phone || '';
      CUSTOMER.address = storedCustomer.address || '';
      CUSTOMER.notes = storedCustomer.notes || '';
      if (storedCustomer.mode === 'pickup' || storedCustomer.mode === 'delivery') MODE = storedCustomer.mode;
    }

    avoidHostBar();
    setTimeout(avoidHostBar, 900);
    setTimeout(avoidHostBar, 2200);
    window.addEventListener('resize', avoidHostBar);

    bindGlobalEvents();
    bindMenuEvents();
    $('#waCopy').addEventListener('click', copyMessage);
    route();

    fetch('menus.json', { cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .then(function (menu) {
        MENU = menu;
        INDEX = buildIndex(menu);
        reconcileCart();
        writeStore(CART_KEY, CART);
        renderHome();
        renderChips();
        renderMenu();
        renderContact();
        route();
      })
      .catch(function (error) {
        showLoadError('اتأكد إن ملف menus.json موجود جنب index.html، وإن التطبيق مفتوح من لينك (مش من الملف على الجهاز). التفاصيل: ' + error.message);
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
