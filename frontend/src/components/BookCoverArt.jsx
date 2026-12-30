/**
 * Book cover renderer: loads Open Library cover images by coverId or ISBN with a styled typographic fallback.
 */
import React, { useState } from "react";

export default function BookCoverArt({ book }) {
  const [loadedUrl, setLoadedUrl] = useState(null);
  const [failedUrl, setFailedUrl] = useState(null);
  const isbn = String(book.isbn || "").replace(/[\s-]/g, "");
  const isValidIsbn = /^(?:\d{13}|\d{9}[\dX])$/i.test(isbn);
  const coverUrl = book.coverId
    ? `https://covers.openlibrary.org/b/id/${book.coverId}-L.jpg?default=false`
    : isValidIsbn
      ? `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-L.jpg?default=false`
      : null;
  const isLoaded = coverUrl && loadedUrl === coverUrl;
  const isFailed = coverUrl && failedUrl === coverUrl;

  return (
    <>
      {coverUrl && !isFailed && (
        <img
          className="book-cover-image"
          src={coverUrl}
          alt=""
          aria-hidden="true"
          loading="lazy"
          onLoad={() => setLoadedUrl(coverUrl)}
          onError={() => setFailedUrl(coverUrl)}
        />
      )}
      {!isLoaded && (
        <>
          <span className="cover-mark">BN</span>
          <span className="cover-title">{book.coverTitle}</span>
          <span className="cover-author">{book.author.toUpperCase()}</span>
        </>
      )}
    </>
  );
}
