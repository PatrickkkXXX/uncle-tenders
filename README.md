# Uncle Tenders — table QR menu

Customers scan the QR code on their table, order from their phone, and pay at the counter or with GCash/Maya.
The owner opens `#owner` on the same site to see and manage orders.

## Files
| File | What it is |
|---|---|
| `index.html` | The whole site: customer menu + owner kitchen view. Shop settings (hours, GCash/Maya numbers, PIN, Firebase config) are in the `SHOP` block near the bottom. |
| `img/` | Food photos (`R1.jpg`, `C3.jpg`…). Add a photo named after the item code to use it. |
| `qr.js` | QR code maker used by the owner view (MIT licence, Kazuhiko Arase). |
| `.nojekyll` | Tells GitHub Pages to serve the files as they are. |

## Links
- Menu: `https://<your-username>.github.io/uncle-tenders/`
- Table 5: `https://<your-username>.github.io/uncle-tenders/#table-5`
- Owner view: `https://<your-username>.github.io/uncle-tenders/#owner`

## Updating the site
1. Replace the changed files in this folder.
2. In GitHub Desktop: write a short summary (e.g. "New prices"), click **Commit to main**, then **Push origin**.
3. The live site updates in about a minute.

## Before opening
- [ ] Replace sample flavors, dips, hours, GCash/Maya number and the owner PIN in `index.html`.
- [ ] Connect Firebase so orders reach the owner view from every customer's phone (until then, orders stay in the phone that placed them).
- [ ] Replace AI preview photos with real ones.
- [ ] Print the table QR codes from the owner view **after** the site is live on its GitHub address.
