import mongoose from "mongoose";

const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true },
  customerName: { type: String, required: true },
  customerPhone: { type: String, required: true },
  secondaryPhone: { type: String, default: "" }, // Alternative phone number (optional)
  customerEmail: { type: String, default: "" },
  deliveryType: { type: String, enum: ["Delivery", "Pickup"], default: "Delivery" },
  deliveryAddress: { type: String, default: "" },
  // Location picked at checkout; its price is the delivery fee
  deliveryLocation: {
    id: { type: String, default: "" },
    name: { type: String, default: "" },
    price: { type: Number, default: 0 }
  },
  // Packages without store pickup: delivered free to the spot marked on the map (customerCoordinates)
  freeDelivery: { type: Boolean, default: false },
  // The spot marked on the map (free delivery orders, and orders placed before delivery locations)
  customerCoordinates: {
    lat: { type: Number, default: 0 },
    lng: { type: Number, default: 0 }
  },
  distanceKm: { type: Number, default: 0 },
  deliveryFee: { type: Number, default: 0 },
  isUrgent: { type: Boolean, default: false }, // Same-day urgent order flag
  urgentFee: { type: Number, default: 0 },     // Urgent surcharge fee applied
  items: [{
    foodId: { type: String },
    name: { type: String, required: true },
    price: { type: Number, required: true }, // unit price including any extras (e.g. wine)
    basePrice: { type: Number },              // package price before extras
    quantity: { type: Number, required: true },
    // What the customer chose for each gift in the package
    components: [{
      _id: false,
      type: { type: String },                       // mug, mirror, keychain, ... or "x_<id>" for a kind the admin added
      custom: { label: String, icon: String },      // its name then, so the order still shows it if it is deleted
      uploadedImage: { type: String, default: "" }, // customer photo to print (mug, mirror)
      customText: { type: String, default: "" },   // mug written name
      initials: { type: String, default: "" },      // mirror: 1 letter, wine glass: 2 letters
      memorableDate: { type: String, default: "" }, // wine glass (YYYY-MM-DD)
      selectedOption: {                             // colour, chocolate type or wine
        kind: { type: String, default: "" },        // "mug" | "mirror" | "color" | "candle" | "chocolate" | "wine"
        id: { type: String, default: "" },
        name: { type: String, default: "" },
        image: { type: String, default: "" },
        hex: { type: String, default: "" },
        extraPrice: { type: Number, default: 0 }
      },
      // Optional extras added to it
      selectedExtras: [{
        _id: false,
        id: { type: String, default: "" },
        name: { type: String, default: "" },
        image: { type: String, default: "" },
        extraPrice: { type: Number, default: 0 }
      }]
    }],
    // The mug's written name and stickers are also kept here (sticker stock, older orders, analytics)
    image: { type: String, default: "" },
    customText: { type: String, default: "" },
    selectedStickers: [{
      id: { type: String },
      name: { type: String },
      image: { type: String }
    }]
  }],
  subtotal: { type: Number, required: true },
  totalAmount: { type: Number, required: true },
  prepaymentAmount: { type: Number, default: 0 }, // ቀብድ paid upfront
  paymentMethod: { type: String, default: "Manual Bank Transfer" },
  paymentAccount: { type: String, default: "" },
  paymentProof: { type: String, default: "" }, // screenshot from orders placed before transaction-ID checks
  paymentReference: { type: String, default: "" }, // transaction ID or receipt link the customer entered
  paymentProofHash: { type: String, default: "" }, // fingerprint of the screenshot file, so the same file cannot pay twice
  payerName: { type: String, default: "" },        // name on the account that paid, when someone else paid (optional)
  paymentVerification: {
    status: { type: String, enum: ["verified", "needs_manual", ""], default: "" },
    reasons: [{ _id: false, code: String, message: String }],
    checkId: { type: String, default: "" },
    checkedAt: { type: Date },
    receipt: {
      transactionId: String,
      amount: Number,
      payerName: String,
      receiverName: String,
      receiverAccount: String,
      paidAt: Date
    }
  },
  status: { 
    type: String, 
    enum: [
      "Ordered",
      "Payment Verified", 
      "Completed", 
      "Delivered", 
      "Cancelled",
      "Pending Verification" 
    ], 
    default: "Ordered" 
  },
  // When the order reached each status, shown on the customer's Track Order page (createdAt is the "Ordered" time)
  statusTimes: {
    paymentVerified: { type: Date },
    completed: { type: Date },
    delivered: { type: Date },
    cancelled: { type: Date }
  },
  // Package stock this order took, so cancelling gives back exactly that
  packageStock: [{
    _id: false,
    foodId: String,
    quantity: Number,
    types: [String],                                                     // gifts with one quantity
    options: [{ _id: false, type: { type: String }, id: String, quantity: Number, extra: Boolean }] // the choices and extras picked
  }],
  notes: { type: String, default: "" },
  deliveryDate: { type: String, default: "" }, // Preferred / needed by date (YYYY-MM-DD)
  date: { type: Date, default: Date.now }
}, { timestamps: true });

const orderModel = mongoose.models.order || mongoose.model("order", orderSchema);

export default orderModel;
