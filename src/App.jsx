import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const UNDO_WINDOW_SECONDS = 10;
const UNDO_WINDOW_MS = UNDO_WINDOW_SECONDS * 1000;
const EXPENSE_CATEGORIES = [
  "Oziq-ovqat",
  "Transport",
  "Uy-joy",
  "Sog'liq",
  "Ta'lim",
  "Ko'ngilochar",
  "Boshqa",
];
const INCOME_CATEGORIES = [
  "Maosh",
  "Freelance",
  "Investitsiya",
  "Sovg'a",
  "Boshqa",
];

const iconPaths = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /></>,
  receipt: <><path d="M5 3.5h14v17l-3.5-2-3.5 2-3.5-2L5 20.5z" /><path d="M8.5 8h7M8.5 12h7M8.5 16h3" /></>,
  chart: <><path d="M4 19V5M4 19h17" /><path d="m7 15 4-4 3 2 5-6" /><path d="M16 7h3v3" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  arrowUp: <><path d="M12 19V5M6 11l6-6 6 6" /></>,
  arrowDown: <><path d="M12 5v14M6 13l6 6 6-6" /></>,
  wallet: <><rect x="3" y="5" width="18" height="15" rx="3" /><path d="M3 9h18M16 14h2" /><path d="M6 5V4a2 2 0 0 1 2-2h10" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
  close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  trash: <><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3" /></>,
  empty: <><path d="M4 8.5 12 4l8 4.5-8 4.5z" /><path d="M4 8.5V17l8 4 8-4V8.5M12 13v8" /><path d="m8 6.2 8 4.6" /></>,
};

function Icon({ name, size = 20, className = "" }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconPaths[name]}
    </svg>
  );
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isValidDateString(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function isValidMonth(value) {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return false;
  return Number(value.slice(0, 4)) >= 100;
}

function formatMoney(amount) {
  return `${new Intl.NumberFormat("uz-UZ", {
    maximumFractionDigits: 0,
  }).format(amount)} so'm`;
}

function formatDate(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Intl.DateTimeFormat("uz-UZ", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function monthTitle(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("uz-UZ", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, monthNumber - 1, 1));
}

function getMonth(date) {
  return date.slice(0, 7);
}

class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function apiRequest(path, { body, headers: requestHeaders, ...options } = {}) {
  const headers = new Headers(requestHeaders);
  headers.set("Accept", "application/json");
  if (body !== undefined) headers.set("Content-Type", "application/json");

  let response;
  try {
    response = await fetch(path, {
      ...options,
      credentials: "same-origin",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Server bilan aloqa o'rnatilmadi. Backend ishga tushganini tekshiring.");
  }

  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      payload?.error || "So'rovni bajarib bo'lmadi. Qayta urinib ko'ring.",
      response.status,
    );
  }
  return payload;
}

function AppLoading({ message }) {
  return (
    <main className="app-status" role="status" aria-live="polite">
      <span className="brand-mark"><Icon name="wallet" size={22} /></span>
      <strong>Hisobchi</strong>
      <span>{message}</span>
    </main>
  );
}

function AuthScreen({ serverError, onRetry, onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isRegistering = mode === "register";

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      const result = await apiRequest(`/api/auth/${mode}`, {
        method: "POST",
        body: { displayName, email, password },
      });
      onAuthenticated(result.user);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <span className="brand-mark"><Icon name="wallet" size={22} /></span>
          <span className="brand-copy">hisob<span>chi</span><small>Shaxsiy moliya</small></span>
        </div>
        <span className="eyebrow">{isRegistering ? "YANGI HISOB" : "XUSH KELIBSIZ"}</span>
        <h1 id="auth-title">{isRegistering ? "Hisob yarating" : "Hisobingizga kiring"}</h1>
        <p className="auth-description">
          Tranzaksiyalaringiz hisobingizda saqlanadi va faqat sizga ko'rinadi.
        </p>

        {serverError && (
          <div className="auth-error" role="alert">
            <span>{serverError}</span>
            <button type="button" onClick={onRetry}>Qayta tekshirish</button>
          </div>
        )}
        {error && <div className="auth-error" role="alert">{error}</div>}

        <form className="auth-form" autoComplete="on" onSubmit={handleSubmit}>
          {isRegistering && (
            <label className="field-label">
              Ismingiz
              <input
                name="displayName"
                type="text"
                autoComplete="name"
                maxLength={80}
                required
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
              />
            </label>
          )}
          <label className="field-label">
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="field-label">
            Parol
            <input
              name="password"
              type="password"
              autoComplete={isRegistering ? "new-password" : "current-password"}
              minLength={8}
              maxLength={128}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            {isRegistering && <span className="auth-hint">Kamida 8 ta belgi kiriting.</span>}
          </label>
          <button className="button button-primary auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Tekshirilmoqda…" : isRegistering ? "Hisob yaratish" : "Kirish"}
          </button>
        </form>

        <p className="auth-switch">
          {isRegistering ? "Hisobingiz bormi?" : "Yangi foydalanuvchimisiz?"}
          <button
            type="button"
            onClick={() => {
              setMode(isRegistering ? "login" : "register");
              setError("");
            }}
          >
            {isRegistering ? "Kirish" : "Hisob yaratish"}
          </button>
        </p>
        <p className="auth-privacy">Ma'lumotlaringiz shaxsiy hisobingizdagi SQLite bazasida saqlanadi.</p>
      </section>
    </main>
  );
}

function SummaryCard({ title, amount, displayValue, icon, tone, helper }) {
  return (
    <article className="summary-card">
      <div className="summary-top">
        <span className={`summary-icon ${tone}`}>
          <Icon name={icon} size={19} />
        </span>
        <span className="summary-label">{title}</span>
      </div>
      <p className="summary-amount">{displayValue ?? formatMoney(amount)}</p>
      <span className="summary-helper">{helper}</span>
    </article>
  );
}

function MonthlyFlowChart({ transactions, month }) {
  const weeks = useMemo(() => {
    const [year, monthNumber] = month.split("-").map(Number);
    const dayCount = new Date(year, monthNumber, 0).getDate();
    const buckets = Array.from({ length: Math.ceil(dayCount / 7) }, (_, index) => ({
      label: `${index * 7 + 1}–${Math.min(index * 7 + 7, dayCount)}`,
      income: 0,
      expense: 0,
    }));

    transactions.forEach((transaction) => {
      const day = Number(transaction.date.slice(8, 10));
      const bucket = buckets[Math.floor((day - 1) / 7)];
      if (bucket) bucket[transaction.type] += Number(transaction.amount);
    });
    return buckets;
  }, [month, transactions]);

  const maxValue = Math.max(...weeks.flatMap((week) => [week.income, week.expense]), 1);
  const chartHeight = 156;
  const accessibleSummary = weeks
    .map(
      (week) =>
        `${week.label}-kunlar: daromad ${formatMoney(week.income)}, xarajat ${formatMoney(week.expense)}`,
    )
    .join(". ");

  if (!transactions.length) {
    return (
      <div className="chart-empty flow-empty" role="status">
        <span className="empty-icon small"><Icon name="chart" size={22} /></span>
        <p>Bu oy uchun pul oqimi hali yo'q</p>
        <span>Daromad yoki xarajat kiritsangiz, haftalik taqqoslash shu yerda ko'rinadi.</span>
      </div>
    );
  }

  return (
    <div
      className="flow-chart"
      role="img"
      aria-label={`Haftalar bo'yicha daromad va xarajatlar diagrammasi. ${accessibleSummary}`}
    >
      <div className="chart-legend">
        <span><i className="legend-dot income-dot" /> Daromad</span>
        <span><i className="legend-dot expense-dot" /> Xarajat</span>
      </div>
      <div className="chart-plot">
        <div className="chart-guides" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="chart-columns">
          {weeks.map((week) => (
            <div className="chart-column" key={week.label}>
              <div className="bar-pair">
                <span
                  className="chart-bar income-bar"
                  style={{ height: `${Math.max((week.income / maxValue) * chartHeight, week.income ? 5 : 0)}px` }}
                  title={`Daromad: ${formatMoney(week.income)}`}
                />
                <span
                  className="chart-bar expense-bar"
                  style={{ height: `${Math.max((week.expense / maxValue) * chartHeight, week.expense ? 5 : 0)}px` }}
                  title={`Xarajat: ${formatMoney(week.expense)}`}
                />
              </div>
              <span className="chart-x-label">{week.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="chart-footnote">Hafta kunlari</div>
    </div>
  );
}

function CategoryChart({ transactions, totalExpenses }) {
  const categories = useMemo(() => {
    const totals = new Map();
    transactions
      .filter((transaction) => transaction.type === "expense")
      .forEach((transaction) => {
        totals.set(
          transaction.category,
          (totals.get(transaction.category) || 0) + Number(transaction.amount),
        );
      });
    return [...totals.entries()]
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [transactions]);

  if (!categories.length) {
    return (
      <div className="chart-empty" role="status">
        <span className="empty-icon small"><Icon name="chart" size={22} /></span>
        <p>Bu oyda hali xarajat yo'q</p>
        <span>Xarajat qo'shsangiz, taqsimot shu yerda ko'rinadi.</span>
      </div>
    );
  }

  return (
    <div className="category-chart">
      {categories.map((category, index) => {
        const share = totalExpenses ? (category.amount / totalExpenses) * 100 : 0;
        const percentLabel = share > 0 && share < 1 ? "<1%" : `${Math.round(share)}%`;
        return (
          <div className="category-row" key={category.name}>
            <div className="category-heading">
              <span className="category-name">
                <i className={`category-dot category-color-${index}`} />
                {category.name}
              </span>
              <span className="category-percent">{percentLabel}</span>
            </div>
            <div className="category-track">
              <span
                className={`category-fill category-color-${index}`}
                style={{ width: `${share}%` }}
              />
            </div>
            <span className="category-amount">{formatMoney(category.amount)}</span>
          </div>
        );
      })}
    </div>
  );
}

function TransactionRow({ transaction, onDelete, deleteButtonRef, isDeleting }) {
  const isIncome = transaction.type === "income";
  return (
    <div className="transaction-row">
      <span className={`transaction-icon ${isIncome ? "transaction-income" : "transaction-expense"}`}>
        <Icon name={isIncome ? "arrowDown" : "arrowUp"} size={18} />
      </span>
      <div className="transaction-info">
        <strong>{transaction.category}</strong>
        <span>{transaction.note || (isIncome ? "Daromad" : "Xarajat")} · {formatDate(transaction.date)}</span>
      </div>
      <strong className={`transaction-amount ${isIncome ? "positive" : ""}`}>
        {isIncome ? "+" : "−"}{formatMoney(Number(transaction.amount))}
      </strong>
      <button
        ref={deleteButtonRef}
        className="delete-button"
        type="button"
        onClick={() => onDelete(transaction.id)}
        disabled={isDeleting}
        aria-label={`${transaction.category} tranzaksiyasini o'chirish`}
        title="O'chirish"
      >
        <Icon name="trash" size={17} />
      </button>
    </div>
  );
}

function TransactionModal({ onClose, onAdd, returnFocusRef }) {
  const [type, setType] = useState("expense");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(localDateString());
  const [note, setNote] = useState("");
  const [amountError, setAmountError] = useState("");
  const [categoryError, setCategoryError] = useState("");
  const [dateError, setDateError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const dialogRef = useRef(null);
  const amountInputRef = useRef(null);
  const categoryInputRef = useRef(null);
  const dateInputRef = useRef(null);
  const categories = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  useEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    const focusableSelector = [
      "a[href]",
      "button:not([disabled])",
      "input:not([disabled])",
      "select:not([disabled])",
      "textarea:not([disabled])",
      "[tabindex]:not([tabindex='-1'])",
    ].join(",");

    if (window.matchMedia("(min-width: 581px)").matches) {
      amountInputRef.current?.focus();
    } else {
      dialog?.focus();
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;

      const focusable = [...dialog.querySelectorAll(focusableSelector)].filter(
        (element) => element.getClientRects().length > 0,
      );
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === dialog ||
          !dialog.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          document.activeElement === dialog ||
          !dialog.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus instanceof HTMLElement && document.contains(previousFocus)) {
        previousFocus.focus();
      } else {
        returnFocusRef.current?.focus();
      }
    };
  }, [onClose, returnFocusRef]);

  function handleTypeChange(nextType) {
    setType(nextType);
    setCategory("");
    setCategoryError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitError("");
    const amountValue = Number(amount);
    if (!Number.isSafeInteger(amountValue) || amountValue <= 0) {
      setAmountError("Summani 0 dan katta butun so'mda kiriting.");
      amountInputRef.current?.focus();
      return;
    }
    if (!categories.includes(category)) {
      setCategoryError("Ro'yxatdan kategoriyani tanlang.");
      categoryInputRef.current?.focus();
      return;
    }
    if (!isValidDateString(date)) {
      setDateError("To'g'ri sanani tanlang.");
      dateInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      await onAdd({ type, category, amount: amountValue, date, note: note.trim() });
    } catch (error) {
      setSubmitError(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section
        className="transaction-modal"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex="-1"
      >
        <div className="modal-heading">
          <div>
            <span className="eyebrow">YANGI YOZUV</span>
            <h2 id="modal-title">Tranzaksiya qo'shish</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Yopish">
            <Icon name="close" />
          </button>
        </div>
        <div className="type-switch" role="group" aria-label="Tranzaksiya turi">
          <button
            type="button"
            className={type === "expense" ? "selected expense-selected" : ""}
            onClick={() => handleTypeChange("expense")}
          >
            <Icon name="arrowUp" size={17} /> Xarajat
          </button>
          <button
            type="button"
            className={type === "income" ? "selected income-selected" : ""}
            onClick={() => handleTypeChange("income")}
          >
            <Icon name="arrowDown" size={17} /> Daromad
          </button>
        </div>
        <form className="transaction-form" autoComplete="off" noValidate onSubmit={handleSubmit}>
          <label className="field-label">
            Summa
            <span className="amount-input-wrap">
              <input
                ref={amountInputRef}
                name="amount"
                autoComplete="off"
                required
                min="1"
                max={Number.MAX_SAFE_INTEGER}
                step="1"
                type="number"
                inputMode="numeric"
                placeholder="Masalan, 250 000…"
                aria-invalid={amountError ? "true" : undefined}
                aria-describedby={amountError ? "amount-error" : undefined}
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                  setAmountError("");
                }}
              />
              <span>so'm</span>
            </span>
            {amountError && <span className="form-error" id="amount-error" role="alert">{amountError}</span>}
          </label>
          <div className="form-grid">
            <label className="field-label">
              Kategoriya
              <select
                ref={categoryInputRef}
                name="category"
                autoComplete="off"
                required
                aria-invalid={categoryError ? "true" : undefined}
                aria-describedby={categoryError ? "category-error" : undefined}
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value);
                  setCategoryError("");
                }}
              >
                <option value="" disabled>Kategoriyani tanlang</option>
                {categories.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              {categoryError && <span className="form-error" id="category-error" role="alert">{categoryError}</span>}
            </label>
            <label className="field-label">
              Sana
              <input
                ref={dateInputRef}
                name="date"
                autoComplete="off"
                required
                type="date"
                aria-invalid={dateError ? "true" : undefined}
                aria-describedby={dateError ? "date-error" : undefined}
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  setDateError("");
                }}
              />
              {dateError && <span className="form-error" id="date-error" role="alert">{dateError}</span>}
            </label>
          </div>
          <label className="field-label">
            Izoh <span className="optional-label">ixtiyoriy</span>
            <input
              name="note"
              autoComplete="off"
              maxLength={70}
              type="text"
              placeholder="Masalan, haftalik bozor…"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          {submitError && <div className="form-error" role="alert">{submitError}</div>}
          <div className="modal-actions">
            <button className="button button-quiet" type="button" onClick={onClose}>Bekor qilish</button>
            <button className="button button-primary" type="submit" disabled={isSubmitting}>
              <Icon name="plus" size={18} /> {isSubmitting ? "Saqlanmoqda…" : "Saqlash"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function App() {
  const [transactions, setTransactions] = useState([]);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [authAttempt, setAuthAttempt] = useState(0);
  const [transactionsLoading, setTransactionsLoading] = useState(true);
  const [transactionsUnavailable, setTransactionsUnavailable] = useState(false);
  const [transactionError, setTransactionError] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [deletingIds, setDeletingIds] = useState(() => new Set());
  const [restoringIds, setRestoringIds] = useState(() => new Set());
  const [selectedMonth, setSelectedMonth] = useState(getMonth(localDateString()));
  const [activeSection, setActiveSection] = useState(() => {
    const hash = window.location.hash;
    return ["#overview", "#transactions", "#reports"].includes(hash) ? hash : "#overview";
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [undoItems, setUndoItems] = useState([]);
  const addButtonRef = useRef(null);
  const transactionDeleteRefs = useRef(new Map());
  const undoButtonRefs = useRef(new Map());
  const activeUserIdRef = useRef(null);
  const pendingUndoFocusIdRef = useRef(null);
  const pendingRestoredFocusIdRef = useRef(null);
  const undoTimersRef = useRef(new Map());

  const closeModal = useCallback(() => setIsModalOpen(false), []);
  const openModal = useCallback(() => setIsModalOpen(true), []);
  const loadTransactions = useCallback(async () => {
    const expectedUserId = user?.id;
    if (!expectedUserId) return;

    setTransactionsLoading(true);
    setTransactionError("");
    try {
      const result = await apiRequest("/api/transactions");
      if (activeUserIdRef.current !== expectedUserId) return;
      if (!Array.isArray(result?.transactions)) throw new ApiError("Serverdan yozuvlar ro'yxati kelmadi.");
      setTransactions(result.transactions);
      setTransactionsUnavailable(false);
    } catch (error) {
      if (activeUserIdRef.current !== expectedUserId) return;
      setTransactions([]);
      if (error.status === 401) {
        setTransactionsUnavailable(false);
        setAuthError(error.message);
        activeUserIdRef.current = null;
        setUser(null);
      } else {
        setTransactionsUnavailable(true);
        setTransactionError(error.message);
      }
    } finally {
      if (activeUserIdRef.current === expectedUserId) setTransactionsLoading(false);
    }
  }, [user?.id]);

  function handleAuthenticated(nextUser) {
    setAuthError("");
    setTransactionError("");
    setTransactions([]);
    setTransactionsLoading(true);
    setTransactionsUnavailable(false);
    activeUserIdRef.current = nextUser.id;
    setUser(nextUser);
  }

  async function handleLogout() {
    const expectedUserId = user?.id;
    if (!expectedUserId) return;
    setIsLoggingOut(true);
    setTransactionError("");
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
      setTransactions([]);
      setUndoItems([]);
      activeUserIdRef.current = null;
      setUser(null);
    } catch (error) {
      if (activeUserIdRef.current !== expectedUserId) return;
      setTransactionError(error.message);
    } finally {
      setIsLoggingOut(false);
    }
  }

  useEffect(() => {
    const timers = undoTimersRef.current;
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  useEffect(() => {
    let active = true;
    setAuthLoading(true);
    setAuthError("");
    apiRequest("/api/auth/me")
      .then((result) => {
      if (active) {
        activeUserIdRef.current = result.user.id;
        setUser(result.user);
      }
      })
      .catch((error) => {
        if (!active) return;
        if (error.status === 401) {
          activeUserIdRef.current = null;
          setUser(null);
          setAuthError("");
        } else {
          activeUserIdRef.current = null;
          setUser(null);
          setAuthError(error.message);
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authAttempt]);

  useEffect(() => {
    if (!user) {
      setTransactions([]);
      setTransactionsLoading(false);
      return;
    }

    loadTransactions();
  }, [user, loadTransactions]);

  useEffect(() => {
    function updateActiveSection() {
      const hash = window.location.hash;
      setActiveSection(["#overview", "#transactions", "#reports"].includes(hash) ? hash : "#overview");
    }

    window.addEventListener("hashchange", updateActiveSection);
    return () => window.removeEventListener("hashchange", updateActiveSection);
  }, []);

  useEffect(() => {
    if (!user) {
      setUndoItems([]);
      undoTimersRef.current.forEach((timer) => window.clearTimeout(timer));
      undoTimersRef.current.clear();
    }
  }, [user]);

  useEffect(() => {
    const id = pendingUndoFocusIdRef.current;
    if (!id) return;
    pendingUndoFocusIdRef.current = null;
    undoButtonRefs.current.get(id)?.focus();
  }, [undoItems]);

  useEffect(() => {
    const id = pendingRestoredFocusIdRef.current;
    if (!id) return;
    pendingRestoredFocusIdRef.current = null;
    transactionDeleteRefs.current.get(id)?.focus();
  }, [transactions]);

  const monthTransactions = useMemo(
    () => transactions.filter((transaction) => getMonth(transaction.date) === selectedMonth),
    [transactions, selectedMonth],
  );

  const totals = useMemo(() => {
    return monthTransactions.reduce(
      (result, transaction) => {
        result[transaction.type] += Number(transaction.amount);
        return result;
      },
      { income: 0, expense: 0 },
    );
  }, [monthTransactions]);

  const recentTransactions = useMemo(
    () => [...monthTransactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5),
    [monthTransactions],
  );

  const savingsRate = totals.income
    ? Math.max(Math.round(((totals.income - totals.expense) / totals.income) * 100), 0)
    : 0;

  async function addTransaction(transaction) {
    const expectedUserId = user.id;
    setTransactionError("");
    try {
      const result = await apiRequest("/api/transactions", {
        method: "POST",
        body: transaction,
      });
      if (activeUserIdRef.current !== expectedUserId) return;
      setTransactions((current) => [result.transaction, ...current]);
      setIsModalOpen(false);
    } catch (error) {
      if (activeUserIdRef.current !== expectedUserId) return;
      setTransactionError(error.message);
      throw error;
    }
  }

  async function deleteTransaction(id) {
    const expectedUserId = user.id;
    const transaction = transactions.find((item) => item.id === id);
    if (!transaction || deletingIds.has(id)) return;

    setDeletingIds((current) => new Set(current).add(id));
    setTransactionError("");
    try {
      await apiRequest(`/api/transactions/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (activeUserIdRef.current !== expectedUserId) return;
      pendingUndoFocusIdRef.current = id;
      setTransactions((current) => current.filter((item) => item.id !== id));
      setUndoItems((current) => [...current, transaction]);
      window.clearTimeout(undoTimersRef.current.get(id));
      const timer = window.setTimeout(() => {
        const undoButton = undoButtonRefs.current.get(id);
        if (undoButton?.closest(".undo-toast")?.contains(document.activeElement)) {
          addButtonRef.current?.focus();
        }
        setUndoItems((current) => current.filter((item) => item.id !== id));
        undoTimersRef.current.delete(id);
      }, UNDO_WINDOW_MS);
      undoTimersRef.current.set(id, timer);
    } catch (error) {
      if (activeUserIdRef.current !== expectedUserId) return;
      setTransactionError(error.message);
    } finally {
      setDeletingIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  }

  async function undoDelete(id) {
    const expectedUserId = user.id;
    const transaction = undoItems.find((item) => item.id === id);
    if (!transaction || restoringIds.has(id)) return;

    setRestoringIds((current) => new Set(current).add(id));
    setTransactionError("");
    try {
      const result = await apiRequest(`/api/transactions/${encodeURIComponent(id)}/restore`, {
        method: "POST",
      });
      if (activeUserIdRef.current !== expectedUserId) return;
      pendingRestoredFocusIdRef.current = id;
      window.clearTimeout(undoTimersRef.current.get(id));
      undoTimersRef.current.delete(id);
      setUndoItems((current) => current.filter((item) => item.id !== id));
      setTransactions((current) => [result.transaction, ...current]);
    } catch (error) {
      if (activeUserIdRef.current !== expectedUserId) return;
      setTransactionError(error.message);
    } finally {
      setRestoringIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  }

  if (authLoading) return <AppLoading message="Hisob tekshirilmoqda…" />;
  if (!user) {
    return (
      <AuthScreen
        serverError={authError}
        onRetry={() => setAuthAttempt((attempt) => attempt + 1)}
        onAuthenticated={handleAuthenticated}
      />
    );
  }
  if (transactionsLoading && transactions.length === 0) {
    return <AppLoading message="Hisobdagi yozuvlar yuklanmoqda…" />;
  }
  if (transactionsUnavailable && transactions.length === 0) {
    return (
      <main className="app-status" role="alert">
        <span className="brand-mark"><Icon name="wallet" size={22} /></span>
        <strong>Hisobdagi yozuvlar yuklanmadi</strong>
        <span>{transactionError}</span>
        <button className="button button-primary" type="button" onClick={loadTransactions}>Qayta yuklash</button>
        <button className="button button-quiet" type="button" onClick={handleLogout}>Hisobdan chiqish</button>
      </main>
    );
  }

  const profileName = user.displayName?.trim() || user.email.split("@")[0];

  return (
    <div className="app-shell">
      <a className="skip-link" href="#overview">Asosiy kontentga o'tish</a>
      <aside className="sidebar">
        <a className="brand" href="#overview" aria-label="Xarajatlar nazorati bosh sahifa">
          <span className="brand-mark"><Icon name="wallet" size={22} /></span>
          <span className="brand-copy">hisob<span>chi</span><small>Shaxsiy moliya</small></span>
        </a>
        <span className="sidebar-caption">MENYU</span>
        <nav className="sidebar-nav" aria-label="Asosiy menyu">
          <a className={`nav-link ${activeSection === "#overview" ? "active" : ""}`} href="#overview" aria-current={activeSection === "#overview" ? "location" : undefined}><Icon name="grid" /> Dashboard</a>
          <a className={`nav-link ${activeSection === "#transactions" ? "active" : ""}`} href="#transactions" aria-current={activeSection === "#transactions" ? "location" : undefined}><Icon name="receipt" /> Tranzaksiyalar</a>
          <a className={`nav-link ${activeSection === "#reports" ? "active" : ""}`} href="#reports" aria-current={activeSection === "#reports" ? "location" : undefined}><Icon name="chart" /> Oylik hisobot</a>
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-card">
            <span className="privacy-icon"><Icon name="wallet" size={18} /></span>
            <strong>Hisobingiz himoyalangan</strong>
            <p>Yozuvlar hisobingizga tegishli SQLite bazasida saqlanadi.</p>
          </div>
          <span className="sidebar-version">Hisobchi · 1.0</span>
        </div>
      </aside>

      <main className="main-content" id="overview" tabIndex="-1">
        <header className="topbar">
          <div className="breadcrumb">Bosh sahifa <span>/</span> Dashboard</div>
          <div className="topbar-right">
            <span className="today-date"><Icon name="calendar" size={16} /> {formatDate(localDateString())}</span>
            <div className="user-controls">
              <span className="user-name">{profileName}</span>
              <span className="user-email">{user.email}</span>
              <span className="user-avatar" aria-label={profileName}>
                {profileName.slice(0, 1).toUpperCase()}
              </span>
              <button
                className="logout-button"
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
              >
                {isLoggingOut ? "Chiqilmoqda…" : "Chiqish"}
              </button>
            </div>
          </div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div>
              <span className="eyebrow">MOLIYANGIZNI BOSHQARING</span>
              <h1>Dashboard</h1>
              <p className="welcome-subtitle">
                Xush kelibsiz, <strong>{profileName}</strong>. Daromad va xarajatlaringiz — barchasi bir joyda.
              </p>
            </div>
            <button
              ref={addButtonRef}
              className="button button-primary add-button"
              type="button"
              onClick={openModal}
            >
              <Icon name="plus" size={19} /> Tranzaksiya qo'shish
            </button>
          </section>

          {transactionError && <div className="storage-warning" role="alert">{transactionError}</div>}

          <section className="month-banner" aria-label="Tanlangan oy">
            <div className="month-banner-copy">
              <span className="month-banner-icon"><Icon name="calendar" size={20} /></span>
              <div><span>Tanlangan davr</span><strong>{monthTitle(selectedMonth)}</strong></div>
            </div>
            <label className="month-picker">
              <span className="sr-only">Hisobot oyini tanlang</span>
              <input
                name="report-month"
                autoComplete="off"
                type="month"
                value={selectedMonth}
                onChange={(event) => {
                  if (isValidMonth(event.target.value)) setSelectedMonth(event.target.value);
                }}
              />
            </label>
          </section>

          <section className="summary-grid" aria-label="Oylik moliyaviy ko'rsatkichlar">
            <SummaryCard
              title="Jami daromad"
              amount={totals.income}
              icon="arrowDown"
              tone="tone-green"
              helper="Tanlangan oyda tushgan mablag'"
            />
            <SummaryCard
              title="Jami xarajat"
              amount={totals.expense}
              icon="arrowUp"
              tone="tone-red"
              helper="Tanlangan oyda sarflangan"
            />
            <SummaryCard
              title="Joriy balans"
              amount={totals.income - totals.expense}
              icon="wallet"
              tone="tone-blue"
              helper="Daromad − xarajat"
            />
            <SummaryCard
              title="Jamg'arish"
              amount={savingsRate}
              displayValue={`${savingsRate}%`}
              icon="chart"
              tone="tone-violet"
              helper="Daromadning saqlangan qismi"
            />
          </section>

          <section className="report-grid" id="reports" aria-label="Oylik diagrammalar">
            <article className="panel flow-panel">
              <div className="panel-heading">
                <div><h2>Oylik pul oqimi</h2><p>Haftalar bo'yicha daromad va xarajat</p></div>
                <span className="panel-period">{monthTitle(selectedMonth)}</span>
              </div>
              <MonthlyFlowChart transactions={monthTransactions} month={selectedMonth} />
            </article>
            <article className="panel category-panel">
              <div className="panel-heading">
                <div><h2>Xarajatlar taqsimoti</h2><p>Kategoriyalar bo'yicha</p></div>
              </div>
              <CategoryChart transactions={monthTransactions} totalExpenses={totals.expense} />
            </article>
          </section>

          <section className="panel transactions-panel" id="transactions">
            <div className="panel-heading transactions-heading">
              <div><h2>So'nggi tranzaksiyalar</h2><p>{monthTitle(selectedMonth)} · {monthTransactions.length} ta yozuv</p></div>
              {monthTransactions.length > 5 && (
                <span className="more-count">Yana {monthTransactions.length - 5} ta</span>
              )}
            </div>
            {recentTransactions.length ? (
              <div className="transaction-list">
                {recentTransactions.map((transaction) => (
                  <TransactionRow
                    key={transaction.id}
                    transaction={transaction}
                    onDelete={deleteTransaction}
                    isDeleting={deletingIds.has(transaction.id)}
                    deleteButtonRef={(element) => {
                      if (element) transactionDeleteRefs.current.set(transaction.id, element);
                      else transactionDeleteRefs.current.delete(transaction.id);
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <span className="empty-icon"><Icon name="empty" size={30} /></span>
                <strong>Bu oycha yozuvlar yo'q</strong>
                <p>Birinchi daromad yoki xarajatingizni kiriting — hisobingiz shu yerdan boshlanadi.</p>
                <button className="button button-quiet" type="button" onClick={openModal}>
                  <Icon name="plus" size={17} /> Birinchi tranzaksiyani qo'shish
                </button>
              </div>
            )}
          </section>
          <footer className="page-footer">Hisobchi <span>·</span> Shaxsiy moliyangizni sodda boshqaring</footer>
        </div>
      </main>

      {undoItems.length > 0 && (
        <div className="undo-toast-container" aria-live="polite" aria-label="O'chirilgan yozuvlar">
          {undoItems.map((transaction) => (
            <div className="undo-toast" key={transaction.id}>
              <span>{transaction.category} o'chirildi. {UNDO_WINDOW_SECONDS} soniya ichida qaytarishingiz mumkin.</span>
              <button
                ref={(element) => {
                  if (element) undoButtonRefs.current.set(transaction.id, element);
                  else undoButtonRefs.current.delete(transaction.id);
                }}
                type="button"
                disabled={restoringIds.has(transaction.id)}
                aria-label={`${transaction.category} yozuvini qaytarish`}
                onClick={() => undoDelete(transaction.id)}
              >
                {restoringIds.has(transaction.id) ? "Qaytarilmoqda…" : "Qaytarish"}
              </button>
            </div>
          ))}
        </div>
      )}
      {isModalOpen && (
        <TransactionModal
          onClose={closeModal}
          onAdd={addTransaction}
          returnFocusRef={addButtonRef}
        />
      )}
    </div>
  );
}
