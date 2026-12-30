/**
 * One-time CLI migration script converting unmarked USD book prices to INR.
 */
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import Book from "../models/Book.js";

const USD_TO_INR = 93.5;

async function convertPricesToInr() {
  const connected = await connectDatabase();
  if (!connected) {
    throw new Error("Could not connect to MongoDB. Check MONGO_URI and ensure MongoDB is running.");
  }

  const books = await Book.find({ priceCurrency: { $ne: "INR" } }).select("_id price").lean();
  if (books.length === 0) {
    console.log("No unconverted book prices found.");
    return;
  }

  await Book.bulkWrite(
    books.map((book) => ({
      updateOne: {
        filter: { _id: book._id, priceCurrency: { $ne: "INR" } },
        update: {
          $set: {
            price: Number((book.price * USD_TO_INR).toFixed(2)),
            priceCurrency: "INR",
          },
        },
      },
    }))
  );
  console.log(`Converted ${books.length} book prices to INR at 1 USD = INR ${USD_TO_INR}.`);
}

convertPricesToInr()
  .catch((error) => {
    console.error(`Price conversion failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
