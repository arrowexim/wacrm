// OrchidBird public homepage (orchidbird.com for signed-out visitors).
// Server component, always light, no data from any customer account.

import Image from "next/image";
import Link from "next/link";
import {
  Bot,
  Boxes,
  ChartColumn,
  CircleCheck,
  FileText,
  Mail,
  MailCheck,
  MapPin,
  Megaphone,
  MessageCircle,
  Receipt,
  Share2,
  ShoppingBag,
  ShoppingCart,
  Users,
} from "lucide-react";

export interface LandingPlan {
  key: string;
  name: string;
  blurb: string | null;
  features: string[];
  price_usd: number | null;
}

const TOOLS = [
  { icon: MessageCircle, name: "WhatsApp inbox", text: "Every customer chat in one shared inbox, with the whole team on one number.", color: "#16a34a" },
  { icon: Bot, name: "AI assistant", text: "Drafts replies, follows up on leads and writes your daily brief.", color: "#7c3aed" },
  { icon: Users, name: "Leads", text: "Enquiries from WhatsApp, Instagram, Facebook and your site in one list.", color: "#4f46e5" },
  { icon: FileText, name: "Quotations", text: "Send a clean quotation in one tap and turn it into an order.", color: "#0d9488" },
  { icon: Receipt, name: "Invoices", text: "Professional invoices, shared on WhatsApp or as a PDF, with paid status.", color: "#9333ea" },
  { icon: ShoppingBag, name: "Online store", text: "Your own shop with themes, checkout and your own domain.", color: "#0284c7" },
  { icon: ShoppingCart, name: "Abandoned carts", text: "Automatic WhatsApp reminders win back shoppers who left.", color: "#db2777" },
  { icon: Boxes, name: "Stock", text: "Live stock across your store and marketplaces, with low-stock alerts.", color: "#0f766e" },
  { icon: Mail, name: "Email campaigns", text: "Newsletters and offers to your customers, with opens and clicks.", color: "#2563eb" },
  { icon: MailCheck, name: "Email verifier", text: "Clean your list before you send, so more mail lands in the inbox.", color: "#0d9488" },
  { icon: Share2, name: "Social posts", text: "Plan and schedule posts for Instagram, Facebook and more.", color: "#9333ea" },
  { icon: Megaphone, name: "Ads", text: "Keep an eye on your ad campaigns and the leads they bring.", color: "#d97706" },
  { icon: MapPin, name: "Google Business", text: "Post updates to your Google Business Profile from the same app.", color: "#dc2626" },
];

/** Every tool card on the page: the list above plus the Reports and daily brief card. The sharing pictures and their alt texts say the same number. */
export const TOOL_COUNT = TOOLS.length + 1;

const STEPS = [
  { n: "1", title: "Sign up free", text: "Create your workspace in a minute. No card needed for the 14-day trial." },
  { n: "2", title: "Connect WhatsApp", text: "Link your WhatsApp Business number in one click, then add your products." },
  { n: "3", title: "Start selling", text: "Reply to customers, send quotations and invoices, and open your store." },
];

const FAQ = [
  { q: "Is there a free trial?", a: "Yes. Every new workspace gets 14 days free with every feature. No card is needed to start." },
  { q: "Do I need the WhatsApp Business API?", a: "OrchidBird connects your number to the official WhatsApp Business Platform for you in one click. WhatsApp's own message fees are charged by Meta." },
  { q: "Can my team use it?", a: "Yes. Invite teammates and share one inbox. Each plan includes a set number of team members." },
  { q: "Does it work on my phone?", a: "Yes. OrchidBird works in any browser on desktop and mobile, with a phone layout built for selling on the go." },
  { q: "Can I cancel anytime?", a: "Yes. Plans are monthly through PayPal and you can stop renewing from Settings at any time." },
];

const SOCIAL = [
  { name: "Instagram", href: "https://www.instagram.com/orchidbirds/" },
  { name: "Facebook", href: "https://www.facebook.com/orchidbirdhq" },
  { name: "Threads", href: "https://www.threads.com/@orchidbirds" },
  { name: "Pinterest", href: "https://in.pinterest.com/orchidbirdhq/" },
];

const GRAD = "bg-gradient-to-r from-blue-600 via-violet-600 to-pink-600 bg-clip-text text-transparent";

function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <Image src="/brand/orchidbird-mark.svg" alt="" width={36} height={36} className="h-9 w-9 rounded-xl border border-slate-200 bg-white p-1" />
      <span className="text-xl font-bold tracking-tight text-slate-900">orchidbird</span>
    </span>
  );
}

export function Landing({ plans }: { plans: LandingPlan[] }) {
  return (
    <div className="min-h-screen bg-[#fcfcff] text-slate-900 [color-scheme:light]">
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <nav className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-3">
          <Link href="/" aria-label="OrchidBird home"><Logo /></Link>
          <div className="ml-auto hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <a href="#features" className="hover:text-slate-900">Features</a>
            <a href="#pricing" className="hover:text-slate-900">Pricing</a>
            <a href="#faq" className="hover:text-slate-900">FAQ</a>
          </div>
          <div className="ml-auto flex items-center gap-2 md:ml-0">
            <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Sign in</Link>
            <Link href="/signup" className="rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:opacity-90">Start free trial</Link>
          </div>
        </nav>
      </header>

      <main>
        <section className="relative overflow-hidden">
          <div aria-hidden className="pointer-events-none absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full bg-blue-300/30 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -right-40 top-0 h-[620px] w-[620px] rounded-full bg-violet-300/40 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute bottom-0 left-1/3 h-[360px] w-[460px] rounded-full bg-pink-200/40 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-14 md:grid-cols-[1.1fr_1fr] md:pt-20">
            <div>
              <span className="inline-flex rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1 text-xs font-bold tracking-wider text-indigo-600">{TOOL_COUNT} TOOLS · 1 LOGIN</span>
              <h1 className="mt-5 text-5xl font-extrabold leading-[1.02] tracking-tight text-slate-900 sm:text-6xl">
                Your business<br />in your <span className={GRAD}>pocket.</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">
                OrchidBird brings your WhatsApp inbox, leads, quotations, invoices, online store, social posts and ads into one calm app, with an AI assistant that does the busywork.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link href="/signup" className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-3.5 text-base font-semibold text-white shadow-lg shadow-indigo-500/25 hover:opacity-90">Start your 14-day free trial</Link>
                <a href="#features" className="rounded-xl border border-slate-200 bg-white px-6 py-3.5 text-base font-semibold text-slate-800 hover:bg-slate-50">See every tool</a>
              </div>
              <p className="mt-4 text-sm text-slate-500">No card needed. Works on web and mobile.</p>
            </div>
            <div className="relative mx-auto w-full max-w-[440px]">
              <Image src="/brand/orchidbird-hero-phone.webp" alt="The OrchidBird app on a phone, showing all its tools" width={900} height={1044} priority className="h-auto w-full drop-shadow-2xl" />
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
          <h2 className="text-center text-3xl font-extrabold tracking-tight sm:text-4xl">Everything your business needs. <span className={GRAD}>One app.</span></h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-slate-600">Stop switching between a chat app, a spreadsheet, an invoice tool and a store builder.</p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TOOLS.map((t) => (
              <div key={t.name} className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
                <span className="grid h-11 w-11 place-items-center rounded-xl" style={{ background: `${t.color}14`, color: t.color }}>
                  <t.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 font-semibold text-slate-900">{t.name}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{t.text}</p>
              </div>
            ))}
            <div className="rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 p-5 text-white shadow-sm">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/15"><ChartColumn className="h-5 w-5" /></span>
              <h3 className="mt-4 font-semibold">Reports and daily brief</h3>
              <p className="mt-1 text-sm leading-relaxed text-white/85">See sales, leads and what needs you today, every morning.</p>
            </div>
          </div>
        </section>

        <section className="border-y border-slate-200/70 bg-white">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <h2 className="text-center text-3xl font-extrabold tracking-tight sm:text-4xl">Up and running today</h2>
            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {STEPS.map((s) => (
                <div key={s.n} className="rounded-2xl border border-slate-200/80 p-6">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-indigo-50 text-lg font-bold text-indigo-600">{s.n}</span>
                  <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
                  <p className="mt-1 text-slate-600">{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="pricing" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
          <h2 className="text-center text-3xl font-extrabold tracking-tight sm:text-4xl">Simple monthly plans</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-slate-600">Start with a 14-day free trial of everything. Pick a plan when you are ready.</p>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {plans.map((p, i) => {
              const featured = plans.length === 3 && i === 1;
              return (
                <div key={p.key} className={`flex flex-col rounded-2xl border bg-white p-6 shadow-sm ${featured ? "border-indigo-400 ring-2 ring-indigo-500/20" : "border-slate-200/80"}`}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold">{p.name}</h3>
                    {featured && <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-600">Most popular</span>}
                  </div>
                  {p.blurb && <p className="mt-1 text-sm text-slate-600">{p.blurb}</p>}
                  <div className="mt-5">
                    {p.price_usd ? (
                      <span className="text-4xl font-extrabold tracking-tight">${Number(p.price_usd).toFixed(0)}<span className="text-base font-medium text-slate-500"> / month</span></span>
                    ) : (
                      <span className="text-xl font-semibold text-slate-500">Price coming soon</span>
                    )}
                  </div>
                  <ul className="mt-5 flex-1 space-y-2.5">
                    {p.features.map((f) => (
                      <li key={f} className="flex gap-2 text-sm text-slate-700"><CircleCheck className="mt-0.5 h-4 w-4 flex-none text-indigo-600" />{f}</li>
                    ))}
                  </ul>
                  <Link href="/signup" className={`mt-6 rounded-xl px-4 py-3 text-center text-sm font-semibold ${featured ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white" : "border border-slate-200 text-slate-800 hover:bg-slate-50"}`}>Start free trial</Link>
                </div>
              );
            })}
          </div>
          <p className="mt-6 text-center text-sm text-slate-500">Prices in US dollars. WhatsApp message fees are charged separately by Meta.</p>
        </section>

        <section id="faq" className="border-t border-slate-200/70 bg-white">
          <div className="mx-auto max-w-3xl scroll-mt-20 px-5 py-16">
            <h2 className="text-center text-3xl font-extrabold tracking-tight sm:text-4xl">Questions</h2>
            <div className="mt-8 divide-y divide-slate-200 rounded-2xl border border-slate-200">
              {FAQ.map((f) => (
                <details key={f.q} className="group p-5">
                  <summary className="cursor-pointer list-none font-semibold text-slate-900 marker:hidden">{f.q}</summary>
                  <p className="mt-2 text-slate-600">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="px-5 py-16">
          <div className="mx-auto max-w-5xl rounded-3xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 px-6 py-12 text-center text-white shadow-xl">
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Sell more. Switch less.</h2>
            <p className="mx-auto mt-3 max-w-xl text-white/85">Try every OrchidBird tool free for 14 days.</p>
            <Link href="/signup" className="mt-7 inline-block rounded-xl bg-white px-6 py-3.5 font-semibold text-indigo-700 hover:bg-white/90">Start your free trial</Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/70 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 md:flex-row md:items-start md:justify-between">
          <div>
            <Logo />
            <p className="mt-3 text-sm text-slate-500">Chennai, India · <a href="mailto:hello@orchidbird.com" className="hover:text-slate-800">hello@orchidbird.com</a></p>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
            {SOCIAL.map((s) => (
              <a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer" className="hover:text-slate-900">{s.name}</a>
            ))}
            <Link href="/privacy" className="hover:text-slate-900">Privacy</Link>
            <Link href="/terms" className="hover:text-slate-900">Terms</Link>
            <Link href="/login" className="hover:text-slate-900">Sign in</Link>
          </div>
        </div>
        <p className="pb-8 text-center text-xs text-slate-400">© {new Date().getFullYear()} OrchidBird</p>
      </footer>
    </div>
  );
}
