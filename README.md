# Book-Store-Application

## Seed the sample book catalog

Start MongoDB and configure `backend/.env` using `backend/.env.example`. Then, from the `backend` directory, run:

```sh
npm run seed:books
```

The seed command is safe to run again: it upserts the sample books by ISBN.

## Convert prices to Indian rupees

From the `backend` directory, run `npm run convert:prices:inr` once to convert existing unmarked USD prices using the 2026-12-28 reference rate of 1 USD = INR 93.50. Converted records are marked INR, so rerunning the command will not convert them again.

Start the backend with `npm run dev`. The catalog is available at `GET http://localhost:5000/api/books`. The frontend loads the catalog from `VITE_API_BASE_URL` (see `frontend/.env.example`).

## Account access

Customers can create accounts at `/signup` and sign in at `/login`. Passwords are hashed in MongoDB, and the API keeps the signed-in session in an HTTP-only cookie. Customer signup always creates a customer account; users cannot select a privileged role.

Create the first admin once by running this from `backend`:

```sh
npm run create:first-admin
```

The command prompts for the admin's name, email, and password. Password input is hidden, and the account is stored in MongoDB. Customers can apply to become sellers from **My account → Become a seller**; admins review requests in **Seller applications**. Approval changes the existing customer's database role to seller. Rejected customers can update and resubmit. Admins can also directly create trusted seller/admin accounts from **Users**. Staff passwords are never placed in `.env`.

Set a private `JWT_SECRET` (at least 32 random characters) in `backend/.env`; this is session configuration, not account data. You can generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Seller and admin accounts use the same `/login` page; their stored role opens the matching dashboard. Only signed-in sellers and admins can create, edit, or delete books; catalog reads remain public.

The authentication API provides `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, and `POST /api/auth/logout`. Admin-only staff management is available at `GET /api/users` and `POST /api/users`. Seller applications use `POST /api/seller-applications`, `GET /api/seller-applications/mine`, admin-only `GET /api/seller-applications`, and admin-only `PATCH /api/seller-applications/:userId/review`.

The seed catalog includes Fiction, Fantasy, Nonfiction, Science, Technology, Education, and Biography titles. Run `npm run sync:book-covers` from `backend` to set verified Open Library covers. New books use ISBN-based cover lookup, with the designed cover as a fallback when no match is available.

## Database-backed store activity

The frontend reads the catalog from the API; it does not keep a second book list. Profiles, seller applications, wishlists, reviews, notifications, coupons, and orders are stored in MongoDB. Customers can review books and save wishlists, while admins can manage coupons and order status from the dashboard. Sellers only manage their own books and see orders containing their listings.

Checkout currently supports cash on delivery. `POST /api/orders/cod` creates the order using current database prices and stock, and `GET /api/orders/mine` returns the signed-in customer's or seller's orders. Online payment processing is not enabled.
