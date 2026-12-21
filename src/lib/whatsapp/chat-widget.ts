// A WhatsApp chat bubble for any website, like WATI's chat widget: a round
// button in the corner opens a small card with the business name, a
// greeting and a "Start chat" button that opens WhatsApp with a ready
// first message. One <script> to paste; nothing runs on our servers.

export interface ChatWidget {
  link: string // https://wa.me/…
  name: string
  greeting: string
  button: string
  color: string // #25D366
  side: 'right' | 'left'
}

export const WIDGET_DEFAULTS = {
  greeting: 'Hi there! 👋 How can we help you?',
  button: 'Start chat',
  color: '#25D366',
  side: 'right' as const,
}

const HEX = /^#[0-9a-f]{6}$/i

export function cleanWidget(w: ChatWidget): ChatWidget {
  return {
    link: /^https:\/\/wa\.me\/\d+/.test(w.link) ? w.link : 'https://wa.me/',
    name: (w.name || 'Chat with us').slice(0, 60),
    greeting: (w.greeting || WIDGET_DEFAULTS.greeting).slice(0, 200),
    button: (w.button || WIDGET_DEFAULTS.button).slice(0, 30),
    color: HEX.test(w.color) ? w.color : WIDGET_DEFAULTS.color,
    side: w.side === 'left' ? 'left' : 'right',
  }
}

/** JSON that is safe inside a <script> tag (no "</script>", no HTML comment openers). */
function scriptJson(v: unknown): string {
  return JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
}

/** The code the owner pastes before </body>. Text is set with textContent, never as HTML. */
export function widgetSnippet(input: ChatWidget): string {
  const c = cleanWidget(input)
  return `<!-- WhatsApp chat button -->
<script>
(function(c){var d=document;function el(t,s,x){var e=d.createElement(t);e.style.cssText=s;if(x)e.textContent=x;return e}
var side=c.side==="left"?"left:20px;":"right:20px;";var open=false;
var b=el("button","position:fixed;bottom:20px;"+side+"z-index:2147483000;width:60px;height:60px;border-radius:50%;border:0;cursor:pointer;background:"+c.color+";box-shadow:0 8px 24px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center");
b.setAttribute("aria-label","Chat on WhatsApp");
b.innerHTML='<svg width="32" height="32" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>';
var p=el("div","position:fixed;bottom:92px;"+side+"z-index:2147483000;width:300px;max-width:calc(100vw - 40px);border-radius:16px;overflow:hidden;background:#fff;box-shadow:0 12px 40px rgba(0,0,0,.25);font:14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:none");
var h=el("div","background:"+c.color+";color:#fff;padding:14px 16px;font-weight:600;font-size:15px",c.name);
var m=el("div","background:#efeae2;padding:16px");var bubble=el("div","background:#fff;color:#111;border-radius:0 10px 10px 10px;padding:10px 12px;display:inline-block;max-width:90%;box-shadow:0 1px 1px rgba(0,0,0,.1)",c.greeting);m.appendChild(bubble);
var a=el("a","display:block;margin:12px 16px 16px;text-align:center;background:"+c.color+";color:#fff;border-radius:999px;padding:11px;font-weight:600;text-decoration:none",c.button);a.href=c.link;a.target="_blank";a.rel="noopener";
p.appendChild(h);p.appendChild(m);p.appendChild(a);
b.onclick=function(){open=!open;p.style.display=open?"block":"none"};
function go(){d.body.appendChild(p);d.body.appendChild(b)}if(d.body)go();else d.addEventListener("DOMContentLoaded",go);
})(${scriptJson(c)});
</script>`
}
