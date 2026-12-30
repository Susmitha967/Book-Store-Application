/**
 * Interactive CLI script to bootstrap the first admin account with hidden password input.
 */
import { createInterface } from "node:readline";
import { stdin, stdout } from "node:process";
import bcrypt from "bcryptjs";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import User from "../models/User.js";

/** Prompt for a visible line of text input. */
function ask(prompt) {
  const readline = createInterface({ input: stdin, output: stdout });
  return new Promise((resolve) => {
    readline.question(prompt, (answer) => {
      readline.close();
      resolve(answer.trim());
    });
  });
}

/** Prompt for sensitive input in raw terminal mode without echoing characters. */
function askHidden(prompt) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    return Promise.reject(new Error("Run this command in an interactive terminal so the password can be entered privately."));
  }

  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (error) => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          finish(new Error("Account setup cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish();
          return;
        }
        if (character === "\u0008" || character === "\u007f") {
          value = Array.from(value).slice(0, -1).join("");
        } else {
          value += character;
        }
      }
    };

    stdout.write(prompt);
    stdin.setEncoding("utf8");
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

/** Ensure no admin exists yet, validate inputs, and create the initial admin user. */
async function createFirstAdmin() {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("Run this command in an interactive terminal so the password can be entered privately.");
  }

  const connected = await connectDatabase();
  if (!connected) {
    throw new Error("Could not connect to MongoDB. Check MONGO_URI and ensure MongoDB is running.");
  }

  const existingAdmin = await User.exists({ role: "admin" });
  if (existingAdmin) {
    throw new Error("An admin account already exists. Sign in as an admin to create more staff accounts.");
  }

  const name = await ask("Admin name: ");
  const email = (await ask("Admin email: ")).toLowerCase();
  const password = await askHidden("Admin password (input hidden): ");
  const confirmation = await askHidden("Confirm password (input hidden): ");

  if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a name (up to 100 characters) and a valid email address.");
  }
  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Password must be at least 8 characters and at most 72 UTF-8 bytes.");
  }
  if (password !== confirmation) {
    throw new Error("Passwords do not match.");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({ name, email, passwordHash, role: "admin" });
  console.log(`Created the first admin account for ${user.email}. Sign in at /login.`);
}

createFirstAdmin()
  .catch((error) => {
    console.error(`First admin setup failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
