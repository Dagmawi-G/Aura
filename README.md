# Aura Collection — Custom Merchandise & Order Management Platform

**Aura Collection** is a full-stack MERN application built for selling, customizing, and fulfilling personalized gifts (mugs, mirrors, keychains, scrunchies, mini bags, hair pins, chocolates, and couples' wine glasses). It consists of three interconnected modules:

- **`frontend/`** — Customer-facing storefront, interactive product & sticker customizer, cart editor, Ethiopian local payment checkout, and live order tracker.
- **`admin/`** — Store control panel for catalog & sticker inventory management, payment proof verification, Yango delivery dispatch, real-time Web Push order alerts, analytics, and store settings.
- **`backend/`** — Node.js + Express REST API backed by MongoDB, Cloudinary CDN media storage, Multer, and Web Push notifications.

---

## Features in Detail

### Customer Storefront (`frontend/`)

- **Interactive Catalog Carousel & Search**:
  - Real-time search bar across product titles and descriptions.
  - Responsive horizontal carousel displaying **1 item card at a time on mobile** (with a subtle peek of the next card) and **2 item cards on desktop**, with arrow controls and pagination dots.
- **Gift Packages & Customization (`CustomizeModal`)** — each catalog item is a **gift package** with its own photo (shown on the collection page). The admin ticks which gifts the package contains, and the customer personalises each one:

  | Gift in the package | Customer chooses |
  | :--- | :--- |
  | Mug | A mug, picked by its photo (the admin uploads one photo per look), stickers, written name (max 7 characters) |
  | Mirror | One initial letter (optional) |
  | Keychain, Scrunchy, Mini Bag, Hair Pin | A colour (each colour has its own photo) |
  | Chocolate | A chocolate type |
  | Wine Glass (couples) | Two initials, a memorable date, and an optional wine (adds its price) |

  - Customer photos are uploaded straight away (`POST /api/order/upload-design`, JPG/PNG/WEBP up to 5MB) and stored in Cloudinary `aura/customer-designs`.
  - Package extras (e.g. a wine) are added to the package price. Items created before packages are treated as a single mug.
  - Live product preview with optional custom text/name lettering (mugs).
  - **Mix & Fixed Sticker Selector**:
    - **Mix Stickers**: *"Multiple stickers allowed"* — customers can pick multiple stickers.
    - **Fixed Stickers**: *"Single stickers only"* — single selection mode.
    - 2-column vertically scrollable sticker grid with **Sold Out** badges and disabled selection when sticker stock reaches `0`.
    - Persistent **Selected Stickers (`count`)** summary box below the instruction note with quick remove and *Clear All* controls.
- **Cart & Order Item Editing (`Cart` & `CartItemDetails`)**:
  - Clean cart summary showing items, quantities, custom lettering, and delivery/pickup details.
  - Clicking any item in the cart opens its dedicated details/edit page (`/cart/item/:cartItemId`) so customers can review and update text, stickers, or quantity before checkout.
- **Pickup or Delivery (chosen at checkout)**:
  - **Store Pickup**: free, any day from tomorrow onwards.
  - **Delivery**: the customer picks one of the admin's **delivery locations**, each with a fixed price. The admin chooses the **delivery days** in Settings (Tuesday and Friday until changed); they apply to free delivery too.
  - Dates follow Addis Ababa time and are checked again by the server.
  - **Free delivery on the map**: a package whose store pickup the admin removed shows a **Free Delivery** tag. The customer marks a spot in Addis Ababa on the map (tap, search or GPS) and pays nothing for delivery. These packages are ordered apart from other items, so a mixed cart becomes two orders.
  - The earlier map-based delivery with a price per distance (OSRM route, distance tiers) is commented out in the code, not removed.
- **Checkout & Ethiopian Payment Workflows (`PlaceOrder`)**:
  - **Ethiopian Phone Validation**: Primary and optional Backup phone inputs strictly accept **9 digits after `0`, `251`, or `+251`** (e.g., `0911223344`, `251911223344`, `+251911223344`).
  - **Prepayment (ቀብድ) & Balance Breakdown**: Automatically computes per-item prepayment due upfront and remaining balance on delivery/pickup.
  - **Same-Day Urgent Orders**: switched off (the earliest pickup is tomorrow); the UI is commented out.
  - **Local Payment Methods & Transaction ID Check**: Displays active bank/mobile money accounts (Telebirr, CBE, Awash, Abyssinia, Dashen, Nib, Coop, Zemen, etc.) and asks for the transaction ID or receipt link. Telebirr and CBE payments are checked automatically with `payment-verifier`.
- **Live Order Tracker (`TrackOrder`)**:
  - Track orders by Reference ID (`AUR-XXXXXX`) or customer phone number (plus a quick chip for the customer's most recent order).
  - Visual progress tracker displaying **Ordered** → **Payment Verified** → **Completed** → **Delivered** (or **Cancelled**), with automatic 8-second live polling so admin updates appear in real time.

---

### Admin Control Panel (`admin/`)

- **Secure Admin Authentication & Session Handling**:
  - Protected dashboard backed by JWT authentication (`adminAuth` middleware) and admin account management endpoints (`/api/user/admin-login`, `/api/user/admin-create`, `/api/user/admin-list`).
- **Catalog & Ordering Management (`List` & `AddItemModal`)**:
  - Responsive horizontal catalog carousel matching the storefront layout.
  - Add, edit, and delete products, choose **what each gift package contains**, attach printable stickers (for the mug), manage **colours / chocolate types / wines** with photos and optional extra prices, and reorder display priority (`#1 Trending`, *Move Up/Down*, *Make #1*).
  - **"+ Upload New Sticker"** action inside the item modal redirects straight to the Stickers page upload modal.
- **Global Sticker Library & Inventory (`Stickers`)**:
  - Dedicated **Upload New Sticker Modal** and active library grid filtered by **All**, **Mix**, and **Fixed**.
  - Tracks live stock quantities per sticker (automatically decremented when orders are placed) with one-click quick stock presets (`Set to 0 (OUT)`, `50`, `100`).
- **Order Management & Payment Verification (`Orders` & `OrderDetail`)**:
  - Priority-sorted filter tabs (**All**, **⚡ Urgent Orders**, **Normal Orders**, **Completed Orders**, **Delivered Orders**, **Cancelled Orders**) with due-date countdown & overdue indicators.
  - Full-screen payment proof screenshot viewer alongside prepayment/balance comparison.
  - Dedicated **`✅ Mark Payment Verified`** button right under the payment screenshot plus quick status controls for **`Ordered`**, **`Payment Verified`**, **`Completed`**, **`Delivered`**, and **`Cancelled`**. The full amount counts as paid only once an order is **Delivered**.
- **Your Own Items (`GiftKinds`)**: next to Mug, Mirror and the rest, **+ New Item** adds a new kind of item with its own name and icon. Customers can pick one by its photo or by colour, and write a text (the admin sets how many characters, and whether numbers are allowed). It can also have **optional extras** (e.g. gift boxes) that customers may add for a price, one or several; their list is filled in on each product, and one that runs out does not stop the package. The built-in kinds, except Mug, can be deleted and brought back. Editing it updates every package; deleting it takes it out of every package (an item sold only as that kind is hidden).
- **Package Stock**: every choice in a package (Mug 1, Mug 2, each colour...) has its own quantity, and an order uses up the ones the customer picked. A choice at 0 cannot be picked; when an item has no choices left the package shows **Sold Out**. Cancelling an order gives the stock back.
- **Interactive Delivery Route Map & Yango Dispatch (`DeliveryRouteModal` & `yango.js`)**:
  - Live Leaflet + OSRM driving route map between the Aura Store location and the customer's resolved GPS/address.
  - **"Open in Yango App"** deep-link button that automatically passes the store pickup coordinates (`start-lat`, `start-lon`) and customer destination coordinates (`end-lat`, `end-lon`) directly into Yango (`yango.go.link` smart link + `yango.com/en_int/order/` fallback) ready to request a ride/delivery.
- **Real-Time Web Push Notifications (`NotificationModal` & `sw.js`)**:
  - Subscribes admin phones/browsers via VAPID Web Push API to receive instant push notifications when new orders arrive (sending a dedicated urgent alert without duplicate popups for urgent orders), plus a built-in test push sender.
- **Business Analytics (`Analytics`)**:
  - Timeframe filters (*All Time*, *Today*, *This Week*, *This Month*) with breakdowns for total revenue, prepayments collected, remaining balances, items sold, top products, popular stickers, delivery vs pickup split, payment methods, and the 4-status order pipeline funnel.
- **Store & Payment Settings (`Settings`)**:
  - Store address and map pin, **delivery locations with fixed prices** (add / edit / switch off), prepayment per item, store contact phone, currency, and bank/Telebirr account management.

---

### Backend & Infrastructure (`backend/`)

- **Cloudinary Media Storage (`config/cloudinary.js`)**:
  - Uploads product images, sticker graphics, and payment proof screenshots to Cloudinary CDN (`aura/items`, `aura/stickers`, `aura/receipts`) so uploaded media persists across container restarts and Render redeployments, with automatic cleanup on edit/delete and local `uploads/` fallback if credentials are unset.
- **Keep-Alive Worker (`utils/keepAlive.js`)**:
  - Periodically pings `/api/ping` every 10 minutes in hosted environments (such as Render) to reduce cold-start sleep delays.
- **MongoDB + Mongoose Models**:
  - Structured schemas for items, stickers (with stock tracking), orders, settings, push subscriptions, and users/admins.

---

## Tech Stack

- **Frontend & Admin**: React 18, Vite 5, React Router DOM 6, Axios, Leaflet (OpenStreetMap + OSRM), React Toastify
- **Backend**: Node.js, Express, MongoDB & Mongoose, Multer, Cloudinary, JSON Web Token (`jsonwebtoken`), `bcrypt`, `web-push`, `cors`, `dotenv`

---

## Run Locally

### 1. Install Dependencies

```bash
# Backend
cd backend
npm install

# Customer Frontend
cd ../frontend
npm install

# Admin Panel
cd ../admin
npm install
```

### 2. Configure Environment Variables

Create `backend/.env`:

```env
PORT=5000
MONGO_URL=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
SALT=10

# Cloudinary (recommended for persistent image uploads)
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret

# Optional Web Push VAPID keys
VAPID_PUBLIC_KEY=your_vapid_public_key
VAPID_PRIVATE_KEY=your_vapid_private_key
VAPID_SUBJECT=mailto:admin@example.com
```

Optionally create `frontend/.env` and `admin/.env` if your backend is not on `http://localhost:5000`:

```env
VITE_BACKEND_URL=http://localhost:5000
# Store only, optional: Google Analytics 4 Measurement ID. Counts visitors on the live site
VITE_GA_ID=G-XXXXXXXXXX
```

### 3. Start the Applications

Run each in its own terminal:

```bash
# Terminal 1 — Backend API (port 5000)
cd backend
npm run dev

# Terminal 2 — Customer Storefront
cd frontend
npm run dev

# Terminal 3 — Admin Dashboard
cd admin
npm run dev
```

Create the first admin user with `npm --prefix backend run create-admin`. There is no default admin account; the same command also resets an existing admin's password.

---

## Key API Endpoints

| Group | Endpoints |
| :--- | :--- |
| **Health** | `GET /api/ping`, `GET /ping`, `GET /health` |
| **Catalog Items** | `GET /api/food/list`, `POST /api/food/add`, `POST /api/food/update`, `POST /api/food/reorder`, `POST /api/food/remove`, `POST /api/food/option-image` |
| **Stickers** | `GET /api/sticker/list`, `POST /api/sticker/add`, `POST /api/sticker/update`, `POST /api/sticker/remove` |
| **Orders & Tracking** | `POST /api/order/upload-design`, `POST /api/order/submit`, `GET /api/order/list`, `POST /api/order/status`, `GET /api/order/track/:query` |
| **Push Notifications** | `GET /api/order/vapid-key`, `POST /api/order/subscribe-push`, `POST /api/order/test-push` |
| **Settings** | `GET /api/setting`, `POST /api/setting/update` |
| **Auth & Admins** | `POST /api/user/admin-login`, `GET /api/user/admin-list`, `POST /api/user/admin-create`, `DELETE /api/user/admin-delete/:id` |

---

## Deployment

- Built for deployment on **Render** (separate Web Service for `backend/` and Static Sites for `frontend/` and `admin/`, using `VITE_BACKEND_URL` and Cloudinary environment variables).
- The customer store (Aura) and the admin (Aura Admin) can each be installed as an app (`public/manifest.json`, `sw.js` and `offline.html` in `frontend/` and `admin/`). This needs HTTPS, so it works on the live sites and not over a local network address. Nothing but the offline page is stored, so everyone always gets the latest version. On iPhone, admin order notifications only work inside the installed app.
