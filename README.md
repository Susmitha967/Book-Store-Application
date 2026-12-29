# Online Book Store Application (BookNest)

A full-stack **MERN** (MongoDB, Express, React, Node.js) web application that allows users to browse, search, purchase, and manage books online.

## Tech Stack

- **Frontend:** React 18, Vite, CSS 
- **Backend:** Node.js, Express, Mongoose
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
12. **Payment Integration:** Support online payments (Razorpay / Stripe) and Cash on Delivery (COD).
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

## Project Structure

```text
Book-Store-Application/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── db.js
│   │   │   └── env.js
│   │   ├── middleware/
│   │   │   └── errorHandler.js
│   │   ├── routes/
│   │   │   └── healthRoutes.js
│   │   ├── utils/
│   │   │   └── AppError.js
│   │   ├── app.js
│   │   └── server.js
│   ├── .env.example
│   ├── .gitignore
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── data/
│   │   └── pages/
│   ├── .env.example
│   ├── index.html
│   └── package.json
└── README.md
```

## Getting Started

### Prerequisites

- **Node.js** (v18+ recommended)
- **MongoDB** (local MongoDB Server or MongoDB Atlas)

### 1. Backend Setup

```powershell
cd backend
npm install
```

Create `backend/.env` (you can copy `backend/.env.example`):

```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/booknest
CLIENT_URL=http://localhost:5173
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

## Backend Implementation Roadmap

- [x] **Step 1:** Project setup, Express server, MongoDB connection, error handling, and `/api/health`
- [ ] **Step 2:** Authentication, RBAC (`Customer`, `Seller`, `Admin`), and user profile/address management
- [ ] **Step 3:** Book catalog, categories, search, and advanced filters
- [ ] **Step 4:** Shopping cart, wishlist, and discount coupons
- [ ] **Step 5:** Checkout, Razorpay/Stripe & COD payments, inventory updates, and order tracking
- [ ] **Step 6:** Ratings & reviews, notifications, and book recommendations
- [ ] **Step 7:** Admin dashboard APIs, sales analytics, and PDF invoice generation
