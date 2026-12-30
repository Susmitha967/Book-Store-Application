import { connectDatabase, disconnectDatabase } from "../config/db.js";
import Coupon from "../models/Coupon.js";
import User from "../models/User.js";

const oneYearFromNow = () => new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

const sampleCoupons = [
  {
    code: "WELCOME10",
    discountType: "percentage",
    percent: 10,
    flatAmount: 0,
    minOrderAmount: 0,
    usageLimit: null,
    active: true,
    expiresAt: oneYearFromNow(),
  },
  {
    code: "READMORE15",
    discountType: "percentage",
    percent: 15,
    flatAmount: 0,
    minOrderAmount: 1500,
    usageLimit: null,
    active: true,
    expiresAt: oneYearFromNow(),
  },
  {
    code: "BOOKLOVER20",
    discountType: "percentage",
    percent: 20,
    flatAmount: 0,
    minOrderAmount: 3000,
    usageLimit: 100,
    active: true,
    expiresAt: oneYearFromNow(),
  },
  {
    code: "FLAT200",
    discountType: "flat",
    percent: null,
    flatAmount: 200,
    minOrderAmount: 1000,
    usageLimit: null,
    active: true,
    expiresAt: oneYearFromNow(),
  },
  {
    code: "FESTIVE500",
    discountType: "flat",
    percent: null,
    flatAmount: 500,
    minOrderAmount: 2500,
    usageLimit: 50,
    active: true,
    expiresAt: oneYearFromNow(),
  },
];

async function seedCoupons() {
  const connected = await connectDatabase();
  if (!connected) {
    throw new Error("Could not connect to MongoDB. Check MONGO_URI and ensure MongoDB is running.");
  }

  const admin = await User.findOne({ role: "admin" }).sort({ createdAt: 1 }).select("_id email").lean();
  if (!admin) {
    throw new Error("No admin account found. Run `npm run create:first-admin` before seeding coupons.");
  }

  const result = await Coupon.bulkWrite(
    sampleCoupons.map((coupon) => ({
      updateOne: {
        filter: { code: coupon.code },
        update: {
          $setOnInsert: {
            ...coupon,
            usageCount: 0,
            createdBy: admin._id,
          },
        },
        upsert: true,
      },
    }))
  );

  console.log(
    `Coupon seed complete (${admin.email}): ${result.upsertedCount} inserted, ${result.matchedCount} already existed.`
  );
}

seedCoupons()
  .catch((error) => {
    console.error(`Coupon seeding failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
