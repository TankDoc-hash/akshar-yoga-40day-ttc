/**
 * AKSHAR YOGA KENDRAA — RAZORPAY-READY DUMMY PAYMENT GATEWAY CONTROLLER
 * Clean adapter ready for live Razorpay API integration (Orders API + Checkout.js).
 */

(function () {
  'use strict';

  const WHATSAPP_NUMBER = '918971700394';

  /**
   * RAZORPAY INTEGRATION CONFIG
   * To go live later:
   * 1. Include <script src="https://checkout.razorpay.com/v1/checkout.js"></script> in checkout.html
   * 2. Set enabled: true and populate your public Razorpay keyId
   * 3. Point createOrderEndpoint & verifyPaymentEndpoint to your backend API
   */
  const RAZORPAY_CONFIG = {
    enabled: false,
    keyId: 'rzp_live_REPLACE_WITH_YOUR_KEY',
    createOrderEndpoint: '/api/razorpay/create-order',
    verifyPaymentEndpoint: '/api/razorpay/verify-payment',
    merchantName: 'Akshar Yoga Kendraa',
    themeColor: '#7D7358'
  };

  const PLANS = {
    'standard-india': {
      key: 'standard-india',
      name: 'Standard Online Programme (India)',
      tagline: 'Complete 8-Week, 200-Hour Online Yoga TTC — India Residents',
      currency: 'INR',
      amountMinor: 3500000, // paise (₹35,000)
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
      amountMinor: 49700, // cents (USD 497)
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
      amountMinor: 99700, // cents (USD 997)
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
      amountMinor: 199700, // cents (USD 1,997)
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

  function validateEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const initialPlanKey = PLANS[urlParams.get('plan')] ? urlParams.get('plan') : 'standard-intl';

    let currentPlan = PLANS[initialPlanKey];
    const planButtons = document.querySelectorAll('.plan-chip-btn');
    const pmButtons = document.querySelectorAll('.pm-tab');
    const pmInput = document.getElementById('checkout-pm-value');
    const form = document.getElementById('checkout-form');
    const errorBox = document.getElementById('checkout-error-box');
    const countrySelect = document.getElementById('checkout-country');

    function renderPlan(planKey, updateCountry = false) {
      if (!PLANS[planKey]) return;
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
      document.getElementById('checkout-pay-btn-label').textContent = `Pay ${currentPlan.baseDisplay} (Demo Razorpay Gateway)`;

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

    renderPlan(initialPlanKey, true);
    trackEvent('begin_checkout', { plan: initialPlanKey, currency: currentPlan.currency });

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

    /**
     * Future-ready Razorpay launcher + Demo simulator
     */
    async function launchRazorpayOrDummyCheckout(orderContext) {
      const payBtn = document.getElementById('checkout-pay-btn');
      const payBtnLabel = document.getElementById('checkout-pay-btn-label');

      if (payBtn) payBtn.disabled = true;
      if (payBtnLabel) payBtnLabel.textContent = 'Connecting to Payment Gateway...';

      if (RAZORPAY_CONFIG.enabled && typeof window.Razorpay === 'function') {
        // Live Razorpay Integration Flow (for when backend APIs are connected)
        const orderRes = await fetch(RAZORPAY_CONFIG.createOrderEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(orderContext)
        });
        const orderJson = await orderRes.json();

        const rzpOptions = {
          key: RAZORPAY_CONFIG.keyId,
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
            country: orderContext.country
          },
          theme: { color: RAZORPAY_CONFIG.themeColor },
          handler: function (response) {
            completeOrderReceipt(orderContext, response.razorpay_order_id, response.razorpay_payment_id);
          }
        };

        const rzp = new window.Razorpay(rzpOptions);
        rzp.open();
        if (payBtn) payBtn.disabled = false;
        return;
      }

      // Simulated Razorpay Demo Payment Flow
      setTimeout(() => {
        const randHex = () => Math.random().toString(36).substring(2, 10).toUpperCase();
        const demoOrderId = `order_demo_${randHex()}`;
        const demoPaymentId = `pay_demo_${randHex()}`;
        completeOrderReceipt(orderContext, demoOrderId, demoPaymentId);
      }, 1000);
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

      document.getElementById('checkout-form-container').style.display = 'none';
      document.getElementById('checkout-success-view').style.display = 'block';
      document.getElementById('receipt-name').textContent = orderContext.fullName;
      document.getElementById('receipt-order-id').textContent = orderId;
      document.getElementById('receipt-payment-id').textContent = paymentId;
      document.getElementById('receipt-plan').textContent = orderContext.planName;
      document.getElementById('receipt-amount').textContent = orderContext.totalDisplay;
      document.getElementById('receipt-batch').textContent = orderContext.preferredBatch;
      document.getElementById('receipt-pm').textContent = orderContext.paymentMethod;

      const waMsg = encodeURIComponent(
        `Namaste Akshar Yoga Kendraa! I have just completed my enrolment checkout for the 200-Hour International Online Yoga TTC.\nOrder ID: ${orderId}\nPlan: ${orderContext.planName} (${orderContext.totalDisplay})\nName: ${orderContext.fullName}\nPreferred Batch: ${orderContext.preferredBatch}\nPlease help me with portal onboarding!`
      );
      document.getElementById('receipt-whatsapp-btn').href = `https://wa.me/${WHATSAPP_NUMBER}?text=${waMsg}`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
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

        launchRazorpayOrDummyCheckout(orderContext);
      });
    }
  });
})();
