# Online Book Store Application (BookNest)

A full-stack **MERN** (MongoDB, Express, React, Node.js) web application that allows users to browse, search, purchase, and manage books online.

## Tech Stack

- **Frontend:** React 18, Vite, CSS (`frontend/`)
- **Backend:** Node.js, Express, Mongoose (`backend/`)
- **Database:** MongoDB

## Features

1. **User Authentication:** Secure registration, login, logout, and password recovery.
2. **Role-Based Access:** Customer, Seller, and Admin roles.
3. **User Profile Management:** Manage personal details, saved addresses, and account information.
4. **Book Management:** Add, edit, view, and delete book details.
5. **Book Categories:** Organize books into Fiction, Nonfiction, Fantasy, Science, Technology, Education, Biography, and more.
6. **Book Search:** Search books by title, author, ISBN, publisher, or category.
7. **Advanced Filters:** Filter books by price, rating, language, and publication date.
8. **Book Details:** Display descriptions, author information, cover images, prices, and availability.
9. **Shopping Cart:** Add, update, and remove books from the cart.
10. **Wishlist:** Save favorite books for future purchases.
11. **Checkout System:** Place orders with delivery address and order summary.
12. **Payment Integration:** Support online payments through Razorpay and Stripe, plus Cash on Delivery (COD).
13. **Order Management:** View order history and track order status.
14. **Inventory Management:** Track stock availability and automatically update quantities after purchases.
15. **Ratings & Reviews:** Allow customers to rate and review purchased books.
16. **Discounts & Coupons:** Apply promotional codes and discounts.
17. **Notifications:** Send order confirmations, payment updates, and delivery notifications.
18. **Book Recommendations:** Suggest books based on customer interests and previous purchases.
19. **Admin Dashboard:** Manage users, books, categories, inventory, orders, and payments.
20. **Sales Reports & Analytics:** Display total sales, revenue, popular books, and order statistics.
21. **Invoice Generation:** Generate downloadable PDF invoices for orders.
22. **Responsive Design:** Support desktop, tablet, and mobile devices.

## Getting Started

### Prerequisites

- **Node.js** (v18+ recommended)
- **MongoDB** (local MongoDB Server or MongoDB Atlas)

### 1. Backend Setup

```powershell
cd backend
npm install
```

Configure `backend/.env` using `backend/.env.example`:

```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/booknest
CLIENT_URL=http://localhost:5173
```

Set a private `JWT_SECRET` (at least 32 random characters) in `backend/.env`; this is session configuration, not account data. You can generate one with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Start the backend server:

```powershell
npm run dev
```

Verify the backend and MongoDB connection:

```powershell
Invoke-RestMethod -Uri "http://localhost:5000/api/health"
```

### 2. Frontend Setup

```powershell
cd frontend
npm install
```

Create `frontend/.env` from `frontend/.env.example`:

```env
VITE_API_BASE_URL=http://localhost:5000
```

Start the frontend development server:

```powershell
npm run dev
```

## Seed the Sample Book Catalog

Start MongoDB and configure `backend/.env` using `backend/.env.example`. Then, from the `backend` directory, run:

```sh
npm run seed:books
```

The seed command is safe to run again: it upserts the sample books by ISBN.

The seed catalog includes Fiction, Fantasy, Nonfiction, Science, Technology, Education, and Biography titles. Run `npm run sync:book-covers` from `backend` to set verified Open Library covers. New books use ISBN-based cover lookup, with the designed cover as a fallback when no match is available.

## Convert Prices to Indian Rupees

From the `backend` directory, run `npm run convert:prices:inr` once to convert existing unmarked USD prices using the 2026-12-28 reference rate of 1 USD = INR 93.50. Converted records are marked INR, so rerunning the command will not convert them again.

Start the backend with `npm run dev`. The catalog is available at `GET http://localhost:5000/api/books`. The frontend loads the catalog from `VITE_API_BASE_URL` (see `frontend/.env.example`).

## Account Access

Customers can create accounts at `/signup` and sign in at `/login`. Passwords are hashed in MongoDB, and the API keeps the signed-in session in an HTTP-only cookie. Customer signup always creates a customer account; users cannot select a privileged role.

Create the first admin once by running this from `backend`:

```sh
npm run create:first-admin
```

The command prompts for the admin's name, email, and password. Password input is hidden, and the account is stored in MongoDB. Customers can apply to become sellers from **My account → Become a seller**; admins review requests in **Seller applications**. Approval changes the existing customer's database role to seller. Rejected customers can update and resubmit. Admins can also directly create trusted seller/admin accounts from **Users**. Staff passwords are never placed in `.env`.

Seller and admin accounts use the same `/login` page; their stored role opens the matching dashboard. Only signed-in sellers and admins can create, edit, or delete books; catalog reads remain public.

The authentication API provides `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, and `POST /api/auth/logout`. Admin-only staff management is available at `GET /api/users` and `POST /api/users`. Seller applications use `POST /api/seller-applications`, `GET /api/seller-applications/mine`, admin-only `GET /api/seller-applications`, and admin-only `PATCH /api/seller-applications/:userId/review`.

## Database-Backed Store Activity

The frontend reads the catalog from the API; it does not keep a second book list. Profiles, seller applications, wishlists, reviews, notifications, coupons, and orders are stored in MongoDB. Customers can review books and save wishlists, while admins can manage coupons and order status from the dashboard. Sellers only manage their own books and see orders containing their listings.

Checkout supports **Cash on Delivery (COD)**, **Razorpay**, and **Stripe**. `POST /api/orders/cod` creates COD orders using current database prices and stock. Online payments use `GET /api/payments/config`, `POST /api/payments/razorpay/order`, `POST /api/payments/razorpay/verify`, `POST /api/payments/razorpay/webhook`, `POST /api/payments/stripe/session`, `POST /api/payments/stripe/verify`, and `POST /api/payments/stripe/webhook`. `GET /api/orders/mine` returns the signed-in customer's or seller's orders, and admins can review and filter all payments at `GET /api/admin/payments`.

To enable live online payments, configure the Razorpay and/or Stripe keys in `backend/.env` (see `backend/.env.example`):

```env
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
STRIPE_PUBLISHABLE_KEY=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
```

Online payment methods stay disabled in checkout until their real gateway keys are configured — orders are never marked as `paid` without verified gateway confirmation (HMAC signature + Razorpay API check, or Stripe Checkout Session verification).
