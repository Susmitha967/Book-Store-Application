/**
 * Indian Rupee (INR) currency formatting helper using Intl.NumberFormat.
 */
const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

/** Format a numeric amount as INR currency (e.g., ₹1,496.00). */
export function formatCurrency(amount) {
  return inrFormatter.format(amount);
}
