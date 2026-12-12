/* ==========================================================================
   FileForge Standalone Info Pages Behavior (About, Privacy Center, Terms)
   Theme sync, mobile drawer toggle, live browser capability audit & storage reset
   ========================================================================== */
(function () {
  'use strict';

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('fileforge_theme', theme);
    } catch (_e) { /* ignore storage errors */ }

    const sun = document.getElementById('theme-icon-sun');
    const moon = document.getElementById('theme-icon-moon');
    if (sun && moon) {
      if (theme === 'dark') {
        sun.classList.add('hidden');
        moon.classList.remove('hidden');
      } else {
        sun.classList.remove('hidden');
        moon.classList.add('hidden');
      }
    }
  }

  function switchThemeSmoothly(theme, triggerEl, event) {
    const reducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      applyTheme(theme);
      return;
    }

    if (typeof document.startViewTransition === 'function') {
      let x = window.innerWidth / 2;
      let y = 24;
      if (event && typeof event.clientX === 'number' && event.clientX > 0) {
        x = event.clientX;
        y = event.clientY;
      } else if (triggerEl && typeof triggerEl.getBoundingClientRect === 'function') {
        const rect = triggerEl.getBoundingClientRect();
        x = rect.left + rect.width / 2;
        y = rect.top + rect.height / 2;
      }
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      const transition = document.startViewTransition(() => {
        applyTheme(theme);
      });

      if (transition && transition.ready && typeof document.documentElement.animate === 'function') {
        transition.ready.then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`
              ]
            },
            {
              duration: 420,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              pseudoElement: '::view-transition-new(root)'
            }
          );
        }).catch(() => {});
      }
      return;
    }

    if (document.documentElement && document.documentElement.classList) {
      document.documentElement.classList.add('theme-transitioning');
      clearTimeout(switchThemeSmoothly._timer);
      switchThemeSmoothly._timer = setTimeout(() => {
        document.documentElement.classList.remove('theme-transitioning');
      }, 320);
    }
    applyTheme(theme);
  }

  function showToast(msg) {
    const toast = document.getElementById('info-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toast.classList.add('hidden');
    }, 3200);
  }

  function initThemeAndNav() {
    let saved = 'light';
    try {
      saved = localStorage.getItem('fileforge_theme') || 'light';
    } catch (_e) { /* fallback light */ }
    applyTheme(saved);

    const themeBtn = document.getElementById('theme-toggle-btn');
    if (themeBtn) {
      themeBtn.addEventListener('click', (e) => {
        const current = document.documentElement.getAttribute('data-theme') || 'light';
        switchThemeSmoothly(current === 'dark' ? 'light' : 'dark', themeBtn, e);
      });
    }

    const menuToggle = document.getElementById('mobile-menu-toggle');
    const mobileNav = document.getElementById('mobile-nav');
    const mobileBackdrop = document.getElementById('mobile-nav-backdrop');
    const mobileClose = document.getElementById('mobile-nav-close');

    function closeDrawer() {
      if (mobileNav) mobileNav.classList.remove('open');
      if (mobileBackdrop) mobileBackdrop.classList.remove('open');
      document.body.style.overflow = '';
    }

    if (menuToggle && mobileNav && mobileBackdrop) {
      menuToggle.addEventListener('click', () => {
        mobileNav.classList.add('open');
        mobileBackdrop.classList.add('open');
        document.body.style.overflow = 'hidden';
      });
      mobileBackdrop.addEventListener('click', closeDrawer);
    }
    if (mobileClose) mobileClose.addEventListener('click', closeDrawer);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDrawer();
    });
  }

  function initPrivacyCenter() {
    const statusPill = document.getElementById('network-status-pill');
    const statusText = document.getElementById('network-status-text');
    function updateOnlineStatus() {
      if (!statusPill || !statusText) return;
      const online = typeof navigator === 'undefined' || navigator.onLine !== false;
      statusPill.classList.toggle('is-offline', !online);
      statusText.textContent = online ? 'Online (assets loaded)' : 'Offline mode';
    }
    updateOnlineStatus();
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);

    // Local Storage Usage Summary
    const storageDetail = document.getElementById('local-storage-summary');
    const clearBtn = document.getElementById('clear-local-data-btn');

    function refreshStorageSummary() {
      if (!storageDetail) return;
      try {
        const keys = [];
        let bytes = 0;
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith('fileforge') || k.startsWith('qr'))) {
            keys.push(k);
            bytes += k.length + (localStorage.getItem(k) || '').length;
          }
        }
        storageDetail.textContent = keys.length === 0
          ? '0 saved keys (0 bytes) in this browser'
          : `${keys.length} preference key(s) · ~${bytes} characters (${keys.join(', ')})`;
      } catch (_e) {
        storageDetail.textContent = 'Browser storage unavailable or restricted';
      }
    }
    refreshStorageSummary();

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        try {
          const toRemove = [];
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && (k.startsWith('fileforge') || k.startsWith('qr'))) {
              toRemove.push(k);
            }
          }
          toRemove.forEach((k) => localStorage.removeItem(k));
          applyTheme('light');
          refreshStorageSummary();
          showToast('Local FileForge preferences cleared from this browser.');
        } catch (_e) {
          showToast('Unable to access browser storage.');
        }
      });
    }

    // Live Browser Capabilities Audit
    const capMap = {
      'cap-workers': () => typeof Worker !== 'undefined',
      'cap-offscreen': () => typeof OffscreenCanvas !== 'undefined',
      'cap-crypto': () => Boolean(window.crypto && window.crypto.subtle),
      'cap-blob': () => Boolean(window.URL && typeof URL.createObjectURL === 'function'),
      'cap-webp': () => {
        try {
          const c = document.createElement('canvas');
          return c.toDataURL('image/webp').indexOf('data:image/webp') === 0;
        } catch (_e) {
          return false;
        }
      },
      'cap-filereader': () => typeof FileReader !== 'undefined'
    };

    Object.keys(capMap).forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      let ok = false;
      try {
        ok = Boolean(capMap[id]());
      } catch (_e) {
        ok = false;
      }
      el.textContent = ok ? 'Supported' : 'Unavailable';
      el.classList.toggle('is-supported', ok);
      el.classList.toggle('is-unavailable', !ok);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initThemeAndNav();
    initPrivacyCenter();
  });
})();
