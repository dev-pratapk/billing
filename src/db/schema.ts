import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  type AnyPgColumn,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ */
/* Better Auth tables (names and columns follow Better Auth defaults)  */
/* ------------------------------------------------------------------ */

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    /** "owner" or "staff" (ADR 0013). New logins are staff; the seed script makes the owner. */
    role: text("role").notNull().default("staff"),
    /** A login that is turned off cannot sign in. */
    active: boolean("active").notNull().default(true),
  },
  (t) => [check("user_role", sql`${t.role} in ('owner','staff')`)],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* App tables (PLAN.md section 4)                                      */
/* ------------------------------------------------------------------ */

const money = (name: string) => numeric(name, { precision: 10, scale: 2 });

export const settings = pgTable(
  "settings",
  {
    id: integer("id").primaryKey().default(1),
    shopName: text("shop_name"),
    address: text("address"),
    phone1: text("phone1"),
    phone2: text("phone2"),
    logoKey: text("logo_key"),
    billPrefix: text("bill_prefix").notNull().default("VGR"),
    /** Last used bill number. Incremented inside create_invoice so numbers have no gaps. */
    lastInvoiceSeq: integer("last_invoice_seq").notNull().default(0),
    billFooter: text("bill_footer"),
    /** A short line under the shop name on the bill, e.g. "Womens wear · Sarees · Silks". */
    billTagline: text("bill_tagline"),
    whatsappTemplate: text("whatsapp_template"),
    lowStockDefault: integer("low_stock_default").notNull().default(3),
    /** Days after the bill that items can still be returned. Null = no limit. */
    returnWindowDays: integer("return_window_days").default(15),
    /** Who may record a refund: "owner" or "anyone" (staff roles come in Phase 6). */
    refundPermission: text("refund_permission").notNull().default("owner"),
    gstEnabled: boolean("gst_enabled").notNull().default(false),
    gstin: text("gstin"),
    /** When the owner last downloaded the full backup (for the Dashboard reminder). */
    lastBackupAt: timestamp("last_backup_at", { withTimezone: true }),
  },
  (t) => [check("settings_single_row", sql`${t.id} = 1`)],
);

export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
});

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    description: text("description"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** R2 key of the product photo (Phase 8). */
    imageKey: text("image_key"),
  },
  (t) => [index("products_category_idx").on(t.categoryId)],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    size: text("size"),
    color: text("color"),
    sku: text("sku").notNull().unique(),
    barcode: text("barcode").notNull().unique(),
    mrp: money("mrp"),
    sellingPrice: money("selling_price").notNull(),
    costPrice: money("cost_price"),
    stockQty: integer("stock_qty").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold"),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [index("variants_product_idx").on(t.productId)],
);

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name"),
    phone: text("phone").notNull().unique(),
    address: text("address"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("customers_phone_10_digits", sql`${t.phone} ~ '^[0-9]{10}$'`)],
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceNo: text("invoice_no").notNull().unique(),
    invoiceDate: timestamp("invoice_date", { withTimezone: true }).notNull().defaultNow(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    subtotal: money("subtotal").notNull(),
    billDiscountType: text("bill_discount_type"),
    billDiscountValue: money("bill_discount_value").notNull().default("0"),
    billDiscountAmount: money("bill_discount_amount").notNull().default("0"),
    roundOff: money("round_off").notNull().default("0"),
    grandTotal: money("grand_total").notNull(),
    paymentMode: text("payment_mode").notNull(),
    status: text("status").notNull().default("paid"),
    pdfKey: text("pdf_key"),
    shareToken: text("share_token").unique(),
    whatsappSentAt: timestamp("whatsapp_sent_at", { withTimezone: true }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    /** Offline bills (ADR 0007): the laptop's own id for the bill, so a retried sync never saves it twice. */
    clientId: uuid("client_id").unique(),
    /** Which laptop made it offline. Null for bills saved online. */
    offlineDeviceId: uuid("offline_device_id").references((): AnyPgColumn => offlineDevices.id, { onDelete: "set null" }),
    /** Saved from offline with totals or prices that need a look; the owner marks it checked. */
    needsReview: boolean("needs_review").notNull().default(false),
    reviewNote: text("review_note"),
  },
  (t) => [
    check(
      "invoices_bill_discount_type",
      sql`${t.billDiscountType} is null or ${t.billDiscountType} in ('amount','percent')`,
    ),
    check("invoices_payment_mode", sql`${t.paymentMode} in ('cash','upi','card','mixed')`),
    check("invoices_status", sql`${t.status} in ('paid','cancelled')`),
    index("invoices_date_idx").on(t.invoiceDate),
    index("invoices_customer_idx").on(t.customerId),
  ],
);

export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    itemName: text("item_name").notNull(),
    mrp: money("mrp"),
    qty: integer("qty").notNull(),
    rate: money("rate").notNull(),
    discountType: text("discount_type"),
    discountValue: money("discount_value").notNull().default("0"),
    discountAmount: money("discount_amount").notNull().default("0"),
    lineTotal: money("line_total").notNull(),
  },
  (t) => [
    check("invoice_items_qty_positive", sql`${t.qty} > 0`),
    check(
      "invoice_items_discount_type",
      sql`${t.discountType} is null or ${t.discountType} in ('amount','percent')`,
    ),
    index("invoice_items_invoice_idx").on(t.invoiceId),
    index("invoice_items_variant_idx").on(t.variantId),
  ],
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    qtyChange: integer("qty_change").notNull(),
    refInvoiceId: uuid("ref_invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    /** Stock in from a purchase entry. */
    refPurchaseId: uuid("ref_purchase_id").references((): AnyPgColumn => purchases.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    check(
      "stock_movements_type",
      sql`${t.type} in ('stock_in','sale','sale_cancel','return','damage','adjustment')`,
    ),
    index("stock_movements_variant_idx").on(t.variantId, t.createdAt),
  ],
);

/** A return of some items from one bill. Never deleted. */
export const returns = pgTable(
  "returns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    refundAmount: numeric("refund_amount", { precision: 10, scale: 2 }).notNull(),
    refundMode: text("refund_mode").notNull(),
    note: text("note"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    /** Set for an exchange: the new bill this return's credit was used on (ADR 0012). */
    exchangeInvoiceId: uuid("exchange_invoice_id").references(() => invoices.id, { onDelete: "restrict" }),
  },
  (t) => [
    // "exchange" = the refund was not paid out but used as credit on the exchange bill
    check("returns_refund_mode", sql`${t.refundMode} in ('cash','upi','card','exchange')`),
    check("returns_refund_non_negative", sql`${t.refundAmount} >= 0`),
    index("returns_invoice_idx").on(t.invoiceId),
    index("returns_exchange_invoice_idx").on(t.exchangeInvoiceId),
  ],
);

export const returnItems = pgTable(
  "return_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    returnId: uuid("return_id")
      .notNull()
      .references(() => returns.id, { onDelete: "restrict" }),
    invoiceItemId: uuid("invoice_item_id")
      .notNull()
      .references(() => invoiceItems.id, { onDelete: "restrict" }),
    qty: integer("qty").notNull(),
    refundAmount: numeric("refund_amount", { precision: 10, scale: 2 }).notNull(),
  },
  (t) => [
    check("return_items_qty_positive", sql`${t.qty} > 0`),
    index("return_items_return_idx").on(t.returnId),
    index("return_items_invoice_item_idx").on(t.invoiceItemId),
  ],
);

/* ------------------------------------------------------------------ */
/* Offline billing on the counter laptop (ADR 0007, Phase 7)           */
/* ------------------------------------------------------------------ */

/** A laptop the owner set up for offline billing. */
export const offlineDevices = pgTable("offline_devices", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  /** Set when offline billing is turned off for it; its unused numbers are then void. */
  retiredAt: timestamp("retired_at", { withTimezone: true }),
});

/** Bill numbers reserved for one laptop: last_invoice_seq values from_seq..to_seq (inclusive). */
export const billNumberBlocks = pgTable(
  "bill_number_blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => offlineDevices.id, { onDelete: "restrict" }),
    prefix: text("prefix").notNull(),
    fromSeq: integer("from_seq").notNull(),
    toSeq: integer("to_seq").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("bill_number_blocks_range", sql`${t.fromSeq} >= 1 and ${t.toSeq} >= ${t.fromSeq}`),
    index("bill_number_blocks_device_idx").on(t.deviceId),
  ],
);

/** Reserved bill numbers that were never used (laptop turned off). Listed so every number is accounted for. */
export const voidBillNumbers = pgTable("void_bill_numbers", {
  invoiceNo: text("invoice_no").primaryKey(),
  deviceId: uuid("device_id").references(() => offlineDevices.id, { onDelete: "set null" }),
  reason: text("reason").notNull(),
  voidedAt: timestamp("voided_at", { withTimezone: true }).notNull().defaultNow(),
});


/** A supplier delivery entered from the supplier's bill (Phase 8, ADR 0016). Never deleted. */
export const purchases = pgTable(
  "purchases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplier: text("supplier").notNull(),
    billNo: text("bill_no"),
    billDate: date("bill_date").notNull(),
    total: money("total").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [index("purchases_date_idx").on(t.billDate)],
);

export const purchaseItems = pgTable(
  "purchase_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    purchaseId: uuid("purchase_id")
      .notNull()
      .references(() => purchases.id, { onDelete: "restrict" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    qty: integer("qty").notNull(),
    cost: money("cost").notNull(),
  },
  (t) => [
    check("purchase_items_qty_positive", sql`${t.qty} > 0`),
    index("purchase_items_purchase_idx").on(t.purchaseId),
  ],
);

/** Money received for a bill per payment mode: one row, or several for a split payment (ADR 0017). */
export const invoicePayments = pgTable(
  "invoice_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    mode: text("mode").notNull(),
    amount: money("amount").notNull(),
  },
  (t) => [
    check("invoice_payments_mode", sql`${t.mode} in ('cash','upi','card')`),
    check("invoice_payments_amount_positive", sql`${t.amount} > 0`),
    uniqueIndex("invoice_payments_invoice_mode_idx").on(t.invoiceId, t.mode),
  ],
);

/**
 * A program that sends bills for the shop (ADR 0018): the WhatsApp sender on the server, or the
 * printer agent (removed in ADR 0019; old rows keep kind "print"). It logs in with a long random token (only its hash is kept).
 */
export const agents = pgTable(
  "agents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    /** What the agent last reported: ready, needs_qr, logged_out, error. */
    state: text("state"),
    stateDetail: text("state_detail"),
    /** WhatsApp link code (QR text) while the agent waits to be linked. */
    qr: text("qr"),
  },
  (t) => [check("agents_kind", sql`${t.kind} in ('whatsapp','print')`)],
);

/** One automatic send or print of a bill. Picked up by the agent of the same kind. */
export const billJobs = pgTable(
  "bill_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    kind: text("kind").notNull(),
    /** Print only: a4 or thermal80. */
    printSize: text("print_size"),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    check("bill_jobs_kind", sql`${t.kind} in ('whatsapp','print')`),
    check("bill_jobs_status", sql`${t.status} in ('pending','working','done','failed')`),
    check("bill_jobs_print_size", sql`${t.printSize} is null or ${t.printSize} in ('a4','thermal80')`),
    index("bill_jobs_queue_idx").on(t.kind, t.status, t.createdAt),
    index("bill_jobs_invoice_idx").on(t.invoiceId),
  ],
);
