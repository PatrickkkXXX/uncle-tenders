# Uncle Tenders — table QR ordering

Customers scan the QR code on their table, order from their phone, and pay at the counter or with GCash/Maya.
Staff see orders live on a separate kitchen page that needs a passcode.

## Pages
| Address | Who | What |
|---|---|---|
| `/` | Customers | The menu. Opened from the table QR code, e.g. `/#table-5`. |
| `/kitchen/` | Staff only | Passcode protected, not linked from the menu. Tabs: Orders (live orders + table requests), Sales (revenue, profit, peak hours, closing), Customers (regulars, first-timers, lapsed, stamp cards), Expenses (costs, bills to pay), Stock, Settings (promo banner, wait time, stamp card rules, QR codes, sold out, photos). |

## One-time setup on Netlify
1. Netlify → your site → **Site configuration → Environment variables → Add a variable**.
2. Key: `OWNER_PASS`. Value: the kitchen passcode (use something long, not 1234). Save.
3. **Deploys → Trigger deploy → Deploy site** so the new passcode is used.

Orders, settings and uploaded photos are stored in Netlify Blobs (built into Netlify, nothing else to sign up for).

## Changing the menu
Use the **Menu** tab on the kitchen page (prices, items, flavors, dips, categories, hours, GCash/Maya numbers). Once you save there, the saved menu is used and `menu.json` is only the starting point.

Originally everything was in `menu.json`: prices, item names, flavors, dips, opening hours (minutes after midnight, so 600 = 10:00 AM and 1320 = 10:00 PM) and the GCash/Maya numbers. Prices are checked on the server from this same file, so customers can't change them.

## Updating the site
1. Change files in this folder (or let Claude save them here).
2. GitHub Desktop → write a short summary → **Commit to main** → **Push origin**.
3. Netlify redeploys automatically in about a minute.

## Files
- `index.html`, `app.js` — customer menu
- `kitchen/index.html`, `kitchen/*.js` — staff kitchen page (orders, sales, customers, expenses, stock)
- `common.js` — shared drawings and helpers
- `menu.json` — the menu and shop settings
- `netlify/functions/api.mjs` — order storage and passcode check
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
