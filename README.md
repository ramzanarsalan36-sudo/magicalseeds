# Magical Seeds checkout

The storefront and dashboard use the standalone Worker at https://flat-silence-26f4.ramzanarsalan36.workers.dev. Keep worker.js private and outside the published static assets. It is intentionally ignored by Git. Keep a private backup with checkout.test.mjs.

## Local preview and deployment

Use Node 24 with the private worker.js and an ignored .env.seeds.json containing staging bindings. Run `node checkout.test.mjs` for isolated tests or `node local.cjs` for the preview at http://127.0.0.1:8093/. The preview calls the services configured in that file. Keep both private files out of static hosting.

Rebuild styles after changing utility classes with `npx tailwindcss@3.4.17 -c tailwind.config.cjs -o styles.css --minify`.

Firebase rules block all client database access. Firebase Auth still signs in admins and the Worker verifies their UID. Publish only after the Worker has a privileged database credential. Never upload the Worker or credentials as Pages assets.

## Release checklist

1. Pause checkout during migration. Reconcile older pending Razorpay payments separately. The new Worker requires its own gateway order mapping. Review past Firebase access and orders because the old HTML exposed credentials.
2. Revoke exposed Firebase database and Evolution keys. Rotate shared Worker credentials, including the Razorpay webhook secret, API secret and Shiprocket password. Invalidate old shipping tokens and clear settings/shiprocketToken. Do not put secrets in HTML, Git or chat.
3. Publish database.rules.json to Firebase Realtime Database. Confirm the existing admin UID and Firebase Auth account. Only that account can use the dashboard.
4. Configure the bindings below, deploy worker.js to the existing Worker and verify COD returns otp_required before confirmation, then publish index.html, admin.html, styles.css and image/ together on the storefront. The old Worker cannot serve the new checkout.
5. Test with a staging database, test Razorpay keys and shipping auto-push off. Confirm payment capture, webhook delivery, admin login, COD delivery and shipping before reopening. Review paid orders without shipment IDs before attempting manual booking.

## Cloudflare bindings

- FIREBASE_DATABASE_SECRET and FIREBASE_WEB_API_KEY for the same Firebase project as admin.html. FIREBASE_DATABASE_URL overrides the default database.
- PAYMENT_GATEWAY=razorpay, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET. Use the same new webhook secret in Razorpay with payment.captured and order.paid at https://flat-silence-26f4.ramzanarsalan36.workers.dev/api/webhooks/razorpay
- EVO_ENABLED=true, EVO_API_KEY, EVO_BASE_URL and EVO_INSTANCE for WhatsApp COD codes.
- SHIPROCKET_EMAIL, SHIPROCKET_PASSWORD and SHIPROCKET_WEBHOOK_TOKEN. Configure x-api-key on /api/webhooks/shiprocket. Set SHIPROCKET_AUTO_PUSH_ON_PAID and SHIPROCKET_AUTO_PUSH_ON_CONFIRMED_COD to false in staging. Both default to true.
- Use Cloudflare encrypted secrets for private values. Avoid storing request bodies or credential-bearing URLs in logs.

## Local verification

Run node checkout.test.mjs with Node 24. All external services are mocked. Static HTML alone points to the remote Worker. Use a staging endpoint via window.WORKER_API_URL for interactive tests.

## API changes

POST /api/checkout starts COD verification or creates a Razorpay order. POST /api/checkout/confirm verifies the OTP or payment. The public order write and payment creation routes are retired. Cashfree is inactive. Tracking requires POST /api/track-order with the new order ID and phone. Shipment documents and admin routes require a Firebase ID token.

## WhatsApp activation

1. In Evolution Manager confirm the linked WhatsApp number and connected instance. Copy its **instance name** from Manager. The dashboard URL contains an ID, which may differ from the name. Replace the shared credential with a fresh instance key. Keep the key out of chat.
2. Set Worker variables EVO_BASE_URL=https://evo.infispark.in, EVO_INSTANCE to that name and EVO_ENABLED=true. Store EVO_API_KEY as an encrypted secret. The Worker only allows this HTTPS host. Follow the release checklist above for Firebase, payments and shipping.
3. Deploy worker.js separately from the static storefront. Open admin.html and select Check WhatsApp. It requests connection state without sending a message. A connected session does not guarantee delivery.
4. In staging use an owned test number. With updates unchecked verify only the COD OTP arrives. With updates checked verify one confirmation after OTP or captured payment, then one message per shipping stage. Confirm with the handset. Test cancellations separately. Existing orders without consent do not trigger updates.
5. Review Firebase whatsappEvents/<order ID>/<event>. ACCEPTED means the provider returned a message ID. REVIEW or a stuck SENDING requires manual verification in Evolution before any resend. Automatic retries are disabled to avoid duplicates. OTP delivery is separate. Expired OTP records and rate buckets should be cleaned up periodically.
