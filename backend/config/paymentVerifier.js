import mongoose from "mongoose";
import { verifyPayment, MongoStore } from "payment-verifier/mongodb";

// Name this app's records are kept under in the pv_ collections
const APP_ID = "aura";

// The customer pays before submitting the order, so accept payments made up to this long before it
const PAYMENT_WINDOW_MS = 24 * 60 * 60 * 1000;

let storePromise = null;

// Created on first use, once Mongoose is connected; the indexes are safe to re-create
const getStore = () => {
  if (!storePromise) {
    storePromise = (async () => {
      const store = new MongoStore({ db: mongoose.connection.db, collectionPrefix: "pv_" });
      await store.ensureIndexes();
      return store;
    })().catch((err) => {
      storePromise = null;
      throw err;
    });
  }
  return storePromise;
};

export const initPaymentVerifier = () =>
  getStore().catch((err) => console.error("[Payment Verifier] Could not prepare its collections:", err.message));

// Only Telebirr and CBE receipts can be checked automatically
export const verifierProviderFor = (providerName = "") => {
  if (/telebirr/i.test(providerName)) return "telebirr";
  if (/\bcbe\b|commercial bank/i.test(providerName)) return "cbe";
  return null;
};

/**
 * Check a customer's transaction ID or receipt link against the store's own account.
 * Returns { status: "verified" | "rejected" | "needs_manual", reasons, receipt, checkId }.
 */
export const verifyOrderPayment = async ({ provider, reference, receiver, minAmount, order }) => {
  const store = await getStore();
  return verifyPayment(
    APP_ID,
    {
      provider,
      reference,
      expectedReceiver: { name: receiver.accountName, account: receiver.accountNumber },
      minAmount,
      paidAfter: new Date(new Date(order.createdAt).getTime() - PAYMENT_WINDOW_MS),
      orderRef: String(order._id)
    },
    { store }
  );
};
