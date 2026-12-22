# OrchidBird test report

Tested on https://orchidbird.com, 22 December 2026. Demo workspace only.

**Status: in progress.** Public pages are tested. The signed-in modules (listed at the end) still need the demo account signed in.

## Issues

| # | Module | What's wrong | Steps to see it | Severity | Fixed |
|---|---|---|---|---|---|
| 1 | Sign in | A signed-out person who opens a link to a page (a lead, an invoice, a settings tab) is always sent to the home screen after signing in, not to that page. | Sign out, open `/settings?tab=whatsapp`, sign in. | Medium | Yes |
| 2 | Whole site | The browser tab icon is broken: pages point to `/icon`, which returns 404. The file is at `/icon.png`. | Open `/login` with the console open. | Medium | Yes |
| 3 | Notifications | Desktop notifications use the same broken address, so they have no icon. | Settings → notifications → send a test. (Found in the code.) | Low | Yes |
| 4 | Whole site, store, quote and invoice links | An unknown or expired link shows a bare "404: This page could not be found." with no way back and no translation. | Open `/nope-404` or `/c/not-a-token`. | Medium | Yes |
| 5 | Home page | It says "13 tools" but shows 14 tool cards. The sharing pictures also say 13. | Open `/` and count the cards. | Low | No: wording to decide |
| 6 | Hosting | One request to `/theme-demo` returned "503 Service Unavailable" while 4 pages were loading at once. Three later requests were fine. | Not repeatable so far. | Watch | No: needs the hosting logs |

## Checked, no problem found

Each at 1366 px and 390 px wide: home page, sign up, sign in, forgot password, reset password (expired link), privacy, terms, invitation (invalid link). No sideways scrolling, no broken pictures, and every internal link on them opens.

Sign-up was opened but not submitted, because it creates a real account.

## Not tested yet

Onboarding, dashboard, inbox, contacts, leads, buyers, tasks, broadcasts, templates, automations, flows, products, orders, quotations, invoices, store and theme editor, storefront through to checkout, payment settings, WhatsApp shop, chat widget, email campaigns, social posts, ads, settings, help, and the mobile app screens.
