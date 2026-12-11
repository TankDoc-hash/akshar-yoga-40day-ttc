/**
 * AKSHAR YOGA KENDRAA — PRODUCTION-GRADE RAZORPAY GATEWAY + FALLBACK CONTROLLER
 * Supports:
 * - Server-side Orders API (/api/razorpay/create-order)
 * - Dynamic Razorpay Checkout.js loading with fallback detection
 * - Automatic redirect / callback_url mode for Meta/Instagram/WebView in-app browsers
 * - Backend HMAC-SHA256 signature verification (/api/razorpay/verify-payment)
 * - payment.failed listener, modal.ondismiss recovery, same-order retry, & pending verification recovery
 * - Safe Demo Mode simulation for success, payment failure, and network timeout
 */

(function () {
  'use strict';

  const WHATSAPP_NUMBER = '918971700394';
  const RAZORPAY_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

  /**
   * RAZORPAY LIVE INTEGRATION CONFIG
   * Set enabled: true and populate your public Razorpay Key ID (rzp_live_... or rzp_test_...)
   * once you configure RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET
   * in your hosting environment variables (e.g. Vercel).
   */
  const RAZORPAY_CONFIG = {
    enabled: false,
    keyId: 'rzp_live_REPLACE_WITH_YOUR_KEY',
    createOrderEndpoint: '/api/razorpay/create-order',
    verifyPaymentEndpoint: '/api/razorpay/verify-payment',
    callbackUrl: '/api/razorpay/callback',
    merchantName: 'Akshar Yoga Kendraa',
    themeColor: '#7D7358'
  };

  const PLANS = {
    'standard-india': {
      key: 'standard-india',
      name: 'Standard Online Programme (India)',
      tagline: 'Complete 8-Week, 200-Hour Online Yoga TTC — India Residents',
      currency: 'INR',
      amountMinor: 3500000, // ₹35,000 in paise (server recalculates taxes authoritatively)
      baseDisplay: '₹35,000',
      taxLabel: 'Applicable Taxes (GST 18% Est.)',
      taxDisplay: '₹6,300 (18% GST)',
      totalDisplay: '₹41,300 (incl. 18% GST)',
      defaultCountry: 'India',
      inclusions: [
        'Complete 200-Hour Online Training (120h Live + 60h Recorded + 20h Study)',
        'All 6 Daily Parallel Live Batches with Same-Day Flexibility',
        'Digital Training Manual, Anatomy Guides & Sample Sequences',
        '50 Specialised Video Bundle + 2 Grandmaster Sessions',
        '12-Month Learning Portal, Alumni Network & 6 Monthly Masterclasses',
        'Final Exam, Institutional Digital Certificate & 1 Free Reassessment'
      ]
    },
    'standard-intl': {
      key: 'standard-intl',
      name: 'Standard International Programme',
      tagline: 'Complete 8-Week, 200-Hour Online Yoga TTC — International Markets',
      currency: 'USD',
      amountMinor: 49700, // USD 497 in cents
      baseDisplay: 'USD 497',
      taxLabel: 'Applicable Taxes',
      taxDisplay: 'As applicable by region',
      totalDisplay: 'USD 497 + applicable taxes',
      defaultCountry: 'United States',
      inclusions: [
        'Complete 200-Hour Online Training (120h Live + 60h Recorded + 20h Study)',
        'All 6 Daily Global Live Batches (6 AM–9 PM IST) with Same-Day Switch',
        'Digital Training Manual, Anatomy Guides & Sample Sequences',
        '50 Specialised Video Bundle + 2 Grandmaster Sessions',
        '12-Month Learning Portal, Alumni Network & 6 Monthly Masterclasses',
        'Final Exam, Institutional Digital Certificate & 1 Free Reassessment'
      ]
    },
    'advanced': {
      key: 'advanced',
      name: 'Advanced Online Programme',
      tagline: '200-Hour Standard TTC + Additional Masterclasses & Group Mentoring',
      currency: 'USD',
      amountMinor: 99700,
      baseDisplay: 'USD 997',
      taxLabel: 'Applicable Taxes',
      taxDisplay: 'As applicable by region',
      totalDisplay: 'USD 997 + applicable taxes',
      defaultCountry: 'United States',
      inclusions: [
        'Everything in the Complete 200-Hour Standard Programme',
        'Additional Advanced Thematic Masterclasses',
        'Specialised Yoga & Alignment Deepening Modules',
        'Structured Small-Group Mentoring with Senior Faculty',
        'Enhanced Teaching Methodology Feedback & Q&A',
        'Preferential Pricing on 300-Hour & 500-Hour Training'
      ]
    },
    'exclusive': {
      key: 'exclusive',
      name: 'Exclusive 1-on-1 Programme',
      tagline: '200-Hour Advanced TTC + Personalised Mentoring & Career Guidance',
      currency: 'USD',
      amountMinor: 199700,
      baseDisplay: 'USD 1,997',
      taxLabel: 'Applicable Taxes',
      taxDisplay: 'As applicable by region',
      totalDisplay: 'USD 1,997 + applicable taxes',
      defaultCountry: 'United States',
      inclusions: [
        'Everything in the Advanced 200-Hour Programme',
        'Personalised 1-on-1 Mentoring with Senior Akshar Yoga Faculty',
        'Individual Practical & Teaching Assessments',
        'Dedicated Career & Independent Yoga Business Guidance',
        'Personalised Interview & Digital Teaching Launch Support',
        'Priority Academic & Alumni Network Support'
      ]
    }
  };

  window.dataLayer = window.dataLayer || [];
  let demoSimulationMode = 'success';
  let lastOrderContext = null;
  let lastOrderPayload = null;
  let lastVerificationPayload = null;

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

  function syncCheckoutLeadToZoho(eventType, extra = {}) {
    if (!lastOrderContext) return;
    fetch('/api/leads/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        ...lastOrderContext,
        ...extra,
        eventType
      })
    }).catch(() => {});
  }

  function validateEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  // Detect Meta / Instagram / restricted WebViews where Razorpay modal popups can be blocked
  function shouldUseRedirectFallback() {
    const ua = navigator.userAgent || '';
    return /FBAN|FBAV|Instagram|Line\/|MicroMessenger/i.test(ua);
  }

  function loadRazorpayScript() {
    return new Promise((resolve, reject) => {
      if (typeof window.Razorpay === 'function') {
        resolve(window.Razorpay);
        return;
      }
      const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT_SRC}"]`);
      if (existing) {
        existing.addEventListener('load', () => resolve(window.Razorpay));
        existing.addEventListener('error', () => reject(new Error('Razorpay Checkout script blocked or unreachable.')));
        return;
      }
      const script = document.createElement('script');
      script.src = RAZORPAY_SCRIPT_SRC;
      script.async = true;
      script.onload = () => {
        if (typeof window.Razorpay === 'function') {
          resolve(window.Razorpay);
        } else {
          reject(new Error('Razorpay object did not initialize.'));
        }
      };
      script.onerror = () => reject(new Error('Unable to load Razorpay Checkout (network or ad-blocker restriction).'));
      document.head.appendChild(script);
    });
  }

  function savePendingOrderState(orderContext, orderId, paymentId) {
    try {
      sessionStorage.setItem('ay_active_checkout', JSON.stringify({
        orderContext,
        orderId,
        paymentId: paymentId || null,
        savedAt: new Date().toISOString()
      }));
    } catch (e) {
      // Ignore storage errors
    }
  }

  function loadPendingOrderState() {
    try {
      const raw = sessionStorage.getItem('ay_active_checkout');
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  const LOCKED_PLANS = new Set(['advanced', 'exclusive']);

  document.addEventListener('DOMContentLoaded', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const requestedPlan = urlParams.get('plan');
    const initialPlanKey =
      PLANS[requestedPlan] && !LOCKED_PLANS.has(requestedPlan)
        ? requestedPlan
        : 'standard-intl';

    let currentPlan = PLANS[initialPlanKey];
    const planButtons = document.querySelectorAll('.plan-chip-btn');
    const pmButtons = document.querySelectorAll('.pm-tab');
    const pmInput = document.getElementById('checkout-pm-value');
    const form = document.getElementById('checkout-form');
    const errorBox = document.getElementById('checkout-error-box');
    const dismissedNotice = document.getElementById('checkout-dismissed-notice');
    const countrySelect = document.getElementById('checkout-country');

    const formContainer = document.getElementById('checkout-form-container');
    const successView = document.getElementById('checkout-success-view');
    const failedView = document.getElementById('checkout-failed-view');
    const pendingView = document.getElementById('checkout-pending-view');

    // Hide demo controls automatically if live Razorpay mode is enabled
    if (RAZORPAY_CONFIG.enabled) {
      const demoBanner = document.getElementById('gateway-demo-banner');
      if (demoBanner) demoBanner.style.display = 'none';
    }

    function showView(viewName) {
      formContainer.style.display = viewName === 'form' ? 'block' : 'none';
      successView.style.display = viewName === 'success' ? 'block' : 'none';
      failedView.style.display = viewName === 'failed' ? 'block' : 'none';
      pendingView.style.display = viewName === 'pending' ? 'block' : 'none';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function resetPayButton() {
      const payBtn = document.getElementById('checkout-pay-btn');
      const payBtnLabel = document.getElementById('checkout-pay-btn-label');
      if (payBtn) payBtn.disabled = false;
      if (payBtnLabel) {
        payBtnLabel.textContent = RAZORPAY_CONFIG.enabled
          ? `Pay ${currentPlan.baseDisplay} Securely via Razorpay`
          : `Pay ${currentPlan.baseDisplay} (Demo Razorpay Gateway)`;
      }
    }

    function renderPlan(planKey, updateCountry = false) {
      if (!PLANS[planKey] || LOCKED_PLANS.has(planKey)) return;
      currentPlan = PLANS[planKey];

      planButtons.forEach(btn => {
        btn.classList.toggle('selected', btn.getAttribute('data-plan') === planKey);
      });

      document.getElementById('summary-plan-name').textContent = currentPlan.name;
      document.getElementById('summary-plan-tagline').textContent = currentPlan.tagline;
      document.getElementById('summary-base-fee').textContent = currentPlan.baseDisplay;
      document.getElementById('summary-tax-label').textContent = currentPlan.taxLabel;
      document.getElementById('summary-tax-value').textContent = currentPlan.taxDisplay;
      document.getElementById('summary-total').textContent = currentPlan.totalDisplay;
      resetPayButton();

      const listEl = document.getElementById('summary-inclusions');
      if (listEl) {
        listEl.innerHTML = currentPlan.inclusions.map(item => `
          <li>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
            <span>${item}</span>
          </li>
        `).join('');
      }

      if (updateCountry && countrySelect) {
        countrySelect.value = currentPlan.defaultCountry;
      }
    }

    planButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const planKey = btn.getAttribute('data-plan');
        if (btn.disabled || LOCKED_PLANS.has(planKey)) return;
        renderPlan(planKey, false);
        trackEvent('checkout_plan_changed', { plan: planKey });
      });
    });

    pmButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        pmButtons.forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        if (pmInput) pmInput.value = btn.getAttribute('data-pm');
      });
    });

    // Demo outcome simulator buttons
    document.querySelectorAll('[data-demo-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        demoSimulationMode = btn.getAttribute('data-demo-mode') || 'success';
        document.querySelectorAll('[data-demo-mode]').forEach(b => {
          b.style.backgroundColor = '';
          b.style.fontWeight = '600';
        });
        btn.style.backgroundColor = 'var(--color-sand)';
      });
    });

    renderPlan(initialPlanKey, true);

    // Handle redirect callback return (callback_url POST -> redirect back to checkout.html?status=...)
    const callbackStatus = urlParams.get('status');
    const savedState = loadPendingOrderState();
    if (callbackStatus === 'success' && urlParams.get('order_id') && urlParams.get('payment_id')) {
      const ctx = savedState && savedState.orderContext ? savedState.orderContext : {
        planKey: initialPlanKey,
        planName: currentPlan.name,
        currency: currentPlan.currency,
        totalDisplay: currentPlan.totalDisplay,
        fullName: urlParams.get('name') || 'Student',
        preferredBatch: '15th January Cohort',
        paymentMethod: 'Razorpay Redirect'
      };
      completeOrderReceipt(ctx, urlParams.get('order_id'), urlParams.get('payment_id'));
    } else if (callbackStatus === 'failed') {
      const ctx = savedState && savedState.orderContext ? savedState.orderContext : {
        planKey: initialPlanKey,
        planName: currentPlan.name,
        currency: currentPlan.currency,
        totalDisplay: currentPlan.totalDisplay,
        fullName: 'Applicant'
      };
      showPaymentFailure(ctx, {
        orderId: urlParams.get('order_id') || 'N/A',
        code: urlParams.get('code') || 'PAYMENT_FAILED',
        step: 'redirect_callback',
        description: urlParams.get('reason') || 'The payment gateway could not complete your transaction.'
      });
    } else {
      trackEvent('begin_checkout', { plan: initialPlanKey, currency: currentPlan.currency });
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
      if (dismissedNotice) dismissedNotice.style.display = 'none';
    }

    /**
     * Create server-side Razorpay Order + launch Checkout.js with full error & fallback hooks
     */
    async function initiateGatewayPayment(orderContext, reuseOrderPayload = null) {
      lastOrderContext = orderContext;
      const payBtn = document.getElementById('checkout-pay-btn');
      const payBtnLabel = document.getElementById('checkout-pay-btn-label');

      if (payBtn) payBtn.disabled = true;
      if (payBtnLabel) payBtnLabel.textContent = 'Connecting to Payment Gateway...';

      // --- DEMO SIMULATION MODE (before live Razorpay keys are enabled) ---
      if (!RAZORPAY_CONFIG.enabled) {
        syncCheckoutLeadToZoho('checkout_initiated');
        setTimeout(() => {
          const randHex = () => Math.random().toString(36).substring(2, 10).toUpperCase();
          const demoOrderId = (reuseOrderPayload && reuseOrderPayload.id) || `order_demo_${randHex()}`;
          const demoPaymentId = `pay_demo_${randHex()}`;

          if (demoSimulationMode === 'failed') {
            lastOrderPayload = { id: demoOrderId, amount: orderContext.amountMinor, currency: orderContext.currency };
            showPaymentFailure(orderContext, {
              orderId: demoOrderId,
              paymentId: demoPaymentId,
              code: 'GATEWAY_ERROR / BANK_DECLINED',
              step: 'payment_authentication',
              description: 'Simulated failure: Your issuing bank declined or timed out the 3DS OTP verification.'
            });
            return;
          }

          if (demoSimulationMode === 'pending') {
            lastOrderPayload = { id: demoOrderId, amount: orderContext.amountMinor, currency: orderContext.currency };
            showPendingVerification(orderContext, demoOrderId, demoPaymentId, {
              razorpay_order_id: demoOrderId,
              razorpay_payment_id: demoPaymentId,
              razorpay_signature: 'demo_sig'
            });
            return;
          }

          completeOrderReceipt(orderContext, demoOrderId, demoPaymentId);
        }, 700);
        return;
      }

      // --- LIVE RAZORPAY INTEGRATION FLOW ---
      try {
        let orderJson = reuseOrderPayload;
        if (!orderJson) {
          const orderRes = await fetch(RAZORPAY_CONFIG.createOrderEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(orderContext)
          });
          if (!orderRes.ok) {
            const errBody = await orderRes.json().catch(() => ({}));
            throw new Error(errBody.error || 'Could not initialize Razorpay order on server.');
          }
          orderJson = await orderRes.json();
        }
        lastOrderPayload = orderJson;
        savePendingOrderState(orderContext, orderJson.id, null);

        const RazorpayCtor = await loadRazorpayScript();
        const useRedirect = shouldUseRedirectFallback();

        const rzpOptions = {
          key: orderJson.keyId || RAZORPAY_CONFIG.keyId,
          amount: orderJson.amount,
          currency: orderJson.currency,
          name: RAZORPAY_CONFIG.merchantName,
          description: orderContext.planName,
          order_id: orderJson.id,
          prefill: {
            name: orderContext.fullName,
            email: orderContext.email,
            contact: orderContext.fullPhone
          },
          notes: {
            plan: orderContext.planKey,
            preferred_batch: orderContext.preferredBatch,
            country: orderContext.country,
            batch_start: '15th January'
          },
          theme: { color: RAZORPAY_CONFIG.themeColor },
          retry: {
            enabled: true,
            max_count: 3
          },
          modal: {
            confirm_close: true,
            ondismiss: function () {
              resetPayButton();
              if (dismissedNotice) dismissedNotice.style.display = 'block';
              trackEvent('checkout_modal_dismissed', { order_id: orderJson.id, plan: orderContext.planKey });
              syncCheckoutLeadToZoho('checkout_dismissed', { orderId: orderJson.id });
            }
          }
        };

        if (useRedirect) {
          // Essential fallback for Instagram/Facebook in-app browsers where modals/iframes fail
          rzpOptions.redirect = true;
          rzpOptions.callback_url = `${window.location.origin}${RAZORPAY_CONFIG.callbackUrl}`;
        } else {
          rzpOptions.handler = function (response) {
            verifyServerSignature(orderContext, response);
          };
        }

        const rzp = new RazorpayCtor(rzpOptions);
        rzp.on('payment.failed', function (failureResponse) {
          const err = failureResponse && failureResponse.error ? failureResponse.error : {};
          showPaymentFailure(orderContext, {
            orderId: (err.metadata && err.metadata.order_id) || orderJson.id,
            paymentId: err.metadata && err.metadata.payment_id,
            code: err.code || err.reason || 'PAYMENT_FAILED',
            step: err.step || 'gateway',
            description: err.description || 'Payment failed at the bank or gateway.'
          });
        });

        rzp.open();
        resetPayButton();
      } catch (err) {
        resetPayButton();
        showPaymentFailure(orderContext, {
          orderId: (lastOrderPayload && lastOrderPayload.id) || 'UNCREATED',
          code: 'GATEWAY_UNAVAILABLE',
          step: 'initialization',
          description: err.message || 'Payment gateway could not be reached. Please retry or use the WhatsApp payment link fallback.'
        });
      }
    }

    async function verifyServerSignature(orderContext, rzpResponse) {
      lastVerificationPayload = rzpResponse;
      savePendingOrderState(orderContext, rzpResponse.razorpay_order_id, rzpResponse.razorpay_payment_id);

      try {
        const verifyRes = await fetch(RAZORPAY_CONFIG.verifyPaymentEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...orderContext,
            ...rzpResponse
          })
        });
        const verifyJson = await verifyRes.json();
        if (!verifyRes.ok || !verifyJson.verified) {
          throw new Error(verifyJson.error || 'Signature verification returned invalid.');
        }
        completeOrderReceipt(orderContext, rzpResponse.razorpay_order_id, rzpResponse.razorpay_payment_id);
      } catch (err) {
        // Network dropped or verification delayed — enter pending recovery state rather than losing the payment
        showPendingVerification(orderContext, rzpResponse.razorpay_order_id, rzpResponse.razorpay_payment_id, rzpResponse);
      }
    }

    function showPaymentFailure(orderContext, failureInfo) {
      resetPayButton();
      trackEvent('checkout_payment_failed', {
        order_id: failureInfo.orderId,
        code: failureInfo.code,
        step: failureInfo.step,
        plan: orderContext.planKey
      });
      syncCheckoutLeadToZoho('checkout_failed', {
        orderId: failureInfo.orderId,
        paymentId: failureInfo.paymentId,
        errorCode: failureInfo.code,
        errorDescription: failureInfo.description
      });

      document.getElementById('failed-reason-text').textContent =
        `${failureInfo.description} If any amount was debited, your bank/Razorpay reverses uncaptured charges automatically within 5–7 business days.`;
      document.getElementById('failed-order-id').textContent = failureInfo.orderId || 'N/A';
      document.getElementById('failed-order-inline').textContent = failureInfo.orderId || 'N/A';
      document.getElementById('failed-error-code').textContent = `${failureInfo.code} (${failureInfo.step})`;
      document.getElementById('failed-plan-name').textContent = `${orderContext.planName} (${orderContext.totalDisplay})`;

      const waFallbackMsg = encodeURIComponent(
        `Namaste Akshar Yoga Kendraa! My online payment failed/timed out and I need a fallback payment link for the 15th January 200-Hour Online TTC.\nOrder Ref: ${failureInfo.orderId}\nError: ${failureInfo.code}\nPlan: ${orderContext.planName}\nName: ${orderContext.fullName}\nEmail: ${orderContext.email}`
      );
      document.getElementById('failed-whatsapp-fallback').href = `https://wa.me/${WHATSAPP_NUMBER}?text=${waFallbackMsg}`;
      showView('failed');
    }

    function showPendingVerification(orderContext, orderId, paymentId, rawResponse) {
      lastVerificationPayload = rawResponse;
      trackEvent('checkout_verification_pending', { order_id: orderId, payment_id: paymentId });
      syncCheckoutLeadToZoho('checkout_pending', { orderId, paymentId });

      document.getElementById('pending-order-id').textContent = orderId || 'N/A';
      document.getElementById('pending-payment-id').textContent = paymentId || 'N/A';

      const waPendingMsg = encodeURIComponent(
        `Namaste Akshar Yoga Kendraa! My connection dropped while verifying my payment.\nOrder ID: ${orderId}\nPayment ID: ${paymentId}\nPlan: ${orderContext.planName}\nName: ${orderContext.fullName}\nPlease confirm my enrolment status!`
      );
      document.getElementById('pending-whatsapp-fallback').href = `https://wa.me/${WHATSAPP_NUMBER}?text=${waPendingMsg}`;
      showView('pending');
    }

    function completeOrderReceipt(orderContext, orderId, paymentId) {
      const completedOrder = {
        ...orderContext,
        orderId,
        paymentId,
        gatewayMode: RAZORPAY_CONFIG.enabled ? 'razorpay_live' : 'razorpay_demo',
        completedAt: new Date().toISOString()
      };

      try {
        const pastOrders = JSON.parse(localStorage.getItem('ay_checkout_orders') || '[]');
        pastOrders.push(completedOrder);
        localStorage.setItem('ay_checkout_orders', JSON.stringify(pastOrders));
        sessionStorage.removeItem('ay_active_checkout');
      } catch (err) {
        console.warn('Could not persist checkout order', err);
      }

      trackEvent('checkout_payment_complete', {
        order_id: orderId,
        payment_id: paymentId,
        plan: orderContext.planKey,
        currency: orderContext.currency,
        gateway_mode: completedOrder.gatewayMode
      });

      document.getElementById('receipt-mode-badge').textContent = RAZORPAY_CONFIG.enabled
        ? 'Payment Verified & Confirmed'
        : 'Demo Payment Completed';
      document.getElementById('receipt-name').textContent = orderContext.fullName;
      document.getElementById('receipt-order-id').textContent = orderId;
      document.getElementById('receipt-payment-id').textContent = paymentId;
      document.getElementById('receipt-plan').textContent = orderContext.planName;
      document.getElementById('receipt-amount').textContent = orderContext.totalDisplay;
      document.getElementById('receipt-batch').textContent = orderContext.preferredBatch;
      document.getElementById('receipt-pm').textContent = orderContext.paymentMethod;

      const waMsg = encodeURIComponent(
        `Namaste Akshar Yoga Kendraa! I have completed my enrolment checkout for the 15th January 200-Hour International Online Yoga TTC.\nOrder ID: ${orderId}\nPayment ID: ${paymentId}\nPlan: ${orderContext.planName} (${orderContext.totalDisplay})\nName: ${orderContext.fullName}\nPreferred Batch: ${orderContext.preferredBatch}\nPlease help me with portal onboarding!`
      );
      document.getElementById('receipt-whatsapp-btn').href = `https://wa.me/${WHATSAPP_NUMBER}?text=${waMsg}`;
      showView('success');
    }

    // Retry / Switch / Re-verify Fallback Buttons
    const retryBtn = document.getElementById('btn-retry-same-order');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        if (!lastOrderContext) {
          showView('form');
          return;
        }
        demoSimulationMode = 'success';
        showView('form');
        initiateGatewayPayment(lastOrderContext, lastOrderPayload);
      });
    }

    const switchBtn = document.getElementById('btn-switch-method');
    if (switchBtn) {
      switchBtn.addEventListener('click', () => {
        demoSimulationMode = 'success';
        showView('form');
      });
    }

    const reverifyBtn = document.getElementById('btn-reverify-payment');
    if (reverifyBtn) {
      reverifyBtn.addEventListener('click', () => {
        if (!lastOrderContext || !lastVerificationPayload) {
          showView('form');
          return;
        }
        if (!RAZORPAY_CONFIG.enabled) {
          completeOrderReceipt(
            lastOrderContext,
            lastVerificationPayload.razorpay_order_id,
            lastVerificationPayload.razorpay_payment_id
          );
          return;
        }
        verifyServerSignature(lastOrderContext, lastVerificationPayload);
      });
    }

    const pendingBackBtn = document.getElementById('btn-pending-back');
    if (pendingBackBtn) {
      pendingBackBtn.addEventListener('click', () => {
        resetPayButton();
        showView('form');
      });
    }

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        hideError();

        const nameInput = document.getElementById('checkout-name');
        const emailInput = document.getElementById('checkout-email');
        const codeInput = document.getElementById('checkout-phone-code');
        const phoneInput = document.getElementById('checkout-phone');
        const batchInput = document.getElementById('checkout-batch');

        if (!nameInput.value.trim()) {
          showError('Please enter your full name as you want it on your certificate.', nameInput);
          return;
        }

        if (!emailInput.value.trim() || !validateEmail(emailInput.value.trim())) {
          showError('Please enter a valid email address.', emailInput);
          return;
        }

        const cleanPhone = phoneInput.value.trim();
        if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 6) {
          showError('Please enter a valid phone or WhatsApp number.', phoneInput);
          return;
        }

        const orderContext = {
          planKey: currentPlan.key,
          planName: currentPlan.name,
          currency: currentPlan.currency,
          amountMinor: currentPlan.amountMinor,
          baseDisplay: currentPlan.baseDisplay,
          totalDisplay: currentPlan.totalDisplay,
          fullName: nameInput.value.trim(),
          email: emailInput.value.trim(),
          phoneCountryCode: codeInput.value,
          phone: cleanPhone,
          fullPhone: `${codeInput.value === 'other' ? '' : codeInput.value + ' '}${cleanPhone}`,
          country: countrySelect ? countrySelect.value : currentPlan.defaultCountry,
          preferredBatch: batchInput ? batchInput.value : '',
          paymentMethod: pmInput ? pmInput.value : 'Card / International Card',
          ...getPersistedUTMs()
        };

        initiateGatewayPayment(orderContext);
      });
    }
  });
})();
