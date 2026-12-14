/* OrchidBird website chat button. Add to any website:
   <script src="https://crm.arrowexim.com/w.js" data-phone="919999999999" data-text="Hi, I have a question" async></script>
   Opens a WhatsApp chat with the number; the chat lands in the CRM inbox. */
(function () {
  var s = document.currentScript;
  if (!s) return;
  var phone = (s.getAttribute('data-phone') || '').replace(/\D/g, '');
  if (phone.length < 6 || phone.length > 15) return;
  var text = s.getAttribute('data-text') || '';
  var label = s.getAttribute('data-label') || 'Chat with us';
  var side = s.getAttribute('data-side') === 'left' ? 'left' : 'right';
  var a = document.createElement('a');
  a.href = 'https://wa.me/' + phone + (text ? '?text=' + encodeURIComponent(text) : '');
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.setAttribute('aria-label', label);
  a.style.cssText =
    'position:fixed;bottom:20px;' + side + ':20px;z-index:2147483000;display:flex;align-items:center;gap:8px;' +
    'background:#25D366;color:#fff;font:600 14px/1 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;' +
    'padding:12px 16px;border-radius:999px;box-shadow:0 4px 14px rgba(0,0,0,.25);text-decoration:none;';
  a.innerHTML =
    '<svg width="20" height="20" viewBox="0 0 32 32" fill="#fff" aria-hidden="true"><path d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.2.6 4.4 1.7 6.3L3 29l7.3-1.9c1.8 1 3.8 1.5 5.8 1.5 7 0 12.7-5.6 12.7-12.6S23 3 16 3zm0 23.1c-1.9 0-3.7-.5-5.3-1.4l-.4-.2-4.3 1.1 1.2-4.2-.3-.4c-1-1.6-1.5-3.5-1.5-5.4C5.4 9.8 10.2 5.1 16 5.1s10.6 4.7 10.6 10.5S21.8 26.1 16 26.1zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1a8.7 8.7 0 0 1-4.3-3.7c-.3-.6.3-.5.9-1.7.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4s-1.2 1.1-1.2 2.8 1.2 3.2 1.4 3.5 2.4 3.6 5.8 5c2.2.9 3 1 4.1.8.7-.1 1.9-.8 2.2-1.5s.3-1.3.2-1.5c-.1-.1-.3-.2-.6-.3z"/></svg>';
  var span = document.createElement('span');
  span.textContent = label;
  a.appendChild(span);
  (document.body || document.documentElement).appendChild(a);
})();
