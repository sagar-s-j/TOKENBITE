# Skip the Queue

**Order ahead at any hotel or restaurant, pay online, and collect with a token. No crowd, no waiting.**

Skip the Queue is a web platform where any hotel, restaurant, café or canteen can register, publish its menu and manage orders, and where customers can search for a place, order in advance and pick up their food using a token number.

## The problem

Hotels and restaurants of every size struggle when it gets crowded. Customers stand in queues, wait without knowing how long, and often find out an item is unavailable only after waiting or paying. Staff are overwhelmed taking orders by hand, which leads to missed and wrong orders.

## The solution

A single platform that moves ordering and payment to the customer's phone and gives hotels a live dashboard to handle rush hours calmly.

## Features

**For customers**
- Search hotels by name, city or cuisine, and filter by cuisine
- Browse each hotel's live menu and build a cart
- Sign up and log in with name, phone number and password
- Choose a payment method and get a unique token number
- Live order status on the token screen, including a clear message when an item is unavailable but the rest of the order can still be collected

**For hotels and restaurants**
- Register a hotel in minutes
- Owner dashboard with live orders and stats (orders, preparing, completed, revenue)
- Complete or reject each order
- Tap an item inside an order to mark it unavailable, so the customer can still collect everything else
- Menu stock switches to mark an item sold out for all customers instantly

## Tech stack

- HTML, CSS and vanilla JavaScript (single `index.html`, no build step)
- Vercel-compatible Node.js serverless functions in `api/`
- PostgreSQL via the `pg` package
- `crypto.scrypt` password hashing and HMAC-signed seven-day tokens
- Docker Compose for local PostgreSQL and application development

## Run locally

Copy `.env.example` to `.env` and set `DATABASE_URL` and a long random `JWT_SECRET`.
Install dependencies and apply the schema plus generated demo seed:

```bash
npm install
npm run db:setup
npm run dev
```

The local adapter serves the app at `http://localhost:3000` without requiring a Vercel login. The same files under `api/` are deployed as Vercel serverless functions.

### Docker Compose

Docker is the easiest way to run a clean local database and application:

```bash
docker compose up --build
```

The app waits for PostgreSQL, runs `schema.sql` and `seed.sql`, and serves on `http://localhost:3000`. Stop it with `docker compose down`; add `-v` if you also want to remove the local database volume.

To regenerate the seed after changing the frontend `SEED` array:

```bash
node scripts/generate-seed.js
```

### Backend endpoints

- `POST /api/auth` — customer/owner signup and login; records every attempt and applies login rate limiting.
- `GET /api/history` — authenticated login history for the current customer or owner.
- `GET /api/hotels` — public database-backed hotel list with current menus.
- `GET /api/menu?hotel=ID` — public database-backed menu for one hotel.
- `GET /api/orders` — authenticated customer history or owner hotel orders.
- `POST /api/orders` — customer order creation; prices and availability are recomputed from PostgreSQL.
- `PATCH /api/orders` — owner-only status changes and per-item unavailable toggles for the owner’s hotel.
- `GET /api/health` — database health check.

## Demo

- **Customer:** create an account on the sign-up screen, pick a hotel and place an order
- **Hotel owner:** log in with `demo@hotel.com` / `Demo@123` to manage orders for the sample hotel "Spice Route Kitchen", or register your own hotel

Place an order as a customer, then use the owner dashboard or the authenticated orders endpoint to see it arrive. For a direct API smoke test, log in as the demo owner, sign up a customer, POST an order, and PATCH its status.

## Deploy on Vercel

1. Push this repository to GitHub
2. On vercel.com, click **Add New > Project** and import the repository
3. Set Framework Preset to **Other** and leave build settings empty
4. Click **Deploy**

Every push to the main branch redeploys the site automatically.

## Current limitations

- Payment methods are currently recorded selections; no payment gateway is connected yet
- Sample hotels are demo data; newly registered hotels are stored in PostgreSQL and appear through `/api/hotels` for all customers.

## Roadmap

- Shared cloud database so customers and hotels connect across devices
- Secure authentication with hashed passwords
- Real payment gateway integration
- Hotel menu editor with prices, photos and categories
- Order notifications by SMS or push
- Maps and nearby hotel search
- Ratings and reviews

## Origin

This project began as a canteen ordering system for the Alvas Institute of Engineering & Technology (AIET) as part of an innovation design thinking project, and grew into a platform for hotels and restaurants everywhere.

## Author

Built by sagar s.
