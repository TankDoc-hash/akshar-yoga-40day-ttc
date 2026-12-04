/**
 * AKSHAR YOGA KENDRAA — 1-HOUR LIVE MASTERCLASS WEBINAR BOOKING CONTROLLER
 * Enforces strictly future dates (tomorrow onwards), 2 daily slots with local
 * timezone conversion, full validation, Google Calendar link & WhatsApp opt-in.
 */

(function () {
  'use strict';

  const WHATSAPP_NUMBER = '918971700394';
  const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  window.dataLayer = window.dataLayer || [];

  function getPersistedUTMs() {
    try {
      const stored = sessionStorage.getItem('ay_utm_params') || localStorage.getItem('ay_utm_params');
      return stored ? JSON.parse(stored) : {};
    } catch (e) {
      return {};
    }
  }

  function trackEvent(eventName, params = {}) {
    const payload = {
      event: eventName,
      timestamp: new Date().toISOString(),
      ...getPersistedUTMs(),
      ...params
    };
    window.dataLayer.push(payload);
    console.log(`[Analytics Event: ${eventName}]`, payload);
  }

  // Format local Date object to YYYY-MM-DD
  function toIsoDate(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Returns Date object representing strictly tomorrow at local midnight
  function getTomorrowMidnight() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  }

  // Parse YYYY-MM-DD cleanly into local midnight Date
  function parseIsoDate(isoStr) {
    if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return null;
    const [y, m, d] = isoStr.split('-').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }

  function formatReadableDate(isoStr) {
    const d = parseIsoDate(isoStr);
    if (!d) return isoStr;
    return d.toLocaleDateString(undefined, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }

  function validateEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  // Convert IST 1-hour webinar slot into user's local timezone string
  function formatLocalSlotTime(istHour, istMinute) {
    let userTz = '';
    try {
      userTz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (e) {
      userTz = '';
    }

    if (userTz === 'Asia/Kolkata' || userTz === 'Asia/Calcutta') {
      return 'Matches your local time (IST)';
    }

    try {
      const now = new Date();
      const startUtc = Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        istHour - 5,
        istMinute - 30,
        0
      );
      const endUtc = startUtc + 60 * 60 * 1000;
      const fmtStart = new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }).format(new Date(startUtc));
      const fmtEnd = new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZoneName: 'short'
      }).format(new Date(endUtc));
      return `Your time: ${fmtStart} – ${fmtEnd}`;
    } catch (e) {
      return '1 Hour Live (IST)';
    }
  }

  // Build Google Calendar quick-add URL for booked IST slot
  function buildGoogleCalendarUrl(isoDate, istHour, istMinute, slotLabel) {
    const d = parseIsoDate(isoDate);
    if (!d) return '#';
    // Construct UTC timestamp from IST (IST = UTC + 5:30)
    const startUtc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), istHour - 5, istMinute - 30, 0));
    const endUtc = new Date(startUtc.getTime() + 60 * 60 * 1000);

    const fmtCal = (dt) => dt.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const title = encodeURIComponent('Akshar Yoga Kendraa — 1-Hr Live Masterclass (200-Hr Online Yoga TTC)');
    const details = encodeURIComponent(
      `Your 1-hour live discovery Masterclass for Akshar Yoga Kendraa's 200-Hour International Online Yoga Teachers' Training Programme (${slotLabel}). Joining link will be shared via Email & WhatsApp.`
    );
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${fmtCal(startUtc)}/${fmtCal(endUtc)}&details=${details}`;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const dateTilesContainer = document.getElementById('webinar-date-tiles');
    const dateInput = document.getElementById('webinar-date-input');
    const slotButtons = document.querySelectorAll('.slot-card-btn');
    const slotHiddenInput = document.getElementById('webinar-slot-value');
    const form = document.getElementById('webinar-booking-form');
    const errorBox = document.getElementById('webinar-error-box');

    const tomorrow = getTomorrowMidnight();
    const minIsoDate = toIsoDate(tomorrow);

    // Enforce strictly future dates on native date picker
    if (dateInput) {
      dateInput.min = minIsoDate;
      dateInput.value = minIsoDate;
    }

    // Generate next 10 strictly future date tiles (tomorrow .. tomorrow + 9)
    const tileButtons = [];
    if (dateTilesContainer) {
      for (let i = 0; i < 10; i++) {
        const d = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate() + i);
        const iso = toIsoDate(d);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'date-tile-btn' + (i === 0 ? ' selected' : '');
        btn.setAttribute('data-iso', iso);
        btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
        btn.innerHTML = `
          <span class="date-tile-day">${DAYS_SHORT[d.getDay()]}</span>
          <span class="date-tile-num">${d.getDate()}</span>
          <span class="date-tile-month">${MONTHS_SHORT[d.getMonth()]}</span>
        `;
        btn.addEventListener('click', () => {
          selectDate(iso);
        });
        dateTilesContainer.appendChild(btn);
        tileButtons.push(btn);
      }
    }

    function selectDate(isoStr) {
      if (dateInput) dateInput.value = isoStr;
      tileButtons.forEach(b => {
        const isMatch = b.getAttribute('data-iso') === isoStr;
        b.classList.toggle('selected', isMatch);
        b.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
      });
      hideError();
    }

    if (dateInput) {
      dateInput.addEventListener('change', () => {
        const picked = parseIsoDate(dateInput.value);
        if (!picked || picked < tomorrow) {
          showError('Please choose a future date (starting tomorrow). Today and past dates are not available.', dateInput);
          dateInput.value = minIsoDate;
          selectDate(minIsoDate);
          return;
        }
        selectDate(dateInput.value);
      });
    }

    // Initialize 2 Daily Slots + Local Time Conversion
    let selectedSlotMeta = null;
    slotButtons.forEach((btn, idx) => {
      const istHour = parseInt(btn.getAttribute('data-ist-hour'), 10);
      const istMin = parseInt(btn.getAttribute('data-ist-minute') || '0', 10);
      const localEl = btn.querySelector('[data-local-slot]');
      if (localEl) {
        localEl.textContent = formatLocalSlotTime(istHour, istMin);
      }

      btn.addEventListener('click', () => {
        selectSlot(btn);
      });

      // Default select first slot cleanly
      if (idx === 0) {
        selectSlot(btn);
      }
    });

    function selectSlot(btn) {
      slotButtons.forEach(b => {
        b.classList.remove('selected');
        b.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('selected');
      btn.setAttribute('aria-pressed', 'true');
      const label = btn.getAttribute('data-slot-label');
      if (slotHiddenInput) slotHiddenInput.value = label;
      selectedSlotMeta = {
        id: btn.getAttribute('data-slot-id'),
        label,
        istHour: parseInt(btn.getAttribute('data-ist-hour'), 10),
        istMinute: parseInt(btn.getAttribute('data-ist-minute') || '0', 10)
      };
      hideError();
    }

    function showError(msg, focusEl) {
      if (errorBox) {
        errorBox.textContent = msg;
        errorBox.style.display = 'block';
        errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (focusEl) focusEl.focus();
    }

    function hideError() {
      if (errorBox) errorBox.style.display = 'none';
    }

    // Form Submission
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        hideError();

        const isoDate = dateInput ? dateInput.value : '';
        const parsedDate = parseIsoDate(isoDate);
        if (!parsedDate || parsedDate < tomorrow) {
          showError('Please select a valid future date (tomorrow or later). Present and past dates cannot be booked.', dateInput);
          return;
        }

        if (!selectedSlotMeta || !slotHiddenInput.value) {
          showError('Please choose one of the two daily 1-hour webinar time slots.');
          return;
        }

        const nameInput = document.getElementById('webinar-name');
        const emailInput = document.getElementById('webinar-email');
        const codeInput = document.getElementById('webinar-phone-code');
        const phoneInput = document.getElementById('webinar-phone');
        const questionInput = document.getElementById('webinar-question');

        if (!nameInput.value.trim()) {
          showError('Please enter your full name.', nameInput);
          return;
        }

        if (!emailInput.value.trim() || !validateEmail(emailInput.value.trim())) {
          showError('Please enter a valid email address so we can send your joining link.', emailInput);
          return;
        }

        const cleanPhone = phoneInput.value.trim();
        if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 6) {
          showError('Please enter a valid phone or WhatsApp number.', phoneInput);
          return;
        }

        const urlParams = new URLSearchParams(window.location.search);
        const sourcePlan = urlParams.get('plan') || 'general';
        const bookingRef = 'AY-MC-' + Math.floor(100000 + Math.random() * 900000);
        const fullPhone = `${codeInput.value === 'other' ? '' : codeInput.value + ' '}${cleanPhone}`;
        const readableDate = formatReadableDate(isoDate);

        const bookingRecord = {
          bookingRef,
          fullName: nameInput.value.trim(),
          email: emailInput.value.trim(),
          phoneCountryCode: codeInput.value,
          phone: cleanPhone,
          fullPhone,
          webinarDate: isoDate,
          webinarDateReadable: readableDate,
          webinarSlot: selectedSlotMeta.label,
          primaryInterest: questionInput ? questionInput.value : '',
          sourcePlan,
          ...getPersistedUTMs(),
          createdAt: new Date().toISOString()
        };

        try {
          const existing = JSON.parse(localStorage.getItem('ay_webinar_bookings') || '[]');
          existing.push(bookingRecord);
          localStorage.setItem('ay_webinar_bookings', JSON.stringify(existing));
        } catch (err) {
          console.warn('Could not persist webinar booking', err);
        }

        trackEvent('webinar_booking_submit', {
          booking_ref: bookingRef,
          webinar_date: isoDate,
          webinar_slot: selectedSlotMeta.label,
          source_plan: sourcePlan
        });

        // Sync booking lead to Zoho CRM (non-blocking)
        fetch('/api/leads/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({
            ...bookingRecord,
            eventType: 'webinar_booked'
          })
        }).catch(() => {});

        // Populate Confirmation Screen
        document.getElementById('webinar-form-container').style.display = 'none';
        document.getElementById('webinar-success-view').style.display = 'block';
        document.getElementById('confirm-name').textContent = bookingRecord.fullName;
        document.getElementById('confirm-ref').textContent = bookingRef;
        document.getElementById('confirm-date').textContent = readableDate;
        document.getElementById('confirm-slot').textContent = selectedSlotMeta.label;
        document.getElementById('confirm-email').textContent = bookingRecord.email;
        document.getElementById('confirm-phone').textContent = fullPhone;

        const waText = encodeURIComponent(
          `Namaste Akshar Yoga Kendraa! I have booked my 1-Hour Live Masterclass Webinar (Ref: ${bookingRef}).\nName: ${bookingRecord.fullName}\nDate: ${readableDate}\nTime Slot: ${selectedSlotMeta.label}\nEmail: ${bookingRecord.email}\nPlease share my joining link!`
        );
        document.getElementById('confirm-whatsapp-btn').href = `https://wa.me/${WHATSAPP_NUMBER}?text=${waText}`;
        document.getElementById('confirm-gcal-btn').href = buildGoogleCalendarUrl(
          isoDate,
          selectedSlotMeta.istHour,
          selectedSlotMeta.istMinute,
          selectedSlotMeta.label
        );

        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    trackEvent('webinar_page_view', {
      source_plan: new URLSearchParams(window.location.search).get('plan') || 'direct'
    });
  });
})();
