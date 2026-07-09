import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users, otpCodes, branches } from "@/db/schema";
import { eq, and, gt } from "drizzle-orm";
import { hashPassword } from "@/lib/utils";

// Generate 6-digit OTP
function generateOTP(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action } = body;

    // Step 1: Send OTP
    if (action === "send-otp") {
      const { email, fullName, username, password, role, designation, branchId } = body;

      // Validation
      if (!email || !fullName || !username || !password || !role) {
        return NextResponse.json({ error: "All fields required" }, { status: 400 });
      }

      if (password.length < 6) {
        return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
      }

      const validRoles = ["workshop_supervisor", "store_executive", "procurement_executive", "fleet_manager", "accountant"];
      if (!validRoles.includes(role)) {
        return NextResponse.json({ error: "Invalid role" }, { status: 400 });
      }

      // Check if username already exists
      const [existingUser] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, username))
        .limit(1);

      if (existingUser) {
        return NextResponse.json({ error: "Username already taken" }, { status: 400 });
      }

      // Check if email already exists
      const [existingEmail] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, email))
        .limit(1);

      // Generate OTP
      const otp = generateOTP();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      // Store OTP
      await db.insert(otpCodes).values({
        email,
        otp,
        expiresAt,
        used: false,
      });

      // In production, send OTP via email
      // For demo, return OTP in response
      console.log(`📧 OTP for ${email}: ${otp}`);

      return NextResponse.json({
        success: true,
        message: "OTP sent to your email",
        // DEMO ONLY - In production, this would be sent via email
        otp: otp,
        devNote: "In production, OTP would be sent via email. For demo, it's shown here.",
      });
    }

    // Step 2: Verify OTP and create account
    if (action === "verify-otp") {
      const { email, otp, fullName, username, password, role, designation, branchId } = body;

      if (!email || !otp || !fullName || !username || !password || !role) {
        return NextResponse.json({ error: "All fields required" }, { status: 400 });
      }

      // Verify OTP
      const [validOTP] = await db
        .select()
        .from(otpCodes)
        .where(
          and(
            eq(otpCodes.email, email),
            eq(otpCodes.otp, otp),
            eq(otpCodes.used, false),
            gt(otpCodes.expiresAt, new Date())
          )
        )
        .limit(1);

      if (!validOTP) {
        return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 400 });
      }

      // Mark OTP as used
      await db.update(otpCodes).set({ used: true }).where(eq(otpCodes.id, validOTP.id));

      // Get or create default branch
      let actualBranchId = branchId ? parseInt(branchId) : null;
      if (actualBranchId === null) {
        const [defaultBranch] = await db
          .select({ id: branches.id })
          .from(branches)
          .limit(1);
        if (defaultBranch) {
          actualBranchId = defaultBranch.id;
        }
      }

      // Hash password
      const hashedPw = await hashPassword(password);

      // Create user
      const [newUser] = await db
        .insert(users)
        .values({
          username,
          password: hashedPw,
          fullName,
          role,
          branchId: actualBranchId,
          status: "active",
        })
        .returning({
          id: users.id,
          username: users.username,
          fullName: users.fullName,
          role: users.role,
          branchId: users.branchId,
        });

      return NextResponse.json({
        success: true,
        message: "Account created successfully! Please login.",
        user: newUser,
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error: any) {
    console.error("Signup error:", error);
    return NextResponse.json(
      { error: error.message || "Signup failed" },
      { status: 500 }
    );
  }
}
