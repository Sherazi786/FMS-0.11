/**
 * Auto-migration utility
 * Creates tables if they don't exist
 * Used on first request to Vercel
 */
import { db } from "@/db";
import { sql } from "drizzle-orm";

let migrationPromise: Promise<boolean> | null = null;

export async function ensureDatabaseReady(): Promise<boolean> {
  // Singleton — only run once per server instance
  if (migrationPromise) return migrationPromise;

  migrationPromise = (async () => {
    try {
      // Check if users table exists
      const checkResult = await db.execute(sql`
        SELECT EXISTS (
          SELECT FROM information_schema.tables
          WHERE table_schema = 'public'
          AND table_name = 'users'
        ) as exists
      `);

      const exists = (checkResult.rows?.[0] as any)?.exists;

      if (exists) {
        return true;
      }

      console.log("🔧 Database not initialized. Creating tables...");

      // Create all tables using raw SQL (matches Drizzle schema)
      await db.execute(sql`
        -- Branches
        CREATE TABLE IF NOT EXISTS "branches" (
          "id" SERIAL PRIMARY KEY,
          "name" VARCHAR(200) NOT NULL,
          "location" VARCHAR(300),
          "code" VARCHAR(20) NOT NULL UNIQUE,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Users
        CREATE TABLE IF NOT EXISTS "users" (
          "id" SERIAL PRIMARY KEY,
          "username" VARCHAR(100) NOT NULL UNIQUE,
          "password" VARCHAR(255) NOT NULL,
          "full_name" VARCHAR(200) NOT NULL,
          "role" VARCHAR(50) NOT NULL,
          "branch_id" INTEGER REFERENCES "branches"("id"),
          "status" VARCHAR(20) DEFAULT 'active' NOT NULL,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL,
          "updated_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Mechanics
        CREATE TABLE IF NOT EXISTS "mechanics" (
          "id" SERIAL PRIMARY KEY,
          "name" VARCHAR(200) NOT NULL,
          "specialization" VARCHAR(200),
          "branch_id" INTEGER REFERENCES "branches"("id"),
          "status" VARCHAR(50) DEFAULT 'active',
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Vehicles
        CREATE TABLE IF NOT EXISTS "vehicles" (
          "id" SERIAL PRIMARY KEY,
          "registration_number" VARCHAR(50) NOT NULL UNIQUE,
          "vehicle_type" VARCHAR(100),
          "make" VARCHAR(100),
          "model" VARCHAR(100),
          "year" INTEGER,
          "branch_id" INTEGER REFERENCES "branches"("id"),
          "status" VARCHAR(50) DEFAULT 'active',
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Parts Master
        CREATE TABLE IF NOT EXISTS "parts_master" (
          "id" SERIAL PRIMARY KEY,
          "part_number" VARCHAR(100) NOT NULL UNIQUE,
          "part_name" VARCHAR(300) NOT NULL,
          "description" TEXT,
          "category" VARCHAR(100),
          "unit" VARCHAR(50) DEFAULT 'piece',
          "min_stock_level" INTEGER DEFAULT 0,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Inventory
        CREATE TABLE IF NOT EXISTS "inventory" (
          "id" SERIAL PRIMARY KEY,
          "part_id" INTEGER NOT NULL REFERENCES "parts_master"("id"),
          "branch_id" INTEGER NOT NULL REFERENCES "branches"("id"),
          "quantity" INTEGER DEFAULT 0 NOT NULL,
          "reserved_quantity" INTEGER DEFAULT 0 NOT NULL,
          "last_updated" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Job Cards
        CREATE TABLE IF NOT EXISTS "job_cards" (
          "id" SERIAL PRIMARY KEY,
          "job_card_number" VARCHAR(50) NOT NULL UNIQUE,
          "vehicle_id" INTEGER NOT NULL REFERENCES "vehicles"("id"),
          "branch_id" INTEGER NOT NULL REFERENCES "branches"("id"),
          "mechanic_id" INTEGER REFERENCES "mechanics"("id"),
          "supervisor_id" INTEGER REFERENCES "users"("id"),
          "description" TEXT NOT NULL,
          "priority" VARCHAR(20) DEFAULT 'medium' NOT NULL,
          "status" VARCHAR(20) DEFAULT 'open' NOT NULL,
          "reported_date" TIMESTAMP DEFAULT NOW() NOT NULL,
          "start_date" TIMESTAMP,
          "completed_date" TIMESTAMP,
          "remarks" TEXT,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL,
          "updated_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Parts Requisition
        CREATE TABLE IF NOT EXISTS "parts_requisition" (
          "id" SERIAL PRIMARY KEY,
          "requisition_number" VARCHAR(50) NOT NULL UNIQUE,
          "job_card_id" INTEGER NOT NULL REFERENCES "job_cards"("id"),
          "requested_by" INTEGER NOT NULL REFERENCES "users"("id"),
          "status" VARCHAR(20) DEFAULT 'pending' NOT NULL,
          "remarks" TEXT,
          "requested_date" TIMESTAMP DEFAULT NOW() NOT NULL,
          "fulfilled_date" TIMESTAMP,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Parts Requisition Items
        CREATE TABLE IF NOT EXISTS "parts_requisition_items" (
          "id" SERIAL PRIMARY KEY,
          "requisition_id" INTEGER NOT NULL REFERENCES "parts_requisition"("id"),
          "part_id" INTEGER NOT NULL REFERENCES "parts_master"("id"),
          "quantity_requested" INTEGER NOT NULL,
          "quantity_available" INTEGER DEFAULT 0,
          "quantity_issued" INTEGER DEFAULT 0,
          "issued" BOOLEAN DEFAULT FALSE,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Purchase Requisition
        CREATE TABLE IF NOT EXISTS "purchase_requisition" (
          "id" SERIAL PRIMARY KEY,
          "pr_number" VARCHAR(50) NOT NULL UNIQUE,
          "branch_id" INTEGER NOT NULL REFERENCES "branches"("id"),
          "requested_by" INTEGER NOT NULL REFERENCES "users"("id"),
          "status" VARCHAR(20) DEFAULT 'pending' NOT NULL,
          "priority" VARCHAR(20) DEFAULT 'medium' NOT NULL,
          "remarks" TEXT,
          "requested_date" TIMESTAMP DEFAULT NOW() NOT NULL,
          "approved_date" TIMESTAMP,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Purchase Requisition Items
        CREATE TABLE IF NOT EXISTS "purchase_requisition_items" (
          "id" SERIAL PRIMARY KEY,
          "pr_id" INTEGER NOT NULL REFERENCES "purchase_requisition"("id"),
          "part_id" INTEGER NOT NULL REFERENCES "parts_master"("id"),
          "quantity" INTEGER NOT NULL,
          "estimated_price" DECIMAL(12, 2),
          "vendor_id" INTEGER,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Purchase Orders
        CREATE TABLE IF NOT EXISTS "purchase_orders" (
          "id" SERIAL PRIMARY KEY,
          "po_number" VARCHAR(50) NOT NULL UNIQUE,
          "pr_id" INTEGER REFERENCES "purchase_requisition"("id"),
          "vendor_id" INTEGER NOT NULL REFERENCES "vendors"("id"),
          "branch_id" INTEGER NOT NULL REFERENCES "branches"("id"),
          "created_by" INTEGER NOT NULL REFERENCES "users"("id"),
          "status" VARCHAR(20) DEFAULT 'ordered' NOT NULL,
          "total_amount" DECIMAL(12, 2) DEFAULT '0',
          "order_date" TIMESTAMP DEFAULT NOW(),
          "expected_delivery" TIMESTAMP,
          "remarks" TEXT,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL,
          "updated_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Vendors
        CREATE TABLE IF NOT EXISTS "vendors" (
          "id" SERIAL PRIMARY KEY,
          "name" VARCHAR(300) NOT NULL,
          "contact_person" VARCHAR(200),
          "phone" VARCHAR(50),
          "email" VARCHAR(200),
          "address" TEXT,
          "rating" DECIMAL(2, 1) DEFAULT '0',
          "status" VARCHAR(50) DEFAULT 'active',
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Purchase Order Items
        CREATE TABLE IF NOT EXISTS "purchase_order_items" (
          "id" SERIAL PRIMARY KEY,
          "po_id" INTEGER NOT NULL REFERENCES "purchase_orders"("id"),
          "part_id" INTEGER NOT NULL REFERENCES "parts_master"("id"),
          "quantity" INTEGER NOT NULL,
          "unit_price" DECIMAL(12, 2) NOT NULL,
          "received_quantity" INTEGER DEFAULT 0,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- GRN
        CREATE TABLE IF NOT EXISTS "grn" (
          "id" SERIAL PRIMARY KEY,
          "grn_number" VARCHAR(50) NOT NULL UNIQUE,
          "po_id" INTEGER NOT NULL REFERENCES "purchase_orders"("id"),
          "received_by" INTEGER NOT NULL REFERENCES "users"("id"),
          "received_date" TIMESTAMP DEFAULT NOW() NOT NULL,
          "remarks" TEXT,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- GRN Items
        CREATE TABLE IF NOT EXISTS "grn_items" (
          "id" SERIAL PRIMARY KEY,
          "grn_id" INTEGER NOT NULL REFERENCES "grn"("id"),
          "po_item_id" INTEGER NOT NULL REFERENCES "purchase_order_items"("id"),
          "part_id" INTEGER NOT NULL REFERENCES "parts_master"("id"),
          "quantity_received" INTEGER NOT NULL,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Stock Transactions
        CREATE TABLE IF NOT EXISTS "stock_transactions" (
          "id" SERIAL PRIMARY KEY,
          "part_id" INTEGER NOT NULL REFERENCES "parts_master"("id"),
          "branch_id" INTEGER NOT NULL REFERENCES "branches"("id"),
          "transaction_type" VARCHAR(50) NOT NULL,
          "quantity" INTEGER NOT NULL,
          "reference_type" VARCHAR(50),
          "reference_id" INTEGER,
          "performed_by" INTEGER REFERENCES "users"("id"),
          "remarks" TEXT,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Debit Vouchers
        CREATE TABLE IF NOT EXISTS "debit_vouchers" (
          "id" SERIAL PRIMARY KEY,
          "voucher_number" VARCHAR(50) NOT NULL UNIQUE,
          "po_id" INTEGER NOT NULL REFERENCES "purchase_orders"("id"),
          "vendor_id" INTEGER NOT NULL REFERENCES "vendors"("id"),
          "amount" DECIMAL(12, 2) NOT NULL,
          "description" TEXT,
          "status" VARCHAR(50) DEFAULT 'pending' NOT NULL,
          "paid_amount" DECIMAL(12, 2) DEFAULT '0',
          "paid_date" TIMESTAMP,
          "paid_by" INTEGER REFERENCES "users"("id"),
          "payment_method" VARCHAR(50),
          "payment_reference" VARCHAR(200),
          "remarks" TEXT,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL,
          "updated_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- Custom Staff
        CREATE TABLE IF NOT EXISTS "custom_staff" (
          "id" SERIAL PRIMARY KEY,
          "name" VARCHAR(200) NOT NULL,
          "designation" VARCHAR(200) NOT NULL,
          "phone" VARCHAR(50),
          "email" VARCHAR(200),
          "branch_id" INTEGER REFERENCES "branches"("id"),
          "status" VARCHAR(50) DEFAULT 'active',
          "created_by" INTEGER REFERENCES "users"("id"),
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );

        -- OTP Codes
        CREATE TABLE IF NOT EXISTS "otp_codes" (
          "id" SERIAL PRIMARY KEY,
          "email" VARCHAR(200) NOT NULL,
          "otp" VARCHAR(10) NOT NULL,
          "expires_at" TIMESTAMP NOT NULL,
          "used" BOOLEAN DEFAULT FALSE,
          "created_at" TIMESTAMP DEFAULT NOW() NOT NULL
        );
      `);

      console.log("✅ Tables created");

      // Seed initial data
      await seedInitialData();

      return true;
    } catch (err) {
      console.error("❌ Auto-migration failed:", err);
      return false;
    }
  })();

  return migrationPromise;
}

async function seedInitialData() {
  try {
    console.log("🌱 Seeding initial data (branches, mechanics, vehicles, vendors)...");

    // Insert default branch
    const central = await db.execute(sql`
      INSERT INTO "branches" ("name", "location", "code")
      VALUES ('Central Workshop', 'Main Campus', 'CW01')
      RETURNING "id"
    `);
    const branch1Id = (central.rows?.[0] as any)?.id || 1;

    await db.execute(sql`
      INSERT INTO "branches" ("name", "location", "code") VALUES
        ('North Workshop', 'North Zone', 'NW01'),
        ('South Workshop', 'South Zone', 'SW01')
    `);

    // Insert mechanics
    await db.execute(sql`
      INSERT INTO "mechanics" ("name", "specialization", "branch_id", "status") VALUES
        ('Ravi Kumar', 'Engine', ${branch1Id}, 'active'),
        ('Imran Shah', 'Electrical', ${branch1Id}, 'active'),
        ('Kamran Ali', 'Brakes', ${branch1Id}, 'active'),
        ('Ali Hassan', 'Suspension', ${branch1Id}, 'active')
    `);

    // Insert vehicles
    await db.execute(sql`
      INSERT INTO "vehicles" ("registration_number", "vehicle_type", "make", "model", "year", "branch_id", "status") VALUES
        ('KZ-1790', 'Bus', 'Hino', 'GD8', 2019, ${branch1Id}, 'active'),
        ('JZ-8194', 'Truck', 'Isuzu', 'FVR', 2020, ${branch1Id}, 'active'),
        ('JV-8233', 'Van', 'Toyota', 'HiAce', 2021, ${branch1Id}, 'active'),
        ('KZ-1791', 'Bus', 'Yutong', 'ZK6122', 2018, ${branch1Id}, 'active'),
        ('JZ-8195', 'Truck', 'Mercedes', 'Actros', 2022, ${branch1Id}, 'active'),
        ('JV-8234', 'Car', 'Toyota', 'Corolla', 2023, ${branch1Id}, 'active'),
        ('KZ-2001', 'Bus', 'Hino', 'RN8', 2017, ${branch1Id}, 'active'),
        ('JZ-2100', 'Truck', 'Faw', 'CA141', 2020, ${branch1Id}, 'active'),
        ('JV-3050', 'Pickup', 'Toyota', 'Hilux', 2022, ${branch1Id}, 'active'),
        ('KZ-3100', 'Bus', 'Yutong', 'E12', 2023, ${branch1Id}, 'active')
    `);

    // Insert vendors
    await db.execute(sql`
      INSERT INTO "vendors" ("name", "contact_person", "phone", "email", "address", "rating", "status") VALUES
        ('AutoParts International', 'John Smith', '+92-300-1111111', 'john@autoparts.com', 'Lahore, Pakistan', '4.5', 'active'),
        ('National Traders', 'Nadeem Ahmed', '+92-300-2222222', 'nadeem@natraders.com', 'Karachi, Pakistan', '4.0', 'active'),
        ('Quality Parts Co.', 'Sarah Lee', '+92-300-3333333', 'sarah@qualityparts.com', 'Islamabad, Pakistan', '4.8', 'active'),
        ('Fleet Supplies Ltd.', 'Majid Khan', '+92-300-4444444', 'majid@fleetsupplies.com', 'Rawalpindi, Pakistan', '3.5', 'active')
    `);

    console.log("✅ Seed data inserted (branches, mechanics, vehicles, vendors)");
    console.log("ℹ️  No users created. Please sign up via /signup to create your account.");
  } catch (err) {
    console.error("❌ Seed failed:", err);
  }
}
