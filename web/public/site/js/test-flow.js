// Small Hours - Interactive 3-step guide for joining the Smallhours TV closed beta on Google Play.
// Plain browser script with helpers exposed on window.SHTestFlow for unit testing.
(function () {
  var STORAGE_KEY = 'sh_beta_steps';
  var PENDING_KEY = 'sh_beta_pending';

  function t(text, values) {
    var texts = window.SH_TEST_TEXTS || {};
    var out = Object.prototype.hasOwnProperty.call(texts, text) ? texts[text] : text;
    if (!values) return out;
    return out.replace(/\{(\w+)\}/g, function (_, key) {
      return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : _;
    });
  }

  function isInAppBrowser(ua, search) {
    var agent = ua !== undefined ? ua : (typeof navigator !== 'undefined' ? navigator.userAgent : '');
    var query = search !== undefined ? search : (typeof window !== 'undefined' && window.location ? window.location.search : '');
    if (/(?:[?&])inapp=1(?:&|$)/.test(query || '')) return true;
    return /FBAN|FBAV|FB_IAB|Messenger|Instagram|Line\/|Snapchat|LinkedInApp|Musical_ly|BytedanceWebview|Twitter/i.test(agent || '');
  }

  function isAndroid(ua) {
    var agent = ua !== undefined ? ua : (typeof navigator !== 'undefined' ? navigator.userAgent : '');
    return /\bAndroid\b/i.test(agent || '') && !/\b(?:Android TV|GoogleTV|AFT[A-Z0-9]+|BRAVIA|SHIELD)\b/i.test(agent || '');
  }

  function cleanShareUrl(href) {
    var raw = href !== undefined ? href : (typeof window !== 'undefined' && window.location ? window.location.href : '');
    try {
      var parsed = new URL(raw);
      parsed.searchParams.delete('inapp');
      return parsed.toString();
    } catch (e) {
      return raw;
    }
  }

  async function copyText(text) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      // Fall through to execCommand fallback for restricted in-app browsers.
    }
    try {
      if (typeof document === 'undefined' || !document.body || !document.createElement) return false;
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-9999px';
      area.style.left = '-9999px';
      document.body.appendChild(area);
      area.select();
      if (typeof area.setSelectionRange === 'function') area.setSelectionRange(0, text.length);
      var ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
      document.body.removeChild(area);
      return Boolean(ok);
    } catch (e) {
      return false;
    }
  }

  function loadSteps() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { step1: false, step2: false };
      var parsed = JSON.parse(raw);
      return {
        step1: Boolean(parsed && parsed.step1),
        step2: Boolean(parsed && parsed.step2),
      };
    } catch (e) {
      return { step1: false, step2: false };
    }
  }

  function saveSteps(steps) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        step1: Boolean(steps && steps.step1),
        step2: Boolean(steps && steps.step2),
      }));
    } catch (e) {
      // Storage blocked: keep working in memory.
    }
  }

  function loadPending() {
    try {
      var val = sessionStorage.getItem(PENDING_KEY);
      return val === '1' || val === '2' ? Number(val) : null;
    } catch (e) {
      return null;
    }
  }

  function savePending(step) {
    try {
      if (step === 1 || step === 2) sessionStorage.setItem(PENDING_KEY, String(step));
      else sessionStorage.removeItem(PENDING_KEY);
    } catch (e) {
      // Storage blocked: in-memory value still works.
    }
  }

  function activeStep(steps) {
    if (!steps || !steps.step1) return 1;
    if (!steps.step2) return 2;
    return 3;
  }

  function prefersReducedMotion() {
    try {
      return typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return false;
    }
  }

  function setClass(el, name, on) {
    if (!el || !el.classList) return;
    if (on) el.classList.add(name);
    else el.classList.remove(name);
  }

  function initTestFlow(env) {
    var root = (env && env.document) || document;
    var win = (env && env.window) || window;
    if (!root || !root.getElementById('betaSteps')) return null;

    var ua = env && env.userAgent !== undefined ? env.userAgent : undefined;
    var search = env && env.search !== undefined ? env.search : undefined;
    var steps = loadSteps();
    var pendingStep = loadPending();
    var copyTimer = null;

    // In-app browser warning
    var inAppBanner = root.getElementById('inAppBanner');
    if (inAppBanner) {
      inAppBanner.hidden = !isInAppBrowser(ua, search);
    }

    // Device-aware guidance for Android phones/tablets
    var onAndroid = isAndroid(ua);
    var androidOptInHint = root.getElementById('androidOptInHint');
    var installAndroidHint = root.getElementById('installAndroidHint');
    var installDefaultHint = root.getElementById('installDefaultHint');
    if (androidOptInHint) androidOptInHint.hidden = !onAndroid;
    if (installAndroidHint) installAndroidHint.hidden = !onAndroid;
    if (installDefaultHint) installDefaultHint.hidden = onAndroid;

    // Copy link button
    var copyBtn = root.getElementById('copyPageLink');
    var copyStatus = root.getElementById('copyPageStatus');
    var copyLabel = copyBtn ? copyBtn.querySelector('[data-copy-label]') : null;
    var defaultCopyLabel = copyLabel ? copyLabel.textContent : (copyBtn ? copyBtn.textContent : '');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var href = env && env.href !== undefined ? env.href : undefined;
        copyText(cleanShareUrl(href)).then(function (ok) {
          if (copyTimer) win.clearTimeout(copyTimer);
          var msg = ok ? t('Copied ✓') : t('Copy failed — copy the address from the bar above');
          if (copyStatus) copyStatus.textContent = msg;
          if (ok && copyLabel) copyLabel.textContent = msg;
          copyTimer = win.setTimeout(function () {
            if (copyLabel) copyLabel.textContent = defaultCopyLabel;
            if (copyStatus) copyStatus.textContent = '';
          }, 2500);
        });
      });
    }

    var progressEl = root.getElementById('stepProgress');

    function renderSteps() {
      var current = activeStep(steps);
      if (progressEl) {
        progressEl.textContent = t('Step {n} of 3', { n: current });
      }

      [1, 2, 3].forEach(function (n) {
        var card = root.querySelector('[data-step="' + n + '"]');
        if (!card) return;
        var done = n < 3 ? Boolean(steps['step' + n]) : false;
        var isActive = n === current;

        card.setAttribute('data-done', done ? 'true' : 'false');
        card.setAttribute('data-active', isActive ? 'true' : 'false');

        setClass(card, 'border-2', isActive);
        setClass(card, 'border-[#facc15]', isActive);
        setClass(card, 'border-[#34d399]', done && !isActive);

        var badge = card.querySelector('.step-badge');
        if (badge) {
          badge.textContent = done ? '✓' : String(n);
          setClass(badge, 'bg-[#34d399]', done);
          setClass(badge, 'bg-[#facc15]', !done && isActive);
          setClass(badge, 'bg-[#22335f]', !done && !isActive);
          setClass(badge, 'text-[#0b1530]', done || isActive);
          setClass(badge, 'text-[#c3cde3]', !done && !isActive);
        }

        var cta = card.querySelector('[data-step-cta]');
        if (cta) {
          setClass(cta, 'btn-sun', isActive);
          setClass(cta, 'btn-ghost', !isActive);
        }

        var toggle = card.querySelector('[data-toggle="' + n + '"]');
        if (toggle) {
          toggle.checked = done;
          toggle.setAttribute('aria-pressed', done ? 'true' : 'false');
        }
      });
    }

    function completePendingStep() {
      if (pendingStep !== 1 && pendingStep !== 2) return false;
      var completed = pendingStep;
      pendingStep = null;
      savePending(null);
      if (!steps['step' + completed]) {
        steps['step' + completed] = true;
        saveSteps(steps);
      }
      renderSteps();
      var nextCard = root.querySelector('[data-step="' + activeStep(steps) + '"]');
      if (nextCard && typeof nextCard.scrollIntoView === 'function') {
        nextCard.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'nearest',
        });
      }
      return true;
    }

    [1, 2].forEach(function (n) {
      var cta = root.querySelector('[data-step-cta="' + n + '"]');
      if (cta) {
        cta.addEventListener('click', function () {
          pendingStep = n;
          savePending(n);
        });
      }
      var toggle = root.querySelector('[data-toggle="' + n + '"]');
      if (toggle) {
        toggle.addEventListener('change', function () {
          steps['step' + n] = Boolean(toggle.checked);
          if (pendingStep === n) {
            pendingStep = null;
            savePending(null);
          }
          saveSteps(steps);
          renderSteps();
        });
      }
    });

    var resetBtn = root.getElementById('resetSteps');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        steps = { step1: false, step2: false };
        pendingStep = null;
        saveSteps(steps);
        savePending(null);
        renderSteps();
      });
    }

    root.addEventListener('visibilitychange', function () {
      if (root.visibilityState === 'visible') completePendingStep();
    });
    if (win && typeof win.addEventListener === 'function') {
      win.addEventListener('focus', completePendingStep);
    }

    renderSteps();

    return {
      getSteps: function () { return { step1: steps.step1, step2: steps.step2 }; },
      getActiveStep: function () { return activeStep(steps); },
      completePendingStep: completePendingStep,
      renderSteps: renderSteps,
    };
  }

  window.SHTestFlow = {
    STORAGE_KEY: STORAGE_KEY,
    PENDING_KEY: PENDING_KEY,
    t: t,
    isInAppBrowser: isInAppBrowser,
    isAndroid: isAndroid,
    cleanShareUrl: cleanShareUrl,
    copyText: copyText,
    loadSteps: loadSteps,
    saveSteps: saveSteps,
    activeStep: activeStep,
    initTestFlow: initTestFlow,
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { initTestFlow(); });
    } else {
      initTestFlow();
    }
  }
})();
