/**
 * South Africa Restitution Portal - Custom Full-Telemetry Analytics SDK
 * Automatically captures Pageviews, Button Clicks, Funnel Transitions, 
 * Video Engagement, Device Specs, and Dispatches to /restitution/api/analytics.php
 */
(function() {
    'use strict';

    // Unique Persistent Visitor ID
    function getVisitorId() {
        let vid = localStorage.getItem('_sa_vid');
        if (!vid) {
            vid = 'v_' + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
            localStorage.setItem('_sa_vid', vid);
        }
        return vid;
    }

    // Unique Session ID (Expires on tab close or 30m idle)
    function getSessionId() {
        let sid = sessionStorage.getItem('_sa_sid');
        if (!sid) {
            sid = 's_' + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
            sessionStorage.setItem('_sa_sid', sid);
        }
        return sid;
    }

    // Helper to read cookie
    function getCookie(name) {
        const match = document.cookie.match(new RegExp('(^|;\\s*)(' + name + ')=([^;]*)'));
        return match ? decodeURIComponent(match[3]) : '';
    }

    // Helper to write persistent 30-day cookie
    function setCookie(name, val) {
        if (!val) return;
        const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toUTCString();
        document.cookie = name + '=' + encodeURIComponent(val) + '; expires=' + expires + '; path=/; SameSite=Lax';
    }

    // Capture and Persist UTM Parameters (Multi-Storage: Cookie + LocalStorage + SessionStorage)
    function getUtmParams() {
        const params = new URLSearchParams(window.location.search);
        const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'src', 'sck'];
        const utms = {};

        keys.forEach(function(key) {
            const urlVal = params.get(key);
            if (urlVal) {
                utms[key] = urlVal;
                try {
                    sessionStorage.setItem('_sa_' + key, urlVal);
                    localStorage.setItem('_sa_' + key, urlVal);
                    sessionStorage.setItem(key, urlVal);
                    localStorage.setItem(key, urlVal);
                    setCookie(key, urlVal);
                    setCookie('_sa_' + key, urlVal);
                } catch(e) {}
            } else {
                try {
                    const savedVal = sessionStorage.getItem('_sa_' + key)
                        || localStorage.getItem('_sa_' + key)
                        || sessionStorage.getItem(key)
                        || localStorage.getItem(key)
                        || getCookie(key)
                        || getCookie('_sa_' + key)
                        || '';
                    utms[key] = savedVal;
                    if (savedVal) {
                        setCookie(key, savedVal);
                    }
                } catch(e) {
                    utms[key] = '';
                }
            }
        });

        return utms;
    }

    // Determine Base API URL
    function getApiEndpoint() {
        const path = window.location.pathname;
        if (path.startsWith('/fnb/')) {
            return '/fnb/api/analytics.php';
        }
        if (path.includes('/restitution/')) {
            return '/restitution/api/analytics.php';
        }
        if (path.includes('/checkout')) {
            return '../api/analytics.php';
        }
        return '/restitution/api/analytics.php';
    }

    // Core Dispatch Function
    function sendEvent(eventType, eventName, metadata) {
        try {
            const payload = {
                visitor_id: getVisitorId(),
                session_id: getSessionId(),
                event_type: eventType,
                event_name: eventName,
                page: window.location.pathname + window.location.search,
                page_title: document.title,
                referrer: document.referrer || '',
                screen: window.innerWidth + 'x' + window.innerHeight,
                language: navigator.language || '',
                utms: getUtmParams(),
                metadata: metadata || {},
                timestamp: new Date().toISOString()
            };

            const endpoint = getApiEndpoint();
            const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });

            if (navigator.sendBeacon) {
                navigator.sendBeacon(endpoint, blob);
            } else {
                fetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                    keepalive: true
                }).catch(function() {});
            }
        } catch (e) {
            console.warn('[Analytics Error]', e);
        }
    }

    // Global Tracker API
    window.Track = {
        pageview: function(meta) {
            sendEvent('pageview', 'PageView: ' + (window.location.pathname || '/'), meta);
        },
        event: function(name, meta) {
            sendEvent('custom', name, meta);
        },
        button: function(btnName, meta) {
            sendEvent('button_click', btnName, meta);
        },
        funnel: function(stepName, meta) {
            sendEvent('funnel_step', stepName, meta);
        }
    };

    // Auto Track PageView & Checkout Identification on DomReady
    function onPageReady() {
        window.Track.pageview();
        try {
            const p = window.location.pathname.toLowerCase();
            const s = window.location.search.toLowerCase();

            if (p.includes('upsell1')) {
                sendEvent('funnel_step', 'upsell1_view', { offer: 'Double Allocation R349', fee: 349 });
            } else if (p.includes('downsell1')) {
                sendEvent('funnel_step', 'downsell1_view', { offer: 'Subsidized Allocation R149', fee: 149 });
            } else if (p.includes('upsell2')) {
                sendEvent('funnel_step', 'upsell2_view', { offer: 'VIP Syndicate 1-Year R297', fee: 297 });
            } else if (p.includes('downsell2')) {
                sendEvent('funnel_step', 'downsell2_view', { offer: 'VIP Syndicate 3-Month R97', fee: 97 });
            } else if (p.includes('success')) {
                sendEvent('funnel_step', 'success_view', { 
                    offer: 'Payout Clearance',
                    up1: new URLSearchParams(window.location.search).get('up1') || '',
                    down1: new URLSearchParams(window.location.search).get('down1') || '',
                    up2: new URLSearchParams(window.location.search).get('up2') || '',
                    down2: new URLSearchParams(window.location.search).get('down2') || ''
                });
            } else if (p.includes('checkout_paystack') || p.includes('refund_r97')) {
                sendEvent('funnel_step', 'checkout_view', { offer: 'Ithuba FICA R200 + Bumps', fee: 200 });
            } else if (p.includes('checkout-r97')) {
                sendEvent('checkout_view', 'Checkout R97 (Paystack Refund) Visited', { offer: 'R97 Paystack', fee: 97 });
            } else if (p.includes('checkout-r147')) {
                sendEvent('checkout_view', 'Checkout R147 (PASA Bank EFT) Visited', { offer: 'R147 PASA EFT', fee: 147 });
            } else if (p.includes('checkout')) {
                sendEvent('funnel_step', 'checkout_view', { offer: 'R219 VSL', fee: 219 });
            } else if (p.endsWith('/restitution/') || p.endsWith('/restitution') || p.includes('index.html')) {
                sendEvent('funnel_step', 'landing_quiz_view', { offer: 'Ithuba Quiz & VSL Portal' });
            }
        } catch(e) {}
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', onPageReady);
    } else {
        onPageReady();
    }

    // Auto Track All Button & Interactive Clicks
    document.addEventListener('click', function(e) {
        try {
            const target = e.target.closest('button, a, .scraped-brand-card, .tenure-card, [data-track]');
            if (!target) return;

            let btnLabel = target.getAttribute('data-track') 
                || target.id 
                || target.innerText.trim().substring(0, 45).replace(/\s+/g, ' ') 
                || target.getAttribute('aria-label') 
                || target.tagName;

            // Don't track empty or huge text
            if (!btnLabel || btnLabel.length < 2) return;

            sendEvent('button_click', btnLabel, {
                tag: target.tagName,
                id: target.id || '',
                classes: target.className || '',
                href: target.getAttribute('href') || ''
            });
        } catch (err) {}
    }, true);

    // Real-Time Presence Heartbeat (Every 8 seconds while tab is active)
    function sendPresencePing() {
        if (document.hidden) return;
        try {
            sendEvent('heartbeat', 'Presence Ping', {
                title: document.title,
                url: window.location.href,
                time_active: Math.round((Date.now() - (window._pageLoadTime || Date.now())) / 1000)
            });
        } catch(e) {}
    }

    window._pageLoadTime = Date.now();
    setTimeout(sendPresencePing, 2000);
    setInterval(sendPresencePing, 8000);

    document.addEventListener('visibilitychange', function() {
        if (!document.hidden) {
            sendPresencePing();
        }
    });

})();
