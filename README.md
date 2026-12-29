# Uncle Tenders — table QR ordering

Customers scan the QR code on their table, order from their phone, and pay at the counter or with GCash/Maya.
Staff see orders live on a separate kitchen page that needs a passcode.

## Pages
| Address | Who | What |
|---|---|---|
| `/` | Customers | The menu. Opened from the table QR code, e.g. `/#table-5`. |
| `/kitchen/` | Staff only | Passcode protected, not linked from the menu. Tabs: Orders (live orders + table requests), Sales (revenue, profit, peak hours, closing), Customers (regulars, first-timers, lapsed, stamp cards), Expenses (costs, bills to pay), Stock, Settings (promo banner, wait time, stamp card rules, QR codes, sold out, photos). |

## Hosting (Cloudflare Workers)
The site runs on Cloudflare as one Worker called `uncle-tenders` (account "Pr7531727@gmail.com's Account").
- Pages, scripts, images and `menu.json` are served straight from Cloudflare as static files.
- Everything under `/api/` runs `worker/index.mjs`, which hands it to one Durable Object. Orders, settings, stock, staff, cash and uploaded photos live in that object's built-in SQLite database: every screen sees each save straight away, and two screens saving at once can't overwrite each other.
- Settings are in `wrangler.jsonc`. `.assetsignore` lists the files that must never be published (Worker code, spreadsheets, node_modules).

### Passcode (one-time setup)
The owner passcode is a Cloudflare secret, not a file:
```
npx wrangler secret put OWNER_PASS
```
Type the passcode when asked (use something long, not 1234). It takes effect immediately; no redeploy needed. To change it later, run the same command again.

### Live order updates
The owner, cashier and kitchen screens keep a live line (WebSocket) open to the server. When an order or table request is added or changed, every open screen gets a signal and reloads its order list right then; nothing is downloaded while nothing happens. The top of the screen shows **Live · instant updates**. If the line drops (Wi-Fi blip, a new deploy), the screen checks every few seconds until the line reconnects by itself, so no order is missed. No Ably or other account is needed.

### Free plan limits
The Workers Free plan allows 100,000 API requests a day (pages and images don't count). Staff screens now use very few: one request per order change, not one every 3 seconds. Customers tracking their order on their phone still check every 5 seconds while the tracking screen is open.

## Changing the menu
Use the **Menu** tab on the kitchen page (prices, items, flavors, dips, categories, hours, GCash/Maya numbers). Once you save there, the saved menu is used and `menu.json` is only the starting point.

Originally everything was in `menu.json`: prices, item names, flavors, dips, opening hours (minutes after midnight, so 600 = 10:00 AM and 1320 = 10:00 PM) and the GCash/Maya numbers. Prices are checked on the server from this same file, so customers can't change them.

## Updating the site
1. Change files in this folder (or let Claude save them here).
2. GitHub Desktop → write a short summary → **Commit to main** → **Push origin**.
3. Publish: in this folder run `npm run deploy` (it takes about 20 seconds). Or connect the GitHub repo once in Cloudflare (**Workers & Pages → uncle-tenders → Settings → Builds → Connect**) and every push to main deploys by itself.

To try changes on your computer first: `npm install` once, then `npm run dev` and open http://localhost:8787 (it uses a separate local copy of the data, never the real orders). Put a test passcode in a `.dev.vars` file as `OWNER_PASS=...`; that file is never uploaded.

Live error logs: `npm run logs`.

## Files
- `index.html`, `app.js` — customer menu
- `kitchen/index.html`, `kitchen/*.js` — staff kitchen page (orders, sales, customers, expenses, stock)
- `common.js` — shared drawings and helpers
- `menu.json` — the menu and shop settings
- `worker/api.mjs` — the API: orders, passcode check, sales, stock, staff, cash
- `worker/store.mjs` — where the API saves data (the Durable Object's SQLite database)
- `worker/index.mjs` — Cloudflare entry point: sends `/api/*` to the API, everything else is a static file
- `wrangler.jsonc`, `_headers`, `.assetsignore` — Cloudflare settings, response headers, files kept private
- `img/` — food photos; `qr.js` — QR code maker (MIT licence, Kazuhiko Arase)

## Receipt details
Fill in **Settings → Business details on receipts** (business name, registered name, address, TIN, branch code) from your BIR Form 2303, and tick **VAT-registered** only if you are. Each receipt then shows a receipt number, date, cashier (set per device under Receipt printer), each item with unit price, subtotal, discounts, total, cash and change, the VATable / VAT-exempt / zero-rated / VAT amount lines (VAT-registered only), "Sold to / Address / TIN" lines, and "This document is not valid for claim of input tax". It is not a BIR-registered invoice.

## Senior citizen and PWD discount
In **Take payment**, tap **Senior citizen** or **PWD**, check their ID and type the ID number (name is optional). For a group, set how many people share the order and how many have an ID; the discount is 20% of their share. If your business is VAT-registered, tick **Settings → Senior citizen and PWD discount → VAT-registered** so their share also skips the 12% VAT. The receipt shows the discount, the ID number and a signature line, and the monthly sales file has a **Senior & PWD** sheet listing every one.

## The four pages
| Page | Address | Passcode | For |
|---|---|---|---|
| Menu | `/` | none | Customers |
| Owner | `/owner/` | your `OWNER_PASS` | Everything: orders, sales, customers, expenses, stock, menu, staff and pay, settings |
| Kitchen | `/kitchen/` | kitchen passcode | Big order tickets (no prices): Start → Ready → Served, time clock |
| Cashier | `/cashier/` | cashier passcode | Orders with paid / not paid, take payment, receipts, stock counts, sold out, time clock, printer |

Set the kitchen and cashier passcodes on the owner page: **Settings → Passcodes**. Your owner passcode also opens the kitchen and cashier pages.

## Staff time clock
Kitchen page → **Staff**. First set a **manager PIN**, then add employees (name, job, pay per day or per hour, and a 4–6 digit PIN). Employees tap their name and type their PIN to time in and out. With the manager PIN you see hours, days and estimated pay (1st–15th, 16th–end, week or month), fix forgotten time-outs, add shifts and download the timesheet to Excel. Pay is an estimate: no overtime, holiday pay or deductions.

## Expenses: categories, suppliers, receipt photos
When adding an expense (owner **Expenses** tab, or cashier **Cash drawer → + Expense**), tap a **Category** button and, if you like, a **Supplier** button (e.g. ISECO, Savemore). For a new supplier, type the name in the box under the buttons; it becomes a button for next time. **Take photo of receipt** attaches a picture of the receipt (the owner can also add one later from the expenses list with **+ Add photo**, and open it with **View**).
Owner → Expenses → **Edit categories and suppliers** changes the buttons. The first 8 categories each have their own color in the charts.
The owner's Expenses tab shows the biggest category and top supplier for the month, a bar chart of where the money went, the last 6 months by category (tap a month to open it), and totals by supplier. The monthly Excel file has Supplier and Receipt photo columns and a **By supplier** sheet.

## Monthly downloads (Excel)
On the kitchen page, **Sales**, **Expenses** and **Stock** each have a **Download month (Excel)** button. Pick the month and an .xlsx file downloads (on iPad, choose "Save to Files").
- Sales: summary, each day, items sold, and every order.
- Expenses: every expense for the month, totals by category, and bills not paid yet.
- Stock: start and end amount for each item, restocks, what orders used, waste, and every change. Stock history for this file is saved from the day this update went live.

## Printing receipts (iPad)
1. Install the free **Bluefy** browser from the App Store.
2. Open `https://<your-site>/kitchen/` in Bluefy and log in.
3. Settings → Receipt printer → method **Bluetooth** → **Connect printer** → pick the OC-58IIH → **Print a test**.
4. On an order, **Take payment** marks it paid, shows the change, prints the receipt and opens the cash drawer (only if the drawer cable is plugged into the printer).
5. **Open the cash drawer automatically** (Settings → Receipt printer): *every receipt*, *cash payments only*, or *off* (then use the **Open drawer** button). You can also untick "Open cash drawer" on a single payment.
