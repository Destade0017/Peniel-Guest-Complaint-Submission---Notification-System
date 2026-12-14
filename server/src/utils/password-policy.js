import { z } from "zod";

export const passwordPolicySchema = z
  .string({ error: "Password is required." })
  .min(12, "Password must be at least 12 characters.")
  .max(128, "Password must be 128 characters or fewer.")
  .regex(/[A-Z]/, "Password must include at least one uppercase letter.")
  .regex(/[a-z]/, "Password must include at least one lowercase letter.")
  .regex(/[0-9]/, "Password must include at least one number.")
  .regex(/[^A-Za-z0-9]/, "Password must include at least one special character.");

export function validatePasswordPolicy(password) {
  const result = passwordPolicySchema.safeParse(password);
  if (result.success) {
    return { valid: true, message: null };
  }
  return {
    valid: false,
    message: result.error.issues[0]?.message || "Password does not meet security requirements.",
  };
}
