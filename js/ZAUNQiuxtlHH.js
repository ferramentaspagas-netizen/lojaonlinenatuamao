(function(){
  if (window.CreaPay) return;
  var ORIGIN = "https://pay.africagrabpoint.com";
  function open(options){
    options = options || {};
    if (/^[a-f0-9]{64}$/.test(options.checkoutToken || "")) return pay(options);
    if (!options.productId && !/^[a-f0-9]{64}$/.test(options.checkoutToken || "")) return Promise.reject(new Error("productId ou checkoutToken obrigatório"));
    return new Promise(function(resolve, reject){
      var source = new URLSearchParams(location.search); var q = new URLSearchParams();
      ["utm_source","utm_medium","utm_campaign","utm_content","utm_term","fbclid"].forEach(function(key){ if (source.has(key)) q.set(key,source.get(key)); });
      q.set("embed","1");
      var wrap = document.createElement("div");
      wrap.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:12px";
      var box = document.createElement("div");
      box.style.cssText = "position:relative;width:100%;max-width:900px;height:100%;max-height:92vh;background:#fff;border-radius:8px;overflow:hidden";
      var close = document.createElement("button");
      close.textContent = "\u00d7"; close.setAttribute("aria-label","Fechar");
      close.style.cssText = "position:absolute;top:6px;right:10px;z-index:2;border:0;background:#fff;font-size:28px;cursor:pointer;width:36px;height:36px";
      var f = document.createElement("iframe"); f.title = "Checkout CreaPay";
      f.src = ORIGIN + "/pay/" + encodeURIComponent(options.productId) + "?" + q.toString();
      f.allow = "payment *"; f.referrerPolicy = "origin";
      f.style.cssText = "width:100%;height:100%;border:0";
      function cleanup(){ window.removeEventListener("message", receive); wrap.remove(); }
      close.onclick = function(){ cleanup(); resolve({status:"closed",orderId:options.orderId || ""}); };
      function receive(e){
        if (e.origin !== ORIGIN || e.source !== f.contentWindow || !e.data) return;
        if (e.data.type === "creapay:ready") {
          f.contentWindow.postMessage({type:"creapay:customer",customer:{name:options.name || "",email:options.email || "",phone:options.phone || "",bump:options.bump === true,orderId:options.orderId || ""}}, ORIGIN);
        }
        if (e.data.type === "creapay:result") {
          var result = e.data.result;
          if (!result || ["approved","failed","pending","cancelled","error"].indexOf(result.status) < 0) return;
          window.dispatchEvent(new CustomEvent("creapay:payment", {detail:result}));
          if (typeof options.onStatus === "function") options.onStatus(result);
          if (result.status === "approved" || result.status === "failed") { cleanup(); resolve(result); }
        }
      }
      window.addEventListener("message", receive);
      box.appendChild(close); box.appendChild(f); wrap.appendChild(box); document.body.appendChild(wrap);
    });
  }
  var psLoading;
  function loadPaystack(){
    if (window.PaystackPop) return Promise.resolve();
    if (psLoading) return psLoading;
    psLoading = new Promise(function(res, rej){ var s = document.createElement("script"); s.src = "https://js.paystack.co/v2/inline.js"; s.onload = function(){ res(); }; s.onerror = function(){ psLoading = null; rej(new Error("Paystack indisponível")); }; document.head.appendChild(s); });
    return psLoading;
  }
  function status(token){ return fetch(ORIGIN + "/api/public/v1/checkout/" + token + "/status", {cache:"no-store"}).then(function(r){ return r.json(); }); }
  function pay(options){
    options = options || {};
    var token = options.checkoutToken || "";
    if (!/^[a-f0-9]{64}$/.test(token)) return Promise.reject(new Error("checkoutToken obrigatório"));
    var redirectUrl = typeof (options.successUrl || options.redirectUrl) === "string" && /^https:///.test(options.successUrl || options.redirectUrl) ? (options.successUrl || options.redirectUrl) : "";
    function emit(result){ result.orderId = result.orderId || options.orderId || ""; window.dispatchEvent(new CustomEvent("creapay:payment", {detail:result})); try { window.postMessage({type:"creapay:result", status:result.status, order_id:result.orderId}, location.origin); if (window.parent !== window) window.parent.postMessage({type:"creapay:result", status:result.status, order_id:result.orderId}, "*"); } catch(_e){} if (typeof options.onStatus === "function") options.onStatus(result); if (result.status === "approved" && redirectUrl) setTimeout(function(){ location.href = redirectUrl; }, 300); return result; }
    return Promise.all([loadPaystack(), options.accessCode ? Promise.resolve({access_code: options.accessCode}) : status(token)]).then(function(v){
      var info = v[1] || {};
      if (info.status === "approved") return emit({status:"approved", amount_minor:info.amount_minor, currency:info.currency, orderId:info.order_id});
      if (!info.access_code) return emit({status:"error", error:info.error || "unavailable"});
      return new Promise(function(resolve){
        function verify(n){
          status(token).then(function(s){
            if (s.status === "approved" || s.status === "failed") return resolve(emit({status:s.status, amount_minor:s.amount_minor, currency:s.currency, orderId:s.order_id}));
            if (n <= 0) return resolve(emit({status:"pending", orderId:s.order_id}));
            setTimeout(function(){ verify(n - 1); }, n > 100 ? 3000 : 5000);
          }).catch(function(){ n <= 0 ? resolve(emit({status:"pending"})) : setTimeout(function(){ verify(n - 1); }, 4000); });
        }
        new window.PaystackPop().resumeTransaction(info.access_code, {
          onSuccess: function(){ emit({status:"pending"}); verify(160); },
          onCancel: function(){ resolve(emit({status:"cancelled"})); },
          onError: function(e){ resolve(emit({status:"error", error:(e && e.message) || "paystack_error"})); }
        });
      });
    });
  }
  var stripeLoading;
  function loadStripe(){
    if (window.Stripe) return Promise.resolve();
    if (!stripeLoading) stripeLoading = new Promise(function(resolve,reject){ var s=document.createElement("script"); s.src="https://js.stripe.com/v3/"; s.onload=resolve; s.onerror=function(){ stripeLoading=null; reject(new Error("Stripe indisponível")); }; document.head.appendChild(s); });
    return stripeLoading;
  }
  function mount(options){
    options=options || {};
    var token=options.checkoutToken || "";
    if (!/^[a-f0-9]{64}$/.test(token)) return Promise.reject(new Error("checkoutToken obrigatório"));
    var target=typeof options.element === "string" ? document.querySelector(options.element) : options.element;
    if (!target) return Promise.reject(new Error("Área de cartão obrigatória"));
    return Promise.all([loadStripe(),status(token)]).then(function(values){
      var info=values[1];
      if(info.provider !== "stripe" || !info.client_secret || !info.publishable_key) throw new Error(info.error || "Sessão Stripe indisponível ou expirada");
      var stripe=window.Stripe(info.publishable_key);
      var elements=stripe.elements({clientSecret:info.client_secret,locale:options.locale || "auto"});
      var payment=elements.create("payment"); payment.mount(target);
      return {destroy:function(){payment.destroy();},confirm:async function(){
        var result=await stripe.confirmPayment({elements:elements,redirect:"if_required",confirmParams:{return_url:options.returnUrl || location.href}});
        if(result.error) throw new Error(result.error.message);
        var state=await status(token);
        if(typeof options.onStatus === "function") options.onStatus(state);
        window.dispatchEvent(new CustomEvent("creapay:payment",{detail:state}));
        return state;
      }};
    });
  }
  window.CreaPay = {open:open, pay:pay, mount:mount};
  document.addEventListener("click", function(e){
    var el = e.target && e.target.closest ? e.target.closest("[data-creapay-product]") : null;
    if (!el) return; e.preventDefault();
    open({productId:el.getAttribute("data-creapay-product"),name:el.getAttribute("data-creapay-name"),email:el.getAttribute("data-creapay-email"),orderId:el.getAttribute("data-creapay-order")}).catch(function(){ });
  });
})();