const functions = require("firebase-functions");
const admin = require("firebase-admin");

admin.initializeApp();

exports.sendUnfinishedTasksNotification = functions.pubsub
  .schedule("15 14 * * *") // la ora 21:00 zilnic
  .timeZone("Europe/Oslo") // ora Norvegiei
  .onRun(async () => {
    const db = admin.firestore();
    const usersSnapshot = await db.collection("users").get();

    const currentDate = new Date();
    const today = currentDate.toLocaleDateString("en-GB", { weekday: "long" }); // Luni, Tirsdag, etc.
    const year = currentDate.getFullYear();
    const week = getWeekNumber(currentDate);
    const currentWeekId = `Y${year}-W${week}`;

    for (const userDoc of usersSnapshot.docs) {
      const userId = userDoc.id;
      const fcmToken = userDoc.data().fcmToken;

      if (!fcmToken) continue; // dacă nu are token, sărim peste el

      const dayRef = db
        .collection("users")
        .doc(userId)
        .collection("userProgress")
        .doc(currentWeekId)
        .collection("days")
        .doc(getNorwegianDay(today))
        .collection("locations");

      const locationsSnap = await dayRef.get();
      if (locationsSnap.empty) continue;

      let hasIncomplete = false;
      locationsSnap.forEach((loc) => {
        const data = loc.data();
        if (data.completed === false || data.completed === undefined) {
          hasIncomplete = true;
        }
      });

      if (hasIncomplete) {
        await admin.messaging().send({
          token: fcmToken,
          notification: {
            title: "⚠️ Ikke mist streaken din!",
            body: "Du har fortsatt oppgaver igjen i dag. Fullfør dem nå for å beholde streaken 🔥",
          },
        });
      }
    }

    return null;
  });

exports.sendDailyMotivationNotification = functions.pubsub
  .schedule("40 19 * * *") // în fiecare zi la ora 18:15 ora României
  .timeZone("Europe/Bucharest") // ora României
  .onRun(async () => {
    const db = admin.firestore();
    const usersSnapshot = await db.collection("users").get();

    for (const userDoc of usersSnapshot.docs) {
      const userId = userDoc.id;
      const fcmToken = userDoc.data().fcmToken;

      if (!fcmToken) continue; // skip dacă nu are token

      try {
        await admin.messaging().send({
          token: fcmToken,
          notification: {
            title: "🧹 Det er tid for rengjøring!",
            body: "Gjennomfør dagens oppgaver og hold streaken din i live 🔥",
          },
        });
        console.log(`✅ Sent daily motivation to ${userId}`);
      } catch (error) {
        console.error(`❌ Failed to send notification to ${userId}:`, error);
      }
    }

    console.log("✅ Daily motivation notifications sent to all users");
    return null;
  });

function getWeekNumber(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

function getNorwegianDay(englishDay) {
  const map = {
    Monday: "Mandag",
    Tuesday: "Tirsdag",
    Wednesday: "Onsdag",
    Thursday: "Torsdag",
    Friday: "Fredag",
    Saturday: "Lørdag",
    Sunday: "Søndag",
  };
  return map[englishDay] || englishDay;
}

// ── Stripe Checkout Integration ─────────────────────────────────────────────
exports.createStripeCheckoutSession = functions.https.onRequest(async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  if (req.method !== "POST") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  try {
    const { items, customer, total, successUrl, cancelUrl } = req.body;

    if (!items || !items.length || !customer || !total) {
      res.status(400).send("Missing required fields");
      return;
    }

    // Load private keys from Firestore securely
    const db = admin.firestore();
    const snap = await db.collection("settings").doc("privateConfig").get();
    const privateConfig = snap.exists() ? snap.data() : {};

    const stripeSecretKey = privateConfig.stripeSecretKey || process.env.STRIPE_SECRET_KEY;

    if (!stripeSecretKey) {
      res.status(400).send("Stripe secret key is not configured in Settings.");
      return;
    }

    const stripe = require("stripe")(stripeSecretKey);

    // Pre-create the order in Firestore with status 'pending_payment'
    const orderRef = db.collection("shopOrders").doc();
    const orderId = orderRef.id;

    await orderRef.set({
      customer: {
        name: customer.name || "",
        email: customer.email || "",
        phone: customer.phone || "",
        address: customer.address || "",
        note: customer.note || "",
        paymentMethod: customer.paymentMethod || "stripe",
        paymentStatus: "pending_payment",
        paymentReference: "",
      },
      items: items.map(item => ({
        id: item.id || "",
        title: item.title || "",
        price: Number(item.price || 0),
        qty: Number(item.qty || 1),
        image: item.image || "",
        sku: item.sku || "",
        priceValue: Number(item.priceValue || 0),
      })),
      total: Number(total),
      status: "new",
      source: "site",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Create Stripe line items
    const lineItems = items.map((item) => ({
      price_data: {
        currency: "nok",
        product_data: {
          name: item.title,
          images: item.image ? [item.image] : [],
        },
        unit_amount: Math.round(Number(item.priceValue || 0) * 100),
      },
      quantity: Number(item.qty || 1),
    }));

    // Create session
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card", "vipps", "klarna"],
      line_items: lineItems,
      mode: "payment",
      customer_email: customer.email,
      metadata: {
        orderId: orderId,
      },
      success_url: `${successUrl}?session_id={CHECKOUT_SESSION_ID}&order_id=${orderId}`,
      cancel_url: cancelUrl,
    });

    res.status(200).json({ url: session.url, orderId: orderId });
  } catch (error) {
    console.error("Error creating stripe session:", error);
    res.status(500).send(error.message || "Internal Server Error");
  }
});

exports.stripeWebhook = functions.https.onRequest(async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  const sig = req.headers["stripe-signature"];
  if (!sig) {
    res.status(400).send("Missing stripe signature");
    return;
  }

  try {
    const db = admin.firestore();
    const snap = await db.collection("settings").doc("privateConfig").get();
    const privateConfig = snap.exists() ? snap.data() : {};

    const stripeSecretKey = privateConfig.stripeSecretKey;
    const stripeWebhookSecret = privateConfig.stripeWebhookSecret;

    if (!stripeSecretKey) {
      res.status(400).send("Stripe is not configured.");
      return;
    }

    const stripe = require("stripe")(stripeSecretKey);
    let event;

    // Verify webhook signature (Stripe expects raw body)
    if (stripeWebhookSecret) {
      event = stripe.webhooks.constructEvent(req.rawBody, sig, stripeWebhookSecret);
    } else {
      // If no webhook secret is set yet, fall back to unverified payload in dev
      event = req.body;
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const orderId = session.metadata.orderId;
      const paymentIntentId = session.payment_intent || session.id;

      if (orderId) {
        const orderRef = db.collection("shopOrders").doc(orderId);
        await orderRef.update({
          "customer.paymentStatus": "paid",
          "customer.paymentReference": paymentIntentId,
          "status": "processing",
          "updatedAt": admin.firestore.FieldValue.serverTimestamp(),
        });

        // Add a shop event
        await db.collection("shopEvents").add({
          type: "order_paid",
          source: "stripe_webhook",
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          data: {
            orderId: orderId,
            paymentIntentId: paymentIntentId,
            total: session.amount_total ? session.amount_total / 100 : 0,
          }
        });

        console.log(`\u2705 Order ${orderId} successfully paid via Stripe webhook.`);
      }
    }

    res.status(200).json({ received: true });
  } catch (error) {
    console.error("Webhook processing failed:", error);
    res.status(400).send(`Webhook Error: ${error.message}`);
  }
});
