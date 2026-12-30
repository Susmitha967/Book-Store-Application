/**
 * CLI maintenance script syncing verified Open Library cover IDs and corrected ISBNs.
 */
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import Book from "../models/Book.js";

const coverMappings = [
  { isbn: "978-1-9848-5125-8", coverId: 13316390 },
  { isbn: "978-0-593-33104-2", coverId: 12859975 },
  { isbn: "978-0-593-59885-9", coverId: 14656782 },
  { oldIsbn: "978-0-8040-8064-9", isbn: "978-0-8021-5874-1", coverId: 10507091 },
  { isbn: "978-0-385-54734-5", coverId: 13011465 },
  { isbn: "978-0-525-55947-4", coverId: 15164860 },
  { oldIsbn: "978-0-525-54095-3", isbn: "978-0-525-65774-3", coverId: 10462708 },
  { isbn: "978-0-593-33615-2", coverId: 11567819 },
  { isbn: "978-0-553-38016-3", coverId: 10432365 },
  { isbn: "978-0-19-929115-1", coverId: 133936 },
  { isbn: "978-1-4767-0869-0", coverId: 7313659 },
  { isbn: "978-0-13-235088-4", coverId: 8065615 },
  { isbn: "978-0-674-72901-8", coverId: 8188891 },
  { isbn: "978-0-470-48410-4", coverId: 12860880 },
  { isbn: "978-1-5247-6313-8", coverId: 8824664 },
  { isbn: "978-1-4516-4853-9", coverId: 12374726 },
];

async function syncBookCovers() {
  const connected = await connectDatabase();
  if (!connected) {
    throw new Error("Could not connect to MongoDB. Check MONGO_URI and ensure MongoDB is running.");
  }

  let updated = 0;
  for (const mapping of coverMappings) {
    const book = await Book.findOne({ isbn: { $in: [mapping.isbn, mapping.oldIsbn].filter(Boolean) } });
    if (!book) continue;

    if (mapping.oldIsbn && book.isbn !== mapping.isbn) {
      const duplicate = await Book.exists({ isbn: mapping.isbn, _id: { $ne: book._id } });
      if (duplicate) {
        throw new Error(`Cannot correct ISBN for "${book.title}": ${mapping.isbn} is already in use.`);
      }
      book.isbn = mapping.isbn;
    }

    book.coverId = mapping.coverId;
    await book.save();
    updated += 1;
  }

  console.log(`Synced Open Library cover IDs for ${updated} books.`);
}

syncBookCovers()
  .catch((error) => {
    console.error(`Book cover sync failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
