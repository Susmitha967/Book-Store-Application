/**
 * Main BookNest storefront, authentication pages, customer account hub, checkout drawer,
 * and seller/admin dashboards.
 */
import React, { useEffect, useMemo, useState } from "react";
import BookCard from "../components/BookCard.jsx";
import BookCoverArt from "../components/BookCoverArt.jsx";
import Icon from "../components/Icon.jsx";
import booknestMark from "../assets/booknest-mark.svg";
import { formatCurrency } from "../utils/currency.js";
import { loadRazorpayScript } from "../utils/razorpay.js";
import {
  confirmFirebasePasswordReset,
  isFirebaseConfigured,
  sendFirebasePasswordReset,
  signInFirebaseEmailPassword,
  signInWithGooglePopup,
  syncFirebasePasswordAccount,
} from "../utils/firebaseAuth.js";

/** Password field with show/hide visibility toggle. */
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
          maxLength={72}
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

/** Renders /login, /signup, /forgot-password, and /reset-password views including Google Sign-In. */
function AuthPage({ mode }) {
  const isSignup = mode === "signup";
  const isForgot = mode === "forgot";
  const isReset = mode === "reset";
  const searchParams = isReset ? new URLSearchParams(window.location.search) : null;
  const resetTokenFromUrl = searchParams ? searchParams.get("token") || "" : "";
  const firebaseOobCode = searchParams ? searchParams.get("oobCode") || "" : "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();

    if ((isSignup || isReset) && password !== confirmPassword) {
      setFeedback({ type: "error", message: "Those passwords do not match. Please try again." });
      return;
    }

    const formData = new FormData(event.currentTarget);

    if (isForgot) {
      const email = String(formData.get("email") || "").trim();
      setBusy(true);
      setFeedback(null);
      try {
        if (isFirebaseConfigured) {
          await sendFirebasePasswordReset(email);
          setFeedback({
            type: "info",
            message:
              "If this email is registered with Firebase Email/Password, a password reset link has been sent. Please check your inbox and spam folder.",
          });
        } else {
          const data = await requestBookApi("/api/auth/forgot-password", {
            method: "POST",
            body: { email },
            timeoutMs: 30000,
          });
          setFeedback({
            type: data.data?.emailSent === false ? "error" : "info",
            message: data.message || "If an account exists for that email, a password reset link has been sent.",
            resetUrl: data.data?.resetUrl || "",
          });
        }
      } catch (error) {
        setFeedback({ type: "error", message: error instanceof Error ? error.message : "Could not send reset link." });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (isReset) {
      const token = String(formData.get("token") || resetTokenFromUrl).trim();
      if (!firebaseOobCode && !token) {
        setFeedback({ type: "error", message: "Reset token is missing. Open the link from your email again." });
        return;
      }
      setBusy(true);
      setFeedback(null);
      try {
        if (firebaseOobCode) {
          await confirmFirebasePasswordReset(firebaseOobCode, password);
          setFeedback({
            type: "info",
            message: "Password updated! Sign in with your new password.",
          });
          window.setTimeout(() => window.location.assign("/login"), 1200);
          return;
        }
        await requestBookApi("/api/auth/reset-password", {
          method: "POST",
          body: { token, password },
        });
        window.location.assign("/");
      } catch (error) {
        setFeedback({ type: "error", message: error instanceof Error ? error.message : "Could not reset password." });
      } finally {
        setBusy(false);
      }
      return;
    }

    const email = String(formData.get("email") || "").trim();
    const remember = formData.get("remember") === "on";
    const body = {
      email,
      password,
      ...(isSignup ? { name: formData.get("name") } : { remember }),
    };
    setBusy(true);
    setFeedback(null);
    try {
      await requestBookApi(`/api/auth/${isSignup ? "signup" : "login"}`, { method: "POST", body });
      await syncFirebasePasswordAccount(email, password);
      window.location.assign("/");
    } catch (error) {
      if (!isSignup && isFirebaseConfigured && error?.status === 401) {
        try {
          const idToken = await signInFirebaseEmailPassword(email, password);
          await requestBookApi("/api/auth/firebase-password-login", {
            method: "POST",
            body: { idToken, password, remember },
          });
          window.location.assign("/");
          return;
        } catch (firebaseErr) {
          if (firebaseErr?.status && firebaseErr.status !== 401) {
            setFeedback({ type: "error", message: firebaseErr.message || "Could not sign in." });
            return;
          }
        }
      }
      setFeedback({ type: "error", message: error instanceof Error ? error.message : "Could not sign in." });
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleSignIn() {
    setBusy(true);
    setFeedback(null);
    try {
      const idToken = await signInWithGooglePopup();
      await requestBookApi("/api/auth/google", {
        method: "POST",
        body: { idToken },
      });
      window.location.assign("/");
    } catch (error) {
      setFeedback({
        type: "error",
        message: error instanceof Error ? error.message : "Google Sign-In failed.",
      });
    } finally {
      setBusy(false);
    }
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
            <h1>{isSignup ? "Make a little room for reading." : isForgot || isReset ? "A fresh start is just around the page." : "Welcome back to your bookshelf."}</h1>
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
            <h2 id="auth-title">{isSignup ? "Create your account" : isForgot ? "Reset your password" : isReset ? "Choose a new password" : "Welcome back"}</h2>
            <p>{isSignup ? "A favorite bookshop, just for you." : isForgot ? "Enter your email and we’ll send you a link to get back in." : isReset ? "Enter your new password below to regain access to your account." : "Sign in to pick up where your next story begins."}</p>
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
            {!isReset && (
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
            )}

            {isReset && !resetTokenFromUrl && !firebaseOobCode && (
              <label className="auth-field" htmlFor="reset-token">
                <span>Reset token</span>
                <input
                  id="reset-token"
                  name="token"
                  type="text"
                  placeholder="Paste the token from your email"
                  required
                />
              </label>
            )}

            {!isForgot && <PasswordInput
              id={`password-${mode}`}
              label={isReset ? "New password" : "Password"}
              autoComplete={isSignup || isReset ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
            />}

            {(isSignup || isReset) && (
              <PasswordInput
                id="confirm-password"
                label="Confirm password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={8}
              />
            )}

            {!isSignup && !isForgot && !isReset && (
              <label className="auth-checkbox">
                <input type="checkbox" name="remember" />
                <span>Keep me signed in</span>
              </label>
            )}

            <button type="submit" className="auth-submit" disabled={busy}>
              {busy ? "Please wait…" : isSignup ? "Create account" : isForgot ? "Send reset link" : isReset ? "Update password" : "Sign in"}
              <span aria-hidden="true">→</span>
            </button>

            {!isForgot && !isReset && (
              <>
                <div className="auth-divider" aria-hidden="true">
                  <span>or</span>
                </div>
                <button
                  type="button"
                  className="auth-google-btn"
                  onClick={handleGoogleSignIn}
                  disabled={busy}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                  </svg>
                  <span>Continue with Google</span>
                </button>
              </>
            )}

            {feedback && (
              <div className={`auth-feedback ${feedback.type}`} role={feedback.type === "error" ? "alert" : "status"}>
                <p style={{ margin: 0 }}>{feedback.message}</p>
                {feedback.resetUrl && (
                  <p style={{ margin: "6px 0 0" }}>
                    <a href={feedback.resetUrl} style={{ textDecoration: "underline", fontWeight: 700 }}>
                      Open reset password page →
                    </a>
                  </p>
                )}
              </div>
            )}
          </form>

          <p className="auth-switch">
            {isForgot || isReset ? "Remembered your password?" : isSignup ? "Already have an account?" : "New to BookNest?"}{" "}
            <a href={isForgot || isReset ? "/login" : isSignup ? "/login" : "/signup"}>
              {isForgot || isReset ? "Sign in" : isSignup ? "Sign in" : "Create an account"}
            </a>
          </p>
          {!isSignup && !isForgot && !isReset && <p className="auth-switch auth-forgot"><a href="/forgot-password">Forgot your password?</a></p>}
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

/** Slide-over shopping bag and checkout drawer supporting coupons, COD, Razorpay, and Stripe. */
function CheckoutDrawer({
  cartItems,
  subtotal,
  shipping,
  total,
  onClose,
  onQuantityChange,
  onSubmit,
  customer,
  busy,
  error,
  paymentConfig,
  storePolicy,
}) {
  const [couponCode, setCouponCode] = useState("");
  const [couponDiscount, setCouponDiscount] = useState({ type: "percentage", percent: 0, flatAmount: 0 });
  const [couponMessage, setCouponMessage] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const methods = paymentConfig?.methods || {
    cod: { enabled: true, mode: "live" },
    razorpay: { enabled: false, mode: "unconfigured" },
    stripe: { enabled: false, mode: "unconfigured" },
  };
  const [paymentMethod, setPaymentMethod] = useState("cod");

  useEffect(() => {
    if (paymentMethod === "razorpay" && !methods.razorpay?.enabled) {
      setPaymentMethod(methods.stripe?.enabled ? "stripe" : "cod");
    } else if (paymentMethod === "stripe" && !methods.stripe?.enabled) {
      setPaymentMethod(methods.razorpay?.enabled ? "razorpay" : "cod");
    }
  }, [methods.razorpay?.enabled, methods.stripe?.enabled, paymentMethod]);

  const discountAmount = couponDiscount.type === "flat"
    ? Math.min(subtotal, couponDiscount.flatAmount || 0)
    : Math.round(subtotal * (couponDiscount.percent || 0)) / 100;
  const discountedTotal = Math.max(0, Math.round((total - discountAmount) * 100) / 100);

  async function applyCoupon() {
    const code = couponCode.trim().toUpperCase();
    setCouponBusy(true);
    setCouponMessage("");
    try {
      const data = await requestBookApi("/api/coupons/validate", {
        method: "POST",
        body: { code, subtotal },
      });
      const coupon = data.data.coupon;
      setCouponCode(coupon.code);
      if (coupon.discountType === "flat") {
        setCouponDiscount({ type: "flat", percent: 0, flatAmount: Number(coupon.flatAmount) || 0 });
        setCouponMessage(`${coupon.code} applied — ${formatCurrency(coupon.flatAmount)} off your books.`);
      } else {
        setCouponDiscount({ type: "percentage", percent: Number(coupon.percent) || 0, flatAmount: 0 });
        setCouponMessage(`${coupon.code} applied — ${coupon.percent}% off your books.`);
      }
    } catch (requestError) {
      setCouponDiscount({ type: "percentage", percent: 0, flatAmount: 0 });
      setCouponMessage(requestError instanceof Error ? requestError.message : "That coupon is not valid.");
    } finally {
      setCouponBusy(false);
    }
  }

  const submitLabel = busy
    ? "Processing…"
    : paymentMethod === "razorpay"
      ? `Pay ${formatCurrency(discountedTotal)} with Razorpay`
      : paymentMethod === "stripe"
        ? `Pay ${formatCurrency(discountedTotal)} with Stripe`
        : "Place COD order";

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

        <form className="checkout-form" onSubmit={(event) => onSubmit(event, paymentMethod)}>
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
                    <span>{formatCurrency(item.price * item.quantity)}</span>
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
            <div>
              <input
                id="coupon-code"
                name="couponCode"
                value={couponCode}
                onChange={(event) => {
                  setCouponCode(event.target.value);
                  setCouponDiscount({ type: "percentage", percent: 0, flatAmount: 0 });
                  setCouponMessage("");
                }}
                placeholder="Enter a promo code"
                maxLength={24}
              />
              <button type="button" className="outline-button" onClick={applyCoupon} disabled={couponBusy}>
                {couponBusy ? "Checking…" : "Apply"}
              </button>
            </div>
            {couponMessage && <p className={discountAmount > 0 ? "coupon-success" : "checkout-error"} role={discountAmount > 0 ? "status" : "alert"}>{couponMessage}</p>}
          </div>

          <fieldset className="checkout-section">
            <legend>Delivery details</legend>
            <div className="checkout-fields">
              <label>
                Full name
                <input name="name" autoComplete="name" defaultValue={customer?.name || ""} required maxLength={100} />
              </label>
              <label>
                Email
                <input name="email" type="email" autoComplete="email" defaultValue={customer?.email || ""} required maxLength={254} />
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
            <label className={`payment-option${methods.razorpay?.enabled ? "" : " disabled"}`}>
              <input
                type="radio"
                name="paymentMethod"
                value="razorpay"
                disabled={!methods.razorpay?.enabled}
                checked={paymentMethod === "razorpay"}
                onChange={() => setPaymentMethod("razorpay")}
              />
              <span className="payment-option-copy">
                <strong>
                  Razorpay
                  {methods.razorpay?.mode === "test" && <span className="payment-sandbox-pill">Test mode</span>}
                  {!methods.razorpay?.enabled && <span className="payment-setup-pill">Setup required</span>}
                </strong>
                <span>
                  {methods.razorpay?.enabled
                    ? "UPI, cards, wallets & netbanking"
                    : "Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in backend/.env to enable"}
                </span>
              </span>
              <span className="payment-badge razorpay-badge">RAZORPAY</span>
            </label>
            <label className={`payment-option${methods.stripe?.enabled ? "" : " disabled"}`}>
              <input
                type="radio"
                name="paymentMethod"
                value="stripe"
                disabled={!methods.stripe?.enabled}
                checked={paymentMethod === "stripe"}
                onChange={() => setPaymentMethod("stripe")}
              />
              <span className="payment-option-copy">
                <strong>
                  Stripe
                  {methods.stripe?.mode === "test" && <span className="payment-sandbox-pill">Test mode</span>}
                  {!methods.stripe?.enabled && <span className="payment-setup-pill">Setup required</span>}
                </strong>
                <span>
                  {methods.stripe?.enabled
                    ? "Credit/debit cards & international checkout"
                    : "Add STRIPE_SECRET_KEY in backend/.env to enable"}
                </span>
              </span>
              <span className="payment-badge stripe-badge">STRIPE</span>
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

          <div className="delivery-perk-box">
            {subtotal > 0 && subtotal < storePolicy.freeShippingThreshold ? (
              <>
                <p>
                  Add <strong>{formatCurrency(storePolicy.freeShippingThreshold - subtotal)}</strong> more for <strong>free delivery</strong> (otherwise {formatCurrency(storePolicy.standardShippingFee)}).
                </p>
                <div className="delivery-progress" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, Math.round((subtotal / storePolicy.freeShippingThreshold) * 100))}%` }} />
                </div>
              </>
            ) : subtotal >= storePolicy.freeShippingThreshold ? (
              <p className="delivery-unlocked">✓ You’ve unlocked <strong>free delivery</strong> on this order!</p>
            ) : (
              <p>Free delivery on orders of <strong>{formatCurrency(storePolicy.freeShippingThreshold)}</strong> or more ({formatCurrency(storePolicy.standardShippingFee)} standard fee).</p>
            )}
            <small>Estimated delivery: {storePolicy.estimatedDeliveryDays} · Easy {storePolicy.returnWindowDays}-day returns if you’re not satisfied.</small>
          </div>

          <div className="checkout-summary">
            <div><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
            {discountAmount > 0 && (
              <div className="coupon-discount">
                <span>
                  Coupon discount{couponDiscount.type === "percentage" ? ` (${couponDiscount.percent}%)` : ""}
                </span>
                <span>−{formatCurrency(discountAmount)}</span>
              </div>
            )}
            <div><span>Delivery charge</span><span>{shipping === 0 ? "Free" : formatCurrency(shipping)}</span></div>
            <div className="checkout-total"><strong>Total</strong><strong>{formatCurrency(discountedTotal)}</strong></div>
          </div>

          {!customer && <p className="checkout-error" role="alert">Sign in to save your order to your account. <a href="/login">Sign in</a></p>}
          {error && <p className="checkout-error" role="alert">{error}</p>}

          <button type="submit" className="auth-submit checkout-submit" disabled={busy || cartItems.length === 0 || !customer}>
            {submitLabel}
            {!busy && <span aria-hidden="true">→</span>}
          </button>
          <p className="checkout-security">
            {paymentMethod === "cod"
              ? "Your order will be saved to your BookNest account."
              : paymentMethod === "razorpay"
                ? "Payments are securely verified by Razorpay before your order is confirmed."
                : "Payments are securely processed through Stripe Checkout."}
          </p>
        </form>
      </aside>
    </div>
  );
}

const TRACKING_STEPS = [
  { key: "placed", label: "Order placed" },
  { key: "packed", label: "Packed" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
];

function getTrackingStepIndex(status) {
  if (status === "delivered") return 3;
  if (status === "shipped") return 2;
  if (status === "packed") return 1;
  return 0;
}

/** Visual 4-step delivery progress bar and timestamped tracking timeline. */
function DeliveryTracker({ order }) {
  const isClosed = order.status === "cancelled" || order.status === "returned";
  const currentStep = getTrackingStepIndex(order.status);
  const events = Array.isArray(order.trackingEvents) ? order.trackingEvents : [];

  return (
    <div className="delivery-tracker">
      <div className="tracker-summary-row">
        <div>
          <span className="tracker-label">Tracking ID</span>
          <strong className="mono-ref">{order.trackingNumber || order.orderNumber}</strong>
        </div>
        <div>
          <span className="tracker-label">Carrier</span>
          <strong>{order.carrier || "BookNest Express"}</strong>
        </div>
        <div>
          <span className="tracker-label">{order.status === "delivered" ? "Delivered on" : "Est. delivery"}</span>
          <strong>
            {order.status === "delivered" && order.deliveredAt
              ? new Date(order.deliveredAt).toLocaleDateString()
              : order.estimatedDeliveryDate
                ? new Date(order.estimatedDeliveryDate).toLocaleDateString()
                : "3–5 business days"}
          </strong>
        </div>
      </div>

      {isClosed ? (
        <div className={`tracker-closed-banner tracker-${order.status}`}>
          This order has been <strong>{order.status}</strong>.
        </div>
      ) : (
        <ol className="tracker-stepper" aria-label="Delivery progress">
          {TRACKING_STEPS.map((step, index) => {
            const state = index < currentStep ? "completed" : index === currentStep ? "active" : "upcoming";
            return (
              <li key={step.key} className={`tracker-step ${state}`}>
                <span className="tracker-dot" aria-hidden="true">{index < currentStep ? "✓" : index + 1}</span>
                <span className="tracker-step-label">{step.label}</span>
              </li>
            );
          })}
        </ol>
      )}

      {events.length > 0 && (
        <div className="tracker-timeline">
          <p className="tracker-timeline-title">Tracking history</p>
          {events.map((event, index) => (
            <div key={`${event.status}-${event.timestamp}-${index}`} className="tracker-event">
              <span className={`tracker-event-dot${index === 0 ? " latest" : ""}`} aria-hidden="true" />
              <div className="tracker-event-body">
                <div className="tracker-event-top">
                  <strong>{event.label}</strong>
                  <small>{new Date(event.timestamp).toLocaleString()}</small>
                </div>
                {event.location && <small className="tracker-event-location">📍 {event.location}</small>}
                {event.note && <p>{event.note}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Post-checkout modal confirming the placed order number, tracking ID, delivery window, and return policy. */
function OrderConfirmation({ order, storePolicy, onClose, onTrackOrder }) {
  const isOnlinePaid = order.paymentMethod === "razorpay" || order.paymentMethod === "stripe";
  const providerName = order.paymentMethod === "stripe" ? "Stripe" : "Razorpay";
  return (
    <div className="confirmation-overlay">
      <section className="confirmation-card" role="dialog" aria-modal="true" aria-labelledby="confirmation-title">
        <span className="confirmation-mark" aria-hidden="true">✓</span>
        <p className="eyebrow">{isOnlinePaid ? "Payment confirmed" : "Order received"}</p>
        <h2 id="confirmation-title">Your next story is on its way.</h2>
        <p>
          Order <strong>{order.orderNumber}</strong> is confirmed.{" "}
          {isOnlinePaid
            ? `Your online payment via ${providerName} was received successfully.`
            : "Please pay the delivery person when it arrives."}
        </p>
        {order.trackingNumber && (
          <p className="confirmation-ref">
            Tracking ID: <code>{order.trackingNumber}</code>
            {order.estimatedDeliveryDate ? ` · Est. ${new Date(order.estimatedDeliveryDate).toLocaleDateString()}` : ""}
          </p>
        )}
        <p className="confirmation-policy">
          Estimated delivery: <strong>{storePolicy.estimatedDeliveryDays}</strong> · Not happy with your order? Request a return within <strong>{storePolicy.returnWindowDays} days</strong> of delivery from <strong>Order history</strong>.
        </p>
        {isOnlinePaid && order.paymentId && (
          <p className="confirmation-ref">Payment ref: <code>{order.paymentId}</code></p>
        )}
        {order.notificationWarning && <p className="checkout-error" role="alert">{order.notificationWarning}</p>}
        <div className="confirmation-actions">
          <button type="button" className="auth-submit" onClick={onTrackOrder}>Track order</button>
          <button type="button" className="outline-button" onClick={onClose}>Continue browsing</button>
        </div>
      </section>
    </div>
  );
}

/** Generate and download a plain-text order invoice summary from the client. */
function downloadInvoice(order, storePolicy) {
  const windowDays = order.returnWindowDays || storePolicy?.returnWindowDays || 7;
  const deliveryLine = order.shipping === 0 ? "Free" : formatCurrency(order.shipping || 0);
  const contents = `BOOKNEST INVOICE\nOrder: ${order.orderNumber}\nDate: ${new Date(order.createdAt).toLocaleDateString()}\nItems: ${order.items.map((item) => `${item.title} x${item.quantity}`).join(", ")}\nSubtotal: ${formatCurrency(order.subtotal || order.total)}\nDelivery Charge: ${deliveryLine}\nTotal: ${formatCurrency(order.total)}\nPayment: ${order.paymentMethod.toUpperCase()} (${order.paymentStatus})\nReturn Policy: Eligible for return within ${windowDays} days of delivery.\n`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([contents], { type: "text/plain" }));
  link.download = `booknest-invoice-${order.orderNumber}.txt`;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Customer UI panel to submit, view, or resubmit a seller onboarding application. */
function SellerApplicationPanel({ user }) {
  const [application, setApplication] = useState(null);
  const [shopName, setShopName] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(Boolean(user));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!user) return undefined;
    const controller = new AbortController();
    requestBookApi("/api/seller-applications/mine", { signal: controller.signal })
      .then((data) => setApplication(data.data.application))
      .catch((requestError) => {
        if (requestError instanceof Error && requestError.name === "AbortError") return;
        setError(requestError instanceof Error ? requestError.message : "Could not load your seller application.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [user]);

  async function submitApplication(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const data = await requestBookApi("/api/seller-applications", {
        method: "POST",
        body: { shopName, message },
      });
      setApplication(data.data.application);
      setFeedback("Your application was sent to the BookNest admin team.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not submit your application.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="portal-card seller-application-card">
      <p className="eyebrow">BookNest seller program</p>
      <h2>Become a seller</h2>
      {!user ? (
        <p className="portal-intro">Sign in to apply with your customer account. <a href="/login">Sign in</a></p>
      ) : loading ? (
        <p className="portal-intro">Loading your application…</p>
      ) : application?.status === "pending" ? (
        <p className="seller-application-status" role="status">Your application for <strong>{application.shopName}</strong> is pending admin review.</p>
      ) : application?.status === "approved" ? (
        <div><p className="seller-application-status" role="status">Your seller application was approved. Refresh to open your seller studio.</p><button className="primary-button" type="button" onClick={() => window.location.assign("/")}>Open seller studio <span>→</span></button></div>
      ) : (
        <>
          <p className="portal-intro">{application?.status === "rejected" ? "Your previous application was not approved. You can update your details and apply again." : "Tell us about your shop. An admin will review your application before seller access is enabled."}</p>
          <form className="profile-form" onSubmit={submitApplication}>
            <label>Shop name<input value={shopName} onChange={(event) => setShopName(event.target.value)} required maxLength={100} /></label>
            <label>About your shop<textarea value={message} onChange={(event) => setMessage(event.target.value)} rows="3" maxLength={1000} placeholder="What kinds of books do you plan to sell?" /></label>
            <button type="submit" className="primary-button" disabled={busy}>{busy ? "Sending…" : "Submit seller application"} <span>→</span></button>
          </form>
        </>
      )}
      {error && <p className="checkout-error" role="alert">{error}</p>}
      {feedback && <p className="inline-success" role="status">{feedback}</p>}
    </section>
  );
}

/** Account security panel displaying active sessions with single-device and bulk sign-out. */
function SessionsPanel({ user, onSignedOutCurrent }) {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(Boolean(user));
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  async function loadSessions(signal) {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      const data = await requestBookApi("/api/auth/sessions", { signal });
      if (!Array.isArray(data.data)) throw new Error("The sessions API returned an invalid response.");
      setSessions(data.data);
    } catch (requestError) {
      if (requestError instanceof Error && requestError.name === "AbortError") return;
      setError(requestError instanceof Error ? requestError.message : "Could not load active sessions.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    if (!user?.id) return undefined;
    const controller = new AbortController();
    loadSessions(controller.signal);
    return () => controller.abort();
  }, [user?.id]);

  async function revokeOne(session) {
    setBusyId(session.id);
    setError("");
    setFeedback("");
    try {
      const data = await requestBookApi(`/api/auth/sessions/${session.id}`, { method: "DELETE" });
      if (data.data?.signedOutCurrent) {
        onSignedOutCurrent?.();
        return;
      }
      setSessions((current) => current.filter((item) => item.id !== session.id));
      setFeedback(`Signed out of ${session.device}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not sign out that session.");
    } finally {
      setBusyId("");
    }
  }

  async function revokeOthers() {
    setBusyId("others");
    setError("");
    setFeedback("");
    try {
      const data = await requestBookApi("/api/auth/sessions/revoke-others", { method: "POST", body: {} });
      setSessions((current) => current.filter((item) => item.isCurrent));
      setFeedback(data.message || "Signed out of all other devices.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not sign out other devices.");
    } finally {
      setBusyId("");
    }
  }

  async function revokeAll() {
    setBusyId("all");
    setError("");
    setFeedback("");
    try {
      await requestBookApi("/api/auth/sessions/revoke-all", { method: "POST", body: {} });
      onSignedOutCurrent?.();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not sign out all devices.");
      setBusyId("");
    }
  }

  const otherCount = sessions.filter((item) => !item.isCurrent).length;

  return (
    <section className="portal-card sessions-panel">
      <div className="sessions-heading">
        <div>
          <p className="eyebrow">Account security</p>
          <h2>Active sessions &amp; devices</h2>
        </div>
        {sessions.length > 0 && (
          <div className="sessions-bulk-actions">
            {otherCount > 0 && (
              <button type="button" className="outline-button" onClick={revokeOthers} disabled={Boolean(busyId)}>
                {busyId === "others" ? "Signing out…" : `Sign out others (${otherCount})`}
              </button>
            )}
            <button type="button" className="outline-button danger-outline" onClick={revokeAll} disabled={Boolean(busyId)}>
              {busyId === "all" ? "Signing out…" : "Sign out everywhere"}
            </button>
          </div>
        )}
      </div>
      {loading ? (
        <p className="portal-intro">Loading active sessions…</p>
      ) : sessions.length === 0 ? (
        <p className="portal-intro">No active sessions found.</p>
      ) : (
        <div className="session-list">
          {sessions.map((session) => (
            <article className="session-row" key={session.id}>
              <div className="session-meta">
                <strong>
                  {session.device}
                  {session.isCurrent && <span className="session-current-pill">This device</span>}
                </strong>
                <small>
                  {session.ipAddress ? `IP ${session.ipAddress} · ` : ""}
                  Last active {new Date(session.lastActiveAt).toLocaleString()}
                </small>
                <small>
                  {session.remember ? "Remembered (30 days)" : "Standard (24 hours)"} · Expires {new Date(session.expiresAt).toLocaleDateString()}
                </small>
              </div>
              <button
                type="button"
                className="outline-button"
                onClick={() => revokeOne(session)}
                disabled={Boolean(busyId)}
              >
                {busyId === session.id ? "Signing out…" : session.isCurrent ? "Sign out" : "Revoke"}
              </button>
            </article>
          ))}
        </div>
      )}
      {error && <p className="checkout-error" role="alert">{error}</p>}
      {feedback && <p className="inline-success" role="status">{feedback}</p>}
    </section>
  );
}

/** Customer account portal (profile, saved orders, return requests, wishlist, notifications, sessions). */
function CustomerHub({
  view,
  books,
  wishlist,
  orders,
  notifications,
  storePolicy,
  onBack,
  onWishlist,
  onDetails,
  addToCart,
  cart,
  user,
  onAccountUpdate,
  onSignedOutCurrent,
  onOrderUpdate,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
}) {
  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [saved, setSaved] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [returningOrderId, setReturningOrderId] = useState("");
  const [returnReason, setReturnReason] = useState(storePolicy.returnReasons[0] || "Damaged book or packaging");
  const [returnNote, setReturnNote] = useState("");
  const [orderActionBusy, setOrderActionBusy] = useState("");
  const [orderActionError, setOrderActionError] = useState("");
  const [orderActionNotice, setOrderActionNotice] = useState("");
  const [expandedTrackOrderId, setExpandedTrackOrderId] = useState("");
  const [trackRefInput, setTrackRefInput] = useState("");
  const [trackResult, setTrackResult] = useState(null);
  const [trackBusy, setTrackBusy] = useState(false);
  const [trackError, setTrackError] = useState("");
  const savedBooks = books.filter((book) => wishlist.includes(book.id));

  async function lookupTracking(event) {
    event.preventDefault();
    const ref = trackRefInput.trim().toUpperCase();
    if (!ref) return;
    setTrackBusy(true);
    setTrackError("");
    setTrackResult(null);
    try {
      const data = await requestBookApi(`/api/orders/track/${encodeURIComponent(ref)}`);
      setTrackResult(data.data.tracking);
    } catch (error) {
      setTrackError(error instanceof Error ? error.message : "Could not find that order.");
    } finally {
      setTrackBusy(false);
    }
  }

  async function cancelOrder(order) {
    if (!window.confirm(`Cancel order ${order.orderNumber}?`)) return;
    setOrderActionBusy(order.id);
    setOrderActionError("");
    setOrderActionNotice("");
    try {
      const data = await requestBookApi(`/api/orders/${order.id}/cancel`, { method: "POST", body: {} });
      onOrderUpdate(data.data.order);
      setOrderActionNotice(`Order ${order.orderNumber} was cancelled.`);
    } catch (error) {
      setOrderActionError(error instanceof Error ? error.message : "Could not cancel the order.");
    } finally {
      setOrderActionBusy("");
    }
  }

  async function submitReturn(event, order) {
    event.preventDefault();
    setOrderActionBusy(order.id);
    setOrderActionError("");
    setOrderActionNotice("");
    try {
      const data = await requestBookApi(`/api/orders/${order.id}/return`, {
        method: "POST",
        body: { reason: returnReason, note: returnNote },
      });
      onOrderUpdate(data.data.order);
      setReturningOrderId("");
      setReturnNote("");
      setOrderActionNotice(`Return request submitted for ${order.orderNumber}.`);
    } catch (error) {
      setOrderActionError(error instanceof Error ? error.message : "Could not submit your return request.");
    } finally {
      setOrderActionBusy("");
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    setProfileSaving(true);
    setProfileError("");
    setSaved(false);
    try {
      const data = await requestBookApi("/api/auth/me", {
        method: "PATCH",
        body: { name, email },
      });
      onAccountUpdate(data.data.user);
      setSaved(true);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Could not save your profile.");
    } finally {
      setProfileSaving(false);
    }
  }

  return (
    <main className="portal page-width">
      <button type="button" className="portal-back" onClick={onBack}>← Back to the bookshop</button>
      {view === "profile" && (
        <section className="portal-card">
          <p className="eyebrow">Your BookNest account</p><h1>Your reading profile</h1>
          {user ? <>
            <p className="portal-intro">Keep your account details up to date.</p>
            <form className="profile-form" onSubmit={saveProfile}>
              <label>Full name<input value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} /></label>
              <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} /></label>
              <button type="submit" className="primary-button" disabled={profileSaving}>{profileSaving ? "Saving…" : "Save changes"} <span>→</span></button>
              {profileError && <p className="checkout-error" role="alert">{profileError}</p>}
              {saved && <p className="inline-success" role="status">Your profile has been updated.</p>}
            </form>
            <SellerApplicationPanel user={user} />
            <SessionsPanel user={user} onSignedOutCurrent={onSignedOutCurrent} />
          </> : <div className="portal-card"><p>Sign in or create a customer account to manage your profile and apply to become a seller.</p><a className="primary-button" href="/login">Sign in <span>→</span></a></div>}
        </section>
      )}
      {view === "wishlist" && (
        <section>
          <div className="section-heading"><div><p className="eyebrow">Saved for later</p><h1>Your wishlist</h1></div><span className="results-count">{savedBooks.length} books</span></div>
          {savedBooks.length ? <div className="book-grid portal-grid">{savedBooks.map((book) => <BookCard key={book.id} book={book} addToCart={addToCart} cartQuantity={cart.find((item) => item.id === book.id)?.quantity || 0} isWishlisted onWishlist={onWishlist} onDetails={onDetails} />)}</div> : <div className="portal-card"><p>Your saved stories will be right here. Tap the heart on any book to keep it close.</p><button className="primary-button" type="button" onClick={onBack}>Find a book <span>→</span></button></div>}
        </section>
      )}
      {view === "orders" && (
        <section>
          <p className="eyebrow">Your bookshelf, in motion</p>
          <h1>Order history</h1>
          <p className="portal-intro">Track deliveries, view delivery charges, cancel eligible orders, or request a return within {storePolicy.returnWindowDays} days of delivery.</p>
          <div className="policy-strip-card">
            <div>
              <strong>Delivery charges</strong>
              <p>Standard delivery: {formatCurrency(storePolicy.standardShippingFee)} · Free on orders of {formatCurrency(storePolicy.freeShippingThreshold)}+</p>
              <small>Estimated arrival: {storePolicy.estimatedDeliveryDays}</small>
            </div>
            <div>
              <strong>Easy {storePolicy.returnWindowDays}-day returns</strong>
              <p>Not happy with a delivered order? Request a return within {storePolicy.returnWindowDays} days of delivery for damaged, wrong, or unwanted books.</p>
              <small>Approved returns restore inventory and online payments are refunded.</small>
            </div>
          </div>
          <div className="track-lookup-card">
            <form className="track-lookup-form" onSubmit={lookupTracking}>
              <label htmlFor="track-order-input">
                <strong>Track an order by Order # or Tracking ID</strong>
                <div className="track-lookup-row">
                  <input
                    id="track-order-input"
                    value={trackRefInput}
                    onChange={(event) => setTrackRefInput(event.target.value)}
                    placeholder="e.g. BN-173... or TRK-A1B2C3D4"
                    maxLength={64}
                    required
                  />
                  <button type="submit" className="primary-button" disabled={trackBusy}>
                    {trackBusy ? "Checking…" : "Track"}
                  </button>
                </div>
              </label>
            </form>
            {trackError && <p className="checkout-error" role="alert">{trackError}</p>}
            {trackResult && (
              <div className="track-lookup-result">
                <div className="order-heading">
                  <div>
                    <strong>{trackResult.orderNumber}</strong>
                    <span>Placed {new Date(trackResult.createdAt).toLocaleDateString()}</span>
                  </div>
                  <span className="order-status">{trackResult.status}</span>
                </div>
                <DeliveryTracker order={trackResult} />
              </div>
            )}
          </div>
          {orderActionError && <p className="checkout-error" role="alert">{orderActionError}</p>}
          {orderActionNotice && <p className="inline-success" role="status">{orderActionNotice}</p>}
          {!user ? <div className="portal-card"><p>Sign in to see orders from your account.</p><a className="primary-button" href="/login">Sign in <span>→</span></a></div> : orders.length ? (
            <div className="order-list">
              {orders.map((order) => {
                const canCancel = ["pending", "confirmed", "processing"].includes(order.status);
                const returnStatus = order.returnRequest?.status || "none";
                const showReturnForm = returningOrderId === order.id;
                return (
                  <article className="order-card" key={order.id}>
                    <div className="order-heading">
                      <div>
                        <strong>{order.orderNumber}</strong>
                        <span>Placed {new Date(order.createdAt).toLocaleDateString()}{order.deliveredAt ? ` · Delivered ${new Date(order.deliveredAt).toLocaleDateString()}` : ""}</span>
                      </div>
                      <span className="order-status">{order.status.replace("_", " ")}</span>
                    </div>
                    <p>{order.items.map((item) => `${item.title} × ${item.quantity}`).join(", ")}</p>
                    <p className="order-delivery-meta">
                      Delivery: <strong>{order.shipping === 0 ? "Free" : formatCurrency(order.shipping || 0)}</strong>
                      {order.trackingNumber && (
                        <> · Tracking: <code className="mono-ref">{order.trackingNumber}</code> ({order.carrier || "BookNest Express"})</>
                      )}
                      {order.estimatedDeliveryDate && order.status !== "delivered" && !["cancelled", "returned"].includes(order.status) && (
                        <> · Est. <strong>{new Date(order.estimatedDeliveryDate).toLocaleDateString()}</strong></>
                      )}
                      {order.returnEligible && order.returnDeadline && (
                        <> · Return eligible until <strong>{new Date(order.returnDeadline).toLocaleDateString()}</strong></>
                      )}
                      {order.status === "delivered" && !order.returnEligible && returnStatus === "none" && (
                        <> · {order.returnWindowDays || storePolicy.returnWindowDays}-day return window closed</>
                      )}
                    </p>
                    {expandedTrackOrderId === order.id && <DeliveryTracker order={order} />}
                    {returnStatus !== "none" && (
                      <div className={`return-status-box return-${returnStatus}`}>
                        <strong>Return {returnStatus}</strong>
                        {order.returnRequest.reason && <span> · {order.returnRequest.reason}</span>}
                        {order.returnRequest.note && <small>Your note: {order.returnRequest.note}</small>}
                        {order.returnRequest.resolutionNote && <small>Store update: {order.returnRequest.resolutionNote}</small>}
                      </div>
                    )}
                    <div className="order-footer">
                      <span>Total <strong>{formatCurrency(order.total)}</strong></span>
                      <span className="tracking-copy">{order.paymentMethod.toUpperCase()} · {order.paymentStatus}</span>
                      <div className="order-card-actions">
                        <button
                          className="outline-button"
                          type="button"
                          onClick={() => setExpandedTrackOrderId(expandedTrackOrderId === order.id ? "" : order.id)}
                        >
                          {expandedTrackOrderId === order.id ? "Hide tracking" : "Track delivery"}
                        </button>
                        {canCancel && (
                          <button
                            className="outline-button danger-outline"
                            type="button"
                            disabled={orderActionBusy === order.id}
                            onClick={() => cancelOrder(order)}
                          >
                            {orderActionBusy === order.id ? "Cancelling…" : "Cancel order"}
                          </button>
                        )}
                        {order.returnEligible && (
                          <button
                            className="outline-button"
                            type="button"
                            onClick={() => {
                              setReturningOrderId(showReturnForm ? "" : order.id);
                              setReturnReason(storePolicy.returnReasons[0] || "Damaged book or packaging");
                              setReturnNote("");
                            }}
                          >
                            {showReturnForm ? "Close return form" : "Request return"}
                          </button>
                        )}
                        <button className="outline-button" type="button" onClick={() => downloadInvoice(order, storePolicy)}>↓ Invoice</button>
                      </div>
                    </div>
                    {showReturnForm && (
                      <form className="return-request-form" onSubmit={(event) => submitReturn(event, order)}>
                        <label>
                          Reason for return
                          <select value={returnReason} onChange={(event) => setReturnReason(event.target.value)} required>
                            {storePolicy.returnReasons.map((reason) => (
                              <option key={reason} value={reason}>{reason}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Additional details (optional)
                          <textarea
                            value={returnNote}
                            onChange={(event) => setReturnNote(event.target.value)}
                            rows="2"
                            maxLength={500}
                            placeholder="Tell us what went wrong with the order"
                          />
                        </label>
                        <div className="form-buttons">
                          <button className="primary-button" type="submit" disabled={orderActionBusy === order.id}>
                            {orderActionBusy === order.id ? "Submitting…" : "Submit return request"}
                          </button>
                          <button className="outline-button" type="button" onClick={() => setReturningOrderId("")}>Cancel</button>
                        </div>
                      </form>
                    )}
                  </article>
                );
              })}
            </div>
          ) : <div className="portal-card"><p>Your order history will appear here after you place an order.</p></div>}
        </section>
      )}
      {view === "notifications" && (
        <section><div className="section-heading"><div><p className="eyebrow">The latest from your bookshop</p><h1>Notifications</h1><p className="portal-intro">Updates tied to your BookNest account.</p></div>{user && notifications.some((notification) => !notification.readAt) && <button className="outline-button" type="button" onClick={onMarkAllNotificationsRead}>Mark all read</button>}</div>
          {!user ? <div className="portal-card"><p>Sign in to see your notifications.</p><a className="primary-button" href="/login">Sign in <span>→</span></a></div> : notifications.length ? <div className="notification-list">{notifications.map((notification) => <article key={notification.id} className={notification.readAt ? "notification-read" : ""}><span className={`notification-dot${notification.readAt ? " read" : ""}`} /><div><strong>{notification.title}</strong><p>{notification.message}</p><small>{new Date(notification.createdAt).toLocaleString()}</small>{!notification.readAt && <button className="notification-read-button" type="button" onClick={() => onMarkNotificationRead(notification.id)}>Mark read</button>}</div></article>)}</div> : <div className="portal-card"><p>No notifications yet. Account updates will appear here.</p></div>}
        </section>
      )}
    </main>
  );
}

/** Book details modal displaying synopsis, ISBN, stock availability, and customer reviews. */
function BookDetails({ book, user, onClose, onAdd, wishlisted, onWishlist }) {
  const [rating, setRating] = useState(5);
  const [reviewText, setReviewText] = useState("");
  const [reviews, setReviews] = useState([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewFeedback, setReviewFeedback] = useState("");

  useEffect(() => {
    if (!book) return undefined;
    const controller = new AbortController();
    setReviewsLoading(true);
    setReviewError("");
    requestBookApi(`/api/reviews?bookId=${encodeURIComponent(book.id)}`, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data.data)) throw new Error("The reviews API returned an invalid response.");
        setReviews(data.data);
      })
      .catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setReviewError(error instanceof Error ? error.message : "Could not load reviews.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setReviewsLoading(false);
      });
    return () => controller.abort();
  }, [book?.id]);

  if (!book) return null;

  async function submitReview(event) {
    event.preventDefault();
    if (!user) {
      setReviewError("Sign in to save a review to your account.");
      return;
    }
    setReviewBusy(true);
    setReviewError("");
    setReviewFeedback("");
    try {
      await requestBookApi("/api/reviews", {
        method: "POST",
        body: { bookId: book.id, rating, body: reviewText },
      });
      const data = await requestBookApi(`/api/reviews?bookId=${encodeURIComponent(book.id)}`);
      setReviews(data.data);
      setReviewText("");
      setReviewFeedback("Your review was saved.");
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : "Could not save your review.");
    } finally {
      setReviewBusy(false);
    }
  }

  const displayedRating = reviews.length
    ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1)
    : book.rating;
  return (
    <div className="details-overlay" role="presentation">
      <button className="details-backdrop" type="button" onClick={onClose} aria-label="Close book details" />
      <section className="details-card" role="dialog" aria-modal="true" aria-labelledby="details-title">
        <button type="button" className="drawer-close details-close" onClick={onClose} aria-label="Close details">×</button>
        <div className={`details-cover book-cover ${book.cover}`}><BookCoverArt book={book} /></div>
        <div className="details-copy">
          <p className="eyebrow">{book.category} · {book.label}</p>
          <h2 id="details-title">{book.title}</h2>
          <p className="book-author">by {book.author}</p>
          <p className="detail-rating"><span>★★★★★</span> {displayedRating} <small> · {reviews.length ? `${reviews.length} customer review${reviews.length === 1 ? "" : "s"}` : "Bookseller rating"}</small></p>
          <p className="details-description">A thoughtful, beautifully told story chosen by our booksellers. Find a quiet moment, settle in, and let this one take you somewhere new.</p>
          <p className="isbn-line">ISBN {book.isbn} <span>·</span> Paperback <span>·</span> In stock ({book.stock})</p>
          <div className="detail-actions">
            <strong>{formatCurrency(book.price)}</strong>
            <button className="primary-button" type="button" onClick={() => onAdd(book.id)}>Add to bag <span>→</span></button>
            <button type="button" className={`detail-heart${wishlisted ? " saved" : ""}`} onClick={() => onWishlist(book.id)} aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}>{wishlisted ? "♥" : "♡"}</button>
          </div>
          <section className="review-form" aria-label="Book reviews">
            <h3>Reader reviews</h3>
            {reviewsLoading ? <p>Loading reviews…</p> : reviews.length ? <div className="book-reviews">{reviews.map((review) => <article key={review.id}><strong>{review.userName}</strong><span>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span><p>{review.body}</p><small>{new Date(review.createdAt).toLocaleDateString()}</small></article>)}</div> : <p>No customer reviews yet.</p>}
            {user ? <form onSubmit={submitReview}>
              <h3>Share your review</h3>
              <label>Your rating <select value={rating} onChange={(event) => setRating(Number(event.target.value))}><option value="5">★★★★★ — Loved it</option><option value="4">★★★★☆ — Really enjoyed it</option><option value="3">★★★☆☆ — It was good</option><option value="2">★★☆☆☆ — Not for me</option><option value="1">★☆☆☆☆ — Disappointing</option></select></label>
              <label>Your review<textarea value={reviewText} onChange={(event) => setReviewText(event.target.value)} placeholder="What did you think of this book?" rows="2" maxLength={1000} required /></label>
              <button className="outline-button" type="submit" disabled={reviewBusy}>{reviewBusy ? "Saving…" : "Save review"}</button>
              {reviewFeedback && <small className="inline-success" role="status">{reviewFeedback}</small>}
            </form> : <p><a href="/login">Sign in</a> to leave a review.</p>}
            {reviewError && <p className="checkout-error" role="alert">{reviewError}</p>}
          </section>
        </div>
      </section>
    </div>
  );
}

const dashboardSections = {
  seller: ["Overview", "Books & inventory", "Orders", "Sales reports", "Sessions"],
  admin: ["Overview", "Users", "Seller applications", "Sellers", "Books", "Categories", "Inventory", "Orders", "Payments", "Coupons", "Analytics", "Reports", "Sessions"],
};

/** Role-aware Seller and Admin dashboard for catalog, users, applications, orders, coupons, and reports. */
function Dashboard({ role, user, inventory, onSaveBook, onDeleteBook, onBack, onSignedOutCurrent }) {
  const [section, setSection] = useState("Overview");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [savingBook, setSavingBook] = useState(false);
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState("");
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);
  const [applications, setApplications] = useState([]);
  const [applicationsLoading, setApplicationsLoading] = useState(false);
  const [applicationsError, setApplicationsError] = useState("");
  const [reviewingApplication, setReviewingApplication] = useState("");
  const [dashboardOrders, setDashboardOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState("");
  const [coupons, setCoupons] = useState([]);
  const [couponsLoading, setCouponsLoading] = useState(false);
  const [couponsError, setCouponsError] = useState("");
  const [showCouponForm, setShowCouponForm] = useState(false);
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [payments, setPayments] = useState([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsError, setPaymentsError] = useState("");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("");
  const [trackingOrder, setTrackingOrder] = useState(null);
  const [trackingBusy, setTrackingBusy] = useState(false);
  const seller = role === "seller";
  const displayName = user?.name || "BookNest";
  const displayInitials = displayName.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase();
  const shopName = user?.sellerApplication?.shopName || user?.name || "Seller account";
  const sections = dashboardSections[role];
  const products = seller ? inventory.filter((book) => book.sellerId === user?.id) : inventory;
  const categories = [...new Set(inventory.map((book) => book.category).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right))
    .map((category) => ({
      name: category,
      count: inventory.filter((book) => book.category === category).length,
    }));
  const orderValue = dashboardOrders
    .filter((order) => order.status !== "cancelled")
    .reduce((sum, order) => sum + order.total, 0);

  useEffect(() => {
    if (role !== "admin") return undefined;
    const controller = new AbortController();
    setUsersLoading(true);
    setUsersError("");
    requestBookApi("/api/users", { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data.data)) {
          throw new Error("The users API returned an invalid response.");
        }
        setUsers(data.data);
      })
      .catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setUsersError(error instanceof Error ? error.message : "Could not load accounts.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setUsersLoading(false);
      });
    return () => controller.abort();
  }, [role]);

  useEffect(() => {
    const controller = new AbortController();
    setOrdersLoading(true);
    setOrdersError("");
    requestBookApi(role === "admin" ? "/api/orders" : "/api/orders/mine", { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data.data)) throw new Error("The orders API returned an invalid response.");
        setDashboardOrders(data.data);
      })
      .catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setOrdersError(error instanceof Error ? error.message : "Could not load orders.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setOrdersLoading(false);
      });
    return () => controller.abort();
  }, [role, user?.id]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    const controller = new AbortController();
    setCouponsLoading(true);
    setCouponsError("");
    requestBookApi("/api/coupons", { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data.data)) throw new Error("The coupons API returned an invalid response.");
        setCoupons(data.data);
      })
      .catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setCouponsError(error instanceof Error ? error.message : "Could not load coupons.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setCouponsLoading(false);
      });
    return () => controller.abort();
  }, [role]);

  useEffect(() => {
    if (role !== "admin" || section !== "Payments") return undefined;
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (paymentMethodFilter) params.set("method", paymentMethodFilter);
    if (paymentStatusFilter) params.set("status", paymentStatusFilter);
    const query = params.toString();
    setPaymentsLoading(true);
    setPaymentsError("");
    requestBookApi(`/api/admin/payments${query ? `?${query}` : ""}`, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data.data)) throw new Error("The payments API returned an invalid response.");
        setPayments(data.data);
      })
      .catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setPaymentsError(error instanceof Error ? error.message : "Could not load payments.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setPaymentsLoading(false);
      });
    return () => controller.abort();
  }, [role, section, paymentMethodFilter, paymentStatusFilter]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    const controller = new AbortController();
    setApplicationsLoading(true);
    setApplicationsError("");
    requestBookApi("/api/seller-applications", { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data.data)) {
          throw new Error("The seller applications API returned an invalid response.");
        }
        setApplications(data.data);
      })
      .catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setApplicationsError(error instanceof Error ? error.message : "Could not load seller applications.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setApplicationsLoading(false);
      });
    return () => controller.abort();
  }, [role]);

  async function saveBook(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = form.get("title").trim();
    const nextBook = {
      title,
      author: form.get("author").trim(),
      category: form.get("category").trim(),
      price: Number(form.get("price")),
      label: editing ? editing.label : "New arrival",
      cover: editing ? editing.cover : "cover-sage",
      coverTitle: title.toUpperCase().slice(0, 24),
      isbn: form.get("isbn").trim(),
      rating: editing ? editing.rating : 5,
      stock: Number(form.get("stock")),
    };
    setSavingBook(true);
    setActionError("");
    try {
      await onSaveBook(nextBook, editing?.id);
      setShowForm(false);
      setEditing(null);
      setNotice(editing ? "Book details updated." : "Your new book is now in the catalog.");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The book could not be saved.");
    } finally {
      setSavingBook(false);
    }
  }

  async function createStaffUser(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSavingStaff(true);
    setActionError("");
    try {
      const data = await requestBookApi("/api/users", {
        method: "POST",
        body: {
          name: form.get("name"),
          email: form.get("email"),
          password: form.get("password"),
          role: form.get("role"),
        },
      });
      setUsers((current) => [data.data, ...current]);
      setShowStaffForm(false);
      setNotice(`${data.data.role} account created.`);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The staff account could not be created.");
    } finally {
      setSavingStaff(false);
    }
  }

  async function reviewSellerApplication(application, decision) {
    setReviewingApplication(application.userId);
    setActionError("");
    try {
      await requestBookApi(`/api/seller-applications/${application.userId}/review`, {
        method: "PATCH",
        body: { decision },
      });
      setApplications((current) => current.filter((item) => item.userId !== application.userId));
      if (decision === "approve") {
        setUsers((current) => current.map((account) => account.id === application.userId
          ? { ...account, role: "seller", sellerApplication: { shopName: application.shopName, status: "approved" } }
          : account));
      }
      setNotice(`Seller application ${decision === "approve" ? "approved" : "rejected"}.`);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not review the seller application.");
    } finally {
      setReviewingApplication("");
    }
  }

  async function createCoupon(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSavingCoupon(true);
    setCouponsError("");
    try {
      const data = await requestBookApi("/api/coupons", {
        method: "POST",
        body: { code: form.get("code"), percent: Number(form.get("percent")) },
      });
      setCoupons((current) => [data.data, ...current]);
      setShowCouponForm(false);
      setNotice(`Coupon ${data.data.code} created.`);
    } catch (error) {
      setCouponsError(error instanceof Error ? error.message : "Could not create coupon.");
    } finally {
      setSavingCoupon(false);
    }
  }

  async function toggleCoupon(coupon) {
    setCouponsError("");
    try {
      const data = await requestBookApi(`/api/coupons/${coupon.id}`, {
        method: "PATCH",
        body: { active: !coupon.active },
      });
      setCoupons((current) => current.map((item) => item.id === coupon.id ? data.data : item));
    } catch (error) {
      setCouponsError(error instanceof Error ? error.message : "Could not update coupon.");
    }
  }

  async function updateOrderStatus(order, status) {
    setOrdersError("");
    try {
      const data = await requestBookApi(`/api/orders/${order.id}/status`, {
        method: "PATCH",
        body: { status },
      });
      setDashboardOrders((current) => current.map((item) => item.id === order.id ? data.data.order : item));
      setNotice(`Order ${order.orderNumber} updated.`);
    } catch (error) {
      setOrdersError(error instanceof Error ? error.message : "Could not update the order.");
    }
  }

  async function reviewOrderReturn(order, action) {
    setOrdersError("");
    try {
      const resolutionNote = action === "reject"
        ? (window.prompt(`Optional note for rejecting return on ${order.orderNumber}:`) || "")
        : "";
      const data = await requestBookApi(`/api/orders/${order.id}/return`, {
        method: "PATCH",
        body: { action, resolutionNote },
      });
      setDashboardOrders((current) => current.map((item) => item.id === order.id ? data.data.order : item));
      setNotice(`Return request for ${order.orderNumber} marked as ${data.data.order.returnRequest.status}.`);
    } catch (error) {
      setOrdersError(error instanceof Error ? error.message : "Could not update the return request.");
    }
  }

  async function submitTrackingUpdate(event) {
    event.preventDefault();
    if (!trackingOrder) return;
    const form = new FormData(event.currentTarget);
    setTrackingBusy(true);
    setOrdersError("");
    try {
      const data = await requestBookApi(`/api/orders/${trackingOrder.id}/tracking`, {
        method: "POST",
        body: {
          carrier: form.get("carrier"),
          trackingNumber: form.get("trackingNumber"),
          estimatedDeliveryDate: form.get("estimatedDeliveryDate") || undefined,
          status: form.get("status") || undefined,
          label: form.get("label"),
          location: form.get("location"),
          note: form.get("note"),
        },
      });
      setDashboardOrders((current) => current.map((item) => item.id === trackingOrder.id ? data.data.order : item));
      setTrackingOrder(null);
      setNotice(`Tracking updated for ${trackingOrder.orderNumber}.`);
    } catch (error) {
      setOrdersError(error instanceof Error ? error.message : "Could not update tracking.");
    } finally {
      setTrackingBusy(false);
    }
  }

  async function removeBook(book) {
    if (!window.confirm(`Remove “${book.title}” from the catalog?`)) return;
    setActionError("");
    try {
      await onDeleteBook(book.id);
      setNotice("Book removed from the catalog.");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The book could not be removed.");
    }
  }

  return (
    <main className="dashboard page-width">
      <button type="button" className="portal-back" onClick={onBack}>← Return to bookstore</button>
      <div className="dashboard-title"><div><p className="eyebrow">{seller ? "Seller studio" : "BookNest operations"}</p><h1>{seller ? `Welcome, ${displayName}.` : `Good afternoon, ${displayName.split(/\s+/)[0]}.`}</h1><p>{seller ? "Manage your shelf, orders, and shop performance." : "Here’s what’s happening across your bookstore today."}</p></div><span className="dashboard-avatar">{displayInitials}</span></div>
      <div className="dashboard-layout">
        <aside className="dashboard-sidebar"><span className="sidebar-label">{seller ? "YOUR SHOP" : "MANAGEMENT"}</span>{sections.map((item) => <button key={item} type="button" className={section === item ? "selected" : ""} onClick={() => { setSection(item); setNotice(""); }}>{item}<span>›</span></button>)}<div className="sidebar-shop"><span className="shop-avatar">{seller ? displayInitials : "BN"}</span><div><strong>{seller ? shopName : "BookNest"}</strong><small>{seller ? "Seller account" : "Administrator"}</small></div></div></aside>
        <section className="dashboard-content">
          <div className="dashboard-section-heading"><div><h2>{section}</h2><p>{section === "Overview" ? "A live summary from your BookNest database." : `Manage ${section.toLowerCase()} and keep everything running smoothly.`}</p></div>{role === "admin" && section === "Users" ? <button className="primary-button dashboard-action" type="button" onClick={() => setShowStaffForm((value) => !value)}>＋ Add staff account</button> : role === "admin" && section === "Coupons" ? <button className="primary-button dashboard-action" type="button" onClick={() => setShowCouponForm((value) => !value)}>＋ Add coupon</button> : (seller && section === "Books & inventory") || (!seller && section === "Books") ? <button className="primary-button dashboard-action" type="button" onClick={() => { setEditing(null); setShowForm((value) => !value); }}>＋ Add a book</button> : null}</div>
          {notice && <p className="inline-success" role="status">{notice}</p>}
          {actionError && <p className="checkout-error" role="alert">{actionError}</p>}
          {section === "Users" && showStaffForm && <form className="book-edit-form" onSubmit={createStaffUser}><label>Full name<input name="name" autoComplete="name" required maxLength={100} /></label><label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label><label>Password<input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} /></label><label>Role<select name="role" defaultValue="seller"><option value="seller">Seller</option><option value="admin">Admin</option></select></label><div className="form-buttons"><button className="primary-button" type="submit" disabled={savingStaff}>{savingStaff ? "Creating…" : "Create account"}</button><button className="outline-button" type="button" onClick={() => setShowStaffForm(false)} disabled={savingStaff}>Cancel</button></div></form>}
          {section === "Coupons" && showCouponForm && <form className="book-edit-form" onSubmit={createCoupon}><label>Coupon code<input name="code" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_-]+" /></label><label>Discount (%)<input name="percent" type="number" min="1" max="80" step="1" required /></label><div className="form-buttons"><button className="primary-button" type="submit" disabled={savingCoupon}>{savingCoupon ? "Creating…" : "Create coupon"}</button><button className="outline-button" type="button" onClick={() => setShowCouponForm(false)} disabled={savingCoupon}>Cancel</button></div></form>}
          {section === "Sellers" && <div className="dashboard-table-card">{usersLoading ? <p>Loading seller accounts…</p> : usersError ? <p className="checkout-error" role="alert">{usersError}</p> : users.filter((account) => account.role === "seller").length ? <div className="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Shop</th><th>Created</th></tr></thead><tbody>{users.filter((account) => account.role === "seller").map((account) => <tr key={account.id}><td>{account.name}</td><td>{account.email}</td><td>{account.sellerApplication?.shopName || account.name}</td><td>{new Date(account.createdAt).toLocaleDateString()}</td></tr>)}</tbody></table></div> : <p>No seller accounts yet.</p>}</div>}
          {section === "Seller applications" && <div className="dashboard-table-card">{applicationsLoading ? <p>Loading applications…</p> : applicationsError ? <p className="checkout-error" role="alert">{applicationsError}</p> : applications.length ? <div className="table-scroll"><table><thead><tr><th>Applicant</th><th>Shop</th><th>About</th><th>Submitted</th><th>Review</th></tr></thead><tbody>{applications.map((application) => <tr key={application.userId}><td><strong>{application.name}</strong><small className="table-subtext">{application.email}</small></td><td>{application.shopName}</td><td>{application.message || "—"}</td><td>{new Date(application.submittedAt).toLocaleDateString()}</td><td><div className="row-actions"><button type="button" disabled={reviewingApplication === application.userId} onClick={() => reviewSellerApplication(application, "approve")}>Approve</button><button type="button" className="delete-action" disabled={reviewingApplication === application.userId} onClick={() => reviewSellerApplication(application, "reject")}>Reject</button></div></td></tr>)}</tbody></table></div> : <p>No pending seller applications.</p>}</div>}
          {section === "Overview" && <div className="stat-grid"><article><span>Books in catalog</span><strong>{products.length}</strong><small>Loaded from MongoDB</small></article><article><span>Orders</span><strong>{ordersLoading ? "…" : dashboardOrders.length}</strong><small>Saved orders</small></article><article><span>Order value</span><strong>{ordersLoading ? "…" : formatCurrency(orderValue)}</strong><small>Current order records</small></article><article><span>{seller ? "Books in stock" : "Accounts"}</span><strong>{seller ? products.reduce((sum, book) => sum + book.stock, 0) : usersLoading ? "…" : users.length}</strong><small>{seller ? "Your own listings" : "Registered database accounts"}</small></article>{ordersError && <p className="checkout-error" role="alert">{ordersError}</p>}</div>}
          {(seller && section === "Books & inventory") || (!seller && section === "Books") || section === "Inventory" ? <><div className="inventory-toolbar"><span>{products.length} titles in your catalog</span><span>Low stock: {products.filter((book) => book.stock < 10).length}</span></div>{showForm && <form className="book-edit-form" onSubmit={saveBook}><label>Title<input name="title" defaultValue={editing?.title || ""} required maxLength={120} /></label><label>Author<input name="author" defaultValue={editing?.author || ""} required maxLength={80} /></label><label>Category<input name="category" defaultValue={editing?.category || "Fiction"} required maxLength={60} /></label><label>ISBN<input name="isbn" defaultValue={editing?.isbn || ""} required maxLength={17} /></label><label>Price (₹)<input name="price" type="number" min="0.01" step="0.01" defaultValue={editing?.price || ""} required /></label><label>Stock<input name="stock" type="number" min="0" step="1" defaultValue={editing?.stock ?? ""} required /></label><div className="form-buttons"><button className="primary-button" type="submit" disabled={savingBook}>{savingBook ? "Saving…" : editing ? "Save book" : "Add book"}</button><button className="outline-button" type="button" onClick={() => { setShowForm(false); setEditing(null); }} disabled={savingBook}>Cancel</button></div></form>}<div className="dashboard-table-card"><div className="table-scroll"><table><thead><tr><th>Book</th><th>Category</th><th>Price</th><th>In stock</th><th>Actions</th></tr></thead><tbody>{products.map((book) => <tr key={book.id}><td><strong>{book.title}</strong><small className="table-subtext">{book.author}</small></td><td>{book.category}</td><td>{formatCurrency(book.price)}</td><td><span className={book.stock < 10 ? "stock-low" : ""}>{book.stock}</span></td><td><div className="row-actions"><button type="button" onClick={() => { setEditing(book); setShowForm(true); }}>Edit</button><button type="button" className="delete-action" onClick={() => removeBook(book)}>Delete</button></div></td></tr>)}</tbody></table></div></div></> : null}
          {section === "Users" && <div className="dashboard-table-card">{usersLoading ? <p>Loading accounts…</p> : usersError ? <p className="checkout-error" role="alert">{usersError}</p> : users.length ? <div className="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Created</th></tr></thead><tbody>{users.map((account) => <tr key={account.id}><td>{account.name}</td><td>{account.email}</td><td>{account.role}</td><td>{new Date(account.createdAt).toLocaleDateString()}</td></tr>)}</tbody></table></div> : <p>No accounts are registered yet.</p>}</div>}
          {section === "Categories" && <div className="dashboard-table-card"><div className="table-scroll"><table><thead><tr><th>Category</th><th>Books</th></tr></thead><tbody>{categories.map((item) => <tr key={item.name}><td>{item.name}</td><td>{item.count}</td></tr>)}</tbody></table></div></div>}
          {section === "Orders" && (
            <div className="dashboard-table-card">
              {ordersLoading ? <p>Loading orders…</p> : ordersError ? <p className="checkout-error" role="alert">{ordersError}</p> : dashboardOrders.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Order</th>
                        {!seller && <th>Customer</th>}
                        <th>Total</th>
                        <th>Delivery</th>
                        <th>Status</th>
                        {!seller && <th>Return</th>}
                        {!seller && <th>Update</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {dashboardOrders.map((order) => {
                        const retStatus = order.returnRequest?.status || "none";
                        return (
                          <tr key={order.id}>
                            <td>
                              <strong>{order.orderNumber}</strong>
                              <small className="table-subtext">{new Date(order.createdAt).toLocaleDateString()}</small>
                              {order.trackingNumber && <small className="table-subtext mono-ref">{order.trackingNumber}</small>}
                            </td>
                            {!seller && <td>{order.customerName}</td>}
                            <td>{formatCurrency(order.total)}</td>
                            <td>{order.shipping === 0 ? "Free" : formatCurrency(order.shipping || 0)}</td>
                            <td>{order.status}</td>
                            {!seller && (
                              <td>
                                {retStatus === "none" ? (
                                  "—"
                                ) : (
                                  <div className="admin-return-cell">
                                    <span className={`return-pill status-${retStatus}`}>{retStatus}</span>
                                    {order.returnRequest?.reason && <small className="table-subtext">{order.returnRequest.reason}</small>}
                                    {retStatus === "requested" && (
                                      <div className="row-actions">
                                        <button type="button" onClick={() => reviewOrderReturn(order, "approve")}>Approve</button>
                                        <button type="button" className="delete-action" onClick={() => reviewOrderReturn(order, "reject")}>Reject</button>
                                      </div>
                                    )}
                                    {(retStatus === "requested" || retStatus === "approved") && (
                                      <button type="button" className="outline-button compact-btn" onClick={() => reviewOrderReturn(order, "complete")}>
                                        Complete &amp; refund
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                            )}
                            {!seller && (
                              <td>
                                <div className="admin-return-cell">
                                  <select value={order.status} onChange={(event) => updateOrderStatus(order, event.target.value)} aria-label={`Update status for ${order.orderNumber}`}>
                                    <option value="pending">Pending</option>
                                    <option value="confirmed">Confirmed</option>
                                    <option value="processing">Processing</option>
                                    <option value="packed">Packed</option>
                                    <option value="shipped">Shipped</option>
                                    <option value="delivered">Delivered</option>
                                    <option value="cancelled">Cancelled</option>
                                    <option value="returned">Returned</option>
                                  </select>
                                  <button type="button" className="outline-button compact-btn" onClick={() => setTrackingOrder(order)}>
                                    Update tracking
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : <p>No orders recorded yet.</p>}
              {!seller && trackingOrder && (
                <form className="admin-tracking-form" onSubmit={submitTrackingUpdate}>
                  <div className="admin-tracking-heading">
                    <h3>Add tracking checkpoint — {trackingOrder.orderNumber}</h3>
                    <button type="button" className="outline-button compact-btn" onClick={() => setTrackingOrder(null)}>Close</button>
                  </div>
                  <div className="checkout-fields">
                    <label>
                      Carrier
                      <select name="carrier" defaultValue={trackingOrder.carrier || "BookNest Express"}>
                        {["BookNest Express", "BlueDart", "Delhivery", "DTDC", "India Post", "Amazon Shipping"].map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Tracking ID
                      <input name="trackingNumber" defaultValue={trackingOrder.trackingNumber || ""} maxLength={64} />
                    </label>
                    <label>
                      Order status
                      <select name="status" defaultValue={trackingOrder.status}>
                        <option value="pending">Pending</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="processing">Processing</option>
                        <option value="packed">Packed</option>
                        <option value="shipped">Shipped</option>
                        <option value="delivered">Delivered</option>
                        <option value="cancelled">Cancelled</option>
                        <option value="returned">Returned</option>
                      </select>
                    </label>
                    <label>
                      Est. delivery date
                      <input
                        name="estimatedDeliveryDate"
                        type="date"
                        defaultValue={trackingOrder.estimatedDeliveryDate ? new Date(trackingOrder.estimatedDeliveryDate).toISOString().slice(0, 10) : ""}
                      />
                    </label>
                    <label>
                      Checkpoint label
                      <input name="label" placeholder="e.g. Arrived at sort facility / Out for delivery" maxLength={120} required />
                    </label>
                    <label>
                      Location / Hub
                      <input name="location" placeholder="e.g. Hyderabad Hub" maxLength={120} />
                    </label>
                    <label>
                      Note (optional)
                      <textarea name="note" rows="2" maxLength={300} placeholder="Additional update for the customer" />
                    </label>
                  </div>
                  <div className="form-buttons">
                    <button type="submit" className="primary-button" disabled={trackingBusy}>
                      {trackingBusy ? "Saving…" : "Save tracking update"}
                    </button>
                    <button type="button" className="outline-button" onClick={() => setTrackingOrder(null)}>Cancel</button>
                  </div>
                </form>
              )}
            </div>
          )}
          {section === "Payments" && (
            <div className="dashboard-table-card">
              <div className="payments-toolbar">
                <label>
                  Method
                  <select value={paymentMethodFilter} onChange={(event) => setPaymentMethodFilter(event.target.value)}>
                    <option value="">All methods</option>
                    <option value="razorpay">Razorpay</option>
                    <option value="stripe">Stripe</option>
                    <option value="cod">Cash on delivery</option>
                  </select>
                </label>
                <label>
                  Status
                  <select value={paymentStatusFilter} onChange={(event) => setPaymentStatusFilter(event.target.value)}>
                    <option value="">All statuses</option>
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                    <option value="failed">Failed</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </label>
                <span className="results-count">{payments.length} record{payments.length === 1 ? "" : "s"}</span>
              </div>
              {paymentsLoading ? (
                <p>Loading payments…</p>
              ) : paymentsError ? (
                <p className="checkout-error" role="alert">{paymentsError}</p>
              ) : payments.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Customer</th>
                        <th>Method</th>
                        <th>Payment status</th>
                        <th>Reference</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((payment) => (
                        <tr key={payment.orderId}>
                          <td><strong>{payment.orderNumber}</strong><small className="table-subtext">{new Date(payment.createdAt).toLocaleDateString()}</small></td>
                          <td>{payment.customerName}</td>
                          <td><span className={`payment-badge ${payment.paymentMethod}-badge`}>{payment.paymentMethod.toUpperCase()}</span></td>
                          <td><span className={`payment-status-pill status-${payment.paymentStatus}`}>{payment.paymentStatus}</span></td>
                          <td className="mono-ref">{payment.paymentId || payment.razorpayOrderId || payment.stripeSessionId || "—"}</td>
                          <td>{formatCurrency(payment.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No payment records match the selected filters.</p>
              )}
            </div>
          )}
          {section === "Coupons" && <div className="dashboard-table-card">{couponsError && <p className="checkout-error" role="alert">{couponsError}</p>}{couponsLoading ? <p>Loading coupons…</p> : coupons.length ? <div className="table-scroll"><table><thead><tr><th>Code</th><th>Discount</th><th>Min order</th><th>Uses</th><th>Status</th><th>Action</th></tr></thead><tbody>{coupons.map((coupon) => <tr key={coupon.id}><td><strong>{coupon.code}</strong></td><td>{coupon.discountType === "flat" ? `${formatCurrency(coupon.flatAmount)} flat` : `${coupon.percent}%`}</td><td>{coupon.minOrderAmount > 0 ? formatCurrency(coupon.minOrderAmount) : "None"}</td><td>{coupon.usageLimit ? `${coupon.usageCount} / ${coupon.usageLimit}` : coupon.usageCount}</td><td>{coupon.active ? "Active" : "Inactive"}</td><td><button className="outline-button" type="button" onClick={() => toggleCoupon(coupon)}>{coupon.active ? "Deactivate" : "Activate"}</button></td></tr>)}</tbody></table></div> : !couponsError && <p>No coupons created yet.</p>}</div>}
          {["Sales reports", "Analytics", "Reports"].includes(section) && <div className="chart-card report-panel"><h3>Database report</h3><p>Report totals are calculated from saved order records.</p><p>{dashboardOrders.length} orders · {formatCurrency(orderValue)} recorded order value</p><button className="primary-button" type="button" onClick={() => { const rows = ["Order,Customer,Total,Status", ...dashboardOrders.map((order) => `${order.orderNumber},"${order.customerName || "Seller items"}",${order.total},${order.status}`)]; const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" })); link.download = "booknest-orders.csv"; link.click(); URL.revokeObjectURL(link.href); setNotice("Database order report downloaded."); }} disabled={ordersLoading || dashboardOrders.length === 0}>↓ Download order report</button></div>}
          {section === "Sessions" && <SessionsPanel user={user} onSignedOutCurrent={onSignedOutCurrent} />}
        </section>
      </div>
    </main>
  );
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000").replace(/\/+$/, "");
const GUEST_CART_STORAGE_KEY = "booknest_guest_cart";

let unauthorizedHandler = null;

/** Load persisted guest cart items from localStorage safely. */
function readGuestCart() {
  try {
    const raw = window.localStorage.getItem(GUEST_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === "string" && Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 10)
      .slice(0, 50);
  } catch {
    return [];
  }
}

/** Persist guest cart items to localStorage (or clear when empty). */
function writeGuestCart(items) {
  try {
    if (!items || items.length === 0) {
      window.localStorage.removeItem(GUEST_CART_STORAGE_KEY);
    } else {
      window.localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

/** Remove the guest cart entry from localStorage after login merge or checkout. */
function clearGuestCart() {
  try {
    window.localStorage.removeItem(GUEST_CART_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

/** Normalize server cart items into { id, quantity } objects used by UI state. */
function mapServerCart(serverItems = []) {
  return serverItems.map((item) => ({
    id: item.bookId || item.id,
    quantity: item.quantity,
  }));
}

/** Credentialed fetch wrapper for BookNest API endpoints with unified error and 401 handling. */
async function requestBookApi(path, { method = "GET", body, signal, timeoutMs } = {}) {
  let response;
  const timeoutController = timeoutMs ? new AbortController() : null;
  const timeoutId = timeoutController
    ? window.setTimeout(() => timeoutController.abort(), timeoutMs)
    : null;
  const effectiveSignal = timeoutController
    ? signal
      ? AbortSignal.any([signal, timeoutController.signal])
      : timeoutController.signal
    : signal;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: "include",
      signal: effectiveSignal,
    });
  } catch (error) {
    if (timeoutController?.signal.aborted && !signal?.aborted) {
      throw new Error("The request timed out. Please try again in a moment.");
    }
    if (error instanceof TypeError) {
      throw new Error("Could not reach the book API. Start the backend and check VITE_API_BASE_URL.");
    }
    throw error;
  } finally {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The book API returned an invalid response.");
  }

  if (!response.ok) {
    const err = new Error(data.message || "The book request could not be completed.");
    err.status = response.status;
    if (
      response.status === 401 &&
      !path.startsWith("/api/auth/login") &&
      !path.startsWith("/api/auth/signup") &&
      !path.startsWith("/api/auth/firebase-password-login")
    ) {
      unauthorizedHandler?.(err.message);
    }
    throw err;
  }
  if (!data.success) {
    throw new Error(data.message || "The book request could not be completed.");
  }
  return data;
}

/** Fetch the currently authenticated user session on app startup (returns null on 401). */
async function requestCurrentUser(signal) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}/api/auth/me`, { credentials: "include", signal });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error("Could not reach the account service. Start the backend and check VITE_API_BASE_URL.");
    }
    throw error;
  }

  if (response.status === 401) return null;
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The account service returned an invalid response.");
  }
  if (!response.ok) {
    throw new Error(data.message || "Could not load your account.");
  }
  return data.data.user;
}

const DEFAULT_STORE_POLICY = {
  freeShippingThreshold: 4675,
  standardShippingFee: 466.57,
  estimatedDeliveryDays: "3–5 business days",
  returnWindowDays: 7,
  returnReasons: [
    "Damaged book or packaging",
    "Wrong item received",
    "Missing pages or print defect",
    "Not as described",
    "Changed my mind",
  ],
};

/** Top-level BookNest application component managing catalog, cart, auth state, and view routing. */
export default function App() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All books");
  const [sortOrder, setSortOrder] = useState("featured");
  const [priceLimit, setPriceLimit] = useState(5610);
  const [user, setUser] = useState(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [authError, setAuthError] = useState("");
  const [activeView, setActiveView] = useState("home");
  const [inventory, setInventory] = useState([]);
  const [catalogStatus, setCatalogStatus] = useState("loading");
  const [catalogError, setCatalogError] = useState("");
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [wishlist, setWishlist] = useState([]);
  const [detailBook, setDetailBook] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [accountDataError, setAccountDataError] = useState("");
  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [orderConfirmation, setOrderConfirmation] = useState(null);
  const [orders, setOrders] = useState([]);
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [storePolicy, setStorePolicy] = useState(DEFAULT_STORE_POLICY);
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";

  useEffect(() => {
    if (!user?.id) return undefined;
    const refreshIntervalMs = 55 * 60 * 1000;
    const timer = window.setInterval(async () => {
      try {
        await requestBookApi("/api/auth/refresh", { method: "POST", body: {} });
      } catch {
        // Transparent refresh in requireAuth will handle subsequent requests if needed
      }
    }, refreshIntervalMs);
    return () => window.clearInterval(timer);
  }, [user?.id]);
  const authMode =
    pathname === "/signup"
      ? "signup"
      : pathname === "/login"
        ? "login"
        : pathname === "/forgot-password"
          ? "forgot"
          : pathname === "/reset-password"
            ? "reset"
            : null;
  const role = user?.role || "customer";
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const unreadNotifications = notifications.filter((notification) => !notification.readAt).length;
  const cartItems = cart
    .map((item) => {
      const book = inventory.find((candidate) => candidate.id === item.id);
      return book ? { ...book, quantity: item.quantity } : null;
    })
    .filter(Boolean);
  const subtotal = cartItems.reduce((total, item) => total + item.price * item.quantity, 0);
  const shipping = subtotal === 0 || subtotal >= storePolicy.freeShippingThreshold ? 0 : storePolicy.standardShippingFee;
  const total = subtotal + shipping;

  useEffect(() => {
    const controller = new AbortController();

    async function loadBooks() {
      setCatalogStatus("loading");
      setCatalogError("");
      try {
        const data = await requestBookApi("/api/books", { signal: controller.signal });
        if (!Array.isArray(data.data)) {
          throw new Error("The book catalog API returned an invalid response.");
        }
        setInventory(data.data);
        setCatalogStatus("ready");
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setCatalogError(error instanceof Error ? error.message : "Could not load the book catalog.");
        setCatalogStatus("error");
      }
    }

    loadBooks();
    return () => controller.abort();
  }, [catalogAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    requestCurrentUser(controller.signal)
      .then((currentUser) => {
        setUser(currentUser);
        setAuthError("");
      })
      .catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setAuthError(error instanceof Error ? error.message : "Could not load your account.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setAuthLoaded(true);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    unauthorizedHandler = (message) => {
      if (!user) return;
      setUser(null);
      setCart([]);
      setWishlist([]);
      setOrders([]);
      setNotifications([]);
      setCartOpen(false);
      setActiveView("home");
      setAuthError(message || "Your session expired. Please sign in again.");
    };
    return () => {
      unauthorizedHandler = null;
    };
  }, [user]);

  useEffect(() => {
    const controller = new AbortController();
    requestBookApi("/api/payments/config", { signal: controller.signal })
      .then((data) => setPaymentConfig(data.data))
      .catch(() => {});
    requestBookApi("/api/orders/policy", { signal: controller.signal })
      .then((data) => {
        if (data.data) setStorePolicy((current) => ({ ...current, ...data.data }));
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const stripeSessionId = params.get("stripe_session_id");
    const stripeCancelled = params.get("stripe_payment") === "cancelled";

    if (stripeCancelled) {
      window.history.replaceState({}, "", window.location.pathname);
      setAccountDataError("Stripe checkout was cancelled. No payment was taken.");
      return;
    }

    if (!stripeSessionId || !user?.id) return;

    window.history.replaceState({}, "", window.location.pathname);
    setCheckoutBusy(true);
    requestBookApi("/api/payments/stripe/verify", {
      method: "POST",
      body: { sessionId: stripeSessionId },
    })
      .then((data) => {
        finalizePlacedOrder(data.data);
      })
      .catch((error) => {
        setAccountDataError(error instanceof Error ? error.message : "Could not verify your Stripe payment.");
      })
      .finally(() => {
        setCheckoutBusy(false);
      });
  }, [user?.id]);

  useEffect(() => {
    if (!authLoaded) return undefined;

    if (!user?.id) {
      setWishlist([]);
      setOrders([]);
      setNotifications([]);
      setAccountDataError("");
      setCart(readGuestCart());
      return undefined;
    }

    const controller = new AbortController();
    setAccountDataError("");

    async function syncCartFromServer() {
      const guestItems = readGuestCart();
      if (guestItems.length > 0) {
        clearGuestCart();
        for (const item of guestItems) {
          try {
            await requestBookApi("/api/cart/items", {
              method: "POST",
              body: { bookId: item.id, quantity: item.quantity },
              signal: controller.signal,
            });
          } catch (error) {
            if (error instanceof Error && error.name === "AbortError") return;
          }
        }
      }

      try {
        const cartRes = await requestBookApi("/api/cart", { signal: controller.signal });
        if (Array.isArray(cartRes.data?.items)) {
          setCart(mapServerCart(cartRes.data.items));
        }
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setAccountDataError(error instanceof Error ? error.message : "Could not load your saved bag.");
      }
    }

    syncCartFromServer();

    const collections = [
      { path: "/api/wishlist", update: (data) => setWishlist(data.data.bookIds) },
      { path: "/api/orders/mine", update: (data) => setOrders(data.data) },
      { path: "/api/notifications/mine", update: (data) => setNotifications(data.data) },
    ];
    Promise.all(collections.map(async ({ path, update }) => {
      try {
        const data = await requestBookApi(path, { signal: controller.signal });
        if (!Array.isArray(path === "/api/wishlist" ? data.data.bookIds : data.data)) {
          throw new Error(`The ${path.split("/").pop()} API returned an invalid response.`);
        }
        update(data);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setAccountDataError(error instanceof Error ? error.message : "Could not load your account data.");
      }
    }));
    return () => controller.abort();
  }, [authLoaded, user?.id]);

  async function saveCatalogBook(book, id) {
    const path = id ? `/api/books/${id}` : "/api/books";
    const data = await requestBookApi(path, {
      method: id ? "PATCH" : "POST",
      body: book,
    });
    const savedBook = data.data;
    setInventory((current) => id
      ? current.map((item) => item.id === id ? savedBook : item)
      : [savedBook, ...current]);
    return savedBook;
  }

  async function deleteCatalogBook(id) {
    await requestBookApi(`/api/books/${id}`, { method: "DELETE" });
    setInventory((current) => current.filter((item) => item.id !== id));
  }

  function clearClientSessionState(message = "") {
    setUser(null);
    setCart([]);
    setWishlist([]);
    setOrders([]);
    setNotifications([]);
    setCartOpen(false);
    setActiveView("home");
    if (message) setAuthError(message);
  }

  async function handleLogout() {
    setAuthError("");
    try {
      await requestBookApi("/api/auth/logout", { method: "POST", body: {} });
      clearClientSessionState();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not sign out.");
    }
  }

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
  const availableCategories = useMemo(
    () => ["All books", ...new Set(inventory.map((book) => book.category).filter(Boolean).sort((a, b) => a.localeCompare(b)))],
    [inventory]
  );

  if (authMode) {
    return <AuthPage mode={authMode} />;
  }

  async function toggleWishlist(bookId) {
    if (!user) {
      setAuthError("Sign in to save books to your wishlist.");
      return;
    }
    setAuthError("");
    try {
      const data = await requestBookApi(`/api/wishlist/${bookId}`, {
        method: "PUT",
        body: { saved: !wishlist.includes(bookId) },
      });
      setWishlist(data.data.bookIds);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not update your wishlist.");
    }
  }

  async function markNotificationRead(notificationId) {
    try {
      await requestBookApi(`/api/notifications/${notificationId}/read`, { method: "PATCH", body: {} });
      setNotifications((current) => current.map((notification) => notification.id === notificationId
        ? { ...notification, readAt: new Date().toISOString() }
        : notification));
    } catch (error) {
      setAccountDataError(error instanceof Error ? error.message : "Could not update the notification.");
    }
  }

  async function markAllNotificationsRead() {
    try {
      await requestBookApi("/api/notifications/read-all", { method: "PATCH", body: {} });
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((notification) => ({ ...notification, readAt })));
    } catch (error) {
      setAccountDataError(error instanceof Error ? error.message : "Could not update notifications.");
    }
  }

  function scrollToBooks() {
    document.getElementById("collection")?.scrollIntoView({ behavior: "smooth" });
  }

  async function addToCart(bookId) {
    setAccountDataError("");
    if (user?.id) {
      try {
        const data = await requestBookApi("/api/cart/items", {
          method: "POST",
          body: { bookId, quantity: 1 },
        });
        if (Array.isArray(data.data?.items)) {
          setCart(mapServerCart(data.data.items));
        }
      } catch (error) {
        setAccountDataError(error instanceof Error ? error.message : "Could not add this book to your bag.");
      }
      return;
    }

    setCart((currentCart) => {
      const existing = currentCart.find((item) => item.id === bookId);
      if (existing?.quantity >= 10) return currentCart;
      const nextCart = existing
        ? currentCart.map((item) => item.id === bookId ? { ...item, quantity: item.quantity + 1 } : item)
        : [...currentCart, { id: bookId, quantity: 1 }];
      writeGuestCart(nextCart);
      return nextCart;
    });
  }

  async function changeQuantity(bookId, quantity) {
    setAccountDataError("");
    if (user?.id) {
      try {
        const data = await requestBookApi(`/api/cart/items/${encodeURIComponent(bookId)}`, {
          method: "PATCH",
          body: { quantity: Math.max(0, quantity) },
        });
        if (Array.isArray(data.data?.items)) {
          setCart(mapServerCart(data.data.items));
        }
      } catch (error) {
        setCheckoutError(error instanceof Error ? error.message : "Could not update bag quantity.");
      }
      return;
    }

    setCart((currentCart) => {
      const nextCart = quantity <= 0
        ? currentCart.filter((item) => item.id !== bookId)
        : currentCart.map((item) => item.id === bookId ? { ...item, quantity } : item);
      writeGuestCart(nextCart);
      return nextCart;
    });
  }

  function finalizePlacedOrder(result) {
    setOrders((current) => {
      if (current.some((existing) => existing.id === result.order.id)) return current;
      return [result.order, ...current];
    });
    if (result.notification) {
      setNotifications((current) => [result.notification, ...current]);
    }
    if (result.notificationWarning) setAccountDataError(result.notificationWarning);
    setCatalogAttempt((current) => current + 1);
    setCart([]);
    setCartOpen(false);
    setOrderConfirmation({
      orderNumber: result.order.orderNumber,
      trackingNumber: result.order.trackingNumber || "",
      estimatedDeliveryDate: result.order.estimatedDeliveryDate || null,
      paymentMethod: result.order.paymentMethod,
      paymentStatus: result.order.paymentStatus,
      paymentId: result.order.paymentId || "",
      notificationWarning: result.notificationWarning,
    });
  }

  async function handleCheckout(event, selectedMethod = "cod") {
    event.preventDefault();
    if (!user) {
      setCheckoutError("Sign in to save your order to your BookNest account.");
      return;
    }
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
    const couponCode = String(formData.get("couponCode") || "").trim().toUpperCase();

    try {
      if (selectedMethod === "cod") {
        const data = await requestBookApi("/api/orders/cod", {
          method: "POST",
          body: { customer, items, couponCode, clearCart: true },
        });
        finalizePlacedOrder(data.data);
        return;
      }

      if (selectedMethod === "razorpay") {
        const orderRes = await requestBookApi("/api/payments/razorpay/order", {
          method: "POST",
          body: { customer, items, couponCode, clearCart: true },
        });
        const rzpData = orderRes.data;

        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          throw new Error("Could not load Razorpay Checkout. Check your internet connection and try again.");
        }

        await new Promise((resolve, reject) => {
          const rzp = new window.Razorpay({
            key: rzpData.keyId,
            amount: rzpData.amount,
            currency: rzpData.currency || "INR",
            name: "BookNest",
            description: `Order payment (${items.reduce((sum, i) => sum + i.quantity, 0)} book(s))`,
            order_id: rzpData.razorpayOrderId,
            prefill: {
              name: String(customer.name || ""),
              email: String(customer.email || ""),
              contact: String(customer.phone || ""),
            },
            theme: { color: "#263f31" },
            handler: async (response) => {
              try {
                const verifyData = await requestBookApi("/api/payments/razorpay/verify", {
                  method: "POST",
                  body: {
                    razorpay_order_id: response.razorpay_order_id,
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature,
                  },
                });
                finalizePlacedOrder(verifyData.data);
                resolve();
              } catch (verifyError) {
                reject(verifyError);
              }
            },
            modal: {
              ondismiss: () => {
                reject(new Error("Razorpay checkout was cancelled. No payment was captured."));
              },
            },
          });
          rzp.on("payment.failed", (failure) => {
            reject(new Error(failure?.error?.description || "Razorpay payment failed. Please try again."));
          });
          rzp.open();
        });
        return;
      }

      if (selectedMethod === "stripe") {
        const sessionRes = await requestBookApi("/api/payments/stripe/session", {
          method: "POST",
          body: { customer, items, couponCode, clearCart: true },
        });
        const stripeData = sessionRes.data;

        if (stripeData.url) {
          window.location.assign(stripeData.url);
          return;
        }

        throw new Error("Stripe did not return a checkout URL.");
      }

      throw new Error("Unsupported payment method selected.");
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
          Free delivery over {formatCurrency(storePolicy.freeShippingThreshold)} ({formatCurrency(storePolicy.standardShippingFee)} standard) · Easy {storePolicy.returnWindowDays}-day returns
        </span>
      </div>
      <header className="site-header">
        <button className="brand brand-button" type="button" onClick={() => setActiveView(role === "customer" ? "home" : "shop")} aria-label="BookNest home">
          <img className="brand-mark" src={booknestMark} alt="" />
          <span>BookNest</span>
        </button>
        {(role === "customer" || activeView === "shop") && <nav className="main-nav" aria-label="Main navigation">
          <button type="button" onClick={() => { setActiveView(role === "customer" ? "home" : "shop"); setTimeout(scrollToBooks, 0); }}>Browse</button>
          <button type="button" onClick={() => { setActiveView(role === "customer" ? "home" : "shop"); setTimeout(() => document.getElementById("categories")?.scrollIntoView({ behavior: "smooth" }), 0); }}>Categories</button>
          <button type="button" onClick={() => { setActiveView(role === "customer" ? "home" : "shop"); setTimeout(() => document.getElementById("bestsellers")?.scrollIntoView({ behavior: "smooth" }), 0); }}>Bestsellers</button>
          {!user && <a href="/login">Sign in</a>}
        </nav>}
        {(role === "customer" && activeView === "home") || activeView === "shop" ? <label className="search-box">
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
            <button type="button" className={`header-icon-button notification-button${activeView === "notifications" ? " active" : ""}`} onClick={() => setActiveView(activeView === "notifications" ? "home" : "notifications")} aria-label={`Notifications, ${unreadNotifications} unread`} title="Notifications"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></svg>{unreadNotifications > 0 && <span className="action-count">{unreadNotifications}</span>}</button>
            <button type="button" className="header-icon-button profile-button" onClick={() => setActiveView(activeView === "profile" ? "home" : "profile")} aria-label="Your profile" title="Your profile">{user?.name?.trim().charAt(0).toUpperCase() || "A"}</button>
            <button className="cart-button" type="button" aria-label={`Shopping bag, ${cartCount} items`} onClick={() => { setCartOpen(true); setCheckoutError(""); }}>
              <Icon name="bag" /><span className="cart-label">Bag</span><span className="cart-count">{cartCount}</span>
            </button>
          </>}
          {user && <div className="account-session"><span>{user.role}</span><button type="button" onClick={handleLogout}>Sign out</button></div>}
        </div>
      </header>

      {authError && <p className="account-error" role="alert">{authError}</p>}
      {accountDataError && <p className="account-error" role="alert">{accountDataError}</p>}
      {role !== "customer" && activeView !== "shop" ? <Dashboard role={role} user={user} inventory={inventory} onSaveBook={saveCatalogBook} onDeleteBook={deleteCatalogBook} onBack={() => setActiveView("shop")} onSignedOutCurrent={() => clearClientSessionState("Signed out successfully.")} /> : activeView !== "home" && activeView !== "shop" ? <CustomerHub view={activeView} books={inventory} wishlist={wishlist} orders={orders} notifications={notifications} storePolicy={storePolicy} onBack={() => setActiveView("home")} onWishlist={toggleWishlist} onDetails={setDetailBook} addToCart={addToCart} cart={cart} user={user} onAccountUpdate={setUser} onSignedOutCurrent={() => clearClientSessionState("Signed out successfully.")} onOrderUpdate={(updatedOrder) => setOrders((current) => current.map((item) => item.id === updatedOrder.id ? updatedOrder : item))} onMarkNotificationRead={markNotificationRead} onMarkAllNotificationsRead={markAllNotificationsRead} /> : <main>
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
          {availableCategories.slice(1).map((name, index) => <button key={name} type="button" onClick={() => { setCategory(name); scrollToBooks(); }}><span className="category-symbol">{["✧", "✳", "⌑"][index % 3]}</span><span><strong>{name}</strong><small>Explore books in this category</small></span><b>→</b></button>)}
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
              {availableCategories.map((item) => (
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
            <div className="filter-controls"><label>Under <select value={priceLimit} onChange={(event) => setPriceLimit(Number(event.target.value))} aria-label="Maximum book price"><option value="5610">₹5,610</option><option value="1870">₹1,870</option><option value="1683">₹1,683</option><option value="1496">₹1,496</option></select></label><label>Sort <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} aria-label="Sort books"><option value="featured">Featured</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="rating">Top rated</option></select></label><span className="results-count">{visibleBooks.length} thoughtful picks</span></div>
          </div>

          {catalogStatus === "loading" ? (
            <div className="empty-state" role="status"><h3>Loading the book collection…</h3></div>
          ) : catalogStatus === "error" ? (
            <div className="empty-state" role="alert">
              <h3>We couldn’t load the book collection.</h3>
              <p>{catalogError || "Check that the backend and database are running, then try again."}</p>
              <button type="button" className="text-link" onClick={() => setCatalogAttempt((attempt) => attempt + 1)}>Try again</button>
            </div>
          ) : visibleBooks.length > 0 ? (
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
          <p>For the love of a good story.<br /><small>Curated with care. Delivered with love.</small><br /><small>Cover images via <a href="https://openlibrary.org/" target="_blank" rel="noreferrer">Open Library</a>.</small></p>
          {role === "customer" && <div className="footer-links"><button type="button" onClick={() => setActiveView("profile")}>My account</button><button type="button" onClick={() => setActiveView("orders")}>Orders & returns</button><button type="button" onClick={() => setActiveView("notifications")}>Help & updates</button><button type="button" onClick={() => setActiveView("profile")}>Become a seller</button></div>}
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
          customer={user}
          busy={checkoutBusy}
          error={checkoutError}
          paymentConfig={paymentConfig}
          storePolicy={storePolicy}
        />
      )}
      {orderConfirmation && (
        <OrderConfirmation
          order={orderConfirmation}
          storePolicy={storePolicy}
          onClose={() => setOrderConfirmation(null)}
          onTrackOrder={() => {
            setOrderConfirmation(null);
            setActiveView("orders");
          }}
        />
      )}
      <BookDetails book={detailBook} user={user} onClose={() => setDetailBook(null)} onAdd={addToCart} wishlisted={detailBook ? wishlist.includes(detailBook.id) : false} onWishlist={toggleWishlist} />
    </>
  );
}
