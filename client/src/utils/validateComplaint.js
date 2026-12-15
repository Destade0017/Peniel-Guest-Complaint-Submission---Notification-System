const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_CHAR_REGEX = /^\+?[0-9\s\-()]+$/;

export const COMPLAINT_BLOCKS = Object.freeze(["ELIM", "BETHANY", "EBENEZER"]);

export function validateComplaintForm(values, validCategoryKeys = []) {
  const errors = {};

  const guestName = values.guestName.trim();
  if (guestName.length < 2) {
    errors.guestName = "Full name must be at least 2 characters.";
  } else if (guestName.length > 100) {
    errors.guestName = "Full name must be 100 characters or fewer.";
  }

  const roomNumber = values.roomNumber.trim();
  if (roomNumber.length < 1) {
    errors.roomNumber = "Enter your apartment or room number.";
  } else if (roomNumber.length > 30) {
    errors.roomNumber = "Apartment/room number must be 30 characters or fewer.";
  }

  const block = typeof values.block === "string" ? values.block.trim() : "";
  if (!COMPLAINT_BLOCKS.includes(block)) {
    errors.block = "Select a block (Elim, Bethany, or Ebenezer).";
  }

  const phone = values.phone.trim();
  const digits = phone.replace(/\D/g, "");
  if (phone.length < 7 || phone.length > 20 || !PHONE_CHAR_REGEX.test(phone) || digits.length < 7) {
    errors.phone = "Enter a valid phone number (e.g. +2348012345678 or 08012345678).";
  }

  const email = values.email.trim();
  if (!email || !EMAIL_REGEX.test(email) || email.length > 254) {
    errors.email = "Enter a valid email address.";
  }

  if (!values.category || (validCategoryKeys.length > 0 && !validCategoryKeys.includes(values.category))) {
    errors.category = "Select a complaint category.";
  }

  const subject = values.subject.trim();
  if (subject.length < 3) {
    errors.subject = "Subject must be at least 3 characters.";
  } else if (subject.length > 150) {
    errors.subject = "Subject must be 150 characters or fewer.";
  }

  const description = values.description.trim();
  if (description.length < 10) {
    errors.description = "Complaint description must be at least 10 characters.";
  } else if (description.length > 3000) {
    errors.description = "Complaint description must be 3000 characters or fewer.";
  }

  return errors;
}
