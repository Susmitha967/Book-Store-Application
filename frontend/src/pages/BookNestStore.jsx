import React, { useMemo, useState } from "react";
import BookCard from "../components/BookCard.jsx";
import Icon from "../components/Icon.jsx";
import { books, categories } from "../data/books.js";
import booknestMark from "../assets/booknest-mark.svg";

function PasswordInput({ id, label, autoComplete, value, onChange, minLength }) {
  const [visible, setVisible] = useState(false);

  return (
    <label className="auth-field" htmlFor={id}>
      <span>{label}</span>
      <span className="password-control">
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          minLength={minLength}
          required
        />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide password" : "Show password"}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </span>
    </label>
  );
}

function AuthPage({ mode }) {
  const isSignup = mode === "signup";
  const isForgot = mode === "forgot";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [feedback, setFeedback] = useState(null);

  function handleSubmit(event) {
    event.preventDefault();

    if (isSignup && password !== confirmPassword) {
      setFeedback({ type: "error", message: "Those passwords do not match. Please try again." });
      return;
    }

    setFeedback({
      type: "info",
      message: isForgot ? "If an account exists for that email, a reset link is on its way." : `Your ${isSignup ? "sign-up" : "sign-in"} form is ready to connect to BookNest authentication.`,
    });
  }

  return (
    <div className="auth-page">
      <div className="shipping-bar">
        <span className="shipping-inner">
          <Icon name="sparkle" size={16} />
          A good story is always worth coming back to
        </span>
      </div>

      <header className="auth-header page-width">
        <a className="brand" href="/" aria-label="BookNest home">
          <img className="brand-mark" src={booknestMark} alt="" />
          <span>BookNest</span>
        </a>
        <a className="auth-back-link" href="/">← Back to the bookshop</a>
      </header>

      <main className="auth-layout page-width">
        <section className="auth-story" aria-label="BookNest reading note">
          <div className="auth-story-copy">
            <p className="eyebrow"><Icon name="sparkle" size={17} /> Your next chapter starts here</p>
            <h1>{isSignup ? "Make a little room for reading." : isForgot ? "A fresh start is just around the page." : "Welcome back to your reading nook."}</h1>
            <p>Keep your favorite stories close, and find new ones whenever you need them.</p>
          </div>
          <div className="auth-story-image" role="img" aria-label="A stack of books in a quiet reading space">
            <div className="auth-image-note">
              <span>Take your time.</span>
              <span>There are stories waiting.</span>
            </div>
          </div>
          <div className="auth-story-footer">
            <span className="note-stars" aria-hidden="true">★★★★★</span>
            <span>Thoughtfully chosen, always.</span>
          </div>
        </section>

        <section className="auth-panel" aria-labelledby="auth-title">
          <div className="auth-panel-heading">
            <p className="eyebrow">Your BookNest account</p>
            <h2 id="auth-title">{isSignup ? "Create your account" : isForgot ? "Reset your password" : "Welcome back"}</h2>
            <p>{isSignup ? "A favorite bookshop, just for you." : isForgot ? "Enter your email and we’ll send you a link to get back in." : "Sign in to pick up where your next story begins."}</p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {isSignup && (
              <label className="auth-field" htmlFor="full-name">
                <span>Full name</span>
                <input
                  id="full-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  placeholder="Your name"
                  required
                />
              </label>
            )}
            <label className="auth-field" htmlFor="email">
              <span>Email address</span>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
              />
            </label>

            {!isForgot && <PasswordInput
              id={`password-${mode}`}
              label="Password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
            />}

            {isSignup && (
              <PasswordInput
                id="confirm-password"
                label="Confirm password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={8}
              />
            )}

            {!isSignup && !isForgot && (
              <label className="auth-checkbox">
                <input type="checkbox" name="remember" />
                <span>Keep me signed in</span>
              </label>
            )}

            <button type="submit" className="auth-submit">
              {isSignup ? "Create account" : isForgot ? "Send reset link" : "Sign in"}
              <span aria-hidden="true">→</span>
            </button>

            {feedback && (
              <p className={`auth-feedback ${feedback.type}`} role={feedback.type === "error" ? "alert" : "status"}>
                {feedback.message}
              </p>
            )}
          </form>

          <p className="auth-switch">
            {isForgot ? "Remembered your password?" : isSignup ? "Already have an account?" : "New to BookNest?"}{" "}
            <a href={isForgot ? "/login" : isSignup ? "/login" : "/signup"}>
              {isForgot ? "Sign in" : isSignup ? "Sign in" : "Create an account"}
            </a>
          </p>
          {!isSignup && !isForgot && <p className="auth-switch auth-forgot"><a href="/forgot-password">Forgot your password?</a></p>}
          <p className="auth-privacy">Your details stay yours. We’ll only use them to make your bookshop experience better.</p>
        </section>
      </main>

      <footer className="auth-footer page-width">
        <span>© 2026 BookNest Booksellers</span>
        <span>For the love of a good story.</span>
      </footer>
    </div>
  );
}

function CheckoutDrawer({
  cartItems,
  subtotal,
  shipping,
  total,
  onClose,
  onQuantityChange,
  onSubmit,
  busy,
  error,
}) {
  const [paymentMethod, setPaymentMethod] = useState("razorpay");
  const [couponCode, setCouponCode] = useState("");
  const [couponPercent, setCouponPercent] = useState(0);
  const [couponMessage, setCouponMessage] = useState("");
  const discountedTotal = total - subtotal * couponPercent / 100;

  function applyCoupon() {
    const code = couponCode.trim().toUpperCase();
    const percent = code === "READMORE10" ? 10 : code === "WELCOME15" ? 15 : 0;
    setCouponPercent(percent);
    setCouponMessage(percent ? `${code} applied — ${percent}% off your books.` : "That code isn’t valid. Try READMORE10 or WELCOME15.");
  }

  return (
    <div className="drawer-overlay">
      <button className="drawer-backdrop" type="button" onClick={onClose} aria-label="Close shopping bag" />
      <aside className="checkout-drawer" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
        <div className="drawer-header">
          <div>
            <p className="eyebrow">BookNest checkout</p>
            <h2 id="checkout-title">Your bag <span>({cartItems.reduce((sum, item) => sum + item.quantity, 0)})</span></h2>
          </div>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Close shopping bag">×</button>
        </div>

        <form className="checkout-form" onSubmit={onSubmit}>
          <div className="checkout-items">
            {cartItems.length === 0 ? (
              <p className="checkout-empty">Your bag is waiting for a good story.</p>
            ) : cartItems.map((item) => (
              <div className="checkout-item" key={item.id}>
                <div className={`mini-cover ${item.cover}`} aria-hidden="true">
                  <span>{item.coverTitle.split("\n").slice(0, 2).join(" ")}</span>
                </div>
                <div className="checkout-item-info">
                  <h3>{item.title}</h3>
                  <p>by {item.author}</p>
                  <div className="checkout-item-bottom">
                    <span>${(item.price * item.quantity).toFixed(2)}</span>
                    <div className="quantity-control" aria-label={`Quantity for ${item.title}`}>
                      <button
                        type="button"
                        onClick={() => onQuantityChange(item.id, item.quantity - 1)}
                        aria-label={`Remove one ${item.title}`}
                      >−</button>
                      <span>{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => onQuantityChange(item.id, item.quantity + 1)}
                        disabled={item.quantity >= 10}
                        aria-label={`Add one ${item.title}`}
                      >+</button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="coupon-box">
            <label htmlFor="coupon-code">Have a little bookshop treat?</label>
            <div><input id="coupon-code" name="couponCode" value={couponCode} onChange={(event) => setCouponCode(event.target.value)} placeholder="Enter a promo code" maxLength={24} /><button type="button" className="outline-button" onClick={applyCoupon}>Apply</button></div>
            <small>Try READMORE10 or WELCOME15</small>
            {couponMessage && <p className={couponPercent ? "coupon-success" : "checkout-error"} role={couponPercent ? "status" : "alert"}>{couponMessage}</p>}
          </div>

          <fieldset className="checkout-section">
            <legend>Delivery details</legend>
            <div className="checkout-fields">
              <label>
                Full name
                <input name="name" autoComplete="name" required maxLength={100} />
              </label>
              <label>
                Email
                <input name="email" type="email" autoComplete="email" required maxLength={254} />
              </label>
              <label>
                Phone
                <input name="phone" type="tel" autoComplete="tel" required maxLength={20} />
              </label>
              <label>
                Shipping address
                <textarea name="address" autoComplete="street-address" rows="2" required maxLength={250} />
              </label>
            </div>
          </fieldset>

          <fieldset className="checkout-section payment-options">
            <legend>Payment method</legend>
            <label className="payment-option">
              <input
                type="radio"
                name="paymentMethod"
                value="razorpay"
                checked={paymentMethod === "razorpay"}
                onChange={() => setPaymentMethod("razorpay")}
              />
              <span className="payment-option-copy">
                <strong>Pay online with Razorpay</strong>
                <span>Secure checkout with cards and supported wallets</span>
              </span>
              <span className="payment-badge">ONLINE</span>
            </label>
            <label className="payment-option">
              <input
                type="radio"
                name="paymentMethod"
                value="cod"
                checked={paymentMethod === "cod"}
                onChange={() => setPaymentMethod("cod")}
              />
              <span className="payment-option-copy">
                <strong>Cash on delivery</strong>
                <span>Pay when your books arrive</span>
              </span>
              <span className="payment-badge cod-badge">COD</span>
            </label>
          </fieldset>

          <div className="checkout-summary">
            <div><span>Subtotal</span><span>${subtotal.toFixed(2)}</span></div>
            {couponPercent > 0 && <div className="coupon-discount"><span>Coupon discount ({couponPercent}%)</span><span>−${(subtotal * couponPercent / 100).toFixed(2)}</span></div>}
            <div><span>Shipping</span><span>{shipping === 0 ? "Free" : `$${shipping.toFixed(2)}`}</span></div>
            <div className="checkout-total"><strong>Total</strong><strong>${discountedTotal.toFixed(2)}</strong></div>
          </div>

          {error && <p className="checkout-error" role="alert">{error}</p>}

          <button type="submit" className="auth-submit checkout-submit" disabled={busy || cartItems.length === 0}>
            {busy ? "Preparing secure checkout…" : paymentMethod === "cod" ? "Place COD order" : "Continue to payment"}
            {!busy && <span aria-hidden="true">→</span>}
          </button>
          <p className="checkout-security">Online payments are securely processed by Razorpay. Your card details never touch BookNest.</p>
        </form>
      </aside>
    </div>
  );
}

function OrderConfirmation({ order, onClose }) {
  return (
    <div className="confirmation-overlay">
      <section className="confirmation-card" role="dialog" aria-modal="true" aria-labelledby="confirmation-title">
        <span className="confirmation-mark" aria-hidden="true">✓</span>
        <p className="eyebrow">Order received</p>
        <h2 id="confirmation-title">Your next story is on its way.</h2>
        <p>
          Order <strong>{order.orderNumber}</strong> is confirmed.
          {order.paymentMethod === "cod" ? " Please pay the delivery person when it arrives." : " Your payment was verified securely."}
        </p>
        <button type="button" className="auth-submit" onClick={onClose}>Continue browsing</button>
      </section>
    </div>
  );
}

function downloadInvoice(order) {
  const contents = `BOOKNEST INVOICE\nOrder: ${order.id}\nDate: ${order.date}\nItems: ${order.items}\nTotal: $${order.total.toFixed(2)}\nPayment: ${order.payment}\n`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([contents], { type: "text/plain" }));
  link.download = `booknest-invoice-${order.id}.txt`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function CustomerHub({ view, books, wishlist, orders, onBack, onWishlist, onDetails, addToCart, cart }) {
  const [name, setName] = useState("Alex Morgan");
  const [email, setEmail] = useState("alex.morgan@example.com");
  const [saved, setSaved] = useState(false);
  const savedBooks = books.filter((book) => wishlist.includes(book.id));

  return (
    <main className="portal page-width">
      <button type="button" className="portal-back" onClick={onBack}>← Back to the bookshop</button>
      {view === "profile" && (
        <section className="portal-card">
          <p className="eyebrow">Your BookNest account</p><h1>Your reading profile</h1>
          <p className="portal-intro">Keep your details up to date for a smoother checkout.</p>
          <form className="profile-form" onSubmit={(event) => { event.preventDefault(); setSaved(true); }}>
            <label>Full name<input value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} /></label>
            <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
            <label>Delivery address<textarea rows="3" placeholder="Add your preferred delivery address" maxLength={250} /></label>
            <button type="submit" className="primary-button">Save changes <span>→</span></button>
            {saved && <p className="inline-success" role="status">Your profile has been updated.</p>}
          </form>
        </section>
      )}
      {view === "wishlist" && (
        <section>
          <div className="section-heading"><div><p className="eyebrow">Saved for later</p><h1>Your wishlist</h1></div><span className="results-count">{savedBooks.length} books</span></div>
          {savedBooks.length ? <div className="book-grid portal-grid">{savedBooks.map((book) => <BookCard key={book.id} book={book} addToCart={addToCart} cartQuantity={cart.find((item) => item.id === book.id)?.quantity || 0} isWishlisted onWishlist={onWishlist} onDetails={onDetails} />)}</div> : <div className="portal-card"><p>Your saved stories will be right here. Tap the heart on any book to keep it close.</p><button className="primary-button" type="button" onClick={onBack}>Find a book <span>→</span></button></div>}
        </section>
      )}
      {view === "orders" && (
        <section><p className="eyebrow">Your bookshelf, in motion</p><h1>Order history</h1><p className="portal-intro">Track deliveries and revisit your past purchases.</p>
          <div className="order-list">{orders.map((order) => <article className="order-card" key={order.id}><div className="order-heading"><div><strong>{order.id}</strong><span>Placed {order.date}</span></div><span className="order-status">{order.status}</span></div><p>{order.items}</p><div className="order-footer"><span>Total <strong>${order.total.toFixed(2)}</strong></span><span className="tracking-copy">📦 {order.tracking}</span><button className="outline-button" type="button" onClick={() => downloadInvoice(order)}>↓ Invoice</button></div></article>)}</div>
        </section>
      )}
      {view === "notifications" && (
        <section><p className="eyebrow">The latest from your bookshop</p><h1>Notifications</h1><p className="portal-intro">A few little updates for your next chapter.</p>
          <div className="notification-list"><article><span className="notification-dot" /><div><strong>Your order is on its way</strong><p>Order #BN-2048 has left our shop. Your books are expected this Thursday.</p><small>Today · Order update</small></div></article><article><span className="notification-dot" /><div><strong>A story you saved is waiting</strong><p>One of your wishlist favorites is still in stock. Happy reading!</p><small>Yesterday · Wishlist</small></div></article><article><span className="notification-dot read" /><div><strong>Welcome to BookNest</strong><p>Your reading nook is ready whenever you are.</p><small>Earlier · Welcome</small></div></article></div>
        </section>
      )}
    </main>
  );
}

function BookDetails({ book, rating, setRating, onClose, onAdd, wishlisted, onWishlist }) {
  const [submitted, setSubmitted] = useState(false);
  if (!book) return null;
  return <div className="details-overlay" role="presentation"><button className="details-backdrop" type="button" onClick={onClose} aria-label="Close book details" /><section className="details-card" role="dialog" aria-modal="true" aria-labelledby="details-title"><button type="button" className="drawer-close details-close" onClick={onClose} aria-label="Close details">×</button><div className={`details-cover book-cover ${book.cover}`}><span className="cover-mark">BN</span><span className="cover-title">{book.coverTitle}</span><span className="cover-author">{book.author.toUpperCase()}</span></div><div className="details-copy"><p className="eyebrow">{book.category} · {book.label}</p><h2 id="details-title">{book.title}</h2><p className="book-author">by {book.author}</p><p className="detail-rating"><span>★★★★★</span> {book.rating} <small> · Reader reviews</small></p><p className="details-description">A thoughtful, beautifully told story chosen by our booksellers. Find a quiet moment, settle in, and let this one take you somewhere new.</p><p className="isbn-line">ISBN {book.isbn} <span>·</span> Paperback <span>·</span> In stock ({book.stock})</p><div className="detail-actions"><strong>${book.price.toFixed(2)}</strong><button className="primary-button" type="button" onClick={() => onAdd(book.id)}>Add to bag <span>→</span></button><button type="button" className={`detail-heart${wishlisted ? " saved" : ""}`} onClick={() => onWishlist(book.id)} aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}>{wishlisted ? "♥" : "♡"}</button></div><form className="review-form" onSubmit={(event) => { event.preventDefault(); setSubmitted(true); }}><h3>Leave a little love</h3><label>Your rating <select value={rating} onChange={(event) => setRating(Number(event.target.value))}><option value="5">★★★★★ — Loved it</option><option value="4">★★★★☆ — Really enjoyed it</option><option value="3">★★★☆☆ — It was good</option><option value="2">★★☆☆☆ — Not for me</option><option value="1">★☆☆☆☆ — Disappointing</option></select></label><label>Your review<textarea placeholder="What did you think of this book?" rows="2" maxLength={500} required /></label><button className="outline-button" type="submit">Submit review</button>{submitted && <small className="inline-success" role="status">Thanks for sharing your thoughts!</small>}</form></div></section></div>;
}

const dashboardSections = {
  seller: ["Overview", "Books & inventory", "Orders", "Sales reports"],
  admin: ["Overview", "Users", "Sellers", "Books", "Categories", "Inventory", "Orders", "Payments", "Coupons", "Analytics", "Reports"],
};

function Dashboard({ role, inventory, setInventory, onBack }) {
  const [section, setSection] = useState("Overview");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState("");
  const [report, setReport] = useState("This month");
  const seller = role === "seller";
  const sections = dashboardSections[role];
  const adminRows = {
    Users: [["Alex Morgan", "Customer", "Active"], ["Jamie Lee", "Customer", "Active"], ["Taylor Reed", "Customer", "Review"]],
    Sellers: [["North Star Books", "Seller", "Verified"], ["Paper & Pine", "Seller", "Verified"], ["The Reading Room", "Seller", "Pending"]],
    Categories: [["Fiction", "248 titles", "Active"], ["Fantasy", "96 titles", "Active"], ["Nonfiction", "174 titles", "Active"]],
    Orders: [["#BN-2048", "Alex Morgan", "$42.00", "Shipped"], ["#BN-2047", "Jamie Lee", "$28.00", "Processing"], ["#BN-2046", "Taylor Reed", "$65.00", "Delivered"]],
    Payments: [["PAY-9317", "Razorpay", "$42.00", "Settled"], ["PAY-9316", "Card", "$28.00", "Settled"], ["PAY-9315", "COD", "$65.00", "Pending"]],
    Coupons: [["READMORE10", "10% off", "238 uses"], ["FREESHIP", "Free shipping", "124 uses"], ["WELCOME15", "15% off", "86 uses"]],
  };
  const products = seller ? inventory.slice(0, 5) : inventory;
  const isTableSection = ["Users", "Sellers", "Categories", "Orders", "Payments", "Coupons"].includes(section);

  function saveBook(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nextBook = {
      id: editing ? editing.id : Date.now(),
      title: form.get("title").trim(),
      author: form.get("author").trim(),
      category: form.get("category"),
      price: Number(form.get("price")),
      label: editing ? editing.label : "New arrival",
      cover: editing ? editing.cover : "cover-sage",
      coverTitle: (form.get("title").trim().toUpperCase().slice(0, 24)),
      isbn: editing ? editing.isbn : "978-1-0000-0000-0",
      rating: editing ? editing.rating : 5,
      stock: Number(form.get("stock")),
    };
    setInventory((current) => editing ? current.map((book) => book.id === editing.id ? nextBook : book) : [nextBook, ...current]);
    setShowForm(false);
    setEditing(null);
    setNotice(editing ? "Book details updated." : "Your new book is now in the catalog.");
  }

  return (
    <main className="dashboard page-width">
      <button type="button" className="portal-back" onClick={onBack}>← Return to bookstore</button>
      <div className="dashboard-title"><div><p className="eyebrow">{seller ? "Seller studio" : "BookNest operations"}</p><h1>{seller ? "Your shop, at a glance." : "Good afternoon, Morgan."}</h1><p>{seller ? "Manage your shelf, orders, and shop performance." : "Here’s what’s happening across your bookstore today."}</p></div><span className="dashboard-avatar">{seller ? "NS" : "MO"}</span></div>
      <div className="dashboard-layout">
        <aside className="dashboard-sidebar"><span className="sidebar-label">{seller ? "YOUR SHOP" : "MANAGEMENT"}</span>{sections.map((item) => <button key={item} type="button" className={section === item ? "selected" : ""} onClick={() => { setSection(item); setNotice(""); }}>{item}<span>›</span></button>)}<div className="sidebar-shop"><span className="shop-avatar">{seller ? "NS" : "BN"}</span><div><strong>{seller ? "North Star Books" : "BookNest"}</strong><small>{seller ? "Verified seller" : "Administrator"}</small></div></div></aside>
        <section className="dashboard-content">
          <div className="dashboard-section-heading"><div><h2>{section}</h2><p>{section === "Overview" ? "A quick look at your store's performance." : `Manage ${section.toLowerCase()} and keep everything running smoothly.`}</p></div>{(seller && section === "Books & inventory") || (!seller && section === "Books") ? <button className="primary-button dashboard-action" type="button" onClick={() => { setEditing(null); setShowForm((value) => !value); }}>＋ Add a book</button> : null}</div>
          {notice && <p className="inline-success" role="status">{notice}</p>}
          {section === "Overview" && <><div className="stat-grid"><article><span>Gross sales</span><strong>{seller ? "$4,820" : "$48,290"}</strong><small>↗ 12.8% from last month</small></article><article><span>Orders</span><strong>{seller ? "86" : "1,284"}</strong><small>↗ 8.2% from last month</small></article><article><span>Books in stock</span><strong>{inventory.reduce((sum, book) => sum + book.stock, 0)}</strong><small>{seller ? "Across your catalog" : "Across all sellers"}</small></article><article><span>Average order</span><strong>{seller ? "$38.40" : "$37.61"}</strong><small>↗ 3.4% from last month</small></article></div><div className="chart-card"><div className="chart-heading"><div><h3>Revenue overview</h3><p>Sales performance through the year</p></div><select value={report} onChange={(event) => setReport(event.target.value)} aria-label="Revenue reporting period"><option>This month</option><option>Last 6 months</option><option>This year</option></select></div><div className="bar-chart" aria-label="Revenue bar chart">{[44, 62, 51, 74, 58, 84, 66, 94, 70, 82, 61, 100].map((height, index) => <div key={index}><span style={{ height: `${height}%` }} /><small>{["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][index]}</small></div>)}</div></div><div className="dashboard-table-card"><h3>Recent orders</h3><div className="table-scroll"><table><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead><tbody>{adminRows.Orders.map((row) => <tr key={row[0]}>{row.map((cell) => <td key={cell}>{cell}</td>)}</tr>)}</tbody></table></div></div></>}
          {(seller && section === "Books & inventory") || (!seller && section === "Books") || section === "Inventory" ? <><div className="inventory-toolbar"><span>{products.length} titles in your catalog</span><span>Low stock: {inventory.filter((book) => book.stock < 10).length}</span></div>{showForm && <form className="book-edit-form" onSubmit={saveBook}><label>Title<input name="title" defaultValue={editing?.title || ""} required maxLength={120} /></label><label>Author<input name="author" defaultValue={editing?.author || ""} required maxLength={80} /></label><label>Category<select name="category" defaultValue={editing?.category || "Fiction"}><option>Fiction</option><option>Fantasy</option><option>Nonfiction</option></select></label><label>Price ($)<input name="price" type="number" min="0.01" step="0.01" defaultValue={editing?.price || ""} required /></label><label>Stock<input name="stock" type="number" min="0" step="1" defaultValue={editing?.stock ?? ""} required /></label><div className="form-buttons"><button className="primary-button" type="submit">{editing ? "Save book" : "Add book"}</button><button className="outline-button" type="button" onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</button></div></form>}<div className="dashboard-table-card"><div className="table-scroll"><table><thead><tr><th>Book</th><th>Category</th><th>Price</th><th>In stock</th><th>Actions</th></tr></thead><tbody>{products.map((book) => <tr key={book.id}><td><strong>{book.title}</strong><small className="table-subtext">{book.author}</small></td><td>{book.category}</td><td>${book.price.toFixed(2)}</td><td><span className={book.stock < 10 ? "stock-low" : ""}>{book.stock}</span></td><td><div className="row-actions"><button type="button" onClick={() => { setEditing(book); setShowForm(true); }}>Edit</button><button type="button" className="delete-action" onClick={() => { if (window.confirm(`Remove “${book.title}” from the catalog?`)) { setInventory((current) => current.filter((item) => item.id !== book.id)); setNotice("Book removed from the catalog."); } }}>Delete</button></div></td></tr>)}</tbody></table></div></div></> : null}
          {isTableSection && <div className="dashboard-table-card"><div className="table-scroll"><table><thead><tr>{(section === "Users" ? ["Name", "Role", "Status"] : section === "Sellers" ? ["Seller", "Account", "Status"] : section === "Categories" ? ["Category", "Catalog", "Status"] : section === "Orders" ? ["Order", "Customer", "Total", "Status"] : section === "Payments" ? ["Reference", "Method", "Amount", "Status"] : ["Code", "Offer", "Redemptions"]).map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{adminRows[section].map((row) => <tr key={row[0]}>{row.map((cell) => <td key={cell}>{cell}</td>)}</tr>)}</tbody></table></div>{section === "Coupons" && <button className="outline-button table-cta" type="button" onClick={() => setNotice("Coupon creation form is ready for your next promotion.")}>＋ Create coupon</button>}{section === "Orders" && <button className="outline-button table-cta" type="button" onClick={() => setNotice("Order status updated to Processing.")}>Update selected order</button>}</div>}
          {["Sales reports", "Analytics", "Reports"].includes(section) && <div className="chart-card report-panel"><h3>{section === "Sales reports" ? "Shop sales report" : "Performance report"}</h3><p>Review revenue, order volume, and top-performing books for your selected period.</p><label>Report period <select value={report} onChange={(event) => setReport(event.target.value)}><option>This month</option><option>Last 6 months</option><option>This year</option></select></label><button className="primary-button" type="button" onClick={() => { const blob = new Blob([`BookNest ${section} — ${report}\nRevenue,$48,290\nOrders,1284\nBooks in stock,${inventory.length}`], { type: "text/csv" }); const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "booknest-report.csv"; link.click(); URL.revokeObjectURL(link.href); setNotice("Your report has been downloaded."); }}>↓ Download report</button></div>}
        </section>
      </div>
    </main>
  );
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

async function postCheckoutRequest(path, body) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error("Could not reach checkout. Start the payment API and check VITE_API_BASE_URL.");
    }
    throw error;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The checkout service returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(data.error || "The checkout request could not be completed.");
  }

  return data;
}

function loadRazorpayCheckout() {
  if (window.Razorpay) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => {
      if (window.Razorpay) {
        resolve();
      } else {
        reject(new Error("Razorpay checkout did not initialize. Please try again."));
      }
    };
    script.onerror = () => reject(new Error("Razorpay checkout could not be loaded. Please try again."));
    document.body.appendChild(script);
  });
}

export default function App() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All books");
  const [sortOrder, setSortOrder] = useState("featured");
  const [priceLimit, setPriceLimit] = useState(60);
  const [role, setRole] = useState("customer");
  const [activeView, setActiveView] = useState("home");
  const [inventory, setInventory] = useState(books);
  const [wishlist, setWishlist] = useState([]);
  const [detailBook, setDetailBook] = useState(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewSent, setReviewSent] = useState(false);
  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [orderConfirmation, setOrderConfirmation] = useState(null);
  const [orders, setOrders] = useState([
    { id: "#BN-2048", date: "Dec 18, 2026", items: "The Creative Act, Small Things Like These", total: 48.99, payment: "Online payment", status: "On the way", tracking: "Tracking: BNX-2048-NA" },
    { id: "#BN-1932", date: "Nov 02, 2026", items: "Tomorrow, and Tomorrow, and Tomorrow", total: 22.99, payment: "Cash on delivery", status: "Delivered", tracking: "Delivered Nov 06" },
  ]);
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  const authMode = pathname === "/signup" ? "signup" : pathname === "/login" ? "login" : pathname === "/forgot-password" ? "forgot" : null;
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const cartItems = cart
    .map((item) => {
      const book = inventory.find((candidate) => candidate.id === item.id);
      return book ? { ...book, quantity: item.quantity } : null;
    })
    .filter(Boolean);
  const subtotal = cartItems.reduce((total, item) => total + item.price * item.quantity, 0);
  const shipping = subtotal === 0 || subtotal >= 50 ? 0 : 4.99;
  const total = subtotal + shipping;

  const visibleBooks = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const filtered = inventory.filter((book) => {
      const matchesCategory = category === "All books" || book.category === category;
      const matchesQuery =
        !normalizedQuery ||
        `${book.title} ${book.author} ${book.category} ${book.isbn}`.toLowerCase().includes(normalizedQuery);
      return matchesCategory && matchesQuery && book.price <= priceLimit;
    });
    if (sortOrder === "price-low") return filtered.sort((a, b) => a.price - b.price);
    if (sortOrder === "price-high") return filtered.sort((a, b) => b.price - a.price);
    if (sortOrder === "rating") return filtered.sort((a, b) => b.rating - a.rating);
    return filtered;
  }, [category, inventory, priceLimit, query, sortOrder]);

  if (authMode) {
    return <AuthPage mode={authMode} />;
  }

  function toggleWishlist(bookId) {
    setWishlist((current) => current.includes(bookId) ? current.filter((id) => id !== bookId) : [...current, bookId]);
  }

  function scrollToBooks() {
    document.getElementById("collection")?.scrollIntoView({ behavior: "smooth" });
  }

  function addToCart(bookId) {
    setCart((currentCart) => {
      const existing = currentCart.find((item) => item.id === bookId);
      if (existing?.quantity >= 10) return currentCart;
      if (existing) {
        return currentCart.map((item) => item.id === bookId ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [...currentCart, { id: bookId, quantity: 1 }];
    });
  }

  function changeQuantity(bookId, quantity) {
    setCart((currentCart) => quantity <= 0
      ? currentCart.filter((item) => item.id !== bookId)
      : currentCart.map((item) => item.id === bookId ? { ...item, quantity } : item));
  }

  async function handleCheckout(event) {
    event.preventDefault();
    setCheckoutBusy(true);
    setCheckoutError("");
    const formData = new FormData(event.currentTarget);
    const customer = {
      name: formData.get("name"),
      email: formData.get("email"),
      phone: formData.get("phone"),
      address: formData.get("address"),
    };
    const items = cart.map(({ id, quantity }) => ({ id, quantity }));
    const paymentMethod = formData.get("paymentMethod");
    const couponCode = String(formData.get("couponCode") || "").trim().toUpperCase();
    const couponPercent = couponCode === "READMORE10" ? 10 : couponCode === "WELCOME15" ? 15 : 0;
    const orderTotal = total - subtotal * couponPercent / 100;

    try {
      if (paymentMethod === "cod") {
        const order = await postCheckoutRequest("/api/orders/cod", { customer, items, couponCode });
        setOrders((current) => [{ id: order.orderNumber || `#BN-${Date.now().toString().slice(-4)}`, date: new Date().toLocaleDateString(), items: cartItems.map((item) => item.title).join(", "), total: orderTotal, payment: "Cash on delivery", status: "Processing", tracking: "Tracking details will be shared soon" }, ...current]);
        setCart([]);
        setCartOpen(false);
        setOrderConfirmation({ orderNumber: order.orderNumber, paymentMethod: "cod" });
        return;
      }

      const order = await postCheckoutRequest("/api/payments/razorpay/order", { customer, items, couponCode });
      await loadRazorpayCheckout();
      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: "BookNest",
        description: "A shelf full of good stories",
        order_id: order.razorpayOrderId,
        prefill: {
          name: customer.name,
          email: customer.email,
          contact: customer.phone,
        },
        theme: { color: "#263f31" },
        handler: async (payment) => {
          setCheckoutBusy(true);
          setCheckoutError("");
          try {
            const verified = await postCheckoutRequest("/api/payments/razorpay/verify", {
              razorpay_order_id: payment.razorpay_order_id,
              razorpay_payment_id: payment.razorpay_payment_id,
              razorpay_signature: payment.razorpay_signature,
            });
            setOrders((current) => [{ id: verified.orderNumber || `#BN-${Date.now().toString().slice(-4)}`, date: new Date().toLocaleDateString(), items: cartItems.map((item) => item.title).join(", "), total: orderTotal, payment: "Online payment", status: "Processing", tracking: "Tracking details will be shared soon" }, ...current]);
            setCart([]);
            setCartOpen(false);
            setOrderConfirmation({ orderNumber: verified.orderNumber, paymentMethod: "razorpay" });
          } catch (error) {
            setCheckoutError(error instanceof Error ? error.message : "Payment verification failed. Contact support before retrying.");
          } finally {
            setCheckoutBusy(false);
          }
        },
        modal: {
          ondismiss: () => setCheckoutBusy(false),
        },
      });

      checkout.on("payment.failed", (payment) => {
        setCheckoutError(payment.error?.description || "Payment was not completed. You can try again or choose cash on delivery.");
      });
      checkout.open();
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : "Checkout could not be started.");
    } finally {
      setCheckoutBusy(false);
    }
  }

  return (
    <>
      <div className="shipping-bar">
        <span className="shipping-inner">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M3 6h12v11H3zM15 10h4l3 3v4h-7z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
            <circle cx="7" cy="18" r="1.7" fill="currentColor" />
            <circle cx="18" cy="18" r="1.7" fill="currentColor" />
          </svg>
          Free shipping on orders over $50
        </span>
      </div>
      <header className="site-header">
        <button className="brand brand-button" type="button" onClick={() => { setActiveView("home"); setRole("customer"); }} aria-label="BookNest home">
          <img className="brand-mark" src={booknestMark} alt="" />
          <span>BookNest</span>
        </button>
        <nav className="main-nav" aria-label="Main navigation">
          <button type="button" onClick={() => { setRole("customer"); setActiveView("home"); setTimeout(scrollToBooks, 0); }}>Browse</button>
          <button type="button" onClick={() => { setRole("customer"); setActiveView("home"); setTimeout(() => document.getElementById("categories")?.scrollIntoView({ behavior: "smooth" }), 0); }}>Categories</button>
          <button type="button" onClick={() => { setRole("customer"); setActiveView("home"); setTimeout(() => document.getElementById("bestsellers")?.scrollIntoView({ behavior: "smooth" }), 0); }}>Bestsellers</button>
          <a href="/login">Sign in</a>
        </nav>
        {role === "customer" && activeView === "home" ? <label className="search-box">
          <Icon name="search" />
          <input
            type="search"
            placeholder="Search by title, author, or ISBN"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search books"
          />
          <kbd>ISBN</kbd>
        </label> : <div className="header-spacer" />}
        <div className="header-actions">
          {role === "customer" && <>
            <button type="button" className={`header-icon-button${activeView === "wishlist" ? " active" : ""}`} onClick={() => setActiveView(activeView === "wishlist" ? "home" : "wishlist")} aria-label={`Wishlist, ${wishlist.length} saved books`} title="Wishlist">♡<span className="action-count">{wishlist.length}</span></button>
            <button type="button" className={`header-icon-button notification-button${activeView === "notifications" ? " active" : ""}`} onClick={() => setActiveView(activeView === "notifications" ? "home" : "notifications")} aria-label="Notifications" title="Notifications"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></svg><i /></button>
            <button type="button" className="header-icon-button profile-button" onClick={() => setActiveView(activeView === "profile" ? "home" : "profile")} aria-label="Your profile" title="Your profile">A</button>
            <button className="cart-button" type="button" aria-label={`Shopping bag, ${cartCount} items`} onClick={() => { setCartOpen(true); setCheckoutError(""); }}>
              <Icon name="bag" /><span className="cart-label">Bag</span><span className="cart-count">{cartCount}</span>
            </button>
          </>}
          <label className="role-picker"><span>View</span><select aria-label="Switch demo role" value={role} onChange={(event) => { setRole(event.target.value); setActiveView("home"); }}><option value="customer">Customer</option><option value="seller">Seller</option><option value="admin">Admin</option></select></label>
        </div>
      </header>

      {role !== "customer" ? <Dashboard role={role} inventory={inventory} setInventory={setInventory} onBack={() => { setRole("customer"); setActiveView("home"); }} /> : activeView !== "home" ? <CustomerHub view={activeView} books={inventory} wishlist={wishlist} orders={orders} onBack={() => setActiveView("home")} onWishlist={toggleWishlist} onDetails={setDetailBook} addToCart={addToCart} cart={cart} /> : <main>
        <section className="hero page-width" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow"><Icon name="sparkle" size={18} /> The slow reading edit</p>
            <h1 id="hero-title">A little more<br className="desktop-break" /> room for stories.</h1>
            <p className="hero-description">
              Find a story to get lost in. Discover handpicked fiction, fresh voices, and timeless favorites.
            </p>
            <button type="button" className="primary-button" onClick={scrollToBooks}>
              Explore the collection <span aria-hidden="true">→</span>
            </button>
            <button type="button" className="hero-secondary" onClick={() => { setActiveView("orders"); }}>Track an order <span>↗</span></button>
            <div className="hero-note">
              <span className="note-stars" aria-hidden="true">★★★★★</span>
              <span>Loved by readers, chosen by booksellers</span>
            </div>
          </div>
          <div className="hero-image" role="img" aria-label="Books resting in a warm afternoon sun">
            <div className="image-caption">
              <span>Take your time.</span>
              <span>Find your next favorite.</span>
            </div>
          </div>
        </section>

        <section className="home-categories page-width" aria-label="Shop by category">
          {[["Fiction", "For the love of a good story", "✧"], ["Fantasy", "A little bit of magic", "✳"], ["Nonfiction", "True stories, new ideas", "⌑"]].map(([name, copy, symbol]) => <button key={name} type="button" onClick={() => { setCategory(name); scrollToBooks(); }}><span className="category-symbol">{symbol}</span><span><strong>{name}</strong><small>{copy}</small></span><b>→</b></button>)}
        </section>

        <section className="shelf-section page-width" id="bestsellers">
          <div className="section-heading"><div><p className="eyebrow section-eyebrow">Loved around the world</p><h2>The books everyone’s talking about.</h2></div><button type="button" className="text-link" onClick={scrollToBooks}>Shop bestsellers <span>→</span></button></div>
          <div className="book-grid">{inventory.filter((book) => book.label === "Bestseller" || book.rating >= 4.8).slice(0, 4).map((book) => <BookCard key={book.id} book={book} addToCart={addToCart} cartQuantity={cart.find((item) => item.id === book.id)?.quantity || 0} isWishlisted={wishlist.includes(book.id)} onWishlist={toggleWishlist} onDetails={setDetailBook} />)}</div>
        </section>

        <section className="collection page-width" id="collection">
          <div className="section-heading">
            <div>
              <p className="eyebrow section-eyebrow">A shelf for every mood</p>
              <h2>Stories worth staying in for.</h2>
            </div>
            <a className="text-link" href="#categories">Browse all books <span aria-hidden="true">→</span></a>
          </div>

          <div className="collection-tools" id="categories">
            <div className="category-list" role="group" aria-label="Filter by category">
              {categories.map((item) => (
                <button
                  type="button"
                  className={`category-chip${category === item ? " active" : ""}`}
                  key={item}
                  onClick={() => setCategory(item)}
                  aria-pressed={category === item}
                >
                  {item}
                </button>
              ))}
            </div>
            <div className="filter-controls"><label>Under <select value={priceLimit} onChange={(event) => setPriceLimit(Number(event.target.value))} aria-label="Maximum book price"><option value="60">$60</option><option value="20">$20</option><option value="18">$18</option><option value="16">$16</option></select></label><label>Sort <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} aria-label="Sort books"><option value="featured">Featured</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="rating">Top rated</option></select></label><span className="results-count">{visibleBooks.length} thoughtful picks</span></div>
          </div>

          {visibleBooks.length > 0 ? (
            <div className="book-grid">
              {visibleBooks.map((book) => (
                <BookCard
                  key={book.id}
                  book={book}
                  addToCart={addToCart}
                  cartQuantity={cart.find((item) => item.id === book.id)?.quantity || 0}
                  isWishlisted={wishlist.includes(book.id)}
                  onWishlist={toggleWishlist}
                  onDetails={setDetailBook}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <Icon name="book" size={34} />
              <h3>No stories found just yet.</h3>
              <p>Try another title, author, or category.</p>
              <button type="button" className="text-link" onClick={() => { setQuery(""); setCategory("All books"); setPriceLimit(60); setSortOrder("featured"); }}>
                Clear filters
              </button>
            </div>
          )}
        </section>

        <section className="recommendation-strip page-width">
          <div><p className="eyebrow">A little something for your shelf</p><h2>Picked with you in mind.</h2><p>Stories with the same thoughtful, can’t-put-it-down feeling.</p><button className="text-link" type="button" onClick={() => { setCategory("All books"); scrollToBooks(); }}>Explore your recommendations <span>→</span></button></div><div className="recommendation-stack"><span className="stack-cover cover-sage">A GOOD<br />STORY</span><span className="stack-cover cover-coral">YOUR NEXT<br />CHAPTER</span><span className="stack-cover cover-blue">JUST FOR<br />YOU</span></div>
        </section>

        <section className="reading-note page-width">
          <div className="note-icon"><Icon name="sparkle" size={23} /></div>
          <div>
            <p className="eyebrow">A note from our booksellers</p>
            <h2>Good books make a little room for everything.</h2>
          </div>
          <a href="#collection" className="text-link">Find yours <span aria-hidden="true">→</span></a>
        </section>
      </main>}

      <footer className="site-footer">
        <div className="footer-inner page-width">
          <a className="brand footer-brand" href="#">
            <img className="brand-mark" src={booknestMark} alt="" />
            <span>BookNest</span>
          </a>
          <p>For the love of a good story.<br /><small>Curated with care. Delivered with love.</small></p>
          <div className="footer-links"><button type="button" onClick={() => { setRole("customer"); setActiveView("profile"); }}>My account</button><button type="button" onClick={() => { setRole("customer"); setActiveView("orders"); }}>Orders & returns</button><button type="button" onClick={() => { setRole("customer"); setActiveView("notifications"); }}>Help & updates</button></div>
          <span>© 2026 BookNest Booksellers</span>
        </div>
      </footer>
      {cartOpen && (
        <CheckoutDrawer
          cartItems={cartItems}
          subtotal={subtotal}
          shipping={shipping}
          total={total}
          onClose={() => setCartOpen(false)}
          onQuantityChange={changeQuantity}
          onSubmit={handleCheckout}
          busy={checkoutBusy}
          error={checkoutError}
        />
      )}
      {orderConfirmation && (
        <OrderConfirmation order={orderConfirmation} onClose={() => setOrderConfirmation(null)} />
      )}
      <BookDetails book={detailBook} rating={reviewRating} setRating={setReviewRating} onClose={() => setDetailBook(null)} onAdd={addToCart} wishlisted={detailBook ? wishlist.includes(detailBook.id) : false} onWishlist={toggleWishlist} />
    </>
  );
}
