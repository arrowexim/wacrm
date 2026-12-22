# OrchidBird test report

Tested on https://orchidbird.com, 22 December 2026, in the demo workspace only.
Nothing was sent, paid or deleted, and no payment keys were connected.

## Issues

| # | Module | What's wrong | Steps to see it | Severity | Fixed |
|---|---|---|---|---|---|
| 1 | Store checkout | A product added with the normal Add product form can go in the basket but not be bought: "A product in your basket is no longer for sale." A product with sizes also shows as a single choice. The price is saved on the product, and checkout only looked at the option. | Add a product with a price, turn on a payment method, open checkout as a shopper. | Critical | Yes, checked live |
| 2 | Store prices | A product priced in another currency (₹499) is shown and charged as the same number of dollars ($499). | Add a product with "Sell in" INR. (Found in the code.) | Critical | Yes. Converted with the store's rate; with no rate it stays off the store |
| 3 | Store markets | A new currency starts at 1 per dollar and can be saved like that: $24.50 shows as ₹24.5, and some card services charge that amount. | Markets → add INR → Save. | High | Yes. Today's rate is fetched; an unset rate is never shown or charged |
| 4 | New stores | Every new store opens with ARROW EXIM's hair claims ("100% raw human hair", "Wigs, closures & more") and a promise of free shipping over $500. | New workspace → open its store. | High | Yes, checked live |
| 5 | Contacts | The first click on Create does nothing after typing the phone number. The duplicate check switched the button off at that moment. | Add Contact → type a phone → click Create. | High | Yes |
| 6 | Theme editor | If the store has no saved name, the editor shows "Your store", and saving puts that heading on the live store. | Open the editor on a new store, change anything, save. | High | Yes |
| 7 | Phone layout | Main buttons cut off on Automations, Broadcasts, Contacts, Email campaigns and Notifications. | Open them at 390 px. | Medium | Yes, checked live |
| 8 | Phone layout | Page titles cut to two letters; the store setup guide squashed. | Open Tasks or Store at 390 px. | Medium | Yes, checked live |
| 9 | Header on laptops | Page title cut to one letter; search, "Ask AI" and "How it works" wrap onto two lines. | Open Contacts at about 1280 px. | Medium | Yes |
| 10 | Store basket | Shoppers see the owner's message "Add your WhatsApp number in settings". | Store with no WhatsApp number or checkout → add to basket. | Medium | Yes |
| 11 | Store footer | New stores show Visa, Mastercard, PayPal and Apple Pay before any payment is set up. | Open a new store, scroll down. | Medium | Yes |
| 12 | Sign in | Opening a link while signed out always leads to the home screen after sign-in. | Sign out, open `/settings?tab=whatsapp`, sign in. | Medium | Yes |
| 13 | Whole site | The browser tab icon is broken (`/icon` returns 404), and desktop notifications have no icon. | Open `/login` with the console open. | Medium | Yes |
| 14 | Whole site | A wrong or expired link shows a bare 404 with no way back. | Open `/nope-404`. | Medium | Yes |
| 15 | Whole app | Hair examples shown to every business (Analytics, chat widget message, email, social and store hints, "Lace & caps" expense). | Open those screens in a new workspace. | Medium | Yes |
| 16 | Products | "Cost in" starts as INR in a US dollar workspace. | Add product. | Medium | Yes |
| 17 | WhatsApp bot | A shop link typed as an email address (`https://hello@…`) is sent to buyers. The demo workspace has one saved. | Leads → Get leads shows the warning. | Medium | Yes: the bot no longer sends it. The saved link still needs correcting |
| 18 | Store | Products with no stock can still be bought; the store never says "Sold out". | Found in the code. | High | Yes, checked live. "Sold out" label, no adding to the order, and checkout refuses it. Products whose stock was never counted (made to order) stay on sale |
| 19 | Finance, Daily brief, Ads | Amounts are in rupees, with GST & LUT, in a US dollar workspace. | Open them in the demo workspace. | Medium | Yes, checked live. They use the workspace currency; GST & LUT shows only for rupee workspaces and hair exporters. A connected ad account keeps its own currency |
| 20 | Contacts | The form says the name is required; it is the phone number. A wrong number gives a misleading message. | Add Contact. | Low | Yes |
| 21 | Store product page | An empty "You may also like" box when there is one product; "1 items"; the pay button says PayPal when PayPal is off. | Store with one product. | Low | Yes |
| 22 | Products | Bulk edit shows an inherited price as blank. | Select a product → Bulk edit. | Low | Yes |
| 23 | Settings | Profile shows the role "user" for the owner. The Violet colour also says "The default". | Settings → Your profile / Appearance. | Low | Yes |
| 24 | Store domains | Every customer's page makes an owner-only request that fails (403). | Store → Domains with the console open. | Low | Yes |
| 25 | Help | "1 options" on guide cards. | Open Help. | Low | Yes |
| 26 | Sign up | Sign-up and password reset accept 6 characters; Settings asks for 8. | Compare the forms. | Low | Yes. 8 characters in all three places |
| 27 | Home page | Says "13 tools" but shows 14 cards. The sharing pictures also say 13. | Open `/`. | Low | Yes. The heading counts the cards (14); the sharing pictures and the sign-in picture were redrawn |
| 28 | Store themes | The 18 new palette themes had no photos of their own (404). | Store → Themes. | Medium | Yes: photos added |
| 29 | Hosting | One request returned "503 Service Unavailable". | Not repeatable. | Watch | No: needs the hosting logs |
| 30 | Theme demos | Premium themes promised returns, free delivery, warranties, free extras and discounts in the owner's name. | Open any premium theme demo. | High | Yes. Neutral text in all premium themes, the 18 palette themes and the announcement bars; a test keeps it that way |
| 31 | Ads | A budget for an ad account in a currency without cents (such as yen) was sent to Meta 100 times too high. | Found in the code. | High | Yes |
| 32 | Store orders | An order paid on the store does not lower the stock count, so a product only becomes "Sold out" when the stock is changed by hand or by a connected shop. | Found in the code. | High | Yes, checked live (migration 125 is run). A paid order lowers counted stock; a cancelled or refunded one puts back exactly what it took. Tested on a separate Postgres with 200 orders confirmed at the same moment |
| 33 | Store orders | A paid order could not be cancelled or marked refunded anywhere in the app. | Online store → Orders → open a paid order. | Medium | Yes, checked live. "Mark as refunded" and "Cancel order" buttons (admins). They do not send money back |
| 34 | Store checkout | A buyer could order more than what was left, for example 5 when 2 remained. | Order more than the stock of a counted product. | Medium | Yes. The product page stops at the stock, and the checkout refuses more ("Only 2 left of ..."). Products that are not counted have no limit |

## Decisions made (22 December 2026)

1. Sold-out products stay visible with a "Sold out" label and cannot be ordered, unless their stock is not tracked.
2. Finance, Daily brief and Ads use the workspace currency.
3. Theme demo text makes no promises.
4. Passwords need at least 8 characters everywhere.
5. The home page counts its tool cards: 14.
6. A paid store order lowers the stock, and a cancelled or refunded one puts it back, only for products whose stock is counted.
7. Buyers cannot order more than what is left of a counted product.

## Decisions needed

1. **Supabase:** set the minimum password length to 8 there too (Authentication settings). The app checks it, but Supabase has its own setting.

## What was checked

- Public pages, all main screens, settings and store pages: 1366 px and 390 px.
- The first 18 premium theme demos: 1366 px and 390 px.
- Welcome tour.
- Saving a product, lead, task, quick reply, discount code and invoice.
- Theme editor: Under badge, in the editor and on the live store.
- Storefront: browse, product, basket and checkout up to "Place order"; currency switch.
- Public enquiry and quote pages.
- Internal links in the code.

## Not tested

- Creating a new account (sign-up was opened, not submitted).
- Inbox with real chats, notes, and Instagram or Messenger: nothing is connected in the demo.
- Sending of any kind: broadcasts, templates, email campaigns, social posts, ads.
- Placing an order and what follows it, and all online payments.
- WhatsApp shop sync, and translating a store into another language.
- Saving in bulk edit, automations and flows. The screens open.
- What a teammate with a lower role can see.
- Trial and billing screens: the demo account is free.

## Left in the demo workspace

Items marked SAMPLE: a contact, three closed store orders, a product, a lead, a task, a quick reply, the code SAMPLE10 and invoice INV-0001.
The demo store link, checkout and cash on delivery are on, the Under badge is set to 50, INR and EUR are added,
and the store heading reads "Your store" (from issue 6).
