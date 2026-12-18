# Restore points

Saved versions of the live site (`main`) you can roll back to.
Newest first. To roll back, ask Claude: "revert live to restore point <commit>".
(Claude reverts with new commits on top, so nothing in history is lost.)

| Date pushed live | Commit | What it is |
|---|---|---|
| 2026-12-18 | 4ec1b1a | 3-Month Plan reorders: 2-week gap, dose choice, reminders, auto-orders held for confirmation, admin Cancel plan (revert to f1ad7d7 to undo) |
| 2026-12-18 (plan prepaid) | `9e028d7` | 3-Month Plan months 2–3 show as Prepaid / paid with the plan order, in Admin and for customers; their payment status follows month 1 automatically. Revert to `0455414` to undo. |
| 2026-12-18 (stock fix) | `b9bf002` | Stock now goes down when a client places an order and back up when an order is cancelled (backend fix; needs the backend rebuilt). Revert to `b5eec60` to undo. |
| 2026-12-18 | `49aa498` | GLP 3-Month Plan: reduced GLP price only when 3 months are prepaid (one vial + kit ships per month, $8 shipping per shipment, no coupons); month to month at full price; months 2–3 saved as "scheduled" orders. Revert to `6a95370` to undo; plan orders already placed keep their scheduled months. |
| 2026-12-17 (client name only) | `19fc564` | COA auto-blur narrowed to the client name; older blurs redone automatically, hand-drawn areas kept. |
| 2026-12-17 (blur) | `1adb932` | COAs auto-blurred (client details, lab verify info, QR codes); originals admin-only; Edit blur editor in Product Media. Revert to `49a421e` to undo; already-blurred COAs stay blurred, but new uploads would no longer be blurred. |
| 2026-12-17 (later) | `cd31088` | White COA QR codes (White QR / White SVG downloads in Product Media) for dark labels. Revert to `f206912` to undo. |
| 2026-12-17 | `187f416` | COA library: public /coa page, one page per COA at /coa/<code>, QR code per COA in admin Product Media, printable QR label sheets. Revert to `60a2153` to undo. |
| 2026-12-14 (later) | `d5781c7` | Fix black screen after login in the Client Portal (hook placed after an early return in the checkout-fixes release). |
| 2026-12-14 | `ec04f2b` | Checkout fixes: Review-order bar hides over checkout, payment screen opens at the top, auto-return to store after "Payment completed", Purchase History grouped by order number. Revert to `348dc39` to undo. |
| 2026-12-13 (later) | `e0eb46d` | Product Media uploads (product cards, info cards, COAs) in desktop + mobile admin; restored readable mobile tile labels and expired-login redirect. |
| 2026-12-13 | `d489fa7` | Redesign as first pushed live, before Product Media. Revert to this to undo the Product Media changes. |
| 2026-12-13 | `c3791b6` | Landing redesign: motion hero, gym photos, animated logo, head-turn hero video. |
| before 2026-12-13 | `e9a349e` | **Pre-redesign live site.** Original landing page + persistent cart button in the Client Portal. Revert to this to undo the redesign. |

## Rolling back by hand

```bash
git checkout main && git pull
git revert --no-edit e9a349e..HEAD   # undo everything after the pre-redesign site
git push origin main
```
