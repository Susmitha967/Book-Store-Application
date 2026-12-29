import bcrypt from "bcryptjs";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import User from "../models/User.js";

const accounts = [
  {
    role: "seller",
    name: process.env.SELLER_NAME,
    email: process.env.SELLER_EMAIL,
    password: process.env.SELLER_PASSWORD,
  },
  {
    role: "admin",
    name: process.env.ADMIN_NAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  },
];

async function seedStaffUsers() {
  for (const account of accounts) {
    if (
      !account.name?.trim() ||
      !account.email?.trim() ||
      !account.password ||
      account.password.length < 8 ||
      Buffer.byteLength(account.password, "utf8") > 72
    ) {
      throw new Error(`Set ${account.role.toUpperCase()}_NAME, ${account.role.toUpperCase()}_EMAIL, and ${account.role.toUpperCase()}_PASSWORD in backend/.env. Passwords must be 8 or more characters and at most 72 UTF-8 bytes.`);
    }
  }
  if (accounts[0].email.trim().toLowerCase() === accounts[1].email.trim().toLowerCase()) {
    throw new Error("Seller and admin accounts must use different email addresses.");
  }

  const connected = await connectDatabase();
  if (!connected) {
    throw new Error("Could not connect to MongoDB. Check MONGO_URI and ensure MongoDB is running.");
  }

  for (const account of accounts) {
    const email = account.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(account.password, 12);
    await User.findOneAndUpdate(
      { email },
      { $set: { name: account.name.trim(), email, passwordHash, role: account.role } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    console.log(`Provisioned ${account.role} account: ${email}`);
  }
}

seedStaffUsers()
  .catch((error) => {
    console.error(`Staff account setup failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
