const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CATEGORIES = {
  income: new Set(["Maosh", "Freelance", "Investitsiya", "Sovg'a", "Boshqa"]),
  expense: new Set([
    "Oziq-ovqat",
    "Transport",
    "Uy-joy",
    "Sog'liq",
    "Ta'lim",
    "Ko'ngilochar",
    "Boshqa",
  ]),
};

export function normalizeEmail(email) {
  if (typeof email !== "string") return null;
  const normalized = email.trim().toLowerCase();
  return normalized.length <= 254 && EMAIL_PATTERN.test(normalized) ? normalized : null;
}

export function normalizeDisplayName(displayName) {
  if (typeof displayName !== "string") return null;
  const normalized = displayName.trim().replace(/\s+/gu, " ");
  return normalized.length > 0 && normalized.length <= 80 ? normalized : null;
}

export function validatePassword(password) {
  return typeof password === "string" && password.length >= 8 && password.length <= 128;
}

export function validateTransaction(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Tranzaksiya ma'lumotlarini tekshiring." };
  }

  const { type, amount, category, date, note = "" } = body;
  const safeCategory = typeof category === "string" ? category.trim() : "";
  const safeNote = typeof note === "string" ? note.trim() : null;

  if (
    (type !== "income" && type !== "expense") ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    safeCategory.length < 1 ||
    safeCategory.length > 40 ||
    !CATEGORIES[type]?.has(safeCategory) ||
    !isValidDateString(date) ||
    safeNote === null ||
    safeNote.length > 70
  ) {
    return { error: "Tranzaksiya maydonlarini tekshiring." };
  }

  return {
    value: {
      type,
      amount,
      category: safeCategory,
      date,
      note: safeNote,
    },
  };
}

export function isValidDateString(value) {
  if (typeof value !== "string" || !ISO_DATE_PATTERN.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < 100) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
