# Bechedaw.com API Security & Regression Test Checklist

Base URL (local macOS avoiding AirPlay on 5000): `http://localhost:5001`

Set tokens first after signing in via Better Auth:

```bash
# Replace with seeded demo credentials
sign_in() {
  local email="$1" pass="$2" jar="$3"
  curl -s -c "$jar" -X POST http://localhost:5001/api/auth/sign-in/email \
    -H "Content-Type: application/json" \
    -H "Origin: http://localhost:3000" \
    -d "{\"email\":\"$email\",\"password\":\"$pass\"}" > /dev/null
  curl -s -b "$jar" http://localhost:5001/api/auth/token \
    | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).token)"
}

ADMIN_TOKEN=$(sign_in "<ADMIN_EMAIL>" "<ADMIN_PASSWORD>" /tmp/admin.cj)
SELLER_TOKEN=$(sign_in "seller1@bechedaw.demo" "DemoSeller1" /tmp/seller1.cj)
SELLER2_TOKEN=$(sign_in "seller2@bechedaw.demo" "DemoSeller1" /tmp/seller2.cj)
PENDING_TOKEN=$(sign_in "pending@bechedaw.demo" "DemoSeller1" /tmp/pending.cj)
BUYER_TOKEN=$(sign_in "buyer1@bechedaw.demo" "DemoBuyer1" /tmp/buyer1.cj)
BUYER2_TOKEN=$(sign_in "buyer2@bechedaw.demo" "DemoBuyer1" /tmp/buyer2.cj)
```

---

## 1. 401 Unauthenticated

```bash
# Missing token -> 401
curl -i http://localhost:5001/api/me
curl -i http://localhost:5001/api/orders/my
curl -i http://localhost:5001/api/seller/listings
curl -i http://localhost:5001/api/admin/users

# Invalid / tampered token -> 401
curl -i -H "Authorization: Bearer invalid.jwt.token" http://localhost:5001/api/me
```

## 2. 403 Forbidden (Role & Self/Admin Guards)

```bash
# Buyer hitting admin endpoint -> 403
curl -i -H "Authorization: Bearer $BUYER_TOKEN" http://localhost:5001/api/admin/analytics

# Seller hitting admin endpoint -> 403
curl -i -H "Authorization: Bearer $SELLER_TOKEN" http://localhost:5001/api/admin/listings

# Admin placing an order -> 403
curl -i -X POST http://localhost:5001/api/orders \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"listingId":"<LISTING_ID>","shippingAddress":{"fullName":"Admin","phone":"01700000000","address":"Road 1","city":"Dhaka","postalCode":"1205"}}'

# Strict profile tampering -> 400
curl -i -X PATCH http://localhost:5001/api/profile \
  -H "Authorization: Bearer $BUYER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"role":"admin"}'

# Better Auth /update-user restricted field -> 403
curl -i -b /tmp/buyer1.cj -X POST http://localhost:5001/api/auth/update-user \
  -H "Content-Type: application/json" \
  -H "Origin: http://localhost:3000" \
  -d '{"role":"admin"}'
```

## 3. Pending Seller Blocked (`403 Seller account pending approval`)

```bash
curl -i -H "Authorization: Bearer $PENDING_TOKEN" http://localhost:5001/api/seller/listings
curl -i -H "Authorization: Bearer $PENDING_TOKEN" http://localhost:5001/api/seller/orders
curl -i -H "Authorization: Bearer $PENDING_TOKEN" http://localhost:5001/api/seller/payments
curl -i -H "Authorization: Bearer $PENDING_TOKEN" http://localhost:5001/api/seller/analytics
```

Expected: `403` with `{"success":false,"message":"Seller account pending approval"}`.

## 4. Ownership Checks (`403`)

```bash
# Seller 2 trying to edit or delete Seller 1's listing -> 403
curl -i -X PUT http://localhost:5001/api/seller/listings/<SELLER1_LISTING_ID> \
  -H "Authorization: Bearer $SELLER2_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"price":1}'

# Buyer 2 reading Buyer 1's order -> 403
curl -i -H "Authorization: Bearer $BUYER2_TOKEN" \
  http://localhost:5001/api/orders/<BUYER1_ORDER_ID>

# Buyer 2 cancelling Buyer 1's order -> 403
curl -i -X PATCH http://localhost:5001/api/orders/<BUYER1_ORDER_ID>/cancel \
  -H "Authorization: Bearer $BUYER2_TOKEN"

# Seller buying their own listing -> 403
curl -i -X POST http://localhost:5001/api/orders \
  -H "Authorization: Bearer $SELLER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"listingId":"<SELLER1_LISTING_ID>","shippingAddress":{"fullName":"Self","phone":"01700000000","address":"Road 1","city":"Dhaka","postalCode":"1205"}}'

# User marking another user's notification read -> 403
curl -i -X PATCH http://localhost:5001/api/notifications/<OTHER_USER_NOTIF_ID>/read \
  -H "Authorization: Bearer $BUYER_TOKEN"
```

## 5. Duplicate Payment Protection & Server-Side Pricing

1. Tampered `amount` on `POST /api/orders` is ignored — DB `listing.price` is stored.
2. `POST /api/payments/checkout` accepts only `{ orderId }`. Calling it again while a Stripe session is `open` returns the same `url` (`reused: true`).
3. MongoDB unique partial index `payments_one_paid_per_order` guarantees only **one** `status: "paid"` payment can exist per `orderId` (a second insert fails with `E11000`).
4. Attempting checkout on an already-paid/confirmed order returns `409`.
5. No manual mark-paid route exists (`PATCH /api/admin/orders/:id/mark-paid` → `404`).

```bash
curl -i -X POST http://localhost:5001/api/payments/checkout \
  -H "Authorization: Bearer $BUYER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"orderId":"<ALREADY_PAID_ORDER_ID>"}'   # expect 409

curl -i -X PATCH http://localhost:5001/api/admin/orders/<ORDER_ID>/mark-paid \
  -H "Authorization: Bearer $ADMIN_TOKEN"      # expect 404
```

## 6. Webhook Signature & Idempotency

```bash
# Missing signature -> 400
curl -i -X POST http://localhost:5001/api/payments/webhook \
  -H "Content-Type: application/json" \
  -d '{}'

# Invalid signature -> 400
curl -i -X POST http://localhost:5001/api/payments/webhook \
  -H "Content-Type: application/json" \
  -H "stripe-signature: t=1,v1=invalid" \
  -d '{"id":"evt_test"}'

# Local Stripe CLI forwarding
stripe listen --forward-to localhost:5001/api/payments/webhook

# After paying with 4242 4242 4242 4242, replay verify -> alreadyProcessed: true
curl -i -H "Authorization: Bearer $BUYER_TOKEN" \
  "http://localhost:5001/api/payments/verify?session_id=<CHECKOUT_SESSION_ID>"
```

## 7. Duplicate Review Blocked (`409`)

```bash
# Review on shipped (not delivered) order -> 409
curl -i -X POST http://localhost:5001/api/reviews \
  -H "Authorization: Bearer $BUYER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"orderId":"<SHIPPED_ORDER_ID>","rating":5,"comment":"Too early to review"}'

# Second review on same delivered order -> 409 (guarded by reviews_order_unique)
curl -i -X POST http://localhost:5001/api/reviews \
  -H "Authorization: Bearer $BUYER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"orderId":"<ALREADY_REVIEWED_ORDER_ID>","rating":5,"comment":"Duplicate review attempt"}'
```

## 8. Refund Flow & Idempotency

```bash
# Buyer requests refund on confirmed/shipped order -> 200 (repeat -> 409)
curl -i -X POST http://localhost:5001/api/orders/<CONFIRMED_ORDER_ID>/refund-request \
  -H "Authorization: Bearer $BUYER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"reason":"Product arrived damaged compared to photos."}'

# Admin approves refund (calls Stripe refund, marks order & payment refunded, relists listing) -> 200
curl -i -X PATCH http://localhost:5001/api/admin/orders/<CONFIRMED_ORDER_ID>/refund \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"note":"Verified damage photos"}'

# Repeat refund approval -> 200 with alreadyRefunded: true (no double refund)
curl -i -X PATCH http://localhost:5001/api/admin/orders/<CONFIRMED_ORDER_ID>/refund \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# Admin rejects a pending refund request -> 200 (repeat -> 409)
curl -i -X PATCH http://localhost:5001/api/admin/orders/<OTHER_REFUND_REQ_ORDER_ID>/refund-reject \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"reason":"Item matches listing description."}'
```

## 9. Rate Limits (`429`)

- `POST /api/upload/public`: **10 requests / 15 min / IP**
- `POST /api/ai/chat`: **20 requests / min / IP**
- `POST /api/auth/*` (excluding sign-out): **30 requests / 15 min / IP**
- All write API routes (`POST`/`PUT`/`PATCH`/`DELETE` excluding webhook/auth/ai/public upload): **120 requests / 15 min / IP**
