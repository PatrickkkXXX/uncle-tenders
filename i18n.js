/* English / Tagalog switch for the customer menu.
   The page is written in English; when Tagalog is on, visible text is swapped using the phrases below.
   Item names, flavors and dips are never translated (they are marked data-notr). */
(function () {
  let lang = "en";
  try { lang = localStorage.getItem("ut-lang") || ""; } catch (e) {}
  if (!lang) { const n = (navigator.language || "").toLowerCase(); lang = n.startsWith("fil") || n.startsWith("tl") ? "tl" : "en"; }
  window.LANG = lang;
  document.documentElement.lang = lang === "tl" ? "fil" : "en";
  window.setLang = (l) => { try { localStorage.setItem("ut-lang", l); } catch (e) {} location.reload(); };

  const EX = {
    "Golden boneless chicken in rice meals, flock boxes and barkada bundles. Order from your phone, pay at the counter or online, and we bring it hot.": "Golden boneless chicken sa rice meals, flock boxes at barkada bundles. Mag-order gamit ang phone mo, magbayad sa counter o online, at dadalhin namin nang mainit.",
    "See the menu": "Tingnan ang menu", "My stamp card": "Aking stamp card", "Track my order": "Tingnan ang order ko", "Order your last one again": "I-order ulit ang huli",
    "We're not taking online orders right now. Please order at the counter.": "Hindi muna kami tumatanggap ng online order. Sa counter na lang po mag-order.",
    "Feeding a group?": "Marami kayo?", "Tell us how many and how hungry. We build the cheapest mix of bundles that covers everyone.": "Ilan kayo at gaano kagutom? Gagawin namin ang pinakasulit na combo ng bundles para sa lahat.",
    "people": "katao", "Snacking": "Pang-merienda", "Regular": "Sakto lang", "Search the menu": "Hanapin sa menu", "Loading the menu…": "Nilo-load ang menu…",
    "Boneless fried chicken, rice meals, flock boxes and barkada bundles.": "Boneless fried chicken, rice meals, flock boxes at barkada bundles.",
    "How to order": "Paano mag-order", "Scan the QR code on your table, pick your food, then pay at the counter or with GCash or Maya. We'll bring it to your table.": "I-scan ang QR code sa mesa, pumili ng pagkain, tapos magbayad sa counter o sa GCash o Maya. Dadalhin namin sa mesa ninyo.",
    "Hours": "Oras", "Find us": "Puntahan kami", "What's your table number?": "Anong number ng mesa mo?", "It's on the sign on your table.": "Nakasulat ito sa karatula sa mesa mo.", "Please type your table number so we can bring your food.": "Pakilagay ang number ng mesa mo para maihatid namin ang pagkain.", "Tap me!": "Pindutin mo ako!", "Drag to move · right-click or two fingers to tilt and turn": "I-drag para gumalaw · dalawang daliri para ikiling at iikot", "Show my route": "Ipakita ang daan ko", "Directions in Google Maps": "Direksyon sa Google Maps", "Car": "Kotse", "Motorcycle": "Motor", "Walk": "Lakad", "Commute": "Commute", "Address": "Address",
    "Finding where you are…": "Hinahanap kung nasaan ka…", "Here's your route. Tap Directions in Google Maps for turn-by-turn navigation.": "Ito ang daan mo. I-tap ang Direksyon sa Google Maps para sa step-by-step na gabay.",
    "Location is turned off for this page. Allow it in your browser, or use Directions in Google Maps.": "Naka-off ang location para sa page na ito. Payagan ito sa browser, o gamitin ang Direksyon sa Google Maps.", "Couldn't find your location. Use Directions in Google Maps instead.": "Hindi mahanap ang location mo. Gamitin na lang ang Direksyon sa Google Maps.", "Call staff": "Tawagin ang staff", "What do you need?": "Ano ang kailangan ninyo?", "Water": "Tubig", "Utensils": "Kubyertos", "The bill": "Bill na po", "Call a staff member": "Tumawag ng staff", "Close": "Isara",
    "Rice meals from ₱175": "Rice meals mula ₱175", "Order right from your table": "Mag-order mismo sa mesa mo", "Pay at the counter or with GCash and Maya": "Magbayad sa counter o sa GCash at Maya", "Watch your order go from fryer to table": "Subaybayan ang order mo mula fryer hanggang mesa",
    "Best value per piece": "Pinakasulit kada piraso", "Sold out": "Ubos na", "Choose": "Pumili", "+ Add": "+ Idagdag", "Best seller": "Best seller", "Most ordered today": "Patok ngayon",
    "Best sellers": "Mga best seller", "What everyone's ordering this week": "Ito ang patok ngayong linggo",
    "Try chicken, fries, mac or Coke.": "Subukan ang chicken, fries, mac o Coke.", "Added": "Naidagdag", "Updated": "Na-update",
    "Pick a flavor": "Pumili ng flavor", "Pick a dip": "Pumili ng dip", "Note for the kitchen": "Paalala sa kusina", "optional": "opsyonal", "Extra crispy, sauce on the side…": "Extra crispy, hiwalay ang sauce…", "out": "ubos",
    "Bundles are sold out right now.": "Ubos na ang bundles ngayon.", "Rice for everyone": "Kanin para sa lahat", "1.5 L Coke per 4 people": "1.5 L Coke kada 4 na tao", "Add this to my order": "Idagdag sa order ko", "Added. Pick flavors for each box": "Naidagdag. Pumili ng flavors sa bawat box",
    "Your order": "Ang order mo", "Your box is empty": "Wala pang laman ang order mo", "Pick something from the menu.": "Pumili ka muna sa menu.", "Browse the menu": "Tingnan ang menu", "Sold out, please remove": "Ubos na, pakitanggal",
    "Pick flavors and dips": "Pumili ng flavors at dips", "Edit": "Baguhin", "Complete the meal": "Kumpletuhin ang kain", "Splitting the bill?": "Hahatiin ang bayad?", "Just me": "Ako lang", "Total": "Kabuuan",
    "Online ordering is paused. Order at the counter": "Naka-pause ang online order. Sa counter po mag-order", "Finish your choices first": "Tapusin muna ang pagpili",
    "Table number": "Numero ng mesa", "Which table are you at? It's on the QR stand.": "Anong table kayo? Nakasulat sa QR stand.", "Name for the order": "Pangalan para sa order", "So we can call you": "Para matawag ka namin", "Add a name so we can call you": "Maglagay ng pangalan para matawag ka namin",
    "Pick up at": "Kukunin ng", "ASAP": "Agad", "Use an 11-digit PH number like 0917 123 4567": "Gumamit ng 11-digit na numero, hal. 0917 123 4567", "How will you pay?": "Paano ka magbabayad?", "Pay at the counter": "Magbayad sa counter", "Cash or card": "Cash o card", "Cash, card or QR": "Cash, card o QR", "Pay now with your phone": "Magbayad na gamit ang phone",
    "Allergies, extra crispy, separate bags…": "Allergies, extra crispy, hiwalay na supot…", "Stamp card reward": "Reward sa stamp card", "Sending to the kitchen…": "Pinapadala sa kusina…",
    "Received": "Natanggap", "Preparing": "Inihahanda", "Ready": "Handa na", "Completed": "Tapos na", "Order received": "Natanggap ang order", "The kitchen has your order.": "Nasa kusina na ang order mo.", "Frying now": "Piniprito na", "Your chicken is in the fryer.": "Nasa fryer na ang chicken mo.",
    "Coming to your table": "Papunta na sa mesa mo", "Ready at the counter": "Handa na sa counter", "Hot and on its way to you.": "Mainit-init at papunta na sa iyo.", "Enjoy!": "Kain na!", "Salamat for eating at Uncle Tenders.": "Salamat sa pagkain sa Uncle Tenders!", "Order cancelled": "Kinansela ang order", "Please ask our staff at the counter.": "Magtanong po sa staff sa counter.",
    "Pick-up orders are paid with GCash or Maya first. We start cooking once your payment is confirmed.": "Ang pick-up order ay binabayaran muna sa GCash o Maya. Sisimulan naming lutuin kapag nakumpirma na ang bayad mo.",
    "Checking your payment": "Sinusuri ang bayad mo", "Your order goes to the kitchen as soon as we confirm your payment.": "Mapupunta sa kusina ang order mo pagkakumpirma namin ng bayad.", "Waiting for your payment": "Hinihintay ang bayad mo",
    "We didn't receive a payment reference in time. If you already paid, please show your receipt at the counter.": "Hindi namin natanggap ang reference ng bayad sa tamang oras. Kung nakabayad ka na, ipakita ang resibo sa counter.",
    "Order saved. Pay now so we can start cooking": "Naka-save ang order. Magbayad na para masimulan naming lutuin", "Payment confirmed. Your order is in the kitchen": "Kumpirmado ang bayad. Nasa kusina na ang order mo",
    "Pick-up orders are paid with GCash or Maya.": "Ang pick-up order ay binabayaran sa GCash o Maya.", "Online payment isn't available right now. Please order at the counter.": "Hindi available ang online na bayad ngayon. Sa counter po mag-order.",
    "Add more to this order": "Magdagdag sa order na ito", "Extra to pay": "Dagdag na babayaran", "How will you pay for the extra items?": "Paano mo babayaran ang dagdag?", "Cancel adding": "Huwag nang magdagdag",
    "Pick the extra items from the menu. They go with your first order, under the same name.": "Pumili ng dagdag sa menu. Isasama ito sa una mong order, sa parehong pangalan.",
    "That reference number was already used. Please check your receipt.": "Nagamit na ang reference number na iyan. Pakitingnan ang resibo mo.", "That order is already finished. Please place a new order.": "Tapos na ang order na iyan. Mag-order na lang ulit.", "Could not add. Please try again": "Hindi naidagdag. Subukan ulit",
    "Paid": "Bayad na", "Thank you! Payment confirmed.": "Salamat! Kumpirmado ang bayad.", "Payment sent": "Naipadala ang bayad", "Copy number": "Kopyahin ang numero", "Add the reference number so we can match your payment": "Ilagay ang reference number para ma-match namin ang bayad mo", "I've paid · send reference": "Nakapagbayad na · ipadala ang reference",
    "We couldn't reach the kitchen": "Hindi namin naabot ang kusina", "Your order was not sent. Please show this to our staff at the counter, or try again.": "Hindi naipadala ang order mo. Ipakita ito sa staff sa counter, o subukan ulit.",
    "You earned a stamp on your card.": "Nakakuha ka ng stamp sa card mo.", "You'll get a stamp once the kitchen starts your order.": "Makakakuha ka ng stamp kapag sinimulan na ng kusina ang order mo.", "How was your food?": "Kumusta ang pagkain?", "Anything we should know? (optional)": "May gusto ka bang sabihin? (opsyonal)", "Send rating": "Ipadala ang rating", "Thanks for rating us!": "Salamat sa rating!",
    "Payment": "Bayad", "Pay at counter": "Bayad sa counter", "Order something else": "Mag-order pa", "Try sending again": "Subukang ipadala ulit", "Back to menu": "Bumalik sa menu",
    "Number copied": "Nakopya ang numero", "Could not copy. Long-press to copy instead": "Hindi makopya. Pindutin nang matagal para kopyahin", "Reference sent": "Naipadala ang reference", "Could not send. Show your receipt at the counter": "Hindi naipadala. Ipakita ang resibo sa counter", "Salamat for the rating!": "Salamat sa rating!", "Could not send. Try again": "Hindi naipadala. Subukan ulit", "Order sent to the kitchen": "Naipadala sa kusina ang order",
    "That reward isn't available anymore.": "Hindi na available ang reward na iyan.", "Online ordering is paused. Please order at the counter.": "Naka-pause ang online order. Sa counter po mag-order.", "Something in your order just sold out. Please check your order.": "May naubos sa order mo. Pakitingnan ulit.", "Please add your table number.": "Pakilagay ang table number.", "Please add your name.": "Pakilagay ang pangalan mo.", "Please check your mobile number.": "Pakitingnan ang mobile number mo.", "Payment confirmed": "Kumpirmado ang bayad",
    "Your mobile number": "Mobile number mo", "Show my stamps": "Ipakita ang stamps ko", "Check another number": "Ibang numero", "Could not load your card": "Hindi ma-load ang card mo",
    "Got it! A staff member is coming.": "Sige po! Papunta na ang staff.", "Could not send. Please wave at our staff": "Hindi naipadala. Kumaway na lang po sa staff",
    "The menu could not load": "Hindi ma-load ang menu",
    "Our staff is bringing it to your table.": "Dinadala na ng staff sa mesa mo.", "Please get it at the counter.": "Pakikuha po sa counter.", "Got it": "Sige", "Check your connection and refresh the page.": "Tingnan ang internet at i-refresh ang page.",
  };
  const RX = [
    [/^Open until (.+)$/, "Bukas hanggang $1"], [/^Closed, opens (.+)$/, "Sarado, magbubukas ng $1"], [/^Open daily (.+) to (.+)$/, "Bukas araw-araw, $1 hanggang $2"], [/^Daily, (.+) to (.+)$/, "Araw-araw, $1 hanggang $2"],
    [/^(.+) · ₱(\d+) per piece$/, "$1 · ₱$2 kada piraso"], [/^(₱[\d,]+) per piece$/, "$1 kada piraso"], [/^You're at table (.+)$/, "Nasa table $1 ka"], [/^Usual wait: about (\d+) min$/, "Karaniwang hintay: mga $1 minuto"],
    [/^(\d+) in order$/, "$1 sa order"], [/^Nothing called “(.*)” yet$/, "Walang “$1” sa menu"], [/^(.+) added$/, "Naidagdag: $1"],
    [/^Pick (\d+) flavors$/, "Pumili ng $1 flavors"], [/^Pick (\d+) dips$/, "Pumili ng $1 dips"], [/^Pick (\d+) more flavors?$/, "Pumili pa ng $1 flavor"], [/^Pick (\d+) more dips?$/, "Pumili pa ng $1 dip"],
    [/^Add · (.+)$/, "Idagdag · $1"], [/^Update · (.+)$/, "I-update · $1"], [/^(\d+) dips max, remove one first$/, "Hanggang $1 dips lang, magtanggal muna ng isa"],
    [/^(₱[\d,]+) each · (\d+) pcs$/, "$1 bawat isa · $2 pcs"], [/^(₱[\d,]+) each$/, "$1 bawat isa"], [/^View order · (\d+) items?$/, "Tingnan ang order · $1"],
    [/^Place order · (.+)$/, "I-order · $1"], [/^Tomorrow (.+)$/, "Bukas, $1"], [/^Pick up (.+)$/, "Kukunin $1"],
    [/^optional · earn a stamp on orders of (₱[\d,]+)\+$/, "opsyonal · may stamp sa order na $1 pataas"], [/^You have (\d+) rewards?! Use one for (₱[\d,]+) off this order\.$/, "May $1 reward ka! Gamitin ang isa para sa $2 na bawas sa order na ito."], [/^(\d+) of (\d+) stamps so far\.$/, "$1 sa $2 stamps na."],
    [/^Adding to order #(\S+)$/, "Idinadagdag sa order #$1"], [/^Add to order #(\S+)$/, "Idagdag sa order #$1"], [/^Add to order #(\S+) · (₱[\d,.]+)$/, "Idagdag sa order #$1 · $2"], [/^Pick the extra items, then open your order to add them to #(\S+)$/, "Pumili ng dagdag, tapos buksan ang order mo para idagdag sa #$1"], [/^Added to order #(\S+) as #(\S+)$/, "Naidagdag sa order #$1 bilang #$2"], [/^Add-on #(\S+) · (₱[\d,.]+) · (.+)$/, "Dagdag #$1 · $2 · $3"],
    [/^We start cooking once your payment is confirmed\. Please pay within (\d+) minutes\.$/, "Sisimulan naming lutuin kapag nakumpirma na ang bayad. Pakibayaran sa loob ng $1 minuto."], [/^Show order (.+) at the counter\.$/, "Ipakita ang order $1 sa counter."], [/^Tell the cashier order (.+?)( \(table (.+)\))? and pay (₱[\d,]+)\. Cash, card or QR \(GCash, Maya, bank app\)\.$/, (m, no, _t, tb, amt) => `Sabihin sa cashier ang order ${no}${tb ? ` (table ${tb})` : ""} at magbayad ng ${amt}. Cash, card o QR (GCash, Maya, bank app).`],
    [/^(.+) reference (.+)\. We'll confirm it shortly\.$/, "$1 reference $2. Kukumpirmahin namin agad."], [/^Pay (₱[\d,]+) with (.+)$/, "Magbayad ng $1 sa $2"], [/^Send to (.+)$/, "Ipadala sa $1"], [/^Reference number from your (.+) receipt$/, "Reference number mula sa $1 receipt mo"],
    [/^Note: (.*)$/, "Paalala: $1"], [/^Order update: (.+)$/, (m, s) => "Update sa order: " + (EX[s] || s)],
    [/^Get a stamp for every order of (₱[\d,]+) or more\. Collect (\d+) stamps and get (₱[\d,]+) off your next order\.$/, "May stamp sa bawat order na $1 pataas. Kumpletuhin ang $2 stamps para sa $3 na bawas sa susunod mong order."],
    [/^(\d+) of (\d+) stamps$/, "$1 sa $2 stamps"],
    [/^Keep this page open\. Your screen will stay on, and this phone will ring when your order is ready\.( Turn your volume up\.)?$/, (m, v) => "Huwag isara ang page na ito. Mananatiling bukas ang screen, at tutunog ang phone mo kapag handa na ang order." + (v ? " Lakasan ang volume." : "")],
    [/^Tap once so this phone can ring\. Then keep this page open\.( If you close it, we'll text you instead\.)?$/, (m, x) => "I-tap nang isang beses para makatunog ang phone. Tapos huwag isara ang page na ito." + (x ? " Kapag isinara mo, ite-text ka na lang namin." : "")], [/^You have (\d+) rewards? worth (₱[\d,]+) off each\. Use it at checkout with this number\.$/, "May $1 reward ka na tig-$2 ang bawas. Gamitin sa checkout gamit ang numerong ito."],
    [/^(\d+) more stamps? to get (₱[\d,]+) off\.$/, "$1 pang stamp para sa $2 na bawas."], [/^Stamps are added when the kitchen starts an order of (₱[\d,]+) or more placed with this number\.$/, "Nadadagdag ang stamp kapag sinimulan ng kusina ang order na $1 pataas gamit ang numerong ito."],
  ];
  function tr(s) {
    if (lang !== "tl" || !s) return s;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = m[2];
    if (!core) return s;
    let out = EX[core];
    if (out === undefined) for (const [re, f] of RX) { if (re.test(core)) { out = core.replace(re, f); break; } }
    return out === undefined ? s : m[1] + out + m[3];
  }
  window.T = tr;
  if (lang !== "tl") return;
  const ATTRS = ["placeholder", "aria-label", "title"];
  const skip = (el) => el.closest && el.closest("[data-notr],script,style");
  function walk(n) {
    if (n.nodeType === 3) { if (n.parentElement && skip(n.parentElement)) return; const v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; return; }
    if (n.nodeType !== 1 || skip(n)) return;
    for (const a of ATTRS) { const v = n.getAttribute(a); if (v) { const t = tr(v); if (t !== v) n.setAttribute(a, t); } }
    for (const c of n.childNodes) walk(c);
  }
  const start = () => { walk(document.body); new MutationObserver((ms) => { for (const m of ms) { if (m.type === "characterData") walk(m.target); else m.addedNodes.forEach(walk); } }).observe(document.body, { childList: true, subtree: true, characterData: true }); };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
