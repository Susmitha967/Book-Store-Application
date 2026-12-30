/**
 * Catalog grid card displaying book cover art, metadata, rating, price, wishlist toggle, and add-to-bag action.
 */
import React from "react";
import { formatCurrency } from "../utils/currency.js";
import BookCoverArt from "./BookCoverArt.jsx";

export default function BookCard({ book, addToCart, cartQuantity, isWishlisted, onWishlist, onDetails }) {
  return (
    <article className="book-card">
      <button className={`book-cover ${book.cover}`} type="button" onClick={() => onDetails(book)} aria-label={`View ${book.title} details`}>
        <BookCoverArt book={book} />
      </button>
      <button className={`wishlist-toggle${isWishlisted ? " saved" : ""}`} type="button" onClick={() => onWishlist(book.id)} aria-label={isWishlisted ? `Remove ${book.title} from wishlist` : `Add ${book.title} to wishlist`}>{isWishlisted ? "♥" : "♡"}</button>
      <div className="book-details">
        <div className="book-meta"><span>{book.category}</span><span className="book-label">{book.label}</span></div>
        <h3><button className="book-title-button" type="button" onClick={() => onDetails(book)}>{book.title}</button></h3>
        <p className="book-author">by {book.author}</p>
        <p className="book-rating"><span aria-label={`${book.rating} out of 5 stars`}>★★★★★</span> {book.rating}</p>
        <div className="book-buy">
          <span className="book-price">{formatCurrency(book.price)}</span>
          <button className="add-button" type="button" onClick={() => addToCart(book.id)} disabled={cartQuantity >= 10} aria-label={`Add ${book.title} to bag`}>
            {cartQuantity >= 10 ? "Bag limit reached" : <>Add to bag <span aria-hidden="true">+</span></>}
          </button>
        </div>
      </div>
    </article>
  );
}
